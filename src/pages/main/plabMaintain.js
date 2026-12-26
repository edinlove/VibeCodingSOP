// 2026-12-26 plab 二期：plab 浮层页头两个维护工具面板。
// - 生成合集目录（#plabCollectionBtn）：三列 = 文件夹树 / 将生成的 合集目录.md 预览 / 已选列表（将新建·将覆盖·已存在·跳过·无讲义）。
//   只写第一层（不递归，qflab make_collection.py 规则）；一次最多 50 个文件夹；覆盖默认关，勾选“覆盖已有”后写前二次确认，写前备份到 <数据目录>/vcsop/backups/plab/collections/。
// - 重复检查（#plabAuditBtn）：列出含“目录列表”指令页面里与生成内容重复的手写行，HistoryLog 式分页；右列行级 Markdown 预览、重复行高亮；
//   删除前整份备份到 <数据目录>/vcsop/backups/plab/audit/，服务端按最新扫描复核。
// 后端：hosts/plab/{collection,audit}.js，接口 GET /api/plab/tree、POST /api/plab/{collection,audit}（写接口带 x-vcsop-plab: 1）。
import { showConfirm } from '../../core/ui/confirm.js';
import { showToastMsg } from '../../core/ui/toast.js';

const WRITE_HEADER = 'x-vcsop-plab';
const FRAME = 'plabIframe';
const MAX_FOLDERS = 50;
const AU_ROW_H = 42;     // 与 .plab-audit-row 两行（12px×2 + 间距）一致，用于计算每页条数
const AU_FILE_H = 24;
const AU_PAD = 10;

