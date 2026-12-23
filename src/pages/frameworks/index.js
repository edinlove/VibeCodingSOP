// 2026-12-24 框架管理页。布局参考 Prompt Library；右侧预览与工具栏“Markdown预览”共用 src/core/mdPreview.js 与同一套 CSS。
// 数据：<数据目录>/vcsop/frameworks/（GET /api/frameworks/*）。收藏/停用/卡片信息覆盖写各框架目录 meta.json（D2-A），framework.json 不改。
// 分组/标签/来源名称/卡片显示来自 /api/frameworks/config（设置 → 配置 → 框架分组&标签，D5-A）。
import { escapeHtml } from '../../core/utils.js';
import { createMdPreviewPanel } from '../../core/mdPreview.js';
import { loadFrameworkIndex } from '../../core/frameworks.js';

const $ = id => document.getElementById(id);
const IN_FRAME = window.self !== window.top;
const SOURCE_IDS = ['builtin', 'builtin-modified', 'custom', 'missing'];
const DEFAULT_SOURCE_LABEL = { builtin: '内置', 'builtin-modified': '内置·已修改', custom: '自定义', missing: '文件缺失' };
const DEFAULT_CONFIG = {
  groups: [], tags: [], sources: SOURCE_IDS.map(id => ({ id, name: DEFAULT_SOURCE_LABEL[id] })), display: { showDisabled: false, perRow: 3, previewWidth: 40 }
};
// 常用 + 配置分组（按顺序）+ 兜底“其他”；“自定义来源”框架自动归入兜底前先判断配置分组
const TAIL_GROUPS = [{ id: '__other', name: '其他' }];

const state = { items: [], selectedId: '', outlines: new Map(), collapsed: new Set(), filtering: false, config: DEFAULT_CONFIG };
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
function splitList(text) { return String(text || '').split(/[,，、;；\n]+/).map(s => s.trim()).filter(Boolean); }
function sourceLabel(id) { const s = (state.config.sources || []).find(x => x.id === id); return (s && s.name) || DEFAULT_SOURCE_LABEL[id] || id; }

