// B1/M2：从框架新建 todo；框架管理只读。框架资产从不修改。
import { escapeHtml } from '../../core/utils.js';
import { showToastMsg } from '../../core/ui/toast.js';
import { loadFrameworkIndex, loadFrameworkAsset, frameworkAssetUrl } from '../../core/frameworks.js';
import { hasFormatErrors, hasUnsavedChanges, hideFilePicker, loadTodoFile } from './files.js';
import { S } from './state.js';

let index = null;
let loaded = new Map();
let metaMap = new Map(); // 2026-12-24：停用/收藏状态（/api/frameworks/meta）
let pendingCreateId = '';
let createState = { framework: null, variantId: '', fileName: '', userNamed: false, names: new Set(), busy: false };

function $(id) { return document.getElementById(id); }
function close(id) { const el = $(id); if (el) el.style.display = 'none'; }
function open(id) { const el = $(id); if (el) el.style.display = 'flex'; }
function disableCreate(disabled) { const btn = $('frameworkCreateConfirm'); if (btn) btn.disabled = disabled; }
function API() { return globalThis.VCSOPFrameworkInstantiate; }
function count(f) { return f && f.countNodes ? f.countNodes(f.skeleton || {}) : { nodes: 0, chapters: 0 }; }
function copy(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(() => showToastMsg('已复制：' + text), () => fallback(text));
  return Promise.resolve(fallback(text));
}
function fallback(text) {
  const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px'; document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); showToastMsg('已复制路径'); } catch (e) { showToastMsg('复制失败，请手动复制'); }
  ta.remove();
}
async function getIndex(force) {
  if (force || !index) {
    index = await loadFrameworkIndex();
    metaMap = new Map();
    try {
      const res = await fetch('/api/frameworks/meta', { cache: 'no-store' });
      if (res.ok) metaMap = new Map(((await res.json()).frameworks || []).map(m => [m.id, m]));
    } catch (_) { /* 旧服务无此接口时按未停用处理 */ }
  }
  return index;
}
// 停用的内置框架不出现在“从框架新建 / 旧框架管理”列表中（框架页可恢复）。
function visibleFrameworks() { return index ? index.frameworks.filter(f => !(metaMap.get(f.id) || {}).disabled) : []; }
async function getAsset(entry) {
  if (!loaded.has(entry.id)) loaded.set(entry.id, await loadFrameworkAsset(entry));
  return loaded.get(entry.id);
}
async function currentNames() {
  const res = await fetch('/api/todo/files', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || '文件清单读取失败');
  return new Set((data.files || []).map(f => f.name));
}
function variantsOf(f) { return Array.isArray(f.variants) ? f.variants : []; }
function variantById(f, id) { return variantsOf(f).find(v => v.id === id) || null; }

// 2026-12-24：框架页“从框架新建” → 预选指定框架后走原有实例化流程。
export async function requestFrameworkCreate(id) {
  pendingCreateId = String(id || '');
  await beginFrameworkCreate();
}

