// 2026-12-27 第 7 轮：页面加载速度两项小优化 + 5 个 Bug 修复的回归测试。
// 优化①：经典脚本/样式/图标带 ?v=<版本> → 长缓存（无 v 仍 no-cache；304 保留 immutable；hash 产物规则不变）。
// 优化②：scripts/vite-plugin-asset-refs.mjs —— JS 字符串里的 assets/<图片> 改走 Vite ?url（代码/字符串内 HTML/模板串/注释四种上下文）。
// Bug 1：/api/config/slide-dir（留空跟随面向对象脚本工作目录）+ 设置页卡片 + Slide 页“设为默认”。
// Bug 2/3：DeckScript、Slide 页签① 三个模块的折叠按钮；Bug 4：编辑 JSON 展开后滚动到视口；Bug 5：题目/标题字段。
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n?/g, '\n');
const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const FIX = fs.mkdtempSync(path.join(TMPROOT, 'p13-'));
const STATIC = path.join(FIX, 'dist');
const WORK = path.join(FIX, 'vcsop');
// 模拟项目根：server.js 从 BASE_DIR/js 与项目根 js/ 两处 require 构建链（同 serve-dist.test.js）
fs.cpSync(path.join(ROOT, 'js'), path.join(FIX, 'js'), { recursive: true });
fs.cpSync(path.join(ROOT, 'js'), path.join(FIX, 'dist', 'js'), { recursive: true });
fs.mkdirSync(path.join(STATIC, 'assets'), { recursive: true });
fs.mkdirSync(path.join(STATIC, 'styles'), { recursive: true });
fs.mkdirSync(path.join(WORK, 'deckscript'), { recursive: true });
fs.writeFileSync(path.join(STATIC, 'index.html'), '<!doctype html><title>t</title>');
fs.writeFileSync(path.join(STATIC, 'assets', 'marked.min.js'), '/*m*/');
fs.writeFileSync(path.join(STATIC, 'assets', 'app-Bw7yIIZd.js'), 'x');
fs.writeFileSync(path.join(STATIC, 'styles', 'slide.css'), '.a{}');
fs.writeFileSync(path.join(STATIC, 'robots.txt'), 't');
process.env.VCSOP_STATIC_DIR = STATIC;
process.env.MD2MIND_WORK_DIR = WORK;
process.env.MD2MIND_CONFIG_FILE = path.join(FIX, 'config.json');
process.env.MD2MIND_LOG_LEVEL = 'silent';
const serverMod = require(path.join(ROOT, 'hosts', 'server.js'));
const { slideScriptRoot, slideScriptInfo } = serverMod._internal;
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
async function post(url, body) {
  const r = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
async function getJson(url) { const r = await fetch(base + url); return { status: r.status, json: await r.json().catch(() => ({})) }; }
const cc = r => r.headers.get('cache-control') || '';

// ---------- 优化①：?v= 长缓存 ----------
test('优化①：静态资源带 ?v= 为 immutable，不带 v 仍 no-cache，304 保留；hash 产物规则不变', async () => {
  let r = await fetch(base + '/assets/marked.min.js');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(cc(r), 'no-cache');
  r = await fetch(base + '/assets/marked.min.js?v=2026122701');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(cc(r), 'public, max-age=31536000, immutable');
  const etag = r.headers.get('etag');
  assert.ok(etag, '带 v 仍有 ETag');
  const again = await fetch(base + '/assets/marked.min.js?v=2026122701', { headers: { 'If-None-Match': etag } });
  assert.strictEqual(again.status, 304);
  assert.strictEqual(cc(again), 'public, max-age=31536000, immutable');
  // 只有 v 参数才算（其它查询参数不算版本）
  assert.strictEqual(cc(await fetch(base + '/assets/marked.min.js?t=1')), 'no-cache');
  assert.strictEqual(cc(await fetch(base + '/assets/marked.min.js?v=')), 'no-cache');
  // 样式与图标同样适用
  assert.strictEqual(cc(await fetch(base + '/styles/slide.css?v=2026122701')), 'public, max-age=31536000, immutable');
  // 页面与非脚本类文件即使带 v 也不长缓存（页面要能拿到新版本号）
  assert.strictEqual(cc(await fetch(base + '/index.html?v=2026122701')), 'no-cache');
  assert.strictEqual(cc(await fetch(base + '/robots.txt?v=2026122701')), 'no-cache');
  // A2 规则不变：Vite hash 产物无 v 也长缓存
  assert.strictEqual(cc(await fetch(base + '/assets/app-Bw7yIIZd.js')), 'public, max-age=31536000, immutable');
});
test('优化①：所有页面引用的经典脚本都带 ?v=（改 js/parser.js、js/deck-framework.js、assets/marked.min.js 等时同步改版本号）', () => {
  const pages = ['index.html', 'prompt-library.html', 'prompt-optimization.html', 'prompt-historylog.html', 'frameworks.html', 'deckscript.html', 'slide.html', 'voice2md.html'].filter(p => fs.existsSync(path.join(ROOT, p)));
  assert.ok(pages.length >= 8, 'pages=' + pages.length);
  let classic = 0;
  for (const p of pages) {
    const html = read(p);
    const srcs = Array.from(html.matchAll(/<script[^>]*\bsrc="([^"]+)"[^>]*>/g)).map(m => ({ tag: m[0], src: m[1] }));
    for (const s of srcs) {
      if (/^(\.\/)?src\//.test(s.src) || /^https?:/.test(s.src)) continue; // 源码模式入口 / 外链
      classic++;
      assert.match(s.src, /\?v=2026\d{6}\d?$/, p + ' 经典脚本带版本号：' + s.src);
    }
    // module 入口（dist 里是 /assets/*-hash.js）不手动加 v
    assert.match(html, /<script type="module" src="(\.\/)?src\//, p + ' 有模块入口');
  }
  assert.ok(classic >= 10, 'classic=' + classic);
  // 2026-12-27 第 8 轮：经典脚本一律 defer（不阻塞解析）。dist 里 Vite 把模块入口提到 <head> 先执行，
  // 所以读取 globalThis.VCSOPParser / VCSOPDeck / marked 都必须在函数里惰性读取（format.js 已改为 Proxy）。
  for (const p of pages) {
    const html = read(p);
    const moduleAt = html.search(/<script type="module"/);
    assert.ok(moduleAt > 0, p + ' 有模块入口');
    for (const m of html.matchAll(/<script[^>]*src="(?:\.\/)?(?:js|assets)\/[^"]+"[^>]*>/g)) {
      assert.match(m[0], /\bdefer\b/, p + ' 经典脚本必须 defer：' + m[0]);
      assert.ok(m.index < moduleAt, p + ' 经典脚本写在模块入口之前（源码模式按文档顺序执行）：' + m[0]);
    }
  }
  // 模块入口不能手写 defer（module 默认 defer）
  for (const p of pages) assert.doesNotMatch(read(p), /<script type="module"[^>]*\bdefer\b/);
});

// ---------- 第 8 轮：首屏卡顿（Keep-Alive 与经典脚本惰性读取） ----------
test('Keep-Alive：keepAliveTimeout 30 秒、headersTimeout 更大（默认 5 秒空闲即断，冷加载反复建连）', () => {
  assert.strictEqual(serverMod.server.keepAliveTimeout, 30000);
  assert.ok(serverMod.server.headersTimeout > serverMod.server.keepAliveTimeout);
  assert.strictEqual(serverMod.server.headersTimeout, 35000);
});

test('format.js 惰性读取 VCSOPParser：模块求值时 parser 未加载也能导入，首次访问时才取全局对象', async () => {
  const saved = Object.prototype.hasOwnProperty.call(globalThis, 'VCSOPParser') ? globalThis.VCSOPParser : undefined;
  delete globalThis.VCSOPParser;
  try {
    const fmt = await import(pathToFileURL(path.join(ROOT, 'src', 'core', 'format.js')).href + '?lazy-test');
    assert.throws(() => fmt.VCSOPParser.parseDocument(''), /js\/parser\.js 未加载/);
    assert.throws(() => fmt.requireParser(), /js\/parser\.js 未加载/);
    // 模拟 defer 的经典脚本随后执行
    const fake = { LINK_LIMIT: 7, parseDocument(s) { return { s, self: this }; } };
    globalThis.VCSOPParser = fake;
    assert.strictEqual(fmt.requireParser(), fake);
    assert.strictEqual(fmt.VCSOPParser.LINK_LIMIT, 7);
    const r = fmt.VCSOPParser.parseDocument('x');
    assert.strictEqual(r.self, fake, '方法绑定到 parser 对象（this 正确）');
    const detached = fmt.VCSOPParser.parseDocument;
    assert.strictEqual(detached('y').self, fake, '解构调用也不丢 this');
    assert.ok('parseDocument' in fmt.VCSOPParser);
  } finally {
    if (saved === undefined) delete globalThis.VCSOPParser; else globalThis.VCSOPParser = saved;
  }
  // 静态检查：源码顶层不再捕获 globalThis.VCSOPParser
  const src = read('src/core/format.js');
  assert.doesNotMatch(src, /^const P = /m);
  assert.match(src, /new Proxy\(/);
});

// ---------- 优化②：Vite 插件（字符串图标改走 ?url） ----------
test('优化②：vite-plugin-asset-refs 改写四种上下文、注释与不存在的文件不动、非 src 文件跳过', async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, 'scripts', 'vite-plugin-asset-refs.mjs')).href);
  const R = path.join(FIX, 'plug');
  fs.mkdirSync(path.join(R, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(R, 'assets', 'icon-test.png'), 'x');
  fs.mkdirSync(path.join(R, 'src', 'pages', 'x'), { recursive: true });
  const plugin = mod.vcsopAssetRefs(R);
  assert.strictEqual(plugin.apply, 'build');
  assert.strictEqual(plugin.enforce, 'pre');
  const id = path.join(R, 'src', 'pages', 'x', 'a.js');
  const src = [
    "// 注释 'assets/icon-test.png' 不改",
    "const a = 'assets/icon-test.png';",
    'const b = "<img src=\\"assets/icon-test.png\\">";',
    'const c = `<img src="assets/icon-test.png">`;',
    "const d = './assets/icon-test.png';",
    "const e = 'assets/no-such.png';",
    "const t = `x${a}y`;"
  ].join('\n');
  const out = plugin.transform(src, id);
  assert.ok(out && out.code);
  assert.match(out.code, /^import __VCSOP_ASSET_0__ from "\.\.\/\.\.\/\.\.\/assets\/icon-test\.png\?url";/);
  assert.match(out.code, /\/\/ 注释 'assets\/icon-test\.png' 不改/);
  assert.match(out.code, /const a = __VCSOP_ASSET_0__;/);
  assert.match(out.code, /const b = "<img src=\\"" \+ __VCSOP_ASSET_0__ \+ "\\">";/, '双引号串内转义引号的 HTML 片段');
  assert.match(out.code, /const c = `<img src="\$\{__VCSOP_ASSET_0__\}">`;/);
  assert.match(out.code, /const d = __VCSOP_ASSET_0__;/);
  assert.match(out.code, /const e = 'assets\/no-such\.png';/);
  assert.match(out.code, /const t = `x\$\{a\}y`;/);
  assert.strictEqual((out.code.match(/^import /gm) || []).length, 1, '同一文件只导入一次');
  // 改写结果语法有效，且字符串内容与改写前一致（只把路径换成变量）
  const body = out.code.replace(/^import .*$/gm, '') + '\n;return { a, b, c, d, e, t };';
  const F = new (Object.getPrototypeOf(async function () {}).constructor)('__VCSOP_ASSET_0__', body);
  const got = await F('/HASH.png');
  assert.strictEqual(got.a, '/HASH.png');
  assert.strictEqual(got.b, '<img src="/HASH.png">');
  assert.strictEqual(got.c, '<img src="/HASH.png">');
  assert.strictEqual(got.d, '/HASH.png');
  assert.strictEqual(got.e, 'assets/no-such.png');
  assert.strictEqual(got.t, 'x/HASH.pngy');
  assert.strictEqual(plugin.transform('const a = 1;', id), null);
  assert.strictEqual(plugin.transform(src, path.join(R, 'js', 'classic.js')), null, '只处理 src/');
  assert.strictEqual(plugin.transform("const a = 'assets/icon-test.png';", id + '?url'), null, '带查询的模块跳过');
  const vite = read('vite.config.mjs');
  assert.match(vite, /import \{ vcsopAssetRefs \} from '\.\/scripts\/vite-plugin-asset-refs\.mjs';/);
  assert.match(vite, /plugins:\s*\[\s*vcsopAssetRefs\(process\.cwd\(\)\),\s*copyStaticDirs\(\)\s*\]/);
});

// ---------- Bug 1：Slide 输入脚本目录 ----------
test('Bug 1：/api/config/slide-dir 默认跟随 DeckScript 生成的 c 目录（第 12 批 Q18：vcsop/deckscript/history/c/，不随自定义工作目录移动），可单独设置、恢复、拒绝不存在目录', async () => {
  let r = await getJson('/api/config/slide-dir');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.isDefault, true);
  assert.strictEqual(r.json.followsDeckScript, true);
  assert.strictEqual(r.json.exists, true);
  const cHist = path.join(WORK, 'deckscript', 'history', 'c');
  assert.strictEqual(r.json.root.replace(/\//g, path.sep), cHist);
  const dd = await getJson('/api/config/deckscript-dir');
  assert.strictEqual(dd.json.historyRoot, 'deckscript/history', 'deckscript-dir 返回生成记录根（相对数据目录）');
  assert.strictEqual(dd.json.historyDir.replace(/\//g, path.sep), path.join(WORK, 'deckscript', 'history'), 'deckscript-dir 返回生成记录绝对路径');
  r = await post('/api/config/slide-dir', { path: path.join(TMPROOT, 'no-such-dir-p13') });
  assert.strictEqual(r.status, 400);
  assert.strictEqual(r.json.error, 'TREE_DIR_NOT_FOUND');
  const altDs = path.join(FIX, 'ds-alt');
  const altSlide = path.join(FIX, 'slide-alt');
  fs.mkdirSync(altDs, { recursive: true });
  fs.mkdirSync(altSlide, { recursive: true });
  // 改面向对象脚本目录（源 a）：Slide 默认目录仍在固定的 deckscript/history/c
  assert.strictEqual((await post('/api/config/deckscript-dir', { path: altDs })).status, 200);
  r = await getJson('/api/config/slide-dir');
  assert.strictEqual(r.json.isDefault, true);
  assert.strictEqual(r.json.root.replace(/\//g, path.sep), cHist, '生成记录固定在数据目录，不随 deckScriptDir 移动');
  assert.strictEqual(r.json.defaultRoot.replace(/\//g, path.sep), cHist);
  // 单独设置 Slide 目录
  r = await post('/api/config/slide-dir', { path: altSlide });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.isDefault, false);
  assert.strictEqual(r.json.followsDeckScript, false);
  assert.strictEqual(r.json.defaultRoot.replace(/\//g, path.sep), cHist, 'defaultRoot = DeckScript 生成的 c 目录');
  assert.strictEqual(JSON.parse(fs.readFileSync(process.env.MD2MIND_CONFIG_FILE, 'utf8')).slideScriptDir, altSlide);
  assert.strictEqual(JSON.parse(fs.readFileSync(process.env.MD2MIND_CONFIG_FILE, 'utf8')).deckScriptDir, altDs, '不改面向对象脚本目录');
  const t = await getJson('/api/files/tree?root=slide');
  assert.strictEqual(t.status, 200);
  assert.strictEqual(t.json.rootKind, 'slide');
  assert.strictEqual(t.json.root.replace(/\//g, path.sep), altSlide);
  // 直接函数读取（Slide 页“设为默认”同样走这个根）
  assert.strictEqual(slideScriptRoot().root, altSlide);
  // 恢复默认 = 跟随 DeckScript 生成的 c 目录
  r = await post('/api/config/slide-dir', { path: '' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.isDefault, true);
  assert.strictEqual(r.json.root.replace(/\//g, path.sep), cHist);
  assert.strictEqual(JSON.parse(fs.readFileSync(process.env.MD2MIND_CONFIG_FILE, 'utf8')).slideScriptDir, undefined);
  assert.strictEqual(slideScriptInfo().followsDeckScript, true);
  r = await post('/api/config/slide-dir', { path: 'x\u0000y' });
  assert.strictEqual(r.status, 400);
  assert.strictEqual((await post('/api/config/deckscript-dir', { path: '' })).status, 200);
});
test('Bug 1：设置页新增“Slide 输入脚本目录”卡片，DeckScript 卡片有“选择目录…”，Slide 页有“设为默认”', () => {
  const html = read('index.html');
  for (const id of ['settingsSlideDir', 'settingsSlideDirInput', 'settingsSlideDirBrowseBtn', 'settingsSlideDirSaveBtn', 'settingsSlideDirResetBtn', 'settingsSlideDirResolved', 'settingsSlideDirNote', 'settingsDeckScriptDirBrowseBtn']) {
    assert.ok(html.includes('id="' + id + '"'), 'index.html #' + id);
  }
  assert.ok(html.indexOf('id="settingsDeckScriptDirBrowseBtn"') > -1 && html.indexOf('id="settingsSlideDir"') > html.indexOf('id="settingsDeckScriptDirBrowseBtn"'), 'Slide 卡片在 DeckScript 卡片之后');
  const settings = read('src/pages/main/settings.js');
  assert.match(settings, /\/api\/config\/slide-dir/);
  assert.match(settings, /function renderSlideDirInfo\(/);
  assert.match(settings, /function loadSlideDirInfo\(/);
  assert.match(settings, /function saveSlideDirPath\(/);
  assert.match(settings, /function initSlideDirConfig\(/);
  assert.match(settings, /x-vcsop-dialog/, '浏览文件夹带对话框标记');
  assert.match(settings, /initSlideDirConfig\(\);/, '初始化时注册');
  const slideHtml = read('slide.html');
  assert.match(slideHtml, /id="slSetDefault"/);
  const tree = read('src/pages/slide/tree.js');
  assert.match(tree, /\/api\/config\/slide-dir/);
  assert.match(tree, /root=slide/);
  assert.match(tree, /SLIDE_DIR_UPDATED/);
  assert.match(read('src/pages/main/slidePanel.js'), /SLIDE_DIR_UPDATED[\s\S]*RELOAD_SLIDE_DIR/);
  assert.match(read('src/pages/slide/index.js'), /RELOAD_SLIDE_DIR/);
});

// ---------- Bug 2/3/4/5：页面折叠、编辑 JSON、题目 ----------
test('Bug 2/3：DeckScript 与 Slide 页签① 各模块有折叠按钮（标题 + 图标按钮 + body）', () => {
  const ds = read('deckscript.html');
  for (const id of ['dsWorkdirHeader', 'dsWorkdirToggle', 'dsWorkdirBody', 'dsConfigHeader', 'dsConfigToggle', 'dsConfigBody']) assert.ok(ds.includes('id="' + id + '"'), 'deckscript.html #' + id);
  const dsjs = read('src/pages/deckscript/index.js');
  assert.match(dsjs, /core\/ui\/fold\.js/);
  assert.match(dsjs, /function initFolds\(/);
  assert.match(dsjs, /__vcsopDeckScript = \{[^}]*folds/);
  const sl = read('slide.html');
  for (const m of ['Workdir', 'Deck', 'Structure']) {
    for (const s of ['Header', 'Toggle', 'Body']) assert.ok(sl.includes('id="sl' + m + s + '"'), 'slide.html #sl' + m + s);
  }
  const sljs = read('src/pages/slide/index.js');
  assert.match(read('src/pages/slide/folds.js'), /core\/ui\/fold\.js/);
  assert.match(sljs, /initFolds as initSectionFolds/);
  assert.match(read('styles/deckscript.css'), /\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/);
});
test('Bug 4：编辑 JSON 展开时确保“幻灯片结构”展开并聚焦；无脚本时提示可直接粘贴', () => {
  const js = read('src/pages/slide/config.js');
  assert.match(js, /expandSection\('structure'\)/);
  assert.ok(!/\.scrollIntoView\(/.test(js), '不再 scrollIntoView（手风琴后编辑器已在可视区内）');
  assert.match(js, /focus\(\{\s*preventScroll:\s*true\s*\}\)/);
  assert.match(js, /aria-expanded/);
  assert.match(js, /或直接粘贴 vcsop-slide-json\/1/);
});
test('2026-12-27 第 8 轮：Slide 页签① 手风琴——编辑 JSON 后三个模块标题栏始终可见、框内滚动', () => {
  const folds = read('src/pages/slide/folds.js');
  assert.match(folds, /createFold\(/);
  assert.match(folds, /function collapseOthers/);
  assert.match(folds, /onChange\(expanded\) \{ if \(expanded\) collapseOthers/);
  assert.match(folds, /export function expandSection/);
  assert.match(folds, /expanded: d\.key === 'workdir'/, '首次只展开输入脚本（c）');
  const idx = read('src/pages/slide/index.js');
  assert.match(idx, /from '\.\/folds\.js'/);
  assert.ok(!/expanded: true \}\)/.test(idx), 'index.js 不再三个模块都默认展开');
  const css = read('styles/slide.css');
  assert.match(css, /\.sl-config-page > \.ds-section\.is-expanded \{ flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; \}/);
  assert.match(css, /\.sl-config-page > \.ds-section\.is-expanded > \.sl-structure-body \{ flex: 1 1 0; min-height: 0; overflow-y: auto; \}/);
  assert.match(css, /#slStructureSection\.is-expanded \.sl-json-edit:not\(\[hidden\]\) textarea \{ flex: 1 1 0; min-height: 100px;/);
  assert.match(css, /:has\(\.sl-json-edit:not\(\[hidden\]\)\) > \.sl-structure-body > \.ds-diagnostics \{ max-height: min\(200px, 22vh\);/);
  assert.match(read('slide.html'), /styles\/slide\.css\?v=2026122812/, '第18批新增页内预览 → ?v=2026122812');
});
test('Bug 5：Slide 演示配置有“题目/标题”，写入 options.title（服务端 title: options.title || slide.title）', () => {
  const html = read('slide.html');
  const at = html.indexOf('id="slTitle"');
  assert.ok(at > -1);
  assert.match(html.slice(at - 200, at + 100), /题目\s*\/\s*标题/);
  const cfg = read('src/pages/slide/config.js');
  assert.match(cfg, /slTitle/);
  assert.match(cfg, /const p = \{ template: S\.templateId, tocLevel: currentTocLevel\(\), title: \$\(\s*'slTitle'\s*\)\.value\.trim\(\)/, '偏好保存带 title 和 tocLevel');
  assert.match(cfg, /title: \$\(\s*'slTitle'\s*\)\.value\.trim\(\),/, '演示选项带 title');
  assert.match(cfg, /\$\('slTitle'\)\.value = p\.title \|\| ''/, '恢复偏好');
  assert.match(read('js/slide-deck.js'), /title:\s*options\.title\s*\|\|\s*slide\.title/);
});
test('Bug 5：交付物 manifest.title 题目优先、留空用 c 的标题，页面标题同步', () => {
  const SlideStore = require(path.join(ROOT, 'js', 'slide-store.js'));
  const SlideC = require(path.join(ROOT, 'js', 'slide-c.js'));
  const dir = path.join(FIX, 'c');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'slide', 'c-lecture.md'), path.join(dir, 'c.md'));
  const OPTS = { vendorDir: path.join(ROOT, 'vendor', 'pku-ppt'), assetsDir: path.join(ROOT, 'slide-assets') };
  const W2 = path.join(FIX, 'v');
  const base = { workDir: W2, dir, rel: 'c.md', templateId: 'tech-sharing', now: new Date(2026, 0, 3, 1, 2, 3) };
  const m1 = SlideStore.compile(Object.assign({ options: { title: '自定义题目' } }, base, OPTS));
  assert.strictEqual(m1.title, '自定义题目');
  assert.strictEqual(m1.options.title, '自定义题目');
  assert.match(fs.readFileSync(path.join(W2, 'slides', m1.id, 'deck', 'index.html'), 'utf8'), /自定义题目/, '交付页面显示题目');
  const cTitle = SlideC.parseSlideScript(fs.readFileSync(path.join(dir, 'c.md'), 'utf8'), {}).slide.title;
  const m2 = SlideStore.compile(Object.assign({}, base, OPTS));
  assert.ok(cTitle && cTitle.length > 4);
  assert.strictEqual(m2.title, cTitle, '留空 = c 中 # 后的标题');
});

// ---------- 2026-12-27 第 8 轮批次 1：② DeckScript 预览（与 Optimization 生成 Deck 预览同款）、① README ?v= 规则、C 日志异步 ----------
test('批次1 ②：DeckScript 页签① 分为 #dsTop（工作目录+配置）与预览块，预览在下方、底部状态行固定', () => {
  const html = read('deckscript.html');
  const iTop = html.indexOf('id="dsTop"');
  const iWd = html.indexOf('id="dsWorkdirSection"');
  const iCfg = html.indexOf('id="dsConfigSection"');
  const iPv = html.indexOf('id="dsPreview"');
  const iFt = html.indexOf('id="dsFooter"');
  assert.ok(iTop > -1 && iWd > iTop && iCfg > iWd && iPv > iCfg, 'DOM 顺序：#dsTop → 工作目录 → 配置 → 预览');
  const topClose = html.indexOf('</div><!-- /#dsTop -->');
  assert.ok(topClose > iCfg && topClose < iPv, '#dsTop 在预览之前闭合');
  assert.ok(iFt > iPv, '底部状态行在预览之后（fixed 定位，顺序不影响）');
  assert.match(html, /<button type="button" class="settings-close-btn" id="dsPreviewClose"/, '关闭按钮与设置页一致');
  const css = read('styles/deckscript.css');
  assert.match(css, /\.ds-page \{[^}]*overflow: hidden/, '页签① 不整页滚动');
  assert.match(css, /\.ds-library-page \{[^}]*overflow-y: auto/, '页签② 仍整页滚动');
  assert.match(css, /\.ds-top \{[^}]*overflow-y: auto/, '#dsTop 框内滚动');
  assert.match(css, /\.ds-preview\.is-expanded \{[^}]*flex: 1 1 0/, '展开时占下半区');
  assert.match(css, /#dsPageEditor:has\(> \.ds-preview\.is-expanded:not\(\[hidden\]\)\) > #dsTop \{ flex: 1 1 0; \}/, '预览展开时上半区与预览 1:1（2026-12-27 第 9 批后 Q11-4）');
  assert.match(css, /\.opt-footer\.ds-footer \{[^}]*position: fixed/, '状态行与生成按钮固定在底部');
  assert.match(css, /\.ds-preview-head \.settings-close-btn \{/, 'settings-close-btn 样式');
  assert.match(html, /styles\/deckscript\.css\?v=2026122814/, 'deckscript.css 改后 ?v= 已更新');
});
test('批次1 ②：renderPreview 不再 scrollIntoView；展开/折叠/关闭/标题行点击/Esc 行为同 Optimization', () => {
  const js = read('src/pages/deckscript/editor.js');
  assert.ok(!/box\.scrollIntoView/.test(js), '不再把预览滚到顶部');
  assert.match(js, /export function setPreviewExpanded\(expanded\)/);
  assert.match(js, /box\.hidden = false;\n\s*setPreviewExpanded\(true\);/, '生成后默认展开');
  assert.match(js, /export function togglePreview\(\) \{\n\s*const box = \$\('dsPreview'\);\n\s*setPreviewExpanded\(!box\.classList\.contains\('is-expanded'\)\);/);
  assert.match(js, /export function isPreviewOpen\(\)/);
  assert.match(js, /export function closePreview\(\)[\s\S]{0,400}box\.hidden = true;[\s\S]{0,400}dsPreviewContent/, '关闭时清空内容');
  assert.match(js, /\$\('dsPreviewHead'\)\.addEventListener\('click'/, '标题行点击折叠/展开');
  const idx = read('src/pages/deckscript/index.js');
  assert.match(idx, /if \(isPreviewOpen\(\)\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); closePreview\(\); return; \}/, 'Esc 预览打开（含折叠）只关预览');
});
test('批次1 ①：README 有“经典脚本 ?v= 版本号维护”小节与对照表', () => {
  const r = read('README.md');
  assert.match(r, /### 经典脚本 `\?v=` 版本号维护（2026-12-27 起）/);
  assert.match(r, /\| `js\/parser\.js` \| `index\.html`、`prompt-optimization\.html` \|/);
  assert.match(r, /\| `js\/deck-framework\.js` \| `prompt-library\.html`、`prompt-optimization\.html` \|/);
  assert.match(r, /\| `assets\/marked\.min\.js` \| `index\.html`、`deckscript\.html`、`frameworks\.html`、`prompt-historylog\.html`、`prompt-optimization\.html`、`voice2md\.html`/);
  assert.match(r, /YYYYMMDD` \+ 两位序号/);
  assert.match(r, /发现不了“文件改了、v 没变”/);
  assert.match(r, /见「性能与缓存」节末「经典脚本 `\?v=` 版本号维护」/);
});
test('批次1 C：server.js 日志改为异步批量写入（队列 + fs.promises；读日志/退出前同步落盘）', () => {
  const js = read('hosts/server.js');
  assert.match(js, /function scheduleLogFlush\(file\)/);
  assert.match(js, /setImmediate\(\(\) => \{ flushLogQueue\(file\); \}\)/);
  assert.match(js, /async function writeLogBatch\(file, chunk\)[\s\S]*?fs\.promises\.open/);
  assert.match(js, /async function rotateLogIfNeededAsync\(file\)/);
  const body = js.slice(js.indexOf('function writeLogLine(stream, level, msg, data) {'), js.indexOf('function readLogTail('));
  assert.ok(!/fs\.(openSync|writeSync|closeSync|statSync|existsSync)/.test(body), 'writeLogLine 内不再同步读写文件');
  assert.match(body, /logQueue\(file\)\.lines\.push\(line\);\n\s*scheduleLogFlush\(file\);/, '只入队 + 调度');
  const tail = js.slice(js.indexOf('function readLogTail('), js.indexOf('function readLogTail(') + 200);
  assert.match(tail, /flushLogsSync\(stream\);/, '读日志前先落盘');
  assert.match(js, /process\.on\('exit', \(\) => \{ try \{ flushLogsSync\('server'\); flushLogsSync\('client'\); \} catch \(_\) \{\} \}\);/);
  const at = js.indexOf("urlPath === '/api/log' && req.method === 'POST'");
  const logApi = js.slice(at, at + 1600);
  assert.match(logApi, /writeLogLine\('client', level, msg, parsed \? parsed\.data : null\);\n\s*\/\/ 2026-12-27 批次 1（C）[^\n]*\n\s*try \{ flushLogsSync\('client'\); \} catch \(_\) \{\}/, '/api/log 响应前落盘 client 日志');
});
