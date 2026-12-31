#!/usr/bin/env node
'use strict';
// 不加载应用、不读取用户数据；日志与运行身份分开保存，身份哈希以日志关闭后的实际字节为准。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const posix = value => value.replace(/\\/g, '/');
function fail(message, code = 'ERUN') { const error = new Error(message); error.code = code; return error; }
function inside(root, abs) { const rel = path.relative(root, abs); return !!rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel); }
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
function projectFile(root, value, label, allowMissing = false) {
  if (typeof value !== 'string' || !value || value.includes('\0') || path.isAbsolute(value) || path.win32.isAbsolute(value)) throw fail(label + ' 必须是项目内相对路径');
  if (value.split(/[\\/]+/).some(part => !part || part === '.' || part === '..')) throw fail(label + ' 含空段或越界段');
  const abs = path.resolve(root, value);
  if (!inside(root, abs)) throw fail(label + ' 越界');
  rejectReparse(abs, allowMissing);
  return { abs, rel: posix(path.relative(root, abs)) };
}
function identity(abs) {
  rejectReparse(abs);
  const before = fs.lstatSync(abs);
  if (!before.isFile()) throw fail('身份输入必须是普通文件');
  const fd = fs.openSync(abs, 'r');
  try {
    const opened = fs.fstatSync(fd), h = crypto.createHash('sha256'), buffer = Buffer.allocUnsafe(1024 * 1024); let n;
    while ((n = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) h.update(buffer.subarray(0, n));
    const after = fs.fstatSync(fd);
    if (opened.size !== before.size || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || (opened.ino && after.ino && opened.ino !== after.ino)) throw fail('身份文件校验时发生变化', 'ESTALE');
    return { path: posix(abs), bytes: after.size, sha256: h.digest('hex').toUpperCase() };
  } finally { fs.closeSync(fd); }
}
function git(root, args) { try { return cp.execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_) { return null; } }
function parseArgs(args) {
  const options = { command: [] }, separator = args.indexOf('--');
  if (separator < 0 || separator === args.length - 1) throw fail('命令必须放在 -- 后');
  for (const arg of args.slice(0, separator)) {
    if (/^--(?:log|metadata|input|identity-file)=/.test(arg)) { const i = arg.indexOf('='); (options[arg.slice(2, i).replace(/-file$/, '')] ||= []).push(arg.slice(i + 1)); }
    else throw fail('不支持参数：' + arg);
  }
  options.command = args.slice(separator + 1);
  if (!options.log || options.log.length !== 1 || !options.metadata || options.metadata.length !== 1) throw fail('必须指定一份 --log 与 --metadata');
  return options;
}
function verifyRunEvidence(metadata, root = ROOT) {
  if (!metadata || metadata.schema !== 'vcsop-test-run-evidence/1' || !metadata.runId || !metadata.logPath) throw fail('运行身份格式无效');
  const log = projectFile(root, metadata.logPath, '日志路径');
  const now = identity(log.abs);
  return { schema: 'vcsop-test-run-evidence-verification/1', checkedAt: new Date().toISOString(), ok: now.sha256 === metadata.logSha256 && now.bytes === metadata.logBytes && now.path === posix(log.abs), runId: metadata.runId, logPath: metadata.logPath, expectedSha256: metadata.logSha256, actualSha256: now.sha256, expectedBytes: metadata.logBytes, actualBytes: now.bytes };
}
async function captureCommand(command, args, options = {}) {
  if (typeof command !== 'string' || !command) throw fail('命令无效');
  if (!Array.isArray(args)) throw fail('参数必须是数组，不使用 shell 拼接');
  const root = path.resolve(options.root || ROOT), logOption = Array.isArray(options.log) ? options.log[0] : options.log, metadataOption = Array.isArray(options.metadata) ? options.metadata[0] : options.metadata;
  if (!logOption || !metadataOption) throw fail('缺少日志或身份输出路径');
  const log = projectFile(root, logOption, '日志路径', true), metadataPath = projectFile(root, metadataOption, '身份输出路径', true);
  if (!log.rel.toLowerCase().endsWith('.log') || !metadataPath.rel.toLowerCase().endsWith('.json') || log.abs === metadataPath.abs) throw fail('日志/身份输出格式无效或相互重叠');
  const inputOptions = options.input || options['identity-file'] || [];
  const inputs = inputOptions.map(value => { const p = projectFile(root, value, '身份输入'); const item = identity(p.abs); return { ...item, path: p.rel, hashRole: 'run-before-input-image' }; });
  if ([log.abs, metadataPath.abs].some(file => inputs.some(input => input.path === posix(path.relative(root, file))))) throw fail('输出不能同时作为输入');
  if (fs.existsSync(log.abs) || fs.existsSync(metadataPath.abs)) throw fail('日志或身份已存在，拒绝覆盖', 'EEXIST');
  fs.mkdirSync(path.dirname(log.abs), { recursive: true });
  fs.mkdirSync(path.dirname(metadataPath.abs), { recursive: true });
  rejectReparse(log.abs, true); rejectReparse(metadataPath.abs, true);
  const pkgPath = path.join(root, 'package.json'), pkg = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, 'utf8')) : {};
  const runId = new Date().toISOString().replace(/[-:]/g, '').replace('.', '') + '-' + crypto.randomBytes(4).toString('hex');
  const buildLock = process.env.VCSOP_BUILD_LOCK || path.join(root, 'tmp/vcsop-build.lock');
  const childEnv = { ...process.env, VCSOP_BUILD_LOCK: buildLock };
  const result = { schema: 'vcsop-test-run-evidence/1', runId, startedAt: new Date().toISOString(), gitHead: git(root, ['rev-parse', 'HEAD']), gitStatusBefore: git(root, ['status', '--short']), cwd: posix(root), command, args: args.slice(), logPath: log.rel, metadataPath: metadataPath.rel, logBytes: null, logSha256: null, exitCode: null, signal: null, executionContext: { buildLock: posix(buildLock), dataRoot: childEnv.MD2MIND_WORK_DIR ? posix(childEnv.MD2MIND_WORK_DIR) : null, configFile: childEnv.MD2MIND_CONFIG_FILE ? posix(childEnv.MD2MIND_CONFIG_FILE) : null, note: '未主动设置数据根或配置文件；记录命令继承值，构建锁默认仅用于本次root内，不在共享dist重建' }, environment: { platform: process.platform, arch: process.arch, node: process.version, npm: process.env.npm_config_user_agent || null }, packageVersion: pkg.version || null, inputsBefore: inputs, artifacts: [{ path: log.rel, hashRole: 'run-log-after-close' }], hashScope: 'logSha256/logBytes 为命令退出并关闭日志后的完整日志字节；inputsBefore 仅表示运行前镜像，不用于校验后续追加日志；本JSON不自哈希' };
  let fd, runError = null;
  try {
    fd = fs.openSync(log.abs, 'wx');
    await new Promise((resolve, reject) => {
      let child;
      try { child = cp.spawn(command, args, { cwd: root, stdio: ['ignore', fd, fd], windowsHide: true, env: childEnv }); }
      catch (error) { reject(error); return; }
      child.once('error', reject);
      child.once('close', (code, signal) => {
        result.exitCode = code; result.signal = signal;
        if (typeof code === 'number' && code < 0 && !result.spawnError) result.spawnError = { code: null, message: 'Windows 命令启动/执行错误，负退出码 ' + code };
        resolve();
      });
    });
  } catch (error) {
    runError = error;
    result.spawnError = { code: error.code || null, message: error.message };
  } finally {
    if (fd !== undefined) { fs.fsyncSync(fd); fs.closeSync(fd); }
    result.endedAt = new Date().toISOString();
  }
  if (fd === undefined) throw runError;
  const logIdentity = identity(log.abs);
  result.logBytes = logIdentity.bytes; result.logSha256 = logIdentity.sha256; result.artifacts[0].bytes = logIdentity.bytes; result.artifacts[0].sha256 = logIdentity.sha256;
  result.gitStatusAfter = git(root, ['status', '--short']);
  const temp = metadataPath.abs + '.' + process.pid + '.' + Date.now() + '.tmp';
  try { fs.writeFileSync(temp, JSON.stringify(result, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' }); fs.renameSync(temp, metadataPath.abs); }
  catch (error) { try { fs.unlinkSync(temp); } catch (_) {} throw error; }
  if (runError) throw runError;
  return result;
}
async function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    const result = await captureCommand(options.command[0], options.command.slice(1), options);
    console.log(JSON.stringify({ runId: result.runId, exitCode: result.exitCode, signal: result.signal, logPath: result.logPath, logBytes: result.logBytes, logSha256: result.logSha256, metadataPath: result.metadataPath }, null, 2));
    if (result.exitCode !== 0 || result.signal) process.exitCode = 1;
  } catch (error) { console.error('测试运行身份记录拒绝执行：' + error.message); process.exitCode = 1; }
}
if (require.main === module) main();
module.exports = { ROOT, parseArgs, captureCommand, verifyRunEvidence, projectFile, identity };
