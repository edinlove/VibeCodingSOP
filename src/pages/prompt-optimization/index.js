// Prompt Optimization 页面入口：模块导入、事件绑定与父页面消息处理
import './state.js';
import './utils.js';
import './api.js';
import './metadata.js';
import './workspace.js';
import './template.js';
import './filters.js';
import './selected.js';
import './builder.js';
import './deckRules.js';
import './deckOutput.js';
import './layout.js';
import { initOptimizationLayout, initLibraryTabs, showLibraryTab, expandSection } from './layout.js';
import { loadWorkDirConfig } from './api.js';
import { handleSelectedNodesData, bindMetadataEvents } from './metadata.js';
import { loadFileTree, bindWorkspaceEvents } from './workspace.js';
import { loadTemplateData, bindFilterEvents } from './filters.js';
import { bindTemplateEvents } from './template.js';
import { bindBuilderEvents } from './builder.js';
import { loadDeckRuleSources, bindDeckRuleEvents } from './deckRules.js';
import { bindDeckOutputEvents } from './deckOutput.js';

// 节点数据与模板库刷新保持独立监听，与原来的两个监听器一致。
window.addEventListener('message', function(e) {
  if (e.data && e.data.type === 'SELECTED_NODES_DATA') {
    handleSelectedNodesData(e.data);
  }
});

window.addEventListener('message', function(e) {
  if (e.data && (e.data.type === 'RELOAD_TEMPLATES' || e.data.type === 'TEMPLATE_LIBRARY_UPDATED')) {
    loadTemplateData();
    loadDeckRuleSources().catch(function(err) { console.error('Deck rules refresh failed:', err); });
  }
});

bindMetadataEvents();
bindWorkspaceEvents();
loadWorkDirConfig();
bindFilterEvents();
bindTemplateEvents();
bindBuilderEvents();
bindDeckRuleEvents();
bindDeckOutputEvents();
initOptimizationLayout();
initLibraryTabs();
// L 阶段：底栏“Prompt 包 / Deck”统计可点击，切到对应子页签并展开 Library 区域（只改显示）。
function jumpToLibrary(which) {
  showLibraryTab(which);
  expandSection('librarySection');
  const header = document.getElementById('libraryHeader');
  if (header && header.scrollIntoView) header.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
document.getElementById('statPromptLink').addEventListener('click', function() { jumpToLibrary('prompt'); });
document.getElementById('statDeckLink').addEventListener('click', function() { jumpToLibrary('deck'); });
document.addEventListener('deckSelectionChanged', function() {
  loadDeckRuleSources().catch(function(err) { console.error('Deck sources load failed:', err); });
});

// 底部按钮
document.getElementById('cancelBtn').addEventListener('click', function() {
  window.parent.postMessage({ type: 'CLOSE_PROMPT_PANEL' }, '*');
});

// 初始化：保持原请求顺序与未 await 的行为。
loadFileTree();
loadTemplateData();
loadDeckRuleSources().catch(function(err) { console.error('Deck sources load failed:', err); });
parent.postMessage({type: 'REQUEST_NODES'}, '*');
