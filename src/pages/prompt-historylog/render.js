// 页面渲染：保留原 marked.parse、目录标记和分页输出，不使用主页面扩展。
import { hardenLinks } from '../../core/utils.js';

// ========== 格式化时间 ==========
function formatTime(ts) {
  var d = new Date(ts);
  var yyyy = d.getFullYear();
  var mm = String(d.getMonth() + 1).padStart(2, '0');
  var dd = String(d.getDate()).padStart(2, '0');
  var hh = String(d.getHours()).padStart(2, '0');
  var mi = String(d.getMinutes()).padStart(2, '0');
  var ss = String(d.getSeconds()).padStart(2, '0');
  return yyyy + '-' + mm + '-' + dd + ' ' + hh + ':' + mi + ':' + ss;
}

// ========== 渲染文件列表 ==========
export function renderFileList(files, state, onSelect, onExport) {
  var body = document.getElementById('fileListBody');
  if (files.length === 0) {
    body.innerHTML = '<div class="hl-placeholder">暂无历史记录</div>';
    return;
  }
  var html = '';
  files.forEach(function(f) {
    var isSelected = state.selectedFile === f.name ? ' selected' : '';
    html += '<div class="hl-file-item' + isSelected + '" data-file="' + f.name + '">' +
            '<div class="hl-file-main">' +
            '<span class="hl-file-name">' + f.name + '</span>' +
            '<span class="hl-file-time">' + formatTime(f.time) + '</span>' +
            '</div>' +
            '<button class="hl-export-btn" data-file="' + f.name + '" title="导出History Log文件">' +
            '<img src="./assets/icon-table-export.png" alt="导出">' +
            '</button>' +
            '</div>';
  });
  body.innerHTML = html;
  body.querySelectorAll('.hl-file-item').forEach(function(item) {
    item.addEventListener('click', function(e) {
      if (e.target.closest('.hl-export-btn')) return;
      var file = this.getAttribute('data-file');
      state.selectedFile = file;
      body.querySelectorAll('.hl-file-item').forEach(function(el) { el.classList.remove('selected'); });
      this.classList.add('selected');
      onSelect(file);
    });
  });
  body.querySelectorAll('.hl-export-btn').forEach(function(btn) {
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      var file = this.getAttribute('data-file');
      onExport(file);
    });
    btn.addEventListener('mouseenter', function() {
      showToast(this.getAttribute('title') || '导出History Log文件', 2000);
    });
  });
}

// ========== 渲染分页 ==========
export function renderPagination(totalPages, page, onPageClick) {
  var el = document.getElementById('pagination');
  if (totalPages <= 1) { el.innerHTML = ''; return; }
  var html = '';
  // Prev
  if (page > 1) {
    html += '<span class="hl-page-num" data-page="' + (page - 1) + '">上一页</span>';
  }
  // Page numbers (show max 10)
  var startPage = Math.max(1, page - 4);
  var endPage = Math.min(totalPages, startPage + 9);
  if (endPage - startPage < 9) { startPage = Math.max(1, endPage - 9); }
  for (var i = startPage; i <= endPage; i++) {
    html += '<span class="hl-page-num ' + (i === page ? 'active' : '') + '" data-page="' + i + '">' + i + '</span>';
  }
  // Next
  if (page < totalPages) {
    html += '<span class="hl-page-num" data-page="' + (page + 1) + '">下一页</span>';
  }
  el.innerHTML = html;
  el.querySelectorAll('.hl-page-num').forEach(function(p) {
    p.addEventListener('click', function() {
      onPageClick(this.getAttribute('data-page'));
    });
  });
}

export function renderFileName(fileName) {
  document.getElementById('previewFileName').textContent = fileName;
}

// ========== 加载文件内容 ==========
export function renderFileContent(content, fileName, setTocHeadings) {
  var isMd = fileName.toLowerCase().endsWith('.md');
  if (isMd && typeof marked !== 'undefined') {
    var tocData = generateTocData(content);
    // 先更新标题状态，与原有 marked.parse 失败时的行为一致。
    setTocHeadings(tocData.headings);
    var htmlWithAnchors = addHeadingAnchors(content, tocData.headings);
    var html = marked.parse(htmlWithAnchors);
    document.getElementById('previewMain').innerHTML = '<div class="hl-md-content">' + html + '</div>';
    hardenLinks(document.getElementById('previewMain'));
    document.getElementById('hlTocContent').innerHTML = tocData.html;
    document.getElementById('hlTocWrapper').style.display = tocData.headings.length > 0 ? 'flex' : 'none';
    document.getElementById('hlTocToggleBtn').style.display = tocData.headings.length > 0 ? 'flex' : 'none';
  } else {
    document.getElementById('previewMain').innerHTML = '<pre class="hl-preview-content">' + escapeHtml(content) + '</pre>';
    document.getElementById('hlTocContent').innerHTML = '';
    document.getElementById('hlTocWrapper').style.display = 'none';
    document.getElementById('hlTocToggleBtn').style.display = 'none';
  }
}

