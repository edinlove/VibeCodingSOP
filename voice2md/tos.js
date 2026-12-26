// 火山引擎 TOS（S3 兼容）零依赖客户端：SigV4 预签名 GET / PUT / DELETE / HEAD（Q6 N1）。
// 识别 API 只收公网 URL，本地音频先上传到桶，再把 24 小时有效的预签名 URL 交给识别 API。
'use strict';
const crypto = require('crypto');
const fs = require('fs');

const EMPTY_SHA = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
function hmac(key, data) { return crypto.createHmac('sha256', key).update(data, 'utf8').digest(); }
function sha256hex(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex'); }
function amzDates(d) {
  const iso = (d || new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return { amz: iso, day: iso.slice(0, 8) };
}
function encodeKey(key) { return String(key).split('/').map(encodeURIComponent).map(s => s.replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())).join('/'); }
function encodeQuery(q) { return Object.keys(q).sort().map(k => encodeURIComponent(k) + '=' + encodeURIComponent(q[k])).join('&'); }
function signingKey(secret, day, region, service) {
  const kDate = hmac('AWS4' + secret, day);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}
function endpointHost(endpoint) {
  let u;
  try { u = new URL(/^[a-z]+:\/\//i.test(endpoint) ? endpoint : 'https://' + endpoint); }
  catch (_) { throw new Error('TOS Endpoint 格式不正确：' + endpoint); }
  return { proto: u.protocol || 'https:', host: u.host };
}
function baseUrl(storage, key) {
  const ep = endpointHost(storage.endpoint);
  return ep.proto + '//' + storage.bucket + '.' + ep.host + '/' + (key ? encodeKey(key) : '');
}
function regionOf(storage) { return storage.region || 'cn-beijing'; }
// 预签名 GET：q-sdk 风格（与 boto3 generate_presigned_url 等价的 SigV4 查询串）
function presignGet(storage, key, expiresIn, now) {
  const { amz, day } = amzDates(now);
  const region = regionOf(storage);
  const host = storage.bucket + '.' + endpointHost(storage.endpoint).host;
  const q = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': storage.accessKey + '/' + day + '/' + region + '/s3/aws4_request',
    'X-Amz-Date': amz,
    'X-Amz-Expires': String(expiresIn || 86400),
    'X-Amz-SignedHeaders': 'host',
  };
  const canonical = ['GET', '/' + encodeKey(key), encodeQuery(q), 'host:' + host + '\n', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const scope = day + '/' + region + '/s3/aws4_request';
  const sts = ['AWS4-HMAC-SHA256', amz, scope, sha256hex(canonical)].join('\n');
  const sig = crypto.createHmac('sha256', signingKey(storage.secretKey, day, region, 's3')).update(sts, 'utf8').digest('hex');
  const ep = endpointHost(storage.endpoint);
  return ep.proto + '//' + host + '/' + encodeKey(key) + '?' + encodeQuery(q) + '&X-Amz-Signature=' + sig;
}
// 头部签名的普通请求（PUT / DELETE / HEAD）
async function request(storage, method, key, opts) {
  const o = opts || {};
  const { amz, day } = amzDates(o.now);
  const region = regionOf(storage);
  const ep = endpointHost(storage.endpoint);
  const host = storage.bucket + '.' + ep.host;
  const hash = o.body ? crypto.createHash('sha256').update(o.body).digest('hex') : EMPTY_SHA;
  const headers = Object.assign({}, o.headers || {}, { host, 'x-amz-date': amz, 'x-amz-content-sha256': hash });
  const signedList = Object.keys(headers).map(k => k.toLowerCase()).sort();
  const canonHeaders = signedList.map(k => k + ':' + String(headers[k]).trim().replace(/\s+/g, ' ') + '\n').join('');
  const canonical = [method, '/' + encodeKey(key), '', canonHeaders, signedList.join(';'), hash].join('\n');
  const scope = day + '/' + region + '/s3/aws4_request';
  const sts = ['AWS4-HMAC-SHA256', amz, scope, sha256hex(canonical)].join('\n');
  const sig = crypto.createHmac('sha256', signingKey(storage.secretKey, day, region, 's3')).update(sts, 'utf8').digest('hex');
  const auth = 'AWS4-HMAC-SHA256 Credential=' + storage.accessKey + '/' + scope + ', SignedHeaders=' + signedList.join(';') + ', Signature=' + sig;
  const url = ep.proto + '//' + host + '/' + (key ? encodeKey(key) : '');
  const sendHeaders = Object.assign({}, headers, { Authorization: auth });
  delete sendHeaders.host; // fetch 会按 URL 自动带 Host 头（签名里的 host 与实际一致）
  const res = await fetchImpl()(url, { method, headers: sendHeaders, body: o.body || undefined, signal: o.signal });
  return { status: res.status, ok: res.ok, headers: res.headers, text: async () => (await res.text()).slice(0, 500) };
}
let fetchOverride = null;
function fetchImpl() { return fetchOverride || globalThis.fetch; }
function setFetch(f) { fetchOverride = f || null; }
async function headBucket(storage) {
  // 桶级 HEAD：path '/'（不签桶名之外的 key）
  const r = await request(storage, 'HEAD', '', {});
  if (r.status === 200 || r.status === 403 || r.status === 404) {
    if (r.status === 403) return { ok: false, status: 403, message: '桶存在但凭据无权访问（检查 AccessKey/SecretKey 或桶权限）' };
    if (r.status === 404) return { ok: false, status: 404, message: '桶不存在：' + storage.bucket };
    return { ok: true, status: 200, message: '桶可访问' };
  }
  return { ok: false, status: r.status, message: 'HeadBucket 返回 HTTP ' + r.status };
}
function putFile(storage, key, file, onProgress) {
  return new Promise((resolve, reject) => {
    fs.readFile(file, (err, buf) => {
      if (err) return reject(new Error('读取音频失败：' + err.message));
      request(storage, 'PUT', key, { body: buf, headers: { 'content-type': mimeOf(file) } })
        .then(r => {
          if (r.ok) { if (onProgress) onProgress(1); resolve(); }
          else r.text().then(t => reject(new Error('TOS 上传失败：HTTP ' + r.status + (t ? ' ' + t : '')))).catch(() => reject(new Error('TOS 上传失败：HTTP ' + r.status)));
        })
        .catch(e => reject(new Error('TOS 上传失败（网络）：' + (e && e.message || e))));
    });
  });
}
function mimeOf(file) {
  const f = String(file).toLowerCase();
  if (f.endsWith('.mp3')) return 'audio/mpeg';
  if (f.endsWith('.wav')) return 'audio/wav';
  if (f.endsWith('.ogg')) return 'audio/ogg';
  if (f.endsWith('.m4a')) return 'audio/mp4';
  return 'application/octet-stream';
}
async function deleteObject(storage, key) {
  const r = await request(storage, 'DELETE', key, {});
  return { ok: r.ok || r.status === 404, status: r.status, message: r.ok ? '已删除' : (r.status === 404 ? '对象已不存在' : 'HTTP ' + r.status) };
}
async function headObject(storage, key) {
  const r = await request(storage, 'HEAD', key, {});
  return { exists: r.status === 200, status: r.status };
}
module.exports = { presignGet, putFile, deleteObject, headObject, headBucket, setFetch, encodeKey, amzDates, signingKey, sha256hex, endpointHost, EMPTY_SHA };
