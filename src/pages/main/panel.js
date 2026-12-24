// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { VCSOPParser } from '../../core/format.js';
import { clientLog } from '../../core/logger.js';
import { showToastMsg } from '../../core/ui/toast.js';
import { saveState } from './history.js';
import { createNodeEl, fullRender, renderConnections, updateTransform } from './layout.js';
import { collectFormatErrors, refreshMdEditorFromCanvas, syncMdPanelFromCanvas } from './md.js';
import { restoreTempSave } from './modals.js';
import { safeLocalStorageSet, tempNodeKey } from './storage.js';
import { scheduleTableUpdate } from './table.js';
import { renderActiveTodolist } from './todolist.js';
import { buildParentMap, cascadeInherit, findNode, findParent, generateMetadata, getLevel, getLevelOrder, isRoot, scheduleAutoTempSave, syncCodeBlockFieldsToNode } from './tree.js';
import { S } from './state.js';

function syncBatchPanel() {
    // Analyze common values across selected nodes
    var nodes = [];
    S.selectedIds.forEach(function(id) {
      var n = findNode(S.data, id);
      if (n) nodes.push(n);
    });
    if (nodes.length === 0) return;

    // Type: show common or mixed
    var types = new Set(nodes.map(function(n) { return n.type; }));
    document.querySelectorAll('#typeSelect .type-icon-item').forEach(function(el) {
      if (types.size === 1 && el.getAttribute('data-value') === nodes[0].type) {
        el.classList.add('selected');
      } else {
        el.classList.remove('selected');
      }
    });
    // If all same, add selected; otherwise show mixed state
    var batchTypeHint = document.getElementById('batchTypeHint');
    if (types.size > 1) {
      batchTypeHint.textContent = '(多种)';
      batchTypeHint.style.display = '';
    } else {
      batchTypeHint.textContent = '';
      batchTypeHint.style.display = 'none';
    }

    var statuses = new Set(nodes.map(function(n) { return n.status; }));
    document.querySelectorAll('#statusSelect .icon-item').forEach(function(el) {
      if (statuses.size === 1 && el.getAttribute('data-value') === nodes[0].status) {
        el.classList.add('selected');
      } else {
        el.classList.remove('selected');
      }
    });
    var batchStatusHint = document.getElementById('batchStatusHint');
    if (statuses.size > 1) {
      batchStatusHint.textContent = '(多种)';
      batchStatusHint.style.display = '';
    } else {
      batchStatusHint.textContent = '';
      batchStatusHint.style.display = 'none';
    }

    var priorities = new Set(nodes.map(function(n) { return n.priority; }));
    document.querySelectorAll('#prioritySelect .icon-item').forEach(function(el) {
      if (priorities.size === 1 && el.getAttribute('data-value') === nodes[0].priority) {
        el.classList.add('selected');
      } else {
        el.classList.remove('selected');
      }
    });
    var batchPriorityHint = document.getElementById('batchPriorityHint');
    if (priorities.size > 1) {
      batchPriorityHint.textContent = '(多种)';
      batchPriorityHint.style.display = '';
    } else {
      batchPriorityHint.textContent = '';
      batchPriorityHint.style.display = 'none';
    }

    var mainlines = new Set(nodes.map(function(n) { return n.mainline; }));
    document.querySelectorAll('#mainlineSelect .icon-item').forEach(function(el) {
      if (mainlines.size === 1 && el.getAttribute('data-value') === nodes[0].mainline) {
        el.classList.add('selected');
      } else {
        el.classList.remove('selected');
      }
    });
    var batchMainlineHint = document.getElementById('batchMainlineHint');
    if (mainlines.size > 1) {
      batchMainlineHint.textContent = '(多种)';
      batchMainlineHint.style.display = '';
    } else {
      batchMainlineHint.textContent = '';
      batchMainlineHint.style.display = 'none';
    }

    var modules = new Set(nodes.map(function(n) { return n.module || ''; }));
    var batchModuleHint = document.getElementById('batchModuleHint');
    var batchModuleInput = document.getElementById('batchModuleInput');
    if (modules.size > 1) {
      batchModuleHint.textContent = '(多种)';
      batchModuleHint.style.display = '';
      batchModuleInput.value = '';
      batchModuleInput.placeholder = '批量设置Module (留空不修改)';
    } else {
      batchModuleHint.textContent = '';
      batchModuleHint.style.display = 'none';
      batchModuleInput.value = nodes[0].module || '';
      batchModuleInput.placeholder = '';
    }

    // EstDays batch sync
    var estDaysSet = new Set(nodes.map(function(n) { return String(n.estDays || '0'); }));
    var batchEstDaysHint = document.getElementById('batchEstDaysHint');
    var batchEstDaysSelect = document.getElementById('batchEstDaysSelect');
    if (estDaysSet.size > 1) {
      batchEstDaysHint.textContent = '(多种)';
      batchEstDaysHint.style.display = '';
      batchEstDaysSelect.value = '';
    } else {
      batchEstDaysHint.textContent = '';
      batchEstDaysHint.style.display = 'none';
      batchEstDaysSelect.value = String(nodes[0].estDays || '0');
    }

    // Update batch count
    document.getElementById('batchCount').textContent = nodes.length + ' 个节点已选中';
  }

