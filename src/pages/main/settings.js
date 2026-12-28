// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { clientLog } from '../../core/logger.js';
import { showToastMsg } from '../../core/ui/toast.js';
import { saveFileWithBackup } from './files.js';
import { addLog } from './logs.js';
import { closeSettingsPanel } from './modals.js';
import { S } from './state.js';
import { applyLineNumbersVisible } from '../../core/lineNumbers.js';
// 2026-12-27 第 8 轮批次 4（B1）：以下 4 个模块改为懒加载（切到“配置”页签才加载），见 settingsLazy.js：
//   libraryConfig / frameworkConfig / scenarioConfig（三个分组卡片）+ voice2mdSettings；plabPanel 改经 panelRegistry 打开。
import { isSettingsConfigLoaded, isSettingsVoice2mdLoaded, setSettingsConfigRefresher, settingsConfigModules, settingsVoice2mdModule } from './settingsLazy.js';
import { openPanel } from './panelRegistry.js';
// 设置项与处理函数的挂接：state.js 是叶子模块（不导入其他页面模块），
// 否则 state→settings→logs/md/files→state 会在模块加载期读取尚未初始化的 S（TDZ 报错）。
S.SETTINGS_SELECTS.forEach(function (it) {
    if (it.key === 'md_font_size') it.apply = applyFontSize;
    else if (it.key === 'md_theme') it.apply = applyTheme;
    else if (it.key === 'md_node_width' || it.key === 'md_h_gap' || it.key === 'md_v_gap') it.apply = applyLayoutFromSettings;
});

function readSetting(key) {
    try { var v = localStorage.getItem(key); return (v === null || v === undefined || v === '') ? '' : v; } catch (e) { return ''; }
  }

function writeSetting(key, val) {
    try { localStorage.setItem(key, String(val)); } catch (e) {}
  }

function applyFontSize(size) {
    document.body.classList.remove('vcsop-font-12', 'vcsop-font-14');
    if (size === '12') document.body.classList.add('vcsop-font-12');
    else if (size === '14') document.body.classList.add('vcsop-font-14');
  }

function applyTheme(theme) {
    document.body.classList.toggle('vcsop-light', theme === 'light');
  }

function applyLayoutFromSettings() {
    if (window.vcsopLayout && typeof window.vcsopLayout.set === 'function') {
      window.vcsopLayout.set({
        nodeW: parseInt(readSetting('md_node_width') || '130', 10),
        hGap: parseInt(readSetting('md_h_gap') || '60', 10),
        vGap: parseInt(readSetting('md_v_gap') || '16', 10)
      });
    }
  }

function applyBodyDefault() {
    var module = document.getElementById('nodeBodyModule');
    var btn = document.getElementById('toggleBodyBtn');
    if (!module || !btn) return;
    var bodyOpenSetting = readSetting('md_body_open');
    var open = (bodyOpenSetting === '') ? true : bodyOpenSetting === '1'; // 2026-12-18 默认展开；用户显式选过则以设置为准
    module.classList.toggle('collapsed', !open);
    btn.setAttribute('data-tooltip', open ? '折叠正文' : '展开正文');
    btn.querySelector('img').src = open ? 'assets/icon-infobar-reduce.png' : 'assets/icon-infobar-add.png';
    btn.querySelector('img').alt = open ? '折叠' : '展开';
    btn.querySelector('.toast').textContent = open ? '折叠正文' : '展开正文';
  }

function copyTextToClipboard(text) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        showToastMsg(ok ? '已复制日志路径' : '复制失败，请手动复制');
      } catch (e) { showToastMsg('复制失败，请手动复制'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function() { showToastMsg('已复制日志路径'); }, fallback);
    } else fallback();
  }

function closeLogViewer() { var ov = document.getElementById('logViewerOverlay'); if (ov) ov.classList.remove('open'); }

function pad2(n) { return (n < 10 ? '0' : '') + n; }

function formatLogTime(iso) {
    var d = new Date(iso);
    if (!iso || d.getTime() !== d.getTime()) return String(iso || '').replace('T', ' ').slice(0, 19);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
}

function loadLogViewer() {
    var body = document.getElementById('logViewerBody');
    if (!body) return;
    body.textContent = '加载中…';
    fetch('/api/log/tail?stream=' + S.logViewerStream + '&lines=200')
      .then(function(r) { return r.json(); })
      .then(function(res) {
        document.getElementById('logViewerPath').textContent = (res && res.file) || '';
        var arr = (res && res.lines) || [];
        if (!arr.length) { body.textContent = '(日志为空：尚无记录)'; return; }
        body.textContent = arr.map(function(line) {
          try {
            var o = JSON.parse(line);
            var d = o.data && o.data !== 'null' ? (' ' + o.data) : '';
            return formatLogTime(o.t) + ' [' + (o.level || '') + '] ' + (o.msg || '') + d;
          } catch (e) { return line; }
        }).join('\n');
        body.scrollTop = body.scrollHeight;
      })
      .catch(function(e) { body.textContent = '读取失败：' + e.message; });
  }

