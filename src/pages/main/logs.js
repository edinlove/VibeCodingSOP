// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { clientLog } from '../../core/logger.js';
import { showToastMsg } from '../../core/ui/toast.js';
import { hasUnsavedChanges, loadTodoFile, saveDataSnapshot, showFilePicker } from './files.js';
import { exportMD, previewMD, updateMdPreview } from './md.js';
import { clearTempAfterSave, clearTempSavesForFile } from './modals.js';
import { panToNode } from './panel.js';
import { doAutoTempSave } from './tree.js';
import { S } from './state.js';

if (S.maxBackupsSelect) S.maxBackupsSelect.value = String(S.maxBackups);

document.getElementById('mdTabLog').addEventListener('click', function() {
    S.mdEditMode = false;
    this.classList.add('active');
    document.getElementById('mdTabPreview').classList.remove('active');
    S.mdTextarea.style.display = 'none';
    document.getElementById('mdPreviewContainer').style.display = 'none';
    document.getElementById('mdTocContentStandalone').style.display = 'none';
    S.mdLogContent.style.display = 'flex';
    // 更新日志面板显示
    updateLogPanel();
  });

function updateLogPanel() {
    // 更新文件路径显示
    if (S.currentFileName) {
      S.logPathValue.textContent = 'todo/' + S.currentFileName;
    } else {
      S.logPathValue.textContent = '未选择文件';
    }
    // 更新自动保存状态
    if (S.autoSaveInterval) {
      if (S.autoSavePaused) {
        S.autoSaveIndicator.textContent = '已暂停';
        S.autoSaveIndicator.className = 'auto-save-indicator status-paused';
        S.autoSaveToggleBtn.textContent = '同步开始';
        S.autoSaveToggleBtn.classList.add('paused');
      } else {
        S.autoSaveIndicator.textContent = '已开启 (' + S.autoSaveIntervalTime + 's)';
        S.autoSaveIndicator.className = 'auto-save-indicator status-on';
        S.autoSaveToggleBtn.textContent = '同步暂停';
        S.autoSaveToggleBtn.classList.remove('paused');
      }
    } else {
      S.autoSaveIndicator.textContent = '已关闭';
      S.autoSaveIndicator.className = 'auto-save-indicator status-off';
      S.autoSaveToggleBtn.textContent = '同步暂停';
      S.autoSaveToggleBtn.classList.remove('paused');
    }
    // 更新时间设置下拉框
    S.autoSaveIntervalSelect.value = S.autoSaveIntervalTime;
    // 更新日志列表
    renderLogList();
    refreshBackupList();
  }

function refreshBackupList() {
    var sel = document.getElementById('backupListSelect');
    if (!sel) return;
    if (!S.currentFileName) { sel.innerHTML = '<option value="">请先打开文件</option>'; return; }
    fetch('/api/todo/backups?file=' + encodeURIComponent(S.currentFileName))
      .then(function(r) { return r.json(); })
      .then(function(res) {
        if (res.error) { sel.innerHTML = '<option value="">' + res.error + '</option>'; return; }
        if (!res.backups || !res.backups.length) { sel.innerHTML = '<option value="">暂无备份</option>'; return; }
        sel.innerHTML = res.backups.map(function(b) {
          var d = new Date(b.time);
          var label = d.toLocaleString() + ' · ' + (b.size / 1024).toFixed(1) + ' KB';
          return '<option value="' + b.name + '">' + label + '</option>';
        }).join('');
      })
      .catch(function() { sel.innerHTML = '<option value="">读取备份失败</option>'; });
  }

