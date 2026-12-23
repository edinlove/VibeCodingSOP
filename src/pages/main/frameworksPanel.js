// 2026-12-24：工具栏“框架”按钮 → 全屏浮层内嵌 frameworks.html（布局与 Library 页一致：整宽整高）。
// 2026-12-24：用户确认删除旧“框架管理”弹窗；“打开”对话框仅保留“从框架新建”。
import { ensureIframeLoaded } from './prompt.js';
import { closeAllPanels } from './modals.js';

const OVERLAY = 'frameworksOverlay';
function $(id) { return document.getElementById(id); }
export function showFrameworksPage() {
  const overlay = $(OVERLAY);
  if (!overlay) return;
  closeAllPanels();
  ensureIframeLoaded('frameworksIframe');
  overlay.style.display = 'flex';
}
export function hideFrameworksPage() {
  const overlay = $(OVERLAY);
  if (overlay) overlay.style.display = 'none';
}
export function isFrameworksPageOpen() {
  const overlay = $(OVERLAY);
  return !!overlay && overlay.style.display !== 'none';
}

document.addEventListener('click', e => {
  const t = e.target;
  if (t && t.closest && t.closest('#frameworksBtn')) showFrameworksPage();
  // 点击左侧工具栏的其他按钮时先收起框架页（避免新面板被浮层遮挡）
  else if (t && t.closest && t.closest('.left-toolbar .toolbar-btn') && isFrameworksPageOpen()) hideFrameworksPage();
}, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && isFrameworksPageOpen()) { e.stopPropagation(); hideFrameworksPage(); }
});

window.addEventListener('message', event => {
  const frame = $('frameworksIframe');
  if (!frame || !frame.contentWindow || event.source !== frame.contentWindow || !event.data || !event.data.type) return;
  if (event.data.type === 'FRAMEWORK_CLOSE') { hideFrameworksPage(); return; }
  if (event.data.type === 'FRAMEWORK_CREATE' && event.data.id) {
    const id = String(event.data.id);
    hideFrameworksPage();
    import('./frameworkManager.js').then(m => m.requestFrameworkCreate(id)).catch(() => {});
  }
});
