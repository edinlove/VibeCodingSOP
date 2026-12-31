#!/usr/bin/env node
'use strict';
// 只读索引/恢复预检：不改写批次清单，不移动归档，不读取业务数据或账户。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const posix = value => value.replace(/\\/g, '/');
const hash = value => String(value || '').toUpperCase();
const BATCHES = [
  { batch: 'T1', manifest: 'docs/archive/2026-12-pre-1.0/manifest.json' },
  { batch: 'T5', manifest: 'docs/archive/2026-12-30-t5-cleanup/manifest.json' }
];
function fail(message, code = 'EARCHIVEINDEX') { const error = new Error(message); error.code = code; return error; }
function relativeInside(root, value, label) {
  if (typeof value !== 'string' || !value || value.includes('\0') || path.isAbsolute(value) || path.win32.isAbsolute(value)) throw fail(label + ' 必须是项目内相对路径');
  if (value.split(/[\\/]+/).some(part => !part || part === '.' || part === '..')) throw fail(label + ' 含空段或越界段');
  const abs = path.resolve(root, value), rel = path.relative(root, abs);
  if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw fail(label + ' 越界');
  return { abs, rel: posix(rel) };
}
function rejectReparse(abs, allowMissing = false) {
  let current = path.parse(path.resolve(abs)).root;
  for (const part of path.relative(current, path.resolve(abs)).split(path.sep)) {
    if (!part) continue;
    current = path.join(current, part);
    try {
      const st = fs.lstatSync(current);
      if (st.isSymbolicLink() || (typeof st.attributes === 'number' && (st.attributes & 0x400) !== 0)) throw fail('拒绝符号链接/reparse：' + current, 'EREPARSE');
    } catch (error) { if (allowMissing && error.code === 'ENOENT') break; else throw error; }
  }
}
function fileIdentity(root, value, opts = {}) {
  const resolved = opts.external ? { abs: path.resolve(value), rel: null } : relativeInside(root, value, opts.label || '文件路径');
  if (opts.external && !path.isAbsolute(value)) throw fail('外部原件备份必须记录实际绝对路径');
  rejectReparse(resolved.abs, opts.allowMissing);
  const before = fs.lstatSync(resolved.abs);
  if (!before.isFile()) throw fail('只接受普通文件：' + resolved.abs);
  const fd = fs.openSync(resolved.abs, 'r');
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.size !== before.size || (before.ino && opened.ino && before.ino !== opened.ino)) throw fail('校验期间文件变化', 'ESTALE');
    const h = crypto.createHash('sha256'), buffer = Buffer.allocUnsafe(1024 * 1024); let n;
    while ((n = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) h.update(buffer.subarray(0, n));
    const after = fs.fstatSync(fd);
    if (after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || (opened.ino && after.ino && opened.ino !== after.ino)) throw fail('哈希期间文件变化', 'ESTALE');
    return { path: resolved.rel || resolved.abs, bytes: after.size, sha256: h.digest('hex').toUpperCase(), exists: true };
  } finally { fs.closeSync(fd); }
}
function absentIdentity(root, value, opts = {}) {
  const resolved = opts.external ? { abs: path.resolve(value), rel: null } : relativeInside(root, value, '原始源路径');
  rejectReparse(resolved.abs, true);
  return { path: resolved.rel || resolved.abs, bytes: 0, sha256: null, exists: false };
}
function currentHead(root) { try { return cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_) { return null; } }
function linkCount(links) {
  if (!Array.isArray(links)) throw fail('linkChanges 必须是数组');
  return links.reduce((sum, link) => sum + (typeof link === 'string' ? 1 : Number(link && link.count || 1)), 0);
}
function sourceStatus(text) {
  const begin = '<!-- BEGIN:ARCHIVE-CURRENT-STATUS -->', end = '<!-- END:ARCHIVE-CURRENT-STATUS -->';
  const statuses = [], pattern = /<!-- BEGIN:ARCHIVE-CURRENT-STATUS\s*([\s\S]*?)\s*END:ARCHIVE-CURRENT-STATUS -->/g;
  for (const match of text.matchAll(pattern)) statuses.push(JSON.parse(match[1]));
  if (statuses.length !== 1 || text.indexOf(begin) !== text.lastIndexOf(begin) || text.indexOf(end) !== text.lastIndexOf(end)) throw fail('当前归档状态标记必须恰好出现一次');
  const value = statuses[0];
  if (value.schema !== 'vcsop-archive-current-status/1' || !Array.isArray(value.completedBatches) || !Array.isArray(value.pendingBatches)) throw fail('当前归档状态格式无效');
  if (new Set(value.completedBatches).size !== value.completedBatches.length || new Set(value.pendingBatches).size !== value.pendingBatches.length) throw fail('当前归档批次重复');
  if (value.completedBatches.some(batch => value.pendingBatches.includes(batch))) throw fail('当前归档状态冲突：已完成批次同时仍待执行');
  if (value.t5Moves !== 36 || value.t5PermanentDeletions !== 0 || value.t0Operations !== 0) throw fail('当前归档状态计数与已批准范围不符');
  return value;
}
function validateCurrentStatus(root = ROOT, files = ['docs/MAINTENANCE.md', 'docs/superpowers/plans/2026-12-29-archive-cleanup-plan.md']) {
  const states = files.map(file => {
    const p = relativeInside(root, file, '当前状态文件');
    return { file: p.rel, status: sourceStatus(fs.readFileSync(p.abs, 'utf8')) };
  });
  if (states.some(state => JSON.stringify(state.status) !== JSON.stringify(states[0].status))) throw fail('维护入口与计划当前归档状态不一致');
  return states[0].status;
}
function buildIndex(root = ROOT, options = {}) {
  const batches = options.batches || BATCHES, expectedCount = options.expectedCount || 47;
  const index = {
    schema: 'vcsop-archive-index/1',
    createdAt: new Date().toISOString(),
    gitHead: currentHead(root),
    purpose: 'T1/T5 统一交接与逐字恢复索引；只读来源清单生成，不重写清单，不改变归档件',
    byteUnit: 'B（UTF-8 文件字节数）',
    sourceManifests: [], batches: [], entries: [], warnings: [], errors: [],
    restorePolicy: {
      primary: '仅使用通过 SHA256 校验的逐字原件备份；禁止从链接修复后的归档件推断逐字原文',
      localT1: 'T1 原件备份当前位于项目内 tmp/t1-prearchive-20261229/，下一次备份清理前必须保留并验证；它不是永久外部备份',
      externalT5: 'T5 原件只保存在记录的外部目录；项目内 tmp 清理不会恢复外部备份',
      checks: ['源路径不存在（已恢复且哈希匹配时需人工核对索引）', '来源清单 SHA256 未变化', '归档与原件备份 SHA256 同时匹配', '目标不存在且不覆盖'],
      noAutomaticRollback: '报告/journal 非跨文件事务；旧 v1 目录元数据 journal 与链接修复件 journal 不得盲目回滚',
      noDeletion: '索引生成/预检不删除、不移动任何文件；不提供最终删除入口'
    }
  };
  for (const batch of batches) {
    const manifestPath = relativeInside(root, batch.manifest, '来源清单');
    const manifestFile = fileIdentity(root, batch.manifest, { label: '来源清单' });
    const manifest = JSON.parse(fs.readFileSync(manifestPath.abs, 'utf8'));
    if (!Array.isArray(manifest.entries) || !manifest.entries.length) throw fail(batch.batch + ' 清单没有条目');
    const expectedSchema = batch.batch === 'T1' ? manifest.schemaVersion === 1 : manifest.schema === 'vcsop-t5-cleanup-archive/1';
    if (!expectedSchema) throw fail(batch.batch + ' 来源清单格式未知');
    const externalRoot = batch.batch === 'T5' ? manifest.externalBackupRoot : null;
    if (externalRoot && !path.isAbsolute(externalRoot)) throw fail('T5 外部备份根必须是实际绝对路径');
    const summary = { batch: batch.batch, manifest: manifestPath.rel, manifestBytes: manifestFile.bytes, manifestSha256: manifestFile.sha256, externalBackupRoot: externalRoot || null, entries: 0, originalBytes: 0, archiveBytes: 0, backupBytes: 0, linkChanges: 0, permanentDeletions: batch.batch === 'T5' ? manifest.permanentDeletions : 0, reversibleMoves: batch.batch === 'T5' ? manifest.reversibleMoves : true };
    index.sourceManifests.push({ batch: batch.batch, path: manifestPath.rel, bytes: manifestFile.bytes, sha256: manifestFile.sha256 });
    for (const entry of manifest.entries) {
      if (typeof entry.sourcePath !== 'string' || !entry.sourcePath.toLowerCase().endsWith('.md') || typeof entry.archivePath !== 'string' || !entry.archivePath.startsWith('docs/archive/2026-12-pre-1.0/original/') || !entry.archivePath.toLowerCase().endsWith('.md')) throw fail('归档条目路径范围无效');
      const original = relativeInside(root, entry.sourcePath, '原始源路径');
      const archive = relativeInside(root, entry.archivePath, '归档路径');
      const backupValue = batch.batch === 'T1' ? entry.backupPath : entry.externalBackupPath;
      if (!backupValue) throw fail('缺少原件备份路径：' + entry.sourcePath);
      if (batch.batch === 'T1' && !backupValue.startsWith('tmp/t1-prearchive-20261229/')) throw fail('T1 原件恢复路径不在冻结本地备份目录');
      if (batch.batch === 'T5' && path.dirname(path.resolve(backupValue)) !== path.resolve(externalRoot)) throw fail('T5 原件恢复路径不在外部备份根');
      const originalHash = hash(entry.sourceSha256), archiveHash = hash(entry.archiveSha256AfterLinkRepair || entry.archiveSha256), backupHash = hash(entry.externalBackupSha256 || entry.sourceSha256);
      if (![originalHash, archiveHash, backupHash].every(h => /^[A-F0-9]{64}$/.test(h))) throw fail('原件/归档 SHA256 缺失或无效');
      const archiveNow = fileIdentity(root, archive.rel, { label: '归档件' });
      const backupNow = fileIdentity(root, backupValue, { external: batch.batch === 'T5', label: '原件备份' });
      const sourceNow = fs.existsSync(original.abs) ? fileIdentity(root, original.rel, { label: '当前源文件' }) : absentIdentity(root, original.rel);
      if (archiveNow.sha256 !== archiveHash) throw fail('归档哈希与清单不一致：' + original.rel);
      if (backupNow.sha256 !== originalHash || backupHash !== originalHash) throw fail('原件备份不是逐字来源：' + original.rel);
      if (sourceNow.exists && sourceNow.sha256 !== originalHash) throw fail('当前源路径存在且与原件冲突：' + original.rel);
      const count = linkCount(entry.linkChanges);
      const changed = entry.archiveContentStatus === 'necessary-relative-link-updates';
      if ((count > 0) !== changed) throw fail('链接变更标记与数量不一致：' + original.rel);
      index.entries.push({ batch: batch.batch, sourcePath: original.rel, archivePath: archive.rel, backupPath: batch.batch === 'T5' ? posix(backupValue) : backupNow.path, backupLocation: batch.batch === 'T5' ? 'external' : 'project-tmp', originalBytes: entry.sourceBytes, archiveBytes: archiveNow.bytes, backupBytes: backupNow.bytes, originalSha256: originalHash, archiveSha256: archiveNow.sha256, backupSha256: backupNow.sha256, archiveContentStatus: entry.archiveContentStatus, linkChanges: count, restorePriority: 0, restoreStrategy: 'verified-original-backup-only', restoreReady: !sourceNow.exists });
      summary.originalBytes += entry.sourceBytes; summary.archiveBytes += archiveNow.bytes; summary.backupBytes += backupNow.bytes; summary.linkChanges += count; summary.entries++;
    }
    index.batches.push(summary);
  }
  index.entries.sort((a, b) => a.batch.localeCompare(b.batch) || a.sourcePath.localeCompare(b.sourcePath));
  index.entries.forEach((entry, i) => { entry.restorePriority = i + 1; });
  index.totals = index.batches.reduce((sum, batch) => { for (const key of ['entries', 'originalBytes', 'archiveBytes', 'backupBytes', 'linkChanges']) sum[key] += batch[key]; return sum; }, { entries: 0, originalBytes: 0, archiveBytes: 0, backupBytes: 0, linkChanges: 0 });
  if (index.entries.length !== expectedCount) throw fail('统一索引条目数与已批准范围不符');
  index.t5SourcePaths = index.entries.filter(entry => entry.batch === 'T5').map(entry => entry.sourcePath);
  index.state = validateCurrentStatus(root, options.statusFiles || ['docs/MAINTENANCE.md', 'docs/superpowers/plans/2026-12-29-archive-cleanup-plan.md']);
  index.ok = true;
  return index;
}
function preflightIndex(index, root = ROOT, options = {}) {
  if (!index || index.schema !== 'vcsop-archive-index/1' || !Array.isArray(index.entries) || index.entries.length !== (options.expectedCount || 47)) throw fail('统一归档索引格式无效');
  let actual;
  try { actual = buildIndex(root, options); }
  catch (error) { return { schema: 'vcsop-archive-index-preflight/1', checkedAt: new Date().toISOString(), ok: false, entries: null, errors: [{ code: error.code || 'identity-read-failed', message: error.message }], warnings: ['恢复预检在读取或校验阶段停止；未恢复、未移动、未删除，不自动回滚'] }; }
  const errors = [];
  for (const prior of index.sourceManifests || []) {
    const now = actual.sourceManifests.find(item => item.batch === prior.batch);
    if (!now || now.path !== prior.path || now.bytes !== prior.bytes || now.sha256 !== prior.sha256) errors.push({ code: 'manifest-changed', batch: prior.batch });
  }
  for (const prior of index.entries) {
    const now = actual.entries.find(item => item.batch === prior.batch && item.sourcePath === prior.sourcePath);
    if (!now || now.archivePath !== prior.archivePath || now.backupPath !== prior.backupPath || now.archiveBytes !== prior.archiveBytes || now.backupBytes !== prior.backupBytes || now.archiveSha256 !== prior.archiveSha256 || now.backupSha256 !== prior.backupSha256 || now.originalSha256 !== prior.originalSha256 || now.linkChanges !== prior.linkChanges || !now.restoreReady) errors.push({ code: 'recovery-identity-changed', batch: prior.batch, sourcePath: prior.sourcePath });
  }
  if (JSON.stringify(actual.state) !== JSON.stringify(index.state)) errors.push({ code: 'current-status-changed' });
  return { schema: 'vcsop-archive-index-preflight/1', checkedAt: new Date().toISOString(), gitHead: actual.gitHead, ok: errors.length === 0, entries: actual.entries.length, originalBytes: actual.totals.originalBytes, archiveBytes: actual.totals.archiveBytes, backupBytes: actual.totals.backupBytes, linkChanges: actual.totals.linkChanges, errors, warnings: ['本预检仅读取索引与原件备份；没有恢复、移动、删除或自动回滚'] };
}
function writeIndex(index, root = ROOT, output = 'tmp/archive-index.json', replace = false) {
  if (!index || index.schema !== 'vcsop-archive-index/1' || index.ok !== true) throw fail('拒绝写入未通过校验的索引');
  const target = relativeInside(root, output, '索引输出路径');
  if (!target.rel.toLowerCase().endsWith('.json')) throw fail('索引必须是项目内 JSON');
  rejectReparse(target.abs, true);
  if (fs.existsSync(target.abs) && !replace) throw fail('索引已存在，拒绝覆盖；刷新需显式 --replace', 'EEXIST');
  fs.mkdirSync(path.dirname(target.abs), { recursive: true });
  rejectReparse(target.abs, true);
  const temp = target.abs + '.' + process.pid + '.' + Date.now() + '.tmp';
  try { fs.writeFileSync(temp, JSON.stringify(index, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' }); fs.renameSync(temp, target.abs); }
  catch (error) { try { fs.unlinkSync(temp); } catch (_) {} throw error; }
  return { path: target.rel, ...fileIdentity(root, target.rel, { label: '索引输出' }) };
}
function parseArgs(args) {
  const options = { build: false, replace: false };
  for (const arg of args) {
    if (arg === '--build') options.build = true;
    else if (arg === '--replace') options.replace = true;
    else if (/^--(?:write|preflight)=/.test(arg)) { const i = arg.indexOf('='); options[arg.slice(2, i)] = arg.slice(i + 1); }
    else throw fail('不支持参数：' + arg);
  }
  if (!!options.write === !!options.preflight) throw fail('必须且只能指定 --write 或 --preflight');
  return options;
}
function main() {
  try {
    const options = parseArgs(process.argv.slice(2)), root = fs.realpathSync(ROOT);
    let output;
    if (options.write) output = writeIndex(buildIndex(root), root, options.write, options.replace);
    else { const prior = relativeInside(root, options.preflight, '预检索引'); const index = JSON.parse(fs.readFileSync(prior.abs, 'utf8')); output = preflightIndex(index, root); if (!output.ok) process.exitCode = 1; }
    console.log(JSON.stringify(output, null, 2));
  } catch (error) { console.error('归档索引拒绝执行：' + error.message); process.exitCode = 1; }
}
if (require.main === module) main();
module.exports = { ROOT, BATCHES, buildIndex, preflightIndex, writeIndex, parseArgs, validateCurrentStatus, sourceStatus, fileIdentity, rejectReparse };