function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function inlineMd(text) {
  try { if (typeof window.marked !== 'undefined' && window.marked.parseInline) return window.marked.parseInline(text); } catch (_) { /* ignore */ }
  return esc(text);
}
function reloadPlabFrame() {
  const f = $(FRAME);
  if (f && f.getAttribute('src')) { try { f.contentWindow.location.reload(); } catch (_) { /* 忽略 */ } }
}
async function api(method, url, body) {
  const opt = { method, headers: {}, cache: 'no-store' };
  if (method === 'POST') {
    opt.headers['Content-Type'] = 'application/json';
    opt.headers[WRITE_HEADER] = '1';
    opt.body = JSON.stringify(body || {});
  }
  const r = await fetch(url, opt);
  let data = null;
  try { data = await r.json(); } catch (_) { data = null; }
  if (!r.ok || !data || data.ok === false) {
    const msg = data && (data.message || data.error) || ('HTTP ' + r.status);
    throw new Error(String(msg));
  }
  return data;
}
function setMsg(id, text, kind) {
  const el = $(id);
  if (!el) return;
  el.textContent = text || '';
  el.className = 'plab-maint-msg' + (kind ? ' is-' + kind : '');
  el.title = text || '';
}
function setPressed(id, on) { const b = $(id); if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false'); }

let which = null; // null | 'collection' | 'audit'
export function isPlabMaintOpen() { return which !== null; }
export function closePlabMaint() {
  const p = $(which === 'collection' ? 'plabCollectionPanel' : 'plabAuditPanel');
  if (p) p.style.display = 'none';
  setPressed('plabCollectionBtn', false);
  setPressed('plabAuditBtn', false);
  which = null;
}
function showPanel(id) {
  for (const pid of ['plabCollectionPanel', 'plabAuditPanel']) { const el = $(pid); if (el) el.style.display = pid === id ? 'flex' : 'none'; }
  setPressed('plabCollectionBtn', id === 'plabCollectionPanel');
  setPressed('plabAuditBtn', id === 'plabAuditPanel');
}

// =============== 生成合集目录 ===============
const col = { loaded: false, root: null, nodes: new Map(), expanded: new Set(), selected: new Set(), plan: new Map(), current: '', force: false, busy: false, seq: 0 };

export function openPlabCollection() {
  if (which === 'collection') { closePlabMaint(); return; }
  which = 'collection';
  showPanel('plabCollectionPanel');
  $('plabColForce').checked = col.force;
  if (!col.loaded) loadTree(''); else updateColStatus();
}
function indexTree(node, map) {
  map.set(node.rel, node);
  for (const c of node.children || []) indexTree(c, map);
  return map;
}
async function loadTree(rel) {
  const tree = $('plabColTree');
  if (tree) tree.innerHTML = '<div class="plab-placeholder">加载中...</div>';
  try {
    const d = await api('GET', '/api/plab/tree?depth=3' + (rel ? '&path=' + encodeURIComponent(rel) : ''));
    col.loaded = true;
    if (!rel) {
      // 默认展开两层（第一层与第二层文件夹展开，可见第三层文件夹）
      col.root = d.node; col.nodes = indexTree(d.node, new Map());
      const exp = new Set();
      for (const c of d.node.children || []) { exp.add(c.rel); for (const g of c.children || []) exp.add(g.rel); }
      col.expanded = exp;
    }
    else {
      const old = col.nodes.get(rel);
      if (old) old.children = d.node.children;
      indexTree(d.node, col.nodes);
    }
    const vp = $('plabColVaultPath');
    if (vp) { vp.textContent = 'vault：' + (d.vault || ''); vp.title = d.vault || ''; }
    renderTree();
    refreshPlan();
  } catch (err) {
    if (tree) tree.innerHTML = '<div class="plab-placeholder">' + esc(err.message) + '</div>';
    setMsg('plabColStatus', '读取文件夹失败：' + err.message, 'error');
  }
}
async function toggleExpand(rel) {
  const node = col.nodes.get(rel);
  if (!node) return;
  if (col.expanded.has(rel)) col.expanded.delete(rel);
  else {
    col.expanded.add(rel);
    if (node.children === null && node.children !== undefined) await loadTree(rel);
  }
  renderTree();
}
function renderTree() {
  const tree = $('plabColTree');
  if (!tree || !col.root) return;
  const out = [];
  let n = 0;
  const walk = (node, depth) => {
    for (const c of node.children || []) {
      n++;
      const hasKids = !c.children || c.children.length > 0;
      const open = col.expanded.has(c.rel);
      const sel = col.selected.has(c.rel);
      out.push(`<div class="plab-tree-row${sel ? ' selected' : ''}${col.current === c.rel ? ' current' : ''}" data-rel="${esc(c.rel)}" style="padding-left:${8 + depth * 14}px" title="${esc(c.rel)}">`
        + `<span class="plab-tree-twist${hasKids ? '' : ' leaf'}" data-twist="${esc(c.rel)}">${hasKids ? (open ? '▾' : '▸') : '·'}</span>`
        + `<input type="checkbox" class="plab-tree-check" data-check="${esc(c.rel)}"${sel ? ' checked' : ''} />`
        + `<span class="plab-tree-name">${esc(c.name)}</span>`
        + (c.course ? `<span class="plab-tree-badge" title="已有合集目录.md">${c.count != null ? c.count + ' 讲' : '合集'}</span>` : '')
        + '</div>');
      if (open) walk(c, depth + 1);
    }
  };
  walk(col.root, 0);
  tree.innerHTML = out.length ? out.join('') : '<div class="plab-placeholder">此文件夹下没有子文件夹</div>';
  const cnt = $('plabColTreeCount');
  if (cnt) cnt.textContent = n ? `${n} 个文件夹` : '';
}
let planTimer = null;
function refreshPlan() {
  if (planTimer) clearTimeout(planTimer);
  planTimer = setTimeout(doRefreshPlan, 120);
}
async function doRefreshPlan() {
  planTimer = null;
  const folders = Array.from(col.selected);
  if (!folders.length) { col.plan = new Map(); renderSelected(); updateColStatus(); return; }
  const seq = ++col.seq;
  try {
    const d = await api('POST', '/api/plab/collection', { folders, force: col.force, dryRun: true });
    if (seq !== col.seq) return;
    col.plan = new Map(d.items.map(it => [it.rel || it.folder, it]));
  } catch (err) {
    if (seq !== col.seq) return;
    setMsg('plabColStatus', '预检查失败：' + err.message, 'error');
    return;
  }
  renderSelected();
  updateColStatus();
}
const STATUS_TEXT = { new: '将新建', overwrite: '将覆盖', skip: '已存在·跳过', none: '无讲义', error: '路径错误' };
function writableItems() {
  return Array.from(col.selected).map(r => col.plan.get(r)).filter(it => it && (it.status === 'new' || it.status === 'overwrite'));
}
function renderSelected() {
  const box = $('plabColSelected');
  if (!box) return;
  const rels = Array.from(col.selected).sort((a, b) => a.localeCompare(b, 'zh'));
  if (!rels.length) { box.innerHTML = '<div class="plab-placeholder">在左侧勾选文件夹，点名称预览、点 ▸ 展开</div>'; return; }
  box.innerHTML = rels.map(rel => {
    const it = col.plan.get(rel);
    const st = it ? it.status : 'new';
    const tag = STATUS_TEXT[st] || st;
    const cnt = it && it.count && (st === 'new' || st === 'overwrite') ? ` ${it.count} 讲` : '';
    return `<div class="plab-sel-item" data-rel="${esc(rel)}" title="${esc(rel)}${it && it.error ? '\n' + esc(it.error) : ''}">`
      + `<span class="plab-sel-rel">${esc(rel)}</span><span class="plab-sel-tag ${esc(st)}">${esc(tag + cnt)}</span>`
      + `<button type="button" class="plab-sel-remove" data-remove="${esc(rel)}" title="移出已选">✕</button></div>`;
  }).join('');
}
function updateColStatus() {
  const wr = writableItems();
  const entries = wr.reduce((n, it) => n + (it.count || 0), 0);
  const btn = $('plabColWriteBtn');
  const cnt = $('plabColSelCount');
  if (cnt) cnt.textContent = col.selected.size ? `（${col.selected.size}）` : '（0）';
  if (col.selected.size > MAX_FOLDERS) {
    setMsg('plabColStatus', `一次最多写 ${MAX_FOLDERS} 个文件夹（当前 ${col.selected.size} 个），请移出部分已选后再写入`, 'error');
    if (btn) btn.disabled = true;
    return;
  }
  setMsg('plabColStatus', col.selected.size ? `将写入 ${wr.length} 个文件夹、${entries} 个条目` : '在左侧勾选文件夹后写入 合集目录.md（只收录第一层 .md）', wr.length ? 'ok' : '');
  if (btn) btn.disabled = col.busy || !wr.length;
}
function toggleSelect(rel, on) {
  if (on) col.selected.add(rel); else col.selected.delete(rel);
  const row = $('plabColTree').querySelector(`.plab-tree-row[data-rel="${CSS.escape(rel)}"]`);
  if (row) row.classList.toggle('selected', on);
  refreshPlan();
}
async function showPreview(rel) {
  col.current = rel;
  renderTree();
  const box = $('plabColPreview');
  const fn = $('plabColPreviewFile');
  if (!box) return;
  if (!rel) { box.innerHTML = '<div class="plab-placeholder">点击左侧文件夹名，查看将生成的 合集目录.md</div>'; if (fn) fn.textContent = ''; return; }
  let it = col.plan.get(rel);
  try {
    if (!it) {
      const d = await api('POST', '/api/plab/collection', { folders: [rel], force: col.force, dryRun: true });
      it = d.items[0];
      if (col.selected.has(rel) && it) col.plan.set(rel, it);
      renderSelected();
    }
  } catch (err) { box.innerHTML = '<div class="plab-placeholder">' + esc(err.message) + '</div>'; return; }
  if (col.current !== rel) return;
  if (fn) { fn.textContent = rel + '/合集目录.md'; fn.title = rel + '/合集目录.md'; }
  if (it.status === 'none') { box.innerHTML = '<div class="plab-placeholder">此文件夹没有可收录的 .md（已排除 README.md、与文件夹同名的页面、合集目录.md、_ 与 . 开头的文件）</div>'; return; }
  if (it.status === 'error') { box.innerHTML = '<div class="plab-placeholder">' + esc(it.error || '路径错误') + '</div>'; return; }
  let html;
  try { html = window.marked ? window.marked.parse(it.content) : '<pre>' + esc(it.content) + '</pre>'; } catch (_) { html = '<pre>' + esc(it.content) + '</pre>'; }
  const note = it.status === 'skip' ? '<div class="plab-placeholder">已存在 合集目录.md：不覆盖（勾选“覆盖已有”才会重写，重写前备份原文件）</div>' : (it.status === 'overwrite' ? '<div class="plab-placeholder">已存在 合集目录.md：将覆盖（写前二次确认并备份）</div>' : '');
  box.innerHTML = note + '<div class="hl-md-content">' + html + '</div>';
}
async function doWrite() {
  const wr = writableItems();
  if (!wr.length || col.busy) return;
  col.busy = true;
  updateColStatus();
  setMsg('plabColStatus', '正在写入…');
  try {
    const d = await api('POST', '/api/plab/collection', { folders: Array.from(col.selected), force: col.force });
    const skipped = d.items.filter(it => it.status === 'skip').length;
    const none = d.items.filter(it => it.status === 'none').length;
    const extra = [skipped ? `跳过 ${skipped} 个已存在` : '', none ? `${none} 个无讲义` : '', d.backupDir ? `备份：${d.backupDir}` : ''].filter(Boolean).join('；');
    setMsg('plabColStatus', `已写入 ${d.written} 个文件夹、${d.entries} 个条目${extra ? '；' + extra : ''}`, 'ok');
    showToastMsg(`已生成 ${d.written} 个合集目录.md（${d.entries} 个条目）`);
    reloadPlabFrame();
    await loadTree('');
  } catch (err) {
    setMsg('plabColStatus', '写入失败：' + err.message, 'error');
    showToastMsg('生成合集目录失败：' + err.message, 4000);
  }
  col.busy = false;
  updateColStatus();
}

// =============== 重复检查 ===============
const au = { files: [], items: [], page: 1, pageSize: 0, pages: [], selected: new Set(), current: null, busy: false, seq: 0, previewSeq: 0 };

export function openPlabAudit() {
  if (which === 'audit') { closePlabMaint(); return; }
  which = 'audit';
  showPanel('plabAuditPanel');
  runAudit();
}
async function runAudit() {
  const box = $('plabAuditList');
  if (box) box.innerHTML = '<div class="plab-placeholder">扫描中…</div>';
  setMsg('plabAuditStatus', '正在扫描含“目录列表”指令的页面…');
  try {
    const d = await api('POST', '/api/plab/audit', { mode: 'report' });
    applyReport(d);
  } catch (err) {
    if (box) box.innerHTML = '<div class="plab-placeholder">' + esc(err.message) + '</div>';
    setMsg('plabAuditStatus', '扫描失败：' + err.message, 'error');
  }
}
function applyReport(d) {
  au.files = d.files || [];
  au.items = [];
  for (const f of au.files) for (const it of f.items) au.items.push({ file: f.file, line: it.line, text: it.text, links: it.links || [], key: f.file + '\u0000' + it.line });
  const alive = new Set(au.items.map(it => it.key));
  for (const k of Array.from(au.selected)) if (!alive.has(k)) au.selected.delete(k);
  au.page = 1;
  au.current = null;
  renderAuditList();
  updateAuditStatus(d.summary);
  const pv = $('plabAuditPreview'); if (pv) pv.innerHTML = '<div class="plab-placeholder">点击左侧行，查看所在页面（重复行高亮）</div>';
  const pf = $('plabAuditPreviewFile'); if (pf) { pf.textContent = ''; pf.title = ''; }
}
function updateAuditStatus(summary) {
  const s = summary || { files: au.files.length, lines: au.items.length };
  const btn = $('plabAuditStripBtn');
  if (btn) { btn.textContent = `删除所选（${au.selected.size} 行）`; btn.disabled = au.busy || !au.selected.size; }
  const cnt = $('plabAuditCount');
  if (cnt) cnt.textContent = s.lines ? `${s.files} 个页面 · ${s.lines} 行` : '';
  if (!s.lines) setMsg('plabAuditStatus', '未发现重复行：含“目录列表”指令的页面里没有与生成内容重复的手写列表', 'ok');
  else setMsg('plabAuditStatus', `含目录列表指令且存在重复手写行的页面：${s.files} 个，重复行 ${s.lines} 行`);
}
function calcAuditPages() {
  const body = $('plabAuditList');
  const h = Math.max(AU_ROW_H * 3, (body ? body.clientHeight : 300) - AU_PAD);
  const pages = [];
  let cur = [], curH = 0, lastFile = null;
  for (const it of au.items) {
    const fh = it.file !== lastFile ? AU_FILE_H : 0;
    if (cur.length && curH + fh + AU_ROW_H > h) { pages.push(cur); cur = []; curH = 0; }
    cur.push(it); curH += fh + AU_ROW_H; lastFile = it.file;
  }
  if (cur.length) pages.push(cur);
  au.pages = pages.length ? pages : [[]];
  if (au.page > au.pages.length) au.page = au.pages.length;
}
function renderAuditList() {
  calcAuditPages();
  const box = $('plabAuditList');
  if (!box) return;
  const page = au.pages[au.page - 1] || [];
  if (!au.items.length) { box.innerHTML = '<div class="plab-placeholder">没有重复行</div>'; renderAuditPager(); syncAuditAll(); return; }
  let lastFile = null;
  const out = [];
  for (const it of page) {
    if (it.file !== lastFile) { out.push(`<div class="plab-audit-file" title="${esc(it.file)}">📄 <b>${esc(it.file)}</b></div>`); lastFile = it.file; }
    const sel = au.selected.has(it.key);
    out.push(`<div class="plab-audit-row${au.current === it.key ? ' current' : ''}" data-key="${esc(it.key)}">`
      + `<input type="checkbox" class="plab-audit-check" data-key="${esc(it.key)}"${sel ? ' checked' : ''} />`
      + `<div class="plab-audit-main"><div class="plab-audit-l1"><span class="plab-audit-ln">第 ${it.line} 行</span><span class="plab-audit-text">${esc((it.text || '').trim()) || '（空行）'}</span></div>`
      + `<div class="plab-audit-links" title="${esc((it.links || []).join('  '))}">重复链接：${esc((it.links || []).join('  '))}</div></div></div>`);
  }
  box.innerHTML = out.join('');
  renderAuditPager();
  syncAuditAll();
}
function syncAuditAll() {
  const all = $('plabAuditAll');
  if (!all) return;
  const page = au.pages[au.page - 1] || [];
  all.checked = page.length > 0 && page.every(it => au.selected.has(it.key));
  all.disabled = !page.length;
}
function renderAuditPager() {
  const el = $('plabAuditPager');
  if (!el) return;
  const total = au.pages.length || 1, page = au.page;
  const dis = (on) => on ? ' disabled' : '';
  el.innerHTML = `<span class="plab-page-info">第 ${page} / ${total} 页</span><span class="plab-page-sep">｜</span>`
    + `<span class="plab-page-num${dis(page <= 1)}" data-page="${page - 1}">上一页</span><span class="plab-page-sep">｜</span>`
    + `<span class="plab-page-num${dis(page >= total)}" data-page="${page + 1}">下一页</span><span class="plab-page-sep">｜</span>`
    + `<span class="plab-page-num plab-page-edge${dis(page <= 1)}" data-page="1" title="回到首页">首页</span><span class="plab-page-sep">｜</span>`
    + `<span class="plab-page-num plab-page-edge${dis(page >= total)}" data-page="${total}" title="回到尾页">尾页</span>`;
  el.querySelectorAll('.plab-page-num').forEach(p => {
    if (p.classList.contains('disabled')) return;
    p.addEventListener('click', () => { au.page = Math.max(1, Math.min(total, Number(p.getAttribute('data-page')) || 1)); renderAuditList(); });
  });
}
async function showAuditPreview(it) {
  au.current = it.key;
  $('plabAuditList').querySelectorAll('.plab-audit-row').forEach(r => r.classList.toggle('current', r.getAttribute('data-key') === it.key));
  const pf = $('plabAuditPreviewFile');
  if (pf) { pf.textContent = it.file + '：第 ' + it.line + ' 行'; pf.title = it.file; }
  const box = $('plabAuditPreview');
  const seq = ++au.previewSeq;
  box.innerHTML = '<div class="plab-placeholder">加载中…</div>';
  let text;
  try {
    const url = '/plab/plab-vault/' + it.file.split('/').map(encodeURIComponent).join('/');
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    text = await r.text();
  } catch (err) {
    if (seq === au.previewSeq) box.innerHTML = '<div class="plab-placeholder">读取失败：' + esc(err.message) + '</div>';
    return;
  }
  if (seq !== au.previewSeq) return;
  const dup = new Set((au.files.find(f => f.file === it.file) || { items: [] }).items.map(x => x.line));
  const lines = text.split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  box.innerHTML = lines.map((ln, i) => {
    const no = i + 1;
    const cls = 'plab-audit-line' + (dup.has(no) ? ' dup' : '') + (no === it.line ? ' sel' : '');
    const html = ln.trim() ? inlineMd(ln) : '';
    return `<div class="${cls}" data-line="${no}"><span class="ln">${no}</span><span class="lt">${html}</span></div>`;
  }).join('');
  const target = box.querySelector('.plab-audit-line.sel');
  if (target) {
    const top = target.offsetTop - box.clientHeight / 2;
    box.scrollTop = Math.max(0, top);
  }
}
async function doStrip() {
  if (!au.selected.size || au.busy) return;
  const byFile = new Map();
  for (const k of au.selected) { const i = k.lastIndexOf('\u0000'); const f = k.slice(0, i), n = Number(k.slice(i + 1)); if (!byFile.has(f)) byFile.set(f, []); byFile.get(f).push(n); }
  const items = Array.from(byFile, ([file, lines]) => ({ file, lines: lines.sort((a, b) => a - b) }));
  au.busy = true;
  updateAuditStatus();
  setMsg('plabAuditStatus', '正在删除…');
  try {
    const d = await api('POST', '/api/plab/audit', { mode: 'strip', items });
    const skipped = (d.files || []).reduce((n, f) => n + (f.skipped || []).length, 0);
    applyReport(d.report || { files: [], items: [], summary: { files: 0, lines: 0 } });
    setMsg('plabAuditStatus', `已删除重复行 ${d.removed} 行${skipped ? `，${skipped} 行已不是重复行而跳过` : ''}${d.backupDir ? '；备份：' + d.backupDir : ''}`, 'ok');
    showToastMsg(`已删除重复行 ${d.removed} 行`);
    reloadPlabFrame();
  } catch (err) {
    setMsg('plabAuditStatus', '删除失败：' + err.message, 'error');
    showToastMsg('删除重复行失败：' + err.message, 4000);
  }
  au.busy = false;
  updateAuditStatus();
}

// =============== 事件绑定 ===============
function on(id, type, fn) { const el = $(id); if (el) el.addEventListener(type, fn); }
on('plabCollectionBtn', 'click', (e) => { e.preventDefault(); openPlabCollection(); });
on('plabAuditBtn', 'click', (e) => { e.preventDefault(); openPlabAudit(); });
on('plabColCloseBtn', 'click', closePlabMaint);
on('plabColCancelBtn', 'click', closePlabMaint);
on('plabColRefreshBtn', 'click', () => { col.loaded = false; loadTree(''); });
on('plabColForce', 'change', () => { col.force = !!$('plabColForce').checked; refreshPlan(); if (col.current) showPreview(col.current); });
on('plabColWriteBtn', 'click', () => {
  const wr = writableItems();
  const ow = wr.filter(it => it.status === 'overwrite').length;
  if (ow) showConfirm(`将覆盖 ${ow} 个已存在的 合集目录.md（原文件先备份到数据目录 vcsop/backups/plab/collections/），继续写入？`, doWrite);
  else doWrite();
});
const colTree = $('plabColTree');
if (colTree) {
  colTree.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    const chk = t.closest('.plab-tree-check');
    if (chk) { toggleSelect(chk.getAttribute('data-check'), chk.checked); return; }
    const tw = t.closest('.plab-tree-twist');
    if (tw) { if (!tw.classList.contains('leaf')) toggleExpand(tw.getAttribute('data-twist')); return; }
    const row = t.closest('.plab-tree-row');
    if (row) { showPreview(row.getAttribute('data-rel')); }
  });
}
const colSel = $('plabColSelected');
if (colSel) {
  colSel.addEventListener('click', (e) => {
    const rm = e.target && e.target.closest && e.target.closest('.plab-sel-remove');
    if (rm) toggleSelect(rm.getAttribute('data-remove'), false);
    else { const it = e.target && e.target.closest && e.target.closest('.plab-sel-item'); if (it) showPreview(it.getAttribute('data-rel')); }
  });
}
on('plabAuditCloseBtn', 'click', closePlabMaint);
on('plabAuditCancelBtn', 'click', closePlabMaint);
on('plabAuditRescanBtn', 'click', () => { au.selected.clear(); runAudit(); });
on('plabAuditAll', 'change', () => {
  const on0 = $('plabAuditAll').checked;
  for (const it of au.pages[au.page - 1] || []) { if (on0) au.selected.add(it.key); else au.selected.delete(it.key); }
  $('plabAuditList').querySelectorAll('.plab-audit-check').forEach(c => { c.checked = on0; });
  updateAuditStatus();
});
on('plabAuditStripBtn', 'click', () => {
  const files = new Set(Array.from(au.selected).map(k => k.slice(0, k.lastIndexOf('\u0000')))).size;
  showConfirm(`删除所选 ${au.selected.size} 行（${files} 个文件）？原文件整份备份到数据目录 vcsop/backups/plab/audit/，服务端按最新扫描结果复核。`, doStrip);
});
const auList = $('plabAuditList');
if (auList) {
  auList.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    const row = t.closest('.plab-audit-row');
    if (!row) return;
    const key = row.getAttribute('data-key');
    const it = au.items.find(x => x.key === key);
    if (!it) return;
    if (t.closest('.plab-audit-check')) {
      if (t.checked) au.selected.add(key); else au.selected.delete(key);
      updateAuditStatus();
      syncAuditAll();
      return;
    }
    showAuditPreview(it);
  });
}
let rzTimer = null;
window.addEventListener('resize', () => {
  if (which !== 'audit' || rzTimer) return;
  rzTimer = setTimeout(() => { rzTimer = null; if (which === 'audit' && au.items.length) renderAuditList(); }, 150);
});
