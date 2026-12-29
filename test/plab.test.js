// 2026-12-26 plab 一期（B1：Node 移植挂到 /plab/）测试。
// 覆盖：站点路由（/plab/、/plab/assets/*、/plab/plab-vault/*）、导航缓存生成、虚拟目录页、目录列表指令、
// 文本通用换行、CSP nonce、写接口 Origin + x-vcsop-plab 校验、隐藏目录 / 穿越 403、405、304、首页跳转、
// plab.json 读写与默认路径（R8 A）、/api/plab/config 的 home（R9）。
// 对照依据：与 qflab（Python）逐字一致的验证在开发期用 tmp/plab-parity 完成；本测试使用小夹具，不依赖真实 vault。
'use strict';
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const os = require('os');
const { createRequire } = require('node:module');

const TMPROOT = path.join(__dirname, '..', 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const BASE = fs.mkdtempSync(path.join(TMPROOT, 'plab-test-'));
const WORK = path.join(BASE, 'vcsop');
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(BASE, 'config.json');
process.env.MD2MIND_WORK_DIR = WORK;

const VAULT = path.join(BASE, 'fixture-vault');
const VAULT2 = path.join(BASE, 'fixture-vault-2');
const PLAB_JSON = path.join(WORK, 'plab', 'plab.json');
const CACHE = path.join(WORK, 'plab', 'cache');

function write(rel, content, base) {
  const abs = path.join(base || VAULT, ...rel.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}
function makeVault(dir, title) {
  write('README.md', '# ' + title + '\n', dir);
  write('01-课程/README.md', '# 课程\n', dir);
  write('01-课程/第一讲.md', '# 第一讲\n\n正文\n', dir);
  write('01-课程/第二讲.md', '# 第二讲\n', dir);
  write('01-课程/合集目录.md', '# 合集目录\n', dir);
  write('02-空目录/笔记.md', '# 笔记\n', dir);
  // 说明.md：CRLF 且不含目录列表指令 → 原样返回文件字节（与 qflab/Python 一致，浏览器解析 Markdown 不区分换行）
  write('03-细节/说明.md', '# 说明\r\n\r\n第一行\r\n第二行\r\n', dir);
  // list.md：CRLF + 目录列表指令 → 渲染结果（Python 文本模式通用换行 → LF）
  write('03-细节/list.md', '# 列表\r\n\r\n<!-- 目录列表\r\n路径 = ./\r\n排序 = 名称\r\n类型 = 全部\r\n深度 = 1\r\n-->\r\n', dir);
  write('03-细节/page.html', '<!doctype html><title>页面</title><script>window.x=1;</script>\n', dir);
  write('.obsidian/app.json', '{"legacyEditor":false}\n', dir);
}
makeVault(VAULT, '夹具首页');
makeVault(VAULT2, '第二库首页');

// plab.json：vault 目录（唯一真实值），先指向夹具 vault
fs.mkdirSync(path.dirname(PLAB_JSON), { recursive: true });
fs.writeFileSync(PLAB_JSON, JSON.stringify({ vaultDir: VAULT, siteName: 'Paulolab', cacheTtlSeconds: 0 }, null, 2) + '\n');

const serverMod = require('../hosts/server.js');
const { _internal: I } = serverMod;
let server = null;
let port = 0;
let frameAncestorSource = 'https://test.vscode-cdn.net';

function start(home, extraOptions, workDir) {
  return new Promise((resolve, reject) => {
    server = serverMod.startServer(0, workDir || WORK, Object.assign({ home: home || 'plab', seed: false }, extraOptions || {}));
    server.once('error', reject);
    server.once('listening', () => { port = server.address().port; resolve(port); });
  });
}
function stop() {
  return new Promise(resolve => { if (!server) return resolve(); const s = server; server = null; s.close(() => resolve()); s.closeIdleConnections && s.closeIdleConnections(); });
}
function request(urlPath, options) {
  options = options || {};
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method: options.method || 'GET', headers: options.headers || {} }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    if (options.body != null) req.write(options.body);
    req.end();
  });
}
const origin = () => 'http://127.0.0.1:' + port;
function json(res) { return JSON.parse(res.body.toString('utf8')); }
function post(urlPath, obj, headers) {
  const h = Object.assign({ 'Content-Type': 'application/json', Origin: origin() }, headers || {});
  for (const k of Object.keys(h)) if (h[k] === null) delete h[k];
  return request(urlPath, { method: 'POST', headers: h, body: JSON.stringify(obj || {}) });
}
const OK_WRITE = () => ({ Origin: origin(), 'x-vcsop-plab': '1' });

before(async () => { await start('plab', { getPlabFrameAncestorSource: () => frameAncestorSource }); });
after(async () => { await stop(); try { fs.rmSync(BASE, { recursive: true, force: true }); } catch (_) { /* Windows 文件占用时忽略 */ } });

test('Plab首页注入兼容CRLF模板并保留模板行尾', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'plab', 'index.html'), 'utf8').replace(/\r\n?/g, '\n');
  const crlf = source.replace(/\n/g, '\r\n');
  const html = require('../hosts/plab/preview-data.js').injectIndex(crlf, { namespace: 'plab-fixture', order: ['/'] }, '测试站点');
  assert.ok(html.includes("namespace: 'plab-fixture',\r\n          paths: [\r\n            '/',\r\n          ],"));
  assert.ok(html.includes('<title>测试站点</title>'));
});

test('首页为 plab：/ → 302 /plab/；/index.html 不受影响', async () => {
  const r = await request('/');
  assert.strictEqual(r.status, 302);
  assert.strictEqual(r.headers.location, '/plab/');
  const i = await request('/index.html');
  assert.strictEqual(i.status, 200);
  const q = await request('/plab');
  assert.strictEqual(q.status, 302);
  assert.strictEqual(q.headers.location, '/plab/');
});

