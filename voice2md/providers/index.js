// 识别服务适配器注册表（17.2）：type → provider。任务调度器只认 providerType，加新服务 = 新增适配器 + 注册类型。
// 2026-12-27 第 8 批 D-1：文本模型（kind = llm）共用 OpenAI 兼容调用器（llm-openai.js），按厂商预设 id 注册。
'use strict';
const volcengine = require('./volcengine');
const llmOpenai = require('./llm-openai');
const llmPresets = require('./llm-presets');
const REGISTRY = { [volcengine.id]: volcengine };
for (const t of llmPresets.LLM_TYPES) {
  if (t.available && t.kind === 'llm') REGISTRY[t.id] = Object.assign({}, llmOpenai, { id: t.id, name: t.name, preset: t.preset });
}
function getProvider(type) { return REGISTRY[type] || null; }
function list() {
  return Object.values(REGISTRY).map(p => ({ id: p.id, kind: p.kind, name: p.name, capabilities: p.capabilities }));
}
module.exports = { getProvider, list };