(function bindBackupRestore() {
    var refreshBtn = document.getElementById('backupRefreshBtn');
    var restoreBtn = document.getElementById('backupRestoreBtn');
    if (!refreshBtn || !restoreBtn) return;
    refreshBtn.addEventListener('click', refreshBackupList);
    restoreBtn.addEventListener('click', function() {
      var sel = document.getElementById('backupListSelect');
      var name = sel && sel.value;
      if (!S.currentFileName || !name) { showToastMsg('请先选择要恢复的备份'); return; }
      if (!window.confirm('恢复 todo/' + S.currentFileName + ' 到备份：\n' + name + '\n\n当前内容会先自动备份，再被覆盖。继续吗？')) return;
      fetch('/api/todo/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file: S.currentFileName, backup: name })
      })
        .then(function(r) { return r.json().then(function(j) { if (!r.ok && !j.error) throw new Error('HTTP ' + r.status); return j; }); })
        .then(function(res) {
          if (res.error) { showToastMsg('恢复失败: ' + res.error); return; }
          clearTempSavesForFile(S.currentFileName);
          showToastMsg('已恢复到 ' + name);
          if (typeof loadTodoFile === 'function') loadTodoFile(S.currentFileName);
        })
        .catch(function(err) { showToastMsg('恢复失败: ' + err.message); });
    });
  })();

function renderLogList() {
    if (S.autoSaveLogs.length === 0) {
      S.logList.innerHTML = '<div class="log-empty">暂无日志记录</div>';
      return;
    }
    S.logList.innerHTML = '';
    S.autoSaveLogs.forEach(function(log) {
      var item = document.createElement('div');
      item.className = 'log-item';
      item.innerHTML = 
        '<span class="log-time">' + log.time + '</span>' +
        '<span class="log-file">' + log.file + '</span>' +
        '<span class="log-status ' + log.status + '">' + log.message + '</span>';
      S.logList.appendChild(item);
    });
  }

function addLog(file, status, message) {
	    var now = new Date();
    var timeStr = now.getFullYear() + '-' + 
      String(now.getMonth()+1).padStart(2, '0') + '-' + 
      String(now.getDate()).padStart(2, '0') + ' ' + 
      String(now.getHours()).padStart(2, '0') + ':' + 
      String(now.getMinutes()).padStart(2, '0') + ':' + 
      String(now.getSeconds()).padStart(2, '0');
    S.autoSaveLogs.unshift({
      time: timeStr,
      file: file || 'unknown',
      status: status,
      message: message
    });
    if (status === 'failed') clientLog('error', message, { file: file || '' });
    // 只保留最近100条日志
    if (S.autoSaveLogs.length > S.maxLogs) {
      S.autoSaveLogs.pop();
    }
    // 如果日志面板正在显示，更新显示
    if (S.mdLogContent.style.display === 'flex') {
      renderLogList();
    }
  }

S.logSelectBtn.addEventListener('click', function() {
	    // C2：直接复用统一文件选择器（旧代码引用了不存在的 filePickerList 元素）
	    showFilePicker();
	  });

function startAutoSave() {
    if (S.autoSaveInterval) {
      clearInterval(S.autoSaveInterval);
    }
    S.autoSaveInterval = setInterval(function() {
      if (!S.currentFileName || S.autoSavePaused) return;
      autoSave();
    }, S.autoSaveIntervalTime * 1000);
    updateLogPanel();
  }

S.autoSaveIntervalSelect.addEventListener('change', function() {
    S.autoSaveIntervalTime = parseInt(this.value);
    if (S.autoSaveInterval) {
      startAutoSave(); // 重启自动保存以应用新时间
      addLog(S.currentFileName, 'success', '自动保存间隔已设置为 ' + S.autoSaveIntervalTime + 's');
    }
  });

S.maxBackupsSelect.addEventListener('change', function() {
    var val = parseInt(this.value);
    if (!val || val < 1) return;
    S.maxBackups = val;
    localStorage.setItem('md_max_backups', String(val));
    fetch('/api/config/max-backups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ maxBackups: val })
    }).catch(function() {});
    addLog(S.currentFileName, 'success', '保存日志数已设置为 ' + val);
  });

S.autoSaveToggleBtn.addEventListener('click', function() {
    if (!S.autoSaveInterval) {
      showToastMsg('请先打开文件');
      return;
    }
    S.autoSavePaused = !S.autoSavePaused;
    if (S.autoSavePaused) {
      addLog(S.currentFileName, 'success', '自动保存已暂停');
    } else {
      addLog(S.currentFileName, 'success', '自动保存已恢复');
    }
    updateLogPanel();
  });