test('/plab/：请求时注入 namespace/paths、站点名称，CSP 使用逐请求 nonce', async () => {
  const r = await request('/plab/');
  assert.strictEqual(r.status, 200);
  assert.match(r.headers['content-type'], /text\/html/);
  const csp = r.headers['content-security-policy'] || '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /frame-ancestors 'self' https:\/\/test\.vscode-cdn\.net/);
  assert.match(csp, /form-action 'none'/);
  const m = csp.match(/script-src 'self' 'nonce-([A-Za-z0-9+/=]+)'/);
  assert.ok(m, 'script-src nonce：' + csp);
  const html = r.body.toString('utf8');
  const order = JSON.parse(fs.readFileSync(path.join(CACHE, 'meta.json'), 'utf8')).order;
  const ns = 'plab-' + crypto.createHash('sha256').update(order.join('\n')).digest('hex').slice(0, 12);
  assert.ok(html.includes("namespace: '" + ns + "',"), 'namespace 注入：' + ns);
  assert.ok(html.includes("'/'"), 'paths 含 /');
  assert.ok(/<title>Paulolab/.test(html), 'title 含站点名');
  // 2026-12-26：侧边栏“首页”是站点根 /plab/；不经 docsify basePath 改写（否则请求 /plab/plab-vault/plab/README.md 404），
  // 点击时改为 docsify 站内路由到 #/（原地渲染，不整页刷新；CDP 实测 frame 加载次数不变）。参数是正则源字符串，docsify 自行拼 ^…$。
  assert.ok(html.includes("noCompileLinks: ['/plab/?']"), '首页链接 noCompileLinks');
  assert.match(html, /\.sidebar a\[href="\/plab\/"\]/, '首页链接 target=_self');
  assert.match(html, /location\.hash = '#\/'/, '首页链接走站内路由');
  // 内联脚本都带 nonce，外链脚本（src=）不加 nonce
  const inline = (html.match(/<script(?![^>]*\bsrc=)[^>]*>/g) || []);
  assert.ok(inline.length > 0);
  for (const tag of inline) assert.ok(tag.includes('nonce="' + m[1] + '"'), '内联脚本缺 nonce：' + tag);
  for (const tag of (html.match(/<script[^>]*\bsrc=[^>]*>/g) || [])) assert.ok(!/\bnonce=/.test(tag));
  // 第二次请求 nonce 不同（每次请求随机）
  const r2 = await request('/plab/');
  const m2 = (r2.headers['content-security-policy'] || '').match(/nonce-([A-Za-z0-9+/=]+)/);
  assert.notStrictEqual(m[1], m2[1]);
});

test('frame-ancestors 拒绝非 VS Code 来源与 CSP 头注入', async () => {
  const previous = frameAncestorSource;
  frameAncestorSource = "https://attacker.example; script-src 'unsafe-inline'";
  try {
    const r = await request('/plab/');
    const csp = r.headers['content-security-policy'] || '';
    assert.match(csp, /frame-ancestors 'self'/);
    assert.doesNotMatch(csp, /attacker\.example/);
    assert.doesNotMatch(csp, /script-src 'unsafe-inline'/);
  } finally {
    frameAncestorSource = previous;
  }
});

test('frame-ancestors 兼容旧版 VS Code Webview scheme-source', async () => {
  const previous = frameAncestorSource;
  frameAncestorSource = 'vscode-resource:';
  try {
    const r = await request('/plab/');
    assert.match(r.headers['content-security-policy'] || '', /frame-ancestors 'self' vscode-resource:/);
  } finally {
    frameAncestorSource = previous;
  }
});

test('frame-ancestors 接受 VS Code 返回的复合 CSP 来源列表', async () => {
  const previous = frameAncestorSource;
  frameAncestorSource = "'self' https://*.vscode-cdn.net vscode-file://vscode-app vscode-webview://webview-test-123";
  try {
    const r = await request('/plab/');
    const csp = r.headers['content-security-policy'] || '';
    assert.match(csp, /frame-ancestors 'self' https:\/\/\*\.vscode-cdn\.net vscode-file:\/\/vscode-app vscode-webview:\/\/webview-test-123/);
    assert.doesNotMatch(csp, /frame-ancestors 'self' 'self'/);
  } finally {
    frameAncestorSource = previous;
  }
});

test('frame-ancestors 拒绝混入未批准来源的复合列表', async () => {
  const previous = frameAncestorSource;
  frameAncestorSource = "'self' https://*.vscode-cdn.net vscode-file://vscode-app.evil https://attacker.example";
  try {
    const r = await request('/plab/');
    const csp = r.headers['content-security-policy'] || '';
    assert.match(csp, /frame-ancestors 'self';/);
    assert.doesNotMatch(csp, /vscode-cdn\.net|vscode-file|attacker\.example/);
  } finally {
    frameAncestorSource = previous;
  }
});

test('VS Code 新标签消息桥校验 frame 来源并固定打开 /plab/', () => {
  const extension = fs.readFileSync(path.join(__dirname, '..', 'hosts', 'extension.js'), 'utf8');
  const panel = fs.readFileSync(path.join(__dirname, '..', 'src', 'pages', 'main', 'plabPanel.js'), 'utf8');
  assert.ok(extension.includes('event.source !== appFrame.contentWindow || event.origin !== appOrigin'), '外壳必须校验来源 iframe 和 origin');
  assert.ok(extension.includes('vscode.env.openExternal(vscode.Uri.parse(`http://localhost:${port}/plab/`))'), '扩展只能打开固定 localhost plab 地址');
  assert.ok(extension.includes('origin: window.location.origin'), 'Webview 报告自身运行时 origin');
  assert.ok(extension.includes('normalizeWebviewFrameOrigin(message.origin)'), '扩展端严格校验 Webview origin');
  assert.ok(extension.includes('getPlabFrameAncestorSource(webview, currentWebviewOrigin)'), 'CSP 来源使用当前 Webview 精确 origin');
  assert.ok(extension.includes("sources.push('vscode-file://vscode-app')"), '工作台祖先仅添加精确 origin');
  assert.ok(extension.includes("msg.type === 'VCSOP_VSCODE_HOST_READY_REQUEST'"), '外壳必须响应懒加载模块发起的握手请求');
  assert.ok(extension.includes("type: 'VCSOP_VSCODE_HOST_READY'"), '外壳必须将 READY 回发到已验证的 app iframe');
  assert.ok(panel.includes("event.source === window.parent"), '应用必须验证握手消息来自父 Webview');
  assert.ok(panel.includes("type: 'VCSOP_VSCODE_HOST_READY_REQUEST'"), '懒加载模块必须在监听注册后主动请求 READY');
  assert.ok(panel.includes("type: 'VCSOP_OPEN_PLAB_EXTERNAL'"), '点击仅发送固定动作，不传入任意 URL');
});

