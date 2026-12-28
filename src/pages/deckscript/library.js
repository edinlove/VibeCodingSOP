// 2026-12-25 DeckScript 页签 ②“面向对象场景库”：布局与交互参考 Library / 框架管理。
// 数据：<数据目录>/vcsop/deckscript/scenarios/<id>.json（GET/POST /api/deckscript/scenarios）；
// 分组 / 标签 / 来源名称 / 卡片显示来自 /api/deckscript/scenarios 返回的 config（设置 → 配置 → 场景库分组&标签）。
// 所有写操作由服务端先备份到 backups/deckscript/，再原子写入。
import { S, SOURCE_IDS, $, esc, toast, readJson, postJson, splitList, splitLines, sourceLabel } from './state.js';
import { renderScenarioOptions, useScenario, overrideCount } from './editor.js';

const LIST_FIELDS = ['concerns', 'questions', 'narrative', 'focus', 'condense', 'omit', 'keep', 'mustInclude', 'mustExclude', 'evidence', 'highlight', 'checks'];
const TAIL = { id: '__other', name: '其他' };

// 第 17 批：编辑只提交变更字段；服务端再按白名单合并，未编辑的原值完全不动。
export function scenarioEditPatch(sc, before) {
  const patch = { id: sc.id };
  const keys = ['name', 'group', 'tags', 'description', 'enabled', 'favorite', 'questions', 'narrative', 'focus', 'condense', 'omit', 'keep', 'mustInclude', 'mustExclude', 'evidence', 'highlight', 'notes', 'depth', 'checks'];
  for (const k of keys) {
    const old = before && before[k] !== undefined ? before[k] : (Array.isArray(sc[k]) ? [] : typeof sc[k] === 'boolean' ? true : '');
    if (JSON.stringify(sc[k]) !== JSON.stringify(old)) patch[k] = sc[k];
  }
  for (const [k, keys] of [['audience', ['roles', 'concerns']], ['purpose', ['goal', 'outcome']]]) {
    const oldObj = before && before[k] ? before[k] : {};
    const delta = {};
    for (const key of keys) if (JSON.stringify(sc[k][key]) !== JSON.stringify(oldObj[key] === undefined ? (key === 'concerns' ? [] : '') : oldObj[key])) delta[key] = sc[k][key];
    if (Object.keys(delta).length) patch[k] = delta;
  }
  // 没有编辑结构 JSON 时不能把它当成“删除 output”；留空才显式清除已有结构。
  if (sc.output !== undefined && JSON.stringify(sc.output) !== JSON.stringify(before && before.output)) patch.output = sc.output;
  return patch;
}
const DEPTH_LABEL = {  concise: '精炼', standard: '标准', detailed: '详尽', expand: '拓展' };
const NOTES_LABEL = { speaker: '讲稿备注', qa: 'Q&A 预案', none: '不写备注' };

