// 元数据整合算法、卡片渲染与节点数据 v2 序列化
import { VCSOPParser } from '../../core/format.js';
import { S } from './state.js';
import { escapeHtml, showToast } from './utils.js';

// ==================== 提示词内容提取 ====================
export function extractPromptContent(node) {
  if (!node) return '';
  var body = node.request != null ? node.request : (node.body || '');
  return (node.title || '') + (body ? '\n\n' + body : '');
}

export function nodeDataV2(node) {
  var view = node.meta;
  if (typeof view === 'string') {
    try { view = JSON.parse(view); } catch (e) { view = null; }
  }
  var source = {
    schema: 2, id: node.uuid || node.id, title: node.title,
    meta: view && view.meta || {
      type: node.type, priority: node.priority, status: node.status,
      module: node.module, estDays: node.estDays, mainline: node.mainline,
      created: node.created
    },
    journal: node.journal || [], body: node.request != null ? node.request : node.body
  };
  return JSON.parse(VCSOPParser.serializeNodeV2(source));
}

export function getRelevantNodesInOrder() {
  if (!S.currentTree || !S.selectedNodes.length) return [];
  var relevantIds = new Set();
  S.selectedNodes.forEach(function(node) {
    relevantIds.add(node.id);
    getAncestors(node.id, S.currentTree).forEach(function(a) { relevantIds.add(a.id); });
    getDescendants(node).forEach(function(d) { relevantIds.add(d.id); });
    var state = S.cardStates[node.id] || { ancestors: {}, descendants: {} };
    Object.keys(state.ancestors).forEach(function(id) { if (state.ancestors[id]) relevantIds.add(id); });
    Object.keys(state.descendants).forEach(function(id) { if (state.descendants[id]) relevantIds.add(id); });
  });
  return dfsSort(S.currentTree, relevantIds);
}

// ==================== 树操作工具函数 ====================
export function findNodeInTree(root, id) {
  if (root.id === id) return root;
  if (root.children) {
    for (var i = 0; i < root.children.length; i++) {
      var found = findNodeInTree(root.children[i], id);
      if (found) return found;
    }
  }
  return null;
}

export function getAncestors(targetId, root) {
  var ancestors = [];
  function dfs(node, path) {
    if (node.id === targetId) {
      ancestors = path.slice();
      return true;
    }
    if (node.children) {
      for (var i = 0; i < node.children.length; i++) {
        path.push(node);
        if (dfs(node.children[i], path)) return true;
        path.pop();
      }
    }
    return false;
  }
  dfs(root, []);
  return ancestors;
}

export function getDescendants(node) {
  var descendants = [];
  function dfs(n) {
    if (n.children) {
      n.children.forEach(function(child) {
        descendants.push(child);
        dfs(child);
      });
    }
  }
  dfs(node);
  return descendants;
}

export function getBranches(node) {
  // 按子节点分组，每个子节点及其子孙算一个分支
  var branches = [];
  if (!node.children || node.children.length === 0) return branches;
  node.children.forEach(function(child) {
    var branchNodes = [child];
    function collect(n) {
      if (n.children) {
        n.children.forEach(function(c) {
          branchNodes.push(c);
          collect(c);
        });
      }
    }
    collect(child);
    branches.push({ rootChild: child, nodes: branchNodes });
  });
  return branches;
}

// ==================== 元数据整合算法 ====================
export function collectRelevantNodeIds() {
  var relevantIds = new Set();
  S.selectedNodes.forEach(function(node) {
    relevantIds.add(node.id);
    // 祖宗节点
    var ancestors = getAncestors(node.id, S.currentTree);
    ancestors.forEach(function(a) { relevantIds.add(a.id); });
    // 子孙节点
    var descendants = getDescendants(node);
    descendants.forEach(function(d) { relevantIds.add(d.id); });
  });
  return relevantIds;
}

