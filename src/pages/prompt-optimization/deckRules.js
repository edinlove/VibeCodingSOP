// B1/D2-A：Deck 与旧 Builder 的 selectedTemplates 完全独立；默认不选任何模板。
// 主指令（单选 llmInstruction）、规则（有序勾选 rule）、一般模板（折叠，不进入 Deck）。
// P2b：片段模板（fragment）只被 Module 追加页引用；选择层逐 Module 配置方式/片段/标题/顺序。
import { S } from './state.js';
import { getPromptConfig, getPromptLibrary, fetchTemplateText } from './api.js';
import { showToast, deckRoleBadge, escapeHtml } from './utils.js';
import { normalizeDeckRole, fragmentKindLabel, normalizeFragmentKind } from '../../core/deckRole.js';
export const MODULE_MODES = [
  { value: 'appendix', label: '附录汇总' },
  { value: 'chapter', label: '独立专题章' },
  { value: 'none', label: '不输出' }
];
export function emptyModuleSettings() {
  return { defaultMode: 'appendix', appendixFragmentId: '', chapterFragmentId: '', order: [], overrides: {} };
}
S.deckSelection = { instructionTemplateId: '', libraryRuleTemplateIds: [], moduleSettings: emptyModuleSettings() };
S.deckFragments = [];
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
    // P2b：旧 moduleMode 迁移到 moduleSettings.defaultMode；非法/失效的片段与 Module 配置清理。
    if (!selected.moduleSettings || typeof selected.moduleSettings !== 'object') {
      selected.moduleSettings = Object.assign(emptyModuleSettings(), ['appendix', 'chapter'].includes(selected.moduleMode) ? { defaultMode: selected.moduleMode } : {});
    }
    const ms = selected.moduleSettings;
    if (!MODULE_MODES.some(m => m.value === ms.defaultMode)) ms.defaultMode = 'appendix';
    if (!Array.isArray(ms.order)) ms.order = [];
    if (!ms.overrides || typeof ms.overrides !== 'object') ms.overrides = {};
    delete selected.moduleMode;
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
    // 片段模板：启用中的 fragment；读取失败的片段只从选项中隐藏并保留 id（显示“不可用”）。
    const fragments = [];
    const fragIds = new Set();
    for (const t of S.deckEnabledTemplates.filter(x => roleOf(x) === 'fragment')) {
      try {
        const text = await contentFor(t);
        fragments.push({ id: t.promptTemplateID, title: t.promptTemplateTitle || t.promptTemplateID, version: t.promptTemplateVersion || null,
          file: templatePath(t) ? './' + templatePath(t) : '', kind: normalizeFragmentKind(t.promptTemplateFragmentKind),
          content: text, ok: true, builtinState: D() ? D().fragmentBuiltinState({ id: t.promptTemplateID, content: text }) : '' });
      } catch (e) {
        fragments.push({ id: t.promptTemplateID, title: t.promptTemplateTitle || t.promptTemplateID, version: t.promptTemplateVersion || null,
          file: templatePath(t), kind: normalizeFragmentKind(t.promptTemplateFragmentKind), content: '', ok: false, error: e.message });
      }
      fragIds.add(t.promptTemplateID);
    }
    S.deckFragments = fragments;
    for (const key of ['appendixFragmentId', 'chapterFragmentId']) if (ms[key] && !fragIds.has(ms[key])) ms[key] = '';
    Object.keys(ms.overrides).forEach(name => {
      const ov = ms.overrides[name] && typeof ms.overrides[name] === 'object' ? ms.overrides[name] : {};
      ov.mode = ['appendix', 'chapter', 'none'].includes(ov.mode) ? ov.mode : 'inherit';
      ov.fragmentId = ov.fragmentId && fragIds.has(ov.fragmentId) ? ov.fragmentId : '';
      ov.title = String(ov.title || '');
      ms.overrides[name] = ov;
    });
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
  // P2b：显式选择的片段必须存在且可读；Module 级片段同样检查。
  const ms = sel.moduleSettings || {};
  const fragIds = [ms.appendixFragmentId, ms.chapterFragmentId].concat(Object.values(ms.overrides || {}).map(o => o && o.fragmentId));
  fragIds.filter(Boolean).forEach(id => {
    const f = fragmentById(id);
    if (!f) diagnostics.push({ code: 'FRAGMENT_MISSING', message: 'Module 片段模板不存在或已停用：' + id, blocking: true });
    else if (!f.ok) diagnostics.push({ code: 'FRAGMENT_UNREADABLE', message: 'Module 片段正文读取失败：' + f.title + ' ' + (f.error || ''), blocking: true });
  });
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
// P3-5：知识清单统计范围（/api/files/tree 的 stats；接口不可用时返回 null，不阻断）。
export function getWorkspaceTreeStats() {
  const s = S.fileTreeStats;
  if (!s) return null;
  return { treeFiles: Number(s.files) || 0, treeDirs: Number(s.dirs) || 0, excludedCount: Number(s.excludedCount) || 0,
    excludedRules: Array.isArray(s.excludedRules) ? s.excludedRules.slice() : [], limited: s.limited === true };
}
// P3-6：片段与内置默认的对照标签（选择层与查看器共用）。
export function fragmentBuiltinStateLabel(state) {
  return state === 'modified' ? '与内置不同（本地修改）' : (state === 'same' ? '与内置一致' : (state === 'builtin' ? '内置默认' : ''));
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
  renderModuleSettings();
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
  // L 阶段：底栏“Deck：<主指令状态>，N 条规则”，点击可跳到 Deck 子页签。
  const summary = document.getElementById('statDeckSummary');
  if (summary) {
    const primaryTitle = p ? ((p.ref && (p.ref.title || p.ref.file)) || '已选') : '';
    summary.textContent = p ? ('主指令 ✓ ' + primaryTitle) : '未选主指令';
    summary.classList.toggle('deck-error', !p);
  }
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
  $('deckModuleDefaultMode').addEventListener('change', e => { S.deckSelection.moduleSettings.defaultMode = e.target.value; reload(); });
  $('deckAppendixFragment').addEventListener('change', e => { S.deckSelection.moduleSettings.appendixFragmentId = e.target.value; reload(); });
  $('deckChapterFragment').addEventListener('change', e => { S.deckSelection.moduleSettings.chapterFragmentId = e.target.value; reload(); });
  $('deckAppendixFragView').addEventListener('click', () => showFragmentViewer($('deckAppendixFragment').value));
  $('deckChapterFragView').addEventListener('click', () => showFragmentViewer($('deckChapterFragment').value));
  $('deckModuleRefresh').addEventListener('click', () => { renderDeckScope(); renderModuleSettings(); showToast('已按当前选中范围刷新 Module 列表', 3000); });
  $('deckFragViewerClose').addEventListener('click', () => { $('deckFragViewerOverlay').style.display = 'none'; });
  $('deckFragViewerOverlay').addEventListener('click', e => { if (e.target.id === 'deckFragViewerOverlay') e.target.style.display = 'none'; });
  document.addEventListener('keydown', e => { const o = $('deckFragViewerOverlay'); if (e.key === 'Escape' && o && o.style.display !== 'none') o.style.display = 'none'; });
  $('deckAddRulesFromPrompt').addEventListener('click', addRulesFromPrompt);
}

