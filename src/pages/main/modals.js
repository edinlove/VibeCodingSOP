// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { VCSOPParser } from '../../core/format.js';
import { generateToc } from '../../core/toc.js';
import { showConfirm } from '../../core/ui/confirm.js';
import { showToastMsg } from '../../core/ui/toast.js';
import { fallbackCopy, hasFormatErrors, hasUnsavedChanges, saveFile } from './files.js';
import { escapeHtml, hardenLinks, renderMarkdown } from '../../core/utils.js';
import { attachPreviewLineNumbers } from '../../core/lineNumbers.js';
import { renderConnections } from './layout.js';
import { refreshBackupList, updateLogPanel } from './logs.js';
import { exportMD, syncMdPanelFromCanvas } from './md.js';
import { applyPanelBody, getSelected, refreshNodeViews, regenerateAllNodeInfo, resolveTextareaOwner } from './panel.js';
import { readSetting, syncSettingsExtraUI } from './settings.js';
import { tempNodeKey, tempNodePrefix } from './storage.js';
import { doAutoTempSave, findNode, generateMetadata, tempSaveAllNodes } from './tree.js';
import { S } from './state.js';
import { closeLazyPanels } from './panelRegistry.js'; // 2026-12-27 第 8 轮批次 4（B2）：懒加载浮层面板注册表（叶子模块）

function setNodeModalMode(mode) {
    S.nodeModalMode = mode;
    var textarea = document.getElementById('modalTextarea');
    var content = document.getElementById('modalMdContent');
    var toc = document.getElementById('modalTocContent');
    var tabEdit = document.getElementById('nodeModalTabEdit');
    var tabPreview = document.getElementById('nodeModalTabPreview');
    var tabToc = document.getElementById('nodeModalTabToc');
    [tabEdit, tabPreview, tabToc].forEach(function(t){ t.classList.remove('active'); });
    textarea.style.display = 'none';
    content.style.display = 'none';
    toc.style.display = 'none';
    if (mode === 'edit') {
      tabEdit.classList.add('active');
      textarea.style.display = 'block';
      textarea.value = S.nodeModalText;
    } else if (mode === 'preview') {
      tabPreview.classList.add('active');
      content.style.display = 'block';
      if (S.nodeModalKind === 'json') {
        // 节点信息全文：只读 JSON，按 2 空格缩进格式化显示（不再经 Markdown 渲染压成一行）
        var pretty = S.nodeModalText || '';
        try { pretty = JSON.stringify(JSON.parse(pretty), null, 2); } catch (e2) { /* 非合法 JSON 时原样显示 */ }
        content.innerHTML = '';
        var pre = document.createElement('pre');
        pre.className = 'modal-json';
        pre.textContent = pretty;
        content.appendChild(pre);
      } else {
        content.innerHTML = renderMarkdown(S.nodeModalText || '');
        hardenLinks(content);
      }
    } else if (mode === 'toc') {
      tabToc.classList.add('active');
      toc.style.display = 'block';
      toc.innerHTML = generateToc(S.nodeModalText||'');
    }
  }

