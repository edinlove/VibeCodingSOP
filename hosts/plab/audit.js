// 2026-12-26 plab 二期：审计目录页里手写的列表行是否与“目录列表”指令生成的内容重复。
// qflab scripts/audit_dir_pages.py 的 Node 移植：
// - 只处理含 <!-- 目录列表 --> 指令的 .md；生成集合 = 每个块 _render_block_text 里的链接（norm 成 vault 相对路径）
// - 代码块、引用块（> 开头）、注释块里的行不算
// - 一行里所有链接都在生成集合里 → 重复行（strip 时删除）
// 删除前把原文件整份备份到 <数据目录>/vcsop/backups/plab/audit/<YYYYMMDD-HHmmss>/<rel>.bak，并按最新扫描结果复核。
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('./compat');
const { DirIndex, findBlocks, universalNewlines } = require('./dir-index');
const { stamp } = require('./collection');

const LINK_RE = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const FENCE_RE = /^(`{3,}|~{3,})/;

function norm(link, base) {
  link = C.stripChars(C.strip(link), '<>').split('#')[0];
  if (link.startsWith('/')) return C.normpath(link.replace(/^\/+/, ''));
  return C.normpath(C.join([base || '', link]));
}
function linksOf(line) { LINK_RE.lastIndex = 0; const out = []; let m; while ((m = LINK_RE.exec(line)) !== null) out.push(m[1]); return out; }
function readText(p) { try { return universalNewlines(fs.readFileSync(p, 'utf8')); } catch (_) { return null; } }
function posixDirname(rel) { const i = rel.lastIndexOf('/'); return i >= 0 ? rel.slice(0, i) : ''; }

// 逐行判定：返回 { dup:[行号], keep:[保留的行] }；与 Python 循环逐行一致
function scanLines(text, generated, base) {
  const lines = text.split('\n');
  const dup = [], keep = [];
  let inCode = false, fence = '', inBlock = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], no = i + 1;
    const m = FENCE_RE.exec(line.trimStart());
    if (m) {
      if (!inCode) { inCode = true; fence = m[1]; }
      else if (m[1][0] === fence[0] && m[1].length >= fence.length) inCode = false;
      keep.push(line);
      continue;
    }
    if (line.includes('<!--')) inBlock = true;
    if (inBlock) { keep.push(line); if (line.includes('-->')) inBlock = false; continue; }
    if (inCode || line.trimStart().startsWith('>')) { keep.push(line); continue; }
    const links = linksOf(line).map(x => norm(x, base));
    if (links.length && links.every(l => generated.has(l))) dup.push({ line: no, links });
    else keep.push(line);
  }
  return { dup, keep };
}

function auditPage(idx, vaultReal, abs) {
  const rel = path.relative(vaultReal, abs).split(path.sep).join('/');
  const text = readText(abs);
  if (text === null || !text.includes('目录列表')) return null;
  const blocks = findBlocks(text);
  if (!blocks.length) return null;
  const base = posixDirname(rel);
  const generated = new Set();
  for (const b of blocks) for (const x of linksOf(idx._render_block_text(b, rel))) generated.add(norm(x, base));
  if (!generated.size) return null;
  const r = scanLines(text, generated, base);
  if (!r.dup.length) return null;
  const items = r.dup.map(d => {
    const uniq = [];
    for (const l of d.links) if (!uniq.includes(l)) uniq.push(l);
    return { line: d.line, text: text.split('\n')[d.line - 1], links: uniq };
  });
  return { file: rel, count: items.length, items };
}

// 扫描整个 vault；返回 {summary:{files, lines}, files:[{file,count,items}], items:[扁平]}
function scan(vaultReal) {
  const idx = new DirIndex(vaultReal, { useGit: false });
  const files = [];
  const walk = dir => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    const dirs = entries.filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name).sort(C.cmpCodePoints);
    const fsx = entries.filter(e => !e.isDirectory() && e.name.endsWith('.md')).map(e => e.name).sort(C.cmpCodePoints);
    for (const f of fsx) { try { const r = auditPage(idx, vaultReal, path.join(dir, f)); if (r) files.push(r); } catch (_) { /* 单个页面失败不影响其他 */ } }
    for (const d of dirs) walk(path.join(dir, d));
  };
  walk(vaultReal);
  const items = [];
  files.forEach((f, fi) => f.items.forEach(it => items.push(Object.assign({ fileIndex: fi }, it))));
  return { summary: { files: files.length, lines: items.length }, files, items };
}

function writeAtomic(target, text, tmpDir) {
  fs.mkdirSync(tmpDir, { recursive: true });
  const tmp = path.join(tmpDir, `${path.basename(target)}.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmp, text, 'utf8');
  try { fs.renameSync(tmp, target); } catch (e) { try { fs.unlinkSync(tmp); } catch (_) { /* ignore */ } throw e; }
}

// 删除：items=[{file, lines:[行号]}]；按最新扫描复核，只删仍是重复行的行
function strip(vaultReal, items, backupBaseDir) {
  const fresh = scan(vaultReal);
  const idx = new DirIndex(vaultReal, { useGit: false });
  const byFile = new Map(fresh.files.map(f => [f.file, f]));
  const out = [];
  let removed = 0;
  let backupDir = null;
  const errors = [];
  const req = Array.isArray(items) ? items : [];
  for (const it of req) {
    const file = String(it && it.file || '').replace(/\\/g, '/');
    const want = Array.isArray(it && it.lines) ? it.lines.map(Number).filter(n => Number.isInteger(n) && n > 0) : [];
    const f = byFile.get(file);
    const target = path.join(vaultReal, ...file.split('/'));
    const real = (() => { try { return fs.realpathSync(target); } catch (_) { return null; } })();
    if (!f || !real || !real.startsWith(vaultReal + path.sep) || !file.endsWith('.md')) { errors.push({ file, error: '最新扫描中已无此重复行，已跳过' }); continue; }
    const text = readText(target);
    if (text === null) { errors.push({ file, error: '读取失败，已跳过' }); continue; }
    const rel = path.relative(vaultReal, real).split(path.sep).join('/');
    const blocks = findBlocks(text);
    const base = posixDirname(rel);
    const generated = new Set();
    for (const b of blocks) for (const x of linksOf(idx._render_block_text(b, rel))) generated.add(norm(x, base));
    const dupSet = new Set(scanLines(text, generated, base).dup.map(d => d.line));
    const remove = want.filter(n => dupSet.has(n));
    const skipped = want.filter(n => !dupSet.has(n));
    if (!remove.length) { out.push({ file, removed: [], skipped }); continue; }
    if (!backupBaseDir) throw new Error('缺少备份目录，拒绝删除');
    if (!backupDir) backupDir = path.join(backupBaseDir, 'audit', stamp());
    const bak = path.join(backupDir, ...(rel + '.bak').split('/'));
    fs.mkdirSync(path.dirname(bak), { recursive: true });
    fs.copyFileSync(real, bak);
    const rm = new Set(remove);
    const keep = text.split('\n').filter((_, i) => !rm.has(i + 1));
    writeAtomic(real, keep.join('\n'), backupDir);
    removed += remove.length;
    out.push({ file, removed: remove.sort((a, b) => a - b), skipped, backup: path.relative(path.dirname(backupBaseDir), bak).split(path.sep).join('/') });
  }
  return { ok: errors.length === 0, removed, files: out, backupDir, errors };
}

module.exports = { scan, strip, scanLines, norm, linksOf, LINK_RE };
