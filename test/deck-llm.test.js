// 2026-12-27 第 9 批（阶段 D：D-2 各页面“直接生成”+ 只导出提示词）测试。
// 全部使用本地 Mock OpenAI 兼容服务（与 test/llm.test.js 同一套路），不访问公网、不产生费用。
// 覆盖：llmRun 纯函数（账户选择 / a 单段 / c 分段 + 合并 / 附录 D 占位替换与检查）、runStages 端到端（SSE 流式、合并阶段收到前段输出、
// 续跑复用前段结果、中止）、HTTP /api/deckscript/output（默认名、名字清洗、不覆盖、记录追加“已保存为”、400/413）、
// /api/slide/parse 文本模式、前端静态装配（Prompt / DeckScript 页面按钮与 CSS ?v=）。
'use strict';
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const accounts = require('../voice2md/accounts.js');

const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const BASE = fs.mkdtempSync(path.join(TMPROOT, 'deck-llm-test-'));
const WORK = path.join(BASE, 'vcsop');
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(BASE, 'config.json');
process.env.MD2MIND_WORK_DIR = WORK;
const KEY = 'sk-deck-llm-0123456789abcdef';

const APPENDIX_D_PLACEHOLDER = '- 实际模型：<你所使用的模型名称与版本，按你所知如实填写；不确定写“未知”，不得编造>';
const C_SAMPLE = [
  '# 测试题目（面向：讲座）',
  '> 来源：a.md ｜ 场景：讲座 ｜ 主线：测试',
  '',
  '## 第 1 章 背景',
  '### 1.1 背景是什么',
  '- 页类型：内容',
  '- 一句话主旨：了解背景',
  '- 要点：',
  '  1. 要点一：说明',
  '  2. 要点二：说明',
  '- 来源：第 1 节',
  '',
].join('\n');

// ───────── Mock OpenAI 兼容服务 ─────────
const hits = [];
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', d => { body += d; });
  req.on('end', () => {
    let j = {}; try { j = JSON.parse(body || '{}'); } catch (_) { j = {}; }
    const u = req.url.split('?')[0];
    hits.push({ method: req.method, url: u, body: j });
    const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.headers.authorization !== 'Bearer ' + KEY) return json(401, { error: { message: 'invalid api key' } });
    if (u.endsWith('/models')) return json(200, { data: [{ id: 'mock-flash', context_length: 131072 }] });
    if (!u.endsWith('/chat/completions')) return json(404, { error: { message: 'not found' } });
    if (!j.stream) return json(200, { model: j.model, choices: [{ message: { content: 'OK' } }] });
    const prompt = (j.messages || []).map(m => String(m && m.content || '')).join('\n');
    let reply = '你好，世界';
    if (/请严格按上面的合并规则/.test(prompt)) reply = '合并结果：正文 + 文末一份附录 D';
    else if (/A_MARK/.test(prompt)) reply = 'a 正文（Mock）\n\n## 附录 D：生成信息（VCSOP 追溯用）\n- 指定模型：未指定\n' + APPENDIX_D_PLACEHOLDER + '\n- 生成日期：2026-12-27\n';
    // SLOW_MARK：约 10 秒才发完（用于“停止 → 服务端任务取消 → 重试不排队”）
    const truncated = /TRUNCATE_MARK/.test(prompt);
    if (truncated) reply = '截断前正文：这是被模型输出上限截断的草稿，不应视为完成。';
    const slow = /SLOW_MARK/.test(prompt);
    if (slow) reply = '慢速内容 '.repeat(400);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    const parts = reply.match(/[\s\S]{1,7}/g) || [];
    let i = 0;
    const timer = setInterval(() => {
      if (i < parts.length) { res.write('data: ' + JSON.stringify({ model: j.model, choices: [{ delta: { content: parts[i] } }] }) + '\n\n'); i++; return; }
      clearInterval(timer);
      res.write('data: ' + JSON.stringify({ model: j.model, choices: [{ delta: {}, finish_reason: truncated ? 'length' : 'stop' }], usage: { prompt_tokens: 10, completion_tokens: truncated ? (j.max_tokens || 8250) : i, total_tokens: 10 + i } }) + '\n\n');
      res.end('data: [DONE]\n\n');
    }, slow ? 25 : 1);
    res.on('close', () => clearInterval(timer)); // 注意：req 的 close 在请求读完时就触发，要听 res
  });
});
function listen(s) { return new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port))); }

