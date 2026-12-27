// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { VCSOPParser } from '../../core/format.js';
import { showToastMsg } from '../../core/ui/toast.js';
import { generateUUID, now } from '../../core/utils.js';
import { saveStateNow } from './history.js';
import { centerCanvas, fullRender, relayout, updateTransform } from './layout.js';
import { onFileOpened } from './logs.js';
import { collectFormatErrors, exportMD, parseMD, previewMD, updateMdPreview } from './md.js';
import { applyAllTempSaves, clearTempAfterSave } from './modals.js';
import { addChild, addSibling, confirmDelete } from './nodeops.js';
import { regenerateAllNodeInfo, syncPanelFromNode, updateBasicInfo } from './panel.js';
import { showSingleSelectPanel, updateSelectedDOM } from './selection.js';
import { countTempSaves, saveWithRetry, tempNodePrefix } from './storage.js';
import { createNode, findNode, refreshSeq } from './tree.js';
import { S } from './state.js';

function saveErrorMessage(err) {
  var m = err && err.message ? err.message : String(err || '');
  if ((err && err.name === 'TypeError') || /Failed to fetch|NetworkError|Load failed|fetch failed/i.test(m)) {
    return '服务未运行或已停止，请重新启动 node server.js 后重试';
  }
  return '保存失败: ' + m;
}


// 2026-12-24 挂载：mode='attach-map' 为“选择模式”——隐藏下载/归档与上传，点击文件名即加入挂载列表、弹窗不关闭。
var filePickerMode = null;
function setFilePickerMode(mode) {
  filePickerMode = mode || null;
  var hint = document.getElementById('filePickerSelectHint');
  var up = document.getElementById('filePickerUploadSection');
  var fw = document.getElementById('frameworkNewBtn');
  var title = document.querySelector('#filePickerPanel .file-picker-header > span');
  if (hint) hint.style.display = filePickerMode ? '' : 'none';
  if (up) up.style.display = filePickerMode ? 'none' : '';
  if (fw) fw.style.display = filePickerMode ? 'none' : '';
  if (title) title.textContent = filePickerMode ? '选择要挂载的思维导图' : '打开文件';
}
function showFilePicker(mode) {
	    S.pendingFrameworkCreate = false;
	    setFilePickerMode(mode);
	    document.getElementById('filePickerOverlay').style.display = 'flex';
	    loadFileList();
	  }

function loadFileList() {
	    var listEl = document.getElementById('filePickerListLocal');
	    listEl.innerHTML = '<div class="file-picker-empty">加载中...</div>';

	    var apiUrl = '/api/todo/files';
	    fetch(apiUrl)
	      .then(function(r) { return r.json(); })
	      .then(function(result) {
	        if (result.error) {
	          listEl.innerHTML = '<div class="file-picker-empty">加载失败: ' + result.error + '</div>';
	          return;
	        }
	        if (!result.files || result.files.length === 0) {
	          listEl.innerHTML = '<div class="file-picker-empty">todos/ 目录下没有 .md 文件</div>';
	          return;
	        }
	        // 按修改时间排序，最新的在前
	        result.files.sort(function(a, b) {
	          return new Date(b.modified) - new Date(a.modified);
	        });
	        listEl.innerHTML = '';
	        result.files.forEach(function(f) {
	          var item = document.createElement('div');
	          item.className = 'file-picker-item';
	          var modifiedTime = formatFileTime(f.modified);
	          if (filePickerMode) {
	            if (f.name === S.currentFileName) {
	              item.classList.add('is-current');
	              item.title = '当前文件，不能挂载';
	            }
	          }
	          item.innerHTML =
	            '<div class="file-picker-item-icon"><img src="assets/icon-mdfileicon.png" alt="md" /></div>' +
	            '<span class="file-picker-item-name" title="' + f.name + '">' + f.name + '</span>' +
	            '<span class="file-picker-item-time">' + modifiedTime + '</span>' +
	            '<span class="file-picker-item-size">' + formatFileSizeSimple(f.size) + '</span>' +
	            '<div class="file-picker-item-actions">' +
	            '<button class="fp-action-btn" data-filename="' + f.name + '" data-action="download" data-tooltip="下载文件"><img src="assets/icon-download-md.png" alt="下载" /></button>' +
	            '<button class="fp-action-btn" data-filename="' + f.name + '" data-action="archive" data-tooltip="归档备份"><img src="assets/icon-archivebak.png" alt="归档" /></button>' +
	            '</div>';
	          // 点击文件名打开文件（选择模式：加入挂载列表，不关闭弹窗）
	          item.querySelector('.file-picker-item-name').addEventListener('click', function(e) {
	            e.stopPropagation();
	            if (filePickerMode === 'attach-map') {
	              if (f.name === S.currentFileName) { showToastMsg('不能挂载当前文件：' + f.name); return; }
	              if (typeof S.attachPickMap === 'function') S.attachPickMap(f.name);
	              item.classList.add('picked');
	              return;
	            }
	            openFileFromPicker(f.name);
	          });
	          // 下载按钮事件
	          item.querySelector('[data-action="download"]').addEventListener('click', function(e) {
	            e.stopPropagation();
	            downloadFile(f.name);
	          });
	          // 归档按钮事件
	          item.querySelector('[data-action="archive"]').addEventListener('click', function(e) {
	            e.stopPropagation();
	            archiveFile(f.name);
	          });
	          if (filePickerMode === 'attach-map') {
	            var acts = item.querySelector('.file-picker-item-actions');
	            if (acts) acts.style.display = 'none';
	          }
	          listEl.appendChild(item);
	        });
	      })
	      .catch(function(err) {
	        listEl.innerHTML = '<div class="file-picker-empty">网络错误</div>';
	      });
	  }

