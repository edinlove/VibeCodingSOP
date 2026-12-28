// 2026-12-25 阶段 C（Slide）“输入脚本（c）”：布局与交互同 DeckScript 的“面向对象脚本工作目录”。
// 2026-12-27 第 7 轮 Bug 1：默认目录 = 设置 → 配置 →“Slide 输入脚本目录”（config.json slideScriptDir；
//   未配置时跟随“面向对象脚本工作目录”，即阶段 B 输出目录 vcsop/deckscript/）；页面上“设为默认”写回该配置。只选一个 md 文件作为 c。
import { S, $, esc, readJson, postJson, toast, fmtSize, joinRel, isMd, setStatus, baseName } from './state.js';
import { onScriptSelected } from './config.js';

export async function loadDirInfo() {
  try {
    S.dirInfo = await readJson('/api/config/slide-dir');
  } catch (e) {
    S.dirInfo = null;
    setStatus('读取默认输入目录失败：' + (e.message || e), true);
  }
  renderPathRow();
  updateStats();
}
function renderPathRow() {
  const p = $('slPath'), flag = $('slPathFlag');
  const info = S.dirInfo;
  const root = S.treeRoot || (info && info.root) || '';
  p.textContent = root || '（未设置）';
  p.title = root;
  let f = '', fc = '';
  if (S.dirMode === 'temp') { f = '临时目录（仅本次使用）'; fc = 'is-temp'; }
  else if (info && !info.isDefault) { f = '设置中配置'; fc = 'is-config'; }
  // 2026-12-28 第 13 批（Q18 核对）：默认 = 跟随 DeckScript“生成记录”里手动保存的 c（deckscript/history/c/）
  else { f = info && info.followsDeckScript ? '默认（跟随 DeckScript 生成记录 c）' : '默认目录'; fc = 'is-default'; }
  flag.textContent = f; flag.className = 'ds-path-flag ' + fc;
}
function norm(p) { return String(p || '').replace(/\\/g, '/'); }

// 2026-12-27：“设为默认”＝把当前目录写入 设置 → 配置 →“Slide 输入脚本目录”（/api/config/slide-dir）
export async function setAsDefault() {
  if (!S.treeRoot) return;
  const btn = $('slSetDefault');
  if (btn) btn.disabled = true;
  try {
    const r = await postJson('/api/config/slide-dir', { path: S.treeRoot });
    S.dirInfo = { configured: r.configured, root: r.root, defaultRoot: r.defaultRoot, exists: r.exists, isDefault: r.isDefault, followsDeckScript: r.followsDeckScript };
    S.dirMode = 'root';
    toast('已设为 Slide 默认目录：' + r.root);
    try { window.parent.postMessage({ type: 'SLIDE_DIR_UPDATED' }, '*'); } catch (_) { /* 忽略 */ }
    await loadTree();
  } catch (e) {
    toast('设置失败：' + (e.message || e));
  } finally {
    if (btn) btn.disabled = false;
    renderPathRow();
  }
}

export async function loadTree() {
  const box = $('slTree');
  box.innerHTML = '<div class="opt-placeholder">加载中…</div>';
  S.dirMode = 'root';
  try {
    const data = await readJson('/api/files/tree?root=slide');
    S.treeRoot = norm(data.root);
    S.treeData = Array.isArray(data.tree) ? data.tree : [];
  } catch (e) {
    S.treeData = [];
    S.treeRoot = '';
    box.innerHTML = '<div class="deck-error ds-tree-err">' + esc('工作目录不可用：' + (e.message || e)) +
      '。可在工具栏“设置 → 配置 → Slide 输入脚本目录”修改（留空 = 跟随面向对象脚本工作目录），或点上方“打开”选择其他文件夹。</div>';
  }
  dropMissingSelection();
  renderTree();
  expandTreeToLevel2();
  renderPathRow();
  updateStats();
}
export async function loadTempTree(absPath) {
  const box = $('slTree');
  box.innerHTML = '<div class="opt-placeholder">正在读取 ' + esc(absPath) + ' …</div>';
  S.dirMode = 'temp';
  clearSelection();
  try {
    const j = await browse(absPath);
    S.treeRoot = norm(j.path);
    S.treeData = toNodes(j.entries, '');
    renderTree();
    await expandTempToLevel2();
  } catch (e) {
    S.treeData = [];
    S.treeRoot = norm(absPath);
    box.innerHTML = '<div class="deck-error ds-tree-err">' + esc('无法读取目录：' + (e.message || e)) + '</div>';
  }
  renderPathRow();
  updateStats();
}
function browse(absPath) { return readJson('/api/dialog/browse?path=' + encodeURIComponent(absPath || '')); }
function toNodes(entries, relBase) {
  return (entries || []).map(x => ({
    name: x.name, type: x.dir ? 'dir' : 'file', path: joinRel(relBase, x.name), abs: x.path, size: x.size || 0,
    children: x.dir ? null : undefined
  }));
}
async function loadChildren(node) {
  if (node.children !== null) return;
  const j = await browse(node.abs);
  node.children = toNodes(j.entries, node.path);
}
function joinAbs(root, rel) { return norm(root).replace(/\/+$/, '') + '/' + rel; }