const serverMod = require('../hosts/server.js');
let server = null, port = 0, mp = 0, LR = null;
const realFetch = global.fetch;
function start() { return new Promise((resolve, reject) => { server = serverMod.startServer(0, WORK, { seed: false }); server.once('error', reject); server.once('listening', () => { port = server.address().port; resolve(port); }); }); }
function stop() { return new Promise(resolve => { if (!server) return resolve(); const s = server; server = null; s.close(() => resolve()); s.closeIdleConnections && s.closeIdleConnections(); }); }
const origin = () => 'http://127.0.0.1:' + port;
const post = (p, obj, headers) => fetch(origin() + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', Origin: origin(), 'x-vcsop-api': '1' }, headers || {}), body: JSON.stringify(obj || {}) }).then(async r => ({ status: r.status, text: await r.text() }));
// SSE 客户端（与前端 llmClient.js 相同规则）
function sseEvents(text) {
  const out = [];
  for (const block of String(text).split(/\r?\n\r?\n/)) {
    let ev = 'message'; const data = [];
    for (const line of block.split(/\r?\n/)) {
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) ev = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (data.length) out.push({ event: ev, data: JSON.parse(data.join('\n')) });
  }
  return out;
}
let A = null;

// 页面里的 streamChat 用相对地址 /api/llm/chat；浏览器会自动带同源 Origin，Node fetch 不会 → 测试里补上。
function patchFetch() {
  global.fetch = (u, o) => {
    const oo = Object.assign({}, o || {});
    oo.headers = Object.assign({ Origin: origin() }, oo.headers || {});
    return realFetch(typeof u === 'string' && u.startsWith('/') ? origin() + u : u, oo);
  };
}

before(async () => {
  mp = await listen(mock);
  A = accounts.save(WORK, { kind: 'llm', type: 'deepseek', name: 'Deck Mock', settings: { baseUrl: 'http://127.0.0.1:' + mp + '/v1', model: 'mock-flash', temperature: 0.4 }, secrets: { apiKey: KEY }, setDefault: true }).account;
  await start();
  LR = await import(pathToFileURL(path.join(ROOT, 'src/core/llmRun.js')).href);
});
after(async () => {
  global.fetch = realFetch;
  await stop();
  await new Promise(r => mock.close(r));
  fs.rmSync(BASE, { recursive: true, force: true });
});

// ───────── 纯函数 ─────────
test('D-2 llmRun：账户选择（记住的选择 → 默认 → 首个就绪），未启用/缺凭据不参与；状态文案', () => {
  const L = [
    { id: 'a', name: 'A', enabled: false, ready: true, settings: { model: 'm-a' } },
    { id: 'b', name: 'B', enabled: true, ready: false, settings: { model: 'm-b' } },
    { id: 'c', name: 'C', enabled: true, ready: true, isDefault: true, settings: { model: 'm-c' } },
    { id: 'd', name: 'D', enabled: true, ready: true, settings: {} },
  ];
  assert.strictEqual(LR.pickLlmAccount(L, 'd', 'c').id, 'd', '记住的选择优先');
  assert.strictEqual(LR.pickLlmAccount(L, 'b', 'c').id, 'c', '记住的已停用 → 默认');
  assert.strictEqual(LR.pickLlmAccount(L, 'a', '').id, 'c', '未启用不能选，回退 isDefault');
  assert.strictEqual(LR.pickLlmAccount(L.slice(3), '', '').id, 'd', '都没有默认 → 第一个就绪');
  assert.strictEqual(LR.pickLlmAccount([], '', ''), null);
  assert.strictEqual(LR.accountLabel(L[3]), 'D');
  assert.strictEqual(LR.accountLabel(L[2]), 'C · m-c');
  assert.ok(/未配置文本模型/.test(LR.llmStateText({ accounts: [] })));
  assert.ok(/不允许调用大模型/.test(LR.llmStateText({ accounts: [L[2]], remote: { allowed: false } })));
  assert.strictEqual(LR.llmStateText({ accounts: [L[2]], remote: { allowed: true } }), '');
  assert.strictEqual(LR.LLM_ACCOUNT_KEY, 'vcsop.llm.account');
});

test('D-2 分段：a 单段；c 按 part 排序逐段调用，多段才追加“合并”阶段；合并消息带各段原文且要求只合并不改写', () => {
  assert.deepStrictEqual(LR.buildAStages('  ', 't'), []);
  const a = LR.buildAStages('# 提示词 A_MARK', '全量内容脚本 a');
  assert.strictEqual(a.length, 1); assert.strictEqual(a[0].kind, 'a'); assert.strictEqual(a[0].messages[0].content, '# 提示词 A_MARK');
  const files = [
    { name: 'b-2.md', part: 2, content: '第二份' },
    { name: 'b-合并.md', part: 0, assemble: true, content: '# 合并指令' },
    { name: 'b-1.md', part: 1, content: '第一份' },
  ];
  const st = LR.buildCStages(files);
  assert.deepStrictEqual(st.map(s => s.kind), ['part', 'part', 'assemble']);
  assert.deepStrictEqual(st.slice(0, 2).map(s => s.file), ['b-1.md', 'b-2.md']);
  const msgs = LR.stageMessages(st[2], ['第一份的输出', '```内\n第二份的输出']);
  assert.ok(Array.isArray(msgs) && msgs.length === 1 && msgs[0].role === 'user', '合并阶段也包装成 messages 数组');
  const merged = msgs[0].content;
  assert.ok(merged.includes('# 合并指令'));
  assert.ok(merged.includes('### 1. b-1.md 的输出') && merged.includes('第一份的输出'));
  assert.ok(merged.includes('### 2. b-2.md 的输出'));
  assert.ok(!merged.includes('```内'), '代码围栏被转义，不会提前结束代码块');
  assert.ok(merged.includes('``\u200b`内'));
  assert.ok(/只按顺序合并、去重、统一编号，\*\*不改写正文内容\*\*/.test(merged) && /文末只保留一份附录 D/.test(merged));
  const one = LR.buildCStages([{ name: 'b-1.md', part: 1, content: '唯一一份' }]);
  assert.deepStrictEqual(one.map(s => s.kind), ['part'], '单段不合并');
  assert.deepStrictEqual(LR.buildCStages([{ name: 'x.md', content: '' }]), []);
  assert.strictEqual(LR.fmtChars(12345), '1.2 万字'); assert.strictEqual(LR.fmtChars(999), '999 字');
});

test('D-2 附录 D：fillActualModel 用 API 返回的模型名替换占位（不靠大模型自报）；checkGenerationInfo 逐项提示', () => {
  const text = 'c 正文\n\n## 附录 D：生成信息（VCSOP 追溯用）\n' + APPENDIX_D_PLACEHOLDER + '\n';
  const f = LR.fillActualModel(text, 'deepseek-chat');
  assert.strictEqual(f.filled, true);
  assert.ok(f.text.includes('- 实际模型：deepseek-chat'));
  assert.ok(!f.text.includes('你所使用的模型名称与版本'));
  assert.strictEqual(LR.fillActualModel(text, '').filled, false, '没有模型名不替换');
  assert.strictEqual(LR.fillActualModel('没有附录 D 的正文', 'm').filled, false);
  const filledByLlm = '## 附录 D：生成信息\n- 实际模型：DeepSeek V4\n';
  assert.strictEqual(LR.fillActualModel(filledByLlm, 'm').filled, false, '大模型已填写 → 原样保留');
  assert.strictEqual(LR.checkGenerationInfo(text, false).ok, false);
  assert.ok(LR.checkGenerationInfo(text, false).notes[0].includes('尖括号占位'));
  const c1 = LR.checkGenerationInfo(f.text, true);
  assert.strictEqual(c1.ok, true); assert.ok(c1.notes[0].includes('已用 API 返回的模型名填入'));
  assert.ok(LR.checkGenerationInfo('普通正文', false).notes[0].includes('没有“附录 D'));
  assert.strictEqual(LR.checkGenerationInfo('## 附录 D：生成信息\n- 实际模型：\n', false).ok, true);
});

// ───────── runStages 端到端（真实 /api/llm/chat） ─────────
test('D-2 runStages：a 单段流式（chunk 回调拼接、done 模型与记录）；c 多段 + 合并阶段收到前面各段输出；续跑复用前段结果；中止', async () => {
  patchFetch();
  const chunks = [];
  const doneStages = [];
  const a = LR.buildAStages('# 提示词 A_MARK', 'a');
  const ra = await LR.runStages({ accountId: A.id, kind: 'deck-a', stages: a, onChunk: e => chunks.push(e.text) });
  assert.strictEqual(ra.error, undefined);
  assert.strictEqual(ra.results.length, 1);
  assert.strictEqual(ra.model, 'mock-flash');
  assert.ok(ra.results[0].text.includes('a 正文（Mock）'));
  assert.ok(ra.results[0].record && fs.existsSync(ra.results[0].record), '调用记录在 historylog/llm/');
  assert.ok(ra.results[0].record.split(path.sep).join('/').includes('/historylog/llm/'));
  assert.ok(chunks.length > 1 && chunks[chunks.length - 1].includes('a 正文'), 'onChunk 累计全文');
  assert.ok(!fs.readFileSync(ra.results[0].record, 'utf8').includes(KEY), '记录不含 Key');
  const fa = LR.fillActualModel(ra.results[0].text, ra.model);
  assert.ok(fa.filled && fa.text.includes('- 实际模型：mock-flash'));

  const stages = LR.buildCStages([
    { name: 'b-1.md', part: 1, content: 'C_SAMPLE_MARK 第一份' },
    { name: 'b-2.md', part: 2, content: '第二份' },
    { name: 'b-合并.md', part: 0, assemble: true, content: '# 合并指令' },
  ]);
  const before2 = hits.length;
  const rc = await LR.runStages({ accountId: A.id, kind: 'deck-c', stages, onStage: e => doneStages.push(e.stage.kind) });
  assert.strictEqual(rc.error, undefined);
  assert.strictEqual(rc.results.length, 3);
  assert.deepStrictEqual(doneStages, ['part', 'part', 'assemble']);
  const cReq = hits.slice(before2).filter(h => h.url.endsWith('/chat/completions')).map(h => h.body.messages.map(m => m.content).join('\n'));
  assert.strictEqual(cReq.length, 3);
  assert.ok(cReq[2].includes('# 合并指令') && cReq[2].includes('### 1. b-1.md 的输出') && cReq[2].includes('### 2. b-2.md 的输出') && cReq[2].includes('你好，世界'), '合并请求带前面各段的输出原文');
  assert.strictEqual(rc.results.map(r => r.stage).join('|'), '第 1 / 2 部分（b-1.md）|第 2 / 2 部分（b-2.md）|' + stages[2].title);
  assert.ok(rc.results.every(r => r.record && fs.existsSync(r.record)));

  // 续跑：第 2 段失败后从第 2 段重跑，前段结果原样复用（不再调用）
  const before3 = hits.length;
  const rr = await LR.runStages({ accountId: A.id, kind: 'deck-c', stages, startAt: 2, prevTexts: rc.results.slice(0, 2) });
  assert.strictEqual(rr.error, undefined);
  assert.strictEqual(hits.length - before3, 1, '只调用剩下的一段');
  assert.strictEqual(rr.results[0].text, rc.results[0].text);
  assert.strictEqual(rr.results.length, 3);

  // 中止：开始前已 aborted
  const ac = new AbortController(); ac.abort();
  const rx = await LR.runStages({ accountId: A.id, stages, signal: ac.signal });
  assert.strictEqual(rx.cancelled, true);
  assert.strictEqual(rx.results.length, 0);

  // 错误：账户不存在 → 报错并记 failedAt
  const re = await LR.runStages({ accountId: 'nope', stages: a.slice(0, 1) });
  assert.ok(re.error && re.failedAt === 0);
  assert.strictEqual(re.results.length, 0);
});

// 2026-12-27 第 9 批 CDP 发现：前端“停止”只 abort fetch，服务端任务继续跑到结束并占并发位 → 重试排队 39 秒。
test('D-2 停止即取消：中止后服务端任务变 cancelled（不跑完），并发位立即释放，重试马上开始；cancelJob 带同源头', async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const jobsNow = async () => (await (await fetch(origin() + '/api/llm/jobs', { headers: { Origin: origin() } })).json()).jobs;
  const ac = new AbortController();
  const origFetch = global.fetch;
  const p = LR.runStages({ accountId: A.id, kind: 'deck-stop', stages: [{ title: 'slow', messages: [{ role: 'user', content: 'SLOW_MARK 提示' }] }], signal: ac.signal });
  await sleep(400);
  ac.abort();
  const r = await p;
  assert.strictEqual(r.cancelled, true);
  assert.strictEqual(r.results.length, 0, '中止的段不算完成');
  // 等待取消生效（前端 cancelJob + 服务端 res close 双保险，任一即可）
  let job = null;
  for (let i = 0; i < 40; i++) {
    const list = await jobsNow();
    job = list.find(x => x.kind === 'deck-stop');
    if (job && job.status !== 'running' && job.status !== 'queued') break;
    await sleep(100);
  }
  assert.ok(job, '有任务记录');
  assert.strictEqual(job.status, 'cancelled', '服务端任务被取消，而不是跑完变 done：' + job.status);
  assert.ok((job.outputChars || 0) < 3000, '没有跑完全部内容（输出 ' + job.outputChars + ' 字）');

  // 重试：立即开始并完成（并发 1，若旧任务仍占位则这里会等 10 秒以上 → 超时失败）
  const t0 = Date.now();
  const rr = await LR.runStages({ accountId: A.id, kind: 'deck-retry', stages: LR.buildAStages('# 提示词 A_MARK', 'a') });
  assert.strictEqual(rr.error, undefined);
  assert.ok(Date.now() - t0 < 3000, '重试没有排队：' + (Date.now() - t0) + ' ms');

  // cancelJob：POST {jobId} + x-vcsop-api:1（同源 Origin 由浏览器补，测试里补）；任务不存在 → false
  const calls = [];
  global.fetch = (u, o) => { calls.push({ u: String(u), o: o || {} }); return realFetch(typeof u === 'string' && u.startsWith('/') ? origin() + u : u, Object.assign({}, o || {}, { headers: Object.assign({ Origin: origin() }, (o && o.headers) || {}) })); };
  assert.strictEqual(await LR.cancelJob('llm-nope0000'), false);
  assert.strictEqual(calls[0].u, '/api/llm/cancel');
  assert.strictEqual(calls[0].o.method, 'POST');
  assert.strictEqual(calls[0].o.headers['x-vcsop-api'], '1');
  assert.deepStrictEqual(JSON.parse(calls[0].o.body), { jobId: 'llm-nope0000' });
  assert.strictEqual(await LR.cancelJob(''), false);
  assert.strictEqual(calls.length, 1, '没有 jobId 不发请求');
  global.fetch = origFetch;
});

