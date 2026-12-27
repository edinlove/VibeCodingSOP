// B1/8B：一个 Deck 按钮 → md/json 成对；不调用 LLM，不读知识文件全文。
// P2：D1 canonical 引用、D3-A md+json 两条 journal、D4 执行说明、D5 强校验+提示、D9-A 交付包。
// L 阶段（用户 13:56 修正）：Deck 生成按钮放回 Deck 子页签操作条；预览块（标题、状态行、生成交付包/取消/确认成对保存）
// 保持原位置（第四块，位于双列之后、状态行之前），按钮暂不移动；状态行固定底部，预览末尾滚动到可见区避免被遮挡。
import { S } from './state.js';
import { showToast, escapeHtml } from './utils.js';
import { saveDeckPair } from './api.js';
import { loadDeckRuleSources, validateDeckSelection, getCheckedWorkspaceFiles, getWorkspaceTreeStats, renderDeckScope, buildModuleSettingsForDeck } from './deckRules.js';
import { requestDelivery, renderDeliveryResult } from '../../core/delivery.js';
import { setDeckPreviewExpanded } from './layout.js';
import { getModelHint, bindModelHint, readModelHint, modelHintLabel } from '../../core/modelHint.js';
// 2026-12-27 第 9 批（D-2）：导出提示词（a.md，不调用）+ 调用大模型生成 a.md（流式，确认后才写入 DeckScript 工作目录）
import { fetchLlmStatus, fillAccountSelect, bindAccountSelect, llmStateText, accountLabel, buildAStages, runStages, fillActualModel, checkGenerationInfo, fmtChars } from '../../core/llmRun.js';
let generating = false;
let pending = null;
let savedBundleId = null;
let savedJsonFile = null;
let delivering = false;
const $ = id => document.getElementById(id);
function mergeDiagnostics(list) {
  const seen = new Set(), out = [];
  // P3-3：统一 severity（blocking/warning/info）；info 码与 deck-framework 保持一致。
  const infoCodes = (globalThis.VCSOPDeck && globalThis.VCSOPDeck.DIAGNOSTIC_INFO_CODES) || ['CANCELLED', 'FRAGMENT_BUILTIN'];
  list.forEach(d => {
    if (!d || seen.has(d.code + '|' + d.message)) return; seen.add(d.code + '|' + d.message);
    out.push(Object.assign({}, d, { severity: d.severity || (d.blocking ? 'blocking' : (infoCodes.includes(d.code) ? 'info' : 'warning')) }));
  });
  return out;
}
export function buildDeckPreview() {
  const D = globalThis.VCSOPDeck;
  if (!D) throw new Error('Deck 模块未加载，请强制刷新页面');
  const snapshot = D.collectTreeSnapshot(S.currentTree, S.selectedNodeIds);
  const single = snapshot.scope.rootIds && snapshot.scope.rootIds.length === 1;
  const primary = S.deckSources.primary;
  const output = D.buildContentFramework({
    snapshot,
    primary: primary ? { ref: primary.ref, content: primary.content } : null,
    libraryRules: S.deckSources.libraryRules,
    workspace: { files: getCheckedWorkspaceFiles(), treeStats: getWorkspaceTreeStats() },
    fileName: S.currentFileName || (S.currentTree && S.currentTree.title) || '未命名',
    moduleSettings: buildModuleSettingsForDeck(),
    // 2026-12-27 批次 3（③ M2）：VCSOP 生成信息（L1）；modelHint = 页面“目标模型”下拉
    toolVersion: S.version || '',
    modelHint: getModelHint()
  });
  const diagnostics = mergeDiagnostics(output.diagnostics.concat(output.json ? D.validateContentFramework(output.json) : [], validateDeckSelection()));
  return { ...output, diagnostics, single, snapshot };
}
function roleLines(json) {
  const D = globalThis.VCSOPDeck;
  const p = json.instructions && json.instructions.primary;
  const rules = (json.rules && json.rules.library) || [];
  return {
    primary: p ? D.refLabel(p.ref) : '未选择',
    rules: rules.map((r, i) => (i + 1) + '/' + rules.length + '. ' + D.refLabel(r.ref))
  };
}
function summaryHtml(preview) {
  const D = globalThis.VCSOPDeck;
  const d = preview.diagnostics;
  const blocking = d.filter(x => x.blocking);
  const lines = roleLines(preview.json || { instructions: { primary: null }, rules: { library: [] } });
  const tp = preview.json && preview.json.taskPositioning;
  const modulePages = (preview.json && preview.json.summaries && preview.json.summaries.modules) || [];
  const knowledge = getCheckedWorkspaceFiles();
  const treeStats = getWorkspaceTreeStats();
  const asOf = preview.json && preview.json.asOf;
  const scopeText = (tp && tp.scope && tp.scope.text) || D.scopeLabel({ mode: preview.snapshot.scope.mode, selected: (preview.snapshot.scope.selectedIds || []).length, total: preview.snapshot.scope.total, context: preview.snapshot.scope.contextCount, cancelled: preview.snapshot.scope.cancelledCount });
  return '<div class="deck-preview-summary">' +
    '<p><b>将生成：</b>' + escapeHtml(preview.bundle ? preview.bundle.mdFile : '（未生成文件名）') + '<br>' + escapeHtml(preview.bundle ? preview.bundle.jsonFile : '') + '</p>' +
    (tp ? '<div class="deck-preview-exec"><b>执行说明（' + escapeHtml(tp.title) + '）：</b><ol>' + tp.statements.map(s => '<li>' + escapeHtml(s) + '</li>').join('') + '</ol></div>' : '') +
    '<p><b>范围声明：</b>' + escapeHtml(scopeText) + '。</p>' +
    (preview.json && preview.json.bundle ? '<p><b>生成信息（追加在 md 末尾）：</b>VCSOP ' + escapeHtml(preview.json.bundle.toolVersion || '未知') + ' · 指定模型 ' + escapeHtml(modelHintLabel(preview.json.bundle.modelHint)) + '；并要求大模型在 a 文末追加“附录 D：生成信息”。</p>' : '') +
    (asOf ? '<p><b>生成时间：</b>' + escapeHtml(D.asOfText(asOf)) + '（0 天 = 当天明确完成；未填工期 = 未知）</p>' : '') +
    '<p><b>主指令（任务定义，恰好 1 个）：</b>' + escapeHtml(lines.primary) + '</p>' +
    '<p><b>Library 补充规则（顺序即优先级）：</b>' + (lines.rules.length ? '<br>' + lines.rules.map(escapeHtml).join('<br>') : '无（仅按主指令执行）') + '</p>' +
    '<p><b>知识库：</b>' + knowledge.length + ' 个已勾选文件路径（md 仅清单；生成交付包时复制到 knowledge/，排除 .git/.env/node_modules）。' +
      (treeStats ? '<br><span class="fm-muted">统计范围：文件树 ' + treeStats.treeFiles + ' 个文件 / ' + treeStats.treeDirs + ' 个文件夹；排除 ' + treeStats.excludedCount + ' 项' + (treeStats.excludedRules.length ? '（' + escapeHtml(treeStats.excludedRules.join('、')) + '）' : '') + (treeStats.limited ? '；已达 2000 项/深度上限' : '') + '。</span>' : '') + '</p>' +
    moduleHtml(modulePages) +
    '<p class="fm-muted">文件成对保存，任一写入失败或同名冲突时两个文件均不保留；保存成功后为每个选中节点追加 md + json 两条 Journal（需在主页面保存）。归档不覆盖、不自动加序号。交付包 exports/ 可重建，归档永不修改。</p>' +
    '<div class="deck-preview-diagnostics">' + diagnosticsHtml(preview) + '</div>' +
    '</div>' + (blocking.length ? '' : '<details class="deck-preview-json"><summary>查看机器快照（只读）</summary><pre id="deckPreviewJson">' + escapeHtml(JSON.stringify(preview.json, null, 2)) + '</pre></details>');
}
function diagClass(x) { return x.severity === 'blocking' ? 'deck-error' : (x.severity === 'info' ? 'fm-muted' : 'fm-hint'); }
// 2026-12-23 17:05 用户要求：诊断区显示“检查通过”状态与逐项检查结果；有问题时列出检查了啥并逐条列出问题。
export const DECK_CHECKS = [
  { key: 'structure', label: '结构快照（解析、schema、标题/正文、深度、ID 唯一、文件大小）',
    codes: ['PARSE_ERROR', 'BAD_SCHEMA', 'NO_TREE', 'EMPTY_TITLE', 'NO_BODY', 'DUPLICATE_ID', 'MISSING_FIELD', 'MISSING_NODE', 'BAD_FILE_NAME', 'DECK_LARGE', 'DECK_TOO_LARGE', 'BAD_BUNDLE', 'PHASE_B_LEAK', 'P_CHAPTER'] },
  { key: 'scope', label: '选中范围（G2 至少 1 个节点；全树/分支声明；取消整子树排除）',
    codes: ['NO_SELECTION', 'NO_NODES', 'CONTEXT_BODY', 'CANCELLED', 'EXCLUDED_CONTENT', 'BAD_CANCELLED_BY'] },
  // 2026-12-24 节点挂载（D5=C）：被挂导图、参考文件路径、超链接全部进入结构快照。
  { key: 'links', label: '节点挂载（被挂导图可读、无循环、层级不超限；参考文件只带路径；超链接只带地址）',
    codes: ['LINK_MISSING', 'LINK_CYCLE', 'LINK_DEPTH', 'LINK_PARSE_ERROR'] },
  { key: 'primary', label: '主指令（恰好 1 个 LLM 指令模板，正文可读）',
    codes: ['NO_PRIMARY', 'BAD_PRIMARY', 'BAD_PRIMARY_ROLE', 'BAD_PRIMARY_TITLE', 'MISSING_PRIMARY_FILE', 'MISSING_PRIMARY_REF', 'PRIMARY_UNREADABLE'] },
  { key: 'rules', label: 'Library 补充规则（0..N，按顺序读取，体积上限）',
    codes: ['RULE_UNREADABLE', 'RULE_MISSING', 'RULES_LARGE', 'RULES_TOO_LARGE', 'BAD_RULES', 'BAD_RULE_ROLE', 'MISSING_RULE_REF', 'EMPTY_RULE', 'NO_RULES_HINT'] },
  { key: 'modules', label: 'Module 附录片段（方式、片段存在可读、变量与大小）',
    codes: ['FRAGMENT_MISSING', 'FRAGMENT_UNREADABLE', 'FRAGMENT_EMPTY', 'FRAGMENT_KIND_MISMATCH', 'FRAGMENT_LARGE', 'FRAGMENT_MODIFIED', 'FRAGMENT_RENDER_FAILED', 'FRAGMENT_TOO_LARGE', 'FRAGMENT_UNKNOWN_VAR', 'FRAGMENT_BUILTIN', 'MISSING_FRAGMENT_REF', 'NO_MODULES_HINT'] },
  { key: 'workdays', label: '工期口径（0 天 = 当天明确完成；未填 = 未知；超期只按已知工期）',
    codes: ['OVERDUE_UNKNOWN'] },
  { key: 'knowledge', label: '知识库清单（勾选文件路径、排除规则与统计范围）',
    codes: ['NO_KNOWLEDGE_HINT'] }
];
export function groupDeckDiagnostics(diagnostics) {
  const groups = DECK_CHECKS.map(g => ({ key: g.key, label: g.label, codes: g.codes, items: [] }));
  const other = { key: 'other', label: '其他检查', codes: [], items: [] };
  (diagnostics || []).forEach(x => { const g = groups.find(g => g.codes.includes(x.code)) || other; g.items.push(x); });
  if (other.items.length) groups.push(other);
  return groups.map(g => {
    const blocking = g.items.filter(x => x.severity === 'blocking').length;
    const warning = g.items.filter(x => x.severity === 'warning').length;
    const info = g.items.filter(x => x.severity === 'info').length;
    return { ...g, blocking, warning, info, ok: !blocking && !warning };
  });
}
function checkDetail(key, preview) {
  const scope = (preview && preview.snapshot && preview.snapshot.scope) || {};
  const json = preview && preview.json;
  try {
    if (key === 'scope') return '：已选 ' + ((scope.selectedIds || []).length) + ' 个节点；范围 ' + (scope.total || 0) + ' 个；祖先上下文 ' + (scope.contextCount || 0) + ' 个' + (scope.cancelledCount ? '；取消 ' + scope.cancelledCount + ' 个' : '');
    if (key === 'primary') { const p = json && json.instructions && json.instructions.primary; return p ? '：' + roleLines(json).primary : ''; }
    if (key === 'rules') { const r = roleLines(json || {}).rules; return '：' + r.length + ' 条'; }
    if (key === 'modules') return '：' + (((json && json.summaries && json.summaries.modules) || []).length) + ' 个';
    if (key === 'workdays') { const D = globalThis.VCSOPDeck; return json && json.asOf && D && D.asOfText ? '：生成时间 ' + D.asOfText(json.asOf) : ''; }
    if (key === 'knowledge') return '：' + getCheckedWorkspaceFiles().length + ' 个已勾选文件';
    if (key === 'links') {
      const nodes = (json && json.structure && json.structure.nodes) || [];
      let map = 0, file = 0, url = 0, loaded = 0;
      nodes.forEach(n => (n.links || []).forEach(l => { if (l.kind === 'mindmap') { map++; if (l.nodes && l.nodes.length) loaded++; } else if (l.kind === 'file') file++; else url++; }));
      return '：' + map + ' 个导图（已带入 ' + loaded + '）、' + file + ' 个参考文件（仅路径）、' + url + ' 个超链接';
    }
    if (key === 'structure') return '：' + (scope.total || 0) + ' 个节点';
  } catch (_) { return ''; }
  return '';
}
export function diagnosticsHtml(preview) {
  const groups = groupDeckDiagnostics(preview && preview.diagnostics);
  const counts = { blocking: 0, warning: 0, info: 0 };
  (preview && preview.diagnostics || []).forEach(x => { counts[x.severity] = (counts[x.severity] || 0) + 1; });
  const failed = groups.filter(g => !g.ok);
  const head = failed.length
    ? '<div class="deck-error deck-check-head">✖ 检查发现 ' + counts.blocking + ' 个阻断、' + counts.warning + ' 个提示（共检查 ' + groups.length + ' 项）</div>'
    : '<div class="deck-check-ok deck-check-head">✔ 检查通过：' + groups.length + ' 项检查未发现阻断或提示' + (counts.info ? '（另有 ' + counts.info + ' 条说明）' : '') + '</div>';
  const list = groups.map(g => {
    const icon = g.blocking ? '✖' : (g.warning ? '⚠' : (g.info ? 'ℹ' : '✔'));
    const cls = g.blocking ? 'deck-error' : (g.warning ? 'fm-hint' : (g.info ? 'fm-muted' : 'deck-check-ok'));
    const tag = [g.blocking ? '阻断 ' + g.blocking : '', g.warning ? '提示 ' + g.warning : '', g.info ? '说明 ' + g.info : ''].filter(Boolean).join('；');
    return '<li class="' + cls + '">' + icon + ' ' + escapeHtml(g.label) + escapeHtml(checkDetail(g.key, preview)) + (tag ? '（' + tag + '）' : '') + '</li>';
  }).join('');
  const problems = failed.length
    ? '<div class="deck-check-problems"><b>发现的问题（逐条）：</b>' + failed.flatMap(g => g.items.filter(x => x.severity !== 'info')).map(x => '<div class="' + diagClass(x) + '">[' + escapeHtml(x.severity) + '] [' + escapeHtml(x.code) + '] ' + escapeHtml(x.message) + '</div>').join('') + '</div>'
    : (counts.info ? '<div class="fm-muted deck-check-problems"><b>说明（不影响生成）：</b>' + groups.flatMap(g => g.items.filter(x => x.severity === 'info')).map(x => '<div class="fm-muted">[info] [' + escapeHtml(x.code) + '] ' + escapeHtml(x.message) + '</div>').join('') + '</div>' : '');
  return head + '<ul class="deck-check-list">' + list + '</ul>' + problems;
}
// P2b：Module 附录块——按配置顺序列出方式/片段/计算数据摘要，可展开渲染结果（与交付一致）。
function moduleHtml(pages) {
  if (!pages.length) return '<p><b>Module 附录：</b>无（范围内没有 Module 或全部设为不输出）。</p>';
  return '<div class="deck-preview-modules"><b>Module 附录（' + pages.length + '）：</b>' + pages.map(p =>
    '<details><summary>' + escapeHtml((p.mode === 'chapter' ? '专题章：' : '附录：') + p.module + (p.title ? '（' + p.title + '）' : '')) +
    ' · 片段 ' + escapeHtml(p.template.title + (p.template.builtin ? '（内置默认）' : (p.template.builtinState === 'modified' ? '（本地修改）' : '')) + '（' + p.template.id + '）') +
    ' · 节点 ' + p.nodes.length + ' · 超期 ' + p.overdueCount + ' · 未知工期 ' + p.unknownEstDays + '</summary>' +
    '<pre class="deck-module-render">' + escapeHtml(p.md) + '</pre>' +
    '<details><summary>计算数据（JSON，只读）</summary><pre class="deck-module-render">' + escapeHtml(JSON.stringify({ module: p.module, title: p.title, mode: p.mode, status: p.statusCounts, mainlineCount: p.mainlineCount, overdueCount: p.overdueCount, unknownEstDays: p.unknownEstDays, nodes: p.nodes }, null, 2)) + '</pre></details></details>').join('') + '</div>';
}
function resetPreviewState() {
  pending = null;
  savedBundleId = null;
  savedJsonFile = null;
  closeLlmBox();
  const res = $('deckDeliveryResult'); if (res) { res.hidden = true; res.innerHTML = ''; }
  const status = $('deckPreviewStatus'); if (status) status.textContent = '确认后才写入 HistoryLog；取消不落盘。';
  const exp = $('deckPreviewExport'); if (exp) exp.disabled = true;
  const ok = $('deckPreviewConfirm'); if (ok) ok.disabled = false;
}
// 17:30：预览块改为与 Library 平级的可折叠块（flex 分配剩余高度、内容框内滚动），不再需要整页滚动到末尾。
function revealPreviewEnd() {
  const body = $('deckPreviewPanel') && $('deckPreviewPanel').querySelector('.framework-modal-body');
  if (body) body.scrollTop = 0;
}
function closePreview() {
  const el = $('deckPreviewOverlay'); if (el) el.style.display = 'none';
  const content = $('deckPreviewContent'); if (content) content.innerHTML = '';
  resetPreviewState();
}

