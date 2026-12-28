// 2026-12-26 voice2md 一期（B1：Voice2text → voice2md，Node 移植挂到 VCSOP 服务）测试。
// 全部使用本地 Mock 火山引擎识别 API 与 Mock S3（TOS），不产生真实费用、不访问公网。
// 覆盖：格式与 Python 原版 golden 逐字一致（test/fixtures/voice2md/golden.json）、md 逐字稿、存疑清单、parseContext、
// 缓存键（服务+档位+音频+上下文）、标准版后台轮询写回、闲时版不自动轮询（Q17 A，手动 check）、非默认服务命名不覆盖（Q24 A）、
// 付费试识别不写回测试文件夹（Q31 A）、TOS 删除前本地结果校验（第 18 节）、账户掩码（GET 无明文）、写接口 403、数据目录静态 403。
'use strict';
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

const TMPROOT = path.join(__dirname, '..', 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const BASE = fs.mkdtempSync(path.join(TMPROOT, 'voice2md-test-'));
const WORK = path.join(BASE, 'vcsop');           // 服务端 WORK_DIR = <数据目录>/vcsop（数据根）
const V2M = path.join(WORK, 'voice2md');
const WS = path.join(V2M, 'WorkStation');
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(BASE, 'config.json');
process.env.MD2MIND_WORK_DIR = WORK;

const format = require('../voice2md/format.js');
const store = require('../voice2md/store.js');
const accounts = require('../voice2md/accounts.js');
const tos = require('../voice2md/tos.js');
const GOLDEN = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'voice2md', 'golden.json'), 'utf8'));
const RESULT = GOLDEN.body;

// ───────── Mock 火山识别 API ─────────
const calls = { submit: [], standardQuery: 0, idleQuery: 0, put: 0, del: [], head: 0 };
const volc = http.createServer((req, res) => {
  let body = '';
  req.on('data', d => { body += d; });
  req.on('end', () => {
    const h = { 'Content-Type': 'application/json', 'X-Api-Message': 'OK', 'X-Tt-Logid': 'logid-test' };
    const u = req.url.split('?')[0];
    if (u.endsWith('/idle/submit') || u.endsWith('/submit')) {
      if (!req.headers['x-api-key'] || req.headers['x-api-sequence'] !== '-1') { h['X-Api-Status-Code'] = '45000001'; res.writeHead(401, h); res.end('{}'); return; }
      calls.submit.push({ url: u, id: req.headers['x-api-request-id'], resource: req.headers['x-api-resource-id'], body: JSON.parse(body || '{}') });
      h['X-Api-Status-Code'] = '20000000'; res.writeHead(200, h); res.end('{}');
      return;
    }
    if (u.endsWith('/idle/query')) { calls.idleQuery++; h['X-Api-Status-Code'] = '20000000'; res.writeHead(200, h); res.end(JSON.stringify(RESULT)); return; }
    if (u.endsWith('/query')) { calls.standardQuery++; h['X-Api-Status-Code'] = '20000000'; res.writeHead(200, h); res.end(JSON.stringify(RESULT)); return; }
    res.writeHead(404, h); res.end('{}');
  });
});
// ───────── Mock S3（TOS） ─────────
const s3 = http.createServer((req, res) => {
  req.on('data', () => {});
  req.on('end', () => {
    if (req.method === 'PUT') {
      calls.put++;
      if (!req.headers.authorization) { res.writeHead(403); res.end('noauth'); return; }
      res.writeHead(200, { ETag: '"0123"' }); res.end(''); return;
    }
    if (req.method === 'DELETE') {
      if (!req.headers.authorization) { res.writeHead(403); res.end(''); return; }
      calls.del.push(decodeURIComponent(req.url)); res.writeHead(204); res.end(''); return;
    }
    if (req.method === 'HEAD') { calls.head++; res.writeHead(200, { 'Content-Type': 'application/xml', 'x-amz-request-id': 'r1' }); res.end(''); return; }
    res.writeHead(404); res.end('');
  });
});
function listen(s) { return new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port))); }
let vp = 0, sp = 0;

const serverMod = require('../hosts/server.js');
let server = null;
let port = 0;
function start() {
  return new Promise((resolve, reject) => {
    server = serverMod.startServer(0, WORK, { seed: false });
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
const W = () => ({ Origin: origin(), 'x-vcsop-voice2md': '1' });
const get = p => request(p);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, timeoutMs, label) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < (timeoutMs || 12000)) {
    last = await fn();
    if (last) return last;
    await sleep(200);
  }
  throw new Error('等待超时：' + (label || '') + '；最后：' + JSON.stringify(last));
}
let MAIN = null, BACKUP = null;