export async function loadScenarios() {
  $('dsLibrary').innerHTML = '<div class="empty-state">正在加载场景…</div>';
  try {
    const r = await readJson('/api/deckscript/scenarios?_=' + Date.now());
    applyData(r);
  } catch (e) {
    $('dsLibrary').innerHTML = '<div class="empty-state">' + esc(e.message || e) + '</div>';
  }
}
function applyData(r) {
  if (r && r.config) S.config = r.config;
  if (r && Array.isArray(r.scenarios)) S.scenarios = r.scenarios;
  applyDisplay();
  populateFilters();
  render();
  renderScenarioOptions();
  updateLibrarySummary();
}
function applyDisplay() {
  const d = S.config.display || { showDisabled: false, perRow: 3 };
  $('dsShowDisabled').checked = d.showDisabled === true;
  $('dsLibrary').style.setProperty('--ds-cols', String([2, 3, 4].includes(Number(d.perRow)) ? Number(d.perRow) : 3));
}
function populateFilters() {
  const g = $('dsFilterGroup'), cur = g.value;
  g.innerHTML = '<option value="">全部分组</option>' + configGroups().map(x => '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>').join('') + '<option value="' + TAIL.id + '">' + TAIL.name + '</option>';
  g.value = cur;
  const s = $('dsFilterSource'), curS = s.value;
  s.innerHTML = '<option value="">全部来源</option>' + SOURCE_IDS.map(id => '<option value="' + id + '">' + esc(sourceLabel(id)) + '</option>').join('');
  s.value = curS;
  const tags = new Set(S.config.tags || []);
  S.scenarios.forEach(sc => (sc.tags || []).forEach(t => tags.add(t)));
  const sorted = Array.from(tags).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const t = $('dsFilterTag'), curT = t.value;
  t.innerHTML = '<option value="">全部标签</option>' + sorted.map(x => '<option value="' + esc(x) + '">' + esc(x) + '</option>').join('');
  t.value = curT;
  $('dsTagOptions').innerHTML = sorted.map(x => '<option value="' + esc(x) + '"></option>').join('');
  $('dsGroupOptions').innerHTML = configGroups().map(x => '<option value="' + esc(x.name) + '"></option>').join('');
}
function updateLibrarySummary() {
  const n = S.scenarios.length;
  const off = S.scenarios.filter(s => s.enabled === false).length;
  $('dsSummary').textContent = '阶段 B · 场景库 ' + n + ' 个' + (off ? '（停用 ' + off + '）' : '') + ' · 全量内容脚本 a + 场景 → 面向对象内容提示词 b';
}
function configGroups() { return (S.config.groups || []).map(g => ({ id: g.id, name: g.name, tags: g.tags || [], ids: g.ids || [] })); }
function groupOf(sc) {
  if (sc.favorite) return 'fav';
  for (const g of configGroups()) {
    if (g.ids.includes(sc.id) || (sc.group && (sc.group === g.name || sc.group === g.id)) || g.tags.some(k => (sc.tags || []).includes(k))) return g.id;
  }
  return TAIL.id;
}
function matches(sc) {
  const q = $('dsSearch').value.trim().toLowerCase();
  if (sc.enabled === false && !$('dsShowDisabled').checked) return false;
  const src = $('dsFilterSource').value;
  if (src && sc.source !== src) return false;
  const g = $('dsFilterGroup').value;
  if (g && groupOf(sc) !== g) return false;
  const tag = $('dsFilterTag').value;
  if (tag && !(sc.tags || []).includes(tag)) return false;
  if (q) {
    const hay = [sc.id, sc.name, sc.group, sc.description, (sc.tags || []).join(' '), sc.audience && sc.audience.roles, sc.purpose && sc.purpose.goal].join(' ').toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}
function cardHtml(sc) {
  const off = sc.enabled === false;
  const srcCls = off ? 'source-disabled' : 'source-' + sc.source;
  const srcTxt = off ? '已停用' : sourceLabel(sc.source);
  const path = 'vcsop/deckscript/scenarios/' + sc.id + '.json';
  const stats = [];
  if (sc.questions && sc.questions.length) stats.push('关键问题 ' + sc.questions.length);
  if (sc.narrative && sc.narrative.length) stats.push('主线 ' + sc.narrative.length);
  if (sc.checks && sc.checks.length) stats.push('自检 ' + sc.checks.length);
  stats.push('篇幅 ' + (DEPTH_LABEL[sc.depth] || sc.depth));
  const canReset = sc.seedAvailable && (sc.source !== 'builtin' || sc.favorite || off);
  return '<div class="template-card fw-card ds-card' + (off ? ' is-disabled' : '') + (sc.id === S.scenarioId ? ' selected' : '') + '" data-id="' + esc(sc.id) + '">' +
    '<div class="card-header"><span class="card-title" data-act="edit" title="' + esc(sc.name) + '">' + esc(sc.name) + '</span>' +
    '<div class="card-header-right"><span class="fw-source ' + srcCls + '" title="' + esc(srcTxt + (sc.updatedAt ? '；最后修改 ' + sc.updatedAt.slice(0, 19).replace('T', ' ') : '')) + '">' + esc(srcTxt) + '</span>' +
    '<button class="fav-btn' + (sc.favorite ? ' active' : '') + '" data-act="favorite" title="收藏（置顶显示）"><img src="assets/' + (sc.favorite ? 'icon-like-done.png' : 'icon-like.png') + '" alt="收藏"></button></div></div>' +
    '<div class="fw-path" title="' + esc(path) + '">' + esc(path) + '</div>' +
    '<div class="card-meta"><span class="meta-tag">' + esc(sc.id) + '</span>' + (sc.group ? '<span class="meta-tag">' + esc(sc.group) + '</span>' : '') +
    ((sc.tags || []).map(t => '<span class="meta-tag">' + esc(t) + '</span>').join('')) + '</div>' +
    (sc.description ? '<div class="card-desc" title="' + esc(sc.description) + '">' + esc(sc.description) + '</div>' : '') +
    '<div class="fw-use" title="' + esc('受众：' + (sc.audience.roles || '') + (sc.purpose.goal ? '；目的：' + sc.purpose.goal : '')) + '">受众：' + esc(sc.audience.roles || '—') + '</div>' +
    '<div class="fw-stats">' + stats.map(x => '<span>' + esc(x) + '</span>').join('') + '</div>' +
    '<div class="card-footer"><div class="card-actions">' +
    '<button class="icon-btn" data-act="use" title="在“面向对象脚本编辑”中使用该场景"><img src="assets/icon-deck.png" alt="使用"></button>' +
    '<button class="icon-btn" data-act="edit" title="编辑场景（受众/目的/主线/焦点/压缩/忽略/保留/关键问题/自检清单；先自动备份）"><img src="assets/icon-edit-node-info.png" alt="编辑"></button>' +
    '<button class="icon-btn" data-act="duplicate" title="复制为新场景（可改 id，原场景不变）"><img src="assets/icon-copy-metadata.png" alt="复制"></button>' +
    '<button class="fw-tag-btn' + (off ? ' is-disabled' : '') + '" data-act="toggleEnabled" title="' + (off ? '启用（重新出现在脚本编辑的“场景包”列表中）' : '停用（不出现在脚本编辑的“场景包”列表中，可随时恢复）') + '" aria-label="' + (off ? '启用' : '停用') + '"><img src="assets/' + (off ? 'icon-framework-enable.png' : 'icon-framework-disable.png') + '" alt="' + (off ? '启用' : '停用') + '"></button>' +
    (canReset ? '<button class="fw-tag-btn" data-act="reset" title="恢复默认：用内置场景原文覆盖（先自动备份；同时清除收藏/停用）"><img src="assets/icon-refresh.png" alt="恢复默认"></button>' : '') +
    '</div></div></div>';
}
export function render() {
  const all = S.scenarios;
  const list = all.filter(matches);
  $('dsFilterCount').textContent = list.length !== all.length ? '显示 ' + list.length + ' / ' + all.length : '';
  if (!all.length) {
    $('dsLibrary').innerHTML = '<div class="empty-state">场景库为空。点“新建场景”，或在设置 → 配置 → 场景库分组&标签恢复默认后刷新（内置场景保存在 vcsop/deckscript/scenarios/）。</div>';
    return;
  }
  if (!list.length) { $('dsLibrary').innerHTML = '<div class="empty-state">没有匹配的场景，请调整筛选条件</div>'; return; }
  const groups = [{ id: 'fav', name: '常用' }].concat(configGroups(), [TAIL]);
  const by = new Map(groups.map(g => [g.id, []]));
  list.forEach(sc => { const g = groupOf(sc); if (!by.has(g)) by.set(g, []); by.get(g).push(sc); });
  let html = '';
  groups.forEach(g => {
    const items = by.get(g.id);
    if (!items || !items.length) return;
    items.sort((a, b) => (b.favorite - a.favorite) || a.name.localeCompare(b.name, 'zh-CN'));
    const collapsed = S.collapsed.has(g.id);
    html += '<div class="template-group"><div class="group-header' + (collapsed ? ' collapsed' : '') + '" data-group="' + esc(g.id) + '">' +
      '<img class="group-type-icon" src="assets/icon-template-typegroup.png" alt="">' +
      '<span class="group-name">' + esc(g.name) + '</span><span class="group-count has-items">' + items.length + '</span>' +
      '<span class="group-toggle"><img class="group-toggle-icon" src="assets/icon-template-expand-' + (collapsed ? 'down' : 'up') + '.png" alt=""></span></div>' +
      '<div class="group-content' + (collapsed ? ' hidden' : '') + '">' + items.map(cardHtml).join('') + '</div></div>';
  });
  $('dsLibrary').innerHTML = html;
}

// ---------- 卡片操作 ----------
// 2A：改的是当前正在用的场景 → 保留覆盖（useScenario keepOv）；顺带 toast 说明
// 2026-12-28 第 11 批 CDP：quiet=true 时只返回保留的覆盖数，由调用方拼进自己的提示（否则提示会被后面的“已保存场景”覆盖）
function keepCurrentOverrides(sc, quiet) {
  if (!sc || S.scenarioId !== sc.id) return 0;
  const n = overrideCount();
  useScenario(S.scenarioId, { keepOv: true });
  if (n && !quiet) toast('已更新场景「' + sc.name + '」：本次 ' + n + ' 项覆盖已保留（场景默认已更新，未覆盖的项按新默认）', 6000);
  return n;
}
async function postScenario(body, okMsg) {
  try {
    const r = await postJson('/api/deckscript/scenarios', body);
    applyData(r);
    // 2026-12-28 第 11 批（2A）：编辑 / 重置的正是当前场景 → 保留本次覆盖（不静默清除用户的手工修改）
    keepCurrentOverrides(r.scenario);
    if (okMsg) toast(okMsg);
    return r;
  } catch (e) {
    toast('操作失败：' + (e.message || e), 4500);
    return null;
  }
}
async function onCardAct(btn) {
  const card = btn.closest('.ds-card');
  if (!card) return;
  const sc = S.scenarios.find(s => s.id === card.dataset.id);
  if (!sc) return;
  const act = btn.dataset.act;
  if (act === 'favorite') return postScenario({ action: 'meta', id: sc.id, favorite: !sc.favorite }, sc.favorite ? '已取消收藏' : '已收藏（置顶显示）');
  if (act === 'toggleEnabled') return postScenario({ action: 'meta', id: sc.id, enabled: sc.enabled === false }, sc.enabled === false ? '已启用：' + sc.name : '已停用：' + sc.name);
  if (act === 'use') { window.dispatchEvent(new CustomEvent('ds:use-scenario', { detail: { id: sc.id } })); return; }
  if (act === 'edit') return openEditor(sc, 'edit');
  if (act === 'duplicate') return openEditor(sc, 'duplicate');
  if (act === 'reset') {
    if (!window.confirm('恢复默认：用内置场景原文覆盖「' + sc.name + '」（' + sc.id + '）？\n当前文件会先备份到 backups/deckscript/，收藏/停用状态同时清除。')) return;
    const r = await postScenario({ action: 'reset', id: sc.id }, '已恢复默认：' + sc.name);
    keepCurrentOverrides(r && r.scenario, true);
  }
}

// ---------- 编辑弹窗 ----------
function freshScenario() {
  return {
    id: '', name: '新场景', group: '', tags: [], description: '', enabled: true, favorite: false,
    audience: { roles: '', concerns: [] }, purpose: { goal: '', outcome: '' },
    questions: [], narrative: [], focus: [], condense: [], omit: [], keep: [], mustInclude: [], mustExclude: [], evidence: [], highlight: [],
    notes: 'speaker', depth: 'standard', checks: []
  };
}
function freeId(base) {
  const used = new Set(S.scenarios.map(s => s.id));
  let id = base, n = 2;
  while (used.has(id)) { id = base + '-' + n; n++; }
  return id;
}
export function openEditor(sc, mode) {
  const data = mode === 'create' ? freshScenario() : JSON.parse(JSON.stringify(sc));
  if (mode === 'duplicate') { data.id = freeId(sc.id + '-copy'); data.name = (sc.name + '（副本）').slice(0, 80); data.favorite = false; }
  S.editing = { mode, id: sc ? sc.id : '', data };
  $('dsEditTitle').textContent = mode === 'create' ? '新建场景' : mode === 'duplicate' ? '复制场景' : '编辑场景';
  $('dsEditName').value = data.name || '';
  $('dsEditId').value = data.id || '';
  $('dsEditId').readOnly = mode === 'edit';
  $('dsEditId').title = mode === 'edit' ? '编辑已有场景时 id 不能改（改名 id 请用“复制”）' : '小写字母、数字、点、下划线、短横线；保存为 vcsop/deckscript/scenarios/<id>.json';
  $('dsEditGroup').value = data.group || '';
  $('dsEditTags').value = (data.tags || []).join('，');
  $('dsEditDesc').value = data.description || '';
  $('dsEditRoles').value = (data.audience && data.audience.roles) || '';
  $('dsEditDepth').value = data.depth || 'standard';
  $('dsEditConcerns').value = (data.audience && data.audience.concerns || []).join('\n');
  $('dsEditGoal').value = (data.purpose && data.purpose.goal) || '';
  $('dsEditOutcome').value = (data.purpose && data.purpose.outcome) || '';
  $('dsEditQuestions').value = (data.questions || []).join('\n');
  $('dsEditNarrative').value = (data.narrative || []).join('\n');
  $('dsEditFocus').value = (data.focus || []).join('\n');
  $('dsEditCondense').value = (data.condense || []).join('\n');
  $('dsEditOmit').value = (data.omit || []).join('\n');
  $('dsEditKeep').value = (data.keep || []).join('\n');
  $('dsEditMustInclude').value = (data.mustInclude || []).join('\n');
  $('dsEditMustExclude').value = (data.mustExclude || []).join('\n');
  $('dsEditEvidence').value = (data.evidence || []).join('\n');
  $('dsEditHighlight').value = (data.highlight || []).join('\n');
  $('dsEditNotes').value = data.notes || 'speaker';
  $('dsEditChecks').value = (data.checks || []).join('\n');
  $('dsEditOutput').value = data.output ? JSON.stringify(data.output, null, 2) : '';
  $('dsEditEnabled').checked = data.enabled !== false;
  $('dsEditFavorite').checked = data.favorite === true;
  const ro = $('dsEditReadonly');
  if (mode === 'edit') {
    ro.innerHTML =
      '<div class="fw-edit-row"><span class="fw-edit-key">来源</span><span class="fw-edit-val">' + esc(sourceLabel(sc.source)) + '</span></div>' +
      '<div class="fw-edit-row"><span class="fw-edit-key">路径</span><span class="fw-edit-val" title="' + esc('vcsop/deckscript/scenarios/' + sc.id + '.json') + '">' + esc('vcsop/deckscript/scenarios/' + sc.id + '.json') + '</span></div>' +
      (sc.updatedAt ? '<div class="fw-edit-row"><span class="fw-edit-key">修改于</span><span class="fw-edit-val">' + esc(sc.updatedAt.slice(0, 19).replace('T', ' ')) + '</span></div>' : '');
  } else if (mode === 'duplicate') {
    ro.innerHTML = '<div class="fw-edit-row"><span class="fw-edit-key">复制自</span><span class="fw-edit-val">' + esc(sc.name + '（' + sc.id + '）') + '</span></div><div class="fw-edit-row"><span class="fw-edit-key">新路径</span><span class="fw-edit-val">vcsop/deckscript/scenarios/&lt;新 id&gt;.json</span></div>';
  } else {
    ro.innerHTML = '<div class="fw-edit-row"><span class="fw-edit-key">说明</span><span class="fw-edit-val">新场景来源 = 自定义；只优化“内容本身”（受众、主线、焦点、压缩、忽略、保留），不写语言/语气/页数。</span></div>';
  }
  $('dsEditReset').style.display = mode === 'edit' && sc.seedAvailable ? '' : 'none';
  $('dsEditNote').textContent = '字段说明：关键问题 = 面向对象的内容脚本 c 必须能回答的问题；焦点议题 = 展开为亮点；压缩为一句 = 保留但一句带过；默认忽略 = 本次不出现；必须保留 = 压缩/忽略时也不能丢的事实与来源。保存前自动备份到 backups/deckscript/。';
  $('dsEditMsg').textContent = '';
  $('dsEditOverlay').style.display = 'flex';
  setTimeout(() => $('dsEditName').focus(), 30);
}
export function isEditOpen() { const o = $('dsEditOverlay'); return !!o && o.style.display !== 'none'; }
export function closeEdit() { $('dsEditOverlay').style.display = 'none'; S.editing = null; }
function collectEdit() {
  const g = id => $(id).value;
  const sc = {
    id: g('dsEditId').trim(), name: g('dsEditName'), group: g('dsEditGroup'),
    tags: splitList(g('dsEditTags')), description: g('dsEditDesc'),
    audience: { roles: g('dsEditRoles'), concerns: splitLines(g('dsEditConcerns')) },
    purpose: { goal: g('dsEditGoal'), outcome: g('dsEditOutcome') },
    notes: g('dsEditNotes'), depth: g('dsEditDepth'),
    enabled: $('dsEditEnabled').checked, favorite: $('dsEditFavorite').checked
  };
  LIST_FIELDS.forEach(k => { sc[k] = splitLines(g('dsEdit' + k.charAt(0).toUpperCase() + k.slice(1))); });
  const outputText = g('dsEditOutput');
  if (typeof outputText === 'string' && outputText.trim()) {
    try { sc.output = JSON.parse(outputText); } catch (e) { sc.outputInvalid = '输出结构 JSON 格式错误：' + e.message; }
  } else if (typeof S !== 'undefined' && S.editing && S.editing.data.output) sc.output = null;
  // 第 17 批：所有列表都按“每行一项”读取；逗号/分号属于正文，不能作为分隔符。
  return sc;
}
async function saveEdit() {
  if (!S.editing) return;
  const sc = collectEdit();
  const msg = $('dsEditMsg');
  if (sc.outputInvalid) { msg.textContent = sc.outputInvalid; return; }
  if (sc.output != null && (!sc.output || typeof sc.output !== 'object' || Array.isArray(sc.output))) { msg.textContent = '输出结构必须是 JSON 对象（留空 = 自动推断）'; return; }
  delete sc.outputInvalid;
  if (!sc.name) { msg.textContent = '场景名称不能为空'; return; }
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(sc.id)) { msg.textContent = 'ID 只能包含小写字母、数字、点、下划线、短横线，且以字母或数字开头'; return; }
  if (!sc.audience.roles) { msg.textContent = '受众不能为空（描述面向谁做这次内容）'; return; }
  const mode = S.editing.mode;
  const scenario = mode === 'edit' ? scenarioEditPatch(sc, S.editing.data) : sc;
  if (mode === 'edit' && !Object.keys(scenario).length) { msg.textContent = '没有修改，无需保存'; return; }
  const btn = $('dsEditSave');
  btn.disabled = true;
  try {
    const action = mode === 'edit' ? 'save' : 'create';
    const r = await postJson('/api/deckscript/scenarios', { action, scenario });
    applyData(r);
    const kept = keepCurrentOverrides(r.scenario, true);
    toast((mode === 'edit' ? '已保存场景：' : mode === 'duplicate' ? '已复制为：' : '已新建场景：') + r.scenario.name + '（' + r.scenario.id + '）' +
      (kept ? '；本次 ' + kept + ' 项覆盖已保留（未覆盖的项按新默认）' : ''), kept ? 6000 : undefined);
    closeEdit();
  } catch (e) {
    msg.textContent = e.status === 409 ? '场景 ID 已存在，请换一个' : ('保存失败：' + (e.message || e));
  } finally {
    btn.disabled = false;
  }
}
async function resetFromEdit() {
  const sc = S.scenarios.find(s => s.id === S.editing.id);
  if (!sc) return;
  if (!window.confirm('恢复默认：用内置场景原文覆盖「' + sc.name + '」？\n当前文件会先备份到 backups/deckscript/。')) return;
  const r = await postScenario({ action: 'reset', id: sc.id }, '已恢复默认：' + sc.name);
  const kept = keepCurrentOverrides(r && r.scenario, true);
  if (r) { closeEdit(); openEditor(r.scenario, 'edit'); if (kept) toast('已恢复默认：' + sc.name + '；本次 ' + kept + ' 项覆盖已保留', 6000); }
}

