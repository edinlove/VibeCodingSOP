#!/usr/bin/env node
/**
 * VCSOP数据迁移工具 v1（B1、B2）
 *
 * 零依赖，只用 Node 内置模块。只处理本项目的“数据目录”（WORK_DIR）：
 *   todo/*.md、todo/.bak（可选）、prompt/promptTemplateConfig.json、
 *   prompt/promptTemplateLibrary.json、prompt/template/*.md、prompt/.historylog/*
 * 不含暂存与设置（localStorage 不可导出），不含代码与安装目录。
 *
 * 命令：
 *   node scripts/vcsop-data.js export  --work-dir <dir> --out <zip> [--with-backups]
 *   node scripts/vcsop-data.js verify  <zip>
 *   node scripts/vcsop-data.js import  <zip> --target <dir> [--merge] [--dry-run] [--no-links] [--report <path>]
 *   node scripts/vcsop-data.js doctor  --work-dir <dir>
 *   node scripts/vcsop-data.js rollback --backup <dir> --target <dir>
 *
 * 数据格式：包内 manifest.json 为 vcsop-package v2，只支持 v2（不做旧格式转换，Q6B）。
 * 链接重写只改 todo/*.md 中 ```vcsop 块的 journal 数组、旧版 AITaskJournal:: 行、
 * 以及模板库 file 字段；不改正文与 URL。规则幂等。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { scanMetadataBlocks, validateNodeV2 } = require('../js/parser.js');

const TOOL = { name: 'vcsop-data', version: '1.0' };
const PACKAGE_NAME = 'vcsop-package';
const PACKAGE_VERSION = 2;
const SCHEMA = 'vcsop/2';
const MAX_NAME_LEN = 120;
const WIN_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

// ---------- 基础工具 ----------

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

function pad2(n) { return String(n).padStart(2, '0'); }
function stamp(d) {
  d = d || new Date();
  return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
}
function nfc(s) { return String(s == null ? '' : s).normalize('NFC'); }
function exists(p) { try { return fs.existsSync(p); } catch (_) { return false; } }
function readText(p) { return fs.readFileSync(p, 'utf8'); }

let CRC_TABLE = null;
function makeCrcTable() {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
}
function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  if (!CRC_TABLE) CRC_TABLE = makeCrcTable();
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buf[i]) & 0xFF];
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

// ---------- zip（store-only，UTF-8 文件名） ----------

function dosDateTime(d) {
  d = d instanceof Date && !isNaN(d) ? d : new Date();
  const y = Math.max(d.getFullYear(), 1980);
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  };
}
function fromDos(time, date) {
  const y = 1980 + (date >> 9), mo = ((date >> 5) & 15) - 1, da = date & 31;
  const h = (time >> 11) & 31, mi = (time >> 5) & 63, se = (time & 31) * 2;
  return new Date(y, mo, da, h, mi, se);
}

/** entries: [{path, data: Buffer, mtime: Date}] → Buffer */
function buildZip(entries) {
  if (!Array.isArray(entries) || entries.length > 65535) throw new Error('too many zip entries');
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    if (!e || typeof e.path !== 'string' || !Buffer.isBuffer(e.data)) throw new Error('bad zip entry');
    const nameBuf = Buffer.from(e.path, 'utf8');
    if (nameBuf.length > 0xFFFF) throw new Error('zip entry name too long: ' + e.path);
    const data = e.data;
    if (data.length > 0xFFFFFFF0) throw new Error('zip entry too large (2GB+): ' + e.path);
    const crc = crc32(data);
    const dt = dosDateTime(e.mtime);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6); // UTF-8 文件名
    lh.writeUInt16LE(0, 8);      // store
    lh.writeUInt16LE(dt.time, 10);
    lh.writeUInt16LE(dt.date, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    chunks.push(lh, nameBuf, data);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt16LE(dt.time, 12);
    cd.writeUInt16LE(dt.date, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([cd, nameBuf]));
    offset += 30 + nameBuf.length + data.length;
  }
  const cdBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat(chunks.concat([cdBuf, eocd]));
}

