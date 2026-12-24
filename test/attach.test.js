// 2026-12-24 节点挂载（links）：parser 往返/校验 + 服务端 /api/links/check、/api/dialog/open-file 防护
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const TMPROOT = path.join(__dirname, '..', 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const WORK = fs.mkdtempSync(path.join(TMPROOT, 'attach-'));
process.env.MD2MIND_WORK_DIR = WORK;
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(WORK, 'config.json');

const Parser = require('../js/parser.js');
const serverMod = require('../hosts/server.js');
const TODO = path.join(WORK, 'todos');
const F = '```';
const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';

function doc(node) { return '# ' + node.title + '\n' + F + 'vcsop\n' + JSON.stringify(node, null, 2) + '\n' + F + '\n'; }
function baseNode(id, title) {
  return { schema: 2, id, title, meta: { type: 'R', priority: '2️⃣', status: 'N', module: '', estDays: '0', mainline: '🟢', created: '2026-12-24' }, journal: [] , body: '' };
}

test('links：三类挂载解析、序列化顺序（journal 与 body 之间）、往返逐字节一致', () => {
  const n = baseNode(ID1, 'A');
  n.links = [
    { id: ID2, type: 'map', base: 'workdir', path: 'todos/B.md', title: 'B' },
    { id: '33333333-3333-4333-8333-333333333333', type: 'file', base: 'absolute', path: 'D:/资料/x.xlsx' },
    { id: '44444444-4444-4444-8444-444444444444', type: 'url', url: 'https://a.com/x' }
  ];
  delete n.body; n.body = '';
  const src = doc(n);
  const r = Parser.parseDocument(src);
  assert.deepStrictEqual(r.warnings, []);
  assert.strictEqual(r.root.links.length, 3);
  assert.strictEqual(r.root.links[1].path, 'D:/资料/x.xlsx');
  const out = Parser.serializeDocument(r.root);
  assert.strictEqual(out, src, '带 links 的文件往返逐字节一致');
  const keys = Object.keys(JSON.parse(out.split(F + 'vcsop\n')[1].split('\n' + F)[0]));
  assert.deepStrictEqual(keys, ['schema', 'id', 'title', 'meta', 'journal', 'links', 'body']);
});

test('links：为空不输出；无 links 旧文件往返不变', () => {
  const src = doc(baseNode(ID1, 'A'));
  const out = Parser.serializeDocument(Parser.parseDocument(src).root);
  assert.strictEqual(out, src);
  assert.ok(!out.includes('"links"'));
});

test('links：严格模式（打开文件）非法条目使节点报错；宽容模式警告忽略；保存严格报错', () => {
  const n = baseNode(ID1, 'A');
  n.links = [{ type: 'map', path: 'library/x.md' }, { type: 'url', url: 'ftp://x' }, { type: 'file', base: 'workdir', path: '../x' }, { type: 'file', base: 'absolute', path: '/tmp/ok.txt' }];
  delete n.body; n.body = '';
  const r = Parser.parseDocument(doc(n));
  assert.ok(r.root.parseError && /挂载导图|links/.test(r.root.parseError.join('')));
  const lenient = Parser.normalizeNodeV2(n);
  assert.strictEqual(lenient.node.links.length, 1);
  assert.ok(lenient.warnings.some(w => /导图挂载/.test(w)));
  assert.ok(lenient.warnings.some(w => /超链接/.test(w)));
  assert.throws(() => Parser.serializeDocument(Object.assign(lenient.node, { links: [{ type: 'map', path: 'library/x.md' }] })), /挂载导图必须是 todos/);
  assert.throws(() => Parser.setNodeLinks(r.root, [{ type: 'url', url: 'example.com' }]), /http/);
});

test('links：重复条目合并、上限 50 条', () => {
  const list = [{ type: 'url', url: 'https://a.com' }, { type: 'url', url: 'HTTPS://A.com' }];
  const r = Parser.normalizeNodeV2(Object.assign(baseNode(ID1, 'A'), { links: list }));
  assert.strictEqual(r.node.links.length, 1);
  const many = [];
  for (let i = 0; i < 51; i++) many.push({ type: 'file', base: 'absolute', path: '/data/f' + i + '.txt' });
  const v = Parser.validateNodeV2(Object.assign(Parser.normalizeNodeV2(baseNode(ID1, 'A')).node, { links: many }));
  assert.strictEqual(v.ok, false);
  assert.ok(v.errors.some(e => /50/.test(e)));
});

test('links：addJournal 等派生 meta 不丢 links；fileNode 保留 links', () => {
  const r = Parser.normalizeNodeV2(Object.assign(baseNode(ID1, 'A'), { links: [{ type: 'map', path: 'todos/B.md' }] }));
  Parser.addJournal(r.node, 'historylog/x.md');
  const out = JSON.parse(Parser.serializeNodeV2(r.node));
  assert.ok(out.links && out.links.length === 1);
  assert.ok(out.meta);
});

let base;
before(async () => {
  fs.mkdirSync(TODO, { recursive: true });
  fs.mkdirSync(path.join(WORK, 'refs'), { recursive: true });
  fs.writeFileSync(path.join(TODO, 'B.md'), doc(baseNode(ID2, '调研记录')));
  fs.writeFileSync(path.join(WORK, 'refs', 'spec.pdf'), 'x');
  fs.writeFileSync(path.join(WORK, 'secret.txt'), 'x');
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
  try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (_) {}
});

test('/api/links/check：ok/missing/type-mismatch/invalid/external/穿越', async () => {
  const abs = path.join(WORK, 'refs', 'spec.pdf').replace(/\\/g, '/');
  const r = await fetch(base + '/api/links/check', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ links: [
      { type: 'map', path: 'todos/B.md' },
      { type: 'map', path: 'todos/Nope.md' },
      { type: 'file', base: 'workdir', path: 'refs/spec.pdf' },
      { type: 'file', base: 'workdir', path: '../secret.txt' },
      { type: 'file', base: 'absolute', path: abs },
      { type: 'url', url: 'https://a.com' }
    ] }) });
  assert.strictEqual(r.status, 200);
  const j = await r.json();
  const s = j.results.map(x => x.state);
  assert.deepStrictEqual(s, ['ok', 'missing', 'ok', 'invalid', 'ok', 'ok']);
  assert.strictEqual(j.results[0].title, '调研记录');
  assert.strictEqual(j.results[4].external, true);
  assert.ok(!('content' in j.results[2]), '只 stat 不返回内容');
});

