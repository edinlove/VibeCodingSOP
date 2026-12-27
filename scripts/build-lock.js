#!/usr/bin/env node
/**
 * 2026-12-27 第 7 批后修：跨进程前端构建锁。
 * 问题：14729 的 serve:dist:watch、测试里的 build-frontend、build / build:vscode / build:obsidian 同时跑 vite build 时，
 * 后开始的构建会 emptyOutDir 清空 dist，先开始的构建的产物检查就会缺文件（“Vite 成功但 CHECK 缺失”）。
 * 做法：锁文件 node_modules/.vite/vcsop-build.lock（JSON：pid / host / startedAt / token），原子创建（open 'wx'）。
 * - 持锁进程已退出（同主机 process.kill(pid, 0) 抛 ESRCH）或锁超过 staleMs → 视为过期，删除后重试；
 * - 等待其他构建结束（默认最多 180 秒，每 500 ms 一次）；超时抛错；
 * - 释放时只删除 token 相同的锁（避免误删别人的锁）。
 * 用法：withBuildLock(() => { ...构建... }, { onWait })
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PROJECT_ROOT = path.resolve(__dirname, '..');
// 测试可用 VCSOP_BUILD_LOCK 指向临时文件，避免动到正在构建的项目的锁
const LOCK_PATH = process.env.VCSOP_BUILD_LOCK
  ? path.resolve(process.env.VCSOP_BUILD_LOCK)
  : path.join(PROJECT_ROOT, 'node_modules', '.vite', 'vcsop-build.lock');
const LOCK_DIR = path.dirname(LOCK_PATH);
const DEFAULT_STALE_MS = 10 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 180 * 1000;
const POLL_MS = 500;

function isPidAlive(pid) {
  if (!pid || typeof pid !== 'number') return false;
  try { process.kill(pid, 0); return true; } catch (err) { return !!(err && err.code === 'EPERM'); }
}

function readLock(p) {
  try {
    const j = JSON.parse(fs.readFileSync(p || LOCK_PATH, 'utf8'));
    return j && typeof j === 'object' ? j : null;
  } catch (_) { return null; }
}

/** 判断锁是否已失效：坏文件 / 超时 / 同主机的进程已退出 */
function isStale(info, now, staleMs) {
  if (!info) return true;
  const age = now - Number(info.startedAt || 0);
  if (!(age >= 0) || age > (staleMs || DEFAULT_STALE_MS)) return true;
  if (info.host && info.host !== os.hostname()) return false; // 其他机器上的锁不能按本机 pid 判断
  return !isPidAlive(Number(info.pid));
}

function tryCreate(meta) {
  fs.mkdirSync(LOCK_DIR, { recursive: true });
  try {
    const fd = fs.openSync(LOCK_PATH, 'wx');
    fs.writeSync(fd, JSON.stringify(meta));
    fs.closeSync(fd);
    return true;
  } catch (err) {
    if (err && err.code === 'EEXIST') return false;
    throw err;
  }
}

function release(token) {
  const cur = readLock();
  if (cur && cur.token === token) {
    try { fs.unlinkSync(LOCK_PATH); return true; } catch (_) { /* 已不存在 */ }
  }
  return false;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function acquireLock(opts) {
  const o = Object.assign({ timeoutMs: DEFAULT_TIMEOUT_MS, staleMs: DEFAULT_STALE_MS, pollMs: POLL_MS }, opts || {});
  const meta = { pid: process.pid, host: os.hostname(), startedAt: Date.now(), token: crypto.randomBytes(8).toString('hex') };
  const deadline = Date.now() + o.timeoutMs;
  let waited = false;
  for (;;) {
    if (tryCreate(meta)) return meta.token;
    const cur = readLock();
    if (isStale(cur, Date.now(), o.staleMs)) {
      // 过期锁：删除后立刻重试（与另一个等待者的删除竞争时，下一轮 tryCreate 会自然失败）
      try { fs.unlinkSync(LOCK_PATH); } catch (_) {}
      continue;
    }
    if (Date.now() > deadline) throw new Error('等待其他构建结束超时（' + Math.round(o.timeoutMs / 1000) + ' 秒）：' + LOCK_PATH + '，持有者 pid ' + (cur && cur.pid));
    if (!waited && typeof o.onWait === 'function') { waited = true; o.onWait(cur || null); }
    await sleep(o.pollMs);
  }
}

async function withBuildLock(fn, opts) {
  const token = await acquireLock(opts);
  try { return await fn(); } finally { release(token); }
}

module.exports = { withBuildLock, acquireLock, release, isPidAlive, isStale, readLock, LOCK_PATH, LOCK_DIR, DEFAULT_STALE_MS };