function findEocd(buf) {
  const min = Math.max(0, buf.length - 22 - 65535);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

/** → {entries: Map<path, {data, mtime}>, errors: string[], count} */
function readZip(buf) {
  const errors = [];
  const entries = new Map();
  const e = findEocd(buf);
  if (e < 0) return { entries, errors: ['not a zip file (EOCD not found)'], count: 0 };
  const count = buf.readUInt16LE(e + 10);
  const cdSize = buf.readUInt32LE(e + 12);
  const cdOff = buf.readUInt32LE(e + 16);
  if (cdOff + cdSize > e || cdOff >= buf.length) return { entries, errors: ['bad central directory offset'], count };
  let p = cdOff;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) { errors.push('bad central header #' + n); break; }
    const method = buf.readUInt16LE(p + 10);
    const t = buf.readUInt16LE(p + 12), d = buf.readUInt16LE(p + 14);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nameLen).toString('utf8');
    p += 46 + nameLen + extraLen + commentLen;
    if (method !== 0) { errors.push('unsupported compression method for ' + name); continue; }
    if (csize !== usize) { errors.push('size mismatch for ' + name); continue; }
    if (off + 30 > buf.length || buf.readUInt32LE(off) !== 0x04034b50) { errors.push('bad local header for ' + name); continue; }
    const lNameLen = buf.readUInt16LE(off + 26), lExtraLen = buf.readUInt16LE(off + 28);
    const start = off + 30 + lNameLen + lExtraLen;
    if (start + csize > buf.length) { errors.push('truncated data for ' + name); continue; }
    const data = buf.slice(start, start + csize);
    if (crc32(data) !== crc) { errors.push('CRC mismatch: ' + name); continue; }
    entries.set(name, { data, mtime: fromDos(t, d) });
  }
  return { entries, errors, count };
}

// ---------- 文件名与链接规则 ----------

/** 把单个路径段净化：非法字符 → -，去首尾点和空格，Windows 保留名加 _，超长截断 */
function sanitizeSegment(seg) {
  let s = nfc(seg).replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '-');
  s = s.replace(/^[.\s]+/, '').replace(/[.\s]+$/, '');
  if (!s) s = 'untitled';
  if (WIN_RESERVED.test(s)) s = s.replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?=\.|$)/i, '$1_');
  if (s.length > MAX_NAME_LEN) s = s.slice(0, 100) + '-' + crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);
  return s;
}
function sanitizeEntryName(rel) {
  const parts = String(rel || '').replace(/\\/g, '/').split('/').filter(p => p && p !== '.' && p !== '..');
  return parts.map(p => (/^\.(historylog|bak)$/.test(p) ? p : sanitizeSegment(p))).join('/');
}
function uniqueName(rel, used) {
  const ext = path.posix.extname(rel);
  const base = rel.slice(0, rel.length - ext.length);
  for (let i = 1; i < 10000; i++) {
    const cand = base + '-' + i + ext;
    if (!used.has(cand.normalize('NFC').toLowerCase())) return cand;
  }
  throw new Error('cannot find unique name for ' + rel);
}

/** 引用路径规范化（幂等）：相对工作目录、正斜杠、无 ../、无绝对路径、NFC */
function rewriteRef(raw) {
  if (typeof raw !== 'string') return raw;
  let s = raw.trim();
  if (!s) return s;
  if (/^(https?|mailto|data|javascript):/i.test(s)) return s;
  try { s = decodeURIComponent(s); } catch (_) { /* 保留原样 */ }
  s = s.replace(/\\/g, '/');
  s = s.replace(/^file:\/*/i, '');
  s = s.replace(/^[A-Za-z]:\//, '');
  const m = s.match(/\/?(prompt\/(?:\.historylog|template)\/.*)$/i);
  if (m) s = m[1];
  s = s.replace(/^(?:\.\.?\/)+/, '');
  const stack = [];
  for (const part of s.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (stack.length) stack.pop(); continue; }
    stack.push(part);
  }
  return stack.join('/').normalize('NFC');
}

function rewriteLegacyRefs(value) {
  let changed = false;
  const refs = [];
  let v = value.replace(/\[\[([^\]]+)\]\]/g, (all, p) => {
    const n = rewriteRef(p);
    if (n !== p) { changed = true; refs.push({ from: p, to: n }); return '[[' + n + ']]'; }
    return all;
  });
  v = v.replace(/\]\(([^)\s]+)\)/g, (all, p) => {
    if (/^(https?|mailto|data):/i.test(p)) return all;
    const n = rewriteRef(p);
    if (n !== p) { changed = true; refs.push({ from: p, to: n }); return '](' + n + ')'; }
    return all;
  });
  return { value: v, changed, refs };
}

/**
 * 重写单个 todo/*.md 文本：
 * - ```vcsop 块：journal 数组规范化（v2 格式）
 * - 旧版元数据行 AITaskJournal:: 中的 [[...]] 与 [打开文件](...)
 * 不改正文、URL、其他代码块。
 */
function rewriteTodoText(text) {
  const lines = text.split('\n');
  const out = [];
  const refs = [];
  let changed = false;
  let fence = null;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (fence) {
      // 旧版元数据（UUID:: / AITaskJournal::）写在普通 ``` 围栏内，
      // 围栏内只改 AITaskJournal 行，其他内容原样保留。
      const fm = line.match(/^(\s*\w*AITaskJournal)::(.*)$/);
      if (fm) {
        const r = rewriteLegacyRefs(fm[2]);
        if (r.changed) {
          out.push(fm[1] + '::' + r.value);
          for (const x of r.refs) refs.push(x);
          changed = true;
          i++;
          continue;
        }
      }
      out.push(line);
      const close = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.length) fence = null;
      i++;
      continue;
    }
    const open = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (open && (open[1][0] !== '`' || open[2].indexOf('`') === -1) && open[2].trim() !== 'vcsop') {
      fence = { char: open[1][0], length: open[1].length };
      out.push(line);
      i++;
      continue;
    }
    if (open && (open[1][0] !== '`' || open[2].indexOf('`') === -1) && open[2].trim() === 'vcsop') {
      let j = i + 1;
      const block = [];
      const closeRe = new RegExp('^ {0,3}' + (open[1][0] === '`' ? '`' : '~') + '{' + open[1].length + ',}[ \\t]*$');
      while (j < lines.length && !closeRe.test(lines[j])) { block.push(lines[j]); j++; }
      if (j >= lines.length) { for (const l of lines.slice(i)) out.push(l); break; }
      let obj = null;
      try { obj = JSON.parse(block.join('\n')); } catch (_) { obj = null; }
      if (obj && Array.isArray(obj.journal)) {
        const before = JSON.stringify(obj.journal);
        obj.journal = obj.journal.map(r => {
          const n = rewriteRef(r);
          if (n !== r) refs.push({ from: r, to: n });
          return n;
        });
        if (JSON.stringify(obj.journal) !== before) {
          out.push(open[1] + 'vcsop');
          for (const l of JSON.stringify(obj, null, 2).split('\n')) out.push(l);
          out.push(open[1]);
          i = j + 1;
          changed = true;
          continue;
        }
      }
      for (const l of lines.slice(i, j + 1)) out.push(l);
      i = j + 1;
      continue;
    }
    const m = line.match(/^(\s*\w*AITaskJournal)::(.*)$/);
    if (m) {
      const r = rewriteLegacyRefs(m[2]);
      if (r.changed) {
        out.push(m[1] + '::' + r.value);
        for (const x of r.refs) refs.push(x);
        changed = true;
        i++;
        continue;
      }
    }
    out.push(line);
    i++;
  }
  return { text: out.join('\n'), changed, refs };
}

