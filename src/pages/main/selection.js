// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { removeNodeFromParent } from './files.js';
import { saveState } from './history.js';
import { fullRender, renderConnections, updateSingleNode, updateTransform } from './layout.js';
import { addChild } from './nodeops.js';
import { applyFieldToNode, refreshNodeViews, syncBatchPanel, syncPanelFromNode, updateBasicInfo, updateBodyNodeInfo } from './panel.js';
import { readSetting } from './settings.js';
import { findNode, generateMetadata, isAncestorOf, scheduleAutoTempSave } from './tree.js';
import { S } from './state.js';

function recordSubtreeStartPos(node) {
    node._dragStartX = node._x;
    node._dragStartY = node._y;
    if (!node.collapsed) {
      for (var i = 0; i < node.children.length; i++) {
        recordSubtreeStartPos(node.children[i]);
      }
    }
  }

function screenToCanvas(clientX, clientY) {
    return { x: (clientX - S.panX) / S.scale, y: (clientY - S.panY) / S.scale };
  }

function moveSubtree(node, offsetX, offsetY) {
    node._x = node._dragStartX + offsetX;
    node._y = node._dragStartY + offsetY;
    if (!node.collapsed) {
      for (var i = 0; i < node.children.length; i++) {
        moveSubtree(node.children[i], offsetX, offsetY);
      }
    }
  }

function updateSubtreeDOMPositions(node) {
    var el = S.content.querySelector('[data-id="'+node.id+'"]');
    if (el) {
      el.style.left = node._x + 'px';
      el.style.top = node._y + 'px';
    }
    if (!node.collapsed) {
      for (var i = 0; i < node.children.length; i++) {
        updateSubtreeDOMPositions(node.children[i]);
      }
    }
  }

function bindSingleNodeEvents(el) {
    // Click to select & start drag
    el.addEventListener('mousedown', function(e) {
      if (e.target.closest('.node-dropdown')) return;
      if (e.target.closest('.node-collapse-toggle')) return;
      var id = el.getAttribute('data-id');
      selectNode(id, readSetting('md_ctrl_multi') !== '0' && (e.ctrlKey || e.metaKey));
      // Allow drag for the primary selected node (even in multi-select, only drag the clicked one)
      S.isDragging = true;
      S.dragNodeId = id;
      S.dragMoved = false;
      var pos = screenToCanvas(e.clientX, e.clientY);
      S.dragStartX = pos.x;
      S.dragStartY = pos.y;
      var node = findNode(S.data, id);
      if (node) { recordSubtreeStartPos(node); }
      e.stopPropagation();
    });

    // Name editing: double-click to edit, blur to exit
    var nameArea = el.querySelector('.node-name-area');
    if (nameArea) {
      nameArea.addEventListener('dblclick', function(e) {
        e.stopPropagation();
        nameArea.contentEditable = 'true';
        nameArea.focus();
        var titleSpan = nameArea.querySelector('.node-title-text');
        if (titleSpan) {
          var range = document.createRange();
          range.selectNodeContents(titleSpan);
          range.collapse(false);
          var sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
      });
      nameArea.addEventListener('input', function() {
        var id = nameArea.getAttribute('data-node-id');
        var node = findNode(S.data, id);
        if (node) {
          saveState();
          var titleSpan = nameArea.querySelector('.node-title-text');
          node.title = (titleSpan ? titleSpan.textContent : nameArea.textContent).replace(/[\r\n]+/g, ' ');
          if (titleSpan && /[\r\n]/.test(titleSpan.textContent)) titleSpan.textContent = node.title;
          if (id === S.selectedId) {
            document.getElementById('titleInput').value = node.title;
          }
          // 正在编辑的画布标题由 contentEditable 自己维护；
          // 不回写标题文本节点，避免光标跳到行首、打断中文输入法。
          // 右侧 Title、元数据 textarea、MD 面板仍照常同步。
          refreshNodeViews(node, { replaceCanvas: false, skipCanvasTitle: true });
          scheduleAutoTempSave();
        }
      });
      nameArea.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); nameArea.blur(); }
        if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); nameArea.blur(); addChild(); }
      });
      nameArea.addEventListener('paste', function(e) {
        e.preventDefault();
        var text = (e.clipboardData || window.clipboardData).getData('text/plain');
        document.execCommand('insertText', false, text);
      });
      nameArea.addEventListener('blur', function() {
        nameArea.contentEditable = 'false';
        var id = nameArea.getAttribute('data-node-id');
        updateSingleNode(id);
      });
    }

    // Dropdown triggers
    el.querySelectorAll('.node-dropdown-trigger').forEach(function(trigger) {
      trigger.addEventListener('click', function(e) {
        e.stopPropagation();
        var dd = trigger.parentElement;
        S.content.querySelectorAll('.node-dropdown.open').forEach(function(d) {
          if(d!==dd) { d.classList.remove('open'); d.closest('.mindmap-node').style.zIndex=''; }
        });
        dd.classList.toggle('open');
        dd.closest('.mindmap-node').style.zIndex = dd.classList.contains('open') ? '9999' : '';
      });
    });

    // Dropdown items
    el.querySelectorAll('.node-dropdown-item').forEach(function(item) {
      item.addEventListener('click', function(e) {
        e.stopPropagation();
        var dd = item.closest('.node-dropdown');
        var field = dd.getAttribute('data-field');
        var nodeId = dd.getAttribute('data-node-id');
        var val = item.getAttribute('data-value');
        var node = findNode(S.data, nodeId);
        if (!node) return;
        applyFieldToNode(node, field, val);
      });
    });

    // Collapse toggle
    var collapseToggle = el.querySelector('.node-collapse-toggle');
    if (collapseToggle) {
      collapseToggle.addEventListener('click', function(e) {
        e.stopPropagation();
        var nodeId = collapseToggle.getAttribute('data-id');
        var node = findNode(S.data, nodeId);
        if (node) { saveState(); node.collapsed = !node.collapsed; fullRender(); }
      });
    }
  }

