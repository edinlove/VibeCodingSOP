// P4（2026-12-23）：Vite 构建产物 + 宿主静态服务。
// 1) scripts/build-frontend.js 退出 0，产物页面只引用 assets/*.js，不再引用 src/；
// 2) server.js 的 VCSOP_STATIC_DIR 指向产物时能提供页面、哈希脚本与本地图标；
// 3) 打包脚本从 dist 复制、白名单不含 src。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const WORK = fs.mkdtempSync(path.join(TMPROOT, 'p4-'));
// 模拟插件包根：dist 平铺 + server.js + 内置主指令辅助模块（server 启动时 require）
const PKG = path.join(WORK, 'pkg');
const DIST = path.join(ROOT, 'dist');
const build = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-frontend.js')], { cwd: ROOT, encoding: 'utf8' });
test('P4：build-frontend 退出 0，9 页面（含 frameworks.html、deckscript.html、slide.html、voice2md.html）引用哈希脚本，产物不含 src/', () => {
  assert.equal(build.status, 0, build.stdout + build.stderr);
  fs.cpSync(DIST, PKG, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'hosts', 'server.js'), path.join(PKG, 'server.js'));
  // 2026-12-26 plab 一期：server.js 在 __dirname/plab 找不到时 require __dirname/hosts/plab/index.js
  fs.cpSync(path.join(ROOT, 'hosts', 'plab'), path.join(PKG, 'hosts', 'plab'), { recursive: true });
  // 2026-12-26 voice2md 一期：打包脚本把项目根 voice2md/ 复制到包根（server.js 在包根时 require __dirname/voice2md/index.js）
  fs.cpSync(path.join(ROOT, 'voice2md'), path.join(PKG, 'voice2md'), { recursive: true });
  // 2026-12-24：server.js 位于 hosts/，仍 require 经典脚本 js/deck-framework.js 等；模拟包根时一并复制。
  fs.cpSync(path.join(ROOT, 'js'), path.join(PKG, 'js'), { recursive: true });
  // 2026-12-25 阶段 C：VCSOP_STATIC_DIR 预览时，server.js 从 dist 的上一级（数据根）读取 js/vendor/slide-assets
  fs.cpSync(path.join(ROOT, 'vendor'), path.join(WORK, 'vendor'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'js'), path.join(WORK, 'js'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'slide-assets'), path.join(WORK, 'slide-assets'), { recursive: true });
  const report = JSON.parse(fs.readFileSync(path.join(TMPROOT, 'frontend-build.json'), 'utf8'));
  assert.ok(report.ok, report.errors.join('\n'));
  assert.deepEqual(Object.keys(report.pages).sort(), ['deckscript.html', 'frameworks.html', 'index.html', 'prompt-historylog.html', 'prompt-library.html', 'prompt-optimization.html', 'slide.html', 'table-viewer.html', 'voice2md.html']);
  // 2026-12-25 阶段 C：Slide 编译链需要的第三方模板与注入脚本随 dist 平铺到包根
  for (const rel of ['vendor/pku-ppt/pku-red/index.html', 'vendor/pku-ppt/templates/tech-sharing/style.css', 'slide-assets/vcsop-bridge.js', 'js/slide-store.js', 'js/slide-render/generic.js']) assert.ok(fs.existsSync(path.join(PKG, ...rel.split('/'))), 'dist 含 ' + rel);
  for (const [page, scripts] of Object.entries(report.pages)) {
    assert.ok(scripts.length, page);
    for (const s of scripts) assert.match(s, /^\/?assets\/.+\.js$/, page + ' ' + s);
  }
  assert.ok(!fs.existsSync(path.join(PKG, 'src')), '产物不含源码目录');
  const html = fs.readFileSync(path.join(PKG, 'prompt-optimization.html'), 'utf8');
  assert.match(html, /js\/deck-framework\.js/, '经典脚本 js/ 仍由复制插件带入');
  // 2026-12-26 plab：docsify 站点模板逐字复制（服务端注入 namespace/paths），不是 Vite 入口
  assert.ok(fs.existsSync(path.join(PKG, 'plab', 'index.html')), 'dist 含 plab/index.html');
  assert.ok(fs.existsSync(path.join(PKG, 'plab', 'assets', 'vendor', 'docsify', 'dist', 'docsify.min.js')), 'dist 含 docsify');
});
test('P4：server.js VCSOP_STATIC_DIR 提供构建产物（页面 / 哈希脚本 / favicon / 越界拒绝）', async () => {
  process.env.MD2MIND_WORK_DIR = WORK;
  process.env.MD2MIND_LOG_LEVEL = 'silent';
  process.env.MD2MIND_CONFIG_FILE = path.join(WORK, 'config.json');
  process.env.VCSOP_STATIC_DIR = PKG;
  delete require.cache[require.resolve(path.join(ROOT, 'hosts', 'server.js'))];
  const mod = require(path.join(ROOT, 'hosts', 'server.js'));
  // startServer 不返回 Promise：等待 listening 事件取实际端口（10s 超时防挂起）
  const port = await new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error('server listening 超时')), 10000);
    mod.server.once('listening', () => { clearTimeout(timer); res(mod.server.address().port); });
    mod.server.once('error', e => { clearTimeout(timer); rej(e); });
    mod.startServer(0, WORK, { seed: false });
  });
  const get = (p, headers) => new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path: p, headers: headers || {} }, r => {
      const chunks = [];
      r.on('data', c => chunks.push(c));
      r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks) }));
    }).on('error', rej);
  });
  try {
    const home = await get('/');
    assert.equal(home.status, 200);
    const script = (home.body.toString().match(/<script[^>]*type="module"[^>]*src="([^"]+)"/) || [])[1];
    assert.ok(script, '首页含模块入口');
    const js = await get(script);
    assert.equal(js.status, 200);
    assert.match(js.headers['content-type'], /javascript/);
    const icon = await get('/favicon.ico');
    assert.equal(icon.status, 200, 'favicon 映射到产物内 assets/icon-logo.png');
    const trav = await get('/../package.json');
    assert.ok(trav.status === 403 || trav.status === 404, '路径穿越拒绝：' + trav.status);
  } finally {
    await new Promise(r => mod.server.close(r));
    delete process.env.VCSOP_STATIC_DIR;
  }
});
test('P4：打包脚本从 dist 复制，运行时白名单不含 src', () => {
  const vscode = fs.readFileSync(path.join(ROOT, 'scripts', 'build-vscode.js'), 'utf8');
  assert.match(vscode, /build-frontend\.js/);
  assert.match(vscode, /const DIST_DIRS = \['assets', 'js', 'styles', 'vendor', 'slide-assets', 'plab'\]/);
  assert.doesNotMatch(vscode, /'src'/);
  const obsidian = fs.readFileSync(path.join(ROOT, 'scripts', 'build-obsidian.js'), 'utf8');
  assert.match(obsidian, /build-frontend\.js/);
  assert.doesNotMatch(obsidian, /dirsToCopy/);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(!pkg.files.includes('src/**'), 'package.json files 不含 src/**');
  for (const f of ['assets/**', 'js/**', 'styles/**', 'seeds/**', 'slide.html', 'vendor/**', 'slide-assets/**', 'plab/**', 'hosts/plab/**', 'voice2md.html', 'voice2md/**']) assert.ok(pkg.files.includes(f), f);
});
