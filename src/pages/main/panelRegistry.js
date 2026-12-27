// 2026-12-27 第 8 轮批次 4（B2）：工具栏浮层面板懒加载注册表。
// 背景：index.js 原先静态 import frameworks/deckscript/slide/plab/voice2md 5 个面板模块，首屏多下载约 15 KB 源码
// （它们只绑定监听，首屏不用），且新增面板就要改入口。改为：
//   ① 点击工具栏按钮（或悬停预取，B3）时才动态 import 面板模块；
//   ② 面板模块加载时 init()（幂等）绑定监听并 registerPanel(name, { show, hide, isOpen })；
//   ③ modals.js closeAllPanels() 末尾调用 closeLazyPanels()，打开任一面板时统一收起其他已加载面板
//      （原先是面板之间互相静态 import 调用 hideXxxPage，现在不需要）。
// 本模块是叶子模块：只动态 import 面板模块（面板模块又静态 import 本模块，形成“静态 ← 动态”单向依赖，不会循环）。
const PANELS = {
  frameworks: { button: 'frameworksBtn', load: () => import('./frameworksPanel.js') },
  deckscript: { button: 'deckScriptBtn', load: () => import('./deckscriptPanel.js') },
  slide: { button: 'slideBtn', load: () => import('./slidePanel.js') },
  plab: { button: 'plabBtn', load: () => import('./plabPanel.js') },
  voice2md: { button: 'voice2mdBtn', load: () => import('./voice2mdPanel.js') }
};
const registered = new Map(); // name → { show, hide, isOpen }
const loading = new Map(); // name → Promise（加载失败时删除，可重试）

export function panelNames() { return Object.keys(PANELS); }
export function panelButtonId(name) { return PANELS[name] ? PANELS[name].button : ''; }
// 点击目标命中的工具栏按钮 → 面板名（'' = 不是面板按钮）
export function panelNameForTarget(target) {
  if (!target || !target.closest) return '';
  for (const name of Object.keys(PANELS)) {
    if (target.closest('#' + PANELS[name].button)) return name;
  }
  return '';
}

export function registerPanel(name, api) {
  if (!PANELS[name]) throw new Error('未登记的面板：' + name);
  registered.set(name, api || {});
}
export function getPanel(name) { return registered.get(name) || null; }
export function isPanelRegistered(name) { return registered.has(name); }
export function isPanelLoading(name) { return loading.has(name); }

// 收起所有“已加载且当前打开”的懒加载面板（except 用于排除刚打开的那个，一般不需要）
export function closeLazyPanels(except) {
  registered.forEach((api, name) => {
    if (name === except || !api) return;
    let open = true;
    try { if (typeof api.isOpen === 'function') open = !!api.isOpen(); } catch (_) { open = true; }
    if (!open) return;
    try { if (typeof api.hide === 'function') api.hide(); } catch (e) { console.error('收起面板失败：' + name, e); }
  });
}

// 加载（只下载并 init，不显示）；重复调用返回同一个 Promise
export function loadPanel(name) {
  const def = PANELS[name];
  if (!def) return Promise.reject(new Error('未知面板：' + name));
  if (loading.has(name)) return loading.get(name);
  const p = def.load().then(mod => {
    try { if (mod && typeof mod.init === 'function') mod.init(); } catch (e) { console.error('面板初始化失败：' + name, e); }
    if (!registered.has(name)) throw new Error('面板未注册：' + name);
    return mod;
  }).catch(err => { loading.delete(name); throw err; });
  loading.set(name, p);
  return p;
}

// 加载后打开
export function openPanel(name) {
  return loadPanel(name).then(() => {
    const api = registered.get(name);
    if (api && typeof api.show === 'function') api.show();
  });
}