function makeRow(item, level) {
  const isDir = item.type === 'dir';
  const md = !isDir && isMd(item.name);
  const row = document.createElement('div');
  row.className = 'opt-file-tree-item' + (isDir ? ' folder' : '') + (!isDir && !md ? ' is-disabled' : '');
  row.style.paddingLeft = (level * 12) + 'px';
  row.dataset.level = String(level);
  row.dataset.path = item.path;
  row.dataset.type = item.type;
  const toggle = document.createElement('img');
  toggle.className = 'opt-file-tree-toggle';
  toggle.style.visibility = isDir ? 'visible' : 'hidden';
  toggle.src = './assets/icon-folder-unfold.png';
  toggle.alt = '展开';
  if (isDir) {
    toggle.addEventListener('click', async function (e) {
      e.stopPropagation();
      const kids = row.querySelector('.opt-file-tree-children');
      if (!kids) return;
      if (S.dirMode === 'temp' && item.children === null) {
        toggle.style.visibility = 'hidden';
        kids.innerHTML = '<div class="opt-placeholder">加载中…</div>';
        try { await loadChildren(item); } catch (err) { kids.innerHTML = '<div class="deck-error">' + esc('读取失败：' + (err.message || err)) + '</div>'; toggle.style.visibility = 'visible'; return; }
        toggle.style.visibility = 'visible';
        kids.innerHTML = '';
        renderInto(item.children, kids, level + 1);
      }
      const open = !kids.classList.contains('expanded');
      kids.classList.toggle('expanded', open);
      row.classList.toggle('expanded', open);
      toggle.src = open ? './assets/icon-folder-fold.png' : './assets/icon-folder-unfold.png';
    });
  }
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.className = 'opt-file-tree-checkbox';
  cb.disabled = !md;
  cb.checked = !!(S.selected && S.selected.path === item.path);
  cb.title = md ? '选择为面向对象内容脚本 c（只能选一个）' : 'Slide 只接受 Markdown（c.md / c.txt）';
  cb.addEventListener('change', function () {
    if (!cb.checked) { clearSelection(); onScriptSelected(); return; }
    S.selected = { type: 'file', name: item.name, path: item.path, abs: item.abs || joinAbs(S.treeRoot, item.path), size: item.size || 0 };
    S.edited = null;
    document.querySelectorAll('#slTree .opt-file-tree-checkbox').forEach(x => { if (x !== cb) x.checked = false; });
    onScriptSelected();
  });
  const icon = document.createElement('img');
  icon.className = 'opt-file-tree-icon';
  icon.src = isDir ? './assets/icon-folder.png' : './assets/icon-file.png';
  icon.alt = isDir ? '文件夹' : '文件';
  const name = document.createElement('span');
  name.className = 'opt-file-tree-name';
  name.textContent = item.name;
  name.title = joinAbs(S.treeRoot, item.path) + (isDir ? '' : '（' + fmtSize(item.size) + '）');
  row.appendChild(toggle); row.appendChild(cb); row.appendChild(icon); row.appendChild(name);
  if (!isDir && !md) {
    const tag = document.createElement('span');
    tag.className = 'ds-ref-tag';
    tag.textContent = '非 md';
    tag.title = 'Slide 输入只支持 Markdown 内容脚本 c（html/pdf 请先让大模型输出 c.md）';
    row.appendChild(tag);
  }
  return row;
}
function renderInto(items, container, level) {
  (items || []).forEach(item => {
    const row = makeRow(item, level);
    container.appendChild(row);
    if (item.type === 'dir') {
      const kids = document.createElement('div');
      kids.className = 'opt-file-tree-children';
      if (item.children && item.children.length) renderInto(item.children, kids, level + 1);
      row.appendChild(kids);
    }
  });
}
export function renderTree() {
  const box = $('slTree');
  box.innerHTML = '';
  if (!S.treeData.length) {
    box.innerHTML = '<div class="opt-placeholder">（空文件夹）把面向对象内容脚本 c.md 放进该文件夹后点刷新；也可以在上方“打开”其他文件夹</div>';
    return;
  }
  renderInto(S.treeData, box, 0);
}
async function expandTempToLevel2() {
  const roots = S.treeData.filter(x => x.type === 'dir');
  for (const d of roots) { try { await loadChildren(d); } catch (_) { d.children = []; } }
  renderTree();
  setOpen(S.treeData, 1);
}
function setOpen(items, limit, level) {
  level = level || 0;
  (items || []).forEach(item => {
    if (item.type !== 'dir') return;
    const row = treeRow(item.path);
    const kids = row && row.querySelector('.opt-file-tree-children');
    if (!kids) return;
    const open = level < limit;
    kids.classList.toggle('expanded', open);
    row.classList.toggle('expanded', open);
    const tg = row.querySelector('.opt-file-tree-toggle');
    if (tg) { tg.src = open ? './assets/icon-folder-fold.png' : './assets/icon-folder-unfold.png'; }
    if (open) setOpen(item.children, limit, level + 1);
  });
}
export function expandTreeToLevel2() {
  const box = $('slTree');
  if (!box) return 0;
  let changed = 0;
  Array.prototype.forEach.call(box.querySelectorAll('.opt-file-tree-item.folder'), row => {
    const level = parseInt(row.dataset && row.dataset.level, 10) || 0;
    const kids = row.querySelector(':scope > .opt-file-tree-children');
    if (!kids) return;
    const open = level < 2;
    if (kids.classList.contains('expanded') === open) return;
    kids.classList.toggle('expanded', open);
    row.classList.toggle('expanded', open);
    const tg = row.querySelector(':scope > .opt-file-tree-toggle');
    if (tg) tg.src = open ? './assets/icon-folder-fold.png' : './assets/icon-folder-unfold.png';
    changed++;
  });
  return changed;
}
function treeRow(path) { return Array.prototype.find.call(document.querySelectorAll('#slTree .opt-file-tree-item[data-path]'), r => r.dataset.path === path); }
function dropMissingSelection() {
  if (!S.selected) return;
  const exist = new Set();
  (function walk(items) { (items || []).forEach(it => { exist.add(it.path); if (it.children) walk(it.children); }); })(S.treeData);
  if (!exist.has(S.selected.path)) clearSelection();
}
export function clearSelection() {
  S.selected = null;
  S.edited = null;
  document.querySelectorAll('#slTree .opt-file-tree-checkbox').forEach(x => { x.checked = false; });
}
export function renderSelectedList() {
  const box = $('slSelectedList');
  const head = $('slSelectedHead');
  const items = S.selected ? [S.selected] : [];
  if (head) head.textContent = '已选脚本 c（' + items.length + '）';
  box.innerHTML = '';
  if (!items.length) { box.innerHTML = '<div class="opt-placeholder">未选择</div>'; return 0; }
  items.forEach(it => {
    const row = document.createElement('div');
    row.className = 'opt-file-tree-item selected';
    const icon = document.createElement('img');
    icon.className = 'opt-file-tree-icon';
    icon.src = './assets/icon-file.png';
    icon.alt = '文件';
    const name = document.createElement('span');
    name.className = 'opt-file-tree-name';
    name.textContent = it.path;
    name.title = '脚本 c：' + it.abs;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'ds-btn sl-remove';
    rm.textContent = '移除';
    rm.title = '取消选择';
    rm.addEventListener('click', () => { clearSelection(); onScriptSelected(); });
    row.appendChild(icon); row.appendChild(name); row.appendChild(rm);
    box.appendChild(row);
  });
  return items.length;
}
export function updateStats() {
  renderSelectedList();
  const dir = $('slStatDir');
  if (dir) {
    const r = S.treeRoot || (S.dirInfo && S.dirInfo.root) || '-';
    dir.textContent = baseName(r) || r;
    dir.parentElement.title = r;
  }
  const sc = $('slStatScript');
  if (sc) { sc.textContent = S.selected ? S.selected.name : '未选择'; sc.parentElement.title = S.selected ? S.selected.abs : ''; }
  const out = $('slStatOut');
  if (out) {
    out.textContent = S.slideDir ? baseName(S.slideDir) : '读取中…';
    out.title = S.slideDir ? ('交付物写入：' + S.slideDir) : '';
  }
}
