// 2026-12-26 plab 一期：工具栏第一个按钮“plab” → 全屏浮层内嵌 plab 知识库站点（/plab/，docsify）。
// 与 DeckScript / Slide 页同一套交互：懒加载 iframe、整宽整高、点击其他工具栏按钮先收起、Esc 关闭。
// 站点本身没有“关闭”按钮，浮层顶部条（index.html #plabOverlay .plab-page-head）提供“在新标签页打开 / 关闭”。
// 2026-12-27 第 8 轮批次 4（B2）：模块懒加载，监听在 init() 中绑定（幂等）并 registerPanel；
// 设置页“打开 plab 页”按钮经 panelRegistry.openPanel('plab') 打开。
import { ensureIframeLoaded } from './prompt.js';
import { closeAllPanels } from './modals.js';
import { registerPanel } from './panelRegistry.js';
import { closePlabMaint, isPlabMaintOpen } from './plabMaintain.js'; // 二期：重复检查 / 生成合集目录面板

const OVERLAY = 'plabOverlay';
const FRAME = 'plabIframe';
function $(id) { return document.getElementById(id); }
export function showPlabPage() {
  const overlay = $(OVERLAY);
  if (!overlay) return;
  if (overlay.style.display !== 'none' && isPlabMaintOpen()) closePlabMaint(); // 已打开时再点“plab”=收起维护面板
  closeAllPanels();
  ensureIframeLoaded(FRAME);
  overlay.style.display = 'flex';
}
export function hidePlabPage() {
  if (isPlabMaintOpen()) closePlabMaint();
  const overlay = $(OVERLAY);
  if (overlay) overlay.style.display = 'none';
}
export function isPlabPageOpen() {
  const overlay = $(OVERLAY);
  return !!overlay && overlay.style.display !== 'none';
}

let vscodeHostOrigin = '';
let inited = false;
export function init() {
  if (inited) return;
  inited = true;
  const requestVscodeHostReady = () => {
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'VCSOP_VSCODE_HOST_READY_REQUEST' }, '*');
    }
  };
  document.addEventListener('click', e => {
    const t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('#plabNewTabLink') && vscodeHostOrigin) {
      e.preventDefault();
      window.parent.postMessage({ type: 'VCSOP_OPEN_PLAB_EXTERNAL' }, vscodeHostOrigin);
      return;
    }
    if (t.closest('#plabCloseBtn')) { hidePlabPage(); return; }
    // 点击左侧工具栏其他按钮时先收起（框架页 / DeckScript / Slide 同理）
    if (t.closest('.left-toolbar .toolbar-btn') && !t.closest('#plabBtn') && isPlabPageOpen()) hidePlabPage();
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !isPlabPageOpen()) return;
    e.stopPropagation();
    if (isPlabMaintOpen()) { closePlabMaint(); return; } // Esc 先关维护面板，再按一次关浮层
    hidePlabPage();
  }, true);

  // 设置页“plab”页签修改了 vault 目录 / 首页显示 / 重建缓存：已打开的 plab 页直接重载（首页跳转只在刷新 '/' 时生效）
  window.addEventListener('message', event => {
    const d = event.data;
    if (window.parent !== window && event.source === window.parent && d && typeof d === 'object' && d.type === 'VCSOP_VSCODE_HOST_READY') {
      if (event.origin && event.origin !== 'null') vscodeHostOrigin = event.origin;
      return;
    }
    if (!d || typeof d !== 'object' || d.type !== 'PLAB_RELOAD') return;
    const frame = $(FRAME);
    if (frame && frame.getAttribute('src')) { try { frame.contentWindow.location.reload(); } catch (_) { /* 跨窗口不可达时忽略 */ } }
  });
  // 此模块由 panelLazy.js 延迟加载，可能晚于外壳 appFrame 的 load 事件；握手必须可重试。
  requestVscodeHostReady();
  registerPanel('plab', { show: showPlabPage, hide: hidePlabPage, isOpen: isPlabPageOpen });
}
init();
