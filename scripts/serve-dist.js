#!/usr/bin/env node
/**
 * 2026-12-26 A1（页面加载速度：开发时用构建产物）
 * 先 `vite build`（scripts/build-frontend.js，含产物自检），再以 VCSOP_STATIC_DIR=dist 启动同一个服务（hosts/server.js）。
 * 与源码模式相比：首页 JS 请求 46 → 约 10、图片全部带 hash，可配合 A2 长缓存。
 *
 * 用法：
 *   node scripts/serve-dist.js                 # 默认端口 14729（或环境变量 DEPLOY_RUN_PORT）
 *   node scripts/serve-dist.js 14792           # 指定端口（14729 被源码模式占用时可用）
 *   node scripts/serve-dist.js --watch         # 监听 src/ styles/ assets/ js/ *.html，变化后自动重建（npm run serve:dist:watch）
 *   node scripts/serve-dist.js --skip-build    # 直接用已有 dist/（不重新构建）
 *   node scripts/serve-dist.js --no-watch      # （默认行为，显式写出口更清楚）
 *
 * 数据位置与源码模式完全一致：config.json 用项目根那一份（debugLog / dataDir / 首页显示），
 * 数据目录默认 <项目根>/vcsop；可用 MD2MIND_WORK_DIR / MD2MIND_CONFIG_FILE 覆盖（测试用）。
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const DEFAULT_PORT = 14729;

function parseArgs(argv) {
  const out = { port: undefined, watch: false, skipBuild: false, help: false };
  for (const a of argv || []) {
    if (a === '--watch' || a === '-w') out.watch = true;
    else if (a === '--no-watch') out.watch = false;
    else if (a === '--skip-build') out.skipBuild = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else if (/^\d+$/.test(a)) out.port = parseInt(a, 10);
    else if (a === '--') continue;
    else throw new Error('无法识别的参数：' + a);
  }
  return out;
}

// 监听目标：前端源码目录 + 根目录页面 HTML（dist/ 由构建写入，不监听）
function watchTargets() {
  const dirs = ['src', 'styles', 'assets', 'js'].map(d => path.join(ROOT, d));
  const htmls = fs.readdirSync(ROOT).filter(n => /\.html$/i.test(n)).map(n => path.join(ROOT, n));
  return dirs.concat(htmls).filter(p => fs.existsSync(p));
}

function runBuild() {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-frontend.js')], { cwd: ROOT, stdio: 'inherit' });
  return !!(r && r.status === 0);
}

// 2026-12-27 第 7 批后修：编辑器 / 同步工具 / fs.watch 自身会产生幻影事件（实测约每 3.9 秒一次），
// 之前每收到一次事件就空重建一次 dist（清空约 0.5 秒），与测试 / 打包里的构建互相清空。
// 现在收到事件后先比较监听范围文件（递归）的“相对路径 + 大小 + 修改时间”摘要，没变化就不构建。
const IGNORE_RE = /(^|[\\/])\.|~$|\.swp$/i;
function collectEntries(targets) {
  const out = [];
  const walk = (p) => {
    const rel = path.relative(ROOT, p).split(path.sep).join('/');
    if (rel && IGNORE_RE.test(rel)) return;
    let st;
    try { st = fs.lstatSync(p); } catch (_) { return; }
    if (st.isDirectory()) {
      let names = [];
      try { names = fs.readdirSync(p).sort(); } catch (_) {}
      for (const n of names) walk(path.join(p, n));
    } else {
      out.push(rel + '|' + st.size + '|' + Math.round(st.mtimeMs));
    }
  };
  for (const t of targets) walk(t);
  return out.sort();
}
function targetsDigest(targets) {
  return crypto.createHash('sha1').update(collectEntries(targets).join('\n')).digest('hex');
}

function startWatch() {
  const targets = watchTargets();
  let timer = null;
  let building = false;
  let pending = false;
  let lastDigest = targetsDigest(targets);
  let skipped = 0;
  const run = () => {
    timer = null;
    if (building) { pending = true; return; }
    const digest = targetsDigest(targets);
    if (digest === lastDigest) {
      skipped++;
      if (skipped === 1 || skipped % 20 === 0) console.log('[serve:dist] 收到文件事件，但源码没有变化（大小 + 修改时间比对一致），跳过重建（累计跳过 ' + skipped + ' 次）');
      return;
    }
    skipped = 0;
    lastDigest = digest;
    building = true;
    const t0 = Date.now();
    console.log('[serve:dist] 检测到源码变化，重新构建…');
    const ok = runBuild();
    building = false;
    if (ok) console.log('[serve:dist] 构建完成（' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒），刷新浏览器即可看到最新页面');
    else console.log('[serve:dist] 构建失败（见上方错误），页面可能不完整；修改保存后会自动再次构建');
    if (pending) { pending = false; schedule(); }
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, 500);
  };
  const onChange = (file) => {
    const n = String(file || '');
    // 编辑器临时文件（.swp、~、.#xxx、.tmp）忽略
    if (n && IGNORE_RE.test(n)) return;
    schedule();
  };
  for (const t of targets) {
    try { fs.watch(t, { recursive: true }, (_ev, file) => onChange(file)); }
    catch (_) { try { fs.watch(t, (_ev, file) => onChange(file)); } catch (__) { /* 平台不支持时静默跳过 */ } }
  }
  console.log('[serve:dist] 已开启自动重建：监听 ' + targets.map(p => path.relative(ROOT, p) || '.').join('、') + '（事件后先比对源码，无变化不重建）');
}

function main(argv) {
  let args;
  try { args = parseArgs(argv); } catch (err) { console.error('[serve:dist] ' + err.message); process.exit(2); }
  if (args.help) {
    console.log('用法：node scripts/serve-dist.js [端口] [--watch] [--skip-build]');
    return;
  }
  if (!args.skipBuild) {
    if (!runBuild()) { console.error('[serve:dist] 前端构建失败，未启动服务'); process.exit(1); }
  }
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('[serve:dist] dist/index.html 不存在，请先运行 npm run build');
    process.exit(1);
  }
  process.env.VCSOP_STATIC_DIR = DIST;
  // 与源码模式共用项目根 config.json（debugLog / dataDir / 首页显示），避免“数据落在两个地方”
  if (!process.env.MD2MIND_CONFIG_FILE) process.env.MD2MIND_CONFIG_FILE = path.join(ROOT, 'config.json');
  const port = args.port !== undefined ? args.port : parseInt(process.env.DEPLOY_RUN_PORT || String(DEFAULT_PORT), 10);
  if (args.port !== undefined) process.env.DEPLOY_RUN_PORT = String(args.port);

  const serverMod = require(path.join(ROOT, 'hosts', 'server.js'));
  serverMod.server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.error('[serve:dist] 端口 ' + port + ' 已被占用。若当前有源码模式（node hosts/server.js）在运行，请先停止它，' +
        '或改用其他端口：node scripts/serve-dist.js 14792');
    } else {
      console.error('[serve:dist] 服务启动失败：' + (err && err.message));
    }
    process.exit(1);
  });
  serverMod.startServer(port);
  const actual = serverMod.server.address() && serverMod.server.address().port || port;
  console.log('[serve:dist] 已以构建产物启动：http://localhost:' + actual + '/（静态目录 dist/，数据目录 ' + serverMod.getWorkDir() + '）');
  console.log('[serve:dist] 注意：改 src/ 后需重新构建才会生效（npm run serve:dist:watch 可自动重建）');
  if (args.watch) startWatch();
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { parseArgs, watchTargets, targetsDigest, collectEntries, startWatch, ROOT, DIST, DEFAULT_PORT };