function getSelected() { return S.selectedId ? findNode(S.data, S.selectedId) : null; }

function syncPanelFromNodeLegacy(skipTempRestore) {
    var node = getSelected();
    if (!node) return;
    if (S.selectedIds.size > 1) {
      // In multi-select mode, sync batch panel instead
      syncBatchPanel();
      return;
    }
    S.panelSyncGuard = true;
    document.getElementById('titleInput').value = node.title;
    document.getElementById('moduleInput').value = node.module||'';
    document.getElementById('createdInput').value = node.created||'';
    document.getElementById('estDaysSelect').value = node.estDays||'0';
    // Check for temp-saved nodeInfo first (only when switching nodes, not during edit)
    var tempText = skipTempRestore ? null : restoreTempSave(node.id);
    var metadataText = tempText !== null ? tempText : generateMetadata(node);
    // Preserve cursor position in nodeTextarea
    var nodeTextarea = document.getElementById('nodeTextarea');
    var oldSelStart = nodeTextarea.selectionStart;
    var oldSelEnd = nodeTextarea.selectionEnd;
    nodeTextarea.value = metadataText;
    // Restore cursor if it was within the text
    if (document.activeElement === nodeTextarea && oldSelStart <= metadataText.length) {
      nodeTextarea.setSelectionRange(oldSelStart, oldSelEnd);
    }
    // If temp-saved content exists, update request so exportMD includes it
    if (tempText !== null) {
      syncCodeBlockFieldsToNode(node, metadataText);
    }

    // Type
    document.querySelectorAll('#typeSelect .type-icon-item').forEach(function(el) {
      el.classList.toggle('selected', el.getAttribute('data-value')===node.type);
    });
    // Status
    document.querySelectorAll('#statusSelect .icon-item').forEach(function(el) {
      el.classList.toggle('selected', el.getAttribute('data-value')===node.status);
    });
    // Priority
    document.querySelectorAll('#prioritySelect .icon-item').forEach(function(el) {
      el.classList.toggle('selected', el.getAttribute('data-value')===node.priority);
    });
    // Mainline
    document.querySelectorAll('#mainlineSelect .icon-item').forEach(function(el) {
      el.classList.toggle('selected', el.getAttribute('data-value')===node.mainline);
    });
    // Mainline row red
    var mr = document.getElementById('mainlineRow');
    if (node.mainline==='🔴') mr.classList.add('mainline-red');
    else mr.classList.remove('mainline-red');
    // Journal
    var biJournal = document.getElementById('biJournal');
    if (biJournal) biJournal.textContent = formatJournalDisplay(node.journal);
    // Sync to other textarea panels
    S.panelSyncGuard = false;
  }

