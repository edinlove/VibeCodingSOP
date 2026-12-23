// 2026-12-24 框架管理页（一期：只读 + Markdown 预览，按 F2 不做框架/骨架编辑）。
// 布局参考 Prompt Library；右侧预览与工具栏“Markdown预览”共用 src/core/mdPreview.js 与同一套 CSS。
// 数据：<数据目录>/vcsop/frameworks/（GET /api/frameworks/*），收藏/停用写入各框架目录 meta.json。
import { escapeHtml } from '../../core/utils.js';
import { createMdPreviewPanel } from '../../core/mdPreview.js';
import { loadFrameworkIndex } from '../../core/frameworks.js';

const $ = id => document.getElementById(id);
const IN_FRAME = window.self !== window.top;
const GROUPS = [
  { id: 'fav', name: '常用' },
  { id: 'general', name: '通用与汇报' },
  { id: 'research', name: '研究' },
  { id: 'custom', name: '自定义' },
  { id: 'other', name: '其他' }
];
const SOURCE_LABEL = { builtin: '内置', 'builtin-modified': '内置·已修改', custom: '自定义', missing: '文件缺失' };

const state = { items: [], selectedId: '', outlines: new Map(), collapsed: new Set(), filtering: false };
let toastTimer = null;
function toast(msg) {
  const el = $('toastMsg');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}
function postToParent(msg) {
  if (!IN_FRAME) return false;
  try { window.parent.postMessage(msg, '*'); return true; } catch (_) { return false; }
}
function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => toast('已复制：' + text), () => fallbackCopy(text));
    return;
  }
  fallbackCopy(text);
}
function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); toast('已复制：' + text); } catch (_) { toast('复制失败，请手动复制：' + text); }
  ta.remove();
}
async function readJson(url, init) {
  const res = await fetch(url, Object.assign({ cache: 'no-store' }, init || {}));
  let data = null;
  try { data = await res.json(); } catch (_) { data = null; }
  if (!res.ok) throw new Error((data && data.error) || ('HTTP ' + res.status));
  return data;
}