function formatFileTime(dateStr) {
	    var d = new Date(dateStr);
	    var now = new Date();
	    var diff = now - d;
	    if (diff < 60000) return '刚刚';
	    if (diff < 3600000) return Math.floor(diff / 60000) + '分钟前';
	    if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前';
	    if (diff < 604800000) return Math.floor(diff / 86400000) + '天前';
	    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
	  }

function openFileFromPicker(fname) {
	    // C1 修复：格式错误的树（旧版 v1 文件、坏 JSON 等）无法保存，不能弹出“保存并备份”确认，否则点保存必然失败
	    if (hasFormatErrors()) {
	      showToastMsg('当前文件格式有误，无法保存，已放弃未保存的修改，直接打开 ' + fname);
	      loadTodoFile(fname);
	      hideFilePicker();
	      return;
	    }
	    // 检测当前文件是否未保存
	    if (hasUnsavedChanges()) {
	      // 显示自定义确认弹窗
	      S.pendingOpenFile = fname;
	      S.pendingAction = 'open';
	      document.getElementById('saveConfirmOverlay').style.display = 'flex';
	      return;
	    }
	    loadTodoFile(fname);
	    hideFilePicker();
	  }

function doCreateNewFile() {
	    var baseFileName = 'Paulo.md';
	    findUniqueFileName(baseFileName, function(uniqueFileName) {
	      var baseName = uniqueFileName.replace(/\.md$/i, '');
	      var newUuid = generateUUID();
	      var newNow = now();
	      var defaultContent = VCSOPParser.serializeDocument({ id: newUuid, title: baseName,
	        body: '', type: 'R', status: 'N', priority: '2️⃣', mainline: '🟢',
	        module: '', created: newNow, estDays: '0', journal: [], children: [] });

	      fetch('/api/todo/save', {
	        method: 'POST',
	        headers: { 'Content-Type': 'application/json' },
	        body: JSON.stringify({ file: uniqueFileName, content: defaultContent })
	      })
	      .then(function(res) {
	        if (!res.ok) {
	          throw new Error('HTTP ' + res.status);
	        }
	        return res.json();
	      })
	      .then(function(result) {
	        if (result.success) {
	          showToastMsg('已创建 ' + uniqueFileName);
	          // 提前设置文件名，确保后续保存/暂存操作可用
	          S.currentFileName = uniqueFileName;
	          // 打开新创建的文件
          loadTodoFile(uniqueFileName);
	        } else {
	          showToastMsg('创建失败: ' + (result.error || '未知错误'));
	        }
	      })
	      .catch(function(err) {
	        showToastMsg('创建失败: ' + err.message);
	      });
	    });
	  }

document.getElementById('saveConfirmSave').addEventListener('click', function() {
	    document.getElementById('saveConfirmOverlay').style.display = 'none';
// 保存并备份
saveFileWithBackup(function(success) {
	      if (success) {
	        showToastMsg('已经完成暂存，已完成保存，已备份正在编辑的文件');
	        if (S.pendingAction === 'open' && S.pendingOpenFile) {
	          loadTodoFile(S.pendingOpenFile);
	          hideFilePicker();
            } else if (S.pendingAction === 'new') {
		          doCreateNewFile();
		        } else if (S.pendingAction === 'framework') {
		          S.pendingFrameworkCreate = false;
		          import('./frameworkManager.js').then(m => m.showFrameworkCreate());
		        }
		      }
		      S.pendingOpenFile = null;
	      S.pendingAction = null;
	    });
	  });