function syncPanelToNodeLegacy() {
    if (S.panelSyncGuard) return; // prevent circular updates
    if (S.selectedIds.size > 1) {
      // Batch mode: only update Type/Status/Priority/Mainline/Module for all selected nodes
      saveState();
      var ts = document.querySelector('#typeSelect .type-icon-item.selected');
      var newType = ts ? ts.getAttribute('data-value') : null;
      var ss = document.querySelector('#statusSelect .icon-item.selected');
      var newStatus = ss ? ss.getAttribute('data-value') : null;
      var ps = document.querySelector('#prioritySelect .icon-item.selected');
      var newPriority = ps ? ps.getAttribute('data-value') : null;
      var ms = document.querySelector('#mainlineSelect .icon-item.selected');
      var newMainline = ms ? ms.getAttribute('data-value') : null;
      var batchModuleInput = document.getElementById('batchModuleInput');
      var newModule = batchModuleInput.value;
      var batchEstDaysSelect = document.getElementById('batchEstDaysSelect');
      var newEstDays = batchEstDaysSelect ? batchEstDaysSelect.value : '';

      S.selectedIds.forEach(function(id) {
        var node = findNode(S.data, id);
        if (!node) return;
        if (S.lastInteractedSelector === 'typeSelect' && newType) node.type = newType;
        if (S.lastInteractedSelector === 'statusSelect' && newStatus) node.status = newStatus;
        if (S.lastInteractedSelector === 'prioritySelect' && newPriority) node.priority = newPriority;
        if (S.lastInteractedSelector === 'mainlineSelect' && newMainline) node.mainline = newMainline;
        if (newModule) node.module = newModule;
        if (newEstDays !== '') node.estDays = newEstDays;
        node.nodeInfo = generateMetadata(node);
        cascadeInherit(node);
      });
      fullRender();
      syncBatchPanel();
      return;
    }

    var node = getSelected();
    if (!node) return;
    if (S.panelSyncGuard) return;
    saveState();
    node.title = document.getElementById('titleInput').value;
    node.module = document.getElementById('moduleInput').value;
    node.created = document.getElementById('createdInput').value;
    node.estDays = document.getElementById('estDaysSelect').value;

    // Parse metadata textarea: extract request from edited content
    var metaVal = document.getElementById('nodeTextarea').value;
    var generatedMeta = generateMetadata(node);
    if (metaVal !== generatedMeta) {
      syncCodeBlockFieldsToNode(node, metaVal);
    }

    var ts = document.querySelector('#typeSelect .type-icon-item.selected');
    if (ts && ts.getAttribute('data-value') !== node.type && S.lastInteractedSelector === 'typeSelect') node.type = ts.getAttribute('data-value');
    var ss = document.querySelector('#statusSelect .icon-item.selected');
    if (ss && ss.getAttribute('data-value') !== node.status && S.lastInteractedSelector === 'statusSelect') node.status = ss.getAttribute('data-value');
    var ps = document.querySelector('#prioritySelect .icon-item.selected');
    if (ps && ps.getAttribute('data-value') !== node.priority && S.lastInteractedSelector === 'prioritySelect') node.priority = ps.getAttribute('data-value');
    var ms = document.querySelector('#mainlineSelect .icon-item.selected');
    if (ms && ms.getAttribute('data-value') !== node.mainline && S.lastInteractedSelector === 'mainlineSelect') node.mainline = ms.getAttribute('data-value');

    // Cascade inherit Priority/Module/Type to children
    cascadeInherit(node);

    scheduleAutoTempSave();

    fullRender();
  }

function setElValueIfIdle(id, value) {
    var el = document.getElementById(id);
    if (!el) return;
    if (document.activeElement === el) return;
    var v = (value === undefined || value === null) ? '' : String(value);
    if (el.value !== v) el.value = v;
  }