export async function beginFrameworkCreate() {
  if (!API()) { showToastMsg('框架模块未加载，请强刷页面'); return; }
  if (hasFormatErrors()) { showToastMsg('当前文件格式有误，无法保存；请先修复或打开另一文件，再新建框架'); return; }
  if (hasUnsavedChanges()) {
    S.pendingAction = 'framework';
    S.pendingFrameworkCreate = true;
    open('saveConfirmOverlay');
    return;
  }
  await showFrameworkCreate();
}
export async function showFrameworkCreate() {
  if (!API()) { showToastMsg('框架模块未加载，请强刷页面'); return; }
  close('filePickerOverlay');
  open('frameworkCreateOverlay');
  $('frameworkCreateList').innerHTML = '<div class="fm-empty">加载框架…</div>';
  $('frameworkCreateDetail').innerHTML = '';
  // 名称输入框在选定框架后才由 selectFramework 创建，初始化不能提前访问。
  createState.framework = null;
  disableCreate(true);
  try {
    await getIndex(true);
    const list = visibleFrameworks();
    if (!list.length) throw new Error('没有可用的 mindmap 框架（可能全部已停用，可在“框架”页恢复）');
    $('frameworkCreateList').innerHTML = '';
    let chosen = null;
    list.forEach(f => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'fm-list-item'; b.textContent = f.name;
      b.addEventListener('click', () => selectFramework(f, b));
      $('frameworkCreateList').appendChild(b);
      if (!chosen && (!pendingCreateId || f.id === pendingCreateId)) chosen = b;
    });
    if (pendingCreateId && !chosen) showToastMsg('框架已停用或不存在，请选择其他框架');
    pendingCreateId = '';
    if (chosen) chosen.click(); else if ($('frameworkCreateList').firstChild) $('frameworkCreateList').firstChild.click();
    createState.names = await currentNames();
  } catch (e) { $('frameworkCreateList').innerHTML = '<div class="fm-empty">' + escapeHtml(e.message) + '</div>'; }
}
async function selectFramework(entry, button) {
  document.querySelectorAll('#frameworkCreateList .fm-list-item').forEach(b => b.classList.toggle('active', b === button));
  $('frameworkCreateDetail').innerHTML = '<div class="fm-empty">读取框架…</div>';
  disableCreate(true);
  try {
    const f = await getAsset(entry);
    const diagnostics = API().validateFrameworkAsset(f);
    const blocking = diagnostics.filter(d => d.blocking);
    if (blocking.length) throw new Error(blocking.map(d => d.message).join('；'));
    createState.framework = f; createState.variantId = ''; createState.userNamed = false;
    const c = count(f);
    $('frameworkCreateDetail').innerHTML = '<h3>' + escapeHtml(f.name) + '</h3><p class="fm-muted">' + escapeHtml(f.description || '') + '</p>' +
      '<div class="fm-meta">共 ' + c.nodes + ' 个任务节点；' + ((f.skeleton && f.skeleton.children) || []).length + ' 章；根节点会强制为 R，其余继承 R/F/P。</div>' +
      '<label>框架变体 <select id="frameworkCreateVariant"></select></label><div id="frameworkCreateSummary" class="fm-summary"></div>' +
      '<label>新文件名（.md）<input id="frameworkCreateName" type="text" autocomplete="off" /></label><div id="frameworkCreateNameHint" class="fm-hint"></div>' +
      '<details><summary>查看任务骨架与填写提示</summary><div id="frameworkCreateSkeleton" class="fm-skeleton"></div></details>' +
      '<p class="fm-muted">新建后可在画布填写任务正文。hint/example 是填写提示，可删除；不会写入框架源文件，也不会自动选中 Library 模板。</p>';
    const sel = $('frameworkCreateVariant');
    [{ id: '', name: '完整骨架' }].concat(variantsOf(f)).forEach(v => {
      const o = document.createElement('option'); o.value = v.id; o.textContent = v.name; sel.appendChild(o);
    });
    sel.addEventListener('change', () => { createState.variantId = sel.value; createState.userNamed = false; refreshCreate(); });
    $('frameworkCreateName').addEventListener('input', () => { createState.userNamed = true; refreshCreate(); });
    disableCreate(false);
    refreshCreate();
  } catch (e) { $('frameworkCreateDetail').innerHTML = '<div class="fm-empty">' + escapeHtml(e.message) + '</div>'; }
}
function refreshCreate() {
  const f = createState.framework; if (!f) return;
  const v = variantById(f, createState.variantId);
  let chosen;
  try { chosen = API().selectVariantSkeleton(f, createState.variantId); } catch (e) { $('frameworkCreateSummary').textContent = e.message; return; }
  const c = count(chosen.skeleton);
  $('frameworkCreateSummary').innerHTML = '<strong>当前节点：' + c.nodes + ' 个，' + ((chosen.skeleton.children || []).length) + ' 章</strong>' +
    (v ? '<div class="fm-muted">保留章：' + escapeHtml((chosen.skeleton.children || []).map(x => x.title).join('、')) + '</div>' : '');
  const input = $('frameworkCreateName');
  if (!createState.userNamed) {
    const n = API().buildFrameworkFileName(f, v, '', createState.names);
    createState.fileName = n.fileName.replace(/\.md$/i, ''); input.value = createState.fileName;
  } else createState.fileName = input.value.replace(/\.md$/i, '');
  const named = API().buildFrameworkFileName(f, v, createState.fileName, createState.names);
  $('frameworkCreateNameHint').textContent = named.error || '将创建 todos/' + named.fileName + '（同名不覆盖、不自动加序号）';
  $('frameworkCreateNameHint').classList.toggle('fm-error', !!named.error);
  disableCreate(createState.busy || !!named.error);
  const box = $('frameworkCreateSkeleton'); box.innerHTML = '';
  const ul = document.createElement('ul');
  function add(n, depth) {
    const li = document.createElement('li'); li.textContent = '[' + (n.type || 'F') + '] ' + n.title + (n.required === false ? '（可选）' : '');
    if (n.hint) { const p = document.createElement('div'); p.className = 'fm-hint'; p.textContent = n.hint; li.appendChild(p); }
    if (n.example) { const p = document.createElement('div'); p.className = 'fm-example'; p.textContent = n.example; li.appendChild(p); }
    (n.children || []).forEach(cn => add(cn, depth + 1));
    ul.appendChild(li);
  }
  add(chosen.skeleton, 0); box.appendChild(ul);
}
async function confirmCreate() {
  if (createState.busy) return;
  createState.busy = true; disableCreate(true);
  try {
    const f = createState.framework;
    const result = API().instantiateFramework(f, createState.variantId, { fileName: createState.fileName, existingNames: createState.names });
    if (!result.document) throw new Error(result.diagnostics.map(d => d.message).join('；'));
    if (result.conflict || result.diagnostics.some(d => d.blocking)) {
      if (result.conflict) createState.names = await currentNames();
      const diag = result.diagnostics.find(d => d.blocking);
      throw new Error(diag ? diag.message : '同名文件已存在，请改名');
    }
    const res = await fetch('/api/todo/save', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: result.fileName, content: result.serialized, createOnly: true }) });
    const data = await res.json();
    if (res.status === 409) {
      createState.names = await currentNames();
      showToastMsg('同名文件已存在，请改名；不会覆盖或自动加序号');
      refreshCreate(); return;
    }
    if (!res.ok || data.error) throw new Error(data.error || 'HTTP ' + res.status);
    close('frameworkCreateOverlay'); hideFilePicker();
    showToastMsg('已从框架创建 ' + result.fileName);
    loadTodoFile(result.fileName);
  } catch (e) { showToastMsg('创建失败：' + e.message); }
  finally { createState.busy = false; if ($('frameworkCreateConfirm')) refreshCreate(); }
}

