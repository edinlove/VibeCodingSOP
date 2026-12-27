// 2026-12-25 DeckScript 页签 ①“面向对象脚本编辑”：场景配置 + 内容策略覆盖 + 生成/预览/保存。
// 输入：工作目录中勾选的全量内容脚本 a + 场景库中的一份场景 + 本页修改；
// 输出（b）：POST /api/deckscript/generate，写 <面向对象脚本工作目录>/<a基名>-面向对象-<场景id>-<YYYYMMDD-HHmmss>.md。
// VCSOP 不调用大模型：b 交给大模型生成面向对象内容脚本 c（c 是阶段 C 的输入）。
import { S, POLICY_FIELDS, $, esc, toast, postJson, splitLines, extOf, baseName, formatStampDate, copyText, EMBED_EXTS, currentScenario } from './state.js';
import { updateStats, loadTree } from './tree.js';
import { getModelHint, bindModelHint } from '../../core/modelHint.js';
// 2026-12-27 第 9 批（D-2）：调用大模型生成 c（多份 b 逐段生成 + 合并调用，只合并不改写；Slide 解析只提示）
import { fetchLlmStatus, fillAccountSelect, bindAccountSelect, llmStateText, accountLabel, buildCStages, runStages, fillActualModel, checkGenerationInfo, fmtChars as llmChars } from '../../core/llmRun.js';

const DEPTH_LABEL = { concise: '精炼', standard: '标准', detailed: '详尽' };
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

// ---------- 场景 ----------
export function renderScenarioOptions() {
  const sel = $('dsScenarioSelect');
  const cur = S.scenarioId;
  const enabled = S.scenarios.filter(s => s.enabled !== false);
  const fav = enabled.filter(s => s.favorite);
  const rest = enabled.filter(s => !s.favorite);
  const opt = (s) => '<option value="' + esc(s.id) + '">' + esc(s.name) + '（' + esc(s.id) + '）</option>';
  sel.innerHTML = '<option value="">自定义（不套用场景）</option>' +
    (fav.length ? '<optgroup label="常用">' + fav.map(opt).join('') + '</optgroup>' : '') +
    '<optgroup label="场景库">' + rest.map(opt).join('') + '</optgroup>';
  if (cur && !enabled.some(s => s.id === cur)) {
    sel.insertAdjacentHTML('beforeend', '<option value="' + esc(cur) + '">' + esc((currentScenario() || {}).name || cur) + '（已停用）</option>');
  }
  sel.value = cur || '';
  renderDetail();
}
function clearFields() {
  ['dsAudience', 'dsPurpose', 'dsMustInclude', 'dsMustExclude', 'dsAddendum'].forEach(id => { $(id).value = ''; });
  ['dsDepth', 'dsNotes'].forEach(id => { $(id).value = ''; });
  S.policyOv = {};
  renderPolicyGrid();
}
export function useScenario(id) {
  S.scenarioId = id || '';
  const sc = currentScenario();
  if (!sc) { clearFields(); $('dsScenarioSelect').value = ''; renderDetail(); updateGenStats(); return; }
  $('dsAudience').value = sc.audience.roles || '';
  $('dsPurpose').value = sc.purpose.goal || '';
  $('dsMustInclude').value = (sc.mustInclude || []).join('，');
  $('dsMustExclude').value = (sc.mustExclude || []).join('，');
  $('dsAddendum').value = '';
  $('dsDepth').value = '';
  $('dsNotes').value = '';
  S.policyOv = {};
  $('dsScenarioSelect').value = sc.id;
  renderPolicyGrid();
  renderDetail();
  updateGenStats();
}
function listText(arr) { return (arr && arr.length) ? arr.join('；') : '—'; }
function renderDetail() {
  const box = $('dsScenarioDetail');
  const sc = currentScenario();
  if (!sc) {
    box.innerHTML = '<div class="ds-muted">未套用场景：只按下方“受众 / 目的 / 必须包含 / 必须排除 / 加强与补充”生成，b 中没有主线骨架与裁剪策略。建议从“面向对象场景库”选一个场景。</div>';
    return;
  }
  box.innerHTML =
    (sc.description ? '<div class="ds-detail-desc">' + esc(sc.description) + '</div>' : '') +
    '<div class="ds-detail-grid">' +
    '<div><b>受众与关注</b>' + esc(sc.audience.roles || '—') + (sc.audience.concerns && sc.audience.concerns.length ? '：' + esc(sc.audience.concerns.join('；')) : '') + '</div>' +
    '<div><b>目的与期望</b>' + esc(sc.purpose.goal || '—') + (sc.purpose.outcome ? ' → ' + esc(sc.purpose.outcome) : '') + '</div>' +
    '<div><b>主线</b>' + esc(listText(sc.narrative)) + '</div>' +
    '<div><b>焦点 / 压缩</b>' + esc(listText(sc.focus)) + ' / ' + esc(listText(sc.condense)) + '</div>' +
    '<div><b>忽略 / 保留</b>' + esc(listText(sc.omit)) + ' / ' + esc(listText(sc.keep)) + '</div>' +
    '<div><b>篇幅 · 备注</b>' + esc(DEPTH_LABEL[sc.depth] || sc.depth) + ' · ' + esc(NOTES_LABEL[sc.notes] || sc.notes) + (sc.source === 'builtin-modified' ? ' · 已修改' : sc.source === 'custom' ? ' · 自定义场景' : '') + '</div>' +
    '</div>';
}

