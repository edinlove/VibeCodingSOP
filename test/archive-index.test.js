'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ROOT, buildIndex, preflightIndex, writeIndex, validateCurrentStatus, sourceStatus, parseArgs } = require('../scripts/archive-index.js');
const sha = buffer => crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
const marker = state => '<!-- BEGIN:ARCHIVE-CURRENT-STATUS\n' + JSON.stringify({ schema: 'vcsop-archive-current-status/1', completedBatches: ['T1'], pendingBatches: [], t5Moves: 36, t5PermanentDeletions: 0, t0Operations: 0, ...state }) + '\nEND:ARCHIVE-CURRENT-STATUS -->\n';
function fixture(t, options = {}) {
  const root = path.join(ROOT, 'tmp', 'archive-index-test-' + process.pid + '-' + Date.now().toString(36) + '-' + crypto.randomBytes(2).toString('hex'));
  const source = 'historical-note.md', archive = 'docs/archive/2026-12-pre-1.0/original/' + source, backup = 'tmp/t1-prearchive-20261229/' + source;
  const original = Buffer.from('# 历史原文\r\n必须逐字保留\r\n', 'utf8'), current = Buffer.from('# 历史原文\r\n[现行入口](../README.md)\r\n', 'utf8');
  const files = {
    'docs/MAINTENANCE.md': marker(options.state || {}),
    'docs/superpowers/plans/2026-12-29-archive-cleanup-plan.md': marker(options.planState || options.state || {}),
    [archive]: current, [backup]: original,
    'package.json': JSON.stringify({ version: '9.8.7' })
  };
  if (options.omitBackup) delete files[backup];
  for (const [rel, content] of Object.entries(files)) { const abs = path.join(root, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, content); }
  const manifest = { schemaVersion: 1, entries: [{ sourcePath: source, archivePath: archive, backupPath: backup, sourceBytes: original.length, sourceSha256: sha(original), archiveSha256: sha(current), archiveContentStatus: 'necessary-relative-link-updates', linkChanges: options.linkChanges || ['必要入口相对路径修复'] }] };
  fs.mkdirSync(path.join(root, 'docs/archive/2026-12-pre-1.0'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs/archive/2026-12-pre-1.0/manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const opts = { batches: [{ batch: 'T1', manifest: 'docs/archive/2026-12-pre-1.0/manifest.json' }], expectedCount: 1, statusFiles: ['docs/MAINTENANCE.md'] };
  return { root, source, archive, backup, original, current, opts, abs: rel => path.join(root, rel) };
}
test('真实统一索引：47份、独立原件/归档/备份字节，所有恢复身份匹配', () => {
  const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/archive/archive-index.json'), 'utf8'));
  assert.equal(index.entries.length, 47);
  assert.equal(index.totals.originalBytes, 1022038);
  assert.equal(index.totals.backupBytes, 1022038);
  assert.equal(index.totals.archiveBytes, 1022058);
  assert.equal(index.totals.linkChanges, 25);
  assert.equal(index.totals.permanentDeletions, undefined);
  assert.equal(index.entries.every(entry => entry.restoreReady && entry.restorePriority > 0 && entry.originalBytes === entry.backupBytes), true);
  const report = preflightIndex(index);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  assert.equal(report.originalBytes, 1022038);
});
test('当前状态标记互斥；同份旧历史可保留，维护入口与计划状态不可冲突', t => {
  const f = fixture(t);
  assert.deepEqual(validateCurrentStatus(f.root, ['docs/MAINTENANCE.md']).pendingBatches, []);
  assert.deepEqual(validateCurrentStatus(ROOT).pendingBatches, []);
  assert.equal(sourceStatus(marker({ completedBatches: ['T1', 'T5'], pendingBatches: [], t5Moves: 36 })).t5Moves, 36);
  assert.throws(() => sourceStatus('## 状态\n真实清理未执行\n'), /标记必须恰好/);
  assert.throws(() => sourceStatus(marker({ completedBatches: ['T1', 'T5'], pendingBatches: ['T5'] })), /冲突/);
  fs.writeFileSync(f.abs('docs/superpowers/plans/2026-12-29-archive-cleanup-plan.md'), marker({ completedBatches: ['T1', 'T5'], pendingBatches: ['T5'] }));
  assert.throws(() => validateCurrentStatus(f.root, ['docs/MAINTENANCE.md', 'docs/superpowers/plans/2026-12-29-archive-cleanup-plan.md']), /当前归档状态不一致|冲突/);
});
test('统一索引固定字段与原件优先；T1本地/T5外部恢复位置不可混淆', t => {
  const f = fixture(t), index = buildIndex(f.root, f.opts);
  assert.equal(index.totals.entries, 1);
  assert.equal(index.totals.originalBytes, f.original.length);
  assert.equal(index.totals.backupBytes, f.original.length);
  assert.equal(index.totals.archiveBytes, f.current.length);
  assert.equal(index.totals.linkChanges, 1);
  assert.equal(index.entries[0].backupLocation, 'project-tmp');
  assert.equal(index.entries[0].restoreStrategy, 'verified-original-backup-only');
  assert.equal(index.entries[0].restoreReady, true);
  assert.equal(index.entries[0].archiveSha256, sha(f.current));
  assert.notEqual(index.entries[0].archiveSha256, index.entries[0].originalSha256);
  assert.ok(fs.readFileSync(f.abs(f.backup)).equals(f.original));
});
test('索引写入拒绝覆盖已有文件，显式替换只写索引，不重写清单和归档', t => {
  const f = fixture(t), index = buildIndex(f.root, f.opts), originalManifest = fs.readFileSync(f.abs('docs/archive/2026-12-pre-1.0/manifest.json'));
  const first = writeIndex(index, f.root, 'docs/archive/test-index.json');
  assert.ok(first.sha256);
  assert.throws(() => writeIndex(index, f.root, 'docs/archive/test-index.json'), /拒绝覆盖/);
  writeIndex({ ...index, createdAt: 'later' }, f.root, 'docs/archive/test-index.json', true);
  assert.ok(fs.readFileSync(f.abs('docs/archive/2026-12-pre-1.0/manifest.json')).equals(originalManifest));
  assert.ok(fs.readFileSync(f.abs(f.archive)).equals(f.current));
  assert.ok(fs.readFileSync(f.abs(f.backup)).equals(f.original));
  assert.throws(() => writeIndex(index, f.root, '../outside.json'), /越界|空段/);
  assert.throws(() => parseArgs(['--purge']), /不支持/);
});
test('原件备份缺失时严格构建拒绝；预检返回失败而非伪造可恢复状态，仍不移动任何文件', t => {
  const f = fixture(t, { omitBackup: true }), valid = { ...buildIndexFixture(f) };
  const report = preflightIndex(valid, f.root, f.opts);
  assert.equal(report.ok, false);
  assert.match(report.errors[0].message, /ENOENT|原件备份|不存在/);
  assert.equal(fs.existsSync(f.abs(f.source)), false);
  assert.ok(fs.readFileSync(f.abs(f.archive)).equals(f.current));
});
function buildIndexFixture(f) {
  // 只给失败路径一个格式有效的历史索引，不绕过严格原件校验生成成功结果。
  return { schema: 'vcsop-archive-index/1', sourceManifests: [], entries: [{ batch: 'T1', sourcePath: f.source }], state: {} };
}
test('归档内容或来源清单变化被预检发现，不采用旧journal哈希替代原件', t => {
  const f = fixture(t), index = buildIndex(f.root, f.opts);
  fs.appendFileSync(f.abs(f.archive), 'changed\n');
  assert.throws(() => buildIndex(f.root, f.opts), /归档哈希|不一致/);
  const report = preflightIndex(index, f.root, f.opts);
  assert.equal(report.ok, false);
  assert.match(report.errors[0].message, /归档哈希|不一致/);
  fs.appendFileSync(f.abs('docs/archive/2026-12-pre-1.0/manifest.json'), '\n');
  assert.equal(preflightIndex(index, f.root, f.opts).ok, false);
});
test('源路径已被内容不同的文件占用时拒绝生成/恢复预检，不覆盖现文件', t => {
  const f = fixture(t), index = buildIndex(f.root, f.opts), occupied = Buffer.from('different current user file\n');
  fs.writeFileSync(f.abs(f.source), occupied);
  assert.throws(() => buildIndex(f.root, f.opts), /源路径存在且与原件冲突/);
  assert.equal(preflightIndex(index, f.root, f.opts).ok, false);
  assert.ok(fs.readFileSync(f.abs(f.source)).equals(occupied));
  assert.ok(fs.readFileSync(f.abs(f.backup)).equals(f.original));
});
test('无删除入口；备份/源类型与路径均限制，目录替换不能冒充原件', t => {
  const f = fixture(t), mod = require('../scripts/archive-index.js');
  assert.equal(typeof mod.purge, 'undefined');
  assert.equal(typeof mod.restoreIndex, 'undefined');
  fs.unlinkSync(f.abs(f.backup)); fs.mkdirSync(f.abs(f.backup));
  assert.throws(() => buildIndex(f.root, f.opts), /普通文件|ENOENT/);
  assert.equal(fs.existsSync(f.abs(f.archive)), true);
});
