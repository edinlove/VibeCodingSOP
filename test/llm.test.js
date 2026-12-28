// 2026-12-27 第 8 批（阶段 D：D-1 文本模型接入 + D-4 长文分段与任务底层）测试。
// 全部使用本地 Mock OpenAI 兼容服务（/v1/models、/v1/chat/completions 流式与非流式），不访问公网、不产生费用。
// 覆盖：预设与思考/温度策略、GLM/Kimi 400 参数降级、IP 分类与三档远程策略、账户规范化与掩码、分段逐字还原、
// 阈值（上下文 50% / 60000 兜底）、HTTP：status/config/jobs/models/test/chat SSE/cancel/远程 403、记录文件不含 Key、前端静态装配。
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
const net = require('../voice2md/net.js');
const presets = require('../voice2md/providers/llm-presets.js');
const llmOpenai = require('../voice2md/providers/llm-openai.js');
const split = require('../voice2md/llm-split.js');
const accounts = require('../voice2md/accounts.js');

const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const BASE = fs.mkdtempSync(path.join(TMPROOT, 'llm-test-'));
const WORK = path.join(BASE, 'vcsop');
const HIST = path.join(WORK, 'historylog');
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(BASE, 'config.json');
process.env.MD2MIND_WORK_DIR = WORK;
const KEY = 'sk-llm-test-0123456789abcdef';

// ───────── Mock OpenAI 兼容服务 ─────────
const hits = [];
let hangCloseAt = 0;
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', d => { body += d; });
  req.on('end', () => {
    let j = {}; try { j = JSON.parse(body || '{}'); } catch (_) { j = {}; }
    const u = req.url.split('?')[0];
    hits.push({ method: req.method, url: u, auth: req.headers.authorization || '', body: j });
    const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (!req.headers.authorization || req.headers.authorization !== 'Bearer ' + KEY) return json(401, { error: { message: 'invalid api key' } });
    if (u.endsWith('/models')) return json(200, { data: [{ id: 'mock-pro', context_length: 131072 }, { id: 'mock-flash' }] });
    if (!u.endsWith('/chat/completions')) return json(404, { error: { message: 'not found' } });
    // 参数降级：Kimi 温度固定 1.0（传值 400）；GLM-5.x 不能 thinking disabled（400）
    if (/^kimi-k3/.test(j.model) && j.temperature !== undefined) return json(400, { error: { message: 'temperature must be 1.0 for kimi-k3 models', type: 'invalid_request_error' } });
    if (/^GLM-5\./.test(j.model) && j.thinking && j.thinking.type === 'disabled') return json(400, { error: { message: 'thinking.type disabled is not supported for GLM-5.x', type: 'invalid_request_error' } });
    if (j.model === 'no-temp' && j.temperature !== undefined) return json(400, { error: { message: 'Unsupported value: temperature' } });
    if (j.model === 'no-think' && (j.thinking || j.reasoning_effort)) return json(422, { error: { message: 'unknown parameter thinking' } });
    if (j.model === 'hang') { hangCloseAt = Date.now(); req.on('close', () => {}); return; } // 不响应，测超时
    if (!j.stream) return json(200, { model: j.model, choices: [{ message: { content: 'OK' } }], usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 } });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    const parts = j.model === 'slow' ? Array.from({ length: 40 }, (_, i) => String(i)) : ['你好', '，世界'];
    let i = 0;
    const timer = setInterval(() => {
      if (i < parts.length) {
        const d = j.model === 'slow' ? { choices: [{ delta: { content: parts[i] } }] } : { choices: [{ delta: { content: parts[i] } }] };
        res.write('data: ' + JSON.stringify(d) + '\n\n'); i++; return;
      }
      clearInterval(timer);
      res.write('data: ' + JSON.stringify({ choices: [], usage: { prompt_tokens: 9, completion_tokens: i, total_tokens: 9 + i } }) + '\n\n');
      res.end('data: [DONE]\n\n');
    }, j.model === 'slow' ? 120 : 5);
    // 注意：Node 16+ 的 req 'close' 在请求读完时就会触发（不是断开连接），要监听 res 的 close
    res.on('close', () => clearInterval(timer));
  });
});
function listen(s) { return new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port))); }

