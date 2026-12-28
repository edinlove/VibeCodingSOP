// 2026-12-25 阶段 B（DeckScript）：工具栏“DeckScript”按钮 → 全屏浮层内嵌 deckscript.html。
// 布局参考 Prompt 页 / 框架页：懒加载 iframe、整宽整高、页头“刷新/关闭”由页面自身提供。
// 2026-12-27 第 8 轮批次 4（B2）：模块懒加载，监听在 init() 中绑定（幂等）并 registerPanel；
// 与 Slide / plab / voice2md / 框架页的互斥由 modals.js closeAllPanels() → panelRegistry.closeLazyPanels() 统一处理。
import { ensureIframeLoaded } from './prompt.js';
import { closeAllPanels } from './modals.js';
import { registerPanel } from './panelRegistry.js';

const OVERLAY = 'deckscriptOverlay';
const FRAME = 'deckscriptIframe';
function $(id) { return document.getElementById(id); }
let frameReady = false;
let closing = false;
function forceHideDeckScriptPage() {
  closing = false;
  const overlay = $(OVERLAY);
  if (overlay) overlay.style.display = 'none';
}
export function showDeckScriptPage() {
  const overlay = $(OVERLAY);
  if (!overlay) return;
  closeAllPanels();
  closing = false;
  ensureIframeLoaded(FRAME);
  overlay.style.display = 'flex';
}
export function hideDeckScriptPage() {
  // 2026-12-28 第16批：活动 c 任务由子页确认；取消则保持浮层显示、生成继续。
  if (closing) return;
  if (frameReady) {
    const frame = $(FRAME);
    if (frame && frame.contentWindow) {
      closing = true;
      frame.contentWindow.postMessage({ type: 'DECKSCRIPT_REQUEST_CLOSE' }, window.location.origin);
      return;
    }
  }
  forceHideDeckScriptPage();
}
function onIframeMessage(event) {
  const frame = $(FRAME);
  if (!frame || !frame.contentWindow || event.source !== frame.contentWindow || !event.data || !event.data.type) return;
  if (event.data.type === 'DECKSCRIPT_READY') { frameReady = true; return; }
  if (event.data.type === 'DECKSCRIPT_CLOSE') forceHideDeckScriptPage();
}
function hideDirect() {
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

let inited = false;
export function init() {
  if (inited) return;
  inited = true;
  document.addEventListener('click', e => {
    const t = e.target;
    if (!t || !t.closest) return;
    // 点击左侧工具栏其他按钮时先收起（避免新面板被浮层遮挡）；本按钮“打开”由 panelLazy.js 委托
    if (t.closest('.left-toolbar .toolbar-btn') && !t.closest('#deckScriptBtn') && isDeckScriptPageOpen() && !closing) hideDeckScriptPage();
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

  window.addEventListener('message', onIframeMessage);
  registerPanel('deckscript', { show: showDeckScriptPage, hide: hideDeckScriptPage, isOpen: isDeckScriptPageOpen });
}
init();