test('导航缓存：_sidebar.md 首页链接为 /plab/、navigation.json 等 4 个生成文件存在', async () => {
  for (const n of ['_sidebar.md', 'navigation.json', 'course_index.json', 'sidebar.json', 'file_times.json', 'meta.json']) {
    assert.ok(fs.existsSync(path.join(CACHE, n)), '缓存缺 ' + n);
  }
  const side = fs.readFileSync(path.join(CACHE, '_sidebar.md'), 'utf8');
  assert.match(side, /^- \[首页\]\(\/plab\/\)$/m);
  assert.match(side, /01-课程/);
  const nav = JSON.parse(fs.readFileSync(path.join(CACHE, 'navigation.json'), 'utf8'));
  assert.ok(nav['01-课程'] || nav['01-课程/README'], '导航含课程目录：' + Object.keys(nav).slice(0, 5));
  const r = await request('/plab/assets/_sidebar.md');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.toString('utf8'), side);
  const ci = JSON.parse(fs.readFileSync(path.join(CACHE, 'course_index.json'), 'utf8'));
  // 目录页优先级：README.md > <文件夹名>.md（合集目录.md 是课程标志，仅在无目录页时）
  assert.strictEqual(ci['01-课程'], 'README.md');
  const meta = JSON.parse(fs.readFileSync(path.join(CACHE, 'meta.json'), 'utf8'));
  assert.ok(meta.pages >= 8, 'pages=' + meta.pages);
  assert.ok(meta.virtual >= 1, 'virtual=' + meta.virtual);
});

test('vault 页面：md 原样、目录列表指令渲染（渲染页输出 LF）、目录 302/404', async () => {
  const r = await request('/plab/plab-vault/README.md');
  assert.strictEqual(r.status, 200);
  assert.match(r.headers['content-type'], /text\/markdown/);
  assert.strictEqual(r.body.toString('utf8'), '# 夹具首页\n');
  const crlf = await request('/plab/plab-vault/03-%E7%BB%86%E8%8A%82/%E8%AF%B4%E6%98%8E.md');
  assert.strictEqual(crlf.status, 200);
  assert.strictEqual(crlf.body.toString('utf8'), '# 说明\r\n\r\n第一行\r\n第二行\r\n', '无指令的 md 原样返回文件字节');
  const list = await request('/plab/plab-vault/03-%E7%BB%86%E8%8A%82/list.md');
  assert.strictEqual(list.status, 200);
  const text = list.body.toString('utf8');
  assert.ok(!text.includes('\r'), '渲染后的目录列表页统一 LF');
  // 与 qflab（Python）一致：目录列表链接为站内绝对路径（/路由，docsify hash 路由无关 vault 名）；
  // html/pdf 用 <a target="_blank" rel="noopener">；按名称升序（无编号前缀）
  assert.match(text, /- <a href="\/03-细节\/page\.html" target="_blank" rel="noopener">页面<\/a>/, text);
  assert.ok(!/list\.md\)/.test(text), '当前页面自身不出现在目录列表里（与 Python 一致）');
  assert.match(text, /- \[说明\]\(\/03-细节\/说明\.md\)/);
  assert.ok(!/\.obsidian/.test(text), '隐藏目录不列出');
  const html = await request('/plab/plab-vault/03-%E7%BB%86%E8%8A%82/page.html');
  assert.strictEqual(html.status, 200);
  assert.match(html.headers['content-type'], /text\/html/);
  assert.ok(!html.headers['content-security-policy'], 'vault 内 HTML 不加 CSP（自包含讲义有内联脚本）');
  const dir = await request('/plab/plab-vault/01-%E8%AF%BE%E7%A8%8B');
  assert.strictEqual(dir.status, 302);
  assert.strictEqual(dir.headers.location, '/plab/plab-vault/01-%E8%AF%BE%E7%A8%8B/');
  const dir2 = await request('/plab/plab-vault/01-%E8%AF%BE%E7%A8%8B/');
  assert.strictEqual(dir2.status, 404, '目录页由 docsify 取 README.md，目录本身 404');
});