function showLogViewer(stream) {
    if (!S.logViewerBuilt) {
      var ov = document.createElement('div');
      ov.id = 'logViewerOverlay';
      ov.className = 'log-viewer-overlay';
      ov.innerHTML = '<div class="log-viewer-panel" role="dialog" aria-modal="true">' +
        '<div class="log-viewer-header"><span id="logViewerTitle">日志</span><div class="log-viewer-actions">' +
        '<button class="settings-btn" id="logViewerRefresh">刷新</button>' +
        '<button class="settings-btn" id="logViewerClose">关闭</button></div></div>' +
        '<div class="log-viewer-path" id="logViewerPath"></div>' +
        '<pre class="log-viewer-body" id="logViewerBody"></pre></div>';
      document.body.appendChild(ov);
      ov.addEventListener('click', function(e) { if (e.target === ov) closeLogViewer(); });
      document.getElementById('logViewerClose').addEventListener('click', closeLogViewer);
      document.getElementById('logViewerRefresh').addEventListener('click', loadLogViewer);
      document.addEventListener('keydown', function(e) { if (e.key === 'Escape' && ov.classList.contains('open')) closeLogViewer(); });
      S.logViewerBuilt = true;
    }
    S.logViewerStream = stream === 'client' ? 'client' : 'server';
    document.getElementById('logViewerTitle').textContent = (S.logViewerStream === 'client' ? 'client.log' : 'server.log') + '（最近 200 行）';
    document.getElementById('logViewerOverlay').classList.add('open');
    loadLogViewer();
  }

// L 阶段（2026-12-23）：“配置”页——Optimization“工作目录（可读写）配置”文件树根目录。
// 存 config.json 的 optimizationTreeDir（留空 = 默认服务工作目录）；相对路径按服务工作目录解析，绝对路径原样使用。
function renderOptTreeInfo(info) {
    var input = document.getElementById('settingsOptTreeInput');
    var resolved = document.getElementById('settingsOptTreeResolved');
    if (!info) return;
    if (input) { input.value = info.configured || ''; input.placeholder = '留空 = 默认工作目录（' + (info.defaultRoot || '') + '）'; }
    if (resolved) resolved.textContent = (info.root || '') + (info.exists === false ? '（目录不存在）' : '') + (info.isDefault ? '（默认）' : '');
  }
function loadOptTreeInfo() {
    if (!document.getElementById('settingsOptTreeInput')) return;
    fetch('/api/config/optimization-tree').then(function(r) { return r.json(); })
      .then(renderOptTreeInfo)
      .catch(function(e) { var el = document.getElementById('settingsOptTreeResolved'); if (el) el.textContent = '读取失败：' + e.message; });
  }
function saveOptTreePath(path) {
    fetch('/api/config/optimization-tree', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: path })
    })
      .then(function(r) { return r.json().then(function(j) { return { ok: r.ok, j: j }; }); })
      .then(function(res) {
        if (!res.ok || res.j.error) { showToastMsg('保存失败：' + (res.j.message || res.j.error || '未知错误')); return; }
        renderOptTreeInfo(res.j);
        var note = document.getElementById('settingsOptTreeNote');
        if (note) note.textContent = '已保存：' + res.j.root + '。重新打开 Optimization 页面后生效（写入 config.json，重启后保持）。';
        showToastMsg('工作目录路径已保存');
        // 已打开的 Optimization iframe 立即重新读取文件树（未打开时下次加载自然读取）。
        document.querySelectorAll('iframe').forEach(function(fr) {
          try { fr.contentWindow && fr.contentWindow.postMessage({ type: 'RELOAD_FILE_TREE' }, '*'); } catch (_) {}
        });
        if (S.currentFileName) addLog(S.currentFileName, 'success', 'Optimization 工作目录路径已更新：' + res.j.root);
      })
      .catch(function() { showToastMsg('保存失败：网络错误'); });
  }
function initOptTreeConfig() {
    var saveBtn = document.getElementById('settingsOptTreeSaveBtn');
    var resetBtn = document.getElementById('settingsOptTreeResetBtn');
    var input = document.getElementById('settingsOptTreeInput');
    if (!saveBtn || !resetBtn || !input) return;
    saveBtn.addEventListener('click', function() { saveOptTreePath(input.value.trim()); });
    resetBtn.addEventListener('click', function() { input.value = ''; saveOptTreePath(''); });
    input.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); saveOptTreePath(input.value.trim()); } });
  }

// 2026-12-25 DeckScript：“面向对象脚本工作目录”（config.json 的 deckScriptDir；留空 = <数据目录>/vcsop/deckscript）。
function renderDeckScriptDirInfo(info) {
    var input = document.getElementById('settingsDeckScriptDirInput');
    var resolved = document.getElementById('settingsDeckScriptDirResolved');
    if (!info) return;
    if (input) { input.value = info.configured || ''; input.placeholder = '留空 = 默认目录（' + (info.defaultRoot || '') + '）'; }
    if (resolved) resolved.textContent = (info.root || '') + (info.exists === false ? '（目录不存在，打开 DeckScript 时自动创建）' : '') + (info.isDefault ? '（默认）' : '');
  }
