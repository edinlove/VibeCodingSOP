// 工作目录文件树、勾选统计、整合内容生成与导出
import { S } from './state.js';
import { showToast } from './utils.js';

export function loadFileTree() {
  fetch('/api/files/tree')
    .then(function(r) { return r.json(); })
    .then(function(data) {
      // P3-5：接口返回 { tree, stats }（兼容旧数组）；stats 记录文件/文件夹数与 excluded_patterns 排除项。
      var rootEl = document.getElementById('workspaceTreeRoot');
      if (data && data.error && !Array.isArray(data)) {
        S.fileTreeData = [];
        if (rootEl) { rootEl.textContent = '根目录不可用：' + (data.message || data.error); rootEl.classList.add('deck-error'); }
        document.getElementById('workspaceFileTree').textContent = '加载失败：' + (data.message || data.error) + '。请在左侧设置 →“配置”页修改工作目录路径。';
        return null;
      }
      S.fileTreeData = Array.isArray(data) ? data : (Array.isArray(data && data.tree) ? data.tree : []);
      S.fileTreeStats = (!Array.isArray(data) && data && data.stats) || null;
      S.fileTreeRoot = (!Array.isArray(data) && data && data.root) || '';
      if (rootEl) { rootEl.textContent = '根目录：' + (S.fileTreeRoot || '（默认工作目录）'); rootEl.classList.remove('deck-error'); }
      renderFileTree(S.fileTreeData);
      renderSelectedList();
      return fetch('/api/prompt/config');
    })
    .then(function(r) { return r.json(); })
    .then(function(config) {
      if (config && config.AIAutomaticallySelectsFiles) {
        S.aiAutoSelectFiles = config.AIAutomaticallySelectsFiles;
      }
    })
    .catch(function(err) {
      console.error('Load file tree failed:', err);
      document.getElementById('workspaceFileTree').textContent = '加载失败: ' + err.message;
    });
}

export function renderFileTree(items, container, level) {
  container = container || document.getElementById('workspaceFileTree');
  level = level || 0;
  if (!items || items.length === 0) return;
  if (level === 0) container.innerHTML = '';

  items.forEach(function(item) {
    var row = document.createElement('div');
    row.className = 'opt-file-tree-item' + (item.type === 'dir' ? ' folder' : '');
    row.style.paddingLeft = (level * 12) + 'px';
    row.dataset.level = String(level);

    var toggle = document.createElement('img');
    toggle.className = 'opt-file-tree-toggle';
    toggle.style.visibility = item.type === 'dir' ? 'visible' : 'hidden';
    toggle.src = './assets/icon-folder-unfold.png';
    toggle.alt = '展开';
    toggle.addEventListener('click', function(e) {
      e.stopPropagation();
      var children = row.querySelector('.opt-file-tree-children');
      if (children) {
        children.classList.toggle('expanded');
        row.classList.toggle('expanded');
        toggle.src = row.classList.contains('expanded') ? './assets/icon-folder-fold.png' : './assets/icon-folder-unfold.png';
        toggle.alt = row.classList.contains('expanded') ? '折叠' : '展开';
      }
    });

    var checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'opt-file-tree-checkbox';
    checkbox.dataset.path = item.path;
    checkbox.dataset.type = item.type;
    checkbox.dataset.name = item.name;
    checkbox.addEventListener('change', function() {
      if (item.type === 'dir') {
        var childrenWrap = row.querySelector('.opt-file-tree-children');
        if (childrenWrap) {
          childrenWrap.querySelectorAll('.opt-file-tree-checkbox').forEach(function(cb) {
            cb.checked = checkbox.checked;
          });
        }
      }
      updateWorkspaceStats();
    });

    var icon = document.createElement('img');
    icon.className = 'opt-file-tree-icon';
    icon.src = item.type === 'dir' ? './assets/icon-folder.png' : './assets/icon-file.png';
    icon.alt = item.type === 'dir' ? '文件夹' : '文件';

    var name = document.createElement('span');
    name.className = 'opt-file-tree-name';
    name.textContent = item.name;
    name.title = item.path;

    row.appendChild(toggle);
    row.appendChild(checkbox);
    row.appendChild(icon);
    row.appendChild(name);
    container.appendChild(row);

    if (item.type === 'dir' && item.children && item.children.length > 0) {
      var childrenWrap = document.createElement('div');
      childrenWrap.className = 'opt-file-tree-children';
      renderFileTree(item.children, childrenWrap, level + 1);
      row.appendChild(childrenWrap);
    }
  });
}