/** 重写模板库 file 字段：./prompt/template/x.md → prompt/template/x.md */
function rewriteLibrary(text) {
  let lib;
  try { lib = JSON.parse(text); } catch (_) { return { text, changed: false, refs: [] }; }
  let changed = false;
  const refs = [];
  (Array.isArray(lib.template) ? lib.template : []).forEach(t => {
    const f = t && t.promptTemplateContent && t.promptTemplateContent.file;
    if (typeof f === 'string') {
      const n = rewriteRef(f);
      if (n !== f) { changed = true; refs.push({ from: f, to: n }); t.promptTemplateContent.file = n; }
    }
  });
  return { text: changed ? JSON.stringify(lib, null, 2) : text, changed, refs };
}

// ---------- 文件枚举 ----------

/** 枚举 root 下 relDir 目录内的文件（返回相对 root 的正斜杠路径，已 NFC） */
function walkFiles(root, relDir, out, opts) {
  opts = opts || {};
  const dir = relDir ? path.join(root, relDir) : root;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const e of entries) {
    const rel = relDir ? relDir + '/' + e.name : e.name;
    if (e.name === '.DS_Store' || e.name === '.git' || e.name === 'node_modules' || e.name.endsWith('.tmp')) continue;
    if (rel.indexOf('/') > -1 && e.name === '.bak' && !opts.withBackups) continue;
    if (e.isDirectory()) walkFiles(root, rel, out, opts);
    else if (e.isFile()) out.push(rel.normalize('NFC'));
  }
  return out;
}

function collectExportFiles(workDir, withBackups) {
  const out = [];
  const todoDir = path.join(workDir, 'todo');
  if (exists(todoDir)) {
    for (const f of fs.readdirSync(todoDir).sort()) {
      if (!f.endsWith('.md')) continue;
      if (f.startsWith('.') || f.endsWith('.tmp')) continue;
      out.push(nfc('todo/' + f));
    }
    if (withBackups && exists(path.join(todoDir, '.bak'))) walkFiles(workDir, 'todo/.bak', out, { withBackups: true });
  }
  if (exists(path.join(workDir, 'prompt'))) walkFiles(workDir, 'prompt', out, { withBackups: withBackups });
  // 2026-12-24：新目录结构（<数据目录>/vcsop 下）；旧的 todo/prompt 兼容保留在 P5 重写迁移工具时移除。
  for (const d of ['todos', 'historylog', 'library', 'frameworks', 'exports', 'logs']) {
    if (exists(path.join(workDir, d))) walkFiles(workDir, d, out, { withBackups: withBackups });
  }
  if (exists(path.join(workDir, 'seed.json'))) out.push('seed.json');
  return out.filter(p => !/(^|\/)\.migrate-(backup|staging|failed)-/.test(p));
}

