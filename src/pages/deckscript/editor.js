// 2026-12-25 DeckScript 页签 ①“面向对象脚本编辑”：场景配置 + 内容策略覆盖 + 生成/预览/保存。
// 输入：工作目录中勾选的全量内容脚本 a + 场景库中的一份场景 + 本页修改；
// 输出（b）：POST /api/deckscript/generate，写 <面向对象脚本工作目录>/<a基名>-面向对象-<场景id>-<YYYYMMDD-HHmmss>.md。
// VCSOP 组装 b；调用大模型生成 c 的任务独立于预览 / 页签生命周期，由 ② 实时生成持久化。
import { S, POLICY_FIELDS, POLICY_GROUPS, OV_LABELS, POLICY_TEXT_KEYS, scenarioDefault, $, esc, toast, postJson, splitLines, extOf, baseName, formatStampDate, copyText, EMBED_EXTS, currentScenario, sourceLabel, readJson } from './state.js';
import { updateStats, loadTree, loadTempTree, renderTree, renderSelectedList } from './tree.js';
// 2026-12-28 第 11 批（4C）：删除“目标模型”（src/core/modelHint.js 已删除），只有“文本模型”
// 2026-12-27 第 9 批（D-2）：调用大模型生成 c（多份 b 逐段生成 + 合并调用，只合并不改写；Slide 解析只提示）
import { fetchLlmStatus, fillAccountSelect, bindAccountSelect, llmStateText, accountLabel, buildCStages, C_HTML_NOTE, runStages, fillActualModel, checkGenerationInfo, fmtChars as llmChars } from '../../core/llmRun.js';
import { getTask, getTasks, getActiveTask, taskActive, taskTime, upsertTask } from './tasks.js';

const DEPTH_LABEL = {  concise: '精炼', standard: '标准', detailed: '详尽', expand: '拓展' };
const NOTES_LABEL = { speaker: '讲稿备注', qa: 'Q&A 预案', none: '不写备注' };
const v = id => { const el = $(id); return el ? String(el.value || '').trim() : ''; };