function loadDeckScriptDirInfo() {
    if (!document.getElementById('settingsDeckScriptDirInput')) return;
    fetch('/api/config/deckscript-dir').then(function(r) { return r.json(); })
      .then(renderDeckScriptDirInfo)
      .catch(function(e) { var el = document.getElementById('settingsDeckScriptDirResolved'); if (el) el.textContent = '读取失败：' + e.message; });
  }
function saveDeckScriptDirPath(p) {
    fetch('/api/config/deckscript-dir', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: p })
    })
      .then(function(r) { return r.json().then(function(j) { return { ok: r.ok, j: j }; }); })
      .then(function(res) {
        if (!res.ok || res.j.error) { showToastMsg('保存失败：' + (res.j.message || res.j.error || '未知错误')); return; }
        renderDeckScriptDirInfo(res.j);
        var note = document.getElementById('settingsDeckScriptDirNote');
        if (note) note.textContent = '已保存：' + res.j.root + '（写入 config.json，重启后保持）。DeckScript 页的“面向对象脚本工作目录”立即重新读取；页面上“打开”的其他文件夹只是临时浏览。';
        showToastMsg('面向对象脚本工作目录已保存');
        var fr = document.getElementById('deckscriptIframe');
        if (fr && fr.getAttribute('src') && fr.contentWindow) { try { fr.contentWindow.postMessage({ type: 'RELOAD_DECKSCRIPT_DIR' }, '*'); } catch (_) {} }
        // 2026-12-25 阶段 C：Slide 页默认输入目录也是 vcsop/deckscript，已打开时同样重新读取
        var sl = document.getElementById('slideIframe');
        if (sl && sl.getAttribute('src') && sl.contentWindow) { try { sl.contentWindow.postMessage({ type: 'RELOAD_DECKSCRIPT_DIR' }, '*'); } catch (_) {} }
        if (S.currentFileName) addLog(S.currentFileName, 'success', '面向对象脚本工作目录已更新：' + res.j.root);
      })
      .catch(function() { showToastMsg('保存失败：网络错误'); });
  }
function initDeckScriptDirConfig() {
    var saveBtn = document.getElementById('settingsDeckScriptDirSaveBtn');
    var resetBtn = document.getElementById('settingsDeckScriptDirResetBtn');
    var input = document.getElementById('settingsDeckScriptDirInput');
    if (!saveBtn || !resetBtn || !input) return;
    saveBtn.addEventListener('click', function() { saveDeckScriptDirPath(input.value.trim()); });
    resetBtn.addEventListener('click', function() { input.value = ''; saveDeckScriptDirPath(''); });
    input.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); saveDeckScriptDirPath(input.value.trim()); } });
    var browse = document.getElementById('settingsDeckScriptDirBrowseBtn');
    if (browse) browse.addEventListener('click', function() { browseInto('settingsDeckScriptDirInput', 'settingsDeckScriptDirNote', null); });
  }

// 2026-12-27 第 7 轮 Bug 1：Slide 输入脚本目录（config.json 的 slideScriptDir）。
// 2026-12-28 第 12 批（Q18）：留空 = 跟随 DeckScript 生成记录里的 c 目录（vcsop/deckscript/history/c/，固定位置）。
function renderSlideDirInfo(info) {
    var input = document.getElementById('settingsSlideDirInput');
    var resolved = document.getElementById('settingsSlideDirResolved');
    if (!info) return;
    if (input) { input.value = info.configured || ''; input.placeholder = '留空 = 跟随 DeckScript 生成的 c 目录（' + (info.defaultRoot || '') + '）'; }
    if (resolved) resolved.textContent = (info.root || '') + (info.exists === false ? '（目录不存在，打开 Slide 时显示空列表）' : '') + (info.isDefault ? '（默认' + (info.followsDeckScript ? '，跟随 DeckScript 生成记录 c 目录' : '') + '）' : '');
  }
function loadSlideDirInfo() {
    if (!document.getElementById('settingsSlideDirInput')) return;
    fetch('/api/config/slide-dir').then(function(r) { return r.json(); })
      .then(renderSlideDirInfo)
      .catch(function(e) { var el = document.getElementById('settingsSlideDirResolved'); if (el) el.textContent = '读取失败：' + e.message; });
  }