// ---------- 包格式 ----------

function appVersion() {
  try {
    const pkg = JSON.parse(readText(path.join(__dirname, '..', 'package.json')));
    return pkg.version || '0.0.0';
  } catch (_) { return '0.0.0'; }
}

function exportPackage(workDir, outPath, opts) {
  opts = opts || {};
  const root = path.resolve(workDir || '.');
  const rels = collectExportFiles(root, !!opts.withBackups);
  const files = [];
  const entries = [];
  for (const rel of rels) {
    const abs = path.join(root, rel);
    const data = fs.readFileSync(abs);
    const st = fs.statSync(abs);
    const zipPath = 'data/' + rel;
    files.push({ path: zipPath, size: data.length, mtime: st.mtime.toISOString(), sha256: sha256(data) });
    entries.push({ path: zipPath, data, mtime: st.mtime });
  }
  const counts = { todo: 0, templates: 0, historylog: 0 };
  for (const rel of rels) {
    if (/^todo\/[^/]+\.md$/.test(rel)) counts.todo++;
    else if (rel.indexOf('prompt/template/') === 0) counts.templates++;
    else if (rel.indexOf('prompt/.historylog/') === 0) counts.historylog++;
  }
  const manifest = {
    package: PACKAGE_NAME,
    version: PACKAGE_VERSION,
    schema: SCHEMA,
    createdAt: new Date().toISOString(),
    appVersion: appVersion(),
    platform: process.platform,
    counts: counts,
    files: files,
    tool: TOOL
  };
  const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
  const zip = buildZip(entries.concat([{ path: 'manifest.json', data: manifestBuf, mtime: new Date() }]));
  const out = path.resolve(outPath || path.join(process.cwd(), 'vcsop-' + stamp() + '.zip'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, zip);
  return { out, manifest, fileCount: entries.length, bytes: zip.length };
}

function verifyPackage(input) {
  const buf = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const z = readZip(buf);
  const problems = z.errors.slice();
  const fail = () => ({ ok: false, problems, manifest: null, entries: z.entries });
  if (!z.entries.has('manifest.json')) { problems.push('missing manifest.json'); return fail(); }
  let manifest;
  try { manifest = JSON.parse(z.entries.get('manifest.json').data.toString('utf8')); } catch (e) { problems.push('manifest.json is not valid JSON: ' + e.message); return fail(); }
  if (manifest.package !== PACKAGE_NAME) problems.push('not a vcsop package');
  if (manifest.version !== PACKAGE_VERSION) problems.push('unsupported package version: ' + manifest.version + ' (expected ' + PACKAGE_VERSION + ')');
  const seen = new Set(['manifest.json']);
  for (const f of Array.isArray(manifest.files) ? manifest.files : []) {
    if (!f || typeof f.path !== 'string') { problems.push('bad manifest entry'); continue; }
    seen.add(f.path);
    const e = z.entries.get(f.path);
    if (!e) { problems.push('missing: ' + f.path); continue; }
    if (e.data.length !== f.size) problems.push('size mismatch: ' + f.path);
    if (sha256(e.data) !== f.sha256) problems.push('sha256 mismatch: ' + f.path);
  }
  for (const k of z.entries.keys()) if (!seen.has(k)) problems.push('extra file not in manifest: ' + k);
  return { ok: problems.length === 0, problems, manifest, entries: z.entries };
}

// ---------- 链接检查 ----------

function collectRefs(text) {
  const refs = [];
  for (const block of scanMetadataBlocks(text)) {
    if (block.error) continue;
    try {
      const obj = JSON.parse(block.json);
      if (obj && Array.isArray(obj.journal)) obj.journal.forEach(r => { if (typeof r === 'string' && r) refs.push(r); });
    } catch (_) { /* 解析错误由 doctor 报告 */ }
  }
  // Legacy references are optional compatibility only (Q6B: no old data
  // required). Legacy AITaskJournal:: lines also sit inside plain ``` fences,
  // so scan every line; vcsop JSON lines never start with AITaskJournal::.
  const scanLegacy = (line) => {
    const lm = line.match(/^\s*\w*AITaskJournal::(.*)$/);
    if (!lm) return;
    const mm = lm[1].match(/\[\[([^\]]+)\]\]/g) || [];
    mm.forEach(s => refs.push(s.slice(2, -2)));
  };
  let fence = null;
  for (const line of String(text).split(/\r?\n/)) {
    if (fence) {
      const close = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.length) fence = null;
      else scanLegacy(line);
      continue;
    }
    const open = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (open && (open[1][0] !== '`' || open[2].indexOf('`') === -1)) {
      fence = { char: open[1][0], length: open[1].length };
      continue;
    }
    scanLegacy(line);
  }
  return refs;
}

