#!/usr/bin/env node
/**
 * VCSOP数据迁移工具 v2（2026-12-24 按 <数据目录>/vcsop 布局重写）
 *
 * 零依赖，只用 Node 内置模块。只处理本项目的文件系统数据根（WORK_DIR = <数据目录>/vcsop）：
 *   todos/*.md、library/（config、库、general|rules|llm-instructions|snippets）、
 *   frameworks/、historylog/、exports/、seed.json；backups/、logs/ 默认不带
 *   （--with-backups / --with-logs 才带）。
 * 不含暂存与设置（localStorage 不可导出），不含代码与安装目录。
 *
 * 命令：
 *   node scripts/vcsop-data.js export  --work-dir <dir> --out <zip> [--with-backups]
 *   node scripts/vcsop-data.js verify  <zip>
 *   node scripts/vcsop-data.js import  <zip> --target <dir> [--merge] [--dry-run] [--no-links] [--report <path>]
 *   node scripts/vcsop-data.js doctor  --work-dir <dir>
 *   node scripts/vcsop-data.js rollback --backup <dir> --target <dir>
 *
 * 数据格式：包内 manifest.json 为 vcsop-package v3（包内路径 = 相对 vcsop 数据根的路径）。
 * 1.0 无旧用户：不再识别旧 todo/、prompt/ 布局，也不处理旧版 UUID:: / AITaskJournal:: 行。
 * 链接重写只改 todos/*.md 中 ```vcsop 块的 journal 数组与模板库 file 字段；不改正文与 URL。规则幂等。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { scanMetadataBlocks, validateNodeV2 } = require('../js/parser.js');

const TOOL = { name: 'vcsop-data', version: '2.0' };
const PACKAGE_NAME = 'vcsop-package';
const PACKAGE_VERSION = 3;
const SCHEMA = 'vcsop/2';
const MAX_NAME_LEN = 120;
const WIN_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
// 数据根下参与导出/导入/回滚的顶层项（正斜杠相对路径）
const DATA_DIRS = ['todos', 'library', 'frameworks', 'historylog', 'exports', 'seed.json'];
const OPTIONAL_DIRS = ['backups', 'logs'];
// 模板正文角色目录（promptTemplateDeckRole → 目录）
const ROLE_DIRS = { llmInstruction: 'llm-instructions', rule: 'rules', general: 'general', fragment: 'snippets' };
const LIB_REL = 'library/promptTemplateLibrary.json';
const LIB_CONFIG_REL = 'library/promptTemplateConfig.json';
const FW_CONFIG_REL = 'frameworks/framework-config.json';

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
  return parts.map(sanitizeSegment).join('/');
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

/** 引用路径规范化（幂等）：相对数据根（vcsop/）、正斜杠、无 ../、无绝对路径、NFC */
function rewriteRef(raw) {
  if (typeof raw !== 'string') return raw;
  let s = raw.trim();
  if (!s) return s;
  if (/^(https?|mailto|data|javascript):/i.test(s)) return s;
  try { s = decodeURIComponent(s); } catch (_) { /* 保留原样 */ }
  s = s.replace(/\\/g, '/');
  s = s.replace(/^file:\/*/i, '');
  const m = s.match(/\/?(vcsop\/.*)$/i);
  if (m) s = m[1];
  else s = s.replace(/^[A-Za-z]:\//, '');
  s = s.replace(/^vcsop\//i, '');
  // 兼容旧引用（1.0 无旧数据，只做无害映射）
  s = s.replace(/^prompt\/\.historylog\//i, 'historylog/').replace(/^prompt\/template\//i, 'library/general/');
  s = s.replace(/^(?:\.\.?\/)+/, '');
  const stack = [];
  for (const part of s.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (stack.length) stack.pop(); continue; }
    stack.push(part);
  }
  return stack.join('/').normalize('NFC');
}

/**
 * 重写单个 todos/*.md 文本：只规范化每个 ```vcsop 块的 journal 数组。
 * 不改正文、URL、其他代码块；不处理旧版 UUID:: / AITaskJournal:: 行。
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
    out.push(line);
    i++;
  }
  return { text: out.join('\n'), changed, refs };
}

/** 重写模板库 file 字段：规范化为相对 vcsop 数据根的路径（如 ./library/general/x.md → library/general/x.md） */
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

/** 导出清单：DATA_DIRS 全带；backups/ 需 withBackups，logs/ 需 withLogs */
function collectExportFiles(workDir, opts) {
  opts = opts || {};
  const out = [];
  const dirs = DATA_DIRS.concat(OPTIONAL_DIRS.filter(d => (d === 'backups' ? opts.withBackups : opts.withLogs)));
  for (const d of dirs) {
    const abs = path.join(workDir, d);
    if (!exists(abs)) continue;
    if (fs.statSync(abs).isFile()) out.push(d);
    else walkFiles(workDir, d, out, { withBackups: true });
  }
  return out.filter(p => !/(^|\/)\.migrate-(backup|staging|failed)-/.test(p) && p.indexOf('/.staging-') === -1);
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
  const rels = collectExportFiles(root, opts);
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
  const counts = { todos: 0, templates: 0, frameworks: 0, historylog: 0 };
  for (const rel of rels) {
    if (/^todos\/[^/]+\.md$/.test(rel)) counts.todos++;
    else if (/^library\/(general|rules|llm-instructions|snippets)\/.+\.md$/.test(rel)) counts.templates++;
    else if (/^frameworks\/[^/]+\/framework\.json$/.test(rel)) counts.frameworks++;
    else if (/^historylog\/[^/]+$/.test(rel)) counts.historylog++;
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
  return refs;
}

function findDanglingLinks(root) {
  const out = [];
  const todoDir = path.join(root, 'todos');
  if (exists(todoDir)) {
    for (const f of fs.readdirSync(todoDir).filter(n => n.endsWith('.md'))) {
      const refs = collectRefs(readText(path.join(todoDir, f)));
      for (const r of refs) {
        const n = rewriteRef(r);
        if (n && !exists(path.join(root, n))) out.push({ file: 'todos/' + f, ref: n });
      }
    }
  }
  const libPath = path.join(root, LIB_REL);
  if (exists(libPath)) {
    try {
      const lib = JSON.parse(readText(libPath));
      (Array.isArray(lib.template) ? lib.template : []).forEach(t => {
        const f = t && t.promptTemplateContent && t.promptTemplateContent.file;
        if (typeof f === 'string' && f) {
          const n = rewriteRef(f);
          if (!exists(path.join(root, n))) out.push({ file: LIB_REL, ref: n });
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
  const present = [];
  for (const d of DATA_DIRS.concat(OPTIONAL_DIRS)) {
    const abs = path.join(target, d);
    if (!exists(abs)) continue;
    if (fs.statSync(abs).isFile() || fs.readdirSync(abs).length > 0) present.push(d);
  }
  const targetHas = present.length > 0;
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
    for (const d of present) {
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
        if (!/^todos\/.*\.md$/i.test(p.rel)) continue;
        const abs = path.join(staging, p.rel);
        const r = rewriteTodoText(readText(abs));
        if (r.changed) { writeFileAtomic(abs, r.text); linkRewrites.push({ file: p.rel, refs: r.refs }); }
      }
      const libRel = LIB_REL;
      const libAbs = path.join(staging, libRel);
      if (exists(libAbs)) {
        const r = rewriteLibrary(readText(libAbs));
        if (r.changed) { writeFileAtomic(libAbs, r.text); linkRewrites.push({ file: libRel, refs: r.refs }); }
      }
    }

    const conflicts = [];
    let written = 0;
    for (const d of DATA_DIRS.concat(OPTIONAL_DIRS)) {
      const sdir = path.join(staging, d);
      if (!exists(sdir)) continue;
      const tdir = path.join(target, d);
      if (fs.statSync(sdir).isFile()) {
        if (exists(tdir)) { conflicts.push({ path: d, reason: 'target file exists (kept target)' }); continue; }
        fs.mkdirSync(target, { recursive: true });
        fs.renameSync(sdir, tdir);
        written++;
        continue;
      }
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
  const todoDir = path.join(root, 'todos');
  const seenIds = new Map();
  const seenNames = new Map();
  // 2026-12-24 节点挂载：map 链接图（小写 key），用于悬空与循环检查；file 仅路径（外部路径只提示）。
  const linkGraph = new Map();
  const files = exists(todoDir) ? fs.readdirSync(todoDir).filter(f => f.endsWith('.md')) : [];
  if (!files.length) add('warn', 'todos', 'empty-todos', '没有导图文件');
  for (const f of files) {
    const reportedRefs = new Set();
    const key = nfc(f).toLowerCase();
    if (seenNames.has(key)) add('error', 'todos/' + f, 'duplicate-name', '文件名重复（大小写/NFC）：' + seenNames.get(key));
    else seenNames.set(key, f);
    if (/[\\/:*?"<>|\x00-\x1f]/.test(f)) add('error', 'todos/' + f, 'invalid-filename', '文件名含非法字符');
    const text = readText(path.join(todoDir, f));
    const blocks = extractV2Blocks(text);
    if (!blocks.length) { add('error', 'todos/' + f, 'missing-metadata', '没有 ```vcsop 元数据块（1.0 只支持 v2）'); continue; }
    for (const b of blocks) {
      if (b.error) { add('error', 'todos/' + f, 'invalid-json', 'vcsop 块不是合法 JSON：' + b.error); continue; }
      const o = b.obj || {};
      if (o.schema !== 2) add('error', 'todos/' + f, 'bad-schema', 'schema 缺失或不是 2');
      // 先按引用规则规范化（../、绝对路径等），再严格校验；无法规范化的引用单独报 bad-journal。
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
        if (badRefs.length) add('error', 'todos/' + f, 'bad-journal', 'journal 引用不是相对数据根的路径：' + badRefs.join(', '));
      }
      const checked = validateNodeV2(forCheck);
      for (const problem of checked.errors) add('error', 'todos/' + f, 'invalid-v2', problem);
      if (!o.id) add('error', 'todos/' + f, 'missing-uuid', '节点缺少 id（uuid）');
      else {
        const id = String(o.id).toLowerCase();
        if (seenIds.has(id)) add('error', 'todos/' + f, 'duplicate-uuid', 'uuid 重复：' + id + '（另见 ' + seenIds.get(id) + '）');
        else seenIds.set(id, 'todos/' + f);
      }
      if (!o.title) add('warn', 'todos/' + f, 'missing-title', '节点缺少 title');
      if (o.journal !== undefined && !Array.isArray(o.journal)) add('error', 'todos/' + f, 'bad-journal', 'journal 不是数组');
      if (o.links !== undefined && !Array.isArray(o.links)) add('error', 'todos/' + f, 'bad-links', 'links 不是数组');
      const selfKey = 'todos/' + key;
      for (const l of Array.isArray(o.links) ? o.links : []) {
        const label = l && typeof l === 'object' ? (l.type || '?') : String(l);
        if (!l || typeof l !== 'object') { add('error', 'todos/' + f, 'bad-links', 'links 条目不是对象：' + label); continue; }
        if (l.type === 'map') {
          const n = typeof l.path === 'string' ? rewriteRef(l.path) : '';
          if (!n || !/^todos\/[^/]+\.md$/i.test(n)) { add('error', 'todos/' + f, 'bad-link', '挂载导图路径非法（须为 todos/ 下的 .md）：' + l.path); continue; }
          if (!linkGraph.has(selfKey)) linkGraph.set(selfKey, { file: 'todos/' + f, to: [] });
          linkGraph.get(selfKey).to.push(n);
        } else if (l.type === 'file') {
          const p = typeof l.path === 'string' ? l.path : '';
          if (!p) { add('error', 'todos/' + f, 'bad-link', '参考文件缺少 path'); continue; }
          if (l.base === 'absolute' || /^([a-z]:[\\/]|\\\\|\/)/i.test(p)) add('info', 'todos/' + f, 'link-external', '参考文件为本机外部路径（只保存链接）：' + p);
          else { const n = rewriteRef(p); if (!n || !exists(path.join(root, n))) add('warn', 'todos/' + f, 'link-missing', '参考文件不存在：' + p); }
        } else if (l.type === 'url') {
          if (!/^https?:\/\/[^\s]+$/i.test(String(l.url || ''))) add('error', 'todos/' + f, 'bad-link', '超链接必须以 http:// 或 https:// 开头：' + l.url);
        } else add('error', 'todos/' + f, 'bad-link', '未知挂载类型：' + l.type);
      }
      for (const r of collectRefs(text)) {
        const n = rewriteRef(r);
        if (n && !exists(path.join(root, n)) && !reportedRefs.has(n)) { reportedRefs.add(n); add('error', 'todos/' + f, 'dangling-link', 'journal 引用不存在：' + n); }
      }
    }
  }
  // 挂载导图：目标不存在为 error；循环引用为 warn（生成 Deck 时跳过重复内容）。
  for (const [, g] of linkGraph) for (const t of g.to) if (!exists(path.join(root, t))) add('error', g.file, 'dangling-link', '挂载导图不存在：' + t);
  {
    const mark = new Map();
    const visit = (n, stack) => {
      if (mark.get(n) === 1) { const i = stack.indexOf(n); add('warn', linkGraph.get(n).file, 'link-cycle', '挂载导图循环引用：' + stack.slice(i).concat(n).join(' → ')); return; }
      if (mark.get(n) === 2 || !linkGraph.has(n)) return;
      mark.set(n, 1);
      for (const t of linkGraph.get(n).to) visit(t.toLowerCase(), stack.concat(n));
      mark.set(n, 2);
    };
    for (const n of linkGraph.keys()) visit(n, []);
  }

  // ---------- Library ----------
  const libPath = path.join(root, LIB_REL);
  const referenced = new Set();
  if (!exists(libPath)) add('error', LIB_REL, 'missing-library', '模板库文件不存在');
  else {
    try {
      const lib = JSON.parse(readText(libPath));
      const ids = new Set();
      for (const t of Array.isArray(lib.template) ? lib.template : []) {
        const id = t && t.promptTemplateID;
        if (!id) { add('error', LIB_REL, 'missing-id', '模板缺少 promptTemplateID'); continue; }
        if (ids.has(id)) add('error', LIB_REL, 'duplicate-template-id', '模板 ID 重复：' + id);
        ids.add(id);
        const f = t && t.promptTemplateContent && t.promptTemplateContent.file;
        if (typeof f !== 'string' || !f) { add('error', LIB_REL, 'missing-file', '模板缺少 file 字段：' + id); continue; }
        const n = rewriteRef(f);
        referenced.add(n);
        if (!exists(path.join(root, n))) add('error', n, 'dangling-template-ref', '模板库引用不存在：' + n);
        const want = ROLE_DIRS[t.promptTemplateDeckRole || 'general'];
        const m = /^library\/([^/]+)\//.exec(n);
        if (want && m && m[1] !== want) add('warn', n, 'role-dir-mismatch', '模板用途 ' + t.promptTemplateDeckRole + ' 应在 library/' + want + '/' + '，实际在 library/' + m[1] + '/');
      }
    } catch (e) { add('error', LIB_REL, 'invalid-json', '模板库 JSON 无效：' + e.message); }
  }
  const libConfig = path.join(root, LIB_CONFIG_REL);
  if (!exists(libConfig)) add('error', LIB_CONFIG_REL, 'missing-library-config', '模板库配置不存在');
  else { try { JSON.parse(readText(libConfig)); } catch (e) { add('error', LIB_CONFIG_REL, 'invalid-json', '模板库配置 JSON 无效：' + e.message); } }
  let orphanCount = 0;
  for (const role of Object.keys(ROLE_DIRS)) {
    const dir = path.join(root, 'library', ROLE_DIRS[role]);
    if (!exists(dir)) continue;
    for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.md'))) {
      const rel = 'library/' + ROLE_DIRS[role] + '/' + nfc(f);
      if (!referenced.has(rel)) { orphanCount++; add('warn', rel, 'orphan-template', '模板文件未被模板库引用'); }
    }
  }

  // ---------- Frameworks ----------
  const fwDir = path.join(root, 'frameworks');
  if (!exists(fwDir)) add('warn', 'frameworks', 'missing-frameworks', '没有框架目录（首次启动会从 seeds/ 补齐）');
  else {
    const ids = new Map();
    for (const e of fs.readdirSync(fwDir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (!e.isDirectory() || e.name.charAt(0) === '.' || e.name.charAt(0) === '_') continue;
      const rel = 'frameworks/' + e.name + '/framework.json';
      const abs = path.join(fwDir, e.name, 'framework.json');
      if (!exists(abs)) { add('error', rel, 'missing-framework-json', '框架目录缺少 framework.json'); continue; }
      try {
        const fw = JSON.parse(readText(abs));
        const id = fw.id || e.name;
        if (id !== e.name) add('warn', rel, 'framework-id-mismatch', 'framework.json id（' + id + '）与目录名（' + e.name + '）不一致');
        if (ids.has(id)) add('error', rel, 'duplicate-framework-id', '框架 id 重复：' + id + '（另见 ' + ids.get(id) + '）');
        ids.set(id, rel);
        if (!fw.title && !fw.name) add('warn', rel, 'framework-no-title', '框架缺少 title/name');
        if (!fw.skeleton || typeof fw.skeleton !== 'object') add('error', rel, 'framework-no-skeleton', '框架缺少 skeleton 对象');
        const metaRel = 'frameworks/' + e.name + '/meta.json';
        if (exists(path.join(fwDir, e.name, 'meta.json'))) {
          try { JSON.parse(readText(path.join(fwDir, e.name, 'meta.json'))); } catch (er) { add('error', metaRel, 'invalid-json', 'meta.json 无效：' + er.message); }
        }
      } catch (er) { add('error', rel, 'invalid-json', 'framework.json 无效：' + er.message); }
    }
    const fwCfg = path.join(root, FW_CONFIG_REL);
    if (!exists(fwCfg)) add('warn', FW_CONFIG_REL, 'missing-framework-config', '框架配置不存在（首次启动会从 seeds/ 补齐）');
    else { try { JSON.parse(readText(fwCfg)); } catch (er) { add('error', FW_CONFIG_REL, 'invalid-json', '框架配置 JSON 无效：' + er.message); } }
    if (exists(path.join(fwDir, 'index.json'))) add('info', 'frameworks/index.json', 'legacy-index', '旧版索引文件，运行时不再读取，可删除');
  }

  // ---------- seed.json（来源台账） ----------
  const seedPath = path.join(root, 'seed.json');
  if (!exists(seedPath)) add('warn', 'seed.json', 'missing-seed', '没有内置文件台账：所有内置内容会显示为“自定义”');
  else {
    try {
      const seed = JSON.parse(readText(seedPath));
      let missing = 0;
      for (const rel of Object.keys(seed.files || {})) if (!exists(path.join(root, rel))) missing++;
      if (missing) add('info', 'seed.json', 'seed-files-missing', '台账中 ' + missing + ' 个文件已被删除或改名（来源显示为“自定义”）');
    } catch (e) { add('error', 'seed.json', 'invalid-json', 'seed.json 无效：' + e.message); }
  }

  // ---------- 备份统计 ----------
  for (const d of ['todos', 'library', 'historylog']) {
    const bak = path.join(root, 'backups', d);
    if (!exists(bak)) continue;
    let n = 0, bytes = 0;
    for (const f of fs.readdirSync(bak)) {
      try { const st = fs.statSync(path.join(bak, f)); if (st.isFile()) { n++; bytes += st.size; } } catch (_) {}
    }
    issues.push({ level: 'info', file: 'backups/' + d, code: 'backups', message: '备份 ' + n + ' 份，' + (bytes / 1024).toFixed(1) + ' KB' });
  }
  // 警告（孤儿模板、缺 title 等）和 info 不使 doctor 失败；悬空引用、无效 JSON 是 error。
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
  for (const d of DATA_DIRS.concat(OPTIONAL_DIRS)) {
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
    'VCSOP 数据迁移工具 v2（vcsop 数据根布局）',
    '',
    '  node scripts/vcsop-data.js export  --work-dir <vcsop 目录> --out <zip> [--with-backups] [--with-logs]',
    '  node scripts/vcsop-data.js verify  <zip>',
    '  node scripts/vcsop-data.js import  <zip> --target <vcsop 目录> [--merge] [--dry-run] [--no-links] [--report <path>]',
    '  node scripts/vcsop-data.js doctor  --work-dir <vcsop 目录>',
    '  node scripts/vcsop-data.js rollback --backup <dir> --target <vcsop 目录>',
    '',
    '说明：work-dir/target 指向 <数据目录>/vcsop（含 todos/ library/ frameworks/ historylog/ exports/ seed.json）；',
    'backups/ 需 --with-backups、logs/ 需 --with-logs；暂存与设置（localStorage）不导出；只支持 vcsop-package v3。'
  ].join('\n'));
}

function parseArgs(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--with-backups' || a === '--with-logs' || a === '--merge' || a === '--dry-run' || a === '--no-links' || a === '--help') opt[a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = true;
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
      const r = exportPackage(opt.workDir || process.cwd(), opt.out, { withBackups: !!opt.withBackups, withLogs: !!opt.withLogs });
      console.log('导出完成：' + r.out);
      console.log('文件数：' + r.fileCount + '，大小：' + r.bytes + ' 字节，包版本：' + r.manifest.version);
      console.log('导图：' + r.manifest.counts.todos + '，模板：' + r.manifest.counts.templates + '，框架：' + r.manifest.counts.frameworks + '，historylog：' + r.manifest.counts.historylog);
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
