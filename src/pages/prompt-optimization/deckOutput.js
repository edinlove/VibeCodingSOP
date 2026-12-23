// B1/8B：一个 Deck 按钮 → md/json 成对；不调用 LLM，不读知识文件全文。
// P2：D1 canonical 引用、D3-A md+json 两条 journal、D4 执行说明、D5 强校验+提示、D9-A 交付包。
import { S } from './state.js';
import { showToast, escapeHtml } from './utils.js';
import { saveDeckPair } from './api.js';
import { loadDeckRuleSources, validateDeckSelection, getCheckedWorkspaceFiles, renderDeckScope, buildModuleSettingsForDeck } from './deckRules.js';
import { requestDelivery, renderDeliveryResult } from '../../core/delivery.js';
let generating = false;
let pending = null;
let savedBundleId = null;
let savedJsonFile = null;
let delivering = false;
const $ = id => document.getElementById(id);
function mergeDiagnostics(list) {
  const seen = new Set(), out = [];
  list.forEach(d => { if (!d || seen.has(d.code + '|' + d.message)) return; seen.add(d.code + '|' + d.message); out.push(d); });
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
    workspace: { files: getCheckedWorkspaceFiles() },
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
  const general = validateDeckSelection().filter(x => x.code === 'GENERAL_NOT_IN_DECK');
  return '<div class="deck-preview-summary">' +
    '<p><b>将生成：</b>' + escapeHtml(preview.bundle ? preview.bundle.mdFile : '（未生成文件名）') + '<br>' + escapeHtml(preview.bundle ? preview.bundle.jsonFile : '') + '</p>' +
    (tp ? '<div class="deck-preview-exec"><b>执行说明（' + escapeHtml(tp.title) + '）：</b><ol>' + tp.statements.map(s => '<li>' + escapeHtml(s) + '</li>').join('') + '</ol></div>' : '') +
    '<p><b>范围声明：</b>已选 ' + (preview.snapshot.scope.selectedIds || []).length + ' 节点，输出 ' + (preview.snapshot.scope.total || 0) + ' 节点；祖先上下文 ' + (preview.snapshot.scope.contextCount || 0) + '；C（取消）' + (preview.snapshot.scope.cancelledCount || 0) + '（整棵子树不进入正文）。</p>' +
    '<p><b>主指令（任务定义，恰好 1 个）：</b>' + escapeHtml(lines.primary) + '</p>' +
    '<p><b>Library 补充规则（顺序即优先级）：</b>' + (lines.rules.length ? '<br>' + lines.rules.map(escapeHtml).join('<br>') : '无（仅按主指令执行）') + '</p>' +
    '<p><b>知识库：</b>' + knowledge.length + ' 个已勾选文件路径（md 仅清单；生成交付包时复制到 knowledge/，排除 .git/.env/node_modules）。</p>' +
    moduleHtml(modulePages) +
    general.map(g => '<p class="fm-hint">' + escapeHtml(g.message) + '</p>').join('') +
    '<p class="fm-muted">文件成对保存，任一写入失败或同名冲突时两个文件均不保留；保存成功后为每个选中节点追加 md + json 两条 Journal（需在主页面保存）。归档不覆盖、不自动加序号。交付包 exports/ 可重建，归档永不修改。</p>' +
    '<div class="deck-preview-diagnostics">' + (d.length ? d.map(x => '<div class="' + (x.blocking ? 'deck-error' : 'fm-hint') + '">[' + escapeHtml(x.code) + '] ' + escapeHtml(x.message) + '</div>').join('') : '<div>无诊断。</div>') + '</div>' +
    '</div>' + (blocking.length ? '' : '<details class="deck-preview-json"><summary>查看机器快照（只读）</summary><pre id="deckPreviewJson">' + escapeHtml(JSON.stringify(preview.json, null, 2)) + '</pre></details>');
}
// P2b：Module 追加页块——按配置顺序列出方式/片段/计算数据摘要，可展开渲染结果（与交付一致）。
function moduleHtml(pages) {
  if (!pages.length) return '<p><b>Module 追加页：</b>无（范围内没有 Module 或全部设为不输出）。</p>';
  return '<div class="deck-preview-modules"><b>Module 追加页（' + pages.length + '）：</b>' + pages.map(p =>
    '<details><summary>' + escapeHtml((p.mode === 'chapter' ? '专题章：' : '附录：') + p.module + (p.title ? '（' + p.title + '）' : '')) +
    ' · 片段 ' + escapeHtml(p.template.title + (p.template.builtin ? '（内置默认）' : '') + '（' + p.template.id + '）') +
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
function closePreview() { const el = $('deckPreviewOverlay'); if (el) el.style.display = 'none'; resetPreviewState(); }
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
    $('deckPreviewOverlay').style.display = 'flex';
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
  $('deckBtn').addEventListener('click', generateDeck);
  $('deckPreviewConfirm').addEventListener('click', confirmDeck);
  $('deckPreviewExport').addEventListener('click', generateDelivery);
  $('deckPreviewCancel').addEventListener('click', closePreview);
  $('deckPreviewClose').addEventListener('click', closePreview);
  $('deckPreviewOverlay').addEventListener('click', e => { if (e.target.id === 'deckPreviewOverlay') closePreview(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pending) closePreview(); });
}
