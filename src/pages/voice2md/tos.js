// 2026-12-26 voice2md 三期（第 7 项，Q1 A）：页签 ③ TOS 对象。
// 左列：筛选 / 搜索 / HistoryLog 式分页列表（勾选跨页保留、全选可删除）/ 删除所选；
// 右列：选中对象详情（Key、桶、大小、上传时间、关联任务、24 小时链接、预览结果 md、删除此对象）。
// Q2：不做播放器，只给“复制 24 小时链接”（服务端 SigV4 预签名 GET /api/voice2md/tos-link，纯本地签名）。
// Q3：② 转写记录里的 TOS 区彻底搬到这里（② 中不留提示）。删除前服务端再核对本机结果（同二期第 18 节）。
import { S, MODE_TEXT, STATUS_TEXT, $, esc, toast, readJson, postJson, fmtSize, fmtTime, confirmV2m, copyText } from './state.js';

let debounce = null;
let dialogs = null;

export function computeTosLimit() {
  const l = $('v2mTosList');
  const h = l ? l.clientHeight : 0;
  return Math.max(6, Math.min(200, Math.floor((h || 560) / 46)));
}
function stateOf(o) {
  if (o.state) return o.state;               // 新后端：deletable / blocked / deleted
  if (o.deletedAt) return 'deleted';         // 兼容未重启的旧后端
  return o.deletable ? 'deletable' : 'blocked';
}
function all() { return (S.tos && S.tos.items) || []; }
function deletableAll() { return all().filter(o => stateOf(o) === 'deletable'); }
function filtered() {
  const q = String(S.tosQ || '').toLowerCase();
  return all().filter(o => {
    if (S.tosFilter !== 'all' && stateOf(o) !== S.tosFilter) return false;
    if (!q) return true;
    return [o.folder, o.audio, o.key, o.accountName].some(x => String(x || '').toLowerCase().includes(q));
  });
}
function badge(o) {
  const st = stateOf(o);
  if (st === 'deleted') return '<span class="v2m-badge">已删除</span>';
  if (st === 'deletable') return o.warning ? '<span class="v2m-badge warn">可删除 · 注意</span>' : '<span class="v2m-badge ok">可删除</span>';
  return '<span class="v2m-badge bad">不可删除</span>';
}

export function initTos(d) {
  dialogs = d;
  $('v2mTosFilter').addEventListener('change', function () { S.tosFilter = this.value; S.tosPage = 1; render(); });
  $('v2mTosSearch').addEventListener('input', function () {
    clearTimeout(debounce);
    debounce = setTimeout(() => { S.tosQ = this.value.trim(); S.tosPage = 1; render(); }, 300);
  });
  $('v2mTosClear').addEventListener('click', () => {
    S.tosFilter = 'all'; S.tosQ = ''; S.tosPage = 1;
    $('v2mTosFilter').value = 'all'; $('v2mTosSearch').value = '';
    render();
  });
  $('v2mTosPrev').addEventListener('click', () => { if (S.tosPage > 1) { S.tosPage--; render(); } });
  $('v2mTosNext').addEventListener('click', () => { const pages = Math.max(1, Math.ceil(filtered().length / (S.tosLimit || 30))); if (S.tosPage < pages) { S.tosPage++; render(); } });
  $('v2mTosAll').addEventListener('change', function () {
    S.tosSel.clear();
    if (this.checked) deletableAll().forEach(o => S.tosSel.add(o.key));
    render();
  });
  $('v2mTosList').addEventListener('change', e => {
    const cb = e.target.closest('input[data-tos]'); if (!cb) return;
    const k = cb.getAttribute('data-tos');
    if (cb.checked) S.tosSel.add(k); else S.tosSel.delete(k);
    render(true);
  });
  $('v2mTosList').addEventListener('click', e => {
    if (e.target.closest('input')) return;
    const row = e.target.closest('.v2m-tos-row'); if (!row) return;
    selectTos(row.getAttribute('data-key'));
  });
  $('v2mTosList').addEventListener('wheel', e => e.stopPropagation(), { passive: true });
  $('v2mTosDel').addEventListener('click', () => deleteKeys(Array.from(S.tosSel)));
  $('v2mTosDetail').addEventListener('click', async e => {
    const cp = e.target.closest('[data-tos-copy]');
    if (cp) {
      if (!S.tosLink || !S.tosLink.url) return;
      const ok = await copyText(S.tosLink.url);
      toast(ok ? '已复制 24 小时链接（有效至 ' + fmtTime(S.tosLink.expiresAt) + '）' : '复制失败（浏览器不允许访问剪贴板）', 5000);
      return;
    }
    const md = e.target.closest('[data-tos-md]');
    if (md) { if (dialogs && dialogs.openFile) dialogs.openFile(md.getAttribute('data-tos-md')); return; }
    const del = e.target.closest('[data-tos-del-one]');
    if (del) deleteKeys([del.getAttribute('data-tos-del-one')]);
  });
  window.addEventListener('resize', () => {
    if (S.tab !== 'tos') return;
    const n = computeTosLimit();
    if (n !== S.tosLimit) { S.tosLimit = n; S.tosPage = 1; render(); }
  });
}