document.getElementById('saveConfirmCancel').addEventListener('click', function() {
	    document.getElementById('saveConfirmOverlay').style.display = 'none';
	    if (S.pendingAction === 'open' && S.pendingOpenFile) {
	      // 不保存，直接打开新文件
	      loadTodoFile(S.pendingOpenFile);
	      hideFilePicker();
	    }
    // pendingAction === 'new' 时，关闭弹窗，不新建文件
    // 2026-12-24：“从框架新建”选择不保存当前文件后，继续打开新建弹窗（原来取消后无任何反应）
    if (S.pendingAction === 'framework' && S.pendingFrameworkCreate) {
      S.pendingFrameworkCreate = false;
      import('./frameworkManager.js').then(m => m.showFrameworkCreate());
    }
    S.pendingOpenFile = null;
	    S.pendingAction = null;
	  });

document.getElementById('saveConfirmOverlay').addEventListener('click', function(e) {
	    if (e.target === this) {
	      document.getElementById('saveConfirmOverlay').style.display = 'none';
	      S.pendingOpenFile = null;
	      S.pendingAction = null;
	    }
	  });

document.getElementById('archiveConfirmSave').addEventListener('click', function() {
	    document.getElementById('archiveConfirmOverlay').style.display = 'none';
	    if (S.pendingArchiveFile) {
	      doArchiveFile(S.pendingArchiveFile);
	    }
	    S.pendingArchiveFile = null;
	  });

document.getElementById('archiveConfirmCancel').addEventListener('click', function() {
	    document.getElementById('archiveConfirmOverlay').style.display = 'none';
	    S.pendingArchiveFile = null;
	  });

document.getElementById('archiveConfirmOverlay').addEventListener('click', function(e) {
	    if (e.target === this) {
	      document.getElementById('archiveConfirmOverlay').style.display = 'none';
	      S.pendingArchiveFile = null;
	    }
	  });

function loadTodoFile(fname) {
	    var apiUrl = '/api/todo/read?file=' + encodeURIComponent(fname);
	    fetch(apiUrl)
	      .then(function(r) {
	        if (!r.ok) throw new Error('HTTP ' + r.status);
	        return r.json();
	      })
	      .then(function(result) {
	        if (result.error) {
	          showToastMsg('加载失败: ' + result.error);
	          return;
	        }
	        try {

	          S.bootDefaultTree = false; // 2026-12-27 第 5 批 P1：已打开/新建文件，离开默认树模式
	          S.currentFileName = fname;
	          var rawName = fname.replace(/\.md$/i, '');
          saveStateNow();
          var parsedData = parseMD(result.content || '');
          S.data = parsedData || createNode(rawName);
          var formatErrors = collectFormatErrors(S.data);
	          refreshSeq();
          S.selectedId = S.data.id;
          S.selectedIds.clear();
          S.selectedIds.add(S.data.id);
          // B6：暂存只在打开文件时合并（编辑中不再回放，避免旧快照覆盖新编辑）
          applyAllTempSaves();
          regenerateAllNodeInfo();
          fullRender({ skipTempSave: true });
          centerCanvas();

	          // Update Markdown panel content
	          var mdTextarea = document.getElementById('mdTextarea');
	          S.mdSyncFromTextarea = true;
	          mdTextarea.value = formatErrors.length ? S.data.raw || result.content || '' : previewMD();
	          S.mdTextareaDirty = false;
	          updateMdPreview();
	          S.mdSyncFromTextarea = false;

          if (formatErrors.length) {
            console.error('VCSOP format blocked:', formatErrors);
            showToastMsg('文件格式有误（常见原因：旧版 v1 文件，或首行不是 “# 标题”）：' + formatErrors.slice(0, 2).join('；') + '。原文件未改动、禁止覆盖保存；请在外部编辑器补全首行 “# 标题” 与 vcsop 元数据块后重新打开（MD 面板只读预览）');
          } else if (S.data.parseWarnings && S.data.parseWarnings.length) {
            showToastMsg('文件已加载，但有格式警告：' + S.data.parseWarnings.join('；'));
          }

	          // Update panel title
	          document.getElementById('mdPanelTitle').textContent = (formatErrors.length ? '格式错误（禁止保存） — ' : 'Markdown预览 — ') + fname;
	          if (!formatErrors.length) showToastMsg('已加载 ' + fname);
	          
	          // 通知日志面板文件已打开
	          // 保存数据快照，用于后续未保存检测
          saveDataSnapshot();
          onFileOpened(fname);
          // 2026-12-24 挂载：通知 links.js（返回路径面包屑 / 清除返回栈）
          try { window.dispatchEvent(new CustomEvent('vcsop:file-opened', { detail: { file: fname } })); } catch (ev) {}
	        } catch(e) {
	          console.error('parseMD error:', e);
	          showToastMsg('解析文件失败: ' + e.message);
	        }
	      })
	      .catch(function(err) {
	        console.error('loadTodoFile network error:', err);
	        showToastMsg('网络错误: ' + err.message);
	      });
	  }

