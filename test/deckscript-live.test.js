'use strict';
// 2026-12-28：实时生成（第二页签）+ 独立 c 任务账本。
// 全部使用临时目录，不改项目测试数据；llmRun 的中止测试使用内存 fetch 桩。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const Store = require('../hosts/deckscript-c-tasks.js');

test('c 任务账本：原子 JSON、文本/分段快照、分页筛选与路径安全', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vcsop-ctask-'));
  try {
    const s = Store.createStore({ getRoot: () => root });
    const a = s.create({ runId: 'run-a', sourceFirst: 'lecture.md', scenarioName: '学术讲座', account: { id: 'acc-a', name: '模型 A' }, requestedModel: 'mock', status: 'running' });
    assert.match(a.id, /^ct-[a-z0-9-]+$/);
    assert.strictEqual(a.status, 'running');
    assert.strictEqual(a.createdAt, a.startedAt);
    const seeded = s.create({ runId: 'seed-run', status: 'running', stages: [{ index: 0, status: 'done' }], stageTexts: { 0: '首段全文' } });
    assert.ok(seeded.stages[0].textRel, '创建任务时也必须保存分段文件引用');
    assert.strictEqual(s.get(seeded.id).stages[0].text, '首段全文');
    s.update(seeded.id, { status: 'done' });
    const b = s.update(a.id, { text: '# c 正文\n第二行', status: 'error', error: '模拟失败',
      stages: [{ index: 0, title: 'part 1', status: 'error', chars: 10 }], stageTexts: { 0: '失败前内容' } });
    assert.strictEqual(b.chars, 10);
    assert.ok(b.finishedAt);
    assert.strictEqual(b.stages[0].textRel, 'c-tasks/' + a.id + '/stage-1.md');
    const got = s.get(a.id);
    assert.strictEqual(got.text, '# c 正文\n第二行');
    assert.strictEqual(got.stages[0].text, '失败前内容');
    assert.strictEqual(s.list({}).items[0].text, undefined, '列表只返回元信息，不用空 text 覆盖内存草稿');
    assert.strictEqual(s.list({ status: 'error' }).total, 1);
    assert.strictEqual(s.list({ status: 'done' }).total, 1);
    assert.strictEqual(s.list({ q: '模型 A' }).total, 1);
    assert.strictEqual(s.list({ q: 'lecture' }).total, 1);
    assert.throws(() => s.get('../api/accounts'), e => e.status === 400);
    assert.throws(() => s.update('ct-missing-1234', { text: 'x' }), e => e.status === 404);
    const j = JSON.parse(fs.readFileSync(path.join(root, a.id + '.json'), 'utf8'));
    assert.strictEqual(j.schema, 'vcsop-deckscript-ctask/1');
    assert.strictEqual(j.apiKey, undefined);
    assert.strictEqual(j.stages[0].text, undefined, '分段全文只在独立文件，不在 JSON 重复');
    assert.strictEqual(s.markInterrupted(), 0);
    const run = s.create({ runId: 'run-b', status: 'running' });
    assert.strictEqual(s.markInterrupted(), 1);
    assert.strictEqual(s.get(run.id).status, 'interrupted');
    const second = s.create({ runId: 'run-b', status: 'running' });
    assert.strictEqual(s.latestByRun().get('run-b').id, second.id, '同 runId 取最新任务，不覆盖旧任务');
    for (let i = 0; i < 201; i++) s.create({ runId: 'bulk-' + i, status: 'running' });
    assert.strictEqual(s.markInterrupted(), 202, '启动恢复不受单页 200 条限制');
    assert.strictEqual(s.list({ status: 'active' }).total, 0);
    assert.strictEqual(s.list({ limit: 50, page: 1 }).totalPages, 5);
    const huge = s.create({ status: 'running' });
    const cut = s.update(huge.id, { text: 'x'.repeat(Store.MAX_TEXT + 10) });
    assert.strictEqual(cut.textTruncated, true);
    assert.ok(Buffer.byteLength(s.get(huge.id).text, 'utf8') <= Store.MAX_TEXT);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('前端任务状态：不依赖 DOM、状态中文、失败/取消草稿可保留', async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, 'src/pages/deckscript/tasks.js')).href);
  const seen = [];
  const off = mod.onTasksChange(t => seen.push(t.id));
  const t = mod.upsertTask({ id: 'ct-test-1234', status: 'running', createdAt: '2026-12-28T07:00:00Z', text: '已收内容', stages: [{ index: 0, text: '已收分段' }] });
  assert.strictEqual(mod.getTask(t.id).text, '已收内容');
  mod.upsertTask({ id: t.id, status: 'running', text: '', stages: [{ index: 0 }] });
  assert.strictEqual(t.text, '已收内容', '列表空文本不得冲空完整草稿');
  assert.strictEqual(t.stages[0].text, '已收分段', '未读取的分段文本不得被列表元信息冲空');
  mod.upsertTask({ id: t.id, status: 'done', stages: [{ index: 0, status: 'done', text: '真实保存快照' }] });
  assert.strictEqual(t.stages[0].text, '真实保存快照', '完整快照可以明确更新');
  assert.strictEqual(mod.taskActive(t), false);
  mod.upsertTask({ id: t.id, status: 'running', text: '已收内容' });
  assert.strictEqual(mod.getTask(t.id), t, '状态更新必须原地复用引用，实时页与生成器不能分裂');
  assert.strictEqual(mod.TASK_STATUS_LABELS.cancelled, '已取消');
  mod.patchTask(t.id, { status: 'cancelled', finishedAt: '2026-12-28T07:00:01Z' });
  assert.strictEqual(mod.taskActive(mod.getTask(t.id)), false);
  assert.strictEqual(mod.taskText(mod.getTask(t.id)), '已收内容');
  assert.strictEqual(seen.length, 5);
  off();
});

