// 2026-12-28 第 12 批（方案文档第 3 节：DeckScript 路径分区 + 生成记录）测试。
// 覆盖：/api/deckscript/generate 写 history/b/<runId>/ + history/runs/<runId>.json；
//   /api/deckscript/output kind=c 写 history/c/<runId>/ 并回写 run.c；kind=a 写 historylog/a/；
//   /api/llm/chat 调用记录按 kind 分目录（deck-a → historylog/llm、deck-c → deckscript/history/llm、trial → historylog/trial）；
//   GET /api/deckscript/history（按生成 / 按文件 / 调用记录 + 筛选）、/history/run、/history/c（未保存时从记录“## 响应全文”截取）、
//   /history/text（只读 history/ 下 .md）、POST /history/archive（移到 backups，不删除）；
//   Slide 默认目录 = 固定 history/c；前端静态装配（③ 生成记录页签、history.js、editor.js、index.js）。
// 全部使用本地 Mock OpenAI 兼容服务，不访问公网。
'use strict';
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const ROOT = path.join(__dirname, '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const accounts = require(path.join(ROOT, 'voice2md', 'accounts.js'));
const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const BASE = fs.mkdtempSync(path.join(TMPROOT, 'dsh-test-'));
const WORK = path.join(BASE, 'vcsop');
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(BASE, 'config.json');
process.env.MD2MIND_WORK_DIR = WORK;
const KEY = 'sk-dsh-test-0123456789abcdef';
const HIST = path.join(WORK, 'deckscript', 'history');
const C_TEXT = ['# 面向对象内容：演示', '', '> 来源：a.md', '', '## 第 1 章 背景', '### 1.1 背景是什么', '- 一句话主门：了解背景', '- 要点：', '  1. 要点一：说明'].join('\n');

// ---------- Mock OpenAI 兼容服务 ----------
let mock = null, mp = 0, server = null, port = 0;
const mockSrv = http.createServer((req, res) => {
  let body = '';
  req.on('data', d => { body += d; });
  req.on('end', () => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const t = C_TEXT.split('\n');
    t.forEach(line => res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: line + '\n' } }] }) + '\n\n'));
    res.write('data: ' + JSON.stringify({ model: 'mock-c-actual', choices: [], usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } }) + '\n\n');
    res.end('data: [DONE]\n\n');
  });
});
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
const origin = () => 'http://127.0.0.1:' + port;
const post = (p, obj) => fetch(origin() + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin(), 'x-vcsop-api': '1' }, body: JSON.stringify(obj || {}) }).then(async r => ({ status: r.status, text: await r.text() }));
const getJson = async p => { const r = await fetch(origin() + p, { headers: { Origin: origin() } }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
const rel = abs => path.relative(WORK, abs).split(path.sep).join('/');
let A = null;
function srcFile(dir, name, text) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), text); return dir; }

before(async () => {
  mp = await listen(mockSrv);
  A = accounts.save(WORK, { kind: 'llm', type: 'deepseek', name: 'Dsh Mock', settings: { baseUrl: 'http://127.0.0.1:' + mp + '/v1', model: 'mock-flash' }, secrets: { apiKey: KEY }, setDefault: true }).account;
  const serverMod = require(path.join(ROOT, 'hosts', 'server.js'));
  // 默认补齐内置场景（seeds/deckscript → WORK/deckscript/scenarios），generate 用 academic-lecture / thesis-defense
  await new Promise((resolve, reject) => { server = serverMod.startServer(0, WORK); server.once('error', reject); server.once('listening', () => { port = server.address().port; resolve(); }); });
});
after(async () => {
  await new Promise(r => { if (!server) return r(); const s = server; server = null; s.close(() => r()); s.closeIdleConnections && s.closeIdleConnections(); });
  await new Promise(r => { mockSrv.closeAllConnections && mockSrv.closeAllConnections(); mockSrv.close(() => r()); });
  fs.rmSync(BASE, { recursive: true, force: true });
});

const RUN_ID_RE = /^20260301-080900-[0-9a-f]{6}$/;
let run1 = null, src1 = '';