function saveSlideDirPath(p) {
    fetch('/api/config/slide-dir', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: p })
    })
      .then(function(r) { return r.json().then(function(j) { return { ok: r.ok, j: j }; }); })
      .then(function(res) {
        if (!res.ok || res.j.error) { showToastMsg('保存失败：' + (res.j.message || res.j.error || '未知错误')); return; }
        renderSlideDirInfo(res.j);
        var note = document.getElementById('settingsSlideDirNote');
        if (note) note.textContent = '已保存：' + res.j.root + '（写入 config.json，重启后保持）。Slide 页“输入脚本（c）”立即重新读取。';
        showToastMsg('Slide 输入脚本目录已保存');
        var sl = document.getElementById('slideIframe');
        if (sl && sl.getAttribute('src') && sl.contentWindow) { try { sl.contentWindow.postMessage({ type: 'RELOAD_SLIDE_DIR' }, '*'); } catch (_) {} }
        // DeckScript 目录改动会影响 Slide 的默认（跟随）目录：同步刷新 Slide 的设置卡
        loadSlideDirInfo();
        if (S.currentFileName) addLog(S.currentFileName, 'success', 'Slide 输入脚本目录已更新：' + res.j.root);
      })
      .catch(function() { showToastMsg('保存失败：网络错误'); });
  }
// 选择目录…：与 voice2md 设置相同，用 /api/dialog/open-folder（系统对话框）；不可用时提示手动粘贴路径
function browseInto(inputId, noteId, done) {
    var note = noteId ? document.getElementById(noteId) : null;
    var say = function(t) { if (note) note.textContent = t; };
    say('正在打开系统文件夹对话框（只在运行服务的电脑上弹出）…');
    fetch('/api/dialog/open-folder', { method: 'POST', headers: { 'x-vcsop-dialog': '1', 'Content-Type': 'application/json' }, body: '{}' })
      .then(function(r) { return r.json(); })
      .then(function(j) {
        if (!j) return;
        if (j.cancelled) { say('已取消选择。'); return; }
        if (j.error || !j.path) { say('系统对话框不可用：' + (j.error || '未返回路径') + '。请在输入框中直接粘贴绝对路径。'); return; }
        var el = document.getElementById(inputId);
        if (el) el.value = j.path;
        say('已选择：' + j.path + '。点“保存路径”生效。');
        if (done) done(j.path);
      })
      .catch(function(e) { say('系统对话框不可用：' + e.message + '。请在输入框中直接粘贴绝对路径。'); });
  }
function initSlideDirConfig() {
    var saveBtn = document.getElementById('settingsSlideDirSaveBtn');
    var resetBtn = document.getElementById('settingsSlideDirResetBtn');
    var input = document.getElementById('settingsSlideDirInput');
    if (!saveBtn || !resetBtn || !input) return;
    saveBtn.addEventListener('click', function() { saveSlideDirPath(input.value.trim()); });
    resetBtn.addEventListener('click', function() { input.value = ''; saveSlideDirPath(''); });
    input.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); saveSlideDirPath(input.value.trim()); } });
    var browse = document.getElementById('settingsSlideDirBrowseBtn');
    if (browse) browse.addEventListener('click', function() { browseInto('settingsSlideDirInput', 'settingsSlideDirNote', null); });
    // 2026-12-27 第 8 轮批次 4（B1）：数据读取移到 refreshConfigTab()（切到“配置”页签时），启动不再发请求
  }

// 2026-12-26 plab 一期：plab 知识库（设置 → 配置 → “plab 知识库”，位于“面向对象脚本工作目录”之后）。
// vault 目录 / 站点名称存 <数据目录>/vcsop/plab/plab.json（三端唯一真实值）；首页显示在网页端写 config.json。
// 写接口 POST /api/plab/{config,rebuild} 需要同源 + 头 x-vcsop-plab: 1（服务端拒绝无头写入）。
const PLAB_PLACEHOLDER = function() { return '留空 = 默认目录'; };
var plabLastStatus = null; // 最近一次 /api/plab/status（“浏览…”以当前 vault 目录作为对话框初始位置）
function plabPost(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-vcsop-plab': '1' }, body: JSON.stringify(body || {}) })
      .then(function(r) { return r.json().then(function(j) { return { ok: r.ok, j: j }; }); });
  }
function formatBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }
function plabNote(text) { var el = document.getElementById('settingsPlabNote'); if (el) el.textContent = text; }
function notifyPlabReload() { try { window.postMessage({ type: 'PLAB_RELOAD' }, '*'); } catch (_) {} }
function renderPlabStatus(st) {
    if (!st) return;
    plabLastStatus = st;
    var origin = (location && location.origin) || '';
    var urlEl = document.getElementById('settingsPlabUrl');
    if (urlEl) urlEl.textContent = origin + (st.siteUrl || '/plab/');
    var link = document.getElementById('plabNewTabLink');
    if (link) link.href = st.siteUrl || '/plab/';
    var input = document.getElementById('settingsPlabVaultInput');
    var v = st.vault || {};
    if (input && document.activeElement !== input) { input.value = v.isDefault ? '' : (v.configured || ''); input.placeholder = PLAB_PLACEHOLDER(); }
    var resolved = document.getElementById('settingsPlabVaultResolved');
    if (resolved) {
      resolved.textContent = v.pathError ? ('路径无效：' + v.pathError) : ('实际目录（不追加任何目录名）：' + (v.dir || '') + (v.exists ? '' : '（目录不存在）') + (v.isDefault ? '（开发期默认位置；“恢复默认”写回 ' + (v.defaultDir || v.dir || '') + '）' : '')) + (v.configPath ? ('\n配置文件（唯一真实值）：' + v.configPath + '\n数据根：' + (v.dataRoot || '')) : '');
      resolved.style.color = (v.warnings && v.warnings.length) ? '#e6b450' : '';
      resolved.title = (v.warnings || []).join('\n');
    }
    var name = document.getElementById('settingsPlabSiteNameInput');
    if (name && document.activeElement !== name) { name.value = st.siteName || 'Paulolab'; name.placeholder = 'Paulolab'; }
    var home = document.getElementById('settingsPlabHomeSelect');
    if (home && document.activeElement !== home) home.value = st.home === 'plab' ? 'plab' : 'vcsop';
    var cache = document.getElementById('settingsPlabCacheInfo');
    if (cache) {
      var files = (st.cache && st.cache.files) || {};
      var size = 0, count = 0;
      Object.keys(files).forEach(function(k) { if (files[k]) { size += files[k].size; count++; } });
      var meta = (st.cache && st.cache.meta) || {};
      cache.textContent = (count ? (count + ' 个文件 / ' + formatBytes(size) + (meta.builtAt ? '；生成于 ' + String(meta.builtAt).replace('T', ' ').slice(0, 19) : '')) : '尚未生成') +
        (meta.pages ? '；页面 ' + meta.pages : '') + '；位置 ' + (st.cacheDir || '');
    }
    if (v.pathError) plabNote('vault 目录无效：' + v.pathError + '。请选择当前电脑上的 vault 目录并保存；不会自动追加 plab-vault。');
    else if (st.lastError) plabNote('plab 错误：' + st.lastError + '。请检查 vault 目录后点“重建导航缓存”。');
  }
function loadPlabStatus() {
    if (!document.getElementById('settingsPlabVaultInput')) return;
    fetch('/api/plab/status').then(function(r) { return r.json(); })
      .then(renderPlabStatus)
      .catch(function(e) { var el = document.getElementById('settingsPlabVaultResolved'); if (el) el.textContent = '读取失败：' + e.message; });
  }
function afterPlabWrite(res, what) {
    if (!res.ok || !res.j || res.j.ok === false) {
      if (res.j && res.j.status) renderPlabStatus(res.j.status);
      showToastMsg('保存失败：' + ((res.j && (res.j.message || res.j.error)) || '未知错误'));
      return false;
    }
    renderPlabStatus(res.j.status);
    showToastMsg(what + '已保存');
    notifyPlabReload();
    if (S.currentFileName) addLog(S.currentFileName, 'success', 'plab ' + what + '已更新');
    return true;
  }
function savePlabVault(dir) {
    plabPost('/api/plab/config', { vaultDir: dir })
      .then(function(res) {
        if (!afterPlabWrite(res, 'vault 目录')) return;
        plabNote(res.j.vaultChanged ? 'vault 目录已切换：' + res.j.status.vault.dir + '。点“重建导航缓存”后生效。' : 'vault 目录未变化：' + res.j.status.vault.dir);
      })
      .catch(function() { showToastMsg('保存失败：网络错误'); });
  }
function savePlabSiteName() {
    var el = document.getElementById('settingsPlabSiteNameInput');
    plabPost('/api/plab/config', { siteName: el ? el.value.trim() : '' })
      .then(function(res) { if (afterPlabWrite(res, '站点名称')) plabNote('站点名称：' + res.j.config.siteName + '（刷新 plab 页生效）。'); })
      .catch(function() { showToastMsg('保存失败：网络错误'); });
  }
function savePlabHome() {
    var el = document.getElementById('settingsPlabHomeSelect');
    plabPost('/api/plab/config', { home: el ? el.value : 'vcsop' })
      .then(function(res) {
        if (!afterPlabWrite(res, '首页显示')) return;
        plabNote('首页显示（/）：' + (res.j.status.home === 'plab' ? 'plab 知识库主页' : '思维导图主页') + '（写入 config.json，重启后保持）。在 Obsidian / VS Code 中运行时，以宿主设置“首页显示”为准。');
      })
      .catch(function() { showToastMsg('保存失败：网络错误'); });
  }
function rebuildPlabCache() {
    var btn = document.getElementById('settingsPlabRebuildBtn');
    if (btn) btn.disabled = true;
    plabPost('/api/plab/rebuild', { reason: '设置页手动重建' })
      .then(function(res) {
        if (!res.ok || !res.j || res.j.ok === false) { showToastMsg('重建失败：' + ((res.j && (res.j.message || res.j.error)) || '未知错误')); return; }
        renderPlabStatus(res.j.status);
        var m = res.j.meta || {};
        plabNote('导航缓存已重建：页面 ' + (m.pages || 0) + '，虚拟目录页 ' + (m.virtual || 0) + '，课程 ' + (m.courses || 0) + '，侧栏 ' + (m.sidebarLines || 0) + ' 行。刷新 plab 页即可看到新内容。');
        showToastMsg('导航缓存已重建');
        notifyPlabReload();
      })
      .catch(function() { showToastMsg('重建失败：网络错误'); })
      .then(function() { if (btn) btn.disabled = false; });
  }