const serverMod = require('../hosts/server.js');
let server = null, port = 0, mp = 0;
function start() { return new Promise((resolve, reject) => { server = serverMod.startServer(0, WORK, { seed: false }); server.once('error', reject); server.once('listening', () => { port = server.address().port; resolve(port); }); }); }
function stop() { return new Promise(resolve => { if (!server) return resolve(); const s = server; server = null; s.close(() => resolve()); s.closeIdleConnections && s.closeIdleConnections(); }); }
const origin = () => 'http://127.0.0.1:' + port;
const get = (p, headers) => fetch(origin() + p, { headers: headers || {} }).then(async r => ({ status: r.status, text: await r.text() }));
const post = (p, obj, headers) => fetch(origin() + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', Origin: origin(), 'x-vcsop-api': '1' }, headers || {}), body: JSON.stringify(obj || {}) }).then(async r => ({ status: r.status, text: await r.text() }));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// SSE 客户端（与前端 llmClient.js 相同的解析规则）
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
const account = (s) => ({ id: 'acc-x', kind: 'llm', type: s.type || 'deepseek', name: 'Mock', enabled: true, secrets: { apiKey: KEY }, settings: Object.assign({ baseUrl: 'http://127.0.0.1:' + mp + '/v1', model: 'mock-flash' }, s.settings || {}) });
let A = null;

before(async () => {
  mp = await listen(mock);
  const r = accounts.save(WORK, { kind: 'llm', type: 'deepseek', name: 'DeepSeek 本地Mock', settings: { baseUrl: 'http://127.0.0.1:' + mp + '/v1', model: 'mock-flash', temperature: 0.4, thinking: { mode: 'auto' } }, secrets: { apiKey: KEY }, setDefault: true });
  A = r.account;
  await start();
});
after(async () => {
  delete process.env.VCSOP_LLM_CLIENT_IP;
  await stop();
  await new Promise(r => mock.close(r));
  fs.rmSync(BASE, { recursive: true, force: true });
});

test('D-1 预设：可用类型（DeepSeek/千问/智谱/Kimi/OpenAI 兼容），Ollama 灰卡；预设 Base URL 与模型', () => {
  const t = presets.LLM_TYPES;
  for (const id of ['deepseek', 'qwen', 'zhipu', 'kimi', 'openai-compatible']) { const x = t.find(y => y.id === id); assert.ok(x && x.available, id + ' 可用'); assert.strictEqual(x.kind, 'llm'); if (x.preset) { assert.ok(/^https:\/\//.test(x.baseUrl), id + ' 预设 Base URL'); assert.ok(x.models.length, id + ' 预设模型列表'); } }
  const o = t.find(y => y.id === 'ollama'); assert.ok(o && !o.available && o.note, 'Ollama 继续灰卡');
  assert.deepStrictEqual(t.filter(x => x.kind !== 'llm'), [], 'LLM_TYPES 只含文本类型');
  assert.ok(t.every(x => x.id !== 'volcengine-seedasr'));
});

test('D-1 思考与温度策略：DeepSeek 关闭思考、GLM-5.x 强制 low、GLM-4.x 可关、Kimi k3.x 不传 temperature', () => {
  assert.deepStrictEqual(presets.thinkingFor('deepseek', 'deepseek-flash', 'auto', '').body, { thinking: { type: 'disabled' } });
  assert.strictEqual(presets.thinkingFor('deepseek', 'deepseek-v4-pro', 'on', 'high').body.thinking.type, 'enabled');
  assert.deepStrictEqual(presets.thinkingFor('zhipu', 'GLM-5.4', 'off', '').body, { reasoning_effort: 'low' });
  assert.ok(presets.isZhipuForcedThinking('GLM-5.3-flash') && !presets.isZhipuForcedThinking('glm-4.7'));
  assert.deepStrictEqual(presets.thinkingFor('zhipu', 'glm-4.7', 'auto', '').body, { thinking: { type: 'disabled' } });
  assert.deepStrictEqual(presets.thinkingFor('kimi', 'kimi-k3.1-pro', 'auto', '').body, { reasoning_effort: 'low' });
  assert.ok(presets.isKimiK3('kimi-k3.1-pro-highspeed') && !presets.isKimiK3('kimi-k2'));
  assert.strictEqual(presets.temperatureFor('kimi', 'kimi-k3.1-pro', 0.4).value, null);
  assert.strictEqual(presets.temperatureFor('deepseek', 'deepseek-flash', 0.4).value, 0.4);
  const b = llmOpenai.buildRequest(account({ type: 'zhipu', settings: { model: 'GLM-5.4', thinking: { mode: 'off' } } }), { messages: [{ role: 'user', content: 'hi' }] });
  assert.strictEqual(b.body.reasoning_effort, 'low'); assert.ok(b.notes.some(n => /GLM-5/.test(n)));
  assert.ok(!('thinking' in b.body));
});

test('D-1 参数降级：Kimi 温度 400、GLM thinking disabled 400 → 省略对应参数后重试成功', async () => {
  // 未知服务拒绝 temperature（400）→ 省略后重试；拒绝 thinking（422）→ 省略思考参数后重试
  const r1 = await llmOpenai.chat({ account: account({ type: 'openai-compatible', settings: { model: 'no-temp', temperature: 0.4 } }), messages: [{ role: 'user', content: 'hi' }], stream: false });
  assert.strictEqual(r1.text, 'OK'); assert.deepStrictEqual(r1.omitted, ['temperature']);
  assert.ok(r1.notes.some(n => /temperature/.test(n)));
  const r3 = await llmOpenai.chat({ account: account({ type: 'zhipu', settings: { model: 'no-think', thinking: { mode: 'on' } } }), messages: [{ role: 'user', content: 'hi' }], stream: false });
  assert.strictEqual(r3.text, 'OK'); assert.ok(r3.omitted.includes('思考参数'));
  const ok0 = await llmOpenai.chat({ account: account({ type: 'kimi', settings: { model: 'kimi-k3', temperature: 0.4 } }), messages: [{ role: 'user', content: 'hi' }], stream: false });
  assert.strictEqual(ok0.text, 'OK', '预设 Kimi 直接省略 temperature，不触发 400');
  const r2 = await llmOpenai.chat({ account: account({ type: 'zhipu', settings: { model: 'GLM-5.4', thinking: { mode: 'off' } } }), messages: [{ role: 'user', content: 'hi' }], stream: false });
  assert.strictEqual(r2.text, 'OK');
  assert.strictEqual(llmOpenai.pickDropFor(400, 'temperature must be 1.0', { temperature: 1 }).label, 'temperature');
  assert.strictEqual(llmOpenai.pickDropFor(400, 'insufficient balance', { temperature: 1 }), null, '错误文字不匹配时不乱删');
  assert.strictEqual(llmOpenai.pickDropFor(500, 'max_tokens too large', { max_tokens: 1 }), null, '只有 400/422 才降级');
  assert.ok(llmOpenai.pickDropFor(400, 'thinking.type disabled is not supported', { reasoning_effort: 1, thinking: 1 }).label);
  assert.ok(llmOpenai.pickDropFor(422, 'max_tokens too large', { max_tokens: 1, stream_options: 1 }).label);
});

test('D-1 网络分类与三档远程策略（Q4 A）：本机总允许；lan 默认；public 默认拒绝、可开', () => {
  const locals = ['192.168.0.37', '10.1.2.3'];
  const cases = [['127.0.0.1', 'loopback'], ['::1', 'loopback'], ['::ffff:192.168.0.37', 'local-ip'], ['192.168.0.50', 'private'], ['172.20.1.1', 'private'], ['172.32.1.1', 'public'], ['100.64.3.2', 'tailscale'], ['100.128.0.1', 'public'], ['203.0.113.9', 'public'], ['fe80::1%en0', 'private'], ['fd7a:115c:a1e0::5', 'tailscale'], ['fd00::5', 'private'], ['2001:db8::1', 'public'], ['', 'loopback']];
  for (const [ip, want] of cases) assert.strictEqual(net.classifyClient(ip, locals), want, ip);
  const ok = (cat, remote) => net.isAllowed(cat, { remote }).allowed;
  assert.ok(ok('loopback', 'local') && ok('local-ip', 'local') && !ok('private', 'local') && !ok('tailscale', 'local') && !ok('public', 'local'));
  assert.ok(ok('private', 'lan') && ok('tailscale', 'lan') && !ok('public', 'lan'));
  assert.ok(ok('public', 'public'));
  assert.strictEqual(net.normalizeLlmConfig({}).remote, 'lan', '默认档位 lan');
  assert.strictEqual(net.normalizeLlmConfig({ remote: 'x' }).remote, 'lan');
  assert.strictEqual(net.normalizeLlmConfig({ segmentChars: 1 }).segmentChars, 5000);
  assert.strictEqual(net.normalizeLlmConfig({ segmentChars: 9e9 }).segmentChars, 400000);
  assert.strictEqual(net.normalizeLlmConfig({ concurrency: 9 }).concurrency, 4);
});

test('D-4 分段：按段落/句子切、逐字还原；阈值 = 上下文 × 0.5 换算字符，无上下文用 60000 兜底', () => {
  const text = '# 标题\n\n' + '第一段。'.repeat(300) + '\n\n## 二\n' + '第二段句子。'.repeat(400) + '\n\n' + 'x'.repeat(3000);
  for (const limit of [500, 1500, 60000]) {
    const segs = split.splitText(text, limit);
    assert.strictEqual(segs.map(s => s.text).join(''), text, '逐字还原 ' + limit);
    assert.deepStrictEqual(segs.map((s, i) => s.index === i + 1), segs.map(() => true));
    assert.ok(segs.length === 1 || segs.slice(0, -1).every(s => s.chars <= limit * 1.05), '每段不超过阈值（超长无标点的行除外）');
  }
  const long = 'y'.repeat(5000);
  assert.ok(split.splitText(long, 1000).length >= 5, '超长无标点段落强制切分');
  assert.deepStrictEqual(split.splitText('', 1000), []);
  assert.strictEqual(split.segmentLimit({ segmentChars: 60000, contextRatio: 0.5 }, 0), 60000);
  assert.strictEqual(split.segmentLimit({ segmentChars: 60000, contextRatio: 0.5 }, 128000), 91428);
  assert.strictEqual(split.segmentLimit({ segmentChars: 60000 }, 1e9), 400000);
});

test('D-1 账户规范化：llm 设置字段（temperature 可空 [0,2)、maxTokens 可空、thinking、contextTokens），缺 Key 提示', () => {
  const s = accounts.save(WORK, { kind: 'llm', type: 'openai-compatible', name: '自定义', settings: { baseUrl: 'http://x/v1', model: 'm', temperature: '', maxTokens: '200', thinking: { mode: 'x', effort: 'y' }, contextTokens: 64000 }, secrets: { apiKey: KEY } }).account;
  assert.strictEqual(s.settings.temperature, null); assert.strictEqual(s.settings.maxTokens, 200);
  assert.deepStrictEqual(s.settings.thinking, { mode: 'auto', effort: '' }); assert.strictEqual(s.settings.contextTokens, 64000);
  const bad = accounts.save(WORK, { kind: 'llm', type: 'openai-compatible', name: '温度越界', settings: { baseUrl: 'http://x/v1', model: 'm', temperature: 2.5 } }).account;
  assert.strictEqual(bad.settings.temperature, null);
  const miss = accounts.missing(accounts.read(WORK).data.accounts.find(a => a.id === bad.id));
  assert.ok(miss.some(x => /Key/.test(x)), '缺 Key 时 missing 含 Key：' + miss.join('、'));
  assert.throws(() => accounts.save(WORK, { kind: 'llm', type: 'ollama', name: 'O', settings: {} }), /暂未启用/);
  accounts.remove(WORK, s.id, s.name); accounts.remove(WORK, bad.id, bad.name);
});

test('D-1 SSE 解析（前端 llmClient.sseParser 实际执行）：分块到达、注释 ping、多行 data、末尾无空行', async () => {
  const tmp = path.join(os.tmpdir(), 'vcsop-llmclient-' + process.pid + '.mjs');
  fs.copyFileSync(path.join(ROOT, 'src/pages/main/llmClient.js'), tmp);
  try {
    const m = await import(pathToFileURL(tmp).href);
    const p = m.sseParser(); const got = [];
    got.push(...p.push('event: remote\ndata: {"a"'));
    got.push(...p.push(':1}\n\n: ping\n\nevent: chunk\ndata: {"text":"你"}\n\n'));
    got.push(...p.push('event: done\ndata: {"x":1}\n'));
    got.push(...p.end());
    assert.deepStrictEqual(got.map(e => e.event), ['remote', 'chunk', 'done']);
    assert.strictEqual(got[0].data.a, 1); assert.deepStrictEqual(got[1].data, { text: '你' }); assert.strictEqual(got[2].data.x, 1);
    const q = m.sseParser(); assert.deepStrictEqual(q.push('data: a\ndata: b\n\n'), [{ event: 'message', data: null, raw: 'a\nb' }], '多行 data 合并，非 JSON 不抛错');
  } finally { fs.unlinkSync(tmp); }
  assert.ok(/function sseLine/.test(R('voice2md/providers/llm-openai.js')), '服务端也有 SSE 行解析');
});

test('D-1 HTTP：status/config/jobs；GET 无明文 Key；写接口需 x-vcsop-api', async () => {
  const st = await get('/api/llm/status');
  assert.strictEqual(st.status, 200);
  const s = JSON.parse(st.text);
  assert.ok(!st.text.includes(KEY), 'status 不含 Key 明文');
  assert.ok(!JSON.stringify(s.accounts).includes(KEY));
  assert.strictEqual(s.remote.category, 'loopback'); assert.ok(s.remote.allowed);
  assert.ok(s.config.segmentChars >= 5000);
  assert.ok(s.presets.find(p => p.id === 'ollama' && !p.available) && s.presets.find(p => p.id === 'deepseek' && p.available));
  const acc = await get('/api/accounts');
  assert.ok(!acc.text.includes(KEY), 'GET /api/accounts 不含 Key 明文');
  const noHdr = await post('/api/llm/config', { remote: 'lan' }, { 'x-vcsop-api': '' });
  assert.ok(noHdr.status === 403, '缺 x-vcsop-api 拒绝，实际 ' + noHdr.status);
  const c = await post('/api/llm/config', { remote: 'lan', segmentChars: 80000, timeoutSeconds: 120 });
  assert.strictEqual(c.status, 200); assert.strictEqual(JSON.parse(c.text).config.segmentChars, 80000);
  const raw = JSON.parse(fs.readFileSync(accounts.paths(WORK).file, 'utf8'));
  assert.ok(raw.llm && raw.llm.segmentChars === 80000, 'llm 配置写 accounts.json 顶层');
  assert.ok(fs.existsSync(path.join(WORK, 'backups', 'api')), '写配置前备份到 backups/api/');
  const jobs = JSON.parse((await get('/api/llm/jobs?limit=5')).text);
  assert.ok(Array.isArray(jobs.jobs));
});

test('D-1 HTTP：获取模型列表（带 context_length）、测试连接（非流式，记录状态）', async () => {
  const m = await get('/api/llm/models?accountId=' + A.id);
  assert.strictEqual(m.status, 200);
  const mj = JSON.parse(m.text);
  assert.deepStrictEqual(mj.models.map(x => x.id), ['mock-pro', 'mock-flash']);
  assert.strictEqual(mj.models[0].context, 131072);
  const t = await post('/api/llm/test', { accountId: A.id });
  assert.strictEqual(t.status, 200);
  assert.ok(JSON.parse(t.text).result.ok, t.text);
  const a = accounts.read(WORK).data.accounts.find(x => x.id === A.id);
  assert.ok(a.status.lastTest && a.status.lastTestOk);
  const h = hits.find(x => x.url.endsWith('/chat/completions') && !x.body.stream);
  assert.strictEqual(h.auth, 'Bearer ' + KEY); assert.ok(h.body.max_tokens === undefined || h.body.max_tokens <= 16, '测试连接用极短 max_tokens');
});

test('D-1 HTTP：流式试调用（SSE remote→queued→start→chunk→usage→done），记录写 historylog/trial（第 12 批起不进 HistoryLog）且不含 Key', async () => {
  const r = await post('/api/llm/chat', { accountId: A.id, kind: 'trial', messages: [{ role: 'user', content: 'ping' }] });
  assert.strictEqual(r.status, 200);
  const ev = sseEvents(r.text);
  assert.deepStrictEqual(ev.map(e => e.event).filter(e => e !== 'chunk'), ['remote', 'queued', 'start', 'usage', 'done']);
  assert.strictEqual(ev.filter(e => e.event === 'chunk').map(e => e.data.text).join(''), '你好，世界');
  const done = ev.find(e => e.event === 'done').data;
  assert.strictEqual(done.text, '你好，世界'); assert.strictEqual(done.usage.total, 11); assert.strictEqual(done.model, 'mock-flash');
  const rec = done.record;
  assert.ok(rec && fs.existsSync(rec), '记录文件存在：' + rec);
  assert.ok(rec.split(path.sep).join('/').includes('/historylog/trial/'), '试调用记录在 <数据目录>/vcsop/historylog/trial/');
  const txt = fs.readFileSync(rec, 'utf8');
  assert.ok(txt.includes('你好，世界') && txt.includes('mock-flash') && txt.includes('## 响应全文'));
  assert.ok(!txt.includes(KEY), '记录不含 Key');
  const jobs = JSON.parse((await get('/api/llm/jobs?limit=10')).text).jobs;
  assert.ok(jobs.find(j => j.id === done.job.id && j.status === 'done'));
});

test('D-1 HTTP：取消（POST /api/llm/cancel）→ SSE error status=cancelled；已结束再取消 404', async () => {
  const slow = accounts.save(WORK, { kind: 'llm', type: 'openai-compatible', name: '慢速', settings: { baseUrl: 'http://127.0.0.1:' + mp + '/v1', model: 'slow' }, secrets: { apiKey: KEY } }).account;
  const r = await fetch(origin() + '/api/llm/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin(), 'x-vcsop-api': '1' }, body: JSON.stringify({ accountId: slow.id, messages: [{ role: 'user', content: 'go' }] }) });
  assert.strictEqual(r.status, 200);
  const reader = r.body.getReader(); const dec = new TextDecoder(); let text = '';
  let jobId = '';
  const t0 = Date.now();
  while (!jobId && Date.now() - t0 < 5000) { const { value } = await reader.read(); text += dec.decode(value, { stream: true }); const m = text.match(/event: start\ndata: ([^\n]+)/); if (m) jobId = JSON.parse(m[1]).job.id; }
  assert.ok(jobId, '收到 start：' + text.slice(0, 200));
  const c = await post('/api/llm/cancel', { jobId });
  assert.strictEqual(c.status, 200); assert.ok(JSON.parse(c.text).ok);
  for (;;) { const { value, done } = await reader.read(); if (done) break; text += dec.decode(value, { stream: true }); }
  const ev = sseEvents(text);
  const err = ev.find(e => e.event === 'error');
  assert.ok(err && err.data.status === 'cancelled', '取消事件：' + JSON.stringify(err));
  assert.ok(!ev.find(e => e.event === 'done'), '取消后不产生 done');
  const again = await post('/api/llm/cancel', { jobId });
  assert.strictEqual(again.status, 404);
  const jobs = JSON.parse((await get('/api/llm/jobs?limit=10')).text).jobs;
  assert.strictEqual(jobs.find(j => j.id === jobId).status, 'cancelled');
  accounts.remove(WORK, slow.id, slow.name);
});

test('D-1 超时：llm-openai.chat 超时抛 504 timeout=true（上游不响应）', async () => {
  const a = account({ settings: { model: 'hang' } });
  await assert.rejects(() => llmOpenai.chat({ account: a, messages: [{ role: 'user', content: 'hi' }], stream: true, timeoutMs: 5000 }), e => e.timeout === true && e.statusCode === 504);
  assert.ok(hangCloseAt > 0);
});

test('D-1 远程访问（Q4 A）：环境变量模拟公网 IP 203.0.113.9 → 默认 lan 拒绝 403；切 public 放行；改回 lan', async () => {
  process.env.VCSOP_LLM_CLIENT_IP = '203.0.113.9';
  try {
    const st = JSON.parse((await get('/api/llm/status')).text);
    assert.strictEqual(st.remote.category, 'public'); assert.strictEqual(st.remote.allowed, false);
    const chat = await post('/api/llm/chat', { accountId: A.id, messages: [{ role: 'user', content: 'x' }] });
    assert.strictEqual(chat.status, 403);
    const j = JSON.parse(chat.text);
    assert.strictEqual(j.error, 'REMOTE_FORBIDDEN'); assert.ok(j.message && j.remote && j.remote.category === 'public');
    const mo = await get('/api/llm/models?accountId=' + A.id);
    assert.strictEqual(mo.status, 403, '获取模型列表也受远程策略约束');
    const t = await post('/api/llm/test', { accountId: A.id });
    assert.strictEqual(t.status, 403);
    assert.strictEqual((await post('/api/llm/config', { remote: 'public' })).status, 200);
    const ok = await post('/api/llm/chat', { accountId: A.id, messages: [{ role: 'user', content: 'x' }] });
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(sseEvents(ok.text).find(e => e.event === 'done').data.text, '你好，世界');
    assert.strictEqual((await post('/api/llm/config', { remote: 'local' })).status, 200);
    assert.strictEqual((await post('/api/llm/chat', { accountId: A.id, messages: [{ role: 'user', content: 'x' }] })).status, 403);
    assert.strictEqual((await post('/api/llm/config', { remote: 'lan' })).status, 200);
  } finally { delete process.env.VCSOP_LLM_CLIENT_IP; }
});

test('D-4 HTTP：/api/llm/split 分段预览（阈值来自模型 contextTokens 或配置），逐字还原', async () => {
  const text = '段落。'.repeat(5000);
  const r = await post('/api/llm/split', { text, accountId: A.id });
  assert.strictEqual(r.status, 200);
  const j = JSON.parse(r.text);
  assert.strictEqual(j.source, 'config'); assert.strictEqual(j.limit, 80000); assert.strictEqual(j.exact, true); assert.strictEqual(j.total, text.length);
  assert.strictEqual(j.segments.length, 1);
  const c = accounts.save(WORK, { kind: 'llm', type: 'openai-compatible', name: '大上下文', settings: { baseUrl: 'http://127.0.0.1:' + mp + '/v1', model: 'm', contextTokens: 128000 }, secrets: { apiKey: KEY } }).account;
  const j2 = JSON.parse((await post('/api/llm/split', { text: 'a'.repeat(100000), accountId: c.id })).text);
  assert.strictEqual(j2.source, 'context'); assert.strictEqual(j2.limit, 91428); assert.strictEqual(j2.segments.length, 2);
  accounts.remove(WORK, c.id, c.name);
});

test('D-1 前端静态装配：文本处理卡片字段、流式调用模块、设置 → 配置“大模型调用”卡片、main.css 版本', () => {
  const h = R('index.html');
  for (const k of ['data-el="llmBody"', 'data-el="asrBody"', 'data-f="llmBaseUrl"', 'data-f="llmModel"', 'data-el="modelsBtn"', 'data-f="temperature"', 'data-f="maxTokens"', 'data-f="thinkMode"', 'data-f="thinkEffort"', 'data-el="ctxInfo"', 'data-el="llmTestBtn"', 'data-f="trialPrompt"', 'data-el="chatBtn"', 'data-el="chatCancel"', 'data-el="splitBtn"', 'data-el="chatOut"', 'data-el="jobs"', 'id="settingsLlm"', 'id="settingsLlmRemote"', 'id="settingsLlmSegment"', 'id="settingsLlmTimeout"', 'id="settingsLlmSaveBtn"', 'id="settingsLlmPublicWarn"', 'historylog/llm/']) assert.ok(h.includes(k), k);
  const a = R('index.html').indexOf('id="settingsSlideDir"'), b = R('index.html').indexOf('id="settingsPlab"');
  assert.ok(R('index.html').indexOf('id="settingsLlm"') > a && R('index.html').indexOf('id="settingsLlm"') < b, '大模型调用卡片在 Slide 目录之后、plab 之前');
  assert.match(h, /styles\/main\.css\?v=2026122801/);
  const api = R('src/pages/main/apiAccounts.js');
  assert.ok(/import \{ streamChat \} from '\.\/llmClient\.js'/.test(api));
  for (const k of ['/api/llm/test', '/api/llm/models?accountId=', '/api/llm/split', '/api/llm/cancel', '/api/llm/jobs?limit=', "kind: 'llm'", '文本处理（文本模型）', '（尚未配置）', 'is-llm-disabled']) assert.ok(api.includes(k), k);
  assert.ok(!/kind: 'asr', type: card\.f\.type\.value/.test(api.replace(/\s+/g, ' ')) || /if \(card\.kind === 'llm'\)/.test(api), 'collect 按 kind 分支');
  const lc = R('src/pages/main/llmClient.js');
  assert.ok(/export function sseParser/.test(lc) && /export async function streamChat/.test(lc) && /x-vcsop-api/.test(lc));
  const s = R('src/pages/main/settings.js');
  assert.ok(/function initLlmConfig/.test(s) && /function loadLlmConfig/.test(s) && /\n    loadLlmConfig\(\)/.test(s) && /initLlmConfig\(\);/.test(s) && /initLlmConfig,/.test(s) && /loadLlmConfig,/.test(s));
  assert.match(s, /x-vcsop-api': '1'/, '设置保存带写接口头');
  const css = R('styles/main.css');
  assert.ok(/\.settings-api-page \.v2m-llm-out/.test(css) && /\.settings-api-page \.v2m-llm-jobs/.test(css) && /#settingsLlm \.v2m-warn-text/.test(css));
  const sv = R('hosts/server.js');
  assert.ok(/getClientIp/.test(sv) && /VCSOP_LLM_CLIENT_IP/.test(sv), 'server 注入 getClientIp（测试/CDP 可模拟远程）');
});