function getDataSnapshot() {
	    if (!S.data) return '';
	    return JSON.stringify(S.data);
	  }

function saveDataSnapshot() {
	    S.lastSavedDataSnapshot = getDataSnapshot();
	  }

function hasUnsavedChanges() {
    try {
	    if (!S.currentFileName || !S.data) return false;
	    // 1. 对比数据快照
	    if (S.lastSavedDataSnapshot && S.lastSavedDataSnapshot !== getDataSnapshot()) {
	      return true;
	    }

	    // 2026-12-27 第 5 批 P1：启动默认树、用户还没改过（与首屏快照一致）→ 不算未保存

	    if (S.bootDefaultTree && S.bootDefaultSnapshot !== null && getDataSnapshot() === S.bootDefaultSnapshot) return false;
	    // 2. 检查是否有未应用的暂存（localStorage中有但尚未合并到文件）
	    var tempKeys = [];
	    for (var i = 0; i < localStorage.length; i++) {
	      var key = localStorage.key(i);
	    if (key && key.indexOf(tempNodePrefix(S.currentFileName)) === 0) {
	        tempKeys.push(key);
	      }
    }
	    if (tempKeys.length > 0) return true;
	    return false;
    } catch(e) {
      console.warn('hasUnsavedChanges error:', e);
      return false;
    }
	  }

function hasFormatErrors() {
	    if (!S.data) return false;
	    try { return collectFormatErrors(S.data).length > 0; }
	    catch (e) { console.warn('hasFormatErrors error:', e); return true; }
	  }

function sanitizeNameClient(name, fallback) {
    var s = String(name || '').replace(/[\x00-\x1f\x7f\/\\:*?"<>|]/g, '-');
    s = s.replace(/^[.\s]+/, '').replace(/[.\s]+$/, '');
    if (!s) s = fallback || ('untitled-' + new Date().toISOString().slice(0, 10).replace(/-/g, ''));
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(s)) s = s.replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?=\.|$)/i, '$1_');
    if (s.length > 120) s = s.slice(0, 120);
    return s;
  }

function mdFileNameFromTitle(title, fallback) {
    return sanitizeNameClient(String(title || '').replace(/\.md$/i, ''), fallback) + '.md';
  }

function computeRenamePlan() {
    if (!S.currentFileName || !S.data) return { needRename: false, newFileName: S.currentFileName };
    var currentFileBaseName = S.currentFileName.replace(/\.md$/i, '');
    var rootTitle = String(S.data.title || '').trim();
    if (!rootTitle || rootTitle === currentFileBaseName) return { needRename: false, newFileName: S.currentFileName };
    var newFileName = mdFileNameFromTitle(rootTitle, currentFileBaseName);
    if (newFileName === S.currentFileName) return { needRename: false, newFileName: S.currentFileName };
    return { needRename: true, newFileName: newFileName };
  }

