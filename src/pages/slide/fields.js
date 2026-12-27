// 2026-12-27 第 7 批（C-4 C）：SlideLibrary 卡片“字段编辑” → 页内全屏抽屉。
// 左：页列表（第 N 页 · 类型 · 版式 · 标题）；右：字段表单（标题 / keyMessage / 要点 / 数据 / 对比 / 时间线 / 流程 / 演讲备注 + 版式）。
// 保存：POST /api/slide/fields {id, expectUpdatedAt, slide} → 服务端 diff(base, slide) → field op → 重建 deck（旧 deck 先备份）。
// 数据：data/slide.json 保持生成时内容；修改只存 data/edits.json 的 fieldOps（与查找替换 ops 共存）。
import { S, $, esc, toast, postJson, readJson } from './state.js';

const TYPE_LABEL = { cover: '封面', contents: '目录', section: '章节', content: '内容', closing: '结束' };
const LAYOUT_LABEL = {
  cards: '卡片', bullets: '要点列表', 'two-column': '两栏', 'three-column': '三栏', 'kpi-grid': '数据网格', 'stat-highlight': '重点数据',
  comparison: '对比', 'pros-cons': '优缺点', 'big-quote': '大引言', timeline: '时间线', 'process-steps': '流程步骤'
};
let confirmResetAll = false;
let confirmClose = false;
export function isFieldsOpen() { return !!S.fd; }
function fd() { return S.fd; }
function cur() { const f = fd(); return f ? f.draft.slides[f.index] : null; }
function info(i) { const f = fd(); return (f && f.layouts[i]) || {}; }
function dirty() { const f = fd(); return !!f && JSON.stringify(f.draft) !== JSON.stringify(f.loaded); }
// 'bullets[0]' / 'kpis[1].value' / 'compare.left.points[0]'
function setByPath(obj, path, value) {
  const segs = path.match(/[A-Za-z_][A-Za-z0-9_]*|\[\d+\]/g) || [];
  let c = obj;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i], last = i === segs.length - 1;
    if (s[0] === '[') { const n = parseInt(s.slice(1, -1), 10); if (last) c[n] = value; else c = c[n]; continue; }
    if (last) c[s] = value; else c = c[s];
  }
}
export async function openFields(id) {
  try {
    const r = await readJson('/api/slide/fields?id=' + encodeURIComponent(id));
    const eff = r.effective;
    S.fd = { id: r.id, manifest: r.manifest, expectUpdatedAt: r.updatedAt, loaded: JSON.parse(JSON.stringify(eff)), draft: JSON.parse(JSON.stringify(eff)), layouts: r.layouts || [], warnings: r.warnings || [], base: r.base, ops: r.ops || [], fieldOps: r.fieldOps || [], index: 0 };
    confirmResetAll = false; confirmClose = false;
    $('slFieldDrawer').hidden = false;
    document.body.classList.add('sl-fd-open');
    renderFields();
    const first = $('slFdForm').querySelector('input[data-path="title"], textarea[data-path="title"]');
    if (first) { try { first.focus({ preventScroll: true }); } catch (_) { first.focus(); } }
  } catch (e) { toast('读取字段失败：' + (e.message || e), 4000); }
}
export function closeFields(force) {
  if (!fd()) return;
  if (!force && dirty() && !confirmClose) { confirmClose = true; renderHead(); toast('有未保存的修改：再点一次“关闭”放弃修改', 3000); return; }
  S.fd = null; confirmClose = false; confirmResetAll = false;
  $('slFieldDrawer').hidden = true;
  document.body.classList.remove('sl-fd-open');
}
function renderHead() {
  const f = fd(); if (!f) return;
  const m = f.manifest || {};
  $('slFdTitle').textContent = '字段编辑：' + (m.title || m.id || '');
  $('slFdMeta').textContent = '模板 ' + ((m.template && m.template.name) || '') + ' · ' + f.draft.slides.length + ' 页 · 字段修改 ' + f.fieldOps.length + ' 条' + (f.ops.length ? ' · 查找替换 ' + f.ops.length + ' 条（预览时生效）' : '');
  const msg = $('slFdMsg');
  msg.textContent = (dirty() ? '● 有未保存的修改' : '') + (f.warnings.length ? (dirty() ? ' · ' : '') + '⚠ ' + f.warnings[0] + (f.warnings.length > 1 ? '（共 ' + f.warnings.length + ' 条）' : '') : '');
  msg.title = f.warnings.join('\n');
  msg.classList.toggle('is-warn', !!f.warnings.length);
  const c = $('slFdClose');
  c.title = dirty() ? '关闭（有未保存修改，需再点一次确认）' : '关闭（Esc）';
  c.classList.toggle('is-confirm', confirmClose);
  $('slFdReset').disabled = !f.fieldOps.length;
  $('slFdResetAll').disabled = !f.fieldOps.length && !f.ops.length;
  $('slFdResetAll').textContent = confirmResetAll ? '确认清空全部？' : '清空全部修改';
  $('slFdResetAll').classList.toggle('fw-btn-danger', confirmResetAll);
}
function renderPages() {
  const f = fd();
  $('slFdPages').innerHTML = f.draft.slides.map((s, i) => {
    const inf = f.layouts[i] || {};
    const lay = s.type === 'content' ? (LAYOUT_LABEL[s.layout] || s.layout || '') + (s.layoutMode === 'lock' ? ' · 锁定' : s.layoutMode === 'manual' ? ' · 手动' : '') : (TYPE_LABEL[s.type] || '');
    return '<button type="button" class="sl-fd-page' + (i === f.index ? ' is-active' : '') + '" data-index="' + i + '" title="' + esc(s.title || '') + '">'
      + '<span class="sl-fd-page-n">' + (i + 1) + '</span><span class="sl-fd-page-main"><span class="sl-fd-page-title">' + esc(s.title || '（无标题）') + '</span>'
      + '<span class="sl-fd-page-sub">' + esc(lay) + '</span></span>'
      + (s.layoutMode === 'lock' ? '<span class="sl-fd-lock" title="已锁定版式">🔒</span>' : '') + '</button>';
  }).join('');
  const act = $('slFdPages').querySelector('.is-active');
  if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
}
function renderFields() {
  const f = fd(); if (!f) return;
  renderHead(); renderPages();
  const s = cur(); if (!s) { $('slFdForm').innerHTML = ''; return; }
  const inf = info(f.index);
  const warn = (f.warnings || []).filter(w => w.indexOf('第 ' + (f.index + 1) + ' 页') === 0);
  const rows = [];
  if (s.type === 'content') {
    const mode = s.layoutMode || 'auto';
    const opts = (inf.options || []).map(x => '<option value="' + esc(x) + '"' + (x === s.layout ? ' selected' : '') + '>' + esc(LAYOUT_LABEL[x] || x) + '（' + esc(x) + '）</option>').join('');
    rows.push('<div class="sl-fd-sec"><div class="sl-fd-sec-title">版式</div><div class="sl-fd-layout">'
      + '<label>处理方式<select data-fd="layoutMode"><option value="auto"' + (mode === 'auto' ? ' selected' : '') + '>自动重算（按内容）</option>'
      + '<option value="lock"' + (mode === 'lock' ? ' selected' : '') + '>锁定当前版式</option><option value="manual"' + (mode === 'manual' ? ' selected' : '') + '>手动选择（同族）</option></select></label>'
      + '<label>版式<select data-fd="layout"' + (mode === 'manual' ? '' : ' disabled') + '>' + opts + '</select></label>'
      + '<span class="ds-muted">当前：' + esc(LAYOUT_LABEL[s.layout] || s.layout) + ' · ' + esc(s.layoutReason || '') + (inf.capacity ? ' · 建议 ≤ ' + inf.capacity + ' 条要点' : '') + '</span></div>'
      + (warn.length ? '<div class="sl-fd-warn">' + warn.map(esc).join('<br>') + '</div>' : '') + '</div>');
  }
  const field = (label, path, value, opts) => '<label class="sl-fd-field' + (opts && opts.wide ? ' is-wide' : '') + '"><span>' + label + '</span>'
    + (opts && opts.area ? '<textarea data-path="' + path + '" rows="' + (opts.rows || 2) + '"' + (opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : '') + '>' + esc(value || '') + '</textarea>'
      : '<input type="text" data-path="' + path + '" value="' + esc(value || '') + '"' + (opts && opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : '') + (opts && opts.readonly ? ' readonly' : '') + '>') + '</label>';
  const textSec = (title, inner) => '<div class="sl-fd-sec"><div class="sl-fd-sec-title">' + title + '</div><div class="sl-fd-grid">' + inner + '</div></div>';
  const listSec = (title, listPath, items, rowFn, addLabel, kind) => '<div class="sl-fd-sec"><div class="sl-fd-sec-title">' + title + ' <span class="ds-muted">' + items.length + ' 条</span><span class="fw-spacer"></span>'
    + (kind ? '<button type="button" class="fw-btn" data-act="remove-' + kind + '" title="移除整组素材（保存后按内容自动重算版式）">移除</button>' : '')
    + '<button type="button" class="fw-btn" data-act="add-' + kind + '">＋ ' + addLabel + '</button></div>'
    + (items.length ? items.map((it, i) => '<div class="sl-fd-item"><span class="sl-fd-item-n">' + (i + 1) + '</span>' + rowFn(it, i, listPath) + '<button type="button" class="fw-btn sl-fd-del" data-act="del-' + kind + '" data-i="' + i + '" title="删除">✕</button></div>').join('') : '<div class="ds-muted sl-fd-empty">（空）</div>') + '</div>';
  const bulletRow = (b, i, p) => '<textarea data-path="' + p + '[' + i + ']" rows="1">' + esc(b) + '</textarea>';
  const content = [];
  content.push(field('标题', 'title', s.title, { wide: true }));
  if (s.type === 'cover') content.push(field('副标题', 'subtitle', s.subtitle, { wide: true }));
  if (s.type === 'content') {
    content.push(field('所属章节', 'section', s.section));
    content.push(field('核心结论 keyMessage', 'keyMessage', s.keyMessage, { ph: '一句话说明这一页要让听众记住什么' }));
    content.push(field('演讲备注 notes', 'notes', s.notes, { area: true, rows: 3, wide: true, ph: '讲者备注：预览页按 N / S 打开演示者模式可见' }));
  } else {
    content.push(field('演讲备注 notes', 'notes', s.notes, { area: true, rows: 2, wide: true }));
  }
  rows.push(textSec(s.type === 'contents' ? '目录标题' : '文本', content.join('')));
  rows.push(listSec(s.type === 'cover' ? '封面要点' : s.type === 'contents' ? '目录条目' : s.type === 'closing' ? '结束页要点' : '要点', 'bullets', s.bullets || [], bulletRow, '要点', 'bullet'));
  if (s.type === 'content') {
    if (s.kpis && s.kpis.length) rows.push(listSec('数据（带数字会触发数据版式）', 'kpis', s.kpis, (k, i) => '<span class="sl-fd-inline">'
      + field('名称', 'kpis[' + i + '].label', k.label) + field('数值', 'kpis[' + i + '].value', k.value) + field('变化', 'kpis[' + i + '].delta', k.delta) + '</span>', '数据', 'kpi'));
    if (s.compare) {
      const side = (key) => { const c = s.compare[key] || { title: '', points: [] }; return '<div class="sl-fd-side"><div class="sl-fd-side-title">' + (key === 'left' ? '左栏' : '右栏') + '</div>'
        + field('标题', 'compare.' + key + '.title', c.title) + (c.points || []).map((p, i) => '<div class="sl-fd-item"><span class="sl-fd-item-n">' + (i + 1) + '</span><textarea data-path="compare.' + key + '.points[' + i + ']" rows="1">' + esc(p) + '</textarea><button type="button" class="fw-btn sl-fd-del" data-act="del-cpoint" data-side="' + key + '" data-i="' + i + '">✕</button></div>').join('')
        + '<button type="button" class="fw-btn" data-act="add-cpoint" data-side="' + key + '">＋ 对比要点</button></div>'; };
      rows.push('<div class="sl-fd-sec"><div class="sl-fd-sec-title">对比<span class="fw-spacer"></span><button type="button" class="fw-btn" data-act="remove-compare">移除对比</button></div><div class="sl-fd-cmp">' + side('left') + side('right') + '</div></div>');
    }
    if (s.timeline && s.timeline.length) rows.push(listSec('时间线', 'timeline', s.timeline, (t, i) => '<span class="sl-fd-inline">' + field('时间', 'timeline[' + i + '].when', t.when) + field('标题', 'timeline[' + i + '].title', t.title) + field('说明', 'timeline[' + i + '].body', t.body) + '</span>', '节点', 'timeline'));
    if (s.steps && s.steps.length) rows.push(listSec('流程步骤', 'steps', s.steps, (t, i) => '<span class="sl-fd-inline">' + field('步骤', 'steps[' + i + '].when', t.when, { ph: '序号 / 阶段' }) + field('标题', 'steps[' + i + '].title', t.title) + field('说明', 'steps[' + i + '].body', t.body) + '</span>', '步骤', 'step'));
    const ro = [];
    if (s.id) ro.push('页 id：' + s.id);
    if (s.visualIntent) ro.push('视觉意图：' + s.visualIntent);
    if (s.source) ro.push('来源：' + s.source);
    if (ro.length) rows.push('<div class="sl-fd-sec sl-fd-ro"><div class="ds-muted">' + ro.map(esc).join(' · ') + '</div></div>');
  }
  $('slFdForm').innerHTML = rows.join('');
}
function saveDraftInputs() {
  const s = cur(); if (!s) return;
  $('slFdForm').querySelectorAll('[data-path]').forEach(el => setByPath(s, el.dataset.path, el.value));
}
function rerender() { saveDraftInputs(); renderFields(); }
async function onFormChange(e) {
  const f = fd(); if (!f) return;
  const s = cur();
  const btn = e.target.closest && e.target.closest('button[data-act]');
  const fdSel = e.target.dataset && e.target.dataset.fd;
  if (fdSel) {
    saveDraftInputs();
    if (fdSel === 'layoutMode') {
      s.layoutMode = e.target.value;
      if (s.layoutMode === 'manual' && !info(f.index).options.includes(s.layout)) s.layout = info(f.index).options[0] || s.layout;
    } else if (fdSel === 'layout') s.layout = e.target.value;
    renderFields(); return;
  }
  if (!btn) return;
  const act = btn.dataset.act, i = parseInt(btn.dataset.i || '0', 10);
  if (!act || !s) return;
  saveDraftInputs();
  if (act === 'add-bullet') { s.bullets = s.bullets || []; if (s.bullets.length >= 30) return toast('每页最多 30 条要点'); s.bullets.push(''); }
  else if (act === 'del-bullet') s.bullets.splice(i, 1);
  else if (act === 'add-kpi') s.kpis.push({ label: '', value: '', delta: '' });
  else if (act === 'del-kpi') s.kpis.splice(i, 1);
  else if (act === 'remove-kpi') delete s.kpis;
  else if (act === 'add-cpoint') { const side = btn.dataset.side; s.compare[side].points = s.compare[side].points || []; s.compare[side].points.push(''); }
  else if (act === 'del-cpoint') s.compare[btn.dataset.side].points.splice(i, 1);
  else if (act === 'remove-compare') delete s.compare;
  else if (act === 'add-timeline') s.timeline.push({ when: '', title: '', body: '' });
  else if (act === 'del-timeline') s.timeline.splice(i, 1);
  else if (act === 'remove-timeline') delete s.timeline;
  else if (act === 'add-step') s.steps.push({ when: '', title: '', body: '' });
  else if (act === 'del-step') s.steps.splice(i, 1);
  else if (act === 'remove-step') delete s.steps;
  else return;
  renderFields();
  const focusEl = $('slFdForm').querySelectorAll('[data-path]');
  if (act.indexOf('add-') === 0) { const last = Array.from(focusEl).filter(x => (x.dataset.path || '').indexOf(act.slice(4).replace('bullet', 'bullets').replace('step', 'steps')) === 0); const t = last[last.length - 1]; if (t) { try { t.focus({ preventScroll: false }); } catch (_) {} } }
}
function onFormInput(e) {
  // 输入即写进 draft，关闭按钮的“未保存”判断才准确
  if (e.target.dataset && e.target.dataset.path) { saveDraftInputs(); renderHead(); renderPages(); }
}
async function saveFields() {
  const f = fd(); if (!f) return;
  if (!dirty()) { toast('没有修改'); return; }
  saveDraftInputs();
  const btn = $('slFdSave'); btn.disabled = true;
  try {
    const r = await postJson('/api/slide/fields', { id: f.id, expectUpdatedAt: f.expectUpdatedAt, slide: f.draft });
    const keep = f.index;
    S.fd = null;
    await openFields(f.id);
    if (fd()) fd().index = Math.min(keep, fd().draft.slides.length - 1);
    renderFields();
    toast('已保存并重建：' + r.fieldOps.length + ' 条字段修改' + (r.warnings.length ? ' · ' + r.warnings.length + ' 条提示' : '') + '（旧版已备份）', 3600);
    await S.reloadLibrary();
  } catch (err) {
    $('slFdMsg').textContent = '✗ ' + (err.message || err) + (err.status === 409 ? '（点右上“重新读取”可加载最新内容）' : '');
    $('slFdMsg').classList.add('is-err');
    btn.disabled = false;
  }
}
async function resetFields(all) {
  const f = fd(); if (!f) return;
  if (all && !confirmResetAll) { confirmResetAll = true; renderHead(); setTimeout(() => { if (confirmResetAll) { confirmResetAll = false; renderHead(); } }, 4000); return; }
  confirmResetAll = false;
  const btn = all ? $('slFdResetAll') : $('slFdReset'); btn.disabled = true;
  try {
    await postJson('/api/slide/fields/reset', { id: f.id, all: !!all, expectUpdatedAt: f.expectUpdatedAt });
    const keep = f.index;
    S.fd = null;
    await openFields(f.id);
    if (fd()) fd().index = Math.min(keep, fd().draft.slides.length - 1);
    renderFields();
    toast(all ? '已清空全部修改（含查找替换）并重建' : '已清空字段修改，回到生成时内容并重建');
    await S.reloadLibrary();
  } catch (err) { toast('清空失败：' + (err.message || err), 4000); renderHead(); }
}
export function initFields() {
  const dr = $('slFieldDrawer');
  dr.addEventListener('click', onFormChange);
  dr.addEventListener('change', onFormChange);
  dr.addEventListener('input', onFormInput);
  $('slFdPages').addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.sl-fd-page');
    if (!b || !fd()) return;
    saveDraftInputs(); fd().index = parseInt(b.dataset.index, 10) || 0; renderFields();
    $('slFdForm').scrollTop = 0;
  });
  $('slFdClose').addEventListener('click', () => closeFields());
  $('slFdSave').addEventListener('click', saveFields);
  $('slFdReset').addEventListener('click', () => resetFields(false));
  $('slFdResetAll').addEventListener('click', () => resetFields(true));
  $('slFdReload').addEventListener('click', () => { if (fd()) { const id = fd().id; S.fd = null; openFields(id); } });
  $('slFdPreview').addEventListener('click', () => { if (fd()) window.open('/slides/' + encodeURIComponent(fd().id) + '/index.html', '_blank', 'noopener'); });
}