// ---------- 内容策略覆盖 ----------
function renderPolicyGrid() {
  const grid = $('dsPolicyGrid');
  const sc = currentScenario();
  grid.innerHTML = '';
  POLICY_FIELDS.forEach(f => {
    const on = S.policyOv[f.key] !== undefined;
    const card = document.createElement('div');
    card.className = 'ds-policy-card' + (on ? ' is-over' : '');
    const def = sc && Array.isArray(sc[f.key]) ? sc[f.key] : [];
    card.innerHTML =
      '<div class="ds-policy-head"><label class="ds-check"><input type="checkbox" data-key="' + f.key + '"' + (on ? ' checked' : '') + '> 覆盖“' + esc(f.label) + '”</label><span class="ds-muted">' + esc(f.hint) + '</span></div>' +
      '<div class="ds-policy-default" title="' + esc(def.join('；')) + '">' + (def.length ? '场景默认：' + esc(def.join('；')) : (sc ? '场景默认：（无）' : '未选场景')) + '</div>' +
      '<textarea rows="3" data-key="' + f.key + '"' + (on ? '' : ' disabled') + ' placeholder="每行一项">' + esc(on ? S.policyOv[f.key] : '') + '</textarea>';
    grid.appendChild(card);
  });
}
function bindPolicy() {
  const grid = $('dsPolicyGrid');
  grid.addEventListener('change', e => {
    const cb = e.target;
    if (!cb || cb.type !== 'checkbox' || !cb.dataset.key) return;
    const key = cb.dataset.key;
    const ta = grid.querySelector('textarea[data-key="' + key + '"]');
    if (cb.checked) { S.policyOv[key] = ta.value; ta.disabled = false; }
    else { delete S.policyOv[key]; ta.disabled = true; ta.value = ''; }
    cb.closest('.ds-policy-card').classList.toggle('is-over', cb.checked);
    if (cb.checked) ta.focus();
  });
  grid.addEventListener('input', e => {
    const ta = e.target;
    if (ta && ta.tagName === 'TEXTAREA' && ta.dataset.key && S.policyOv[ta.dataset.key] !== undefined) S.policyOv[ta.dataset.key] = ta.value;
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
  if (sc) sc.textContent = S.scenarioId ? ((currentScenario() || {}).name || S.scenarioId) : '自定义';
  const g = $('dsGenerate');
  if (g && !g.dataset.busy) g.title = n ? ('组装面向对象内容提示词 b（' + n + ' 份源脚本 a）并保存到工作目录；VCSOP 不调用大模型，b 交给大模型生成面向对象内容脚本 c') : '请先在上方工作目录中勾选全量内容脚本 a';
}

// ---------- 请求 ----------
export function buildRequest(dryRun) {
  const ov = {};
  if (v('dsAudience')) ov.audience = v('dsAudience');
  if (v('dsPurpose')) ov.purpose = v('dsPurpose');
  if (v('dsMustInclude')) ov.mustInclude = v('dsMustInclude');
  if (v('dsMustExclude')) ov.mustExclude = v('dsMustExclude');
  if (v('dsAddendum')) ov.addendum = v('dsAddendum');
  if (v('dsDepth')) ov.depth = v('dsDepth');
  if (v('dsNotes')) ov.notes = v('dsNotes');
  const dur = parseInt(v('dsDuration'), 10);
  if (dur > 0) ov.durationMin = dur;
  POLICY_FIELDS.forEach(f => { if (S.policyOv[f.key] !== undefined) ov[f.key] = splitLines(S.policyOv[f.key]); });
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
  // 2026-12-27 批次 3（③ M2）：目标模型 → 服务端写进 b 头部与“附录 D：生成信息”
  body.modelHint = getModelHint();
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
    ? '已生成 ' + res.files.length + ' 个 b 文件 · 共 ' + fmtCount(res.totalChars || 0) + '（未保存；点“保存到工作目录”才写入）'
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
  const heads = Array.from(content.querySelectorAll('h1, h2, h3, h4'));
  toc.innerHTML = heads.length ? '<ul>' + heads.map(h => '<li style="padding-left:' + ((Math.max(1, Number(h.tagName.slice(1))) - 1) * 10) + 'px"><a href="#" data-toc-id="' + h.id + '">' + esc(h.textContent.trim()) + '</a></li>').join('') + '</ul>' : '<div class="opt-placeholder">暂无标题</div>';
  toc.querySelectorAll('a[data-toc-id]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    const t = document.getElementById(a.dataset.tocId);
    if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }));
  content.scrollTop = 0;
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
function renderMarkdown(box, text) {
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
  const p = S.lastOutDir || (S.dirInfo && S.dirInfo.root) || S.treeRoot;
  if (!p) return;
  try {
    const r = await postJson('/api/dialog/reveal', { path: p });
    toast(r.message || ('已在文件管理器中打开：' + r.path));
  } catch (e) {
    toast('打开文件夹失败：' + (e.message || e));
  }
}

export function initEditor() {
  $('dsScenarioSelect').addEventListener('change', function() { useScenario(this.value); });
  // 2026-12-27 批次 3（③ M2）：目标模型下拉（localStorage vcsop.deck.modelHint，与 Prompt 页共用）
  bindModelHint($('dsModelHint'), $('dsModelHintCustom'));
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
  ['dsAudience', 'dsPurpose', 'dsMustInclude', 'dsMustExclude', 'dsAddendum', 'dsDepth', 'dsNotes', 'dsDuration', 'dsMaxChars', 'dsToolFormat', 'dsJsonAppendix', 'dsCopyExports']
    .forEach(id => { const el = $(id); if (el) el.addEventListener('change', updateGenStats); });
  renderPolicyGrid();
  renderDetail();
  renderSourceList();
  updateGenStats();
  initLlmC();
}

// ---------- 第 9 批（D-2）：调用大模型生成 c ----------
let llmStatus = null;
let llm = null; // {ctrl, running, stages, results, text, model, status, startedAt, failedAt, saved, error}
let llmRaf = 0;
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
  const save = $('dsLlmSaveC'); if (save) { save.disabled = true; save.textContent = '保存 c.md 到工作目录'; }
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
  const stages = buildCStages(S.preview.files);
  if (!stages.length) { toast('没有可用的 b 提示词（请先勾选全量内容脚本 a 并生成预览）', 6000); return; }
  let startAt = 0, prev = [];
  if (retry && llm && llm.failedAt >= 0 && llm.results && llm.results.length) { startAt = llm.failedAt; prev = llm.results.slice(0, startAt); }
  const ctrl = new AbortController();
  llm = { ctrl, running: true, stages, results: prev, text: startAt ? (prev[startAt - 1] || {}).text || '' : '', model: '', status: 'running', startedAt: Date.now(), failedAt: -1, saved: null, error: '', slide: null };
  $('dsLlmBox').hidden = false;
  $('dsLlmText').textContent = llm.text; llmDiagHtml('');
  $('dsLlmStop').hidden = false; $('dsLlmRetry').hidden = true; $('dsLlmRetryFail').hidden = true;
  $('dsLlmSaveC').disabled = true; $('dsLlmSaveC').textContent = '保存 c.md 到工作目录';
  llmInfo(startAt ? '从第 ' + (startAt + 1) + ' 段重试（前 ' + startAt + ' 段已保留）' : '');
  tickLlm();
  updateLlmControls();
  const res = await runStages({
    accountId: $('dsLlmAccount').value || undefined,
    kind: 'deck-c',
    stages,
    // 2026-12-27（M3）：HistoryLog 调用记录写目标模型（工具版本由服务端 readAppVersion 补）
    modelHint: getModelHint(),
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
    llmProg('完成 · ' + (stages.length > 1 ? stages.length + ' 段 · ' : '') + llmChars(llm.text.length) + ' · ' + sec + ' 秒（未保存）');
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
    const r = await postJson('/api/deckscript/output', { kind: 'c', base, content: llm.text, meta: { model: llm.model, records: llm.records || [], source: 'deckscript' } });
    llm.saved = r.file;
    setPreviewMsg('c.md 已保存：' + r.file.name + ' → ' + r.file.dir + '（可在 Slide 页面选择该文件编译）');
    toast('c.md 已保存：' + r.file.name + '（' + r.file.dir + '）', 7000);
    btn.textContent = '已保存';
    try { await loadTree(); } catch (_) { /* 刷新文件树失败不影响保存 */ }
  } catch (e) {
    toast('保存 c.md 失败：' + (e.message || e), 7000);
    btn.textContent = '保存 c.md 到工作目录';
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
export { formatStampDate };
