// 2026-12-26 voice2md 一期：页面入口（voice2md.html）。
// 页签切换、刷新、关闭（浮层内发 VOICE2MD_CLOSE）、Esc 逐层关闭、RELOAD 消息重载、上下文/文件预览弹窗。
import { S, $, esc, toast, readJson, postJson, fmtSize, fmtTime, postToParent, closeConfirm, isConfirmOpen } from './state.js';
import { initBrowser, isBrowserOpen, closeBrowser } from './browser.js';
import { initTransfer, loadStatus, loadAccounts, scan, loadTasks, startTasksPolling, stopTasksPolling, renderFooter, renderSelected, renderTree, checkResults } from './transfer.js';
import { initRecords, refreshRecordsTab, isExportOpen, closeExport } from './records.js';
import { initTos, refreshTosTab } from './tos.js';

function isOpen(id) { const o = $(id); return !!o && o.style.display !== 'none'; }

// ───────── 弹窗：course-context.json 只读预览 ─────────
async function openContext(spec) {
  const [abs, forced] = String(spec || '').split('|');
  const path = forced === 'context.txt' ? abs + '/context.txt' : abs + '/course-context.json';
  $('v2mCtxOverlay').style.display = 'flex';
  $('v2mCtxName').textContent = forced === 'context.txt' ? 'context.txt' : 'course-context.json';
  $('v2mCtxMeta').textContent = abs;
  $('v2mCtxInfo').textContent = '读取中…';
  $('v2mCtxText').textContent = '';
  try {
    const r = await readJson('/api/voice2md/context?path=' + encodeURIComponent(path));
    $('v2mCtxText').textContent = r.text;
    if (r.parsed) {
      const p = r.parsed;
      $('v2mCtxInfo').innerHTML = '摘要：<b>' + Array.from(p.summary || '').length + '</b> 字 · 热词：<b>' + (p.hotwords || []).length + '</b> 个' +
        ((p.warnings || []).length ? '<br><span style="color:#b26a00">' + (p.warnings || []).map(esc).join('；') + '</span>' : '') +
        '<br>只读：热词与摘要会作为识别上下文（影响识别结果，也是缓存键的一部分）；页面不编辑此文件。';
    } else $('v2mCtxInfo').textContent = '只读预览；context.txt 只作为摘要参考。';
  } catch (e) {
    $('v2mCtxInfo').innerHTML = '<span style="color:#c62828">读取失败：' + esc(e.message || e) + '</span>';
  }
}
function closeCtx() { $('v2mCtxOverlay').style.display = 'none'; }

// ───────── 弹窗：文件预览 ─────────
let filePath = '';
async function openFile(path) {
  filePath = path;
  $('v2mFileOverlay').style.display = 'flex';
  $('v2mFileName').textContent = '预览';
  $('v2mFileMeta').textContent = '';
  $('v2mFileMsg').textContent = '读取中…';
  $('v2mFileMd').innerHTML = '';
  $('v2mFilePre').textContent = '';
  $('v2mFilePre').hidden = true;
  try {
    // 2026-12-26 第 4 轮：any=1 —— 单文件预览允许任意本地路径（不限数据目录/工作目录）
    const f = await readJson('/api/voice2md/file?path=' + encodeURIComponent(path) + '&any=1');
    filePath = f.path;
    $('v2mFileName').textContent = f.name;
    $('v2mFileMeta').textContent = fmtSize(f.size) + ' · ' + fmtTime(f.mtime);
    if (f.ext === 'md') { $('v2mFileMd').innerHTML = window.marked ? window.marked.parse(f.content) : '<pre>' + esc(f.content) + '</pre>'; $('v2mFileMd').className = 'v2m-md'; }
    else { $('v2mFilePre').textContent = f.content; $('v2mFilePre').hidden = false; }
    $('v2mFileMsg').textContent = '';
  } catch (e) {
    $('v2mFileMsg').textContent = '无法预览：' + (e.message || e);
  }
}
function closeFile() { $('v2mFileOverlay').style.display = 'none'; }

