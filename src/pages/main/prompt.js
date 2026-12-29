// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { VCSOPParser } from '../../core/format.js';
import { showToastMsg } from '../../core/ui/toast.js';
import { closeAllPanels } from './modals.js';
import { doDelete } from './nodeops.js';
import { updateNodeJournal } from './panel.js';
import { S } from './state.js';
import { journalEntriesFor } from '../../core/journalEntries.js';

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
      else if (idx === '2') { ensureIframeLoaded('promptHistorylogFrame'); scheduleHistoryLogReload(); }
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
      links: Array.isArray(node.links) ? node.links.map(function(l) { return Object.assign({}, l); }) : [],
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

var optSendToken = 0;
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
      // 2026-12-24 挂载（D5=C）：生成前读取被挂导图全文到 node._linkDocs，再发送；token 防止过期发送。
      optSendToken++;
      var token = optSendToken;
      var pre = (S.linkHooks && typeof S.linkHooks.preloadLinkDocs === 'function') ? S.linkHooks.preloadLinkDocs(S.data, selectedNodeIdsArray) : Promise.resolve();
      Promise.resolve(pre).catch(function(e) { console.warn('[Optimization-Sync] 挂载预载失败', e); }).then(function() {
        if (token !== optSendToken) return;
        optFrame.contentWindow.postMessage({
          type: 'SELECTED_NODES_DATA',
          selectedIds: selectedNodeIdsArray,
          tree: serializeTreeForOptimization(S.data),
          fileName: S.currentFileName || null // Q7：Builder 文件名前缀
        }, '*');
        if (import.meta.env.DEV) console.debug('[Optimization-Sync] sent SELECTED_NODES_DATA', selectedNodeIdsArray);
      });
    }
  }

// 2026-12-18：主页面节点数据变化（Title/正文/选中节点等）后防抖推送最新树到 Optimization。
// 只在 Prompt 面板打开且当前在 Optimization 选项卡、iframe 已加载时发送；
// Optimization 收到后保留卡片勾选/展开状态（metadata.js handleSelectedNodesData 判断选中集合是否相同）。
// 21:47：以 DOM 上的 .prompt-panel-open 为准（S.promptPanelOpen 可能与实际可见状态不一致）；
// 不再用 document.readyState==='complete' 拦截（postMessage 在接收文档加载完成后才投递，监听器此时已就绪）；
// Debug/Vite 开发构建保留同步诊断；Release production build 会编译移除此日志。
var optimizationSyncTimer = null;
function scheduleOptimizationSync() {
    clearTimeout(optimizationSyncTimer);
    optimizationSyncTimer = setTimeout(function() {
      var panel = document.getElementById('promptPanel');
      var open = (panel && panel.classList.contains('prompt-panel-open')) || S.promptPanelOpen;
      if (!open) return;
      var tab = document.querySelector('.prompt-tab.active');
      if (!tab || tab.getAttribute('data-tab') !== '1') {
        if (import.meta.env.DEV) console.debug('[Optimization-Sync] skip: active tab =', tab && tab.getAttribute('data-tab'));
        return;
      }
      var f = document.getElementById('promptOptimizationFrame');
      if (!f || !f.getAttribute('src') || !f.contentWindow) return;
      sendOptimizationNodeData();
    }, 300);
  }
// panel.js 通过 window 钩子调用（避免 panel.js ↔ prompt.js 顶层循环导入）
window.__vcsopOptimizationSync = scheduleOptimizationSync;

// Q6：通知 HistoryLog 页重新拉取文件列表（保持当前页与选中项，页面内 Toast 提示新增数量）
function notifyHistoryLogReload() {
    var f = document.getElementById('promptHistorylogFrame');
    if (!f || !f.getAttribute('src') || !f.contentWindow) return;
    try {
      if (f.contentWindow.document && f.contentWindow.document.readyState === 'complete') {
        f.contentWindow.postMessage({ type: 'RELOAD_HISTORYLOG' }, '*');
      } else {
        f.addEventListener('load', function once() {
          f.removeEventListener('load', once);
          try { f.contentWindow.postMessage({ type: 'RELOAD_HISTORYLOG' }, '*'); } catch (e) {}
        });
      }
    } catch (e) {}
  }
var historyReloadTimer = null;
function scheduleHistoryLogReload() {
    clearTimeout(historyReloadTimer);
    historyReloadTimer = setTimeout(notifyHistoryLogReload, 300);
  }

window.addEventListener('message', function(event) {
    if (!event.data || !event.data.type) return;
    if (event.data.type === 'UPDATE_JOURNAL') {
      // D3-A：Deck 交付后 entries=[md,json]；兼容旧单条消息。
      var entries = journalEntriesFor(event.data);
      if (!entries.length) return;
      var nodeIds = event.data.selectedNodeIds || [];
      nodeIds.forEach(function(nodeId) {
        entries.forEach(function(entry) { updateNodeJournal(nodeId, entry.fileName, entry.filePath); });
      });
      showToastMsg('Journal 已更新：' + entries.map(function(e) { return e.fileName; }).join(' + ') + '，请点击保存按钮以持久化变更');
      // Q6：Builder 已生成新文件，通知 HistoryLog（若已加载）
      scheduleHistoryLogReload();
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
