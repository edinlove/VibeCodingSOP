const vscode = require('vscode');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { shouldEnableDebugLogging } = require('./debug-log-policy');

let debugLoggingEnabled = false;
function logInfo(...args) { if (debugLoggingEnabled) console.log('[VibeCodingSOP]', ...args); }
function logError(...args) { console.error('[VibeCodingSOP]', ...args); }

function isDebugLoggingEnabled(context) {
  const extensionMode = context && context.extensionMode;
  const developmentMode = vscode.ExtensionMode && vscode.ExtensionMode.Development;
  const requested = vscode.workspace.getConfiguration('md2mind').get('debugLog', false);
  return shouldEnableDebugLogging(extensionMode, developmentMode, requested);
}

let serverModule = null;
let serverInstance = null;
let serverPort = null;
let currentPanel = null;
let serverStopPromise = null;
const SERVER_STOP_GRACE_MS = 5000;
let currentWebviewOrigin = '';

function normalizeWebviewFrameOrigin(value) {
  const origin = typeof value === 'string' ? value.trim() : '';
  return /^vscode-webview:\/\/[a-z0-9._-]{1,128}$/i.test(origin) ? origin : '';
}

function getPlabFrameAncestorSource(webview, reportedOrigin) {
  if (!webview) return '';
  const cspSource = String(webview.cspSource || '').trim();
  if (!cspSource) return '';
  const sources = [cspSource];
  const origin = normalizeWebviewFrameOrigin(reportedOrigin);
  if (origin) sources.push(origin);
  sources.push('vscode-file://vscode-app');
  return sources.join(' ');
}

// 固定端口（1B）：端口不变 → 页面 origin 不变 → localStorage 中的暂存与设置在重启后仍可读。
// 两个实例同时运行时，第二个会因 EADDRINUSE 失败，并给出明确提示。
const VCSOP_PORT = 14729;

// ============ 数据目录管理（2026-12-24 文件系统/服务分离） ============
// 三端统一：实际数据根 = <数据目录>/vcsop。VS Code 端数据目录来源优先级：
//   1. 设置 md2mind.dataDir（settings.json；相对路径按第一个工作区解析）
//   2. 侧边栏“选择…”保存的 globalState 'md2mind.dataDir'（绝对路径）
//   3. 当前 VS Code 工作区根目录（多根工作区取第一个）
//   4. 无工作区时：用户主目录/VibeCodingSOP（不落在插件安装目录内，避免升级丢数据）
function firstWorkspacePath() {
  const folders = vscode.workspace && vscode.workspace.workspaceFolders;
  return folders && folders.length > 0 ? folders[0].uri.fsPath : '';
}
function getDataBase(context) {
  const cfg = vscode.workspace.getConfiguration('md2mind');
  const fromSetting = String(cfg.get('dataDir', '') || '').trim();
  if (fromSetting) {
    const ws = firstWorkspacePath();
    const abs = path.isAbsolute(fromSetting) ? fromSetting : path.resolve(ws || context.extensionPath, fromSetting);
    return { dir: abs, source: '设置 md2mind.dataDir' };
  }
  const saved = context.globalState.get('md2mind.dataDir');
  if (saved && typeof saved === 'string' && path.isAbsolute(saved)) return { dir: saved, source: '侧边栏选择' };
  const ws = firstWorkspacePath();
  if (ws) return { dir: ws, source: '默认（当前工作区）' };
  return { dir: path.join(os.homedir(), 'VibeCodingSOP'), source: '默认（无工作区：用户主目录）' };
}
function getWorkDir(context) {
  return path.join(getDataBase(context).dir, 'vcsop');
}
// R6（1.0 无旧用户）：旧版直接存“工作目录”的键只提示、不搬动、不删除。
let legacyWorkDirNotified = false;
function warnLegacyWorkDir(context) {
  if (legacyWorkDirNotified) return;
  const legacy = context.globalState.get('md2mind.workDir');
  if (!legacy) return;
  legacyWorkDirNotified = true;
  vscode.window.showWarningMessage(`[VibeCodingSOP] 发现旧版“工作目录”设置（${legacy}）。新版数据统一存放在“数据目录/vcsop”下，旧目录中的文件不会自动搬动，请手动处理。`, '知道了');
}
async function setDataBase(context, dir) {
  await context.globalState.update('md2mind.dataDir', dir);
}

