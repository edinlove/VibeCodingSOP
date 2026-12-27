// 2026-12-27 第 8 轮批次 4（B2/B3）：工具栏按钮 → 懒加载浮层面板（框架 / DeckScript / Slide / plab / voice2md）。
// 由 index.js 静态 import（很小）。捕获阶段统一处理，先于面板模块自己的监听（面板只处理“点其他工具栏按钮时收起自己”）。
// B3 悬停预取：鼠标停在按钮上 100 ms 才下载模块（只加载 + 绑定监听，不显示），扫过不触发。
import { loadPanel, openPanel, panelNameForTarget, panelButtonId, isPanelRegistered, isPanelLoading } from './panelRegistry.js';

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
function cancelHover() { clearTimeout(hoverTimer); hoverTimer = null; hoverName = ''; }
document.addEventListener('pointerover', e => {
  const name = panelNameForTarget(e.target);
  if (!name) { cancelHover(); return; }
  if (name !== hoverName) { clearTimeout(hoverTimer); hoverTimer = null; hoverName = name; }
  if (isPanelRegistered(name) || isPanelLoading(name)) return;
  clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => {
    hoverTimer = null;
    if (hoverName === name && !isPanelRegistered(name)) loadPanel(name).catch(() => { /* 失败时用户点击会再提示 */ });
  }, HOVER_DELAY);
}, true);
document.addEventListener('pointerout', e => {
  const name = panelNameForTarget(e.target);
  if (!name || name !== hoverName) return;
  const to = e.relatedTarget;
  // 指针移到同一按钮内的子元素（图标 / 文字）不算离开
  if (to && to.closest && to.closest('#' + panelButtonId(name))) return;
  cancelHover();
}, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) cancelHover(); });