// Generate TOC data and HTML
// 标题范围、锚点 id、去除 HTML 标记的规则与共享 generateToc 不同。
function generateTocData(mdText) {
  var lines = mdText.split('\n');
  var headings = [];
  var tocHtml = '<div class="hl-toc-title">目录</div><ul class="hl-toc-list">';
  var hasHeadings = false;
  lines.forEach(function(line, idx) {
    var match = line.match(/^(#{1,3})\s+(.+)$/);
    if (match) {
      hasHeadings = true;
      var level = match[1].length;
      var text = match[2].replace(/<[^>]+>/g, '').trim();
      var anchor = 'toc-hl-' + headings.length;
      headings.push({ level: level, text: text, id: anchor, lineIdx: idx });
      var indent = (level - 1) * 16;
      tocHtml += '<li class="hl-toc-item" style="padding-left:' + indent + 'px;"><a href="#" data-toc-idx="' + (headings.length - 1) + '">' + text + '</a></li>';
    }
  });
  tocHtml += '</ul>';
  return { headings: headings, html: hasHeadings ? tocHtml : '' };
}

// Add heading anchors to markdown text before parsing
function addHeadingAnchors(mdText, headings) {
  var lines = mdText.split('\n');
  headings.forEach(function(h) {
    if (lines[h.lineIdx]) {
      lines[h.lineIdx] = lines[h.lineIdx] + ' <a id="' + h.id + '"></a>';
    }
  });
  return lines.join('\n');
}

// TOC click handler
export function handleTocClick(e, headings) {
  var target = e.target;
  if (target.tagName === 'A' && target.hasAttribute('data-toc-idx')) {
    e.preventDefault();
    var idx = parseInt(target.getAttribute('data-toc-idx'), 10);
    var heading = headings[idx];
    if (heading) {
      var el = document.getElementById(heading.id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }
}

// TOC toggle
export function toggleHlToc() {
  var hlTocToggleBtn = document.getElementById('hlTocToggleBtn');
  var hlTocWrapper = document.getElementById('hlTocWrapper');
  if (!hlTocToggleBtn || !hlTocWrapper) return;
  var isCollapsed = hlTocToggleBtn.getAttribute('data-collapsed') === 'true';
  var foldIcon = hlTocToggleBtn.querySelector('.toc-fold-icon');
  var unfoldIcon = hlTocToggleBtn.querySelector('.toc-unfold-icon');
  if (isCollapsed) {
    hlTocWrapper.classList.remove('collapsed');
    hlTocWrapper.style.display = 'flex';
    hlTocToggleBtn.setAttribute('data-collapsed', 'false');
    hlTocToggleBtn.setAttribute('title', '折叠目录');
    if (foldIcon) foldIcon.style.display = 'block';
    if (unfoldIcon) unfoldIcon.style.display = 'none';
  } else {
    hlTocWrapper.classList.add('collapsed');
    hlTocWrapper.style.display = 'none';
    hlTocToggleBtn.setAttribute('data-collapsed', 'true');
    hlTocToggleBtn.setAttribute('title', '展开目录');
    if (foldIcon) foldIcon.style.display = 'none';
    if (unfoldIcon) unfoldIcon.style.display = 'block';
  }
}

// 使用 DOM 文本节点序列化，保留原页面对非 ASCII 空白等的转义结果。
function escapeHtml(text) {
  var div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// 此页面使用 .hl-toast；共享 Toast 需要 #globalToast，不能替换。
export function showToast(msg, duration) {
  var existing = document.querySelector('.hl-toast');
  if (existing) existing.remove();
  var toast = document.createElement('div');
  toast.className = 'hl-toast';
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(function() {
    toast.classList.add('show');
  }, 10);
  setTimeout(function() {
    toast.classList.remove('show');
    setTimeout(function() { toast.remove(); }, 300);
  }, duration || 2000);
}
