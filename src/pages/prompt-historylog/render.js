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
// 2026-12-28 第 13 批（3.6）：列表项以 path 为键（a/、llm/ 子目录带前缀）；显示来源徽标；
//   “交付”只对根目录 Deck 规则栈归档 .md（同名 .json 存在）。
export var SOURCE_LABELS = { builder: 'Builder', prompt: 'Prompt 包', deck: 'Deck 规则栈', a: '生成 a', llm: '调用记录' };
export function sourceLabel(s) { return SOURCE_LABELS[s] || ''; }
function itemKey(f) { return f.path || f.name; }
export function renderFileList(files, state, onSelect, onExport, onDeliver) {
  var body = document.getElementById('fileListBody');
  if (files.length === 0) {
    body.innerHTML = '<div class="hl-placeholder">' + (state && state.source ? '该来源暂无记录' : '暂无历史记录') + '</div>';
    return;
  }
  var html = '';
  files.forEach(function(f) {
    var key = itemKey(f);
    var isSelected = state.selectedFile === key ? ' selected' : '';
    var isNew = state.newFiles && state.newFiles.has(key) ? ' is-new' : '';
    var src = f.source ? '<span class="hl-src hl-src-' + escapeAttr(f.source) + '" title="' + escapeAttr(sourceLabel(f.source)) + '">' + escapeHtml(sourceLabel(f.source)) + '</span>' : '';
    // D9-A：只有根目录 Deck 归档 .md 可交付（自动读取同名 .json 重新渲染）。
    var deliver = (f.source === 'deck' && !f.sub && /\.md$/i.test(f.name)) ? '<button class="hl-deliver-btn" data-file="' + escapeAttr(key) + '" title="生成交付包 exports/（由归档 JSON 重新渲染 Deck.md）">交付</button>' : '';
    html += '<div class="hl-file-item' + isSelected + isNew + '" data-file="' + escapeAttr(key) + '" title="' + escapeAttr(key) + '">' +
            '<div class="hl-file-main">' +
            '<span class="hl-file-name" title="' + escapeAttr(f.name) + '">' + escapeHtml(f.name) +
            (isNew ? '<span class="hl-file-new">新</span>' : '') + '</span>' +
            src +
            '<span class="hl-file-time">' + formatTime(f.time) + '</span>' +
            '</div>' +
            deliver +
            '<button class="hl-export-btn" data-file="' + escapeAttr(key) + '" title="导出History Log文件">' +
            '<img src="./assets/icon-table-export.png" alt="导出">' +
            '</button>' +
            '</div>';
  });
  body.innerHTML = html;
  body.querySelectorAll('.hl-file-item').forEach(function(item) {
    item.addEventListener('click', function(e) {
      if (e.target.closest('.hl-export-btn') || e.target.closest('.hl-deliver-btn')) return;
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
  body.querySelectorAll('.hl-deliver-btn').forEach(function(btn) {
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (typeof onDeliver === 'function') onDeliver(this.getAttribute('data-file'));
    });
  });
}

// ========== 渲染分页 ==========
// Q7.2：翻页条常驻：第 x 页 ｜ 共 y 页 ｜ 上一页 ｜ 下一页 ｜ 回到首页 ｜ 回到尾页（已在首/尾页的按钮禁用）
// 2026-12-18：按用户反馈新增“回到首页”“回到尾页”，显示在上一页/下一页之后。
export function renderPagination(page, totalPages, onPageClick) {
  var el = document.getElementById('pagination');
  if (!el) return;
  if (!totalPages || totalPages < 1) totalPages = 1;
  var prevCls = page > 1 ? '' : ' disabled';
  var nextCls = page < totalPages ? '' : ' disabled';
  var firstCls = page > 1 ? '' : ' disabled';
  var lastCls = page < totalPages ? '' : ' disabled';
  el.innerHTML =
    '<span class="hl-page-info">第 ' + page + ' 页</span>' +
    '<span class="hl-page-sep">｜</span>' +
    '<span class="hl-page-info">共 ' + totalPages + ' 页</span>' +
    '<span class="hl-page-sep">｜</span>' +
    '<span class="hl-page-num' + prevCls + '" data-page="' + (page - 1) + '">上一页</span>' +
    '<span class="hl-page-sep">｜</span>' +
    '<span class="hl-page-num' + nextCls + '" data-page="' + (page + 1) + '">下一页</span>' +
    '<span class="hl-page-sep">｜</span>' +
    '<span class="hl-page-num hl-page-edge' + firstCls + '" data-page="1" title="回到首页">回到首页</span>' +
    '<span class="hl-page-sep">｜</span>' +
    '<span class="hl-page-num hl-page-edge' + lastCls + '" data-page="' + totalPages + '" title="回到尾页">回到尾页</span>';
  el.querySelectorAll('.hl-page-num').forEach(function(p) {
    if (p.classList.contains('disabled')) return;
    p.addEventListener('click', function() {
      onPageClick(this.getAttribute('data-page'));
    });
  });
}

function escapeAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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
    document.getElementById('hlTocRail').style.display = tocData.headings.length > 0 ? 'flex' : 'none';
  } else {
    document.getElementById('previewMain').innerHTML = '<pre class="hl-preview-content">' + escapeHtml(content) + '</pre>';
    document.getElementById('hlTocContent').innerHTML = '';
    document.getElementById('hlTocWrapper').style.display = 'none';
    document.getElementById('hlTocRail').style.display = 'none';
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