export function initLibrary() {
  // 2026-12-28 第 11 批（3A）：“场景配置 → 编辑场景”按钮（editor.js renderDetail 里 dispatch）
  window.addEventListener('ds:edit-scenario', e => {
    const id = e.detail && e.detail.id;
    const sc = S.scenarios.find(s => s.id === id);
    if (sc) openEditor(sc, 'edit');
  });
  ['dsSearch', 'dsFilterGroup', 'dsFilterSource', 'dsFilterTag', 'dsShowDisabled'].forEach(id => $(id).addEventListener('input', render));
  $('dsSearch').addEventListener('input', render);
  $('dsClearFilter').addEventListener('click', () => { $('dsSearch').value = ''; $('dsFilterGroup').value = ''; $('dsFilterSource').value = ''; $('dsFilterTag').value = ''; render(); });
  $('dsNewScenario').addEventListener('click', () => openEditor(null, 'create'));
  $('dsLibrary').addEventListener('click', e => {
    const h = e.target.closest('.group-header');
    if (h) {
      const id = h.dataset.group;
      if (S.collapsed.has(id)) S.collapsed.delete(id); else S.collapsed.add(id);
      render();
      return;
    }
    const btn = e.target.closest('[data-act]');
    if (btn) onCardAct(btn);
  });
  $('dsEditClose').addEventListener('click', closeEdit);
  $('dsEditCancel').addEventListener('click', closeEdit);
  $('dsEditSave').addEventListener('click', saveEdit);
  $('dsEditReset').addEventListener('click', resetFromEdit);
  $('dsEditOverlay').addEventListener('mousedown', e => { if (e.target === $('dsEditOverlay')) closeEdit(); });
}