test('截断保护：保留 finish_reason=length，c 分段显式请求 32768 输出上限，失败不追加 results', async () => {
  assert.strictEqual(LR.buildCStages([{ name: 'part.md', content: 'x' }], null)[0].maxTokens, 32768);
  const jobsNow = async () => (await (await fetch(origin() + '/api/llm/jobs', { headers: { Origin: origin() } })).json()).jobs;
  const completed = [];
  const p = LR.runStages({ accountId: A.id, kind: 'deck-c', stages: LR.buildCStages([{ name: 'part.md', content: 'TRUNCATE_MARK' }], null),
    onStageDone: d => completed.push(d) });
  const r = await p;
  assert.match(r.error, /输出上限|截断|未完成/);
  assert.strictEqual(r.failedAt, 0);
  assert.strictEqual(r.results.length, 0);
  assert.strictEqual(completed.length, 0);
  assert.ok(r.partialText.includes('截断前正文'), '失败前的正文必须保留可导出/重试');
  const jobs = await jobsNow();
  const j = jobs.find(x => x.kind === 'deck-c' && x.status === 'error');
  assert.ok(j);
  assert.strictEqual(j.finishReason, 'length');
  assert.strictEqual(j.truncated, true);
  assert.strictEqual(j.maxTokens, 32768);
  assert.ok(fs.readFileSync(j.record, 'utf8').includes('finish_reason=length'), '调用记录应保留可诊断的完成原因');
  // 无显式输出上限：不猜测服务端是否截断，stop 的普通回复不受影响
  const normal = await LR.runStages({ accountId: A.id, kind: 'deck-normal', stages: LR.buildAStages('普通测试') });
  assert.strictEqual(normal.error, undefined);
  assert.strictEqual(normal.results.length, 1);
});

