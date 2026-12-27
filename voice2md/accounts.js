// 外部服务账户（唯一真实值）：<数据目录>/vcsop/api/accounts.json（Q23 A）。
// voice2md 的语音识别账户与阶段 D 的大模型账户都放这里；GET 只回掩码，写前备份到 backups/api/。
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const llmPresets = require('./providers/llm-presets');
const net = require('./net');

const SCHEMA = 1;
const ASR_TYPES = [
  { id: 'volcengine-seedasr', kind: 'asr', name: '火山引擎 语音识别（SeedASR）', available: true,
    note: '标准版 / 闲时版；识别 API 只收公网 URL，需要配置 TOS（对象存储）' },
];
// 2026-12-27 第 8 批 D-1：文本模型启用（DeepSeek / 通义千问 / 智谱 GLM / Kimi / OpenAI 兼容；Ollama 仍灰卡）。
// 预设（默认 Base URL、常用模型、参数怪癖）在 providers/llm-presets.js。
const LLM_TYPES = llmPresets.LLM_TYPES;
const TYPES = ASR_TYPES.concat(LLM_TYPES);
const SECRET_KEYS = ['apiKey', 'accessKey', 'secretKey'];
const STORAGE_KEYS = ['endpoint', 'bucket', 'region', 'accessKey', 'secretKey'];

function paths(workDir) {
  const root = path.resolve(workDir); // 2026-12-26：WORK_DIR 已经是数据根（<数据目录>/vcsop）
  return { apiDir: path.join(root, 'api'), file: path.join(root, 'api', 'accounts.json'), backupDir: path.join(root, 'backups', 'api') };
}
function ts() {
  const d = new Date(); const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}