function handleTocClick(e) {
    var target = e.target;
    if (target.tagName === 'A' && target.hasAttribute('data-toc-idx')) {
      e.preventDefault();
      var idx = parseInt(target.getAttribute('data-toc-idx'), 10);
      // 使用window.mdTocHeadings确保获取全局变量
      var headings = window.mdTocHeadings || S.mdTocHeadings || [];
      var heading = headings[idx];
      if (heading) {
        // 切换到预览tab
        document.getElementById('mdTabPreview').click();
        // 等待预览渲染后滚动到对应标题
        setTimeout(function() {
          var headingEl = document.getElementById(heading.id);
          if (headingEl) {
            headingEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 200);
      }
    }
  }

document.getElementById('mdTocContent').addEventListener('click', handleTocClick);

document.getElementById('mdTocContentStandalone').addEventListener('click', handleTocClick);

function openModal(overlayId, titleId, contentId, title, text, kind) {
    document.getElementById(titleId).textContent = title;
    S.nodeModalKind = kind || 'text';
    S.nodeModalText = text || '';
    document.getElementById(overlayId).classList.add('active');
    setNodeModalMode('preview');
  }

function closeModalWithConfirm() {
    var textarea = document.getElementById('modalTextarea');
    var hasEdits = textarea.style.display === 'block' && textarea.value !== S.nodeModalText;
    if (hasEdits) {
      showConfirm('关闭将丢失未暂存的编辑内容，确认关闭？', function() {
        document.getElementById('nodeModal').classList.remove('active');
      });
    } else {
      document.getElementById('nodeModal').classList.remove('active');
    }
  }

document.getElementById('expandNodeInfoBtn').addEventListener('click', function() {
    var node = getSelected();
    openModal('nodeModal','nodeModalTitle','modalMdContent','扩展编辑信息 — 节点元数据（只读 JSON）', node?node.nodeInfo:'', 'json');
    document.getElementById('modalTextarea').readOnly = true;
    document.getElementById('modalTextarea').title = 'v2 JSON只读视图；请在Title与结构化字段中编辑';
    // 只保留“预览”：取消编辑、目录、暂存（JSON 不能编辑）
    document.getElementById('nodeModalTabEdit').style.display = 'none';
    document.getElementById('nodeModalTabToc').style.display = 'none';
    document.getElementById('tempSaveModalBtn').style.display = 'none';
    // 只有预览内容，不再显示“预览”按钮
    document.getElementById('nodeModalTabPreview').style.display = 'none';
  });

document.getElementById('modalCloseBtn').addEventListener('click', function() { closeModalWithConfirm(); });

document.getElementById('nodeModal').addEventListener('click', function(e) { if(e.target===this) closeModalWithConfirm(); });

document.getElementById('nodeModalTabEdit').addEventListener('click', function() {
    var textarea = document.getElementById('modalTextarea');
    if (S.nodeModalMode === 'edit') return;
    setNodeModalMode('edit');
    textarea.focus();
  });

document.getElementById('nodeModalTabPreview').addEventListener('click', function() {
    if (S.nodeModalMode === 'edit') {
      S.nodeModalText = document.getElementById('modalTextarea').value;
    }
    setNodeModalMode('preview');
  });

document.getElementById('nodeModalTabToc').addEventListener('click', function() {
    if (S.nodeModalMode === 'edit') {
      S.nodeModalText = document.getElementById('modalTextarea').value;
    }
    setNodeModalMode('toc');
  });

document.getElementById('modalTextarea').addEventListener('input', function() {
    S.nodeModalText = this.value;
  });

document.getElementById('tempSaveModalBtn').addEventListener('click', function() {
    try {
      if (S.nodeModalMode === 'edit') {
        S.nodeModalText = document.getElementById('modalTextarea').value;
      }
      var node = getSelected();
      if (node) {
        regenerateAllNodeInfo();
        refreshNodeViews(node, { replaceCanvas: true });
      }
      if (!S.currentFileName && S.data && S.data.title) {
        S.currentFileName = S.data.title + '.md';
      }
      if (!S.currentFileName) {
        showToastMsg('请先打开文件');
        return;
      }
      var count = tempSaveAllNodes();
      syncMdPanelFromCanvas();
      showToastMsg('已暂存全部 ' + count + ' 个节点');
    } catch(e) {
      showToastMsg('暂存失败：' + e.message);
    }
  });

document.getElementById('copyNodeMetaBtn').addEventListener('click', function() {
    try {
      var textarea = document.getElementById('nodeTextarea');
      var text = textarea.value;
      if (!text || !text.trim()) {
        showToastMsg('节点元数据为空');
        return;
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function() {
          showToastMsg('已复制到剪切板');
        }).catch(function() {
          fallbackCopy(text);
          showToastMsg('已复制到剪切板');
        });
      } else {
        fallbackCopy(text);
        showToastMsg('已复制到剪切板');
      }
    } catch(e) {
      showToastMsg('复制失败：' + e.message);
    }
  });

document.getElementById('tempSaveNodeInfoBtn').addEventListener('click', function() {
    try {
      if (!S.currentFileName && S.data && S.data.title) {
        S.currentFileName = S.data.title + '.md';
      }
      if (!S.currentFileName) {
        showToastMsg('请先打开文件');
        return;
      }
      var node = resolveTextareaOwner(document.getElementById('nodeTextarea'));
      if (node) {
        regenerateAllNodeInfo();
        refreshNodeViews(node, { replaceCanvas: true });
      }
      var count = tempSaveAllNodes();
      syncMdPanelFromCanvas();
      showToastMsg('已暂存全部 ' + count + ' 个节点');
    } catch(e) {
      showToastMsg('暂存失败：' + e.message);
    }
  });

document.getElementById('downloadTempMdBtn').addEventListener('click', function() {
    try {
      if (!S.data) { showToastMsg('请先打开文件'); return; }
      var content = exportMD();
      var filename = S.currentFileName || ((S.data.title || 'untitled') + '.md');
      var blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
      showToastMsg('已下载：' + filename);
    } catch(e) {
      showToastMsg('下载失败：' + e.message);
    }
  });

function restoreTempSave(nodeId) {
    var key = tempNodeKey(S.currentFileName, nodeId);
    var saved = localStorage.getItem(key);
    if (saved) {
      try {
        var savedData = JSON.parse(saved);
        if (savedData.schema === 2 && savedData.node) return savedData.node.nodeInfo || savedData.node;
      } catch(e) {}
    }
    return null;
  }

function clearTempSavesForFile(fname) {
    var keysToRemove = [];
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);
      if (key && key.indexOf(tempNodePrefix(fname)) === 0) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(function(k) { localStorage.removeItem(k); });
  }