function setConfigButtonStates(node) {
    document.querySelectorAll('#typeSelect .type-icon-item').forEach(function(el) {
      el.classList.toggle('selected', el.getAttribute('data-value') === node.type);
    });
    document.querySelectorAll('#statusSelect .icon-item').forEach(function(el) {
      el.classList.toggle('selected', el.getAttribute('data-value') === node.status);
    });
    document.querySelectorAll('#prioritySelect .icon-item').forEach(function(el) {
      el.classList.toggle('selected', el.getAttribute('data-value') === node.priority);
    });
    document.querySelectorAll('#mainlineSelect .icon-item').forEach(function(el) {
      el.classList.toggle('selected', el.getAttribute('data-value') === node.mainline);
    });
    var mr = document.getElementById('mainlineRow');
    if (mr) { if (node.mainline === '🔴') mr.classList.add('mainline-red'); else mr.classList.remove('mainline-red'); }
  }

function refreshJsonViews(node) {
    ['nodeTextarea'].forEach(function(id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.readOnly = true;
      if (document.activeElement !== el) el.value = node.nodeInfo;
      el.dataset.ownerId = node.id;
    });
  }

function applyPanelBody(value) {
    var node = getSelected();
    if (!node || S.selectedIds.size > 1 || (node.parseError && node.parseError.length)) return;
    saveState();
    node.body = node.request = node.description = value;
    generateMetadata(node); // derived JSON only; do not reverse-parse any textarea
    refreshJsonViews(node);
    scheduleAutoTempSave();
    scheduleRefreshMdEditor();
    if (typeof window.__vcsopOptimizationSync === 'function') window.__vcsopOptimizationSync();
  }

function truncateText(str, n) {
    str = String(str == null ? '' : str);
    return str.length > n ? str.slice(0, n) + '…' : str;
  }

// 正文输入框上方的只读信息行：显示当前选中节点的简要信息；未选中节点时红色提示并禁用输入
function updateBodyNodeInfo(node) {
    var infoEl = document.getElementById('bodyNodeInfo');
    var bodyEl = document.getElementById('nodeBodyTextarea');
    if (!infoEl || !bodyEl) return;
    if (!node) {
      infoEl.textContent = '未选中节点：请先在画布中点击选中一个节点，正文不可编辑，也无法保存';
      infoEl.title = infoEl.textContent;
      infoEl.classList.add('no-node');
      bodyEl.readOnly = true;
      bodyEl.value = '';
      bodyEl.dataset.ownerId = '';
      bodyEl.placeholder = '请先选中一个节点';
      return;
    }
    var parts = ['Title：' + truncateText(node.title || '（未命名）', 28)];
    if (node.type) parts.push('Type:' + node.type);
    if (node.status) parts.push('Status:' + node.status);
    if (node.priority) parts.push('Priority:' + node.priority);
    if (node.module) parts.push('Module:' + truncateText(node.module, 16));
    infoEl.textContent = parts.join('  ·  ');
    infoEl.title = '当前节点：' + (node.title || '（未命名）') + (node.id ? '（' + node.id + '）' : '');
    infoEl.classList.remove('no-node');
    bodyEl.readOnly = false;
    bodyEl.placeholder = '在此输入正文（Markdown），回车换行；点标题栏保存图标立即写文件';
  }

