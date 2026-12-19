// B1/8B：一个 Deck 按钮 → md/json 成对；不调用 LLM，不读知识文件全文。
import { S } from './state.js';
import { showToast, escapeHtml } from './utils.js';
import { saveDeckPair } from './api.js';
import { loadDeckRuleSources, validateDeckSelection, getCheckedWorkspaceFiles, renderDeckScope } from './deckRules.js';

let generating = false;
let pending = null;

export function buildDeckPreview() {
  const D = globalThis.VCSOPDeck;
  if (!D) throw new Error('Deck 模块未加载，请强制刷新页面（Mac：Cmd+Shift+R）');
  const snapshot = D.collectTreeSnapshot(S.currentTree, S.selectedNodeIds);
  const single = snapshot.scope.rootIds && snapshot.scope.rootIds.length === 1;
  const primary = S.deckSources.primary;
  const output = D.buildContentFramework({
    snapshot,
    primary: primary ? { ref: primary.ref, content: primary.content } : null,
    libraryRules: S.deckSources.libraryRules,
    workspace: { files: getCheckedWorkspaceFiles() },
    fileName: S.currentFileName || (S.currentTree && S.currentTree.title) || '未命名',
    moduleMode: S.deckSelection.moduleMode
  });
  const diagnostics = output.diagnostics.concat(output.json ? D.validateContentFramework(output.json) : []);
  return { ...output, diagnostics, single, snapshot };
}
function summaryHtml(preview) {
  const d = preview.diagnostics;
  const blocking = d.filter(x => x.blocking);
  const rules = S.deckSources.libraryRules.map(r => r.ref.promptTemplateTitle || r.ref.promptTemplateID);
  return '<div class="deck-preview-summary">' +
    '<p><b>将生成：</b>' + escapeHtml(preview.bundle ? preview.bundle.mdFile : '（未生成文件名）') + '<br>' + escapeHtml(preview.bundle ? preview.bundle.jsonFile : '') + '</p>' +
    '<p><b>范围：</b>已选 ' + (preview.snapshot.scope.selectedIds || []).length + ' 节点，输出 ' + (preview.snapshot.scope.total || 0) + ' 节点；祖先上下文 ' + (preview.snapshot.scope.contextCount || 0) + '；取消仅统计 ' + (preview.snapshot.scope.cancelledCount || 0) + '。</p>' +
    '<p><b>主指令：</b>' + escapeHtml(preview.json && preview.json.instructions.primary ? preview.json.instructions.primary.ref.title : '未选择') + '</p>' +
    '<p><b>补充规则：</b>' + escapeHtml(rules.length ? rules.join(' → ') : '无（默认）') + '</p>' +
    '<p><b>知识库：</b>' + ((preview.json && preview.json.knowledgeBase.files.length) || 0) + ' 个文件路径；仅清单，请一并上传实际文件。</p>' +
    '<p class="fm-muted">文件成对保存；任一同名冲突或写入失败，两个文件均不保留，journal 不更新。不会覆盖、不自动加序号。</p>' +
    '<div class="deck-preview-diagnostics">' + (d.length ? d.map(x => '<div class="' + (x.blocking ? 'deck-error' : 'fm-hint') + '">[' + escapeHtml(x.code) + '] ' + escapeHtml(x.message) + '</div>').join('') : '<div>无诊断。</div>') + '</div>' +
    '</div>' + (blocking.length ? '' : '<details class="deck-preview-json"><summary>查看机器快照（只读）</summary><pre id="deckPreviewJson">' + escapeHtml(JSON.stringify(preview.json, null, 2)) + '</pre></details>');
}
function closePreview() { pending = null; const el = document.getElementById('deckPreviewOverlay'); if (el) el.style.display = 'none'; }
async function generateDeck() {
  if (generating) return;
  if (!S.currentTree || !S.selectedNodeIds.length) { showToast('请先在画布选中至少一个节点（G2）', 6000); return; }
  generating = true;
  try {
    await loadDeckRuleSources(true);
    renderDeckScope();
    const selectionDiagnostics = validateDeckSelection();
    if (selectionDiagnostics.some(d => d.blocking)) { showToast(selectionDiagnostics.find(d => d.blocking).message, 6000); return; }
    const preview = buildDeckPreview();
    if (!preview.json || preview.diagnostics.some(d => d.blocking)) {
      const d = preview.diagnostics.find(x => x.blocking);
      showToast('Deck 未生成：' + (d ? d.message : '校验失败'), 6000); return;
    }
    pending = preview;
    const overlay = document.getElementById('deckPreviewOverlay');
    document.getElementById('deckPreviewContent').innerHTML = summaryHtml(preview);
    overlay.style.display = 'flex';
    document.getElementById('deckPreviewConfirm').disabled = false;
  } catch (e) { showToast('Deck 生成失败：' + e.message, 6000); }
  finally { generating = false; }
}
async function confirmDeck() {
  if (!pending) return;
  const preview = pending;
  document.getElementById('deckPreviewConfirm').disabled = true;
  try {
    const b = preview.bundle;
    await saveDeckPair({ mdFileName: b.mdFile, mdContent: preview.md, jsonFileName: b.jsonFile, jsonContent: JSON.stringify(preview.json, null, 2) + '\n', bundleId: b.id });
    closePreview();
    showToast('Deck 已保存：' + b.mdFile + ' + ' + b.jsonFile, 6000);
    parent.postMessage({ type: 'UPDATE_JOURNAL', fileName: b.mdFile, filePath: 'prompt/.historylog/' + b.mdFile, selectedNodeIds: S.selectedNodeIds }, '*');
    // 父页面在 UPDATE_JOURNAL 后通知 HistoryLog 刷新；本页不重复伪造成功。
  } catch (e) {
    if (e.code === 'FILE_EXISTS') showToast('文件已存在，本次 md/json 均未保存、journal 未更新。请等待至少 1 秒后重试（不覆盖、不自动加序号）。', 7000);
    else showToast('Deck 保存失败：' + e.message + (e.rollbackOk === false ? '；恢复失败，请检查服务日志' : ''), 7000);
    if (document.getElementById('deckPreviewConfirm')) document.getElementById('deckPreviewConfirm').disabled = false;
  }
}
export function bindDeckOutputEvents() {
  document.getElementById('deckBtn').addEventListener('click', generateDeck);
  document.getElementById('deckPreviewConfirm').addEventListener('click', confirmDeck);
  document.getElementById('deckPreviewCancel').addEventListener('click', closePreview);
  document.getElementById('deckPreviewClose').addEventListener('click', closePreview);
  document.getElementById('deckPreviewOverlay').addEventListener('click', e => { if (e.target.id === 'deckPreviewOverlay') closePreview(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pending) closePreview(); });
}
