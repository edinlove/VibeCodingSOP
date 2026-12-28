// 2026-12-27 第 8 批 D-1/D-4：大模型调用任务（内存最近 50 条；每次调用写一份记录到 <HistoryLog>/llm/，不含 Key）。
// 记录文件不自动删除（项目规则：日志只在指令时删除）；GET /api/llm/jobs 只回最近 50 条。
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const llm = require('./providers/llm-openai');
const accounts = require('./accounts');

const MAX_RECENT = 50;
function nowIso() { return new Date().toISOString(); }
// 2026-12-27（M3）：调用记录写 toolVersion（HistoryLog 归档记录可追溯工具版本）；2026-12-28 第 11 批（4C）删除“目标模型”modelHint
function cleanStr(v, n) { return String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').trim().slice(0, n || 80); }
function stamp(d) { const p = n => String(n).padStart(2, '0'); return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()); }
function preview(t, n) { const s = String(t || '').replace(/\s+/g, ' ').trim(); return Array.from(s).slice(0, n || 80).join('') + (s.length > (n || 80) ? '…' : ''); }
function pub(job) {
  return {
    id: job.id, kind: job.kind, accountId: job.accountId, accountName: job.accountName, type: job.type, requestedModel: job.requestedModel,
    byUser: !!job.cancelledByUser,
    toolVersion: job.toolVersion || '',
    model: job.model || '', status: job.status, createdAt: job.createdAt, startedAt: job.startedAt || null, finishedAt: job.finishedAt || null,
    inputChars: job.inputChars, outputChars: job.outputChars, reasoningChars: job.reasoningChars || 0, usage: job.usage || null,
    omitted: job.omitted || [], notes: job.notes || [], error: job.error || '', durationMs: job.durationMs || 0, record: job.recordPath || '',
    finishReason: job.finishReason || '', maxTokens: job.maxTokens || null, outputLimitOmitted: !!job.outputLimitOmitted, truncated: !!job.truncated,
    preview: preview(job.text, 120),
  };
}
class LlmJobs {
  constructor(opts) {
    this.opts = opts || {};
    this.log = this.opts.log || console;
    this.recentList = [];
    this.byId = new Map();
    this.active = 0;
    this.queue = [];
  }
  _cfg() { return this.opts.getConfig ? this.opts.getConfig() : { timeoutSeconds: 300, concurrency: 1 }; }
  // 页面没传 toolVersion 时用宿主注入的 VCSOP 版本（Obsidian / VS Code 走同一个 hosts/server.js）
  _version() { try { return cleanStr(this.opts.getAppVersion ? this.opts.getAppVersion() : '', 40); } catch (_) { return ''; } }
  _schedule(fn) {
    const conc = Math.max(1, Number(this._cfg().concurrency) || 1);
    const start = () => {
      this.active++;
      const done = () => { this.active--; const s = this.queue.shift(); if (s) s(); };
      Promise.resolve().then(fn).then(done, done);
    };
    if (this.active < conc) start(); else this.queue.push(start);
  }
  _create(account, kind, messages, extra) {
    const x = extra || {};
    const job = {
      id: 'llm-' + crypto.randomBytes(4).toString('hex'), kind: kind || 'chat', accountId: account.id, accountName: account.name, type: account.type,
      requestedModel: (account.settings && account.settings.model) || '', model: '', status: 'queued', createdAt: nowIso(),
      toolVersion: cleanStr(x.toolVersion, 40) || this._version(),
      messages: (messages || []).map(m => ({ role: m.role, content: String(m.content === undefined ? '' : m.content) })),
      inputChars: (messages || []).reduce((n, m) => n + String(m.content || '').length, 0),
      outputChars: 0, reasoningChars: 0, usage: null, omitted: [], notes: [], error: '', text: '', recordPath: '',
      finishReason: '', maxTokens: null, outputLimitOmitted: false, truncated: false,
    };
    this.byId.set(job.id, job);
    this.recentList.unshift(job);
    if (this.recentList.length > MAX_RECENT * 2) this.recentList.length = MAX_RECENT * 2;
    return job;
  }
  recent(n) { return this.recentList.slice(0, n || MAX_RECENT).map(pub); }
  get(id) { const j = this.byId.get(String(id || '')); return j ? pub(j) : null; }
  activeCount() { return this.active; }
  cancel(id) {
    const j = this.byId.get(String(id || ''));
    if (!j || !['queued', 'running'].includes(j.status)) return { ok: false, message: '任务不存在或已结束' };
    j.cancelledByUser = true;
    if (j.ctl) j.ctl.abort();
    return { ok: true, job: pub(j) };
  }
  // 返回 job；事件：queued → start → chunk* → usage → done / error（status = error | timeout | cancelled）
  run(p) {
    const emit = (ev, o) => { try { if (p.onEvent) p.onEvent(ev, o); } catch (_) { /* 前端断开 */ } };
    const job = this._create(p.account, p.kind, p.messages, { toolVersion: p.toolVersion });
    const ctl = new AbortController();
    job.ctl = ctl;
    emit('queued', { job: pub(job), position: this.queue.length + 1 });
    this._schedule(async () => {
      try {
        if (job.cancelledByUser) throw Object.assign(new Error('已取消'), { cancelled: true });
        job.status = 'running'; job.startedAt = nowIso();
        emit('start', { job: pub(job) });
        const cfg = this._cfg();
        const r = await llm.chat({
          account: p.account, messages: p.messages, stream: true, signal: ctl.signal,
          timeoutMs: Math.max(5000, (Number(cfg.timeoutSeconds) || 300) * 1000), maxTokens: p.maxTokens,
          onChunk: (d, full) => { job.outputChars = full.length; emit('chunk', { text: d, chars: full.length }); },
        });
        job.text = r.text; job.finishReason = r.finishReason || ''; job.maxTokens = r.maxTokens || null; job.usage = r.usage; job.model = r.model;
        job.outputLimitOmitted = !!r.outputLimitOmitted;
        if (job.finishReason === 'length') {
          job.truncated = true;
          throw Object.assign(new Error('模型输出达到上限（finish_reason=length），内容不完整；已保留部分草稿' + (job.maxTokens ? '（本次请求 max_tokens=' + job.maxTokens + '）' : '') + '，请重试/提高输出上限，不能保存为正式 c。'), { truncated: true, finishReason: 'length' });
        }
        if (p.maxTokens && job.outputLimitOmitted) {
          job.truncated = true;
          throw Object.assign(new Error('模型不接受 max_tokens，已省略输出上限；无法确认内容完整，已保留草稿，不能保存为正式 c。请使用支持输出上限的模型或调整账户配置。'), { truncated: true });
        }
        job.status = 'done'; job.text = r.text; job.model = r.model; job.usage = r.usage; job.reasoningChars = r.reasoningChars;
        job.omitted = r.omitted || []; job.notes = r.notes || []; job.durationMs = r.durationMs;
        emit('usage', { usage: job.usage, model: job.model, reasoningChars: job.reasoningChars });
      } catch (e) {
        if (e && e.cancelled) job.status = 'cancelled'; else if (e && e.timeout) job.status = 'timeout'; else job.status = 'error';
        if (e && e.truncated) { job.truncated = true; if (e.finishReason) job.finishReason = e.finishReason; }
        job.error = (e && e.message) || String(e);
        job.durationMs = job.startedAt ? (Date.now() - Date.parse(job.startedAt)) : 0;
      } finally {
        job.finishedAt = nowIso();
        if (!job.durationMs && job.startedAt) job.durationMs = Date.now() - Date.parse(job.startedAt);
        try { this._writeRecord(job); } catch (e) { try { this.log.warn && this.log.warn('[llm] 写入调用记录失败：' + (e && e.message)); } catch (_) { /* 忽略 */ } }
        if (job.status === 'done') emit('done', { job: pub(job), text: job.text, model: job.model, usage: job.usage, omitted: job.omitted, notes: job.notes, durationMs: job.durationMs, reasoningChars: job.reasoningChars, record: job.recordPath, finishReason: job.finishReason, maxTokens: job.maxTokens });
        else emit('error', { job: pub(job), message: job.error, status: job.status, byUser: !!job.cancelledByUser, record: job.recordPath });
        try { this.log.info && this.log.info(`[llm] 调用 ${job.status}：${job.accountName} · ${job.requestedModel || job.model || '-'} · 输入 ${job.inputChars} 字 · 输出 ${job.outputChars} 字 · ${Math.round(job.durationMs / 1000)} 秒${job.omitted.length ? ' · 省略 ' + job.omitted.join('/') : ''}`); } catch (_) { /* 忽略 */ }
      }
    });
    return job;
  }
  _writeRecord(job) {
    // 2026-12-28 第 12 批（3.3）：按任务类型分目录——deck-a → historylog/llm、deck-c → deckscript/history/llm、
    // 测试/试调用 → historylog/trial；由控制器注入 getRecordDir(kind)（返回绝对目录）。
    let dir = this.opts.getRecordDir ? String(this.opts.getRecordDir(job.kind) || '') : '';
    if (!dir) {
      const hd = this.opts.getHistoryDir ? this.opts.getHistoryDir() : '';
      if (!hd) return '';
      dir = path.join(hd, 'llm');
    }
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, stamp(new Date(job.finishedAt || Date.now())) + '-' + accounts.shortName(job.accountName) + '-' + job.id + '.md');
    const u = job.usage || {};
    const L = [];
    L.push('# 大模型调用记录', '');
    L.push('- 任务：' + job.id + '（' + job.kind + '）');
    L.push('- 账户：' + job.accountName + '（' + job.type + '）');
    L.push('- 模型：请求 ' + (job.requestedModel || '-') + (job.model ? ' → 实际 ' + job.model : ''));
    L.push('- 工具：VCSOP ' + (job.toolVersion || '未知'));
    L.push('- 状态：' + job.status + (job.error ? '：' + job.error : ''));
    L.push('- 时间：' + job.createdAt + ' → ' + (job.finishedAt || '-') + '（' + Math.round((job.durationMs || 0) / 1000) + ' 秒）');
    L.push('- 字符：输入 ' + job.inputChars + ' · 输出 ' + job.outputChars + (job.reasoningChars ? ' · 思考 ' + job.reasoningChars : ''));
    if (job.usage) L.push('- tokens：prompt ' + u.prompt + ' · completion ' + u.completion + ' · total ' + u.total);
    L.push('- finish_reason=' + (job.finishReason || '未提供') + ' · max_tokens=' + (job.maxTokens || '服务端默认/未提供') + (job.truncated ? ' · 输出不完整（截断草稿）' : ''));
    if (job.outputLimitOmitted) L.push('- 注意：服务端不接受 max_tokens，输出上限已省略');
    if (job.omitted && job.omitted.length) L.push('- 已省略参数：' + job.omitted.join('、'));
    if (job.notes && job.notes.length) L.push('- 说明：' + job.notes.join('；'));
    L.push('', '## 请求摘要', '');
    job.messages.forEach((m, i) => L.push((i + 1) + '. **' + m.role + '**（' + m.content.length + ' 字）：' + preview(m.content, 200)));
    L.push('', '## 响应全文', '', job.text || (job.error ? '（无响应：' + job.error + '）' : '（无响应）'), '');
    fs.writeFileSync(file, L.join('\n'), 'utf8');
    job.recordPath = file;
    return file;
  }
}
module.exports = { LlmJobs, pub, MAX_RECENT };