// ============ Prompt 模板默认文件复制 ============

function ensurePromptDefaults(context, workDir) {
  // 2026-12-24：默认内容来自插件包内 seeds/library（server.js 启动时也会只补缺失地补齐 seeds/）。
  const srcLibraryDir = path.join(context.extensionPath, 'seeds', 'library');
  const destLibraryDir = path.join(workDir, 'library');
  if (!fs.existsSync(srcLibraryDir)) {
    logInfo('插件目录下没有 seeds/library/ 默认库，跳过复制');
    return;
  }
  fs.mkdirSync(destLibraryDir, { recursive: true });
  for (const name of ['promptTemplateConfig.json', 'promptTemplateLibrary.json']) {
    const src = path.join(srcLibraryDir, name);
    const dest = path.join(destLibraryDir, name);
    if (fs.existsSync(src) && !fs.existsSync(dest)) {
      fs.copyFileSync(src, dest);
      logInfo('已复制默认库文件：' + name);
    }
  }
  for (const dir of LIBRARY_ROLE_DIRS) {
    const srcDir = path.join(srcLibraryDir, dir);
    if (!fs.existsSync(srcDir)) continue;
    const destDir = path.join(destLibraryDir, dir);
    fs.mkdirSync(destDir, { recursive: true });
    for (const file of fs.readdirSync(srcDir)) {
      if (!file.endsWith('.md')) continue;
      const dest = path.join(destDir, file);
      if (!fs.existsSync(dest)) {
        fs.copyFileSync(path.join(srcDir, file), dest);
        logInfo('已复制默认模板：library/' + dir + '/' + file);
      }
    }
  }
  // B1：已有用户库只补缺失的内置 LLM 指令；不覆盖库、不自动选中。
  // 普通模板、用户修改/删除项保留；缺辅助文件或库损坏只告警，不阻断服务。
  try {
    const helperPath = path.join(context.extensionPath, 'js', 'library-defaults.js');
    if (!fs.existsSync(helperPath)) throw new Error('插件缺少内置 Library 补齐模块：' + helperPath);
    const helper = require(helperPath);
    const merged = helper.mergeDefaultDeckInstructions(
      path.join(srcLibraryDir, 'promptTemplateLibrary.json'),
      path.join(destLibraryDir, 'promptTemplateLibrary.json'),
      path.join(workDir, 'backups', 'library')
    );
    if (!merged.ok) throw new Error(merged.error);
    if (merged.added.length) logInfo('已补齐内置 LLM 指令模板：' + merged.added.join(', ') + '；原库备份：' + merged.backup);
    if (merged.rollbackOk === false) logError('内置 Library 迁移回滚失败，请从备份恢复：' + merged.backup);
  } catch (err) {
    logError('补齐内置 Library 失败（服务仍可用，已保留原库）：', err && err.message ? err.message : String(err));
  }
}

const LIBRARY_ROLE_DIRS = ['llm-instructions', 'rules', 'general', 'snippets'];
// ============ Server 管理 ============

// 2026-12-29：原生选择的文件夹就是 vault，启动原样使用，不追加任何目录。
// md2mind.home 仅控制首页，不影响 vault 路径。
function getPlabSettings(context) {
  const cfg = vscode.workspace.getConfiguration('md2mind');
  const home = cfg.get('home', 'vcsop') === 'plab' ? 'plab' : 'vcsop';
  const selected = context && context.globalState.get('md2mind.plabVaultDir');
  return { home, plabVaultDir: String(selected || cfg.get('plabVaultDir', '') || '') };
}

function loadHostServerModule(context) {
  if (serverModule) return serverModule;
  const libPath = path.join(context.extensionPath, 'lib', 'server.js');
  const fallbackPath = path.join(context.extensionPath, 'server.js');
  const actualServerPath = fs.existsSync(libPath) ? libPath : fallbackPath;
  if (!fs.existsSync(actualServerPath)) throw new Error('找不到 server.js：' + actualServerPath);
  serverModule = require(actualServerPath);
  return serverModule;
}

