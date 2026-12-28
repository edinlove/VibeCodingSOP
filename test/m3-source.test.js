// 2026-12-27（M3：在 Slide 和 HistoryLog 里显示来源模型）测试。
// 覆盖：① c 文末“附录 D：生成信息”→ slide-c 解析 generation（占位不填视为未填写、无附录 D 为 null）；
// ② SlideStore.compile 写入 manifest.generation、list 旧 manifest 补 null、字段重建（rebuild）保留；
// ③ /api/llm/chat 调用记录 historylog/llm/*.md 写“工具：VCSOP x”（页面传入；未传时服务端 readAppVersion）；第 11 批（4C）删除“目标模型”；
// ④ 前端静态装配（SlideLibrary 卡片图标 chip + data-sl-tip + 悬停委托、配置页来源模型徽标、Ollama“待开发”）。
'use strict';
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const SlideC = require(path.join(ROOT, 'js', 'slide-c.js'));
const SlideStore = require(path.join(ROOT, 'js', 'slide-store.js'));
const accounts = require(path.join(ROOT, 'voice2md', 'accounts.js'));
const presets = require(path.join(ROOT, 'voice2md', 'providers', 'llm-presets.js'));
const C_TEXT = read('test/fixtures/slide/c-lecture.md');
const OPTS = { vendorDir: path.join(ROOT, 'vendor', 'pku-ppt'), assetsDir: path.join(ROOT, 'slide-assets') };

const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const WORK = fs.mkdtempSync(path.join(TMPROOT, 'm3-'));
const HIST = path.join(WORK, 'historylog');
process.env.MD2MIND_WORK_DIR = WORK;
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(WORK, 'config.json');

const GEN_MD = [
  '## 附录 D：生成信息（VCSOP 追溯用）',
  '- 指定模型：DeepSeek V4 Pro',
  '- 实际模型：deepseek-v4-pro-20261227',
  '- 生成日期：2026-12-27',
  '- 提示词：b-lecture-20261227101010.md，由 VCSOP 1.0.33 生成于 2026-12-27 10:10:10',
  '- 上游：指定模型 DeepSeek V4 Flash / 实际模型 deepseek-flash',
].join('\n');
const C_WITH_GEN = C_TEXT.replace(/\s+$/, '') + '\n\n' + GEN_MD + '\n';

// ---------- ① slide-c ----------
test('M3 slide-c：附录 D 生成信息 → generation（指定 / 实际 / 日期 / VCSOP 版本 / 提示词文件）', () => {
  const r = SlideC.parseSlideScript(C_WITH_GEN, {});
  assert.ok(r.generation, '有 generation');
  assert.strictEqual(r.generation.specified, 'DeepSeek V4 Pro');
  assert.strictEqual(r.generation.actual, 'deepseek-v4-pro-20261227');
  assert.strictEqual(r.generation.date, '2026-12-27');
  assert.strictEqual(r.generation.toolVersion, '1.0.33');
  assert.strictEqual(r.generation.promptFile, 'b-lecture-20261227101010.md');
  assert.match(r.generation.upstream, /deepseek-flash/);
  // 附录 D 仍是 info，不算提示；页面结构不受影响
  assert.ok(r.diagnostics.some(d => d.level === 'info' && d.code === 'generation-info'));
  assert.strictEqual(r.diagnostics.filter(d => d.level === 'hint').length, SlideC.parseSlideScript(C_TEXT, {}).diagnostics.filter(d => d.level === 'hint').length);
  const strip = s => JSON.stringify(Object.assign({}, s, { diagnosticsCount: null }));
  assert.strictEqual(strip(r.slide), strip(SlideC.parseSlideScript(C_TEXT, {}).slide), '附录 D 不进幻灯片 JSON（只有诊断计数里的 info 不同）');
});
test('M3 slide-c：尖括号占位视为未填写；没有附录 D → null；parseGenerationInfo 纯函数', () => {
  const ph = SlideC.parseSlideScript(C_TEXT.replace(/\s+$/, '') + '\n\n## 附录 D：生成信息\n- 指定模型：未指定\n- 实际模型：<你所使用的模型名称与版本>\n- 生成日期：<YYYY-MM-DD>\n', {});
  assert.strictEqual(ph.generation, null, '全是占位/未指定 → null');
  assert.strictEqual(SlideC.parseSlideScript(C_TEXT, {}).generation, null);
  const g = SlideC.parseGenerationInfo(['- 指定模型：GPT-5.2', '- 实际模型：未知', '## 无关标题', '- 生成日期：2026-12-27']);
  assert.strictEqual(g.specified, 'GPT-5.2');
  assert.strictEqual(g.actual, '未知');
  assert.strictEqual(g.date, '2026-12-27');
});