function findDanglingLinks(root) {
  const out = [];
  const todoDir = path.join(root, 'todo');
  if (exists(todoDir)) {
    for (const f of fs.readdirSync(todoDir).filter(n => n.endsWith('.md'))) {
      const refs = collectRefs(readText(path.join(todoDir, f)));
      for (const r of refs) {
        const n = rewriteRef(r);
        if (n && !exists(path.join(root, n))) out.push({ file: 'todo/' + f, ref: n });
      }
    }
  }
  const libPath = path.join(root, 'prompt', 'promptTemplateLibrary.json');
  if (exists(libPath)) {
    try {
      const lib = JSON.parse(readText(libPath));
      (Array.isArray(lib.template) ? lib.template : []).forEach(t => {
        const f = t && t.promptTemplateContent && t.promptTemplateContent.file;
        if (typeof f === 'string' && f) {
          const n = rewriteRef(f);
          if (!exists(path.join(root, n))) out.push({ file: 'prompt/promptTemplateLibrary.json', ref: n });
        }
      });
    } catch (_) { /* doctor 报告 */ }
  }
  return out;
}

// ---------- 导入 ----------

function writeFileAtomic(abs, data) {
  const dir = path.dirname(abs);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, '.' + path.basename(abs) + '.' + process.pid + '.' + Date.now() + '.tmp');
  try {
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, abs);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) {}
    throw e;
  }
}

function countFiles(dir) {
  const out = [];
  return walkFiles(dir, '', out, { withBackups: true }).length;
}

function importPackage(zipPath, opts) {
  opts = opts || {};
  const target = path.resolve(opts.target || '.');
  const v = verifyPackage(zipPath);
  if (!v.ok) { const err = new Error('package verify failed'); err.problems = v.problems; throw err; }
  const source = [];
  for (const [name, e] of v.entries) {
    if (name === 'manifest.json' || name.indexOf('data/') !== 0) continue;
    source.push({ rel: name.slice(5), data: e.data, mtime: e.mtime });
  }
  const targetHas = ['todo', 'prompt'].some(d => exists(path.join(target, d)) && fs.readdirSync(path.join(target, d)).length > 0);
  if (targetHas && !opts.merge) { const err = new Error('target is not empty: ' + target + ' (use --merge)'); err.code = 'TARGET_NOT_EMPTY'; throw err; }

  const used = new Map();
  const planned = [];
  const renames = [];
  const plannedBySource = new Map();
  for (const f of source) {
    const safe = sanitizeEntryName(f.rel);
    let rel = safe;
    let key = rel.normalize('NFC').toLowerCase();
    if (used.has(key)) {
      const alt = uniqueName(safe, used);
      renames.push({ from: f.rel, to: alt, reason: 'case/name collision' });
      rel = alt;
      key = rel.normalize('NFC').toLowerCase();
    }
    used.set(key, rel);
    planned.push({ rel, data: f.data, mtime: f.mtime });
    plannedBySource.set(f.rel, rel);
  }
  if (opts.dryRun) {
    return { dryRun: true, target, files: planned.map(p => p.rel), renames, conflicts: [], linkRewrites: [], written: 0 };
  }

  const ts = stamp();
  let backupDir = null;
  if (targetHas) {
    backupDir = path.join(target, '.migrate-backup-' + ts);
    for (const d of ['todo', 'prompt']) {
      const src = path.join(target, d);
      if (exists(src)) fs.cpSync(src, path.join(backupDir, d), { recursive: true });
    }
  }
  const staging = path.join(target, '.migrate-staging-' + ts);
  fs.rmSync(staging, { recursive: true, force: true });
  const started = Date.now();
  try {
    for (const p of planned) writeFileAtomic(path.join(staging, p.rel), p.data);

    const linkRewrites = [];
    if (!opts.noLinks) {
      for (const p of planned) {
        if (!/^todo\/.*\.md$/i.test(p.rel)) continue;
        const abs = path.join(staging, p.rel);
        const r = rewriteTodoText(readText(abs));
        if (r.changed) { writeFileAtomic(abs, r.text); linkRewrites.push({ file: p.rel, refs: r.refs }); }
      }
      const libRel = 'prompt/promptTemplateLibrary.json';
      const libAbs = path.join(staging, libRel);
      if (exists(libAbs)) {
        const r = rewriteLibrary(readText(libAbs));
        if (r.changed) { writeFileAtomic(libAbs, r.text); linkRewrites.push({ file: libRel, refs: r.refs }); }
      }
    }

    const conflicts = [];
    let written = 0;
    for (const d of ['todo', 'prompt']) {
      const sdir = path.join(staging, d);
      if (!exists(sdir)) continue;
      const tdir = path.join(target, d);
      const list = walkFiles(sdir, '', [], { withBackups: true });
      if (!exists(tdir)) {
        fs.mkdirSync(target, { recursive: true });
        fs.renameSync(sdir, tdir);
        written += list.length;
        continue;
      }
      for (const fileRel of list) {
        const rel = d + '/' + fileRel.replace(/\\/g, '/'); // 报告使用相对工作目录的路径，与 manifest 一致
        const dst = path.join(tdir, fileRel);
        if (exists(dst)) { conflicts.push({ path: rel, reason: 'target file exists (kept target)' }); continue; }
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.renameSync(path.join(sdir, fileRel), dst);
        written++;
      }
    }
    fs.rmSync(staging, { recursive: true, force: true });

    const rewritten = new Set(linkRewrites.map(r => r.file));
    const conflictSet = new Set(conflicts.map(c => c.path));
    const mismatches = [];
    for (const f of v.manifest.files) {
      const originalRel = f.path.slice(5);
      const rel = plannedBySource.get(originalRel) || originalRel; // 大小写冲突改名后校验新路径
      if (rewritten.has(rel) || conflictSet.has(rel)) continue;
      const dst = path.join(target, rel);
      if (!exists(dst)) { mismatches.push({ file: rel, reason: 'missing' }); continue; }
      if (sha256(fs.readFileSync(dst)) !== f.sha256) mismatches.push({ file: rel, reason: 'sha256 mismatch' });
    }
    const dangling = findDanglingLinks(target);
    const report = {
      package: path.resolve(zipPath),
      target,
      startedAt: new Date(started).toISOString(),
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      filesTotal: planned.length,
      written,
      conflicts,
      renames,
      linkRewrites,
      verify: { ok: mismatches.length === 0 && dangling.length === 0, mismatches, dangling },
      rollbackCommand: backupDir ? ('node scripts/vcsop-data.js rollback --backup "' + backupDir + '" --target "' + target + '"') : ''
    };
    const reportPath = path.resolve(opts.report || path.join(process.cwd(), 'tmp', 'migrate-report-' + stamp() + '.json'));
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    report.reportPath = reportPath;
    return report;
  } catch (e) {
    try { fs.rmSync(staging, { recursive: true, force: true }); } catch (_) {}
    if (backupDir) e.rollbackCommand = 'node scripts/vcsop-data.js rollback --backup "' + backupDir + '" --target "' + target + '"';
    throw e;
  }
}

