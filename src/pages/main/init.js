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

S.data = createNode('Paulo');

refreshSeq();

S.selectedId = S.data.id;

setupPanelEvents();

fullRender();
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

document.addEventListener('DOMContentLoaded', function() {
    try { initSettingsExtra(); } catch (e) { console.error('设置初始化失败', e); }
  });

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