function browsePlabVault() {
    var input = document.getElementById('settingsPlabVaultInput');
    plabNote('正在打开系统文件夹对话框（只在运行服务的电脑上弹出）…');
    var initial = (plabLastStatus && plabLastStatus.vault && plabLastStatus.vault.exists) ? plabLastStatus.vault.dir : '';
    fetch('/api/dialog/open-folder' + (initial ? '?initial=' + encodeURIComponent(initial) : ''), { method: 'POST', headers: { 'x-vcsop-dialog': '1' } })
      .then(function(r) { return r.json(); })
      .then(function(j) {
        if (!j) return;
        if (j.cancelled) { plabNote('已取消选择。'); return; }
        if (j.error || !j.path) { plabNote('系统对话框不可用：' + (j.error || '未返回路径') + '。请在输入框中直接粘贴 vault 目录的绝对路径。'); return; }
        if (input) input.value = j.path;
        plabNote('已选择：' + j.path + '。点“保存路径”写入 plab.json。');
      })
      .catch(function(e) { plabNote('系统对话框不可用：' + e.message + '。请在输入框中直接粘贴 vault 目录的绝对路径。'); });
  }
function openPlabDoc(route) {
    var url = '/plab/#' + route.split('/').map(encodeURIComponent).join('/');
    try { var w = window.open(url, '_blank', 'noopener'); if (!w) location.href = url; } catch (_) { location.href = url; }
  }
function initPlabConfig() {
    var save = document.getElementById('settingsPlabVaultSaveBtn');
    if (!save) return;
    var input = document.getElementById('settingsPlabVaultInput');
    var reset = document.getElementById('settingsPlabVaultResetBtn');
    var browse = document.getElementById('settingsPlabVaultBrowseBtn');
    var nameSave = document.getElementById('settingsPlabSiteNameSaveBtn');
    var nameInput = document.getElementById('settingsPlabSiteNameInput');
    var homeSave = document.getElementById('settingsPlabHomeSaveBtn');
    var rebuild = document.getElementById('settingsPlabRebuildBtn');
    var openBtn = document.getElementById('settingsPlabOpenBtn');
    var newTab = document.getElementById('settingsPlabNewTabBtn');
    save.addEventListener('click', function() { savePlabVault(input.value.trim()); });
    reset.addEventListener('click', function() { if (input) input.value = ''; savePlabVault(''); });
    input.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); savePlabVault(input.value.trim()); } });
    if (browse) browse.addEventListener('click', browsePlabVault);
    if (nameSave) nameSave.addEventListener('click', savePlabSiteName);
    if (nameInput) nameInput.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); savePlabSiteName(); } });
    if (homeSave) homeSave.addEventListener('click', savePlabHome);
    if (rebuild) rebuild.addEventListener('click', rebuildPlabCache);
    // 2026-12-27 第 8 轮批次 4（B2）：plab 面板懒加载，首次打开时才加载模块
    if (openBtn) openBtn.addEventListener('click', function() { closeSettingsPanel(); openPanel('plab').catch(function() {}); });
    if (newTab) newTab.addEventListener('click', function() { try { window.open('/plab/', '_blank', 'noopener'); } catch (_) {} });
    var manual = document.getElementById('settingsPlabManualBtn');
    if (manual) manual.addEventListener('click', function() { openPlabDoc('05-站点维护/03-维护手册/维护手册'); });
    var guide = document.getElementById('settingsPlabGuideBtn');
    if (guide) guide.addEventListener('click', function() { openPlabDoc('05-站点维护/01-使用指南/使用指南'); });
  }

function syncSettingsExtraUI() {
    S.SETTINGS_SELECTS.forEach(function(item) {
      var el = document.getElementById(item.id);
      if (el) el.value = readSetting(item.key) || item.def;
    });
    S.SETTINGS_CHECKS.forEach(function(item) {
      var el = document.getElementById(item.id);
      if (!el) return;
      var v = readSetting(item.key);
      el.checked = (v === '') ? item.defOn : (v === '1');
    });
    // 2026-12-27 第 8 轮批次 4（B1）：配置页数据只在当前是“配置”页签时刷新（首次进入由 logs.js showSettingsTab 加载）
    if (currentSettingsPage() === 'config') refreshConfigTab();
  }

// 当前激活的设置页签（backup / config / api / appearance / shortcut / log）
function currentSettingsPage() {
    var t = document.querySelector('#settingsTabs .settings-tab.active');
    return t ? (t.getAttribute('data-page') || '') : '';
  }
