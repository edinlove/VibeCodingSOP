// 2026-12-26 plab 一期 B：Python 语义兼容工具。
// qflab 原引擎（Python 3）的移植版要与原输出逐字一致，因此这里复刻 str.strip/splitlines、
// posixpath.normpath/join/dirname、int() 解析与 html.unescape 等与 JS 默认行为不同的细节。
'use strict';
const crypto = require('crypto');

// Python str.isspace() 的字符集合（比 JS \s 多 \x1c-\x1f、\x85，少 \uFEFF）
const PY_WS = '\\t\\n\\v\\f\\r\\x1c-\\x1f\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const WS_RUN = new RegExp('[' + PY_WS + ']+', 'gu');
const WS_L = new RegExp('^[' + PY_WS + ']+', 'gu');
const WS_R = new RegExp('[' + PY_WS + ']+$', 'gu');
const LINE_RE = /\r\n|[\r\n\v\f\x1c\x1d\x1e\x85\u2028\u2029]/g;

function strip(s) { return String(s == null ? '' : s).replace(WS_L, '').replace(WS_R, ''); }
function lstrip(s) { return String(s == null ? '' : s).replace(WS_L, ''); }
function rstrip(s) { return String(s == null ? '' : s).replace(WS_R, ''); }
function stripChars(s, chars) {
  // Python str.strip(chars)：从两端去掉 chars 中任意字符
  let a = 0, b = s.length;
  while (a < b && chars.indexOf(s[a]) >= 0) a++;
  while (b > a && chars.indexOf(s[b - 1]) >= 0) b--;
  return s.slice(a, b);
}
// Python str.splitlines(keepends)：在 \r \n \r\n \v \f \x1c-\x1e \x85 \u2028 \u2029 处分行
function splitlines(s, keepends) {
  const out = [];
  if (!s) return out;
  let last = 0;
  LINE_RE.lastIndex = 0;
  let m;
  while ((m = LINE_RE.exec(s)) !== null) {
    const end = m.index + m[0].length;
    out.push(keepends ? s.slice(last, end) : s.slice(last, m.index));
    last = end;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
// Python len()：按 Unicode 码点计数
function pyLen(s) { let n = 0; for (const _ of s) n++; return n; }
function pySlice(s, n) { let i = 0, out = ''; for (const ch of s) { if (i >= n) break; out += ch; i++; } return out; }
function pyRStrip(s) { return rstrip(s); }

// posixpath
function dirname(p) {
  p = String(p || '');
  const i = p.lastIndexOf('/') + 1;
  let head = p.slice(0, i);
  if (head && !/^\/+$/.test(head)) head = head.replace(/\/+$/, '');
  return head;
}
function join(parts) {
  let path = '';
  for (const raw of parts) {
    const p = String(raw == null ? '' : raw);
    if (p.startsWith('/')) { path = p; continue; }
    if (p) path = path ? path + '/' + p : p;
  }
  return path;
}
function normpath(p) {
  p = String(p == null ? '' : p);
  if (p === '') return '.';
  let initialSlashes = p.startsWith('/');
  if (initialSlashes && p.startsWith('//') && !p.startsWith('///')) initialSlashes = 2;
  const newComps = [];
  for (const comp of p.split('/')) {
    if (comp === '' || comp === '.') continue;
    if (comp !== '..' || (!initialSlashes && !newComps.length) || (newComps.length && newComps[newComps.length - 1] === '..')) {
      newComps.push(comp);
    } else if (newComps.length) {
      newComps.pop();
    }
  }
  let out = newComps.join('/');
  if (initialSlashes) out = '/'.repeat(initialSlashes) + out;
  return out || '.';
}
function basename(p) { return String(p || '').split('/').pop(); }
// Python os.path.splitext：以点开头的文件名不算扩展名（'.md' → ''，'.a.md' → '.md'）
function extname(name) {
  const b = String(name || '');
  const sep = b.lastIndexOf('.');
  if (sep < 0) return '';
  const front = b.slice(0, sep);
  let i = front.length - 1;
  while (i >= 0 && front[i] === '.') i--;
  if (i < 0) return '';
  return b.slice(sep);
}

// Python int(str)：允许两端空白与正负号；不是整数返回 null
function pyInt(s) {
  const t = strip(s);
  return /^[+-]?\d+$/.test(t) ? parseInt(t, 10) : null;
}

// Python sorted(str) / json sort_keys=True：按 Unicode 码点比较
function cmpCodePoints(a, b) {
  const A = Array.from(a), B = Array.from(b);
  const n = Math.min(A.length, B.length);
  for (let i = 0; i < n; i++) {
    const x = A[i].codePointAt(0), y = B[i].codePointAt(0);
    if (x !== y) return x < y ? -1 : 1;
  }
  return A.length - B.length;
}
// Python 元组/列表比较（字典序）
function cmpLists(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i], y = b[i];
    if (Array.isArray(x)) { const c = cmpLists(x, y); if (c) return c; continue; }
    if (typeof x === 'string' && typeof y === 'string') { const c = cmpCodePoints(x, y); if (c) return c; continue; }
    if (x !== y) return x < y ? -1 : 1;
  }
  return a.length - b.length;
}

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', middot: '\u00b7', hellip: '\u2026',
  mdash: '\u2014', ndash: '\u2013', times: '\u00d7', divide: '\u00f7', copy: '\u00a9', reg: '\u00ae',
  laquo: '\u00ab', raquo: '\u00bb', ldquo: '\u201c', rdquo: '\u201d', lsquo: '\u2018', rsquo: '\u2019',
  bull: '\u2022', deg: '\u00b0', plusmn: '\u00b1', rarr: '\u2192', larr: '\u2190', uarr: '\u2191', darr: '\u2193',
};
// html.unescape 的常用子集（数字实体 + 常见命名实体；未知实体原样保留）
function htmlUnescape(s) {
  return String(s).replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (all, body) => {
    if (body[0] === '#') {
      const cp = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return '\ufffd';
      try { return String.fromCodePoint(cp); } catch (_) { return all; }
    }
    const v = NAMED_ENTITIES[body];
    return v === undefined ? all : v;
  });
}
function htmlEscape(s) {
  // Python html.escape(s, quote=False)：& < >（属性值不转义引号）
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function sha1hex(s) { return crypto.createHash('sha1').update(Buffer.from(String(s), 'utf8')).digest('hex'); }
function sha256hex(s) { return crypto.createHash('sha256').update(Buffer.from(String(s), 'utf8')).digest('hex'); }

// JSON 键排序（递归、按码点，与 json.dumps(sort_keys=True) 一致）
function sortKeysDeep(v) {
  if (Array.isArray(v)) return v.map(sortKeysDeep);
  if (v && typeof v === 'object') {
    const keys = Object.keys(v).sort(cmpCodePoints);
    const out = {};
    for (const k of keys) out[k] = sortKeysDeep(v[k]);
    return out;
  }
  return v;
}

module.exports = {
  strip, lstrip, rstrip, stripChars, splitlines, pyLen, pySlice, pyRStrip,
  dirname, join, normpath, basename, extname, pyInt,
  cmpCodePoints, cmpLists, htmlUnescape, htmlEscape, sha1hex, sha256hex, sortKeysDeep,
};