export async function loadTos() {
  try {
    const r = await readJson('/api/voice2md/tos');
    S.tos = r;
    for (const k of Array.from(S.tosSel)) if (!deletableAll().some(o => o.key === k)) S.tosSel.delete(k);
    render();
    if (S.tosKey) selectTos(S.tosKey, true);
  } catch (e) {
    $('v2mTosList').innerHTML = '<div class="v2m-empty" style="color:#c62828">读取失败：' + esc(e.message || e) + '</div>';
  }
}
export async function refreshTosTab() {
  S.tosLimit = computeTosLimit();
  await loadTos();
}

function render(keepScroll) {
  const box = $('v2mTosList');
  if (!box) return;
  const top = keepScroll ? box.scrollTop : 0;
  const list = filtered();
  const limit = S.tosLimit || 30;
  const pages = Math.max(1, Math.ceil(list.length / limit));
  if (S.tosPage > pages) S.tosPage = pages;
  const rows = list.slice((S.tosPage - 1) * limit, S.tosPage * limit);
  const r = S.tos;
  $('v2mTosDel').disabled = !S.tosSel.size;
  $('v2mTosDel').textContent = '删除所选' + (S.tosSel.size ? '（' + S.tosSel.size + '）' : '');
  const dl = deletableAll();
  $('v2mTosAll').checked = !!dl.length && dl.every(o => S.tosSel.has(o.key));
  $('v2mTosCount').textContent = list.length + ' 个';
  $('v2mTosPage').textContent = S.tosPage + ' / ' + pages;
  $('v2mTosPrev').disabled = S.tosPage <= 1;
  $('v2mTosNext').disabled = S.tosPage >= pages;
  if (r) $('v2mTosSum').textContent = '共 ' + all().length + ' 个 · 未删除 ' + r.active + ' 个（' + r.activeBytesText + '）· 可删除 ' + r.deletable + '；只列 VCSOP 上传的 voice2md/ 前缀对象，源文件不受影响';
  if (!r) { box.innerHTML = '<div class="v2m-empty">加载中…</div>'; return; }
  if (!all().length) { box.innerHTML = '<div class="v2m-empty">暂无上传记录：识别前会把音频副本上传到 TOS，转写完成后不会自动删除；有结果的转写任务会在这里出现，可核对后清理</div>'; return; }
  if (!rows.length) { box.innerHTML = '<div class="v2m-empty">没有符合条件的对象</div>'; return; }
  const h = [];
  rows.forEach(o => {
    const st = stateOf(o);
    const can = st === 'deletable';
    const l2 = st === 'deleted' ? '已删除 · ' + esc(fmtTime(o.deletedAt)) + '（本机结果保留）'
      : st === 'blocked' ? '<span class="v2m-tos-err">' + esc(o.reason || '不可删除') + '</span>'
        : (o.warning ? '<span class="v2m-tos-warn">' + esc(o.warning) + '</span>' : '');
    h.push('<div class="v2m-tos-row' + (st === 'deleted' ? ' is-deleted' : '') + (o.key === S.tosKey ? ' is-on' : '') + '" data-key="' + esc(o.key) + '" title="' + esc(o.bucket + '/' + o.key) + '">' +
      '<div class="v2m-tos-l1">' + (can ? '<input type="checkbox" data-tos="' + esc(o.key) + '"' + (S.tosSel.has(o.key) ? ' checked' : '') + ' aria-label="选择删除">' : '<input type="checkbox" disabled title="' + esc(st === 'deleted' ? '已删除' : (o.reason || '不可删除')) + '" aria-label="不可删除">') +
      '<span class="v2m-tos-key">' + esc(o.key) + '</span><span class="v2m-tos-sp"></span>' + badge(o) + '</div>' +
      '<div class="v2m-tos-l2">' + esc(o.folder || '（根目录）') + ' / ' + esc(o.audio) + (o.trial && o.folder !== '试识别' ? '（试识别）' : '') + ' · ' + esc(o.sizeText) + ' · 上传 ' + esc(fmtTime(o.uploadedAt)) + (l2 ? ' · ' + l2 : '') + '</div></div>');
  });
  box.innerHTML = h.join('');
  box.scrollTop = top;
}

