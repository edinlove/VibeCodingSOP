// 2026-12-26 plab 二期：为课程文件夹生成 合集目录.md（qflab scripts/make_collection.py 的 Node 移植）。
// 只收录第一层（不递归，Q：不连子文件夹收录），输出与 Python 逐字一致：
//   # {去 NN- 前缀的文件夹名}：讲次目录
//
//   > 所属讲义：[标题](/相对路径.md)        ← README.md / {文件夹名}.md / {去前缀文件夹名}.md 第一个存在的
//
//   1. [标题](/相对路径.md)
// 写盘前备份到 <数据目录>/vcsop/backups/plab/collections/<YYYYMMDD-HHmmss>/<rel>.bak，临时文件 + rename 原子写入。
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('./compat');
const { DirIndex, COLLECTION } = require('./dir-index');

const NUM_RE = /^(\d+)-/;
const SKIP = new Set(['README.md', COLLECTION]);
const MAX_FOLDERS = 50;
const RULES = createSortRules();

function createSortRules() {
  const sort_key = name => { const m = NUM_RE.exec(name); return m ? [0, parseInt(m[1], 10), name] : [1, 0, name]; };
  const display = name => name.replace(NUM_RE, '');
  return { sort_key, display };
}

function isFile(p) { try { return fs.statSync(p, { throwIfNoEntry: false })?.isFile() === true; } catch (_) { return false; } }
function isDir(p) { try { return fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() === true; } catch (_) { return false; } }
function realpath(p) { try { return fs.realpathSync(p); } catch (_) { return path.resolve(p); } }
function readText(p) { try { const s = fs.readFileSync(p, 'utf8'); return s.indexOf('\r') >= 0 ? s.replace(/\r\n?/g, '\n') : s; } catch (_) { return null; } }
function toPosix(p) { return p.split(path.sep).join('/'); }

// Python 版 title_of：首个以 '# ' 开头的行（strip 后），否则去前缀的文件名
function titleOf(p) {
  const text = readText(p);
  if (text !== null) {
    for (const line of text.split('\n')) {
      const s = line.trim();
      if (s.startsWith('# ')) return s.slice(2).trim();
    }
  }
  return RULES.display(path.parse(path.basename(p)).name);
}

// vault 相对目录（posix）→ 绝对路径；非法返回 null
function folderAbs(vaultReal, rel) {
  rel = String(rel == null ? '' : rel).replace(/\\/g, '/').trim().replace(/^\/+|\/+$/g, '');
  if (rel === '' || rel.includes('\0')) return [null, '文件夹路径为空'];
  if (rel.split('/').some(seg => seg === '' || seg === '.' || seg === '..' || seg.startsWith('.') || seg.startsWith('_'))) return [null, '文件夹路径不合法：' + rel];
  const abs = path.join(vaultReal, ...rel.split('/'));
  if (!isDir(abs)) return [null, '不是文件夹：' + rel];
  const real = realpath(abs);
  if (!(real === vaultReal || real.startsWith(vaultReal + path.sep))) return [null, '文件夹不在 vault 内：' + rel];
  return [abs, null];
}

function relOf(vaultReal, abs) { return toPosix(path.relative(vaultReal, abs)); }

function lessons(folder) {
  const names = new Set([path.basename(folder), RULES.display(path.basename(folder))]);
  let files = [];
  try { files = fs.readdirSync(folder); } catch (_) { files = []; }
  const items = [];
  for (const name of files) {
    if (!name.endsWith('.md')) continue;
    if (name.startsWith('.') || name.startsWith('_')) continue;
    if (SKIP.has(name)) continue;
    if (names.has(path.parse(name).name)) continue;
    if (!isFile(path.join(folder, name))) continue;
    items.push(name);
  }
  return items.sort((a, b) => C.cmpLists(RULES.sort_key(a), RULES.sort_key(b)));
}

// 纯函数：渲染一个文件夹的 合集目录.md（链接为 vault 相对路径 /路径/文件.md）；无讲义时 content=null
function renderCollection(folder, vaultReal) {
  const relDir = vaultReal ? toPosix(path.relative(vaultReal, folder)) : '';
  const route = f => '/' + (relDir ? relDir + '/' : '') + f;
  const rels = lessons(folder);
  if (!rels.length) return { count: 0, content: null, items: [], dirPage: null };
  const name = RULES.display(path.basename(folder));
  const lines = [`# ${name}：讲次目录`, ''];
  let dirPage = null;
  for (const cand of ['README.md', path.basename(folder) + '.md', name + '.md']) {
    if (isFile(path.join(folder, cand))) { dirPage = cand; break; }
  }
  if (dirPage) lines.push(`> 所属讲义：[${titleOf(path.join(folder, dirPage))}](${route(dirPage)})`, '');
  const items = rels.map((f, i) => {
    const title = titleOf(path.join(folder, f));
    lines.push(`${i + 1}. [${title}](${route(f)})`);
    return { file: f, title };
  });
  return { count: items.length, content: lines.join('\n') + '\n', items, dirPage };
}