function bindNodeEvents() {
    S.content.querySelectorAll('.mindmap-node').forEach(function(el) {
      bindSingleNodeEvents(el);
    });
  }

function selectNode(id, ctrlKey) {
    if (ctrlKey) {
      // Toggle multi-select
      if (S.selectedIds.has(id)) {
        S.selectedIds.delete(id);
        if (S.selectedId === id) {
          // Pick another primary selected
          S.selectedId = S.selectedIds.size > 0 ? S.selectedIds.values().next().value : null;
        }
      } else {
        S.selectedIds.add(id);
        S.selectedId = id; // latest clicked is primary
      }
    } else {
      // Single select
      S.selectedIds.clear();
      S.selectedIds.add(id);
      S.selectedId = id;
    }
    updateSelectedDOM();
    if (S.selectedIds.size === 1) {
      syncPanelFromNode();
      updateBasicInfo();
      showSingleSelectPanel();
    } else if (S.selectedIds.size > 1) {
      syncBatchPanel();
      showBatchSelectPanel();
    } else {
      clearPanel();
    }
  }

function updateSelectedDOM() {
    S.content.querySelectorAll('.mindmap-node').forEach(function(el) {
      var nid = el.getAttribute('data-id');
      el.classList.toggle('selected', S.selectedIds.has(nid));
    });
  }

function selectNodesByIds(ids) {
    S.selectedIds.clear();
    ids.forEach(function(id) { S.selectedIds.add(id); });
    if (ids.length > 0) S.selectedId = ids[0];
    updateSelectedDOM();
    if (S.selectedIds.size === 1) {
      syncPanelFromNode();
      updateBasicInfo();
      showSingleSelectPanel();
    } else if (S.selectedIds.size > 1) {
      syncBatchPanel();
      showBatchSelectPanel();
    }
  }

function showSingleSelectPanel() {
    document.getElementById('batchPanel').style.display = 'none';
    document.getElementById('basicInfoModule').style.display = '';
    document.getElementById('configInfoModule').style.display = '';
    document.getElementById('nodeMetaModule').style.display = '';
    // Restore single-select title/module rows
    document.getElementById('titleRow').style.display = '';
    document.getElementById('moduleRow').style.display = '';
    document.getElementById('createdRow').style.display = '';
    document.getElementById('estDaysRow').style.display = '';
    document.getElementById('copyNodeMetaBtn').style.display = '';
    document.getElementById('tempSaveNodeInfoBtn').style.display = '';
    document.getElementById('expandNodeInfoBtn').style.display = '';
    document.getElementById('nodeTextarea').style.display = '';
  }

function showBatchSelectPanel() {
    document.getElementById('batchPanel').style.display = '';
    document.getElementById('basicInfoModule').style.display = 'none';
    document.getElementById('nodeMetaModule').style.display = 'none';
    // Hide title/module/created/estDays rows in config
    document.getElementById('titleRow').style.display = 'none';
    document.getElementById('moduleRow').style.display = 'none';
    document.getElementById('createdRow').style.display = 'none';
    document.getElementById('estDaysRow').style.display = 'none';
    // Hide metadata controls
    document.getElementById('copyNodeMetaBtn').style.display = 'none';
    document.getElementById('tempSaveNodeInfoBtn').style.display = 'none';
    document.getElementById('expandNodeInfoBtn').style.display = 'none';
    document.getElementById('nodeTextarea').style.display = 'none';
  }