async function selectTos(key, quiet) {
  const o = all().find(x => x.key === key);
  if (!o) return;
  S.tosKey = key; S.tosLink = null;
  $('v2mTosList').querySelectorAll('.v2m-tos-row').forEach(x => x.classList.toggle('is-on', x.getAttribute('data-key') === key));
  if (stateOf(o) === 'deleted') { renderDetail(o, null); return; }
  renderDetail(o, null);
  try {
    const r = await readJson('/api/voice2md/tos-link?key=' + encodeURIComponent(key));
    if (S.tosKey !== key) return;
    S.tosLink = r;
    renderDetail(o, r);
  } catch (e) {
    if (S.tosKey !== key) return;
    let m = e.message || String(e);
    // 未重启的旧后端没有 /api/voice2md/tos-link（返回 {error:'Not Found'}），其余是服务端给出的中文原因
    if (/^Not Found$|^HTTP 404$/.test(m)) m = '当前运行的服务是旧版本，重启服务后可用';
    S.tosLink = { error: m };
    renderDetail(o, S.tosLink);
  }
  if (!quiet) { /* 选中不滚动 */ }
}

function kv(k, v) { return '<div class="v2m-tos-kv"><span class="v2m-tos-k">' + k + '</span><span class="v2m-tos-v">' + v + '</span></div>'; }
function renderDetail(o, link) {
  const st = stateOf(o);
  const h = [];
  h.push('<div class="v2m-tos-detail-head"><span class="v2m-tos-detail-title" title="' + esc(o.bucket + '/' + o.key) + '">' + esc(o.key) + '</span>' + badge(o) + '</div>');
  h.push('<div class="v2m-tos-meta">');
  h.push(kv('桶', esc(o.bucket || '—')));
  h.push(kv('大小', esc(o.sizeText || fmtSize(o.size || 0))));
  h.push(kv('上传时间', esc(fmtTime(o.uploadedAt))));
  h.push(kv('关联音频', esc(o.folder || '（根目录）') + ' / ' + esc(o.audio) + (o.trial && o.folder !== '试识别' ? ' <span class="v2m-muted">（试识别）</span>' : '')));
  const res = o.utterances ? ' · ' + esc(String(o.utterances)) + ' 句 · ' + esc(String(o.speakers || 0)) + ' 个说话人' + (o.suspicious ? ' · <span class="v2m-badge warn">存疑 ' + esc(String(o.suspicious)) + '</span>' : '') : '';
  h.push(kv('关联任务', esc(o.accountName || '—') + ' · ' + esc(MODE_TEXT[o.mode] || o.mode || '—') + ' · ' + esc(STATUS_TEXT[o.taskStatus] || o.taskStatus || '—') + (o.requestId ? ' · <span class="v2m-muted">request_id ' + esc(String(o.requestId).slice(0, 8)) + '…</span>' : '')));
  h.push(kv('完成时间', (o.finishedAt ? esc(fmtTime(o.finishedAt)) : '—') + res));
  if (st === 'deleted') h.push(kv('删除时间', esc(fmtTime(o.deletedAt))));
  h.push('</div>');
  if (st === 'deleted') h.push('<div class="v2m-muted v2m-tos-note">已删除：对象已从 TOS 移除，本机转写结果保留；不会再生成链接。</div>');
  else if (st === 'blocked') h.push('<div class="v2m-tos-note v2m-tos-err">不可删除：' + esc(o.reason || '') + '<br><span class="v2m-muted">删除前必须确认本机已有该任务的转写结果（原始 JSON 与输出文件），避免删除后无法使用、需要重新上传并付费。</span></div>');
  else if (o.warning) h.push('<div class="v2m-tos-note v2m-tos-warn">注意：' + esc(o.warning) + '</div>');
  if (st !== 'deleted') {
    h.push('<div class="v2m-tos-link">');
    h.push('<div class="v2m-tos-link-row"><span class="v2m-tos-k">24 小时链接</span>' + (link && link.url ? '<button type="button" class="v2m-btn" data-tos-copy="1">复制链接</button>' : '<button type="button" class="v2m-btn" disabled>复制链接</button>') +
      '<span class="v2m-muted">' + (link && link.expiresAt ? '有效至 ' + esc(fmtTime(link.expiresAt)) : '') + '</span></div>');
    if (!link) h.push('<div class="v2m-muted v2m-tos-url">正在生成链接…</div>');
    else if (link.error) h.push('<div class="v2m-tos-err v2m-tos-url">无法生成链接：' + esc(link.error) + '</div>');
    else {
      const u = String(link.url || '');
      h.push('<code class="v2m-tos-url" title="' + esc(u) + '">' + esc(u.length > 110 ? u.slice(0, 110) + '…' : u) + '</code>');
      h.push('<div class="v2m-muted v2m-tos-note">预签名 GET 链接由你的 TOS 密钥在本机生成，24 小时内任何拿到链接的人都能打开这段音频，请勿外传；过期后重新选中对象即可生成新链接。</div>');
    }
    h.push('</div>');
  }
  h.push('<div class="v2m-tos-actions">');
  if (o.resultMd && st !== 'deleted') h.push('<button type="button" class="v2m-btn" data-tos-md="' + esc(o.resultMd) + '" title="' + esc(o.resultMd) + '">预览结果（md）</button>');
  if (st === 'deletable') h.push('<button type="button" class="v2m-btn danger" data-tos-del-one="' + esc(o.key) + '">删除此对象</button>');
  h.push('</div>');
  $('v2mTosDetail').innerHTML = h.join('');
}