// ───────── 页签 / 刷新 / 关闭 ─────────
// 2026-12-26 三期（第 7 项）：页签 ① 语音转写 / ② 转写记录 / ③ TOS 对象
function switchTab(tab) {
  S.tab = tab === 'records' ? 'records' : tab === 'tos' ? 'tos' : 'trans';
  ['trans', 'records', 'tos'].forEach(t => {
    const b = $('v2mTab' + t.charAt(0).toUpperCase() + t.slice(1));
    b.classList.toggle('is-active', S.tab === t);
    b.setAttribute('aria-selected', S.tab === t ? 'true' : 'false');
  });
  $('v2mPageTrans').hidden = S.tab !== 'trans';
  $('v2mPageRecords').hidden = S.tab !== 'records';
  $('v2mPageTos').hidden = S.tab !== 'tos';
  refreshTab();
}
function refreshTab() {
  if (S.tab === 'records') refreshRecordsTab();
  else if (S.tab === 'tos') refreshTosTab();
  else renderFooter();
}
async function reloadAll() {
  try {
    await loadStatus();
    await loadAccounts();
    await scan();
    const r = await loadTasks();
    const running = (r.tasks || []).filter(t => !t.trial && ['queued', 'uploading', 'transcoding', 'submitted', 'polling'].includes(t.status));
    S.prevRunning = running.length;
    if (running.length) startTasksPolling(); else stopTasksPolling();
    // Q17 A：打开页面时，闲时版“已提交”的任务自动查一次
    const pend = running.filter(t => t.mode === 'idle' && t.status === 'submitted' && t.requestId);
    if (pend.length) checkResults(pend.map(t => t.key));
    refreshTab();
  } catch (e) {
    toast('加载失败：' + (e.message || e));
    $('v2mTree').innerHTML = '<div class="v2m-empty" style="color:#c62828">加载失败：' + esc(e.message || e) + '</div>';
  }
}
function closePage() {
  if (!postToParent({ type: 'VOICE2MD_CLOSE' })) {
    try { window.close(); } catch (_) { /* 忽略 */ }
    toast('请在浏览器中关闭此标签页');
  }
}

function init() {
  initBrowser();
  const dialogs = { openContext, openFile };
  initTransfer(dialogs);
  initRecords(dialogs);
  initTos(dialogs);
  $('v2mTabTrans').addEventListener('click', () => switchTab('trans'));
  $('v2mTabRecords').addEventListener('click', () => switchTab('records'));
  $('v2mTabTos').addEventListener('click', () => switchTab('tos'));
  $('v2mRefresh').addEventListener('click', async () => { await reloadAll(); toast('已刷新'); });
  $('v2mClose').addEventListener('click', closePage);
  $('v2mCancel').addEventListener('click', closePage);
  $('v2mCtxClose').addEventListener('click', closeCtx);
  $('v2mCtxOk').addEventListener('click', closeCtx);
  $('v2mCtxOverlay').addEventListener('click', e => { if (e.target.id === 'v2mCtxOverlay') closeCtx(); });
  $('v2mFileClose').addEventListener('click', closeFile);
  $('v2mFileClose2').addEventListener('click', closeFile);
  $('v2mFileReveal').addEventListener('click', async () => {
    if (!filePath) return;
    try {
      const r = await postJson('/api/voice2md/reveal', { path: filePath, any: true });
      toast(r.remote ? '已在运行服务的电脑上打开：' + r.path : '已打开：' + r.path, 4000);
    } catch (e) { $('v2mFileMsg').textContent = '打开失败：' + (e.message || e); }
  });
  $('v2mFileOverlay').addEventListener('click', e => { if (e.target.id === 'v2mFileOverlay') closeFile(); });
  $('v2mConfirmYes').addEventListener('click', () => closeConfirm(true));
  $('v2mConfirmNo').addEventListener('click', () => closeConfirm(false));
  document.addEventListener('v2m-tasks-settled', () => { if (S.tab === 'records') refreshRecordsTab(); else if (S.tab === 'tos') refreshTosTab(); else { renderTree(); renderSelected(); } });
  document.addEventListener('v2m-goto-tab', e => switchTab(e.detail));
  window.addEventListener('message', e => {
    const d = e.data;
    if (d && typeof d === 'object' && d.type === 'RELOAD') reloadAll();
    // 设置 → 大模型API“去 ② 转写记录 查看”→ 父页面 postMessage 切换页签
    if (d && typeof d === 'object' && d.type === 'VOICE2MD_SHOW_TAB') { switchTab(d.tab || 'records'); toast(d.tab === 'trans' ? '已切到 ① 语音转写' : d.tab === 'tos' ? '已切到 ③ TOS 对象' : '已切到 ② 转写记录：试识别任务在下方“试识别任务”区'); }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (isConfirmOpen()) { e.preventDefault(); closeConfirm(false); return; }
      if (isExportOpen()) { e.preventDefault(); closeExport(); return; }
      if (isOpen('v2mFileOverlay')) { e.preventDefault(); closeFile(); return; }
      if (isOpen('v2mCtxOverlay')) { e.preventDefault(); closeCtx(); return; }
      if (isBrowserOpen()) { e.preventDefault(); closeBrowser(); return; }
      e.preventDefault(); e.stopPropagation();
      closePage();
      return;
    }
    if (e.key === 'Enter' && isConfirmOpen() && document.activeElement && document.activeElement.id === 'v2mConfirmYes') { closeConfirm(true); }
  });
  reloadAll();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