function clearPanel() {
    document.getElementById('batchPanel').style.display = 'none';
    document.getElementById('basicInfoModule').style.display = '';
    document.getElementById('configInfoModule').style.display = '';
    document.getElementById('nodeMetaModule').style.display = '';
    document.getElementById('titleRow').style.display = '';
    document.getElementById('moduleRow').style.display = '';
    document.getElementById('createdRow').style.display = '';
    document.getElementById('estDaysRow').style.display = '';
    document.getElementById('copyNodeMetaBtn').style.display = '';
    document.getElementById('tempSaveNodeInfoBtn').style.display = '';
    document.getElementById('expandNodeInfoBtn').style.display = '';
    document.getElementById('nodeTextarea').style.display = '';
    document.querySelectorAll('#typeSelect .type-icon-item').forEach(function(el) { el.classList.remove('selected'); });
    document.querySelectorAll('#statusSelect .icon-item').forEach(function(el) { el.classList.remove('selected'); });
    document.querySelectorAll('#prioritySelect .icon-item').forEach(function(el) { el.classList.remove('selected'); });
    document.querySelectorAll('#mainlineSelect .icon-item').forEach(function(el) { el.classList.remove('selected'); });
    updateBodyNodeInfo(null); // 未选中节点：正文红色提示、不可编辑
  }

S.canvas.addEventListener('mousedown', function(e) {
    if (e.target.closest('.mindmap-node') || e.target.closest('.zoom-controls') || e.target.closest('.shortcut-panel') ||
        e.target.closest('.attach-overlay') || e.target.closest('.link-layer') || e.target.closest('.link-breadcrumb') || e.target.closest('.file-browser-overlay')) return;
    // Clear multi-select
    S.selectedIds.clear();
    S.selectedId = null;
    S.content.querySelectorAll('.mindmap-node.selected').forEach(function(el) { el.classList.remove('selected'); });
    clearPanel();

    // Shift+drag = box select, normal drag = pan (or vice versa based on preference)
    // Now: normal drag on empty canvas = box select, Shift+drag = pan
    if (!e.shiftKey) {
      // Default drag on empty canvas = box select
      S.isBoxSelecting = true;
      var rect = S.canvas.getBoundingClientRect();
      S.boxSelectStart = { x: e.clientX, y: e.clientY };
      // Create selection box element
      if (!S.boxSelectEl) {
        S.boxSelectEl = document.createElement('div');
        S.boxSelectEl.className = 'box-select-rect';
        document.body.appendChild(S.boxSelectEl);
      }
      S.boxSelectEl.style.display = 'none';
      e.preventDefault();
    } else {
      // Shift+drag = pan
      S.isPanning = true;
      S.startX = e.clientX - S.panX;
      S.startY = e.clientY - S.panY;
      S.canvas.style.cursor = 'grabbing';
    }
  });

document.addEventListener('mousemove', function(e) {
    // Node drag
    if (S.isDragging && S.dragNodeId) {
      var pos = screenToCanvas(e.clientX, e.clientY);
      var dx = pos.x - S.dragStartX;
      var dy = pos.y - S.dragStartY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) S.dragMoved = true;
      if (S.dragMoved) {
        // Save state for undo only once at the start of actual drag
        if (!S.dragStateSaved) {
          saveState();
          S.dragStateSaved = true;
        }
        S.canvas.style.cursor = 'grabbing';
        var node = findNode(S.data, S.dragNodeId);
        if (node) {
          var offsetX = dx;
          var offsetY = dy;
          // Move the entire subtree
          moveSubtree(node, offsetX, offsetY);
          // Redraw connections in real-time
          renderConnections();
          // Update all moved nodes' DOM positions
          updateSubtreeDOMPositions(node);

          // Detect drop target: find node under cursor (exclude dragged node and its descendants)
          S.dropTargetId = null;
          // Remove previous highlight
          S.content.querySelectorAll('.drop-target').forEach(function(el) { el.classList.remove('drop-target'); });
          var dragDescendants = getDescendantIds(S.dragNodeId);
          S.content.querySelectorAll('.mindmap-node').forEach(function(el) {
            if (el.getAttribute('data-id') === S.dragNodeId) return;
            if (dragDescendants.indexOf(el.getAttribute('data-id')) !== -1) return;
            var rect = el.getBoundingClientRect();
            if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
              S.dropTargetId = el.getAttribute('data-id');
              el.classList.add('drop-target');
            }
          });
        }
      }
      return;
    }
    // Box select
    if (S.isBoxSelecting && S.boxSelectStart) {
      var x1 = Math.min(S.boxSelectStart.x, e.clientX);
      var y1 = Math.min(S.boxSelectStart.y, e.clientY);
      var x2 = Math.max(S.boxSelectStart.x, e.clientX);
      var y2 = Math.max(S.boxSelectStart.y, e.clientY);
      S.boxSelectEl.style.display = 'block';
      S.boxSelectEl.style.left = x1 + 'px';
      S.boxSelectEl.style.top = y1 + 'px';
      S.boxSelectEl.style.width = (x2 - x1) + 'px';
      S.boxSelectEl.style.height = (y2 - y1) + 'px';
      // Highlight nodes inside the box in real-time
      var ids = getNodesInRect(x1, y1, x2, y2);
      S.content.querySelectorAll('.mindmap-node').forEach(function(el) {
        el.classList.toggle('selected', ids.indexOf(el.getAttribute('data-id')) !== -1);
      });
      return;
    }
    // Canvas pan
    if (!S.isPanning) return;
    S.panX = e.clientX - S.startX;
    S.panY = e.clientY - S.startY;
    updateTransform();
  });

