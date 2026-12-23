// 2026-12-24：共享 Markdown 预览模块（框架页使用）。
// 结构与交互与工具栏“Markdown预览”一致：vcsop 元数据折叠块、目录（折叠/展开按钮、点击跳转）、
// 预览区可调宽（20%~80%）、块起始行号、链接加固。工具栏预览（src/pages/main/md.js）后续迁移到本模块。
import { escapeHtml, hardenLinks, renderMarkdown } from './utils.js';
import { attachPreviewLineNumbers } from './lineNumbers.js';

function preprocessMetadataBlocks(mdText) {
  const lines = String(mdText).split('\n'), out = [];
  let i = 0;
  while (i < lines.length) {
    const m = lines[i].match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    let end = i + 1;
    if (!m || (m[1][0] === '`' && m[2].indexOf('`') !== -1)) { out.push(lines[i++]); continue; }
    const close = new RegExp('^ {0,3}' + (m[1][0] === '`' ? '`' : '~') + '{' + m[1].length + ',}[ \\t]*$');
    while (end < lines.length && !close.test(lines[end])) end++;
    const fenced = lines.slice(i, end < lines.length ? end + 1 : end);
    const content = lines.slice(i + 1, end).join('\n');
    let valid = m[2].trim() === 'vcsop';
    if (valid) { try { valid = JSON.parse(content).schema === 2; } catch (e) { valid = false; } }
    if (valid) {
      const escaped = content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      out.push('<div class="metadata-collapsible" data-metadata="' + encodeURIComponent(escaped) + '"></div>');
    } else out.push(fenced.join('\n'));
    i = end < lines.length ? end + 1 : end;
  }
  return out.join('\n');
}

function renderMetadataCollapsibles(container) {
  container.querySelectorAll('.metadata-collapsible').forEach(placeholder => {
    const metadataContent = decodeURIComponent(placeholder.getAttribute('data-metadata') || '');
    if (!metadataContent) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'metadata-wrapper';
    const header = document.createElement('div');
    header.className = 'metadata-header';
    header.innerHTML = '<img src="assets/icon-annotation-down.png" class="metadata-icon metadata-icon-expand" style="width:14px;height:14px;cursor:pointer;" data-tooltip="展开"><span class="metadata-label">Node Metadata Info</span>';
    const content = document.createElement('div');
    content.className = 'metadata-content';
    content.style.display = 'none';
    content.innerHTML = '<pre class="metadata-pre"><code>' + metadataContent + '</code></pre>';
    wrapper.appendChild(header);
    wrapper.appendChild(content);
    header.addEventListener('click', () => {
      const expanded = content.style.display !== 'none';
      content.style.display = expanded ? 'none' : 'block';
      const icon = header.querySelector('.metadata-icon');
      icon.src = 'assets/icon-annotation-' + (expanded ? 'down' : 'up') + '.png';
      icon.setAttribute('data-tooltip', expanded ? '展开' : '折叠');
    });
    placeholder.replaceWith(wrapper);
  });
}

function fenceCloseTest(line, fence) {
  const m = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
  return !!m && m[1].charAt(0) === fence.char && m[1].length >= fence.len;
}
function fenceOpenTest(line) {
  const m = line.match(/^ {0,3}(`{3,}|~{3,})([^\n]*)$/);
  if (!m || (m[1].charAt(0) === '`' && m[2].indexOf('`') !== -1)) return null;
  return { char: m[1].charAt(0), len: m[1].length };
}
// 目录：跳过代码围栏中的 #；id 与渲染后 h1..h6 的顺序一致（toc-h-N）
export function collectHeadings(mdText) {
  const lines = String(mdText || '').split('\n'), out = [];
  let fence = null;
  for (const line of lines) {
    if (fence) { if (fenceCloseTest(line, fence)) fence = null; continue; }
    const fo = fenceOpenTest(line);
    if (fo) { fence = fo; continue; }
    const m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (m) out.push({ level: m[1].length, text: m[2].replace(/[*_`~]/g, '').trim(), id: 'toc-h-' + out.length });
  }
  return out;
}
export function tocHtml(headings) {
  if (!headings.length) return '<div style="color:#888;">暂无标题</div>';
  let html = '<ul>';
  headings.forEach((h, idx) => {
    html += '<li style="padding-left:' + ((h.level - 1) * 16) + 'px;"><a href="#" data-toc-idx="' + idx + '">' + escapeHtml(h.text) + '</a></li>';
  });
  return html + '</ul>';
}