// ───────── HTTP /api/deckscript/output ─────────
test('D-2 HTTP /api/deckscript/output：a→historylog/a、c→deckscript/history/c/<runId>（2026-12-28 第 12 批）；默认名、名字清洗、不覆盖 -2、记录末尾追加“已保存为”、非法记录忽略、400/413', async () => {
  const root = path.join(WORK, 'historylog', 'a');
  const croot = path.join(WORK, 'deckscript', 'history', 'c');
  const r1 = await post('/api/deckscript/output', { kind: 'a', base: '讲座 01', content: 'a 内容' });
  assert.strictEqual(r1.status, 200);
  const j1 = JSON.parse(r1.text);
  assert.ok(j1.ok && /^讲座-01-全量内容-\d{8}-\d{6}\.md$/.test(j1.file.name), j1.file && j1.file.name);
  assert.strictEqual(path.join(j1.file.path), path.join(root, j1.file.name).split(path.sep).join('/').replace(/\//g, path.sep));
  assert.ok(fs.existsSync(j1.file.path) && fs.readFileSync(j1.file.path, 'utf8') === 'a 内容');
  assert.strictEqual(j1.file.rel, 'historylog/a/' + j1.file.name);
  assert.deepStrictEqual(fs.readdirSync(root).filter(n => /\.tmp-/.test(n)), [], '临时文件已改名，无残留');

  const r2 = await post('/api/deckscript/output', { kind: 'c', base: '../x:y?', name: '..\\..\\evil:na?me', content: 'c 内容' });
  const j2 = JSON.parse(r2.text);
  assert.strictEqual(j2.kind, 'c'); assert.strictEqual(j2.file.name, 'evilname.md', '只取 basename 并去掉非法字符');
  assert.ok(j2.runId && /^\d{8}-\d{6}-[0-9a-f]{6}$/.test(j2.runId), '没有 runId 时新建一个');
  assert.strictEqual(path.dirname(j2.file.path), path.join(croot, j2.runId).split(path.sep).join('/'));
  assert.strictEqual(j2.file.rel, 'deckscript/history/c/' + j2.runId + '/evilname.md');
  // runId 只认已存在 run 记录（generate 写的）；没有记录 → 新建文件夹，旧文件夹里的同名文件不受影响
  const j2b = JSON.parse((await post('/api/deckscript/output', { kind: 'c', runId: j2.runId, name: 'evil:na?me', content: 'c 2' })).text);
  assert.notStrictEqual(j2b.runId, j2.runId, '没有 run 记录的 runId 不复用');
  assert.strictEqual(j2b.file.name, 'evilname.md');
  assert.strictEqual(fs.readFileSync(j2.file.path, 'utf8'), 'c 内容', '旧文件夹同名文件不覆盖');
  const j3 = JSON.parse((await post('/api/deckscript/output', { kind: 'c', content: 'c 默认名' })).text);
  assert.ok(/^未命名-面向对象内容-\d{8}-\d{6}\.md$/.test(j3.file.name));

  // 记录：合法的 historylog/llm 记录追加引用；不在该目录 / 不存在的忽略
  const chat = await post('/api/llm/chat', { accountId: A.id, kind: 'deck-a', messages: [{ role: 'user', content: 'ping' }] });
  assert.strictEqual(chat.status, 200);
  const rec = sseEvents(chat.text).find(e => e.event === 'done').data;
  const r4 = await post('/api/deckscript/output', { kind: 'a', base: 'ref', content: '带记录', meta: { model: 'mock-flash', records: [rec.record, path.join(WORK, 'config.json'), path.join(WORK, 'historylog', 'llm', 'nope.md'), path.join(BASE, 'x.md')] } });
  const j4 = JSON.parse(r4.text);
  assert.strictEqual(j4.records.length, 1, '只接受 historylog/llm 与 deckscript/history/llm 下存在的记录');
  const rt = fs.readFileSync(rec.record, 'utf8');
  assert.ok(rt.includes('本记录的输出已保存为：`' + j4.file.rel + '`（全量内容脚本 a）'), rt.slice(-200));
  // deck-c 记录（deckscript/history/llm/）也可按相对路径引用；路径在数据目录外的忽略
  const chatC = await post('/api/llm/chat', { accountId: A.id, kind: 'deck-c', messages: [{ role: 'user', content: 'ping c' }] });
  const recC = sseEvents(chatC.text).find(e => e.event === 'done').data;
  assert.ok(recC.record.split(path.sep).join('/').includes('/deckscript/history/llm/'), 'deck-c 记录写 deckscript/history/llm/');
  const relC = recC.record.slice(WORK.length + 1).split(path.sep).join('/');
  const r5 = await post('/api/deckscript/output', { kind: 'a', base: 'refc', content: '带 c 记录', meta: { records: [relC, 'historylog/../../x.md', 'deckscript/scenarios/nope.md'] } });
  const j5 = JSON.parse(r5.text);
  assert.strictEqual(j5.records.length, 1, '相对数据目录的 deckscript/history/llm 记录也接受');
  assert.ok(fs.readFileSync(recC.record, 'utf8').includes('（全量内容脚本 a）'));

  const e1 = await post('/api/deckscript/output', { kind: 'a', content: '   ' });
  assert.strictEqual(e1.status, 400);
  const e2 = await post('/api/deckscript/output', { kind: 'a', content: 'x'.repeat(6 * 1024 * 1024 + 1) });
  assert.strictEqual(e2.status, 413);
});

test('D-2 HTTP /api/slide/parse：{text} 直接解析（不落盘、source 带名字），文件模式仍可用', async () => {
  const r = await post('/api/slide/parse', { text: C_SAMPLE, name: 'c（大模型生成，未保存）' });
  assert.strictEqual(r.status, 200);
  const j = JSON.parse(r.text);
  assert.strictEqual(j.ok, true);
  assert.strictEqual(j.stats.chapters, 1);
  assert.ok(j.stats.pages >= 1 && Array.isArray(j.diagnostics));
  assert.strictEqual(j.source.name, 'c（大模型生成，未保存）');
  assert.ok(!fs.existsSync(path.join(WORK, 'deckscript', 'c（大模型生成，未保存）')), '文本模式不写文件');
  const root = path.join(WORK, 'deckscript');
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'c-file.md'), C_SAMPLE);
  const j2 = JSON.parse((await post('/api/slide/parse', { dir: root.split(path.sep).join('/'), rel: 'c-file.md' })).text);
  assert.strictEqual(j2.ok, true); assert.strictEqual(j2.source.name, 'c-file.md');
});

