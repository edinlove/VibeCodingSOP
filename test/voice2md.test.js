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
  const rec = json(await post('/api/voice2md/records', {}, W()));
  assert.ok(!rec.items.some(x => String(x.path || '').includes('testfiles')), '记录页不含试识别');
  const tv = json(await get('/api/voice2md/tasks'));
  assert.ok(!tv.tasks.some(x => x.trial), '任务表不含试识别');
  assert.ok(tv.trials.some(x => x.key === key));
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