// 把 Markdown 渲染进 contentEl，并生成目录到 tocEl；返回标题数组。
export function renderMarkdownPreview(contentEl, tocEl, mdText) {
  const text = String(mdText == null ? '' : mdText);
  if (!contentEl) return [];
  if (typeof marked === 'undefined') { contentEl.textContent = text; return []; }
  contentEl.innerHTML = renderMarkdown(preprocessMetadataBlocks(text));
  renderMetadataCollapsibles(contentEl);
  hardenLinks(contentEl);
  attachPreviewLineNumbers(contentEl, text);
  contentEl.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((h, idx) => { h.id = 'toc-h-' + idx; });
  const headings = collectHeadings(text);
  if (tocEl) tocEl.innerHTML = tocHtml(headings);
  return headings;
}

export function toggleToc(btn, wrapper) {
  if (!btn || !wrapper) return;
  const collapsed = btn.getAttribute('data-collapsed') === 'true';
  const unfoldIcon = btn.querySelector('.toc-unfold-icon');
  const foldIcon = btn.querySelector('.toc-fold-icon');
  wrapper.classList.toggle('collapsed', !collapsed);
  btn.setAttribute('data-collapsed', collapsed ? 'false' : 'true');
  btn.setAttribute('title', collapsed ? '折叠目录' : '展开目录');
  if (unfoldIcon) unfoldIcon.style.display = collapsed ? 'none' : 'block';
  if (foldIcon) foldIcon.style.display = collapsed ? 'block' : 'none';
}

// 装配一个 Markdown 预览面板（与工具栏 Markdown预览 同一套 DOM 与交互）。
// opts: { title, panel, content, toc, toggleBtn, tocWrapper, resizeHandle, downloadBtn, getFileName }
export function createMdPreviewPanel(opts) {
  let headings = [];
  if (opts.toggleBtn && opts.tocWrapper) {
    opts.toggleBtn.addEventListener('click', () => toggleToc(opts.toggleBtn, opts.tocWrapper));
  }
  if (opts.toc) {
    opts.toc.addEventListener('click', e => {
      const a = e.target.closest('a[data-toc-idx]');
      if (!a) return;
      e.preventDefault();
      const h = headings[parseInt(a.getAttribute('data-toc-idx'), 10)];
      if (!h) return;
      const el = document.getElementById(h.id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  // 调宽：拖动分割线，内容 20%~80%
  if (opts.resizeHandle && opts.panel) {
    let resizing = false;
    opts.resizeHandle.addEventListener('mousedown', e => { resizing = true; e.preventDefault(); });
    document.addEventListener('mousemove', e => {
      if (!resizing) return;
      const rect = opts.panel.getBoundingClientRect();
      const ratio = Math.max(0.2, Math.min(0.8, (e.clientX - rect.left) / rect.width));
      if (opts.content) opts.content.style.flex = String(ratio * 10);
      if (opts.tocWrapper) opts.tocWrapper.style.flex = String((1 - ratio) * 10);
    });
    document.addEventListener('mouseup', () => { resizing = false; });
  }
  if (opts.downloadBtn) {
    opts.downloadBtn.addEventListener('click', () => {
      const md = opts.getMarkdown ? opts.getMarkdown() : '';
      if (!md) return;
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (opts.getFileName && opts.getFileName()) || 'preview.md';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  }
  return {
    setTitle(t) { if (opts.title) opts.title.textContent = t; },
    render(mdText) { headings = renderMarkdownPreview(opts.content, opts.toc, mdText); return headings; },
    clear() { if (opts.content) opts.content.innerHTML = ''; if (opts.toc) opts.toc.innerHTML = ''; headings = []; },
    headings() { return headings; }
  };
}