function getDescendantIds(nodeId) {
    var ids = [];
    var node = findNode(S.data, nodeId);
    if (!node || !node.children) return ids;
    node.children.forEach(function(c) {
      ids.push(c.id);
      ids = ids.concat(getDescendantIds(c.id));
    });
    return ids;
  }

function getNodesInRect(x1, y1, x2, y2) {
    var ids = [];
    S.content.querySelectorAll('.mindmap-node').forEach(function(el) {
      var rect = el.getBoundingClientRect();
      // Check if node rect intersects with selection rect
      if (rect.left < x2 && rect.right > x1 && rect.top < y2 && rect.bottom > y1) {
        ids.push(el.getAttribute('data-id'));
      }
    });
    return ids;
  }

document.addEventListener('mouseup', function() {
    // Remove drop target highlight
    S.content.querySelectorAll('.drop-target').forEach(function(el) { el.classList.remove('drop-target'); });

    if (S.isDragging) {
      if (S.dragMoved) {
        var node = findNode(S.data, S.dragNodeId);

        // Check if dropping onto a new parent
        if (S.dropTargetId && node) {
          var targetNode = findNode(S.data, S.dropTargetId);
          if (targetNode && !isAncestorOf(S.dragNodeId, S.dropTargetId)) {
            // Remove node from its current parent
            removeNodeFromParent(S.data, S.dragNodeId);
            // Add to new parent's children
            targetNode.children.push(node);
            node._manualPos = false;
            // Inherit priority, module, and type from new parent
            if (targetNode.priority && targetNode.priority !== '2️⃣') node.priority = targetNode.priority;
            if (targetNode.module) node.module = targetNode.module;
            node.type = targetNode.type;
            node.nodeInfo = generateMetadata(node);
            // Record Y position relative to new parent's other children for sort order
            S.dropTargetId = null;
            fullRender();
          } else {
            // Invalid drop (onto own descendant), just manual position
            node._manualPos = true;
            fullRender();
          }
        } else {
          if (node) node._manualPos = true;
          fullRender();
        }
      }
      S.isDragging = false;
      S.dragNodeId = null;
      S.dragMoved = false;
      S.dragStateSaved = false;
      S.dropTargetId = null;
      S.canvas.style.cursor = 'grab';
      return;
    }
    if (S.isPanning) { S.isPanning = false; S.canvas.style.cursor = 'grab'; }

    // Box select complete
    if (S.isBoxSelecting) {
      S.isBoxSelecting = false;
      if (S.boxSelectEl) S.boxSelectEl.style.display = 'none';
      if (S.boxSelectStart) {
        // Collect all nodes that have .selected class from the box selection
        var ids = [];
        S.content.querySelectorAll('.mindmap-node.selected').forEach(function(el) {
          ids.push(el.getAttribute('data-id'));
        });
        if (ids.length > 0) {
          S.selectedIds.clear();
          ids.forEach(function(id) { S.selectedIds.add(id); });
          S.selectedId = ids[0];
          if (S.selectedIds.size === 1) {
            syncPanelFromNode();
            updateBasicInfo();
            showSingleSelectPanel();
          } else {
            syncBatchPanel();
            showBatchSelectPanel();
          }
        }
      }
      S.boxSelectStart = null;
    }
  });

export { bindNodeEvents, bindSingleNodeEvents, clearPanel, getDescendantIds, getNodesInRect, moveSubtree, recordSubtreeStartPos, screenToCanvas, selectNode, selectNodesByIds, showBatchSelectPanel, showSingleSelectPanel, updateSelectedDOM, updateSubtreeDOMPositions };