test('runStages：onJob、排队中停止也取消；取消保留前段与当前段', async () => {
  const LR = await import(pathToFileURL(path.join(ROOT, 'src/core/llmRun.js')).href);
  const realFetch = global.fetch;
  const cancelled = [];
  let release;
  const jobSeen = new Promise(r => { release = r; });
  global.fetch = async (url, opts) => {
    if (url === '/api/llm/cancel') { cancelled.push(JSON.parse(opts.body)); return new Response('{}', { status: 200 }); }
    assert.strictEqual(url, '/api/llm/chat');
    const enc = new TextEncoder();
    let controller;
    const body = new ReadableStream({ start(c) { controller = c; } });
    controller.enqueue(enc.encode('event: queued\ndata: ' + JSON.stringify({ job: { id: 'llm-q' } }) + '\n\n'));
    opts.signal.addEventListener('abort', () => controller.error(new Error('aborted')), { once: true });
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  };
  try {
    const ctrl = new AbortController();
    let job = '';
    const p = LR.runStages({ kind: 'deck-c', taskId: 'ct-queued-1234', stages: [{ title: 'part 1', messages: [] }], signal: ctrl.signal,
      onJob: e => { job = e.id; release(); },
      onChunk: e => { throw new Error('queued 阶段不应收字'); } });
    await jobSeen;
    assert.strictEqual(job, 'llm-q');
    ctrl.abort();
    const r = await p;
    await new Promise(r => setTimeout(r, 20));
    assert.strictEqual(r.cancelled, true);
    assert.strictEqual(r.failedAt, 0);
    assert.deepStrictEqual(cancelled, [{ jobId: 'llm-q' }]);
  } finally { global.fetch = realFetch; }
});