export function dfsSort(root, relevantIds) {
  var result = [];
  function dfs(node) {
    if (relevantIds.has(node.id)) {
      result.push(node);
    }
    if (node.children && node.children.length > 0) {
      // F1：同级顺序只由 children 决定；UUID 不是序号，禁止 parseInt(id)。
      node.children.forEach(dfs);
    }
  }
  dfs(root);
  return result;
}

// ==================== 元数据整合区渲染 ====================
// preserve：同一批选中节点内的“数据刷新”（Title/正文等被编辑时由主页面推送），
// 保留用户已勾选的祖宗/子孙复选框与卡片展开状态，避免每编辑一次就重置。
export function initMetadataSection(preserve) {
  var body = document.getElementById('metaCards') || document.getElementById('metadataBody');
  if (!S.currentTree || S.selectedNodeIds.length === 0) {
    body.innerHTML = '<div class="opt-placeholder">未收到选中节点数据</div>';
    updateStatSelectedNodes(0);
    updateStatRelatedNodes(0);
    return;
  }

  // 从树中提取选中节点对象，按DFS先序排序
  var allSelected = [];
  S.selectedNodeIds.forEach(function(id) {
    var n = findNodeInTree(S.currentTree, id);
    if (n) allSelected.push(n);
  });
  // 按整树的DFS先序遍历顺序排序，确保兄节点排在弟节点前面
  var sortedByDfs = dfsSort(S.currentTree, new Set(S.selectedNodeIds));
  S.selectedNodes = sortedByDfs.filter(function(n) {
    return S.selectedNodeIds.indexOf(n.id) >= 0;
  });

  // 初始化卡片状态
  var oldStates = (preserve && S.cardStates) ? S.cardStates : {};
  var expandedIds = {};
  if (preserve) {
    body.querySelectorAll('.meta-card.expanded').forEach(function(c) { expandedIds[c.dataset.nodeId] = 1; });
  }
  S.cardStates = {};
  S.selectedNodes.forEach(function(node) {
    if (oldStates[node.id]) { S.cardStates[node.id] = oldStates[node.id]; return; }
    var state = { ancestors: {}, descendants: {} };
    var ancestors = getAncestors(node.id, S.currentTree);
    // 祖宗节点：默认只勾选父节点（最后一个）
    ancestors.forEach(function(a, idx) {
      state.ancestors[a.id] = (idx === ancestors.length - 1);
    });
    // 子孙节点：默认勾选所有分支
    var branches = getBranches(node);
    branches.forEach(function(branch) {
      branch.nodes.forEach(function(n) {
        state.descendants[n.id] = true;
      });
    });
    S.cardStates[node.id] = state;
  });

  renderMetadataCards(preserve ? expandedIds : null);
  updateIntegrationContent();
  updateStatSelectedNodes(S.selectedNodes.length);
  updateStatRelatedNodes();
  // 2026-12-23：预览中的节点被编辑后，右侧只读预览随之刷新（节点已移除则清空提示）。
  document.dispatchEvent(new CustomEvent('metaDataRendered'));
}

export function renderMetadataCards(expandedIds) {
  var body = document.getElementById('metaCards') || document.getElementById('metadataBody');
  body.innerHTML = '';

  S.selectedNodes.forEach(function(node, index) {
    var expanded = expandedIds ? !!expandedIds[node.id] : index === 0;
    var card = createNodeCard(node, index, expanded);
    body.appendChild(card);
  });
}

