// 2026-12-26 voice2md 一期：页签 ② 转写记录（方案第 13.6、13.7、18 节）。
// 左列 HistoryLog 式列表（按可用高度算每页条数、常驻分页）+ 右列预览（md 渲染 / txt 等宽 / 存疑清单表格）；
// 2026-12-26 三期（第 7 项 Q3）：TOS 对象区彻底搬到页签 ③（src/pages/voice2md/tos.js）；本页只剩转写结果列表/预览与试识别任务列表。
import { S, ACTIVE, STATUS_TEXT, MODE_TEXT, $, esc, el, toast, readJson, postJson, fmtSize, fmtTime, accountOf, confirmV2m, copyText } from './state.js';
import { loadTasks, reveal } from './transfer.js';
import { pickFolder } from './browser.js';
import { createFold } from '../../core/ui/fold.js';

let debounce = null;
let dialogs = null;
let trialsFold = null;

function listHeight() {
  const l = $('v2mRecList');
  return l ? l.clientHeight : 0;
}
export function computeLimit() {
  const h = listHeight();
  const n = Math.floor((h || 560) / 46);
  return Math.max(6, Math.min(200, n));
}
export function initRecords(d) {
  dialogs = d;
  const rec = S.records;
  $('v2mRecAccount').addEventListener('change', function () { rec.account = this.value; rec.page = 1; loadRecords(); });
  $('v2mRecFormat').addEventListener('change', function () { rec.format = this.value; rec.page = 1; loadRecords(); });
  $('v2mRecStatus').addEventListener('change', function () { rec.status = this.value; rec.page = 1; loadRecords(); });
  $('v2mRecSearch').addEventListener('input', function () {
    clearTimeout(debounce);
    debounce = setTimeout(() => { rec.q = this.value.trim(); rec.page = 1; loadRecords(); }, 300);
  });
  $('v2mRecClear').addEventListener('click', () => {
    rec.account = 'all'; rec.format = 'all'; rec.status = 'all'; rec.q = ''; rec.page = 1;
    $('v2mRecAccount').value = 'all'; $('v2mRecFormat').value = 'all'; $('v2mRecStatus').value = 'all'; $('v2mRecSearch').value = '';
    loadRecords();
  });
  $('v2mRecPrev').addEventListener('click', () => { if (rec.page > 1) { rec.page--; loadRecords(); } });
  $('v2mRecNext').addEventListener('click', () => { if (rec.page * rec.limit < rec.total) { rec.page++; loadRecords(); } });
  $('v2mRecList').addEventListener('click', e => {
    const row = e.target.closest('.v2m-rec-row'); if (!row) return;
    selectRecord(row.getAttribute('data-i'));
  });
  $('v2mRecList').addEventListener('wheel', e => e.stopPropagation(), { passive: true });
  $('v2mPreview').addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (t) openFile(t.getAttribute('data-path')); });
  $('v2mPrevCopy').addEventListener('click', async () => {
    const pre = $('v2mPreview').querySelector('pre');
    const md = $('v2mPreview').querySelector('.v2m-md');
    const text = pre ? pre.textContent : md ? md.innerText : '';
    if (!text) return;
    toast((await copyText(text)) ? '已复制全文' : '复制失败（浏览器不允许访问剪贴板）');
  });
  $('v2mPrevReveal').addEventListener('click', () => { if (S.records.file) reveal(S.records.file); });
  $('v2mPrevExport').addEventListener('click', () => openExportForSelected());
  // 2026-12-27 第 5 批 V-1：一键复制当前记录的全部输出到 DeckScript 工作目录的 voice2md-转写稿/<课程>/（不覆盖同名）
  $('v2mPrevToDeck').addEventListener('click', exportToDeckScript);
  $('v2mPrevToDeck').addEventListener('contextmenu', (e) => { e.preventDefault(); openExportForSelected(); });
  // 2026-12-26 三期（第 4/5 项）：试识别“预览结果”（md 逐字稿）、“原始 JSON”、每行“删除”
  $('v2mTrials').addEventListener('click', e => {
    const md = e.target.closest('[data-trial-md]');
    if (md) { if (dialogs && dialogs.openFile) dialogs.openFile(md.getAttribute('data-trial-md')); return; }
    const js = e.target.closest('[data-trial-result]');
    if (js) { if (dialogs && dialogs.openFile) dialogs.openFile(js.getAttribute('data-trial-result')); return; }
    const del = e.target.closest('[data-trial-del]');
    if (del) deleteTrial(del.getAttribute('data-trial-del'));
  });
  // 试识别任务区折叠/展开（图标与样式复用 Prompt 页 opt-section-toggle）
  trialsFold = createFold({ section: $('v2mTrialSection'), header: $('v2mTrialHeader'), toggle: $('v2mTrialsToggle'), body: $('v2mTrials'), name: '试识别任务', expanded: true });
  // 导出弹窗
  $('v2mExpClose').addEventListener('click', closeExport);
  $('v2mExpCancel').addEventListener('click', closeExport);
  $('v2mExpBrowse').addEventListener('click', async () => {
    const p = await pickFolder({ title: '选择导出目标文件夹', start: $('v2mExpDir').value || (S.status && S.status.paths && S.status.paths.exports) || '', onStatus: (m, err) => { $('v2mExpMsg').textContent = m || ''; $('v2mExpMsg').style.color = err ? '#c62828' : '#888'; } });
    if (p) $('v2mExpDir').value = p;
  });
  $('v2mExpGo').addEventListener('click', doExport);
  window.addEventListener('resize', () => {
    if (S.tab !== 'records') return;
    const n = computeLimit();
    if (n !== S.records.limit) { S.records.limit = n; S.records.page = 1; loadRecords(); }
  });
}