function empty() { return { schema: SCHEMA, version: 0, updatedAt: null, defaults: { asr: null, llm: null }, accounts: [], llm: net.normalizeLlmConfig() }; }
function read(workDir) {
  const p = paths(workDir);
  let data = null;
  try { data = JSON.parse(fs.readFileSync(p.file, 'utf8')); } catch (_) { data = null; }
  if (!data || typeof data !== 'object' || !Array.isArray(data.accounts)) data = empty();
  data.schema = SCHEMA;
  data.defaults = Object.assign({ asr: null, llm: null }, data.defaults || {});
  data.version = Number(data.version) || 0;
  const ids = new Set(data.accounts.map(a => a.id));
  for (const k of Object.keys(data.defaults)) if (data.defaults[k] && !ids.has(data.defaults[k])) data.defaults[k] = null;
  return { data, exists: fs.existsSync(p.file) };
}
function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.' + crypto.randomBytes(3).toString('hex') + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  try { fs.renameSync(tmp, file); } catch (e) { try { fs.unlinkSync(tmp); } catch (_) {} throw e; }
}
function write(workDir, data, reason) {
  const p = paths(workDir);
  if (fs.existsSync(p.file)) {
    fs.mkdirSync(p.backupDir, { recursive: true });
    fs.copyFileSync(p.file, path.join(p.backupDir, 'accounts.json.' + ts() + '.' + (reason || 'save') + '.bak'));
  }
  data.schema = SCHEMA;
  data.version = (Number(data.version) || 0) + 1;
  data.updatedAt = new Date().toISOString();
  writeAtomic(p.file, JSON.stringify(data, null, 2) + '\n');
  return data;
}
function mask(s) {
  const v = String(s || '');
  if (!v) return null;
  if (v.length <= 6) return '已配置 · ' + v[0] + '…';
  return '已配置 · ' + v.slice(0, 2) + '…' + v.slice(-2);
}
function str(v, max) { return String(v === undefined || v === null ? '' : v).trim().slice(0, max || 200); }
function num(v, def, min, max) { const n = parseInt(v, 10); if (!isFinite(n)) return def; return Math.max(min, Math.min(max, n)); }
function normalizeSettings(kind, s) {
  const o = s || {};
  const out = {};
  if (kind === 'asr') {
    out.resourceId = str(o.resourceId, 80) || 'volc.seedasr.auc';
    out.maxConcurrentTasks = num(o.maxConcurrentTasks, 3, 1, 8);
    out.timeoutSeconds = num(o.timeoutSeconds, 1800, 60, 3 * 3600);
    out.ffmpegPath = str(o.ffmpegPath, 500);
    out.endpoints = { baseUrl: str(o.endpoints && o.endpoints.baseUrl, 300), tosEndpointOverride: str(o.endpoints && o.endpoints.tosEndpointOverride, 300) };
    if (!out.endpoints.baseUrl) delete out.endpoints.baseUrl;
    if (!out.endpoints.tosEndpointOverride) delete out.endpoints.tosEndpointOverride;
  } else {
    out.baseUrl = str(o.baseUrl, 300);
    out.model = str(o.model, 120);
    // temperature：留空 = 不发送（Kimi k3.x 固定 1.0）；范围 [0, 2)
    const t = o.temperature;
    if (t === null || t === undefined || String(t).trim() === '') out.temperature = null;
    else { const n = Number(t); out.temperature = isFinite(n) && n >= 0 && n < 2 ? Math.round(n * 100) / 100 : null; }
    out.maxTokens = (o.maxTokens === null || o.maxTokens === undefined || String(o.maxTokens).trim() === '') ? null : num(o.maxTokens, 0, 1, 131072) || null;
    const th = o.thinking || {};
    out.thinking = { mode: ['auto', 'off', 'on'].includes(th.mode) ? th.mode : 'auto', effort: ['low', 'high', 'max'].includes(th.effort) ? th.effort : '' };
    const ct = num(o.contextTokens, 0, 0, 20000000);
    if (ct > 0) out.contextTokens = ct;
  }
  return out;
}
function normalizeSecrets(kind, s, prev) {
  const o = s || {}; const base = prev || {};
  const out = {};
  if (kind === 'asr') {
    out.apiKey = base.apiKey || '';
    const st = Object.assign({}, base.storage || {});
    for (const k of STORAGE_KEYS) st[k] = str(st[k], 400);
    if (!st.region) st.region = 'cn-beijing';
    out.storage = st;
  } else {
    out.apiKey = base.apiKey || '';
    out.baseUrl = base.baseUrl || '';
  }
  return out;
}
// 输入：{id?, kind, type, name, enabled, settings, secrets:{apiKey?, accessKey?, secretKey?, endpoint?, bucket?, region?}, setDefault}
function save(workDir, input) {
  const r = read(workDir); const data = r.data;
  const kind = input.kind === 'llm' ? 'llm' : 'asr';
  const type = TYPES.find(t => t.id === input.type && t.kind === kind);
  if (!type) throw bad('未知的服务类型：' + input.type);
  if (!type.available) throw bad(type.name + ' ' + (type.note || '') + '，暂未启用');
  const name = str(input.name, 80);
  if (!name) throw bad('名称不能为空');
  let acc = input.id ? data.accounts.find(a => a.id === input.id) : null;
  if (input.id && !acc) throw bad('账户不存在：' + input.id, 404);
  if (data.accounts.some(a => a !== acc && a.name === name)) throw bad('账户名称重复：' + name);
  const now = new Date().toISOString();
  if (!acc) {
    acc = { id: 'acc-' + crypto.randomBytes(6).toString('hex'), kind, type: type.id, createdAt: now, status: {} };
    data.accounts.push(acc);
  }
  acc.name = name; acc.type = type.id; acc.updatedAt = now;
  acc.enabled = input.enabled === undefined ? true : !!input.enabled;
  acc.settings = normalizeSettings(kind, input.settings);
  const sec = input.secrets || {};
  acc.secrets = normalizeSecrets(kind, sec, acc.secrets);
  const s = sec;
  if (typeof s.apiKey === 'string' && s.apiKey.trim()) acc.secrets.apiKey = s.apiKey.trim();
  if (kind === 'asr') {
    acc.secrets.storage = acc.secrets.storage || {};
    for (const k of STORAGE_KEYS) if (typeof s[k] === 'string' && s[k].trim()) acc.secrets.storage[k] = s[k].trim();
  }
  if (input.clearSecrets && Array.isArray(input.clearSecrets)) {
    for (const k of input.clearSecrets) {
      if (k === 'apiKey') acc.secrets.apiKey = '';
      if (kind === 'asr' && STORAGE_KEYS.includes(k)) acc.secrets.storage[k] = '';
    }
  }
  const isNew = !input.id;
  if (input.setDefault || isNew) { if (!data.defaults[kind] || input.setDefault) data.defaults[kind] = acc.id; }
  write(workDir, data, isNew ? 'new' : 'save');
  return { data, account: acc };
}
function remove(workDir, id, confirmText) {
  const r = read(workDir); const data = r.data;
  const acc = data.accounts.find(a => a.id === id);
  if (!acc) throw bad('账户不存在：' + id, 404);
  if (String(confirmText || '') !== acc.name) throw bad('确认文字与账户名称不一致（应输入：' + acc.name + '）');
  data.accounts = data.accounts.filter(a => a.id !== id);
  for (const k of Object.keys(data.defaults)) if (data.defaults[k] === id) data.defaults[k] = null;
  const next = data.accounts.find(a => a.kind === acc.kind && a.enabled);
  if (next && !data.defaults[acc.kind]) data.defaults[acc.kind] = next.id;
  write(workDir, data, 'delete');
  return { data, account: acc };
}
function setDefault(workDir, id) {
  const r = read(workDir); const data = r.data;
  const acc = data.accounts.find(a => a.id === id);
  if (!acc) throw bad('账户不存在：' + id, 404);
  if (!acc.enabled) throw bad('账户已停用，不能设为默认');
  data.defaults[acc.kind] = acc.id;
  write(workDir, data, 'default');
  return { data, account: acc };
}
// 2026-12-26 三期（第 3 项）：设置 → 大模型API 每个账户“保存”之后的“停用/启用”按钮。只切换 enabled，不读取/提交表单字段，避免未保存的修改被一起写入。
function setEnabled(workDir, id, enabled) {
  const r = read(workDir); const data = r.data;
  const acc = data.accounts.find(a => a.id === id);
  if (!acc) throw bad('账户不存在：' + id, 404);
  acc.enabled = !!enabled;
  acc.updatedAt = new Date().toISOString();
  write(workDir, data, acc.enabled ? 'enable' : 'disable');
  return { data, account: acc };
}
function updateStatus(workDir, id, status) {
  const r = read(workDir); const data = r.data;
  const acc = data.accounts.find(a => a.id === id);
  if (!acc) return null;
  acc.status = Object.assign({}, acc.status || {}, status);
  write(workDir, data, 'status');
  return acc;
}
function bad(msg, code) { const e = new Error(msg); e.statusCode = code || 400; return e; }
function publicView(acc, defaults) {
  const sec = acc.secrets || {}; const st = sec.storage || {};
  return {
    id: acc.id, kind: acc.kind, type: acc.type, name: acc.name, enabled: acc.enabled !== false,
    isDefault: (defaults || {})[acc.kind] === acc.id,
    createdAt: acc.createdAt, updatedAt: acc.updatedAt,
    settings: normalizeSettings(acc.kind, acc.settings),
    secretsConfigured: { apiKey: !!sec.apiKey, accessKey: !!st.accessKey, secretKey: !!st.secretKey },
    secretsMasked: { apiKey: mask(sec.apiKey), accessKey: mask(st.accessKey), secretKey: mask(st.secretKey) },
    storage: { endpoint: st.endpoint || '', bucket: st.bucket || '', region: st.region || 'cn-beijing', configured: !!(st.endpoint && st.bucket && st.accessKey && st.secretKey) },
    status: acc.status || {},
  };
}
function list(workDir) {
  const r = read(workDir);
  return { version: r.data.version, updatedAt: r.data.updatedAt, exists: r.exists, defaults: r.data.defaults, accounts: r.data.accounts.map(a => publicView(a, r.data.defaults)) };
}
function missing(acc) {
  const sec = (acc && acc.secrets) || {}; const st = sec.storage || {}; const out = [];
  if (!sec.apiKey) out.push('API Key');
  if (acc && acc.kind === 'llm') {
    if (!(acc.settings && acc.settings.baseUrl)) out.push('Base URL');
    if (!(acc.settings && acc.settings.model)) out.push('模型');
    return out;
  }
  if (!st.endpoint) out.push('TOS Endpoint');
  if (!st.bucket) out.push('TOS Bucket');
  if (!st.accessKey) out.push('TOS Access Key');
  if (!st.secretKey) out.push('TOS Secret Key');
  return out;
}
function shortName(name) {
  let s = String(name || '').replace(/火山引擎|Volcengine|volcengine|SeedASR|seedasr|语音识别|ASR/g, '').replace(/通义千问|阿里云百炼|DeepSeek|deepseek|OpenAI|openai|兼容/g, '').replace(/[\\/:*?"<>|\r\n\t]/g, '').replace(/[（）()]/g, '').trim();
  s = s.replace(/\s+/g, '-');
  if (!s) s = 'service';
  return Array.from(s).slice(0, 30).join('');
}
// 2026-12-27 第 8 批 D-1：大模型调用配置（远程档位、分段阈值、超时、并发）存在 accounts.json 的顶层 llm 字段（同一份文件、同一套备份 backups/api/）
function llmConfig(workDir) { const r = read(workDir); return net.normalizeLlmConfig(r.data.llm); }
function writeLlmConfig(workDir, patch) {
  const r = read(workDir); const data = r.data;
  data.llm = net.normalizeLlmConfig(Object.assign({}, data.llm || {}, patch || {}));
  write(workDir, data, 'llm-config');
  return data.llm;
}
module.exports = { SCHEMA, TYPES, paths, read, write, save, remove, setDefault, setEnabled, updateStatus, publicView, list, missing, shortName, mask, bad, llmConfig, writeLlmConfig };