function clearTempAfterSave(fname) {
    if (S.autoTempSaveTimer) { clearTimeout(S.autoTempSaveTimer); S.autoTempSaveTimer = null; }
    clearTempSavesForFile(fname);
  }

function applyAllTempSaves() {
    if (!S.data || !S.currentFileName) return;
    var prefix = tempNodePrefix(S.currentFileName);
    var keys = [];
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);
      if (key && key.indexOf(prefix) === 0) keys.push(key);
    }
    keys.forEach(function(key) {
        var nodeId = key.substring(prefix.length);
        var node = findNode(S.data, nodeId);
        if (node) {
          try {
            var saved = JSON.parse(localStorage.getItem(key));
            if (saved.schema !== 2 || !saved.node || saved.node.id !== node.uuid) return;
            if (saved.node.parseError && saved.node.parseError.length) return;
            var normalized = VCSOPParser.normalizeNodeV2(saved.node).node;
            if (!VCSOPParser.validateNodeV2(normalized).ok) return;
            normalized.journal.forEach(function(ref) { VCSOPParser.addJournal(node, ref); });
            if (Array.isArray(normalized.links)) { try { VCSOPParser.setNodeLinks(node, normalized.links); } catch (e) { console.warn('暂存中的挂载无效，已忽略:', e.message); } }
            node.body = normalized.body;
            node.request = node.description = normalized.body;
            node.type = normalized.type;
            node.priority = normalized.priority;
            node.status = normalized.status;
            node.module = normalized.module;
            node.estDays = normalized.estDays;
            node.mainline = normalized.mainline;
            node.created = normalized.created;
            generateMetadata(node);
          } catch(e) { console.warn('忽略无法识别的v2暂存:', e.message); }
        }
    });
  }

// 扩展编辑信息（Title / Module）：只读纯文本，修复原实现写入 nodeModal 元素导致空白的问题
function openTextInfoModal(label, text) {
    document.getElementById('inputModalTitle').textContent = '扩展编辑信息 — ' + label;
    var content = document.getElementById('inputModalMdContent');
    content.innerHTML = '';
    var pre = document.createElement('pre');
    pre.className = 'modal-json';
    pre.style.whiteSpace = 'pre-wrap';
    pre.style.wordBreak = 'break-word';
    pre.textContent = String(text || '') || '（空）';
    content.appendChild(pre);
    document.getElementById('inputModal').classList.add('active');
}
document.getElementById('expandTitleBtn').addEventListener('click', function() {
    var node = getSelected();
    if (!node) { showToastMsg('请先在画布中选中一个节点'); return; }
    openTextInfoModal('Title', node.title);
  });
document.getElementById('expandModuleBtn').addEventListener('click', function() {
    var node = getSelected();
    if (!node) { showToastMsg('请先在画布中选中一个节点'); return; }
    openTextInfoModal('Module', node.module);
  });
document.getElementById('inputModalCloseBtn').addEventListener('click', function() {
    document.getElementById('inputModal').classList.remove('active');
  });
document.getElementById('inputModal').addEventListener('click', function(e) {
    if (e.target === this) this.classList.remove('active');
  });

document.getElementById('toggleBasicBtn').addEventListener('click', function() {
    var content = document.getElementById('basicInfoContent');
    var btn = document.getElementById('toggleBasicBtn');
    var isCollapsed = content.style.display === 'none';
    if (isCollapsed) {
      content.style.display = '';
      btn.setAttribute('data-tooltip', '折叠基础信息');
      btn.querySelector('img').src = 'assets/icon-infobar-reduce.png';
      btn.querySelector('img').alt = '折叠';
      btn.querySelector('.toast').textContent = '折叠基础信息';
    } else {
      content.style.display = 'none';
      btn.setAttribute('data-tooltip', '展开基础信息');
      btn.querySelector('img').src = 'assets/icon-infobar-add.png';
      btn.querySelector('img').alt = '展开';
      btn.querySelector('.toast').textContent = '展开基础信息';
    }
  });