// ---------- 数据 ----------
function configGroups() { return (state.config.groups || []).map(g => ({ id: g.id, name: g.name, tags: g.tags || [], ids: g.ids || [] })); }
function groupOf(item) {
  if (item.favorite) return 'fav';
  for (const g of configGroups()) {
    if (g.ids.includes(item.id)) return g.id;
    if (g.tags.some(k => item.tags.includes(k))) return g.id;
  }
  if (item.source === 'custom' || item.source === 'missing') return '__other';
  return '__other';
}
function applyDisplay() {
  const d = state.config.display || DEFAULT_CONFIG.display;
  const chk = $('fwShowDisabled');
  chk.checked = d.showDisabled === true;
  const list = $('fwList');
  list.style.setProperty('--fw-cols', String([2, 3, 4].includes(Number(d.perRow)) ? Number(d.perRow) : 3));
  const w = Math.max(25, Math.min(60, Number(d.previewWidth) || 40));
  // 预览区初始宽度 = 设置 → 配置 → 框架分组&标签 → 卡片显示 → 预览区宽度（仍可拖动分割线临时调整）
  const panel = $('fwPreviewPanel');
  if (panel) { panel.style.flex = '0 0 ' + w + '%'; panel.style.width = w + '%'; }
}
async function loadAll() {
  $('fwList').innerHTML = '<div class="empty-state">正在加载框架...</div>';
  try {
    const [index, meta, cfg] = await Promise.all([
      loadFrameworkIndex(),
      readJson('/api/frameworks/meta'),
      readJson('/api/frameworks/config').catch(() => null)
    ]);
    if (cfg && cfg.config) state.config = cfg.config;
    const metaMap = new Map((meta.frameworks || []).map(m => [m.id, m]));
    const items = index.frameworks.map(entry => {
      const m = metaMap.get(entry.id) || {};
      return {
        id: entry.id, dir: m.dir || entry.id, name: m.name || entry.name || entry.id, kind: entry.kind || 'mindmap', path: entry.path,
        nodeCount: m.nodeCount != null ? m.nodeCount : entry.nodeCount, maxDepth: m.maxDepth != null ? m.maxDepth : entry.maxDepth,
        slideBudget: entry.slideBudget, defaultTemplate: entry.defaultTemplate || '', tags: Array.isArray(m.tags) ? m.tags.slice() : [],
        useCases: Array.isArray(m.useCases) ? m.useCases.slice() : [], variantsList: Array.isArray(m.variants) ? m.variants : [],
        defaultVariant: m.defaultVariant || '', overridden: !!m.overridden,
        source: m.source || 'custom', disabled: !!m.disabled, favorite: !!m.favorite, seedVersion: m.seedVersion || ''
      };
    });
    const assets = await Promise.all(items.map(it => fetch('/api/frameworks/' + it.path.replace(/^frameworks\//, ''), { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null)).catch(() => null)));
    assets.forEach((f, i) => {
      if (!f) return;
      const it = items[i];
      it.defaults = { name: f.name || it.id, description: f.description || '', tags: Array.isArray(f.tags) ? f.tags : [], useCases: Array.isArray(f.useCases) ? f.useCases : [] };
      it.description = typeof metaMap.get(it.id)?.description === 'string' ? metaMap.get(it.id).description : it.defaults.description;
      if (!it.variantsList.length && Array.isArray(f.variants)) it.variantsList = f.variants.map(v => ({ id: v.id, name: v.name || v.id }));
      it.narrative = f.narrative || '';
      it.readingMode = f.readingMode || '';
      it.skeletonChapters = ((f.skeleton && f.skeleton.children) || []).length;
      if (!it.slideBudget && f.slideBudget) it.slideBudget = f.slideBudget;
    });
    state.items = items;
    state.outlines.clear();
    applyDisplay();
    populateTags();
    populateSourceFilter();
    render();
  } catch (e) {
    $('fwList').innerHTML = '<div class="empty-state">' + escapeHtml(e.message || String(e)) + '</div>';
    $('fwSummary').textContent = '';
  }
}
function populateTags() {
  const sel = $('fwFilterTag');
  const cur = sel.value;
  const tags = new Set(state.config.tags || []);
  state.items.forEach(it => it.tags.forEach(t => tags.add(t)));
  const sorted = Array.from(tags).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  sel.innerHTML = '<option value="">全部标签</option>' + sorted.map(t => '<option value="' + escapeHtml(t) + '">' + escapeHtml(t) + '</option>').join('');
  if (cur && tags.has(cur)) sel.value = cur;
  $('fwTagOptions').innerHTML = sorted.map(t => '<option value="' + escapeHtml(t) + '"></option>').join('');
}
function populateSourceFilter() {
  const sel = $('fwFilterSource');
  const cur = sel.value;
  sel.innerHTML = '<option value="">全部模板来源</option>' + SOURCE_IDS.map(id => '<option value="' + id + '">' + escapeHtml(sourceLabel(id)) + '</option>').join('') +
    '<option value="disabled">已停用</option>';
  sel.value = cur;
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
  const srcText = it.disabled ? '已停用' : sourceLabel(it.source);
  const stats = [];
  if (it.nodeCount != null) stats.push('节点 ' + it.nodeCount);
  if (it.maxDepth != null) stats.push('深度 ' + it.maxDepth);
  const budget = budgetText(it.slideBudget);
  if (budget) stats.push('页数 ' + budget);
  if (it.variantsList.length) stats.push('变体 ' + it.variantsList.length);
  const canDisable = it.source !== 'custom' && it.source !== 'missing';
  const dir = 'vcsop/frameworks/' + (it.dir || it.id) + '/';
  const srcTitle = it.source === 'builtin' && it.seedVersion ? '与内置种子一致（' + it.seedVersion + '）' : sourceLabel(it.source);
  return '<div class="template-card fw-card' + (it.id === state.selectedId ? ' selected' : '') + (it.disabled ? ' is-disabled' : '') + '" data-id="' + escapeHtml(it.id) + '">' +
    '<div class="card-header"><span class="card-title" data-act="preview" title="' + escapeHtml(it.name) + '">' + escapeHtml(it.name) + (it.overridden ? ' <span class="fw-edited" title="卡片信息已覆盖（meta.json），framework.json 未改">·已编辑</span>' : '') + '</span>' +
    '<div class="card-header-right"><span class="fw-source ' + srcClass + '" title="' + escapeHtml(srcTitle) + '">' + escapeHtml(srcText) + '</span>' +
    '<button class="fav-btn' + (it.favorite ? ' active' : '') + '" data-act="favorite" title="收藏（置顶显示）"><img src="assets/' + (it.favorite ? 'icon-like-done.png' : 'icon-like.png') + '" alt="收藏"></button></div></div>' +
    '<div class="fw-path" title="' + escapeHtml(dir) + '">' + escapeHtml(dir) + '</div>' +
    '<div class="card-meta"><span class="meta-tag">' + escapeHtml(it.id) + '</span>' + (it.tags.length ? it.tags.map(t => '<span class="meta-tag">' + escapeHtml(t) + '</span>').join('') : '<span class="meta-tag">无标签</span>') + '</div>' +
    (it.description ? '<div class="card-desc" title="' + escapeHtml(it.description) + '">' + escapeHtml(it.description) + '</div>' : '') +
    (stats.length ? '<div class="fw-stats">' + stats.map(s => '<span>' + escapeHtml(s) + '</span>').join('') + '</div>' : '') +
    (it.useCases.length ? '<div class="fw-use" title="' + escapeHtml(it.useCases.join('；')) + '">适用：' + escapeHtml(it.useCases.join('；')) + '</div>' : '') +
    '<div class="card-footer"><div class="card-actions">' +
    '<button class="icon-btn" data-act="edit" title="编辑卡片信息（名称/描述/标签/适用场景/默认变体；只写 meta.json）"><img src="assets/icon-edit-node-info.png" alt="编辑"></button>' +
    '<button class="icon-btn" data-act="preview" title="Markdown 预览"><img src="assets/icon-preview-node-info.png" alt="预览"></button>' +
    '<button class="icon-btn" data-act="create" title="从框架新建（选择变体与文件名，新建到 todos/）"><img src="assets/icon-toolbar-newmd.png" alt="新建"></button>' +
    '<button class="icon-btn" data-act="download" title="下载 outline.md"><img src="assets/icon-download-md.png" alt="下载"></button>' +
    '<button class="icon-btn" data-act="copy" title="复制源文件路径"><img src="assets/icon-copy-metadata.png" alt="复制"></button>' +
    (canDisable ? '<button class="fw-tag-btn' + (it.disabled ? ' is-disabled' : '') + '" data-act="toggleDisable" title="' + (it.disabled ? '恢复显示（重新出现在“从框架新建”中）' : '停用（不再出现在“从框架新建”中，可随时恢复）') + '" aria-label="' + (it.disabled ? '恢复' : '停用') + '"><img src="assets/' + (it.disabled ? 'icon-framework-enable.png' : 'icon-framework-disable.png') + '" alt="' + (it.disabled ? '恢复' : '停用') + '"></button>' : '') +
    '</div></div></div>';
}
function renderGroups() {
  return [{ id: 'fav', name: '常用' }].concat(configGroups(), TAIL_GROUPS);
}
function render() {
  const all = state.items;
  const list = all.filter(matches);
  state.filtering = list.length !== all.length;
  const total = all.length, shown = list.length;
  const counts = { builtin: 0, 'builtin-modified': 0, custom: 0, disabled: 0, favorite: 0 };
  all.forEach(it => { counts[it.source] = (counts[it.source] || 0) + 1; if (it.disabled) counts.disabled++; if (it.favorite) counts.favorite++; });
  $('fwSummary').textContent = '共 ' + total + ' 个：' + sourceLabel('builtin') + ' ' + counts.builtin + ' · 已修改 ' + counts['builtin-modified'] + ' · ' + sourceLabel('custom') + ' ' + counts.custom + (counts.disabled ? ' · 已停用 ' + counts.disabled : '') +
    '；目录 vcsop/frameworks/';
  $('fwFilterCount').textContent = state.filtering ? '显示 ' + shown + ' / ' + total : '';
  if (!total) {
    $('fwList').innerHTML = '<div class="empty-state">vcsop/frameworks/ 下还没有框架。新建目录并放入 framework.json / outline.md / README.md（格式见 seeds/frameworks/framework.schema.json），点击右上角刷新即可。</div>';
    return;
  }
  if (!shown) { $('fwList').innerHTML = '<div class="empty-state">没有匹配的框架，请调整筛选条件</div>'; return; }
  const groups = renderGroups();
  const byGroup = new Map(groups.map(g => [g.id, []]));
  list.forEach(it => { const g = groupOf(it); if (!byGroup.has(g)) byGroup.set(g, []); byGroup.get(g).push(it); });
  let html = '';
  groups.forEach(g => {
    const items = byGroup.get(g.id);
    if (!items || !items.length) return;
    items.sort((a, b) => (b.favorite - a.favorite) || a.name.localeCompare(b.name, 'zh-CN'));
    const collapsed = state.filtering ? false : state.collapsed.has(g.id);
    html += '<div class="template-group"><div class="group-header' + (collapsed ? ' collapsed' : '') + '" data-group="' + escapeHtml(g.id) + '">' +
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
function mergeFramework(it, fw) {
  if (!it || !fw) return;
  Object.assign(it, {
    name: fw.name, description: fw.description, tags: (fw.tags || []).slice(), useCases: (fw.useCases || []).slice(),
    defaultVariant: fw.defaultVariant || '', source: fw.source, disabled: !!fw.disabled, favorite: !!fw.favorite,
    overridden: !!fw.overridden, variantsList: fw.variants || it.variantsList
  });
}
async function updateMeta(id, patch) {
  const data = await readJson('/api/frameworks/meta', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ id }, patch)) });
  const it = state.items.find(x => x.id === id);
  if (it && data && data.meta) {
    if (typeof data.meta.favorite === 'boolean') it.favorite = data.meta.favorite;
    if (typeof data.meta.disabled === 'boolean') it.disabled = data.meta.disabled;
    if (data.framework) mergeFramework(it, data.framework);
  }
  return data;
}

// 编辑弹窗（D1-A：只改卡片信息；骨架/framework.json 不改）
let editingId = '';
function openEdit(it) {
  if (!it) return;
  editingId = it.id;
  const d = it.defaults || {};
  $('fwEditTitle').textContent = '编辑卡片信息：' + it.name;
  const srcClass = 'source-' + it.source;
  $('fwEditReadonly').innerHTML =
    '<div class="fw-edit-row"><span class="fw-edit-key">框架 ID</span><span class="fw-edit-val">' + escapeHtml(it.id) + '</span></div>' +
    '<div class="fw-edit-row"><span class="fw-edit-key">来源</span><span class="fw-source ' + srcClass + '" title="' + escapeHtml(it.source === 'builtin' && it.seedVersion ? '与内置种子一致（' + it.seedVersion + '）' : sourceLabel(it.source)) + '">' + escapeHtml(sourceLabel(it.source)) + '</span></div>' +
    '<div class="fw-edit-row"><span class="fw-edit-key">目录</span><span class="fw-edit-val fw-path" title="' + escapeHtml('vcsop/frameworks/' + (it.dir || it.id) + '/') + '">' + escapeHtml('vcsop/frameworks/' + (it.dir || it.id) + '/') + '</span></div>' +
    '<div class="fw-edit-row"><span class="fw-edit-key">骨架</span><span class="fw-edit-val">' + (it.nodeCount != null ? it.nodeCount : '?') + ' 个节点 · ' + (it.skeletonChapters || '?') + ' 章 · ' + (it.variantsList.length ? it.variantsList.length + ' 个变体' : '只有完整骨架') + '（framework.json 只读，骨架请用外部编辑器修改）</span></div>';
  $('fwEditName').value = it.name;
  $('fwEditName').placeholder = d.name || it.id;
  $('fwEditDesc').value = it.description || '';
  $('fwEditDesc').placeholder = d.description || '卡片描述';
  $('fwEditTags').value = it.tags.join('，');
  $('fwEditTags').placeholder = (d.tags || []).join('，') || '逗号分隔，可点击下拉选择已配置标签';
  $('fwEditUseCases').value = it.useCases.join('，');
  $('fwEditUseCases').placeholder = (d.useCases || []).join('，') || '逗号分隔，例如：开题汇报，文献综述';
  const sel = $('fwEditDefaultVariant');
  sel.innerHTML = '<option value="">不预选（完整骨架）</option>' + it.variantsList.map(v => '<option value="' + escapeHtml(v.id) + '">' + escapeHtml(v.name) + '</option>').join('');
  sel.value = it.defaultVariant || '';
  $('fwEditNote').textContent = '保存只写 vcsop/frameworks/' + (it.dir || it.id) + '/meta.json 的覆盖值；framework.json 与“来源”徽标不变。清空某项 = 不覆盖，沿用 framework.json 原值。';
  $('fwEditMsg').textContent = '';
  $('fwEditReset').style.display = it.source === 'builtin' || it.source === 'builtin-modified' ? '' : 'none';
  $('fwEditOverlay').style.display = 'flex';
  $('fwEditName').focus();
}
function closeEdit() { $('fwEditOverlay').style.display = 'none'; editingId = ''; }
async function saveEdit() {
  const it = state.items.find(x => x.id === editingId);
  if (!it) return;
  const name = $('fwEditName').value.trim();
  if (!name) { $('fwEditMsg').textContent = '名称不能为空'; return; }
  const patch = { name, description: $('fwEditDesc').value.trim(), tags: splitList($('fwEditTags').value), useCases: splitList($('fwEditUseCases').value), defaultVariant: $('fwEditDefaultVariant').value || '' };
  const btn = $('fwEditSave'); btn.disabled = true;
  try {
    await updateMeta(it.id, patch);
    closeEdit(); render();
    if (it.id === state.selectedId && preview) preview.setTitle('Markdown预览：' + it.name + ' · outline.md');
    toast('已保存卡片信息：' + it.name + '（meta.json，framework.json 未改）');
  } catch (e) { $('fwEditMsg').textContent = '保存失败：' + (e.message || e); }
  finally { btn.disabled = false; }
}
async function resetEdit() {
  const it = state.items.find(x => x.id === editingId);
  if (!it) return;
  if (!window.confirm('恢复默认信息：清除名称/描述/标签/适用场景/默认变体的覆盖值，重新显示 framework.json 原值？\n（收藏/停用状态保留，framework.json 不变）')) return;
  try {
    await updateMeta(it.id, { reset: true });
    render(); openEdit(it); toast('已恢复默认信息：' + it.name);
  } catch (e) { $('fwEditMsg').textContent = '恢复失败：' + (e.message || e); }
}

async function onAction(act, it) {
  if (!it) return;
  try {
    if (act === 'preview') return select(it);
    if (act === 'edit') return openEdit(it);
    if (act === 'favorite') {
      await updateMeta(it.id, { favorite: !it.favorite });
      render(); toast(it.favorite ? '已收藏：' + it.name : '已取消收藏：' + it.name); return;
    }
    if (act === 'toggleDisable') {
      if (it.source === 'custom' || it.source === 'missing') { toast('自定义框架不能停用；不需要时可移出 vcsop/frameworks/'); return; }
      await updateMeta(it.id, { disabled: !it.disabled });
      if (it.disabled && !$('fwShowDisabled').checked) toast('已停用：' + it.name + '（勾选“显示已停用”可恢复）');
      else toast(it.disabled ? '已停用：' + it.name : '已恢复：' + it.name);
      render(); return;
    }
    if (act === 'download') {
      const md = await getOutline(it);
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = it.id + '-outline.md';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000); return;
    }
    if (act === 'copy') { copyText('vcsop/frameworks/' + (it.dir || it.id) + '/framework.json'); return; }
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
  $('fwRefresh').addEventListener('click', () => { state.collapsed.clear(); loadAll().then(() => toast('已刷新 vcsop/frameworks/')); });
  $('fwEditSave').addEventListener('click', saveEdit);
  $('fwEditReset').addEventListener('click', resetEdit);
  $('fwEditClose').addEventListener('click', closeEdit);
  $('fwEditCancel').addEventListener('click', closeEdit);
  $('fwEditOverlay').addEventListener('click', e => { if (e.target === $('fwEditOverlay')) closeEdit(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if ($('fwEditOverlay').style.display !== 'none') { e.preventDefault(); closeEdit(); return; }
    if (IN_FRAME) { e.preventDefault(); close(); }
  });
  const close = () => { if (!postToParent({ type: 'FRAMEWORK_CLOSE' })) toast('请返回主界面'); };
  $('fwClose').addEventListener('click', close);
  if (!IN_FRAME) $('fwClose').style.display = 'none';
  preview = createMdPreviewPanel({
    title: $('fwPreviewTitle'), panel: $('fwPreviewContainer'), content: $('fwPreviewContent'), toc: $('fwToc'),
    toggleBtn: $('fwTocToggle'), tocWrapper: $('fwTocWrapper'), resizeHandle: document.querySelector('#fwPreviewContainer .md-preview-resize-handle'),
    downloadBtn: $('fwDownload'),
    getMarkdown: () => { const it = state.items.find(x => x.id === state.selectedId); return it ? (state.outlines.get(it.id) || '') : ''; },
    getFileName: () => (state.selectedId || 'framework') + '-outline.md'
  });
}

bind();
// 2026-12-24 D5-A：设置 → 配置 → 框架分组&标签 保存后，父页面通知本页重新读取配置
window.addEventListener('message', e => { if (e.data && e.data.type === 'FRAMEWORK_CONFIG_UPDATED') loadAll().then(() => toast('已应用新的框架分组&标签配置')); });
loadAll();