// ---------- 选择 → 源文件 ----------
export function onSelectionChanged() {
  const files = Array.from(S.selected.values()).filter(x => x.type === 'file');
  const keep = new Map();
  files.forEach(f => {
    const old = S.srcSel.get(f.path);
    keep.set(f.path, old || { on: true, mode: 'auto' });
  });
  S.srcSel = keep;
  renderSourceList();
  updateStats();
  updateGenStats();
}
function renderSourceList() {
  const box = $('dsSourceList');
  const files = Array.from(S.srcSel.entries()).sort((a, b) => a[0].localeCompare(b[0], 'zh-CN'));
  if (!files.length) {
    box.innerHTML = '<div class="ds-muted">尚未勾选任何文件：请在上方工作目录中勾选全量内容脚本 a（md / txt / html 内嵌；pdf 等按附件引用）</div>';
    return;
  }
  box.innerHTML = '';
  files.forEach(([path, st]) => {
    const it = S.selected.get(path) || {};
    const ext = extOf(it.name || path);
    const embeddable = EMBED_EXTS.includes(ext);
    const row = document.createElement('div');
    row.className = 'ds-src-row';
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = st.on; cb.className = 'ds-src-check';
    cb.title = '勾选 = 作为全量内容脚本 a 放进 b；不勾选 = 只作为附件路径列入 b（生成 c 时另附）';
    cb.addEventListener('change', () => { st.on = cb.checked; renderSourceRowState(row, st, embeddable); updateGenStats(); });
    const name = document.createElement('span');
    name.className = 'ds-src-name'; name.textContent = path; name.title = (it.abs || path);
    const mode = document.createElement('select');
    mode.className = 'ds-src-mode';
    if (!embeddable) {
      mode.innerHTML = '<option value="reference">附件引用</option>';
      st.mode = 'reference';
    } else {
      mode.innerHTML = '<option value="auto">自动（内嵌正文）</option><option value="embed">内嵌正文</option><option value="reference">附件引用</option>';
      if (st.mode === 'reference') st.mode = 'reference'; else st.mode = st.mode === 'embed' ? 'embed' : 'auto';
      mode.value = st.mode;
    }
    mode.title = embeddable ? '自动：md / txt / html 内嵌正文（html 转 Markdown）；附件引用：b 只写路径' : '该格式不做文本解析：b 中按附件引用列出';
    mode.addEventListener('change', () => { st.mode = mode.value; });
    const size = document.createElement('span');
    size.className = 'ds-src-size';
    size.textContent = it.size ? fmtChars(it.size) : '';
    row.appendChild(cb); row.appendChild(name); row.appendChild(mode); row.appendChild(size);
    renderSourceRowState(row, st, embeddable);
    box.appendChild(row);
  });
}
function fmtChars(n) { return n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
// b 的篇幅按字符数显示（与“分段上限 30000 字符”同一单位）
function fmtCount(n) { n = Number(n) || 0; return n >= 10000 ? (n / 10000).toFixed(1) + ' 万字' : n + ' 字'; }
function renderSourceRowState(row, st, embeddable) {
  row.classList.toggle('is-off', !st.on);
  row.title = embeddable ? '' : 'pdf 等格式：b 中只列附件路径，不内嵌正文';
}
export function selectedSources() {
  return Array.from(S.srcSel.entries()).filter(([k, st]) => st.on && S.selected.has(k));
}

// ---------- 场景（第 11 批 3A：场景包选择，仿 Prompt 页“Prompt 包”：筛选 + 单选列表 + 当前场景摘要） ----------
// 2A：场景库字段与页面覆盖一一对应（16 项，见 state.js POLICY_GROUPS）。规则：
//   不勾“覆盖” = 用场景默认；勾上 = 本次覆盖（文本框留空 = 本次“无”，不回退到场景值）；只作用于本次生成，不写回场景库。
//   切换场景时若已有覆盖 → 确认后清除（编辑当前场景 / 重置当前场景 → 保留覆盖）。
const TAIL_GROUP = { id: '__other', name: '未分组' };
export function scenarioFilterGroups() {
  return [{ id: 'fav', name: '常用' }].concat((S.config.groups || []).map(g => ({ id: g.id, name: g.name, ids: g.ids || [], tags: g.tags || [] })), [TAIL_GROUP]);
}
export function scenarioGroupOf(sc) {
  if (!sc) return TAIL_GROUP.id;
  if (sc.favorite) return 'fav';
  for (const g of scenarioFilterGroups()) {
    if (g.id === 'fav' || g.id === TAIL_GROUP.id) continue;
    if ((g.ids || []).includes(sc.id) || (sc.group && (sc.group === g.name || sc.group === g.id)) || (g.tags || []).some(k => (sc.tags || []).includes(k))) return g.id;
  }
  return TAIL_GROUP.id;
}
function scenarioGroupName(sc) { const g = scenarioFilterGroups().find(x => x.id === scenarioGroupOf(sc)); return (g && g.name) || ''; }
// 纯函数：按筛选条件过滤（名称 / ID / 标签 / 描述 / 受众 / 目的），常用置顶
export function filterScenarioList(list, f) {
  f = f || {};
  const q = String(f.q || '').trim().toLowerCase();
  return (list || []).filter(sc => {
    if (!sc || sc.enabled === false && !f.showDisabled) return false;
    if (f.fav && !sc.favorite) return false;
    if (f.group && scenarioGroupOf(sc) !== f.group) return false;
    if (f.tag && !(sc.tags || []).includes(f.tag)) return false;
    if (q) {
      const hay = [sc.id, sc.name, sc.group, sc.description, (sc.tags || []).join(' '), sc.audience && sc.audience.roles, sc.purpose && sc.purpose.goal].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => (b.favorite - a.favorite) || String(a.name).localeCompare(String(b.name), 'zh-CN'));
}
export function overrideCount() { return Object.keys(S.policyOv || {}).length; }
function overrideLabels() { return Object.keys(S.policyOv || {}).filter(k => OV_LABELS[k]).map(k => OV_LABELS[k]); }
function scenarioTip(sc) {
  const L = [sc.name + '（' + sc.id + '）'];
  L.push('来源：' + sourceLabel(sc.source) + ' · 分组：' + (scenarioGroupName(sc) || '—') + (sc.tags && sc.tags.length ? ' · 标签：' + sc.tags.join('、') : ''));
  if (sc.description) L.push(sc.description);
  L.push('受众：' + (sc.audience.roles || '—'));
  L.push('目的：' + (sc.purpose.goal || '—'));
  if (sc.narrative && sc.narrative.length) L.push('主线（' + sc.narrative.length + '）：' + sc.narrative.join(' → '));
  L.push('关键问题 ' + ((sc.questions || []).length) + ' · 必须包含 ' + ((sc.mustInclude || []).length) + ' · 必须排除 ' + ((sc.mustExclude || []).length));
  L.push('篇幅：' + (DEPTH_LABEL[sc.depth] || sc.depth) + ' · 备注：' + (NOTES_LABEL[sc.notes] || sc.notes));
  L.push(sc.enabled === false ? '（已停用：启用后才能使用）' : '单击选中；切换时会提示是否清除“本次覆盖”');
  return L.join('\n');
}
function pickerFilter() {
  return { q: v('dsSpSearch'), group: v('dsSpGroup'), tag: v('dsSpTag'), fav: !!($('dsSpFav') && $('dsSpFav').checked), showDisabled: !!($('dsSpDisabled') && $('dsSpDisabled').checked) };
}
function populatePickerFilters() {
  const g = $('dsSpGroup'); if (!g) return;
  const cur = g.value;
  g.innerHTML = '<option value="">全部分组</option>' + scenarioFilterGroups().map(x => '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>').join('');
  g.value = cur;
  const tags = new Set(S.config.tags || []);
  S.scenarios.forEach(sc => (sc.tags || []).forEach(t => tags.add(t)));
  const sorted = Array.from(tags).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const t = $('dsSpTag'), curT = t.value;
  t.innerHTML = '<option value="">全部标签</option>' + sorted.map(x => '<option value="' + esc(x) + '">' + esc(x) + '</option>').join('');
  t.value = curT;
}
function scenarioRowHtml(sc) {
  const cur = S.scenarioId === sc.id;
  const off = sc.enabled === false;
  const stats = [(sc.narrative || []).length ? '主线 ' + sc.narrative.length : '', '关键问题 ' + (sc.questions || []).length, '篇幅 ' + (DEPTH_LABEL[sc.depth] || sc.depth)].filter(Boolean).join(' · ');
  return '<label class="ds-sp-row' + (cur ? ' is-on' : '') + (off ? ' is-off' : '') + '" data-id="' + esc(sc.id) + '" data-tip="' + esc(scenarioTip(sc)) + '">' +
    '<input type="radio" name="dsSp" value="' + esc(sc.id) + '"' + (cur ? ' checked' : '') + '>' +
    '<span class="ds-sp-name" title="' + esc(sc.name + '（' + sc.id + '）') + '">' + esc(sc.name) + '</span>' +
    (sc.favorite ? '<span class="ds-sp-fav" title="常用（收藏，置顶显示）">常用</span>' : '') +
    (off ? '<span class="ds-sp-off">已停用</span>' : '') +
    '<span class="ds-sp-group">' + esc(scenarioGroupName(sc)) + '</span>' +
    '<span class="ds-sp-tags">' + (sc.tags || []).slice(0, 3).map(x => '#' + esc(x)).join(' ') + '</span>' +
    '<span class="ds-sp-stats">' + esc(stats) + '</span>' +
    (cur && overrideCount() ? '<span class="ds-sp-ov" title="本次覆盖（只作用于本次生成）">覆盖 ' + overrideCount() + '</span>' : '') +
    '</label>';
}
export function renderScenarioOptions() {
  if (!$('dsSpList')) return;
  populatePickerFilters();
  const all = S.scenarios || [];
  const list = filterScenarioList(all, pickerFilter());
  const cur = S.scenarioId;
  const customOn = !cur;
  const custom = '<label class="ds-sp-row ds-sp-custom' + (customOn ? ' is-on' : '') + '" data-id="" data-tip="' + esc('自定义（不套用场景）\n16 项内容策略全部手填：在“内容策略（场景默认 + 本次覆盖）”里勾“覆盖”填写；留空 = 无') + '">' +
    '<input type="radio" name="dsSp" value=""' + (customOn ? ' checked' : '') + '><span class="ds-sp-name">自定义（不套用场景）</span>' +
    '<span class="ds-sp-stats">在“内容策略”里逐项填写</span></label>';
  let extra = '';
  const curSc = cur ? all.find(s => s.id === cur) : null;
  if (cur && !curSc) extra = '<label class="ds-sp-row is-on is-off" data-id="' + esc(cur) + '" data-tip="' + esc('场景 ' + cur + ' 已不在场景库中（已删除或文件缺失）：b 会按场景 id 生成；建议另选场景') + '"><input type="radio" name="dsSp" value="' + esc(cur) + '" checked><span class="ds-sp-name">' + esc(cur) + '</span><span class="ds-sp-off">不在场景库中</span></label>';
  else if (curSc && !list.includes(curSc) && curSc.enabled === false && !pickerFilter().showDisabled) extra = scenarioRowHtml(curSc);
  $('dsSpCount').textContent = list.length !== all.length ? '匹配 ' + list.length + ' / ' + all.length : all.length + ' 个场景';
  $('dsSpList').innerHTML = custom + extra + list.map(scenarioRowHtml).join('') + (!list.length && !extra ? '<div class="ds-muted ds-sp-empty">没有匹配的场景，请调整筛选或到“场景库”新建</div>' : '');
  renderDetail();
}
// 兼容旧调用名（library.js 等）
export function renderDetail() {
  const box = $('dsScenarioDetail');
  if (!box) return;
  const sc = currentScenario();
  const n = overrideCount();
  const ovPart = n
    ? '<span class="ds-sp-ovl" title="本次覆盖（只作用于本次生成，不写回场景库；文本框留空 = 本次“无”）">本次覆盖 ' + n + ' 项：' + esc(overrideLabels().join('、')) + '</span><button type="button" class="ds-btn" id="dsClearOv" title="清除本次全部覆盖，回到场景默认">清除全部覆盖</button>'
    : '<span class="ds-muted ds-sp-ovl">本次覆盖：无（全部按场景默认）</span>';
  if (!sc) {
    box.innerHTML = '<div class="ds-sp-cur"><b>自定义（不套用场景）</b><span class="ds-muted">在下方“内容策略（场景默认 + 本次覆盖）”里勾“覆盖”逐项填写；b 中没有场景自带的主线骨架</span><span class="fw-spacer"></span>' +
      (n ? ovPart : '<span class="ds-muted ds-sp-ovl">本次填写：无</span>') + '</div>';
  } else {
    box.innerHTML =
      '<div class="ds-sp-cur"><b>' + esc(sc.name) + '</b><span class="ds-sp-src">' + esc(sourceLabel(sc.source)) + '</span><span class="ds-sp-id">' + esc(sc.id) + '</span>' +
      '<span class="ds-muted">' + esc(scenarioGroupName(sc)) + ' · ' + esc(DEPTH_LABEL[sc.depth] || sc.depth) + ' · ' + esc(NOTES_LABEL[sc.notes] || sc.notes) + '</span><span class="fw-spacer"></span>' + ovPart +
      '<button type="button" class="ds-btn" id="dsEditCur" title="打开场景编辑弹窗（保存后写回场景库，先自动备份）；本次覆盖保留">编辑场景</button></div>' +
      (sc.description ? '<div class="ds-detail-desc">' + esc(sc.description) + '</div>' : '') +
      '<div class="ds-detail-grid">' +
      '<div><b>受众与关注</b>' + esc(sc.audience.roles || '—') + (sc.audience.concerns && sc.audience.concerns.length ? '：' + esc(listText(sc.audience.concerns)) : '') + '</div>' +
      '<div><b>目的与期望</b>' + esc(sc.purpose.goal || '—') + (sc.purpose.outcome ? ' → ' + esc(sc.purpose.outcome) : '') + '</div>' +
      '<div><b>主线</b>' + esc(listText(sc.narrative)) + '</div>' +
      '<div><b>关键问题</b>' + esc(listText(sc.questions)) + '</div>' +
      '<div><b>必须包含</b>' + esc(listText(sc.mustInclude)) + '</div>' +
      '<div><b>必须排除</b>' + esc(listText(sc.mustExclude)) + '</div>' +
      '<div><b>忽略 / 保留</b>' + esc(listText(sc.omit)) + ' / ' + esc(listText(sc.keep)) + '</div>' +
      '</div>';
    const ed = $('dsEditCur');
    if (ed) ed.addEventListener('click', () => window.dispatchEvent(new CustomEvent('ds:edit-scenario', { detail: { id: sc.id } })));
  }
  const clr = $('dsClearOv');
  if (clr) clr.addEventListener('click', () => clearOverrides());
}
// 第 17 批：仅改变预览显示，每项独立换行；不写入场景、不改变 b 的内容。
function listText(arr) { return (arr && arr.length) ? arr.map(String).join('\n') : '—'; }
export function clearOverrides(quiet) {
  S.policyOv = {};
  renderPolicyGrid();
  renderDetail();
  // 2026-12-28 第 11 批 CDP 发现：选择列表里当前场景的“覆盖 N”徽标要同时刷新
  renderScenarioOptions();
  updateGenStats();
  if (!quiet) toast('已清除本次全部内容覆盖（回到场景默认）');
}
// opts.keepOv：编辑 / 重置当前场景后保留本次覆盖（2A：改场景不丢用户的手工修改）
// 切换场景且有覆盖：window.confirm 确认后清除；取消 = 保持原场景与覆盖（重新渲染选择列表恢复选中）
export function useScenario(id, opts) {
  opts = opts || {};
  const next = id || '';
  const n = overrideCount();
  if (next !== S.scenarioId && n && !opts.keepOv) {
    const nx = next ? (S.scenarios.find(s => s.id === next) || { name: next }) : { name: '自定义（不套用场景）' };
    const ok = window.confirm('切换为「' + nx.name + '」将清除本次 ' + n + ' 项内容覆盖（' + overrideLabels().join('、') + '）。\n继续切换？（取消 = 保持当前场景与覆盖）');
    if (!ok) { renderScenarioOptions(); return false; }
    S.policyOv = {};
  }
  S.scenarioId = next;
  ['dsDepth', 'dsNotes'].forEach(k => { const el = $(k); if (el) el.value = ''; });
  renderPolicyGrid();
  renderScenarioOptions();
  updateGenStats();
  return true;
}

// ---------- 内容策略覆盖（第 11 批 2A：16 项统一覆盖，三组可折叠） ----------
function policyCard(f, sc) {
  const on = S.policyOv[f.key] !== undefined;
  const def = scenarioDefault(sc, f.key);
  const empty = def == null || (Array.isArray(def) ? !def.length : !String(def).trim());
  const defText = def == null ? (sc ? '场景默认：场景库不含此项（留空 = 无）' : '未选场景（留空 = 无）')
    : (Array.isArray(def) ? (def.length ? '场景默认：' + def.join('；') : '场景默认：（空）') : (String(def).trim() ? '场景默认：' + def : '场景默认：（空）'));
  const card = document.createElement('div');
  card.className = 'ds-policy-card ds-pc-' + f.type + (on ? ' is-over' : '');
  card.dataset.key = f.key;
  const input = f.type === 'text'
    ? '<input type="text" data-key="' + f.key + '" autocomplete="off"' + (on ? ' value="' + esc(S.policyOv[f.key]) + '"' : ' disabled') + ' placeholder="' + (on ? '留空 = 本次无' : '勾选“覆盖”后填写') + '">'
    : '<textarea rows="3" data-key="' + f.key + '"' + (on ? '' : ' disabled') + ' placeholder="' + (on ? '每行一项；留空 = 本次无' : '勾选“覆盖”后填写，每行一项') + '">' + esc(on ? S.policyOv[f.key] : '') + '</textarea>';
  card.innerHTML = '<div class="ds-policy-head"><label class="ds-check" title="勾选 = 本次以文本框为准；不勾选 = 场景默认"><input type="checkbox" data-key="' + f.key + '"' + (on ? ' checked' : '') + '> 覆盖“' + esc(f.label) + '”</label><span class="ds-muted">' + esc(f.hint) + '</span></div>' +
    '<div class="ds-policy-default' + (empty ? ' is-empty' : '') + '" title="' + esc(String(defText)) + '">' + esc(defText) + '</div>' + input;
  return card;
}
function renderPolicyGrid() {
  const grid = $('dsPolicyGrid');
  if (!grid) return;
  const sc = currentScenario();
  grid.innerHTML = '';
  POLICY_GROUPS.forEach(g => {
    const collapsed = S.policyCollapsed.has(g.id);
    const nOv = g.fields.filter(f => S.policyOv[f.key] !== undefined).length;
    const sec = document.createElement('div');
    sec.className = 'ds-pg' + (collapsed ? ' is-collapsed' : '');
    sec.dataset.group = g.id;
    sec.innerHTML = '<div class="ds-pg-head" role="button" tabindex="0" aria-expanded="' + String(!collapsed) + '" title="折叠 / 展开“' + esc(g.label) + '”">' +
      '<img class="ds-pg-ico" src="assets/icon-template-expand-' + (collapsed ? 'down' : 'up') + '.png" alt="">' +
      '<span class="ds-pg-title">' + esc(g.label) + '</span><span class="ds-pg-n">' + g.fields.length + ' 项</span>' +
      '<span class="ds-muted ds-pg-hint">' + esc(g.hint) + '</span>' + (nOv ? '<span class="ds-pg-ov">覆盖 ' + nOv + '</span>' : '') + '</div>' +
      '<div class="ds-pg-cards"' + (collapsed ? ' hidden' : '') + '></div>';
    const cards = sec.querySelector('.ds-pg-cards');
    g.fields.forEach(f => cards.appendChild(policyCard(f, sc)));
    grid.appendChild(sec);
  });
}
function togglePolicyGroup(head) {
  const sec = head && head.closest('.ds-pg');
  if (!sec) return;
  const id = sec.dataset.group;
  if (S.policyCollapsed.has(id)) S.policyCollapsed.delete(id); else S.policyCollapsed.add(id);
  renderPolicyGrid();
}
// 2026-12-28 第 11 批 CDP 发现：勾选 / 取消“覆盖”时组头的“覆盖 N”原来要等整格重渲染才更新 → 就地更新
function updateGroupBadge(card) {
  const sec = card && card.closest && card.closest('.ds-pg');
  const head = sec && sec.querySelector('.ds-pg-head');
  if (!head) return;
  const n = sec.querySelectorAll('.ds-policy-card.is-over').length;
  let b = head.querySelector('.ds-pg-ov');
  if (!n) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('span'); b.className = 'ds-pg-ov'; head.appendChild(b); }
  b.textContent = '覆盖 ' + n;
}
function bindPolicy() {
  const grid = $('dsPolicyGrid');
  grid.addEventListener('click', e => { const h = e.target.closest && e.target.closest('.ds-pg-head'); if (h && grid.contains(h)) togglePolicyGroup(h); });
  grid.addEventListener('keydown', e => {
    const h = e.target;
    if (!h || !h.classList || !h.classList.contains('ds-pg-head')) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePolicyGroup(h); }
  });
  grid.addEventListener('change', e => {
    const cb = e.target;
    if (!cb || cb.type !== 'checkbox' || !cb.dataset.key) return;
    const key = cb.dataset.key;
    const f = POLICY_FIELDS.find(x => x.key === key);
    const card = cb.closest('.ds-policy-card');
    const inp = card.querySelector('[data-key="' + key + '"]:not([type="checkbox"])');
    if (cb.checked) { S.policyOv[key] = inp.value; inp.disabled = false; inp.placeholder = f && f.type === 'text' ? '留空 = 本次无' : '每行一项；留空 = 本次无'; }
    else { delete S.policyOv[key]; inp.disabled = true; inp.value = ''; inp.placeholder = '勾选“覆盖”后填写' + (f && f.type === 'list' ? '，每行一项' : ''); }
    card.classList.toggle('is-over', cb.checked);
    if (cb.checked) inp.focus();
    updateGroupBadge(card);
    renderScenarioOptions(); // 更新组头 / 选择列表 / 摘要里的“覆盖 N”
    updateGenStats();
  });
  grid.addEventListener('input', e => {
    const inp = e.target;
    if (inp && inp.dataset && inp.dataset.key && S.policyOv[inp.dataset.key] !== undefined && inp.type !== 'checkbox') S.policyOv[inp.dataset.key] = inp.value;
  });
}
function bindScenarioPicker() {
  ['dsSpGroup', 'dsSpTag', 'dsSpFav', 'dsSpDisabled', 'dsSpSearch'].forEach(id => { const el = $(id); if (el) el.addEventListener('input', renderScenarioOptions); });
  $('dsSpList').addEventListener('change', e => {
    const r = e.target;
    if (!r || r.type !== 'radio' || r.name !== 'dsSp') return;
    useScenario(r.value);
  });
  // 悬停 350 ms 显示场景摘要（与 SlideLibrary 卡片标签一致）；行内操作不受影响
  let hoverT = 0, hoverTip = '';
  const list = $('dsSpList');
  list.addEventListener('pointerover', e => {
    const row = e.target.closest && e.target.closest('.ds-sp-row');
    const tip = row && row.dataset.tip;
    if (!tip || tip === hoverTip) return;
    clearTimeout(hoverT);
    hoverT = setTimeout(() => { hoverTip = tip; toast(tip, 5200); }, 350);
  });
  list.addEventListener('pointerout', e => {
    const row = e.target.closest && e.target.closest('.ds-sp-row');
    if (!row || (e.relatedTarget && row.contains(e.relatedTarget))) return;
    clearTimeout(hoverT); hoverTip = '';
  });
}

// ---------- 子页签 ----------
export function showSub(name) {
  $('dsSubScenario').hidden = name !== 'scenario';
  $('dsSubPolicy').hidden = name !== 'policy';
  $('dsSubScenarioBtn').classList.toggle('is-active', name === 'scenario');
  $('dsSubPolicyBtn').classList.toggle('is-active', name === 'policy');
  $('dsSubScenarioBtn').setAttribute('aria-selected', String(name === 'scenario'));
  $('dsSubPolicyBtn').setAttribute('aria-selected', String(name === 'policy'));
}

// ---------- 统计 ----------
export function updateGenStats() {
  const n = selectedSources().length;
  const el = $('dsStatSources');
  if (el) el.textContent = String(n);
  const sc = $('dsStatScenario');
  // 2026-12-28 第 11 批（2A）：显示“学术讲座（覆盖 2）”
  if (sc) { const n = overrideCount(); sc.textContent = (S.scenarioId ? ((currentScenario() || {}).name || S.scenarioId) : '自定义') + (n ? '（覆盖 ' + n + '）' : ''); sc.title = n ? '本次覆盖 ' + n + ' 项：' + overrideLabels().join('、') : ''; }
  const g = $('dsGenerate');
  // 2026-12-28 第 12 批（3.3）：b 写到 deckscript/history/b/<runId>/（生成记录 ③），不再写工作目录
  if (g && !g.dataset.busy) g.title = n ? ('组装面向对象内容提示词 b（' + n + ' 份源脚本 a）并保存到“生成记录”（vcsop/deckscript/history/b/）；VCSOP 不调用大模型，b 交给大模型生成面向对象内容脚本 c') : '请先在上方工作目录中勾选全量内容脚本 a';
}

// ---------- 请求 ----------
export function buildRequest(dryRun) {
  // 2026-12-28 第 11 批（2A）：16 项内容策略统一覆盖；键存在即覆盖（空 = 本次“无”）。
  // 单行项（受众 / 目的 / 期望结果 / 补充说明）传字符串；列表项传每行一项的数组（必须包含 / 排除不再按逗号拆）
  const ov = {};
  POLICY_FIELDS.forEach(f => {
    if (S.policyOv[f.key] === undefined) return;
    const s = String(S.policyOv[f.key] == null ? '' : S.policyOv[f.key]);
    ov[f.key] = POLICY_TEXT_KEYS.includes(f.key) ? s : splitLines(s);
  });
  if (v('dsDepth')) ov.depth = v('dsDepth');
  if (v('dsNotes')) ov.notes = v('dsNotes');
  const dur = parseInt(v('dsDuration'), 10);
  if (dur > 0) ov.durationMin = dur;
  const sources = selectedSources().map(([rel, st]) => ({ dir: S.treeRoot, rel, mode: st.mode === 'auto' ? undefined : st.mode }));
  const srcPaths = new Set(sources.map(s => s.rel));
  const extras = [];
  S.selected.forEach(it => {
    if (it.type === 'dir') extras.push({ rel: it.path, kind: 'dir' });
    else if (!srcPaths.has(it.path)) extras.push({ rel: it.path, kind: 'file', name: it.name });
  });
  const body = {
    dryRun: !!dryRun,
    overrides: ov,
    sources,
    extras,
    options: {
      maxChars: parseInt(v('dsMaxChars'), 10) || 30000,
      jsonAppendix: $('dsJsonAppendix').checked,
      toolFormat: v('dsToolFormat') || 'generic',
      copyToExports: !dryRun && $('dsCopyExports').checked
    }
  };
  if (S.scenarioId) body.scenarioId = S.scenarioId;
  // 2026-12-28 第 11 批（4C）：不再传“目标模型”（modelHint）
  return body;
}
async function runGenerate(dryRun) {
  const btn = $('dsGenerate');
  btn.disabled = true; btn.dataset.busy = '1'; btn.textContent = dryRun ? '生成预览中…' : '保存中…';
  try {
    const res = await postJson('/api/deckscript/generate', buildRequest(dryRun));
    return res;
  } finally {
    btn.disabled = false; delete btn.dataset.busy; btn.textContent = '生成Deck（面向对象内容提示词）';
    updateGenStats();
  }
}
export async function previewGenerate() {
  try {
    const res = await runGenerate(true);
    renderPreview(res);
    if (res.blocked) toast('有阻断问题，未生成预览：' + res.diagnostics.filter(d => d.severity === 'error').map(d => d.message).join('；'), 5000);
    else toast('预览已更新（未写入文件）：' + res.files.length + ' 个文件');
  } catch (e) {
    toast('生成失败：' + (e.message || e), 5000);
  }
}
export async function saveGenerate() {
  try {
    const res = await runGenerate(false);
    if (res.blocked) { renderPreview(res); toast('有阻断问题，未写入：' + res.diagnostics.filter(d => d.severity === 'error').map(d => d.message).join('；'), 5000); return; }
    S.lastOutDir = res.outDir || '';
    S.lastFiles = res.files || [];
    // 2026-12-28 第 12 批（3.5）：“保存 c.md”带上本次 runId，服务端回写 history/runs/<runId>.json 的 c
    S.lastRunId = res.runId || '';
    const names = S.lastFiles.map(f => f.name + (f.exportPath ? '（含 exports 副本）' : ''));
    toast('已保存 ' + S.lastFiles.length + ' 个文件到 ' + (res.outDir || '') + '：' + names.join('、'), 6000);
    setPreviewMsg('已保存 ' + S.lastFiles.length + ' 个文件', false,
      '已保存：' + S.lastFiles.map(f => f.name).join('、') + ' → ' + res.outDir);
    const sr = $('dsStatResult');
    if (sr) { sr.textContent = S.lastFiles.length + ' 个 → ' + baseName(res.outDir); sr.parentElement.title = S.lastFiles.map(f => f.path).join('\n'); }
    $('dsStatResultWrap').hidden = false;
    // 预览按同一配置刷新（文件名时间戳为本次保存时间附近的新值；内容与已保存一致）
    const dry = await runGenerate(true);
    renderPreview(dry, true);
  } catch (e) {
    toast('保存失败：' + (e.message || e), 5000);
  }
}

// ---------- 预览 ----------
// 2026-12-27 第 9 批后追加（Q11-3）：提示同时写预览底部行（#dsPreviewMsg）与生成按钮行左侧（#dsOpsMsg，预览折叠时也可见）。
function setPreviewMsg(msg, isErr, detail) {
  ['dsPreviewMsg', 'dsOpsMsg'].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('is-err', !!isErr);
    el.title = detail || '';
  });
  const info = $('dsPreviewInfo');
  if (info) {
    const tip = msg ? (detail || msg) : '';
    info.hidden = !tip;
    info.dataset.tip = tip;
    info.title = tip;
    info.setAttribute('aria-label', tip ? '查看信息：' + (msg || '') : '查看信息');
  }
}
// 2026-12-27 第 9 批后追加（Q11-1 C / Q11-7）：放大/还原。放大 = #dsPageEditor.is-preview-max（隐藏上方编辑区，预览占编辑区全部高度）；
// 只有预览展开时可点（折叠/关闭时 disabled）。图标同左侧“节点元数据”的“扩展编辑”（assets/icon-expand-text.png）。
function updateMaxBtn() {
  const b = $('dsPreviewMax');
  if (!b) return;
  const box = $('dsPreview'), ed = $('dsPageEditor');
  const can = !!(box && !box.hidden && box.classList.contains('is-expanded'));
  const on = !!(can && ed && ed.classList.contains('is-preview-max'));
  b.disabled = !can;
  b.setAttribute('aria-pressed', String(on));
  const t = on ? '还原（显示上方编辑区）' : '放大（隐藏上方编辑区，专注阅读 b）';
  b.title = t;
  b.setAttribute('aria-label', t);
  const img = b.querySelector('img');
  if (img) img.alt = on ? '还原' : '放大';
}
function setPreviewMax(on) {
  const ed = $('dsPageEditor');
  if (ed) ed.classList.toggle('is-preview-max', !!on);
  updateMaxBtn();
}
function togglePreviewMax() {
  const ed = $('dsPageEditor');
  setPreviewMax(!(ed && ed.classList.contains('is-preview-max')));
}
function diagHtml(list) {
  const errs = list.filter(d => d.severity === 'error');
  const warns = list.filter(d => d.severity === 'warn');
  const infos = list.filter(d => d.severity === 'info');
  let html = '';
  if (!list.length) html = '<div class="ds-diag ok">检查通过：未发现阻断或提示</div>';
  else if (errs.length) html = '<div class="ds-diag err">检查发现问题（' + list.length + ' 条）：<ul>' + list.map(d => '<li>' + esc(d.message) + '</li>').join('') + '</ul></div>';
  else html = '<div class="ds-diag warn">检查通过，但有 ' + list.length + ' 条提示：<ul>' + list.map(d => '<li class="' + esc(d.severity) + '">' + esc(d.message) + '</li>').join('') + '</ul></div>';
  html += '<div class="ds-diag-note">检查项：源脚本 a（' + (list.some(d => d.code === 'NO_SOURCE') ? '未选' : '已选') + '）、受众、主线骨架、附件引用、超长分段、JSON 附录</div>';
  return html + (errs.length + warns.length + infos.length ? '' : '');
}
export function renderPreview(res, keepMsg) {
  S.preview = res;
  S.previewIdx = 0;
  // 第 9 批（D-2）：新的 b 预览出现时，上一轮按旧 b 生成的 c 输出已不对应 → 收起（不保存）
  closeLlmBox();
  const box = $('dsPreview');
  box.hidden = false;
  setPreviewExpanded(true);
  $('dsDiagnostics').innerHTML = diagHtml(res.diagnostics || []);
  const tabs = $('dsFileTabs');
  tabs.innerHTML = (res.files || []).map((f, i) =>
    '<button type="button" class="ds-file-tab' + (i === 0 ? ' is-active' : '') + '" data-idx="' + i + '" title="' + esc(f.name + '（' + fmtCount(f.chars) + '）') + '">' +
    esc(f.name) + ' <span class="ds-file-chars">' + fmtCount(f.chars) + '</span></button>').join('');
  const pf = $('dsPreviewFiles');
  pf.textContent = (res.files || []).length ? res.files.length + ' 个文件 · 共 ' + fmtCount(res.totalChars || 0) : '';
  const saveBtn = $('dsSaveFiles'), copyBtn = $('dsCopyAll');
  saveBtn.disabled = !!res.blocked || !(res.files || []).length;
  copyBtn.disabled = saveBtn.disabled;
  // 2026-12-27 第 9 批后追加（Q11-5）：生成后预览保持展开（不自动折叠），生成按钮行左侧显示本次结果概要
  if (!keepMsg) setPreviewMsg((res.files || []).length
    ? '已生成 ' + res.files.length + ' 个 b 文件 · 共 ' + fmtCount(res.totalChars || 0) + '（未保存；点“保存到生成记录”才写入）'
    : '未生成 b：有阻断问题，请先按上方诊断修改', !!res.blocked);
  renderFile(0);
  updateLlmControls();
  updateMaxBtn();
  // 生成后焦点移到预览标题行（Tab/Enter 可切换折叠；键盘用户不再停在生成按钮上）
  const head = $('dsPreviewHead');
  if (head) { head.tabIndex = -1; try { head.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  // 2026-12-27 批次 1 需求②：预览块是页签①下半区的可折叠块（同 Optimization 生成 Deck 预览），生成后占住下半区、
  // 上半区框内滚动，底部状态行与生成按钮固定可见，不再整页滚动到预览。
}
function renderFile(idx) {
  const res = S.preview;
  if (!res) return;
  const f = (res.files || [])[idx];
  Array.prototype.forEach.call($('dsFileTabs').querySelectorAll('.ds-file-tab'), (b, i) => b.classList.toggle('is-active', i === idx));
  const content = $('dsPreviewContent'), toc = $('dsToc');
  if (!f) {
    content.innerHTML = '<div class="opt-placeholder">' + (res.blocked ? '有阻断问题，未生成 b。请先按上方诊断修改。' : '暂无内容') + '</div>';
    toc.innerHTML = '<div class="opt-placeholder">暂无标题</div>';
    return;
  }
  S.previewIdx = idx;
  renderMarkdown(content, f.content);
  renderToc(content, toc);
  content.scrollTop = 0;
}
// 2026-12-28 第 12 批（3.4）：目录渲染抽出，生成记录页签预览复用（renderMarkdown 渲染后的 h1–h4）
export function renderToc(content, toc) {
  if (!content || !toc) return;
  const heads = Array.from(content.querySelectorAll('h1, h2, h3, h4'));
  toc.innerHTML = heads.length ? '<ul>' + heads.map(h => '<li style="padding-left:' + ((Math.max(1, Number(h.tagName.slice(1))) - 1) * 10) + 'px"><a href="#" data-toc-id="' + h.id + '">' + esc(h.textContent.trim()) + '</a></li>').join('') + '</ul>' : '<div class="opt-placeholder">暂无标题</div>';
  toc.querySelectorAll('a[data-toc-id]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    const t = document.getElementById(a.dataset.tocId);
    if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }));
}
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
// 与“Markdown预览”一致：marked 渲染 + 点击标题折叠/展开
export function renderMarkdown(box, text) {
  if (typeof globalThis.marked !== 'undefined' && globalThis.marked.parse) {
    box.innerHTML = String(globalThis.marked.parse(text, { gfm: true, breaks: false }));
    sanitize(box);
  } else {
    box.innerHTML = '<pre class="meta-md-plain">' + esc(text) + '</pre>';
  }
  const headings = Array.from(box.querySelectorAll('h1, h2, h3, h4, h5, h6'));
  headings.forEach((h, i) => { h.id = 'ds-md-h-' + i; h.classList.add('meta-md-heading'); h.title = '点击折叠/展开该段'; });
  box.onclick = e => {
    const h = e.target && e.target.tagName && /^H[1-6]$/.test(e.target.tagName) ? e.target : null;
    if (h && box.contains(h)) foldHeading(h, !h.classList.contains('collapsed'));
  };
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
  inner.forEach(n => { n.hidden = false; });
  inner.forEach(n => { if (n.tagName && /^H[1-6]$/.test(n.tagName) && n.classList.contains('collapsed')) foldHeading(n, true); });
}
function setToggleIcon(open) {
  const b = $('dsPreviewToggle');
  b.setAttribute('aria-expanded', String(open));
  b.title = open ? '折叠预览' : '展开预览';
  const img = b.querySelector('img');
  if (img) img.src = open ? './assets/icon-template-expand-up.png' : './assets/icon-template-expand-down.png';
}
// 2026-12-27 批次 1 需求②：展开 is-expanded（flex 占下半区）/折叠 is-collapsed（只留标题行），与 Optimization 预览块同款。
export function setPreviewExpanded(expanded) {
  const box = $('dsPreview');
  if (!box) return;
  box.classList.toggle('is-expanded', !!expanded);
  box.classList.toggle('is-collapsed', !expanded);
  setToggleIcon(!!expanded);
  // 2026-12-27 第 9 批后追加（Q11-1 C）：折叠预览即退出放大（上方编辑区重新显示）；放大按钮只在展开时可点
  if (!expanded) setPreviewMax(false);
  updateMaxBtn();
}
export function togglePreview() {
  const box = $('dsPreview');
  setPreviewExpanded(!box.classList.contains('is-expanded'));
}
// 关闭 = 隐藏 + 清空（同 Optimization closePreview），再次生成时重新渲染。
export function closePreview() {
  S.preview = null;
  S.previewIdx = 0;
  closeLlmBox();
  const box = $('dsPreview');
  if (!box) return;
  box.hidden = true;
  box.classList.remove('is-expanded', 'is-collapsed');
  setPreviewMax(false);
  ['dsDiagnostics', 'dsFileTabs', 'dsPreviewContent', 'dsToc'].forEach(id => { const el = $(id); if (el) el.innerHTML = ''; });
  const pf = $('dsPreviewFiles'); if (pf) pf.textContent = '';
  setPreviewMsg('');
  const saveBtn = $('dsSaveFiles'), copyBtn = $('dsCopyAll');
  if (saveBtn) saveBtn.disabled = true;
  if (copyBtn) copyBtn.disabled = true;
}
export function isPreviewOpen() { const box = $('dsPreview'); return !!(box && !box.hidden); }