export function getAllCheckboxes() {
  return document.querySelectorAll('#workspaceFileTree .opt-file-tree-checkbox');
}

// 2026-12-23：展开“工作目录”区域时调用——所有文件夹默认展开到第二层级（第 0、1 层文件夹展开，
// 第 2 层及更深的文件夹折叠）。每次展开都按此默认重置，不在页面首次加载时执行。
export function expandTreeToLevel2(maxOpenLevel) {
  var root = document.getElementById('workspaceFileTree');
  if (!root || !root.querySelectorAll) return 0;
  var limit = typeof maxOpenLevel === 'number' ? maxOpenLevel : 2;
  var changed = 0;
  Array.prototype.forEach.call(root.querySelectorAll('.opt-file-tree-item.folder'), function(row) {
    var level = parseInt(row.dataset && row.dataset.level, 10);
    if (isNaN(level)) level = 0;
    var children = null;
    Array.prototype.forEach.call(row.children, function(c) { if (c.className && c.className.indexOf('opt-file-tree-children') !== -1) children = c; });
    if (!children) return;
    var open = level < limit;
    if (children.classList.contains('expanded') === open) return;
    children.classList.toggle('expanded', open);
    row.classList.toggle('expanded', open);
    var toggle = null;
    Array.prototype.forEach.call(row.children, function(c) { if (c.className && c.className.indexOf('opt-file-tree-toggle') !== -1) toggle = c; });
    if (toggle) {
      toggle.src = open ? './assets/icon-folder-fold.png' : './assets/icon-folder-unfold.png';
      toggle.alt = open ? '折叠' : '展开';
    }
    changed++;
  });
  return changed;
}

export function updateWorkspaceStats() {
  var checked = Array.from(getAllCheckboxes()).filter(function(cb) { return cb.checked; });
  var folders = checked.filter(function(cb) { return cb.dataset.type === 'dir'; });
  var files = checked.filter(function(cb) { return cb.dataset.type === 'file'; });
  document.getElementById('statFolders').textContent = folders.length;
  document.getElementById('statFiles').textContent = files.length;
  renderSelectedList();
  updateWorkspaceIntegration();
}

// 2026-12-23：右侧“已选文件/文件夹”列表——与左侧文件树同一样式（图标+名称），按树中顺序显示已勾选项；
// 名称显示相对路径，悬停提示完整路径；只读，取消勾选需在左侧操作。
export function renderSelectedList() {
  var box = document.getElementById('workspaceSelectedTree');
  if (!box) return 0;
  var head = document.getElementById('workspaceSelectedHead');
  var checked = Array.from(getAllCheckboxes()).filter(function(cb) { return cb.checked; });
  if (head) head.textContent = '已选文件/文件夹（' + checked.length + '）';
  box.innerHTML = '';
  if (checked.length === 0) {
    box.innerHTML = '<div class="opt-placeholder">未选择</div>';
    return 0;
  }
  checked.forEach(function(cb) {
    var isDir = cb.dataset.type === 'dir';
    var row = document.createElement('div');
    row.className = 'opt-file-tree-item selected' + (isDir ? ' folder' : '');
    row.dataset.path = cb.dataset.path;
    row.dataset.type = cb.dataset.type;
    var icon = document.createElement('img');
    icon.className = 'opt-file-tree-icon';
    icon.src = isDir ? './assets/icon-folder.png' : './assets/icon-file.png';
    icon.alt = isDir ? '文件夹' : '文件';
    var name = document.createElement('span');
    name.className = 'opt-file-tree-name';
    name.textContent = cb.dataset.path || cb.dataset.name || '';
    name.title = (isDir ? '文件夹：' : '文件：') + (cb.dataset.path || '');
    row.appendChild(icon);
    row.appendChild(name);
    box.appendChild(row);
  });
  return checked.length;
}