function looksLikeBodyLine(t) {
    t = String(t || '').trim();
    return !t || /^(>|#{1,6}\s|\*{3,}|`{3,}|-{3,}|\|)/.test(t) || t === '根节点';
  }

function saveFileWithBackup(callback) {
    if (hasFormatErrors()) {
      showToastMsg('当前文件格式错误，已禁止保存；请在外部编辑器修复文件格式后重新打开');
      if (callback) callback(false);
      return;
    }
    if (!S.currentFileName || !S.data) {
      showToastMsg('没有可保存的文件');
      if (callback) callback(false);
      return;
    }
    try {
      var text = exportMD();
      if (!text || text.trim() === '') {
        showToastMsg('导出内容为空，保存取消');
        if (callback) callback(false);
        return;
      }
      var plan = computeRenamePlan();
      var needRename = plan.needRename;
      var newFileName = plan.newFileName;
	      var oldFileName = S.currentFileName; // 改名后也要清理旧文件名的暂存
	      var url = needRename ? '/api/todo/rename' : '/api/todo/save';
	      var payload = needRename
        ? { oldFile: S.currentFileName, newFile: newFileName, content: text }
        : { file: S.currentFileName, content: text };
      showToastMsg('正在备份并保存...');
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
        .then(function(r) { return r.json().then(function(j) { j._status = r.status; return j; }); })
        .then(function(result) {
          if (result.error) {
            showToastMsg('保存失败: ' + result.error);
            if (callback) callback(false);
            return;
          }
          if (needRename && result.newFile) {
            S.currentFileName = result.newFile;
          }
var backupName = result.backup && result.backup.backupFile ? result.backup.backupFile : '';
showToastMsg('已保存' + (backupName ? '，已备份到 backups/todos/' + backupName : ''));
document.getElementById('mdPanelTitle').textContent = 'Markdown预览 — ' + S.currentFileName;
saveDataSnapshot();
clearTempAfterSave(oldFileName || S.currentFileName);
if (oldFileName && oldFileName !== S.currentFileName) clearTempAfterSave(S.currentFileName);
if (callback) callback(true);
        })
        .catch(function(err) {
          showToastMsg(saveErrorMessage(err));
          if (callback) callback(false);
        });
    } catch(e) {
      showToastMsg(saveErrorMessage(e));
      if (callback) callback(false);
    }
  }

function downloadFile(filename) {
    var apiUrl = '/api/todo/read?file=' + encodeURIComponent(filename);
	    fetch(apiUrl)
	      .then(function(r) {
	        if (!r.ok) throw new Error('HTTP ' + r.status);
	        return r.json();
	      })
	      .then(function(result) {
	        if (result.error) {
	          showToastMsg('下载失败: ' + result.error);
	          return;
	        }
	        var content = result.content || '';
	        
	        // 生成文件名：原文件名 + 时间戳
	        var baseName = filename.replace(/\.md$/i, '');
	        var now = new Date();
	        var timestamp = now.getFullYear() + '-' + 
	          String(now.getMonth() + 1).padStart(2, '0') + '-' + 
	          String(now.getDate()).padStart(2, '0') + '-' + 
	          String(now.getHours()).padStart(2, '0') + '-' + 
	          String(now.getMinutes()).padStart(2, '0');
	        var downloadFilename = baseName + '_' + timestamp + '.md';
	        
	        // 下载文件
	        var blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
	        var url = URL.createObjectURL(blob);
	        var a = document.createElement('a');
	        a.href = url;
	        a.download = downloadFilename;
	        document.body.appendChild(a);
	        a.click();
	        document.body.removeChild(a);
	        URL.revokeObjectURL(url);
	        
	        showToastMsg('已下载：' + downloadFilename);
	      })
	      .catch(function(err) {
	        showToastMsg('下载失败: ' + err.message);
	      });
	  }

function archiveFile(filename) {
	    S.pendingArchiveFile = filename;
	    document.getElementById('archiveConfirmContent').innerHTML = '确认归档备份文件"' + filename + '"?<br><br>该操作将:<br>1. 暂存当前所有节点修改<br>2. 保存当前文件<br>3. 将文件移动到备份目录';
	    document.getElementById('archiveConfirmOverlay').style.display = 'flex';
	  }

function doArchiveFile(filename) {
	// B6：节点字段已是唯一真源，不再回放旧暂存快照
	var apiUrl = '/api/todo/archive';
	    fetch(apiUrl, {
	      method: 'POST',
	      headers: { 'Content-Type': 'application/json' },
	      body: JSON.stringify({ file: filename })
	    })
	      .then(function(r) { return r.json(); })
	      .then(function(result) {
	        if (result.error) {
	          showToastMsg('归档失败: ' + result.error);
	          return;
	        }
	        showToastMsg('已归档备份：' + (result.backup || filename));
	        // 刷新文件列表
	        loadFileList();
	      })
	      .catch(function(err) {
	        showToastMsg('归档失败: ' + err.message);
	      });
	  }

function uploadFile() {
	    var selectedFile = S.localSelectedFile;
	    if (!selectedFile) {
	      showToastMsg('请先选择文件');
	      return;
	    }
	    if (S.isUploading) {
	      showToastMsg('正在上传中，请稍候');
	      return;
	    }

	    // 检查文件格式
	    if (!selectedFile.name.toLowerCase().endsWith('.md')) {
	      showToastMsg('只能上传 md 格式的文件');
	      return;
	    }

	    // 检查文件大小（20MB限制）
	    if (selectedFile.size > 20 * 1024 * 1024) {
	      showToastMsg('文件大小超过限制（最大 20MB）');
	      return;
	    }

	    S.isUploading = true;
	    var progressContainer = document.getElementById('localProgressContainer');
	    var progressBar = document.getElementById('localProgressBar');
	    var progressText = document.getElementById('localProgressText');
	    var uploadStatus = document.getElementById('localUploadStatus');

	    progressContainer.style.display = 'flex';
	    progressBar.style.width = '0%';
	    progressText.textContent = '0%';
	    uploadStatus.textContent = '';

	    var formData = new FormData();
	    formData.append('file', selectedFile);

	    var xhr = new XMLHttpRequest();
	    xhr.open('POST', '/api/todo/upload', true);

	    xhr.upload.onprogress = function(e) {
	      if (e.lengthComputable) {
	        var percent = Math.round((e.loaded / e.total) * 100);
	        progressBar.style.width = percent + '%';
	        progressText.textContent = percent + '%';
	      }
	    };

	    xhr.onload = function() {
	      S.isUploading = false;
	      if (xhr.status === 200) {
	        try {
	          var result = JSON.parse(xhr.responseText);
	          if (result.error) {
	            showToastMsg('上传失败: ' + result.error);
	            uploadStatus.textContent = '上传失败';
	          } else {
	            showToastMsg('上传完成：' + (result.filename || selectedFile.name));
	            uploadStatus.textContent = '上传完成';
	            // 刷新文件列表
	            loadFileList();
	            // 清空选中状态
	            S.localSelectedFile = null;
	            document.getElementById('localSelectedFile').textContent = '未选择文件';
	          }
	        } catch(e) {
	          showToastMsg('上传失败: 解析响应失败');
	          uploadStatus.textContent = '上传失败';
	        }
	      } else {
	        try {
	          var result = JSON.parse(xhr.responseText);
	          showToastMsg('上传失败: ' + (result.error || 'HTTP ' + xhr.status));
	        } catch(e) {
	          showToastMsg('上传失败: HTTP ' + xhr.status);
	        }
	        uploadStatus.textContent = '上传失败';
	      }
	      // 3秒后隐藏进度条
	      setTimeout(function() {
	        progressContainer.style.display = 'none';
	        uploadStatus.textContent = '';
	      }, 3000);
	    };

	    xhr.onerror = function() {
	      S.isUploading = false;
	      showToastMsg('上传失败: 网络错误');
	      progressContainer.style.display = 'none';
	      uploadStatus.textContent = '上传失败';
	    };

	    xhr.send(formData);
	  }

function hideFilePicker() {
    document.getElementById('filePickerOverlay').style.display = 'none';
    setFilePickerMode(null);
  }

function formatFileSize(bytes) {
	    if (bytes < 1024) return bytes + ' B';
	    return (bytes / 1024).toFixed(1) + ' KB';
	  }

function formatFileSizeSimple(bytes) {
	    if (bytes < 1024) return bytes + 'B';
	    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + 'KB';
	    return (bytes / 1024 / 1024).toFixed(1) + 'MB';
	  }

function openFile() {
    showFilePicker();
  }

function saveFile() {
    if (hasFormatErrors()) {
      showToastMsg('当前文件格式错误，已禁止保存；请在外部编辑器修复文件格式后重新打开');
      return;
    }
    try {
      if (!S.currentFileName && S.data && S.data.title) {
        // A5：未打开文件时，文件名也要净化（非法字符 → -），否则服务端会拒绝
	        S.currentFileName = mdFileNameFromTitle(S.data.title);
	      }
      if (!S.currentFileName) {
        showToastMsg('请先打开一个文件再保存');
        return;
      }
      if (!S.data) {
        showToastMsg('数据未加载，无法保存');
        return;
      }
      var oldFileName = S.currentFileName; // B6：改名/保存成功后清理旧暂存，防止再次打开被旧草稿覆盖
      
      // Ensure all temp-saved content is applied to data tree
      var tempSaveCount = countTempSaves(S.currentFileName);
      
      var text = exportMD();
      if (!text || text.trim() === '') {
        showToastMsg('导出内容为空，保存取消');
        return;
      }
      
      // 检查根节点名字是否与当前文件名不同
      var plan = computeRenamePlan();
      var needRename = plan.needRename;
      
      showToastMsg('正在备份原文件...');
      
      if (needRename) {
        // 需要重命名文件
        var newFileName = plan.newFileName;
        
        fetch('/api/todo/rename', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            oldFile: S.currentFileName,
            newFile: newFileName,
            content: text
          })
        })
        .then(function(r) {
          return r.json().then(function(j) { if (!r.ok && !j.error) throw new Error('HTTP ' + r.status); return j; });
        })
        .then(function(result) {
          if (result.success) {
            var backupMsg = '';
            if (result.backup && result.backup.backupFile) {
              backupMsg = '原文件已备份成功（' + result.backup.backupFile + '）。';
            } else {
              backupMsg = '原文件已备份成功。';
            }
            
            var msg = backupMsg + '文件已重命名并保存为 todos/' + newFileName;
            if (tempSaveCount > 0) {
              msg += '（已清理' + tempSaveCount + '个暂存）';
            }
            showToastMsg(msg);
            
            // 更新当前文件名
            S.currentFileName = result.newFile || newFileName;
            document.getElementById('mdPanelTitle').textContent = 'Markdown预览 — ' + newFileName;
            
            // 清理暂存：旧文件名与新文件名都要清理，并取消待触发的自动暂存定时器
            clearTempAfterSave(result.oldFile || oldFileName || S.currentFileName);
            if (oldFileName && oldFileName !== S.currentFileName) clearTempAfterSave(S.currentFileName);
          } else {
            showToastMsg('保存失败: ' + (result.error || '未知错误'));
          }
        })
        .catch(function(err) {
          showToastMsg(saveErrorMessage(err));
        });
      } else {
        // 不需要重命名，使用普通保存
        saveWithRetry('/api/todo/save', {
          file: S.currentFileName,
          content: text
        }, 3, function(success, error, responseData) {
          if (success) {
            // 检查是否有备份信息
            var backupMsg = '';
            if (responseData && responseData.backup && responseData.backup.backupFile) {
              backupMsg = '原文件已备份成功（' + responseData.backup.backupFile + '）。';
            } else {
              backupMsg = '原文件已备份成功。';
            }
            
            var msg = backupMsg + '已保存到 todos/' + S.currentFileName;
            if (tempSaveCount > 0) {
              msg += '（已清理' + tempSaveCount + '个暂存）';
            }
            showToastMsg(msg);
            // 数据已落盘：清理暂存，并取消可能仍在队列里的自动暂存定时器
            clearTempAfterSave(S.currentFileName);
          } else {
            showToastMsg(/服务未运行/.test(error) ? error : '保存失败: ' + error);
          }
        });
      }
    } catch(e) {
      showToastMsg(saveErrorMessage(e));
    }
  }