// M2 只读：只显示框架骨架、变体、质量检查和源文件路径。
let manageId = '';
function skeletonHtml(n) {
  const div = document.createElement('div'); div.className = 'fm-node'; div.style.marginLeft = '12px';
  const head = document.createElement('div'); head.className = 'fm-node-title'; head.textContent = '[' + (n.type || 'F') + '] ' + n.title; div.appendChild(head);
  if (n.hint) { const p = document.createElement('div'); p.className = 'fm-hint'; p.textContent = n.hint; div.appendChild(p); }
  if (n.example) { const p = document.createElement('div'); p.className = 'fm-example'; p.textContent = n.example; div.appendChild(p); }
  (n.children || []).forEach(c => div.appendChild(skeletonHtml(c))); return div;
}
async function showManageDetail(id) {
  manageId = id; const box = $('frameworkManageDetail');
  box.innerHTML = '<div class="fm-empty">读取中…</div>';
  try {
    const entry = (index || await getIndex()).frameworks.find(f => f.id === id);
    const f = await getAsset(entry); const diagnostics = API().validateFrameworkAsset(f); const c = count(f);
    box.innerHTML = '<h3>' + escapeHtml(f.name) + '</h3><p class="fm-muted">' + escapeHtml(f.description || '') + '</p>' +
      '<div class="fm-meta">' + c.nodes + ' 节点 / ' + ((f.skeleton && f.skeleton.children) || []).length + ' 章</div>' +
      '<div class="fm-actions"><button type="button" id="fmCopyPath">复制源路径</button><button type="button" id="fmOpenSource">打开 framework.json</button><button type="button" id="fmOpenOutline">打开 outline.md</button></div>' +
      '<div class="fm-source">vcsop/frameworks/' + escapeHtml(id) + '/framework.json</div>' +
      '<h4>变体</h4><div id="fmVariants" class="fm-variants"></div><h4>质量检查</h4><div id="fmQuality" class="fm-checks"></div><h4>任务骨架</h4><div id="fmSkeleton"></div>';
    const vs = $('fmVariants');
    if (!variantsOf(f).length) vs.textContent = '只有完整骨架';
    variantsOf(f).forEach(v => { const b = document.createElement('button'); b.type = 'button'; b.className = 'fm-chip'; b.textContent = v.name; b.title = (v.include || []).join(', ');
      b.addEventListener('click', () => {
        const chosen = API().selectVariantSkeleton(f, v.id); const c2 = count(chosen.skeleton);
        $('fmSkeleton').innerHTML = '<div class="fm-meta">' + escapeHtml(v.name) + '：' + c2.nodes + ' 节点</div>';
        $('fmSkeleton').appendChild(skeletonHtml(chosen.skeleton));
      }); vs.appendChild(b); });
    const q = $('fmQuality'); (f.qualityChecks || []).forEach(qc => { const li = document.createElement('div'); li.className = 'fm-check'; li.textContent = '☐ ' + (typeof qc === 'string' ? qc : (qc.title || qc.check || JSON.stringify(qc))); q.appendChild(li); });
    if (!q.childNodes.length) q.textContent = '未定义质量检查';
    if (diagnostics.length) { const d = document.createElement('div'); d.className = 'fm-hint'; d.textContent = diagnostics.map(x => x.message).join('；'); box.appendChild(d); }
    $('fmSkeleton').appendChild(skeletonHtml(f.skeleton));
    $('fmCopyPath').onclick = () => copy('vcsop/frameworks/' + id + '/framework.json');
    $('fmOpenSource').onclick = () => window.open(frameworkAssetUrl(entry), '_blank', 'noopener');
    $('fmOpenOutline').onclick = () => window.open(frameworkAssetUrl({ path: 'frameworks/' + id + '/outline.md' }), '_blank', 'noopener');
  } catch (e) { box.innerHTML = '<div class="fm-empty">' + escapeHtml(e.message) + '</div>'; }
}
export async function showFrameworkManager() {
  if (!API()) { showToastMsg('框架模块未加载，请强刷页面'); return; }
  close('filePickerOverlay'); open('frameworkManageOverlay');
  $('frameworkManageList').innerHTML = '<div class="fm-empty">加载中…</div>';
  $('frameworkManageDetail').innerHTML = '<div class="fm-empty">请选择左侧框架。只读预览，源文件可用外部编辑器修改。</div>';
  try {
    await getIndex(true); loaded.clear();
    $('frameworkManageList').innerHTML = '';
    visibleFrameworks().forEach((f, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'fm-list-item'; b.textContent = f.name;
      b.addEventListener('click', () => { document.querySelectorAll('#frameworkManageList .fm-list-item').forEach(x => x.classList.toggle('active', x === b)); showManageDetail(f.id); });
      $('frameworkManageList').appendChild(b); if (i === 0) b.click();
    });
  } catch (e) { $('frameworkManageList').innerHTML = '<div class="fm-empty">' + escapeHtml(e.message) + '</div>'; }
}