function stopAutoSave() {
    if (S.autoSaveInterval) {
      clearInterval(S.autoSaveInterval);
      S.autoSaveInterval = null;
    }
    updateLogPanel();
  }

function autoSave(retryCount) {
    if (!S.currentFileName) return;
    retryCount = retryCount || 0;
    var text;
    try { text = exportMD(); }
    catch (e) {
      addLog(S.currentFileName, 'failed', '格式错误，自动保存已阻止：' + e.message);
      S.autoSaveIndicator.textContent = '格式错误（已阻止）';
      S.autoSaveIndicator.className = 'auto-save-indicator status-failed';
      return;
    }
    if (!text || !text.trim()) return;
    
    addLog(S.currentFileName, 'saving', '正在保存...');
    S.autoSaveIndicator.textContent = '保存中...';
    S.autoSaveIndicator.className = 'auto-save-indicator status-saving';

    fetch('/api/todo/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: S.currentFileName, content: text })
    })
    .then(function(r) { return r.json(); })
    .then(function(result) {
      if (result.success) {
        // 如果有备份信息，先记录备份日志
        if (result.backup) {
          addLog(S.currentFileName, 'success', '备份: ' + result.backup.backupFile);
        }
addLog(S.currentFileName, 'success', '保存成功');
// 保存数据快照
saveDataSnapshot();
clearTempAfterSave(S.currentFileName);
} else {
        addLog(S.currentFileName, 'failed', '保存失败: ' + (result.error || '未知错误'));
      }
      // 更新状态显示
      updateLogPanel();
    })
    .catch(function(err) {
      if (retryCount < 1) {
        addLog(S.currentFileName, 'saving', '保存失败，3秒后重试...');
        updateLogPanel();
        setTimeout(function() {
          autoSave(retryCount + 1);
        }, 3000);
      } else {
        addLog(S.currentFileName, 'failed', '保存失败: 网络错误');
        S.autoSaveIndicator.textContent = '已开启 (120s)';
        S.autoSaveIndicator.className = 'auto-save-indicator status-on';
        updateLogPanel();
      }
    });
  }

function onFileOpened(fileName) {
    S.currentFileName = fileName;
    updateLogPanel();
    startAutoSave();
    addLog(fileName, 'success', '文件已打开');
  }

document.getElementById('mdPreviewBtn').addEventListener('click', function() {
    S.mdPanelOpen = !S.mdPanelOpen;
    if (S.mdPanelOpen) {
      S.mdPanel.classList.add('md-panel-open');
      // 关闭快捷键弹窗
      document.getElementById('shortcutPanel').classList.remove('shortcut-panel-open');
      // Load current mindmap as markdown into textarea
      var mdText = previewMD();
      if (!S.mdTextarea.value || S.mdTextarea.value !== mdText) {
        S.mdTextarea.value = mdText;
        S.mdTextareaDirty = false;
      }
      updateMdPreview();
      // 调整画布视图，确保选中节点在可视区域内
      setTimeout(function() {
        if (S.selectedId) {
          panToNode(S.selectedId);
        }
      }, 300); // 等待面板动画完成
    } else {
      S.mdPanel.classList.remove('md-panel-open');
      // 调整画布视图
      setTimeout(function() {
        if (S.selectedId) {
          panToNode(S.selectedId);
        }
      }, 300);
    }
  });

document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'hidden') {
doAutoTempSave();
if (hasUnsavedChanges()) {
if (S.currentFileName && S.data) {
var text = '';
try { text = exportMD(); } catch (e) { console.warn('窗口隐藏：格式错误，已阻止保存', e.message); }
          if (text && text.trim()) {
            var apiUrl = '/api/todo/save';
            fetch(apiUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ file: S.currentFileName, content: text })
            })
            .then(function(r) { return r.json(); })
.then(function(result) {
if (result.success) {
saveDataSnapshot();
clearTempAfterSave(S.currentFileName);
}
})
            .catch(function() {
            });
          }
        }
      }
    }
  });

export { addLog, autoSave, onFileOpened, refreshBackupList, renderLogList, startAutoSave, stopAutoSave, updateLogPanel };
