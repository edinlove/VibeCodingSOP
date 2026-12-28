// 2026-12-25 阶段 C（Slide）：配置页签。解析 c（POST /api/slide/parse）→ 诊断 + 结构摘要；生成（POST /api/slide/compile）。
import { S, $, esc, toast, setStatus, readJson, postJson, templateName, genLabel, genTip } from './state.js';
import { updateStats } from './tree.js';
import { expandSection } from './folds.js';

const PREFS_KEY = 'vcsop-slide-config';
let onGenerated = null;
export function initConfig(opts) { onGenerated = opts && opts.onGenerated; bindForm(); restorePrefs(); }

function bindForm() {
  $('slTemplate').addEventListener('change', () => { S.templateId = $('slTemplate').value; savePrefs(); renderTemplateInfo(); updateStats(); });
  $('slTocLevel').addEventListener('change', () => {
    if (S.edited) {
      if (!window.confirm('已编辑幻灯片 JSON。切换目录层级会按 c 重新解析并覆盖这些编辑，继续？')) { $('slTocLevel').value = currentTocLevel(); return; }
      S.edited = null;
      if (S.jsonOpen) resetJson();
    }
    savePrefs();
    if (S.selected) parseSelected();
  });
  ['slTitle', 'slAuthor', 'slOrg', 'slDate', 'slPkuSubtitle', 'slPkuMotto'].forEach(id => $(id).addEventListener('input', savePrefs));
  // 2026-12-27 第 6 批（C-5 B，Q6）：分组 / 标签也记住上次选择（localStorage 只记偏好，数据写入交付物 manifest.json）
  ['slGroup', 'slTags'].forEach(id => $(id).addEventListener('input', savePrefs));
  ['slShowFooter', 'slShowPageNo', 'slShowNotes'].forEach(id => $(id).addEventListener('change', savePrefs));
  $('slEditJson').addEventListener('click', toggleJsonEdit);
  $('slResetJson').addEventListener('click', () => resetJson());
  $('slValidateJson').addEventListener('click', validateJson);
  $('slGenerate').addEventListener('click', generate);
  // 2026-12-27（M3）：诊断区里带 data-sl-tip 的块（来源模型）悬停 350 ms 显示 Toast，与 SlideLibrary 卡片同一交互
  const diagBox = $('slDiagnostics');
  let tipTimer = 0, tipEl = null;
  const tipTarget = e => (e.target && e.target.closest ? e.target.closest('#slDiagnostics [data-sl-tip]') : null);
  diagBox.addEventListener('pointerover', e => { const el = tipTarget(e); if (!el || el === tipEl) return; clearTimeout(tipTimer); tipEl = el; tipTimer = setTimeout(() => { const t = el.getAttribute('data-sl-tip'); if (t) toast(t, 5200); }, 350); });
  diagBox.addEventListener('pointerout', e => { const el = tipTarget(e); if (!el || el !== tipEl) return; if (e.relatedTarget && el.contains(e.relatedTarget)) return; clearTimeout(tipTimer); tipEl = null; });
  diagBox.addEventListener('focusin', e => { const el = tipTarget(e); if (el) { const t = el.getAttribute('data-sl-tip'); if (t) toast(t, 5200); } });
}
function restorePrefs() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {}; } catch (_) { p = {}; }
  if (p.template) S.templateId = String(p.template);
  $('slTitle').value = p.title || '';
  $('slAuthor').value = p.author || '';
  $('slOrg').value = p.org || '';
  $('slDate').value = p.date || '';
  $('slPkuMotto').value = p.motto || '';
  $('slGroup').value = p.group || '';
  $('slTags').value = p.tags || '';
  $('slTocLevel').value = p.tocLevel === 3 ? '3' : '2';
  if (p.showFooter === false) $('slShowFooter').checked = false;
  if (p.showPageNo === false) $('slShowPageNo').checked = false;
  if (p.showNotes === false) $('slShowNotes').checked = false;
}
function savePrefs() {
  const p = { template: S.templateId, tocLevel: currentTocLevel(), title: $('slTitle').value.trim(), author: $('slAuthor').value.trim(), org: $('slOrg').value.trim(), date: $('slDate').value.trim(),
    motto: $('slPkuMotto').value.trim(), showFooter: $('slShowFooter').checked, showPageNo: $('slShowPageNo').checked, showNotes: $('slShowNotes').checked,
    group: $('slGroup').value.trim(), tags: $('slTags').value.trim() };
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch (_) {}
}
function currentTocLevel() { return $('slTocLevel').value === '3' ? 3 : 2; }
// 分组候选（datalist）随 /api/slides 返回的 groups 刷新；已在输入框里的值不受影响
export function refreshGroupOptions(groups) {
  const dl = $('slGroupList');
  if (!dl) return;
  dl.innerHTML = (Array.isArray(groups) ? groups : []).map(g => '<option value="' + esc(g.name || g) + '"></option>').join('');
}
export function currentMeta() { return { group: $('slGroup').value.trim(), tags: $('slTags').value.trim() }; }
export async function loadTemplates() {
  const sel = $('slTemplate'), libSel = $('slFilterTpl');
  try {
    const r = await readJson('/api/slide/templates');
    S.templates = Array.isArray(r.templates) ? r.templates : [];
  } catch (e) {
    S.templates = [];
    sel.innerHTML = '<option value="">模板加载失败</option>';
    setStatus('模板加载失败：' + (e.message || e), true);
    return;
  }
  const groups = {};
  S.templates.forEach(t => { (groups[t.group] = groups[t.group] || []).push(t); });
  sel.innerHTML = '';
  Object.keys(groups).forEach(g => {
    const og = document.createElement('optgroup');
    og.label = g === '推荐' ? '推荐（专用渲染器）' : 'html-ppt 通用';
    groups[g].forEach(t => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name + '（' + t.id + '）'; og.appendChild(o); });
    sel.appendChild(og);
  });
  libSel.innerHTML = '<option value="">全部模板</option>';
  S.templates.forEach(t => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; libSel.appendChild(o); });
  if (!S.templates.some(t => t.id === S.templateId)) S.templateId = (S.templates.find(t => t.id === 'pku-red') || S.templates[0] || {}).id || '';
  sel.value = S.templateId;
  renderTemplateInfo();
  updateStats();
}
function currentTemplate() { return S.templates.find(t => t.id === S.templateId) || null; }
function renderTemplateInfo() {
  const t = currentTemplate();
  $('slTemplateDesc').textContent = t ? ((t.renderer === 'generic' ? '通用渲染器' : t.renderer === 'pku-red' ? 'PKU 红编译（slides.json）' : '专用渲染器') + (t.description ? ' · ' + t.description : '')) : '';
  const pku = !!t && t.id === 'pku-red';
  $('slPkuMottoWrap').hidden = !pku;
  $('slPkuSubtitleWrap').hidden = !pku;
  const st = $('slStatTpl');
  if (st) { st.textContent = t ? t.name : '-'; st.parentElement.title = t ? (t.id + (t.source ? ' · ' + t.source : '')) : ''; }
}
function demoOptions() {
  return {
    // 2026-12-27 第 7 轮 Bug 5：题目 / 标题（留空 = 用 c 中 # 后的题目；服务端 slide-deck.js options.title || slide.title）
    title: $('slTitle').value.trim(), tocLevel: currentTocLevel(),
    author: $('slAuthor').value.trim(), org: $('slOrg').value.trim(), date: $('slDate').value.trim(),
    showFooter: $('slShowFooter').checked, showPageNo: $('slShowPageNo').checked, showNotes: $('slShowNotes').checked,
    motto: $('slPkuMotto').value.trim(), subtitle: $('slPkuSubtitle').value.trim()
  };
}
export function hasEdited() { return !!S.edited; }
export function clearEdited() { S.edited = null; if (S.jsonOpen) resetJson(); else if (S.selected) parseSelected(); else renderStructure(); }