function plabApi(context) {
  const api = loadHostServerModule(context)._internal && loadHostServerModule(context)._internal.plabConfig;
  if (!api || typeof api.save !== 'function' || typeof api.validate !== 'function') throw new Error('server.js 未导出 plabConfig');
  return api;
}

async function selectPlabVaultDir(context) {
  const api = plabApi(context);
  const workDir = getWorkDir(context);
  const result = await vscode.window.showOpenDialog({
    canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
    openLabel: '将所选文件夹作为 vault',
    defaultUri: vscode.Uri.file(getDataBase(context).dir)
  });
  if (!result || !result.length) return;
  const picked = result[0].fsPath; // 不 join、不追加 vcsop/plab-vault、不 trim 目录后缀
  const error = api.validate(picked);
  if (error) throw new Error(error);
  api.save({ vaultDir: picked }, workDir);
  const status = api.resolve(workDir);
  // 必须先保存“最后一次明确选择”，不能等旧作用域清理成功后再保存。
  // 无文件夹的 VS Code 窗口不允许 update(..., WorkspaceFolder)，原顺序会中断并保留旧选择。
  await context.globalState.update('md2mind.plabVaultDir', picked);
  const cfg = vscode.workspace.getConfiguration('md2mind');
  try { await cfg.update('plabVaultDir', picked, vscode.ConfigurationTarget.Global); }
  catch (err) { logError('保存全局 vault 设置失败，已使用最后选择：' + (err && err.message || err)); }
  let inspected = null;
  try { inspected = cfg.inspect('plabVaultDir') || {}; } catch (_) { /* 无资源时只跳过可选清理 */ }
  const legacyScopes = [
    [vscode.ConfigurationTarget.WorkspaceFolder, inspected && inspected.workspaceFolderValue],
    [vscode.ConfigurationTarget.Workspace, inspected && inspected.workspaceValue],
  ];
  for (const [target, value] of legacyScopes) {
    if (value === undefined) continue;
    try { await cfg.update('plabVaultDir', undefined, target); }
    catch (err) { logError('忽略旧工作区 vault 设置清理失败：' + (err && err.message || err)); }
  }
  vscode.window.showInformationMessage('[VibeCodingSOP] 已选择 vault：' + picked + (serverInstance ? '\n已生效；如仍显示旧导航，请重建导航缓存。' : '\n启动服务后使用此文件夹。'));
  logInfo('plab vault 已选择：' + status.dir);
}

function showRuntimeInfo(context) {
  const workDir = getWorkDir(context);
  let plabText = '';
  let webviewCspSource = '无活动编辑器面板';
  let webviewOrigin = '无活动编辑器面板';
  try {
    if (currentPanel && currentPanel.webview) {
      webviewCspSource = String(currentPanel.webview.cspSource || '(空)');
      webviewOrigin = currentWebviewOrigin || '尚未收到 Webview origin';
    }
  } catch (_) { webviewCspSource = '读取失败'; webviewOrigin = '读取失败'; }
  try {
    const status = plabApi(context).resolve(workDir);
    plabText = '\nplab vault（所选文件夹）：' + status.dir + (status.pathError ? '\n路径错误：' + status.pathError : '');
  } catch (err) { plabText = '\nplab 信息读取失败：' + (err && err.message ? err.message : String(err)); }
  const version = context.extension && context.extension.packageJSON && context.extension.packageJSON.version || '未知';
  vscode.window.showInformationMessage('[VibeCodingSOP] 安装版本：' + version + '\n数据目录：' + getDataBase(context).dir + '\n数据根：' + workDir + plabText + '\nVS Code Webview CSP 来源：' + webviewCspSource + '\nVS Code Webview 实际 origin：' + webviewOrigin);
}

