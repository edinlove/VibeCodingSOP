// Prompt Optimization 页面入口：模块导入、事件绑定与父页面消息处理
import './state.js';
import './utils.js';
import './api.js';
import './metadata.js';
import './metadataPreview.js';
import './workspace.js';
import './template.js';
import './filters.js';
import './selected.js';
import './builder.js';
import './deckRules.js';
import './deckOutput.js';
import './layout.js';
import { initOptimizationLayout, initLibraryTabs, initDeckPreviewFold, onSectionExpanded } from './layout.js';
import { expandTreeToLevel2 } from './workspace.js';
import { loadWorkDirConfig } from './api.js';
import { handleSelectedNodesData, bindMetadataEvents } from './metadata.js';
import { bindNodePreviewEvents } from './metadataPreview.js';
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
  // 设置“配置”页保存工作目录路径后，只刷新文件树。
  if (e.data && e.data.type === 'RELOAD_FILE_TREE') loadFileTree();
});

bindMetadataEvents();
bindNodePreviewEvents();
bindWorkspaceEvents();
loadWorkDirConfig();
bindFilterEvents();
bindTemplateEvents();
bindBuilderEvents();
bindDeckRuleEvents();
bindDeckOutputEvents();
initOptimizationLayout();
initLibraryTabs();
initDeckPreviewFold();
// 手风琴：展开“工作目录”时，文件树默认展开到第二层级（首次加载页面时不展开，避免影响性能）。
onSectionExpanded(function(id) {
  if (id === 'workspaceSection') expandTreeToLevel2();
});
document.addEventListener('deckSelectionChanged', function() {
  loadDeckRuleSources().catch(function(err) { console.error('Deck sources load failed:', err); });
});

// 取消：放在 Prompt 包与 Deck 规则两个子页签的操作条内（2026-12-23，底栏状态行不再有按钮）。
document.querySelectorAll('.opt-cancel-btn').forEach(function(btn) {
  btn.addEventListener('click', function() {
    window.parent.postMessage({ type: 'CLOSE_PROMPT_PANEL' }, '*');
  });
});

// 初始化：保持原请求顺序与未 await 的行为。
loadFileTree();
loadTemplateData();
loadDeckRuleSources().catch(function(err) { console.error('Deck sources load failed:', err); });
parent.postMessage({type: 'REQUEST_NODES'}, '*');