test('/api/dialog/open-file：缺少本页来源标记时拒绝', async () => {
  const r = await fetch(base + '/api/dialog/open-file', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
  assert.strictEqual(r.status, 403);
  const r2 = await fetch(base + '/api/dialog/open-file', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example', 'X-Vcsop-Dialog': '1' } });
  assert.strictEqual(r2.status, 403);
});

// ---------- 2026-12-24 D5=C：挂载进入 Deck 结构快照 ----------
const D = require('../js/deck-framework.js');
const U = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const meta0 = () => ({ type: 'R', priority: '2️⃣', status: 'N', module: '', estDays: '0', mainline: '🟢', created: '2026-12-24' });
const PRIMARY = { promptTemplateID: 'p-15', promptTemplateTitle: '内容框架→完整底稿', promptTemplateDeckRole: 'llmInstruction', promptTemplateContent: { file: './library/llm-instructions/内容框架.md' } };
function linkTree() {
  const child = { schema: 2, id: U(2), title: '章一', meta: meta0(), journal: [], links: [{ id: U(21), type: 'url', url: 'https://inner.example.com' }], body: '被挂导图章一正文', children: [] };
  const root = { schema: 2, id: U(1), title: '项目', meta: meta0(), journal: [], body: '根正文', children: [child] };
  root.links = [
    { id: U(11), type: 'map', base: 'workdir', path: 'todos/b.md' },
    { id: U(12), type: 'file', base: 'absolute', path: 'D:/资料/旧数据.xlsx' },
    { id: U(13), type: 'url', url: 'https://example.com/doc', title: '外部文档' },
    { id: U(14), type: 'map', base: 'workdir', path: 'todos/missing.md' },
    { id: U(15), type: 'map', base: 'workdir', path: 'todos/bad.md' },
    { id: U(16), type: 'map', base: 'workdir', path: 'todos/a.md' }
  ];
  const k = (l) => l.type + ':' + (l.base || 'workdir') + ':' + l.path;
  root._linkDocs = { [k(root.links[0])]: { root: child }, [k(root.links[4])]: { error: '坏 JSON' } };
  root._linkState = { [k(root.links[3])]: { state: 'missing' }, [k(root.links[5])]: { state: 'cycle' } };
  root._linkSource = 'todos/a.md';
  return root;
}
test('Deck：结构快照包含被挂导图全文、参考文件路径、超链接，并产生 LINK_* 诊断（不阻断）', () => {
  const snap = D.collectTreeSnapshot(linkTree(), [U(1), U(2)], {});
  const links = snap.nodes[0].links;
  assert.strictEqual(links.length, 6);
  const map = links[0];
  assert.strictEqual(map.kind, 'mindmap');
  assert.strictEqual(map.state, 'ok');
  assert.strictEqual(map.nodes.length, 1);
  assert.strictEqual(map.nodes[0].linked, true);
  assert.strictEqual(map.nodes[0].body, '被挂导图章一正文');
  assert.strictEqual(map.nodes[0].links[0].kind, 'url');
  assert.deepStrictEqual({ kind: links[1].kind, base: links[1].base, path: links[1].path }, { kind: 'file', base: 'absolute', path: 'D:/资料/旧数据.xlsx' });
  assert.strictEqual(links[2].url, 'https://example.com/doc');
  assert.strictEqual(links[3].state, 'missing');
  assert.strictEqual(links[4].state, 'parse-error');
  assert.strictEqual(links[5].state, 'cycle');
  const linkDiag = snap.diagnostics.filter(d => /^LINK_/.test(d.code));
  assert.deepStrictEqual(linkDiag.map(d => d.code).sort(), ['LINK_CYCLE', 'LINK_MISSING', 'LINK_PARSE_ERROR']);
  assert.strictEqual(D.hasBlocking(linkDiag), false);
});
test('Deck：内容框架 md/json 输出“挂载资料”，交付重渲染幂等；未预载时报 LINK_MISSING', () => {
  const out = D.buildContentFramework({
    tree: linkTree(), selectedIds: [U(1), U(2)], primary: { ref: PRIMARY, content: '按框架生成。' },
    workspace: { files: [] }, fileName: '项目', at: Date.UTC(2026, 11, 24, 6, 0, 0), random: 't'
  });
  const n = out.json.structure.nodes.find(x => x.id === U(1));
  assert.ok(n && n.links && n.links.length === 6);
  assert.match(out.md, /挂载资料（6）：/);
  assert.match(out.md, /- 导图：todos\/b\.md（章一） — 正常；1 个节点/);
  assert.match(out.md, /- 参考文件（仅链接，未读取内容）：\[本机外部\] D:\/资料\/旧数据\.xlsx/);
  assert.match(out.md, /- 超链接：https:\/\/example\.com\/doc/);
  assert.match(out.md, /## 挂载资料（被挂导图全文，只读/);
  assert.match(out.md, /被挂导图章一正文/);
  assert.strictEqual(D.renderContentFrameworkMd(JSON.parse(JSON.stringify(out.json))), out.md);
  const plain = linkTree(); delete plain._linkDocs; delete plain._linkState;
  const snap = D.collectTreeSnapshot(plain, [U(1), U(2)], {});
  assert.ok(snap.diagnostics.some(d => d.code === 'LINK_MISSING' && /未读取/.test(d.message)));
});

// ---------- 2026-12-24 23:xx 第二轮修复（遮挡/按钮/对话框/输入框/连线/投影） ----------
test('/api/dialog/browse：列目录（文件夹在前）、返回上级与快捷位置；不存在返回 404', async () => {
  const dir = path.join(WORK, 'refs', 'browse-test');
  fs.mkdirSync(path.join(dir, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'a.txt'), 'hello');
  const r = await fetch(base + '/api/dialog/browse?path=' + encodeURIComponent(dir));
  assert.strictEqual(r.status, 200);
  const j = await r.json();
  assert.strictEqual(j.path, dir.replace(/\\/g, '/'));
  assert.deepStrictEqual(j.entries.map(x => x.name), ['sub', 'a.txt']);
  assert.strictEqual(j.entries[0].dir, true);
  assert.strictEqual(j.entries[1].dir, false);
  assert.strictEqual(j.entries[1].size, 5);
  assert.ok(j.parent && j.entries.every(x => path.isAbsolute(x.path)));
  assert.ok(j.roots.some(x => x.label === '工作目录'));
  assert.ok(!('content' in j.entries[1]), '只列目录，不返回文件内容');
  const r2 = await fetch(base + '/api/dialog/browse?path=' + encodeURIComponent(path.join(WORK, 'no-such-dir')));
  assert.strictEqual(r2.status, 404);
  const r3 = await fetch(base + '/api/dialog/browse?path=' + encodeURIComponent(path.join(dir, 'a.txt')));
  assert.strictEqual((await r3.json()).path, dir.replace(/\\/g, '/'), '传入文件时显示其所在目录');
});

test('第二轮修复：系统对话框 BOM、兜底浏览器、入口按钮类名、遮挡与输入、实线、投影复用节点样式', () => {
  const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const sv = R('hosts/server.js');
  assert.match(sv, /fs\.writeFileSync\(ps1, '\\uFEFF' \+ \[/, 'Windows PowerShell 5.1 需要 UTF-8 BOM');
  assert.match(sv, /'\$ErrorActionPreference = "Stop"'/);
  assert.match(sv, /spec\.err/);
  assert.match(sv, /\/api\/dialog\/browse/);
  const links = R('src/pages/main/links.js');
  assert.match(links, /var ICON_SIZE = 33, ICON_GAP_X = 24, ROW_GAP = 12/);
  assert.match(links, /function renderProjNode\(/);
  assert.match(links, /function createProjNodeEl\(/);
  assert.match(links, /'mindmap-node link-proj-node'/);
  assert.match(links, /assignPositions\(root, rootLeft, cy \+ p\.rdy, widths\)/);
  assert.match(links, /attachDialogFallback\(/);
  assert.match(links, /fileBrowserOverlay/);
  assert.doesNotMatch(links, /renderProjNode\(layer, l, c\)/, '旧调用已改为带节点的统一渲染');
  const html = R('index.html');
  assert.match(html, /class="icon-btn expand-node-btn attach-entry-btn" id="attachBtn"/);
  assert.doesNotMatch(html, /expand-node-btn attach-btn/);
  assert.match(html, /id="fileBrowserOverlay"/);
  assert.match(R('src/pages/main/selection.js'), /e\.target\.closest\('\.attach-overlay'\)/);
  assert.match(R('src/pages/main/selection.js'), /e\.target\.closest\('\.link-layer'\)/);
  assert.match(R('src/pages/main/shortcuts.js'), /'fileBrowserOverlay'/);
  const css = R('styles/main.css');
  assert.match(css, /\.attach-overlay \{[^}]*bottom: 34px/);
  assert.match(css, /\.expand-node-btn\.attach-entry-btn/);
  assert.doesNotMatch(css, /stroke-dasharray/, '挂载连线为实线');
  assert.match(css, /white-space: pre-wrap; word-break: break-all/);
});

// ---------- 2026-12-25 第三轮修复（远程对话框/重复响应/投影连线/只读下拉/自动刷新） ----------
test('第三轮修复：远程跳过系统对话框、done 只执行一次、投影连线清理与只读下拉复用、焦点复查', () => {
  const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const sv = R('hosts/server.js').replace(/\r\n/g, '\n');
  assert.match(sv, /clientIp === '::ffff:127\.0\.0\.1'/);
  assert.match(sv, /remote: true, error: '远程访问/);
  assert.match(sv, /let settled = false;/);
  assert.match(sv, /const done = \(obj\) => \{\n\s+if \(settled\) return;/);
  assert.match(sv, /child\.on\('close', code => \{\n\s+if \(settled\) return;/);
  assert.match(sv, /attach\] dialog\.remote/);
  const links = R('src/pages/main/links.js');
  assert.match(links, /path\.link-path, path\.link-proj-path/);
  assert.match(links, /oldPaths\[op\]\.remove\(\)/);
  assert.match(links, /import \{ assignPositions, computeSubtreeH, createDropdown, createEmojiDropdown,/);
  assert.match(links, /createDropdown\(node, 'status', S\.STATUS_MAP, node\.status\)/);
  assert.match(links, /createEmojiDropdown\(node, 'mainline'/);
  assert.match(links, /querySelector\('\.node-dropdown-arrow'\); if \(arrow\) arrow\.remove\(\)/);
  assert.doesNotMatch(links, /projTrigger\(/, '旧合并触发器已移除');
  assert.match(links, /function revalidateOpenMaps\(/);
  assert.match(links, /addEventListener\('focus'/);
  assert.match(links, /attach\.reload\.map/);
  assert.match(links, /attachDialogFallback\(res\.json\.error, !!res\.json\.remote\)/);
});

// ---------- 2026-12-25 第四轮（拖动/避让/缓存重置/滚轮/远程提示） ----------
test('第四轮：挂载拖动与连线更新、子树避让、打开文件重置缓存、列表滚轮、浏览接口 remote 标记', async () => {
  const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const links = R('src/pages/main/links.js').replace(/\r\n/g, '\n');
  assert.match(links, /function subtreeRight\(/);
  assert.match(links, /var baseLeft = Math.max\(right, subtreeRight\(node\)\) \+ ICON_GAP_X;/);
  assert.match(links, /function bindLayerDrag\(/);
  assert.match(links, /attach\.drag/);
  assert.match(links, /function resetLinkDocs\(/);
  assert.match(links, /resetLinkDocs\(\);\n\s+if \(typeof S\.linkLayerRender/);
  assert.match(links, /shiftProjY\(root, ln\.maxY \+ 16 - b\.minY\)/);
  assert.match(links, /fbRemoteHint/);
  assert.match(R('src/pages/main/files.js'), /closest\('\.attach-overlay, \.file-browser-overlay'\)/);
  assert.match(R('index.html'), /id="fbRemoteHint"/);
  assert.match(R('styles/main.css'), /transition: none; \}/);
  const dir = path.join(WORK, 'refs');
  const j = await (await fetch(base + '/api/dialog/browse?path=' + encodeURIComponent(dir))).json();
  assert.strictEqual(j.remote, false, '本机访问不标记 remote');
});

// ---------- 前端接线（三端同一套 src/，防止后续重构漏接） ----------
test('前端接线：links.js 加载、renderConnections 调挂载层、打开文件事件、暂存合并 links、Optimization 预载', () => {
  const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  assert.match(R('src/pages/main/index.js'), /import '\.\/links\.js';/);
  assert.match(R('src/pages/main/layout.js'), /S\.linkLayerRender/);
  assert.match(R('src/pages/main/files.js'), /vcsop:file-opened/);
  assert.match(R('src/pages/main/files.js'), /attach-map/);
  assert.match(R('src/pages/main/modals.js'), /VCSOPParser\.setNodeLinks\(node, normalized\.links\)/);
  assert.match(R('src/pages/main/prompt.js'), /links: Array\.isArray\(node\.links\)/);
  assert.match(R('src/pages/main/prompt.js'), /preloadLinkDocs/);
  assert.match(R('src/pages/main/panel.js'), /S\.linkPanelRefresh/);
  const html = R('index.html');
  for (const id of ['attachBtn', 'attachOverlay', 'attachSaveBtn', 'attachOpenMapBtn', 'attachOpenFileBtn', 'attachUrlInput', 'biLinks', 'linkBreadcrumb', 'filePickerCloseBtn']) assert.match(html, new RegExp('id="' + id + '"'));
  for (const icon of ['icon-attach.png', 'icon-referencefile.png', 'icon-hyperlink.png', 'icon-mindmap-open.png', 'icon-mindmap-close.png']) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'assets', icon)), icon);
  }
});
