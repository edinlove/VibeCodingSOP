// B1：Deck 与旧 Builder 的 selectedTemplates 完全独立；默认不选任何模板。
import { S } from './state.js';
import { getPromptConfig, getPromptLibrary, fetchTemplateText } from './api.js';
import { normalizeDeckRole, deckRoleLabel } from '../../core/deckRole.js';
import { showToast, escapeHtml } from './utils.js';

S.deckSelection = { instructionTemplateId: '', libraryRuleTemplateIds: [], moduleMode: 'appendix' };
S.deckTemplateCache = {};
S.deckSources = { primary: null, libraryRules: [], failed: [], loaded: false, loading: false };
S.deckEnabledTemplates = [];
let loadToken = 0;
const $ = id => document.getElementById(id);

function templatePath(t) {
  return String(t && t.promptTemplateContent && t.promptTemplateContent.file || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^prompt\/template\//i, '');
}
async function contentFor(t) {
  if (!t) throw new Error('模板不存在');
  if (S.deckTemplateCache[t.promptTemplateID] !== undefined) return S.deckTemplateCache[t.promptTemplateID];
  const p = templatePath(t);
  if (!p) throw new Error('模板没有正文文件：' + t.promptTemplateID);
  const text = await fetchTemplateText(p);
  S.deckTemplateCache[t.promptTemplateID] = text;
  return text;
}
export async function loadDeckRuleSources(force) {
  const token = ++loadToken;
  S.deckSources.loading = true;
  try {
    const [config, library] = await Promise.all([getPromptConfig(), getPromptLibrary()]);
    if (token !== loadToken) return S.deckSources;
    S.deckSources.config = config || {};
    S.deckEnabledTemplates = (library && Array.isArray(library.template) ? library.template : []).filter(t => t.promptTemplateEnabled !== false);
    const byId = new Map(S.deckEnabledTemplates.map(t => [t.promptTemplateID, t]));
    const selected = S.deckSelection;
    const primary = byId.get(selected.instructionTemplateId);
    if (selected.instructionTemplateId && (!primary || normalizeDeckRole(primary) !== 'llmInstruction')) selected.instructionTemplateId = '';
    selected.libraryRuleTemplateIds = Array.from(new Set(selected.libraryRuleTemplateIds)).filter(id => {
      const t = byId.get(id); return t && normalizeDeckRole(t) === 'rule';
    });
    if (!['appendix', 'chapter'].includes(selected.moduleMode)) selected.moduleMode = 'appendix';
    S.deckTemplateCache = {};
    const rules = [];
    const failed = [];
    let primaryContent = '';
    if (primary) {
      try { primaryContent = await contentFor(primary); }
      catch (e) { failed.push({ id: primary.promptTemplateID, message: e.message }); }
    }
    for (const id of selected.libraryRuleTemplateIds) {
      const t = byId.get(id);
      try { rules.push({ role: 'rule', ref: t, content: await contentFor(t) }); }
      catch (e) { failed.push({ id, message: e.message }); }
    }
    S.deckSources = { primary: primary ? { ref: primary, content: primaryContent } : null, libraryRules: rules, failed, loaded: true, loading: false };
    renderDeckRuleSources();
    return S.deckSources;
  } catch (e) {
    S.deckSources = { primary: null, libraryRules: [], failed: [{ id: '', message: e.message }], loaded: false, loading: false };
    renderDeckRuleSources();
    throw e;
  }
}
export function validateDeckSelection() {
  const diagnostics = [];
  const sel = S.deckSelection;
  const primary = S.deckEnabledTemplates.find(t => t.promptTemplateID === sel.instructionTemplateId);
  if (!primary) diagnostics.push({ code: 'NO_PRIMARY', message: '请选择恰好 1 个 LLM 指令模板（Library 中 Deck 用途=LLM 指令模板）', blocking: true });
  if (primary && normalizeDeckRole(primary) !== 'llmInstruction') diagnostics.push({ code: 'BAD_PRIMARY', message: '选中的主指令不是 LLM 指令模板', blocking: true });
  if (!S.deckSources.primary || S.deckSources.primary.ref.promptTemplateID !== sel.instructionTemplateId || !S.deckSources.primary.content.trim()) diagnostics.push({ code: 'PRIMARY_UNREADABLE', message: '主指令正文尚未成功读取或为空', blocking: true });
  if (!S.currentTree || !S.selectedNodeIds.length) diagnostics.push({ code: 'NO_SELECTION', message: '请先在画布选中至少一个节点（G2）', blocking: true });
  if (S.deckSources.failed.length) S.deckSources.failed.forEach(f => diagnostics.push({ code: 'RULE_UNREADABLE', message: '规则模板读取失败：' + (f.id || '') + ' ' + f.message, blocking: true }));
  const rules = sel.libraryRuleTemplateIds.map(id => S.deckSources.libraryRules.find(r => r.ref.promptTemplateID === id)).filter(Boolean);
  if (rules.length !== sel.libraryRuleTemplateIds.length) diagnostics.push({ code: 'RULE_MISSING', message: '有规则模板未被成功加载', blocking: true });
  const bytes = rules.reduce((n, r) => n + new Blob([r.content || '']).size, 0);
  if (bytes > 1024 * 1024) diagnostics.push({ code: 'RULES_TOO_LARGE', message: 'Library 规则正文超过 1 MiB，禁止生成', blocking: true });
  else if (bytes > 256 * 1024) diagnostics.push({ code: 'RULES_LARGE', message: 'Library 规则正文超过 256 KiB，请确认', blocking: false });
  return diagnostics;
}
export function deckSelectionChanged() {
  S.deckTemplateCache = {};
  document.dispatchEvent(new CustomEvent('deckSelectionChanged'));
}
export function refreshDeckForNodes() { renderDeckScope(); }
export function getDeckTemplate(id) { return S.deckEnabledTemplates.find(t => t.promptTemplateID === id); }
export function getCheckedWorkspaceFiles() {
  const checked = Array.from(document.querySelectorAll('#workspaceFileTree .opt-file-tree-checkbox')).filter(cb => cb.checked);
  const files = new Map();
  const roots = new Map();
  checked.filter(cb => cb.dataset.type === 'dir').forEach(cb => roots.set(cb.dataset.path, true));
  function walk(items) {
    (items || []).forEach(item => {
      if (item.type === 'file') {
        if (checked.some(cb => cb.dataset.type === 'file' && cb.dataset.path === item.path) || Array.from(roots.keys()).some(r => item.path === r || item.path.startsWith(r.replace(/\/+$/, '') + '/'))) {
          files.set(item.path, { path: item.path, type: 'file', size: Number.isFinite(item.size) ? item.size : undefined });
        }
      }
      walk(item.children);
    });
  }
  walk(S.fileTreeData);
  return Array.from(files.values());
}
function selectedList(templates, prefix) {
  return templates.map(t => {
    const id = t.promptTemplateID;
    const row = document.createElement('div'); row.className = 'deck-selected-row';
    const name = document.createElement('span'); name.className = 'deck-template-name'; name.textContent = t.promptTemplateTitle || id; name.title = templatePath(t);
    const up = document.createElement('button'); up.type = 'button'; up.textContent = '↑'; up.title = '上移'; up.disabled = S.deckSelection.libraryRuleTemplateIds.indexOf(id) === 0;
    const down = document.createElement('button'); down.type = 'button'; down.textContent = '↓'; down.title = '下移'; down.disabled = S.deckSelection.libraryRuleTemplateIds.indexOf(id) === S.deckSelection.libraryRuleTemplateIds.length - 1;
    const rm = document.createElement('button'); rm.type = 'button'; rm.textContent = '×'; rm.title = '移除';
    up.onclick = () => { const a = S.deckSelection.libraryRuleTemplateIds; const i = a.indexOf(id); if (i > 0) { [a[i - 1], a[i]] = [a[i], a[i - 1]]; deckSelectionChanged(); loadDeckRuleSources().catch(() => {}); } };
    down.onclick = () => { const a = S.deckSelection.libraryRuleTemplateIds; const i = a.indexOf(id); if (i >= 0 && i < a.length - 1) { [a[i + 1], a[i]] = [a[i], a[i + 1]]; deckSelectionChanged(); loadDeckRuleSources().catch(() => {}); } };
    rm.onclick = () => { S.deckSelection.libraryRuleTemplateIds = S.deckSelection.libraryRuleTemplateIds.filter(x => x !== id); deckSelectionChanged(); loadDeckRuleSources().catch(() => {}); };
    row.append(name, up, down, rm); return row;
  });
}
export function renderDeckScope() {
  const el = $('deckNodeScope'); if (!el) return;
  const snap = globalThis.VCSOPDeck ? globalThis.VCSOPDeck.collectTreeSnapshot(S.currentTree, S.selectedNodeIds) : null;
  el.textContent = snap && !snap.error ? ('已选 ' + snap.scope.selectedIds.length + ' 个节点；范围含 ' + snap.scope.total + ' 个节点；纳入框架 ' + snap.scope.contentTotal + ' 个；祖先上下文 ' + snap.scope.contextCount + ' 个' + (snap.scope.cancelledCount ? '；取消根 ' + snap.scope.cancelledCount + ' 个' : '') + (snap.scope.cancelledExcludedCount ? '；取消整子树排除 ' + snap.scope.cancelledExcludedCount + ' 个（保留定位，不含正文/汇总）' : '') + (snap.scope.cancelledContextCount ? '；范围内取消祖先 ' + snap.scope.cancelledContextCount + ' 个' : '')) : '请先在画布选中至少一个节点；未选中不生成 Deck。';
  el.classList.toggle('deck-error', !snap || !!snap.error);
}
export function renderDeckRuleSources() {
  const primarySel = $('deckInstructionSelect');
  if (!primarySel) return;
  primarySel.innerHTML = '<option value="">请选择 1 个 LLM 指令模板（默认不选）</option>';
  S.deckEnabledTemplates.filter(t => normalizeDeckRole(t) === 'llmInstruction').forEach(t => {
    const o = document.createElement('option'); o.value = t.promptTemplateID; o.textContent = (t.promptTemplateTitle || t.promptTemplateID); primarySel.appendChild(o);
  });
  primarySel.value = S.deckSelection.instructionTemplateId;
  $('deckModuleMode').value = S.deckSelection.moduleMode;
  const p = S.deckSources.primary;
  $('deckPrimaryInfo').textContent = p ? (templatePath(p.ref) + ' · ' + new Blob([p.content || '']).size + ' bytes') : '主指令未选或未成功加载；每次 Deck 必须选恰好 1 个。';
  const rules = $('deckRuleResults'); rules.innerHTML = '';
  const ruleTemplates = S.deckEnabledTemplates.filter(t => normalizeDeckRole(t) === 'rule');
  if (!ruleTemplates.length) rules.innerHTML = '<div class="opt-placeholder">Library 暂无规则模板。默认不选；可在 Library 编辑模板时设置“规则模板”。</div>';
  ruleTemplates.forEach(t => {
    const id = t.promptTemplateID;
    const label = document.createElement('label'); label.className = 'deck-rule-result';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = S.deckSelection.libraryRuleTemplateIds.includes(id);
    cb.onchange = () => {
      if (cb.checked) { if (!S.deckSelection.libraryRuleTemplateIds.includes(id)) S.deckSelection.libraryRuleTemplateIds.push(id); }
      else S.deckSelection.libraryRuleTemplateIds = S.deckSelection.libraryRuleTemplateIds.filter(x => x !== id);
      deckSelectionChanged(); loadDeckRuleSources().catch(() => {});
    };
    const name = document.createElement('span'); name.textContent = t.promptTemplateTitle || id;
    label.append(cb, name); rules.appendChild(label);
  });
  const sel = $('deckRuleSelected'); sel.innerHTML = '';
  const chosen = S.deckSelection.libraryRuleTemplateIds.map(id => S.deckEnabledTemplates.find(t => t.promptTemplateID === id)).filter(Boolean);
  if (!chosen.length) sel.innerHTML = '<div class="opt-placeholder">未选择补充规则（默认）。可多选，顺序即优先顺序。</div>';
  else selectedList(chosen).forEach(row => sel.appendChild(row));
  $('deckRuleCount').textContent = chosen.length;
  const stat = document.getElementById('statDeckRules');
  if (stat) stat.textContent = chosen.length;
  const sourcesStatus = $('deckSourcesStatus');
  sourcesStatus.textContent = S.deckSources.loading ? '加载中…' : (S.deckSources.failed.length ? '规则读取失败' : 'Library 规则可选；结构/事实优先');
  sourcesStatus.title = S.deckSources.failed.length ? S.deckSources.failed.map(f => (f.id || '') + ' ' + f.message).join('\n') : '结构与事实优先；主指令 > Library 规则 > 知识清单；不重排导图。';
  renderDeckScope();
}
export function bindDeckRuleEvents() {
  $('deckInstructionSelect').addEventListener('change', e => {
    S.deckSelection.instructionTemplateId = e.target.value; deckSelectionChanged(); loadDeckRuleSources().catch(err => showToast('规则加载失败：' + err.message));
  });
  $('deckModuleMode').addEventListener('change', e => { S.deckSelection.moduleMode = e.target.value; deckSelectionChanged(); renderDeckRuleSources(); });
}