// 设置 → 配置 页签数据刷新：已加载的分组卡片重新读取（未加载的等切到“配置”页签时由 settingsLazy 加载）；
// 工作目录 / 面向对象脚本工作目录 / Slide 输入脚本目录 / plab 知识库 四个卡片是轻量 GET，每次进“配置”页签都读最新值。
// light=true：settingsLazy 首次加载刚调用过 init*（各自读过数据），只刷新轻量卡片，避免重复请求。
function refreshConfigTab(light) {
    var mods = settingsConfigModules();
    if (mods && !light) {
      try { mods.library.reloadLibraryConfig(); } catch (e) { /* 单个卡片失败不影响其他卡片 */ }
      try { mods.framework.reloadFrameworkConfig(); } catch (e) { /* 同上 */ }
      try { mods.scenario.reloadScenarioConfig(); } catch (e) { /* 同上 */ }
    }
    if (!light && isSettingsVoice2mdLoaded()) {
      var v = settingsVoice2mdModule();
      try { if (v && v.loadVoice2mdSettings) v.loadVoice2mdSettings(); } catch (e) { /* 同上 */ }
    }
    loadOptTreeInfo();
    loadDeckScriptDirInfo();
    loadSlideDirInfo();
    loadPlabStatus();
    loadLlmConfig(); // 2026-12-27 第 8 批 D-1：大模型调用（远程档位 / 分段 / 超时）
  }
// 2026-12-27 第 8 批 D-1：大模型调用设置（accounts.json 顶层 llm；GET/POST /api/llm/config）
var LLM_REMOTE_LABEL = { local: '仅本机', lan: '本机 + 局域网 / Tailscale（公网拒绝）', public: '本机 + 局域网 + 公网' };
function llmConfigMsg(t, err) { var n = document.getElementById('settingsLlmNote'); if (n) { n.textContent = t; n.classList.toggle('is-err', !!err); } }
function renderLlmRemoteNow(remote) {
  var el = document.getElementById('settingsLlmRemoteNow'); if (!el) return;
  if (!remote) { el.textContent = ''; return; }
  el.textContent = '当前访问：' + (remote.ip || '?') + '（' + (remote.category || '') + '）· ' + (remote.allowed ? '允许调用' : '已拒绝：' + (remote.reason || ''));
}
function loadLlmConfig() {
  var sel = document.getElementById('settingsLlmRemote'); if (!sel) return;
  fetch('/api/llm/config', { cache: 'no-store' }).then(function(r) { return r.json(); }).then(function(d) {
    if (!d || !d.config) return;
    var c = d.config;
    sel.value = c.remote || 'lan';
    var w = document.getElementById('settingsLlmPublicWarn'); if (w) w.hidden = sel.value !== 'public';
    var s = document.getElementById('settingsLlmSegment'); if (s) s.value = String(c.segmentChars || 60000);
    var t = document.getElementById('settingsLlmTimeout'); if (t) t.value = String(c.timeoutSeconds || 300);
    renderLlmRemoteNow(d.remote);
  }).catch(function() { llmConfigMsg('读取大模型调用设置失败（不影响其他设置）', true); });
}
var LLM_DEFAULT_NOTE = '账户与 Key 在工具栏 → 设置 → “大模型API” → 文本处理 配置；调用记录按用途分目录（最近 50 条，不含 Key；每条记录含 VCSOP 版本、请求模型与实际模型）：Prompt 页 → <数据目录>/vcsop/historylog/llm/，DeckScript 生成 c → <数据目录>/vcsop/deckscript/history/llm/，测试连接 / 试调用 → <数据目录>/vcsop/historylog/trial/。';
function initLlmConfig() {
  var sel = document.getElementById('settingsLlmRemote'); if (!sel) return;
  llmConfigMsg(LLM_DEFAULT_NOTE, false);
  sel.addEventListener('change', function() { var w = document.getElementById('settingsLlmPublicWarn'); if (w) w.hidden = sel.value !== 'public'; });
  var b = document.getElementById('settingsLlmSaveBtn'); if (!b) return;
  b.addEventListener('click', function() {
    var seg = Number(document.getElementById('settingsLlmSegment').value) || 60000;
    var to = Number(document.getElementById('settingsLlmTimeout').value) || 300;
    if (sel.value === 'public' && !window.confirm('允许公网访问大模型调用：任何能打开本服务的人都可以用你的 Key 消耗费用。确定？')) return;
    b.disabled = true; llmConfigMsg('保存中…', false);
    fetch('/api/llm/config', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'x-vcsop-api': '1' }, body: JSON.stringify({ remote: sel.value, segmentChars: seg, timeoutSeconds: to }) })
      .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, d: d }; }); })
      .then(function(x) {
        b.disabled = false;
        if (!x.ok || !x.d || !x.d.ok) { llmConfigMsg('保存失败：' + ((x.d && (x.d.message || x.d.error)) || '未知错误'), true); return; }
        var c = x.d.config;
        llmConfigMsg('已保存：' + (LLM_REMOTE_LABEL[c.remote] || c.remote) + ' · 分段 ' + c.segmentChars + ' 字 · 超时 ' + c.timeoutSeconds + ' 秒 · 并发 ' + c.concurrency + '。', false);
        try { showToastMsg('大模型调用设置已保存'); } catch (e) { /* 忽略 */ }
        loadLlmConfig();
      })
      .catch(function() { b.disabled = false; llmConfigMsg('保存失败：网络错误', true); });
  });
}
// settingsLazy.loadSettingsConfig() 首次加载三个分组卡片后调用一次（加载 + 刷新同一轮）
setSettingsConfigRefresher(refreshConfigTab);

