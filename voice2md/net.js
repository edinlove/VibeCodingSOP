// 2026-12-27 第 8 批 D-1：大模型调用来源判定（远程访问档位 A，用户 15:40 确认）。
// 档位：local = 只允许本机（回环 + 本机网卡 IP）；lan = + 局域网 / 虚拟局域网（默认）；public = 不限（含公网）。
// 纯函数，便于测试；不访问网络。
'use strict';
const os = require('os');

function normalizeIp(ip) {
  let s = String(ip === undefined || ip === null ? '' : ip).trim().toLowerCase();
  if (!s) return '';
  const pct = s.indexOf('%');
  if (pct >= 0) s = s.slice(0, pct);            // fe80::1%eth0
  if (/^\[.*\]$/.test(s)) s = s.slice(1, -1);    // [::1]
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/.test(s)) s = s.slice(7);
  return s;
}
function ipv4ToInt(ip) {
  const p = String(ip || '').split('.');
  if (p.length !== 4) return -1;
  let n = 0;
  for (const x of p) { if (!/^\d{1,3}$/.test(x)) return -1; const v = Number(x); if (v > 255) return -1; n = n * 256 + v; }
  return n;
}
function inV4(ip, base, bits) {
  const a = ipv4ToInt(ip), b = ipv4ToInt(base);
  if (a < 0 || b < 0) return false;
  if (bits <= 0) return true;
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  return ((a & mask) >>> 0) === ((b & mask) >>> 0);
}
function isV4(ip) { return ipv4ToInt(ip) >= 0; }
function firstHextet(ip) { const p = String(ip || '').split(':'); return parseInt(p[0] || '0', 16) || 0; }
function isV6Loopback(ip) { return ip === '::1' || ip === '0:0:0:0:0:0:0:1'; }
function isV6LinkLocal(ip) { const h = firstHextet(ip); return h >= 0xfe80 && h <= 0xfebf; }
function isV6Ula(ip) { const h = firstHextet(ip); return h >= 0xfc00 && h <= 0xfdff; }
function isTailscaleV6(ip) { return /^fd7a:115c:a1e0:/.test(ip); }

// 分类：loopback（127/8、::1）→ local-ip（本机网卡）→ tailscale（100.64/10、fd7a:115c:a1e0::/48）→ private（10/8、172.16/12、192.168/16、169.254/16、fe80::/10、fc00::/7）→ public
function classifyClient(ip, localAddresses) {
  const s = normalizeIp(ip);
  if (!s) return 'loopback'; // 与本项目其它地方一致：拿不到来源时按本机处理
  const locals = localAddresses instanceof Set ? localAddresses : new Set(Array.from(localAddresses || []).map(normalizeIp));
  if (isV4(s)) {
    if (inV4(s, '127.0.0.0', 8)) return 'loopback';
    if (locals.has(s)) return 'local-ip';
    if (inV4(s, '100.64.0.0', 10)) return 'tailscale';
    if (inV4(s, '10.0.0.0', 8) || inV4(s, '172.16.0.0', 12) || inV4(s, '192.168.0.0', 16) || inV4(s, '169.254.0.0', 16)) return 'private';
    return 'public';
  }
  if (s.includes(':')) {
    if (isV6Loopback(s)) return 'loopback';
    if (locals.has(s)) return 'local-ip';
    if (isTailscaleV6(s)) return 'tailscale';
    if (isV6LinkLocal(s) || isV6Ula(s)) return 'private';
    return 'public';
  }
  return 'public';
}
function localAddresses() {
  const out = new Set();
  try {
    const nis = os.networkInterfaces() || {};
    for (const k of Object.keys(nis)) for (const a of (nis[k] || [])) if (a && a.address) out.add(normalizeIp(a.address));
  } catch (_) { /* 忽略 */ }
  return out;
}
const REMOTE_MODES = ['local', 'lan', 'public'];
const REMOTE_LABELS = {
  local: '仅本机（127.0.0.1 / 本机网卡 IP）',
  lan: '本机 + 局域网（含 Tailscale；公网拒绝）',
  public: '不限（含公网，请自行确保网络环境安全）',
};
function normalizeLlmConfig(o) {
  const x = o || {};
  const int = (v, def, min, max) => { const n = parseInt(v, 10); return isFinite(n) ? Math.max(min, Math.min(max, n)) : def; };
  const ratio = Number(x.contextRatio);
  return {
    remote: REMOTE_MODES.includes(x.remote) ? x.remote : 'lan',
    segmentChars: int(x.segmentChars, 60000, 5000, 400000),
    timeoutSeconds: int(x.timeoutSeconds, 300, 30, 1800),
    concurrency: int(x.concurrency, 1, 1, 4),
    contextRatio: isFinite(ratio) && ratio >= 0.1 && ratio <= 0.9 ? Math.round(ratio * 100) / 100 : 0.5,
  };
}
function isAllowed(category, cfg) {
  const c = normalizeLlmConfig(cfg);
  const set = c.remote === 'public' ? ['loopback', 'local-ip', 'tailscale', 'private', 'public'] : c.remote === 'lan' ? ['loopback', 'local-ip', 'tailscale', 'private'] : ['loopback', 'local-ip'];
  if (set.includes(category)) return { allowed: true, reason: '' };
  const reason = c.remote === 'local'
    ? '设置“仅本机”时只允许本机调用大模型（设置 → 配置 → 大模型调用）'
    : '公网地址默认不允许调用大模型（设置 → 配置 → 大模型调用 可改为“不限”）';
  return { allowed: false, reason };
}
module.exports = { normalizeIp, classifyClient, localAddresses, isAllowed, normalizeLlmConfig, REMOTE_MODES, REMOTE_LABELS };
