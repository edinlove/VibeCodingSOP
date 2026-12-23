// B1/8B：一个 Deck 按钮 → md/json 成对；不调用 LLM，不读知识文件全文。
// P2：D1 canonical 引用、D3-A md+json 两条 journal、D4 执行说明、D5 强校验+提示、D9-A 交付包。
// L 阶段：预览由弹窗改为 Deck 子页签内嵌面板；生成/确认/交付/取消统一放在 Deck 操作条（与 Builder 按钮同一位置）。
import { S } from './state.js';
import { showToast, escapeHtml } from './utils.js';
import { saveDeckPair } from './api.js';
import { loadDeckRuleSources, validateDeckSelection, getCheckedWorkspaceFiles, getWorkspaceTreeStats, renderDeckScope, buildModuleSettingsForDeck } from './deckRules.js';
import { requestDelivery, renderDeliveryResult } from '../../core/delivery.js';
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
    moduleSettings: buildModuleSettingsForDeck()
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
  const general = validateDeckSelection().filter(x => x.code === 'GENERAL_NOT_IN_DECK');
  const asOf = preview.json && preview.json.asOf;
  const scopeText = (tp && tp.scope && tp.scope.text) || D.scopeLabel({ mode: preview.snapshot.scope.mode, selected: (preview.snapshot.scope.selectedIds || []).length, total: preview.snapshot.scope.total, context: preview.snapshot.scope.contextCount, cancelled: preview.snapshot.scope.cancelledCount });
  return '<div class="deck-preview-summary">' +
    '<p><b>将生成：</b>' + escapeHtml(preview.bundle ? preview.bundle.mdFile : '（未生成文件名）') + '<br>' + escapeHtml(preview.bundle ? preview.bundle.jsonFile : '') + '</p>' +
    (tp ? '<div class="deck-preview-exec"><b>执行说明（' + escapeHtml(tp.title) + '）：</b><ol>' + tp.statements.map(s => '<li>' + escapeHtml(s) + '</li>').join('') + '</ol></div>' : '') +
    '<p><b>范围声明：</b>' + escapeHtml(scopeText) + '。</p>' +
    (asOf ? '<p><b>生成时间：</b>' + escapeHtml(D.asOfText(asOf)) + '（0 天 = 当天明确完成；未填工期 = 未知）</p>' : '') +
    '<p><b>主指令（任务定义，恰好 1 个）：</b>' + escapeHtml(lines.primary) + '</p>' +
    '<p><b>Library 补充规则（顺序即优先级）：</b>' + (lines.rules.length ? '<br>' + lines.rules.map(escapeHtml).join('<br>') : '无（仅按主指令执行）') + '</p>' +
    '<p><b>知识库：</b>' + knowledge.length + ' 个已勾选文件路径（md 仅清单；生成交付包时复制到 knowledge/，排除 .git/.env/node_modules）。' +
      (treeStats ? '<br><span class="fm-muted">统计范围：文件树 ' + treeStats.treeFiles + ' 个文件 / ' + treeStats.treeDirs + ' 个文件夹；排除 ' + treeStats.excludedCount + ' 项' + (treeStats.excludedRules.length ? '（' + escapeHtml(treeStats.excludedRules.join('、')) + '）' : '') + (treeStats.limited ? '；已达 2000 项/深度上限' : '') + '。</span>' : '') + '</p>' +
    moduleHtml(modulePages) +
    general.map(g => '<p class="fm-hint">' + escapeHtml(g.message) + '</p>').join('') +
    '<p class="fm-muted">文件成对保存，任一写入失败或同名冲突时两个文件均不保留；保存成功后为每个选中节点追加 md + json 两条 Journal（需在主页面保存）。归档不覆盖、不自动加序号。交付包 exports/ 可重建，归档永不修改。</p>' +
    '<div class="deck-preview-diagnostics">' + (d.length ? d.map(x => '<div class="' + diagClass(x) + '">[' + escapeHtml(x.severity) + '] [' + escapeHtml(x.code) + '] ' + escapeHtml(x.message) + '</div>').join('') : '<div>无诊断。</div>') + '</div>' +
    '</div>' + (blocking.length ? '' : '<details class="deck-preview-json"><summary>查看机器快照（只读）</summary><pre id="deckPreviewJson">' + escapeHtml(JSON.stringify(preview.json, null, 2)) + '</pre></details>');
}
function diagClass(x) { return x.severity === 'blocking' ? 'deck-error' : (x.severity === 'info' ? 'fm-muted' : 'fm-hint'); }
// P2b：Module 追加页块——按配置顺序列出方式/片段/计算数据摘要，可展开渲染结果（与交付一致）。
function moduleHtml(pages) {
  if (!pages.length) return '<p><b>Module 追加页：</b>无（范围内没有 Module 或全部设为不输出）。</p>';
  return '<div class="deck-preview-modules"><b>Module 追加页（' + pages.length + '）：</b>' + pages.map(p =>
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
  const res = $('deckDeliveryResult'); if (res) { res.hidden = true; res.innerHTML = ''; }
  const status = $('deckPreviewStatus'); if (status) status.textContent = '确认后才写入 HistoryLog；取消不落盘。';
  const exp = $('deckPreviewExport'); if (exp) exp.disabled = true;
  const ok = $('deckPreviewConfirm'); if (ok) ok.disabled = false;
}
function setBarState(state) {
  const panel = $('deckPreviewPanel');
  const gen = $('deckBtn'), ok = $('deckPreviewConfirm'), exp = $('deckPreviewExport'), cancel = $('deckPreviewCancel');
  const visible = state === 'preview' || state === 'saved';
  if (panel) panel.hidden = !visible;
  if (ok) ok.hidden = state !== 'preview';
  if (exp) exp.hidden = state !== 'saved';
  if (cancel) { cancel.hidden = !visible; cancel.textContent = visible ? '关闭预览' : '取消预览'; }
  if (gen) gen.textContent = state === 'preview' ? '刷新预览' : (state === 'saved' ? '重新生成（预览）' : '生成 Deck（预览）');
}
function closePreview() {
  const content = $('deckPreviewContent'); if (content) content.innerHTML = '';
  resetPreviewState();
  setBarState('idle');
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
    setBarState('preview');
    const panel = $('deckPreviewPanel');
    if (panel && panel.scrollIntoView) panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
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
    setBarState('saved');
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
  $('deckBtn').addEventListener('click', generateDeck);
  $('deckPreviewConfirm').addEventListener('click', confirmDeck);
  $('deckPreviewExport').addEventListener('click', generateDelivery);
  $('deckPreviewCancel').addEventListener('click', closePreview);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pending) closePreview(); });
}
