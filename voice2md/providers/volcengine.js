// 火山引擎 语音识别（SeedASR）适配器：逻辑逐项对应 Python 原版 volc_asr/core.py。
// 标准版 /submit /query；闲时版 /idle/submit /idle/query；业务状态码在响应头 X-Api-Status-Code。
'use strict';
const crypto = require('crypto');
const path = require('path');
const audio = require('../audio');
const tos = require('../tos');
const format = require('../format');

const BASE_URL = 'https://openspeech.bytedance.com/api/v3/auc/bigmodel';
const ENDPOINTS = {
  standard: { submit: BASE_URL + '/submit', query: BASE_URL + '/query' },
  idle: { submit: BASE_URL + '/idle/submit', query: BASE_URL + '/idle/query' },
};
const KEY_PREFIX = 'voice2md/';
const PRESIGN_EXPIRES = 86400;

function baseUrl(account) { return (account && account.settings && account.settings.endpoints && account.settings.endpoints.baseUrl) || BASE_URL; }
function endpoints(account, mode) {
  const b = String(baseUrl(account)).replace(/\/+$/, '');
  if (b !== BASE_URL) return mode === 'idle' ? { submit: b + '/idle/submit', query: b + '/idle/query' } : { submit: b + '/submit', query: b + '/query' };
  return ENDPOINTS[mode] || ENDPOINTS.standard;
}
function storageOf(account) {
  const s = ((account && account.secrets && account.secrets.storage) || {});
  const ov = account && account.settings && account.settings.endpoints && account.settings.endpoints.tosEndpointOverride;
  return { endpoint: ov || s.endpoint, bucket: s.bucket, region: s.region || 'cn-beijing', accessKey: s.accessKey, secretKey: s.secretKey };
}
function headers(apiKey, resourceId, requestId, submit) {
  const h = { 'Content-Type': 'application/json', 'X-Api-Key': apiKey, 'X-Api-Resource-Id': resourceId || 'volc.seedasr.auc', 'X-Api-Request-Id': requestId };
  if (submit) h['X-Api-Sequence'] = '-1';
  return h;
}
function guessFormat(url) {
  const lower = String(url || '').toLowerCase();
  for (const f of ['mp3', 'wav', 'ogg', 'm4a']) if (lower.includes('.' + f)) return f;
  return 'mp3';
}
// 2026-12-26 第 5 轮：识别选项可配置（ddc / ssd 由任务记录带入；缺省 = 原固定值 itn/punc/ddc 开、ssd 300）
function buildPayload(url, fmt, hotwords, summary, asr) {
  const o = Object.assign({ itn: true, punc: true, ddc: true, ssd: '300' }, asr || {});
  const request = {
    model_name: 'bigmodel', enable_itn: o.itn !== false, enable_punc: o.punc !== false, enable_ddc: o.ddc !== false,
    enable_speaker_info: true, show_utterances: true, ssd_version: String(o.ssd) === '200' ? '200' : '300',
  };
  const ctx = {};
  if (hotwords && hotwords.length) ctx.hotwords = hotwords.map(w => ({ word: w }));
  if (summary) { ctx.context_type = 'dialog_ctx'; ctx.context_data = [{ text: summary }]; }
  if (Object.keys(ctx).length) request.corpus = { context: JSON.stringify(ctx) };
  return { user: { uid: 'vcsop_voice2md' }, audio: { format: fmt || guessFormat(url), url }, request };
}
async function httpJson(url, body, h, timeoutMs) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs || 30000);
  try {
    const r = await fetch(url, { method: 'POST', headers: h, body: JSON.stringify(body || {}), signal: ctl.signal });
    const text = await r.text();
    let json = {};
    if (text.trim()) { try { json = JSON.parse(text); } catch (_) { json = { raw: text.slice(0, 500) }; } }
    const get = n => (r.headers && r.headers.get) ? (r.headers.get(n) || '') : '';
    return { http: r.status, code: get('x-api-status-code'), message: get('x-api-message'), logid: get('x-tt-logid'), body: json, text };
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('请求超时（' + Math.round((timeoutMs || 30000) / 1000) + ' 秒）');
    throw new Error('网络错误：' + (e && e.message || e));
  } finally { clearTimeout(t); }
}
function detail(r) { let d = '[' + (r.code || ('HTTP ' + r.http)) + '] ' + (r.message || ''); if (r.logid) d += ' (logid: ' + r.logid + ')'; return d; }
async function submitTask(audioUrl, account, fmt, hotwords, summary, mode, asr) {
  const requestId = crypto.randomUUID();
  const ep = endpoints(account, mode);
  const r = await httpJson(ep.submit, buildPayload(audioUrl, fmt, hotwords, summary, asr), headers(account.secrets.apiKey, account.settings.resourceId, requestId, true), 60000);
  if (!r.code) throw new Error('提交失败：HTTP ' + r.http + (r.text ? ' ' + r.text.slice(0, 200) : '') + '（无 X-Api-Status-Code）');
  if (r.code !== '20000000') throw new Error('提交失败：' + detail(r));
  return requestId;
}
async function queryTask(account, requestId, mode) {
  const ep = endpoints(account, mode);
  const r = await httpJson(ep.query, {}, headers(account.secrets.apiKey, account.settings.resourceId, requestId, false), 30000);
  if (!r.code) throw new Error('查询失败：HTTP ' + r.http + (r.text ? ' ' + r.text.slice(0, 200) : '') + '（无 X-Api-Status-Code）');
  return r;
}
function stateOf(code) {
  if (code === '20000000') return 'done';
  if (code === '20000001' || code === '20000002') return 'running';
  if (code === '20000003') return 'silent';
  return 'failed';
}
// 沿用 Python get_retry_advice 对照表
function retryAdvice(status, error) {
  const err = String(error || '');
  if (status === 'done' || status === 'cached' || status === 'completed') return '-';
  if (err.includes('20000003')) return '无需重试（静音音频）';
  if (err.includes('45000151')) return '无需重试（格式不支持，已自动转码仍失败）';
  if (err.includes('401') || err.includes('鉴权') || err.includes('API Key')) return '检查 API Key 后强制重试';
  if (status === 'timeout') return '建议强制重试';
  if (/50[023]/.test(err)) return '服务端错误，建议稍后强制重试';
  return '建议强制重试';
}
// 上传本地音频到 TOS，返回 {url, key}
async function uploadLocal(ctx, account, file, onProgress) {
  const st = storageOf(account);
  const ext = audio.extOf(file);
  const key = KEY_PREFIX + crypto.randomBytes(16).toString('hex') + ext;
  await tos.putFile(st, key, file, onProgress);
  return { url: tos.presignGet(st, key, PRESIGN_EXPIRES), key };
}
// 提交前准备音频：mp3/wav/ogg 直传；m4a 先直传；aac/amr/spx 先转 mp3
async function prepare(ctx, file, audioSha) {
  const kind = audio.classify(file);
  if (kind === 'direct') return { file, fmt: audio.extOf(file).slice(1), m4aDirect: false, converted: null };
  if (kind === 'm4a') return { file, fmt: 'm4a', m4aDirect: true, converted: null };
  const ff = audio.resolveFfmpeg(ctx.ffmpegPath);
  const dst = path.join(ctx.tmpDir, (audioSha || path.basename(file)) + '.mp3');
  if (ctx.onState) ctx.onState('transcoding');
  await audio.transcode(ff.ffmpeg, ff.ffprobe, file, dst);
  return { file: dst, fmt: 'mp3', m4aDirect: false, converted: dst };
}
async function submit(ctx, account, job) {
  const prep = await prepare(ctx, job.file, job.audioSha);
  try {
    if (ctx.onState) ctx.onState('uploading');
    const up = await uploadLocal(ctx, account, prep.file, job.onUploadProgress);
    const requestId = await submitTask(up.url, account, prep.fmt, job.hotwords, job.summary, job.mode, job.asrOptions);
    return { requestId, storageKey: up.key, converted: prep.converted };
  } catch (e) {
    if (prep.m4aDirect && String(e && e.message).includes('45000151')) {
      // m4a 被拒 → 转 mp3 重试（Python 同逻辑）
      const ff = audio.resolveFfmpeg(ctx.ffmpegPath);
      const dst = path.join(ctx.tmpDir, (job.audioSha || path.basename(job.file)) + '.mp3');
      if (ctx.onState) ctx.onState('transcoding');
      await audio.transcode(ff.ffmpeg, ff.ffprobe, job.file, dst);
      if (ctx.onState) ctx.onState('uploading');
      const up = await uploadLocal(ctx, account, dst, job.onUploadProgress);
      const requestId = await submitTask(up.url, account, 'mp3', job.hotwords, job.summary, job.mode, job.asrOptions);
      return { requestId, storageKey: up.key, converted: dst };
    }
    throw e;
  }
}
// 不付费的连通与鉴权：TOS HeadBucket + 假 request_id 查询（404 而非 401 = 鉴权有效）
async function testAccount(account) {
  const st = storageOf(account);
  const out = { tos: null, auth: null, ok: false };
  try { out.tos = await tos.headBucket(st); } catch (e) { out.tos = { ok: false, message: 'TOS 连接失败：' + (e && e.message || e) }; }
  try {
    const r = await queryTask(account, crypto.randomUUID(), 'standard');
    const bad = r.code.startsWith('401') || /signature|鉴权|Access Denied/i.test(r.message || '');
    out.auth = { ok: !bad, code: r.code, message: bad ? ('鉴权失败：' + detail(r)) : ('鉴权有效（查询返回 ' + r.code + '）') };
  } catch (e) { out.auth = { ok: false, code: null, message: '识别接口连接失败：' + (e && e.message || e) }; }
  out.ok = !!(out.tos && out.tos.ok && out.auth && out.auth.ok);
  out.message = out.ok ? 'TOS 连通、鉴权有效' : [out.tos && !out.tos.ok ? out.tos.message : '', out.auth && !out.auth.ok ? out.auth.message : ''].filter(Boolean).join('；');
  return out;
}
function formatResult(raw, fmt, meta) { return format.formatResult(raw, fmt, meta); }
function cleanStorage(account, keys) {
  const st = storageOf(account);
  return Promise.all((keys || []).map(async k => {
    if (!String(k).startsWith(KEY_PREFIX)) return { key: k, ok: false, message: '不是 VCSOP 上传的对象，跳过' };
    try { const r = await tos.deleteObject(st, k); return Object.assign({ key: k }, r); } catch (e) { return { key: k, ok: false, message: e && e.message || String(e) }; }
  }));
}
module.exports = {
  id: 'volcengine-seedasr', kind: 'asr', name: '火山引擎 SeedASR', KEY_PREFIX, BASE_URL, PRESIGN_EXPIRES,
  capabilities: {
    storage: 'tos-s3',
    modes: [
      { id: 'standard', name: '标准版', maxWaitHours: 3, diarization: 'good', note: '3 小时内返回；服务端后台轮询（关页面不中断）' },
      { id: 'idle', name: '闲时版', maxWaitHours: 24, diarization: 'poor', redNote: '说话人分离实测不准确（2 分钟测试 1061 句里 1058 句归为同一说话人），只适合只要文字、不需要区分说话人的场合' },
    ],
    formats: ['md', 'txt', 'srt', 'lrc', 'json'],
    ext: audio.AUDIO_EXTS.map(e => e.slice(1)),
  },
  requiresStorage: true,
  submit, queryTask, stateOf, retryAdvice, testAccount, formatResult, cleanStorage,
  storageOf, endpoints, buildPayload, guessFormat,
};
