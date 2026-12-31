'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ROOT, captureCommand, verifyRunEvidence, parseArgs, projectFile, identity } = require('../scripts/run-test-evidence.js');
const sha = buffer => crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
function fixture(t) {
  const dir = path.join(ROOT, 'tmp', 'run-evidence-test-' + process.pid + '-' + Date.now().toString(36) + '-' + crypto.randomBytes(2).toString('hex'));
  fs.mkdirSync(dir, { recursive: true });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const rel = name => path.relative(ROOT, path.join(dir, name)).replace(/\\/g, '/');
  return { root: ROOT, dir, log: rel('run.log'), metadata: rel('run.json') };
}
test('身份记录实际完整日志、命令参数和退出码；日志哈希在关闭后计算且不自哈希', async t => {
  const f = fixture(t), code = "process.stdout.write('测试输出\\r\\n');process.stderr.write('stderr\\n');process.exitCode=1;";
  const result = await captureCommand(process.execPath, ['-e', code], { root: f.root, log: f.log, metadata: f.metadata });
  const bytes = fs.readFileSync(path.join(f.root, f.log));
  assert.equal(bytes.toString('utf8'), '测试输出\r\nstderr\n');
  assert.equal(result.logBytes, bytes.length);
  assert.equal(result.logSha256, sha(bytes));
  assert.equal(result.exitCode, 1);
  assert.equal(result.args[1], code);
  assert.equal(result.gitHead.length, 40);
  assert.match(result.runId, /^20261231/);
  const saved = JSON.parse(fs.readFileSync(path.join(f.root, f.metadata), 'utf8'));
  assert.deepEqual(saved, result);
  assert.equal(verifyRunEvidence(saved, f.root).ok, true);
  assert.ok(!JSON.stringify(saved).includes('本JSON不自哈希": "' + result.logSha256));
});
test('失败命令也保留日志身份；后续追加能由独立校验发现', async t => {
  const f = fixture(t), result = await captureCommand(process.execPath, ['-e', "process.stdout.write('failed test log\\n');process.exit(7);"], { root: f.root, log: f.log, metadata: f.metadata });
  assert.equal(result.exitCode, 7);
  assert.equal(verifyRunEvidence(result).ok, true);
  fs.appendFileSync(path.join(f.root, f.log), 'appended after close\n');
  const check = verifyRunEvidence(result);
  assert.equal(check.ok, false);
  assert.equal(check.expectedSha256, result.logSha256);
  assert.notEqual(check.actualSha256, result.logSha256);
  assert.ok(check.actualBytes > check.expectedBytes);
});
test('命令启动失败保存可解释错误，日志哈希仍按实际空日志记录', async t => {
  const f = fixture(t);
  await assert.rejects(() => captureCommand(path.join(f.dir, 'not-an-executable.exe'), [], { root: f.root, log: f.log, metadata: f.metadata }), /ENOENT|启动\/执行错误/);
  const saved = JSON.parse(fs.readFileSync(path.join(f.root, f.metadata), 'utf8'));
  assert.ok(saved.exitCode === null || saved.exitCode < 0);
  assert.equal(saved.logBytes, 0);
  assert.equal(saved.logSha256, sha(Buffer.alloc(0)));
  assert.ok(saved.spawnError);
  assert.equal(verifyRunEvidence(saved).ok, true);
});
test('输入哈希明确标记运行前镜像；日志追加不会把它当当前日志校验值', async t => {
  const f = fixture(t), input = path.join(f.dir, 'before.log'); fs.writeFileSync(input, 'old image\n');
  const rel = path.relative(ROOT, input).replace(/\\/g, '/'), beforeHash = identity(input).sha256;
  const result = await captureCommand(process.execPath, ['-e', "process.stdout.write('new run\\n')"], { root: f.root, log: f.log, metadata: f.metadata, input: [rel] });
  fs.appendFileSync(input, 'old file changed\n');
  assert.equal(result.inputsBefore[0].sha256, beforeHash);
  assert.equal(result.inputsBefore[0].hashRole, 'run-before-input-image');
  assert.notEqual(result.inputsBefore[0].sha256, identity(input).sha256);
  assert.equal(verifyRunEvidence(result).ok, true);
});
test('输出不覆盖既有文件、不允许与输入重叠、不执行shell拼接或越界输出', async t => {
  const f = fixture(t), file = path.join(f.root, f.log); fs.writeFileSync(file, 'do not overwrite\n');
  await assert.rejects(() => captureCommand(process.execPath, ['-e', 'throw new Error("must not run")'], { root: f.root, log: f.log, metadata: f.metadata }), /拒绝覆盖/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'do not overwrite\n');
  const fresh = fixture(t); fs.writeFileSync(path.join(fresh.root, fresh.log), 'existing input\n');
  await assert.rejects(() => captureCommand(process.execPath, ['-e', 'process.exit(99)'], { root: fresh.root, log: fresh.log, metadata: fresh.metadata, input: [fresh.log] }), /输出不能同时作为输入|日志或身份已存在/);
  await assert.rejects(() => captureCommand(process.execPath, [], { root: fresh.root, log: '../outside.log', metadata: fresh.metadata }), /越界|空段/);
  assert.throws(() => parseArgs(['--log=tmp/x.log', '--metadata=tmp/x.json']), /命令必须/);
  assert.throws(() => parseArgs(['--purge', '--', 'node']), /不支持/);
  const normal = parseArgs(['--log=tmp/x.log', '--metadata=tmp/x.json', '--', 'node', '-e', 'console.log(1)']);
  assert.equal(normal.command[0], 'node');
  assert.equal(normal.log[0], 'tmp/x.log');
});
test('日志/元数据输出是项目内普通文件路径，不跟随symlink/reparse', t => {
  const f = fixture(t);
  assert.throws(() => projectFile(f.root, '../outside.json', '输出'), /越界|空段/);
  const reparse = path.join(f.dir, 'reparse', 'file.log'); fs.mkdirSync(path.dirname(reparse));
  assert.throws(() => require('../scripts/run-test-evidence.js').identity(path.dirname(reparse)), /普通文件|拒绝非普通|EISDIR|不允许/);
  assert.equal(typeof require('../scripts/run-test-evidence.js').purge, 'undefined');
});
