const { Plugin, ItemView, WorkspaceLeaf, Setting, PluginSettingTab, Notice, Modal } = require('obsidian');
const path = require('path');
const fs = require('fs');

const VIEW_TYPE = 'vibecodingsop-view';
// 固定端口：保证 origin 稳定；同一台电脑只能有一个服务监听 14729。
const VCSOP_PORT = 14729;
const START_TIMEOUT_MS = 10000;
const STOP_GRACE_MS = 5000;
const SERVICE_NOT_STARTED = 'VibeCodingSOP 服务尚未启动。请先保存未保存内容，再在“设置 → 社区插件选项 → VibeCodingSOP”中点击“启动服务”。';

function errorText(err) {
  return err && err.message ? err.message : String(err || '未知错误');
}

function normalizeDataDir(value) {
  // 2026-12-24：允许“.”表示 Vault 根；空值用默认 EdPau3。
  // 只接受 Vault 内相对路径：绝对路径与 “..” 一律回退默认值（避免数据落到 Vault 外）。
  let v = String(value || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
  if (!v) return 'EdPau3';
  if (v === '.') return '.';
  if (v.startsWith('/') || /^[A-Za-z]:/.test(v) || v.split('/').some(s => s === '..')) {
    console.warn('[VibeCodingSOP] 数据目录只能是 Vault 内的相对路径，已回退为 EdPau3：' + value);
    return 'EdPau3';
  }
  return v;
}
// 实际数据根 = <Vault>/<数据目录>/vcsop（数据目录为“.”时 = <Vault>/vcsop）
function dataRootOf(vaultPath, dataDir) {
  const d = normalizeDataDir(dataDir);
  return d === '.' ? path.join(vaultPath, 'vcsop') : path.join(vaultPath, d, 'vcsop');
}

// 2026-12-26 plab 一期：plab.json（<数据目录>/vcsop/plab/plab.json）是 vault 目录的唯一真实值（R8 A）。
// 本设置项“vault 目录”只是入口：修改即写入 plab.json（服务代码已加载时立即写；否则记 pending，启动服务时写）。
// 首页显示（R9 H1）：'vcsop' | 'plab'，启动服务时作为 options.home 传给 server.js；'/index.html' 与 '/plab/' 不受影响。
function normalizeHome(value) {
  return value === 'plab' ? 'plab' : 'vcsop';
}

function formatServiceError(err) {
  if (err && err.code === 'EADDRINUSE') {
    return '端口 ' + VCSOP_PORT + ' 已被占用。请先关闭另一个 VibeCodingSOP 实例（另一个 Vault、VS Code 插件或独立服务）后重试。本插件不会结束占用端口的进程。';
  }
  return errorText(err);
}

function closeIdleConnections(instance) {
  if (instance && typeof instance.closeIdleConnections === 'function') {
    try { instance.closeIdleConnections(); } catch (_) { /* 不支持/已关闭 */ }
  }
}

// 2026-12-26 plab：“浏览…”选择 vault 文件夹（Obsidian 桌面端 electron remote.dialog）。
async function pickFolder(defaultPath) {
  try {
    const electron = require('electron');
    const remote = electron && electron.remote;
    if (!remote || !remote.dialog || typeof remote.dialog.showOpenDialog !== 'function') throw new Error('当前环境没有系统文件夹对话框');
    const result = await remote.dialog.showOpenDialog({ title: '选择 plab vault 目录', properties: ['openDirectory'], defaultPath: defaultPath || undefined });
    if (!result || result.canceled || !result.filePaths || !result.filePaths.length) return '';
    return result.filePaths[0];
  } catch (err) {
    new Notice('无法打开系统文件夹对话框（' + errorText(err) + '），请手动输入 vault 目录的绝对路径', 6000);
    return '';
  }
}

function canForceClose(instance) {
  return !!(instance && typeof instance.closeAllConnections === 'function');
}

function closeUnusedInstance(instance) {
  if (!instance || !instance.listening) return;
  // 仅用于尚未交给编辑器使用的新实例；保留正常的活动连接关闭路径。
  const ignoreError = () => {};
  instance.on('error', ignoreError);
  try {
    instance.close(() => instance.removeListener('error', ignoreError));
  } catch (_) {
    instance.removeListener('error', ignoreError);
  }
  closeIdleConnections(instance);
}

class ConfirmServiceActionModal extends Modal {
  constructor(app, title, message, confirmText, resolve) {
    super(app);
    this.dialogTitle = title;
    this.message = message;
    this.confirmText = confirmText;
    this.resolveConfirm = resolve;
    this.settled = false;
  }

  settle(value) {
    if (this.settled) return;
    this.settled = true;
    this.resolveConfirm(value);
  }

  onOpen() {
    this.titleEl.setText(this.dialogTitle);
    this.contentEl.createEl('p', { text: this.message });
    const row = this.contentEl.createDiv({ cls: 'vcsop-confirm-buttons' });
    const cancel = row.createEl('button', { text: '取消' });
    const confirm = row.createEl('button', { text: this.confirmText, cls: 'mod-warning' });
    cancel.addEventListener('click', () => this.close());
    confirm.addEventListener('click', () => {
      this.settle(true);
      this.close();
    });
    cancel.focus();
  }

  onClose() {
    this.settle(false);
    this.contentEl.empty();
  }
}

function confirmServiceAction(app, title, message, confirmText) {
  return new Promise(resolve => {
    new ConfirmServiceActionModal(app, title, message, confirmText, resolve).open();
  });
}

class VibeCodingSOPView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.unsubscribeStatus = null;
    this.root = null;
    this.iframe = null;
    this.overlay = null;
    this.needsReload = true;
  }

  getViewType() { return VIEW_TYPE; }
  getDisplayText() { return 'VibeCodingSOP'; }

  async onOpen() {
    const container = this.containerEl.children[1];
    container.empty();
    container.addClass('vibecodingsop-view');
    this.root = container.createDiv({ cls: 'vcsop-view-root' });
    this.overlay = this.root.createDiv({ cls: 'vcsop-service-overlay' });
    this.overlayTitle = this.overlay.createEl('h3');
    this.overlayDetail = this.overlay.createEl('p');
    this.retryButton = this.overlay.createEl('button', { text: '启动服务', cls: 'mod-cta' });
    this.retryButton.addEventListener('click', () => {
      this.plugin.startServer().catch(() => { /* 状态订阅显示原因 */ });
    });
    this.unsubscribeStatus = this.plugin.onStatusChange(status => this.applyStatus(status));
  }

  createFrame(port) {
    if (!this.root || !this.overlay) return;
    if (this.iframe) this.iframe.remove();
    const frame = document.createElement('iframe');
    frame.className = 'vcsop-app-frame';
    frame.src = 'http://localhost:' + port;
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-downloads');
    frame.setAttribute('allow', 'clipboard-write');
    this.root.insertBefore(frame, this.overlay);
    this.iframe = frame;
    this.needsReload = false;
  }

  applyStatus(status) {
    if (!this.overlay || !this.root) return;
    if (status.state === 'running' && status.port) {
      this.overlay.addClass('is-hidden');
      if (!this.iframe || this.needsReload) this.createFrame(status.port);
      else this.iframe.removeClass('is-hidden');
      return;
    }

    this.overlay.removeClass('is-hidden');
    if (this.iframe) {
      this.iframe.addClass('is-hidden');
      this.needsReload = true;
    }
    const titles = {
      starting: '正在启动服务',
      stopping: '正在停止服务',
      stopped: '服务已停止',
      error: '服务启动失败'
    };
    this.overlayTitle.setText(titles[status.state] || '服务状态');
    let detail;
    if (status.error) detail = status.error;
    else if (status.state === 'stopping') detail = status.stopTimedOut
      ? '仍有活动请求，尚未完成关闭。请先保存并关闭打开的编辑器，再重试；也可在设置页确认强制停止。'
      : '正在等待当前请求结束，请稍候。';
    else detail = status.state === 'stopped'
      ? SERVICE_NOT_STARTED
      : '请先保存或暂存未保存内容。重新打开编辑器会重新加载页面；暂存由固定端口的 localStorage 保存，不保证画布中未保存的修改仍在。';
    this.overlayDetail.setText(detail);
    const busy = status.busy || this.plugin.unloading;
    this.retryButton.style.display = (status.state === 'stopped' || status.state === 'error') ? '' : 'none';
    this.retryButton.disabled = busy;
    this.retryButton.textContent = status.state === 'error' ? '重试启动' : '启动服务';
  }

  async onClose() {
    if (this.unsubscribeStatus) {
      this.unsubscribeStatus();
      this.unsubscribeStatus = null;
    }
    this.iframe = null;
    this.overlay = null;
    this.root = null;
  }
}

