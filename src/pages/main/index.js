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
import './frameworkManager.js';
import './table.js';
import './logs.js';
import './todolist.js';
import './prompt.js';
import './frameworksPanel.js';
import './deckscriptPanel.js';
import './slidePanel.js'; // 2026-12-25 阶段 C：Slide 页（与 DeckScript 页互斥显示）
import './plabPanel.js'; // 2026-12-26 plab 一期：plab 知识库页（与 DeckScript / Slide 互斥显示）
import './voice2mdPanel.js'; // 2026-12-26 voice2md 一期：语音转写页（与 DeckScript / Slide / plab 互斥显示）
import './apiAccounts.js'; // 2026-12-26 设置 → 大模型API 页签（账户与密钥，只显示掩码）
import './modals.js';
import './settings.js';
import './init.js';
import './shortcuts.js'; // 画布快捷键（依赖上面的模块，放最后）