test('虚拟目录页：无目录页的文件夹返回自动生成的列表页', async () => {
  const r = await request('/plab/plab-vault/02-%E7%A9%BA%E7%9B%AE%E5%BD%95.md');
  assert.strictEqual(r.status, 200);
  const t = r.body.toString('utf8');
  assert.match(t, /^# 空目录\n\n> 此目录暂无目录页，以下内容根据文件夹结构自动生成。/);
  assert.match(t, /- \[笔记\]\(\/02-空目录\/笔记\.md\)/, t);
});

test('安全：隐藏目录、穿越（含编码）、非 GET/HEAD 一律拒绝', async () => {
  assert.strictEqual((await request('/plab/plab-vault/.obsidian/app.json')).status, 403);
  assert.strictEqual((await request('/plab/plab-vault/%2e%2e/package.json')).status, 403);
  assert.strictEqual((await request('/plab/plab-vault/%2e%2e%5cpackage.json')).status, 403);
  assert.strictEqual((await request('/plab/assets/%2e%2e/%2e%2e/package.json')).status, 403);
  assert.strictEqual((await request('/plab/assets/a%5cb')).status, 403);
  assert.strictEqual((await request('/plab/plab-vault/a%00b')).status, 403);
  const p = await post('/plab/plab-vault/README.md', {}, OK_WRITE());
  assert.strictEqual(p.status, 405);
  assert.strictEqual(p.headers.allow, 'GET, HEAD');
  assert.strictEqual((await request('/plab/nope')).status, 404);
});

test('HEAD 无正文、带相同头；ETag 304', async () => {
  const head = await request('/plab/', { method: 'HEAD' });
  assert.strictEqual(head.status, 200);
  assert.strictEqual(head.body.length, 0);
  assert.ok(head.headers['content-security-policy']);
  const r1 = await request('/plab/plab-vault/README.md');
  const etag = r1.headers.etag;
  assert.ok(etag);
  const r2 = await request('/plab/plab-vault/README.md', { headers: { 'If-None-Match': etag } });
  assert.strictEqual(r2.status, 304);
  assert.strictEqual(r2.body.length, 0);
});

test('/plab/ 大于 1KB 时 gzip', async () => {
  const r = await request('/plab/', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.strictEqual(r.headers['content-encoding'], 'gzip');
  const zlib = require('zlib');
  const html = zlib.gunzipSync(r.body).toString('utf8');
  assert.match(html, /namespace: 'plab-/);
});

test('/api/plab/status：vault 解析、缓存状态、首页；首次访问自动生成 plab.json', async () => {
  fs.rmSync(path.join(WORK, 'plab'), { recursive: true, force: true });
  makeVault(path.join(WORK, 'plab-vault'), '默认库首页');
  I.getPlab().reset();
  const r = await request('/api/plab/status');
  assert.strictEqual(r.status, 200);
  const j = json(r);
  assert.strictEqual(j.ok, true);
  assert.ok(fs.existsSync(PLAB_JSON), '首次访问应创建 plab.json');
  const cfg = JSON.parse(fs.readFileSync(PLAB_JSON, 'utf8'));
  assert.strictEqual(cfg.vaultDir, path.join(WORK, 'plab-vault'), '默认 vault 目录 = <数据目录>/vcsop/plab-vault（绝对路径）');
  assert.strictEqual(j.vault.exists, true);
  assert.ok(j.vault.isDefault);
  assert.ok(j.vault.warnings.some(w => /开发期默认位置/.test(w)));
  assert.strictEqual(j.lastError, null);
  assert.strictEqual(j.home, 'plab');
  assert.strictEqual(I.plabConfig.read(WORK).siteName, 'Paulolab');
});

test('写接口：缺 x-vcsop-plab / 异源 一律 403；无 Origin 但带自定义头允许（非浏览器客户端）', async () => {
  assert.strictEqual((await post('/api/plab/rebuild', {})).status, 403);
  // 缺少 Origin（curl 等非浏览器客户端）但带自定义头：允许——浏览器跨站 POST 必带 Origin，表单无法加自定义头
  assert.strictEqual((await post('/api/plab/rebuild', {}, { Origin: null, 'x-vcsop-plab': '1' })).status, 200);
  assert.strictEqual((await post('/api/plab/rebuild', {}, { Origin: origin(), 'x-vcsop-plab': '1' })).status, 200);
  const bad = await post('/api/plab/config', { siteName: 'X' }, { Origin: 'http://evil.example', 'x-vcsop-plab': '1' });
  assert.strictEqual(bad.status, 403);
  const bad2 = await post('/api/plab/config', { siteName: 'X' }, { Origin: origin(), 'x-vcsop-plab': '0' });
  assert.strictEqual(bad2.status, 403);
  assert.strictEqual((await request('/api/plab/status', { method: 'POST' })).status, 405);
});

test('保存 vault 目录：写 plab.json、切换后重建、读取新 vault；清空 = 写回默认', async () => {
  const r = await post('/api/plab/config', { vaultDir: VAULT2 }, OK_WRITE());
  assert.strictEqual(r.status, 200);
  const j = json(r);
  assert.strictEqual(j.ok, true);
  assert.strictEqual(j.vaultChanged, true);
  assert.strictEqual(path.resolve(j.status.vault.dir), fs.realpathSync(VAULT2));
  assert.strictEqual(JSON.parse(fs.readFileSync(PLAB_JSON, 'utf8')).vaultDir, VAULT2);
  const rb = json(await post('/api/plab/rebuild', { reason: 'test' }, OK_WRITE()));
  assert.strictEqual(rb.ok, true);
  assert.ok(rb.meta.pages >= 8);
  assert.strictEqual((await request('/plab/plab-vault/README.md')).body.toString('utf8'), '# 第二库首页\n');
  const reset = json(await post('/api/plab/config', { vaultDir: '' }, OK_WRITE()));
  assert.strictEqual(reset.config.vaultDir, path.join(WORK, 'plab-vault'));
  // 恢复为夹具 vault，供后续用例使用
  await post('/api/plab/config', { vaultDir: VAULT }, OK_WRITE());
  await post('/api/plab/rebuild', {}, OK_WRITE());
});

test('站点名称与首页显示：/api/plab/config → plab.json / config.json；首页切回 vcsop', async () => {
  const r = json(await post('/api/plab/config', { siteName: 'Paulolab 测试' }, OK_WRITE()));
  assert.strictEqual(r.config.siteName, 'Paulolab 测试');
  assert.strictEqual(JSON.parse(fs.readFileSync(PLAB_JSON, 'utf8')).siteName, 'Paulolab 测试');
  assert.match((await request('/plab/')).body.toString('utf8'), /<title>Paulolab 测试/);
  const h = json(await post('/api/plab/config', { home: 'vcsop' }, OK_WRITE()));
  assert.strictEqual(h.homeChanged, true);
  assert.strictEqual(h.status.home, 'vcsop');
  assert.strictEqual(I.getHomeMode(), 'vcsop');
  const cfg = JSON.parse(fs.readFileSync(process.env.MD2MIND_CONFIG_FILE, 'utf8'));
  assert.strictEqual(cfg.home, 'vcsop');
  assert.strictEqual((await request('/')).status, 200, '首页为 vcsop 时 / 返回思维导图页');
  assert.strictEqual((await request('/plab/')).status, 200, '/plab/ 始终可用');
  await post('/api/plab/config', { siteName: 'Paulolab' }, OK_WRITE());
});

test('重启（options.home 优先于 config.json）', async () => {
  await stop();
  fs.writeFileSync(process.env.MD2MIND_CONFIG_FILE, JSON.stringify({ home: 'vcsop' }) + '\n');
  await start('plab');
  assert.strictEqual((await request('/')).status, 302);
  await stop();
  await start('vcsop');
  assert.strictEqual((await request('/')).status, 200);
  assert.strictEqual((await request('/plab/')).status, 200);
});

// ===== 二期（2026-12-26）：维护工具 =====
// 生成合集目录：规则与 qflab make_collection.py 逐字一致（tmp/plab-parity/phase2_compare.js 对真实 vault 78 个文件夹 0 差异）；
// 重复检查：规则与 audit_dir_pages.py 一致（同一对照脚本：2 个页面、15 行、0 差异）。
const BACKUPS = path.join(WORK, 'backups', 'plab'); // <数据目录>/vcsop/backups/plab
const { Collection, Audit, PlabController } = require('../hosts/plab/index.js');

function renderIndexCsp(frameAncestorSource) {
  const plabDir = path.join(BASE, 'plab-csp-mock');
  fs.mkdirSync(plabDir, { recursive: true });
  const templateFile = path.join(plabDir, 'index.html');
  fs.writeFileSync(templateFile, '<!doctype html><html></html>');
  const st = fs.statSync(templateFile);
  const siteName = 'CSP test';
  const builtAt = 'csp-test';
  const controller = new PlabController({
    getWorkDir: () => WORK,
    plabDir: () => plabDir,
    getFrameAncestorSource: () => frameAncestorSource,
  });
  controller.state = { config: { siteName }, meta: { builtAt } };
  controller.htmlCache = { key: st.mtimeMs + '|' + siteName + '|' + builtAt, html: '<!doctype html><html></html>' };
  controller.ensure = () => {};
  let headers = null;
  controller._index({ url: '/plab/', headers: {} }, {
    writeHead(status, value) { assert.strictEqual(status, 200); headers = value; },
    end() {},
  }, false);
  return headers['Content-Security-Policy'];
}

test('Plab CSP 响应头接受 VS Code 返回的复合来源列表（mock response）', () => {
  const csp = renderIndexCsp("'self' https://*.vscode-cdn.net vscode-file://vscode-app");
  assert.match(csp, /frame-ancestors 'self' https:\/\/\*\.vscode-cdn\.net vscode-file:\/\/vscode-app;/);
});

test('Plab CSP 响应头拒绝混有未批准来源的复合列表（mock response）', () => {
  const csp = renderIndexCsp("'self' https://*.vscode-cdn.net vscode-file://vscode-app.evil https://attacker.example");
  assert.match(csp, /frame-ancestors 'self';/);
  assert.doesNotMatch(csp, /vscode-cdn\.net|vscode-file|attacker\.example/);
});

test('二期 tree：只列文件夹、隐藏 . 与 _ 开头；越界 / 隐藏段 403', async () => {
  write('_私有/草稿.md', '# 草稿\n');
  write('01-课程/合集目录.md', '# 合集目录\n\n1. [第一讲](/01-课程/第一讲.md)\n2. [第二讲](/01-课程/第二讲.md)\n');
  write('04-新课/README.md', '# 新课讲义\n');
  write('04-新课/01-甲.md', '# 甲\n');
  write('04-新课/02-乙.md', '无标题\n');
  write('04-新课/04-新课.md', '# 同名讲义\n');
  write('04-新课/_草稿.md', '# 下划线文件\n');
  write('05-仅说明/README.md', '# 只有说明\n');
  const r = await request('/api/plab/tree');
  assert.strictEqual(r.status, 200);
  const j = json(r);
  assert.strictEqual(j.ok, true);
  const names = j.node.children.map(c => c.name);
  for (const n of ['01-课程', '02-空目录', '03-细节', '04-新课']) assert.ok(names.includes(n), '缺 ' + n + '：' + names);
  assert.ok(!names.includes('.obsidian') && !names.includes('_私有'));
  const course = j.node.children.find(c => c.name === '01-课程');
  assert.strictEqual(course.course, true);
  assert.strictEqual(course.count, 2, '合集目录.md 里的讲次数');
  assert.ok(Array.isArray(course.children) && course.children.length === 0, 'depth 内子文件夹数组');
  assert.strictEqual((await request('/api/plab/tree?path=' + encodeURIComponent('../'))).status, 403);
  assert.strictEqual((await request('/api/plab/tree?path=.obsidian')).status, 403);
  assert.strictEqual((await request('/api/plab/tree?path=_%E7%A7%81%E6%9C%89')).status, 403);
  assert.strictEqual((await request('/api/plab/tree?path=nope')).status, 404);
  assert.strictEqual((await post('/api/plab/tree', {})).status, 405);
});

test('二期 collection：dryRun 生成规则（标题行、所属讲义、NN- 排序、排除同名/README/合集目录），不写盘', async () => {
  const r = await api_post('/api/plab/collection', { folders: ['04-新课', '01-课程', '05-仅说明'], force: false, dryRun: true });
  assert.strictEqual(r.status, 200);
  const j = json(r);
  const by = Object.fromEntries(j.items.map(it => [it.rel, it]));
  assert.strictEqual(by['04-新课'].status, 'new');
  assert.strictEqual(by['04-新课'].content, '# 新课：讲次目录\n\n> 所属讲义：[新课讲义](/04-新课/README.md)\n\n1. [甲](/04-新课/01-甲.md)\n2. [乙](/04-新课/02-乙.md)\n');
  assert.strictEqual(by['01-课程'].status, 'skip', '已存在且未覆盖 → 已存在·跳过');
  assert.match(by['01-课程'].content, /^# 课程：讲次目录\n\n> 所属讲义：\[课程\]\(\/01-课程\/README\.md\)\n\n1\. \[第一讲\]\(\/01-课程\/第一讲\.md\)\n2\. \[第二讲\]\(\/01-课程\/第二讲\.md\)\n$/);
  assert.strictEqual(by['05-仅说明'].status, 'none', '没有可收录的 .md → 无讲义');
  assert.strictEqual(j.written, 0);
  assert.ok(!fs.existsSync(path.join(VAULT, '04-新课', '合集目录.md')), 'dryRun 不写文件');
});

test('二期 collection：写入新建；未覆盖时跳过已存在；覆盖时先备份再写；写后重建导航缓存', async () => {
  const before = fs.readFileSync(path.join(VAULT, '01-课程', '合集目录.md'), 'utf8');
  const w1 = json(await api_post('/api/plab/collection', { folders: ['04-新课', '01-课程'], force: false }));
  assert.strictEqual(w1.ok, true);
  assert.strictEqual(w1.written, 1);
  assert.strictEqual(w1.entries, 2);
  assert.strictEqual(w1.backupDir, null, '只有新建时不建备份目录');
  const f4 = fs.readFileSync(path.join(VAULT, '04-新课', '合集目录.md'), 'utf8');
  assert.match(f4, /^# 新课：讲次目录\n/);
  assert.ok(!f4.includes('\r'));
  assert.strictEqual(fs.readFileSync(path.join(VAULT, '01-课程', '合集目录.md'), 'utf8'), before, '未覆盖时不改原文件');
  const w2 = json(await api_post('/api/plab/collection', { folders: ['01-课程'], force: true }));
  assert.strictEqual(w2.written, 1);
  assert.strictEqual(w2.items[0].status, 'overwritten');
  assert.ok(w2.backupDir && w2.backupDir.startsWith(path.join(BACKUPS, 'collections')), '备份目录：' + w2.backupDir);
  const bak = path.join(w2.backupDir, '01-课程', '合集目录.md.bak');
  assert.strictEqual(fs.readFileSync(bak, 'utf8'), before, '覆盖前备份原文件');
  const ci = JSON.parse(fs.readFileSync(path.join(CACHE, 'course_index.json'), 'utf8'));
  assert.ok('04-新课' in ci, '写后重建导航缓存：' + Object.keys(ci).join(','));
  // 还原 01-课程/合集目录.md，避免影响其他用例
  fs.writeFileSync(path.join(VAULT, '01-课程', '合集目录.md'), before);
  await api_post('/api/plab/rebuild', {});
});

test('二期 collection：超过 50 个文件夹不写入；写接口 Origin / 头校验；方法 405', async () => {
  const dir = path.join(BASE, 'many-vault');
  const rels = [];
  for (let i = 0; i < 51; i++) {
    const rel = 'f' + i;
    write(rel + '/01-a.md', '# A' + i + '\n', dir);
    rels.push(rel);
  }
  const r = Collection.writeCollections(fs.realpathSync(dir), rels, { force: false, backupDir: path.join(BASE, 'many-backups') });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.written, 0);
  for (const rel of rels) assert.ok(!fs.existsSync(path.join(dir, rel, '合集目录.md')));
  assert.strictEqual((await post('/api/plab/collection', { folders: ['04-新课'] })).status, 403);
  assert.strictEqual((await post('/api/plab/collection', { folders: ['04-新课'] }, { Origin: 'http://evil.example', 'x-vcsop-plab': '1' })).status, 403);
  assert.strictEqual((await post('/api/plab/audit', { mode: 'report' })).status, 403);
  assert.strictEqual((await request('/api/plab/collection')).status, 405);
  assert.strictEqual((await request('/api/plab/audit')).status, 405);
  assert.strictEqual((await request('/api/plab/audit/../x')).status, 404);
  const bad = await api_post('/api/plab/audit', {}, OK_WRITE());
  assert.strictEqual(bad.status, 200, 'mode 缺省 = report');
});

test('二期 audit：报告（代码块/引用/外部链接不算）；删除重复行前整份备份；删后重新扫描为 0', async () => {
  const page = [
    '# 重复',
    '',
    '<!-- 目录列表',
    '路径 = ./',
    '-->',
    '',
    '- [说明](/03-细节/说明.md)',
    '- [页面](/03-细节/page.html)',
    '- [列表](list.md)',
    '- [外部](https://example.com)',
    '- [说明](/03-细节/说明.md) [外部](https://example.com)',
    '> - [说明](/03-细节/说明.md)',
    '',
    '```',
    '- [说明](/03-细节/说明.md)',
    '```',
    '',
  ].join('\n');
  write('03-细节/重复.md', page);
  const rep = json(await api_post('/api/plab/audit', { mode: 'report' }, OK_WRITE()));
  assert.strictEqual(rep.ok, true);
  const f = rep.files.find(x => x.file === '03-细节/重复.md');
  assert.ok(f, '应报告 重复.md：' + JSON.stringify(rep.files));
  // 与 Python 一致：生成的 html/pdf 条目写成 <a href>，LINK_RE 不识别 → 第 8 行（页面）不算重复
  assert.deepStrictEqual(f.items.map(i => i.line), [7, 9], '只算全部链接都在生成集合里的普通行');
  assert.deepStrictEqual(f.items[1].links, ['03-细节/list.md'], '相对链接按页面所在文件夹归一');
  const st = json(await api_post('/api/plab/audit', { mode: 'strip', items: [{ file: '03-细节/重复.md', lines: [1, 7, 8, 9] }, { file: 'nope.md', lines: [1] }] }, OK_WRITE()));
  assert.strictEqual(st.removed, 2, '第 1 行（标题）与第 8 行（<a> 条目）不是重复行 → 跳过');
  assert.deepStrictEqual(st.files[0].skipped, [1, 8]);
  assert.match(String(st.files[0].backup), /^plab\/audit\/\d{8}-\d{6}\//, st.files[0].backup);
  assert.strictEqual(fs.readFileSync(path.join(st.backupDir, '03-细节', '重复.md.bak'), 'utf8'), page, '整份备份原文件');
  const after = fs.readFileSync(path.join(VAULT, '03-细节', '重复.md'), 'utf8');
  const L = after.split('\n');
  assert.strictEqual(L.filter(x => x === '- [说明](/03-细节/说明.md)').length, 1, '普通行已删，只剩代码围栏里的那行：' + after);
  assert.ok(!L.includes('- [列表](list.md)'), after);
  assert.ok(after.includes('> - [说明]') && after.includes('https://example.com'), '引用行与外部链接行保留');
  assert.strictEqual(st.report.summary.lines, 0, '删完返回的重新扫描结果');
  assert.strictEqual(json(await api_post('/api/plab/audit', { mode: 'report' }, OK_WRITE())).summary.lines, 0);
});

function api_post(urlPath, obj, headers) {
  return post(urlPath, obj, headers || OK_WRITE());
}

// ───────── 2026-12-27 第 5 批 L-5：vault 默认目录三端一致（status.defaultDir / Obsidian 恢复默认 / VS Code 配置说明） ─────────
test('L-5 status.vault.defaultDir = <数据目录>/vcsop/plab-vault（开发期默认）；非默认时仍给出默认值', async () => {
  let j = json(await request('/api/plab/status'));
  assert.strictEqual(j.vault.defaultDir, path.join(WORK, 'plab-vault'));
  const sc = require('../hosts/plab/site-config.js');
  const r1 = sc.resolveVault(WORK, { vaultDir: '' });
  assert.strictEqual(r1.defaultDir, path.join(WORK, 'plab-vault'));
  assert.ok(r1.isDefault);
  const r2 = sc.resolveVault(WORK, { vaultDir: VAULT });
  assert.strictEqual(r2.defaultDir, path.join(WORK, 'plab-vault'), '自定义目录时 defaultDir 仍是默认值（“恢复默认”写回它）');
  assert.ok(!r2.isDefault);
});

test('原生设置：标题显示安装版本；Obsidian原版vault设置完整保留', () => {
  const obs = fs.readFileSync(path.join(__dirname, '..', 'hosts', 'obsidian', 'main.js'), 'utf8');
  assert.match(obs, /settingsTitle\(this\.plugin\.manifest\)/);
  const i = obs.indexOf("setName('vault 目录')");
  const j = obs.indexOf("setName('首页显示')");
  assert.ok(i > 0 && j > i);
  const card = obs.slice(i, j);
  assert.match(card, /addText/);
  assert.match(card, /setButtonText\('浏览…'\)/);
  assert.match(card, /setButtonText\('保存'\)/);
  assert.match(card, /setButtonText\('恢复默认'\)/);
  assert.match(card, /setPlabVaultDir\(''\)/);
  assert.match(card, /setPlabVaultDir\(picked\)/);
  assert.ok(card.indexOf("setButtonText('恢复默认')") > card.indexOf("setButtonText('保存')"));
  assert.ok(!/plabVaultDir: String\(this\.settings\.plabVaultDir/.test(obs), 'Obsidian保留原启动方式，不引入宿主选择覆盖');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const old = pkg.contributes.configuration.properties['md2mind.plabVaultDir'];
  assert.equal(old.deprecationMessage, undefined);
  assert.match(old.description, /原样使用.*不追加任何目录/);
  const ext = fs.readFileSync(path.join(__dirname, '..', 'hosts', 'extension.js'), 'utf8');
  assert.ok(!/applyPlabVaultDir/.test(ext), '启动不得恢复旧宿主覆盖');
  assert.match(ext, /btnSelectPlabVault/);
  assert.match(ext, /case 'selectPlabVaultDir'/);
  const st = fs.readFileSync(path.join(__dirname, '..', 'src', 'pages', 'main', 'settings.js'), 'utf8');
  assert.match(st, /当前 vault：/);
  assert.ok(!/配置文件（唯一真实值）/.test(st), '实际目录区域不展示JSON配置文件');
});

test('plab 绝对目录原样生效；Windows/macOS 跨系统路径不拼接，不误判默认目录', () => {
  const SC = require('../hosts/plab/site-config.js');
  const resolved = SC.resolveVault(WORK, { vaultDir: VAULT, siteName: 'Paulolab' });
  assert.equal(resolved.dir, path.resolve(VAULT));
  assert.equal(resolved.configured, VAULT);
  assert.equal(resolved.pathError, '');
  assert.equal(SC.expandPath(VAULT, WORK), path.resolve(VAULT));
  assert.equal(SC.expandPath('课程/vault', WORK), path.resolve(path.dirname(WORK), '课程/vault'), '相对路径只解析一次，不再拼接 plab-vault');
  const win = 'D:\\github-code\\vcsop\\VibeCodingSOP\\vcsop\\plab-vault';
  assert.match(SC.vaultDirFormatError(win, 'darwin'), /Windows 绝对路径/);
  assert.equal(SC.vaultDirFormatError('/Users/ed/vault', 'win32').includes('POSIX 绝对路径'), true);
  assert.equal(SC.expandPath(win, WORK), win, '跨系统路径不能被拼到数据根后；保留原值供诊断');
  const bad = SC.resolveVault(WORK, { vaultDir: win + '\0bad', siteName: 'Paulolab' });
  assert.equal(bad.dir, win + '\0bad', '非法路径保留原值用于诊断，不能拼到数据根后');
  assert.equal(bad.exists, false);
  assert.match(bad.pathError, /非法字符/);
  assert.ok(!SC.vaultDirFormatError(path.resolve(VAULT)));
});

test('plab 无效路径保存 409，plab.json 字节保持不变；网页端不追加目录名', async () => {
  const SC = require('../hosts/plab/site-config.js');
  const before = fs.readFileSync(PLAB_JSON, 'utf8');
  const foreign = path.posix.join('/Users', 'ed', 'another-machine', 'vault') + '\0bad';
  assert.throws(() => SC.saveConfig(WORK, { vaultDir: foreign }), err => err.code === 'EINVALID_PLAB_VAULT' && err.statusCode === 409);
  assert.equal(fs.readFileSync(PLAB_JSON, 'utf8'), before, '无效值不得覆盖现有配置');
  const r = await api_post('/api/plab/config', { vaultDir: foreign });
  assert.equal(r.status, 409);
  assert.equal(json(r).error, 'EINVALID_PLAB_VAULT');
  assert.match(json(r).message, /非法字符/);
  assert.equal(fs.readFileSync(PLAB_JSON, 'utf8'), before);
  const saved = json(await api_post('/api/plab/config', { vaultDir: VAULT }));
  assert.equal(saved.status.vault.dir, path.resolve(VAULT));
  const ext = fs.readFileSync(path.join(__dirname, '..', 'hosts', 'extension.js'), 'utf8');
  assert.match(ext, /api\.validate\(picked\)/, '原生选择目录在保存前校验');
  const web = fs.readFileSync(path.join(__dirname, '..', 'src', 'pages', 'main', 'settings.js'), 'utf8');
  assert.match(web, /当前 vault：/);
  assert.match(web, /v\.pathError/);
});

test('plab macOS 绝对目录原样使用，跨系统路径绝不追加 vcsop/plab-vault', () => {
  const SC = require('../hosts/plab/site-config.js');
  const macRoot = '/Users/ed/Documents/edwin/Paucode/tst/vcsop';
  const selected = macRoot + '/vcsop/plab-vault'; // 用户实际选择的目录（其中本来就有 vcsop/plab-vault）
  const r = SC.resolveVaultPath(selected, macRoot, 'darwin', path.posix);
  assert.equal(r.dir, selected);
  assert.equal(r.configured, selected);
  assert.equal(r.pathError, '');
  assert.ok(!r.dir.endsWith('/vcsop/plab-vault/vcsop/plab-vault'));
  const repeated = SC.resolveVaultPath(selected + '/vcsop/plab-vault', macRoot, 'darwin', path.posix);
  assert.equal(repeated.dir, selected + '/vcsop/plab-vault', '不猜测并裁剪已有重复，也不继续追加');
  assert.match(SC.resolveVaultPath(VAULT, macRoot, 'darwin', path.posix).pathError, /Windows 绝对路径/);
});

test('原生最后选择原样保存且优先；清除旧Workspace覆盖；显式启动目录覆盖旧配置且不追加', async () => {
  const vm = require('node:vm');
  const pkgPath = path.join(__dirname, '..', 'package.json');
  const extPath = path.join(__dirname, '..', 'hosts', 'extension.js');
  const pkgSource = fs.readFileSync(pkgPath, 'utf8');
  const source = fs.readFileSync(extPath, 'utf8');
  const extensionRequire = createRequire(extPath);
  const nativeRoot = path.join(BASE, 'native-extension-data');
  const nativeWork = path.join(nativeRoot, 'vcsop');
  const nativeVault = path.join(BASE, 'native-picked-vault');
  const explicitVault = path.join(BASE, 'explicit-picked-vault');
  const nativeConfig = path.join(nativeWork, 'plab', 'plab.json');
  fs.mkdirSync(nativeVault, { recursive: true });
  fs.mkdirSync(explicitVault, { recursive: true });
  fs.mkdirSync(path.dirname(nativeConfig), { recursive: true });
  const previous = { vaultDir: path.join(BASE, 'stale-vault'), siteName: 'Paulolab' };
  fs.writeFileSync(nativeConfig, JSON.stringify(previous, null, 2) + '\n');
  const before = fs.readFileSync(nativeConfig, 'utf8');
  const info = [];
  const cleared = [];
  let savedAtFirstUpdate = null;
  const cfg = {
    get: (key, fallback) => key === 'plabVaultDir' ? path.join(BASE, 'stale-vault') : key === 'home' ? 'vcsop' : fallback,
    inspect: () => ({ globalValue: '', workspaceValue: 'D:\\wrong-machine\\vcsop\\plab-vault', workspaceFolderValue: 'D:\\wrong-machine\\vcsop\\plab-vault' }),
    update: async (key, value, target) => {
      cleared.push({ key, value, target });
      if (savedAtFirstUpdate == null) savedAtFirstUpdate = context.globalState.values['md2mind.plabVaultDir'];
      if (target !== 1) throw new Error('未提供资源，因此无法写入"文件夹设置"。');
    },
  };
  const vscode = {
    ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
    workspace: { workspaceFolders: [{ uri: { fsPath: nativeRoot } }], getConfiguration: () => cfg },
    window: { showInformationMessage: msg => info.push(msg) },
    Uri: { file: value => ({ fsPath: value }) },
    env: {},
  };
  const sandbox = {
    require: name => name === 'vscode' ? vscode : extensionRequire(name),
    module: { exports: {} }, console, process, path, fs, os,
  };
  vm.runInNewContext(source + '\nmodule.exports = { getWorkDir, getPlabSettings, selectPlabVaultDir, showRuntimeInfo, __setCurrentPanel: panel => { currentPanel = panel; } };\n', sandbox, { filename: extPath });
  const native = sandbox.module.exports;
  const context = {
    extensionPath: path.join(__dirname, '..', 'hosts'), // 源码根 server.js 在 hosts/；安装包在扩展根
    extension: { packageJSON: JSON.parse(pkgSource) },
    globalState: {
      values: { 'md2mind.plabVaultDir': path.join(BASE, 'stale-vault') },
      get(key) { return this.values[key] || ''; },
      async update(key, value) { this.values[key] = value; },
    },
  };
  assert.equal(native.getWorkDir(context), nativeWork);
  assert.equal(fs.readFileSync(nativeConfig, 'utf8'), before, '只加载扩展与取得运行信息不得写配置或启动覆盖');
  vscode.window.showOpenDialog = async () => [{ fsPath: nativeVault }];
  await assert.doesNotReject(native.selectPlabVaultDir(context), '无工作区导致的旧值清理错误不能使选择失败');
  assert.equal(JSON.parse(fs.readFileSync(nativeConfig, 'utf8')).vaultDir, nativeVault, '选择器结果必须原样保存');
  assert.equal(cleared.length, 3, '先保存Global选择，再尽力清理两个旧Workspace作用域');
  assert.deepEqual(cleared.map(it => [it.key, it.value, it.target]), [
    ['plabVaultDir', nativeVault, 1], ['plabVaultDir', undefined, 3], ['plabVaultDir', undefined, 2],
  ]);
  assert.equal(savedAtFirstUpdate, nativeVault, 'Global写入之前最后选择已经落盘，不能被无工作区报错打断');
  assert.equal(context.globalState.values['md2mind.plabVaultDir'], nativeVault);
  assert.equal(native.getPlabSettings(context).plabVaultDir, nativeVault, '下一次启动优先读取刚保存的实际选择，不再读取旧重复目录');
  assert.match(info.at(-1), /已选择 vault：/);
  assert.ok(info.at(-1).includes(nativeVault));
  native.showRuntimeInfo(context);
  assert.match(info.at(-1), new RegExp('安装版本：' + JSON.parse(pkgSource).version.replace(/\./g, '\\.')));
  assert.match(info.at(-1), /plab vault（所选文件夹）：/);
  assert.ok(!/plab\.json/.test(info.at(-1)), '运行信息无需展示配置路径');
  native.__setCurrentPanel({ webview: { cspSource: 'https://123.vscode-webview.vscode-cdn.net' } });
  native.showRuntimeInfo(context);
  assert.ok(info.at(-1).includes('VS Code Webview CSP 来源：https://123.vscode-webview.vscode-cdn.net'), info.at(-1));
  native.__setCurrentPanel(null);
  fs.writeFileSync(nativeConfig, before);
  assert.throws(() => serverMod.startServer(0, nativeWork, { plabVaultDir: path.join(BASE, 'missing-vault'), seed: false }), /目录不存在/);
  assert.equal(fs.readFileSync(nativeConfig, 'utf8'), before, '无效原生选择不能覆盖旧配置');
  await stop();
  const configBeforeExplicit = JSON.parse(fs.readFileSync(nativeConfig, 'utf8'));
  serverMod._internal.plabConfig.save({ vaultDir: path.join(BASE, 'stale-vault') }, nativeWork);
  await start('plab', { plabVaultDir: explicitVault }, nativeWork);
  assert.equal(serverMod._internal.plabConfig.read(nativeWork).vaultDir, explicitVault, '启动时显式选择覆盖旧值，不追加子目录');
  fs.writeFileSync(nativeConfig, JSON.stringify(configBeforeExplicit, null, 2) + '\n');
  const { createVscodeBuildId, syncVscodePackage, manifestMatchesVersion } = require('../scripts/host-version.js');
  const pkg = JSON.parse(pkgSource);
  const buildId = 'B20261229T064200123Z';
  const clone = syncVscodePackage(pkg, buildId);
  const installedVersion = clone.contributes.configuration.properties['md2mind.installedVersion'];
  assert.equal(createVscodeBuildId(new Date('2026-12-29T06:42:00.123Z')), buildId, '构建标识由 UTC 时间戳生成');
  assert.equal(clone.contributes.configuration.title, 'VibeCodingSOP ' + pkg.version + ' [' + buildId + ']');
  assert.equal(installedVersion.default, pkg.version);
  assert.deepEqual(installedVersion.enum, [pkg.version], '原生设置只能选择实际同步的安装版本');
  assert.match(installedVersion.description, new RegExp('安装版本：' + pkg.version + '；构建标识：' + buildId));
  assert.ok(installedVersion.markdownDescription.includes('构建标识：**' + buildId + '**'));
  assert.equal(fs.readFileSync(pkgPath, 'utf8'), pkgSource, '打包同步不得改写源清单');
  assert.equal(manifestMatchesVersion(clone, pkg.version), true);
  assert.equal(manifestMatchesVersion({ version: 'old' }, pkg.version), false);
  const menu = pkg.contributes.menus.commandPalette;
  assert.ok(menu.some(it => it.command === 'md2mind.selectPlabVaultDir' && it.when === 'true'));
  assert.ok(menu.some(it => it.command === 'md2mind.showRuntimeInfo' && it.when === 'true'));
});
