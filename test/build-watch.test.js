// 2026-12-27 第 7 批后修：serve:dist:watch 空重建（源码无变化也重建）+ 构建抢 dist（跨进程构建锁）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'vcsop-bw-test-'));
const LOCK = path.join(TMP, 'vcsop-build.lock');
process.env.VCSOP_BUILD_LOCK = LOCK;
const lock = require(path.join(ROOT, 'scripts', 'build-lock.js'));
const sd = require(path.join(ROOT, 'scripts', 'serve-dist.js'));
test.after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {} });

function writeFile(p, s) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); }

test('serve-dist：源码摘要只在文件变化时改变，幻影事件（无变化）摘要一致', () => {
  const d = path.join(TMP, 'src-a');
  writeFile(path.join(d, 'a.js'), 'a');
  writeFile(path.join(d, 'sub', 'b.js'), 'bb');
  const t = [d, path.join(d, 'a.js')];
  const d1 = sd.targetsDigest(t);
  assert.strictEqual(sd.targetsDigest(t), d1, '连续两次摘要一致');
  fs.utimesSync(path.join(d, 'a.js'), new Date(), new Date(Date.now() + 5000)); // 仅 mtime 变化 = 真实写入特征
  const d2 = sd.targetsDigest(t);
  assert.notStrictEqual(d2, d1, 'mtime 变化 → 摘要变化');
  writeFile(path.join(d, 'sub', 'c.js'), 'c');
  const d3 = sd.targetsDigest(t);
  assert.notStrictEqual(d3, d2, '新增文件 → 摘要变化');
  fs.unlinkSync(path.join(d, 'sub', 'c.js'));
  assert.strictEqual(sd.targetsDigest(t), d2, '删除新增文件后回到原摘要');
  // 编辑器临时文件不参与摘要
  writeFile(path.join(d, '.a.js.swp'), 'x');
  writeFile(path.join(d, 'a.js~'), 'x');
  writeFile(path.join(d, '.hidden', 'x.js'), 'x');
  assert.strictEqual(sd.targetsDigest(t), d2, '临时文件 / 隐藏文件不影响摘要');
  // 目录本身 / 不存在的路径不抛错
  assert.doesNotThrow(() => sd.targetsDigest([d, path.join(TMP, 'nope')]));
});

test('serve-dist：startWatch 先比摘要再构建；build-frontend 在构建锁内执行 vite + 检查', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'serve-dist.js'), 'utf8');
  const run = src.slice(src.indexOf('const run = () =>'), src.indexOf('const schedule'));
  const iDig = run.indexOf('targetsDigest(targets)');
  const iCmp = run.indexOf('digest === lastDigest');
  const iBuild = run.indexOf('runBuild()');
  assert.ok(iDig >= 0 && iCmp > iDig && iBuild > iCmp, 'run()：取摘要 → 比较 → 相同则跳过 → 不同才 runBuild');
  assert.match(run, /skip.*重建|跳过重建/);
  assert.ok(src.indexOf("require('crypto')") >= 0);
  const bf = fs.readFileSync(path.join(ROOT, 'scripts', 'build-frontend.js'), 'utf8');
  assert.match(bf, /require\('\.\/build-lock\.js'\)/);
  const body = bf.slice(bf.indexOf('async function build()'), bf.indexOf('function checkLocked'));
  assert.ok(body.indexOf('withBuildLock') < body.indexOf('runVite()'), 'vite build 在锁内');
  assert.ok(body.indexOf('runVite()') < body.indexOf('checkLocked()'), '产物检查紧随构建（同在锁内）');
  assert.match(lock.LOCK_PATH, /vcsop-build\.lock$/);
});

test('build-lock：过期锁（进程已退出）自动接管，正常释放', async () => {
  fs.writeFileSync(LOCK, JSON.stringify({ pid: 0x7ffffff0, host: os.hostname(), startedAt: Date.now(), token: 'dead' }));
  assert.ok(lock.isStale(lock.readLock(), Date.now(), lock.DEFAULT_STALE_MS));
  let ran = false;
  await lock.withBuildLock(async () => { ran = true; assert.ok(fs.existsSync(LOCK), '执行期间持锁'); });
  assert.ok(ran);
  assert.ok(!fs.existsSync(LOCK), '释放后锁文件删除');
  // 超龄锁（即使 pid 存活）也算过期
  fs.writeFileSync(LOCK, JSON.stringify({ pid: process.pid, host: os.hostname(), startedAt: Date.now() - 11 * 60 * 1000, token: 'old' }));
  assert.ok(lock.isStale(lock.readLock(), Date.now(), lock.DEFAULT_STALE_MS));
  fs.unlinkSync(LOCK);
  // 错误 token 不删除别人的锁
  fs.writeFileSync(LOCK, JSON.stringify({ pid: process.pid, host: os.hostname(), startedAt: Date.now(), token: 'other' }));
  assert.strictEqual(lock.release('mine'), false);
  assert.ok(fs.existsSync(LOCK));
  fs.unlinkSync(LOCK);
});

test('build-lock：另一个构建持锁时排队等待；超时抛错；释放后继续', async () => {
  const holder = `
    const l = require(${JSON.stringify(path.join(ROOT, 'scripts', 'build-lock.js'))});
    l.withBuildLock(async () => { await new Promise(r => setTimeout(r, 1200)); }, {}).then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
  `;
  const child = spawn(process.execPath, ['-e', holder], { env: Object.assign({}, process.env, { VCSOP_BUILD_LOCK: LOCK }), stdio: 'inherit' });
  const exited = new Promise(r => child.on('exit', r));
  const t0 = Date.now();
  while (!fs.existsSync(LOCK) && Date.now() - t0 < 3000) await new Promise(r => setTimeout(r, 20));
  assert.ok(fs.existsSync(LOCK), '子进程已持锁');
  await assert.rejects(lock.withBuildLock(async () => {}, { timeoutMs: 200, pollMs: 50 }), /超时/);
  let waited = null;
  const t1 = Date.now();
  await lock.withBuildLock(async () => {}, { onWait: (h) => { waited = h; }, pollMs: 50 });
  assert.ok(Date.now() - t1 >= 500, '等到子进程释放后才进入');
  assert.ok(waited && waited.pid === child.pid, 'onWait 报告持锁进程');
  await exited;
  assert.ok(!fs.existsSync(LOCK));
});