function initSettingsExtra() {
    // 初次应用（默认值与旧行为一致：13px、深色、130/60/16、正文默认折叠、Ctrl 多选开）
    applyFontSize(readSetting('md_font_size') || '13');
    applyTheme(readSetting('md_theme') || 'dark');
    applyBodyDefault();
    applyLayoutFromSettings();
    applyLineNumbersVisible(readSetting('md_line_numbers') !== '0');
    S.SETTINGS_SELECTS.forEach(function(item) {
      var el = document.getElementById(item.id);
      if (!el) return;
      el.value = readSetting(item.key) || item.def;
      el.addEventListener('change', function() {
        writeSetting(item.key, this.value);
        if (item.apply) item.apply(this.value);
        clientLog('info', '设置变更：' + item.key, { value: this.value });
        if (S.currentFileName) addLog(S.currentFileName, 'success', '设置已更新：' + this.options[this.selectedIndex].text);
      });
    });
    S.SETTINGS_CHECKS.forEach(function(item) {
      var el = document.getElementById(item.id);
      if (!el) return;
      var v = readSetting(item.key);
      el.checked = (v === '') ? item.defOn : (v === '1');
      el.addEventListener('change', function() {
        writeSetting(item.key, this.checked ? '1' : '0');
        if (item.key === 'md_body_open') applyBodyDefault();
        if (item.key === 'md_line_numbers') applyLineNumbersVisible(this.checked);
        clientLog('info', '设置变更：' + item.key, { value: this.checked ? '1' : '0' });
      });
    });
    var dbgEl = document.getElementById('settingsDebugLog');
    if (dbgEl) {
      dbgEl.addEventListener('change', function() {
        var on = this.checked;
        fetch('/api/config/debug', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ debugLog: on })
        })
          .then(function(r) { return r.json(); })
          .then(function(res) {
            if (!res || res.error) {
              showToastMsg('保存诊断设置失败: ' + ((res && res.error) || '未知错误'));
              dbgEl.checked = !on;
              return;
            }
            var note = document.getElementById('settingsDebugLogNote');
            if (note) note.textContent = '已保存：debugLog=' + res.debugLog + '，服务端日志级别 ' + res.logLevel + '。写入 config.json，重启后保持。环境变量 MD2MIND_LOG_LEVEL 优先。';
            clientLog('info', '调试日志已' + (on ? '开启' : '关闭'), { debugLog: res.debugLog, logLevel: res.logLevel });
            if (S.currentFileName) addLog(S.currentFileName, 'success', '调试日志已' + (on ? '开启' : '关闭'));
          })
          .catch(function() {
            showToastMsg('保存诊断设置失败: 网络错误');
            dbgEl.checked = !on;
          });
      });
    }
    var copyLogBtn = document.getElementById('settingsCopyLogDirBtn');
    if (copyLogBtn) copyLogBtn.addEventListener('click', function() {
      var el = document.getElementById('settingsLogDir');
      var p = (window.__vcsopLogPaths && window.__vcsopLogPaths.dir) || (el ? el.textContent : '');
      copyTextToClipboard(p);
    });
    var viewServerBtn = document.getElementById('settingsViewServerLogBtn');
    if (viewServerBtn) viewServerBtn.addEventListener('click', function() { showLogViewer('server'); });
    var viewClientBtn = document.getElementById('settingsViewClientLogBtn');
    if (viewClientBtn) viewClientBtn.addEventListener('click', function() { showLogViewer('client'); });
    var backupNowBtn = document.getElementById('settingsBackupNowBtn');
    if (backupNowBtn) {
      backupNowBtn.addEventListener('click', function() {
        if (!S.currentFileName) { showToastMsg('请先打开文件'); return; }
        saveFileWithBackup(function() {});
      });
    }
    var closeBtn = document.getElementById('settingsCloseBtn');
    if (closeBtn) closeBtn.addEventListener('click', closeSettingsPanel);
    // 2026-12-27 第 8 轮批次 4（B1）：Library / 框架 / 场景库 三个分组卡片与 voice2md 卡片改为切到“配置”页签时才加载（settingsLazy.js）。
    // 以下 init* 只绑定按钮（不发请求），保留在启动时执行。
    initOptTreeConfig();
    initDeckScriptDirConfig();
    initSlideDirConfig();
    initPlabConfig();
    initLlmConfig(); // 2026-12-27 第 8 批：只绑定按钮，切到“配置”页签时 loadLlmConfig 读数据
  }

export { applyBodyDefault, applyFontSize, applyLayoutFromSettings, applyTheme, closeLogViewer, copyTextToClipboard, initDeckScriptDirConfig, initLlmConfig, initPlabConfig, initSettingsExtra, initOptTreeConfig, loadLlmConfig, loadLogViewer, loadPlabStatus, readSetting, refreshConfigTab, showLogViewer, syncSettingsExtraUI, writeSetting };