// 计算计划（不写盘）：items[{folder, rel, status, count, exists, content, items, dirPage, error}]
// status：new（将新建）/ overwrite（将覆盖）/ skip（已存在·跳过）/ none（无讲义）/ error
function planCollections(vaultReal, folders, opts) {
  const force = !!(opts && opts.force);
  const list = Array.isArray(folders) ? folders : [];
  const items = [];
  let seen = new Set();
  for (const raw of list) {
    const relRaw = String(raw == null ? '' : raw).replace(/\\/g, '/').trim().replace(/^\/+|\/+$/g, '');
    if (seen.has(relRaw)) continue;
    seen.add(relRaw);
    const [abs, err] = folderAbs(vaultReal, relRaw);
    if (abs === null) { items.push({ folder: relRaw, rel: relRaw, status: 'error', error: err, count: 0 }); continue; }
    const rel = relOf(vaultReal, abs);
    const r = renderCollection(abs, vaultReal);
    const target = path.join(abs, COLLECTION);
    const exists = isFile(target);
    let status = 'new';
    if (!r.content) status = 'none';
    else if (exists) status = force ? 'overwrite' : 'skip';
    items.push({ folder: rel, rel, status, count: r.count, exists, content: r.content, items: r.items, dirPage: r.dirPage, target: toPosix(path.relative(vaultReal, target)) });
  }
  return items;
}

function stamp(d) {
  d = d || new Date();
  const p = n => (n < 10 ? '0' : '') + n;
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function writeAtomic(target, text, tmpDir) {
  fs.mkdirSync(tmpDir, { recursive: true });
  const tmp = path.join(tmpDir, `${path.basename(target)}.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmp, text, 'utf8');
  try { fs.renameSync(tmp, target); }
  catch (e) { try { fs.unlinkSync(tmp); } catch (_) { /* ignore */ } throw e; }
}

// 写盘：只写 status 为 new/overwrite 的项；overwrite 先备份原文件。返回 {ok, items, written, entries, backupDir, errors}
function writeCollections(vaultReal, folders, opts) {
  opts = opts || {};
  const plan = planCollections(vaultReal, folders, { force: opts.force });
  const errors = plan.filter(it => it.status === 'error');
  const todo = plan.filter(it => it.status === 'new' || it.status === 'overwrite');
  if (errors.length) return { ok: false, items: plan, written: 0, entries: 0, backupDir: null, errors };
  if (plan.length > MAX_FOLDERS) return { ok: false, items: plan, written: 0, entries: 0, backupDir: null, errors: [{ error: `一次最多写 ${MAX_FOLDERS} 个文件夹（当前 ${plan.length} 个）` }] };
  let backupDir = null;
  if (opts.backupDir && todo.some(it => it.exists)) {
    backupDir = path.join(opts.backupDir, 'collections', stamp());
  }
  const done = [];
  try {
    for (const it of todo) {
      const target = path.join(vaultReal, ...it.target.split('/'));
      const [abs] = folderAbs(vaultReal, it.rel);
      if (abs === null || realpath(path.dirname(target)) !== abs) throw new Error('写入前复核失败：' + it.rel);
      if (it.exists) {
        if (!backupDir) throw new Error('缺少备份目录，拒绝覆盖：' + it.rel);
        const bak = path.join(backupDir, ...(it.target + '.bak').split('/'));
        fs.mkdirSync(path.dirname(bak), { recursive: true });
        fs.copyFileSync(target, bak);
        it.backup = toPosix(path.relative(path.dirname(opts.backupDir), bak));
      }
      writeAtomic(target, it.content, opts.tmpDir || backupDir || path.dirname(opts.backupDir || vaultReal));
      it.status = it.exists ? 'overwritten' : 'created';
      done.push(it);
    }
  } catch (err) {
    return { ok: false, items: plan, written: done.length, entries: done.reduce((n, it) => n + it.count, 0), backupDir, errors: [{ error: err && err.message || String(err), folder: done.length < todo.length ? todo[done.length].rel : null }] };
  }
  return { ok: true, items: plan, written: done.length, entries: done.reduce((n, it) => n + it.count, 0), backupDir, errors: [] };
}

// 文件夹树（只列文件夹，隐藏 . 与 _ 开头；最多 depth 层）
function folderTree(vaultReal, rel, depth) {
  const [abs, err] = rel ? folderAbs(vaultReal, rel) : [vaultReal, null];
  if (abs === null) return { error: err };
  depth = Math.max(0, Math.min(Number(depth) || 2, 8));
  let idx = null;
  try { idx = new DirIndex(vaultReal, { useGit: false }); } catch (_) { idx = null; }
  const walk = (a, d, parentRel) => {
    let entries;
    try { entries = fs.readdirSync(a, { withFileTypes: true }); } catch (_) { return []; }
    const names = entries.filter(e => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('_'))
      .map(e => e.name).sort((x, y) => C.cmpLists(RULES.sort_key(x), RULES.sort_key(y)));
    return names.map(name => {
      const r = parentRel ? `${parentRel}/${name}` : name;
      const child = path.join(a, name);
      const course = isFile(path.join(child, COLLECTION));
      const node = { rel: r, name, title: RULES.display(name), course, hasCollection: course, children: d > 0 ? walk(child, d - 1, r) : null };
      if (course && idx) { try { node.count = idx.collection_lectures(r).size; } catch (_) { /* ignore */ } }
      return node;
    });
  };
  const rootRel = relOf(vaultReal, abs);
  const root = { rel: rootRel, name: path.basename(abs), title: RULES.display(path.basename(abs)), course: isFile(path.join(abs, COLLECTION)), children: walk(abs, depth - 1, rootRel) };
  if (root.course && idx) { try { root.count = idx.collection_lectures(rootRel).size; } catch (_) { /* ignore */ } }
  return { node: root };
}

module.exports = { renderCollection, planCollections, writeCollections, folderTree, folderAbs, titleOf, stamp, MAX_FOLDERS, COLLECTION };