// ---------- ② SlideStore ----------
test('M3 slide-store：manifest.generation 写入 / list 旧 manifest 补 null / 字段重建保留', () => {
  const dir = path.join(WORK, 'deckscript');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'c-gen.md'), C_WITH_GEN);
  fs.writeFileSync(path.join(dir, 'c-plain.md'), C_TEXT);
  const now = new Date(2026, 11, 27, 10, 20, 30);
  const m = SlideStore.compile(Object.assign({ workDir: WORK, dir: dir, rel: 'c-gen.md', templateId: 'tech-sharing', now: now }, OPTS));
  assert.ok(m.generation && m.generation.actual === 'deepseek-v4-pro-20261227', 'manifest 带来源模型');
  assert.strictEqual(m.generation.toolVersion, '1.0.33');
  const m2 = SlideStore.compile(Object.assign({ workDir: WORK, dir: dir, rel: 'c-plain.md', templateId: 'tech-sharing', now: new Date(2026, 11, 27, 10, 21, 0) }, OPTS));
  assert.strictEqual(m2.generation, null);
  // 编辑 JSON 生成：页面带 generation（服务端不回读文件）
  const parse = SlideStore.parseText(C_TEXT, { name: '（页面编辑）' });
  const m3 = SlideStore.compile(Object.assign({ workDir: WORK, slide: parse.slide, source: parse.source, templateId: 'tech-sharing', now: new Date(2026, 11, 27, 10, 22, 0),
    generation: { specified: 'Kimi K3', actual: 'kimi-k3-0901', date: '2026-12-27', toolVersion: '1.0.33', 'bad\nkey': 'x'.repeat(500) } }, OPTS));
  assert.strictEqual(m3.generation.actual, 'kimi-k3-0901');
  assert.ok(!('bad\nkey' in m3.generation), '只保留白名单字段');
  assert.ok(m3.generation.toolVersion.length <= 160);
  const list = SlideStore.list(WORK);
  assert.strictEqual(list.length, 3);
  // 旧 manifest（没有 generation 字段）→ list 返回 null，不回写文件
  const mf = path.join(SlideStore.deliverableDir(WORK, m2.id), 'manifest.json');
  const old = JSON.parse(fs.readFileSync(mf, 'utf8')); delete old.generation; fs.writeFileSync(mf, JSON.stringify(old, null, 2));
  assert.strictEqual(SlideStore.get(WORK, m2.id).generation, null);
  assert.ok(!('generation' in JSON.parse(fs.readFileSync(mf, 'utf8'))), '不回写旧 manifest');
  const rb = SlideStore.rebuild(Object.assign({ workDir: WORK, backupRoot: path.join(WORK, 'backups'), id: m.id, fieldOps: [] }, OPTS));
  assert.strictEqual(rb.manifest.generation.actual, 'deepseek-v4-pro-20261227', '字段重建保留来源模型');
});

// ---------- ③ HistoryLog 大模型调用记录 ----------
const KEY = 'sk-m3-test-0123456789';
let mock = null, mp = 0, server = null, port = 0;
const mockSrv = http.createServer((req, res) => {
  let body = '';
  req.on('data', d => { body += d; });
  req.on('end', () => {
    let j = {}; try { j = JSON.parse(body || '{}'); } catch (_) { j = {}; }
    if (req.url.split('?')[0].endsWith('/models')) { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: 'mock-flash' }] })); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: '记录' } }] }) + '\n\n');
    res.write('data: ' + JSON.stringify({ model: 'mock-flash-actual', choices: [], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } }) + '\n\n');
    res.end('data: [DONE]\n\n');
  });
});
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
const origin = () => 'http://127.0.0.1:' + port;
const post = (p, obj) => fetch(origin() + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin(), 'x-vcsop-api': '1' }, body: JSON.stringify(obj || {}) }).then(async r => ({ status: r.status, text: await r.text() }));
const recs = () => { try { return fs.readdirSync(path.join(HIST, 'llm')).filter(n => n.endsWith('.md')).sort().map(n => fs.readFileSync(path.join(HIST, 'llm', n), 'utf8')); } catch (_) { return []; } };
const recsC = () => { try { const d = path.join(WORK, 'deckscript', 'history', 'llm'); return fs.readdirSync(d).filter(n => n.endsWith('.md')).sort().map(n => fs.readFileSync(path.join(d, n), 'utf8')); } catch (_) { return []; } };