async function ensureServer(context) {
  if (serverInstance) return serverPort;

  const debugLog = isDebugLoggingEnabled(context);
  debugLoggingEnabled = debugLog;
  warnLegacyWorkDir(context);
  const workDir = getWorkDir(context);

  // 将插件自带的默认 Prompt 模板复制到 <数据目录>/vcsop/library（仅补缺失）
  ensurePromptDefaults(context, workDir);

  // 设置环境变量
  process.env.MD2MIND_LOG_LEVEL = debugLog ? 'debug' : 'silent';
  process.env.DEPLOY_RUN_PORT = String(VCSOP_PORT);

  // 复用已加载代码，startServer 显式指定数据目录，重启无需清理模块缓存。
  loadHostServerModule(context);

  const plab = getPlabSettings(context);

  // 数据根准备（安全检测、可写探测、.gitignore 自我忽略、内置内容补齐）在 startServer 内完成，失败同步抛错。
  try {
    serverInstance = serverModule.startServer(VCSOP_PORT, workDir, {
      home: plab.home,
      plabVaultDir: plab.plabVaultDir,
      getPlabFrameAncestorSource: () => {
        const webview = currentPanel && currentPanel.webview;
        return getPlabFrameAncestorSource(webview, currentWebviewOrigin);
      },
    });
  } catch (err) {
    serverInstance = null;
    const e = new Error(err && err.message ? err.message : String(err));
    e.code = err && err.code;
    throw e;
  }

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Server start timeout')), 10000);
    serverInstance.on('listening', () => {
      clearTimeout(timeout);
      const addr = serverInstance.address();
      serverPort = addr ? addr.port : 0;
      logInfo(`[VibeCodingSOP] Server started at port ${serverPort}, workDir=${workDir}`);
      resolve();
    });
    serverInstance.on('error', (err) => {
      clearTimeout(timeout);
      if (err && err.code === 'EADDRINUSE') {
        reject(new Error(`端口 ${VCSOP_PORT} 已被占用，请关闭另一个 VibeCodingSOP 实例（如另一个 Vault 或已打开的插件）后重试。`));
      } else {
        reject(err);
      }
    });
  });

  return serverPort;
}

function stopServer() {
  if (serverStopPromise) return serverStopPromise;
  const instance = serverInstance;
  if (!instance) { serverPort = null; return Promise.resolve(); }

  serverStopPromise = new Promise(resolve => {
    let completed = false;
    let forceTimer = null;
    let settleTimer = null;
    const finish = () => {
      if (completed) return;
      completed = true;
      if (forceTimer) clearTimeout(forceTimer);
      if (settleTimer) clearTimeout(settleTimer);
      if (serverInstance === instance) { serverInstance = null; serverPort = null; }
      serverStopPromise = null;
      resolve();
    };
    const internal = serverModule && serverModule._internal;
    try { instance.close(finish); }
    catch (err) {
      logError('Server close failed:', err && err.message ? err.message : String(err));
      finish();
      return;
    }

    // 必须在 close() 之后调用；新 Node 用内建实现，旧 Node 走服务端 socket 跟踪回退。
    try {
      if (typeof instance.closeIdleConnections === 'function') instance.closeIdleConnections();
      else if (internal && typeof internal.closeIdleServerConnections === 'function') internal.closeIdleServerConnections();
    } catch (err) { logError('Close idle connections failed:', err && err.message ? err.message : String(err)); }

    // 短暂保留在途保存请求；避免异常长请求令“停止服务”永久等待。
    forceTimer = setTimeout(() => {
      try {
        if (typeof instance.closeAllConnections === 'function') instance.closeAllConnections();
        else if (internal && typeof internal.closeAllServerConnections === 'function') internal.closeAllServerConnections();
      } catch (err) { logError('Force close connections failed:', err && err.message ? err.message : String(err)); }
      // 正常应由 close callback 完成；此兜底避免宿主版本差异卡住侧栏命令。
      settleTimer = setTimeout(finish, 1000);
      if (settleTimer.unref) settleTimer.unref();
    }, SERVER_STOP_GRACE_MS);
    if (forceTimer.unref) forceTimer.unref();
  });
  return serverStopPromise;
}

async function getServerUrl() {
  if (!serverPort) return null;
  const localUri = vscode.Uri.parse(`http://localhost:${serverPort}`);
  const externalUri = await vscode.env.asExternalUri(localUri);
  return externalUri.toString();
}

// ============ WebviewViewProvider（Activity Bar 侧边栏） ============

class VibeCodingSOPSidebarProvider {
  constructor(context) {
    this.context = context;
    this.view = null;
  }