function removeNodeFromParent(tree, nodeId) {
    if (tree.children) {
      for (var i = 0; i < tree.children.length; i++) {
        if (tree.children[i].id === nodeId) {
          tree.children.splice(i, 1);
          return true;
        }
        if (removeNodeFromParent(tree.children[i], nodeId)) return true;
      }
    }
    return false;
  }

S.canvas.addEventListener('wheel', function(e) {
    // 2026-12-25：挂载编辑/本机文件选择窗口内的列表自己滚动，滚轮不再平移画布（Mac 触控板同理）
    if (e.target && e.target.closest && e.target.closest('.attach-overlay, .file-browser-overlay')) return;
    e.preventDefault();
    var dx = e.deltaX || 0;
    var dy = e.deltaY || 0;
    // Trackpad pixel mode: use deltas directly
    // Line/page mode (mouse wheel): normalize to pixels
    if (e.deltaMode === 1) { dx *= 40; dy *= 40; }
    if (e.deltaMode === 2) { dx *= 800; dy *= 800; }
    S.panX -= dx;
    S.panY -= dy;
    updateTransform();
  }, {passive: false});

document.addEventListener('click', function() {
    S.content.querySelectorAll('.node-dropdown.open').forEach(function(d) { d.classList.remove('open'); });
  });

