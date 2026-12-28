// 2026-12-28 实时生成：独立于 b run 的 c 任务账本。
// 数据目录由宿主注入：<数据目录>/vcsop/deckscript/history/c-tasks/
// 一条任务一个 JSON + output.md + 可选 stage-N.md；不存 API Key，不自动删除。
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const SCHEMA = 'vcsop-deckscript-ctask/1';
const MAX_TEXT = 6 * 1024 * 1024;
const STATUSES = ['queued', 'running', 'done', 'error', 'cancelled', 'interrupted'];
const VALID_ID = /^ct-[a-z0-9-]{8,80}$/;
function str(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n || 300); }
function clean(v, n) { return str(v, n).replace(/[\r\n\t]+/g, ' ').trim(); }
function time(v, fallback) { const d = new Date(v || fallback || Date.now()); return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString(); }
function checkId(id) { if (!VALID_ID.test(String(id || ''))) { const e = new Error('任务 id 格式错误'); e.status = 400; throw e; } return String(id); }
function capText(v) {
  const s = String(v == null ? '' : v);
  let text = s, truncated = false;
  if (Buffer.byteLength(text, 'utf8') > MAX_TEXT) {
    truncated = true;
    // 按字节上限截取 UTF-8，避免截在多字节字符中间。
    let lo = 0, hi = s.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (Buffer.byteLength(s.slice(0, mid), 'utf8') <= MAX_TEXT) lo = mid; else hi = mid - 1;
    }
    text = s.slice(0, lo);
  }
  return { text, textTruncated: truncated, textBytes: Buffer.byteLength(text, 'utf8'), chars: Array.from(text).length };
}
function account(v) {
  v = v && typeof v === 'object' ? v : {};
  return { id: clean(v.id, 100), name: clean(v.name, 120) };
}
function sources(v) {
  return (Array.isArray(v) ? v.slice(0, 24) : []).map(s => ({ name: clean(s && (s.name || s.displayPath || s.rel), 200), rel: clean(s && (s.rel || s.displayPath), 500) })).filter(s => s.name);
}
function stages(v) {
  return (Array.isArray(v) ? v.slice(0, 64) : []).map((s, i) => ({
    index: Number.isInteger(s.index) ? Math.max(0, s.index) : i, title: clean(s.title, 300), status: STATUSES.includes(s.status) ? s.status : (s.status === 'completed' ? 'done' : 'queued'),
    chars: Math.max(0, Number(s.chars) || 0), model: clean(s.model, 200), actualModel: clean(s.actualModel || s.model, 200), record: clean(s.record, 500),
    jobId: clean(s.jobId, 100), reused: !!s.reused, textRel: clean(s.textRel, 500), finishReason: clean(s.finishReason, 80)
  }));
}
function lists(v) { return (Array.isArray(v) ? v.slice(0, 32) : []).map(x => clean(x, 500)).filter(Boolean); }
function normHtml(v) {
  if (!v || typeof v !== 'object') return null;
  return {
    font: ['embedded', 'system'].includes(v.font) ? v.font : 'embedded',
    margins: ['narrow', 'wide'].includes(v.margins) ? v.margins : 'narrow',
    theme: ['auto', 'light', 'dark'].includes(v.theme) ? v.theme : 'auto',
    appendix: ['collapsed', 'open'].includes(v.appendix) ? v.appendix : 'collapsed'
  };
}
function publicTask(raw, text) {
  const t = Object.assign({}, raw);
  delete t.stageTexts;
  // 列表只传元信息。不能返回初始 text:''，否则前端 upsert 会把已加载的万字全文冲成 0 字。
  delete t.text;
  t.stages = (t.stages || []).map(s => { const c = Object.assign({}, s); delete c.text; return c; });
  if (text != null) t.text = text;
  return t;
}
function createStore(opts) {
  // opts.getRoot 是账本目录 history/c-tasks/；textRel 相对 history/。
  const getRoot = () => opts.getRoot();
  const root = () => path.resolve(getRoot());
  const dir = id => path.join(root(), checkId(id));
  const jsonPath = id => path.join(root(), checkId(id) + '.json');
  function atomic(file, text) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp-' + process.pid + '-' + crypto.randomBytes(3).toString('hex');
    try { fs.writeFileSync(tmp, text, 'utf8'); fs.renameSync(tmp, file); }
    finally { try { fs.unlinkSync(tmp); } catch (_) { /* 已 rename */ } }
  }
  function readRaw(id) { const p = jsonPath(id); try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (_) { return null; } }
  function save(raw) {
    raw.updatedAt = new Date().toISOString();
    atomic(jsonPath(raw.id), JSON.stringify(raw, null, 2) + '\n');
    return publicTask(raw);
  }
  function readText(rel, id) {
    if (!rel) return '';
    // textRel 是展示给用户的数据目录相对路径（c-tasks/<id>/...）；实际文件在账本根下，避免与 JSON 混放。
    const abs = path.resolve(root(), id, path.basename(rel));
    const base = dir(id) + path.sep;
    if (!abs.startsWith(base)) return '';
    try { return fs.readFileSync(abs, 'utf8'); } catch (_) { return ''; }
  }
  function create(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    const stamp = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
    const id = 'ct-' + stamp + '-' + crypto.randomBytes(4).toString('hex');
    const now = new Date().toISOString();
    const task = {
      schema: SCHEMA, id, runId: clean(raw.runId, 200), parentTaskId: clean(raw.parentTaskId, 100),
      createdAt: time(raw.createdAt, now), startedAt: time(raw.startedAt, raw.createdAt || now), finishedAt: '', updatedAt: now,
      status: STATUSES.includes(raw.status) ? raw.status : 'queued', reason: clean(raw.reason, 120), error: str(raw.error, 4000),
      toolVersion: clean(raw.toolVersion, 80), scenarioId: clean(raw.scenarioId, 100), scenarioName: clean(raw.scenarioName, 200),
      sources: sources(raw.sources), sourceFirst: clean(raw.sourceFirst || (raw.sources && raw.sources[0] && (raw.sources[0].name || raw.sources[0].rel)), 200),
      account: account(raw.account), requestedModel: clean(raw.requestedModel, 200), actualModel: clean(raw.actualModel, 200), model: clean(raw.model, 200),
      format: raw.format === 'html' ? 'html' : 'md', htmlOptions: normHtml(raw.htmlOptions),
      jobId: clean(raw.jobId, 100), llmRecords: lists(raw.llmRecords), stages: stages(raw.stages),
      stageTotal: Math.max(0, Number(raw.stageTotal) || (raw.stages || []).length), stageIndex: Math.max(0, Number(raw.stageIndex) || 0),
      failedAt: Number.isInteger(raw.failedAt) ? raw.failedAt : -1, savedFile: clean(raw.savedFile, 500), savedHtml: raw.savedHtml || null,
      text: '', chars: 0, textBytes: 0, textTruncated: false, textRel: 'c-tasks/' + id + '/output.md',
      finishReason: clean(raw.finishReason, 80), truncated: !!raw.truncated, maxTokens: Number(raw.maxTokens) || null,
      addendum: str(raw.addendum, 4000)
    };
    if (task.finishedAt) task.finishedAt = time(task.finishedAt);
    const text = capText(raw.text);
    Object.assign(task, { chars: text.chars, textBytes: text.textBytes, textTruncated: text.textTruncated });
    atomic(path.join(dir(id), 'output.md'), text.text);
    if (raw.stageTexts && typeof raw.stageTexts === 'object') task.stages.forEach(s => {
      if (raw.stageTexts[s.index] != null) writeStage(task, s, raw.stageTexts[s.index]);
    });
    return save(task);
  }
  function writeStage(task, stage, text) {
    const c = capText(text);
    const rel = 'c-tasks/' + task.id + '/stage-' + (stage.index + 1) + '.md';
    atomic(path.join(root(), task.id, path.basename(rel)), c.text);
    stage.textRel = rel; stage.chars = c.chars; stage.textBytes = c.textBytes; stage.textTruncated = c.textTruncated;
  }
  function update(id, patch) {
    checkId(id);
    const task = readRaw(id);
    if (!task) { const e = new Error('任务不存在'); e.status = 404; throw e; }
    patch = patch && typeof patch === 'object' ? patch : {};
    if (patch.status != null) {
      if (!STATUSES.includes(patch.status)) { const e = new Error('任务状态无效'); e.status = 400; throw e; }
      task.status = patch.status;
      if (patch.status !== 'queued' && !task.startedAt) task.startedAt = new Date().toISOString();
      if (!['queued', 'running'].includes(patch.status)) task.finishedAt = time(patch.finishedAt, task.finishedAt || Date.now());
      else task.finishedAt = '';
    }
    if (patch.finishedAt != null) task.finishedAt = time(patch.finishedAt);
    for (const k of ['runId', 'parentTaskId', 'scenarioId', 'scenarioName', 'sourceFirst', 'reason', 'jobId', 'toolVersion']) if (patch[k] != null) task[k] = clean(patch[k], k === 'jobId' ? 100 : 500);
    for (const k of ['requestedModel', 'actualModel', 'model']) if (patch[k] != null) task[k] = clean(patch[k], 200);
    for (const k of ['error', 'addendum']) if (patch[k] != null) task[k] = str(patch[k], k === 'error' ? 4000 : 4000);
    for (const k of ['stageTotal', 'stageIndex']) if (patch[k] != null) task[k] = Math.max(0, Number(patch[k]) || 0);
    if (patch.finishReason != null) task.finishReason = clean(patch.finishReason, 80);
    if (patch.truncated != null) task.truncated = !!patch.truncated;
    if (patch.maxTokens != null) task.maxTokens = Math.max(1, Math.min(131072, Number(patch.maxTokens) || 0)) || null;
    if (patch.failedAt != null) task.failedAt = Number.isInteger(patch.failedAt) ? patch.failedAt : task.failedAt;
    if (patch.account) task.account = account(patch.account);
    if (patch.sources) task.sources = sources(patch.sources);
    if (patch.llmRecords) task.llmRecords = lists(patch.llmRecords);
    if (patch.savedFile != null) task.savedFile = clean(patch.savedFile, 500);
    if (patch.savedHtml !== undefined) task.savedHtml = patch.savedHtml || null;
    if (patch.format) task.format = patch.format === 'html' ? 'html' : 'md';
    if (patch.htmlOptions) task.htmlOptions = normHtml(patch.htmlOptions);
    if (Array.isArray(patch.stages)) {
      // 元信息更新（只有状态/字符数，无文本）必须保留已存 textRel 与分段全文文件。
      const prev = new Map((task.stages || []).map(s => [s.index, s]));
      task.stages = stages(patch.stages).map(s => { const old = prev.get(s.index); if (old && !s.textRel) s.textRel = old.textRel; return s; });
    }
    if (patch.stageTexts && typeof patch.stageTexts === 'object') task.stages.forEach(s => {
      if (patch.stageTexts[s.index] != null) writeStage(task, s, patch.stageTexts[s.index]);
    });
    if (patch.text != null) {
      const c = capText(patch.text);
      atomic(path.join(dir(id), 'output.md'), c.text);
      Object.assign(task, { chars: c.chars, textBytes: c.textBytes, textTruncated: c.textTruncated });
    }
    return save(task);
  }
  function get(id) {
    const task = readRaw(id);
    if (!task) { const e = new Error('任务不存在'); e.status = 404; throw e; }
    const text = readText(task.textRel, id);
    const out = publicTask(task, text);
    out.stages.forEach(s => { s.text = readText(s.textRel, id); });
    return out;
  }
  function list(opts) {
    opts = opts || {};
    let names = [];
    try { names = fs.readdirSync(root()).filter(n => /\.json$/.test(n)); } catch (_) { return { items: [], total: 0, page: 1, limit: 30, totalPages: 1 }; }
    let items = names.map(n => readRaw(n.replace(/\.json$/, ''))).filter(Boolean);
    const status = clean(opts.status, 40), q = clean(opts.q, 500).toLowerCase(), runId = clean(opts.runId, 200);
    items = items.filter(t => (!status || (status === 'active' ? ['queued', 'running'].includes(t.status) : t.status === status))
      && (!runId || t.runId === runId) && (!q || [t.scenarioName, t.scenarioId, t.sourceFirst, (t.sources || []).map(s => s.name).join(' '), t.account && t.account.name, t.requestedModel, t.actualModel, t.id].join(' ').toLowerCase().includes(q)));
    items.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
    const limit = Math.max(1, Math.min(200, Number(opts.limit) || 30)), total = items.length, totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.max(1, Math.min(totalPages, Number(opts.page) || 1));
    return { items: items.slice((page - 1) * limit).map(t => publicTask(t)), total, page, limit, totalPages, dir: root().replace(/\\/g, '/') };
  }
  function latestByRun() {
    const out = new Map();
    let names = [];
    try { names = fs.readdirSync(root()).filter(n => /\.json$/.test(n)); } catch (_) { return out; }
    names.forEach(n => {
      const t = readRaw(n.replace(/\.json$/, ''));
      if (!t || !t.runId) return;
      const old = out.get(t.runId);
      if (!old || (Date.parse(t.createdAt) || 0) >= (Date.parse(old.createdAt) || 0)) out.set(t.runId, t);
    });
    return out;
  }
  function markInterrupted() {
    let n = 0;
    let names = [];
    try { names = fs.readdirSync(root()).filter(name => /\.json$/.test(name)); } catch (_) { return n; }
    names.forEach(name => {
      const t = readRaw(name.replace(/\.json$/, ''));
      if (!t || !['queued', 'running'].includes(t.status)) return;
      update(t.id, { status: 'interrupted', reason: '服务重启', error: '生成过程已中断：服务重启或页面断开；已生成内容保留，可重试。' }); n++;
    });
    return n;
  }
  return { create, update, get, list, latestByRun, markInterrupted, root };
}
module.exports = { createStore, SCHEMA, MAX_TEXT, STATUSES, VALID_ID };