  resolveWebviewView(webviewView, context, _token) {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.file(this.context.extensionPath)]
    };

    webviewView.webview.html = this.getSidebarHtml(webviewView.webview);

    // 监听消息
    webviewView.webview.onDidReceiveMessage(async (message) => {
      switch (message.command) {
        case 'openEditor':
          await openEditorPanel(this.context);
          this.refresh();
          break;
        case 'selectWorkDir':
        case 'selectDataDir':
          await handleSelectDataDir(this.context);
          this.refresh();
          break;
        case 'resetDataDir':
          await resetDataDir(this.context);
          this.refresh();
          break;
        case 'stopServer':
          await stopServer();
          vscode.window.showInformationMessage('[VibeCodingSOP] 服务已停止');
          this.refresh();
          break;
        case 'copyUrl':
          const url = await getServerUrl();
          if (url) {
            await vscode.env.clipboard.writeText(url);
            vscode.window.showInformationMessage(`地址已复制：${url}`);
          }
          break;
        case 'openPlab':
          if (!serverPort) { vscode.window.showInformationMessage('[VibeCodingSOP] 请先启动服务'); break; }
          await vscode.env.openExternal(vscode.Uri.parse(`http://localhost:${serverPort}/plab/`));
          break;
        case 'selectPlabVaultDir':
          try { await selectPlabVaultDir(this.context); this.refresh(); }
          catch (err) { vscode.window.showErrorMessage('[VibeCodingSOP] ' + (err && err.message ? err.message : String(err))); }
          break;
        case 'getStatus':
          this.refresh();
          break;
      }
    });

    // 初始刷新
    this.refresh();
  }

  refresh() {
    if (!this.view) return;
    const workDir = getWorkDir(this.context);
    const base = getDataBase(this.context);
    const running = !!serverInstance;
    this.view.webview.postMessage({
      command: 'updateStatus',
      workDir,
      dataDir: base.dir,
      dataSource: base.source,
      home: getPlabSettings(this.context).home,
      plabVaultDir: getPlabSettings(this.context).plabVaultDir,
      running,
      port: serverPort
    });
  }

  getSidebarHtml(webview) {
    const logoUri = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'assets', 'icon-logo.png'));
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: 13px;
      color: var(--vscode-foreground);
      background: var(--vscode-sideBar-background);
      margin: 0; padding: 12px;
    }
    .logo-row { display: flex; align-items: center; gap: 8px; margin-bottom: 16px; }
    .logo-row img { width: 24px; height: 24px; }
    .logo-row span { font-weight: 600; font-size: 14px; }
    .btn {
      display: block; width: 100%; padding: 6px 10px;
      margin-bottom: 8px; border: none; border-radius: 4px;
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      cursor: pointer; font-size: 13px; text-align: center;
    }
    .btn:hover { background: var(--vscode-button-hoverBackground); }
    .btn.secondary {
      background: transparent;
      border: 1px solid var(--vscode-button-background);
      color: var(--vscode-button-background);
    }
    .section { margin-bottom: 16px; }
    .section-title {
      font-size: 11px; text-transform: uppercase;
      color: var(--vscode-descriptionForeground);
      margin-bottom: 6px; letter-spacing: 0.5px;
    }
    .info-row {
      display: flex; align-items: center; gap: 6px;
      padding: 4px 0; font-size: 12px;
    }
    .info-label { color: var(--vscode-descriptionForeground); min-width: 48px; }
    .info-value {
      flex: 1; word-break: break-all;
      color: var(--vscode-foreground);
    }
    .dir-actions { display: flex; gap: 6px; margin-top: 6px; }
    .dir-actions .btn { margin-bottom: 0; }
    .hint { margin-top: 6px; font-size: 11px; line-height: 1.4; color: var(--vscode-descriptionForeground); }
    .status-dot {
      width: 8px; height: 8px; border-radius: 50%;
      display: inline-block; margin-right: 4px;
    }
    .status-dot.on { background: #4ec9b0; }
    .status-dot.off { background: #f48771; }
    .url-row {
      display: flex; align-items: center; gap: 4px;
      background: var(--vscode-textBlockQuote-background);
      padding: 4px 6px; border-radius: 3px; font-size: 11px;
    }
    .url-row span { flex: 1; word-break: break-all; }
    .url-row button {
      background: transparent; border: none; color: var(--vscode-textLink-foreground);
      cursor: pointer; font-size: 11px; padding: 2px 4px;
    }
  </style>
</head>
<body>
  <div class="logo-row">
    <img src="${logoUri}" alt="logo">
    <span>VibeCodingSOP</span>
  </div>

  <div class="section">
    <button class="btn" id="btnOpen">打开思维导图</button>
  </div>

  <div class="section">
    <div class="section-title">数据目录</div>
    <div class="info-row">
      <span class="info-label">目录</span>
      <span class="info-value" id="dataDir">加载中...</span>
    </div>
    <div class="info-row">
      <span class="info-label">数据根</span>
      <span class="info-value" id="workDir">加载中...</span>
    </div>
    <div class="info-row">
      <span class="info-label">来源</span>
      <span class="info-value" id="dataSource">-</span>
    </div>
    <div class="dir-actions">
      <button class="btn secondary" id="btnSelectDir">选择…</button>
      <button class="btn secondary" id="btnResetDir">恢复默认</button>
    </div>
    <div class="hint">全部数据（todos、historylog、library、frameworks、exports、backups、logs）保存在“数据目录/vcsop”下，升级插件不影响。</div>
  </div>

  <div class="section">
    <div class="section-title">plab 知识库</div>
    <div class="info-row">
      <span class="info-label">首页</span>
      <span class="info-value" id="homeMode">-</span>
    </div>
    <div class="info-row">
      <span class="info-label">vault</span>
      <span class="info-value" id="plabVaultDir">-</span>
    </div>
    <button class="btn secondary" id="btnSelectPlabVault">选择 vault 文件夹…</button>
    <div class="url-row" id="plabRow" style="display:none;">
      <span id="plabUrl">-</span>
      <button id="btnOpenPlab">打开</button>
    </div>
    <div class="hint">你选择的文件夹就是 vault，原样使用，不追加任何目录。更换时再次选择即可。</div>
  </div>

  <div class="section">
    <div class="section-title">服务状态</div>
    <div class="info-row">
      <span class="status-dot off" id="statusDot"></span>
      <span id="statusText">已停止</span>
    </div>
    <div class="url-row" id="urlRow" style="display:none;">
      <span id="serverUrl">-</span>
      <button id="btnCopy">复制</button>
    </div>
    <button class="btn secondary" id="btnStop" style="display:none; margin-top:6px;">停止服务</button>
  </div>

  <script>
    const vscode = acquireVsCodeApi();

    document.getElementById('btnOpen').addEventListener('click', () => {
      vscode.postMessage({ command: 'openEditor' });
    });
    document.getElementById('btnSelectDir').addEventListener('click', () => {
      vscode.postMessage({ command: 'selectDataDir' });
    });
    document.getElementById('btnResetDir').addEventListener('click', () => {
      vscode.postMessage({ command: 'resetDataDir' });
    });
    document.getElementById('btnStop').addEventListener('click', () => {
      vscode.postMessage({ command: 'stopServer' });
    });
    document.getElementById('btnCopy').addEventListener('click', () => {
      vscode.postMessage({ command: 'copyUrl' });
    });
    document.getElementById('btnOpenPlab').addEventListener('click', () => {
      vscode.postMessage({ command: 'openPlab' });
    });
    document.getElementById('btnSelectPlabVault').addEventListener('click', () => {
      vscode.postMessage({ command: 'selectPlabVaultDir' });
    });

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (msg.command === 'updateStatus') {
        document.getElementById('dataDir').textContent = msg.dataDir || '-';
        document.getElementById('dataSource').textContent = msg.dataSource || '-';
        document.getElementById('workDir').textContent = msg.workDir || '-';
        document.getElementById('homeMode').textContent = msg.home === 'plab' ? 'plab 知识库主页' : '思维导图主页';
        document.getElementById('plabVaultDir').textContent = msg.plabVaultDir || '未选择（请点击下方按钮选择）';
        const plabRow = document.getElementById('plabRow');
        if (msg.running) {
          plabRow.style.display = 'flex';
          document.getElementById('plabUrl').textContent = 'http://localhost:' + msg.port + '/plab/';
        } else {
          plabRow.style.display = 'none';
        }
        const dot = document.getElementById('statusDot');
        const txt = document.getElementById('statusText');
        const urlRow = document.getElementById('urlRow');
        const btnStop = document.getElementById('btnStop');
        if (msg.running) {
          dot.className = 'status-dot on';
          txt.textContent = '运行中 (端口 ' + (msg.port || '?') + ')';
          urlRow.style.display = 'flex';
          document.getElementById('serverUrl').textContent = 'http://localhost:' + msg.port;
          btnStop.style.display = 'block';
        } else {
          dot.className = 'status-dot off';
          txt.textContent = '已停止';
          urlRow.style.display = 'none';
          btnStop.style.display = 'none';
        }
      }
    });

    // 初始请求状态
    vscode.postMessage({ command: 'getStatus' });
  </script>
