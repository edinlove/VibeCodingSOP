// 2026-12-26 voice2md：选择文件夹（与 DeckScript / Slide “打开”相同：本机 POST /api/dialog/open-folder；
// 远程或系统对话框不可用时，用页内“选择文件夹”窗口 GET /api/dialog/browse，只列目录）。
// 导出 pickFolder({title,start,onStatus}) → Promise<string|null>；供录音工作目录、导出目标等复用。
import { $, el, toast, readJson, setStatus, fmtSize } from './state.js';

const fb = { cwd: '', parent: '', busy: false, resolve: null, onStatus: setStatus };

export function initBrowser() {
  $('v2mbClose').addEventListener('click', () => finish(null));
  $('v2mbCancel').addEventListener('click', () => finish(null));
  $('v2mbPick').addEventListener('click', () => { if (fb.cwd) { const p = fb.cwd; finish(p); } });
  $('v2mbUp').addEventListener('click', () => { if (fb.parent) browseTo(fb.parent); });
  $('v2mbGo').addEventListener('click', () => browseTo($('v2mbPathInput').value));
  $('v2mbPathInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); browseTo($('v2mbPathInput').value); } });
  $('v2mbRoots').addEventListener('change', function () { if (this.value) browseTo(this.value); });
  // 滚轮/触控板只在列表内滚动（与挂载编辑页修复一致）
  const list = $('v2mbList');
  list.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
  $('v2mBrowserOverlay').addEventListener('wheel', e => e.stopPropagation(), { passive: true });
}
export function isBrowserOpen() { const o = $('v2mBrowserOverlay'); return !!o && o.style.display === 'flex'; }
export function closeBrowser() { if (isBrowserOpen()) finish(null); }
function finish(p) {
  $('v2mBrowserOverlay').style.display = 'none';
  const r = fb.resolve; fb.resolve = null;
  if (r) r(p || null);
}
export function showBrowser(title, startPath, onStatus) {
  fb.onStatus = onStatus || setStatus;
  $('v2mBrowserTitle').textContent = title || '选择文件夹';
  $('v2mBrowserOverlay').style.display = 'flex';
  $('v2mbHint').textContent = '';
  $('v2mbSelected').textContent = '单击文件夹进入；选好后点“选择当前文件夹”';
  const p = new Promise(resolve => { fb.resolve = resolve; });
  browseTo(startPath || '');
  return p;
}
export async function pickFolder(opts) {
  const o = opts || {};
  const st = o.onStatus || setStatus;
  st('正在打开系统文件夹对话框…（远程访问时，对话框会出现在运行服务的电脑上，请改用“选择文件夹”窗口）');
  try {
    const r = await fetch('/api/dialog/open-folder', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'x-vcsop-dialog': '1' }, body: '{}' }).then(res => res.json().catch(() => null));
    if (!r) throw new Error('无响应');
    if (r.cancelled) { st('已取消选择'); return null; }
    if (r.path) { st('已选择：' + r.path); toast('已选择文件夹：' + r.path); return r.path; }
    if (r.error) {
      st((r.remote ? r.error : '系统对话框不可用：' + r.error) + '。已切换到“选择文件夹”窗口', true);
      toast(r.remote ? '远程访问：已打开服务器电脑的文件夹选择窗口' : '系统对话框不可用，已打开内置文件夹选择窗口');
    }
  } catch (e) {
    st('系统对话框调用失败：' + (e.message || e) + '。已切换到“选择文件夹”窗口', true);
  }
  const p = await showBrowser(o.title || '选择文件夹', o.start || '', st);
  if (p) { st('已选择：' + p); toast('已选择文件夹：' + p); }
  return p;
}
async function browseTo(p) {
  const list = $('v2mbList');
  fb.busy = true;
  list.innerHTML = '<div class="attach-empty">正在读取…</div>';
  try {
    const j = await readJson('/api/dialog/browse?path=' + encodeURIComponent(p || ''));
    fb.cwd = j.path; fb.parent = j.parent || '';
    $('v2mbHint').textContent = j.remote ? ('远程访问：浏览的是运行服务电脑上的文件（' + (j.client || '服务器') + '）；浏览器无法读取你本机的文件夹，选择结果以服务器电脑为准') : '';
    $('v2mbPathInput').value = j.path;
    $('v2mbUp').disabled = !j.parent;
    const rs = $('v2mbRoots');
    rs.innerHTML = '';
    (j.roots || []).forEach(r => {
      const o = document.createElement('option');
      o.value = r.path; o.textContent = r.label + '（' + r.path + '）';
      rs.appendChild(o);
    });
    const dirs = (j.entries || []).filter(x => x.dir);
    const files = (j.entries || []).filter(x => !x.dir);
    $('v2mbMsg').textContent = dirs.length + ' 个文件夹' + (files.length ? '，' + files.length + ' 个文件（不可选）' : '') + (j.truncated ? '（仅显示前 3000 项）' : '');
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
      row.title = x.path + '（只读：这里只能选文件夹）';
      list.appendChild(row);
    });
    $('v2mbSelected').textContent = '当前：' + j.path;
    $('v2mbSelected').title = j.path;
  } catch (e) {
    list.innerHTML = '';
    list.appendChild(el('div', 'attach-empty is-err', '无法读取：' + (e.message || e)));
  } finally {
    fb.busy = false;
  }
}
