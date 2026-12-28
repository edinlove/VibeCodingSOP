// 2026-12-25 DeckScript 页签 ①“面向对象脚本编辑”：场景配置 + 内容策略覆盖 + 生成/预览/保存。
// 输入：工作目录中勾选的全量内容脚本 a + 场景库中的一份场景 + 本页修改；
// 输出（b）：POST /api/deckscript/generate，写 <面向对象脚本工作目录>/<a基名>-面向对象-<场景id>-<YYYYMMDD-HHmmss>.md。
// VCSOP 不调用大模型：b 交给大模型生成面向对象内容脚本 c（c 是阶段 C 的输入）。
import { S, POLICY_FIELDS, POLICY_GROUPS, OV_LABELS, POLICY_TEXT_KEYS, scenarioDefault, $, esc, toast, postJson, splitLines, extOf, baseName, formatStampDate, copyText, EMBED_EXTS, currentScenario, sourceLabel } from './state.js';
import { updateStats, loadTree, loadTempTree, renderTree, renderSelectedList } from './tree.js';
// 2026-12-28 第 11 批（4C）：删除“目标模型”（src/core/modelHint.js 已删除），只有“文本模型”
// 2026-12-27 第 9 批（D-2）：调用大模型生成 c（多份 b 逐段生成 + 合并调用，只合并不改写；Slide 解析只提示）
import { fetchLlmStatus, fillAccountSelect, bindAccountSelect, llmStateText, accountLabel, buildCStages, C_HTML_NOTE, runStages, fillActualModel, checkGenerationInfo, fmtChars as llmChars } from '../../core/llmRun.js';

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
      '<div><b>受众与关注</b>' + esc(sc.audience.roles || '—') + (sc.audience.concerns && sc.audience.concerns.length ? '：' + esc(sc.audience.concerns.join('；')) : '') + '</div>' +
      '<div><b>目的与期望</b>' + esc(sc.purpose.goal || '—') + (sc.purpose.outcome ? ' → ' + esc(sc.purpose.outcome) : '') + '</div>' +
      '<div><b>主线</b>' + esc(listText(sc.narrative)) + '</div>' +
      '<div><b>关键问题</b>' + esc(listText(sc.questions)) + '</div>' +
      '<div><b>必须包含 / 排除</b>' + esc(listText(sc.mustInclude)) + ' / ' + esc(listText(sc.mustExclude)) + '</div>' +
      '<div><b>忽略 / 保留</b>' + esc(listText(sc.omit)) + ' / ' + esc(listText(sc.keep)) + '</div>' +
      '</div>';
    const ed = $('dsEditCur');
    if (ed) ed.addEventListener('click', () => window.dispatchEvent(new CustomEvent('ds:edit-scenario', { detail: { id: sc.id } })));
  }
  const clr = $('dsClearOv');
  if (clr) clr.addEventListener('click', () => clearOverrides());
}
function listText(arr) { return (arr && arr.length) ? arr.join('；') : '—'; }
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
    ov[f.key] = POLICY_TEXT_KEYS.includes(f.key) ? s.trim() : splitLines(s);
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
    setPreviewMsg('已保存：' + S.lastFiles.map(f => f.name).join('、') + ' → ' + res.outDir);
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
function setPreviewMsg(msg, isErr) {
  ['dsPreviewMsg', 'dsOpsMsg'].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('is-err', !!isErr);
  });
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
// ---------- 2026-12-28 第 14+15 批：产物格式（md / html）+ HTML 选项（Q2 A：只放在“调用大模型生成 c”附近，不进工具栏设置） ----------
const CFMT_KEY = 'vcsop.deck.cFormat';
const HTML_OPT_KEY = 'vcsop.deck.htmlOpt';
const HTML_OPT_DEFAULT = { font: 'embedded', margins: 'narrow', theme: 'auto', appendix: 'collapsed' };
const HTML_OPT_ENUM = { font: ['embedded', 'system'], margins: ['narrow', 'wide'], theme: ['auto', 'light', 'dark'], appendix: ['collapsed', 'open'] };
function readJsonLS(key) { try { const j = JSON.parse(localStorage.getItem(key) || 'null'); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch (_) { return null; } }
function cFormat() { const el = $('dsCFormat'); return el && el.value === 'html' ? 'html' : 'md'; }
function htmlOptions() {
  const raw = readJsonLS(HTML_OPT_KEY) || {};
  const o = {};
  Object.keys(HTML_OPT_DEFAULT).forEach(k => { o[k] = HTML_OPT_ENUM[k].indexOf(String(raw[k] || '')) >= 0 ? String(raw[k]) : HTML_OPT_DEFAULT[k]; });
  return o;
}
function saveTextFor(fmt) { return fmt === 'html' ? '保存 c.md + c.html 到生成记录' : '保存 c.md 到生成记录'; }
function syncCFmt() {
  const fmt = cFormat();
  const b = $('dsLlmSaveC');
  if (b && !(llm && llm.running) && !llm) b.textContent = saveTextFor(fmt);
  const g = $('dsLlmGenC');
  if (g) g.title = '按“分段上限”把 b 逐份交给文本模型生成，再合并（只合并不改写）；产物格式：' + (fmt === 'html' ? 'Markdown + HTML 单文件（思源宋体、小四 16px、窄边距，手机阅读；c.md 照常保存，Slide 页仍用 c.md）' : 'Markdown（Slide 页“输入脚本 c”用）') + '；确认后才写入生成记录';
}
function bindHtmlOpt() {
  const sel = $('dsCFormat'); if (!sel) return;
  let stored = 'md';
  try { stored = localStorage.getItem(CFMT_KEY) === 'html' ? 'html' : 'md'; } catch (_) { /* 无 localStorage */ }
  sel.value = stored;
  sel.addEventListener('change', () => {
    try { localStorage.setItem(CFMT_KEY, cFormat()); } catch (_) { /* 忽略 */ }
    syncCFmt();
    toast(cFormat() === 'html' ? '产物格式：Markdown + HTML 单文件（保存 c.md 时同时生成同名 .html；思源宋体、小四 16px、窄边距；选项见“HTML 选项”）' : '产物格式：Markdown（Slide 页“输入脚本 c”用）', 5200);
  });
  const form = { dsHtmlFont: 'font', dsHtmlMargins: 'margins', dsHtmlTheme: 'theme', dsHtmlAppendix: 'appendix' };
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
function updateLlmControls() {
  const gen = $('dsLlmGenC'), st = $('dsLlmState');
  if (!gen) return;
  const running = !!(llm && llm.running);
  const can = llmReady();
  gen.disabled = !can || running;
  gen.title = can ? '按“分段上限”把 b 逐份交给文本模型生成，再合并（只合并不改写）；确认后才写入工作目录' : ((llmStatus && !llmStatus.loadError) ? llmStateText(llmStatus) : '正在读取文本模型…');
  if (st && !(llmStatus && llmStatus.loadError)) st.textContent = llmStatus ? llmStateText(llmStatus) : '';
}
async function refreshLlmAccounts() {
  try {
    llmStatus = await fetchLlmStatus();
    fillAccountSelect($('dsLlmAccount'), llmStatus);
  } catch (e) {
    llmStatus = { accounts: [], remote: null, loadError: e.message };
    const s = $('dsLlmState'); if (s) s.textContent = '读取文本模型失败：' + e.message;
  }
  updateLlmControls();
}
function llmProg(text) { const el = $('dsLlmProg'); if (el) el.textContent = text || ''; }
function llmInfo(extra) {
  const el = $('dsLlmInfo'); if (!el || !llm) return;
  const sel = $('dsLlmAccount');
  const acc = llmStatus && llmStatus.accounts ? llmStatus.accounts.find(a => a.id === sel.value) : null;
  const parts = ['账户：' + esc(accountLabel(acc) || '默认文本模型')];
  if (llm.model) parts.push('实际模型：' + esc(llm.model));
  if (extra) parts.push(esc(extra));
  el.innerHTML = parts.join(' · ');
}
function llmDiagHtml(html) { const el = $('dsLlmDiag'); if (el) el.innerHTML = html || ''; }
function scheduleLlmText() {
  if (llmRaf) return;
  llmRaf = requestAnimationFrame(() => {
    llmRaf = 0;
    const pre = $('dsLlmText'); if (!pre || !llm) return;
    const nearBottom = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 60;
    pre.textContent = llm.text;
    if (nearBottom) pre.scrollTop = pre.scrollHeight;
  });
}
function tickLlm() {
  if (!llm) return;
  const sec = llm.startedAt ? Math.round((Date.now() - llm.startedAt) / 1000) : 0;
  const total = llm.stages ? llm.stages.length : 1;
  const cur = Math.min(total, (llm.results ? llm.results.length : 0) + (llm.running ? 1 : 0)) || 1;
  llmProg((total > 1 ? '第 ' + cur + ' / ' + total + ' 段 · ' : '') + (llm.running ? '已收 ' : '共 ') + llmChars(llm.text.length) + (llm.startedAt ? ' · ' + sec + ' 秒' : ''));
}
export function closeLlmBox() {
  if (llm && llm.running && llm.ctrl) { try { llm.ctrl.abort(); } catch (_) { /* 忽略 */ } }
  llm = null;
  const box = $('dsLlmBox'); if (box) box.hidden = true;
  const pre = $('dsLlmText'); if (pre) pre.textContent = '';
  ['dsLlmProg', 'dsLlmInfo', 'dsLlmDiag'].forEach(id => { const el = $(id); if (el) { el.textContent = ''; el.innerHTML = ''; } });
  ['dsLlmStop', 'dsLlmRetry', 'dsLlmRetryFail'].forEach(id => { const el = $(id); if (el) el.hidden = true; });
  const save = $('dsLlmSaveC'); if (save) { save.disabled = true; save.textContent = saveTextFor(cFormat()); }
  updateLlmControls();
}
async function parseForSlide(text) {
  try {
    const r = await postJson('/api/slide/parse', { text, name: 'c（大模型生成，未保存）' });
    return r || null;
  } catch (e) { return { error: e.message || String(e) }; }
}
function renderSlideDiag(r, info) {
  if (!r || r.error) { llmDiagHtml('<div class="ds-diag warn">Slide 解析不可用：' + esc((r && r.error) || '未知错误') + '（不影响保存）</div>'); return; }
  const st = r.stats || {};
  const list = (r.diagnostics || []).filter(d => d.level !== 'info');
  const infos = (r.diagnostics || []).filter(d => d.level === 'info');
  const head = r.ok
    ? '<div class="ds-diag ok">Slide 解析通过：' + (st.chapters || 0) + ' 章 · ' + (st.pages || 0) + ' 页' + ((r.meta && r.meta.title) ? ' · ' + esc(r.meta.title) : '') + (list.length ? '（' + list.length + ' 条提示）' : '') + '</div>'
    : '<div class="ds-diag err">Slide 解析未通过：' + list.length + ' 条阻断（只提示，不阻止保存）</div>';
  const items = list.slice(0, 30).map(d => '<li class="' + esc(d.level) + '">[' + esc(d.level) + '] ' + esc(d.message) + '</li>').join('');
  llmDiagHtml(head + (items ? '<ul class="ds-llm-diag-list">' + items + '</ul>' : '') + (infos.length ? '<div class="ds-muted">另有 ' + infos.length + ' 条说明（附录 D 等）</div>' : '') + (info ? '<div class="ds-muted">' + esc(info) + '</div>' : ''));
}
async function startLlmC(opts) {
  const retry = !!(opts && opts.retry);
  if (llm && llm.running) return;
  if (!llmReady()) { toast(llmStateText(llmStatus) || '未配置文本模型', 6000); return; }
  // 每次调用都按“当前选择 + 当前配置”重新 dryRun（不写文件）：避免源文件 / 场景 / 分段上限改了之后仍用旧的 b 预览
  await previewGenerate();
  if (!S.preview || !S.preview.files || !S.preview.files.length) { if (S.preview && S.preview.blocked) toast('有阻断问题：请先按上方诊断修改后再调用大模型', 6000); return; }
  // 2026-12-28 第 14+15 批（Q2 A）：产物格式在调用时决定；HTML 模式在每段 / 合并消息末尾追加图表块说明（b 文件不变）
  const wantHtml = cFormat() === 'html';
  const stages = buildCStages(S.preview.files, wantHtml ? { appendNote: C_HTML_NOTE } : null);
  if (!stages.length) { toast('没有可用的 b 提示词（请先勾选全量内容脚本 a 并生成预览）', 6000); return; }
  let startAt = 0, prev = [];
  if (retry && llm && llm.failedAt >= 0 && llm.results && llm.results.length) { startAt = llm.failedAt; prev = llm.results.slice(0, startAt); }
  const ctrl = new AbortController();
  // 2026-12-28 第 12 批（3.5）：记下账户与请求模型，保存 c.md 时写进 history/runs/<runId>.json（c.account / requestedModel）
  const selAcc = llmStatus && llmStatus.accounts ? llmStatus.accounts.find(a => a.id === $('dsLlmAccount').value) : null;
  llm = { ctrl, running: true, stages, results: prev, text: startAt ? (prev[startAt - 1] || {}).text || '' : '', model: '', status: 'running', startedAt: Date.now(), failedAt: -1, saved: null, error: '', slide: null,
    account: selAcc ? { id: String(selAcc.id || ''), name: String(selAcc.name || '') } : null,
    requestedModel: selAcc && selAcc.settings ? String(selAcc.settings.model || '') : '',
    wantHtml, htmlOpt: wantHtml ? htmlOptions() : null, savedHtml: null };
  $('dsLlmBox').hidden = false;
  $('dsLlmText').textContent = llm.text; llmDiagHtml('');
  $('dsLlmStop').hidden = false; $('dsLlmRetry').hidden = true; $('dsLlmRetryFail').hidden = true;
  // 2026-12-28 CDP 发现：saveTextFor 比较的是字符串 'html'，这里原来传布尔 wantHtml → HTML 模式也显示“保存 c.md 到生成记录”
  $('dsLlmSaveC').disabled = true; $('dsLlmSaveC').textContent = saveTextFor(wantHtml ? 'html' : 'md');
  llmInfo(startAt ? '从第 ' + (startAt + 1) + ' 段重试（前 ' + startAt + ' 段已保留）' : '');
  tickLlm();
  updateLlmControls();
  const res = await runStages({
    accountId: $('dsLlmAccount').value || undefined,
    kind: 'deck-c',
    stages,
    // 2026-12-28 第 11 批（4C）：不再传“目标模型”；工具版本由服务端 readAppVersion 补
    signal: ctrl.signal,
    startAt,
    prevTexts: prev,
    onStage: c => { if (!llm || llm.ctrl !== ctrl) return; llmProg((stages.length > 1 ? '第 ' + (c.index + 1) + ' / ' + c.total + ' 段 · ' : '') + '正在生成：' + c.stage.title); },
    onChunk: c => { if (!llm || llm.ctrl !== ctrl) return; llm.text = c.text; scheduleLlmText(); tickLlm(); },
    onStageDone: c => { if (!llm || llm.ctrl !== ctrl) return; llm.text = c.text; scheduleLlmText(); },
  });
  if (!llm || llm.ctrl !== ctrl) return;
  llm.running = false;
  llm.results = res.results || llm.results;
  $('dsLlmStop').hidden = true;
  const sec = Math.round((Date.now() - llm.startedAt) / 1000);
  if (res.cancelled) {
    llm.status = 'cancelled';
    llmProg('已取消（已收 ' + llmChars(llm.text.length) + '，未保存；已完成的段保留，可“重试”）');
    $('dsLlmRetryFail').hidden = !(llm.results && llm.results.length < stages.length);
    if (!$('dsLlmRetryFail').hidden) llm.failedAt = llm.results.length;
    toast('已取消：未保存。', 5000);
  } else if (res.error) {
    llm.status = 'error'; llm.error = res.error; llm.failedAt = res.failedAt;
    llmProg('失败：' + res.error);
    $('dsLlmRetryFail').hidden = false;
    $('dsLlmRetryFail').textContent = llm.results && llm.results.length ? ('从第 ' + (llm.failedAt + 1) + ' 段重试') : '重试';
    $('dsLlmRetry').hidden = false;
    llmInfo('用时 ' + sec + ' 秒');
    toast('调用大模型失败：' + res.error, 7000);
  } else {
    const last = llm.results[llm.results.length - 1] || { text: llm.text };
    const f = fillActualModel(last.text, res.model || last.model);
    llm.text = f.text; llm.model = res.model || last.model || '';
    llm.records = llm.results.map(r => r.record).filter(Boolean);
    llm.status = 'done';
    scheduleLlmText();
    llmProg('完成 · ' + (stages.length > 1 ? stages.length + ' 段 · ' : '') + llmChars(llm.text.length) + ' · ' + sec + ' 秒（未保存' + (wantHtml ? '；保存时同时生成 HTML 单文件' : '') + '）');
    llmInfo((last.usage ? 'tokens ' + (last.usage.prompt || 0) + '/' + (last.usage.completion || 0) + '/' + (last.usage.total || 0) + ' · ' : '') + '用时 ' + sec + ' 秒');
    $('dsLlmRetry').hidden = false;
    $('dsLlmSaveC').disabled = false;
    const c = checkGenerationInfo(llm.text, f.filled);
    llm.slide = await parseForSlide(llm.text);
    if (!llm || llm.ctrl !== ctrl) return;
    renderSlideDiag(llm.slide, c.notes.join('；'));
  }
  updateLlmControls();
}
async function saveLlmC() {
  if (!llm || llm.status !== 'done' || llm.saved) return;
  const btn = $('dsLlmSaveC'); btn.disabled = true; btn.textContent = '保存中…';
  try {
    // 文件名用源脚本 a 的基名（如“讲座底稿-面向对象内容-<时间>.md”），没有源时退回 b 的基名
    const src0 = selectedSources()[0];
    const base = (src0 && src0[0] ? baseName(src0[0]).replace(/\.[^.]+$/, '') : '') || (S.preview && S.preview.base) || '未命名';
    // 2026-12-28 第 12 批（3.3/3.5）：写 deckscript/history/c/<runId>/，并回写 run.c（账户 / 请求→实际模型 / 状态 / 调用记录 / 保存文件）
    // 2026-12-28 第 14+15 批：产物格式 = HTML 时带 format/htmlOptions，服务端保存 c.md 后渲染同名 .html（Q1 A：md 始终是源）
    const r = await postJson('/api/deckscript/output', { kind: 'c', runId: S.lastRunId || '', base, content: llm.text,
      format: llm.wantHtml ? 'html' : undefined, htmlOptions: llm.wantHtml ? (llm.htmlOpt || htmlOptions()) : undefined,
      meta: { model: llm.model, records: llm.records || [], source: 'deckscript', account: llm.account, requestedModel: llm.requestedModel, status: llm.status, stages: (llm.stages || []).length } });
    llm.saved = r.file;
    // 2026-12-28 CDP 发现：服务端返回的 html 原来只有 name（没有 file）→ 这里判成“没生成 HTML”，按钮 / Toast 显示 md 文案
    const h = r.html && (r.html.file || r.html.name) ? r.html : null;
    const hErr = r.html && r.html.error ? String(r.html.error) : '';
    llm.savedHtml = h;
    const hTxt = h ? ' + ' + h.name + '（' + Math.max(1, Math.round(h.bytes / 1024)) + ' KB，手机阅读）' : (hErr ? '；HTML 生成失败：' + hErr : '');
    setPreviewMsg('c.md' + (h ? ' + c.html' : '') + ' 已保存：' + r.file.name + hTxt + ' → ' + r.file.dir + '（② 生成记录可查看与预览 HTML；Slide 页“输入脚本 c”默认目录即此文件夹）');
    toast('c.md' + (h ? ' + c.html' : '') + ' 已保存：' + r.file.name + hTxt, hErr ? 9000 : 7000);
    if (hErr) toast('HTML 单文件生成失败（c.md 已保存）：' + hErr, 9000);
    btn.textContent = h ? '已保存 c.md + c.html' : '已保存 c.md';
    try { await loadTree(); } catch (_) { /* 刷新文件树失败不影响保存 */ }
  } catch (e) {
    toast('保存 c.md 失败：' + (e.message || e), 7000);
    btn.textContent = saveTextFor(llm.wantHtml ? 'html' : 'md');
    btn.disabled = false;
  }
}
function initLlmC() {
  if (!$('dsLlmGenC')) return;
  bindAccountSelect($('dsLlmAccount'));
  $('dsLlmGenC').addEventListener('click', () => startLlmC());
  $('dsLlmStop').addEventListener('click', () => { if (llm && llm.ctrl) { llmProg('正在停止…'); try { llm.ctrl.abort(); } catch (_) { /* 忽略 */ } } });
  $('dsLlmRetry').addEventListener('click', () => { if (llm) llm.failedAt = -1; startLlmC(); });
  $('dsLlmRetryFail').addEventListener('click', () => startLlmC({ retry: true }));
  $('dsLlmSaveC').addEventListener('click', saveLlmC);
  $('dsLlmClose').addEventListener('click', closeLlmBox);
  refreshLlmAccounts();
}
export function isLlmRunning() { return !!(llm && llm.running); }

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