</body>
</html>`;
  }
}

// ============ 编辑器面板 ============

async function openEditorPanel(context) {
  try {
    await ensureServer(context);
  } catch (err) {
    vscode.window.showErrorMessage(`[VibeCodingSOP] 启动服务失败: ${err.message}`, '选择数据目录').then(choice => {
      if (choice === '选择数据目录') handleSelectDataDir(context);
    });
    return;
  }

  const serverUrl = await getServerUrl();
  const appOrigin = new URL(serverUrl).origin;

  if (currentPanel) {
    currentPanel.reveal(vscode.ViewColumn.One);
    currentPanel.webview.postMessage({ command: 'updateUrl', url: serverUrl });
    return;
  }

  currentPanel = vscode.window.createWebviewPanel(
    'vibecodingsop',
    '思维导图',
    vscode.ViewColumn.One,
    { enableScripts: true, retainContextWhenHidden: true }
  );

  const panel = currentPanel;
  const webview = panel.webview;
  webview.onDidReceiveMessage(async message => {
    if (!message || currentPanel !== panel) return;
    if (message.command === 'reportWebviewOrigin') {
      currentWebviewOrigin = normalizeWebviewFrameOrigin(message.origin);
      return;
    }
    if (message.command !== 'openPlabExternal') return;
    try {
      const port = serverPort;
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('服务当前未运行');
      const opened = await vscode.env.openExternal(vscode.Uri.parse(`http://localhost:${port}/plab/`));
      if (!opened) throw new Error('系统未能打开默认浏览器');
    } catch (err) {
      const detail = err && err.message ? err.message : String(err);
      vscode.window.showErrorMessage('[VibeCodingSOP] 打开 plab 失败：' + detail);
    }
  });
  webview.html = getEditorHtml(serverUrl, appOrigin);
  currentPanel.onDidDispose(() => {
    if (currentPanel === panel) {
      currentPanel = null;
      currentWebviewOrigin = '';
    }
  });
}

