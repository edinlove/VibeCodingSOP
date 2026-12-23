// B1/D2-A：Deck 与旧 Builder 的 selectedTemplates 完全独立；默认不选任何模板。
// 主指令（单选 llmInstruction）、规则（有序勾选 rule）、一般模板（折叠，不进入 Deck）。
import { S } from './state.js';
import { getPromptConfig, getPromptLibrary, fetchTemplateText } from './api.js';
import { showToast, deckRoleBadge } from './utils.js';
import { normalizeDeckRole } from '../../core/deckRole.js';
S.deckSelection = { instructionTemplateId: '', libraryRuleTemplateIds: [], moduleMode: 'appendix' };
S.deckTemplateCache = {};
S.deckSources = { primary: null, libraryRules: [], failed: [], loaded: false, loading: false };
S.deckEnabledTemplates = [];
let loadToken = 0;
const $ = id => document.getElementById(id);
const D = () => globalThis.VCSOPDeck;
function canonicalRef(t) { return D() ? D().templateRef(t) : null; }
function templatePath(t) {
  return String(t && t.promptTemplateContent && t.promptTemplateContent.file || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^(?:prompt\/template)\//i, '');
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
export function roleOf(t) { return normalizeDeckRole(t); }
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
    if (selected.instructionTemplateId && (!primary || roleOf(primary) !== 'llmInstruction')) selected.instructionTemplateId = '';
    selected.libraryRuleTemplateIds = Array.from(new Set(selected.libraryRuleTemplateIds)).filter(id => {
      const t = byId.get(id); return t && roleOf(t) === 'rule';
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
      try { rules.push({ role: 'rule', ref: canonicalRef(t), content: await contentFor(t) }); }
      catch (e) { failed.push({ id, message: e.message }); }
    }
    S.deckSources = { primary: primary ? { ref: canonicalRef(primary), content: primaryContent } : null, libraryRules: rules, failed, loaded: true, loading: false };
    renderDeckRuleSources();
    return S.deckSources;
  } catch (e) {
    S.deckSources = { primary: null, libraryRules: [], failed: [{ id: '', message: e.message }], loaded: false, loading: false };
    renderDeckRuleSources();
    throw e;
  }
}
// D5-A：强校验（blocking）阻断生成；非阻断质量提示只提醒。
export function generalNotInDeck() {
  const deckIds = new Set([S.deckSelection.instructionTemplateId].concat(S.deckSelection.libraryRuleTemplateIds).filter(Boolean));
  return (S.selectedTemplates || []).filter(t => roleOf(t) === 'general' && !deckIds.has(t.promptTemplateID));
}
export function validateDeckSelection() {
  const diagnostics = [];
  const sel = S.deckSelection;
  const primary = S.deckEnabledTemplates.find(t => t.promptTemplateID === sel.instructionTemplateId);
  if (!primary) diagnostics.push({ code: 'NO_PRIMARY', message: '请选择恰好 1 个 LLM 指令模板（Library 中 Deck 用途 = LLM 指令模板）', blocking: true });
  if (primary && roleOf(primary) !== 'llmInstruction') diagnostics.push({ code: 'BAD_PRIMARY', message: '选中的主指令不是 LLM 指令模板', blocking: true });
  if (primary && !templatePath(primary)) diagnostics.push({ code: 'MISSING_PRIMARY_FILE', message: '主指令模板缺少正文文件，请在 Library 修复', blocking: true });
  if (!S.deckSources.primary || S.deckSources.primary.ref.id !== sel.instructionTemplateId || !String(S.deckSources.primary.content || '').trim()) diagnostics.push({ code: 'PRIMARY_UNREADABLE', message: '主指令正文尚未成功读取或为空', blocking: true });
  if (!S.currentTree || !S.selectedNodeIds.length) diagnostics.push({ code: 'NO_SELECTION', message: '请先在画布选中至少一个节点（G2）', blocking: true });
  if (S.deckSources.failed.length) S.deckSources.failed.forEach(f => diagnostics.push({ code: 'RULE_UNREADABLE', message: '模板读取失败：' + (f.id || '') + ' ' + f.message, blocking: true }));
  const rules = sel.libraryRuleTemplateIds.map(id => S.deckSources.libraryRules.find(r => r.ref.id === id)).filter(Boolean);
  if (rules.length !== sel.libraryRuleTemplateIds.length) diagnostics.push({ code: 'RULE_MISSING', message: '有规则模板未被成功加载', blocking: true });
  const bytes = rules.reduce((n, r) => n + (D() ? D().utf8Bytes(r.content || '') : 0), 0);
  if (bytes > 1024 * 1024) diagnostics.push({ code: 'RULES_TOO_LARGE', message: 'Library 规则正文超过 1 MiB，禁止生成', blocking: true });
  else if (bytes > 256 * 1024) diagnostics.push({ code: 'RULES_LARGE', message: 'Library 规则正文超过 256 KiB，请确认', blocking: false });
  if (!rules.length) diagnostics.push({ code: 'NO_RULES_HINT', message: '未选择 Library 补充规则：仅按主指令执行（不阻断）', blocking: false });
  const general = generalNotInDeck();
  if (general.length) diagnostics.push({ code: 'GENERAL_NOT_IN_DECK', message: '模板配置（Prompt 包）已选但未进入 Deck 的 general：' + general.length + ' 个（如需使用，请在 Library 把用途改为规则模板）', blocking: false });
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
function reload() { deckSelectionChanged(); loadDeckRuleSources().catch(() => {}); }
function selectedList(templates) {
  return templates.map(t => {
    const id = t.promptTemplateID;
    const row = document.createElement('div'); row.className = 'deck-selected-row';
    const name = document.createElement('span'); name.className = 'deck-template-name'; name.textContent = t.promptTemplateTitle || id; name.title = id + ' · ' + templatePath(t);
    row.append(name, deckRoleBadge(t));
    const up = document.createElement('button'); up.type = 'button'; up.textContent = '↑'; up.title = '上移'; up.disabled = S.deckSelection.libraryRuleTemplateIds.indexOf(id) === 0;
    const down = document.createElement('button'); down.type = 'button'; down.textContent = '↓'; down.title = '下移'; down.disabled = S.deckSelection.libraryRuleTemplateIds.indexOf(id) === S.deckSelection.libraryRuleTemplateIds.length - 1;
    const rm = document.createElement('button'); rm.type = 'button'; rm.textContent = '×'; rm.title = '移除';
    up.onclick = () => { const a = S.deckSelection.libraryRuleTemplateIds; const i = a.indexOf(id); if (i > 0) { [a[i - 1], a[i]] = [a[i], a[i - 1]]; reload(); } };
    down.onclick = () => { const a = S.deckSelection.libraryRuleTemplateIds; const i = a.indexOf(id); if (i >= 0 && i < a.length - 1) { [a[i + 1], a[i]] = [a[i], a[i + 1]]; reload(); } };
    rm.onclick = () => { S.deckSelection.libraryRuleTemplateIds = S.deckSelection.libraryRuleTemplateIds.filter(x => x !== id); reload(); };
    row.append(up, down, rm); return row;
  });
}
export function renderDeckScope() {
  const el = $('deckNodeScope'); if (!el) return;
  const snap = D() ? D().collectTreeSnapshot(S.currentTree, S.selectedNodeIds) : null;
  el.textContent = snap && !snap.error ? ('已选 ' + snap.scope.selectedIds.length + ' 个节点；范围含 ' + snap.scope.total + ' 个节点；纳入框架 ' + snap.scope.contentTotal + ' 个；祖先上下文 ' + snap.scope.contextCount + ' 个' + (snap.scope.cancelledCount ? '；取消根 ' + snap.scope.cancelledCount + ' 个' : '') + (snap.scope.cancelledExcludedCount ? '；取消整子树排除 ' + snap.scope.cancelledExcludedCount + ' 个（保留定位，不含正文/汇总）' : '') + (snap.scope.cancelledContextCount ? '；范围内取消祖先 ' + snap.scope.cancelledContextCount + ' 个' : '')) : '请先在画布选中至少一个节点；未选中不生成 Deck。';
  el.classList.toggle('deck-error', !snap || !!snap.error);
}
export function renderDeckRuleSources() {
  const primaryBox = $('deckPrimaryResults');
  if (!primaryBox) return;
  primaryBox.innerHTML = '';
  const primaries = S.deckEnabledTemplates.filter(t => roleOf(t) === 'llmInstruction');
  if (!primaries.length) primaryBox.innerHTML = '<div class="opt-placeholder">Library 暂无 LLM 指令模板：请在 Library 编辑模板，Deck 用途选“LLM 指令模板”。</div>';
  primaries.forEach(t => {
    const label = document.createElement('label'); label.className = 'deck-rule-result';
    const radio = document.createElement('input'); radio.type = 'radio'; radio.name = 'deckPrimary'; radio.value = t.promptTemplateID; radio.checked = S.deckSelection.instructionTemplateId === t.promptTemplateID;
    radio.onchange = () => { S.deckSelection.instructionTemplateId = t.promptTemplateID; reload(); };
    const name = document.createElement('span'); name.textContent = (t.promptTemplateTitle || t.promptTemplateID) + '（' + t.promptTemplateID + '）'; name.title = templatePath(t);
    label.append(radio, name); primaryBox.appendChild(label);
  });
  $('deckModuleMode').value = S.deckSelection.moduleMode;
  const p = S.deckSources.primary;
  $('deckPrimaryInfo').textContent = p && D() ? (D().refLabel(p.ref) + ' · ' + (p.ref.file || '—') + ' · ' + D().utf8Bytes(p.content || '') + ' bytes') : '主指令未选或未成功加载；每次 Deck 必须选恰好 1 个。';
  const rules = $('deckRuleResults'); rules.innerHTML = '';
  const ruleTemplates = S.deckEnabledTemplates.filter(t => roleOf(t) === 'rule');
  if (!ruleTemplates.length) rules.innerHTML = '<div class="opt-placeholder">Library 暂无规则模板。默认不选；可在 Library 编辑模板时设置“规则模板”。</div>';
  ruleTemplates.forEach(t => {
    const id = t.promptTemplateID;
    const label = document.createElement('label'); label.className = 'deck-rule-result';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = S.deckSelection.libraryRuleTemplateIds.includes(id);
    cb.onchange = () => {
      if (cb.checked) { if (!S.deckSelection.libraryRuleTemplateIds.includes(id)) S.deckSelection.libraryRuleTemplateIds.push(id); }
      else S.deckSelection.libraryRuleTemplateIds = S.deckSelection.libraryRuleTemplateIds.filter(x => x !== id);
      reload();
    };
    const name = document.createElement('span'); name.textContent = t.promptTemplateTitle || id; name.title = id + ' · ' + templatePath(t);
    label.append(cb, name, deckRoleBadge(t)); rules.appendChild(label);
  });
  const sel = $('deckRuleSelected'); sel.innerHTML = '';
  const chosen = S.deckSelection.libraryRuleTemplateIds.map(id => S.deckEnabledTemplates.find(t => t.promptTemplateID === id)).filter(Boolean);
  if (!chosen.length) sel.innerHTML = '<div class="opt-placeholder">未选择补充规则（默认）。可多选，顺序即优先顺序。</div>';
  else selectedList(chosen).forEach(row => sel.appendChild(row));
  $('deckRuleCount').textContent = chosen.length;
  const stat = document.getElementById('statDeckRules');
  if (stat) stat.textContent = chosen.length;
  const general = S.deckEnabledTemplates.filter(t => roleOf(t) === 'general');
  $('deckGeneralCount').textContent = general.length;
  const gbox = $('deckGeneralResults'); gbox.innerHTML = '';
  if (!general.length) gbox.innerHTML = '<div class="opt-placeholder">Library 暂无一般模板。</div>';
  general.forEach(t => {
    const row = document.createElement('div'); row.className = 'deck-rule-result deck-general-row';
    const name = document.createElement('span'); name.textContent = t.promptTemplateTitle || t.promptTemplateID; name.title = t.promptTemplateID + ' · ' + templatePath(t);
    row.append(name, deckRoleBadge(t)); gbox.appendChild(row);
  });
  const sourcesStatus = $('deckSourcesStatus');
  sourcesStatus.textContent = S.deckSources.loading ? '加载中…' : (S.deckSources.failed.length ? '规则读取失败' : '主指令 1 + 规则 0..N');
  sourcesStatus.title = S.deckSources.failed.length ? S.deckSources.failed.map(f => (f.id || '') + ' ' + f.message).join('\n') : '结构与事实优先；主指令 > Library 规则 > 知识清单；不重排导图。';
  renderDeckScope();
}
export function addRulesFromPrompt() {
  const a = S.deckSelection.libraryRuleTemplateIds;
  let added = 0, skipped = 0;
  (S.selectedTemplates || []).forEach(t => {
    if (roleOf(t) !== 'rule') { skipped++; return; }
    if (!a.includes(t.promptTemplateID)) { a.push(t.promptTemplateID); added++; }
  });
  reload();
  showToast(added ? ('已从 Prompt 包加入 ' + added + ' 条规则' + (skipped ? '（跳过 ' + skipped + ' 个非规则模板）' : '')) : '没有新的规则模板可加入（一般模板不进入 Deck）', 4000);
}
export function bindDeckRuleEvents() {
  $('deckModuleMode').addEventListener('change', e => { S.deckSelection.moduleMode = e.target.value; deckSelectionChanged(); renderDeckRuleSources(); });
  $('deckAddRulesFromPrompt').addEventListener('click', addRulesFromPrompt);
}
