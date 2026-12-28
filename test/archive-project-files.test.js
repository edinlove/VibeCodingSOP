'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { executePlan, rollbackJournal, validatePlan, parseArgs } = require('../scripts/archive-project-files.js');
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
test('默认dry-run不移动，keep明确保留，缺源阻断', t => {
  const f = fixture(t), before = fs.readFileSync(path.join(f.root, f.source, 'fixture.md'));
  const r = executePlan(f.plan, { root: f.root, writeReport: false });
  assert.equal(r.ok, true); assert.equal(r.apply, false); assert.equal(r.entries[0].status, 'dry-run');
  assert.ok(fs.readFileSync(path.join(f.root, f.source, 'fixture.md')).equals(before)); assert.equal(fs.existsSync(path.join(f.root, f.dest)), false);
  assert.throws(() => executePlan({ schema: 'vcsop-archive-plan/1', entries: [{ source: 'missing.md', action: 'keep' }] }, { root: f.root, writeReport: false }), /源不存在/);
  assert.equal(parseArgs([]).apply, false); assert.equal(parseArgs(['--apply']).apply, true);
});
test('apply仅移动，哈希/字节一致，日志可逆恢复', t => {
  const f = fixture(t), source = path.join(f.root, f.source), dest = path.join(f.root, f.dest), before = fs.readFileSync(path.join(source, 'fixture.md'));
  const r = executePlan(f.plan, { root: f.root, apply: true, writeReport: false });
  assert.equal(r.ok, true, JSON.stringify(r.failures)); assert.equal(r.entries[0].status, 'moved', JSON.stringify(r.failures)); assert.equal(fs.existsSync(source), false);
  assert.ok(fs.readFileSync(path.join(dest, 'fixture.md')).equals(before)); assert.equal(r.entries[0].beforeSha256, r.entries[0].afterSha256);
  const journal = { schema: 'vcsop-archive-journal/1', operations: r.entries };
  const back = rollbackJournal(journal, { root: f.root }); assert.equal(back.ok, true); assert.equal(back.entries[0].status, 'rolled-back');
  assert.ok(fs.readFileSync(path.join(source, 'fixture.md')).equals(before)); assert.equal(fs.existsSync(dest), false);
  const again = rollbackJournal({ schema: 'vcsop-archive-journal/1', operations: back.entries }, { root: f.root }); assert.equal(again.ok, false); assert.match(again.failures[0].error, /未完成|不存在/);
});
test('真实数据/源码/越界/符号链接源均拒绝，不生成目标', t => {
  const f = fixture(t);
  for (const source of ['vcsop/plab/plab.json', 'vcsop/api/accounts.json', 'seeds/library/promptTemplateLibrary.json', '../outside.md', '.git/config']) {
    assert.throws(() => validatePlan({ schema: 'vcsop-archive-plan/1', entries: [{ source, destination: f.dest, action: 'quarantine', reason: '拒绝夹具' }] }, f.root), /保护路径|拒绝符号链接|项目内|路径/);
  }
  for (const source of ['VCSOP-整合plab方案评估.md', 'AGENTS.md', 'docs/superpowers/plans/2026-12-29-deckscript-length-slide-fit-solution.md']) {
    assert.throws(() => validatePlan({ schema: 'vcsop-archive-plan/1', entries: [{ source, destination: 'docs/archive/2026-12-pre-1.0/original/' + source, action: 'archive', reason: '拒绝现行入口' }] }, f.root), /白名单/);
  }
  assert.equal(fs.existsSync(path.join(f.root, f.dest)), false);
  const link = path.join(f.root, 'tmp', 'archive-link-' + process.pid);
  assert.throws(() => validatePlan({ schema: 'vcsop-archive-plan/1', entries: [{ source: path.relative(f.root, link), destination: f.dest, action: 'quarantine', reason: '链接拒绝' }] }, f.root, { stat: () => ({ isSymbolicLink: () => true }) }), /符号链接/);
});
test('目标已存在拒绝覆盖，整份计划预检失败时不移动其他项', t => {
  const f = fixture(t), sourceBefore = fs.readFileSync(path.join(f.root, f.source, 'fixture.md'));
  fs.mkdirSync(path.join(f.root, f.dest), { recursive: true }); fs.writeFileSync(path.join(f.root, f.dest, 'fixture.md'), '不覆盖已有目标\n');
  assert.throws(() => validatePlan(f.plan, f.root), /不覆盖/);
  assert.ok(fs.readFileSync(path.join(f.root, f.source, 'fixture.md')).equals(sourceBefore));
  assert.equal(fs.readFileSync(path.join(f.root, f.dest, 'fixture.md'), 'utf8'), '不覆盖已有目标\n');
});
test('HEAD改变或目标被改动时拒绝执行/回滚，delete-candidate不提供最终删除', t => {
  const f = fixture(t);
  assert.throws(() => validatePlan({ ...f.plan, expectedHead: 'not-current' }, ROOT), /HEAD/);
  assert.equal(fs.existsSync(path.join(f.root, f.dest)), false);
  const r = executePlan({ ...f.plan, entries: [{ ...f.plan.entries[0], action: 'delete-candidate' }] }, { root: f.root, apply: true, writeReport: false });
  assert.equal(r.ok, true, JSON.stringify(r.failures)); assert.equal(r.entries[0].action, 'quarantine'); assert.ok(fs.existsSync(path.join(f.root, f.dest)), JSON.stringify(r.failures));
  fs.appendFileSync(path.join(f.root, f.dest, 'fixture.md'), 'changed\n');
  const back = rollbackJournal({ schema: 'vcsop-archive-journal/1', operations: r.entries }, { root: f.root }); assert.equal(back.ok, false); assert.match(back.failures[0].error, /哈希变化/);
  assert.throws(() => parseArgs(['--purge']), /不支持/);
});
