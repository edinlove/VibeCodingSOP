// 2026-12-25 DeckScript“打开”按钮：与“挂载编辑 → 参考文件 → 打开”相同的实现与交互。
// 本机访问：POST /api/dialog/open-folder（系统文件夹对话框，120 秒超时）；
// 远程访问 / 对话框不可用：改用页内“选择文件夹”窗口（GET /api/dialog/browse，只列目录）。
import { S, $, esc, toast, readJson, postJson, setStatus, fmtSize } from './state.js';
import { loadTempTree } from './tree.js';

const fb = { cwd: '', parent: '', busy: false };
let onPicked = null;

export function initBrowser(pickHandler) {
  onPicked = pickHandler || (p => loadTempTree(p));
  $('dsbClose').addEventListener('click', hideBrowser);
  $('dsbCancel').addEventListener('click', hideBrowser);
  $('dsbPick').addEventListener('click', () => { if (fb.cwd) { hideBrowser(); pick(fb.cwd); } });
  $('dsbUp').addEventListener('click', () => { if (fb.parent) browseTo(fb.parent); });
  $('dsbGo').addEventListener('click', () => browseTo($('dsbPathInput').value));
  $('dsbPathInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); browseTo($('dsbPathInput').value); } });
  $('dsbRoots').addEventListener('change', function() { if (this.value) browseTo(this.value); });
  const list = $('dsbList');
  // 列表自己滚动（滚轮/触控板），不冒泡到页面
  list.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
}
async function pick(p) {
  toast('已打开文件夹：' + p);
  await onPicked(p);
}

export async function openFolderDialog() {
  const btn = $('dsOpen');
  if (btn.disabled) return;
  btn.disabled = true;
  setStatus('正在打开系统文件夹对话框…');
  try {
    const r = await postJson('/api/dialog/open-folder', {}, { 'X-Vcsop-Dialog': '1' });
    if (r.cancelled) { setStatus('已取消选择'); return; }
    if (r.error) { fallback(r.error, !!r.remote); return; }
    if (r.path) {
      setStatus('');
      toast('已打开文件夹：' + r.path);
      await onPicked(r.path);
    }
  } catch (e) {
    fallback('系统对话框调用失败：' + (e.message || e));
  } finally {
    btn.disabled = false;
  }
}
function fallback(err, remote) {
  const msg = (remote ? err : '系统对话框不可用：' + err) + '。已切换到“选择文件夹”窗口';
  setStatus(msg, true);
  toast(remote ? '远程访问：已打开服务器电脑的文件夹选择窗口' : '系统对话框不可用，已打开内置文件夹选择窗口');
  showBrowser(S.treeRoot || (S.dirInfo && S.dirInfo.root) || '');
}
export function showBrowser(startPath) {
  $('dsBrowserOverlay').style.display = 'flex';
  $('dsbHint').textContent = '';
  $('dsbSelected').textContent = '单击文件夹进入；选好后点“选择当前文件夹”';
  browseTo(startPath || '');
}
export function hideBrowser() { $('dsBrowserOverlay').style.display = 'none'; }
export function isBrowserOpen() { const o = $('dsBrowserOverlay'); return !!o && o.style.display === 'flex'; }

async function browseTo(p) {
  const list = $('dsbList');
  fb.busy = true;
  list.innerHTML = '<div class="attach-empty">正在读取…</div>';
  try {
    const j = await readJson('/api/dialog/browse?path=' + encodeURIComponent(p || ''));
    fb.cwd = j.path; fb.parent = j.parent || '';
    $('dsbHint').textContent = j.remote ? ('远程访问：浏览的是运行服务电脑上的文件（' + (j.client || '服务器') + '）；浏览器无法读取你本机的文件夹路径，选择结果以服务器电脑为准') : '';
    $('dsbPathInput').value = j.path;
    $('dsbUp').disabled = !j.parent;
    const rs = $('dsbRoots');
    rs.innerHTML = '';
    (j.roots || []).forEach(r => {
      const o = document.createElement('option');
      o.value = r.path; o.textContent = r.label + '（' + r.path + '）';
      rs.appendChild(o);
    });
    const dirs = (j.entries || []).filter(x => x.dir);
    const files = (j.entries || []).filter(x => !x.dir);
    $('dsbMsg').textContent = dirs.length + ' 个文件夹' + (files.length ? '，' + files.length + ' 个文件（不可选）' : '') + (j.truncated ? '（仅显示前 3000 项）' : '');
    list.innerHTML = '';
    if (!dirs.length && !files.length) list.appendChild(el('div', 'attach-empty', '（空文件夹）'));
    dirs.forEach(x => {
      const row = el('div', 'fb-item is-dir');
      const fi = document.createElement('img'); fi.className = 'fb-icon'; fi.src = 'assets/icon-folder.png'; fi.alt = '文件夹';
      row.appendChild(fi); row.appendChild(el('span', 'fb-name', x.name));
      row.title = x.path;
      row.addEventListener('click', () => browseTo(x.path));
      list.appendChild(row);
    });
    files.slice(0, 400).forEach(x => {
      const row = el('div', 'fb-item is-file-disabled');
      const fi = document.createElement('img'); fi.className = 'fb-icon'; fi.src = 'assets/icon-file.png'; fi.alt = '文件';
      row.appendChild(fi); row.appendChild(el('span', 'fb-name', x.name)); row.appendChild(el('span', 'fb-size', fmtSize(x.size)));
      row.title = x.path + '（只读：工作目录只能选文件夹）';
      list.appendChild(row);
    });
    $('dsbSelected').textContent = '当前：' + j.path;
    $('dsbSelected').title = j.path;
  } catch (e) {
    list.innerHTML = '';
    list.appendChild(el('div', 'attach-empty is-err', '无法读取：' + (e.message || e)));
  } finally {
    fb.busy = false;
  }
}
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
