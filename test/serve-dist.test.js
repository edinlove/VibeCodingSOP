// 2026-12-26 第 6 轮（页面加载速度 A1/A2/C）
// A2：静态服务只对 Vite 产物（assets/<name>-<8 位 base64url hash>.<ext>）返回 public, max-age=31536000, immutable；
//     源码 assets/（无 hash）与 index.html 仍 no-cache + ETag（304 保留）。
// A1：scripts/serve-dist.js 参数解析与监听目标。
// C：index.html 隐藏面板的 <img> 带 loading="lazy"，可见工具栏图标不带。
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const FIX = fs.mkdtempSync(path.join(TMPROOT, 'p12-static-'));
const STATIC = path.join(FIX, 'dist');
const WORK = path.join(FIX, 'vcsop');

// 模拟项目根：dist/ 为静态根（server.js 从 BASE_DIR/js 与项目根 js/ 两处 require 构建链）
fs.cpSync(path.join(ROOT, 'js'), path.join(FIX, 'js'), { recursive: true });
fs.cpSync(path.join(ROOT, 'js'), path.join(FIX, 'dist', 'js'), { recursive: true });
fs.mkdirSync(path.join(STATIC, 'assets'), { recursive: true });
fs.mkdirSync(WORK, { recursive: true });
fs.writeFileSync(path.join(STATIC, 'index.html'), '<!doctype html><title>t</title>');
const ASSETS = {
  // Vite 产物样例（真实 dist/assets 中的文件名）
  'app-Bw7yIIZd.js': true, 'index-pCz_LzUg.css': true, 'icon-C-mini-CabSm-CF.jpg': true,
  'delivery-DArG-YmR.js': true, 'utils-ybYH6Jb7.js': true,
  // 人工命名（源码 assets/ 同名复制进 dist，或纯小写/纯数字后缀）
  'icon-plab.png': false, 'marked.min.js': false, 'icon-template-typegroup-.png': false,
  'data-12345678.js': false, 'foo-abcdefgh.js': false, 'icon-toolbar-newmd.png': false
};
for (const n of Object.keys(ASSETS)) fs.writeFileSync(path.join(STATIC, 'assets', n), 'x');

process.env.VCSOP_STATIC_DIR = STATIC;
process.env.MD2MIND_WORK_DIR = WORK;
process.env.MD2MIND_CONFIG_FILE = path.join(FIX, 'config.json');
process.env.MD2MIND_LOG_LEVEL = 'silent';

const serverMod = require(path.join(ROOT, 'hosts', 'server.js'));
const { isHashedAssetPath } = serverMod._internal;
const ServeDist = require(path.join(ROOT, 'scripts', 'serve-dist.js'));

let base;
before(async () => {
  serverMod.startServer(0, undefined, { seed: false });
  await new Promise((resolve, reject) => {
    if (serverMod.server.listening) return resolve();
    serverMod.server.once('listening', resolve);
    serverMod.server.once('error', reject);
  });
  base = 'http://127.0.0.1:' + serverMod.server.address().port;
});
after(() => {
  try { serverMod.server.close(); } catch (_) {}
  try { fs.rmSync(FIX, { recursive: true, force: true }); } catch (_) {}
});

test('A2：只有 Vite 产物（assets/ 下 8 位含大写的 hash）判为长缓存', () => {
  for (const [n, ok] of Object.entries(ASSETS)) {
    assert.strictEqual(isHashedAssetPath('/assets/' + n), ok, n);
  }
  assert.strictEqual(isHashedAssetPath('\\assets\\icon-deck-DvsqNH5k.png'), true, '反斜杠路径');
  assert.strictEqual(isHashedAssetPath('/styles/main.css'), false, '非 assets 目录');
  assert.strictEqual(isHashedAssetPath('/plab/assets/vendor/x-AbCdEfGh.js'), true);
  assert.strictEqual(isHashedAssetPath('/assets/sub/x-AbCdEfGh.js'), true, '子目录仍按文件名判断');
  assert.strictEqual(isHashedAssetPath(''), false);
  assert.strictEqual(isHashedAssetPath(null), false);
});