function renderInstalledVersion(containerEl, manifest) {
  new Setting(containerEl)
    .setName('插件安装版本')
    .setDesc(String(manifest && manifest.version || '未知'));
}

class VibeCodingSOPSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
    this.unsubscribeStatus = null;
  }

  cleanupStatus() {
    if (this.unsubscribeStatus) {
      this.unsubscribeStatus();
      this.unsubscribeStatus = null;
    }
  }

  hide() {
    this.cleanupStatus();
    super.hide();
  }

  createButton(parent, text, handler, primary) {
    const button = parent.createEl('button', { text: text, cls: primary ? 'mod-cta' : 'mod-warning' });
    button.addEventListener('click', () => {
      Promise.resolve().then(handler).catch(err => new Notice('VibeCodingSOP：' + errorText(err), 6000));
    });
    return button;
  }

  async confirmStop() {
    return confirmServiceAction(this.app, '停止 VibeCodingSOP 服务',
      '停止服务会中断当前页面。请先保存或暂存未保存内容。重新打开编辑器会重新加载页面，画布中尚未保存的修改可能丢失。确认停止服务？',
      '确认停止');
  }

  async confirmRestart() {
    return confirmServiceAction(this.app, '重启 VibeCodingSOP 服务',
      '重启会断开当前页面并重新加载编辑器。请先保存或暂存未保存内容；数据目录变更将在重启后生效。确认重启服务？',
      '确认重启');
  }

  async confirmForceStop() {
    return confirmServiceAction(this.app, '强制停止 VibeCodingSOP 服务',
      '服务仍在等待活动请求。强制关闭会中断尚未完成的网络请求，可能中断正在写入的操作。仅在已经保存并关闭编辑器后使用。确认强制停止？',
      '强制停止');
  }

  async copyUrl() {
    const status = this.plugin.getStatus();
    if (status.state !== 'running' || !status.port) return;
    await this.plugin.copyServerUrl();
  }

  display() {
    this.cleanupStatus();
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl('h2', { text: 'VibeCodingSOP 设置' });
    renderInstalledVersion(containerEl, this.plugin.manifest);
    containerEl.createEl('h3', { text: '服务状态与控制' });
    const card = containerEl.createDiv({ cls: 'vcsop-service-card' });
    const statusLine = card.createDiv({ cls: 'vcsop-status-line' });
    this.statusDot = statusLine.createSpan({ cls: 'vcsop-status-dot' });
    this.statusText = statusLine.createSpan({ text: '已停止' });
    this.urlRow = card.createDiv({ cls: 'vcsop-service-url' });
    this.urlValue = this.urlRow.createSpan({ text: '' });
    const copyBtn = this.urlRow.createEl('button', { text: '复制', cls: 'vcsop-small-button' });
    copyBtn.addEventListener('click', () => this.copyUrl().catch(err => new Notice(errorText(err), 5000)));
    this.workDirRow = card.createDiv({ cls: 'vcsop-service-detail' });
    this.errorEl = card.createDiv({ cls: 'vcsop-service-error' });
    this.errorEl.style.display = 'none';

    const controls = containerEl.createDiv({ cls: 'vcsop-service-controls' });
    this.openBtn = this.createButton(controls, '打开思维导图', () => this.plugin.openView(), true);
    this.startBtn = this.createButton(controls, '启动服务', async () => {
      await this.plugin.startServer();
      new Notice('VibeCodingSOP 服务已启动', 3000);
    }, true);
    this.stopBtn = this.createButton(controls, '停止服务', async () => {
      if (!await this.confirmStop()) return;
      await this.plugin.stopServer();
      new Notice('VibeCodingSOP 服务已停止', 3000);
    });
    this.restartBtn = this.createButton(controls, '重启服务', async () => {
      const status = this.plugin.getStatus();
      if (status.state === 'running' && !await this.confirmRestart()) return;
      await this.plugin.restartServer();
      new Notice('VibeCodingSOP 服务已重启', 3000);
    });
    this.forceStopBtn = this.createButton(controls, '强制停止', async () => {
      if (!await this.confirmForceStop()) return;
      await this.plugin.forceStopServer();
    });
    this.forceStopBtn.style.display = 'none';
    this.dataDirHint = containerEl.createDiv({ cls: 'setting-item-description' });

    new Setting(containerEl)
      .setName('数据目录')
      .setDesc('相对于 Vault 根目录，填“.”表示 Vault 根。全部数据（todos、historylog、library、frameworks、exports、backups、logs）保存在“数据目录/vcsop”下；修改后点“启动服务”或“重启服务”生效；不自动迁移、复制或删除旧目录。')
      .addText(text => text
        .setPlaceholder('EdPau3')
        .setValue(this.plugin.settings.dataDir)
        .onChange(value => {
          this.plugin.settings.dataDir = normalizeDataDir(value);
          this.plugin.saveData(this.plugin.settings).then(() => {
            if (this.statusText) this.renderStatus(this.plugin.getStatus());
          }).catch(err => new Notice('保存设置失败：' + errorText(err), 6000));
        }));

    this.unsubscribeStatus = this.plugin.onStatusChange(status => this.renderStatus(status));

    // 2026-12-26 plab 一期：“plab 知识库”卡片（vault 目录 / 首页显示 / 站点地址）
    containerEl.createEl('h3', { text: 'plab 知识库' });
    new Setting(containerEl)
      .setName('vault 目录')
      .setDesc('plab 站点的 Markdown vault（绝对路径；留空 = 默认 <数据目录>/vcsop/plab-vault）。修改写入数据目录下的 vcsop/plab/plab.json（网页端设置页也读写这一份），升级插件不会覆盖 vault 内容；切换后需在网页端“设置 → 配置 → plab 知识库”点“重建导航缓存”（或重启服务）。正式使用请放在项目外。')
      .addText(text => text
        .setPlaceholder('留空 = 默认')
        .setValue(String(this.plugin.settings.plabVaultDir || ''))
        .onChange(value => { this.pendingPlabVault = value.trim(); }))
      .addButton(button => button.setButtonText('浏览…').onClick(async () => {
        const picked = await pickFolder(String(this.plugin.settings.plabVaultDir || ''));
        if (!picked) return;
        this.pendingPlabVault = null;
        await this.plugin.setPlabVaultDir(picked);
        this.display();
        new Notice('plab vault 目录已保存：' + picked + '（重建导航缓存或重启服务后生效）', 5000);
      }))
      .addButton(button => button.setButtonText('保存').setCta().onClick(async () => {
        const value = this.pendingPlabVault == null ? String(this.plugin.settings.plabVaultDir || '') : this.pendingPlabVault;
        this.pendingPlabVault = null;
        await this.plugin.setPlabVaultDir(value);
        this.display();
        new Notice('plab vault 目录已保存' + (value ? '：' + value : '（恢复默认）') + '（重建导航缓存或重启服务后生效）', 5000);
      }))
      // 2026-12-27 第 5 批 L-5：恢复默认（写回 plab.json 的默认绝对路径；Mac 部署时点“浏览…”改到项目外）
      .addButton(button => button.setButtonText('恢复默认').onClick(async () => {
        this.pendingPlabVault = null;
        await this.plugin.setPlabVaultDir('');
        this.display();
        new Notice('plab vault 目录已恢复默认：<数据目录>/vcsop/plab-vault（重建导航缓存或重启服务后生效）', 5000);
      }));
    this.plabInfoEl = containerEl.createDiv({ cls: 'setting-item-description' });
    new Setting(containerEl)
      .setName('首页显示')
      .setDesc('打开 http://localhost:' + VCSOP_PORT + '/ 时显示的内容。修改后点“重启服务”生效；思维导图页始终可用 /index.html。')
      .addDropdown(dropdown => dropdown
        .addOption('vcsop', '思维导图主页')
        .addOption('plab', 'plab 知识库主页')
        .setValue(normalizeHome(this.plugin.settings.home))
        .onChange(async value => {
          this.plugin.settings.home = normalizeHome(value);
          try { await this.plugin.saveData(this.plugin.settings); } catch (err) { new Notice('保存设置失败：' + errorText(err), 6000); return; }
          if (this.statusText) this.renderStatus(this.plugin.getStatus());
        }));
    new Setting(containerEl)
      .setName('站点地址')
      .setDesc('http://localhost:' + VCSOP_PORT + '/plab/（服务运行时可点击打开）')
      .addButton(button => button.setButtonText('在浏览器中打开').onClick(() => {
        const status = this.plugin.getStatus();
        if (status.state !== 'running' || !status.port) { new Notice('请先启动服务', 4000); return; }
        try { window.open('http://localhost:' + status.port + '/plab/', '_blank'); } catch (_) { new Notice('http://localhost:' + status.port + '/plab/', 8000); }
      }));
    this.renderPlabInfo();
  }

  renderPlabInfo() {
    if (!this.plabInfoEl) return;
    const v = String(this.plugin.settings.plabVaultDir || '');
    this.plabInfoEl.setText(v ? ('当前设置：' + v) : '当前设置：留空（默认 <数据目录>/vcsop/plab-vault）。实际生效值见 plab.json。');
  }

  renderStatus(status) {
    if (!this.statusDot) return;
    const labels = {
      starting: '启动中', running: '运行中', stopped: '已停止',
      stopping: '停止中', error: '启动失败'
    };
    this.statusDot.className = 'vcsop-status-dot ' + status.state;
    this.statusText.setText(labels[status.state] || '未知状态');
    const showUrl = status.state === 'running' && !!status.port;
    this.urlRow.style.display = showUrl ? 'flex' : 'none';
    if (showUrl) this.urlValue.setText('http://localhost:' + status.port);
    this.workDirRow.setText('数据根（数据目录/vcsop）：' + (status.workDir || this.plugin.getWorkDir()));
    this.errorEl.setText(status.error || '');
    this.errorEl.style.display = status.error ? '' : 'none';
    const busy = status.busy || this.plugin.unloading;
    this.openBtn.disabled = !!this.plugin.unloading;
    this.startBtn.style.display = (status.state === 'stopped' || status.state === 'error') ? '' : 'none';
    this.startBtn.disabled = busy;
    this.stopBtn.style.display = status.state === 'running' ? '' : 'none';
    this.stopBtn.disabled = busy;
    this.restartBtn.style.display = status.state === 'running' ? '' : 'none';
    this.restartBtn.disabled = busy;
    this.forceStopBtn.style.display = status.state === 'stopping' && status.stopTimedOut ? '' : 'none';
    this.forceStopBtn.disabled = !status.forceSupported || !!this.plugin.unloading;
    if (status.state === 'stopping' && status.stopTimedOut && !status.forceSupported) {
      this.dataDirHint.setText('当前 Obsidian 运行时无法强制关闭连接。请保存并关闭编辑器；如仍无法完成，请重新加载插件或重启应用。');
    } else if (status.needsRestart) {
      this.dataDirHint.setText('数据目录已修改，请点“重启服务”后生效。');
    } else {
      this.dataDirHint.setText('关闭思维导图视图不会停止后台服务；可随时从这里停止或重启。');
    }
  }
}