export function createNodeCard(node, index, expanded) {
  if (expanded === undefined) expanded = index === 0;
  var card = document.createElement('div');
  card.className = 'meta-card';
  card.dataset.nodeId = node.id;
  if (expanded) card.classList.add('expanded');

  // 标题栏
  var header = document.createElement('div');
  header.className = 'meta-card-header';
  var titleSpan = document.createElement('span');
  titleSpan.className = 'meta-card-title';
  titleSpan.textContent = escapeHtml(node.title || '未命名');
  var toggleImg = document.createElement('img');
  toggleImg.className = 'meta-card-toggle';
  toggleImg.src = expanded ? './assets/icon-template-expand-up.png' : './assets/icon-template-expand-down.png';
  toggleImg.alt = expanded ? '折叠' : '展开';
  header.appendChild(titleSpan);
  header.appendChild(toggleImg);
  header.addEventListener('click', function() {
    card.classList.toggle('expanded');
    toggleImg.src = card.classList.contains('expanded') ? './assets/icon-template-expand-up.png' : './assets/icon-template-expand-down.png';
    toggleImg.alt = card.classList.contains('expanded') ? '折叠' : '展开';
  });
  card.appendChild(header);

  // 内容区
  var content = document.createElement('div');
  content.className = 'meta-card-content';

  // 1. 提示词内容文本区
  var promptSection = document.createElement('div');
  promptSection.className = 'meta-prompt-section';
  var promptTextarea = document.createElement('textarea');
  promptTextarea.className = 'meta-prompt-textarea';
  promptTextarea.readOnly = true;
  promptTextarea.value = extractPromptContent(node);
  promptSection.appendChild(promptTextarea);
  content.appendChild(promptSection);

  // 2. 祖宗节点集
  var ancestors = getAncestors(node.id, S.currentTree);
  if (ancestors.length > 0) {
    var ancestorSection = document.createElement('div');
    ancestorSection.className = 'meta-ancestor-section';
    var ancestorLabel = document.createElement('div');
    ancestorLabel.className = 'meta-subtitle';
    ancestorLabel.textContent = '祖宗节点元数据集';
    ancestorSection.appendChild(ancestorLabel);

    var ancestorList = document.createElement('div');
    ancestorList.className = 'meta-check-list';
    ancestors.forEach(function(a, idx) {
      var isParent = (idx === ancestors.length - 1);
      var row = createCheckboxRow(a.id, a.title || '未命名', 'ancestor', node.id, isParent);
      ancestorList.appendChild(row);
    });
    ancestorSection.appendChild(ancestorList);
    content.appendChild(ancestorSection);
  }

  // 3. 子孙节点集（按分支分组）
  var branches = getBranches(node);
  if (branches.length > 0) {
    var descendantSection = document.createElement('div');
    descendantSection.className = 'meta-descendant-section';
    var descLabel = document.createElement('div');
    descLabel.className = 'meta-subtitle';
    descLabel.textContent = '子孙节点元数据集';
    descendantSection.appendChild(descLabel);

    branches.forEach(function(branch, bidx) {
      var branchWrap = document.createElement('div');
      branchWrap.className = 'meta-branch';
      var branchTitle = document.createElement('div');
      branchTitle.className = 'meta-branch-title';
      branchTitle.textContent = '分支 ' + (bidx + 1) + '（' + (branch.rootChild.title || '未命名') + '）';
      branchWrap.appendChild(branchTitle);

      var branchList = document.createElement('div');
      branchList.className = 'meta-check-list';
      branch.nodes.forEach(function(n) {
        var row = createCheckboxRow(n.id, n.title || '未命名', 'descendant', node.id, true);
        branchList.appendChild(row);
      });
      branchWrap.appendChild(branchList);
      descendantSection.appendChild(branchWrap);
    });
    content.appendChild(descendantSection);
  }

  card.appendChild(content);
  return card;
}

