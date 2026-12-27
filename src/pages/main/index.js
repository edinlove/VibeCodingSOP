// 主页面入口：按原脚本顺序加载各模块（依赖先于使用者）
import './state.js';
import './storage.js';
import './tree.js';
import './history.js';
import './layout.js';
import './selection.js';
import './panel.js';
import './nodeops.js';
import './md.js';
import './files.js';
import './links.js'; // 2026-12-24 节点挂载（依赖 files.js/layout.js/panel.js）
import './table.js';
import './logs.js';
import './todolist.js';
import './prompt.js';
// 2026-12-27 第 8 轮批次 4（B1/B2）：以下模块改为懒加载（不再在这里静态 import，主包因此更小、启动更快）：
//   框架 / DeckScript / Slide / plab / voice2md 5 个浮层面板 → 点击工具栏按钮（或悬停预取）时由 panelLazy.js + panelRegistry.js 加载；
//   frameworkManager.js（“从框架新建”弹窗）→ 首次点击 #frameworkNewBtn 时加载（panelLazy.js）；
//   apiAccounts.js（设置 → 大模型API 页签）→ 首次切到该页签时加载（logs.js → settingsLazy.js）；
//   设置 → 配置页签的 libraryConfig / frameworkConfig / scenarioConfig / voice2mdSettings → 首次切到“配置”页签时加载（settingsLazy.js）。
import './panelLazy.js';
import './modals.js';
import './settings.js';
import './init.js';
import './shortcuts.js'; // 画布快捷键（依赖上面的模块，放最后）
