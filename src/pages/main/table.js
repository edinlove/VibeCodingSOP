// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { showToastMsg } from '../../core/ui/toast.js';
import { redo, saveStateNow, undo } from './history.js';
import { alignLayout, collapseAllNodes, expandAllNodes, fullRender, relayout, resetZoom, zoomIn, zoomOut } from './layout.js';
import { buildParentMap, findNode, findParent } from './tree.js';
import { S } from './state.js';

document.getElementById('tableViewBtn').addEventListener('click', function() {
    S.tableViewOpen = !S.tableViewOpen;
    var tableViewPanel = document.getElementById('tableViewPanel');
    if (S.tableViewOpen) {
      tableViewPanel.classList.add('table-view-panel-open');
      // 初始化表格（发送数据给iframe）
      initTableView();
    } else {
      tableViewPanel.classList.remove('table-view-panel-open');
    }
  });

function collectTableData() {
    if (!S.data) return [];
    
    var tableData = [];
    function collectNodes(node, parentId, level) {
      var rowData = {
        id: node.id,
        title: node.title || '',
        type: node.type || '',
        mainline: node.mainline || '',
        priority: node.priority || '',
        status: node.status || '',
        module: node.module || '',
        created: node.created || '',
        estDays: node.estDays || 0,
        parentId: parentId || '',
        level: level,
        levelOrder: 0,
        sonsCount: node.children ? node.children.length : 0
      };
      
      // 计算levelOrder
      if (parentId && window.parentMap) {
        var parent = window.parentMap[parentId];
        if (parent && parent.children) {
          for (var i = 0; i < parent.children.length; i++) {
            if (parent.children[i].id === node.id) {
              rowData.levelOrder = i;
              break;
            }
          }
        }
      }
      
      tableData.push(rowData);
      
      if (node.children && node.children.length > 0) {
        for (var i = 0; i < node.children.length; i++) {
          collectNodes(node.children[i], node.id, level + 1);
        }
      }
    }
    
    // 确保parentMap存在
    if (!window.parentMap) {
      buildParentMap(S.data);
    }
    
    collectNodes(S.data, null, 0);
    return tableData;
  }

function initTableView() {
    if (!S.data || !S.currentFileName) {
      showToastMsg('请先打开Markdown文件');
      return;
    }
    
    var tableData = collectTableData();
    var iframe = document.getElementById('tableViewIframe');
    
    if (iframe && iframe.contentWindow) {
      iframe.contentWindow.postMessage({
        type: 'initData',
        data: {
          nodes: tableData,
          fileName: S.currentFileName
        }
      }, '*');
    }
  }

function scheduleTableUpdate() {
    if (!S.tableViewOpen || !S.tableViewIframeReady || !S.data) return;
    if (S.tableUpdateTimer) clearTimeout(S.tableUpdateTimer);
    S.tableUpdateTimer = setTimeout(function() {
      S.tableUpdateTimer = null;
      if (!S.tableViewOpen || !S.tableViewIframeReady || !S.data) return;
      var iframe = document.getElementById('tableViewIframe');
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage({ type: 'updateData', data: { nodes: collectTableData(), fileName: S.currentFileName } }, '*');
      }
    }, 300);
  }

window.addEventListener('message', function(event) {
    var msg = event.data;
    
    if (msg.type === 'iframeReady') {
      // iframe准备就绪
      S.tableViewIframeReady = true;
      // 如果面板已打开，发送数据
      if (S.tableViewOpen) {
        initTableView();
      }
    } else if (msg.type === 'refreshData') {
      // 刷新数据
      initTableView();
      showToastMsg('表格已刷新');
    }
  });

document.getElementById('expandNodeBtn2').addEventListener('click', function() {
    saveStateNow(); expandAllNodes(S.data); fullRender();
  });

document.getElementById('foldNodeBtn').addEventListener('click', function() {
    saveStateNow(); collapseAllNodes(S.data); fullRender();
  });

document.getElementById('zoomInBtn').addEventListener('click', function() { zoomIn(); });

document.getElementById('zoomOutBtn').addEventListener('click', function() { zoomOut(); });

document.getElementById('zoomResetBtn').addEventListener('click', function() { resetZoom(); });

document.getElementById('alignLayoutBtn').addEventListener('click', function() { alignLayout(); });

document.getElementById('relayoutBtn').addEventListener('click', function() { relayout(); });

document.getElementById('switchPosBtn').addEventListener('click', function() {
    // 获取选中的节点
    var selectedNodeIds = Array.from(S.selectedIds);
    if (S.selectedId && !S.selectedIds.has(S.selectedId)) {
      selectedNodeIds.push(S.selectedId);
    }
    selectedNodeIds = [...new Set(selectedNodeIds)]; // 去重
    
    if (selectedNodeIds.length !== 2) {
      showToastMsg('只能同时切换同层级两个节点的位置。');
      return;
    }
    
    // 查找两个节点的父节点
    var node1 = findNode(S.data, selectedNodeIds[0]);
    var node2 = findNode(S.data, selectedNodeIds[1]);
    
    if (!node1 || !node2) {
      showToastMsg('节点不存在。');
      return;
    }
    
    // 检查是否同层级（有相同的父节点）
    var parent1 = findParent(S.data, selectedNodeIds[0]);
    var parent2 = findParent(S.data, selectedNodeIds[1]);
    
    if (!parent1 || !parent2 || parent1.id !== parent2.id) {
      showToastMsg('只能同时切换同层级两个节点的位置。');
      return;
    }
    
    // 交换两个节点在父节点children数组中的位置
    var children = parent1.children;
    var index1 = -1, index2 = -1;
    for (var i = 0; i < children.length; i++) {
      if (children[i].id === selectedNodeIds[0]) index1 = i;
      if (children[i].id === selectedNodeIds[1]) index2 = i;
    }
    
    if (index1 === -1 || index2 === -1) {
      showToastMsg('节点位置查找失败。');
      return;
    }
    
    // 交换位置
    var temp = children[index1];
    children[index1] = children[index2];
    children[index2] = temp;
    
    // 保存状态用于撤销
    saveStateNow();
    
    // 重新渲染
    fullRender(S.data);
    
    showToastMsg('节点位置已交换。');
  });

document.getElementById('undoBtn').addEventListener('click', function() { undo(); });

document.getElementById('redoBtn').addEventListener('click', function() { redo(); });

document.getElementById('shortcutBtn').addEventListener('click', function(e) {
    e.stopPropagation();
    var panel = document.getElementById('shortcutPanel');
    if (panel.classList.contains('shortcut-panel-open')) {
      panel.classList.remove('shortcut-panel-open');
    } else {
      panel.classList.add('shortcut-panel-open');
    }
  });

document.addEventListener('click', function(e) {
    var panel = document.getElementById('shortcutPanel');
    if (panel.classList.contains('shortcut-panel-open') && !e.target.closest('.shortcut-panel')) {
      panel.classList.remove('shortcut-panel-open');
    }
  });

export { collectTableData, initTableView, scheduleTableUpdate };
