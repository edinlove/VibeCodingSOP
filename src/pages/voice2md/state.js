// 2026-12-26 voice2md 一期：页面状态与通用工具（与 src/pages/slide/state.js、deckscript 同款）。
// 写接口一律带 x-vcsop-voice2md: 1（Origin 由浏览器自动带）；GET 不需要头。
export const S = {
  tab: 'trans',
  status: null,            // GET /api/voice2md/status
  accounts: [],            // GET /api/accounts（publicView，无明文密钥）
  accountDefaults: {},
  accountId: '',
  scan: null,              // POST /api/voice2md/scan
  scanDir: '',
  sel: new Set(),          // 已勾选音频的 rel（课程/文件名 或 单文件名）
  collapsed: new Set(),    // 折叠的课程 rel
  // 2026-12-26 第 5 轮：asrOptions 识别选项（ddc / ssd 可改，itn / punc 固定开），保存到 config.json
  cfg: { mode: 'idle', formats: ['md'], force: false, workers: 3, timeout: 1800, asrOptions: { itn: true, punc: true, ddc: true, ssd: '300' } },
  cfgOpen: false,
  dirCollapsed: false,
  tasks: null,             // GET /api/voice2md/tasks
  taskTimer: null,
  taskSig: '',
  prevRunning: 0,
  records: { page: 1, limit: 30, account: 'all', format: 'all', status: 'all', q: '', total: 0, items: [], key: null, file: null, files: [] },
  tos: null,               // GET /api/voice2md/tos
  tosSel: new Set(),
  // 2026-12-26 三期（第 7 项）：页签 ③ TOS 对象（分页/筛选/选中/链接）
  tosPage: 1, tosLimit: 30, tosQ: '', tosFilter: 'all', tosKey: null, tosLink: null,
  busy: false
};
export const ACTIVE = ['queued', 'uploading', 'transcoding', 'submitted', 'polling'];
export const RETRYABLE = ['failed', 'timeout', 'cancelled', 'interrupted', 'orphaned'];
export const STATUS_TEXT = {
  queued: '排队中', uploading: '上传中', transcoding: '转码中', submitted: '已提交', polling: '轮询中',
  done: '完成', failed: '失败', timeout: '超时', cancelled: '已取消', interrupted: '中断（服务重启）', orphaned: '账户已删除'
};
export const MODE_TEXT = { idle: '闲时版', standard: '标准版' };
export function $(id) { return document.getElementById(id); }
export function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
let toastTimer = null;
export function toast(msg, ms) {
  const el = $('toastMsg');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2800);
}
export function setStatus(msg, isErr) {
  const el = $('v2mStatus');
  if (!el) return;
  el.textContent = msg || '';
  el.title = msg || '';
  el.classList.toggle('is-err', !!isErr);
}
export const IN_FRAME = window.self !== window.top;
export function postToParent(msg) {
  if (!IN_FRAME) return false;
  try { window.parent.postMessage(msg, '*'); return true; } catch (_) { return false; }
}
export async function readJson(url, init) {
  const res = await fetch(url, Object.assign({ cache: 'no-store' }, init || {}));
  let data = null;
  try { data = await res.json(); } catch (_) { data = null; }
  if (!res.ok) throw new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
  return data;
}
export const V2M_HEADER = { 'x-vcsop-voice2md': '1' };
export async function postJson(url, body, headers) {
  const res = await fetch(url, {
    method: 'POST', cache: 'no-store',
    headers: Object.assign({ 'Content-Type': 'application/json' }, V2M_HEADER, headers || {}),
    body: JSON.stringify(body == null ? {} : body)
  });
  let data = null;
  try { data = await res.json(); } catch (_) { data = null; }
  if (!res.ok) { const e = new Error((data && (data.message || data.error)) || ('HTTP ' + res.status)); e.status = res.status; throw e; }
  return data;
}
export function fmtSize(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}
export function fmtTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d)) return String(iso);
  const p = n => (n < 10 ? '0' : '') + n;
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
export function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = n => (n < 10 ? '0' : '') + n;
  return p(Math.floor(s / 3600)) + ':' + p(Math.floor((s % 3600) / 60)) + ':' + p(s % 60);
}
export function extOf(name) { const m = /\.([a-z0-9]+)$/i.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; }
export function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
// 账户“缺哪些凭据”（与 voice2md/accounts.js missing() 对应；只用 publicView 字段）
export function missingOf(a) {
  const out = [];
  const sc = a.secretsConfigured || {};
  if (!sc.apiKey) out.push('API Key');
  if (!a.storage || !a.storage.endpoint) out.push('TOS Endpoint');
  if (!a.storage || !a.storage.bucket) out.push('TOS Bucket');
  if (!sc.accessKey) out.push('TOS Access Key');
  if (!sc.secretKey) out.push('TOS Secret Key');
  return out;
}
export function usableAccounts() {
  return S.accounts.filter(a => a.kind === 'asr' && a.enabled && !missingOf(a).length);
}
export function accountOf(id) { return S.accounts.find(a => a.id === id) || null; }
export function providerOf(type) {
  return ((S.status && S.status.providers) || []).find(p => p.id === type) || null;
}
export function typeName(type) {
  const t = ((S.status && S.status.providers) || []).find(p => p.id === type);
  return t ? t.name : type;
}
// 二次确认框（Promise<boolean>）
let confirmResolve = null;
export function confirmV2m(msg, okText) {
  const ov = $('v2mConfirm');
  $('v2mConfirmMsg').textContent = msg;
  $('v2mConfirmYes').textContent = okText || '确定';
  ov.style.display = 'flex';
  setTimeout(() => $('v2mConfirmYes').focus(), 0);
  return new Promise(resolve => { confirmResolve = resolve; });
}
export function closeConfirm(ok) {
  const ov = $('v2mConfirm');
  if (!ov || ov.style.display === 'none') return false;
  ov.style.display = 'none';
  const r = confirmResolve; confirmResolve = null;
  if (r) r(!!ok);
  return true;
}
export function isConfirmOpen() { const o = $('v2mConfirm'); return !!o && o.style.display !== 'none'; }
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (_) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    ta.remove(); return ok;
  }
}
export function openSettingsApi(accountId) {
  if (postToParent({ type: 'VOICE2MD_OPEN_SETTINGS_API', accountId: accountId || '' })) return;
  toast('新标签页模式：请打开 ' + location.origin + '/ → 设置 → 大模型API', 6000);
}