function refreshNodeViews(node, opts) {
    opts = opts || {};
    if (!node) return;
    node.nodeInfo = generateMetadata(node);
    if (opts.replaceCanvas !== false) {
      var oldEl = S.content.querySelector('.mindmap-node[data-id="' + node.id + '"]');
      if (oldEl) {
        var newEl = createNodeEl(node);
        if (S.selectedIds.has(node.id)) newEl.classList.add('selected');
        oldEl.replaceWith(newEl);
      }
      renderConnections();
    } else {
      var el = S.content.querySelector('.mindmap-node[data-id="' + node.id + '"]');
      // skipCanvasTitle：画布标题正在 contentEditable 编辑时，不回写其文本节点
      if (el && !opts.skipCanvasTitle) {
        var t = el.querySelector('.node-title-text');
        if (t) t.textContent = node.title || '新节点';
        var na = el.querySelector('.node-name-area');
        if (na) na.classList.toggle('is-placeholder', !node.title || node.title === '新节点');
      }
    }
    if (node.id === S.selectedId && S.selectedIds.size === 1) {
      setElValueIfIdle('titleInput', node.title || '');
      setElValueIfIdle('moduleInput', node.module || '');
      setElValueIfIdle('createdInput', node.created || '');
      var est = document.getElementById('estDaysSelect');
      if (est) est.value = node.estDays || '0';
      var bodyEl = document.getElementById('nodeBodyTextarea');
      var bodyModule = document.getElementById('nodeBodyModule');
      if (bodyEl && document.activeElement !== bodyEl) bodyEl.value = node.body || '';
      if (bodyEl) bodyEl.dataset.ownerId = node.id;
      if (bodyModule) bodyModule.style.display = '';
      updateBodyNodeInfo(node);
      refreshJsonViews(node);
      setConfigButtonStates(node);
      var biJournal = document.getElementById('biJournal');
      if (biJournal) biJournal.textContent = formatJournalDisplay(node.journal);
      updateBasicInfo();
    }
    scheduleRefreshMdEditor();
    scheduleTodolistRefresh();
    scheduleTableUpdate();
    if (typeof window.__vcsopOptimizationSync === 'function') window.__vcsopOptimizationSync();
  }

function syncPanelFromNode(skipTempRestore) {
    if (typeof window.__vcsopOptimizationSync === 'function') window.__vcsopOptimizationSync();
    var node = getSelected();
    var bodyModule = document.getElementById('nodeBodyModule');
    if (!node) { if (bodyModule) bodyModule.style.display = ''; updateBodyNodeInfo(null); return; }
    if (S.selectedIds.size > 1) { if (bodyModule) bodyModule.style.display = 'none'; updateBodyNodeInfo(null); syncBatchPanel(); return; }
    if (bodyModule) bodyModule.style.display = '';
    refreshNodeViews(node, { replaceCanvas: false });
  }

function syncPanelToNode() { /* no-op */ }

function regenerateAllNodeInfo() {
    if (!S.data) return;
    buildParentMap(S.data);
    (function walk(n, lv) {
      n.nodeInfo = generateMetadata(n, lv);
      (n.children || []).forEach(function(c) { walk(c, lv + 1); });
    })(S.data, 0);
  }

function updateBasicInfo() {
    var node = getSelected();
    if (!node) return;
    if (S.selectedIds.size > 1) return; // skip in multi-select mode
    var isRootNode = isRoot(node.id);
    document.getElementById('biRoot').textContent = isRootNode?'true':'false';
    document.getElementById('biUUID').textContent = node.uuid || '-';
    document.getElementById('biId').textContent = node.id;
    var p = findParent(S.data, node.id, null);
    document.getElementById('biParentId').textContent = p?p.id:'无';
    var pTitle = p?p.title:'无';
    if (pTitle.length > 20) pTitle = pTitle.substring(0, 20) + '...';
    document.getElementById('biParentTitle').textContent = pTitle;
    document.getElementById('biLevel').textContent = getLevel(S.data, node.id, 0);
    document.getElementById('biLevelOrder').textContent = isRootNode?0:(getLevelOrder(S.data, node.id)+1);
    document.getElementById('biExpand').textContent = (!node.children || node.children.length===0)?'false':(node.collapsed?'false':'true');
    document.getElementById('biSonsCount').textContent = node.children?node.children.length:0;
    var journalVal = Array.isArray(node.journal) ? node.journal : [];
    document.getElementById('biJournal').textContent = formatJournalDisplay(journalVal);
    if (typeof S.linkPanelRefresh === 'function') { try { S.linkPanelRefresh(node); } catch (e) {} }
  }

function formatJournalDisplay(journal) {
    if (!journal || !journal.length) return '-';
    return (Array.isArray(journal) ? journal : [journal]).join('\n');
  }

