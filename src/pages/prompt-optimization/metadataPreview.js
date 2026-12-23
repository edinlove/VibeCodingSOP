// 2026-12-23：元数据整合右侧“节点预览（只读）”——标题 + 正文合并为一个 Markdown 预览。
// 参考主页面“Markdown预览”（src/pages/main/md.js updateMdPreview）：marked 渲染 + 目录（TOC）+ 折叠/展开。
// 只读：链接新窗口打开，禁止脚本/事件属性；不修改任何节点数据。
import { S } from './state.js';
import { escapeHtml } from './utils.js';
import { findNodeInTree } from './metadata.js';

let currentId = null;
// 15:34 用户修正：目录位于预览内容右侧，默认折叠（点预览标题栏的目录按钮展开）。
let tocOpen = false;
const $ = id => document.getElementById(id);

function sanitize(root) {
  root.querySelectorAll('script, style, iframe, object, embed, form, link, meta').forEach(n => n.remove());
  root.querySelectorAll('*').forEach(el => {
    Array.from(el.attributes).forEach(attr => {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) el.removeAttribute(attr.name);
      if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(attr.value)) el.removeAttribute(attr.name);
    });
  });
  root.querySelectorAll('a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
  return root;
}

function collectToc(headings) {
  return headings.map((h, i) => ({ level: Number(h.tagName.slice(1)), text: h.textContent.trim(), id: h.id }));
}

function renderToc(list) {
  const box = $('metaPreviewToc');
  if (!box) return;
  if (!tocOpen) { box.innerHTML = ''; box.hidden = true; return; }
  box.hidden = false;
  if (!list.length) { box.innerHTML = '<div class="opt-placeholder">暂无标题</div>'; return; }
  box.innerHTML = '<div class="meta-toc-caption">目录</div><ul>' + list.map(h =>
    '<li style="padding-left:' + ((Math.max(1, h.level) - 1) * 12) + 'px"><a href="#" data-toc-id="' + h.id + '">' + escapeHtml(h.text) + '</a></li>').join('') + '</ul>';
  box.querySelectorAll('a[data-toc-id]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    const t = document.getElementById(a.dataset.tocId);
    if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }));
}

// 点击标题折叠/展开其下的内容，直到下一个同级或更高级标题（与常见 Markdown 预览一致）。
function bindHeadingFold(container) {
  container.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(h => {
    h.classList.add('meta-md-heading');
    h.title = '点击折叠/展开该段';
    h.addEventListener('click', () => foldHeading(h, !h.classList.contains('collapsed')));
  });
}
function foldHeading(h, collapse) {
  h.classList.toggle('collapsed', collapse);
  const level = Number(h.tagName.slice(1));
  const inner = [];
  for (let n = h.nextElementSibling; n; n = n.nextElementSibling) {
    if (/^H[1-6]$/.test(n.tagName) && Number(n.tagName.slice(1)) <= level) break;
    inner.push(n);
  }
  if (collapse) { inner.forEach(n => { n.hidden = true; }); return; }
  // 展开：先恢复本段全部元素，再按文档顺序重新应用仍折叠的子标题，保留子级原状态。
  inner.forEach(n => { n.hidden = false; });
  inner.forEach(n => { if (n.tagName && /^H[1-6]$/.test(n.tagName) && n.classList.contains('collapsed')) foldHeading(n, true); });
}
function setAllFold(collapse) {
  const box = $('metaPreviewContent');
  if (!box) return;
  box.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(h => {
    if (Number(h.tagName.slice(1)) > 1) return;
    foldHeading(h, collapse);
  });
  const btn = $('metaPreviewFoldAll');
  if (btn) btn.textContent = collapse ? '全部展开' : '全部折叠';
}

function renderMarkdown(text) {
  const box = $('metaPreviewContent');
  if (!box) return;
  if (box.classList) box.classList.remove('is-empty');
  if (typeof globalThis.marked !== 'undefined' && globalThis.marked.parse) {
    box.innerHTML = String(globalThis.marked.parse(text, { gfm: true, breaks: false }));
    sanitize(box);
  } else {
    box.innerHTML = '<pre class="meta-md-plain">' + escapeHtml(text) + '</pre>';
  }
  const headings = Array.from(box.querySelectorAll('h1, h2, h3, h4, h5, h6'));
  headings.forEach((h, i) => { h.id = 'meta-md-h-' + i; });
  renderToc(collectToc(headings));
  bindHeadingFold(box);
  box.scrollTop = 0;
}

