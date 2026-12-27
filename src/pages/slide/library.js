// 2026-12-25 阶段 C（Slide）：SlideLibrary（参照 Library 工具栏与框架管理卡片）。
// 预览：新标签页打开 /slides/<id>/index.html（纯静态，同一服务、同一端口）；编辑：?edit=1 打开“字段修改”（保存到 data/edits.json）。
// 2026-12-27 第 6 批（C-5 B）：左栏分组树（全部 / 未分组 / 各分组，可新建、重命名、删除），分组与搜索、模板 AND 组合；
// 卡片显示分组 / 标签，可在卡片内直接修改（POST /api/slide/meta；新分组自动写入 vcsop/slides/index.json）。
import { S, $, esc, toast, readJson, postJson, fmtSize, fmtTime, templateName, setStatus } from './state.js';
import { refreshGroupOptions } from './config.js';
import { openFields } from './fields.js';

let confirmDelete = false;
let confirmDelGroup = ''; // 两次点击确认删除分组
let renamingGroup = '';   // 正在重命名的分组
let creatingGroup = false;
const NONE = '__none__';
export function initLibrary() {
  $('slSearch').addEventListener('input', renderLibrary);
  $('slFilterTpl').addEventListener('change', renderLibrary);
  $('slClearFilter').addEventListener('click', () => { $('slSearch').value = ''; $('slFilterTpl').value = ''; S.groupSel = ''; renderLibrary(); });
  $('slRefreshLib').addEventListener('click', loadLibrary);
  $('slLibrary').addEventListener('click', onCardClick);
  $('slLibrary').addEventListener('keydown', onCardKey);
  $('slLibrary').addEventListener('change', e => {
    if (e.target && e.target.id === 'slMetaGroup') {
      const n = e.target.parentNode && e.target.parentNode.querySelector('#slMetaGroupNew');
      if (n) { n.hidden = e.target.value !== '__new__'; if (!n.hidden) n.focus(); }
    }
  });
  $('slGroupNew').addEventListener('click', () => { creatingGroup = true; renderGroupTree(); focusGroupInput(); });
  $('slGroupTree').addEventListener('click', onGroupClick);
  $('slGroupTree').addEventListener('keydown', onGroupKey);
  $('slGroupTree').addEventListener('focusout', onGroupFocusOut);
}
export async function loadLibrary() {
  const box = $('slLibrary');
  try {
    const r = await readJson('/api/slides');
    S.cards = Array.isArray(r.slides) ? r.slides : [];
    S.groups = r.groups || { total: S.cards.length, ungrouped: 0, groups: [] };
    S.slideDir = r.dir || '';
    const root = $('slLibRoot');
    if (root) { root.textContent = '目录：' + (r.root || 'vcsop/slides/'); root.title = r.dir || ''; }
  } catch (e) {
    S.cards = [];
    S.groups = { total: 0, ungrouped: 0, groups: [] };
    box.innerHTML = '<div class="deck-error">' + esc('读取交付物清单失败：' + (e.message || e)) + '</div>';
    renderGroupTree();
    return;
  }
  if (S.groupSel === NONE) { /* 未分组始终存在 */ }
  else if (S.groupSel && !(S.groups.groups || []).some(g => g.name === S.groupSel)) S.groupSel = '';
  renderGroupTree();
  refreshGroupOptions((S.groups.groups || []));
  renderLibrary();
}
function groupOf(c) { return String((c && c.group) || '').trim(); }
function renderGroupTree() {
  const box = $('slGroupTree');
  if (!box) return;
  const g = S.groups || { total: 0, ungrouped: 0, groups: [] };
  const rows = [];
  const row = (key, label, count, extra) => '<div class="sl-group-row' + (S.groupSel === key ? ' is-active' : '') + '" data-group="' + esc(key) + '">'
    + '<button type="button" class="sl-group-btn" data-act="select" title="' + esc(label) + '"><span class="sl-group-name">' + esc(label) + '</span><span class="sl-group-count">' + (count || 0) + '</span></button>'
    + (extra || '') + '</div>';
  rows.push(row('', '全部', g.total));
  rows.push(row(NONE, '未分组', g.ungrouped));
  (g.groups || []).forEach(x => {
    if (renamingGroup === x.name) {
      rows.push('<div class="sl-group-row is-editing" data-group="' + esc(x.name) + '"><input type="text" class="sl-group-input" data-role="rename" data-old="' + esc(x.name) + '" maxlength="40" value="' + esc(x.name) + '" aria-label="新分组名"></div>');
      return;
    }
    const del = confirmDelGroup === x.name ? '<button type="button" class="sl-group-act is-danger" data-act="delete" title="确认删除分组（交付物移到“未分组”，不删除交付物）">确认删除？</button>'
      : '<button type="button" class="sl-group-act" data-act="delete" title="删除分组（组内交付物移到“未分组”，不删除交付物）">✕</button>';
    rows.push(row(x.name, x.name, x.count, '<span class="sl-group-acts"><button type="button" class="sl-group-act" data-act="rename" title="重命名分组">✎</button>' + del + '</span>'));
  });
  if (creatingGroup) rows.push('<div class="sl-group-row is-editing"><input type="text" class="sl-group-input" data-role="create" maxlength="40" placeholder="新分组名，回车创建" aria-label="新分组名"></div>');
  box.innerHTML = rows.join('');
}
function focusGroupInput() { const i = $('slGroupTree').querySelector('input[data-role]'); if (i) { try { i.focus({ preventScroll: true }); } catch (_) { i.focus(); } } }
async function callGroup(body, okMsg) {
  try {
    const r = await postJson('/api/slide/groups', body);
    if (okMsg) toast(okMsg);
    await loadLibrary();
    return r;
  } catch (err) { toast('分组操作失败：' + (err.message || err), 4000); renderGroupTree(); return null; }
}
async function onGroupClick(e) {
  const b = e.target.closest && e.target.closest('button[data-act]');
  const rowEl = e.target.closest && e.target.closest('.sl-group-row');
  if (!b || !rowEl) return;
  const name = rowEl.dataset.group || '';
  const act = b.dataset.act;
  if (confirmDelGroup && !(act === 'delete' && confirmDelGroup === name)) confirmDelGroup = '';
  if (act === 'select') { S.groupSel = name; renderGroupTree(); renderLibrary(); return; }
  if (!name) return;
  if (act === 'rename') { renamingGroup = name; renderGroupTree(); focusGroupInput(); return; }
  if (act === 'delete') {
    if (confirmDelGroup !== name) { confirmDelGroup = name; renderGroupTree(); setTimeout(() => { if (confirmDelGroup === name) { confirmDelGroup = ''; renderGroupTree(); } }, 4000); return; }
    confirmDelGroup = '';
    if (S.groupSel === name) S.groupSel = '';
    await callGroup({ action: 'delete', name: name }, '已删除分组：' + name + '（交付物移到“未分组”）');
  }
}
async function commitGroupInput(input) {
  if (!input) return;
  const v = input.value.trim();
  if (input.dataset.role === 'create') {
    creatingGroup = false;
    if (!v) { renderGroupTree(); return; }
    await callGroup({ action: 'create', name: v }, '已新建分组：' + v);
    return;
  }
  const old = input.dataset.old || '';
  renamingGroup = '';
  if (!v || v === old) { renderGroupTree(); return; }
  if (S.groupSel === old) S.groupSel = v;
  await callGroup({ action: 'rename', name: old, newName: v }, '已重命名：' + old + ' → ' + v);
}
function onGroupKey(e) {
  const input = e.target;
  if (!input || input.tagName !== 'INPUT') return;
  if (e.key === 'Enter') { e.preventDefault(); commitGroupInput(input); }
  else if (e.key === 'Escape') { e.stopPropagation(); creatingGroup = false; renamingGroup = ''; renderGroupTree(); }
}
function onGroupFocusOut(e) {
  const input = e.target;
  if (!input || input.tagName !== 'INPUT') return;
  // 点“确认删除”等按钮时 blur 会先触发：用微任务延后，避免输入框被提前重绘
  setTimeout(() => { if (input.isConnected) commitGroupInput(input); }, 0);
}
function matches(c) {
  const q = $('slSearch').value.trim().toLowerCase();
  const tpl = $('slFilterTpl').value;
  if (S.groupSel === NONE) { if (groupOf(c)) return false; }
  else if (S.groupSel && groupOf(c) !== S.groupSel) return false;
  if (tpl && (!c.template || c.template.id !== tpl)) return false;
  if (!q) return true;
  return [c.title, c.subtitle, c.source && c.source.name, c.template && c.template.name, c.id, groupOf(c), (c.tags || []).join(' ')].filter(Boolean).join(' ').toLowerCase().includes(q);
}
export function renderLibrary() {
  const box = $('slLibrary');
  const list = S.cards.filter(matches);
  const gLabel = S.groupSel === NONE ? '未分组' : (S.groupSel || '');
  $('slFilterCount').textContent = (gLabel ? gLabel + '：' : '') + list.length + ' / ' + S.cards.length + ' 个交付物';
  if (!S.cards.length) {
    box.innerHTML = '<div class="empty-state">还没有 Slide 交付物：在“① 配置”页签选择脚本 c 与模板后点“生成 Slide”，交付物会保存在 &lt;数据目录&gt;/vcsop/slides/</div>';
    return;
  }
  if (!list.length) { box.innerHTML = '<div class="empty-state">' + (gLabel && !$('slSearch').value.trim() && !$('slFilterTpl').value ? '该分组下还没有交付物：在卡片上点“分组/标签”移入' : '没有匹配的交付物') + '</div>'; return; }
  box.innerHTML = list.map(cardHtml).join('') + (S.metaEditId ? metaFormHtml(list.find(c => c.id === S.metaEditId)) : '');
}
function cardHtml(c) {
  const url = '/slides/' + encodeURIComponent(c.id) + '/index.html';
  const diag = c.diagnostics || {};
  const grp = groupOf(c);
  const tags = Array.isArray(c.tags) ? c.tags : [];
  const meta = [];
  meta.push('来源：' + esc((c.source && (c.source.rel || c.source.name)) || '（JSON 编辑生成）'));
  meta.push('模板：' + esc((c.template && c.template.name) || ''));
  meta.push('页数：' + (c.pages || 0));
  const editInfo = [];
  if (c.editCount) editInfo.push('查找替换 ' + c.editCount + ' 条');
  if (c.fieldEditCount) editInfo.push('字段重建 ' + c.fieldEditCount + ' 次');
  meta.push('修改：' + (c.editsCount || 0) + ' 次' + (editInfo.length ? '（' + editInfo.join('，') + '）' : ''));
  meta.push('生成：' + esc(fmtTime(c.createdAt)));
  if (c.updatedAt && c.updatedAt !== c.createdAt) meta.push('最后修改：' + esc(fmtTime(c.updatedAt)));
  const flags = [];
  if (diag.hint) flags.push('<span class="sl-flag is-warn" title="解析时的提示">提示 ' + diag.hint + '</span>');
  if (c.source && c.source.sha256) flags.push('<span class="sl-flag" title="生成时的脚本 c 校验值：' + esc(c.source.sha256) + '">sha256 ' + esc(c.source.sha256.slice(0, 8)) + '</span>');
  if (c.zipBytes) flags.push('<span class="sl-flag" title="deck.zip（双击可解压分发）">zip ' + esc(fmtSize(c.zipBytes)) + '</span>');
  return '<div class="sl-card' + (c.id === S.lastGeneratedId ? ' is-new' : '') + (S.metaEditId === c.id ? ' is-meta-edit' : '') + '" data-id="' + esc(c.id) + '">'
    + '<div class="sl-card-head"><span class="sl-card-title" title="' + esc(c.title) + '">' + esc(c.title || c.id) + '</span><span class="fw-spacer"></span>'
    + (grp ? '<span class="sl-card-group" title="分组（manifest.json）">' + esc(grp) + '</span>' : '')
    + '<span class="sl-card-tpl" title="' + esc(c.template && c.template.id) + '">' + esc((c.template && c.template.name) || '') + '</span></div>'
    + (c.subtitle ? '<div class="sl-card-sub" title="' + esc(c.subtitle) + '">' + esc(c.subtitle) + '</div>' : '')
    + (tags.length ? '<div class="sl-card-tags">' + tags.map(t => '<span class="sl-tag" title="标签">#' + esc(t) + '</span>').join('') + '</div>' : '')
    + '<div class="sl-card-meta">' + meta.map(x => '<span>' + x + '</span>').join('') + '</div>'
    + (flags.length ? '<div class="sl-card-flags">' + flags.join('') + '<span class="sl-flag" title="交付物目录">' + esc(c.id) + '</span></div>' : '')
    + '<div class="sl-card-actions">'
    + '<button type="button" class="fw-btn" data-act="preview" title="在新标签页打开交付物">预览</button>'
    + '<button type="button" class="fw-btn" data-act="fields" title="按字段编辑：标题 / 要点 / 数据 / 对比 / 时间线 / 备注 / 版式，保存后服务端重建 deck（旧版备份到 backups/slides/）">字段编辑</button>'
    + '<button type="button" class="fw-btn" data-act="edit" title="打开交付物并展开“字段修改”（只改文字；保存到 data/edits.json，任何浏览器打开都生效）">编辑</button>'
    + '<button type="button" class="fw-btn" data-act="meta" title="设置分组 / 标签（写入交付物 manifest.json，原 manifest 备份到 backups/slides/）">分组/标签</button>'
    + '<button type="button" class="fw-btn" data-act="zip" title="按 deck/ 现有文件重新打包 deck.zip">重新打包 zip</button>'
    + '<button type="button" class="fw-btn" data-act="folder" title="在运行服务的电脑上打开交付物目录">打开目录</button>'
    + '<button type="button" class="fw-btn' + (confirmDelete ? ' fw-btn-danger' : '') + '" data-act="delete" title="移到 backups/slides/（可恢复）">' + (confirmDelete ? '确认删除？' : '删除') + '</button>'
    + '</div></div>';
}
// 卡片下方的内联编辑条（不弹 prompt，iframe 内更稳）
function metaFormHtml(c) {
  if (!c) return '';
  const grp = groupOf(c);
  const names = (S.groups && S.groups.groups || []).map(g => g.name);
  if (grp && names.indexOf(grp) < 0) names.push(grp);
  const opts = ['<option value="">（未分组）</option>'].concat(names.map(n => '<option value="' + esc(n) + '"' + (n === grp ? ' selected' : '') + '>' + esc(n) + '</option>'))
    .concat(['<option value="__new__">＋ 新建分组…</option>']).join('');
  return '<div class="sl-meta-form" data-id="' + esc(c.id) + '">'
    + '<label>分组<span class="sl-meta-row"><select id="slMetaGroup">' + opts + '</select><input type="text" id="slMetaGroupNew" maxlength="40" autocomplete="off" placeholder="新分组名" hidden></span></label>'
    + '<label>标签<input type="text" id="slMetaTags" maxlength="200" autocomplete="off" value="' + esc((c.tags || []).join(', ')) + '" placeholder="逗号分隔，最多 8 个"></label>'
    + '<span class="fw-spacer"></span><span class="ds-muted" id="slMetaMsg"></span>'
    + '<button type="button" class="fw-btn" data-act="meta-cancel">取消</button>'
    + '<button type="button" class="fw-btn" data-act="meta-save">保存</button></div>';
}
async function saveMeta(card) {
  const id = typeof card === 'string' ? card : (card && card.dataset ? card.dataset.id : '');
  const form = document.querySelector('.sl-meta-form[data-id="' + id.replace(/"/g, '') + '"]');
  if (!form) return;
  const group = form.querySelector('#slMetaGroup').value.trim();
  const groupNew = form.querySelector('#slMetaGroupNew');
  const groupValue = group === '__new__' ? (groupNew ? groupNew.value.trim() : '') : group;
  if (group === '__new__' && !groupValue) { form.querySelector('#slMetaMsg').textContent = '✗ 请输入新分组名'; if (groupNew) groupNew.focus(); return; }
  const tags = form.querySelector('#slMetaTags').value.trim();
  const btn = form.querySelector('[data-act="meta-save"]');
  btn.disabled = true;
  try {
    await postJson('/api/slide/meta', { id: id, group: groupValue, tags: tags });
    S.metaEditId = '';
    const tagList = tags.split(/[,，;；]/).map(s => s.trim()).filter(Boolean).filter((t, i, a) => a.indexOf(t) === i);
    toast('已保存：' + (groupValue || '未分组') + (tagList.length ? ' · #' + tagList.join(' #') : ''));
    await loadLibrary();
  } catch (err) { form.querySelector('#slMetaMsg').textContent = '✗ ' + (err.message || err); btn.disabled = false; }
}
async function onCardClick(e) {
  const btn = e.target.closest && e.target.closest('button[data-act]');
  // 2026-12-27：分组/标签表单是卡片后面的兄弟节点（不在 .sl-card 内），先处理表单按钮
  const metaForm = e.target.closest && e.target.closest('.sl-meta-form');
  if (metaForm && btn) {
    if (btn.dataset.act === 'meta-cancel') { S.metaEditId = ''; renderLibrary(); return; }
    if (btn.dataset.act === 'meta-save') { await saveMeta(metaForm.dataset.id); return; }
  }
  const card = e.target.closest && e.target.closest('.sl-card');
  if (!btn || !card) return;
  const id = card.dataset.id;
  const url = '/slides/' + encodeURIComponent(id) + '/index.html';
  const act = btn.dataset.act;
  if (act !== 'delete') { if (confirmDelete) { confirmDelete = false; renderLibrary(); } }
  if (act === 'meta') { S.metaEditId = id; renderLibrary(); const inp = document.querySelector('.sl-meta-form[data-id="' + id + '"] #slMetaTags'); if (inp) { try { inp.focus({ preventScroll: true }); } catch (_) { inp.focus(); } } return; }
  if (act === 'meta-cancel') { S.metaEditId = ''; renderLibrary(); return; }
  if (act === 'meta-save') { await saveMeta(card); return; }
  if (act === 'preview') { window.open(url, '_blank', 'noopener'); return; }
  if (S.metaEditId) { S.metaEditId = ''; }
  if (act === 'fields') { openFields(id); return; }
  if (act === 'edit') { window.open(url + '?edit=1', '_blank', 'noopener'); return; }
  if (act === 'zip') {
    btn.disabled = true;
    try {
      const r = await postJson('/api/slide/export-zip', { id });
      toast('已重新打包：' + fmtSize(r.bytes));
      await loadLibrary();
    } catch (err) { toast('打包失败：' + (err.message || err)); btn.disabled = false; }
    return;
  }
  if (act === 'folder') {
    btn.disabled = true;
    try {
      const r = await postJson('/api/slide/reveal', { id });
      toast(r.remote ? (r.message || '已在运行服务的电脑上打开') : '已打开：' + r.path);
    } catch (err) { toast('打开失败：' + (err.message || err)); }
    finally { btn.disabled = false; }
    return;
  }
  if (act === 'delete') {
    if (!confirmDelete) {
      confirmDelete = true;
      renderLibrary();
      setTimeout(() => { if (confirmDelete) { confirmDelete = false; renderLibrary(); } }, 4000);
      return;
    }
    confirmDelete = false;
    try {
      const r = await postJson('/api/slide/delete', { id });
      setStatus('已删除（备份）：' + r.backup);
      toast('已移到备份：' + r.backup);
      await loadLibrary();
    } catch (err) { toast('删除失败：' + (err.message || err)); renderLibrary(); }
  }
}
function onCardKey(e) {
  const form = e.target.closest && e.target.closest('.sl-meta-form');
  if (!form) return;
  if (e.key === 'Enter') { e.preventDefault(); saveMeta(form); }
  else if (e.key === 'Escape') { e.stopPropagation(); S.metaEditId = ''; renderLibrary(); }
}
export { templateName };