function updateNodeJournal(nodeId, fileName, filePath) {
    if (!S.data) return;
    var node = findNode(S.data, nodeId);
    if (!node) return;
    var formatErrors = collectFormatErrors(S.data);
    if (formatErrors.length) { clientLog('warn', 'Builder journal 被拒绝（格式错误）', { node: nodeId, file: fileName }); showToastMsg('文件格式有误，禁止追加 journal：' + formatErrors.join('；')); return; }
    try {
      var relativePath = filePath || ('historylog/' + fileName);
      VCSOPParser.addJournal(node, relativePath);
    } catch (e) { clientLog('error', 'Builder journal 写入失败：' + e.message, { node: nodeId }); showToastMsg('Journal 更新失败：' + e.message); return; }
    clientLog('info', 'Builder journal 追加', { node: nodeId, file: fileName });
    // Save a structured snapshot, not the old nodeInfo text or body references.
    if (S.currentFileName) {
      var tempKey = tempNodeKey(S.currentFileName, nodeId);
      safeLocalStorageSet(tempKey, JSON.stringify({ schema: 2, node: JSON.parse(node.nodeInfo), time: Date.now() }));
    }
    if (nodeId === S.selectedId) {
      syncPanelFromNode();
      updateBasicInfo();
    }
    document.getElementById('biJournal').textContent = formatJournalDisplay(node.journal);
    syncMdPanelFromCanvas();
    scheduleAutoTempSave();
  }

function applyFieldToNode(node, field, value) {
    if (!node) return;
    saveState();
    node[field] = value;
    if (field === 'priority' || field === 'module') cascadeInherit(node);
    regenerateAllNodeInfo();
    fullRender();
  }

function applyPanelField(field, value) {
    var nodes = [];
    if (S.selectedIds.size > 1) { S.selectedIds.forEach(function(id) { var n = findNode(S.data, id); if (n) nodes.push(n); }); }
    else { var n = findNode(S.data, S.selectedId); if (n) nodes.push(n); }
    if (!nodes.length) return;
    saveState();
    nodes.forEach(function(n) {
      n[field] = value;
      if (field === 'priority' || field === 'module') cascadeInherit(n);
    });
    regenerateAllNodeInfo();
    if (nodes.length > 1) { fullRender(); syncBatchPanel(); return; }
    refreshNodeViews(nodes[0], { replaceCanvas: field === 'priority' });
    scheduleAutoTempSave();
  }

function applySelectorField(field, value) {
    var nodes = [];
    if (S.selectedIds.size > 1) { S.selectedIds.forEach(function(id) { var n = findNode(S.data, id); if (n) nodes.push(n); }); }
    else { var n = findNode(S.data, S.selectedId); if (n) nodes.push(n); }
    if (!nodes.length) return;
    saveState();
    nodes.forEach(function(n) { n[field] = value; if (field === 'priority' || field === 'module') cascadeInherit(n); });
    regenerateAllNodeInfo();
    fullRender();
    if (S.selectedIds.size > 1) syncBatchPanel();
  }

function resolveTextareaOwner(el) {
    if (!S.data) return null;
    var ownerId = el && el.dataset ? el.dataset.ownerId : '';
    if (ownerId) return findNode(S.data, ownerId); // 节点已删除则返回 null，不写到其他节点
    return getSelected();
  }

function onMetadataTextareaInput(el) {
    if (S.panelSyncGuard) return;
    var node = resolveTextareaOwner(el);
    if (!node || S.selectedIds.size > 1) return;
    var selected = getSelected();
    if (node !== selected) return; // 切换节点后残留的旧输入不再改动新节点
    S.panelSyncGuard = true;
    try {
      syncCodeBlockFieldsToNode(node, el.value);
      regenerateAllNodeInfo();
      refreshNodeViews(node, { replaceCanvas: true });
      scheduleAutoTempSave();
    } finally { S.panelSyncGuard = false; }
  }

function normalizeMetadataTextarea(el) {
    if (S.panelSyncGuard) return;
    var node = resolveTextareaOwner(el);
    if (!node || S.selectedIds.size > 1) return;
    S.panelSyncGuard = true;
    try {
      node.nodeInfo = generateMetadata(node);
      if (document.activeElement !== el) el.value = node.nodeInfo;
      el.dataset.ownerId = node.id;
      refreshNodeViews(node, { replaceCanvas: true });
      scheduleAutoTempSave();
    } finally { S.panelSyncGuard = false; }
  }

