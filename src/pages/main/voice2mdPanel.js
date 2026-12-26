// 2026-12-26 voice2md 一期：工具栏“voice2md”按钮 → 全屏浮层内嵌 voice2md.html（原 Voice2text 的 Node 移植）。
// 交互同 plab / DeckScript / Slide：懒加载 iframe、点击其他工具栏按钮先收起、Esc 关闭；页内发 VOICE2MD_CLOSE 收起。
// 浮层页头（index.html #voice2mdOverlay .plab-page-head）：标题 + “在新标签页打开”图标 + 设置页同款关闭按钮。
// 页内“管理账户…”/“去设置”→ postMessage VOICE2MD_OPEN_SETTINGS_API → 父页面打开 设置 → 大模型API 并定位账户（Q27 A）。
import { ensureIframeLoaded } from './prompt.js';
import { closeAllPanels, openSettingsPanel } from './modals.js';
import { hideDeckScriptPage, isDeckScriptPageOpen } from './deckscriptPanel.js';
import { hideSlidePage, isSlidePageOpen } from './slidePanel.js';
import { hidePlabPage, isPlabPageOpen } from './plabPanel.js';
const OVERLAY = 'voice2mdOverlay';
const FRAME = 'voice2mdIframe';
function $(id) { return document.getElementById(id); }
export function showVoice2mdPage() {
  const overlay = $(OVERLAY);
  if (!overlay) return;
  closeAllPanels();
  if (isDeckScriptPageOpen()) hideDeckScriptPage();
  if (isSlidePageOpen()) hideSlidePage();
  if (isPlabPageOpen()) hidePlabPage();
  ensureIframeLoaded(FRAME);
  overlay.style.display = 'flex';
}
export function hideVoice2mdPage() {
  const overlay = $(OVERLAY);
  if (overlay) overlay.style.display = 'none';
}
export function isVoice2mdPageOpen() {
  const overlay = $(OVERLAY);
  return !!overlay && overlay.style.display !== 'none';
}
export function openSettingsApi(accountId) {
  hideVoice2mdPage();
  openSettingsPanel();
  if (typeof window.__vcsopShowSettingsTab === 'function') window.__vcsopShowSettingsTab('api', { accountId: accountId || '' });
  else { try { document.dispatchEvent(new CustomEvent('vcsop-settings-api', { detail: { accountId: accountId || '' } })); } catch (_) { /* 忽略 */ } }
}
document.addEventListener('click', e => {
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('#voice2mdBtn')) { showVoice2mdPage(); return; }
  if (t.closest('#voice2mdCloseBtn')) { hideVoice2mdPage(); return; }
  if (t.closest('.left-toolbar .toolbar-btn') && isVoice2mdPageOpen()) hideVoice2mdPage();
  if (t.closest('#frameworksBtn') && isVoice2mdPageOpen()) hideVoice2mdPage();
}, true);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !isVoice2mdPageOpen()) return;
  e.stopPropagation();
  hideVoice2mdPage();
}, true);
window.addEventListener('message', event => {
  const frame = $(FRAME);
  if (!frame || !frame.contentWindow || event.source !== frame.contentWindow || !event.data || !event.data.type) return;
  if (event.data.type === 'VOICE2MD_CLOSE') hideVoice2mdPage();
  if (event.data.type === 'VOICE2MD_OPEN_SETTINGS_API') openSettingsApi(event.data.accountId);
});
// 设置页改了 ffmpeg / 默认档位 / 账户：已打开的 voice2md 页重新读取状态
window.addEventListener('message', event => {
  const d = event.data;
  if (!d || typeof d !== 'object' || d.type !== 'VOICE2MD_RELOAD') return;
  const frame = $(FRAME);
  if (frame && frame.getAttribute('src')) { try { frame.contentWindow.postMessage({ type: 'RELOAD' }, '*'); } catch (_) { /* 忽略 */ } }
});