export function createCheckboxRow(targetId, targetText, type, cardNodeId, checked) {
  // 2026-12-23：行 = 勾选标签 + “显示”按钮（眼睛图标，只读 Markdown 预览，不改变勾选）
  var row = document.createElement('div');
  row.className = 'meta-check-row';
  var label = document.createElement('label');
  label.className = 'meta-check-row-label';
  var cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = checked;
  cb.dataset.targetId = targetId;
  cb.dataset.type = type;
  cb.dataset.cardNodeId = cardNodeId;
  cb.addEventListener('change', function() {
    if (!S.cardStates[cardNodeId]) return;
    if (type === 'ancestor') {
      S.cardStates[cardNodeId].ancestors[targetId] = cb.checked;
    } else {
      S.cardStates[cardNodeId].descendants[targetId] = cb.checked;
    }
    updateIntegrationContent();
    updateStatRelatedNodes();
  });
  var span = document.createElement('span');
  span.className = 'meta-check-label';
  span.textContent = targetText + ' (' + targetId + ')';
  label.appendChild(cb);
  label.appendChild(span);
  var showBtn = document.createElement('button');
  showBtn.type = 'button';
  showBtn.className = 'meta-show-btn';
  showBtn.title = '显示：标题 + 正文（只读 Markdown 预览）';
  showBtn.setAttribute('aria-label', '显示 ' + targetText);
  var showImg = document.createElement('img');
  showImg.src = './assets/icon-preview-node-info.png';
  showImg.alt = '显示';
  showBtn.appendChild(showImg);
  showBtn.addEventListener('click', function(e) {
    e.preventDefault(); e.stopPropagation();
    document.dispatchEvent(new CustomEvent('metaShowNode', { detail: { id: targetId, title: targetText } }));
  });
  row.appendChild(label);
  row.appendChild(showBtn);
  return row;
}

export function updateIntegrationContent() {
  if (!S.currentTree || S.selectedNodes.length === 0) {
    S.integrationContent = '';
    return;
  }

  var sortedNodes = getRelevantNodesInOrder();
  var lines = ['# Core Task Instructions'];
  sortedNodes.forEach(function(node) {
    var content = extractPromptContent(node);
    if (content) {
      lines.push('');
      lines.push(content);
    }
  });
  S.integrationContent = lines.join('\n');
}

// ==================== 导出功能 ====================
export function exportMetadata() {
  if (!S.integrationContent) {
    alert('没有可导出的内容');
    return;
  }
  var now = new Date();
  var ts = now.getFullYear() +
    String(now.getMonth() + 1).padStart(2, '0') +
    String(now.getDate()).padStart(2, '0') +
    String(now.getHours()).padStart(2, '0') +
    String(now.getMinutes()).padStart(2, '0') +
    String(now.getSeconds()).padStart(2, '0');
  var filename = '元数据整合内容' + ts + '.md';
  var blob = new Blob([S.integrationContent], { type: 'text/markdown' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ==================== 统计更新 ====================
export function updateStatSelectedNodes(count) {
  document.getElementById('statSelectedNodes').textContent = count;
}

export function updateStatRelatedNodes() {
  var count = 0;
  S.selectedNodes.forEach(function(node) {
    var state = S.cardStates[node.id];
    if (!state) return;
    Object.keys(state.ancestors).forEach(function(id) {
      if (state.ancestors[id]) count++;
    });
    Object.keys(state.descendants).forEach(function(id) {
      if (state.descendants[id]) count++;
    });
  });
  document.getElementById('statRelatedNodes').textContent = count;
}

export function handleSelectedNodesData(data) {
  var newIds = data.selectedIds || [];
  var prevIds = S.selectedNodeIds || [];
  // 选中集合不变（同一批节点被编辑后重新推送）：只刷新数据，保留勾选/展开状态
  var sameSelection = !!S.currentTree && prevIds.length === newIds.length &&
    newIds.every(function(id) { return prevIds.indexOf(id) !== -1; });
  S.currentTree = data.tree;
  S.selectedNodeIds = newIds;
  S.currentFileName = data.fileName || null;
  S.previousSelectedIds = newIds.slice();
  if (import.meta.env.DEV) console.debug('[Optimization] Received tree + selectedIds:', S.selectedNodeIds);
  initMetadataSection(sameSelection);
  document.dispatchEvent(new CustomEvent('deckSelectionChanged'));
}

export function bindMetadataEvents() {
  document.getElementById('exportMetadataBtn').addEventListener('click', exportMetadata);
  document.getElementById('refreshMetadataBtn').addEventListener('click', function() {
    showToast('正在刷新节点信息...');
    parent.postMessage({type: 'REQUEST_NODES'}, '*');
  });
}
