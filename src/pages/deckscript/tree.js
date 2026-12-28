// 2026-12-25 DeckScript“面向对象脚本工作目录”：布局与交互参考 Optimization“工作目录（可读写）配置”。
// 两种模式：
//   root —— 设置 → 配置 →“面向对象脚本工作目录”（GET /api/files/tree?root=deckScript，一次性返回整棵树）；
//   temp —— 页内“打开”选择的目录（只用于本次页面，不写配置；通过 /api/dialog/browse 逐级懒加载）。
// 勾选：文件 = 全量内容脚本 a 的候选（在“场景配置 → 源文件”里决定哪些进入 b）；文件夹 = 附件（b 中只提示路径）。
// 与 Optimization 不同：勾选文件夹不级联勾选子文件（文件夹是附件，不是源）。
import { S, $, esc, toast, readJson, postJson, fmtSize, joinRel, extOf, baseName, setStatus, EMBED_EXTS } from './state.js';
import { onSelectionChanged } from './editor.js';

export async function loadDirInfo() {
  try {
    S.dirInfo = await readJson('/api/config/deckscript-dir');
  } catch (e) {
    S.dirInfo = null;
    setStatus('读取面向对象脚本工作目录失败：' + (e.message || e), true);
  }
  renderPathRow();
  updateStats();
}
function renderPathRow() {
  const p = $('dsPath'), flag = $('dsPathFlag'), note = $('dsWorkdirNote');
  const info = S.dirInfo;
  const root = S.treeRoot || (info && info.root) || '';
  p.textContent = root || '（未设置）';
  p.title = root;
  let f = '', fc = '';
  if (S.dirMode === 'temp') { f = '临时目录（仅本次使用）'; fc = 'is-temp'; }
  else if (info && !info.isDefault) { f = '设置中配置'; fc = 'is-config'; }
  else { f = '默认目录'; fc = 'is-default'; }
  flag.textContent = f; flag.className = 'ds-path-flag ' + fc;
  const btn = $('dsSetDefault');
  if (btn) {
    const same = S.dirMode !== 'temp' || !root || (info && norm(root) === norm(info.root));
    btn.disabled = !!same;
    btn.title = same ? '当前目录已是设置中的“面向对象脚本工作目录”' : '把当前目录写入 设置 → 配置 → 面向对象脚本工作目录（三端共用同一配置）';
  }
  if (note) {
    note.textContent = S.dirMode === 'temp'
      ? '临时目录：只对本次打开有效，不修改设置；长期使用请点“设为默认”'
      : '选择你交给大模型后得到的全量内容脚本 a（md / txt / html 内嵌正文；pdf 等按附件引用）';
  }
}
function norm(p) { return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase(); }

// ---------- 默认目录（服务端整棵树） ----------
export async function loadTree() {
  const box = $('dsTree');
  box.innerHTML = '<div class="opt-placeholder">加载中…</div>';
  S.dirMode = 'root';
  try {
    const data = await readJson('/api/files/tree?root=deckScript');
    S.treeRoot = norm2(data.root);
    S.treeData = Array.isArray(data.tree) ? data.tree : [];
    S.treeStats = data.stats || null;
    dropMissingSelection();
    renderTree();
    expandTreeToLevel2();
  } catch (e) {
    S.treeData = [];
    S.treeRoot = '';
    box.innerHTML = '<div class="deck-error ds-tree-err">' + esc('工作目录不可用：' + (e.message || e)) +
      '。可在工具栏“设置 → 配置 → 面向对象脚本工作目录”修改，或点上方“打开”选择其他文件夹。</div>';
  }
  renderPathRow();
  updateStats();
  onSelectionChanged();
}
function norm2(p) { return String(p || '').replace(/\\/g, '/'); }

