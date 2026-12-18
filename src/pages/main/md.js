// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { VCSOPParser } from '../../core/format.js';
import { clientLog } from '../../core/logger.js';
import { escapeHtml, hardenLinks, renderMarkdown } from '../../core/utils.js';
import { attachPreviewLineNumbers } from '../../core/lineNumbers.js';
import { formatFileSize, hideFilePicker, uploadFile } from './files.js';
import { tempMdKey } from './storage.js';
import { generateMetadata } from './tree.js';
import { S } from './state.js';

function parseMD(text, existingTree) {
    var existingMap = {};
    if (existingTree) {
      (function traverse(n) {
        if (n.uuid) existingMap[n.uuid] = n;
        (n.children || []).forEach(traverse);
      })(existingTree);
    }
    var parsed, nextSeq = 1;
    try { parsed = VCSOPParser.parseDocument(text); }
    catch (e) {
      parsed = { root: VCSOPParser.normalizeNodeV2({ title: '格式错误', body: '', parseError: [e.message], raw: text }).node, warnings: [e.message] };
      clientLog('warn', '解析失败：' + e.message, { file: S.currentFileName || '' });
    }
    var warnings = parsed.warnings.slice();
    function assemble(node) {
      var normalized = VCSOPParser.normalizeNodeV2(node).node;
      var old = existingMap[normalized.uuid];
      normalized.seq = nextSeq++;
      normalized.collapsed = false;
      normalized._manualPos = false;
      normalized._x = 0;
      normalized._y = 0;
      if (old && old.uuid === normalized.uuid) {
        ['seq', 'collapsed', '_manualPos', '_x', '_y', '_customWidth', '_truncText'].forEach(function(k) {
          if (Object.prototype.hasOwnProperty.call(old, k)) normalized[k] = old[k];
        });
      }
      normalized.request = normalized.description = normalized.body;
      normalized.journal = normalized.journal || [];
      normalized.children = (node.children || []).map(assemble);
      generateMetadata(normalized);
      if (normalized.parseError && normalized.parseError.length) {
        console.error('VCSOP v2 format error:', normalized.parseError.join('；'));
      }
      return normalized;
    }
    var root = assemble(parsed.root);
    root._parseWarnings = warnings;
    root.parseWarnings = warnings.slice();
    if (warnings.length) console.warn('VCSOP v2 warnings:', warnings);
    return root;
  }

function refreshMdEditorFromCanvas() {
    if (!S.mdPanelOpen || S.mdSyncFromTextarea) return;
    S.mdTextarea.value = previewMD();
    S.mdTextareaDirty = false;
    updateMdPreview();
  }

function syncMdPanelFromCanvas() {
    if (!S.mdPanelOpen) return;
    var mdText = previewMD();
    S.mdTextarea.value = mdText;
    S.mdTextareaDirty = false;
    updateMdPreview();
    // Also store as temp save for md panel
    var key = tempMdKey(S.currentFileName);
    localStorage.setItem(key, JSON.stringify({ text: mdText, time: Date.now() }));
  }

function exportMD() {
    if (!S.data) return '';
    var errors = collectFormatErrors(S.data);
    if (errors.length) throw new Error(errors.join('；'));
    return VCSOPParser.serializeDocument(S.data);
  }

function collectFormatErrors(node) {
    var errors = [];
    (function walk(n) {
      if (!n) { errors.push('缺少节点'); return; }
      if (Array.isArray(n.parseError)) errors.push.apply(errors, n.parseError);
      (n.children || []).forEach(walk);
    })(node);
    if (node) {
      var check = VCSOPParser.validateNodeV2(node, { allowMissingId: true });
      if (!check.ok) errors.push.apply(errors, check.errors);
    }
    return errors.filter(function(v, i, a) { return a.indexOf(v) === i; });
  }

function previewMD() {
    try { return exportMD(); }
    catch (e) {
      if (S.data && typeof S.data.raw === 'string') return S.data.raw;
      return '# 格式错误（禁止保存）\n\n' + e.message;
    }
  }