function bindMetadataTextarea(el) {
    if (!el) return;
    el.readOnly = true;
    el.addEventListener('blur', function() { normalizeMetadataTextarea(el); });
    el.addEventListener('focus', function() {
      var n = getSelected();
      if (!n || S.selectedIds.size > 1) return;
      if (el.dataset.ownerId !== n.id) {
        el.value = n.nodeInfo;
        el.dataset.ownerId = n.id;
      }
    });
  }

function scheduleRefreshMdEditor() {
    if (S.refreshMdTimer) clearTimeout(S.refreshMdTimer);
    S.refreshMdTimer = setTimeout(function() {
      S.refreshMdTimer = null;
      refreshMdEditorFromCanvas();
    }, 300);
  }

function scheduleTodolistRefresh(immediate) {
    if (S.todolistRefreshTimer) clearTimeout(S.todolistRefreshTimer);
    var run = function() { S.todolistRefreshTimer = null; renderActiveTodolist(); };
    if (immediate) run(); else S.todolistRefreshTimer = setTimeout(run, 150);
  }

function setupPanelEventsLegacy() {
    document.getElementById('titleInput').addEventListener('input', function() { S.lastInteractedSelector = null; syncPanelToNode(); });
    document.getElementById('moduleInput').addEventListener('input', function() { S.lastInteractedSelector = null; syncPanelToNode(); });
    document.getElementById('batchModuleInput').addEventListener('input', function() { S.lastInteractedSelector = null; syncPanelToNode(); });
    document.getElementById('createdInput').addEventListener('input', function() { S.lastInteractedSelector = null; syncPanelToNode(); });
    document.getElementById('estDaysSelect').addEventListener('change', function() { S.lastInteractedSelector = null; syncPanelToNode(); });
    var batchEstDaysEl = document.getElementById('batchEstDaysSelect');
    if (batchEstDaysEl) batchEstDaysEl.addEventListener('change', function() { S.lastInteractedSelector = null; syncPanelToNode(); });
    document.getElementById('nodeTextarea').addEventListener('input', function() { S.lastInteractedSelector = null; syncPanelToNode(); });

    // Type selector
    document.querySelectorAll('#typeSelect .type-icon-item').forEach(function(item) {
      item.addEventListener('click', function() {
        document.querySelectorAll('#typeSelect .type-icon-item').forEach(function(el) { el.classList.remove('selected'); });
        item.classList.add('selected');
        S.lastInteractedSelector = 'typeSelect';
        syncPanelToNode();
      });
    });

    // Status selector
    document.getElementById('statusSelect').addEventListener('click', function(e) {
      var item = e.target.closest('.icon-item'); if(!item) return;
      this.querySelectorAll('.icon-item').forEach(function(el) { el.classList.remove('selected'); });
      item.classList.add('selected');
      S.lastInteractedSelector = 'statusSelect';
      syncPanelToNode();
    });

    // Priority selector
    document.getElementById('prioritySelect').addEventListener('click', function(e) {
      var item = e.target.closest('.icon-item'); if(!item) return;
      this.querySelectorAll('.icon-item').forEach(function(el) { el.classList.remove('selected'); });
      item.classList.add('selected');
      S.lastInteractedSelector = 'prioritySelect';
      syncPanelToNode();
    });

    // Mainline selector
    document.getElementById('mainlineSelect').addEventListener('click', function(e) {
      var item = e.target.closest('.icon-item'); if(!item) return;
      this.querySelectorAll('.icon-item').forEach(function(el) { el.classList.remove('selected'); });
      item.classList.add('selected');
      S.lastInteractedSelector = 'mainlineSelect';
      syncPanelToNode();
    });
  }