export function fillAccountFilter() {
  const sel = $('v2mRecAccount');
  const cur = S.records.account;
  sel.innerHTML = '<option value="all">全部识别服务</option>';
  S.accounts.filter(a => a.kind === 'asr').forEach(a => { const o = document.createElement('option'); o.value = a.id; o.textContent = a.name; sel.appendChild(o); });
  sel.value = S.accounts.some(a => a.id === cur) ? cur : 'all';
  S.records.account = sel.value;
}

export async function loadRecords() {
  const rec = S.records;
  rec.limit = rec.limit || computeLimit();
  const box = $('v2mRecList');
  try {
    const r = await postJson('/api/voice2md/records', { page: rec.page, limit: rec.limit, account: rec.account, format: rec.format, status: rec.status, q: rec.q });
    if ((r.page - 1) * r.limit >= r.total && r.page > 1) { rec.page = Math.max(1, Math.ceil(r.total / r.limit)); return loadRecords(); }
    rec.total = r.total; rec.page = r.page; rec.limit = r.limit; rec.items = r.items;
    renderList();
    // 保持选中
    if (rec.items.length) {
      const keep = rec.items.findIndex(x => x.key === rec.key && (x.path === rec.file || (!x.path && rec.key === rec.key)));
      if (keep >= 0) { $('v2mRecList').querySelectorAll('.v2m-rec-row')[keep].classList.add('is-on'); }
      else {
        // 首次进入优先选主逐字稿（md 输出），避免默认落在同任务的“存疑清单”/srt 上
        let i = r.items.findIndex(x => x.kind === 'output' && x.ext === 'md');
        if (i < 0) i = r.items.findIndex(x => x.kind === 'output');
        selectRecord(String(i < 0 ? 0 : i), true);
      }
    } else {
      box.innerHTML = '<div class="v2m-empty">' + (rec.total ? '' : (S.records.account === 'all' && !rec.q ? '还没有转写记录：完成的逐字稿会按音频写回课程文件夹' : '没有符合条件的记录')) + '</div>';
      clearPreview();
    }
    return r;
  } catch (e) {
    box.innerHTML = '<div class="v2m-empty">读取失败：' + esc(e.message || e) + '</div>';
  }
}
function renderList() {
  const rec = S.records;
  const h = [];
  let lastFolder = null;
  rec.items.forEach((x, i) => {
    if (x.folder !== lastFolder) { lastFolder = x.folder; h.push('<div class="v2m-rec-course">' + esc(x.folder || '（根目录）') + '</div>'); }
    const badge = x.kind === 'failed' ? '<span class="v2m-badge bad">' + esc(STATUS_TEXT[x.status] || '失败') + '</span>'
      : x.kind === 'suspicious' ? '<span class="v2m-badge warn">存疑清单</span>'
        : x.suspicious ? '<span class="v2m-badge ok">成功</span> <span class="v2m-badge warn">存疑 ' + x.suspicious + '</span>' : '<span class="v2m-badge ok">成功</span>';
    h.push('<div class="v2m-rec-row" data-i="' + i + '" title="' + esc(x.path || x.rel) + '"><div class="v2m-rec-line1"><span class="v2m-rec-name">' + esc(x.name) + '</span>' + badge + '</div>' +
      '<div class="v2m-rec-line2">' + esc(x.audio) + ' · ' + esc(x.accountName) + ' · ' + esc(MODE_TEXT[x.mode] || x.mode) + ' · ' + esc(fmtTime(x.finishedAt)) + ' · 时长 ' + esc(x.durationText || '—') + (x.kind === 'failed' && x.error ? ' · ' + esc(String(x.error).slice(0, 60)) : '') + '</div></div>');
  });
  $('v2mRecList').innerHTML = h.join('') || '<div class="v2m-empty">没有符合条件的记录</div>';
  const pages = Math.max(1, Math.ceil(rec.total / rec.limit));
  $('v2mRecPage').textContent = rec.page + ' / ' + pages;
  $('v2mRecPrev').disabled = rec.page <= 1;
  $('v2mRecNext').disabled = rec.page >= pages;
  $('v2mRecPageInfo').textContent = '共 ' + rec.total + ' 条 · 每页 ' + rec.limit + ' 条（按可用高度）';
  $('v2mRecCount').textContent = rec.total + ' 条';
}
function clearPreview() {
  S.records.key = null; S.records.file = null; S.records.files = [];
  $('v2mPrevName').textContent = '预览';
  $('v2mPrevMeta').textContent = '';
  $('v2mPreview').innerHTML = '<div class="v2m-empty">在左侧选择一条转写结果</div>';
  $('v2mPrevCopy').disabled = true; $('v2mPrevReveal').disabled = true; $('v2mPrevExport').disabled = true; $('v2mPrevToDeck').disabled = true;
}
async function selectRecord(i, quiet) {
  const x = S.records.items[Number(i)];
  if (!x) return;
  $('v2mRecList').querySelectorAll('.v2m-rec-row').forEach(r => r.classList.toggle('is-on', r.getAttribute('data-i') === String(i)));
  S.records.key = x.key; S.records.file = x.path;
  $('v2mPrevName').textContent = (x.folder || '根目录') + ' / ' + (x.name || x.audio);
  $('v2mPrevMeta').textContent = x.accountName + ' · ' + (MODE_TEXT[x.mode] || x.mode) + ' · ' + fmtTime(x.finishedAt) + (x.size ? ' · ' + fmtSize(x.size) : '');
  if (x.kind === 'failed' || !x.path) {
    $('v2mPreview').innerHTML = '<div class="v2m-empty" style="color:#c62828">转写失败（' + esc(STATUS_TEXT[x.status] || '') + '）：' + esc(x.error || '') + '<br><span class="v2m-muted">可在“① 语音转写”的任务表里点“重试”重新提交（会重新付费）</span></div>';
    S.records.files = [];
    $('v2mPrevCopy').disabled = true; $('v2mPrevReveal').disabled = true; $('v2mPrevExport').disabled = true; $('v2mPrevToDeck').disabled = true;
    return;
  }
  // 同一任务的全部输出（md / txt / srt / lrc / json / 存疑清单）做成文件标签
  if (!S.tasks) { try { await loadTasks(); } catch (_) { /* 忽略 */ } }
  const t = S.tasks && (S.tasks.tasks || []).find(y => y.key === x.key);
  const files = t && t.outputs && t.outputs.length ? t.outputs.slice() : [{ abs: x.path, name: x.name }];
  S.records.files = files;
  $('v2mPrevCopy').disabled = false; $('v2mPrevReveal').disabled = false; $('v2mPrevExport').disabled = false; $('v2mPrevToDeck').disabled = false;
  await openFile(x.path, files);
  if (!quiet) $('v2mPreview').focus();
}
async function openFile(path, files) {
  const list = files || S.records.files || [];
  const body = $('v2mPreview');
  body.innerHTML = '<div class="v2m-empty">读取中…</div>';
  try {
    const f = await readJson('/api/voice2md/file?path=' + encodeURIComponent(path) + '&any=1');
    S.records.file = f.path;
    // 服务端返回 realpath，可能与任务记录的输出路径写法不同（大小写/分隔符），再按文件名兜底高亮
    const tabs = list.length > 1 ? '<div class="ds-file-tabs" style="margin-bottom:8px">' + list.map(o => '<span class="ds-file-tab' + (o.abs === f.path || o.name === f.name ? ' is-active' : '') + '" data-tab="1" data-path="' + esc(o.abs) + '" style="cursor:pointer">' + esc(o.name) + '</span>').join('') + '</div>' : '';
    if (f.ext === 'md') {
      const html = window.marked ? window.marked.parse(f.content) : '<pre>' + esc(f.content) + '</pre>';
      body.innerHTML = tabs + '<div class="v2m-md">' + html + '</div>';
    } else {
      body.innerHTML = tabs + '<pre>' + esc(f.content) + '</pre>';
    }
    $('v2mPrevMeta').textContent = fmtSize(f.size) + ' · ' + fmtTime(f.mtime);
  } catch (e) {
    body.innerHTML = (list.length > 1 ? '' : '') + '<div class="v2m-empty" style="color:#c62828">无法预览：' + esc(e.message || e) + '</div>';
  }
}