module.exports = class VibeCodingSOPPlugin extends Plugin {
  initializeRuntime() {
    this.serverState = 'stopped';
    this.serverPort = null;
    this.serverInstance = null;
    this.serverModule = null;
    this.startPromise = null;
    this.stopPromise = null;
    this.stopTimer = null;
    this.stopResolve = null;
    this.stopFinalized = false;
    this.stopTimedOut = false;
    this.stopKeepError = false;
    this.statusListeners = new Set();
    this.lastError = '';
    this.activeWorkDir = '';
    this.activeDataDir = '';
    this.unloading = false;
    this.onServerErrorBound = err => this.handleRuntimeError(err);
    this.onServerClosedBound = () => this.handleUnexpectedClose();
  }

  async onload() {
    this.initializeRuntime();
    console.log('VibeCodingSOP 插件加载中...');
    try {
      await this.loadSettings();
    } catch (err) {
      this.settings = { dataDir: 'EdPau3', home: 'vcsop', plabVaultDir: '' };
      this.lastError = '读取设置失败：' + errorText(err);
      console.error('VibeCodingSOP 读取设置失败:', err);
    }

    // 启动 Obsidian 只注册入口，不创建视图、不启动服务。
    this.registerView(VIEW_TYPE, leaf => new VibeCodingSOPView(leaf, this));
    const ribbonIcon = this.addRibbonIcon('git-branch', 'VibeCodingSOP', () => {
      this.openView().catch(err => console.error('VibeCodingSOP 打开视图失败:', err));
    });
    try {
      const iconPath = path.join(this.getPluginDir(), 'assets', 'icon-logo.png');
      if (fs.existsSync(iconPath)) {
        const ext = path.extname(iconPath).replace('.', '') || 'png';
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/' + ext;
        const base64 = 'data:' + mime + ';base64,' + fs.readFileSync(iconPath).toString('base64');
        ribbonIcon.empty();
        const img = document.createElement('img');
        img.src = base64;
        img.style.width = '20px';
        img.style.height = '20px';
        img.style.display = 'block';
        ribbonIcon.appendChild(img);
      }
    } catch (err) {
      console.warn('加载自定义 Ribbon 图标失败:', errorText(err));
    }
    this.addCommand({
      id: 'open-vibecodingsop',
      name: '打开 VibeCodingSOP',
      callback: () => this.openView().catch(err => console.error('VibeCodingSOP 打开视图失败:', err))
    });
    this.addSettingTab(new VibeCodingSOPSettingTab(this.app, this));
    console.log('VibeCodingSOP 插件加载完成，服务未自动启动；请到设置页手动启动。');
  }

  async loadSettings() {
    const saved = await this.loadData();
    this.settings = Object.assign({ dataDir: 'EdPau3', home: 'vcsop', plabVaultDir: '' }, saved || {});
    this.settings.dataDir = normalizeDataDir(this.settings.dataDir);
    this.settings.home = normalizeHome(this.settings.home);
    this.settings.plabVaultDir = String(this.settings.plabVaultDir || '').trim();
  }

  // 2026-12-26 plab：把“vault 目录”写入当前数据目录的 plab.json（R8 A）。
  // server.js 已加载时用 _internal.plabConfig.save（与当前服务数据目录相同时同时切换控制器 vault）；
  // 未加载时记 pendingPlab，启动服务时在 startServer 前写入。
  async setPlabVaultDir(dir) {
    const value = String(dir || '').trim();
    const api = this.serverModule && this.serverModule._internal && this.serverModule._internal.plabConfig;
    const error = value && (api && typeof api.validate === 'function'
      ? api.validate(value)
      : ((process.platform !== 'win32' && /^[A-Za-z]:[\\/]/.test(value)) || (process.platform === 'win32' && /^\/(?!\/)/.test(value))
        ? 'vault 目录来自另一个操作系统，请选择当前电脑上的目录'
        : ''));
    if (error) throw new Error(error);
    this.settings.plabVaultDir = value;
    try { await this.saveData(this.settings); } catch (err) { console.warn('[VibeCodingSOP] 保存 plab 设置失败：', errorText(err)); }
    this.pendingPlab = Object.assign({}, this.pendingPlab, { vaultDir: this.settings.plabVaultDir });
    this.flushPlabSettings();
  }

  flushPlabSettings() {
    if (!this.pendingPlab || !this.serverModule) return false;
    const api = this.serverModule._internal && this.serverModule._internal.plabConfig;
    if (!api || typeof api.save !== 'function') return false;
    try {
      api.save(this.pendingPlab, this.getWorkDir());
      console.log('[VibeCodingSOP] 已写入 plab.json：', JSON.stringify(this.pendingPlab), '->', this.getWorkDir());
      this.pendingPlab = null;
      return true;
    } catch (err) {
      console.warn('[VibeCodingSOP] 写入 plab.json 失败（启动服务时重试）：', errorText(err));
      return false;
    }
  }

  getPluginDir() {
    let vaultPath = '';
    const adapter = this.app.vault.adapter;
    if (adapter && adapter.basePath) vaultPath = adapter.basePath;
    else if (adapter && adapter.getBasePath) vaultPath = adapter.getBasePath();
    return path.join(vaultPath, '.obsidian', 'plugins', this.manifest.id);
  }

  getVaultPath() {
    let vaultPath = '';
    const adapter = this.app.vault.adapter;
    if (adapter && adapter.basePath) vaultPath = adapter.basePath;
    else if (adapter && adapter.getBasePath) vaultPath = adapter.getBasePath();
    return vaultPath;
  }

  getDataDirPath() {
    const vaultPath = this.getVaultPath();
    const d = normalizeDataDir(this.settings.dataDir);
    return d === '.' ? vaultPath : path.join(vaultPath, d);
  }

  getWorkDir() {
    return dataRootOf(this.getVaultPath(), this.settings.dataDir);
  }

  getStatus() {
    return {
      state: this.serverState,
      port: this.serverState === 'running' ? this.serverPort : null,
      workDir: this.activeWorkDir || this.getWorkDir(),
      activeDataDir: this.activeDataDir,
      currentDataDir: this.settings.dataDir,
      needsRestart: !!this.activeDataDir && this.activeDataDir !== this.settings.dataDir &&
        this.serverState !== 'stopped',
      busy: !!this.startPromise || !!this.stopPromise,
      error: this.lastError,
      stopTimedOut: this.stopTimedOut,
      forceSupported: canForceClose(this.serverInstance)
    };
  }

  notifyStatus() {
    if (this.unloading) return;
    const status = this.getStatus();
    this.statusListeners.forEach(listener => {
      try { listener(status); } catch (err) { console.warn('VibeCodingSOP 状态更新失败:', err); }
    });
  }

  onStatusChange(listener) {
    this.statusListeners.add(listener);
    try { listener(this.getStatus()); } catch (err) { console.warn('VibeCodingSOP 状态监听失败:', err); }
    return () => this.statusListeners.delete(listener);
  }

  waitForListening(instance) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let timer = null;
      const cleanup = () => {
        if (timer) { clearTimeout(timer); timer = null; }
        instance.removeListener('listening', onListening);
        instance.removeListener('error', onError);
      };
      const finish = (err, port) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (err) reject(err); else resolve(port);
      };
      const onListening = () => {
        try {
          const addr = instance.address();
          finish(null, addr && addr.port ? addr.port : VCSOP_PORT);
        } catch (err) { finish(err); }
      };
      const onError = err => finish(err);
      instance.on('listening', onListening);
      instance.on('error', onError);
      timer = setTimeout(() => finish(new Error('HTTP Server 启动超时（10 秒）')), START_TIMEOUT_MS);
      if (timer.unref) timer.unref();
      if (instance.listening) onListening();
    });
  }

  startServer() {
    if (this.unloading) return Promise.reject(new Error('插件正在卸载'));
    if (this.startPromise) return this.startPromise;
    if (this.serverState === 'running' && this.serverInstance && this.serverInstance.listening) {
      return Promise.resolve(this.serverPort);
    }
    const pending = (async () => {
      if (this.stopPromise) await this.stopPromise;
      if (this.unloading) throw new Error('插件正在卸载');
      if (this.serverState === 'running' && this.serverInstance && this.serverInstance.listening) {
        return this.serverPort;
      }
      if (this.serverInstance) throw new Error('服务正在清理，请稍后重试');
      return this.startServerInternal();
    })();
    this.startPromise = pending;
    const clear = () => {
      if (this.startPromise === pending) {
        this.startPromise = null;
        this.notifyStatus();
      }
    };
    pending.then(clear, clear);
    return pending;
  }

  async startServerInternal() {
    this.activeWorkDir = this.getWorkDir();
    this.activeDataDir = this.settings.dataDir;
    this.serverState = 'starting';
    this.lastError = '';
    this.notifyStatus();
    let instance = null;
    try {
      fs.mkdirSync(this.activeWorkDir, { recursive: true });
      process.env.MD2MIND_LOG_LEVEL = 'silent';
      const serverPath = path.join(this.getPluginDir(), 'server.js');
      if (!fs.existsSync(serverPath)) {
        throw new Error('未找到 server.js：' + serverPath + '。请停止插件并备份数据后，复制 release/vibecodingsop/ 的完整内容；不要只复制 main.js 和 styles.css。');
      }
      // Obsidian 的自定义 require 不支持 require.resolve/require.cache。
      // 代码只加载一次，数据目录通过 startServer 的第二个参数显式切换。
      if (!this.serverModule) this.serverModule = require(serverPath);
      // 2026-12-26 plab：宿主设置“vault 目录”写 plab.json；首页显示作为 options.home 传入
      if (!this.flushPlabSettings() && this.pendingPlab && this.pendingPlab.vaultDir != null) {
        try { this.serverModule._internal.plabConfig.save(this.pendingPlab, this.activeWorkDir); this.pendingPlab = null; } catch (err) { console.warn('[VibeCodingSOP] 写入 plab.json 失败：', errorText(err)); }
      }
      instance = this.serverModule.startServer(VCSOP_PORT, this.activeWorkDir, { home: normalizeHome(this.settings.home) });
      this.serverInstance = instance;
      // 上一轮停止的终态标记不能沿用到新实例，否则意外 close 会被忽略。
      this.stopFinalized = false;
      this.stopTimedOut = false;
      this.stopKeepError = false;
      const port = await this.waitForListening(instance);
      if (this.unloading) {
        throw new Error('插件正在卸载');
      }
      this.serverPort = port;
      instance.on('error', this.onServerErrorBound);
      instance.on('close', this.onServerClosedBound);
      try {
        this.ensurePromptDefaults();
      } catch (err) {
        console.warn('复制默认 Prompt 模板失败（服务仍可用）:', errorText(err));
      }
      this.serverState = 'running';
      this.notifyStatus();
      console.log('VibeCodingSOP Server 已启动，端口:', port, '工作目录:', this.activeWorkDir);
      return port;
    } catch (err) {
      // 文件缺失/模块加载失败时 instance 仍为 null，不能直接调用 removeListener。
      if (instance && this.serverInstance === instance) {
        instance.removeListener('error', this.onServerErrorBound);
        instance.removeListener('close', this.onServerClosedBound);
        this.serverInstance = null;
        this.serverPort = null;
      }
      closeUnusedInstance(instance);
      const message = formatServiceError(err);
      if (!this.unloading) {
        this.serverState = 'error';
        this.lastError = message;
        this.notifyStatus();
      }
      throw err instanceof Error ? err : new Error(message);
    }
  }

  handleRuntimeError(err) {
    if (this.unloading) return;
    const message = formatServiceError(err);
    if (this.serverState === 'running') {
      this.lastError = message;
      this.serverState = 'error';
      this.notifyStatus();
      this.stopServer({ keepError: true }).catch(stopErr => console.error('关闭异常服务失败:', stopErr));
    }
  }

  handleUnexpectedClose() {
    if (this.stopFinalized || this.serverState !== 'running') return;
    this.serverInstance = null;
    this.serverPort = null;
    this.lastError = '服务已关闭，请重试启动';
    this.serverState = 'error';
    this.notifyStatus();
  }

  stopServer(options) {
    options = options || {};
    if (this.stopPromise) return this.stopPromise;
    let resolveStop;
    const promise = new Promise(resolve => { resolveStop = resolve; });
    this.stopPromise = promise;
    this.stopResolve = resolveStop;
    const run = async () => {
      const pendingStart = this.startPromise;
      if (pendingStart) {
        try { await pendingStart; } catch (_) { /* 启动失败由状态页显示 */ }
      }
      const instance = this.serverInstance;
      if (!instance) {
        this.serverPort = null;
        if (!this.unloading && !options.keepError) {
          this.serverState = 'stopped';
          this.lastError = '';
        }
        this.notifyStatus();
        this.finishStop();
        return;
      }
      this.serverState = 'stopping';
      this.stopFinalized = false;
      this.stopTimedOut = false;
      this.stopKeepError = !!options.keepError;
      if (!options.keepError) this.lastError = '';
      this.notifyStatus();
      this.stopTimer = setTimeout(() => {
        if (this.stopFinalized || this.unloading) return;
        this.stopTimedOut = true;
        this.lastError = '服务停止尚未完成：仍有活动请求或连接。请先保存并关闭打开的编辑器，再重试；也可确认后强制停止。';
        this.notifyStatus();
      }, STOP_GRACE_MS);
      if (this.stopTimer.unref) this.stopTimer.unref();
      const finish = () => this.finalizeStop(instance);
      try { instance.close(finish); } catch (_) { finish(); }
      closeIdleConnections(instance);
    };
    run().catch(err => {
      console.error('VibeCodingSOP 停止服务失败:', err);
      this.lastError = '停止服务失败：' + errorText(err);
      if (!this.unloading) {
        this.serverState = 'error';
        this.notifyStatus();
      }
      this.finishStop();
    });
    promise.then(() => {
      if (this.stopPromise === promise) {
        this.stopPromise = null;
        this.notifyStatus();
      }
    });
    return promise;
  }

  finalizeStop(instance) {
    if (this.stopFinalized) return;
    this.stopFinalized = true;
    if (this.stopTimer) { clearTimeout(this.stopTimer); this.stopTimer = null; }
    if (this.serverInstance === instance) {
      instance.removeListener('error', this.onServerErrorBound);
      instance.removeListener('close', this.onServerClosedBound);
      this.serverInstance = null;
      this.serverPort = null;
    }
    this.stopTimedOut = false;
    const keepError = this.stopKeepError;
    this.stopKeepError = false;
    if (!this.unloading) {
      this.serverState = keepError && this.lastError ? 'error' : 'stopped';
      if (!keepError) this.lastError = '';
      this.notifyStatus();
    }
    this.finishStop();
  }

  finishStop() {
    const resolve = this.stopResolve;
    this.stopResolve = null;
    if (resolve) resolve();
  }

  async forceStopServer() {
    if (!this.serverInstance || !this.stopPromise || !this.stopTimedOut) return;
    if (!canForceClose(this.serverInstance)) {
      throw new Error('当前 Obsidian 运行时无法强制关闭连接，请重载插件或重启应用');
    }
    this.lastError = '正在强制关闭活动连接，请等待关闭完成。';
    this.notifyStatus();
    try {
      this.serverInstance.closeAllConnections();
      closeIdleConnections(this.serverInstance);
    } catch (err) {
      this.lastError = '强制停止失败：' + errorText(err) + '。请关闭打开的编辑器，或重新加载插件。';
      this.notifyStatus();
      throw err;
    }
    // 仍然等待 close 回调，不能把“强制关闭”直接当成服务已停止。
  }

  async restartServer() {
    if (this.serverState === 'running' || this.serverInstance || this.stopPromise) {
      await this.stopServer();
    }
    return this.startServer();
  }

  async copyServerUrl() {
    const url = 'http://localhost:' + this.serverPort;
    if (!this.serverPort || this.serverState !== 'running') throw new Error('服务未运行');
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('当前环境没有剪贴板接口');
      await navigator.clipboard.writeText(url);
      new Notice('地址已复制：' + url, 3000);
    } catch (err) {
      throw new Error('复制失败，请手动复制：' + url + '（' + errorText(err) + '）');
    }
  }

  ensurePromptDefaults() {
    const pluginDir = this.getPluginDir();
    const workDir = this.getWorkDir();
    // 2026-12-24：默认内容来自插件包内 seeds/library（server.js 启动时也会只补缺失地补齐 seeds/）。
    const srcLibraryDir = path.join(pluginDir, 'seeds', 'library');
    const destLibraryDir = path.join(workDir, 'library');
    if (!fs.existsSync(srcLibraryDir)) {
      console.warn('[VibeCodingSOP] 插件缺少 seeds/library/ 默认库，跳过复制');
      return;
    }
    fs.mkdirSync(destLibraryDir, { recursive: true });
    const files = ['promptTemplateConfig.json', 'promptTemplateLibrary.json'];
    for (const name of files) {
      const src = path.join(srcLibraryDir, name);
      const dest = path.join(destLibraryDir, name);
      if (fs.existsSync(src) && !fs.existsSync(dest)) fs.copyFileSync(src, dest);
    }
    for (const dir of ['llm-instructions', 'rules', 'general', 'snippets']) {
      const srcDir = path.join(srcLibraryDir, dir);
      if (!fs.existsSync(srcDir)) continue;
      const destDir = path.join(destLibraryDir, dir);
      fs.mkdirSync(destDir, { recursive: true });
      for (const file of fs.readdirSync(srcDir)) {
        if (!file.endsWith('.md')) continue;
        const dest = path.join(destDir, file);
        if (!fs.existsSync(dest)) fs.copyFileSync(path.join(srcDir, file), dest);
      }
    }
    try {
      const helperPath = path.join(pluginDir, 'js', 'library-defaults.js');
      if (!fs.existsSync(helperPath)) throw new Error('插件缺少 js/library-defaults.js');
      const helper = require(helperPath);
      const merged = helper.mergeDefaultDeckInstructions(
        path.join(srcLibraryDir, 'promptTemplateLibrary.json'),
        path.join(destLibraryDir, 'promptTemplateLibrary.json'),
        path.join(workDir, 'backups', 'library')
      );
      if (!merged.ok) throw new Error(merged.error);
    } catch (err) {
      console.warn('[VibeCodingSOP] 补齐内置 Library 失败（服务仍可用）：', errorText(err));
    }

  }

  async openView() {
    const { workspace } = this.app;
    const status = this.getStatus();
    if (status.state === 'stopped' || status.state === 'error') {
      const errorDetail = status.state === 'error' && status.error ? '\n' + status.error : '';
      new Notice(SERVICE_NOT_STARTED + errorDetail, 8000);
      // 已有视图只回到可见位置，显示状态卡；不重试启动。
      const existing = workspace.getLeavesOfType(VIEW_TYPE)[0];
      if (existing) workspace.revealLeaf(existing);
      return;
    }
    let leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) leaf = workspace.getLeaf(true);
    await leaf.setViewState({ type: VIEW_TYPE, active: true });
    workspace.revealLeaf(leaf);
  }

  onunload() {
    this.unloading = true;
    this.statusListeners.clear();
    this.stopServer().catch(err => console.warn('VibeCodingSOP 卸载时关闭服务失败:', err));
  }
};

// 仅供本地自动测试读取真实视图生命周期，不影响 Obsidian 的插件默认导出。
Object.defineProperty(module.exports, '_testing', {
  value: { VibeCodingSOPView, VibeCodingSOPSettingTab, renderInstalledVersion },
  enumerable: false,
});