function setupPanelEvents() {
    var titleInputEl = document.getElementById('titleInput');
    titleInputEl.addEventListener('input', function() { applyPanelField('title', titleInputEl.value); });
    var bodyInputEl = document.getElementById('nodeBodyTextarea');
    bodyInputEl.addEventListener('input', function() { applyPanelBody(bodyInputEl.value); });
    bodyInputEl.addEventListener('blur', function() {
      var node = resolveTextareaOwner(bodyInputEl);
      if (node && document.activeElement !== bodyInputEl) bodyInputEl.value = node.body || '';
    });
    bodyInputEl.addEventListener('focus', function() {
      var node = getSelected();
      if (node && bodyInputEl.dataset.ownerId !== node.id) {
        bodyInputEl.value = node.body || '';
        bodyInputEl.dataset.ownerId = node.id;
      }
    });
    var moduleInputEl = document.getElementById('moduleInput');
    moduleInputEl.addEventListener('input', function() { applyPanelField('module', moduleInputEl.value); });
    var createdInputEl = document.getElementById('createdInput');
    createdInputEl.addEventListener('input', function() { applyPanelField('created', createdInputEl.value); });
    var estDaysSelectEl = document.getElementById('estDaysSelect');
    estDaysSelectEl.addEventListener('change', function() { applyPanelField('estDays', estDaysSelectEl.value); });

    var batchModuleTimer = null;
    var batchModuleEl = document.getElementById('batchModuleInput');
    if (batchModuleEl) batchModuleEl.addEventListener('input', function() {
      if (batchModuleTimer) clearTimeout(batchModuleTimer);
      batchModuleTimer = setTimeout(function() { applyPanelField('module', batchModuleEl.value); }, 200);
    });
    var batchEstEl = document.getElementById('batchEstDaysSelect');
    if (batchEstEl) batchEstEl.addEventListener('change', function() { if (batchEstEl.value !== '') applyPanelField('estDays', batchEstEl.value); });

    var nodeTextareaEl = document.getElementById('nodeTextarea');
    bindMetadataTextarea(nodeTextareaEl);

    var typeSelectEl = document.getElementById('typeSelect');
    typeSelectEl.addEventListener('click', function(e) {
      var it = e.target.closest('.type-icon-item');
      if (!it) return;
      applySelectorField('type', it.getAttribute('data-value'));
    });
    [['statusSelect', 'status'], ['prioritySelect', 'priority'], ['mainlineSelect', 'mainline']].forEach(function(pair) {
      var sel = document.getElementById(pair[0]);
      if (!sel) return;
      sel.addEventListener('click', function(e) {
        var it = e.target.closest('.icon-item');
        if (!it) return;
        applySelectorField(pair[1], it.getAttribute('data-value'));
      });
    });
  }

function panToNode(nodeId) {
    var node = findNode(S.data, nodeId);
    if (!node || node._x == null || node._y == null) return;
    var canvas = document.querySelector('.mindmap-canvas');
    var cw = canvas.clientWidth, ch = canvas.clientHeight;
    var margin = 100;
    var screenX = node._x * S.scale + S.panX;
    var screenY = node._y * S.scale + S.panY;
    if (screenX < margin || screenX > cw - margin || screenY < margin || screenY > ch - margin) {
      S.panX = cw / 2 - node._x * S.scale;
      S.panY = ch / 2 - node._y * S.scale;
      updateTransform();
    }
  }

export { applyFieldToNode, applyPanelBody, applyPanelField, applySelectorField, bindMetadataTextarea, formatJournalDisplay, getSelected, updateBodyNodeInfo, normalizeMetadataTextarea, onMetadataTextareaInput, panToNode, refreshJsonViews, refreshNodeViews, regenerateAllNodeInfo, resolveTextareaOwner, scheduleRefreshMdEditor, scheduleTodolistRefresh, setConfigButtonStates, setElValueIfIdle, setupPanelEvents, setupPanelEventsLegacy, syncBatchPanel, syncPanelFromNode, syncPanelFromNodeLegacy, syncPanelToNode, syncPanelToNodeLegacy, updateBasicInfo, updateNodeJournal };