// ───────── 导出（复制，不移动原文件） ─────────
let expPaths = [];
function openExportForSelected() {
  if (!S.records.key) return;
  const files = (S.records.files || []).map(o => o.abs);
  if (!files.length) return;
  expPaths = files;
  $('v2mExpCount').textContent = String(files.length);
  $('v2mExpFiles').innerHTML = files.map(p => '<div class="v2m-muted" style="font-family:Consolas,Menlo,monospace">' + esc(String(p).split(/[\\/]/).pop()) + '</div>').join('');
  const def = S.status && S.status.paths && S.status.paths.exports ? S.status.paths.exports : '';
  $('v2mExpDir').placeholder = '留空 = 默认 ' + def;
  $('v2mExpMsg').textContent = '';
  $('v2mExportOverlay').style.display = 'flex';
}
export function isExportOpen() { const o = $('v2mExportOverlay'); return !!o && o.style.display !== 'none'; }
export function closeExport() { $('v2mExportOverlay').style.display = 'none'; }
async function doExport() {
  const targetDir = $('v2mExpDir').value.trim() || (S.status && S.status.paths && S.status.paths.exports);
  if (!targetDir) { $('v2mExpMsg').textContent = '请选择目标文件夹'; return; }
  $('v2mExpGo').disabled = true;
  $('v2mExpMsg').textContent = '正在导出…';
  try {
    const r = await postJson('/api/voice2md/export', { paths: expPaths, targetDir, overwrite: $('v2mExpOverwrite').checked });
    const t = '已导出 ' + r.copied.length + ' 个文件' + (r.skipped.length ? '，跳过 ' + r.skipped.length + '（' + r.skipped[0].reason + '）' : '') + ' → ' + r.targetDir;
    toast(t, 5000);
    closeExport();
  } catch (e) {
    $('v2mExpMsg').textContent = '导出失败：' + (e.message || e);
  } finally { $('v2mExpGo').disabled = false; }
}