S.togglePanelBtn.addEventListener('click', function() {
    if (S.infoPanel.classList.contains('collapsed')) {
      S.infoPanel.classList.remove('collapsed');
      S.togglePanelBtn.dataset.tooltip = '关信息栏';
      S.togglePanelBtn.querySelector('img').src = 'assets/icon-fold.png';
      S.togglePanelBtn.querySelector('img').alt = '关信息栏';
      if (S.promptPanel) S.promptPanel.classList.remove('fullwidth');
    } else {
      S.infoPanel.classList.add('collapsed');
      S.togglePanelBtn.dataset.tooltip = '开信息栏';
      S.togglePanelBtn.querySelector('img').src = 'assets/icon_unfold.png';
      S.togglePanelBtn.querySelector('img').alt = '开信息栏';
      if (S.promptPanel) S.promptPanel.classList.add('fullwidth');
    }
  });

function preprocessMetadataBlocks(mdText) {
    var lines = String(mdText).split('\n'), out = [], i = 0;
    while (i < lines.length) {
      var m = lines[i].match(/^ {0,3}(`{3,}|~{3,})(.*)$/), end = i + 1;
      if (!m || (m[1][0] === '`' && m[2].indexOf('`') !== -1)) { out.push(lines[i++]); continue; }
      var close = new RegExp('^ {0,3}' + (m[1][0] === '`' ? '`' : '~') + '{' + m[1].length + ',}[ \\t]*$');
      while (end < lines.length && !close.test(lines[end])) end++;
      var fenced = lines.slice(i, end < lines.length ? end + 1 : end);
      var content = lines.slice(i + 1, end).join('\n');
      var valid = m[2].trim() === 'vcsop';
      if (valid) {
        try { valid = JSON.parse(content).schema === 2; } catch (e) { valid = false; }
      }
      if (valid) {
        var escapedContent = content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        out.push('<div class="metadata-collapsible" data-metadata="' + encodeURIComponent(escapedContent) + '"></div>');
      } else { out.push(fenced.join('\n')); }
      i = end < lines.length ? end + 1 : end;
    }
    return out.join('\n');
  }

function renderMetadataCollapsibles(container) {
    var placeholders = container.querySelectorAll('.metadata-collapsible');
    placeholders.forEach(function(placeholder) {
      var metadataContent = decodeURIComponent(placeholder.getAttribute('data-metadata') || '');
      if (!metadataContent) return;
      
      // 创建折叠结构
      var wrapper = document.createElement('div');
      wrapper.className = 'metadata-wrapper';
      
      var header = document.createElement('div');
      header.className = 'metadata-header';
      header.innerHTML = '<img src="assets/icon-annotation-down.png" class="metadata-icon metadata-icon-expand" style="width:14px;height:14px;cursor:pointer;" data-tooltip="展开"><span class="metadata-label">Node Metadata Info</span>';
      
      var content = document.createElement('div');
      content.className = 'metadata-content';
      content.style.display = 'none';
      content.innerHTML = '<pre class="metadata-pre"><code>' + metadataContent + '</code></pre>';
      
      wrapper.appendChild(header);
      wrapper.appendChild(content);
      
      // 展开/折叠事件
      header.addEventListener('click', function() {
        var isExpanded = content.style.display !== 'none';
        if (isExpanded) {
          content.style.display = 'none';
          header.querySelector('.metadata-icon').src = 'assets/icon-annotation-down.png';
          header.querySelector('.metadata-icon').setAttribute('data-tooltip', '展开');
        } else {
          content.style.display = 'block';
          header.querySelector('.metadata-icon').src = 'assets/icon-annotation-up.png';
          header.querySelector('.metadata-icon').setAttribute('data-tooltip', '折叠');
        }
      });
      
      placeholder.replaceWith(wrapper);
    });
  }

function fenceCloseTest(line, fence) {
  var m = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
  return !!m && m[1].charAt(0) === fence.char && m[1].length >= fence.len;
}
function fenceOpenTest(line) {
  var m = line.match(/^ {0,3}(`{3,}|~{3,})([^\n]*)$/);
  if (!m || (m[1].charAt(0) === '`' && m[2].indexOf('`') !== -1)) return null;
  return { char: m[1].charAt(0), len: m[1].length };
}
// body 内标题整体下移 offset 级（节点层级），最多 6 级；代码围栏内的 # 不动
function shiftBodyHeadings(body, offset) {
  var lines = String(body || '').split('\n'), out = [], fence = null;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (fence) { out.push(line); if (fenceCloseTest(line, fence)) fence = null; continue; }
    var fo = fenceOpenTest(line);
    if (fo) { fence = fo; out.push(line); continue; }
    var m = line.match(/^(#{1,6})([ \t]+.*)$/);
    if (m) out.push(new Array(Math.min(6, m[1].length + offset) + 1).join('#') + m[2]);
    else out.push(line);
  }
  return out.join('\n');
}
// 预览文本：每个节点 = 标题 + 可折叠 vcsop JSON 块 + body（标题已偏移）
function buildPreviewMarkdown() {
  if (!S.data) return '';
  if (S.data.parseError && S.data.parseError.length && typeof S.data.raw === 'string') return S.data.raw;
  var parts = [];
  function walk(node, depth) {
    var level = Math.min(6, depth + 1);
    var title = String(node.title || '').replace(/[\r\n]+/g, ' ').trim() || '(无标题)';
    parts.push(new Array(level + 1).join('#') + ' ' + title);
    var meta = '';
    try { meta = VCSOPParser.serializeNodeV2(node).trim(); } catch (e) { meta = node.nodeInfo || ''; }
    if (meta) parts.push('```vcsop\n' + meta + '\n```');
    var body = String(node.body || '');
    if (body.trim()) parts.push(shiftBodyHeadings(body, level));
    (node.children || []).forEach(function(c) { walk(c, depth + 1); });
  }
  try { walk(S.data, 0); } catch (e) { return (typeof S.data.raw === 'string') ? S.data.raw : ''; }
  return parts.join('\n\n') + '\n';
}
// 目录：跳过代码围栏（含 vcsop JSON）中的 #；id 与渲染后 h1..h6 的顺序一致
function collectPreviewHeadings(mdText) {
  var lines = String(mdText || '').split('\n'), out = [], fence = null;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (fence) { if (fenceCloseTest(line, fence)) fence = null; continue; }
    var fo = fenceOpenTest(line);
    if (fo) { fence = fo; continue; }
    var m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (m) out.push({ level: m[1].length, text: m[2].replace(/[*_`~]/g, '').trim(), id: 'toc-h-' + out.length });
  }
  return out;
}
function tocHtml(headings) {
  if (!headings.length) return '<div style="color:#888;">暂无标题</div>';
  var html = '<ul>';
  headings.forEach(function(h, idx) {
    html += '<li style="padding-left:' + ((h.level - 1) * 16) + 'px;"><a href="#" data-toc-idx="' + idx + '">' + escapeHtml(h.text) + '</a></li>';
  });
  return html + '</ul>';
}
function updateMdPreview() {
  var mdText = buildPreviewMarkdown();
  S.mdTextarea.value = mdText;
  if (typeof marked !== 'undefined') {
    var processedText = preprocessMetadataBlocks(mdText);
    S.mdContent.innerHTML = renderMarkdown(processedText);
    renderMetadataCollapsibles(S.mdContent);
    hardenLinks(S.mdContent);
    attachPreviewLineNumbers(S.mdContent, mdText);
    var headings = S.mdContent.querySelectorAll('h1, h2, h3, h4, h5, h6');
    headings.forEach(function(h, idx) { h.id = 'toc-h-' + idx; });
    var tocList = collectPreviewHeadings(mdText);
    window.mdTocHeadings = tocList;
    S.mdTocHeadings = tocList;
    var previewToc = document.getElementById('mdTocContent');
    if (previewToc) previewToc.innerHTML = tocHtml(tocList);
  } else {
    S.mdContent.textContent = mdText;
  }
}



document.getElementById('mdTabPreview').addEventListener('click', function() {
    S.mdEditMode = false;
    this.classList.add('active');
        document.getElementById('mdTabLog').classList.remove('active');
    S.mdTextarea.style.display = 'none';
    document.getElementById('mdPreviewContainer').style.display = 'flex';
    document.getElementById('mdTocContentStandalone').style.display = 'none';
    document.getElementById('mdLogContent').style.display = 'none';
    updateMdPreview();
  });

document.addEventListener('mouseover', function(e) {
	    var btn = e.target.closest('.fp-action-btn');
	    if (btn && btn.dataset.tooltip) {
	      var tooltip = document.getElementById('filePickerTooltip');
	      tooltip.textContent = btn.dataset.tooltip;
	      tooltip.classList.add('show');
	      var rect = btn.getBoundingClientRect();
	      tooltip.style.left = rect.left + 'px';
	      tooltip.style.top = (rect.top - 30) + 'px';
	    }
	  });

document.addEventListener('mouseout', function(e) {
	    if (e.target.closest('.fp-action-btn')) {
	      document.getElementById('filePickerTooltip').classList.remove('show');
	    }
	  });

document.getElementById('filePickerOverlay').addEventListener('click', function(e) {
	    if (e.target === this) hideFilePicker();
	  });

document.getElementById('localSelectFileBtn').addEventListener('click', function() {
	    var input = document.createElement('input');
	    input.type = 'file';
	    input.accept = '.md';
	    input.onchange = function(e) {
	      var file = e.target.files[0];
	      if (file) {
	        S.localSelectedFile = file;
	        document.getElementById('localSelectedFile').textContent = file.name + ' (' + formatFileSize(file.size) + ')';
	      }
	    };
	    input.click();
	  });

document.getElementById('localUploadBtn').addEventListener('click', function() { uploadFile(); });

S.mdResizeHandle.addEventListener('mousedown', function(e) {
    S.isMdResizing = true;
    e.preventDefault();
    e.stopPropagation();
  });

if (S.mdPreviewResizeHandle) {
    S.mdPreviewResizeHandle.addEventListener('mousedown', function(e) {
      S.isPreviewResizing = true;
      e.preventDefault();
      e.stopPropagation();
    });
  }

document.addEventListener('mousemove', function(e) {
    if (S.isPreviewResizing) {
      var container = document.getElementById('mdPreviewContainer');
      if (!container) return;
      var rect = container.getBoundingClientRect();
      var totalWidth = rect.width;
      var handleX = e.clientX - rect.left;
      var contentRatio = handleX / totalWidth;
      // 限制在20%-80%之间
      contentRatio = Math.max(0.2, Math.min(0.8, contentRatio));
      S.previewContentRatio = contentRatio * 10;
      S.previewTocRatio = 10 - S.previewContentRatio;
      S.previewContent.style.flex = S.previewContentRatio;
      S.previewToc.style.flex = S.previewTocRatio;
      return;
    }
    if (!S.isMdResizing) return;
    var toolbar = document.getElementById('leftToolbar');
    var newWidth = e.clientX - toolbar.offsetWidth;
    var minW = 200;
    var maxW = window.innerWidth * 0.8;
    newWidth = Math.max(minW, Math.min(maxW, newWidth));
    S.mdPanel.style.transition = 'none';
    S.mdPanel.style.width = newWidth + 'px';
  });

document.addEventListener('mouseup', function(e) {
    if (S.isPreviewResizing) {
      S.isPreviewResizing = false;
    }
    if (S.isMdResizing) {
      S.isMdResizing = false;
      S.mdPanel.style.transition = '';
    }
  });

export { collectFormatErrors, exportMD, parseMD, preprocessMetadataBlocks, previewMD, refreshMdEditorFromCanvas, renderMetadataCollapsibles, syncMdPanelFromCanvas, updateMdPreview, };