// ---------- 操作 ----------
export function copyCurrent() {
  const f = S.preview && S.preview.files && S.preview.files[S.previewIdx];
  if (!f) return;
  copyText(f.content, '已复制全文：' + f.name + '（' + f.content.length + ' 字符）');
}
export async function openOutFolder() {
  // 2026-12-28 第 12 批：默认打开生成记录 b 目录（不是工作目录）
  const p = S.lastOutDir || (S.dirInfo && S.dirInfo.historyDir) || '';
  if (!p) return;
  try {
    const r = await postJson('/api/dialog/reveal', { path: p });
    toast(r.message || ('已在文件管理器中打开：' + r.path));
  } catch (e) {
    toast('打开文件夹失败：' + (e.message || e));
  }
}

export function initEditor() {
  // 2026-12-28 第 11 批（3A / 4C）：场景包选择（单选列表 + 筛选）取代“场景”下拉；目标模型下拉已删除
  bindScenarioPicker();
  $('dsScenarioUseLib').addEventListener('click', () => window.dispatchEvent(new CustomEvent('ds:goto-library')));
  $('dsSubScenarioBtn').addEventListener('click', () => showSub('scenario'));
  $('dsSubPolicyBtn').addEventListener('click', () => showSub('policy'));
  bindPolicy();
  $('dsGenerate').addEventListener('click', saveGenerate);
  $('dsSaveFiles').addEventListener('click', saveGenerate);
  $('dsPreviewToggle').addEventListener('click', togglePreview);
  // 2026-12-27 第 9 批后追加（Q11-7）：放大/还原（隐藏 / 显示上方编辑区）
  $('dsPreviewMax').addEventListener('click', togglePreviewMax);
  // 标题行空白处点击也切换折叠/展开（按钮除外，同 Optimization 预览块）
  $('dsPreviewHead').addEventListener('click', e => {
    if (e.target && e.target.closest && e.target.closest('button')) return;
    togglePreview();
  });
  // 2026-12-29 第 20 批：保存文件全文不再撑宽/换行；信息图标悬浮查看，键盘可聚焦查看。
  const info = $('dsPreviewInfo');
  let infoTimer = 0, infoTip = '';
  const showInfo = () => {
    clearTimeout(infoTimer);
    const tip = info && !info.hidden ? info.dataset.tip : '';
    if (tip && tip !== infoTip) { infoTip = tip; toast(tip, 7000); }
  };
  if (info) {
    info.addEventListener('pointerover', () => { clearTimeout(infoTimer); infoTimer = setTimeout(showInfo, 350); });
    info.addEventListener('pointerout', () => { clearTimeout(infoTimer); infoTip = ''; });
    info.addEventListener('focus', showInfo);
    info.addEventListener('click', showInfo);
    info.addEventListener('blur', () => { clearTimeout(infoTimer); infoTip = ''; });
  }
  $('dsPreviewClose').addEventListener('click', closePreview);
  $('dsCopyAll').addEventListener('click', copyCurrent);
  $('dsOpenFolder').addEventListener('click', openOutFolder);
  $('dsFileTabs').addEventListener('click', e => {
    const b = e.target.closest('.ds-file-tab');
    if (b) renderFile(parseInt(b.dataset.idx, 10) || 0);
  });
  ['dsDepth', 'dsNotes', 'dsDuration', 'dsMaxChars', 'dsToolFormat', 'dsJsonAppendix', 'dsCopyExports']
    .forEach(id => { const el = $(id); if (el) el.addEventListener('change', updateGenStats); });
  renderPolicyGrid();
  renderScenarioOptions();
  renderSourceList();
  updateGenStats();
  bindHtmlOpt();
  initLlmC();
}