before(async () => {
  mp = await listen(mockSrv);
  accounts.save(WORK, { kind: 'llm', type: 'deepseek', name: 'M3 Mock', settings: { baseUrl: 'http://127.0.0.1:' + mp + '/v1', model: 'mock-flash' }, secrets: { apiKey: KEY }, setDefault: true });
  const serverMod = require(path.join(ROOT, 'hosts', 'server.js'));
  await new Promise((resolve, reject) => { server = serverMod.startServer(0, WORK, { seed: false }); server.once('error', reject); server.once('listening', () => { port = server.address().port; resolve(); }); });
});
after(async () => {
  await new Promise(r => { if (!server) return r(); const s = server; server = null; s.close(() => r()); s.closeIdleConnections && s.closeIdleConnections(); });
  await new Promise(r => { mockSrv.closeAllConnections && mockSrv.closeAllConnections(); mockSrv.close(() => r()); });
  fs.rmSync(WORK, { recursive: true, force: true });
});
// 2026-12-28 第 11 批（4C）：删除“目标模型”；记录只写“工具：VCSOP x”
test('M3 HistoryLog（第 11 批 4C）：/api/llm/chat 记录写“工具：VCSOP x”，不再写“目标模型”（不含 Key）', async () => {
  const acc = accounts.list(WORK).accounts[0];
  const r = await post('/api/llm/chat', { accountId: acc.id, kind: 'deck-c', messages: [{ role: 'user', content: '写一段' }], toolVersion: '9.9.9-test', modelHint: 'Claude Opus 4.5（目标）' });
  assert.strictEqual(r.status, 200);
  assert.match(r.text, /event: done/);
  // 2026-12-28 第 12 批（3.2）：deck-c 记录写 deckscript/history/llm（与 DeckScript 生成记录一起）；historylog/llm 只放 deck-a
  assert.strictEqual(recs().length, 0, 'deck-c 不进 historylog/llm');
  const files = recsC();
  assert.strictEqual(files.length, 1);
  const t = files[0];
  assert.match(t, /- 工具：VCSOP 9\.9\.9-test/, '页面传入的版本');
  assert.ok(!t.includes('目标模型'), '4C：旧客户端再传 modelHint 也不写“目标模型”');
  assert.match(t, /- 模型：请求 mock-flash → 实际 mock-flash-actual/);
  assert.ok(!t.includes(KEY), '记录不含 Key');
  // 未传 toolVersion → 服务端 readAppVersion（开发模式 = 项目 package.json 的 version）
  await post('/api/llm/chat', { accountId: acc.id, kind: 'deck-a', messages: [{ role: 'user', content: '再写一段' }] });
  const pkg = JSON.parse(read('package.json'));
  const all = recs();
  assert.strictEqual(all.length, 1, 'historylog/llm 只有 deck-a（deck-c 在 deckscript/history/llm）');
  assert.strictEqual(recsC().length, 1);
  const t2 = all.find(x => x.includes('deck-a'));
  assert.ok(t2.indexOf('- 工具：VCSOP ' + pkg.version) >= 0, '未传时用 readAppVersion：' + pkg.version);
  assert.ok(!t2.includes('目标模型'));
});