export async function onScriptSelected() {
  updateStats();
  S.edited = null;
  if (!S.selected) { S.parse = null; renderDiagnostics(); renderStructure(); return; }
  await parseSelected();
}
async function parseSelected() {
  if (!S.selected) return;
  setStatus('正在解析脚本 c：' + S.selected.name + ' …');
  try {
    const r = await postJson('/api/slide/parse', { dir: S.selected.abs.replace(/[\\/][^\\/]+$/, ''), rel: S.selected.name, tocLevel: currentTocLevel() });
    S.parse = r;
    setStatus(r.ok ? '解析完成：' + (currentTocLevel() === 3 ? '按 H3 内容页' : r.stats.chapters + ' 章') + ' / ' + r.stats.pages + ' 页' : '脚本 c 有阻断问题，不能生成');
    renderDiagnostics();
    renderStructure();
    updateStats();
  } catch (e) {
    S.parse = null;
    setStatus('解析失败：' + (e.message || e), true);
    $('slDiagnostics').innerHTML = '<div class="ds-diag is-err">' + esc('解析失败：' + (e.message || e)) + '</div>';
    renderStructure();
    updateStats();
  }
}
export function renderDiagnostics() {
  const box = $('slDiagnostics');
  const p = S.parse;
  if (!p) { box.innerHTML = '<div class="ds-muted">' + (S.selected ? '解析中…' : '尚未选择脚本') + '</div>'; renderStatDiag(); return; }
  const bl = p.diagnostics.filter(d => d.level === 'blocking');
  // 2026-12-27 批次 3（③ M2）：附录 D：生成信息 = info，单列为“说明”，不混入提示
  const infos = p.diagnostics.filter(d => d.level === 'info');
  const hints = p.diagnostics.filter(d => d.level !== 'blocking' && d.level !== 'info');
  const parts = [];
  if (bl.length) {
    parts.push('<div class="ds-diag-head is-err">阻断（' + bl.length + '）</div>');
    bl.forEach(d => parts.push('<div class="ds-diag is-err">' + esc(d.message) + '</div>'));
  } else parts.push('<div class="ds-diag-head is-ok">检查通过：未发现阻断问题</div>');
  if (hints.length) {
    parts.push('<div class="ds-diag-head is-warn">提示（' + hints.length + '）</div>');
    hints.forEach(d => parts.push('<div class="ds-diag is-warn">' + esc(d.message) + '</div>'));
  } else parts.push('<div class="ds-diag-head is-ok">无提示</div>');
  if (infos.length) {
    parts.push('<div class="ds-diag-head">说明（' + infos.length + '）</div>');
    infos.forEach(d => parts.push('<div class="ds-diag">' + esc(d.message) + '</div>'));
  }
  const m = p.meta || {};
  parts.push('<div class="ds-diag-head">检查了</div><div class="ds-diag">题目、章节（##）、页（###）、页类型、一句话主旨、要点、结构化素材（数据/对比/时间线/流程）、讲稿备注、JSON 附录（' + (m.appendix ? '有' : '无') + '）与正文一致性</div>');
  if (p.stats) {
    parts.push('<div class="ds-diag-head">结构</div><div class="ds-diag">章节 ' + p.stats.chapters + ' · 页 ' + p.stats.pages + '（内容页 ' + p.stats.contentPages + '）· 布局 ' + esc(Object.keys(p.stats.layouts).map(k => k + '×' + p.stats.layouts[k]).join('，') || '-') + '</div>');
  }
  // 2026-12-27（M3）：来源模型徽标（c 文末附录 D：生成信息）；悬停看实际模型 / 生成日期 / 工具版本（第 11 批：不再有“目标模型”，旧 c 的指定模型只在悬停里附注）
  {
    const g = p.generation || null;
    const sub = g ? [g.specified && !g.actual ? '旧记录“指定模型” ' + g.specified : '', g.date ? '生成日期 ' + g.date : '', g.toolVersion ? 'VCSOP ' + g.toolVersion : ''].filter(Boolean).join(' · ') : '生成时写入交付物 manifest，卡片上显示“来源模型”徽标';
    parts.push('<div class="ds-diag-head">来源模型</div><div class="ds-diag sl-src-model" data-sl-tip="' + esc(genTip(g)) + '"><img class="sl-chip-ico" src="' + 'assets/icon-prompt.png' + '" alt="" draggable="false"><span>' + esc(genLabel(g)) + '</span><span class="ds-muted">' + esc(sub) + '</span></div>');
  }
  box.innerHTML = parts.join('');
  renderStatDiag();
}
function renderStatDiag() {
  const el = $('slStatDiag');
  if (!el) return;
  const p = S.parse;
  if (!p) { el.textContent = '0 / 0'; return; }
  const b = p.diagnostics.filter(d => d.level === 'blocking').length;
  const h = p.diagnostics.length - b - p.diagnostics.filter(d => d.level === 'info').length;
  el.textContent = b + ' / ' + h;
  el.classList.toggle('is-err', b > 0);
}
function slideObj() { return S.edited || (S.parse && S.parse.slide) || null; }
export function renderStructure() {
  const box = $('slOutline');
  const slide = slideObj();
  const pages = slide ? (slide.slides || []) : [];
  const pg = $('slStatPages');
  if (pg) pg.textContent = String(pages.length);
  $('slResetJson').disabled = !S.edited;
  if (!pages.length) { box.innerHTML = '<div class="ds-muted">尚无幻灯片结构</div>'; if (S.jsonOpen) fillJson(); return; }
  const rows = pages.map((s, i) => {
    const kind = { cover: '封面', contents: '目录', section: '章节扉页', content: '内容', closing: '结束' }[s.type] || s.type;
    const extra = s.type === 'content' ? ' · ' + esc(s.layout || '') : '';
    const n = (s.type === 'content' && (s.bullets || []).length) ? ' · 要点 ' + s.bullets.length : (s.kpis ? ' · 数据 ' + s.kpis.length : '');
    return '<div class="sl-outline-row sl-type-' + esc(s.type || 'content') + '"><span class="sl-outline-no">' + (i + 1) + '</span><span class="sl-outline-kind">' + kind + '</span><span class="sl-outline-title">' + esc(s.title || '（无标题）') + '</span><span class="sl-outline-meta">' + extra + n + '</span></div>';
  });
  box.innerHTML = rows.join('');
  if (S.jsonOpen) fillJson();
}
function fillJson() {
  const slide = slideObj();
  $('slJsonText').value = slide ? JSON.stringify(slide, null, 2) : '';
  $('slJsonMsg').textContent = S.edited ? '使用编辑后的 JSON 生成（点“重新解析 c”放弃编辑）'
    : slide ? '修改后点“校验 JSON”检查格式；生成时优先使用编辑结果'
      : '尚未选择脚本 c：可以先在上方选择脚本 c，或直接粘贴 vcsop-slide-json/1 后点“校验 JSON”';
  $('slJsonMsg').classList.remove('is-err');
}
// 2026-12-27 第 7 轮 Bug 4：编辑器在结构摘要下方、超出视口 → 看起来“没反应”。
// 第 8 轮批次 2 之前：页签① 改为手风琴（folds.js），编辑器占“幻灯片结构”剩余高度、框内滚动；
// 展开时确保“幻灯片结构”展开（其他模块折叠，标题栏始终可见），直接聚焦，不再 scrollIntoView。
function toggleJsonEdit() {
  S.jsonOpen = !S.jsonOpen;
  const ed = $('slJsonEdit'), btn = $('slEditJson');
  ed.hidden = !S.jsonOpen;
  btn.textContent = S.jsonOpen ? '收起 JSON' : '编辑 JSON';
  btn.setAttribute('aria-expanded', String(S.jsonOpen));
  if (S.jsonOpen) {
    expandSection('structure');
    fillJson();
    const ta = $('slJsonText');
    try { ta.focus({ preventScroll: true }); } catch (_) { ta.focus(); }
  }
}
function resetJson() {
  S.edited = null;
  $('slResetJson').disabled = true;
  if (S.selected) parseSelected(); else { renderStructure(); }
}
function validateJson(silent) {
  let v = null;
  try { v = JSON.parse($('slJsonText').value); } catch (e) { $('slJsonMsg').textContent = '✗ JSON 语法错误：' + e.message; $('slJsonMsg').classList.add('is-err'); return null; }
  const slides = v && Array.isArray(v.slides) ? v.slides : null;
  if (!slides || !slides.length) { $('slJsonMsg').textContent = '✗ 缺少 slides 数组'; $('slJsonMsg').classList.add('is-err'); return null; }
  const bad = slides.filter(x => !x || ['cover', 'contents', 'section', 'content', 'closing'].indexOf(x.type) < 0);
  if (bad.length) { $('slJsonMsg').textContent = '✗ ' + bad.length + ' 页 type 无效（应为 cover/contents/section/content/closing）'; $('slJsonMsg').classList.add('is-err'); return null; }
  v.schema = 'vcsop-slide-json/1';
  S.edited = v;
  $('slJsonMsg').textContent = '✓ JSON 格式正确（' + slides.length + ' 页），生成时使用这份 JSON';
  $('slJsonMsg').classList.remove('is-err');
  $('slResetJson').disabled = false;
  if (!silent) { renderStructure(); }
  return v;
}
export async function generate() {
  if (!S.selected && !S.edited) { toast('请先在工作目录中选择脚本 c'); return; }
  if (!S.templateId) { toast('请先选择模板'); return; }
  if (S.jsonOpen && !S.edited) { const v = validateJson(true); if (!v) { toast('JSON 无效：请先点“校验 JSON”修正'); return; } }
  const btn = $('slGenerate');
  btn.disabled = true;
  setStatus('正在编译交付物…');
  try {
    const body = { template: S.templateId, options: demoOptions(), group: $('slGroup').value.trim(), tags: $('slTags').value.trim() };
    // 2026-12-27（M3）：来源模型（编辑 JSON 生成时页面也要带上，服务端没收到就重新解析）
    if (S.parse && S.parse.generation) body.generation = S.parse.generation;
    if (S.edited) { body.slideJson = S.edited; body.source = S.parse ? S.parse.source : null; }
    else { body.dir = S.selected.abs.replace(/[\\/][^\\/]+$/, ''); body.rel = S.selected.name; }
    const r = await postJson('/api/slide/compile', body);
    const m = r.manifest;
    S.lastGeneratedId = m.id;
    setStatus('已生成：' + m.id + '（' + m.pages + ' 页）');
    toast('已生成 Slide：' + m.title + '（' + m.template.name + '，' + m.pages + ' 页）');
    if (onGenerated) onGenerated(r);
  } catch (e) {
    setStatus('生成失败：' + (e.message || e), true);
    toast('生成失败：' + (e.message || e), 4000);
    if (e.status === 422) renderDiagnostics();
  } finally {
    btn.disabled = false;
    updateStats();
  }
}
export { templateName };