document.addEventListener('keydown', function(e) {
    var isEditing = document.activeElement && (document.activeElement.contentEditable==='true' || document.activeElement.tagName==='INPUT' || document.activeElement.tagName==='TEXTAREA');

    if (isEditing) return;

    // Escape - Clear multi-select
    if (e.key === 'Escape') {
      if (S.selectedIds.size > 1) {
        var primaryId = S.selectedId;
        S.selectedIds.clear();
        S.selectedIds.add(primaryId);
        updateSelectedDOM();
        syncPanelFromNode();
        updateBasicInfo();
        showSingleSelectPanel();
        return;
      }
    }

    // Tab - Add child
    if (e.key === 'Tab') { e.preventDefault(); addChild(); return; }
    // Enter - Add sibling below
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addSibling(false); return; }
    // Shift+Enter - Add sibling above
    if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); addSibling(true); return; }
    // Delete/Backspace
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); confirmDelete(); return; }
  });

document.getElementById('newBtn').addEventListener('click', function() {
    // C1 修复：格式错误时无法保存，不弹确认，直接新建
    if (hasFormatErrors()) {
      showToastMsg('当前文件格式有误，无法保存，已放弃未保存的修改，直接新建文件');
      doCreateNewFile();
      return;
    }
    // 检测当前文件是否未保存
    if (hasUnsavedChanges()) {
      // 显示自定义确认弹窗
      S.pendingFrameworkCreate = false;
      S.pendingAction = 'new';
      document.getElementById('saveConfirmOverlay').style.display = 'flex';
      return;
    }
    // 没有未保存的更改，直接新建
    doCreateNewFile();
  });

