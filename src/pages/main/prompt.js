// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { VCSOPParser } from '../../core/format.js';
import { showToastMsg } from '../../core/ui/toast.js';
import { closeAllPanels } from './modals.js';
import { doDelete } from './nodeops.js';
import { updateNodeJournal } from './panel.js';
import { S } from './state.js';

function ensureIframeLoaded(id) {
    var f = document.getElementById(id);
    if (!f) return null;
    if (!f.getAttribute('src')) {
      var src = f.getAttribute('data-src');
      if (src) f.setAttribute('src', src);
    }
    return f;
  }

document.addEventListener('click', function(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('#tableViewBtn')) ensureIframeLoaded('tableViewIframe');
    if (t.closest('#promptBtn')) ensureIframeLoaded('promptOptimizationFrame');
    var tab = t.closest('.prompt-tab');
    if (tab) {
      var idx = tab.getAttribute('data-tab');
      if (idx === '1') ensureIframeLoaded('promptOptimizationFrame');
      else if (idx === '2') ensureIframeLoaded('promptHistorylogFrame');
      else if (idx === '3') ensureIframeLoaded('promptLibraryFrame');
    }
  }, true);

document.getElementById('promptBtn').addEventListener('click', function() {
    S.promptPanelOpen = !S.promptPanelOpen;
    var promptPanel = document.getElementById('promptPanel');
    if (S.promptPanelOpen) {
      closeAllPanels();
      promptPanel.classList.add('prompt-panel-open');
      ensureIframeLoaded('promptOptimizationFrame');
      sendOptimizationNodeData();
    } else {
      promptPanel.classList.remove('prompt-panel-open');
    }
  });

S.promptTabs.forEach(function(tab) {
    tab.addEventListener('click', function() {
      var tabIndex = tab.getAttribute('data-tab');
      // Optimization Tab (index 1) 需要选中节点
      if (tabIndex === '1') {
        var hasSelection = S.selectedId || (S.selectedIds && S.selectedIds.size > 0);
        if (!hasSelection) {
          showToastMsg('必须选择节点才能实施优化。');
          return;
        }
        // iframe 已加载完成则立即发送，否则等待 load 事件
        var optFrame = document.getElementById('promptOptimizationFrame');
        if (optFrame && optFrame.contentWindow && optFrame.contentWindow.document && optFrame.contentWindow.document.readyState === 'complete') {
          sendOptimizationNodeData();
          // 切回 Optimization 时重新加载模板库，避免常用模板/模板列表显示旧数据
          try { optFrame.contentWindow.postMessage({ type: 'RELOAD_TEMPLATES' }, '*'); } catch (e) {}
        }
      }
      // 切换选项卡激活状态
      S.promptTabs.forEach(function(t) { t.classList.remove('active'); });
      tab.classList.add('active');
      // 切换内容面板
      document.querySelectorAll('.prompt-tab-panel').forEach(function(panel) {
        panel.classList.toggle('active', panel.getAttribute('data-panel') === tabIndex);
      });
    });
  });

if (S.optFrameEl) {
    S.optFrameEl.addEventListener('load', function() {
      var promptPanel = document.getElementById('promptPanel');
      if (!promptPanel || !promptPanel.classList.contains('prompt-panel-open')) return;
      var activeTab = document.querySelector('.prompt-tab.active');
      if (activeTab && activeTab.getAttribute('data-tab') === '1') {
        sendOptimizationNodeData();
      }
    });
  }

function serializeTreeForOptimization(node) {
    return {
      id: node.id,
      uuid: node.uuid,
      title: node.title || '',
      meta: VCSOPParser.serializeNodeV2(node),
      request: node.request || '',
      journal: node.journal || [],
      aiTaskJournal: node.aiTaskJournal || '',
      description: node.description || '',
      status: node.status || 'N',
      type: node.type || 'R',
      priority: node.priority || '2️⃣',
      module: node.module || '',
      mainline: node.mainline || '🟢',
      estDays: node.estDays || '0',
      created: node.created || '',
      seq: node.seq || '',
      collapsed: !!node.collapsed,
      children: node.children ? node.children.map(serializeTreeForOptimization) : []
    };
  }

function sendOptimizationNodeData() {
    var optFrame = document.getElementById('promptOptimizationFrame');
    if (!optFrame || !optFrame.contentWindow) return;
    var selectedNodeIdsArray = [];
    if (S.selectedIds && S.selectedIds.size > 0) {
      S.selectedIds.forEach(function(id) { selectedNodeIdsArray.push(id); });
    } else if (S.selectedId) {
      selectedNodeIdsArray.push(S.selectedId);
    }
    if (selectedNodeIdsArray.length > 0 && S.data) {
      optFrame.contentWindow.postMessage({
        type: 'SELECTED_NODES_DATA',
        selectedIds: selectedNodeIdsArray,
        tree: serializeTreeForOptimization(S.data)
      }, '*');
    }
  }

window.addEventListener('message', function(event) {
    if (!event.data || !event.data.type) return;
    if (event.data.type === 'UPDATE_JOURNAL') {
      var fileName = event.data.fileName;
      var filePath = event.data.filePath;
      var nodeIds = event.data.selectedNodeIds || [];
      nodeIds.forEach(function(nodeId) {
        updateNodeJournal(nodeId, fileName, filePath);
      });
      showToastMsg('Journal 已更新：' + fileName + '，请点击保存按钮以持久化变更');
    } else if (event.data.type === 'REQUEST_NODES') {
      // iframe 加载完成后请求节点数据
      sendOptimizationNodeData();
    } else if (event.data.type === 'TEMPLATE_LIBRARY_UPDATED') {
      // Library 页修改了模板库（收藏/编辑/导入），通知 Optimization 页重新加载
      var optFrame = document.getElementById('promptOptimizationFrame');
      if (optFrame && optFrame.contentWindow) {
        try { optFrame.contentWindow.postMessage({ type: 'RELOAD_TEMPLATES' }, '*'); } catch (e) {}
      }
    }
  });

document.getElementById('promptCloseBtn').addEventListener('click', function(e) {
    e.stopPropagation();
    document.getElementById('promptCloseOverlay').style.display = 'flex';
  });

document.getElementById('promptCloseCancel').addEventListener('click', function() {
    document.getElementById('promptCloseOverlay').style.display = 'none';
  });

document.getElementById('promptCloseConfirm').addEventListener('click', function() {
    document.getElementById('promptCloseOverlay').style.display = 'none';
    S.promptPanelOpen = false;
    document.getElementById('promptPanel').classList.remove('prompt-panel-open');
  });

document.getElementById('promptCloseOverlay').addEventListener('click', function(e) {
    if (e.target === this) document.getElementById('promptCloseOverlay').style.display = 'none';
  });

document.getElementById('confirmYes').addEventListener('click', function() {
    document.getElementById('confirmOverlay').classList.remove('active');
    doDelete();
  });

document.getElementById('confirmNo').addEventListener('click', function() {
    document.getElementById('confirmOverlay').classList.remove('active');
  });

export { ensureIframeLoaded, sendOptimizationNodeData, serializeTreeForOptimization };
