// 2026-12-25 阶段 C（Slide）：工具栏“Slide”按钮 → 全屏浮层内嵌 slide.html。
// 与 DeckScript 页同一套交互：懒加载 iframe、整宽整高、点击其他工具栏按钮先收起、Esc 关闭、
// 页内发 SLIDE_CLOSE 时收起。Slide 页与 DeckScript 页互斥显示（后打开的替换先打开的）。
import { ensureIframeLoaded } from './prompt.js';
import { closeAllPanels } from './modals.js';
import { hideDeckScriptPage, isDeckScriptPageOpen } from './deckscriptPanel.js';

const OVERLAY = 'slideOverlay';
const FRAME = 'slideIframe';
function $(id) { return document.getElementById(id); }
export function showSlidePage() {
  const overlay = $(OVERLAY);
  if (!overlay) return;
  closeAllPanels();
  if (isDeckScriptPageOpen()) hideDeckScriptPage();
  ensureIframeLoaded(FRAME);
  overlay.style.display = 'flex';
}
export function hideSlidePage() {
  const overlay = $(OVERLAY);
  if (overlay) overlay.style.display = 'none';
}
export function isSlidePageOpen() {
  const overlay = $(OVERLAY);
  return !!overlay && overlay.style.display !== 'none';
}
function frameWin() {
  const f = $(FRAME);
  return f && f.getAttribute('src') ? f.contentWindow : null;
}
function post(msg) {
  const w = frameWin();
  if (w) { try { w.postMessage(msg, '*'); } catch (_) { /* 跨窗口消息失败不影响页面 */ } }
}

document.addEventListener('click', e => {
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('#slideBtn')) { showSlidePage(); return; }
  if (t.closest('#deckScriptBtn') && isSlidePageOpen()) { hideSlidePage(); return; }
  if (t.closest('.left-toolbar .toolbar-btn') && isSlidePageOpen()) hideSlidePage();
  if (t.closest('#frameworksBtn') && isSlidePageOpen()) hideSlidePage();
}, true);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !isSlidePageOpen()) return;
  e.stopPropagation();
  hideSlidePage();
}, true);

window.addEventListener('message', event => {
  const d = event.data;
  if (!d || typeof d !== 'object') return;
  const frame = $(FRAME);
  if (frame && frame.contentWindow && event.source === frame.contentWindow) {
    if (d.type === 'SLIDE_CLOSE') hideSlidePage();
    return;
  }
  // 设置页 / DeckScript 页改动了默认工作目录：Slide 页打开时同步重新读取（输入目录默认 vcsop/deckscript）
  if (d.type === 'DECKSCRIPT_DIR_UPDATED' && isSlidePageOpen()) post({ type: 'RELOAD_DECKSCRIPT_DIR' });
  // 2026-12-27 第 7 轮：设置页“Slide 输入脚本目录”或 Slide 页“设为默认”改动后重新读取
  if (d.type === 'SLIDE_DIR_UPDATED' && isSlidePageOpen()) post({ type: 'RELOAD_SLIDE_DIR' });
});
export { post as postToSlideFrame };
