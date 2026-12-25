// 2026-12-25 阶段 B（DeckScript）：工具栏“DeckScript”按钮 → 全屏浮层内嵌 deckscript.html。
// 布局参考 Prompt 页 / 框架页：懒加载 iframe、整宽整高、页头“刷新/关闭”由页面自身提供。
import { ensureIframeLoaded } from './prompt.js';
import { closeAllPanels } from './modals.js';

const OVERLAY = 'deckscriptOverlay';
const FRAME = 'deckscriptIframe';
function $(id) { return document.getElementById(id); }
export function showDeckScriptPage() {
  const overlay = $(OVERLAY);
  if (!overlay) return;
  closeAllPanels();
  ensureIframeLoaded(FRAME);
  overlay.style.display = 'flex';
}
export function hideDeckScriptPage() {
  const overlay = $(OVERLAY);
  if (overlay) overlay.style.display = 'none';
}
export function isDeckScriptPageOpen() {
  const overlay = $(OVERLAY);
  return !!overlay && overlay.style.display !== 'none';
}
// 页内编辑弹窗/确认框打开时，Esc 只关子弹窗，DeckScript 页保持打开。
function dialogOpen() {
  return ['saveConfirmOverlay', 'frameworkCreateOverlay'].some(id => { const el = $(id); return !!el && el.style.display !== 'none'; });
}

document.addEventListener('click', e => {
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('#deckScriptBtn')) { showDeckScriptPage(); return; }
  // 点击左侧工具栏其他按钮时先收起（避免新面板被浮层遮挡）；框架页打开时也收起 DeckScript
  if (t.closest('.left-toolbar .toolbar-btn') && isDeckScriptPageOpen()) hideDeckScriptPage();
  if (t.closest('#frameworksBtn') && isDeckScriptPageOpen()) hideDeckScriptPage();
}, true);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !isDeckScriptPageOpen()) return;
  if (dialogOpen()) {
    e.stopImmediatePropagation(); e.preventDefault();
    const c = $('frameworkCreateOverlay');
    if (c && c.style.display !== 'none') c.style.display = 'none';
    return;
  }
  e.stopPropagation();
  hideDeckScriptPage();
}, true);

window.addEventListener('message', event => {
  const frame = $(FRAME);
  if (!frame || !frame.contentWindow || event.source !== frame.contentWindow || !event.data || !event.data.type) return;
  if (event.data.type === 'DECKSCRIPT_CLOSE') hideDeckScriptPage();
});