// ---------- P2b：Module 追加页（选择层） ----------
export function getDeckFragments(kind) {
  return (S.deckFragments || []).filter(f => !kind || f.kind === kind);
}
function fragmentById(id) { return (S.deckFragments || []).find(f => f.id === id) || null; }
function builtinFragment(kind) {
  const b = D().DEFAULT_FRAGMENTS.find(f => f.kind === kind);
  return { id: b.id, title: b.title, version: b.version, file: b.file, kind: b.kind, content: b.content, ok: true, builtin: true };
}
export function showFragmentViewer(fragmentId) {
  if (!D()) return;
  const Dd = D();
  const f = fragmentById(fragmentId) || (fragmentId ? null : builtinFragment('moduleAppendix'));
  const ov = $('deckFragViewerOverlay'); if (!ov) return;
  if (!f) { showToast('该片段模板在 Library 中不存在或已停用', 4000); return; }
  $('deckFragViewerTitle').textContent = '片段模板：' + f.title;
  const v = Dd.versionText(f.version);
  $('deckFragViewerMeta').textContent = 'ID：' + f.id + (v ? '　版本：' + v : '') + '　类型：' + fragmentKindLabel(f.kind) +
    '　文件：' + (f.file ? (f.file.startsWith('.') ? f.file : './' + f.file) : '—') + (f.ok ? '' : '　（读取失败：' + (f.error || '') + '）') +
    (f.ok && fragmentBuiltinStateLabel(Dd.fragmentBuiltinState(f)) ? '　内置对照：' + fragmentBuiltinStateLabel(Dd.fragmentBuiltinState(f)) : '');
  $('deckFragViewerSource').textContent = f.ok ? f.content : '';
  $('deckFragViewerVars').textContent = '可用变量：' + Dd.fragmentVariableHelp().join('；') + '　在 Library → 片段模板 编辑元数据/查看原文。';
  ov.style.display = 'flex';
}
function fragSelectOptions(select, kind, currentId, includeBuiltin) {
  select.innerHTML = '';
  if (includeBuiltin) {
    const b = D().DEFAULT_FRAGMENTS.find(f => f.kind === kind);
    const o = document.createElement('option'); o.value = ''; o.textContent = '内置默认：' + b.title; select.appendChild(o);
  }
  (S.deckFragments || []).forEach(f => {
    const o = document.createElement('option'); o.value = f.id;
    o.textContent = f.title + '（' + f.id + '，' + fragmentKindLabel(f.kind) + '）' + (f.ok ? (f.builtinState === 'modified' ? '［本地修改］' : '') : '［读取失败］');
    o.disabled = !f.ok;
    select.appendChild(o);
  });
  select.value = currentId && fragmentById(currentId) ? currentId : '';
}
// 选择层 → 计算/渲染层：解析片段对象（未选时交给 deck-framework 用内置默认）。
export function buildModuleSettingsForDeck() {
  const ms = S.deckSelection.moduleSettings || emptyModuleSettings();
  const ref = id => { const f = fragmentById(id); return f && f.ok ? { id: f.id, title: f.title, version: f.version, file: f.file, kind: f.kind, content: f.content } : null; };
  const overrides = {};
  Object.keys(ms.overrides || {}).forEach(name => {
    const ov = ms.overrides[name] || {};
    overrides[name] = { mode: ov.mode || 'inherit', fragment: ref(ov.fragmentId), title: ov.title || '' };
  });
  return { defaultMode: ms.defaultMode, appendixFragment: ref(ms.appendixFragmentId), chapterFragment: ref(ms.chapterFragmentId),
    order: (ms.order || []).slice(), overrides };
}
function moduleNamesInScope() {
  if (!D() || !S.currentTree || !S.selectedNodeIds || !S.selectedNodeIds.length) return [];
  const snap = D().collectTreeSnapshot(S.currentTree, S.selectedNodeIds);
  return snap.error ? [] : D().buildModuleData(snap, Date.now());
}
export function renderModuleSettings() {
  if (!D() || !$('deckModuleDefaultMode')) return;
  const ms = S.deckSelection.moduleSettings || (S.deckSelection.moduleSettings = emptyModuleSettings());
  $('deckModuleDefaultMode').value = ms.defaultMode;
  fragSelectOptions($('deckAppendixFragment'), 'moduleAppendix', ms.appendixFragmentId, true);
  fragSelectOptions($('deckChapterFragment'), 'moduleChapter', ms.chapterFragmentId, true);
  const modules = moduleNamesInScope();
  const names = modules.map(m => m.name);
  ms.order = (ms.order || []).filter(n => names.includes(n));
  names.forEach(n => { if (!ms.order.includes(n)) ms.order.push(n); });
  Object.keys(ms.overrides).forEach(n => { if (!names.includes(n)) delete ms.overrides[n]; });
  $('deckModuleCount').textContent = modules.length;
  $('deckModuleScopeInfo').textContent = names.length ? ('当前范围发现 ' + names.length + ' 个 Module（按导图顺序；可用 ↑↓ 调整追加页顺序）') : '当前范围没有填写 Module（meta.module）的节点；Module 追加页为空。';
  const table = $('deckModuleTable'), body = $('deckModuleTableBody'), details = $('deckModuleDetails');
  body.innerHTML = ''; details.innerHTML = '';
  table.hidden = !names.length;
  const pages = names.length ? D().buildModulePages(D().collectTreeSnapshot(S.currentTree, S.selectedNodeIds), buildModuleSettingsForDeck(), Date.now()).pages : [];
  const pageByName = new Map(pages.map(p => [p.module, p]));
  const ordered = ms.order.map(n => modules.find(m => m.name === n));
  ordered.forEach((m, i) => {
    const ov = ms.overrides[m.name] || (ms.overrides[m.name] = { mode: 'inherit', fragmentId: '', title: '' });
    const tr = document.createElement('tr');
    const tdName = document.createElement('td'); tdName.className = 'deck-module-name'; tdName.textContent = m.name; tdName.title = m.name;
    const tdCount = document.createElement('td'); tdCount.textContent = m.nodes.length;
    const tdMode = document.createElement('td');
    const modeSel = document.createElement('select'); modeSel.setAttribute('aria-label', m.name + ' 方式');
    [['inherit', '继承默认'], ...MODULE_MODES.map(x => [x.value, x.label])].forEach(([v, l]) => { const o = document.createElement('option'); o.value = v; o.textContent = l; modeSel.appendChild(o); });
    modeSel.value = ov.mode || 'inherit';
    modeSel.onchange = () => { ov.mode = modeSel.value; reload(); };
    tdMode.appendChild(modeSel);
    const tdFrag = document.createElement('td');
    const fragSel = document.createElement('select'); fragSel.setAttribute('aria-label', m.name + ' 片段');
    const o0 = document.createElement('option'); o0.value = ''; o0.textContent = '跟随方式（全局默认）'; fragSel.appendChild(o0);
    (S.deckFragments || []).forEach(f => { const o = document.createElement('option'); o.value = f.id; o.textContent = f.title + '（' + fragmentKindLabel(f.kind) + '）' + (f.ok ? '' : '［读取失败］'); o.disabled = !f.ok; fragSel.appendChild(o); });
    fragSel.value = ov.fragmentId || '';
    fragSel.onchange = () => { ov.fragmentId = fragSel.value; reload(); };
    tdFrag.appendChild(fragSel);
    const tdTitle = document.createElement('td');
    const titleInput = document.createElement('input'); titleInput.type = 'text'; titleInput.placeholder = '（无）'; titleInput.value = ov.title || ''; titleInput.setAttribute('aria-label', m.name + ' 自定义标题');
    titleInput.onchange = () => { ov.title = titleInput.value.trim(); reload(); };
    tdTitle.appendChild(titleInput);
    const tdOrder = document.createElement('td'); tdOrder.className = 'opt-template-actions';
    const up = document.createElement('button'); up.type = 'button'; up.textContent = '↑'; up.title = '上移'; up.disabled = i === 0;
    up.onclick = () => { const a = ms.order; const k = a.indexOf(m.name); if (k > 0) { [a[k - 1], a[k]] = [a[k], a[k - 1]]; reload(); } };
    const down = document.createElement('button'); down.type = 'button'; down.textContent = '↓'; down.title = '下移'; down.disabled = i === ordered.length - 1;
    down.onclick = () => { const a = ms.order; const k = a.indexOf(m.name); if (k >= 0 && k < a.length - 1) { [a[k + 1], a[k]] = [a[k], a[k + 1]]; reload(); } };
    tdOrder.append(up, down);
    tr.append(tdName, tdCount, tdMode, tdFrag, tdTitle, tdOrder);
    body.appendChild(tr);
    const page = pageByName.get(m.name);
    const data = document.createElement('div'); data.className = 'deck-module-data';
    data.textContent = '数据（只读）：节点 ' + m.nodes.length + '｜N' + m.status.N + ' O' + m.status.O + ' D' + m.status.D + ' U' + m.status.U + ' C' + (m.status.C || 0) +
      '｜主线 ' + m.mainlineCount + '｜超期 ' + m.overdueCount + '｜未知工期 ' + m.unknownEstDays + '｜' +
      (page ? (page.mode === 'chapter' ? '专题章' : '附录') + ' · ' + page.template.title + (page.template.builtin ? '（内置默认）' : '') : '本次不输出');
    details.appendChild(data);
    if (page) {
      const det = document.createElement('details'); det.className = 'deck-module-render-box';
      const sum = document.createElement('summary'); sum.textContent = '查看渲染结果（与交付 md 一致）';
      const pre = document.createElement('pre'); pre.className = 'deck-module-render'; pre.textContent = page.md;
      det.append(sum, pre); details.appendChild(det);
    }
  });
}