export function updateWorkspaceIntegration() {
  var checked = Array.from(getAllCheckboxes()).filter(function(cb) { return cb.checked; });
  var lines = ['# 工作目录文件清单'];
  if (checked.length === 0) {
    lines.push('');
    lines.push('（未勾选任何文件或文件夹）');
  } else {
    checked.forEach(function(cb) {
      lines.push('- ' + cb.dataset.path);
    });
  }
  document.getElementById('workspaceIntegration').value = lines.join('\n');
}

export function exportWorkspaceIntegration() {
  var content = document.getElementById('workspaceIntegration').value;
  if (!content || content.indexOf('（未勾选任何文件或文件夹）') !== -1) {
    showToast('没有可导出的工作目录内容');
    return;
  }
  var now = new Date();
  var ts = now.getFullYear() +
    String(now.getMonth() + 1).padStart(2, '0') +
    String(now.getDate()).padStart(2, '0') +
    String(now.getHours()).padStart(2, '0') +
    String(now.getMinutes()).padStart(2, '0') +
    String(now.getSeconds()).padStart(2, '0');
  var filename = '工作目录整合内容' + ts + '.md';
  var blob = new Blob([content], { type: 'text/markdown' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  showToast('工作目录整合内容已导出');
}

export function bindWorkspaceEvents() {
  document.getElementById('checkAllFiles').addEventListener('change', function() {
    if (this.checked) {
      getAllCheckboxes().forEach(function(cb) { cb.checked = true; });
      document.getElementById('uncheckAllFiles').checked = false;
      document.getElementById('aiSelectFiles').checked = false;
    }
    updateWorkspaceStats();
  });

  document.getElementById('uncheckAllFiles').addEventListener('change', function() {
    if (this.checked) {
      getAllCheckboxes().forEach(function(cb) { cb.checked = false; });
      document.getElementById('checkAllFiles').checked = false;
      document.getElementById('aiSelectFiles').checked = false;
    }
    updateWorkspaceStats();
  });

  document.getElementById('aiSelectFiles').addEventListener('change', function() {
    if (this.checked) {
      getAllCheckboxes().forEach(function(cb) { cb.checked = false; });
      if (S.aiAutoSelectFiles.length > 0) {
        getAllCheckboxes().forEach(function(cb) {
          if (S.aiAutoSelectFiles.indexOf(cb.dataset.path) !== -1) {
            cb.checked = true;
          }
        });
      }
      document.getElementById('checkAllFiles').checked = false;
      document.getElementById('uncheckAllFiles').checked = false;
    }
    updateWorkspaceStats();
  });
  document.getElementById('configWorkspaceBtn').addEventListener('click', function() {
    showToast('工作目录文件树根目录：' + (S.fileTreeRoot || '（默认工作目录）') + '。可在左侧设置 →“配置”页修改。', 6000);
  });
  // 2026-12-23：只刷新本区域文件树（重新读取“配置”页指定的路径），不影响节点选择与其他区域。
  var refreshBtn = document.getElementById('refreshWorkspaceBtn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      var tree = document.getElementById('workspaceFileTree');
      if (tree) tree.textContent = '加载中...';
      loadFileTree();
      showToast('正在刷新工作目录文件树…', 2000);
    });
  }

  // 工作目录导出按钮
  document.getElementById('exportWorkspaceBtn').addEventListener('click', exportWorkspaceIntegration);
}
