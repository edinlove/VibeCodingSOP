// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { removeNodeFromParent } from './files.js';
import { saveStateNow } from './history.js';
import { fullRender } from './layout.js';
import { getSelected, panToNode, syncPanelFromNode, updateBasicInfo } from './panel.js';
import { showSingleSelectPanel } from './selection.js';
import { createNode, findParent, generateMetadata, getLevel, isRoot } from './tree.js';
import { S } from './state.js';

function addChild() {
    var node = getSelected();
    if (!node) return;
    saveStateNow();
    var inhP = (node.priority !== '2️⃣') ? node.priority : undefined;
    var inhM = node.module || undefined;
    var child = createNode('', undefined, inhP, inhM, node.type);
    node.collapsed = false;
    node.children.push(child);
    var childLevel = 0;
    if (S.data && child.id !== S.data.id) {
      var foundLevel = getLevel(S.data, child.id, 0);
      if (foundLevel >= 0) childLevel = foundLevel;
    }
    child.nodeInfo = generateMetadata(child, childLevel);
    S.selectedId = child.id;
    S.selectedIds.clear();
    S.selectedIds.add(child.id);
    fullRender();
    panToNode(child.id);
    // Focus new node name for editing
    setTimeout(function() {
      var el = S.content.querySelector('[data-id="'+child.id+'"] .node-name-area');
      if (el) {
        el.contentEditable = 'true';
        el.focus();
        // New node has default "新节点" text, select all for replacement
        var titleSpan = el.querySelector('.node-title-text');
        if (titleSpan) {
          var range = document.createRange();
          range.selectNodeContents(titleSpan);
          var sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
    }, 50);
  }

function addSibling(before) {
    var node = getSelected();
    if (!node || isRoot(node.id)) return;
    saveStateNow();
    var parent = findParent(S.data, node.id, null);
    if (!parent) return;
    var inhP = (parent.priority !== '2️⃣') ? parent.priority : undefined;
    var inhM = parent.module || undefined;
    var sibling = createNode('', undefined, inhP, inhM, parent.type);
    var idx = parent.children.findIndex(function(c) { return c.id===node.id; });
    if (before) parent.children.splice(idx, 0, sibling);
    else parent.children.splice(idx+1, 0, sibling);
    var siblingLevel = 0;
    if (S.data && sibling.id !== S.data.id) {
      var foundLevel = getLevel(S.data, sibling.id, 0);
      if (foundLevel >= 0) siblingLevel = foundLevel;
    }
    sibling.nodeInfo = generateMetadata(sibling, siblingLevel);
    S.selectedId = sibling.id;
    S.selectedIds.clear();
    S.selectedIds.add(sibling.id);    fullRender();
    panToNode(sibling.id);
    setTimeout(function() {
      var el = S.content.querySelector('[data-id="'+sibling.id+'"] .node-name-area');
      if (el) {
        el.contentEditable = 'true';
        el.focus();
        // New node has default "新节点" text, select all for replacement
        var titleSpan = el.querySelector('.node-title-text');
        if (titleSpan) {
          var range = document.createRange();
          range.selectNodeContents(titleSpan);
          var sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
    }, 50);
  }

function confirmDelete() {
    if (S.selectedIds.size > 1) {
      document.getElementById('confirmMsg').textContent = '确认删除选中的 ' + S.selectedIds.size + ' 个节点？';
      document.getElementById('confirmOverlay').classList.add('active');
      return;
    }
    var node = getSelected();
    if (!node || isRoot(node.id)) return;
    document.getElementById('confirmMsg').textContent = '确认删除节点「'+node.title+'」？';
    document.getElementById('confirmOverlay').classList.add('active');
  }

function doDelete() {
    if (S.selectedIds.size > 1) {
      // Batch delete all selected non-root nodes
      saveStateNow();
      var toDelete = [];
      S.selectedIds.forEach(function(id) {
        if (!isRoot(id)) toDelete.push(id);
      });
      // Delete from tree (reverse order to preserve indices)
      toDelete.forEach(function(id) {
        removeNodeFromParent(S.data, id);
      });
      S.selectedIds.clear();
      S.selectedId = S.data.id;
      S.selectedIds.clear();
      S.selectedIds.add(S.data.id);
      fullRender();
      showSingleSelectPanel();
      syncPanelFromNode();
      updateBasicInfo();
      return;
    }
    var node = getSelected();
    if (!node || isRoot(node.id)) return;
    saveStateNow();
    var parent = findParent(S.data, node.id, null);
    if (parent) {
      var idx = parent.children.findIndex(function(c) { return c.id===node.id; });
      parent.children.splice(idx, 1);
      S.selectedId = parent.id;
      S.selectedIds.clear();
      S.selectedIds.add(parent.id);
    }
    fullRender();
  }

export { addChild, addSibling, confirmDelete, doDelete };