document.getElementById('toggleConfigBtn').addEventListener('click', function() {
    var content = document.getElementById('configInfoContent');
    var btn = document.getElementById('toggleConfigBtn');
    var isCollapsed = content.style.display === 'none';
    if (isCollapsed) {
      content.style.display = '';
      btn.setAttribute('data-tooltip', '折叠配置信息');
      btn.querySelector('img').src = 'assets/icon-infobar-reduce.png';
      btn.querySelector('img').alt = '折叠';
      btn.querySelector('.toast').textContent = '折叠配置信息';
    } else {
      content.style.display = 'none';
      btn.setAttribute('data-tooltip', '展开配置信息');
      btn.querySelector('img').src = 'assets/icon-infobar-add.png';
      btn.querySelector('img').alt = '展开';
      btn.querySelector('.toast').textContent = '展开配置信息';
    }
  });

// 正文保存（标题栏保存按钮、正文框快捷键共用）：先把输入框内容同步到当前节点，再走与工具栏保存相同的流程（写文件 + backups/todos/ 备份）
function saveBodyNow() {
  try {
    if (!getSelected()) { showToastMsg('请先在画布中选中一个节点，再保存正文'); return; }
    var bodyEl = document.getElementById('nodeBodyTextarea');
    if (bodyEl) {
      var owner = resolveTextareaOwner(bodyEl);
      if (owner && owner.id === S.selectedId && typeof bodyEl.value === 'string' && (owner.body || '') !== bodyEl.value) {
        applyPanelBody(bodyEl.value);
      }
    }
    saveFile();
  } catch (e) {
    showToastMsg('保存失败：' + (e && e.message ? e.message : e));
  }
}

document.getElementById('saveBodyBtn').addEventListener('click', saveBodyNow);