async function deleteKeys(rawKeys) {
  const keys = (rawKeys || []).filter(k => stateOf(all().find(o => o.key === k) || {}) === 'deletable');
  if (!keys.length) { toast('没有可删除的对象（只删除本机已有结果的未删除对象）'); return; }
  const live = all().filter(o => stateOf(o) !== 'deleted');
  const n = keys.length;
  const m = live.filter(o => stateOf(o) !== 'deletable').length;
  const buckets = Array.from(new Set(keys.map(k => (all().find(x => x.key === k) || {}).bucket).filter(Boolean))).join('、');
  const bytes = keys.reduce((a, k) => a + ((all().find(x => x.key === k) || {}).size || 0), 0);
  const msg = keys.length === 1
    ? '删除 TOS 对象 ' + keys[0] + '（' + fmtSize(bytes) + '）？\n已核对：本机已有该任务的转写结果。删除后若再需要同一音频的结果，需要重新上传并付费。TOS 桶 ' + (buckets || '（未知）') + '。'
    : '已核对：' + n + ' 个对象对应的转写结果都在本机' + (m ? '；另有 ' + m + ' 个（未勾选）因本地结果缺失不会删除' : '') + '。删除后若再需要同一音频的结果，需要重新上传并付费。\n将删除桶 ' + (buckets || '（未知）') + ' 中 ' + n + ' 个对象（' + fmtSize(bytes) + '）。确定？';
  if (!(await confirmV2m(msg, '删除 ' + n + ' 个'))) return;
  $('v2mTosDel').disabled = true;
  try {
    const r = await postJson('/api/voice2md/tos-delete', { keys });
    toast('TOS 删除：成功 ' + r.deleted.length + '，跳过 ' + r.skipped.length + '，失败 ' + r.failed.length + (r.failed.length ? '（' + r.failed[0].reason + '）' : ''), 6000);
    keys.forEach(k => S.tosSel.delete(k));
    S.tos = r.list;
    render();
    if (S.tosKey) selectTos(S.tosKey, true);
  } catch (e) {
    toast('删除失败：' + (e.message || e));
  } finally { $('v2mTosDel').disabled = !S.tosSel.size; }
}