// ---------- 临时目录（/api/dialog/browse 懒加载） ----------
export async function loadTempTree(absPath) {
  const box = $('dsTree');
  box.innerHTML = '<div class="opt-placeholder">正在读取 ' + esc(absPath) + ' …</div>';
  S.dirMode = 'temp';
  S.selected.clear();
  try {
    const j = await browse(absPath);
    S.treeRoot = norm2(j.path);
    S.treeData = toNodes(j.entries, '');
    // 与默认目录一致：首次加载后展开到第二层（根 + 一级文件夹）
    renderTree();
    await expandTempToLevel2();
  } catch (e) {
    S.treeData = [];
    S.treeRoot = norm2(absPath);
    box.innerHTML = '<div class="deck-error ds-tree-err">' + esc('无法读取目录：' + (e.message || e)) + '</div>';
  }
  renderPathRow();
  updateStats();
  onSelectionChanged();
}
function browse(absPath) { return readJson('/api/dialog/browse?path=' + encodeURIComponent(absPath || '')); }
function toNodes(entries, relBase) {
  return (entries || []).map(x => ({
    name: x.name, type: x.dir ? 'dir' : 'file', path: joinRel(relBase, x.name), abs: x.path, size: x.size || 0,
    children: x.dir ? null : undefined // null = 目录尚未加载
  }));
}
async function loadChildren(node) {
  if (node.children !== null) return;
  const j = await browse(node.abs);
  node.children = toNodes(j.entries, node.path);
}

// ---------- 渲染 ----------
function makeRow(item, level) {
  const isDir = item.type === 'dir';
  const row = document.createElement('div');
  row.className = 'opt-file-tree-item' + (isDir ? ' folder' : '');
  row.style.paddingLeft = (level * 12) + 'px';
  row.dataset.level = String(level);
  row.dataset.path = item.path;
  row.dataset.type = item.type;
  row.dataset.name = item.name;
  const toggle = document.createElement('img');
  toggle.className = 'opt-file-tree-toggle';
  toggle.style.visibility = isDir ? 'visible' : 'hidden';
  toggle.src = './assets/icon-folder-unfold.png';
  toggle.alt = '展开';
  if (isDir) {
    toggle.addEventListener('click', async function(e) {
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
      toggle.alt = open ? '折叠' : '展开';
    });
  }
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.className = 'opt-file-tree-checkbox';
  cb.checked = S.selected.has(item.path);
  cb.title = isDir ? '把该文件夹作为附件列入 b（不级联选择里面的文件）' : '勾选后可在“场景配置 → 源文件”中设为全量内容脚本 a';
  cb.addEventListener('change', function() {
    if (cb.checked) S.selected.set(item.path, { type: item.type, name: item.name, path: item.path, abs: item.abs || joinAbs(S.treeRoot, item.path), size: item.size || 0 });
    else S.selected.delete(item.path);
    onSelectionChanged();
  });
  const icon = document.createElement('img');
  icon.className = 'opt-file-tree-icon';
  icon.src = isDir ? './assets/icon-folder.png' : './assets/icon-file.png';
  icon.alt = isDir ? '文件夹' : '文件';
  const name = document.createElement('span');
  name.className = 'opt-file-tree-name';
  name.textContent = item.name;
  name.title = joinAbs(S.treeRoot, item.path) + (isDir ? '' : '（' + fmtSize(item.size) + '）');
  if (!isDir) {
    const ext = extOf(item.name);
    if (!EMBED_EXTS.includes(ext)) {
      const tag = document.createElement('span');
      tag.className = 'ds-ref-tag';
      tag.textContent = ext === '.pdf' ? 'PDF·引用' : '引用';
      tag.title = '该格式不做文本解析：b 中按附件引用列出，生成 c 时与大模型对话一并上传';
      row.appendChild(toggle); row.appendChild(cb); row.appendChild(icon); row.appendChild(name); row.appendChild(tag);
      return row;
    }
  }
  row.appendChild(toggle); row.appendChild(cb); row.appendChild(icon); row.appendChild(name);
  return row;
}
function joinAbs(root, rel) { return (root || '').replace(/\/+$/, '') + '/' + rel; }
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
  const box = $('dsTree');
  box.innerHTML = '';
  if (!S.treeData.length) {
    box.innerHTML = '<div class="opt-placeholder">（空文件夹）把全量内容脚本 a（a.md / a.txt / a.html / a.pdf …）放进该文件夹后点刷新</div>';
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
    if (tg) { tg.src = open ? './assets/icon-folder-fold.png' : './assets/icon-folder-unfold.png'; tg.alt = open ? '折叠' : '展开'; }
    if (open) setOpen(item.children, limit, level + 1);
  });
}
export function expandTreeToLevel2() {
  const box = $('dsTree');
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
    if (tg) { tg.src = open ? './assets/icon-folder-fold.png' : './assets/icon-folder-unfold.png'; tg.alt = open ? '折叠' : '展开'; }
    changed++;
  });
  return changed;
}
function treeRow(path) { return Array.prototype.find.call(document.querySelectorAll('#dsTree .opt-file-tree-item[data-path]'), r => r.dataset.path === path); }