// ---------- 体检 ----------

function extractV2Blocks(text) {
  const out = [];
  for (const block of scanMetadataBlocks(text)) {
    if (block.error) { out.push({ error: block.error }); continue; }
    try { out.push({ obj: JSON.parse(block.json) }); } catch (e) { out.push({ error: e.message }); }
  }
  return out;
}

function doctor(workDir) {
  const root = path.resolve(workDir || '.');
  const issues = [];
  const add = (level, file, code, message) => issues.push({ level, file, code, message });
  const todoDir = path.join(root, 'todo');
  const seenIds = new Map();
  const seenNames = new Map();
  const files = exists(todoDir) ? fs.readdirSync(todoDir).filter(f => f.endsWith('.md')) : [];
  for (const f of files) {
    const key = nfc(f).toLowerCase();
    if (seenNames.has(key)) add('error', 'todo/' + f, 'duplicate-name', '文件名重复（大小写/NFC）：' + seenNames.get(key));
    else seenNames.set(key, f);
    if (/[\\/:*?"<>|\x00-\x1f]/.test(f)) add('error', 'todo/' + f, 'invalid-filename', '文件名含非法字符');
    const text = readText(path.join(todoDir, f));
    const blocks = extractV2Blocks(text);
    if (blocks.length) {
      for (const b of blocks) {
        if (b.error) { add('error', 'todo/' + f, 'invalid-json', 'vcsop 块不是合法 JSON：' + b.error); continue; }
        const o = b.obj || {};
        if (o.schema !== 2) add('error', 'todo/' + f, 'bad-schema', 'schema 缺失或不是 2');
        // 先按迁移规则把 ../prompt、绝对路径等规范化为工作目录相对引用，
        // 再严格校验；无法规范化的引用单独报 bad-journal。
        const forCheck = Object.assign({}, o);
        const badRefs = [];
        if (Array.isArray(o.journal)) {
          forCheck.journal = [];
          for (const r of o.journal) {
            if (typeof r !== 'string') { forCheck.journal.push(r); continue; }
            const n = rewriteRef(r);
            if (!n || n.charAt(0) === '/' || /^[a-z][a-z0-9+.-]*:/i.test(n)) { badRefs.push(r); continue; }
            forCheck.journal.push(n);
          }
          if (badRefs.length) add('error', 'todo/' + f, 'bad-journal', 'journal 引用不是工作目录相对路径：' + badRefs.join(', '));
        }
        const checked = validateNodeV2(forCheck);
        for (const problem of checked.errors) add('error', 'todo/' + f, 'invalid-v2', problem);
        if (!o.id) add('error', 'todo/' + f, 'missing-uuid', '节点缺少 id（uuid）');
        else {
          const id = String(o.id).toLowerCase();
          if (seenIds.has(id)) add('error', 'todo/' + f, 'duplicate-uuid', 'uuid 重复：' + id + '（另见 ' + seenIds.get(id) + '）');
          else seenIds.set(id, 'todo/' + f);
        }
        if (!o.title) add('warn', 'todo/' + f, 'missing-title', '节点缺少 title');
        if (o.journal !== undefined && !Array.isArray(o.journal)) add('error', 'todo/' + f, 'bad-journal', 'journal 不是数组');
        for (const r of collectRefs(text)) {
          const n = rewriteRef(r);
          if (n && !exists(path.join(root, n))) add('error', 'todo/' + f, 'dangling-link', 'journal 引用不存在：' + n);
        }
      }
    } else {
      const m = text.match(/^\s*\w*UUID::(\S*)/m);
      if (!m || !m[1]) add('error', 'todo/' + f, 'missing-uuid', '未找到 UUID::（旧版元数据行）');
      else {
        if (seenIds.has(m[1])) add('error', 'todo/' + f, 'duplicate-uuid', 'uuid 重复：' + m[1]);
        else seenIds.set(m[1], 'todo/' + f);
      }
      for (const r of collectRefs(text)) {
        const n = rewriteRef(r);
        if (n && !exists(path.join(root, n))) add('error', 'todo/' + f, 'dangling-link', 'journal 引用不存在：' + n);
      }
    }
  }

  const libPath = path.join(root, 'prompt', 'promptTemplateLibrary.json');
  const referenced = new Set();
  if (!exists(libPath)) add('error', 'prompt/promptTemplateLibrary.json', 'missing-library', '模板库文件不存在');
  else {
    try {
      const lib = JSON.parse(readText(libPath));
      for (const t of Array.isArray(lib.template) ? lib.template : []) {
        const f = t && t.promptTemplateContent && t.promptTemplateContent.file;
        if (typeof f !== 'string' || !f) { add('error', 'prompt/promptTemplateLibrary.json', 'missing-file', '模板缺少 file 字段：' + (t && t.promptTemplateID)); continue; }
        const n = rewriteRef(f);
        referenced.add(n);
        if (!exists(path.join(root, n))) add('error', n, 'dangling-template-ref', '模板库引用不存在：' + n);
      }
    } catch (e) { add('error', 'prompt/promptTemplateLibrary.json', 'invalid-json', '模板库 JSON 无效：' + e.message); }
  }
  const tplDir = path.join(root, 'prompt', 'template');
  if (exists(tplDir)) {
    for (const f of fs.readdirSync(tplDir).filter(n => n.endsWith('.md'))) {
      const rel = 'prompt/template/' + nfc(f);
      if (!referenced.has(rel)) add('warn', rel, 'orphan-template', '模板文件未被模板库引用');
    }
  }
  const bak = path.join(todoDir, '.bak');
  if (exists(bak)) {
    let n = 0, bytes = 0;
    for (const f of fs.readdirSync(bak)) {
      try { const st = fs.statSync(path.join(bak, f)); if (st.isFile()) { n++; bytes += st.size; } } catch (_) {}
    }
    issues.push({ level: 'info', file: 'todo/.bak', code: 'backups', message: '备份 ' + n + ' 份，' + (bytes / 1024).toFixed(1) + ' KB' });
  }
  // 警告（孤儿模板、缺 title）和 info 不使 doctor 失败；悬空引用是 error。
  return { ok: !issues.some(i => i.level === 'error'), issues, root };
}

// ---------- 回滚 ----------

function rollback(backupDir, target) {
  const b = path.resolve(backupDir || '');
  const t = path.resolve(target || '.');
  if (!backupDir || !exists(b)) throw new Error('backup dir not found: ' + b);
  const failed = path.join(t, '.migrate-failed-' + stamp());
  fs.mkdirSync(failed, { recursive: true });
  const restored = [];
  for (const d of ['todo', 'prompt']) {
    const cur = path.join(t, d);
    const bak = path.join(b, d);
    if (exists(cur)) fs.renameSync(cur, path.join(failed, d));
    if (exists(bak)) { fs.renameSync(bak, cur); restored.push(d); }
  }
  return { failedDir: failed, restored };
}

// ---------- CLI ----------

function usage() {
  console.log([
    'VCSOP 数据迁移工具 v1',
    '',
    '  node scripts/vcsop-data.js export  --work-dir <dir> --out <zip> [--with-backups]',
    '  node scripts/vcsop-data.js verify  <zip>',
    '  node scripts/vcsop-data.js import  <zip> --target <dir> [--merge] [--dry-run] [--no-links] [--report <path>]',
    '  node scripts/vcsop-data.js doctor  --work-dir <dir>',
    '  node scripts/vcsop-data.js rollback --backup <dir> --target <dir>',
    '',
    '说明：只处理 todo/ 与 prompt/；默认不带 todo/.bak（--with-backups 才带）；',
    '暂存与设置（localStorage）不导出；只支持 vcsop-package v2。'
  ].join('\n'));
}

function parseArgs(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--with-backups' || a === '--merge' || a === '--dry-run' || a === '--no-links' || a === '--help') opt[a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = true;
    else if (a.startsWith('--')) { opt[a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = argv[++i]; }
    else pos.push(a);
  }
  return { pos, opt };
}

function main(argv) {
  const cmd = argv[0];
  const { pos, opt } = parseArgs(argv.slice(1));
  if (!cmd || cmd === 'help' || opt.help) { usage(); return 0; }
  try {
    if (cmd === 'export') {
      const r = exportPackage(opt.workDir || process.cwd(), opt.out, { withBackups: !!opt.withBackups });
      console.log('导出完成：' + r.out);
      console.log('文件数：' + r.fileCount + '，大小：' + r.bytes + ' 字节，包版本：' + r.manifest.version);
      console.log('todo：' + r.manifest.counts.todo + '，模板：' + r.manifest.counts.templates + '，historylog：' + r.manifest.counts.historylog);
      return 0;
    }
    if (cmd === 'verify') {
      const zip = pos[0];
      if (!zip) { usage(); return 2; }
      const v = verifyPackage(zip);
      if (v.ok) { console.log('校验通过：' + v.manifest.files.length + ' 个文件，包版本 ' + v.manifest.version); return 0; }
      console.log('校验失败（' + v.problems.length + ' 项）：');
      for (const p of v.problems) console.log('  - ' + p);
      return 1;
    }
    if (cmd === 'import') {
      const zip = pos[0];
      if (!zip) { usage(); return 2; }
      const r = importPackage(zip, opt);
      if (r.dryRun) {
        console.log('dry-run：将导入 ' + r.files.length + ' 个文件到 ' + r.target + (r.renames.length ? '，重命名 ' + r.renames.length + ' 个' : ''));
        for (const n of r.renames) console.log('  重命名：' + n.from + ' → ' + n.to);
        return 0;
      }
      console.log('导入完成：写入 ' + r.written + ' 个文件，用时 ' + r.durationMs + ' ms');
      console.log('校验：' + (r.verify.ok ? '通过' : '有问题') + (r.verify.mismatches.length ? '，内容不一致 ' + r.verify.mismatches.length + ' 个' : '') + (r.verify.dangling.length ? '，悬空引用 ' + r.verify.dangling.length + ' 个' : ''));
      if (r.conflicts.length) console.log('冲突（保留目标文件）' + r.conflicts.length + ' 个');
      if (r.renames.length) console.log('重命名 ' + r.renames.length + ' 个');
      if (r.linkRewrites.length) console.log('重写链接的文件 ' + r.linkRewrites.length + ' 个');
      console.log('报告：' + r.reportPath);
      if (r.rollbackCommand) console.log('回滚：' + r.rollbackCommand);
      return r.verify.ok ? 0 : 1;
    }
    if (cmd === 'doctor') {
      const r = doctor(opt.workDir || process.cwd());
      for (const i of r.issues) console.log('[' + i.level + '] ' + i.file + '  ' + i.code + '  ' + i.message);
      const errors = r.issues.filter(i => i.level === 'error').length;
      const warnings = r.issues.filter(i => i.level === 'warn').length;
      console.log(r.ok ? ('体检通过' + (warnings ? '（' + warnings + ' 条警告）' : '')) : '体检发现问题：' + errors + ' 项');
      return r.ok ? 0 : 1;
    }
    if (cmd === 'rollback') {
      const r = rollback(opt.backup, opt.target);
      console.log('已回滚：' + (r.restored.join('、') || '（无内容）'));
      console.log('回滚前的文件已移到：' + r.failedDir);
      return 0;
    }
    usage();
    return 2;
  } catch (e) {
    console.error('错误：' + e.message);
    if (e.problems) for (const p of e.problems) console.error('  - ' + p);
    if (e.rollbackCommand) console.error('可用回滚命令：' + e.rollbackCommand);
    return e.code === 'TARGET_NOT_EMPTY' ? 2 : 1;
  }
}

module.exports = {
  TOOL, PACKAGE_NAME, PACKAGE_VERSION, SCHEMA,
  sha256, stamp, nfc,
  crc32, buildZip, readZip,
  sanitizeSegment, sanitizeEntryName, uniqueName,
  rewriteRef, rewriteTodoText, rewriteLibrary, collectRefs, findDanglingLinks,
  collectExportFiles, exportPackage, verifyPackage, importPackage, doctor, rollback, main
};

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}