// ---------- 第 9 批（D-2）：调用大模型生成 c ----------
let llmStatus = null;
let llm = null; // {ctrl, running, stages, results, text, model, status, startedAt, failedAt, saved, error}
let llmRaf = 0;
let llmStarting = false;
// ---------- 2026-12-28 第 14+15 批：产物格式（md / html）+ HTML 选项（Q2 A：只放在“调用大模型生成 c”附近，不进工具栏设置） ----------
const CFMT_KEY = 'vcsop.deck.cFormat';
const HTML_OPT_KEY = 'vcsop.deck.htmlOpt';
const HTML_OPT_DEFAULT = { font: 'embedded', margins: 'narrow', theme: 'auto', appendix: 'collapsed', timestamps: 'collapsed' };
const HTML_OPT_ENUM = { font: ['embedded', 'system'], margins: ['narrow', 'wide'], theme: ['auto', 'light', 'dark'], appendix: ['collapsed', 'open'], timestamps: ['collapsed', 'open', 'hidden'] };
function readJsonLS(key) { try { const j = JSON.parse(localStorage.getItem(key) || 'null'); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch (_) { return null; } }
function cFormat() { const el = $('dsCFormat'); return el && el.value === 'html' ? 'html' : 'md'; }
function htmlOptions() {
  const raw = readJsonLS(HTML_OPT_KEY) || {};
  const o = {};
  Object.keys(HTML_OPT_DEFAULT).forEach(k => { o[k] = HTML_OPT_ENUM[k].indexOf(String(raw[k] || '')) >= 0 ? String(raw[k]) : HTML_OPT_DEFAULT[k]; });
  return o;
}
function saveTextFor(fmt) { return fmt === 'html' ? '保存 c.md + c.html 到生成记录' : '保存 c.md 到生成记录'; }

function bindHtmlOpt() {
  const sel = $('dsCFormat'); if (!sel) return;
  let stored = 'md';
  try { stored = localStorage.getItem(CFMT_KEY) === 'html' ? 'html' : 'md'; } catch (_) { /* 无 localStorage */ }
  sel.value = stored;
  sel.addEventListener('change', () => {
    try { localStorage.setItem(CFMT_KEY, cFormat()); } catch (_) { /* 忽略 */ }
    syncCFmt();
    toast(cFormat() === 'html' ? '产物格式：Markdown + HTML 单文件（保存 c.md 时同时生成同名 .html；思源宋体、小四 16px、全宽窄边距、时间戳默认折叠；Slide 不显示时间戳）' : '产物格式：Markdown（Slide 页“输入脚本 c”用；Slide 不显示时间戳）', 5200);
  });
  const form = { dsHtmlFont: 'font', dsHtmlMargins: 'margins', dsHtmlTheme: 'theme', dsHtmlAppendix: 'appendix', dsHtmlTimestamps: 'timestamps' };
  const o = htmlOptions();
  Object.keys(form).forEach(id => { const el = $(id); if (el) el.value = o[form[id]]; });
  const save = () => {
    const n = {};
    Object.keys(form).forEach(id => { const el = $(id); n[form[id]] = el && HTML_OPT_ENUM[form[id]].indexOf(String(el.value || '')) >= 0 ? String(el.value) : HTML_OPT_DEFAULT[form[id]]; });
    try { localStorage.setItem(HTML_OPT_KEY, JSON.stringify(n)); } catch (_) { /* 忽略 */ }
  };
  Object.keys(form).forEach(id => { const el = $(id); if (el) el.addEventListener('change', save); });
  const btn = $('dsHtmlOptBtn'), box = $('dsHtmlOpt');
  const hide = () => { if (box) box.hidden = true; if (btn) btn.setAttribute('aria-expanded', 'false'); };
  const show = () => { if (box) box.hidden = false; if (btn) btn.setAttribute('aria-expanded', 'true'); };
  if (btn && box) { btn.setAttribute('aria-expanded', 'false'); btn.addEventListener('click', () => { if (box.hidden) show(); else hide(); }); }
  const close = $('dsHtmlOptClose'); if (close) close.addEventListener('click', hide);
  document.addEventListener('click', e => { if (!box || box.hidden) return; if (box.contains(e.target) || (btn && btn.contains(e.target))) return; hide(); });
  syncCFmt();
}
function llmReady() { return !!(llmStatus && llmStatus.accounts && llmStatus.accounts.some(a => a.ready) && (!llmStatus.remote || llmStatus.remote.allowed !== false)); }

function llmProg(text) { const el = $('dsLlmProg'); if (el) el.textContent = text || ''; }
function taskPayload(t, includeText) {
  const p = { id: t.id, runId: t.runId || '', parentTaskId: t.parentTaskId || '', createdAt: t.createdAt, startedAt: t.startedAt,
    finishedAt: t.finishedAt || '', status: t.status, reason: t.reason || '', error: t.error || '', toolVersion: t.toolVersion || '',
    scenarioId: t.scenarioId || '', scenarioName: t.scenarioName || '', sources: (t.sources || []).map(s => ({ name: s.name, rel: s.rel || '' })),
    sourceFirst: t.sourceFirst || '', account: t.account || null, requestedModel: t.requestedModel || '', actualModel: t.actualModel || '', model: t.model || '',
    format: t.format || 'md', htmlOptions: t.htmlOptions || null, jobId: t.jobId || '', llmRecords: (t.llmRecords || []).slice(),
    stageTotal: t.stageTotal || (t.stages || []).length, stageIndex: t.stageIndex || 0, failedAt: t.failedAt == null ? -1 : t.failedAt,
    savedFile: t.savedFile || '', savedHtml: t.savedHtml || null, finishReason: t.finishReason || '', truncated: !!t.truncated, maxTokens: t.maxTokens || null,
    stages: (t.stages || []).map(s => ({ index: s.index, title: s.title, status: s.status, chars: s.chars || 0, model: s.model || '', actualModel: s.actualModel || '', record: s.record || '', jobId: s.jobId || '', reused: !!s.reused, finishReason: s.finishReason || '' })) };
  if (includeText) { p.text = t.text || ''; p.stageTexts = {}; (t.stages || []).forEach(s => { if (s.text != null) p.stageTexts[s.index] = s.text; }); }
  return p;
}
function emitTask(t, immediate) {
  if (!t) return;
  t.updatedAt = new Date().toISOString();
  t.running = taskActive(t);
  t.chars = Array.from(t.text || '').length;
  if (!immediate && typeof requestAnimationFrame === 'function') {
    if (t._emitRaf) return;
    t._emitRaf = requestAnimationFrame(() => { t._emitRaf = 0; upsertTask(t, true); if (llm && llm.id === t.id) syncTaskEditor(t); });
    return;
  }
  if (t._emitRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(t._emitRaf);
  t._emitRaf = 0;
  upsertTask(t, true);
  if (llm && llm.id === t.id) syncTaskEditor(t);
}
function aggregateTaskText(t) { return (t.stages || []).filter(s => s.text != null && String(s.text).trim()).sort((a, b) => a.index - b.index).map(s => s.text).join('\n\n'); }
function taskProgress(t) {
  const total = t.stageTotal || (t.stages || []).length || 1;
  const cur = Math.min(total, (t.stageIndex || 0) + 1);
  const sec = t.startedAt ? Math.max(0, Math.round((Date.now() - Date.parse(t.startedAt)) / 1000)) : 0;
  if (t.status === 'queued') return '排队中…';
  if (t.status === 'running') return (total > 1 ? '第 ' + cur + ' / ' + total + ' 段 · ' : '') + (t._stopping ? '正在停止…' : '已收 ' + llmChars(t.chars || 0)) + ' · ' + sec + ' 秒';
  if (t.status === 'done') return '完成 · ' + (total > 1 ? total + ' 段 · ' : '') + llmChars(t.chars || 0) + ' · ' + sec + ' 秒' + (t.savedFile ? '（已保存）' : '（未保存）');
  if (t.status === 'cancelled') return '已取消 · ' + llmChars(t.chars || 0) + '（部分内容已保留，可重试）';
  if (t.status === 'interrupted') return '已中断 · ' + llmChars(t.chars || 0) + '（连接断开或服务重启，可重试）';
  return '失败 · ' + llmChars(t.chars || 0) + '（可重试）' + (t.error ? ' · ' + t.error : '');
}
function syncTaskEditor(t) {
  if (llm && llm.id !== t.id) return;
  const prog = $('dsLlmProg'); if (prog) prog.textContent = taskProgress(t);
  const pre = $('dsLlmText'); if (pre) {
    const nearBottom = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 60;
    pre.textContent = t.text || '';
    if (nearBottom) pre.scrollTop = pre.scrollHeight;
  }
  const info = $('dsLlmInfo'); if (info) info.innerHTML = '账户：' + esc(t.account && t.account.name || '默认文本模型') + (t.requestedModel ? ' · 请求 ' + esc(t.requestedModel) : '') + (t.actualModel ? ' · 实际 ' + esc(t.actualModel) : '');
  const diag = $('dsLlmDiag'); if (diag) diag.innerHTML = slideTaskDiag(t);
  const save = $('dsLlmSaveC'); if (save) { save.disabled = !taskCanSave(t) || !!t._userSaving; save.textContent = t.savedFile ? '已保存' : saveTextFor(t.format || 'md'); }
  ['dsLlmStop', 'dsLlmRetry', 'dsLlmRetryFail'].forEach(id => { const el = $(id); if (el) el.hidden = true; });
  const close = $('dsLlmClose'); if (close) close.textContent = '查看实时生成';
  updateLlmControls();
}
let taskSaveChain = Promise.resolve();
async function saveTaskNow(t) {
  clearTimeout(t._saveTimer); t._saveTimer = 0;
  const textVer = t._textVersion || 0, stageVer = t._stageVersion || 0;
  const payload = taskPayload(t, textVer !== t._savedTextVersion);
  // 严格串行：不得让旧 queued 响应在 cancelled/done 响应之后回写。
  // 状态快照在此刻生成；等待期间仍可继续收流，下一轮会保存最新快照。
  const job = taskSaveChain.catch(() => {}).then(() => postJson('/api/deckscript/c-tasks/update', payload, { 'x-vcsop-api': '1' }));
  taskSaveChain = job.catch(() => {});
  t._saving = job;
  try {
    const r = await job;
    if (payload.text != null) t._savedTextVersion = textVer;
    t._savedStageVersion = stageVer;
    t._saveError = null;
    t.savedFile = r && r.task && r.task.savedFile || t.savedFile;
    return r;
  } catch (e) { t._saveError = e; throw e; }
  finally {
    t._saving = null;
    // 队列中最新快照晚于已提交快照 → 在旧请求完成后立即补写。
    if (t._textVersion !== t._savedTextVersion || t._stageVersion !== t._savedStageVersion) {
      saveTaskNow(t).catch(() => { /* 下次停止 / 完成时再试 */ });
    }
  }
}
function persistTask(t, force) {
  if (force) return saveTaskNow(t).catch(e => { t._saveError = e; return null; });
  if (!t._saveTimer) t._saveTimer = setTimeout(() => { t._saveTimer = 0; saveTaskNow(t).catch(() => { /* 保留内存内容 */ }); }, 1000);
  return Promise.resolve(null);
}
async function createLlmTask(raw) {
  const r = await postJson('/api/deckscript/c-tasks', raw, { 'x-vcsop-api': '1' });
  const t = r.task;
  t._textLoaded = true;
  t.wantHtml = t.format === 'html'; t.htmlOpt = t.htmlOptions || null;
  t.ctrl = new AbortController(); t.stages = (t.stages || []).map(s => Object.assign(s, { text: raw.stageTexts && raw.stageTexts[s.index] != null ? raw.stageTexts[s.index] : null }));
  t._textVersion = 0; t._stageVersion = 0; t._savedTextVersion = -1; t._savedStageVersion = -1;
  if (raw.text) t.text = raw.text;
  t.text = aggregateTaskText(t) || raw.text || '';
  const canonical = upsertTask(t, true);
  if (llm && llm.id === canonical.id) syncTaskEditor(canonical);
  return canonical;
}
export function closeLlmBox() {
  // 2026-12-28 实时生成：收起/关闭预览仅移出视图，不销毁任务、不 abort。
  const box = $('dsLlmBox'); if (box) box.hidden = true;
  const pre = $('dsLlmText'); if (pre) pre.textContent = '';
  ['dsLlmProg', 'dsLlmInfo', 'dsLlmDiag'].forEach(id => { const el = $(id); if (el) { el.textContent = ''; el.innerHTML = ''; } });
  const save = $('dsLlmSaveC'); if (save) { save.disabled = true; save.textContent = saveTextFor(cFormat()); }
  updateLlmControls();
}
async function parseForSlide(text) {
  try { return (await postJson('/api/slide/parse', { text, name: 'c（大模型生成，未保存）' })) || null; }
  catch (e) { return { error: e.message || String(e) }; }
}
function slideTaskDiag(t) {
  const r = t && t.slide;
  if (!r) return '';
  if (r.error) return '<div class="ds-diag warn">Slide 解析不可用：' + esc(r.error) + '（不影响保存）</div>';
  const st = r.stats || {}, list = (r.diagnostics || []).filter(d => d.level !== 'info');
  let html = '<div class="ds-diag ' + (r.ok ? 'ok' : 'err') + '">' + (r.ok ? 'Slide 解析通过' : 'Slide 解析未通过（只提示，不阻止保存）') + '：' + (st.chapters || 0) + ' 章 · ' + (st.pages || 0) + ' 页</div>';
  if (list.length) html += '<ul class="ds-llm-diag-list">' + list.slice(0, 30).map(d => '<li class="' + esc(d.level) + '">[' + esc(d.level) + '] ' + esc(d.message) + '</li>').join('') + '</ul>';
  if (t.generationNotes && t.generationNotes.length) html += '<div class="ds-muted">' + esc(t.generationNotes.join('；')) + '</div>';
  return html;
}
async function launchLlmTask(task, stages, startAt, prevTexts, accountId) {
  // createLlmTask 已将本次 queued 任务写入状态表，冲突检查必须排除自身。
  if (getActiveTask() && getActiveTask().id !== task.id) {
    task.status = 'cancelled'; task.reason = '任务冲突'; task.error = '已有正在生成的 c 任务；本次任务未开始，草稿记录已保留。';
    task.finishedAt = new Date().toISOString(); task._textVersion++; emitTask(task, true); await persistTask(task, true);
    toast('已有正在生成的 c 任务，请先停止或等待完成。'); return false;
  }
  task.stages = stages.map((st, i) => ({ index: i, title: st.title, status: i < startAt && prevTexts[i] ? 'done' : 'queued', chars: i < startAt && prevTexts[i] ? prevTexts[i].length : 0, reused: i < startAt, text: i < startAt ? prevTexts[i] : null, model: '', actualModel: '', record: '', jobId: '' }));
  task.stageTotal = stages.length; task.stageIndex = Math.min(startAt, Math.max(0, stages.length - 1)); task.failedAt = -1; task.text = aggregateTaskText(task);
  task._textVersion = 1; task._stageVersion = 1;
  llm = task; syncTaskEditor(task);
  window.dispatchEvent(new CustomEvent('ds:open-live', { detail: { id: task.id } }));
  await persistTask(task, true);
  emitTask(task, true);
  updateLlmControls();
  const ctrl = task.ctrl;
  try {
    const res = await runStages({
      accountId, kind: 'deck-c', taskId: task.id, stages, signal: ctrl.signal, startAt, prevTexts,
      onJob: (job, i) => { if (task.ctrl !== ctrl) return; task.jobId = job.id || ''; task.finishReason = job.finishReason || task.finishReason || ''; task.truncated = !!(job.truncated || task.truncated); task.maxTokens = job.maxTokens || task.maxTokens || null; task.stages[i] && (task.stages[i].jobId = job.id || ''); task.stages[i] && (task.stages[i].model = job.model || job.requestedModel || ''); task.stages[i] && (task.stages[i].finishReason = job.finishReason || task.stages[i].finishReason || ''); emitTask(task); persistTask(task); },
      onStage: c => { if (task.ctrl !== ctrl) return; task.stageIndex = c.index; task.status = 'running'; task.stages[c.index] && (task.stages[c.index].status = 'running'); task.stages[c.index] && (task.stages[c.index].title = c.stage.title); emitTask(task, true); persistTask(task); },
      onChunk: c => { if (task.ctrl !== ctrl) return; const s = task.stages[c.index]; if (!s) return; s.text = c.text; s.chars = Array.from(c.text).length; task.text = aggregateTaskText(task); task._textVersion++; emitTask(task); persistTask(task); },
      onStageDone: c => { if (task.ctrl !== ctrl) return; const s = task.stages[c.index]; if (!s) return; s.text = c.text; s.chars = Array.from(c.text).length; s.status = 'done'; s.record = c.done && c.done.record || s.record; s.actualModel = c.done && c.done.model || s.model; task.text = aggregateTaskText(task); task._textVersion++; task._stageVersion++; emitTask(task, true); persistTask(task); },
    });
    if (task.ctrl !== ctrl) return;
    task._stopping = false;
    task.stages = task.stages.map((s, i) => res.results && res.results[i] ? Object.assign(s, { text: res.results[i].text, status: 'done', model: res.results[i].model || s.model, actualModel: res.results[i].model || s.actualModel, record: res.results[i].record || s.record, chars: res.results[i].text.length }) : s);
    if (res.cancelled) {
      const i = res.failedAt >= 0 ? res.failedAt : task.stageIndex;
      if (task.stages[i] && task.stages[i].status !== 'done') { task.stages[i].text = res.partialText || task.stages[i].text || ''; task.stages[i].status = 'cancelled'; }
      task.status = 'cancelled'; task.reason = '用户停止'; task.failedAt = i; task.error = '用户停止生成；已生成内容保留。';
    } else if (res.error) {
      const i = res.failedAt >= 0 ? res.failedAt : task.stageIndex;
      if (task.stages[i] && task.stages[i].status !== 'done') { task.stages[i].text = res.partialText || task.stages[i].text || ''; task.stages[i].status = 'error'; }
      task.status = 'error'; task.failedAt = i; task.error = res.error; if (res.truncated) task.truncated = true;
    } else {
      const f = fillActualModel(res.results && res.results.length ? res.results[res.results.length - 1].text : task.text, res.model);
      task.text = f.text;
      if (task.stages.length) task.stages[task.stages.length - 1].text = f.text;
      task.status = 'done'; task.actualModel = res.model || task.actualModel; task.model = task.actualModel;
      task.llmRecords = (res.results || []).map(r => r.record).filter(Boolean);
      const c = checkGenerationInfo(task.text, f.filled); task.generationNotes = c.notes;
      task.slide = await parseForSlide(task.text);
    }
    task.finishedAt = new Date().toISOString();
    task._textVersion++; task._stageVersion++;
    emitTask(task, true); await persistTask(task, true);
    if (task.status === 'done') toast('c 生成完成：' + llmChars(task.chars) + '，可实时预览与保存；未保存内容已进入任务历史。', 6000);
    else if (task.status === 'cancelled') toast('已取消：已生成部分保留在“实时生成”，未保存为正式 c。', 5000);
    else toast('生成失败：' + task.error, 7000);
  } catch (e) {
    task.status = 'error'; task.error = e.message || String(e); task.finishedAt = new Date().toISOString();
    task._textVersion++; emitTask(task, true); await persistTask(task, true);
    toast('生成记录保存或运行异常：' + task.error, 7000);
  } finally {
    task._stopping = false; emitTask(task, true); updateLlmControls();
  }
  return true;
}
export async function startLlmC() {
  if (getActiveTask() || llmStarting) return;
  llmStarting = true; updateLlmControls();
  try {
  if (!llmReady()) { toast(llmStateText(llmStatus) || '未配置文本模型', 6000); return; }
  await previewGenerate();
  if (!S.preview || !S.preview.files || !S.preview.files.length) { if (S.preview && S.preview.blocked) toast('有阻断问题：请先按上方诊断修改后再调用大模型', 6000); return; }
  const wantHtml = cFormat() === 'html';
  const stages = buildCStages(S.preview.files, wantHtml ? { appendNote: C_HTML_NOTE } : null);
  if (!stages.length) { toast('没有可用的 b 提示词（请先勾选全量内容脚本 a 并生成预览）', 6000); return; }
  const selAcc = llmStatus && llmStatus.accounts ? llmStatus.accounts.find(a => a.id === $('dsLlmAccount').value) : null;
  // selectedSources 的二元组第二项是 { on, mode }，不是文件名。
  const sources = selectedSources().map(([rel]) => ({ name: baseName(rel), rel }));
  const src0 = sources[0];
  let task;
  try {
    task = await createLlmTask({ runId: S.lastRunId || '', sources, sourceFirst: src0 && src0.name || '', scenarioId: S.scenarioId || '', scenarioName: currentScenario() && currentScenario().name || '自定义',
      account: selAcc ? { id: selAcc.id, name: selAcc.name } : null, requestedModel: selAcc && selAcc.settings && selAcc.settings.model || '', status: 'queued', format: wantHtml ? 'html' : 'md', htmlOptions: wantHtml ? htmlOptions() : null, toolVersion: S.preview.toolVersion || '', addendum: S.preview.addendum || '' });
  } catch (e) { toast('创建实时生成任务失败：' + (e.message || e), 7000); return; }
  const box = $('dsLlmBox'); if (box) box.hidden = false;
  await launchLlmTask(task, stages, 0, [], selAcc && selAcc.id);
  } finally { llmStarting = false; updateLlmControls(); }
}
export async function retryLlmTask(id) {
  if (getActiveTask() || llmStarting) { toast('请先停止或等待当前生成任务完成。'); return; }
  llmStarting = true; updateLlmControls();
  try {
  let old = getTask(id);
  try { const r = await readJson('/api/deckscript/c-tasks/item?id=' + encodeURIComponent(id)); old = r.task; old._textLoaded = true; }
  catch (e) { if (!old) { toast('读取任务失败：' + e.message, 6000); return; } }
  if (!old.runId) { toast('该任务没有关联的 b 记录，无法按原提示词重试。'); return; }
  let run;
  try { run = await readJson('/api/deckscript/history/run?id=' + encodeURIComponent(old.runId)); }
  catch (e) { toast('原 b 提示词已不存在，无法重试：' + e.message, 7000); return; }
  const stages = buildCStages(run.files || [], old.format === 'html' ? { appendNote: C_HTML_NOTE } : null);
  if (!stages.length) { toast('原任务没有可用的 b 提示词，无法重试。'); return; }
  const accs = llmStatus && llmStatus.accounts || [];
  const acc = accs.find(a => a.ready && old.account && a.id === old.account.id) || accs.find(a => a.ready && a.isDefault) || accs.find(a => a.ready);
  if (!acc) { toast('没有可用的文本模型，请先在设置 → 大模型API 中配置并启用。'); return; }
  const retryable = ['error', 'cancelled', 'interrupted'].includes(old.status) && old.failedAt >= 0;
  let startAt = retryable ? Math.min(old.failedAt, stages.length) : 0;
  while (startAt > 0 && !(old.stages[startAt - 1] && old.stages[startAt - 1].status === 'done' && old.stages[startAt - 1].text)) startAt--;
  const prevTexts = old.stages.slice(0, startAt).map(s => s.text || '');
  const task = await createLlmTask({ runId: old.runId, parentTaskId: old.id, sources: old.sources, sourceFirst: old.sourceFirst, scenarioId: old.scenarioId, scenarioName: old.scenarioName,
    account: { id: acc.id, name: acc.name }, requestedModel: acc.settings && acc.settings.model || '', format: old.format, htmlOptions: old.htmlOptions, status: 'queued', stageTexts: old.stages.slice(0, startAt).reduce((o, s) => { o[s.index] = s.text; return o; }, {}), addendum: old.addendum });
  toast(old.status === 'done' ? '已按原 b 重新生成（新任务）' : '从第 ' + (startAt + 1) + ' 段重试（新任务，旧记录保留）', 5000);
  await launchLlmTask(task, stages, startAt, prevTexts, acc.id);
  } finally { llmStarting = false; updateLlmControls(); }
}
export function stopLlmTask(id) {
  const t = getTask(id) || llm;
  if (!taskActive(t) || !t.ctrl) return;
  t._stopping = true; t.reason = '用户停止'; emitTask(t, true); persistTask(t);
  try { t.ctrl.abort(); } catch (_) { /* 已中止 */ }
}
export function taskCanSave(t) {
  return !!(t && t.status === 'done' && !t.savedFile && !t.truncated && t.finishReason !== 'length' && String(t.text || '').trim());
}
async function loadLlmItem(id) {
  if (!id) return null;
  const r = await readJson('/api/deckscript/c-tasks/item?id=' + encodeURIComponent(id));
  const t = r.task || null;
  return t ? upsertTask(t, true) : null;
}
export function viewLlmTask(id) {
  const t = getTask(id); if (!t) return false;
  llm = t; syncTaskEditor(t);
  const box = $('dsLlmBox'); if (box) box.hidden = false;
  return true;
}
// 收起后从①再次找到同一份结果（流式中可以查看，完成草稿可以保存；不会开始新任务）。
export async function openLatestLlmTask() {
  if (llmStarting) return;
  let t = getActiveTask() || llm || getTasks().slice().sort((a, b) => taskTime(b) - taskTime(a))[0];
  try { if (t && !t._textLoaded && !taskActive(t)) t = await loadLlmItem(t.id) || t; }
  catch (e) { toast('读取上次 c 任务失败：' + e.message, 6000); return; }
  if (!t) { toast('还没有生成任务：请先“调用大模型生成 c”；也可以到“实时生成”查看任务记录。', 5000); return; }
  llm = t; syncTaskEditor(t);
  const preview = $('dsPreview'); if (preview) preview.hidden = false;
  setPreviewExpanded(true); updateMaxBtn();
  const box = $('dsLlmBox'); if (box) box.hidden = false;
  setPreviewMsg('正在查看上次 c 任务：' + t.id + ' · ' + (taskCanSave(t) ? '可保存到生成记录' : '草稿保留，未保存为正式 c'));
}
export async function saveLlmTask(id) {
  let t = getTask(id) || llm;
  if (!t || t._userSaving) return;
  if (t.savedFile) { toast('该任务已保存正式 c：' + t.savedFile); return; }
  if (t.status !== 'done') { toast('任务尚未完成（' + t.status + '），请先完成或重试；草稿不会保存为正式 c。', 6000); return; }
  t._userSaving = true; emitTask(t, true);
  try {
    // 先等后台持久化 FIFO；不让一次自动保存 Promise 使显式点击静默返回。
    await taskSaveChain.catch(() => {});
    if (!t._textLoaded || !String(t.text || '').trim()) t = await loadLlmItem(t.id) || t;
    if (!String(t.text || '').trim()) { toast('任务全文尚未读取到，内容为空，未保存；请到“实时生成”重新打开该任务或刷新后重试。', 7000); return; }
    if (!taskCanSave(t)) { toast('任务未完整完成（' + (t.finishReason === 'length' || t.truncated ? '模型输出达到上限、内容被截断' : t.status) + '），已保留草稿，不能保存为正式 c；请重试。', 8000); return; }
    if (llm && llm.id === t.id) syncTaskEditor(t);
    const src = baseName(t.sourceFirst).replace(/\.[^.]+$/, '');
    const r = await postJson('/api/deckscript/output', { kind: 'c', runId: t.runId || '', base: src || '未命名', content: t.text || '', format: t.format === 'html' ? 'html' : undefined,
      htmlOptions: t.format === 'html' ? (t.htmlOptions || HTML_OPT_DEFAULT) : undefined,
      meta: { model: t.actualModel, records: t.llmRecords || [], source: 'deckscript', account: t.account, requestedModel: t.requestedModel, status: t.status, stages: t.stages.length, taskId: t.id, finishReason: t.finishReason, maxTokens: t.maxTokens } });
    t.savedFile = r.file && (r.file.rel || r.file.name) || '';
    t.savedHtml = r.html && (r.html.file || r.html.name) ? r.html : null;
    t._userSaving = false; emitTask(t, true); await persistTask(t, true);
    const h = t.savedHtml ? ' + ' + t.savedHtml.name : '';
    setPreviewMsg('c.md' + h + ' 已保存：' + t.savedFile + ' → ' + (r.file && r.file.dir || '') + '（③ 生成记录可查看；Slide 默认目录 history/c）');
    toast('c.md' + h + ' 已保存：' + t.savedFile + (r.html && r.html.error ? '；HTML 生成失败：' + r.html.error : ''), 7000);
    try { await loadTree(); } catch (_) { /* 刷新树失败不影响保存 */ }
  } catch (e) { t._userSaving = false; emitTask(t, true); toast('保存 c.md 失败：' + (e.message || e), 7000); }
  finally { t._userSaving = false; if (llm && llm.id === t.id) syncTaskEditor(t); }
}
async function saveLlmC() { return saveLlmTask(); }
export async function exportLlmTaskDraft(id) {
  let t = getTask(id) || llm;
  if (!t) return;
  if (!t.text && t.id) { try { t = (await readJson('/api/deckscript/c-tasks/item?id=' + encodeURIComponent(t.id))).task; } catch (_) { /* 内存草稿 */ } }
  if (!t.text) { toast('该任务没有已生成的内容。'); return; }
  const blob = new Blob([t.text], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (baseName(t.sourceFirst).replace(/\.[^.]+$/, '') || 'c') + '-草稿-' + t.id + '.md';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  toast('已导出草稿（未完成内容不会进入正式 c 目录）', 5000);
}
function syncCFmt() {
  const b = $('dsLlmSaveC');
  if (b && !(llm && llm.status === 'done' && !llm.savedFile)) b.textContent = saveTextFor(cFormat());
  const g = $('dsLlmGenC');
  if (g) g.title = '调用大模型生成 c，自动切到“实时生成”查看；切换页签不中断。产物格式：' + (cFormat() === 'html' ? 'Markdown + HTML 单文件' : 'Markdown');
}
function updateLlmControls() {
  const gen = $('dsLlmGenC'), st = $('dsLlmState');
  if (!gen) return;
  gen.disabled = !llmReady() || llmStarting || !!getActiveTask();
  gen.title = llmStarting ? '正在准备生成任务…' : llmReady() ? '调用大模型生成 c（自动打开实时生成；切换页签不取消）' : llmStateText(llmStatus);
  if (st && !(llmStatus && llmStatus.loadError)) st.textContent = llmStatus ? llmStateText(llmStatus) : '';
}
async function refreshLlmAccounts() {
  try { llmStatus = await fetchLlmStatus(); fillAccountSelect($('dsLlmAccount'), llmStatus); }
  catch (e) { llmStatus = { accounts: [], remote: null, loadError: e.message }; const s = $('dsLlmState'); if (s) s.textContent = '读取文本模型失败：' + e.message; }
  updateLlmControls();
}
function initLlmC() {
  if (!$('dsLlmGenC')) return;
  bindAccountSelect($('dsLlmAccount'));
  $('dsLlmGenC').addEventListener('click', () => startLlmC());
  const saveC = $('dsLlmSaveC');
  if (saveC) saveC.addEventListener('click', () => saveLlmC());
  const reopen = $('dsLlmOpenC');
  if (reopen) reopen.addEventListener('click', () => openLatestLlmTask().catch(e => toast('打开上次 c 失败：' + (e.message || e), 6000)));
  const close = $('dsLlmClose'); if (close) close.addEventListener('click', () => window.dispatchEvent(new CustomEvent('ds:open-live', { detail: { id: llm && llm.id } })));
  refreshLlmAccounts();
}
export function isLlmRunning() { return !!getActiveTask(); }


// ---------- 2026-12-28 第 12 批（3.4）：“② 生成记录”的操作钩子 ----------
// “复用本次配置”：回填场景 + 16 项本次覆盖（原值 rawOverrides）+ 运行选项（篇幅 / 备注 / 时长 / 分段上限 / 输出格式 / JSON 附录）。
// 源文件不回填（记录里只有路径，可能已移动）；“同时复制到 exports”一律不勾，避免重复副本。返回回填的覆盖项数。
export function applyRunConfig(run) {
  if (!run || !run.id) return 0;
  const scId = String((run.scenario && run.scenario.id) || '');
  S.policyOv = {};
  S.scenarioId = scId;
  const raw = run.rawOverrides && typeof run.rawOverrides === 'object' && !Array.isArray(run.rawOverrides) ? run.rawOverrides : {};
  POLICY_FIELDS.forEach(f => {
    if (!Object.prototype.hasOwnProperty.call(raw, f.key) || raw[f.key] == null) return;
    const v = raw[f.key];
    S.policyOv[f.key] = Array.isArray(v) ? v.join('\n') : String(v);
  });
  const setVal = (id, val) => { const el = $(id); if (!el) return; el.value = val || ''; if (el.value !== (val || '')) el.value = ''; };
  setVal('dsDepth', raw.depth); setVal('dsNotes', raw.notes);
  const dur = parseInt(raw.durationMin, 10);
  setVal('dsDuration', dur > 0 ? String(dur) : '');
  const o = run.options || {};
  const mc = $('dsMaxChars');
  if (mc && o.maxChars) {
    const m = String(o.maxChars);
    if (!Array.from(mc.options).some(x => x.value === m)) { const op = document.createElement('option'); op.value = m; op.textContent = m + ' 字符（本次记录）'; mc.appendChild(op); }
    mc.value = m;
  }
  if ($('dsToolFormat')) $('dsToolFormat').value = o.toolFormat === 'pku' ? 'pku' : 'generic';
  if ($('dsJsonAppendix')) $('dsJsonAppendix').checked = o.jsonAppendix !== false;
  if ($('dsCopyExports')) $('dsCopyExports').checked = false;
  renderPolicyGrid(); renderScenarioOptions(); updateGenStats();
  return Object.keys(S.policyOv).length;
}
function findTreeNode(items, path) {
  for (const it of (items || [])) {
    if (it.path === path) return it;
    if (it.children) { const f = findTreeNode(it.children, path); if (f) return f; }
  }
  return null;
}
// “作为源 a 再生成”：把生成记录里的 b / c 文件加入源选择（切回页签① 由 index.js 处理）。
// 文件所在目录不是当前工作目录时，以“临时目录”方式打开（同“打开”按钮，不写设置）。
export async function useAsSource(item) {
  const dir = String((item && item.dir) || '').replace(/\\/g, '/').replace(/\/+$/, '');
  const name = String((item && item.name) || '');
  if (!dir || !name) { toast('该文件没有可用的所在目录（已归档或手工移走）', 5000); return false; }
  const nrm = p => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  if (nrm(S.treeRoot) !== nrm(dir)) await loadTempTree(dir);
  let node = findTreeNode(S.treeData, name);
  if (!node) {
    node = { name, type: 'file', path: name, abs: dir + '/' + name, size: Number(item.size) || 0 };
    S.treeData.push(node);
  }
  S.selected.set(node.path, { type: 'file', name: node.name, path: node.path, abs: node.abs || (dir + '/' + node.name), size: node.size || 0 });
  S.srcSel.set(node.path, { on: true, mode: 'auto' });
  renderTree(); renderSelectedList(); onSelectionChanged();
  toast('已加入源文件 a：' + name + '\n所在目录按“临时目录”打开（只对本次有效，不修改设置）：' + dir, 6000);
  return true;
}
export { formatStampDate };