$('frameworkNewBtn') && $('frameworkNewBtn').addEventListener('click', beginFrameworkCreate);
$('frameworkManageBtn') && $('frameworkManageBtn').addEventListener('click', showFrameworkManager);
$('frameworkCreateConfirm') && $('frameworkCreateConfirm').addEventListener('click', confirmCreate);
$('frameworkCreateClose') && $('frameworkCreateClose').addEventListener('click', () => close('frameworkCreateOverlay'));
$('frameworkCreateCancel') && $('frameworkCreateCancel').addEventListener('click', () => close('frameworkCreateOverlay'));
$('frameworkManageClose') && $('frameworkManageClose').addEventListener('click', () => close('frameworkManageOverlay'));
$('frameworkManageRefresh') && $('frameworkManageRefresh').addEventListener('click', showFrameworkManager);
$('frameworkCreateOverlay') && $('frameworkCreateOverlay').addEventListener('click', e => { if (e.target === $('frameworkCreateOverlay')) close('frameworkCreateOverlay'); });
$('frameworkManageOverlay') && $('frameworkManageOverlay').addEventListener('click', e => { if (e.target === $('frameworkManageOverlay')) close('frameworkManageOverlay'); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if ($('frameworkCreateOverlay') && $('frameworkCreateOverlay').style.display !== 'none') { e.stopPropagation(); close('frameworkCreateOverlay'); }
  else if ($('frameworkManageOverlay') && $('frameworkManageOverlay').style.display !== 'none') { e.stopPropagation(); close('frameworkManageOverlay'); }
});
