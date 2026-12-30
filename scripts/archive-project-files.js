#!/usr/bin/env node
'use strict';
// 仅可逆归档/隔离；不加载应用模块、读取账户，也不提供最终删除。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const posix = p => p.replace(/\\/g, '/');
const sha = b => crypto.createHash('sha256').update(b).digest('hex').toUpperCase();
const LOCK_CODES = new Set(['EACCES', 'EBUSY', 'EPERM', 'ETXTBSY', 'EIO', 'ESTALE']);
const APPROVED_ARCHIVE = new Set([
  'VCSOP-A阶段验证清单.md', 'VCSOP-B6实现笔记.md', 'VCSOP-Builder输出与Deck内容框架衔接设计方案.md',
  'VCSOP-Builder输出与Deck内容框架衔接设计方案-V2.md', 'VCSOP-B阶段实现笔记.md', 'VCSOP-B阶段自动测试修复记录.md',
  'VCSOP-B阶段验证清单.md', 'VCSOP-C1格式v2执行计划.md', 'VCSOP-C1格式v2验证清单.md', 'VCSOP-C2到C4用户配合清单.md',
  'VCSOP-D1D2主页面模块化验证.md', 'VCSOP-D3其余页面模块化验证.md', 'VCSOP-Deck内容框架验证.md',
  'VCSOP-Deck分层集成方案.md', 'VCSOP-Deck规则选择与交付产物诊断.md', 'VCSOP-Deck阶段B汇报脚本方案.md',
  'VCSOP-D阶段前置检查清单.md', 'VCSOP-Obsidian手动启动与本地开发评估.md', 'VCSOP-Obsidian服务控制方案.md',
  'VCSOP-Optimization布局优化方案.md', 'VCSOP-Optimization窄区与生成按钮归类方案.md', 'VCSOP-Prompt常用标签同步修复.md',
  'VCSOP-Prompt库与HistoryLog整改方案.md', 'VCSOP-Prompt面板交互整改方案.md', 'VCSOP-Table视图只读与配色整改.md',
  'VCSOP-Vite环境搭建步骤.md', 'VCSOP-Vite首次构建报错处理.md', 'VCSOP-回归测试清单.md', 'VCSOP-审查总览与整改清单.md',
  'VCSOP-开发计划-任务明细.md', 'VCSOP-数据存储评估与数据库建议.md', 'VCSOP-数据目录与框架管理方案-第三轮.md',
  'VCSOP-数据目录与框架管理方案-第二轮.md', 'VCSOP-整合qflab方案评估.md', 'VCSOP-整合Voice2text方案评估.md',
  'VCSOP-画布键盘快捷键方案.md', 'VCSOP-节点同步问题分析与修复方案.md', 'VCSOP-节点挂载参考文件与思维导图方案.md',
  'VCSOP-设置与日志整改验证.md', 'VCSOP-阶段A中的阶段B功能排查清单.md', 'VCSOP-页面加载速度排查与优化建议.md',
  'VCSOP-风险登记（归档）.md',
  'docs/superpowers/plans/2026-12-28-deckscript-live-generation.md',
  'docs/superpowers/plans/2026-12-28-deckscript-slide-structure.md',
  'docs/superpowers/plans/2026-12-28-deckscript-truncation-save-recovery.md'
]);
const PROTECTED = new Set(['.git', 'vcsop', 'node_modules', 'seeds', 'hosts', 'js', 'src', 'scripts', 'assets', 'styles', 'vendor', 'plab', 'voice2md', 'test', 'release', 'dist', '.manus', '.coze']);
const inside = (root, abs) => { const rel = path.relative(root, abs); return !!rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel); };
const relPath = (root, abs) => posix(path.relative(root, abs));
function fail(message, code = 'EARCHIVE') { const e = new Error(message); e.code = code; return e; }
function isReparse(st) { return st.isSymbolicLink() || (typeof st.attributes === 'number' && (st.attributes & 0x400) !== 0); }
function resolveRelative(root, value, label) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0') || path.isAbsolute(value) || path.win32.isAbsolute(value)) throw fail(label + ' 必须是项目内相对路径');
  const parts = value.split(/[\\/]+/);
  if (parts.some(p => !p || p === '.' || p === '..')) throw fail(label + ' 含空段、. 或 ..：' + value);
  const abs = path.resolve(root, value);
  if (!inside(root, abs)) throw fail(label + ' 越界：' + value);
  return abs;
}
function rejectSymlinkPath(root, abs, lstat = fs.lstatSync, allowMissing = false) {
  const rel = path.relative(root, abs);
  if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw fail('路径必须位于项目内：' + abs);
  let current = root;
  for (const part of rel.split(path.sep)) {
    current = path.join(current, part);
    try {
      const st = lstat(current);
      if (isReparse(st)) throw fail('拒绝符号链接/reparse路径：' + relPath(root, current), 'EREPARSE');
    } catch (err) {
      if (err.code === 'ENOENT' && allowMissing) break;
      throw err;
    }
  }
}
function hashFile(abs, lstat = fs.lstatSync) {
  const before = lstat(abs);
  if (!before.isFile() || isReparse(before)) throw fail('拒绝非普通文件：' + abs);
  const fd = fs.openSync(abs, 'r');
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.size !== before.size || (before.ino && opened.ino && before.ino !== opened.ino)) throw fail('文件在校验时发生变化：' + abs, 'ESTALE');
    const h = crypto.createHash('sha256'), buf = Buffer.allocUnsafe(1024 * 1024); let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
    const after = fs.fstatSync(fd);
    if (after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || (opened.ino && after.ino && opened.ino !== after.ino)) throw fail('文件在哈希期间发生变化：' + abs, 'ESTALE');
    return { bytes: after.size, hash: h.digest('hex').toUpperCase(), mtimeMs: after.mtimeMs };
  } finally { fs.closeSync(fd); }
}
function treeMetadata(abs, root, opts = {}) {
  const lstat = opts.stat || fs.lstatSync, entries = [];
  let count = 0, directories = 0, bytes = 0;
  function walk(current, rel) {
    const before = lstat(current);
    if (isReparse(before)) throw fail('目录树含符号链接/reparse项，拒绝移动：' + relPath(root, current), 'EREPARSE');
    if (before.isFile()) {
      const f = hashFile(current, lstat); count++; bytes += f.bytes;
      entries.push({ path: rel, type: 'F', bytes: f.bytes, sha256: f.hash }); return;
    }
    if (!before.isDirectory()) throw fail('目录树含特殊文件，拒绝移动：' + relPath(root, current));
    directories++; entries.push({ path: rel, type: 'D' });
    const names = fs.readdirSync(current).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
    for (const name of names) walk(path.join(current, name), rel ? rel + '/' + name : name);
    const after = lstat(current);
    if (isReparse(after) || (before.ino && after.ino && before.ino !== after.ino) || before.mtimeMs !== after.mtimeMs) throw fail('目录在枚举期间发生变化：' + relPath(root, current), 'ESTALE');
  }
  walk(abs, '');
  const h = crypto.createHash('sha256');
  entries.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : a.type.localeCompare(b.type));
  for (const e of entries) h.update(JSON.stringify(e) + '\n');
  return { type: fs.lstatSync(abs).isFile() ? 'file' : 'directory', count, directories, bytes, symlinks: 0, hash: h.digest('hex').toUpperCase(), hashType: 'sha256-content-tree-v2' };
}
// 仅供对旧 v1 journal 做可逆恢复；新计划始终使用内容哈希 v2。
function legacyTreeMetadata(abs, root) {
  const st = fs.lstatSync(abs); if (isReparse(st)) throw fail('拒绝 reparse 项');
  if (st.isFile()) { const f = hashFile(abs); return { type: 'file', count: 1, bytes: f.bytes, hash: f.hash, hashType: 'sha256-bytes-v1' }; }
  if (!st.isDirectory()) throw fail('不支持特殊文件');
  const h = crypto.createHash('sha256'); const stack = [abs]; let count = 0, bytes = 0;
  while (stack.length) { const d = stack.pop(); for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name), rel = relPath(root, f), s = fs.lstatSync(f);
    if (isReparse(s)) throw fail('旧 journal 目标含 reparse 项');
    if (s.isDirectory()) { stack.push(f); continue; }
    if (!s.isFile()) throw fail('旧 journal 目标含特殊文件');
    count++; bytes += s.size; h.update('F\0' + relPath(abs, f) + '\0' + s.size + '\0' + s.mtimeMs + '\n');
  } }
  return { type: 'directory', count, bytes, hash: h.digest('hex').toUpperCase(), hashType: 'sha256-tree-metadata-v1' };
}
function currentHead(root) { try { return cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_) { return null; } }
function skipable(err) { return !!(err && LOCK_CODES.has(err.code)); }
function validateMovePaths(action, sourceRel, destinationRel, root) {
  const source = resolveRelative(root, sourceRel, '源路径'), destination = resolveRelative(root, destinationRel, '目标路径');
  const top = sourceRel.split(/[\\/]/)[0].toLowerCase();
  if (PROTECTED.has(top)) throw fail('保护路径不能归档/隔离：' + top);
  if (action === 'archive') {
    if (!APPROVED_ARCHIVE.has(posix(sourceRel))) throw fail('归档源不在本轮文档白名单：' + sourceRel);
    const sourceStat = fs.lstatSync(source);
    if (!sourceStat.isFile() || isReparse(sourceStat)) throw fail('文档归档仅接受白名单中的普通文件：' + sourceRel);
    if (!posix(destinationRel).startsWith('docs/archive/2026-12-pre-1.0/original/')) throw fail('文档归档必须在本轮冻结 original 目录');
  } else if (action === 'quarantine') {
    const sr = posix(sourceRel), tail = sr.startsWith('tmp/') ? sr.slice(4) : '';
    if (!tail || tail.includes('/')) throw fail('隔离只接受 tmp 一级目录/文件：' + sourceRel);
    if (!posix(destinationRel).startsWith('.quarantine/')) throw fail('临时隔离必须在 .quarantine/');
  } else throw fail('不支持的移动动作：' + action);
  if (source === destination || destination.startsWith(source + path.sep) || source.startsWith(destination + path.sep)) throw fail('源目标相互包含');
  return { source, destination };
}
function validatePlan(plan, root = ROOT, opts = {}) {
  root = path.resolve(root);
  if (!plan || plan.schema !== 'vcsop-archive-plan/1' || !Array.isArray(plan.entries) || !plan.entries.length) throw fail('归档计划格式无效或没有条目');
  const getHead = opts.currentHead || currentHead, head = getHead(root);
  if (opts.requireHead && (typeof plan.expectedHead !== 'string' || !plan.expectedHead)) throw fail('apply 必须提供冻结的 expectedHead');
  if (plan.expectedHead && plan.expectedHead !== head && !opts.ignoreHead) throw fail('Git HEAD 已变化，拒绝执行旧计划');
  const seenSource = new Set(), seenTarget = new Set(), entries = [];
  for (const [index, item] of plan.entries.entries()) {
    const action = item.action === 'delete-candidate' ? 'quarantine' : item.action;
    if (!['archive', 'quarantine', 'keep'].includes(action)) throw fail('不支持的动作：' + item.action);
    const source = resolveRelative(root, item.source, '源路径'), sourceRel = relPath(root, source);
    rejectSymlinkPath(root, source, opts.stat || fs.lstatSync);
    const sourceKey = process.platform === 'win32' ? source.toLowerCase() : source;
    if (seenSource.has(sourceKey)) throw fail('重复源路径：' + item.source); seenSource.add(sourceKey);
    if (!fs.existsSync(source)) throw fail('源不存在：' + item.source);
    if (action === 'keep') { entries.push({ index, action, source: sourceRel, destination: null, reason: item.reason || '', status: 'kept' }); continue; }
    if (!item.reason || !String(item.reason).trim()) throw fail('缺少移动理由：' + item.source);
    const targetRel = item.destination, paths = validateMovePaths(action, sourceRel, targetRel, root);
    rejectSymlinkPath(root, paths.destination, opts.stat || fs.lstatSync, true);
    if (fs.existsSync(paths.destination)) throw fail('目标已存在，不覆盖：' + targetRel);
    const targetKey = process.platform === 'win32' ? paths.destination.toLowerCase() : paths.destination;
    if (seenTarget.has(targetKey)) throw fail('重复目标：' + targetRel); seenTarget.add(targetKey);
    if (seenSource.has(targetKey)) throw fail('目标与其他源冲突：' + targetRel);
    const base = { index, action, source: sourceRel, destination: posix(targetRel), reason: item.reason, status: 'planned' };
    try { Object.assign(base, (opts.metadata || treeMetadata)(source, root, opts)); }
    catch (err) { if (!skipable(err)) throw err; Object.assign(base, { status: 'skipped', error: err.message }); }
    entries.push(base);
  }
  return { entries, head };
}
function reportPath(root, value, label = '报告路径', lstat = fs.lstatSync) {
  const abs = path.isAbsolute(value) ? path.resolve(value) : resolveRelative(root, value, label);
  if (!inside(root, abs) || !abs.toLowerCase().endsWith('.json')) throw fail(label + ' 必须是项目内 JSON 文件');
  rejectSymlinkPath(root, abs, lstat, true);
  return abs;
}
function atomicJson(file, obj, root = ROOT) {
  rejectSymlinkPath(root, file, fs.lstatSync, true);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  rejectSymlinkPath(root, file, fs.lstatSync, true);
  const temp = file + '.' + process.pid + '.' + Date.now() + '.tmp';
  try { fs.writeFileSync(temp, JSON.stringify(obj, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' }); fs.renameSync(temp, file); }
  catch (err) { try { fs.unlinkSync(temp); } catch (_) {} throw err; }
}
function journalFrom(report, head) {
  const operations = report.entries.filter(e => e.action !== 'keep').map(e => ({ ...e }));
  const moved = operations.filter(e => e.status === 'moved').length, failures = operations.some(e => ['failed', 'skipped'].includes(e.status));
  const status = failures ? (moved ? 'partial' : 'failed') : operations.length && moved === operations.length ? 'complete' : 'planned';
  return { schema: 'vcsop-archive-journal/2', createdAt: report.createdAt, head, status, operations };
}
function sameMeta(a, b) { return a.type === b.type && a.count === b.count && a.bytes === b.bytes && a.hash === b.hash; }
function writePair(writer, reportFile, journalFile, report, head, root) {
  writer(reportFile, report, root);
  writer(journalFile, journalFrom(report, head), root);
}
function executePlan(plan, opts = {}) {
  const root = path.resolve(opts.root || ROOT), apply = opts.apply === true;
  const v = validatePlan(plan, root, { ...opts, requireHead: apply });
  const outFile = opts.writeReport === false ? null : reportPath(root, opts.reportPath || 'tmp/archive-execution-report.json');
  const logFile = outFile && outFile.replace(/\.json$/i, '-journal.json');
  if (outFile && (fs.existsSync(outFile) || fs.existsSync(logFile))) throw fail('报告或 journal 已存在，拒绝覆盖');
  const report = { schema: 'vcsop-archive-report/2', createdAt: new Date().toISOString(), head: v.head, apply, ok: true, status: apply ? 'planned' : 'dry-run', entries: v.entries.map(e => ({ ...e })), failures: [] };
  for (const e of report.entries) if (e.status === 'skipped') { report.ok = false; report.failures.push({ source: e.source, destination: e.destination, error: e.error, status: 'skipped' }); }
  const writer = opts.writeJson || atomicJson;
  if (!apply) {
    for (const e of report.entries) if (e.status === 'planned') e.status = 'dry-run';
    if (outFile) writer(outFile, report, root);
    return report;
  }
  if (outFile) writePair(writer, outFile, logFile, report, v.head, root); // 写入失败时尚未移动任何源。
  const metadata = opts.metadata || treeMetadata, getHead = opts.currentHead || currentHead;
  for (const e of report.entries) {
    if (e.action === 'keep' || e.status === 'skipped') continue;
    let moved = false;
    try {
      if (getHead(root) !== plan.expectedHead) throw fail('Git HEAD 在执行过程中发生变化', 'ESTALE');
      const src = resolveRelative(root, e.source, '源路径'), dst = resolveRelative(root, e.destination, '目标路径');
      rejectSymlinkPath(root, src); rejectSymlinkPath(root, dst, fs.lstatSync, true);
      if (e.action === 'archive') {
        const sourceStat = fs.lstatSync(src);
        if (!sourceStat.isFile() || isReparse(sourceStat)) throw fail('文档归档源不再是普通文件：' + e.source, 'ESTALE');
      }
      const before = metadata(src, root, opts);
      if (!sameMeta(before, e)) throw fail('源内容/元数据已变化，跳过：' + e.source, 'ESTALE');
      fs.mkdirSync(path.dirname(dst), { recursive: true }); rejectSymlinkPath(root, dst, fs.lstatSync, true);
      if (fs.existsSync(dst)) throw fail('目标已存在，不覆盖：' + e.destination);
      fs.renameSync(src, dst); moved = true;
      const after = metadata(dst, root, opts);
      if (!sameMeta(after, before)) throw fail('移动后内容哈希/字节数不一致', 'ESTALE');
      const movedAt = new Date().toISOString(), coolingUntil = e.action === 'quarantine' ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString() : null;
      Object.assign(e, { status: 'moved', movedAt, beforeBytes: before.bytes, afterBytes: after.bytes, beforeSha256: before.hash, afterSha256: after.hash, hashType: before.hashType,
        ...(coolingUntil ? { quarantineCoolingPeriodDays: 7, quarantineUntil: coolingUntil } : {}) });
      if (outFile) writePair(writer, outFile, logFile, report, v.head, root);
    } catch (err) {
      if (moved) {
        try {
          const src = resolveRelative(root, e.source, '源路径'), dst = resolveRelative(root, e.destination, '目标路径');
          if (fs.existsSync(src)) throw fail('失败恢复源路径已被占用，未覆盖：' + e.source);
          if (!fs.existsSync(dst)) throw fail('移动目标已不存在，无法恢复：' + e.destination);
          fs.renameSync(dst, src);
          const restored = metadata(src, root, opts);
          if (!sameMeta(restored, e)) throw fail('失败恢复后内容哈希与计划不一致：' + e.source, 'ESTALE');
          Object.assign(e, { restoredAfterError: true });
        } catch (restoreErr) { e.restoreError = restoreErr.message; }
      }
      Object.assign(e, { status: skipable(err) || err.code === 'ESTALE' ? 'skipped' : 'failed', error: err.message });
      report.ok = false; report.failures.push({ source: e.source, destination: e.destination, error: err.message, status: e.status, restoredAfterError: !!e.restoredAfterError, restoreError: e.restoreError || null });
      if (outFile) { try { writePair(writer, outFile, logFile, report, v.head, root); } catch (writeErr) { report.persistenceError = writeErr.message; } }
    }
  }
  report.status = journalFrom(report, v.head).status;
  if (outFile) writePair(writer, outFile, logFile, report, v.head, root);
  return report;
}
function validateJournalOperation(e, root, seen) {
  const action = e.action === 'delete-candidate' ? 'quarantine' : e.action;
  if (e.status !== 'moved') throw fail('journal 含非 moved 操作，拒绝回滚');
  const paths = validateMovePaths(action, e.source, e.destination, root);
  for (const p of [paths.source, paths.destination]) {
    const key = process.platform === 'win32' ? p.toLowerCase() : p;
    if (seen.has(key)) throw fail('journal 路径重复，拒绝回滚'); seen.add(key);
  }
  rejectSymlinkPath(root, paths.source, fs.lstatSync, true); rejectSymlinkPath(root, paths.destination);
  if (fs.existsSync(paths.source)) throw fail('回滚源路径已被占用，拒绝覆盖：' + e.source);
  if (!fs.existsSync(paths.destination)) throw fail('回滚目标不存在：' + e.destination);
  if (e.hashType === 'sha256-tree-metadata-v1') throw fail('旧版目录 journal 仅含元数据哈希，无法验证文件字节；拒绝自动回滚');
  if (!['sha256-content-tree-v2', 'sha256-bytes-v1'].includes(e.hashType)) throw fail('journal 哈希算法缺失或未知');
  return { source: paths.source, destination: paths.destination, action };
}
function journalMetadata(file, root, hashType) { return hashType === 'sha256-tree-metadata-v1' || hashType === 'sha256-bytes-v1' ? legacyTreeMetadata(file, root) : treeMetadata(file, root); }
function rollbackJournal(journal, opts = {}) {
  const root = path.resolve(opts.root || ROOT), getHead = opts.currentHead || currentHead;
  if (!journal || !['vcsop-archive-journal/1', 'vcsop-archive-journal/2'].includes(journal.schema) || !Array.isArray(journal.operations)) throw fail('回滚日志格式无效');
  if (typeof journal.head !== 'string' || !journal.head || getHead(root) !== journal.head) throw fail('journal 缺少当前 HEAD 或 HEAD 已变化，拒绝回滚');
  const allowedStatuses = new Set(['moved', 'skipped', 'failed', 'planned']);
  if (journal.operations.some(e => !e || !allowedStatuses.has(e.status))) throw fail('journal 操作状态无效或已回滚，拒绝重复/伪造回滚');
  const seen = new Set(), validated = journal.operations.filter(e => e && e.status === 'moved').slice().reverse().map(e => ({ entry: { ...e }, paths: validateJournalOperation(e, root, seen) }));
  const outFile = opts.writeReport === false ? null : (opts.reportPath ? reportPath(root, opts.reportPath, '回滚报告路径') : null);
  if (outFile && fs.existsSync(outFile)) throw fail('回滚报告已存在，拒绝覆盖');
  const report = { schema: 'vcsop-archive-rollback-report/2', createdAt: new Date().toISOString(), head: journal.head, ok: true, status: 'planned', entries: [], failures: [] };
  const writer = opts.writeJson || atomicJson;
  if (outFile) writer(outFile, report, root);
  for (const item of validated) {
    const e = item.entry, { source, destination } = item.paths; let reversed = false;
    try {
      const actual = journalMetadata(destination, root, e.hashType);
      if (actual.count !== e.count || actual.bytes !== e.bytes || actual.hash !== e.hash) throw fail('回滚目标内容/哈希变化，拒绝回滚');
      fs.mkdirSync(path.dirname(source), { recursive: true }); rejectSymlinkPath(root, source, fs.lstatSync, true);
      if (fs.existsSync(source)) throw fail('回滚源路径已被占用，拒绝覆盖');
      fs.renameSync(destination, source); reversed = true;
      const restored = journalMetadata(source, root, e.hashType);
      if (restored.count !== actual.count || restored.bytes !== actual.bytes || restored.hash !== actual.hash) throw fail('回滚后验证失败');
      Object.assign(e, { status: 'rolled-back', rolledBackAt: new Date().toISOString() }); report.entries.push(e);
      if (outFile) writer(outFile, report, root);
    } catch (err) {
      if (reversed) { try { if (!fs.existsSync(destination) && fs.existsSync(source)) fs.renameSync(source, destination); } catch (restoreErr) { e.restoreError = restoreErr.message; } }
      Object.assign(e, { status: 'rollback-failed', error: err.message }); report.entries.push(e); report.failures.push({ source: e.source, destination: e.destination, error: err.message, restoreError: e.restoreError || null }); report.ok = false;
      if (outFile) { try { writer(outFile, report, root); } catch (writeErr) { report.persistenceError = writeErr.message; } }
    }
  }
  report.status = report.failures.length ? (report.entries.some(e => e.status === 'rolled-back') ? 'partial' : 'failed') : 'complete';
  if (outFile) writer(outFile, report, root);
  return report;
}
function parseArgs(args) {
  const o = { apply: false, root: ROOT };
  for (const a of args) {
    if (a === '--apply') o.apply = true;
    else if (a === '--dry-run') o.apply = false;
    else if (/^--(?:plan|report|rollback|root)=/.test(a)) { const i = a.indexOf('='); o[a.slice(2, i)] = a.slice(i + 1); }
    else throw fail('不支持的参数：' + a);
  }
  return o;
}
function main() {
  try {
    const o = parseArgs(process.argv.slice(2)), root = fs.realpathSync(ROOT);
    if (o.root && path.resolve(o.root) !== path.resolve(ROOT)) throw fail('CLI 不接受项目根目录以外的 --root；测试根仅通过函数参数传入');
    const input = value => { const abs = resolveRelative(root, value, '输入文件'); rejectSymlinkPath(root, abs); if (!fs.lstatSync(abs).isFile()) throw fail('输入必须是普通文件'); return abs; };
    const out = reportPath(root, o.report || (o.rollback ? 'tmp/archive-rollback-report.json' : 'tmp/archive-execution-report.json'));
    let report;
    if (o.rollback) report = rollbackJournal(JSON.parse(fs.readFileSync(input(o.rollback), 'utf8')), { root, reportPath: relPath(root, out) });
    else {
      if (!o.plan) throw fail('必须显式传 --plan=项目内JSON');
      const plan = JSON.parse(fs.readFileSync(input(o.plan), 'utf8'));
      report = executePlan(plan, { root, apply: o.apply, reportPath: relPath(root, out) });
    }
    console.log(JSON.stringify({ ok: report.ok, apply: report.apply === true, mode: o.rollback ? 'rollback' : report.apply ? 'apply' : 'dry-run', moved: report.entries.filter(e => e.status === 'moved').length, failed: report.failures.length, status: report.status, report: relPath(root, out) }, null, 2));
    if (!report.ok) process.exitCode = 1;
  } catch (e) { console.error('归档工具拒绝执行：' + e.message); process.exitCode = 1; }
}
if (require.main === module) main();
module.exports = { executePlan, rollbackJournal, validatePlan, parseArgs, treeMetadata, inside, rejectSymlinkPath, reportPath, PROTECTED, APPROVED_ARCHIVE };