function getEditorHtml(serverUrl, appOrigin) {
  const appOriginLiteral = JSON.stringify(appOrigin);
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>思维导图</title>
  <style>
    html, body { margin:0; padding:0; width:100%; height:100%; overflow:hidden; background:#1e1e1e; }
    #container { width:100%; height:100%; display:flex; flex-direction:column; }
    #toolbar { height:28px; background:#2d2d2d; border-bottom:1px solid #3a3a3a; display:flex; align-items:center; padding:0 8px; flex-shrink:0; }
    #toolbar span { color:#cccccc; font-size:12px; font-family:sans-serif; }
    #toolbar .url { color:#808080; margin-left:8px; font-size:11px; user-select:text; }
    iframe { flex:1; width:100%; border:none; background:#1e1e1e; }
  </style>
</head>
<body>
  <div id="container">
    <div id="toolbar">
      <span>VibeCodingSOP 思维导图编辑器</span>
      <span class="url">${serverUrl}</span>
    </div>
    <iframe id="appFrame" src="${serverUrl}"></iframe>
  </div>
  <script>
    const vscodeApi = acquireVsCodeApi();
    vscodeApi.postMessage({ command: 'reportWebviewOrigin', origin: window.location.origin });
    const appOrigin = ${appOriginLiteral};
    const appFrame = document.getElementById('appFrame');
    const sendHostReady = () => {
      if (appFrame && appFrame.contentWindow) appFrame.contentWindow.postMessage({ type: 'VCSOP_VSCODE_HOST_READY' }, appOrigin);
    };
    appFrame.addEventListener('load', sendHostReady);
    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (msg && msg.command === 'updateUrl') {
        if (appFrame && typeof msg.url === 'string' && appFrame.src !== msg.url) appFrame.src = msg.url;
        return;
      }
      if (!msg || event.source !== appFrame.contentWindow || event.origin !== appOrigin) return;
      if (msg.type === 'VCSOP_VSCODE_HOST_READY_REQUEST') {
        sendHostReady();
        return;
      }
      if (msg.type === 'VCSOP_OPEN_PLAB_EXTERNAL') vscodeApi.postMessage({ command: 'openPlabExternal' });
    });
  </script>
</body>
</html>`;
}

// ============ 数据目录选择 ============

async function handleSelectDataDir(context) {
  const current = getDataBase(context);
  const result = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: '选择数据目录',
    defaultUri: vscode.Uri.file(current.dir)
  });

  if (!result || result.length === 0) return;

  const newDir = result[0].fsPath;
  await setDataBase(context, newDir);
  vscode.window.showInformationMessage(`[VibeCodingSOP] 数据目录已更新，数据保存在：${path.join(newDir, 'vcsop')}（不会自动迁移旧目录中的数据）`);
  await offerRestartIfRunning();
}

async function resetDataDir(context) {
  await context.globalState.update('md2mind.dataDir', undefined);
  const base = getDataBase(context);
  if (String(vscode.workspace.getConfiguration('md2mind').get('dataDir', '') || '').trim()) {
    vscode.window.showInformationMessage('[VibeCodingSOP] 已清除侧边栏选择；设置 md2mind.dataDir 仍生效，当前数据保存在：' + path.join(base.dir, 'vcsop'));
  } else {
    vscode.window.showInformationMessage('[VibeCodingSOP] 已恢复默认数据目录，数据保存在：' + path.join(base.dir, 'vcsop'));
  }
  await offerRestartIfRunning();
}

async function offerRestartIfRunning() {
  if (!serverInstance) return;
  const choice = await vscode.window.showInformationMessage(
    '数据目录已更改，需要重启服务才能生效。是否立即停止服务？（点击“打开思维导图”重新启动）',
    '立即停止', '稍后'
  );
  if (choice === '立即停止') {
    await stopServer();
    vscode.window.showInformationMessage('[VibeCodingSOP] 服务已停止，点击“打开思维导图”将使用新数据目录启动');
  }
}

// ============ Activate / Deactivate ============

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
  debugLoggingEnabled = isDebugLoggingEnabled(context);
  const runCommand = (handler, successText) => async () => {
    try {
      await handler();
      if (successText) vscode.window.showInformationMessage(successText);
    } catch (err) {
      vscode.window.showErrorMessage('[VibeCodingSOP] ' + (err && err.message ? err.message : String(err)));
    }
  };
  // 注册 Activity Bar 侧边栏视图
  const sidebarProvider = new VibeCodingSOPSidebarProvider(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('vibecodingsop.sidebar', sidebarProvider)
  );

  // 命令：打开思维导图（编辑器面板）
  context.subscriptions.push(
    vscode.commands.registerCommand('md2mind.open', () => openEditorPanel(context))
  );

  // 命令：选择数据目录（保留旧命令 ID，避免用户快捷键失效）
  context.subscriptions.push(
    vscode.commands.registerCommand('md2mind.selectWorkDir', () => handleSelectDataDir(context))
  );

  // plab 目录入口：选择哪个文件夹就使用哪个，不追加子目录。
  context.subscriptions.push(
    vscode.commands.registerCommand('md2mind.selectPlabVaultDir', runCommand(() => selectPlabVaultDir(context)))
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('md2mind.showRuntimeInfo', runCommand(() => showRuntimeInfo(context)))
  );

  // 命令：停止服务
  context.subscriptions.push(
    vscode.commands.registerCommand('md2mind.stopServer', async () => {
      await stopServer();
      vscode.window.showInformationMessage('[VibeCodingSOP] 服务已停止');
      sidebarProvider.refresh();
    })
  );
}

function deactivate() {
  if (serverInstance) {
    serverInstance.close();
    serverInstance = null;
  }
}

module.exports = { activate, deactivate };