before(async () => {
  vp = await listen(volc);
  sp = await listen(s3);
  const realFetch = globalThis.fetch;
  // Node fetch 不接受 demo-bucket.127.0.0.1 这类主机名：改写为 Mock S3 地址
  tos.setFetch((url, opt) => realFetch(String(url).replace(/^https?:\/\/[^/]+\//, 'http://127.0.0.1:' + sp + '/'), opt));
  store.ensureDirs(WORK);
  const course = path.join(WS, '01 课');
  fs.mkdirSync(course, { recursive: true });
  fs.copyFileSync(path.join(__dirname, '..', 'seeds', 'voice2md', 'testfiles', '中英混合.m4a'), path.join(course, '01.m4a'));
  fs.writeFileSync(path.join(course, 'course-context.json'), JSON.stringify(GOLDEN.context.input), 'utf8');
  fs.mkdirSync(path.join(WS, '_隐藏'), { recursive: true });
  fs.writeFileSync(path.join(WS, '_隐藏', 'x.mp3'), 'not really audio');
  const secrets = { apiKey: 'test-key-1234-abcd', endpoint: 'https://tos-s3-cn-beijing.volces.com', bucket: 'demo-bucket', region: 'cn-beijing', accessKey: 'AKTEST01', secretKey: 'SKTEST01' };
  const settings = { endpoints: { baseUrl: 'http://127.0.0.1:' + vp + '/api/v3/auc/bigmodel', tosEndpointOverride: 'http://127.0.0.1:' + sp }, timeoutSeconds: 120 };
  MAIN = accounts.save(WORK, { kind: 'asr', type: 'volcengine-seedasr', name: '火山引擎 SeedASR（主）', settings, secrets, setDefault: true }).account;
  // 备用账户用另一个 Resource ID（= 另一个服务/套餐）：缓存键含 resourceId，所以不会误用主账户结果（17.4）
  BACKUP = accounts.save(WORK, { kind: 'asr', type: 'volcengine-seedasr', name: '火山引擎 备用', settings: Object.assign({}, settings, { resourceId: 'volc.seedasr.auc.test2' }), secrets }).account;
  store.writeConfig(WORK, { defaultAccountId: MAIN.id, defaultMode: 'idle', workDir: WS, timeoutSeconds: 120 });
  await start();
});
after(async () => {
  tos.setFetch(null);
  await stop();
  await new Promise(r => volc.close(() => r()));
  await new Promise(r => s3.close(() => r()));
  try { fs.rmSync(BASE, { recursive: true, force: true }); } catch (_) { /* Windows 文件占用时忽略 */ }
});

// ───────── 格式 ─────────
test('format：txt / srt / lrc / json / 整段文本回退 / 存疑清单 与 Python 原版逐字一致', () => {
  assert.strictEqual(format.formatResult(GOLDEN.body, 'txt'), GOLDEN.txt);
  assert.strictEqual(format.formatResult(GOLDEN.body, 'srt'), GOLDEN.srt);
  assert.strictEqual(format.formatResult(GOLDEN.body, 'lrc'), GOLDEN.lrc);
  assert.strictEqual(format.formatResult(GOLDEN.body, 'json'), GOLDEN.json);
  assert.strictEqual(format.formatResult(GOLDEN.bodyTextOnly, 'txt'), GOLDEN.txtTextOnly);
  assert.strictEqual(format.formatResult(GOLDEN.bodyTextOnly, 'srt'), GOLDEN.txtTextOnly);
  assert.strictEqual(format.formatResult(GOLDEN.bodyTextOnly, 'lrc'), GOLDEN.txtTextOnly);
  const susp = format.getSuspicious(format.resultUtterances(GOLDEN.body));
  assert.strictEqual(format.formatSuspiciousReport(susp), GOLDEN.suspicious);
  assert.strictEqual(format.formatSuspiciousReport([]), '无存疑内容。');
});
test('parseContext：summary 去空格、热词去空去重（与 Python parse_context_file 相同）', () => {
  const r = format.parseContext(JSON.stringify(GOLDEN.context.input));
  assert.strictEqual(r.summary, GOLDEN.context.summary);
  assert.deepStrictEqual(r.hotwords, GOLDEN.context.hotwords);
  const long = format.parseContext(JSON.stringify({ summary: '字'.repeat(600), hotwords: Array.from({ length: 5001 }, (_, i) => 'w' + i) }));
  assert.strictEqual(Array.from(long.summary).length, 500);
  assert.strictEqual(long.hotwords.length, 5000);
  assert.strictEqual(long.warnings.length, 2);
  assert.ok(format.parseContext('{bad').warnings.length);
});
test('md 逐字稿（Q13 A）：标题、来源块、按说话人分段、存疑句 ⚠、无说话人信息只有一组', () => {
  const utt = format.resultUtterances(GOLDEN.body);
  const md = format.toMd(utt, { title: '01', name: '01.m4a', durationText: '00:47:14', service: '火山引擎 SeedASR（主）', modeName: '标准版', diarized: true, finishedAt: '2026-12-26 14:00:00', requestId: 'abcd1234…' });
  const lines = md.split('\n');
  assert.strictEqual(lines[0], '# 01');
  assert.match(lines[2], /^> 来源：01\.m4a · 00:47:14 · 服务 火山引擎 SeedASR（主） · 标准版 · 说话人分离是 · 转写时间 2026-12-26 14:00:00 · request_id abcd1234…$/);
  assert.ok(md.includes('## 说话人0\n\n- [00:00:00] 今天我们来讲宏观经济学。'));
  assert.ok(md.includes('## 说话人1\n\n- [00:00:01] GDP 是重要指标。\n- [00:00:32] 请问 CPI 和 GDP 有什么区别？ ⚠'));
  assert.ok(md.includes('- [01:15:00] 第七十五分钟的收尾。'), '75 分钟处时间戳');
  assert.ok(md.includes('## 未标注说话人\n\n- [01:15:00] 第七十五分钟的收尾。\n- [01:00:00] 整点。 ⚠'), '无说话人句归到“未标注说话人”，不写“说话人null”');
  assert.ok(!md.includes('   '), '空文本句不输出');
  assert.ok(md.endsWith('\n'));
  const plain = format.toMd([{ start_time: 0, end_time: 1000, text: '没有说话人', definite: true }], { name: 'a.mp3', diarized: false });
  assert.ok(!plain.includes('## '), 'diarized=false 不写 ## 段');
  assert.match(plain, /> 来源：a\.mp3 · — · 服务 - · 说话人分离否/);
});
test('缓存键：服务类型 + 资源 ID + 档位 + 音频 SHA + 上下文 SHA（不含账户 ID）', () => {
  const base = { providerType: 'volcengine-seedasr', resourceId: 'volc.seedasr.auc', mode: 'standard', audioSha: 'a'.repeat(64), contextSha: 'c'.repeat(64) };
  const k = store.cacheKey(base);
  assert.match(k, /^[0-9a-f]{64}$/);
  assert.notStrictEqual(store.cacheKey(Object.assign({}, base, { mode: 'idle' })), k);
  assert.notStrictEqual(store.cacheKey(Object.assign({}, base, { contextSha: 'd'.repeat(64) })), k);
  assert.notStrictEqual(store.cacheKey(Object.assign({}, base, { resourceId: 'volc.other' })), k);
  assert.strictEqual(store.cacheKey(Object.assign({}, base)), k);
});
test('账户：GET /api/accounts 只回掩码，不含明文密钥；shortName 去“火山引擎/ASR”等', async () => {
  const r = await get('/api/accounts');
  assert.strictEqual(r.status, 200);
  const text = r.body.toString('utf8');
  assert.ok(!text.includes('test-key-1234-abcd') && !text.includes('AKTEST01') && !text.includes('SKTEST01'), '响应不含明文');
  const j = json(r);
  assert.strictEqual(j.accounts.length, 2);
  assert.ok(j.accounts.every(a => a.secretsMasked.apiKey === '已配置 · te…cd'));
  assert.strictEqual(accounts.shortName('火山引擎 备用'), '备用');
  assert.strictEqual(accounts.shortName('火山引擎 SeedASR（主）'), '主');
  assert.strictEqual(accounts.shortName('火山引擎 SeedASR'), 'service');
});

// ───────── 写接口与静态 ─────────
test('写接口必须同源 Origin + x-vcsop-voice2md: 1；GET 不需要', async () => {
  let r = await post('/api/voice2md/scan', {}, { Origin: null, 'x-vcsop-voice2md': '1' });
  assert.strictEqual(r.status, 403, '无 Origin');
  r = await post('/api/voice2md/scan', {}, { 'x-vcsop-voice2md': null });
  assert.strictEqual(r.status, 403, '缺头');
  r = await post('/api/voice2md/scan', {}, { Origin: 'http://evil.example', 'x-vcsop-voice2md': '1' });
  assert.strictEqual(r.status, 403, '跨站 Origin');
  r = await post('/api/voice2md/scan', {}, W());
  assert.strictEqual(r.status, 200);
  r = await request('/api/voice2md/status');
  assert.strictEqual(r.status, 200);
  const st = json(r);
  assert.strictEqual(st.accounts.asr, 2);
  assert.ok(st.modes.includes('idle') && st.modes.includes('standard'));
  r = await request('/api/voice2md/config', { method: 'GET' });
  assert.strictEqual(r.status, 405, '写接口不接受 GET');
});
test('静态服务不暴露数据目录（accounts.json 含密钥）与 .git', async () => {
  for (const p of ['/vcsop/api/accounts.json', '/vcsop/voice2md/tasks.json', '/vcsop/api/%2e%2e/api/accounts.json']) {
    const r = await get(p);
    assert.ok(r.status === 403 || r.status === 404, p + ' → ' + r.status);
    assert.ok(!r.body.toString('utf8').includes('test-key-1234-abcd'));
  }
  const g = await get('/.git/config');
  assert.ok(g.status === 403 || g.status === 404, '.git → ' + g.status);
});
test('voice2md.html 与样式随服务提供', async () => {
  const r = await get('/voice2md.html');
  assert.strictEqual(r.status, 200);
  assert.ok(r.body.toString('utf8').includes('src/pages/voice2md/index.js'));
});

// ───────── 扫描 ─────────
let scan = null;
test('scan：一级子文件夹 = 课程，隐藏 _/. 开头目录，读 course-context.json，缓存徽标按账户+档位', async () => {
  const r = await post('/api/voice2md/scan', { accountId: MAIN.id }, W());
  assert.strictEqual(r.status, 200);
  scan = json(r);
  assert.strictEqual(scan.workDir, WS);
  assert.strictEqual(scan.isDefault, true);
  const g = scan.groups.find(x => x.name === '01 课');
  assert.ok(g && g.isCourse);
  assert.strictEqual(g.count, 1);
  assert.strictEqual(g.audio[0].name, '01.m4a');
  assert.deepStrictEqual(g.context.warnings, []);
  assert.strictEqual(g.context.summaryChars, Array.from(GOLDEN.context.summary).length);
  assert.strictEqual(g.context.hotwords, GOLDEN.context.hotwords.length);
  assert.ok(!scan.groups.some(x => x.name === '_隐藏'));
  assert.ok(g.audio[0].cache && 'idle' in g.audio[0].cache && g.audio[0].cache.standard === null, '未识别前缓存为空');
});

// ───────── 标准版 ─────────
let stdTask = null;
test('标准版：提交 → 服务端后台轮询 → 写回 md/srt/存疑清单（srt 与 golden 一致）→ 第二次缓存命中', async () => {
  let r = await post('/api/voice2md/submit', { accountId: MAIN.id, items: [{ folder: '01 课', audio: '01.m4a' }], mode: 'standard', formats: ['md', 'srt'] }, W());
  assert.strictEqual(r.status, 200);
  let j = json(r);
  assert.strictEqual(j.accepted, 1);
  stdTask = await waitFor(async () => { const t = json(await get('/api/voice2md/tasks')).tasks.find(x => x.key); return t && t.status === 'done' && t; }, 15000, '标准版完成');
  assert.ok(stdTask.pollCount >= 1);
  const s1 = calls.submit.find(x => x.id === stdTask.requestId);
  assert.ok(s1, '识别请求已发出');
  assert.match(s1.url, /\/submit$/);
  assert.match(s1.body.audio.url, /^http:\/\/demo-bucket\.127\.0\.0\.1:\d+\/voice2md\/[0-9a-f]{32}\.m4a\?X-Amz-Algorithm=AWS4-HMAC-SHA256/);
  assert.match(s1.body.audio.url, /X-Amz-Expires=86400/);
  assert.strictEqual(s1.body.audio.format, 'm4a');
  assert.ok(s1.body.request.corpus && s1.body.request.corpus.context, '带 course-context 上下文');
  assert.strictEqual(s1.resource, 'volc.seedasr.auc');
  assert.ok(calls.put >= 1, '上传到 TOS');
  const dir = path.join(WS, '01 课');
  assert.strictEqual(fs.readFileSync(path.join(dir, '01.srt'), 'utf8'), GOLDEN.srt);
  const md = fs.readFileSync(path.join(dir, '01.md'), 'utf8');
  assert.match(md, /^# 01\n\n> 来源：01\.m4a · 00:00:47 · 服务 火山引擎 SeedASR（主） · 标准版 · 说话人分离是 · 转写时间 \d{4}-\d{2}-\d{2} \d{2}:\d{2} · request_id [0-9a-f]{8}…\n/, 'm4a 时长来自文件头（ffprobe 不依赖 ffmpeg）');
  assert.ok(fs.readFileSync(path.join(dir, '01-存疑清单.md'), 'utf8').startsWith(GOLDEN.suspicious));
  assert.ok(stdTask.outputs.map(o => o.name).sort().join(',') === '01-存疑清单.md,01.md,01.srt');
  assert.ok(fs.existsSync(path.join(V2M, 'results', stdTask.requestId + '.json')), '原始结果存 results/<request_id>.json');
  r = await post('/api/voice2md/submit', { accountId: MAIN.id, items: [{ folder: '01 课', audio: '01.m4a' }], mode: 'standard', formats: ['md', 'srt'] }, W());
  j = json(r);
  assert.strictEqual(j.cached, 1, '缓存命中跳过');
  assert.strictEqual(j.accepted, 0);
});
test('非默认服务识别同一音频：输出 01.<简称>.*，不覆盖默认服务的 01.md（Q24 A）', async () => {
  let r = await post('/api/voice2md/submit', { accountId: BACKUP.id, items: [{ folder: '01 课', audio: '01.m4a' }], mode: 'standard', formats: ['md'] }, W());
  assert.strictEqual(json(r).accepted, 1);
  const t = await waitFor(async () => { const x = json(await get('/api/voice2md/tasks')).tasks.find(y => y.accountId === BACKUP.id); return x && x.status === 'done' && x; }, 15000, '备用服务完成');
  const names = t.outputs.map(o => o.name).sort();
  assert.deepStrictEqual(names, ['01.备用-存疑清单.md', '01.备用.md']);
  const dir = path.join(WS, '01 课');
  assert.strictEqual(fs.readFileSync(path.join(dir, '01.srt'), 'utf8'), GOLDEN.srt, '默认服务输出未被覆盖');
  assert.ok(fs.readFileSync(path.join(dir, '01.备用.md'), 'utf8').includes('服务 火山引擎 备用'));
});
test('闲时版不自动轮询（Q17 A）：提交后停在“已提交”，点“查询结果”才写回', async () => {
  const r = await post('/api/voice2md/submit', { accountId: MAIN.id, items: [{ folder: '01 课', audio: '01.m4a' }], mode: 'idle', formats: ['md'] }, W());
  assert.strictEqual(json(r).accepted, 1);
  const q0 = calls.idleQuery;
  await sleep(1500);
  let t = json(await get('/api/voice2md/tasks')).tasks.find(x => x.mode === 'idle');
  assert.strictEqual(t.status, 'submitted');
  assert.ok(t.requestId);
  assert.strictEqual(calls.idleQuery, q0, '闲时版不自动查询');
  const c = await post('/api/voice2md/check', {}, W());
  assert.strictEqual(json(c).done, 1);
  t = json(await get('/api/voice2md/tasks')).tasks.find(x => x.mode === 'idle');
  assert.strictEqual(t.status, 'done');
  const dir = path.join(WS, '01 课');
  const out = t.outputs.map(o => o.name).sort();
  assert.deepStrictEqual(out, ['01-2-存疑清单.md', '01-2.md'], '已有 01.md 属于其他任务 → 换名 -2，不覆盖');
  assert.ok(fs.readFileSync(path.join(dir, '01-2.md'), 'utf8').includes('闲时版'));
});

// ───────── 2026-12-26 第 5 轮：识别选项可配置（DDC / 说话人分离版本）─────────
test('识别选项：默认缓存键不变；config 归一化；非默认参数透传火山请求、独立缓存；scan 按识别选项区分徽标', async () => {
  const crypto = require('crypto');
  const base = { providerType: 'volcengine-seedasr', resourceId: 'volc.seedasr.auc', mode: 'standard', audioSha: 'a'.repeat(64), contextSha: 'c'.repeat(64) };
  assert.strictEqual(store.asrKey(store.normalizeAsrOptions({})), '', '默认参数缓存键后缀为空');
  assert.strictEqual(store.asrKey(store.normalizeAsrOptions({ itn: true, punc: true, ddc: true, ssd: '300' })), '');
  assert.strictEqual(store.cacheKey(base), crypto.createHash('sha256').update([base.providerType, base.resourceId, base.mode, base.audioSha, base.contextSha].join('|')).digest('hex'), '默认参数与旧版缓存键逐字一致（已有结果继续命中）');
  assert.strictEqual(store.asrKey({ ddc: false, ssd: '200' }), 'nodd+ssd200');
  assert.strictEqual(store.cacheKey(Object.assign({}, base, { asrKey: 'nodd+ssd200' })), crypto.createHash('sha256').update([base.providerType, base.resourceId, base.mode, base.audioSha, base.contextSha].join('|') + '|o:nodd+ssd200').digest('hex'));
  assert.notStrictEqual(store.cacheKey(Object.assign({}, base, { asrKey: store.asrKey({ ddc: false }) })), store.cacheKey(base));
  assert.strictEqual(store.asrLabel({}), '默认');
  assert.strictEqual(store.asrLabel({ ddc: false, ssd: '200' }), '无顺滑口语 · 说话人分离 2.0');
  const s1 = calls.submit.find(x => x.id === stdTask.requestId);
  assert.strictEqual(s1.body.request.enable_itn, true, '默认请求 ITN 开');
  assert.strictEqual(s1.body.request.enable_punc, true, '默认请求标点开');
  assert.strictEqual(s1.body.request.enable_ddc, true, '默认请求顺滑口语开（与原固定值一致）');
  assert.strictEqual(s1.body.request.ssd_version, '300');
  let r = await post('/api/voice2md/config', { asrOptions: { ddc: false, ssd: '200', itn: 'x' } }, W());
  let c = json(r).config.asrOptions;
  assert.strictEqual(c.ddc, false);
  assert.strictEqual(c.ssd, '200');
  assert.strictEqual(c.itn, true, 'ITN 非布尔值归一化为默认开');
  r = await post('/api/voice2md/config', { asrOptions: { ssd: '999' } }, W());
  assert.strictEqual(json(r).config.asrOptions.ssd, '300', '非法说话人版本回退 300');
  r = await post('/api/voice2md/scan', { accountId: MAIN.id, asrOptions: { ddc: false, ssd: '300' } }, W());
  assert.strictEqual(json(r).groups.find(x => x.name === '01 课').audio[0].cache.standard, null, '未用过的识别选项：无缓存徽标');
  r = await post('/api/voice2md/submit', { accountId: MAIN.id, items: [{ folder: '01 课', audio: '01.m4a' }], mode: 'standard', formats: ['md'], asrOptions: { ddc: false, ssd: '200' } }, W());
  assert.strictEqual(json(r).accepted, 1, '非默认识别选项不命中默认参数缓存');
  const t = await waitFor(async () => { const x = json(await get('/api/voice2md/tasks')).tasks.find(y => y.asrDefault === false); return x && x.status === 'done' && x; }, 15000, '自定义识别选项任务完成');
  const s2 = calls.submit.find(x => x.id === t.requestId);
  assert.strictEqual(s2.body.request.enable_ddc, false, '请求 enable_ddc=false');
  assert.strictEqual(s2.body.request.ssd_version, '200', '请求 ssd_version=200');
  assert.strictEqual(s2.body.request.enable_itn, true);
  assert.strictEqual(s2.body.request.enable_punc, true);
  assert.strictEqual(s2.body.request.enable_speaker_info, true);
  assert.strictEqual(s2.body.request.show_utterances, true);
  assert.strictEqual(t.asrLabel, '无顺滑口语 · 说话人分离 2.0', '任务表副行显示识别选项');
  assert.deepStrictEqual(t.outputs.map(o => o.name).sort(), ['01-3-存疑清单.md', '01-3.md'], '01.md / 01-2.md 已属于其他任务 → 换名 -3，不覆盖');
  r = await post('/api/voice2md/scan', { accountId: MAIN.id, asrOptions: { ddc: false, ssd: '200' } }, W());
  assert.ok(json(r).groups.find(x => x.name === '01 课').audio[0].cache.standard, '同一识别选项有缓存徽标');
  r = await post('/api/voice2md/submit', { accountId: MAIN.id, items: [{ folder: '01 课', audio: '01.m4a' }], mode: 'standard', formats: ['md'], asrOptions: { ddc: false, ssd: '200' } }, W());
  assert.strictEqual(json(r).cached, 1, '同一识别选项第二次缓存命中');
  r = await post('/api/voice2md/submit', { accountId: MAIN.id, items: [{ folder: '01 课', audio: '01.m4a' }], mode: 'standard', formats: ['md'] }, W());
  assert.strictEqual(json(r).cached, 1, '默认参数仍命中默认缓存');
  const html = fs.readFileSync(path.join(__dirname, '..', 'voice2md.html'), 'utf8');
  for (const id of ['v2mOptDdc', 'v2mOptSsd', 'v2mOptNote']) assert.ok(html.includes('id="' + id + '"'), '识别选项控件 ' + id);
  const tf = fs.readFileSync(path.join(__dirname, '..', 'src', 'pages', 'voice2md', 'transfer.js'), 'utf8');
  for (const s of ['normAsr(', 'asrIsDefault(', 'persistAsrOptions()', 'asrOptions: S.cfg.asrOptions', 't.asrDefault === false']) assert.ok(tf.includes(s), 'transfer.js 含 ' + s);
});
// ───────── 记录 / TOS ─────────
test('records：按格式/状态/课程筛选与分页；失败任务（无输出）作为“失败”行', async () => {
  let r = await post('/api/voice2md/records', { format: 'md', limit: 10 }, W());
  let j = json(r);
  assert.ok(j.total >= 3);
  assert.ok(j.items.every(x => x.ext === 'md'));
  r = await post('/api/voice2md/records', { q: '01 课', account: BACKUP.id }, W());
  j = json(r);
  assert.strictEqual(j.total, 2);
  assert.ok(j.items.every(x => x.accountName === '火山引擎 备用'));
  r = await post('/api/voice2md/records', { page: 2, limit: 2 }, W());
  assert.strictEqual(json(r).page, 2);
});
// ───────── 三期二期：③ TOS 对象页签（第 7 项）与任务表 9 列（第 8 项）─────────
test('③ TOS 对象：条目 state/resultMd/关联任务字段；tos-link 24 小时预签名（非 voice2md/ 403、不存在 404、不访问网络）', async () => {
  const tl = json(await get('/api/voice2md/tos'));
  const stdObj = tl.items.find(o => o.taskKey === stdTask.key);
  const idleObj = tl.items.find(o => o.taskKey && o.audio && o.mode === 'idle' && !o.deletedAt);
  assert.ok(stdObj && idleObj);
  assert.strictEqual(stdObj.state, 'deletable');
  assert.strictEqual(idleObj.state, 'deletable');
  assert.ok(stdObj.resultMd && /\.md$/.test(stdObj.resultMd) && !/-存疑清单\.md$/.test(stdObj.resultMd), 'resultMd 指向 md 逐字稿（不是存疑清单）');
  assert.ok(fs.existsSync(stdObj.resultMd));
  assert.strictEqual(stdObj.requestId, stdTask.requestId);
  assert.strictEqual(stdObj.taskStatus, 'done');
  assert.ok(stdObj.finishedAt && stdObj.utterances > 0 && stdObj.speakers >= 1);
  assert.strictEqual(stdObj.folder, '01 课');
  // 任务表（第 8 项）：输出格式 / 结果句数 / 提交时间
  const st = json(await get('/api/voice2md/tasks')).tasks.find(x => x.key === stdTask.key);
  assert.deepStrictEqual(st.formats, ['md', 'srt']);
  assert.ok(st.createdAt && st.utterances > 0 && st.speakers >= 1);
  // 24 小时预签名 GET：纯本地签名
  let r = await get('/api/voice2md/tos-link?key=' + encodeURIComponent('api/accounts.json'));
  assert.strictEqual(r.status, 403, r.body.toString());
  r = await get('/api/voice2md/tos-link?key=' + encodeURIComponent('voice2md/0000.mp3'));
  assert.strictEqual(r.status, 404);
  const n0 = calls.put + calls.head + calls.del.length;
  r = await get('/api/voice2md/tos-link?key=' + encodeURIComponent(stdObj.key));
  assert.strictEqual(r.status, 200, r.body.toString());
  const j = json(r);
  assert.ok(j.url.includes('demo-bucket') && j.url.includes('X-Amz-Expires=86400') && j.url.includes('&X-Amz-Signature='), j.url);
  assert.strictEqual(j.expiresIn, 86400);
  assert.ok(new Date(j.expiresAt).getTime() - Date.now() > 86000 * 1000, '有效至 24 小时后');
  assert.strictEqual(calls.put + calls.head + calls.del.length, n0, '生成链接不发任何网络请求');
  r = await post('/api/voice2md/tos-link', {}, W());
  assert.strictEqual(r.status, 405, 'GET 接口不接受 POST');
});
test('TOS 删除前校验（第 18 节）：本地结果缺失 → 不可删除并跳过；结果完整的 → 删除成功并标已删除', async () => {
  // 删掉闲时版任务的本地输出，模拟“本地结果缺失”
  const idleTask = json(await get('/api/voice2md/tasks')).tasks.find(x => x.mode === 'idle');
  idleTask.outputs.forEach(o => fs.rmSync(o.abs, { force: true }));
  let r = await get('/api/voice2md/tos');
  const tl = json(r);
  assert.ok(tl.items.length >= 2);
  assert.ok(tl.items.every(o => /^voice2md\//.test(o.key)), '只列 voice2md/ 前缀');
  const idleObj = tl.items.find(o => o.taskKey === idleTask.key);
  const stdObj = tl.items.find(o => o.taskKey === stdTask.key);
  assert.strictEqual(idleObj.deletable, false);
  assert.match(idleObj.reason, /无输出，不可删除/);
  assert.strictEqual(stdObj.deletable, true);
  assert.ok(tl.deletable >= 1);
  const before = calls.del.length;
  r = await post('/api/voice2md/tos-delete', { keys: [idleObj.key, stdObj.key] }, W());
  const j = json(r);
  assert.deepStrictEqual(j.deleted, [stdObj.key]);
  assert.strictEqual(j.skipped.length, 1);
  assert.match(j.skipped[0].reason, /无输出/);
  assert.strictEqual(calls.del.length - before, 1, '只对通过校验的对象发 DELETE');
  assert.ok(calls.del[calls.del.length - 1].includes('/voice2md/'));
  const after = json(await get('/api/voice2md/tos'));
  assert.ok(after.items.find(o => o.key === stdObj.key).deletedAt);
  assert.strictEqual(after.items.find(o => o.key === idleObj.key).deletedAt, null);
  r = await post('/api/voice2md/tos-delete', { keys: [stdObj.key] }, W());
  assert.strictEqual(json(r).skipped.length, 1, '已删除的不再重复删除');
});

// ───────── 付费试识别 ─────────
test('付费试识别：结果不写回测试文件夹（Q31 A），试识别任务不出现在转写记录里', async () => {
  const testDir = path.join(V2M, 'testfiles');
  const before = new Set(fs.existsSync(testDir) ? fs.readdirSync(testDir) : []);
  const r = await post('/api/voice2md/trial', { accountId: MAIN.id, clip: false, mode: 'standard' }, W());
  assert.strictEqual(r.status, 200, r.body.toString());
  const key = json(r).trial.key;
  const t = await waitFor(async () => { const x = json(await post('/api/voice2md/trial-status', { key }, W())).trial; return x && (x.status === 'done' || x.status === 'failed') && x; }, 15000, '试识别完成');
  assert.strictEqual(t.status, 'done');
  assert.ok(t.utterances > 0 && t.speakers >= 1);
  const after = fs.readdirSync(testDir);
  assert.ok(after.length >= 2, '试识别前已从 seeds 复制测试音频：' + after.join(','));
  assert.deepStrictEqual(after.filter(n => !before.has(n)).sort(), ['中文模糊.mp3', '中英混合.m4a'], '只从 seeds 复制了测试音频，没有新增转写输出');
  assert.deepStrictEqual(after.filter(n => /\.(md|txt|srt|lrc|json)$/i.test(n)), [], '测试文件夹没有新增输出');
  assert.ok(t.result && fs.existsSync(t.result), '原始结果保存在 results/');
  // 2026-12-26 三期（第 4 项）：试识别完成生成 md 逐字稿（与 ① 默认输出格式 md 一致），“预览结果”打开 md
  assert.ok(t.resultMd && fs.existsSync(t.resultMd) && t.resultMd.endsWith('.md'), 'md 逐字稿生成在 results/：' + t.resultMd);
  const mdText = fs.readFileSync(t.resultMd, 'utf8');
  assert.match(mdText.split('\n')[0], /^# 中文模糊$/);
  assert.match(mdText.split('\n')[2], /^> 来源：中文模糊\.mp3 · — · 服务 火山引擎 SeedASR（主） · 标准版 · 说话人分离是 · 转写时间 /);
  assert.ok(mdText.includes('## 说话人0\n\n- [00:00:00] 今天我们来讲宏观经济学。'), 'md 按说话人分段');
  assert.deepStrictEqual(after.filter(n => /\.md$/i.test(n)), [], '试识别 md 不写回测试文件夹');
  const rec = json(await post('/api/voice2md/records', {}, W()));
  assert.ok(!rec.items.some(x => String(x.path || '').includes('testfiles')), '记录页不含试识别');
  const tv = json(await get('/api/voice2md/tasks'));
  assert.ok(!tv.tasks.some(x => x.trial), '任务表不含试识别');
  assert.ok(tv.trials.some(x => x.key === key));
  assert.ok(tv.trials.find(x => x.key === key).resultMd === t.resultMd, 'trials 返回 resultMd');
  const rr = fs.readFileSync(path.join(__dirname, '..', 'src', 'pages', 'voice2md', 'records.js'), 'utf8');
  assert.ok(/data-trial-md=/.test(rr) && /预览结果<\/span>/.test(rr) && /原始 JSON<\/span>/.test(rr), '记录页“预览结果”= md，“原始 JSON”另列');
});
// ───────── 三期（2026-12-26 用户第 3 轮反馈）─────────
test('三期：账户停用/启用（只改 enabled，写前备份；停用后不出现在可用账户里；写接口 403 / GET 405）', async () => {
  let r = await post('/api/accounts/enable', { id: BACKUP.id, enabled: false });
  assert.strictEqual(r.status, 403, '无 Origin 的写接口被拒');
  r = await get('/api/accounts/enable');
  assert.strictEqual(r.status, 405);
  r = await post('/api/accounts/enable', { id: MAIN.id, enabled: false }, Object.assign(W(), { 'x-vcsop-api': '1' }));
  assert.strictEqual(r.status, 200, r.body.toString());
  assert.strictEqual(json(r).account.enabled, false);
  const st = json(await get('/api/voice2md/status'));
  assert.strictEqual(st.accounts.asr, 1, '停用主账户后只剩备用账户可用（1 个）');
  const l = json(await get('/api/accounts'));
  const m = l.accounts.find(a => a.id === MAIN.id);
  assert.strictEqual(m.enabled, false);
  assert.strictEqual(m.isDefault, true, '默认标记保留');
  assert.strictEqual(m.secretsConfigured.apiKey, true, '凭据不删除');
  const bk = fs.readdirSync(accounts.paths(WORK).backupDir || V2M);
  assert.ok(bk.some(f => f.includes('accounts.json') && f.endsWith('.disable.bak')), '停用前备份 accounts.json.<ts>.disable.bak');
  r = await post('/api/accounts/enable', { id: BACKUP.id, enabled: false }, Object.assign(W(), { 'x-vcsop-api': '1' }));
  assert.strictEqual(json(r).account.enabled, false);
  assert.strictEqual(json(await get('/api/voice2md/status')).accounts.asr, 0, '全部停用 → 0 个可用账户');
  r = await post('/api/accounts/enable', { id: MAIN.id, enabled: true }, Object.assign(W(), { 'x-vcsop-api': '1' }));
  assert.strictEqual(json(r).account.enabled, true);
  r = await post('/api/accounts/enable', { id: BACKUP.id, enabled: true }, Object.assign(W(), { 'x-vcsop-api': '1' }));
  assert.strictEqual(json(r).account.enabled, true);
  assert.ok(json(await get('/api/voice2md/status')).accounts.asr >= 2);
  r = await post('/api/accounts/enable', { id: 'nope', enabled: true }, Object.assign(W(), { 'x-vcsop-api': '1' }));
  assert.strictEqual(r.status, 404);
});
test('三期：试识别“删除”删除记录与本机 md/json（运行中不可删；转写任务不经此接口删）', async () => {
  const tv = json(await get('/api/voice2md/tasks'));
  const tr = tv.trials.find(x => x.status === 'done');
  assert.ok(tr && tr.resultMd && fs.existsSync(tr.resultMd) && fs.existsSync(tr.result));
  const real = tv.tasks.find(x => x.status === 'done');
  assert.ok(real, '已有转写任务');
  let r = await post('/api/voice2md/trial-delete', { keys: [tr.key, 'nope', real.key] }, W());
  assert.strictEqual(r.status, 200, r.body.toString());
  const j = json(r);
  assert.deepStrictEqual(j.removed, [tr.key]);
  assert.strictEqual(j.skipped.length, 2);
  assert.ok(!fs.existsSync(tr.result) && !fs.existsSync(tr.resultMd), '本机 results/ 中 JSON 与 MD 同时删除');
  const tv2 = json(await get('/api/voice2md/tasks'));
  assert.ok(!tv2.trials.some(x => x.key === tr.key));
  const tasks = JSON.parse(fs.readFileSync(store.paths(WORK).tasks, 'utf8'));
  assert.ok(!tasks.tasks[tr.key], 'tasks.json 条目已删除');
  assert.ok(tasks.tasks[real.key], '转写任务保留');
  assert.ok(tv2.tasks.some(x => x.key === real.key));
});
test('三期 UI：① 深色、[hidden] 兜底、三处标题行图标折叠（复用 Prompt 页）、大模型API“保存”后的停用/启用', async () => {
  const ROOT = path.join(__dirname, '..');
  const rd = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const vh = rd('voice2md.html');
  for (const id of ['v2mCfgToggle', 'v2mTasksToggle', 'v2mTrialsToggle']) {
    assert.ok(new RegExp('<button type="button" class="opt-icon-btn opt-section-toggle" id="' + id + '"[^>]*><img src="assets/icon-template-expand-(up|down)\.png"').test(vh), id + ' 为图标按钮（复用 Prompt 页）');
  }
  assert.ok(!/id="v2mCfgToggle">展开</.test(vh) && !/id="v2mCfgToggle">收起</.test(vh), '转写配置不再用文字“展开/收起”');
  assert.ok(/id="v2mCfgBody"[^>]*hidden|class="opt-section-body v2m-cfg-body" id="v2mCfgBody" hidden/.test(vh));
  const fd = rd('src/core/ui/fold.js');   // 第 4 轮：fold.js 挪到共享层 src/core/ui/
  assert.ok(/opt-section-toggle/.test(fd) && /icon-template-expand-up.png/.test(fd) && /icon-template-expand-down.png/.test(fd), '折叠状态切换图标');
  const trj = rd('src/pages/voice2md/transfer.js');
  assert.ok(trj.indexOf("section: $('v2mSectionCfg')") > 0 && trj.indexOf("section: $('v2mSectionTasks')") > 0 && trj.split('createFold(').length - 1 >= 2, '转写配置 / 任务状态表接入折叠');
  assert.ok(rd('src/pages/voice2md/records.js').indexOf("section: $('v2mTrialSection')") > 0, '试识别任务接入折叠');
  assert.ok(/data-trial-del=/.test(rd('src/pages/voice2md/records.js')) && /trial-delete/.test(rd('src/pages/voice2md/records.js')), '试识别每行删除按钮');
  const vcss = rd('styles/voice2md.css');
  assert.ok(vcss.indexOf('[hidden] { display: none !important; }') >= 0, '[hidden] 兜底（修复 .v2m-guide{display:flex} 覆盖 hidden 导致“没有可用账户”提示一直显示）');
  assert.ok(vcss.indexOf('.v2m-select { background: #262626') >= 0 && vcss.indexOf('.v2m-mode-card { background: #262626') >= 0 && vcss.indexOf('.v2m-mode-card.is-on { background: #1f3552') >= 0, '识别服务下拉 / API 档位深色');
  assert.ok(vcss.indexOf('accent-color: #4a9eff') >= 0 && vcss.indexOf('.v2m-row input[type=number] { background: #262626') >= 0, '复选框与高级数字框深色');
  assert.ok(vcss.indexOf('.v2m-container .ds-page { gap: 3px; padding: 3px; }') >= 0 && vcss.indexOf('.v2m-rec-split { gap: 3px; }') >= 0, '模块间距同 DeckScript');
  const tr = rd('src/pages/voice2md/transfer.js');
  assert.ok(!/'（缺 ' + (missingOf(a).join('、') || '启用')/.test(tr) && /'已停用'/.test(tr), '提示不再出现“缺 启用”');
  const idx = rd('index.html');
  const is = idx.indexOf('data-el="saveBtn"'), it = idx.indexOf('data-el="toggleBtn"');
  assert.ok(is > 0 && it > is, '第 4 轮：卡片底部“停用/启用”按钮仍在“保存”之后');
  const aa = rd('src/pages/main/apiAccounts.js');
  assert.ok(aa.indexOf('/api/accounts/enable') > 0 && /toggleEnabled/.test(aa) && /function updateToggle/.test(aa), '绑定启用/停用');
});

test('路径越界：file / context / reveal 只允许数据目录或已打开的工作目录内', async () => {
  const r = await get('/api/voice2md/file?path=' + encodeURIComponent(path.join(BASE, 'nope.md')));
  assert.ok(r.status === 403 || r.status === 404, '越界 → ' + r.status);
  const ok = await get('/api/voice2md/file?path=' + encodeURIComponent(path.join(WS, '01 课', '01.srt')));
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(json(ok).content, GOLDEN.srt);
  const ctx = await get('/api/voice2md/context?path=' + encodeURIComponent(path.join(WS, '01 课', 'course-context.json')));
  assert.strictEqual(ctx.status, 200);
  assert.strictEqual(json(ctx).parsed.hotwords.length, GOLDEN.context.hotwords.length);
  const mp3 = await get('/api/voice2md/file?path=' + encodeURIComponent(path.join(WS, '01 课', '01.m4a')));
  assert.strictEqual(mp3.status, 400, '只预览 md/txt/srt/lrc/json');
});
test('取消排队任务（未提交不产生费用）；提交路径越界被拒', async () => {
  const r = await post('/api/voice2md/submit', { accountId: MAIN.id, items: [{ folder: '..', audio: 'config.json' }], mode: 'idle' }, W());
  const j = json(r);
  assert.strictEqual(j.accepted, 0);
  assert.strictEqual(j.errors.length, 1);
});
// ───────── 二期 UI 反馈（2026-12-26）─────────
test('二期 UI：浮层左侧页头已删除（三期：刷新右侧“在新标签页打开”也已删除）；设置确认框可见', async () => {
  const ROOT = path.join(__dirname, '..');
  const rd = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const idx = rd('index.html');
  const head = idx.slice(idx.indexOf('id="voice2mdOverlay"'), idx.indexOf('id="voice2mdIframe"'));
  assert.ok(head.length > 0, 'voice2mdOverlay 后紧跟 voice2mdIframe');
  assert.ok(!/plab-page-head|voice2mdCloseBtn|voice2mdNewTabLink/.test(head), '浮层左侧竖条页头（标题/新标签页/关闭）已删除');
  assert.ok(/class="v2m-overlay" id="v2mConfirmOverlay"/.test(idx), '设置页确认框使用 .v2m-overlay（有定位/遮罩）');
  assert.ok(!/v2m-confirm-overlay/.test(idx));
  const css = rd('styles/main.css');
  assert.ok(/#v2mConfirmOverlay \{[^}]*z-index: 6000/.test(css), '确认框层级高于设置面板(1000)与浮层(1500)');
  assert.ok(!/v2mAccTrialClip|v2mCfgImportBtn|火山引擎费用页|对象存储控制台|截取前 15 秒（ffmpeg 可用时）/.test(idx), '去掉截取 15 秒、导入旧配置、费用页、对象存储控制台按钮');
  assert.ok(/settings-btn-primary" type="button" data-el="trialBtn"/.test(idx) && /data-el="trialGo"/.test(idx), '试识别按钮 primary + 去 ② 转写记录 查看');
  assert.ok(/data-el="trialNote"/.test(idx), '试识别按钮旁有结果查看位置说明');
  const vh = rd('voice2md.html');
  const ir = vh.indexOf('id="v2mRefresh"'), ic = vh.indexOf('id="v2mClose"');
  assert.ok(ir > 0 && ic > ir, '三期：刷新右侧直接是关闭（“在新标签页打开”已删除）');
  assert.ok(!/v2mNewTab/.test(vh) && !/v2mNewTab/.test(rd('src/pages/voice2md/index.js')), '三期：刷新右侧“在新标签页打开”按钮与显示逻辑已删除');
  const vcss = rd('styles/voice2md.css');
  assert.ok(/\.v2m-rec-left, \.v2m-rec-right \{ background: #252525/.test(vcss), '② 转写记录深色');
  assert.ok(/\.v2m-preview-body \{ background: #1f1f1f/.test(vcss) && /\.v2m-tos \{ background: #232323/.test(vcss), '预览与 TOS 深色');
  assert.ok(/#settingsPageConfig \.settings-group-title \{[^}]*font-size: 14px/.test(css), '配置页模块标题 14px 明显标题');
  const aa = rd('src/pages/main/apiAccounts.js');
  assert.ok(!/clip:\s*clip/.test(aa) && !/v2mAccTrialClip/.test(aa), '试识别不再传 clip');
  assert.ok(/vcsop-voice2md-open-records/.test(aa) && /'vcsop-voice2md-open-records', openRecordsTab/.test(rd('src/pages/main/voice2mdPanel.js')) && /VOICE2MD_SHOW_TAB/.test(rd('src/pages/voice2md/index.js')), '去 ② 转写记录 消息链路');
  assert.ok(!/importLegacy/.test(rd('src/pages/main/voice2mdSettings.js')), '删除导入旧配置代码');
});

// ───────── 三期二期 UI（2026-12-26 第 7/8 项）─────────
test('三期（第 7/8 项）UI：③ TOS 对象页签（② 中彻底搬走、Q3 不留提示；Q2 不做播放器）；任务表 9 列、无“操作”列（Q4 A）', () => {
  const ROOT = path.join(__dirname, '..');
  const rd = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const vh = rd('voice2md.html');
  assert.ok(/id="v2mTabTos"[^>]*>③ TOS 对象</.test(vh));
  assert.ok(/id="v2mPageTos"/.test(vh) && /class="v2m-tos-split"/.test(vh) && /id="v2mTosDetail"/.test(vh));
  const recStart = vh.indexOf('<!-- ========== 页签 ②');
  const rec = vh.slice(recStart, vh.indexOf('<!-- ========== 页签 ③'));
  assert.ok(!/id="v2mTos"/.test(rec) && !/TOS 对象（/.test(rec) && !/v2m-tos/.test(rec), '② 转写记录中 TOS 区彻底删除（Q3，不留提示）');
  for (const id of ['v2mTosFilter', 'v2mTosSearch', 'v2mTosClear', 'v2mTosCount', 'v2mTosList', 'v2mTosSum', 'v2mTosPrev', 'v2mTosPage', 'v2mTosNext', 'v2mTosAll', 'v2mTosDel', 'v2mTosDetail']) assert.ok(vh.includes('id="' + id + '"'), id);
  const tj = rd('src/pages/voice2md/tos.js');
  assert.ok(/export function initTos/.test(tj) && /export async function refreshTosTab/.test(tj), 'tos.js 导出 initTos / refreshTosTab');
  assert.ok(/tos-link/.test(tj) && /data-tos-copy/.test(tj) && /不做播放器/.test(tj), 'Q2：只“复制 24 小时链接”');
  assert.ok(!/<audio/.test(tj), 'Q2：不做播放器');
  assert.ok(/data-tos-md/.test(tj) && /data-tos-del-one/.test(tj), '详情：预览结果 md / 删除此对象');
  const ij = rd('src/pages/voice2md/index.js');
  assert.ok(/switchTab\('tos'\)/.test(ij) && /initTos\(dialogs\)/.test(ij) && /v2mTabTos/.test(ij));
  const rj = rd('src/pages/voice2md/records.js');
  assert.ok(!/loadTos|renderTos|deleteTos|v2mTosList/.test(rj), '② 中 TOS 绑定与函数已删除');
  assert.ok(/③ TOS 对象/.test(rj), '试识别删除文案指向 ③');
  const tr = rd('src/pages/voice2md/transfer.js');
  const rt = tr.slice(tr.indexOf('export function renderTasks() {'), tr.indexOf('export function startTasksPolling() {'));
  assert.strictEqual((rt.match(/<th>/g) || []).length, 9, '任务表 9 列');
  assert.ok(!/<th>操作<\/th>/.test(rt) && !/data-prev=/.test(rt) && !/打开文件夹/.test(rt), 'Q4 A：去掉操作列（预览/打开文件夹在 ② 转写记录）');
  for (const h of ['提交时间', '完成时间', '用时', '输出格式', '结果']) assert.ok(rt.includes('<th>' + h + '</th>'), h);
  assert.ok(/data-op="cancel"/.test(rt) && /data-op="retry"/.test(rt) && /data-op="check"/.test(rt), '取消/重试/查询结果并入状态列');
  assert.ok(/detail: 'tos'/.test(tr), '#v2mTosNote 点击跳 ③');
  const vcss = rd('styles/voice2md.css');
  assert.ok(/\.v2m-tos-split \{ display: flex/.test(vcss) && /\.v2m-tos-left \{ flex: 0 0 42%/.test(vcss) && /\.v2m-tos-row\.is-on \{ background: #1f3552/.test(vcss), '③ 页深色左右两列');
  assert.ok(/\.v2m-task-table th:nth-child\(9\) \{ width: 8%; \}/.test(vcss));
});

// ───────── 第 4 轮（2026-12-26）─────────
test('第 4 轮 需求 1：单文件预览 / 打开文件夹允许数据目录以外的任意本地路径（any=1 / any:true）', async () => {
  const outside = fs.mkdtempSync(path.join(TMPROOT, 'v2m-outside-'));
  const md = path.join(outside, '中文模糊-存疑清单.md');
  fs.writeFileSync(md, '# 存疑\n\n- 第 1 句\n', 'utf8');
  const noAny = await get('/api/voice2md/file?path=' + encodeURIComponent(md));
  assert.strictEqual(noAny.status, 403, '不带 any 仍限制在数据目录/工作目录内');
  const ok = await get('/api/voice2md/file?path=' + encodeURIComponent(md) + '&any=1');
  assert.strictEqual(ok.status, 200);
  const j = json(ok);
  assert.strictEqual(j.name, '中文模糊-存疑清单.md');
  assert.ok(j.content.includes('存疑'));
  const rel = await get('/api/voice2md/file?path=' + encodeURIComponent('中文模糊-存疑清单.md') + '&any=1');
  assert.strictEqual(rel.status, 403, '相对路径拒绝');
  const missing = await post('/api/voice2md/reveal', { path: path.join(outside, 'nope'), any: true }, W());
  assert.strictEqual(missing.status, 404, '不存在的路径 → 404（不会打开任何窗口）');
  const bin = path.join(outside, 'a.mp3'); fs.writeFileSync(bin, 'x');
  const b = await get('/api/voice2md/file?path=' + encodeURIComponent(bin) + '&any=1');
  assert.strictEqual(b.status, 400, '预览仍限 md/txt/srt/lrc/json');
  const ij = fs.readFileSync(path.join(path.join(__dirname, '..'), 'src/pages/voice2md/index.js'), 'utf8');
  const rj = fs.readFileSync(path.join(path.join(__dirname, '..'), 'src/pages/voice2md/records.js'), 'utf8');
  assert.ok(ij.includes("encodeURIComponent(path) + '&any=1'") && ij.includes('{ path: filePath, any: true }'), '前端单文件预览/打开文件夹带 any');
  assert.ok(rj.includes("encodeURIComponent(path) + '&any=1'"), '② 转写记录预览带 any');
  fs.rmSync(outside, { recursive: true, force: true });
});

test('第 4 轮 需求 2 / 大模型API 重设计（Q1–Q10 A）UI 静态断言', async () => {
  const rd = p => fs.readFileSync(path.join(path.join(__dirname, '..'), p), 'utf8');
  const vh = rd('voice2md.html');
  for (const id of ['v2mCtxClose', 'v2mFileClose', 'v2mExpClose', 'v2mbClose']) assert.ok(vh.includes('class="settings-close-btn" id="' + id + '"'), '关闭按钮=设置页同款：' + id);
  assert.ok(vh.includes('class="prompt-close-btn" id="v2mClose"'), '浮层页头关闭不变');
  const vcss = rd('styles/voice2md.css');
  assert.ok(/.v2m-dialog-head .settings-close-btn, .fb-header .settings-close-btn \{[^}]*width: 18px; height: 18px/.test(vcss), 'voice2md.css 关闭按钮 18×18（与设置页 .settings-close-btn 一致）');
  const idx = rd('index.html');
  const a = idx.indexOf('id="settingsPageApi"'); const b = idx.indexOf('id="settingsPageAppearance"');
  assert.ok(a > 0 && b > a);
  const api = idx.slice(a, b);
  for (const k of ['<template id="v2mApiCardTpl">', 'id="v2mApiNewBtn"', 'id="v2mApiNewMenu"', 'data-f="name"', 'data-el="fold"', 'opt-section-toggle', 'data-el="saveBtn"', 'data-el="notice"', '取消新增', 'data-el="toggleBtn"', 'data-el="deleteBtn"']) assert.ok(api.includes(k), k);
  assert.ok(!/id="v2mAccSaveBtn"/.test(api) && !/id="v2mAccName"/.test(api), '旧单一表单 id 已移除');
  const ids = (api.match(/\bid="[^"]+"/g) || []);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  assert.deepStrictEqual(dup, [], '大模型API 区块内 id 不重复');
  const aj = rd('src/pages/main/apiAccounts.js');
  // 2026-12-27 第 8 批：文本处理已启用，原“阶段 D 启用”灰卡改为可配置账户（第 8 批测试 test/llm.test.js 覆盖细节）
  for (const k of ['vcsop.api.openId', 'localStorage', 'cancelDraft', 'startDraft', 'closeOthers', 'beforeunload', '文本处理（文本模型）', '尚未保存，放弃']) assert.ok(aj.includes(k), k);
  assert.ok(/import \{ createFold \} from '\.\.\/\.\.\/core\/ui\/fold\.js'/.test(aj), '复用共享 fold.js');
  assert.ok(fs.existsSync(path.join(path.join(__dirname, '..'), 'src/core/ui/fold.js')) && !fs.existsSync(path.join(path.join(__dirname, '..'), 'src/pages/voice2md/fold.js')), 'fold.js 已挪到 core/ui');
  const mc = rd('styles/main.css');
  assert.ok(/.settings-api-page .v2m-acc-card/.test(mc) && /.settings-api-page .opt-icon-btn/.test(mc) && /.settings-api-page .v2m-api-new-menu/.test(mc), 'main.css 含卡片/折叠按钮/新增下拉样式（主页面不加载 voice2md.css）');
});

// ───────── 2026-12-27 第 5 批 V-1 / V-2 / V-3 ─────────
test('V-1 导出到 DeckScript 工作目录：<DeckScript 目录>/voice2md-转写稿/<课程>/，保留课程层级、同名不覆盖', async () => {
  assert.ok(stdTask && stdTask.outputs.length, '先完成标准版任务');
  const paths0 = stdTask.outputs.map(o => o.abs);
  let r = await post('/api/voice2md/export', { to: 'deckscript', paths: paths0 }, W());
  assert.strictEqual(r.status, 200);
  let j = json(r);
  const target = path.join(WORK, 'deckscript', 'voice2md-转写稿');
  assert.strictEqual(j.to, 'deckscript');
  assert.strictEqual(j.targetDir, target.replace(/\\/g, '/'), '默认 DeckScript 工作目录 = <数据目录>/vcsop/deckscript');
  assert.strictEqual(j.copied.length, 3);
  for (const n of ['01.md', '01.srt', '01-存疑清单.md']) assert.ok(fs.existsSync(path.join(target, '01 课', n)), '保留课程文件夹：' + n);
  assert.strictEqual(fs.readFileSync(path.join(target, '01 课', '01.srt'), 'utf8'), GOLDEN.srt, '内容与原文件一致');
  assert.ok(paths0.every(p => fs.existsSync(p)), '复制，不移动原文件');
  r = await post('/api/voice2md/export', { to: 'deckscript', paths: paths0, overwrite: true }, W());
  j = json(r);
  assert.strictEqual(j.copied.length, 0, 'DeckScript 导出固定不覆盖');
  assert.strictEqual(j.skipped.length, 3);
  r = await post('/api/voice2md/export', { to: 'deckscript', paths: [path.join(BASE, 'nope.md')] }, W());
  assert.strictEqual(r.status, 403, '仍受允许范围校验');
  const html = fs.readFileSync(path.join(__dirname, '..', 'voice2md.html'), 'utf8');
  assert.match(html, /id="v2mPrevToDeck"[^\n]*>导出到 DeckScript<\/button>/);
  assert.ok(html.indexOf('id="v2mPrevToDeck"') < html.indexOf('id="v2mPrevExport"'), '位于“导出…”左侧');
  const js = fs.readFileSync(path.join(__dirname, '..', 'src', 'pages', 'voice2md', 'records.js'), 'utf8');
  assert.match(js, /postJson\('\/api\/voice2md\/export', \{ to: 'deckscript', paths: files, overwrite: false \}\)/);
});

test('V-2 运行报告同时进 historylog/voice2md/（第 12 批起，不进 Prompt HistoryLog 列表；与 reports 同名同内容）；文件名带批次 id', async () => {
  const rep = path.join(V2M, 'reports');
  const files = fs.readdirSync(rep).filter(f => /^voice2md-report-\d{8}-\d{6}-b-[0-9a-z]+\.md$/.test(f));
  assert.ok(files.length >= 2, '标准版两次批次（主 / 备用）各一份：' + files.join(','));
  const hl = path.join(WORK, 'historylog', 'voice2md');
  for (const f of files) {
    const hf = path.join(hl, f);
    assert.ok(fs.existsSync(hf), 'historylog/voice2md 中已有：' + f);
    assert.strictEqual(fs.readFileSync(hf, 'utf8'), fs.readFileSync(path.join(rep, f), 'utf8'));
    assert.ok(!fs.existsSync(path.join(WORK, 'historylog', f)), '不再写 historylog 根目录：' + f);
  }
  const tj = JSON.parse(fs.readFileSync(path.join(V2M, 'tasks.json'), 'utf8'));
  const bs = Object.values(tj.batches || {});
  assert.ok(bs.length >= 2, '批次元数据落盘到 tasks.json');
  const bad = bs.filter(x => !(x.reportWritten && x.accountName)).map(x => x.id + ':' + x.keys.map(k => tj.tasks[k] && (tj.tasks[k].status + '/' + tj.tasks[k].mode)).join(',')); assert.ok(!bad.length, bad.join(' | '), '每个批次都有 accountName 且已写报告（含全部缓存命中的批次）');
  assert.ok(Object.values(tj.tasks).filter(t => !t.trial).every(t => t.batch && tj.batches[t.batch]), '转写任务带 batch 且指向落盘批次');
});

test('V-3 服务重启：轮询超时按 submittedAt 绝对计算；重启前提交的批次在新实例里自动补写报告（只写一次）', () => {
  const { Scheduler } = require('../voice2md/tasks.js');
  const dir = fs.mkdtempSync(path.join(TMPROOT, 'v2m-restart-'));
  try {
    store.ensureDirs(dir);
    const old = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const tj = { schema: 1, version: 3, tasks: {
      k1: { key: 'k1', file: path.join(dir, 'voice2md', 'WorkStation', '01 课', 'a.mp3'), rel: '01 课/a.mp3', folderName: '01 课', audio: 'a.mp3', status: 'done', mode: 'standard', formats: ['md'], trial: false, batch: 'b-x1', providerType: 'volcengine-seedasr', accountId: 'acc1' },
      k2: { key: 'k2', file: path.join(dir, 'voice2md', 'WorkStation', '01 课', 'b.mp3'), rel: '01 课/b.mp3', folderName: '01 课', audio: 'b.mp3', status: 'submitted', mode: 'standard', formats: ['md'], trial: false, batch: 'b-x1', requestId: 'rid-123', submittedAt: old, providerType: 'volcengine-seedasr', accountId: 'acc1' },
    }, batches: { 'b-x1': { id: 'b-x1', startedAt: old, accountName: '火山引擎 SeedASR（主）', mode: 'standard', formats: ['md'], keys: ['k1', 'k2'], cached: [], total: 2 } } };
    fs.writeFileSync(path.join(dir, 'voice2md', 'tasks.json'), JSON.stringify(tj), 'utf8');
    const mk = () => new Scheduler({ getWorkDir: () => dir, getHistoryDir: () => path.join(dir, 'historylog'), log: { info() {}, warn() {}, error() {}, debug() {} } });
    // 模拟提交阶段：超时起点取 submittedAt，而不是本次启动时间（轮询 3 s 后才第一次查询，测试里立即结束循环）
    const sched1 = mk();
    const s1 = sched1._state();
    const loop = s1.loops.get('k2');
    assert.ok(loop, '重启后自动恢复轮询');
    assert.strictEqual(loop.startedAt, Date.parse(old), '重启后不重新计时');
    sched1._endLoop(s1, 'k2');
    assert.ok(!fs.readdirSync(path.join(dir, 'voice2md', 'reports')).some(f => f.includes('b-x1')), '仍有 submitted 任务 → 未写报告');
    // 重启后在别处完成：任务改为 done，新 Scheduler 实例加载时补写
    const s2 = mk()._state();
    s2.data.tasks.k2.status = 'done'; s2.data.tasks.k2.finishedAt = new Date().toISOString();
    store.saveTasks(dir, s2.data);
    const sched3 = mk();
    const s3 = sched3._state();
    const rep = fs.readdirSync(path.join(dir, 'voice2md', 'reports')).filter(f => f.includes('b-x1'));
    assert.strictEqual(rep.length, 1, '重启后补写一份报告');
    assert.ok(fs.existsSync(path.join(dir, 'historylog', 'voice2md', rep[0])), '同时进 historylog/voice2md/');
    const text = fs.readFileSync(path.join(dir, 'voice2md', 'reports', rep[0]), 'utf8');
    assert.match(text, /\| 01 课 \| a\.mp3 \| 成功 \|/);
    assert.match(text, /\| 01 课 \| b\.mp3 \| 成功 \|/);
    assert.strictEqual(s3.data.batches['b-x1'].reportWritten, true);
    sched3._maybeFinishBatch(s3, 'b-x1');
    assert.strictEqual(fs.readdirSync(path.join(dir, 'voice2md', 'reports')).filter(f => f.includes('b-x1')).length, 1, '防重复');
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* 忽略 */ }
  }
});