test('路径分区：generate 写 history/b/<runId>/ + runs json，列表“按生成”可查、筛选生效', async () => {
  src1 = srcFile(path.join(TMPROOT, 'dsh-src-' + Date.now()), '讲座底稿.md', '# 背景\n这是全量内容脚本。\n## 方法\n方法正文');
  const r = await post('/api/deckscript/generate', { scenarioId: 'academic-lecture', sources: [{ dir: src1, rel: '讲座底稿.md' }], overrides: { audience: '项目委员会', mustInclude: ['里程碑', '风险'] }, options: { stamp: '20260301-080900' } });
  assert.strictEqual(r.status, 200);
  const j = JSON.parse(r.text);
  assert.ok(RUN_ID_RE.test(j.runId), 'runId=' + j.runId);
  assert.strictEqual(path.dirname(j.files[0].path.replace(/\//g, path.sep)), path.join(HIST, 'b', j.runId));
  assert.ok(!fs.existsSync(path.join(WORK, 'deckscript', j.files[0].name)), '工作目录（源 a）不再写 b');
  const rj = JSON.parse(fs.readFileSync(path.join(HIST, 'runs', j.runId + '.json'), 'utf8'));
  for (const k of ['schema', 'id', 'createdAt', 'toolVersion', 'scenario', 'sources', 'extras', 'options', 'overrides', 'rawOverrides', 'effectiveScenario', 'addendum', 'outputs', 'totalChars', 'archived']) assert.ok(k in rj, 'run 记录字段 ' + k);
  assert.deepStrictEqual(rj.overrides, ['audience', 'mustInclude']);
  assert.deepStrictEqual(rj.rawOverrides.mustInclude, ['里程碑', '风险'], '列表覆盖按行一项数组');
  assert.strictEqual(rj.effectiveScenario.id, 'academic-lecture');
  assert.ok(rj.effectiveScenario.audience.roles === '项目委员会', '生效场景 = 场景默认 + 覆盖');
  run1 = { id: j.runId, name: j.files[0].name, path: j.files[0].path };
  // 第二次生成（不同场景）
  const r2 = await post('/api/deckscript/generate', { scenarioId: 'thesis-defense', sources: [{ dir: src1, rel: '讲座底稿.md' }], options: { stamp: '20260301-080901' } });
  assert.strictEqual(r2.status, 200);

  const l = await getJson('/api/deckscript/history?view=runs&limit=50');
  assert.strictEqual(l.status, 200);
  assert.strictEqual(l.json.total, 2);
  const it = l.json.items.find(x => x.id === run1.id);
  assert.ok(it, '按生成视图里有本次记录');
  assert.strictEqual(it.sourceFirst, '讲座底稿.md');
  assert.strictEqual(it.sourceCount, 1);
  assert.strictEqual(it.bCount, 1);
  assert.strictEqual(it.ovCount, 2);
  assert.deepStrictEqual(it.ovLabels.length, 2);
  assert.strictEqual(it.cStatus, 'none', '还没有生成 c');
  assert.ok(l.json.scenarios.length >= 2, '场景筛选列表');
  assert.ok(l.json.items[0].id.localeCompare(l.json.items[1].id) !== 0);
  assert.strictEqual((await getJson('/api/deckscript/history?view=runs&scenario=academic-lecture')).json.total, 1, '场景筛选');
  assert.strictEqual((await getJson('/api/deckscript/history?view=runs&q=' + encodeURIComponent('讲座底稿'))).json.total, 2, '搜索源文件名');
  assert.strictEqual((await getJson('/api/deckscript/history?view=runs&q=zzz-nothing')).json.total, 0);
  assert.strictEqual((await getJson('/api/deckscript/history?view=runs&cStatus=saved')).json.total, 0);
  assert.strictEqual((await getJson('/api/deckscript/history?view=runs&page=2&limit=1')).json.totalPages, 2, '分页');

  const d = await getJson('/api/deckscript/history/run?id=' + run1.id);
  assert.strictEqual(d.status, 200);
  assert.strictEqual(d.json.files.length, 1);
  assert.ok(d.json.files[0].exists && d.json.files[0].content.includes('这是全量内容脚本。'));
  assert.strictEqual(d.json.files[0].sha256.length, 64);
  assert.ok(d.json.dirs.b.replace(/\//g, path.sep) === path.join(HIST, 'b', run1.id));
  assert.ok(d.json.dirs.c.replace(/\//g, path.sep) === path.join(HIST, 'c', run1.id));
  assert.strictEqual(d.json.ovLabels.length, 2);
  assert.strictEqual(d.json.cStatus, 'none');
  assert.strictEqual((await getJson('/api/deckscript/history/run?id=..%2Fx')).status, 404, '非法 id 404');
});

let recC = '';
test('调用记录按 kind 分目录；deck-c → history/c/<runId>/；未保存时 /history/c 从记录“## 响应全文”截取', async () => {
  const kinds = ['deck-a', 'deck-c', 'trial'];
  const dirs = {};
  for (const k of kinds) {
    const r = await post('/api/llm/chat', { accountId: A.id, kind: k, messages: [{ role: 'user', content: 'ping ' + k }] });
    assert.strictEqual(r.status, 200);
    const done = r.text.split(/\r?\n\r?\n/).map(b => /^event: done\ndata: (.*)$/m.exec(b)).find(Boolean);
    assert.ok(done, k + ' done');
    const rec = JSON.parse(done[1]).record;
    dirs[k] = rel(rec);
    assert.ok(!fs.readFileSync(rec, 'utf8').includes(KEY), '记录不含 Key');
  }
  assert.match(dirs['deck-a'], /^historylog\/llm\/[^/]+\.md$/);
  assert.match(dirs['deck-c'], /^deckscript\/history\/llm\/[^/]+\.md$/);
  assert.match(dirs.trial, /^historylog\/trial\/[^/]+\.md$/);
  recC = dirs['deck-c'];

  // 保存 c：带 runId + meta → 写进同一 run 的 c 文件夹，回写 run.c
  const o1 = JSON.parse((await post('/api/deckscript/output', { kind: 'c', runId: run1.id, base: '讲座底稿', name: '同名不覆盖测试.md', content: C_TEXT, meta: { model: 'mock-c-actual', records: [recC], account: { id: A.id, name: A.name }, requestedModel: 'mock-flash', status: 'done', stages: 1 } })).text);
  assert.strictEqual(o1.runId, run1.id, '有 run 记录时复用 runId');
  assert.strictEqual(path.dirname(o1.file.path), path.join(HIST, 'c', run1.id).split(path.sep).join('/'));
  assert.strictEqual(o1.file.name, '同名不覆盖测试.md');
  assert.ok(fs.readFileSync(path.join(WORK, recC), 'utf8').includes('本记录的输出已保存为：`' + o1.file.rel + '`（面向对象内容脚本 c）'));
  const rj = JSON.parse(fs.readFileSync(path.join(HIST, 'runs', run1.id + '.json'), 'utf8'));
  assert.strictEqual(rj.c.savedFile, o1.file.rel);
  assert.strictEqual(rj.c.actualModel, 'mock-c-actual');
  assert.strictEqual(rj.c.requestedModel, 'mock-flash');
  assert.strictEqual(rj.c.account.name, A.name);
  assert.deepStrictEqual(rj.c.llmRecords, [recC]);
  assert.strictEqual(rj.c.status, 'done');
  assert.strictEqual(rj.c.savedChars, C_TEXT.length);
  const dc = await getJson('/api/deckscript/history/c?id=' + run1.id);
  assert.strictEqual(dc.json.source, 'file');
  assert.strictEqual(dc.json.text, C_TEXT);
  const o2 = JSON.parse((await post('/api/deckscript/output', { kind: 'c', runId: run1.id, base: '讲座底稿', name: o1.file.name, content: 'c 第二版', meta: { model: 'mock-c-actual' } })).text);
  assert.match(o2.file.name, /-2\.md$/, '同一文件夹同名不覆盖');
  assert.ok(fs.readFileSync(o1.file.path, 'utf8') === C_TEXT, '旧文件不变');
  assert.strictEqual((await getJson('/api/deckscript/history/c?id=' + run1.id)).json.text, 'c 第二版', '再次保存后读最新的 c（run.c.savedFile 指向 -2）');
  const d = await getJson('/api/deckscript/history/run?id=' + run1.id);
  assert.strictEqual(d.json.cStatus, 'saved');
  assert.strictEqual(d.json.cAbs.replace(/\//g, path.sep), path.join(WORK, o2.file.rel));
  assert.strictEqual(d.json.c.requestedModel, 'mock-flash', '再次保存没带 meta 时不冲掉已有模型信息');
  assert.strictEqual(d.json.c.actualModel, 'mock-c-actual');
  assert.deepStrictEqual(d.json.c.llmRecords, [recC], '调用记录引用保留');
  assert.strictEqual((await getJson('/api/deckscript/history?view=runs&cStatus=saved')).json.total, 1, 'c 状态筛选：已保存');
});

test('未保存 c：/history/c 从调用记录截取；调用记录视图列出 deck-c 记录并关联到 run', async () => {
  const r = await post('/api/deckscript/generate', { scenarioId: 'academic-lecture', sources: [{ dir: src1, rel: '讲座底稿.md' }], options: { stamp: '20260301-081000' } });
  const j = JSON.parse(r.text);
  assert.strictEqual((await getJson('/api/deckscript/history/c?id=' + j.runId)).status, 404, '没有 c 时 404');
  // 模拟前端 saveLlmC 的“先写 run.c（未保存），再手动保存”之前的状态：output 带 meta 会置 savedFile，所以这里只调用 chat 后手工挂记录
  const rj = JSON.parse(fs.readFileSync(path.join(HIST, 'runs', j.runId + '.json'), 'utf8'));
  rj.c = { account: { id: A.id, name: A.name }, requestedModel: 'mock-flash', actualModel: 'mock-c-actual', status: 'done', savedFile: null, savedChars: 0, llmRecords: [recC], stages: 1 };
  fs.writeFileSync(path.join(HIST, 'runs', j.runId + '.json'), JSON.stringify(rj, null, 2));
  const l = await getJson('/api/deckscript/history?view=runs');
  const it = l.json.items.find(x => x.id === j.runId);
  assert.strictEqual(it.cStatus, 'unsaved', '已生成未保存');
  const dc = await getJson('/api/deckscript/history/c?id=' + j.runId);
  assert.strictEqual(dc.status, 200);
  assert.strictEqual(dc.json.source, 'record');
  assert.strictEqual(dc.json.record, recC);
  assert.ok(dc.json.text.includes('### 1.1 背景是什么') && dc.json.text.includes('  1. 要点一'), '截取“## 响应全文”原文（保留缩进）');
  assert.ok(!dc.json.text.includes('## 响应全文'), '不含标题本身');
  // 调用记录视图
  const ll = await getJson('/api/deckscript/history?view=llm');
  assert.strictEqual(ll.json.total, 1, '只有 deck-c 记录（historylog 的不算）');
  const rec = ll.json.items[0];
  assert.strictEqual(rec.rel, recC);
  assert.strictEqual(rec.runId, j.runId, '按 run.c.llmRecords 关联到生成记录');
  assert.ok(rec.account && rec.actualModel === 'mock-c-actual', JSON.stringify(rec));
  assert.strictEqual(rec.scenarioId, 'academic-lecture');
  // 文件视图：b + c 两类；类型筛选
  const fv = await getJson('/api/deckscript/history?view=files&limit=100');
  assert.strictEqual(fv.json.items.filter(x => x.kind === 'b').length, 3, '3 次生成各 1 个 b');
  const cs = fv.json.items.filter(x => x.kind === 'c');
  assert.strictEqual(cs.filter(x => x.saved).length, 2);
  assert.strictEqual(cs.filter(x => !x.saved).length, 1);
  assert.ok(cs.find(x => !x.saved).name.includes('未保存'));
  const rc = cs.find(x => x.saved && x.runId === run1.id);
  assert.ok(rc && rc.requestedModel === 'mock-flash' && rc.actualModel === 'mock-c-actual' && rc.account, '请求 → 实际模型、账户：' + JSON.stringify(rc));
  assert.strictEqual(cs.filter(x => x.saved).length, 2, 'run 的 c + 同文件夹里没有 run 记录的 -2 文件都列出');
  assert.strictEqual((await getJson('/api/deckscript/history?view=files&type=b')).json.items.every(x => x.kind === 'b'), true);
  assert.strictEqual((await getJson('/api/deckscript/history?view=files&type=llm')).json.total, 0, '文件视图不含调用记录');
  // 文本预览：history/ 下 .md 可读；historylog/ 下 403
  const tx = await getJson('/api/deckscript/history/text?rel=' + encodeURIComponent(recC));
  assert.strictEqual(tx.status, 200);
  assert.ok(tx.json.text.includes('## 响应全文'));
  assert.strictEqual((await getJson('/api/deckscript/history/text?rel=' + encodeURIComponent(rel(recC).replace('deckscript/history/llm/', 'historylog/llm/')))).status, 403, 'historylog 不在生成记录目录内');
  assert.strictEqual((await getJson('/api/deckscript/history/text?rel=' + encodeURIComponent('deckscript/history/../../config.json'))).status, 403, '穿越拒绝');
  assert.strictEqual((await getJson('/api/deckscript/history/text?rel=' + encodeURIComponent('deckscript/history/llm/nope.md'))).status, 404);
});

test('移到 backups：记录 + b/c 文件夹 + 调用记录一起移动（不删除），列表随之减少', async () => {
  const bDir = path.join(HIST, 'b', run1.id);
  const before = (await getJson('/api/deckscript/history?view=runs')).json.total;
  const r = await post('/api/deckscript/history/archive', { id: run1.id });
  assert.strictEqual(r.status, 200);
  const j = JSON.parse(r.text);
  assert.match(j.dest, /^backups\/deckscript\/history\/\d{8}-\d{6}-\d{3,}$/);
  assert.ok(j.moved.length >= 4, 'runs json + b 文件夹 + c 文件夹 + 调用记录：' + j.moved.join(', '));
  assert.ok(j.moved.some(m => m.includes('/runs/' + run1.id + '.json')));
  assert.ok(j.moved.some(m => m.includes('/b/' + run1.id)));
  assert.ok(j.moved.some(m => m.includes('/c/' + run1.id)));
  assert.ok(j.moved.some(m => m === 'backups/deckscript/history/' + j.dest.split('/').slice(3).join('/') + '/llm/' + path.basename(recC)) || j.moved.some(m => m.includes('/llm/' + path.basename(recC))), '引用的调用记录也移走：' + j.moved.join(', '));
  assert.ok(!fs.existsSync(path.join(HIST, 'runs', run1.id + '.json')));
  assert.ok(!fs.existsSync(bDir));
  assert.ok(!fs.existsSync(path.join(HIST, 'c', run1.id)));
  assert.ok(!fs.existsSync(path.join(WORK, recC)));
  const destAbs = path.join(WORK, ...j.dest.split('/'));
  assert.ok(fs.existsSync(path.join(destAbs, 'runs', run1.id + '.json')), 'backups/runs 里有 run 记录');
  assert.ok(fs.existsSync(path.join(destAbs, 'b', run1.id, run1.name)), 'backups/b 里有 b 文件');
  assert.ok(fs.existsSync(path.join(destAbs, 'c', run1.id)), 'backups/c 里有 c 文件夹');
  assert.ok(fs.existsSync(path.join(destAbs, 'llm', path.basename(recC))), 'backups/llm 里有引用的调用记录');
  assert.strictEqual((await getJson('/api/deckscript/history?view=runs')).json.total, before - 1);
  assert.strictEqual((await getJson('/api/deckscript/history?view=llm')).json.total, 0);
  assert.strictEqual((await getJson('/api/deckscript/history/run?id=' + run1.id)).status, 404);
  assert.strictEqual((await post('/api/deckscript/history/archive', { id: run1.id })).status, 404);
  assert.ok(fs.readdirSync(destAbs).length >= 2);
});

test('前端静态：③ 生成记录页签、history.js 三个视图与操作、?v=2026122812、package.json 纳入测试', () => {
  const html = R('deckscript.html');
  // 2026-12-28 第16批：① 编辑 → ② 实时生成 → ③ 生成记录 → ④ 场景库
  const iTabLib = html.indexOf('id="dsTabLibrary"'), iTabHist = html.indexOf('id="dsTabHistory"'), iPageEd = html.indexOf('id="dsPageEditor"'), iPageHist = html.indexOf('id="dsPageHistory"'), iPageLib = html.indexOf('id="dsPageLibrary"');
  assert.ok(iTabHist > -1 && iTabLib > iTabHist, '③ 生成记录在④ 场景库之前');
  assert.ok(iPageHist > iPageEd && iPageLib > iPageHist, 'DOM：编辑 → 生成记录 → 场景库');
  assert.ok(iPageHist > iTabHist && html.indexOf('id="dsOpsBar"') > iPageLib, '页签页面在生成按钮行之前');
  assert.match(html, /id="dsTabHistory"[^>]*>③ 生成记录</);
  assert.match(html, /id="dsTabLibrary"[^>]*>④ 面向对象场景库</);
  for (const id of ['dshFilters', 'dshType', 'dshScenario', 'dshCStatus', 'dshRange', 'dshSearch', 'dshClear', 'dshCount', 'dshList', 'dshPager', 'dshPreviewName', 'dshCopy', 'dshAsSource', 'dshReuse', 'dshSaveC', 'dshOpenFolder', 'dshArchive', 'dshMeta', 'dshFileTabs', 'dshContent', 'dshToc', 'dshPathRow', 'dshPath']) assert.ok(html.includes('id="' + id + '"'), '#' + id);
  assert.match(html, /styles\/deckscript\.css\?v=2026122813/);
  assert.match(html, /保存到生成记录/);
  assert.match(html, /保存 c\.md 到生成记录/);
  for (const f of ['slide.html', 'voice2md.html']) assert.match(R(f), /styles\/deckscript\.css\?v=2026122813/, f);
  assert.ok(!/2026122805/.test(R('deckscript.html') + R('slide.html') + R('voice2md.html')), '旧 ?v= 不再出现');

  const h = R('src/pages/deckscript/history.js');
  for (const k of ['/api/deckscript/history?', '/api/deckscript/history/run?id=', '/api/deckscript/history/c?id=', '/api/deckscript/history/text?rel=', '/api/deckscript/history/archive', '/api/dialog/reveal', "ds:use-as-source", "ds:reuse-config", 'window.confirm', 'export function initHistory()', 'export function openHistory()', 'renderMarkdown', 'renderToc']) assert.ok(h.includes(k), k);
  assert.match(h, /function renderMeta\(\)[\s\S]{0,260}t && t\.note \? '<br>' \+ esc\(t\.note\)/, '完整任务草稿提示不能被 renderMeta 重新渲染覆盖');
  assert.ok((h.match(/window\.confirm\(/g) || []).length >= 2, '两次确认');
  assert.ok(!/dshCompile|\/api\/slide\/compile/.test(h), 'Q19 B：不加“在 Slide 页编译”按钮');
  const idx = R('src/pages/deckscript/index.js');
  for (const k of ["showTab('history')", 'initHistory()', "'ds:use-as-source'", "'ds:reuse-config'", 'openHistory()']) assert.ok(idx.includes(k), k);
  assert.match(idx, /import[^;]*history\.js/);
  const ed = R('src/pages/deckscript/editor.js');
  for (const k of ['export function renderMarkdown', 'export function renderToc', 'export function applyRunConfig', 'function useAsSource', 'S.lastRunId = res.runId', 'requestedModel', 'runId:']) assert.ok(ed.includes(k), k);
  assert.match(ed, /if \(\$\('dsCopyExports'\)\) \$\('dsCopyExports'\)\.checked = false;/, '复用配置时“同时复制到 exports”不勾');
  const pkg = JSON.parse(R('package.json'));
  assert.ok(pkg.scripts.test.includes('test/deckscript-history.test.js'), 'scripts.test 纳入本文件');
});
test('前端行为（CDP 回归）：openItem 的 seq 不被 clearPreview 作废；按生成视图读 run 记录、不发 rel=undefined；新点击作废旧请求', async () => {
  const src = R('src/pages/deckscript/history.js')
    .replace(/^import [^\n]*\n/gm, '')
    .replace(/^export (async )?function /gm, '$1function ')
    .replace(/^export const _history = H;$/m, 'const _history = H;');
  const mk = id => ({ id, innerHTML: '', textContent: '', hidden: false, disabled: false, title: '', value: '', dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, scrollTop: 0, clientHeight: 300, addEventListener() {}, querySelectorAll() { return []; }, setAttribute() {} });
  const els = new Map();
  const document = { hidden: false, getElementById: id => { if (!els.has(id)) els.set(id, mk(id)); return els.get(id); }, querySelectorAll: () => [] };
  const window = { addEventListener() {}, dispatchEvent() {} };
  const urls = [];
  let delayRun = 0;
  const readJson = async url => {
    urls.push(url);
    if (delayRun && url.includes('/history/run')) await new Promise(r => setTimeout(r, delayRun));
    if (url.startsWith('/api/deckscript/history?')) return { ok: true, total: 1, page: 1, totalPages: 1, items: [], scenarios: [], now: Date.now() };
    if (url.startsWith('/api/deckscript/history/run?id=')) {
      const id = url.split('id=')[1];
      return { ok: true, run: { id, scenario: { name: '学术讲座' }, overrides: [], options: {}, outputs: [] }, ovLabels: [], files: [{ name: id + '-b.md', rel: 'deckscript/history/b/' + id + '/' + id + '-b.md', absDir: 'D:/h/b/' + id, chars: 6, part: 0, parts: 1, assemble: false, sha256: 'abcd', exists: true, content: '# ' + id + '\n正文' }], dirs: { b: 'D:/h/b/' + id, c: 'D:/h/c/' + id }, cAbs: '', cStatus: 'none', c: null };
    }
    if (url.startsWith('/api/deckscript/history/text?rel=')) return { ok: true, text: '# 文本\n内容' };
    if (url.startsWith('/api/deckscript/history/c?id=')) return { ok: true, source: 'file', text: '# c' };
    throw new Error('unexpected ' + url);
  };
  const pass = { S: {}, $: id => document.getElementById(id), esc: s => String(s == null ? '' : s), toast() {}, readJson, postJson: async () => ({}), copyText() {}, baseName: s => String(s).split('/').pop(), fmtSize: n => n + ' B', renderMarkdown: (el, text) => { el.innerHTML = '<md>' + text + '</md>'; }, renderToc() {}, applyRunConfig: () => 0, useAsSource: async () => true };
  const names = Object.keys(pass);
  const fn = new Function(...names, 'document', 'window', src + '\nreturn { openItem, H };');
  const m = fn(...names.map(k => pass[k]), document, window);
  const it = { id: 'r1', time: Date.now(), scenarioName: '学术讲座', bCount: 1, bChars: 6, ovCount: 0, ovLabels: [], cStatus: 'none', sourceFirst: 'a.md', sourceCount: 1 };
  m.H.items = [it]; m.H.view = 'runs'; m.H.inited = true;
  await m.openItem(it, true);
  assert.strictEqual(m.H.tabs.length, 1, 'runs 行 → 读 run 记录，显示 b 单份页签');
  assert.ok(urls.some(u => u.startsWith('/api/deckscript/history/run?id=r1')), '按生成读 run 记录');
  assert.ok(!urls.some(u => u.includes('undefined')), '没有 rel=undefined 请求（403）');
  assert.match(document.getElementById('dshContent').innerHTML, /# r1/, '预览正文渲染');
  urls.length = 0; delayRun = 80;
  const p1 = m.openItem(Object.assign({}, it, { id: 'r-old' }));
  await new Promise(r => setTimeout(r, 10));
  await m.openItem(Object.assign({}, it, { id: 'r-new' }));
  await p1;
  assert.match(document.getElementById('dshContent').innerHTML, /# r-new/, '慢请求返回后不覆盖新预览');
  delayRun = 0;
  m.H.view = 'files';
  const cRel = 'deckscript/history/c/x/c.md';
  urls.length = 0;
  await m.openItem({ kind: 'c', runId: '', name: 'c.md', rel: cRel, absDir: 'D:/h/c/x', chars: 3, time: Date.now() });
  assert.ok(urls.some(u => u === '/api/deckscript/history/text?rel=' + encodeURIComponent(cRel)), 'c 行读文件');
});