// ---------- ④ 前端 / 静态装配 ----------
test('M3 页面静态：SlideLibrary 卡片图标 chip + data-sl-tip + 悬停委托；配置页来源模型徽标', () => {
  const lib = read('src/pages/slide/library.js');
  for (const n of ['group', 'template', 'tag', 'source', 'pages', 'edits', 'created', 'updated', 'model', 'hint', 'sha', 'zip', 'id', 'preview', 'fields', 'edit', 'meta', 'repack', 'folder', 'del']) assert.match(lib, new RegExp("'assets/icon[-_][a-z0-9-]+\\.png'|" + n + ":"), 'IC.' + n);
  const icons = [...lib.matchAll(/'(assets\/icon[-_][a-z0-9-]+\.png)'/g)].map(m => m[1]);
  assert.ok(icons.length >= 18, '图标不少于 18 个：' + icons.length);
  icons.forEach(p => assert.ok(fs.existsSync(path.join(ROOT, p)), p + ' 存在'));
  assert.match(lib, /data-sl-tip="/, 'chip / 按钮带完整说明');
  assert.match(lib, /addEventListener\('pointerover', onLibTipOver\)/);
  assert.match(lib, /setTimeout\(show, delay\)/, '悬停延迟显示');
  assert.match(lib, /scheduleTip\(el, 350\)/, '350 ms 后显示 Toast');
  assert.match(lib, /addEventListener\('focusin', onLibTipFocus\)/, '键盘聚焦也显示');
  assert.match(lib, /toast\(tip, 5200\)/);
  assert.match(lib, /slChip\(IC\.model, genLabel\(c\.generation\), genTip\(c\.generation\)/, '来源模型 chip');
  const css = read('styles/slide.css');
  assert.match(css, /\.sl-card \{[^}]*overflow: hidden; \}/, '卡片不再溢出');
  assert.match(css, /\.sl-card-actions \{[^}]*flex-wrap: wrap;/, '操作按钮可换行');
  assert.match(css, /\.sl-chip \{ display: inline-flex;/);
  assert.match(css, /\.sl-chip-txt \{[^}]*text-overflow: ellipsis; white-space: nowrap; \}/);
  assert.match(css, /\.fw-btn\.is-icon img \{ width: 14px; height: 14px;/);
  assert.match(css, /\.sl-container \.fw-btn \{ background: #2f2f2f;/, '白色线框图标需要深色按钮底');
  assert.match(css, /#toastMsg \{ white-space: pre-line;/, '多行 Toast');
  assert.match(read('slide.html'), /styles\/slide\.css\?v=2026122812/);
  const cfg = read('src/pages/slide/config.js');
  assert.match(cfg, /genLabel\(g\)/);
  assert.match(cfg, /if \(S\.parse && S\.parse\.generation\) body\.generation = S\.parse\.generation;/);
  assert.match(cfg, /diagBox\.addEventListener\('pointerover'/, '配置页诊断区也悬停显示来源模型说明');
  assert.match(cfg, /diagBox\.addEventListener\('focusin'/, '键盘聚焦也显示');
  assert.match(cfg, /}, 350\)/, '配置页同样 350 ms 延迟');
  const st = read('src/pages/slide/state.js');
  assert.match(st, /export function genLabel\(/);
  assert.match(st, /export function genTip\(/);
  const server = read('hosts/server.js');
  assert.match(server, /generation: r\.generation \|\| null \}/);
  assert.match(server, /if \(data\.generation && typeof data\.generation === 'object' && !Array\.isArray\(data\.generation\)\) input\.generation = data\.generation;/);
  assert.match(server, /getAppVersion: \(\) => readAppVersion\(\)/);
});
test('M3 前端调用（第 11 批 4C）：runStages 只带 toolVersion；modelHint.js 已删除，两页都不再传目标模型', () => {
  const lr = read('src/core/llmRun.js');
  assert.match(lr, /toolVersion: opts\.toolVersion \|\| undefined, taskId: opts\.taskId \|\| undefined \}/);
  assert.ok(!/modelHint:/.test(lr.replace(/\/\/.*$/gm, '')), 'runStages 请求体不再带 modelHint');
  assert.ok(!fs.existsSync(path.join(ROOT, 'src/core/modelHint.js')), 'modelHint.js 已删除（Q21 A）');
  for (const f of ['src/pages/prompt-optimization/deckOutput.js', 'src/pages/deckscript/editor.js']) {
    const src = read(f).replace(/\/\/.*$/gm, '');
    assert.ok(!/getModelHint|bindModelHint|modelHint\.js/.test(src), f + ' 不再引用目标模型');
    assert.ok(!/body\.modelHint|modelHint:/.test(src), f + ' 不再传 modelHint');
  }
  assert.ok(!/id="dsModelHint"|id="deckModelHint"/.test(read('deckscript.html') + read('prompt-optimization.html')), '两页都不再有目标模型下拉');
  assert.match(read('voice2md/llm-jobs.js'), /L\.push\('- 工具：VCSOP ' \+ \(job\.toolVersion \|\| '未知'\)\)/);
  assert.ok(!read('voice2md/llm-jobs.js').replace(/\/\/.*$/gm, '').includes('目标模型'));
  assert.match(read('voice2md/index.js'), /toolVersion: data\.toolVersion,\s*$/m);
  assert.ok(!read('voice2md/index.js').includes('modelHint'));
});
test('Ollama 灰卡文案：推迟开发，“待开发”（不再写“阶段 D”）', () => {
  const o = presets.LLM_TYPES.find(t => t.id === 'ollama');
  assert.strictEqual(o.available, false);
  assert.strictEqual(o.note, '待开发');
  const ap = read('src/pages/main/apiAccounts.js');
  assert.doesNotMatch(ap, /阶段 D/);
  assert.match(ap, /\(t\.note \|\| '待开发'\)/);
});