// 16:49 用户要求：未选择节点时右侧只读框显示占位文本，避免出现空文本框。
const EMPTY_HINT = '点击左侧“祖宗节点元数据集”或“子孙节点元数据集”中节点旁的“显示”按钮，在此查看该节点的标题与正文（只读预览）';
export function clearNodePreview(message) {
  currentId = null;
  const title = $('metaPreviewTitle'); if (title) title.textContent = '节点预览（只读）';
  const box = $('metaPreviewContent');
  if (box) {
    box.innerHTML = '<div class="opt-placeholder meta-preview-empty">' + escapeHtml(message || EMPTY_HINT) + '</div>';
    if (box.classList) box.classList.add('is-empty');
    box.scrollTop = 0;
  }
  const toc = $('metaPreviewToc'); if (toc) { toc.innerHTML = '<div class="opt-placeholder">' + escapeHtml(message || '点击节点旁的“显示”按钮，在此预览标题与正文') + '</div>'; toc.hidden = !tocOpen; }
  const fold = $('metaPreviewFoldAll'); if (fold) fold.hidden = true;
}

// 同步目录开关的按钮图标/提示与右侧目录列显示状态。
function applyTocState() {
  const panel = $('metaPreview');
  if (panel && panel.classList) panel.classList.toggle('toc-open', tocOpen);
  const tocBtn = $('metaPreviewTocToggle');
  if (tocBtn) {
    tocBtn.title = tocOpen ? '折叠目录' : '展开目录';
    if (tocBtn.setAttribute) tocBtn.setAttribute('aria-expanded', tocOpen ? 'true' : 'false');
    const img = tocBtn.querySelector && tocBtn.querySelector('img');
    if (img) { img.src = tocOpen ? './assets/icon-contentsindex-fold.png' : './assets/icon-contentsindex-unfold.png'; img.alt = tocOpen ? '折叠目录' : '展开目录'; }
  }
  const box = $('metaPreviewContent');
  const list = box ? Array.from(box.querySelectorAll('h1, h2, h3, h4, h5, h6')).map(h => ({ level: Number(h.tagName.slice(1)), text: h.textContent.trim(), id: h.id })) : [];
  renderToc(list);
}

export function showNodePreview(id) {
  const node = S.currentTree ? findNodeInTree(S.currentTree, id) : null;
  if (!node) { clearNodePreview('节点已不在当前数据中'); return 0; }
  currentId = id;
  const title = node.title || '未命名';
  const body = node.request != null ? node.request : (node.body || '');
  const t = $('metaPreviewTitle');
  if (t) { t.textContent = '节点预览：' + title; t.title = title + ' (' + id + ')'; }
  const fold = $('metaPreviewFoldAll'); if (fold) { fold.hidden = false; fold.textContent = '全部折叠'; }
  // 标题与正文合并：标题作为一级标题（进入目录）
  renderMarkdown('# ' + title + (body ? '\n\n' + body : ''));
  return 1;
}

export function bindNodePreviewEvents() {
  document.addEventListener('metaShowNode', e => { if (e.detail && e.detail.id) showNodePreview(e.detail.id); });
  document.addEventListener('metaDataRendered', refreshNodePreviewAfterData);
  const tocBtn = $('metaPreviewTocToggle');
  if (tocBtn) tocBtn.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    tocOpen = !tocOpen;
    applyTocState();
  });
  applyTocState();
  if (!currentId && $('metaPreviewContent')) clearNodePreview();
  const foldAll = $('metaPreviewFoldAll');
  if (foldAll) foldAll.addEventListener('click', () => setAllFold(foldAll.textContent === '全部折叠'));
}

// 同一批节点数据刷新（preserve）后：预览中的节点仍存在则重渲染，否则清空提示。
export function refreshNodePreviewAfterData() {
  if (!currentId) return;
  if (!S.currentTree || !findNodeInTree(S.currentTree, currentId)) clearNodePreview('节点已不在当前选中范围');
  else showNodePreview(currentId);
}