// 正文框内的保存快捷键（设置→快捷键，md_body_save_key；默认 Shift + Enter）
function getBodySaveKey() {
  var k = '';
  try { k = readSetting('md_body_save_key'); } catch (e) { k = ''; }
  return k || 'shift-enter';
}
function isBodySaveKey(e, key) {
  if (!key || key === 'off') return false;
  if (e.key !== 'Enter') return false;
  if (e.isComposing || e.keyCode === 229) return false; // 输入法选字中不触发
  if (key === 'shift-enter') return e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
  if (key === 'mod-enter') return (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey;
  if (key === 'alt-enter') return e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey;
  return false;
}
document.getElementById('nodeBodyTextarea').addEventListener('keydown', function(e) {
  if (!isBodySaveKey(e, getBodySaveKey())) return;
  e.preventDefault();
  saveBodyNow();
});

document.getElementById('toggleBodyBtn').addEventListener('click', function() {
    var module = document.getElementById('nodeBodyModule');
    var btn = document.getElementById('toggleBodyBtn');
    var collapsed = module.classList.toggle('collapsed');
    if (!collapsed) {
      btn.setAttribute('data-tooltip', '折叠正文');
      btn.querySelector('img').src = 'assets/icon-infobar-reduce.png';
      btn.querySelector('img').alt = '折叠';
      btn.querySelector('.toast').textContent = '折叠正文';
      var bodyEl = document.getElementById('nodeBodyTextarea');
      if (bodyEl) setTimeout(function() { bodyEl.focus(); }, 0);
    } else {
      btn.setAttribute('data-tooltip', '展开正文');
      btn.querySelector('img').src = 'assets/icon-infobar-add.png';
      btn.querySelector('img').alt = '展开';
      btn.querySelector('.toast').textContent = '展开正文';
    }
  });

// 节点元数据标题栏的折叠/展开按钮（与正文的折叠按钮同样式，位于原有图标右侧）
document.getElementById('toggleMetaBtn').addEventListener('click', function() {
    var module = document.getElementById('nodeMetaModule');
    var btn = document.getElementById('toggleMetaBtn');
    var collapsed = module.classList.toggle('collapsed');
    var bodyMod = document.getElementById('nodeBodyModule');
    if (bodyMod) bodyMod.classList.toggle('meta-collapsed', collapsed);
    btn.setAttribute('data-tooltip', collapsed ? '展开节点元数据' : '折叠节点元数据');
    btn.querySelector('img').src = collapsed ? 'assets/icon-infobar-add.png' : 'assets/icon-infobar-reduce.png';
    btn.querySelector('img').alt = collapsed ? '展开' : '折叠';
    btn.querySelector('.toast').textContent = collapsed ? '展开节点元数据' : '折叠节点元数据';
  });

function closeModal(overlayId) {
    document.getElementById(overlayId).classList.remove('active');
  }

document.getElementById('inputModalCloseBtn').addEventListener('click', function() { closeModal('inputModal'); });

document.getElementById('inputModal').addEventListener('click', function(e) { if(e.target===this) closeModal('inputModal'); });

function initTocExpanded(wrapper) {
    if (wrapper) wrapper.classList.remove('collapsed');
  }

function toggleToc(btn, wrapper) {
    if (!btn || !wrapper) return;
    var isCollapsed = btn.getAttribute('data-collapsed') === 'true';
    var unfoldIcon = btn.querySelector('.toc-unfold-icon');
    var foldIcon = btn.querySelector('.toc-fold-icon');
    if (isCollapsed) {
      wrapper.classList.remove('collapsed');
      btn.setAttribute('data-collapsed', 'false');
      btn.setAttribute('title', '折叠目录');
      if (unfoldIcon) unfoldIcon.style.display = 'none';
      if (foldIcon) foldIcon.style.display = 'block';
    } else {
      wrapper.classList.add('collapsed');
      btn.setAttribute('data-collapsed', 'true');
      btn.setAttribute('title', '展开目录');
      if (unfoldIcon) unfoldIcon.style.display = 'block';
      if (foldIcon) foldIcon.style.display = 'none';
    }
  }

if (S.mdTocToggleBtn) {
    S.mdTocToggleBtn.addEventListener('click', function() { toggleToc(S.mdTocToggleBtn, S.mdTocWrapper); });
    initTocExpanded(S.mdTocWrapper);
    S.mdTocToggleBtn.setAttribute('data-collapsed', 'false');
  }


function closeAllPanels() {
    var mdPanel = document.getElementById('mdPanel');
    var todolistPanel = document.getElementById('todolistPanel');
    var tableViewPanel = document.getElementById('tableViewPanel');
    var infoPanel = document.getElementById('infoPanel');
    var promptPanel = document.getElementById('promptPanel');
    if (mdPanel) mdPanel.classList.remove('open');
    if (todolistPanel) todolistPanel.classList.remove('open');
    if (tableViewPanel) tableViewPanel.classList.remove('table-view-panel-open');
    if (infoPanel) infoPanel.classList.remove('open');
    if (promptPanel) promptPanel.classList.remove('prompt-panel-open');
    S.promptPanelOpen = false;
    S.tableViewOpen = false;
    // 2026-12-27 第 8 轮批次 4（B2）：框架 / DeckScript / Slide / plab / voice2md 懒加载浮层，已加载且打开的也收起
    closeLazyPanels();
  }

function openSettingsPanel() {
    var panel = document.getElementById('settingsPanel');
    if (!panel) return;
    closeAllPanels();
    panel.classList.add('open');
    loadSettings();
    var logPage = document.getElementById('settingsPageLog');
    if (logPage && logPage.style.display !== 'none') updateLogPanel();
  }

function closeSettingsPanel() {
    var panel = document.getElementById('settingsPanel');
    if (panel) panel.classList.remove('open');
  }

function loadSettings() {
    fetch('/api/config')
      .then(function(res) { return res.json(); })
      .then(function(cfg) {
        var workDirEl = document.getElementById('settingsWorkDir');
        var localDirEl = document.getElementById('settingsLocalTodoDir');
        var envStatusEl = document.getElementById('settingsEnvStatus');
        if (workDirEl) workDirEl.textContent = cfg.workDir || '未知';
        if (localDirEl) localDirEl.textContent = cfg.localTodoDir || '未知';
        if (envStatusEl) {
          envStatusEl.querySelector('.env-text').textContent = '单机本地模式';
          envStatusEl.className = 'settings-env-status dev';
        }
        var promptDirEl = document.getElementById('settingsPromptDir');
        if (promptDirEl) promptDirEl.textContent = cfg.libraryDir || (cfg.workDir ? (cfg.workDir + '/library') : '未知');
        var dbgEl = document.getElementById('settingsDebugLog');
        if (dbgEl) dbgEl.checked = !!cfg.debugLog;
        var logDirEl = document.getElementById('settingsLogDir');
        if (logDirEl) logDirEl.textContent = cfg.logDir ? ('目录：' + cfg.logDir + '\n服务端：' + (cfg.serverLog || '') + '\n前端：' + (cfg.clientLog || '')) : '未知';
        window.__vcsopLogPaths = { dir: cfg.logDir || '', server: cfg.serverLog || '', client: cfg.clientLog || '' };
      })
      .catch(function(e) {
        console.error('加载配置失败:', e);
        var workDirEl = document.getElementById('settingsWorkDir');
        var localDirEl = document.getElementById('settingsLocalTodoDir');
        var envStatusEl = document.getElementById('settingsEnvStatus');
        if (workDirEl) workDirEl.textContent = '加载失败';
        if (localDirEl) localDirEl.textContent = '加载失败';
        if (envStatusEl) {
          envStatusEl.querySelector('.env-text').textContent = '状态未知';
          envStatusEl.className = 'settings-env-status';
        }
      });
  }

function applyStyleToggles() {
    S.STYLE_TOGGLES.forEach(function(item) {
      var key = 'md_style_' + item.id;
      var raw = localStorage.getItem(key);
      var enabled = raw === null ? true : raw === '1';
      if (enabled) {
        document.body.classList.add(item.cls);
      } else {
        document.body.classList.remove(item.cls);
      }
    });
    S.ALWAYS_ON_STYLES.forEach(function(cls) {
      document.body.classList.add(cls);
    });
  }

function saveStyleToggle(id, enabled) {
    var key = 'md_style_' + id;
    localStorage.setItem(key, enabled ? '1' : '0');
    var item = S.STYLE_TOGGLES.find(function(t) { return t.id === id; });
    if (item) {
      if (enabled) {
        document.body.classList.add(item.cls);
      } else {
        document.body.classList.remove(item.cls);
      }
    }
    // 若切换了影响连线样式的开关，立即重新渲染连线
    if (id === 'styleMainlineThick' || id === 'styleConnAnim') {
      renderConnections();
    }
  }

function initStyleToggles() {
    S.STYLE_TOGGLES.forEach(function(item) {
      var el = document.getElementById(item.id);
      if (!el) return;
      var key = 'md_style_' + item.id;
      var raw = localStorage.getItem(key);
      var enabled = raw === null ? true : raw === '1';
      el.checked = enabled;
      el.addEventListener('change', function() {
        saveStyleToggle(item.id, el.checked);
      });
    });
  }

function syncStyleToggleUI() {
    S.STYLE_TOGGLES.forEach(function(item) {
      var el = document.getElementById(item.id);
      if (!el) return;
      var key = 'md_style_' + item.id;
      var raw = localStorage.getItem(key);
      el.checked = raw === null ? true : raw === '1';
    });
  }

document.getElementById('settingsBtn') && document.getElementById('settingsBtn').addEventListener('click', function() {
    var panel = document.getElementById('settingsPanel');
    if (panel && panel.classList.contains('open')) {
      closeSettingsPanel();
    } else {
      openSettingsPanel();
      syncStyleToggleUI();
      syncSettingsExtraUI();
      refreshBackupList();
    }
  });

window.addEventListener('beforeunload', function(e) {
    doAutoTempSave();
    if (hasUnsavedChanges()) {
      e.preventDefault();
      e.returnValue = '';
      return '';
    }
  });

export { applyAllTempSaves, applyStyleToggles, clearTempAfterSave, clearTempSavesForFile, closeAllPanels, closeModal, closeModalWithConfirm, closeSettingsPanel, handleTocClick, initStyleToggles, initTocExpanded, loadSettings, openModal, openSettingsPanel, restoreTempSave, saveStyleToggle, setNodeModalMode, syncStyleToggleUI, toggleToc };

// ===== 正文全屏编辑/预览（2026-12-18，方案 A：左编辑、右预览，右侧可折叠目录）=====
S.bodyModalBaseline = '';
var bodyModalPreviewTimer = null;
function bodyModalPreviewArea() { return document.querySelector('#bodyModal .body-modal-preview-area'); }
function isBodyModalDirty() {
  var ed = document.getElementById('bodyModalEditor');
  return !!ed && ed.value !== S.bodyModalBaseline;
}
function setBodyModalDirty(dirty) {
  var el = document.getElementById('bodyModalDirty');
  if (el) el.style.display = dirty ? 'inline-block' : 'none';
}
// 目录：跳过代码围栏中的 # 标题（只取真实标题；与 md.js 的围栏预处理思路一致）
function collectBodyHeadings(mdText) {
  var lines = String(mdText || '').split('\n'), out = [], fence = null, fenceLen = 0;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    var fm = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fm) {
      if (!fence) { fence = fm[1][0]; fenceLen = fm[1].length; continue; }
      if (fm[1][0] === fence && fm[1].length >= fenceLen && !fm[2].trim()) { fence = null; fenceLen = 0; }
      continue;
    }
    if (fence) continue;
    var m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (m) out.push({ level: m[1].length, text: m[2].replace(/[*_`~]/g, '').trim() });
  }
  return out;
}
function renderBodyModalPreview(mdText) {
  var preview = document.getElementById('bodyModalPreview');
  var toc = document.getElementById('bodyModalToc');
  if (!preview) return;
  var text = String(mdText || '');
  if (text.trim()) {
    preview.classList.remove('body-modal-empty');
    if (typeof marked !== 'undefined') {
      try { preview.innerHTML = renderMarkdown(text); hardenLinks(preview); } catch (e) { preview.textContent = text; }
      attachPreviewLineNumbers(preview, text);
    } else { preview.textContent = text; }
  } else {
    preview.textContent = '（正文为空）';
    preview.classList.add('body-modal-empty');
  }
  var hs = preview.querySelectorAll('h1, h2, h3, h4, h5, h6');
  hs.forEach(function(h, idx) { h.id = 'body-mh-' + idx; });
  var headings = collectBodyHeadings(text);
  if (!toc) return;
  if (!headings.length) { toc.innerHTML = '<div class="body-modal-toc-empty">暂无标题</div>'; return; }
  var html = '<ul>';
  headings.forEach(function(h, idx) {
    html += '<li style="padding-left:' + ((h.level - 1) * 14) + 'px;"><a href="#" data-mh-idx="' + idx + '">' + escapeHtml(h.text || '') + '</a></li>';
  });
  toc.innerHTML = html + '</ul>';
}
function isBodyModalTocCollapsed() { var a = bodyModalPreviewArea(); return !a || a.classList.contains('toc-collapsed'); }
function setBodyModalTocCollapsed(collapsed) {
  var area = bodyModalPreviewArea();
  if (!area) return;
  area.classList.toggle('toc-collapsed', !!collapsed);
  var btn = document.getElementById('bodyModalTocToggle');
  if (btn) btn.setAttribute('data-tooltip', collapsed ? '显示目录' : '隐藏目录');
  var icon = document.getElementById('bodyModalTocIcon');
  if (icon) icon.src = collapsed ? 'assets/icon-contentsindex-unfold.png' : 'assets/icon-contentsindex-fold.png';
}
function openBodyModal() {
  var node = getSelected();
  if (!node) { showToastMsg('请先在画布中选中一个节点，再打开正文编辑/预览'); return; }
  var bodyEl = document.getElementById('nodeBodyTextarea');
  if (bodyEl) {
    var owner = resolveTextareaOwner(bodyEl);
    if (owner && owner.id === node.id && typeof bodyEl.value === 'string' && (owner.body || '') !== bodyEl.value) applyPanelBody(bodyEl.value);
  }
  var text = node.body || '';
  var editor = document.getElementById('bodyModalEditor');
  editor.value = text;
  S.bodyModalBaseline = text;
  setBodyModalDirty(false);
  var title = String(node.title || '');
  document.getElementById('bodyModalTitle').textContent = '扩展编辑信息 — 正文' + (title ? '：' + (title.length > 30 ? title.slice(0, 30) + '…' : title) : '');
  var bmBody = bodyModalBodyEl();
  if (bmBody) bmBody.classList.remove('hide-editor', 'hide-preview');
  syncBodyModalTabStates();
  renderBodyModalPreview(text);
  document.getElementById('bodyModal').classList.add('active');
  setTimeout(function() { editor.focus(); try { editor.setSelectionRange(text.length, text.length); } catch (e) {} }, 0);
}
function closeBodyModal() {
  document.getElementById('bodyModal').classList.remove('active');
  if (bodyModalPreviewTimer) { clearTimeout(bodyModalPreviewTimer); bodyModalPreviewTimer = null; }
  var bodyEl = document.getElementById('nodeBodyTextarea');
  if (bodyEl) setTimeout(function() { try { bodyEl.focus(); } catch (e) {} }, 0);
}
function tryCloseBodyModal() {
  if (isBodyModalDirty()) showConfirm('正文有未保存的修改，关闭将丢失，确认关闭？', closeBodyModal);
  else closeBodyModal();
}
function saveBodyModal() {
  var node = getSelected();
  if (!node) { showToastMsg('请先在画布中选中一个节点，再保存正文'); return; }
  var editor = document.getElementById('bodyModalEditor');
  var val = editor.value;
  if ((node.body || '') !== val) applyPanelBody(val);
  if (typeof hasFormatErrors === 'function' && hasFormatErrors()) {
    showToastMsg('当前文件格式错误，已禁止保存；请在外部编辑器修复文件格式后重新打开');
    return;
  }
  var bodyEl = document.getElementById('nodeBodyTextarea');
  if (bodyEl) bodyEl.value = val;
  saveFile();
  S.bodyModalBaseline = val;
  setBodyModalDirty(false);
  renderBodyModalPreview(val);
}
document.getElementById('expandBodyBtn').addEventListener('click', openBodyModal);
document.getElementById('bodyModalCloseBtn').addEventListener('click', tryCloseBodyModal);
document.getElementById('bodyModal').addEventListener('click', function(e) { if (e.target === this) tryCloseBodyModal(); });
document.getElementById('bodyModalSaveBtn').addEventListener('click', saveBodyModal);
document.getElementById('bodyModalTocToggle').addEventListener('click', function() { setBodyModalTocCollapsed(!isBodyModalTocCollapsed()); });
// 编辑/预览 tab：点击切换显示/隐藏，隐藏后另一区域占满；不允许两者同时隐藏
function bodyModalBodyEl() { return document.getElementById('bodyModalBody'); }
function syncBodyModalTabStates() {
  var b = bodyModalBodyEl();
  if (!b) return;
  var ed = document.getElementById('bodyModalTabEdit');
  var pv = document.getElementById('bodyModalTabPreview');
  if (ed) ed.classList.toggle('active', !b.classList.contains('hide-editor'));
  if (pv) pv.classList.toggle('active', !b.classList.contains('hide-preview'));
}
document.getElementById('bodyModalTabEdit').addEventListener('click', function() {
  var b = bodyModalBodyEl();
  if (!b) return;
  var hide = !b.classList.contains('hide-editor');
  if (hide && b.classList.contains('hide-preview')) b.classList.remove('hide-preview');
  b.classList.toggle('hide-editor', hide);
  syncBodyModalTabStates();
  if (!hide) { var ed = document.getElementById('bodyModalEditor'); if (ed) ed.focus(); }
});
document.getElementById('bodyModalTabPreview').addEventListener('click', function() {
  var b = bodyModalBodyEl();
  if (!b) return;
  var hide = !b.classList.contains('hide-preview');
  if (hide && b.classList.contains('hide-editor')) b.classList.remove('hide-editor');
  b.classList.toggle('hide-preview', hide);
  syncBodyModalTabStates();
  if (!hide) { var pv = document.getElementById('bodyModalPreview'); if (pv) pv.focus(); }
});
document.getElementById('bodyModalToc').addEventListener('click', function(e) {
  var a = e.target.closest ? e.target.closest('a[data-mh-idx]') : null;
  if (!a) return;
  e.preventDefault();
  var idx = parseInt(a.getAttribute('data-mh-idx'), 10);
  var h = document.getElementById('body-mh-' + idx);
  var preview = document.getElementById('bodyModalPreview');
  if (h && preview) preview.scrollTop = Math.max(0, h.offsetTop - 8);
});
var bodyModalEditorEl = document.getElementById('bodyModalEditor');
bodyModalEditorEl.addEventListener('input', function() {
  setBodyModalDirty(isBodyModalDirty());
  if (bodyModalPreviewTimer) clearTimeout(bodyModalPreviewTimer);
  bodyModalPreviewTimer = setTimeout(function() {
    bodyModalPreviewTimer = null;
    renderBodyModalPreview(bodyModalEditorEl.value);
  }, 150);
});
bodyModalEditorEl.addEventListener('keydown', function(e) {
  if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); tryCloseBodyModal(); return; }
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); saveBodyModal(); return; }
  if (isBodySaveKey(e, getBodySaveKey())) { e.preventDefault(); saveBodyModal(); }
});
setBodyModalTocCollapsed(false);

// 扩展编辑按钮的全局 tooltip（挂到 body，避免被面板 overflow 裁剪导致看不见/不完整）
(function() {
  var tipEl = null;
  function ensureTip() {
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.id = 'vcsopBtnTip';
      tipEl.className = 'vcsop-btn-tip';
      document.body.appendChild(tipEl);
    }
    return tipEl;
  }
  function hideTip() { if (tipEl) tipEl.style.display = 'none'; }
  document.addEventListener('mouseover', function(e) {
    var btn = e.target && e.target.closest ? e.target.closest('.expand-input-btn, .expand-node-btn') : null;
    if (!btn || !btn.dataset.tooltip) return;
    var tip = ensureTip();
    tip.textContent = btn.dataset.tooltip;
    tip.style.display = 'block';
    var r = btn.getBoundingClientRect();
    var w = tip.offsetWidth, h = tip.offsetHeight;
    var left = Math.max(4, Math.min(r.left, window.innerWidth - w - 4));
    var top = r.top - h - 6;
    if (top < 4) top = r.bottom + 6;
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  });
  document.addEventListener('mouseout', function(e) {
    var btn = e.target && e.target.closest ? e.target.closest('.expand-input-btn, .expand-node-btn') : null;
    if (btn && !(e.relatedTarget && btn.contains(e.relatedTarget))) hideTip();
  });
  document.addEventListener('mousedown', hideTip, true);
  window.addEventListener('scroll', hideTip, true);
  window.addEventListener('resize', hideTip);
})();