// ---------- 第 9 批（D-2）：文本模型 ----------
let llmStatus = null;
let llm = null; // { ctrl, running, status, text, model, info, error, saved, startedAt, result }
function postJson(url, body) {
  return fetch(url, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
    .then(r => r.json().catch(() => ({})).then(j => { if (!r.ok) { const e = new Error(j.message || j.error || ('HTTP ' + r.status)); e.status = r.status; throw e; } return j; }));
}
async function refreshLlmAccounts() {
  try {
    llmStatus = await fetchLlmStatus();
    fillAccountSelect($('deckLlmAccount'), llmStatus);
  } catch (e) {
    llmStatus = { accounts: [], remote: null, loadError: e.message };
    const s = $('deckLlmState'); if (s) s.textContent = '读取文本模型失败：' + e.message;
  }
  updateLlmControls();
}
function llmReady() { return !!(llmStatus && llmStatus.accounts && llmStatus.accounts.some(a => a.ready) && (!llmStatus.remote || llmStatus.remote.allowed !== false)); }
function updateLlmControls() {
  const gen = $('deckLlmGenerate'), exp = $('deckExportPrompt'), st = $('deckLlmState');
  if (!gen) return;
  const running = !!(llm && llm.running);
  const can = llmReady();
  gen.disabled = !can || !pending || running;
  gen.title = can ? '调用文本模型生成全量内容脚本 a.md（流式、可取消；确认后才写入 DeckScript 工作目录）' : (llmStatus && !llmStatus.loadError ? llmStateText(llmStatus) : '正在读取文本模型…');
  exp.disabled = !pending || running;
  if (st && !(llmStatus && llmStatus.loadError)) st.textContent = llmStatus ? llmStateText(llmStatus) : '正在读取文本模型…';
}
function deckBaseName() {
  return String(S.currentFileName || (S.currentTree && S.currentTree.title) || '未命名').replace(/\.md$/i, '');
}
function journalEntries(entries) {
  try { if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'UPDATE_JOURNAL', entries, selectedNodeIds: S.selectedNodeIds || [] }, '*'); } catch (_) { /* 忽略 */ }
}
function setProg(text) { const el = $('deckLlmProg'); if (el) el.textContent = text; }
let llmRaf = 0;
function scheduleLlmText() {
  if (llmRaf) return;
  llmRaf = requestAnimationFrame(() => {
    llmRaf = 0;
    const pre = $('deckLlmText'); if (!pre || !llm) return;
    const nearBottom = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 60;
    pre.textContent = llm.text;
    if (nearBottom) pre.scrollTop = pre.scrollHeight;
    // 结束时的最后一次 scheduleLlmText 不能覆盖“完成 / 已取消”状态行
    if (llm.running) setProg('生成中… 已收 ' + fmtChars(llm.text.length) + (llm.startedAt ? ' · ' + Math.round((Date.now() - llm.startedAt) / 1000) + ' 秒' : ''));
  });
}
function closeLlmBox() {
  if (llm && llm.running && llm.ctrl) { try { llm.ctrl.abort(); } catch (_) { /* 忽略 */ } }
  llm = null;
  const box = $('deckLlmBox'); if (box) box.hidden = true;
  const pre = $('deckLlmText'); if (pre) pre.textContent = '';
  ['deckLlmProg', 'deckLlmInfo', 'deckLlmDiag'].forEach(id => { const el = $(id); if (el) { el.textContent = ''; el.innerHTML = ''; } });
  const stop = $('deckLlmStop'); if (stop) stop.hidden = true;
  const retry = $('deckLlmRetry'); if (retry) retry.hidden = true;
  const save = $('deckLlmSave'); if (save) save.disabled = true;
  updateLlmControls();
}
function renderLlmInfo(extra) {
  const el = $('deckLlmInfo'); if (!el || !llm) return;
  const sel = $('deckLlmAccount');
  const acc = llmStatus && llmStatus.accounts ? llmStatus.accounts.find(a => a.id === sel.value) : null;
  const parts = [];
  parts.push('账户：' + escapeHtml(accountLabel(acc) || '默认文本模型'));
  if (llm.model) parts.push('实际模型：' + escapeHtml(llm.model));
  if (extra) parts.push(extra);
  el.innerHTML = parts.join(' · ');
}
function renderLlmDiag(notes, ok) {
  const el = $('deckLlmDiag'); if (!el) return;
  // “已用 API 返回的模型名填入”是说明不是警告（ok 时显示绿色勾，说明用灰字）
  const isNote = n => /^已用 API 返回的模型名填入/.test(n);
  el.innerHTML = (ok ? '<div class="deck-check-ok">✔ 附录 D 已填写</div>' : '') + (notes || []).map(n => (isNote(n) ? '<div class="ds-muted">' + escapeHtml(n) + '</div>' : '<div class="fm-hint">⚠ ' + escapeHtml(n) + '</div>')).join('');
}
async function startLlmGenerate() {
  if (!pending || !llmReady() || (llm && llm.running)) return;
  const stages = buildAStages(pending.md, '全量内容脚本 a');
  if (!stages.length) { showToast('提示词为空，无法调用', 5000); return; }
  const ctrl = new AbortController();
  llm = { ctrl, running: true, status: 'running', text: '', model: '', startedAt: Date.now(), result: null, saved: null, error: '' };
  const box = $('deckLlmBox'); box.hidden = false;
  $('deckLlmText').textContent = ''; $('deckLlmDiag').innerHTML = '';
  renderLlmInfo();
  $('deckLlmStop').hidden = false; $('deckLlmRetry').hidden = true; $('deckLlmSave').disabled = true;
  setProg('生成中… 已收 0 字');
  updateLlmControls();
  const res = await runStages({
    accountId: $('deckLlmAccount').value || undefined,
    kind: 'deck-a',
    stages,
    // 2026-12-27（M3）：HistoryLog 调用记录写工具版本与目标模型
    toolVersion: S.version || '', modelHint: getModelHint(),
    signal: ctrl.signal,
    onChunk: c => { if (!llm || llm.ctrl !== ctrl) return; llm.text = c.text; scheduleLlmText(); },
  });
  if (!llm || llm.ctrl !== ctrl) return; // 已被收起 / 新一次生成取代
  llm.running = false;
  $('deckLlmStop').hidden = true;
  const sec = Math.round((Date.now() - llm.startedAt) / 1000);
  if (res.cancelled) {
    llm.status = 'cancelled';
    setProg('已取消（已收 ' + fmtChars(llm.text.length) + '，未保存）');
    renderLlmInfo('已取消');
    $('deckLlmRetry').hidden = false;
    showToast('已取消：未保存。', 5000);
  } else if (res.error) {
    llm.status = 'error'; llm.error = res.error;
    setProg('失败：' + res.error);
    renderLlmInfo('用时 ' + sec + ' 秒');
    $('deckLlmRetry').hidden = false;
    showToast('调用大模型失败：' + res.error, 7000);
  } else {
    const r0 = res.results[0] || { text: llm.text };
    const f = fillActualModel(r0.text, res.model || r0.model);
    llm.text = f.text; llm.model = res.model || r0.model || '';
    llm.result = { text: f.text, record: r0.record || '', usage: r0.usage || null };
    llm.status = 'done';
    scheduleLlmText();
    setProg('完成 · ' + fmtChars(llm.text.length) + ' · ' + sec + ' 秒（未保存）');
    const u = r0.usage;
    renderLlmInfo((u ? 'tokens ' + (u.prompt || 0) + '/' + (u.completion || 0) + '/' + (u.total || 0) + ' · ' : '') + '用时 ' + sec + ' 秒');
    const c = checkGenerationInfo(llm.text, f.filled);
    renderLlmDiag(c.notes, c.ok);
    $('deckLlmSave').disabled = false;
    $('deckLlmRetry').hidden = false;
  }
  updateLlmControls();
}
async function saveLlmA() {
  if (!llm || llm.status !== 'done' || llm.saved) return;
  const btn = $('deckLlmSave'); btn.disabled = true; btn.textContent = '保存中…';
  try {
    const r = await postJson('/api/deckscript/output', {
      kind: 'a', base: deckBaseName(), content: llm.text,
      meta: { model: llm.model, records: llm.result && llm.result.record ? [llm.result.record] : [], source: 'prompt-optimization' }
    });
    llm.saved = r.file;
    const status = $('deckPreviewStatus');
    if (status) status.textContent = 'a.md 已保存：' + r.file.name + ' → ' + r.file.dir + '；Journal 已追加（请在主页面保存）。';
    showToast('a.md 已保存：' + r.file.name + '（' + r.file.dir + '）', 7000);
    journalEntries([{ fileName: r.file.name, filePath: r.file.rel }]);
    btn.textContent = '已保存';
  } catch (e) {
    showToast('保存 a.md 失败：' + e.message, 7000);
    btn.textContent = '保存 a.md 到工作目录';
    btn.disabled = false;
  }
}
async function exportPrompt() {
  if (!pending) return;
  const btn = $('deckExportPrompt'); btn.disabled = true; btn.textContent = '导出中…';
  try {
    const r = await postJson('/api/deckscript/output', { kind: 'a', base: deckBaseName(), content: pending.md, meta: { source: 'export' } });
    const status = $('deckPreviewStatus');
    if (status) status.textContent = '提示词已导出：' + r.file.name + ' → ' + r.file.dir + '；Journal 已追加（请在主页面保存）。';
    showToast('提示词已导出：' + r.file.name + '（可粘贴给本项目没配置的模型；不调用大模型）', 7000);
    journalEntries([{ fileName: r.file.name, filePath: r.file.rel }]);
  } catch (e) {
    showToast('导出提示词失败：' + e.message, 7000);
  } finally {
    btn.textContent = '导出提示词（a.md）';
    updateLlmControls();
  }
}
async function generateDeck() {
  if (generating) return;
  if (!S.currentTree || !S.selectedNodeIds.length) { showToast('请先在画布选中至少一个节点（G2）', 6000); return; }
  generating = true;
  try {
    await loadDeckRuleSources(true);
    renderDeckScope();
    const selectionDiagnostics = validateDeckSelection();
    const hard = selectionDiagnostics.find(d => d.blocking);
    if (hard) { showToast(hard.message, 6000); return; }
    const preview = buildDeckPreview();
    if (!preview.json || preview.diagnostics.some(d => d.blocking)) {
      const d = preview.diagnostics.find(x => x.blocking);
      showToast('Deck 未生成：' + (d ? d.message : '校验失败'), 6000); return;
    }
    resetPreviewState();
    pending = preview;
    $('deckPreviewContent').innerHTML = summaryHtml(preview);
    // 预览块是正常流中的第四块（非弹窗），显示后滚到标题处；末尾用 revealPreviewEnd 保证按钮不被固定状态行遮挡。
    // 17:52：预览块由 flex 分配高度，内联显示必须用 flex（block 会让内容按自然高度撑出容器）
    $('deckPreviewOverlay').style.display = 'flex';
    // 每次生成默认展开预览；用户可折叠预览查看 Library 规则栈，再展开回来。
    setDeckPreviewExpanded(true);
    revealPreviewEnd();
    updateLlmControls();
  } catch (e) { showToast('Deck 生成失败：' + e.message, 6000); }
  finally { generating = false; }
}
async function confirmDeck() {
  if (!pending || savedBundleId) return;
  const preview = pending;
  $('deckPreviewConfirm').disabled = true;
  try {
    const b = preview.bundle;
    await saveDeckPair({ mdFileName: b.mdFile, mdContent: preview.md, jsonFileName: b.jsonFile, jsonContent: JSON.stringify(preview.json, null, 2) + '\n', bundleId: b.id });
    savedBundleId = b.id;
    savedJsonFile = b.jsonFile;
    const status = $('deckPreviewStatus');
    if (status) status.textContent = '已保存 ' + b.mdFile + ' + ' + b.jsonFile + '；Journal 已追加 md+json（请在主页面保存）。';
    $('deckPreviewExport').disabled = false;
    showToast('Deck 已保存：' + b.mdFile + ' + ' + b.jsonFile, 6000);
    // D3-A：md + json 两条 journal，由主页面按选中节点逐条写入。
    parent.postMessage({ type: 'UPDATE_JOURNAL',
      entries: [{ fileName: b.mdFile, filePath: 'historylog/' + b.mdFile }, { fileName: b.jsonFile, filePath: 'historylog/' + b.jsonFile }],
      selectedNodeIds: S.selectedNodeIds }, '*');
  } catch (e) {
    if (e.code === 'FILE_EXISTS') showToast('文件已存在，本次 md/json 均未保存、journal 未更新。请等待至少 1 秒后重试（不覆盖、不自动加序号）。', 7000);
    else showToast('Deck 保存失败：' + e.message + (e.rollbackOk === false ? '；恢复失败，请检查服务日志' : ''), 7000);
    $('deckPreviewConfirm').disabled = false;
  }
}
async function generateDelivery() {
  if (!savedBundleId || delivering) return;
  delivering = true;
  const btn = $('deckPreviewExport');
  btn.disabled = true; btn.textContent = '生成中…';
  try {
    const knowledge = getCheckedWorkspaceFiles().map(f => ({ path: f.path }));
    const result = await requestDelivery(savedBundleId, knowledge, savedJsonFile);
    renderDeliveryResult($('deckDeliveryResult'), result, showToast);
    showToast('交付包已生成：exports/' + result.bundleId + '/Deck.md（知识文件 ' + result.knowledge.count + ' 个）', 6000);
  } catch (e) {
    showToast('生成交付包失败：' + e.message, 7000);
  } finally { delivering = false; btn.textContent = '生成交付包'; btn.disabled = !savedBundleId; }
}
export function bindDeckOutputEvents() {
  // 目标模型下拉：change 即存 localStorage，下次生成读取
  bindModelHint($('deckModelHint'), $('deckModelHintCustom'));
  $('deckBtn').addEventListener('click', generateDeck);
  // 第 9 批（D-2）：文本模型下拉 / 导出提示词 / 调用大模型生成 a.md
  bindAccountSelect($('deckLlmAccount'));
  $('deckExportPrompt').addEventListener('click', exportPrompt);
  $('deckLlmGenerate').addEventListener('click', startLlmGenerate);
  $('deckLlmStop').addEventListener('click', () => { if (llm && llm.ctrl) { setProg('正在停止…'); try { llm.ctrl.abort(); } catch (_) { /* 忽略 */ } } });
  $('deckLlmRetry').addEventListener('click', startLlmGenerate);
  $('deckLlmSave').addEventListener('click', saveLlmA);
  $('deckLlmClose').addEventListener('click', closeLlmBox);
  $('deckPreviewCancel').addEventListener('click', () => { closeLlmBox(); });
  $('deckPreviewClose').addEventListener('click', () => { closeLlmBox(); });
  refreshLlmAccounts();
  $('deckPreviewConfirm').addEventListener('click', confirmDeck);
  $('deckPreviewExport').addEventListener('click', generateDelivery);
  $('deckPreviewCancel').addEventListener('click', closePreview);
  $('deckPreviewClose').addEventListener('click', closePreview);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pending) closePreview(); });
}