// ---------- 数据 ----------
function groupOf(item) {
  if (item.favorite) return 'fav';
  if (item.source === 'custom' || item.source === 'missing') return 'custom';
  const tags = (item.tags || []).join(' ');
  if (/研究|学术|论文|文献|阅读|科研/.test(tags) || /^(academic-research|paper-reading|book-reading)$/.test(item.id)) return 'research';
  if (/通用|汇报|演示|方案/.test(tags) || item.id === 'generic') return 'general';
  return 'other';
}
async function loadAll() {
  $('fwList').innerHTML = '<div class="empty-state">正在加载框架...</div>';
  try {
    const [index, meta] = await Promise.all([loadFrameworkIndex(), readJson('/api/frameworks/meta')]);
    const metaMap = new Map((meta.frameworks || []).map(m => [m.id, m]));
    const items = index.frameworks.map(entry => {
      const m = metaMap.get(entry.id) || {};
      return {
        id: entry.id, name: entry.name || entry.id, kind: entry.kind || 'mindmap', path: entry.path,
        nodeCount: entry.nodeCount, maxDepth: entry.maxDepth, slideBudget: entry.slideBudget,
        defaultTemplate: entry.defaultTemplate || '', tags: Array.isArray(entry.tags) ? entry.tags.slice() : [],
        useCases: Array.isArray(entry.useCases) ? entry.useCases.slice() : [],
        source: m.source || 'custom', disabled: !!m.disabled, favorite: !!m.favorite, seedVersion: m.seedVersion || ''
      };
    });
    const assets = await Promise.all(items.map(it => fetch('/api/frameworks/' + it.path.replace(/^frameworks\//, ''), { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null)).catch(() => null)));
    assets.forEach((f, i) => {
      if (!f) return;
      const it = items[i];
      it.description = f.description || '';
      if (!it.tags.length && Array.isArray(f.tags)) it.tags = f.tags.slice();
      if (!it.useCases.length && Array.isArray(f.useCases)) it.useCases = f.useCases.slice();
      it.narrative = f.narrative || '';
      it.readingMode = f.readingMode || '';
      it.variants = Array.isArray(f.variants) ? f.variants.length : 0;
      if (!it.slideBudget && f.slideBudget) it.slideBudget = f.slideBudget;
    });
    state.items = items;
    state.outlines.clear();
    populateTags();
    render();
  } catch (e) {
    $('fwList').innerHTML = '<div class="empty-state">' + escapeHtml(e.message || String(e)) + '</div>';
    $('fwSummary').textContent = '';
  }
}
function populateTags() {
  const sel = $('fwFilterTag');
  const cur = sel.value;
  const tags = new Set();
  state.items.forEach(it => it.tags.forEach(t => tags.add(t)));
  sel.innerHTML = '<option value="">全部标签</option>' + Array.from(tags).sort().map(t => '<option value="' + escapeHtml(t) + '">' + escapeHtml(t) + '</option>').join('');
  if (cur && tags.has(cur)) sel.value = cur;
}

// ---------- 筛选与渲染 ----------
function matches(it) {
  const q = $('fwSearch').value.trim().toLowerCase();
  if (it.disabled && !$('fwShowDisabled').checked) return false;
  const src = $('fwFilterSource').value;
  if (src === 'disabled' && !it.disabled) return false;
  if (src && src !== 'disabled' && it.source !== src) return false;
  const tag = $('fwFilterTag').value;
  if (tag && !it.tags.includes(tag)) return false;
  if (q) {
    const hay = [it.id, it.name, it.description || '', it.tags.join(' '), it.useCases.join(' ')].join(' ').toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}
function budgetText(b) {
  if (!b || (b.min == null && b.max == null)) return '';
  return (b.min != null ? b.min : '?') + '–' + (b.max != null ? b.max : '?') + ' 页';
}
function cardHtml(it) {
  const srcClass = it.disabled ? 'source-disabled' : 'source-' + it.source;
  const srcText = it.disabled ? '已停用' : (SOURCE_LABEL[it.source] || it.source);
  const stats = [];
  if (it.nodeCount != null) stats.push('节点 ' + it.nodeCount);
  if (it.maxDepth != null) stats.push('深度 ' + it.maxDepth);
  const budget = budgetText(it.slideBudget);
  if (budget) stats.push('页数 ' + budget);
  if (it.variants) stats.push('变体 ' + it.variants);
  const canDisable = it.source !== 'custom' && it.source !== 'missing';
  const dir = 'vcsop/frameworks/' + it.id + '/';
  return '<div class="template-card fw-card' + (it.id === state.selectedId ? ' selected' : '') + (it.disabled ? ' is-disabled' : '') + '" data-id="' + escapeHtml(it.id) + '">' +
    '<div class="card-header"><span class="card-title" data-act="preview" title="' + escapeHtml(it.name) + '">' + escapeHtml(it.name) + '</span>' +
    '<div class="card-header-right"><span class="fw-source ' + srcClass + '" title="' + escapeHtml(it.source === 'builtin' && it.seedVersion ? '与内置种子一致（' + it.seedVersion + '）' : SOURCE_LABEL[it.source] || '') + '">' + escapeHtml(srcText) + '</span>' +
    '<button class="fav-btn' + (it.favorite ? ' active' : '') + '" data-act="favorite" title="收藏（置顶显示）"><img src="assets/' + (it.favorite ? 'icon-like-done.png' : 'icon-like.png') + '" alt="收藏"></button></div></div>' +
    '<div class="fw-path" title="' + escapeHtml(dir) + '">' + escapeHtml(dir) + '</div>' +
    '<div class="card-meta"><span class="meta-tag">' + escapeHtml(it.id) + '</span>' + (it.tags.length ? it.tags.map(t => '<span class="meta-tag">' + escapeHtml(t) + '</span>').join('') : '<span class="meta-tag">无标签</span>') + '</div>' +
    (it.description ? '<div class="card-desc" title="' + escapeHtml(it.description) + '">' + escapeHtml(it.description) + '</div>' : '') +
    (stats.length ? '<div class="fw-stats">' + stats.map(s => '<span>' + escapeHtml(s) + '</span>').join('') + '</div>' : '') +
    (it.useCases.length ? '<div class="fw-use" title="' + escapeHtml(it.useCases.join('；')) + '">适用：' + escapeHtml(it.useCases.join('；')) + '</div>' : '') +
    '<div class="card-footer"><div class="card-actions">' +
    '<button class="icon-btn" data-act="preview" title="Markdown 预览"><img src="assets/icon-preview-node-info.png" alt="预览"></button>' +
    '<button class="icon-btn" data-act="create" title="从框架新建（选择变体与文件名，新建到 todos/）"><img src="assets/icon-toolbar-newmd.png" alt="新建"></button>' +
    '<button class="icon-btn" data-act="download" title="下载 outline.md"><img src="assets/icon-download-md.png" alt="下载"></button>' +
    '<button class="icon-btn" data-act="copy" title="复制源文件路径"><img src="assets/icon-copy-metadata.png" alt="复制"></button>' +
    (canDisable ? '<button class="fw-tag-btn' + (it.disabled ? ' is-disabled' : '') + '" data-act="toggleDisable" title="' + (it.disabled ? '恢复显示' : '停用后不再出现在“从框架新建”中，可随时恢复') + '" aria-label="' + (it.disabled ? '恢复' : '停用') + '"><img src="assets/' + (it.disabled ? 'icon-infobar-add.png' : 'icon-infobar-reduce.png') + '" alt="' + (it.disabled ? '恢复' : '停用') + '"></button>' : '') +
    '</div></div></div>';
}
function render() {
  const all = state.items;
  const list = all.filter(matches);
  state.filtering = list.length !== all.length;
  const total = all.length, shown = list.length;
  const counts = { builtin: 0, 'builtin-modified': 0, custom: 0, disabled: 0, favorite: 0 };
  all.forEach(it => { counts[it.source] = (counts[it.source] || 0) + 1; if (it.disabled) counts.disabled++; if (it.favorite) counts.favorite++; });
  $('fwSummary').textContent = '共 ' + total + ' 个：内置 ' + counts.builtin + ' · 已修改 ' + counts['builtin-modified'] + ' · 自定义 ' + counts.custom + (counts.disabled ? ' · 已停用 ' + counts.disabled : '') +
    '；目录 vcsop/frameworks/';
  $('fwFilterCount').textContent = state.filtering ? '显示 ' + shown + ' / ' + total : '';
  if (!total) {
    $('fwList').innerHTML = '<div class="empty-state">vcsop/frameworks/index.json 中没有框架。可在 vcsop/frameworks/ 下新建目录并在外部编辑器编写（格式见 seeds/frameworks/framework.schema.json）。</div>';
    return;
  }
  if (!shown) { $('fwList').innerHTML = '<div class="empty-state">没有匹配的框架，请调整筛选条件</div>'; return; }
  const byGroup = new Map(GROUPS.map(g => [g.id, []]));
  list.forEach(it => byGroup.get(groupOf(it)).push(it));
  let html = '';
  GROUPS.forEach(g => {
    const items = byGroup.get(g.id);
    if (!items.length) return;
    items.sort((a, b) => (b.favorite - a.favorite) || a.name.localeCompare(b.name, 'zh-CN'));
    const collapsed = state.filtering ? false : state.collapsed.has(g.id);
    html += '<div class="template-group"><div class="group-header' + (collapsed ? ' collapsed' : '') + '" data-group="' + g.id + '">' +
      '<img class="group-type-icon" src="assets/icon-template-typegroup.png" alt="">' +
      '<span class="group-name">' + escapeHtml(g.name) + '</span>' +
      '<span class="group-count has-items">' + items.length + '</span>' +
      '<span class="group-toggle"><img class="group-toggle-icon" src="assets/icon-template-expand-' + (collapsed ? 'down' : 'up') + '.png" alt=""></span></div>' +
      '<div class="group-content' + (collapsed ? ' hidden' : '') + '">' + items.map(cardHtml).join('') + '</div></div>';
  });
  $('fwList').innerHTML = html;
}

// ---------- 预览 ----------
let preview = null;
function outlineUrl(it) { return '/api/frameworks/' + it.id + '/outline.md'; }
async function getOutline(it) {
  if (state.outlines.has(it.id)) return state.outlines.get(it.id);
  const res = await fetch(outlineUrl(it), { cache: 'no-store' });
  const text = await res.text();
  if (!res.ok) throw new Error('outline.md 读取失败（HTTP ' + res.status + '）：' + (text || '').slice(0, 120));
  state.outlines.set(it.id, text);
  return text;
}
async function select(it) {
  state.selectedId = it.id;
  document.querySelectorAll('#fwList .fw-card').forEach(c => c.classList.toggle('selected', c.getAttribute('data-id') === it.id));
  preview.setTitle('Markdown预览：' + it.name + ' · outline.md');
  $('fwPreviewContent').innerHTML = '<div class="fw-empty">读取中…</div>';
  try {
    const md = await getOutline(it);
    $('fwPreviewContent').innerHTML = '';
    preview.render(md);
  } catch (e) {
    preview.clear();
    $('fwPreviewContent').innerHTML = '<div class="fw-empty">' + escapeHtml(e.message) + '</div>';
  }
}

// ---------- 操作 ----------
async function updateMeta(id, patch) {
  const data = await readJson('/api/frameworks/meta', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ id }, patch)) });
  const it = state.items.find(x => x.id === id);
  if (it && data && data.meta) {
    if (typeof data.meta.favorite === 'boolean') it.favorite = data.meta.favorite;
    if (typeof data.meta.disabled === 'boolean') it.disabled = data.meta.disabled;
  }
}
async function onAction(act, it) {
  if (!it) return;
  try {
    if (act === 'preview') return select(it);
    if (act === 'favorite') {
      await updateMeta(it.id, { favorite: !it.favorite });
      render(); toast(it.favorite ? '已收藏：' + it.name : '已取消收藏：' + it.name); return;
    }
    if (act === 'toggleDisable') {
      if (it.source === 'custom' || it.source === 'missing') { toast('自定义框架不能停用；不需要时可移出 vcsop/frameworks/'); return; }
      await updateMeta(it.id, { disabled: !it.disabled });
      render(); toast(it.disabled ? '已停用：' + it.name + '（勾选“显示已停用”可恢复）' : '已恢复：' + it.name); return;
    }
    if (act === 'download') {
      const md = await getOutline(it);
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = it.id + '-outline.md';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000); return;
    }
    if (act === 'copy') { copyText('vcsop/frameworks/' + it.id + '/framework.json'); return; }
    if (act === 'create') {
      if (it.disabled) { toast('该框架已停用，恢复后才能新建'); return; }
      if (!postToParent({ type: 'FRAMEWORK_CREATE', id: it.id })) toast('请在主界面点击工具栏“框架”打开本页后使用“从框架新建”');
      return;
    }
  } catch (e) { toast('操作失败：' + (e.message || e)); }
}

