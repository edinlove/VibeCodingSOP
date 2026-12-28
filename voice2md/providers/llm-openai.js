// 2026-12-27 第 8 批 D-1：文本模型通用调用器（OpenAI 兼容 /chat/completions）。
// DeepSeek / 通义千问（百炼）/ 智谱 GLM / Kimi 共用；差异由 llm-presets.js 的预设处理。
// 安全：Key 只在请求头里，不写日志、不回传前端；错误信息里只保留服务端返回的文字（≤300 字）。
'use strict';
const presets = require('./llm-presets');

const id = 'openai-compatible';
const kind = 'llm';
const name = 'OpenAI 兼容';
const capabilities = ['chat', 'stream', 'models', 'cancel'];
const DEFAULT_TIMEOUT_MS = 300000;

function endpointOf(account) {
  const b = String((account && account.settings && account.settings.baseUrl) || '').trim().replace(/\/+$/, '');
  if (!b) throw err('Base URL 未配置', 400);
  if (!/^https?:\/\//i.test(b)) throw err('Base URL 必须以 http:// 或 https:// 开头', 400);
  return b;
}
function apiKeyOf(account) { return String((account && account.secrets && account.secrets.apiKey) || ''); }

// 纯函数：按账户配置生成请求体（不含 Key）。返回 { body, notes }
function buildRequest(account, opts) {
  const o = opts || {};
  const s = (account && account.settings) || {};
  const type = account && account.type;
  const model = String(s.model || '');
  if (!model) throw err('模型名未配置（可在卡片里点“获取模型列表”或手填）', 400);
  const notes = [];
  const body = { model, messages: (o.messages || []).map(m => ({ role: m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user', content: String(m.content === undefined ? '' : m.content) })) };
  if (!body.messages.length) throw err('messages 不能为空', 400);
  const th = presets.thinkingFor(type, model, s.thinking && s.thinking.mode, s.thinking && s.thinking.effort);
  Object.assign(body, th.body);
  if (th.note) notes.push(th.note);
  const tp = presets.temperatureFor(type, model, s.temperature);
  if (tp.value !== null) body.temperature = tp.value;
  if (tp.note) notes.push(tp.note);
  const hasAccountLimit = s.maxTokens !== null && s.maxTokens !== undefined && s.maxTokens !== '' && isFinite(Number(s.maxTokens)) && Number(s.maxTokens) > 0;
  const mt = hasAccountLimit ? s.maxTokens : o.maxTokens;
  if (mt !== null && mt !== undefined && mt !== '' && isFinite(Number(mt)) && Number(mt) > 0) body.max_tokens = Math.max(1, Math.min(131072, parseInt(mt, 10)));
  if (o.stream) { body.stream = true; body.stream_options = { include_usage: true }; }
  return { body, notes };
}
// 400 时按错误文字省略不兼容的参数（最多重试 4 次，每次只删一项）
const FALLBACK = [
  { re: /stream_options/i, drop: ['stream_options'], label: 'stream_options' },
  { re: /max_tokens/i, drop: ['max_tokens'], label: 'max_tokens' },
  { re: /temperature/i, drop: ['temperature'], label: 'temperature' },
  { re: /thinking|reasoning_effort|reasoning/i, drop: ['thinking', 'reasoning_effort'], label: '思考参数' },
];
function pickDropFor(status, text, body) {
  if (status !== 400 && status !== 422) return null;
  const t = String(text || '');
  for (const f of FALLBACK) if (f.re.test(t) && f.drop.some(k => Object.prototype.hasOwnProperty.call(body, k))) return f;
  return null;
}
function httpMessage(status, text) {
  let msg = '';
  try { const j = JSON.parse(text); msg = (j.error && (j.error.message || j.error.code)) || j.message || j.raw || ''; } catch (_) { msg = String(text || '').slice(0, 200); }
  const base = status === 401 ? 'API Key 无效或未授权' : status === 403 ? '无权访问（Key 权限或地域不匹配）' : status === 404 ? '模型不存在或 Base URL 不正确'
    : status === 429 ? '请求过多或额度不足' : status >= 500 ? '服务端错误，可稍后重试' : '请求被拒绝';
  return base + '（HTTP ' + status + '）' + (msg ? '：' + String(msg).slice(0, 300) : '');
}
function err(message, statusCode, extra) { const e = new Error(message); e.statusCode = statusCode || 500; if (extra) Object.assign(e, extra); return e; }

// 解析一行 SSE；返回 null 表示忽略，{done:true} 表示 [DONE]，否则 {chunk}
function sseLine(line, acc) {
  const l = String(line || '');
  if (!l.startsWith('data:')) return null;
  const payload = l.slice(5).trim();
  if (!payload) return null;
  if (payload === '[DONE]') return { done: true };
  let j; try { j = JSON.parse(payload); } catch (_) { return null; }
  const out = { delta: '', reasoning: 0, usage: null, model: '', finishReason: '' };
  if (j.model) out.model = String(j.model);
  if (j.usage) out.usage = j.usage;
  const c = j.choices && j.choices[0];
  if (c) {
    if (c.finish_reason) out.finishReason = String(c.finish_reason);
    const d = c.delta || c.message || {};
    if (typeof d.content === 'string' && d.content) out.delta = d.content;
    if (typeof d.reasoning_content === 'string' && d.reasoning_content) out.reasoning = d.reasoning_content.length;
    if (!out.usage && c.usage) out.usage = c.usage;
  }
  return out;
}
function normUsage(u) {
  if (!u || typeof u !== 'object') return null;
  const n = k => (Number(u[k]) || 0);
  return { prompt: n('prompt_tokens'), completion: n('completion_tokens'), total: n('total_tokens') || n('prompt_tokens') + n('completion_tokens') };
}

// 核心调用：{ account, messages, stream, onChunk(text, fullText), signal, timeoutMs, maxTokens }
async function chat(p) {
  const account = p.account;
  const key = apiKeyOf(account);
  if (!key) throw err('API Key 未配置', 400);
  const url = endpointOf(account) + '/chat/completions';
  const timeoutMs = Math.max(5000, Number(p.timeoutMs) || DEFAULT_TIMEOUT_MS);
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeoutMs);
  const ext = p.signal;
  const onAbort = () => ctl.abort();
  if (ext) { if (ext.aborted) ctl.abort(); else ext.addEventListener('abort', onAbort); }
  const omitted = [];
  const omittedKeys = new Set(); // 每次重试都会重新 buildRequest，省略过的参数要在后续请求里保持省略
  const notes = [];
  const t0 = Date.now();
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const built = buildRequest(account, { messages: p.messages, stream: !!p.stream, maxTokens: p.maxTokens });
      const body = built.body;
      for (const k of omittedKeys) delete body[k];
      for (const n of built.notes) if (!notes.includes(n)) notes.push(n);
      const r = await fetch(url, {
        method: 'POST', signal: ctl.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, Accept: p.stream ? 'text/event-stream' : 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) {
        const text = await r.text().catch(() => '');
        const drop = pickDropFor(r.status, text, body);
        if (drop) {
          for (const k of drop.drop) { delete body[k]; omittedKeys.add(k); }
          omitted.push(drop.label);
          if (!notes.includes('已自动省略参数 ' + drop.label + '（服务端提示不兼容）')) notes.push('已自动省略参数 ' + drop.label + '（服务端提示不兼容）');
          continue;
        }
        throw err(httpMessage(r.status, text), r.status === 401 || r.status === 403 ? 401 : r.status === 429 ? 429 : 502, { httpStatus: r.status, remoteText: String(text).slice(0, 500) });
      }
      const ctype = String(r.headers.get('content-type') || '');
      if (!p.stream || /application\/json/i.test(ctype)) {
        const j = await r.json();
        const c = (j.choices && j.choices[0]) || {};
        const m = c.message || {};
        const text = typeof m.content === 'string' ? m.content : '';
        if (p.onChunk && text) p.onChunk(text, text);
        return { text, model: j.model || body.model, requestedModel: body.model, usage: normUsage(j.usage), reasoningChars: (m.reasoning_content || '').length,
          finishReason: String(c.finish_reason || ''), maxTokens: body.max_tokens || null, outputLimitOmitted: omittedKeys.has('max_tokens'), omitted, notes, durationMs: Date.now() - t0 };
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder('utf-8');
      let buf = '', text = '', reasoning = 0, usage = null, model = '', finished = false, finishReason = '';
      const handle = line => {
        const ev = sseLine(line.replace(/\r$/, ''));
        if (!ev) return;
        if (ev.done) { finished = true; return; }
        if (ev.model) model = ev.model;
        if (ev.usage) usage = ev.usage;
        if (ev.finishReason) finishReason = ev.finishReason;
        reasoning += ev.reasoning || 0;
        if (ev.delta) { text += ev.delta; if (p.onChunk) p.onChunk(ev.delta, text); }
      };
      while (!finished) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); handle(line); if (finished) break; }
      }
      if (!finished && buf.trim()) handle(buf);
      if (!text && !usage) throw err('服务端返回了空响应（未收到 data 内容）', 502);
      return { text, model: model || body.model, requestedModel: body.model, usage: normUsage(usage), reasoningChars: reasoning,
        finishReason, maxTokens: body.max_tokens || null, outputLimitOmitted: omittedKeys.has('max_tokens'), omitted, notes, durationMs: Date.now() - t0 };
    }
    throw err('请求多次失败：服务端不接受当前参数', 502);
  } catch (e) {
    if (e && (e.name === 'AbortError' || e.code === 'ABORT_ERR')) {
      if (timedOut) throw err('请求超时（' + Math.round(timeoutMs / 1000) + ' 秒）', 504, { timeout: true });
      throw err('已取消', 499, { cancelled: true });
    }
    if (e && e.statusCode) throw e;
    throw err('网络错误：' + (e && e.message || e), 502, { network: true });
  } finally {
    clearTimeout(timer);
    if (ext) ext.removeEventListener('abort', onAbort);
  }
}
function ctxOf(m) {
  for (const k of ['context_length', 'context_window', 'max_input_tokens', 'max_context_length']) { const v = Number(m && m[k]); if (v > 0) return v; }
  return 0;
}
async function listModels(account, timeoutMs) {
  const key = apiKeyOf(account);
  if (!key) throw err('API Key 未配置', 400);
  const url = endpointOf(account) + '/models';
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs || 20000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' } });
    const text = await r.text();
    if (!r.ok) throw err(httpMessage(r.status, text), r.status === 401 ? 401 : 502, { httpStatus: r.status });
    const j = JSON.parse(text);
    const arr = Array.isArray(j.data) ? j.data : Array.isArray(j.models) ? j.models : Array.isArray(j) ? j : [];
    return arr.filter(m => m && m.id).map(m => ({ id: String(m.id), context: ctxOf(m) }));
  } catch (e) {
    if (e && e.name === 'AbortError') throw err('获取模型列表超时', 504);
    if (e && e.statusCode) throw e;
    throw err('获取模型列表失败：' + (e && e.message || e), 502);
  } finally { clearTimeout(t); }
}
async function testAccount(account) {
  try {
    const r = await chat({ account, messages: [{ role: 'user', content: '请只回复两个字母：OK（不要任何其它内容）。' }], stream: false, maxTokens: 16, timeoutMs: 60000 });
    // 只要接口正常返回且有内容即视为连通（部分模型未必原样回 “OK”，不能据此判失败）
    const ok = !!String(r.text).trim();
    const u = r.usage ? '（tokens ' + r.usage.prompt + '/' + r.usage.completion + '/' + r.usage.total + '）' : '';
    return { ok, message: '模型 ' + r.model + ' 已响应' + u + '：' + String(r.text).replace(/\s+/g, ' ').slice(0, 60) + (r.notes.length ? '；' + r.notes.join('；') : ''), model: r.model };
  } catch (e) { return { ok: false, message: e.message || String(e) }; }
}
module.exports = { id, kind, name, capabilities, buildRequest, pickDropFor, httpMessage, sseLine, normUsage, endpointOf, chat, listModels, testAccount, DEFAULT_TIMEOUT_MS };
