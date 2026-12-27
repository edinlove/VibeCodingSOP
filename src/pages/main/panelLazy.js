// 2026-12-27 第 8 轮批次 4（B2/B3）：工具栏按钮 → 懒加载浮层面板（框架 / DeckScript / Slide / plab / voice2md）。
// 由 index.js 静态 import（很小）。捕获阶段统一处理，先于面板模块自己的监听（面板只处理“点其他工具栏按钮时收起自己”）。
// B3 悬停预取：鼠标停在按钮上 100 ms 才下载模块（只加载 + 绑定监听，不显示），扫过不触发。
// 2026-12-27 性能：悬停预取同时把面板 iframe（data-src → src）开始加载；首屏 load 后的空闲时间预载 plab（docsify 站点最重，约 26 个请求、1 s+）。
import { loadPanel, openPanel, panelNameForTarget, panelButtonId, isPanelRegistered, isPanelLoading, prefetchPanelFrame } from './panelRegistry.js';

// “从框架新建”按钮（#frameworkNewBtn，文件选择弹窗内）：frameworkManager.js 原先由 index.js 静态 import 绑定点击。
// 现在改为首次点击时才动态加载；模块加载后自带同名监听，所以已加载时这里不处理（避免弹两次）。
let frameworkManagerPromise = null;
function loadFrameworkManager() {
  if (!frameworkManagerPromise) frameworkManagerPromise = import('./frameworkManager.js').catch(err => { frameworkManagerPromise = null; throw err; });
  return frameworkManagerPromise;
}
export function isFrameworkManagerLoaded() { return !!frameworkManagerPromise; }

document.addEventListener('click', e => {
  const t = e.target;
  const name = panelNameForTarget(t);
  if (name) { openPanel(name).catch(err => console.error('打开面板失败：' + name, err)); return; }
  if (t && t.closest && t.closest('#frameworkNewBtn') && !frameworkManagerPromise) {
    loadFrameworkManager().then(m => m.beginFrameworkCreate()).catch(err => console.error('加载框架模块失败', err));
  }
}, true);

const HOVER_DELAY = 100;
let hoverTimer = null;
let hoverName = '';
let promptTimer = null;
function cancelHover() { clearTimeout(hoverTimer); hoverTimer = null; hoverName = ''; }
document.addEventListener('pointerover', e => {
  // Prompt 按钮（非懒加载模块，只预取 iframe）
  if (e.target && e.target.closest && e.target.closest('#promptBtn')) {
    clearTimeout(promptTimer);
    promptTimer = setTimeout(() => { promptTimer = null; prefetchPanelFrame('prompt'); }, HOVER_DELAY);
  }
  const name = panelNameForTarget(e.target);
  if (!name) { cancelHover(); return; }
  if (name !== hoverName) { clearTimeout(hoverTimer); hoverTimer = null; hoverName = name; }
  if (isPanelRegistered(name) || isPanelLoading(name)) return;
  clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => {
    hoverTimer = null;
    if (hoverName !== name || isPanelRegistered(name)) return;
    loadPanel(name).then(() => prefetchPanelFrame(name)).catch(() => { /* 失败时用户点击会再提示 */ });
  }, HOVER_DELAY);
}, true);
document.addEventListener('pointerout', e => {
  if (promptTimer && e.relatedTarget && e.relatedTarget.closest && !e.relatedTarget.closest('#promptBtn')) { clearTimeout(promptTimer); promptTimer = null; }
  const name = panelNameForTarget(e.target);
  if (!name || name !== hoverName) return;
  const to = e.relatedTarget;
  // 指针移到同一按钮内的子元素（图标 / 文字）不算离开
  if (to && to.closest && to.closest('#' + panelButtonId(name))) return;
  cancelHover();
}, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) cancelHover(); });

// 首屏空闲预载 plab：页面 load 后 requestIdleCallback（最长等 2.5 s）→ 加载模块 + iframe，只加载不显示。
// 只预载 plab：DeckScript / Slide / voice2md 的 iframe 打开时会发多个配置类 API（第 8 轮批次 4 B1 已刻意不在启动时发），留到悬停预取。
export const IDLE_PRELOAD = ['plab'];
let idlePreloaded = false;
export function idlePreload() {
  if (idlePreloaded || !document.getElementById('plabIframe')) return;
  idlePreloaded = true;
  loadPanel('plab').then(() => prefetchPanelFrame('plab')).catch(() => {});
}
export function isIdlePreloaded() { return idlePreloaded; }
if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__vcsopNoIdlePreload) {
  const start = () => {
    const ric = window.requestIdleCallback || function (fn) { return setTimeout(() => fn({ timeRemaining: () => 50, didTimeout: true }), 300); };
    ric(() => { if (!document.hidden) idlePreload(); }, { timeout: 2500 });
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}