// 重新读取后，去掉已不存在的勾选项（避免生成时读取失败）
function dropMissingSelection() {
  if (!S.selected.size) return;
  const exist = new Set();
  (function walk(items) { (items || []).forEach(it => { exist.add(it.path); if (it.children) walk(it.children); }); })(S.treeData);
  for (const k of Array.from(S.selected.keys())) if (!exist.has(k)) S.selected.delete(k);
}

// ---------- 右侧“已选文件/文件夹” ----------
export function renderSelectedList() {
  const box = $('dsSelectedList');
  const head = $('dsSelectedHead');
  const items = Array.from(S.selected.values()).sort((a, b) => ((b.type === 'dir') - (a.type === 'dir')) || a.path.localeCompare(b.path, 'zh-CN'));
  if (head) head.textContent = '已选文件/文件夹（' + items.length + '）';
  box.innerHTML = '';
  if (!items.length) { box.innerHTML = '<div class="opt-placeholder">未选择</div>'; return 0; }
  items.forEach(it => {
    const isDir = it.type === 'dir';
    const row = document.createElement('div');
    row.className = 'opt-file-tree-item selected' + (isDir ? ' folder' : '');
    row.dataset.path = it.path;
    const icon = document.createElement('img');
    icon.className = 'opt-file-tree-icon';
    icon.src = isDir ? './assets/icon-folder.png' : './assets/icon-file.png';
    icon.alt = isDir ? '文件夹' : '文件';
    const name = document.createElement('span');
    name.className = 'opt-file-tree-name';
    name.textContent = it.path;
    name.title = (isDir ? '文件夹（附件）：' : '文件：') + (it.abs || it.path);
    row.appendChild(icon); row.appendChild(name);
    box.appendChild(row);
  });
  return items.length;
}

// ---------- 统计 / 设为默认 ----------
export function updateStats() {
  renderSelectedList();
  const dir = $('dsStatDir');
  if (dir) {
    const r = S.treeRoot || (S.dirInfo && S.dirInfo.root) || '-';
    dir.textContent = baseName(r) || r;
    dir.parentElement.title = r;
  }
  const sel = $('dsStatSelected');
  if (sel) sel.textContent = String(S.selected.size);
  const out = $('dsStatOut');
  if (out) {
    // 2026-12-28 第 12 批（3.2/3.3）：b / c 写入固定的 vcsop/deckscript/history/（不随工作目录移动），页签③“生成记录”读取
    const rel = (S.dirInfo && S.dirInfo.historyRoot) || 'vcsop/deckscript/history';
    const abs = (S.dirInfo && S.dirInfo.historyDir) || '';
    out.textContent = S.dirInfo ? rel : '读取失败';
    out.title = S.dirInfo ? ('面向对象内容提示词 b / c 写入：' + (abs || rel) + '（固定位置，不随工作目录移动；页签 ② 生成记录）') : '';
  }
}
export async function setAsDefault() {
  if (!S.treeRoot) return;
  const btn = $('dsSetDefault');
  btn.disabled = true;
  try {
    const r = await postJson('/api/config/deckscript-dir', { path: S.treeRoot });
    S.dirInfo = { configured: r.configured, root: r.root, defaultRoot: r.defaultRoot, exists: r.exists, isDefault: r.isDefault };
    S.dirMode = 'root';
    toast('已设为默认工作目录：' + r.root);
    // 主页面“设置 → 配置”输入框同步（打开时重新读取即可，这里只在已打开时通知）
    window.parent.postMessage({ type: 'DECKSCRIPT_DIR_UPDATED' }, '*');
    await loadTree();
  } catch (e) {
    toast('设置失败：' + (e.message || e));
  } finally {
    renderPathRow();
  }
}