async function exportToDeckScript() {
  const files = (S.records.files || []).map(o => o.abs).filter(Boolean);
  if (!files.length) { toast('当前记录没有可导出的文件'); return; }
  const btn = $('v2mPrevToDeck');
  btn.disabled = true; const label = btn.textContent; btn.textContent = '导出中…';
  try {
    const r = await postJson('/api/voice2md/export', { to: 'deckscript', paths: files, overwrite: false });
    toast('已导出到 DeckScript 工作目录：' + r.copied.length + ' 个文件' + (r.skipped.length ? '，跳过 ' + r.skipped.length + ' 个同名文件' : '') + ' → ' + r.targetDir, 6000);
  } catch (e) {
    toast('导出失败：' + (e.message || e), 5000);
  } finally { btn.disabled = false; btn.textContent = label; }
}

// ───────── 试识别任务 ─────────
// 2026-12-26 三期：每行加“删除”（运行中不可删）；“预览结果”打开 md 逐字稿（results/<request_id>.md，与 ① 默认 md 输出格式一致），
// 旁边保留“原始 JSON”（results/<request_id>.json，API 原始结果）。
export function renderTrials() {
  const box = $('v2mTrials');
  const list = (S.tasks && S.tasks.trials) || [];
  $('v2mTrialsNote').textContent = list.length ? '共 ' + list.length + ' 条（最近完成在前；最多显示 50 条）' : '';
  if (!list.length) { box.innerHTML = '<div class="v2m-empty">暂无（在 设置 → 大模型API → 测试连接 下方“试识别 1 段…”）</div>'; return; }
  const h = ['<table class="v2m-table v2m-trial-table"><thead><tr><th>测试音频</th><th>账户</th><th>档位</th><th>状态</th><th>结果</th><th>完成时间</th><th>操作</th></tr></thead><tbody>'];
  list.forEach(t => {
    const cls = t.status === 'done' ? 'ok' : ACTIVE.includes(t.status) ? 'run' : 'bad';
    const res = t.status === 'done' ? (t.utterances + ' 句 · ' + t.speakers + ' 个说话人' + (t.suspicious ? ' · 存疑 ' + t.suspicious : '')) : (t.error || (ACTIVE.includes(t.status) ? '进行中…' : ''));
    const mdPath = t.status === 'done' ? (t.resultMd || '') : '';
    const jsonPath = t.status === 'done' ? (t.result || '') : '';
    const resHtml = esc(res)
      + (mdPath ? ' <span class="v2m-link" data-trial-md="' + esc(mdPath) + '" title="md 逐字稿（按说话人分段，同 ① 输出格式 md）">预览结果</span>' : (jsonPath ? ' <span class="v2m-link" data-trial-result="' + esc(jsonPath) + '">预览结果</span>' : ''))
      + (jsonPath ? ' <span class="v2m-link" data-trial-result="' + esc(jsonPath) + '" title="火山引擎 API 原始结果 JSON（results/<request_id>.json）">原始 JSON</span>' : '');
    const ops = ACTIVE.includes(t.status)
      ? '<span class="v2m-link is-off" title="试识别进行中，不能删除">删除</span>'
      : '<span class="v2m-link danger" data-trial-del="' + esc(t.key) + '" title="删除这条试识别记录（同时删除本机 results/ 中该任务的 JSON 与 MD；TOS 对象需在“③ TOS 对象”清理）">删除</span>';
    h.push('<tr><td>' + esc(t.audio) + '</td><td>' + esc(t.accountName) + '</td><td>' + esc(MODE_TEXT[t.mode] || t.mode) + '</td><td><span class="v2m-badge ' + cls + '">' + esc(STATUS_TEXT[t.status] || t.status) + '</span></td><td>' + resHtml + '</td><td>' + esc(fmtTime(t.finishedAt || t.createdAt)) + '</td><td class="v2m-ops">' + ops + '</td></tr>');
  });
  h.push('</tbody></table>');
  box.innerHTML = h.join('');
}
async function deleteTrial(key) {
  const t = ((S.tasks && S.tasks.trials) || []).find(x => x.key === key);
  if (!t) return;
  const msg = '删除试识别任务“' + t.audio + '” · ' + (MODE_TEXT[t.mode] || t.mode) + ' · ' + fmtTime(t.finishedAt || t.createdAt) + '？\n'
    + '将同时删除本机 results/ 中该任务的 md 逐字稿与原始 JSON' + (t.requestId ? '（request_id ' + String(t.requestId).slice(0, 8) + '…）' : '（没有结果文件）') + '。\n'
    + 'TOS 中的音频副本不受影响，可在“③ TOS 对象”中核对后清理。';
  if (!(await confirmV2m(msg, '删除'))) return;
  try {
    const r = await postJson('/api/voice2md/trial-delete', { keys: [key] });
    if (r.removed.length) toast('已删除 1 条试识别记录' + (r.files.length ? '（本机结果文件 ' + r.files.length + ' 个）' : ''), 4000);
    else toast('未删除：' + ((r.skipped[0] && r.skipped[0].reason) || '任务不存在'));
    await loadTasks(); renderTrials();
  } catch (e) { toast('删除失败：' + (e.message || e)); }
}

export async function refreshRecordsTab() {
  S.records.limit = computeLimit();
  fillAccountFilter();
  await Promise.all([loadRecords(), loadTasks().then(renderTrials).catch(() => {})]);
}
