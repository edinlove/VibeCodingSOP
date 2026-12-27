// 2026-12-26 voice2md 一期：工具栏“voice2md”按钮 → 全屏浮层内嵌 voice2md.html（原 Voice2text 的 Node 移植）。
// 交互同 plab / DeckScript / Slide：懒加载 iframe、点击其他工具栏按钮先收起、Esc 关闭；页内发 VOICE2MD_CLOSE 收起。
// 2026-12-26 二期：去掉浮层左侧竖条页头，“在新标签页打开”移入页面工具栏“刷新”右侧（voice2md.html #v2mNewTab）。
// 页内“管理账户…”/“去设置”→ postMessage VOICE2MD_OPEN_SETTINGS_API → 父页面打开 设置 → 大模型API 并定位账户（Q27 A）。
// 设置 → 大模型API“去 ② 转写记录 查看”→ postMessage VOICE2MD_OPEN_RECORDS → 关设置面板、开 voice2md 浮层并切到 ②。
// 2026-12-27 第 8 轮批次 4（B2）：模块懒加载，监听在 init() 中绑定（幂等）并 registerPanel；
// apiAccounts.js 的“去 ② 转写记录”改为经 panelRegistry.loadPanel('voice2md') 后再 openRecordsTab。
import { ensureIframeLoaded } from './prompt.js';
import { closeAllPanels, openSettingsPanel, closeSettingsPanel } from './modals.js';
import { registerPanel } from './panelRegistry.js';
const OVERLAY = 'voice2mdOverlay';
const FRAME = 'voice2mdIframe';
function $(id) { return document.getElementById(id); }
export function showVoice2mdPage() {
  const overlay = $(OVERLAY);
  if (!overlay) return;
  closeAllPanels();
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
export function openRecordsTab() {
  try { closeSettingsPanel(); } catch (_) { /* 忽略 */ }
  showVoice2mdPage();
  const frame = $(FRAME);
  if (!frame) return;
  const send = () => { try { frame.contentWindow.postMessage({ type: 'VOICE2MD_SHOW_TAB', tab: 'records' }, '*'); } catch (_) { /* 忽略 */ } };
  // 同源页面：文档已加载完成则立即发；首次打开（刚设置 src）则等 load 后再发，避免页面未初始化
  let ready = false;
  try { const d = frame.contentWindow && frame.contentWindow.document; ready = !!d && d.readyState === 'complete' && !!d.getElementById('v2mTabRecords'); } catch (_) { ready = false; }
  if (ready) send(); else frame.addEventListener('load', send, { once: true });
}

let inited = false;
export function init() {
  if (inited) return;
  inited = true;
  document.addEventListener('click', e => {
    const t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('.left-toolbar .toolbar-btn') && !t.closest('#voice2mdBtn') && isVoice2mdPageOpen()) hideVoice2mdPage();
  }, true);
  // 设置 → 大模型API“去 ② 转写记录 查看”（主页面内 dispatch；apiAccounts.js）
  document.addEventListener('vcsop-voice2md-open-records', openRecordsTab);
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
    if (event.data.type === 'VOICE2MD_OPEN_RECORDS') openRecordsTab();
  });

  // 2026-12-26 三期：设置页在主页面内（不是 iframe），保存/删除/停用/启用账户后由这里转发 RELOAD 给浮层 iframe
  document.addEventListener('vcsop-voice2md-reload', () => {
    const frame = $(FRAME);
    if (frame && frame.getAttribute('src')) { try { frame.contentWindow.postMessage({ type: 'RELOAD' }, '*'); } catch (_) { /* 忽略 */ } }
  });
  // 设置页改了 ffmpeg / 默认档位 / 账户：已打开的 voice2md 页重新读取状态
  window.addEventListener('message', event => {
    const d = event.data;
    if (!d || typeof d !== 'object' || d.type !== 'VOICE2MD_RELOAD') return;
    const frame = $(FRAME);
    if (frame && frame.getAttribute('src')) { try { frame.contentWindow.postMessage({ type: 'RELOAD' }, '*'); } catch (_) { /* 忽略 */ } }
  });
  registerPanel('voice2md', { show: showVoice2mdPage, hide: hideVoice2mdPage, isOpen: isVoice2mdPageOpen });
}
init();