test('A2：HTTP 响应头 —— 构建产物 immutable、源码资源与 index.html 仍 no-cache，304 保留', async () => {
  for (const [n, immutable] of Object.entries(ASSETS)) {
    const r = await fetch(base + '/assets/' + n);
    assert.strictEqual(r.status, 200, n);
    const cc = r.headers.get('cache-control') || '';
    if (immutable) assert.strictEqual(cc, 'public, max-age=31536000, immutable', n);
    else { assert.match(cc, /no-cache/, n); assert.ok(!/immutable|max-age/.test(cc), n); }
    assert.ok(r.headers.get('etag'), n);
    await r.arrayBuffer();
  }
  const html = await fetch(base + '/index.html');
  assert.strictEqual(html.headers.get('cache-control'), 'no-cache');
  await html.arrayBuffer();
  const js = await fetch(base + '/assets/app-Bw7yIIZd.js');
  const etag = js.headers.get('etag');
  await js.arrayBuffer();
  const again = await fetch(base + '/assets/app-Bw7yIIZd.js', { headers: { 'If-None-Match': etag } });
  assert.strictEqual(again.status, 304);
  assert.strictEqual(again.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.strictEqual((await again.arrayBuffer()).byteLength, 0);
});

test('A2：真实 dist/（已构建时）Vite 产物全部命中、源码 assets/ 全部不命中', (t) => {
  const distAssets = path.join(ROOT, 'dist', 'assets');
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html')) || !fs.existsSync(distAssets)) return t.skip('dist 未构建');
  const html = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
  const refs = [...html.matchAll(/["'(]\/?assets\/([^"')\s?#]+)/g)].map(m => m[1]);
  const hashed = refs.filter(n => /-[A-Za-z0-9_-]{8}\.[A-Za-z0-9]+$/.test(n));
  assert.ok(hashed.length >= 5, 'dist/index.html 引用的带 hash 资源数=' + hashed.length);
  for (const n of hashed) assert.strictEqual(isHashedAssetPath('/assets/' + n), true, 'dist 引用 ' + n);
  // dist/assets 里同时有复制来的源码图标（如 icon-copy-metadata.png 形似 hash）；未被 index.html 引用且与源码同名的
  // 文件不要求命中（源码模式下它必须 no-cache）。其余“形似 hash 但未命中”的只允许极少数纯小写 hash（概率 <2%）。
  const srcAssets = new Set(fs.readdirSync(path.join(ROOT, 'assets')));
  const missed = fs.readdirSync(distAssets).filter(n => /-[A-Za-z0-9_-]{8}\.[A-Za-z0-9]+$/.test(n)
    && !hashed.includes(n) && !srcAssets.has(n) && !isHashedAssetPath('/assets/' + n));
  assert.ok(missed.length <= Math.max(1, Math.ceil(hashed.length * 0.05)), 'dist 产物漏判：' + missed.join(', '));
  for (const n of fs.readdirSync(path.join(ROOT, 'assets'))) {
    const st = fs.statSync(path.join(ROOT, 'assets', n));
    if (st.isFile()) assert.strictEqual(isHashedAssetPath('/assets/' + n), false, '源码 assets/' + n);
  }
});

test('批次 2 A：首屏占位根节点（index.html #bootRootNode + 内联脚本 + renderNodes 移除 + beforeunload 记忆标题）', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const canvasAt = html.indexOf('id="mindmapCanvas"');
  const bootAt = html.indexOf('id="bootRootNode"');
  const contentAt = html.indexOf('id="canvasContent"');
  assert.ok(canvasAt > 0 && bootAt > canvasAt, '占位节点在 #mindmapCanvas 内');
  assert.ok(bootAt < contentAt, '占位节点在 #canvasContent 之前（同级）');
  const tag = html.slice(bootAt - 200, html.indexOf('>', bootAt) + 1);
  assert.match(tag, /class="mindmap-node boot-root"/);
  assert.match(tag, /aria-hidden="true"/);
  assert.match(tag, /visibility:hidden/);
  assert.match(tag, /top:50%/);
  assert.ok(!/data-id=/.test(tag), '占位节点不带 data-id（不是真实节点）');
  const block = html.slice(bootAt, html.indexOf('</script>', bootAt));
  assert.match(block, /id="bootRootTitle">Paulo</);
  assert.match(block, /id="bootRootStatusIcon" src="assets\/icon-N-mini.jpg"/);
  assert.match(block, /id="bootRootTypeIcon" src="assets\/icon-R-mini.jpg"/);
  for (const k of ['vcsop.boot.rootTitle', 'md_default_type', 'md_default_priority', 'md_node_width']) assert.ok(block.includes(k), k);
  assert.match(block, /visibility = 'visible'/, '内容填好后显示');
  assert.ok(!/getBoundingClientRect/.test(block), '不用解析期画布宽高定位（右侧面板尚未解析，会偏右）');
  const layout = fs.readFileSync(path.join(ROOT, 'src', 'pages', 'main', 'layout.js'), 'utf8');
  const rn = layout.slice(layout.indexOf('function renderNodes'), layout.indexOf('function renderNodeR'));
  assert.match(rn, /getElementById\('bootRootNode'\)[\s\S]*\.remove\(\)/, 'renderNodes 移除占位');
  const init = fs.readFileSync(path.join(ROOT, 'src', 'pages', 'main', 'init.js'), 'utf8');
  assert.match(init, /beforeunload[\s\S]{0,400}vcsop\.boot\.rootTitle[\s\S]{0,120}S\.data\.title/, 'beforeunload 记录根标题');
  const css = fs.readFileSync(path.join(ROOT, 'styles', 'main.css'), 'utf8');
  assert.match(css, /\.mindmap-node\.boot-root\s*\{[^}]*pointer-events:\s*none/, '占位不挡点击');
});

test('批次 2 B：vite assetsInlineLimit=12000，小图标内联为 data:image、超限图片仍为文件', (t) => {
  const vite = fs.readFileSync(path.join(ROOT, 'vite.config.mjs'), 'utf8');
  assert.match(vite, /assetsInlineLimit:\s*12000/);
  const distIndex = path.join(ROOT, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) return t.skip('dist 未构建');
  const html = fs.readFileSync(distIndex, 'utf8');
  const dataImgs = (html.match(/data:image\//g) || []).length;
  assert.ok(dataImgs >= 30, 'dist/index.html data:image 数量=' + dataImgs);
  const srcAssetsDir = path.join(ROOT, 'assets');
  // favicon（<link rel="icon">）Vite 不内联，浏览器自行请求，不算页面阻塞资源，排除
  const noFavicon = html.replace(/<link\b[^>]*rel="icon"[^>]*>/g, '');
  const refs = [...new Set([...noFavicon.matchAll(/["'(]\/?assets\/([^"')\s?#]+)/g)].map(m => m[1]))];
  for (const n of refs) {
    const p = path.join(ROOT, 'dist', 'assets', n);
    if (!fs.existsSync(p)) continue;
    const size = fs.statSync(p).size;
    // 与源 assets/ 同名（人工命名）或“源名-hash.ext”（Vite 产物）的图片引用：都必须超过内联阈值
    const base = n.replace(/-[A-Za-z0-9_-]{8}(\.[A-Za-z0-9]+)$/, '$1');
    const srcName = fs.existsSync(path.join(srcAssetsDir, n)) ? n : (fs.existsSync(path.join(srcAssetsDir, base)) ? base : null);
    if (srcName && /\.(png|jpe?g|gif|webp|svg)$/i.test(srcName)) {
      assert.ok(size > 12000, 'dist 仍以文件引用小图标 ' + n + '（' + size + ' B）');
    }
  }
});

test('A1：serve-dist 参数解析', () => {
  assert.deepStrictEqual(ServeDist.parseArgs([]), { port: undefined, watch: false, skipBuild: false, help: false });
  assert.strictEqual(ServeDist.parseArgs(['14792']).port, 14792);
  assert.strictEqual(ServeDist.parseArgs(['--watch']).watch, true);
  assert.strictEqual(ServeDist.parseArgs(['--watch', '--no-watch']).watch, false);
  assert.strictEqual(ServeDist.parseArgs(['--skip-build']).skipBuild, true);
  assert.strictEqual(ServeDist.parseArgs(['-h']).help, true);
  assert.throws(() => ServeDist.parseArgs(['--port=1']), /无法识别的参数/);
  const tg = ServeDist.watchTargets().map(p => path.relative(ServeDist.ROOT, p).replace(/\\/g, '/'));
  for (const d of ['src', 'styles', 'assets', 'js', 'index.html']) assert.ok(tg.includes(d), d);
  assert.ok(!tg.some(p => p.startsWith('dist') || p.startsWith('tmp')), '不监听 dist/tmp');
  assert.strictEqual(ServeDist.DIST, path.join(ROOT, 'dist'));
});

test('C：index.html 隐藏面板 <img> 带 loading="lazy"，工具栏可见图标不带', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map(m => ({ tag: m[0], pos: m.index }));
  const lazy = imgs.filter(i => /loading="lazy"/.test(i.tag));
  assert.ok(lazy.length >= 15, 'lazy 数量=' + lazy.length);
  // 可见区域（工具栏、Markdown 面板页签、画布缩放按钮）不加 lazy
  for (const i of imgs) {
    const idBefore = (html.slice(0, i.pos).match(/\sid="([^"]+)"/g) || []).pop() || '';
    const inToolbar = /id="(plabBtn|newBtn|openBtn|saveBtn|settingsBtn|slideBtn|deckScriptBtn|voice2mdBtn|promptBtn|tableViewBtn|frameworksBtn|mdPreviewBtn|todolistBtn)"$/.test(idBefore);
    if (inToolbar) assert.ok(!/loading="lazy"/.test(i.tag), '工具栏图标不加 lazy：' + idBefore);
  }
  // 隐藏容器内必须全部 lazy：挂载编辑 #attachOverlay、弹窗、plab 浮层页头
  const lazyIds = ['attachOpenMapBtn', 'attachOpenFileBtn', 'attachUrlAddBtn', 'tempSaveModalBtn', 'bodyModalTabEdit', 'bodyModalSaveBtn', 'plabAuditBtn', 'plabCollectionBtn', 'plabNewTabLink', 'mainlineTaskBtn', 'nodeSearchBtn',
    // 2026-12-27 第 8 轮：Markdown 预览面板（打开时才显示）、打开文件弹窗上传区
    'mdTabPreview', 'downloadTempMdBtn', 'localSelectFileBtn', 'localUploadBtn'];
  for (const id of lazyIds) {
    const at = html.indexOf('id="' + id + '"');
    assert.ok(at > 0, id);
    const seg = html.slice(at, html.indexOf('</button>', at) + 9);
    assert.match(seg, /<img[^>]*loading="lazy"/, id + ' 应为 lazy');
  }
  // 无 id 的图标：挂载编辑三列标题、Markdown 目录隐藏图标
  for (const src of ['assets/icon-mindmap-close.png', 'assets/icon-referencefile.png', 'assets/icon-hyperlink.png', 'assets/icon-contentsindex-unfold.png']) {
    const tags = [...html.matchAll(new RegExp('<img[^>]*src="' + src.replace(/[.\/]/g, '\\$&') + '"[^>]*>', 'g'))].map(m => m[0]);
    assert.ok(tags.length >= 1, src);
    for (const t of tags) assert.match(t, /loading="lazy"/, src);
  }
  const tStart = html.indexOf('<template');
  const tEnd = html.indexOf('</template>', tStart);
  if (tStart > 0 && tEnd > tStart) assert.ok(!/loading="lazy"/.test(html.slice(tStart, tEnd)), 'template 内 img 不会被加载，无需 lazy');
});
