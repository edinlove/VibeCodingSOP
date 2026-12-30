'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const { executePlan, rollbackJournal, validatePlan, parseArgs, treeMetadata, rejectSymlinkPath, reportPath } = require('../scripts/archive-project-files.js');
const ROOT = path.resolve(__dirname, '..');
const head = cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
function fixture(t) {
  const id = 'archive-tool-' + process.pid + '-' + Date.now().toString(36);
  const root = ROOT, cleanupRoot = path.join(ROOT, 'tmp', id), source = 'tmp/archive-source-' + id, dest = '.quarantine/' + id + '/tmp/archive-source-' + id;
  fs.mkdirSync(path.join(ROOT, source), { recursive: true });
  fs.writeFileSync(path.join(ROOT, source, 'fixture.md'), '# 夹具\r\n只移动这份测试文件\r\n', 'utf8');
  t.after(() => { fs.rmSync(cleanupRoot, { recursive: true, force: true }); fs.rmSync(path.join(ROOT, source), { recursive: true, force: true }); fs.rmSync(path.join(ROOT, '.quarantine', id), { recursive: true, force: true }); });
  return { root, source, dest, plan: { schema: 'vcsop-archive-plan/1', expectedHead: head, entries: [{ source, destination: dest, action: 'quarantine', reason: '临时回归夹具' }] } };
}
function isolatedRoot(t) {
  const root = path.join(ROOT, 'tmp', 'archive-sandbox-' + process.pid + '-' + Date.now().toString(36));
  fs.mkdirSync(root, { recursive: true }); t.after(() => fs.rmSync(root, { recursive: true, force: true })); return root;
}
test('默认dry-run不移动，keep明确保留，缺源阻断', t => {
  const f = fixture(t), before = fs.readFileSync(path.join(f.root, f.source, 'fixture.md'));
  const r = executePlan(f.plan, { root: f.root, writeReport: false });
  assert.equal(r.ok, true); assert.equal(r.apply, false); assert.equal(r.entries[0].status, 'dry-run');
  assert.ok(fs.readFileSync(path.join(f.root, f.source, 'fixture.md')).equals(before)); assert.equal(fs.existsSync(path.join(f.root, f.dest)), false);
  assert.throws(() => validatePlan({ schema: 'vcsop-archive-plan/1', entries: [] }, f.root), /没有条目/);
  assert.throws(() => executePlan({ schema: 'vcsop-archive-plan/1', entries: [{ source: 'missing.md', action: 'keep' }] }, { root: f.root, writeReport: false }), /ENOENT|源不存在/);
  assert.equal(parseArgs([]).apply, false); assert.equal(parseArgs(['--apply']).apply, true);
  assert.throws(() => executePlan({ ...f.plan, expectedHead: '' }, { root: f.root, apply: true, writeReport: false }), /expectedHead/);
});
test('apply仅移动，目录内容哈希/字节一致，journal可逆恢复且成功状态明确', t => {
  const f = fixture(t), source = path.join(f.root, f.source), dest = path.join(f.root, f.dest), before = fs.readFileSync(path.join(source, 'fixture.md'));
  const r = executePlan(f.plan, { root: f.root, apply: true, writeReport: false });
  assert.equal(r.ok, true, JSON.stringify(r.failures)); assert.equal(r.entries[0].status, 'moved', JSON.stringify(r.failures)); assert.equal(r.status, 'complete'); assert.equal(fs.existsSync(source), false);
  assert.ok(fs.readFileSync(path.join(dest, 'fixture.md')).equals(before)); assert.equal(r.entries[0].beforeSha256, r.entries[0].afterSha256); assert.equal(r.entries[0].hashType, 'sha256-content-tree-v2');
  assert.equal(r.entries[0].quarantineCoolingPeriodDays, 7); assert.equal(Math.round((Date.parse(r.entries[0].quarantineUntil) - Date.parse(r.entries[0].movedAt)) / 86400000), 7);
  const journal = { schema: 'vcsop-archive-journal/2', head, operations: r.entries };
  const back = rollbackJournal(journal, { root: f.root }); assert.equal(back.ok, true); assert.equal(back.entries[0].status, 'rolled-back');
  assert.ok(fs.readFileSync(path.join(source, 'fixture.md')).equals(before)); assert.equal(fs.existsSync(dest), false);
  assert.throws(() => rollbackJournal({ ...journal, operations: back.entries }, { root: f.root }), /状态无效|已回滚/);
});
test('文件内容变化即使字节数和mtime还原也改变树SHA256；空目录变化纳入树指纹', t => {
  const root = isolatedRoot(t), tree = path.join(root, 'tree'), file = path.join(tree, 'same.txt');
  fs.mkdirSync(tree); fs.writeFileSync(file, 'AAAA'); const beforeStat = fs.statSync(file), first = treeMetadata(tree, root);
  fs.writeFileSync(file, 'BBBB'); fs.utimesSync(file, beforeStat.atime, beforeStat.mtime);
  const second = treeMetadata(tree, root); assert.equal(first.bytes, second.bytes); assert.notEqual(first.hash, second.hash);
  fs.mkdirSync(path.join(tree, 'empty')); const third = treeMetadata(tree, root); assert.notEqual(second.hash, third.hash); assert.ok(third.directories > second.directories);
});
test('真實数据/源码/越界/符号链接及 reparse 源拒绝，不生成目标', t => {
  const root = isolatedRoot(t), protectedSources = ['vcsop/plab/plab.json', 'vcsop/api/accounts.json', 'seeds/library/promptTemplateLibrary.json', '.git/config'];
  for (const source of protectedSources) {
    const abs = path.join(root, ...source.split('/')); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, 'protected fixture');
    assert.throws(() => validatePlan({ schema: 'vcsop-archive-plan/1', expectedHead: head, entries: [{ source, destination: '.quarantine/test/' + path.basename(source), action: 'quarantine', reason: '拒绝夹具' }] }, root, { currentHead: () => head }), /保护路径/);
  }
  for (const source of ['VCSOP-整合plab方案评估.md', 'AGENTS.md', 'docs/superpowers/plans/2026-12-29-deckscript-length-slide-fit-solution.md']) {
    const abs = path.join(root, ...source.split('/')); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, 'protected fixture');
    assert.throws(() => validatePlan({ schema: 'vcsop-archive-plan/1', expectedHead: head, entries: [{ source, destination: 'docs/archive/2026-12-pre-1.0/original/' + source, action: 'archive', reason: '拒绝现行入口' }] }, root, { currentHead: () => head }), /白名单/);
  }
  const upper = path.join(root, 'VCSOP', 'private.txt'); fs.mkdirSync(path.dirname(upper), { recursive: true }); fs.writeFileSync(upper, 'protected fixture');
  assert.throws(() => validatePlan({ schema: 'vcsop-archive-plan/1', expectedHead: head, entries: [{ source: 'VCSOP/private.txt', destination: '.quarantine/private.txt', action: 'quarantine', reason: '大小写夹具' }] }, root, { currentHead: () => head }), /保护路径/);
  const link = path.join(root, 'tmp', 'archive-link-' + process.pid);
  assert.throws(() => validatePlan({ schema: 'vcsop-archive-plan/1', expectedHead: head, entries: [{ source: 'tmp/archive-link-' + process.pid, destination: '.quarantine/link', action: 'quarantine', reason: '链接拒绝' }] }, root, { currentHead: () => head, stat: () => ({ isSymbolicLink: () => true }) }), /reparse/);
  assert.throws(() => rejectSymlinkPath(root, link, () => ({ isSymbolicLink: () => false, attributes: 0x400 })), /reparse/);
});
test('归档白名单只接受普通文件，apply期间对象类型变化也拒绝移动', t => {
  const root = isolatedRoot(t), source = 'VCSOP-A阶段验证清单.md';
  const destination = 'docs/archive/2026-12-pre-1.0/original/' + source;
  const abs = path.join(root, source), dest = path.join(root, ...destination.split('/'));
  const plan = { schema: 'vcsop-archive-plan/1', expectedHead: head, entries: [{ source, destination, action: 'archive', reason: '白名单文件类型回归夹具' }] };
  fs.mkdirSync(abs); fs.writeFileSync(path.join(abs, 'unexpected.txt'), 'must stay');
  assert.throws(() => validatePlan(plan, root, { currentHead: () => head }), /普通文件/);
  assert.equal(fs.existsSync(path.join(abs, 'unexpected.txt')), true);
  assert.equal(fs.existsSync(dest), false);

  fs.rmSync(abs, { recursive: true, force: true }); fs.writeFileSync(abs, 'expected markdown file');
  let replaced = false;
  const metadata = (candidate, base, opts) => {
    const value = treeMetadata(candidate, base, opts);
    if (candidate === abs && !replaced) {
      replaced = true; fs.unlinkSync(candidate); fs.mkdirSync(candidate);
      fs.writeFileSync(path.join(candidate, 'unexpected.txt'), 'must stay');
    }
    return value;
  };
  const result = executePlan(plan, { root, apply: true, writeReport: false, currentHead: () => head, metadata });
  assert.equal(replaced, true);
  assert.equal(result.ok, false);
  assert.equal(result.entries[0].status, 'skipped');
  assert.equal(fs.existsSync(path.join(abs, 'unexpected.txt')), true);
  assert.equal(fs.existsSync(dest), false);
});
test('受保护目标、journal伪造源和报告越界/现存报告均拒绝且不覆盖', t => {
  const root = isolatedRoot(t), protectedFile = path.join(root, 'vcsop', 'sentinel.txt'), quarantineFile = path.join(root, '.quarantine', 'sentinel.txt');
  fs.mkdirSync(path.dirname(protectedFile), { recursive: true }); fs.mkdirSync(path.dirname(quarantineFile), { recursive: true });
  fs.writeFileSync(protectedFile, 'protected'); fs.writeFileSync(quarantineFile, 'quarantined');
  const forged = { schema: 'vcsop-archive-journal/2', head, operations: [{ action: 'quarantine', source: 'vcsop/sentinel.txt', destination: '.quarantine/sentinel.txt', status: 'moved', count: 1, bytes: 9, hash: '00', hashType: 'sha256-content-tree-v2' }] };
  assert.throws(() => rollbackJournal(forged, { root, currentHead: () => head }), /保护路径/);
  assert.equal(fs.readFileSync(protectedFile, 'utf8'), 'protected'); assert.equal(fs.readFileSync(quarantineFile, 'utf8'), 'quarantined');
  assert.throws(() => reportPath(ROOT, '../outside.json'), /项目内|空段|\. 或 \.\./);
  assert.throws(() => reportPath(ROOT, 'AGENTS.md'), /JSON/);
  assert.throws(() => reportPath(root, 'reparse/report.json', '报告路径', () => ({ isSymbolicLink: () => false, attributes: 0x400 })), /reparse/);
  const f = fixture(t), report = path.join(f.root, 'tmp', 'archive-existing-' + process.pid + '.json'); fs.writeFileSync(report, '{"doNotOverwrite":true}\n');
  assert.throws(() => executePlan(f.plan, { root: f.root, reportPath: report }), /已存在/);
  assert.equal(fs.readFileSync(report, 'utf8'), '{"doNotOverwrite":true}\n'); assert.equal(fs.existsSync(path.join(f.root, f.dest)), false);
});
test('锁定项记录跳过并继续其他独立项，状态标为partial', t => {
  const f = fixture(t), id2 = f.source + '-second', dest2 = f.dest + '-second';
  fs.mkdirSync(path.join(f.root, id2), { recursive: true }); fs.writeFileSync(path.join(f.root, id2, 'second.txt'), 'second');
  t.after(() => fs.rmSync(path.join(f.root, id2), { recursive: true, force: true }));
  const locked = path.resolve(f.root, f.source);
  const metadata = (abs, root, opts) => { if (abs === locked) { const e = new Error('simulated locked file'); e.code = 'EBUSY'; throw e; } return treeMetadata(abs, root, opts); };
  const plan = { ...f.plan, entries: [...f.plan.entries, { source: id2, destination: dest2, action: 'quarantine', reason: '第二夹具' }] };
  const r = executePlan(plan, { root: f.root, apply: true, writeReport: false, metadata, currentHead: () => head });
  assert.equal(r.ok, false); assert.equal(r.status, 'partial'); assert.equal(r.entries[0].status, 'skipped'); assert.equal(r.entries[1].status, 'moved');
  assert.equal(fs.existsSync(path.join(f.root, f.source)), true); assert.equal(fs.existsSync(path.join(f.root, dest2)), true);
  const journal = { schema: 'vcsop-archive-journal/2', head, operations: r.entries };
  assert.equal(rollbackJournal(journal, { root: f.root }).ok, true);
});
test('移动后日志写入失败会恢复当前项并留下可解释失败状态', t => {
  const f = fixture(t); let writes = 0;
  const writeJson = (file, value) => { writes++; if (writes === 3) throw Object.assign(new Error('simulated report I/O failure'), { code: 'EIO' }); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value) + '\n', 'utf8'); };
  const r = executePlan(f.plan, { root: f.root, apply: true, reportPath: 'tmp/archive-write-failure-' + process.pid + '.json', writeJson });
  const dest = path.join(f.root, f.dest);
  assert.equal(r.ok, false); assert.equal(r.entries[0].status, 'skipped'); assert.equal(r.entries[0].restoredAfterError, true);
  assert.equal(fs.existsSync(path.join(f.root, f.source)), true); assert.equal(fs.existsSync(dest), false);
  fs.rmSync(path.join(f.root, 'tmp', 'archive-write-failure-' + process.pid + '.json'), { force: true });
  fs.rmSync(path.join(f.root, 'tmp', 'archive-write-failure-' + process.pid + '-journal.json'), { force: true });
});
test('目标已存在拒绝覆盖，整份计划预检失败时不移动其他项', t => {
  const f = fixture(t), sourceBefore = fs.readFileSync(path.join(f.root, f.source, 'fixture.md'));
  fs.mkdirSync(path.join(f.root, f.dest), { recursive: true }); fs.writeFileSync(path.join(f.root, f.dest, 'fixture.md'), '不覆盖已有目标\n');
  assert.throws(() => validatePlan(f.plan, f.root), /不覆盖/);
  assert.ok(fs.readFileSync(path.join(f.root, f.source, 'fixture.md')).equals(sourceBefore));
  assert.equal(fs.readFileSync(path.join(f.root, f.dest, 'fixture.md'), 'utf8'), '不覆盖已有目标\n');
});
test('HEAD改变或目标被改动时拒绝执行/回滚，delete-candidate只进入隔离', t => {
  const f = fixture(t);
  assert.throws(() => validatePlan({ ...f.plan, expectedHead: 'not-current' }, ROOT), /HEAD/);
  assert.equal(fs.existsSync(path.join(f.root, f.dest)), false);
  const r = executePlan({ ...f.plan, entries: [{ ...f.plan.entries[0], action: 'delete-candidate' }] }, { root: f.root, apply: true, writeReport: false });
  assert.equal(r.ok, true, JSON.stringify(r.failures)); assert.equal(r.entries[0].action, 'quarantine'); assert.ok(fs.existsSync(path.join(f.root, f.dest)), JSON.stringify(r.failures));
  fs.appendFileSync(path.join(f.root, f.dest, 'fixture.md'), 'changed\n');
  const journal = { schema: 'vcsop-archive-journal/2', head, operations: r.entries };
  const back = rollbackJournal(journal, { root: f.root }); assert.equal(back.ok, false); assert.match(back.failures[0].error, /内容|哈希变化/);
  assert.throws(() => parseArgs(['--purge']), /不支持/);
});
test('旧版目录元数据哈希 journal 拒绝自动回滚且保留隔离内容', t => {
  const root = isolatedRoot(t), dest = path.join(root, '.quarantine', 'legacy');
  fs.mkdirSync(dest, { recursive: true }); fs.writeFileSync(path.join(dest, 'same.txt'), 'BBBB');
  const journal = { schema: 'vcsop-archive-journal/1', head, operations: [{ action: 'quarantine', source: 'tmp/legacy', destination: '.quarantine/legacy', status: 'moved', count: 1, bytes: 4, hash: 'metadata-only', hashType: 'sha256-tree-metadata-v1' }] };
  assert.throws(() => rollbackJournal(journal, { root, currentHead: () => head }), /仅含元数据哈希/);
  assert.equal(fs.existsSync(path.join(root, 'tmp', 'legacy')), false);
  assert.equal(fs.readFileSync(path.join(dest, 'same.txt'), 'utf8'), 'BBBB');
});