function bind() {
  $('fwList').addEventListener('click', e => {
    const header = e.target.closest('.group-header');
    if (header) {
      const id = header.getAttribute('data-group');
      if (state.collapsed.has(id)) state.collapsed.delete(id); else state.collapsed.add(id);
      render(); return;
    }
    const btn = e.target.closest('[data-act]');
    const card = e.target.closest('.fw-card');
    if (!card) return;
    const it = state.items.find(x => x.id === card.getAttribute('data-id'));
    if (btn) onAction(btn.getAttribute('data-act'), it);
  });
  ['fwSearch', 'fwFilterTag', 'fwFilterSource', 'fwShowDisabled'].forEach(id => $(id).addEventListener('input', render));
  $('fwFilterSource').addEventListener('change', render);
  $('fwFilterTag').addEventListener('change', render);
  $('fwClear').addEventListener('click', () => {
    $('fwSearch').value = ''; $('fwFilterTag').value = ''; $('fwFilterSource').value = ''; $('fwShowDisabled').checked = false; render();
  });
  $('fwRefresh').addEventListener('click', () => { loadAll().then(() => toast('已刷新 vcsop/frameworks/')); });
  const close = () => { if (!postToParent({ type: 'FRAMEWORK_CLOSE' })) toast('请返回主界面'); };
  $('fwClose').addEventListener('click', close);
  if (!IN_FRAME) $('fwClose').style.display = 'none';
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && IN_FRAME) { e.preventDefault(); close(); } });
  preview = createMdPreviewPanel({
    title: $('fwPreviewTitle'), panel: $('fwPreviewContainer'), content: $('fwPreviewContent'), toc: $('fwToc'),
    toggleBtn: $('fwTocToggle'), tocWrapper: $('fwTocWrapper'), resizeHandle: document.querySelector('#fwPreviewContainer .md-preview-resize-handle'),
    downloadBtn: $('fwDownload'),
    getMarkdown: () => { const it = state.items.find(x => x.id === state.selectedId); return it ? (state.outlines.get(it.id) || '') : ''; },
    getFileName: () => (state.selectedId || 'framework') + '-outline.md'
  });
}

bind();
loadAll();