// ───────── 前端静态装配 ─────────
test('D-2 前端：Prompt 页“导出提示词（a.md）/ 调用大模型生成 a.md / 文本模型”；DeckScript 页“调用大模型生成 c”+ Slide 解析；共用 llmRun；CSS ?v= 已升级', () => {
  const html = R('prompt-optimization.html');
  for (const k of ['id="deckLlmAccount"', 'id="deckExportPrompt"', 'id="deckLlmGenerate"', 'id="deckLlmBox"', 'id="deckLlmStop"', 'id="deckLlmRetry"', 'id="deckLlmSave"', 'id="deckLlmClose"', 'id="deckLlmText"', '导出提示词（a.md）', '调用大模型生成 a.md']) assert.ok(html.includes(k), k);
  assert.ok(/styles\/prompt-optimization\.css\?v=2026122802/.test(html));
  const out = R('src/pages/prompt-optimization/deckOutput.js');
  assert.ok(/from '\.\.\/\.\.\/core\/llmRun\.js'/.test(out) && /buildAStages\(/.test(out) && /fillActualModel\(/.test(out) && /checkGenerationInfo\(/.test(out));
  assert.ok(/'\/api\/deckscript\/output'/.test(out) && /kind: 'a'/.test(out) && /'UPDATE_JOURNAL'/.test(out));
  assert.ok(/deckExportPrompt/.test(out) && /deckLlmGenerate/.test(out) && /deckLlmAccount/.test(out));
  assert.ok(/resetPreviewState\(\)[\s\S]{0,200}closeLlmBox\(\)/.test(out), '重新生成时收起上一轮的大模型区');
  const ds = R('deckscript.html');
  for (const k of ['id="dsLlmAccount"', 'id="dsLlmGenC"', 'id="dsLlmBox"', 'id="dsLlmSaveC"', 'id="dsLlmClose"', 'id="dslStop"', 'id="dslRetry"', 'id="dslSave"', '调用大模型生成 c']) assert.ok(ds.includes(k), k);
  assert.ok(/styles\/deckscript\.css\?v=2026122814/.test(ds) && /styles\/prompt-optimization\.css\?v=2026122802/.test(ds));
  const ed = R('src/pages/deckscript/editor.js');
  assert.ok(/core\/llmRun\.js/.test(ed) && /buildCStages\(/.test(ed) && /'\/api\/slide\/parse'/.test(ed) && /kind: 'c'/.test(ed) && /loadTree\(\)/.test(ed));
  assert.ok(/initLlmC\(\);/.test(ed) && /updateLlmControls\(\)/.test(ed) && /closeLlmBox\(\)/.test(ed));
  assert.ok(/\$\('dsLlmSaveC'\)[\s\S]{0,40}addEventListener\('click', \(\) => saveLlmC\(\)\)/.test(ed), '①保存 c 按钮必须有点击绑定，不能只改 disabled/文案');
  assert.ok(/from '\.\/tree\.js'/.test(ed) && /updateStats, loadTree/.test(ed));
  const css = R('styles/deckscript.css');
  for (const k of ['.ds-llm-box', '.ds-llm-head', '.ds-llm-diag', '.ds-llm-text', '.ds-preview-actions .ds-llm-state']) assert.ok(css.includes(k), k);
  assert.ok(R('styles/prompt-optimization.css').includes('.deck-llm-box'));
  for (const f of ['slide.html', 'voice2md.html']) {
    const h = R(f);
    assert.ok(/styles\/prompt-optimization\.css\?v=2026122802/.test(h) && /styles\/deckscript\.css\?v=2026122814/.test(h), f);
  }
  const srv = R('hosts/server.js');
  assert.ok(srv.includes("'/api/deckscript/output'") && /SlideStore\.parseText\(data\.text/.test(srv));
});

test('2026-12-29 第 20 批：b 保存摘要单行，信息图标悬浮完整文件名/路径；空消息和错误正确清空', () => {
  const vm = require('node:vm');
  const src = R('src/pages/deckscript/editor.js');
  const fn = src.slice(src.indexOf('function setPreviewMsg('), src.indexOf('// 2026-12-27 第 9 批后追加（Q11-1 C / Q11-7）'));
  assert.ok(fn.length > 0, 'setPreviewMsg 源码存在');
  const mk = () => ({ textContent: '', title: '', hidden: false, dataset: {}, attrs: {}, classList: { isErr: false, toggle(k, v) { this.isErr = v; } }, setAttribute(k, v) { this.attrs[k] = v; } });
  const els = { dsPreviewMsg: mk(), dsOpsMsg: mk(), dsPreviewInfo: mk() };
  const ctx = vm.createContext({ $: id => els[id] });
  vm.runInContext(fn + '\nglobalThis.setPreviewMsg = setPreviewMsg;', ctx);
  const detail = '已保存：讲座-part1of2.md、讲座-part2of2.md、讲座-assemble.md → D:/github-code/vcsop/VibeCodingSOP/vcsop/deckscript/history/b/20261229-000723-ad7a32';
  ctx.setPreviewMsg('已保存 3 个文件', false, detail);
  for (const id of ['dsPreviewMsg', 'dsOpsMsg']) {
    assert.strictEqual(els[id].textContent, '已保存 3 个文件');
    assert.ok(!els[id].textContent.includes('讲座'), '文件名和目录不进入可见状态行');
    assert.strictEqual(els[id].title, detail, '完整信息保留给鼠标悬停');
  }
  assert.strictEqual(els.dsPreviewInfo.hidden, false);
  assert.strictEqual(els.dsPreviewInfo.dataset.tip, detail);
  assert.strictEqual(els.dsPreviewInfo.attrs['aria-label'], '查看信息：已保存 3 个文件');
  ctx.setPreviewMsg('保存失败：内容为空', true);
  assert.strictEqual(els.dsPreviewMsg.classList.isErr, true);
  assert.strictEqual(els.dsPreviewInfo.dataset.tip, '保存失败：内容为空');
  ctx.setPreviewMsg('');
  assert.strictEqual(els.dsPreviewInfo.hidden, true);
  assert.strictEqual(els.dsPreviewInfo.dataset.tip, '');
  const html = R('deckscript.html');
  assert.match(html, /id="dsPreviewInfo"[^>]*hidden[^>]*><img src="assets\/icon-info.png"/);
  const actions = html.slice(html.indexOf('class="ds-preview-actions"'));
  assert.ok(actions.indexOf('class="ds-preview-msg-wrap"') < actions.indexOf('class="fw-spacer"'), '信息区域左对齐');
  assert.match(src, /setPreviewMsg\('已保存 ' \+ S\.lastFiles\.length \+ ' 个文件', false,/);
  assert.match(src, /infoTimer = setTimeout\(showInfo, 350\)/);
  assert.match(src, /info\.addEventListener\('focus', showInfo\)/);
  const css = R('styles/deckscript.css');
  assert.match(css, /\.ds-preview-msg-wrap \{[^}]*order: -1/);
  assert.match(css, /\.ds-preview-msg-wrap \.ds-muted \{[^}]*white-space: nowrap[^}]*text-overflow: ellipsis/);
  assert.match(css, /\.ds-preview-info \{[^}]*width: 20px; height: 20px/);
  assert.match(css, /\.ds-preview-info\[hidden\] \{ display: none; \}/);
});