test('实时生成服务：任务接口、路径拒绝、状态筛选、旧生成记录兼容', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'vcsop-live-api-'));
  const old = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = () => {};
  process.env.MD2MIND_LOG_LEVEL = 'silent';
  process.env.MD2MIND_CONFIG_FILE = path.join(base, 'config.json');
  const work = path.join(base, 'vcsop');
  const serverMod = require('../hosts/server.js');
  const srv = serverMod.startServer(0, work, { seed: false });
  const port = await new Promise((resolve, reject) => { srv.once('error', reject); srv.once('listening', () => resolve(srv.address().port)); });
  const origin = 'http://127.0.0.1:' + port;
  const post = async (p, body) => {
    const r = await fetch(origin + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, 'x-vcsop-api': '1' }, body: JSON.stringify(body) });
    return { status: r.status, json: await r.json() };
  };
  const get = async p => { const r = await fetch(origin + p); return { status: r.status, json: await r.json() }; };
  try {
    const made = await post('/api/deckscript/c-tasks', { runId: 'run-live', sourceFirst: 'live.md', scenarioName: '技术分享', status: 'running' });
    assert.strictEqual(made.status, 200);
    const id = made.json.task.id;
    const upd = await post('/api/deckscript/c-tasks/update', { id, status: 'cancelled', text: '已取消的部分', error: '用户停止' });
    assert.strictEqual(upd.status, 200);
    assert.strictEqual(upd.json.task.status, 'cancelled');
    assert.strictEqual((await get('/api/deckscript/c-tasks?status=cancelled')).json.total, 1);
    assert.strictEqual((await get('/api/deckscript/c-tasks?status=active')).json.total, 0);
    assert.strictEqual((await get('/api/deckscript/c-tasks/item?id=' + id)).json.task.text, '已取消的部分');
    assert.strictEqual((await get('/api/deckscript/c-tasks/item?id=../api/accounts')).status, 400);
    assert.strictEqual((await post('/api/deckscript/c-tasks/update', { id: '../api/accounts', text: 'x' })).status, 400);
    assert.strictEqual((await fetch(origin + '/api/deckscript/c-tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
    fs.mkdirSync(path.join(work, 'deckscript/history/runs'), { recursive: true });
    fs.writeFileSync(path.join(work, 'deckscript/history/runs/old-run.json'), JSON.stringify({ id: 'old-run', createdAt: new Date().toISOString(), scenario: { id: 'old', name: '旧场景' }, outputs: [] }));
    const originalRun = fs.readFileSync(path.join(work, 'deckscript/history/runs/old-run.json'), 'utf8');
    const failed = await post('/api/deckscript/c-tasks', { runId: 'old-run', sourceFirst: 'live.md', scenarioName: '技术分享', status: 'error', error: '模拟失败', text: '失败前草稿', format: 'html' });
    assert.strictEqual(failed.status, 200);
    const taskId = failed.json.task.id;
    const h = await get('/api/deckscript/history?view=runs');
    assert.strictEqual(h.status, 200);
    assert.ok(h.json.items.some(x => x.id === 'old-run'));
    const linked = h.json.items.find(x => x.id === 'old-run');
    assert.strictEqual(linked.cStatus, 'error');
    assert.strictEqual(linked.cTask.id, taskId);
    assert.strictEqual((await get('/api/deckscript/history?view=runs&cStatus=error')).json.items.length, 1);
    assert.strictEqual((await get('/api/deckscript/history?view=runs&cStatus=saved')).json.total, 0);
    const files = await get('/api/deckscript/history?view=files');
    assert.ok(!files.json.items.some(x => x.rel === 'c-tasks/' + taskId + '/output.md' || x.name.includes('失败前草稿')), '失败草稿不能伪装成正式 c');
    const detail = await get('/api/deckscript/history/run?id=old-run');
    assert.strictEqual(detail.json.run.cTask.status, 'error');
    assert.strictEqual(fs.readFileSync(path.join(work, 'deckscript/history/runs/old-run.json'), 'utf8'), originalRun, '兼容视图只读，不回填旧 run 文件');
    assert.strictEqual((await post('/api/deckscript/c-tasks/update', { id: taskId, status: 'done', text: '模拟完成' })).status, 200);
    const written = await post('/api/deckscript/output', { kind: 'c', runId: 'old-run', base: 'final', content: '模拟完成', meta: { taskId, status: 'done' } });
    assert.strictEqual(written.status, 200);
    assert.match(written.json.file.rel, /^deckscript\/history\/c\/old-run\/final-/);
    assert.strictEqual((await get('/api/deckscript/history?view=runs&cStatus=saved')).json.items[0].cTask.id, taskId);
    await post('/api/deckscript/c-tasks', { runId: 'old-run', status: 'error', error: '保存后再次失败', text: '另一份草稿' });
    const stillSaved = await get('/api/deckscript/history?view=runs&cStatus=saved');
    assert.strictEqual(stillSaved.json.items[0].cTask.id, taskId, '后续失败尝试不能覆盖已保存任务的关联');
    assert.strictEqual(stillSaved.json.items[0].cTask.status, 'done');
    const savedFiles = await get('/api/deckscript/history?view=files&type=c&cStatus=saved');
    assert.strictEqual(savedFiles.json.items.length, 1);
    assert.strictEqual(savedFiles.json.items[0].name, path.basename(written.json.file.rel));
    assert.match(fs.readFileSync(path.join(work, 'deckscript/history/runs/old-run.json'), 'utf8'), /"taskId": "ct-/);
    const draftRun = { id: 'draft-run', createdAt: new Date().toISOString(), scenario: { name: '学习笔记' }, sources: [{ name: 'lecture.md', rel: 'lecture.md' }], outputs: [] };
    fs.writeFileSync(path.join(work, 'deckscript/history/runs/draft-run.json'), JSON.stringify(draftRun));
    const originalDraft = fs.readFileSync(path.join(work, 'deckscript/history/runs/draft-run.json'), 'utf8');
    const full = '# 完整 c 草稿\n\n## 正式笔记\n正文\n\n## 拓展包\n拓展内容\n\n## 附录 D：生成信息\n- 实际模型：mock-pro\n';
    const madeDraft = await post('/api/deckscript/c-tasks', { runId: 'draft-run', sourceFirst: 'lecture.md', status: 'running', format: 'html', stageTotal: 2, stages: [{ index: 0 }, { index: 1 }], stageTexts: { 0: full, 1: '已收分段二' } });
    const draftId = madeDraft.json.task.id;
    assert.ok(madeDraft.json.task.stages[0].textRel, '创建任务必须返回分段文件引用');
    await post('/api/deckscript/c-tasks/update', { id: draftId, status: 'done', text: full, stages: [{ index: 0, status: 'done' }, { index: 1, status: 'done' }], finishReason: 'stop', maxTokens: 32768 });
    const draftList = await get('/api/deckscript/c-tasks?limit=200');
    const draftItem = draftList.json.items.find(t => t.id === draftId);
    assert.strictEqual(draftItem.text, undefined, '列表不能返回空 text 覆盖前端全文');
    await post('/api/deckscript/c-tasks/update', { id: draftId, status: 'done', stages: draftItem.stages });
    const draftAfter = (await get('/api/deckscript/c-tasks/item?id=' + encodeURIComponent(draftId))).json.task;
    assert.strictEqual(draftAfter.text, full, '仅更新元信息不能清空 output.md');
    assert.strictEqual(draftAfter.stages[0].text, full, '未提供 stageTexts 不能清空分段快照');
    assert.strictEqual(draftAfter.stages[1].text, '已收分段二');
    assert.strictEqual(draftAfter.finishReason, 'stop');
    const draft = await get('/api/deckscript/history/c?id=draft-run');
    assert.strictEqual(draft.status, 200); assert.strictEqual(draft.json.source, 'draft'); assert.strictEqual(draft.json.text, full); assert.strictEqual(draft.json.taskId, draftId);
    assert.strictEqual(fs.readFileSync(path.join(work, 'deckscript/history/runs/draft-run.json'), 'utf8'), originalDraft, '读取草稿不能回写旧 run');
    assert.ok(!(await get('/api/deckscript/history?view=files')).json.items.some(x => x.runId === 'draft-run'), '未保存草稿不伪装为正式 c / HTML');
    await post('/api/deckscript/c-tasks/update', { id: draftId, status: 'error', finishReason: 'length', truncated: true, text: full, error: '输出达到上限，未完成' });
    const rejected = await post('/api/deckscript/output', { kind: 'c', runId: 'draft-run', content: full, format: 'html', meta: { taskId: draftId, status: 'done' } });
    assert.strictEqual(rejected.status, 422); assert.match(rejected.json.error, /截断|输出上限|未完成/);
    assert.ok(!fs.existsSync(path.join(work, 'deckscript/history/c/draft-run')), '拒绝后不得留下半截正式 c 或 HTML');
  } finally {
    await new Promise(r => srv.close(r));
    fs.rmSync(base, { recursive: true, force: true });
    Object.assign(console, old);
    delete process.env.MD2MIND_CONFIG_FILE;
    delete process.env.MD2MIND_LOG_LEVEL;
  }
});

test('实时生成页面：第二页签、操作按钮、任务 CSS、editor 接线与 ?v=', () => {
  const html = R('deckscript.html');
  assert.ok(html.indexOf('id="dsTabLive"') > html.indexOf('id="dsTabEditor"'));
  assert.ok(html.indexOf('id="dsTabLive"') < html.indexOf('id="dsTabHistory"'));
  assert.ok(html.indexOf('id="dsPageLive"') < html.indexOf('id="dsPageHistory"'));
  for (const id of ['dslStatus', 'dslSearch', 'dslList', 'dslPager', 'dslStop', 'dslRetry', 'dslCopy', 'dslExport', 'dslSave', 'dslOpenFolder', 'dshTaskLive']) assert.ok(html.includes('id="' + id + '"'), id);
  for (const st of ['queued', 'running', 'error', 'cancelled', 'interrupted']) assert.match(html, new RegExp('<option value="' + st + '">'));
  const history = R('src/pages/deckscript/history.js');
  assert.match(history, /ds:open-live/);
  assert.match(history, /!H\.run\.cTask/);
  assert.match(R('hosts/server.js'), /attachDeckCTasks/);
  const panel = R('src/pages/main/deckscriptPanel.js');
  assert.match(panel, /if \(closing\) return;/, '等待确认时重复关闭不能直接隐藏浮层');
  assert.match(R('src/pages/deckscript/index.js'), /initLive/);
  assert.match(R('src/pages/deckscript/live.js'), /openLive|loadTasks/);
  assert.match(R('src/pages/deckscript/live.js'), /renderMarkdown/);
  assert.match(R('src/pages/deckscript/live.js'), /selectTask\(id, !!existing && !taskActive\(existing\) && !existing\._textLoaded\)/, '③跳②复用的列表元信息任务必须按需读取全文');
  const liveSource = R('src/pages/deckscript/live.js');
  const selectBody = liveSource.slice(liveSource.indexOf('async function selectTask('), liveSource.indexOf('function renderMeta('));
  assert.match(selectBody, /renderMeta\(t\); renderPreview\(t, nearBottom\); renderList\(\);(?:\s|\/\/[^\n]*)*updateControls\(\);/, '切换任务后必须按新任务刷新保存按钮，不能沿用截断任务的禁用态');
  const ed = R('src/pages/deckscript/editor.js');
  assert.match(R('src/pages/deckscript/index.js'), /showTab\('live', e\.detail\)/, '切页签必须保留新任务的 ID');
  assert.match(ed, /selectedSources\(\)\.map\(\(\[rel\]\) => \(\{ name: baseName\(rel\), rel \}\)\)/, '源脚本二元组第二项是状态，不是文件名');
  assert.match(ed, /getActiveTask\(\) && getActiveTask\(\)\.id !== task\.id/, '新建的 queued 任务不能与自身冲突');
  assert.match(ed, /const job = taskSaveChain/, '任务持久化必须严格串行');
  assert.match(ed, /t\.savedFile = r\.file && \(r\.file\.rel \|\| r\.file\.name\)/, '保存任务必须记录可定位的相对路径，不是仅文件名');
  assert.match(ed, /stopLlmTask|saveLlmTask|retryLlmTask/);
  assert.ok(html.indexOf('id="dsLlmOpenC"') < html.indexOf('id="dsPreview"'), '关闭 b 预览后仍必须能从①可见配置区打开上次 c');
  assert.match(ed, /export async function openLatestLlmTask/);
  assert.match(ed, /await taskSaveChain\.catch\(\(\) => \{\}\)/, '显式保存等待后台持久化，不静默返回');
  assert.match(ed, /内容为空/, '空内容必须明确提示');
  assert.match(ed, /taskCanSave\(t\)/, '截断任务不可进入保存按钮');
  assert.match(R('src/pages/deckscript/tasks.js'), /if \(!full && old && old\.text != null\)/, '非完整快照不得冲空草稿');
  assert.ok(!/^\s*async\s*$/m.test(ed), '不能有孤立 async（浏览器报 async is not defined）');
  const close = ed.slice(ed.indexOf('export function closeLlmBox()'), ed.indexOf('async function parseForSlide'));
  assert.ok(!/abort\(/.test(close), '收起/预览关闭不能 abort');
  assert.match(R('styles/deckscript.css'), /\.dsl-row/);
  assert.match(html, /styles\/deckscript\.css\?v=2026122814/);
  for (const f of ['slide.html', 'voice2md.html']) assert.match(R(f), /styles\/deckscript\.css\?v=2026122814/);
});