function findUniqueFileName(baseFileName, callback) {
    fetch('/api/todo/files')
      .then(function(r) { return r.json(); })
      .then(function(result) {
        if (result.error || !result.files) {
          callback(baseFileName);
          return;
        }
        var existingNames = result.files.map(function(f) { return f.name; });
        if (existingNames.indexOf(baseFileName) === -1) {
          callback(baseFileName);
          return;
        }
        // 同名文件存在，加序号
        var baseName = baseFileName.replace(/\.md$/i, '');
        var counter = 1;
        while (existingNames.indexOf(baseName + '(' + counter + ').md') !== -1) {
          counter++;
        }
        callback(baseName + '(' + counter + ').md');
      })
      .catch(function() {
        callback(baseFileName);
      });
  }

document.getElementById('openBtn').addEventListener('click', openFile);

document.getElementById('saveBtn').addEventListener('click', saveFile);

function expandAncestors(node, targetId) {
    if (node.id === targetId) return true;
    if (node.children) {
      for (var i = 0; i < node.children.length; i++) {
        if (expandAncestors(node.children[i], targetId)) {
          node.collapsed = false;
          return true;
        }
      }
    }
    return false;
  }

function focusNode(nid) {
    if (!S.data) return;
    // 展开所有祖先
    expandAncestors(S.data, nid);
    fullRender();
    // 选中节点
    var n = findNode(S.data, nid);
    if (!n) return;
    S.selectedId = nid;
    S.selectedIds.clear();
    S.selectedIds.add(nid);
    // 清除旧的高亮
    document.querySelectorAll('.node.flash-highlight').forEach(function(el) { el.classList.remove('flash-highlight'); });
    // 高亮闪烁
    var nodeEl = document.querySelector('.node[data-id="' + nid + '"]');
    if (nodeEl) {
      nodeEl.classList.add('flash-highlight');
      setTimeout(function() { nodeEl.classList.remove('flash-highlight'); }, 2000);
    }
    // 居中画布
    relayout();
    syncPanelFromNode(n);
  }

document.getElementById('copyUuidBtn').addEventListener('click', function() {
    if (!S.selectedId) { showToastMsg('请先选中节点'); return; }
    var n = findNode(S.data, S.selectedId);
    if (!n || !n.uuid) { showToastMsg('该节点没有UUID'); return; }
    var short = n.uuid.slice(-8);
    copyToClipboard(short);
    showToastMsg('已复制UUID后8位: ' + short);
  });

function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function(){
        fallbackCopy(text);
      });
    } else {
      fallbackCopy(text);
    }
  }

function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    ta.setAttribute('readonly', '');
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    try { document.execCommand('copy'); } catch(e){}
    document.body.removeChild(ta);
  }

export { archiveFile, setFilePickerMode, computeRenamePlan, copyToClipboard, doArchiveFile, doCreateNewFile, downloadFile, expandAncestors, fallbackCopy, findUniqueFileName, focusNode, formatFileSize, formatFileSizeSimple, formatFileTime, getDataSnapshot, hasFormatErrors, hasUnsavedChanges, hideFilePicker, loadFileList, loadTodoFile, looksLikeBodyLine, mdFileNameFromTitle, openFile, openFileFromPicker, removeNodeFromParent, sanitizeNameClient, saveDataSnapshot, saveFile, saveFileWithBackup, showFilePicker, uploadFile };
