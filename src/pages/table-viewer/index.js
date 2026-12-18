import { loadTabulator } from './loader.js';
import { startTableApp } from './app.js';
import { initHeaderTooltips } from './ui.js';

// Loader 的回调仍通过原全局接口取表格启动函数，保持对外行为一致。
window.__vcsopStartTableApp = loadTabulator;
window.__vcsopTableApp = startTableApp;

// 保持原内联脚本顺序：工具提示初始化先于表格启动。
initHeaderTooltips();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', window.__vcsopStartTableApp);
} else {
  window.__vcsopStartTableApp();
}
