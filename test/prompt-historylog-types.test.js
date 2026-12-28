// 2026-12-28 第 13 批（方案文档第 3.6 节：Prompt HistoryLog 扩展）测试。
// 覆盖：/api/prompt/historylog 列表的 source（builder / prompt / deck / a / llm）识别与筛选；
//   trial/、voice2md/、旧 voice2md-report-*.md 不进 HistoryLog；子目录单文件 GET（a/、llm/）与越界 403；
//   /api/deckscript/output kind=a → historylog/a/ 后出现在列表（source=a）；
//   前端静态装配（#sourceMode、来源徽标、交付按钮只对根目录 Deck 归档、?v=2026122801）；vm 执行 render.js。
// 全部本地，不访问公网。
'use strict';
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const BASE = fs.mkdtempSync(path.join(TMPROOT, 'phl-test-'));
const WORK = path.join(BASE, 'vcsop');
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(BASE, 'config.json');
process.env.MD2MIND_WORK_DIR = WORK;
const HIST = path.join(WORK, 'historylog');
let server = null, port = 0;
const origin = () => 'http://127.0.0.1:' + port;
const getJson = async p => { const r = await fetch(origin() + p); return { status: r.status, json: await r.json().catch(() => ({})) }; };
const list = qs => getJson('/api/prompt/historylog?limit=500&' + (qs || ''));
const post = (p, obj) => fetch(origin() + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin(), 'x-vcsop-api': '1' }, body: JSON.stringify(obj || {}) }).then(async r => ({ status: r.status, text: await r.text() }));
function w(rel, text) { const p = path.join(HIST, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return rel.split('/').pop(); }

const A_MD = '演示-全量内容-20261228-101010.md';
const LLM_MD = '20261228-101010-Mock-llm-ab12cd34.md';

before(async () => {
  w('总研究-20261223122707-Builder.md', '# Builder\n\n```vcsop\n{"kind": "vcsop-builder"}\n```\n\n正文\n');
  w('总研究-20261223122712-Builder.json', '{"schema": 2, "kind": "vcsop-builder"}\n');
  w('legacy-1.md', '# t\n\n```vcsop\n{"kind": "vcsop-builder"}\n```\n'); // 无 -Builder 后缀：按内容识别
  w('Paulo-20261225234707-Deck.md', '# Deck 内容框架包\n\n正文\n');
  w('Paulo-20261225234707-Deck.json', '{"schema": "vcsop-content-framework/1", "bundle": {"id": "deck-20261225-1"}}\n');
  w('prompt-20261223122700.md', '# 模板整合\n\n正文\n');
  w('voice2md-report-20261201-1.md', '# 转写报告\n');
  w('a/' + A_MD, '# 全量内容提示词 a\n\n## 第 1 章 背景\n');
  w('llm/' + LLM_MD, '# 大模型调用记录\n\n- 任务：llm-ab12cd34（deck-a）\n## 请求摘要\n1. **user**（10 字）：你好\n## 响应全文\n# 响应标题\n');
  w('trial/20261228-101010-Mock-llm-t1.md', '# 大模型调用记录\n');
  w('voice2md/20261228-报告.md', '# 转写报告\n');
  const serverMod = require(path.join(ROOT, 'hosts', 'server.js'));
  await new Promise((resolve, reject) => { server = serverMod.startServer(0, WORK); server.once('error', reject); server.once('listening', () => { port = server.address().port; resolve(); }); });
});
after(async () => {
  await new Promise(r => { if (!server) return r(); const s = server; server = null; s.close(() => r()); s.closeIdleConnections && s.closeIdleConnections(); });
  fs.rmSync(BASE, { recursive: true, force: true });
});

test('服务端：列表识别 source（builder / prompt / deck / a / llm），trial、voice2md 与旧 voice2md-report 不列出', async () => {
  const l = await list();
  assert.strictEqual(l.status, 200);
  const byName = Object.fromEntries(l.json.files.map(f => [f.path, f]));
  assert.deepStrictEqual(Object.keys(byName).sort(), [
    'Paulo-20261225234707-Deck.json', 'Paulo-20261225234707-Deck.md', 'a/' + A_MD, 'legacy-1.md',
    'llm/' + LLM_MD, 'prompt-20261223122700.md', '总研究-20261223122707-Builder.md', '总研究-20261223122712-Builder.json'
  ].sort(), '共 8 个：不含 trial/、voice2md/、voice2md-report-*');
  assert.strictEqual(byName['总研究-20261223122707-Builder.md'].source, 'builder');
  assert.strictEqual(byName['总研究-20261223122712-Builder.json'].source, 'builder');
  assert.strictEqual(byName['legacy-1.md'].source, 'builder', '按内容标记识别');
  assert.strictEqual(byName['Paulo-20261225234707-Deck.md'].source, 'deck');
  assert.strictEqual(byName['Paulo-20261225234707-Deck.json'].source, 'deck');
  assert.strictEqual(byName['prompt-20261223122700.md'].source, 'prompt');
  assert.strictEqual(byName['a/' + A_MD].source, 'a');
  assert.strictEqual(byName['a/' + A_MD].name, A_MD);
  assert.strictEqual(byName['llm/' + LLM_MD].source, 'llm');
  for (const f of l.json.files) { assert.ok('type' in f && 'time' in f && 'source' in f, JSON.stringify(f)); }
});

test('服务端：source / types / mode 组合筛选', async () => {
  assert.strictEqual((await list('source=deck')).json.total, 2);
  assert.strictEqual((await list('source=deck&types=md')).json.total, 1);
  const b = await list('source=builder');
  assert.strictEqual(b.json.total, 3);
  assert.ok(b.json.files.every(f => f.source === 'builder'));
  const al = await list('source=a,llm');
  assert.strictEqual(al.json.total, 2);
  assert.deepStrictEqual(al.json.files.map(f => f.source).sort(), ['a', 'llm']);
  assert.strictEqual((await list('source=a&mode=name&q=' + encodeURIComponent('演示'))).json.total, 1, '文件名搜索覆盖子目录项');
  assert.strictEqual((await list('source=nope')).json.total, 8, '非法值忽略 = 全部');
  assert.strictEqual((await list('source=deck,prompt')).json.total, 3);
});

test('服务端：子目录单文件 GET（a/、llm/）；trial/ 与越界 403；a 文本原样返回', async () => {
  const ra = await getJson('/api/prompt/historylog/' + encodeURIComponent('a/' + A_MD));
  assert.strictEqual(ra.status, 200);
  assert.ok(ra.json.content.startsWith('# 全量内容提示词 a'));
  const rl = await getJson('/api/prompt/historylog/' + encodeURIComponent('llm/' + LLM_MD));
  assert.strictEqual(rl.status, 200);
  assert.ok(rl.json.content.includes('## 请求摘要') && rl.json.content.includes('## 响应全文'), '调用记录含请求摘要 / 响应全文');
  assert.strictEqual((await getJson('/api/prompt/historylog/' + encodeURIComponent('trial/20261228-101010-Mock-llm-t1.md'))).status, 403);
  assert.strictEqual((await getJson('/api/prompt/historylog/' + encodeURIComponent('a/../config.json'))).status, 403);
});

test('服务端：Prompt 页 a（/api/deckscript/output kind=a）写入 historylog/a/ 后立即出现在列表（source=a）', async () => {
  const r = await post('/api/deckscript/output', { kind: 'a', base: '测试导图', content: '# 全量内容提示词\n正文', meta: { source: 'export' } });
  assert.strictEqual(r.status, 200);
  const j = JSON.parse(r.text);
  assert.match(j.file.rel, /^historylog\/a\/测试导图-全量内容-\d{8}-\d{6}\.md$/);
  assert.ok(fs.existsSync(path.join(WORK, j.file.rel)));
  const a = await list('source=a');
  assert.strictEqual(a.json.total, 2);
  assert.ok(a.json.files.some(f => f.path === j.file.rel.replace(/^historylog\//, '')), '列表 path 相对 historylog/');
});

test('前端静态：#sourceMode 五个来源、来源徽标、交付只对根目录 Deck 归档、api 传 source、?v=2026122801', () => {
  const html = R('prompt-historylog.html');
  assert.match(html, /id="sourceMode"[^>]*title="来源"/);
  for (const [v, label] of [['', '全部来源'], ['builder', 'Builder'], ['prompt', 'Prompt 包'], ['deck', 'Deck 规则栈'], ['a', '生成 a'], ['llm', '调用记录']]) {
    assert.ok(html.includes('<option value="' + v + '">' + label + '</option>'), v + ' → ' + label);
  }
  assert.match(html, /styles\/prompt-historylog\.css\?v=2026122801/);
  const api = R('src/pages/prompt-historylog/api.js');
  assert.ok(api.includes("params.set('source', o.source)"));
  const idx = R('src/pages/prompt-historylog/index.js');
  for (const k of ["source: ''", 'source: state.source', "getElementById('sourceMode')", 'function itemKey(f)', 'function baseName(p)', 'fetchHistoryLogFile(key)']) assert.ok(idx.includes(k), k);
  assert.match(idx, /getElementById\('sourceMode'\)\.addEventListener\('change', doSearch\)/);
  const ren = R('src/pages/prompt-historylog/render.js');
  for (const k of ['export var SOURCE_LABELS', "builder: 'Builder'", "prompt: 'Prompt 包'", "deck: 'Deck 规则栈'", "a: '生成 a'", "llm: '调用记录'", 'hl-src hl-src-', "f.source === 'deck' && !f.sub", '该来源暂无记录']) assert.ok(ren.includes(k), k);
  const css = R('styles/prompt-historylog.css');
  for (const k of ['.hl-source-select', '.hl-src-builder', '.hl-src-prompt', '.hl-src-deck', '.hl-src-a', '.hl-src-llm']) assert.ok(css.includes(k), k);
  // Slide 默认目录文案（Q18 核对）
  assert.ok(R('src/pages/slide/tree.js').includes('默认（跟随 DeckScript 生成记录 c）'));
  const pkg = JSON.parse(R('package.json'));
  assert.ok(pkg.scripts.test.includes('test/prompt-historylog-types.test.js'), 'scripts.test 纳入本文件');
});

test('前端行为（vm 执行 render.js）：子目录 path 作键、来源徽标、交付按钮只在根目录 Deck .md', () => {
  const src = R('src/pages/prompt-historylog/render.js')
    .replace(/^import [^\n]*\n/gm, '')
    .replace(/^export (var|function|const|let) /gm, '$1 ');
  const mkEl = () => ({
    _t: '', className: '', style: {},
    set textContent(v) { this._t = String(v); }, get textContent() { return this._t; },
    get innerHTML() { return this._t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }, set innerHTML(v) { this._t = String(v); },
    appendChild() {}, addEventListener() {}, setAttribute() {}, remove() {},
    classList: { add() {}, remove() {}, contains() { return false; } },
    querySelectorAll() { return []; }, querySelector() { return null; }
  });
  const els = new Map();
  const document = {
    getElementById(id) { if (!els.has(id)) els.set(id, mkEl()); return els.get(id); },
    createElement() { return mkEl(); }
  };
  const fn = new Function('document', src + '\nreturn { renderFileList, SOURCE_LABELS };');
  const m = fn(document);
  assert.deepStrictEqual(Object.keys(m.SOURCE_LABELS), ['builder', 'prompt', 'deck', 'a', 'llm']);
  const now = Date.now();
  const files = [
    { name: 'Paulo-20261225234707-Deck.md', path: 'Paulo-20261225234707-Deck.md', sub: '', type: 'md', source: 'deck', time: now },
    { name: 'Paulo-20261225234707-Deck.json', path: 'Paulo-20261225234707-Deck.json', sub: '', type: 'json', source: 'deck', time: now },
    { name: '总研究-20261223122707-Builder.md', path: '总研究-20261223122707-Builder.md', sub: '', type: 'md', source: 'builder', time: now },
    { name: A_MD, path: 'a/' + A_MD, sub: 'a/', type: 'md', source: 'a', time: now },
    { name: LLM_MD, path: 'llm/' + LLM_MD, sub: 'llm/', type: 'md', source: 'llm', time: now }
  ];
  const picked = [];
  m.renderFileList(files, { selectedFile: 'llm/' + LLM_MD, newFiles: new Set(), source: '' }, k => picked.push(k));
  const html = els.get('fileListBody')._t;
  assert.match(html, /data-file="a\/演示-全量内容-20261228-101010\.md"/, '子目录项以 path 作键');
  assert.match(html, /hl-src hl-src-a" title="生成 a">生成 a</);
  assert.match(html, /hl-src hl-src-llm" title="调用记录">调用记录</);
  assert.match(html, /hl-src hl-src-builder" title="Builder">Builder</);
  assert.strictEqual((html.match(/hl-deliver-btn/g) || []).length, 1, '只有根目录 Deck .md 有交付按钮');
  assert.match(html, /hl-file-item selected" data-file="llm\/20261228-101010-Mock-llm-ab12cd34\.md"/);
  m.renderFileList([], { selectedFile: null, newFiles: new Set(), source: 'llm' });
  assert.match(els.get('fileListBody')._t, /该来源暂无记录/);
});
