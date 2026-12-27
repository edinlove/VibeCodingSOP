// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { clientLog } from '../../core/logger.js';
import { configureToast } from '../../core/ui/toast.js';
import { fullRender, initCanvas } from './layout.js';
import { startAutoSave } from './logs.js';
import { applyStyleToggles, initStyleToggles } from './modals.js';
import { setupPanelEvents } from './panel.js';
import { applyFontSize, applyTheme, initSettingsExtra, readSetting } from './settings.js';
import { createNode, refreshSeq } from './tree.js';
import { S } from './state.js';
import { initLineNumbers } from '../../core/lineNumbers.js';

configureToast({ log: clientLog, file: function() { return S.currentFileName; } });
fetch('/api/config')
    .then(function(r) { return r.json(); })
    .then(function(cfg) {
      if (cfg && cfg.workDir) {
        S.appConfig.workDir = cfg.workDir;
      }
      // 2026-12-23：设置页标题后显示版本号（由宿主 package.json / Obsidian manifest.json 提供）
      var verEl = document.getElementById('settingsVersion');
      if (verEl && cfg && cfg.version) verEl.textContent = 'v' + cfg.version;
      var promptPathValue = document.getElementById('logPromptPathValue');
      if (promptPathValue && cfg && (cfg.libraryDir || cfg.workDir)) {
        promptPathValue.textContent = cfg.libraryDir || (cfg.workDir + '/library');
      }
    })
    .catch(function() { /* 静默失败 */ });

// 2026-12-27 首屏卡顿：js/parser.js 改为 defer。源码模式下经典脚本先于模块执行；dist 中 Vite 把模块入口
// 放在 <head>，模块会先于 defer 的 parser.js 执行，而 createNode() 要用 VCSOPParser.normalizeNodeV2。
// 所以初始化整段推迟到 parser 可用之后：源码模式立即执行；dist 在 DOMContentLoaded 时执行（defer 脚本先于此）。
function boot() {
  S.data = createNode('Paulo');

  refreshSeq();

  S.selectedId = S.data.id;

  setupPanelEvents();

  fullRender();
  // 2026-12-27 第 5 批 P1：默认树首屏渲染会触发自动暂存（写入 'Paulo.md' 的临时节点），
  // 让 hasUnsavedChanges() 恒为 true、刷新时弹离开确认。记下首屏快照，未编辑前不写暂存、不算未保存。
  S.bootDefaultTree = true;
  S.bootDefaultSnapshot = JSON.stringify(S.data);
  initLineNumbers();

  initCanvas();

  startAutoSave();

  if (S.savedMaxBackups) {
    fetch('/api/config/max-backups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ maxBackups: S.savedMaxBackups })
    }).catch(function() {});
  }

  applyStyleToggles();

  initStyleToggles();
}

// DOMContentLoaded 监听放在 boot 之外：boot 本身可能在 DOMContentLoaded 派发过程中才执行，
// 派发过程中新加的同类监听不会被本次事件调用，放进 boot 会让 initSettingsExtra 永远不执行。
document.addEventListener('DOMContentLoaded', function() {
    try { initSettingsExtra(); } catch (e) { console.error('设置初始化失败', e); } }
  );

if (globalThis.VCSOPParser) {
  boot();
} else if (document.readyState === 'complete') {
  boot();
} else {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
}

try {
    applyTheme(readSetting('md_theme') || 'dark');
    applyFontSize(readSetting('md_font_size') || '13');
  } catch (e) {}

window.addEventListener('error', function(e) {
    try {
      var src = (e && e.filename ? String(e.filename).split('/').pop() : '') + (e && e.lineno ? ':' + e.lineno : '');
      clientLog('error', '未捕获异常：' + ((e && e.message) || 'unknown'), { src: src });
    } catch (_) {}
  });

window.addEventListener('unhandledrejection', function(e) {
    try {
      var r = e && e.reason;
      clientLog('error', '未处理 Promise 拒绝：' + String((r && r.message) || r || '').slice(0, 300));
    } catch (_) {}
  });

// 2026-12-27 第 8 轮批次 2 A：记住当前根节点标题，下次首屏的占位节点（index.html #bootRootTitle）直接显示，避免先“Paulo”再闪成真实标题。
// 只写 localStorage（与 md_theme 等设置同层），不进数据目录；刷新/关闭标签页时写入，失败静默（占位退回“Paulo”）。
window.addEventListener('beforeunload', function() {
    try {
      if (S.data && S.data.title) localStorage.setItem('vcsop.boot.rootTitle', String(S.data.title));
    } catch (_) {}
  });

