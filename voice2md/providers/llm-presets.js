// 2026-12-27 第 8 批 D-1：文本模型厂商预设（官方文档核对于 2026-12-27）。
// 四家国产大模型都提供 OpenAI 兼容 /chat/completions，所以共用一个调用器（llm-openai.js），这里只放默认值与参数怪癖。
// 纯数据 + 纯函数；accounts.js 与 llm-openai.js 共用，避免循环依赖。
'use strict';
const LLM_TYPES = [
  { id: 'deepseek', kind: 'llm', name: 'DeepSeek', available: true, preset: true,
    baseUrl: 'https://api.deepseek.com', models: ['deepseek-flash', 'deepseek-v4-pro'],
    note: 'deepseek-flash 为最新版（V4.1 Flash）；旧名 deepseek-chat / deepseek-reasoner 已于 2026-07-24 停用' },
  { id: 'qwen', kind: 'llm', name: '通义千问（阿里云百炼）', available: true, preset: true,
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', models: ['qwen4-max', 'qwen3.8-max', 'qwen3.7-plus'],
    note: '建议改用业务空间专属域名 https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1；API Key 按地域绑定' },
  { id: 'zhipu', kind: 'llm', name: '智谱 GLM', available: true, preset: true,
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4', models: ['GLM-5.4', 'GLM-5.3', 'GLM-5.3-Flash', 'GLM-4.7', 'GLM-4.7-Flash'],
    note: 'GLM-5.3 / 5.4 / 5.3-Flash 不能关闭思考（传 disabled 会报错），只调低强度' },
  { id: 'kimi', kind: 'llm', name: 'Kimi（月之暗面）', available: true, preset: true,
    baseUrl: 'https://api.moonshot.cn/v1', models: ['kimi-k3.1-pro', 'kimi-k3.1-pro-highspeed', 'kimi-k3'],
    note: 'kimi-k3.x 的 temperature 固定 1.0（显式传值会被拒绝），默认不发送；国际站 https://api.moonshot.ai/v1' },
  { id: 'openai-compatible', kind: 'llm', name: 'OpenAI 兼容（自定义 Base URL）', available: true, preset: false,
    baseUrl: '', models: [], note: '任何提供 OpenAI /v1/chat/completions 的服务' },
  // 2026-12-27：用户决定 Ollama 维持灰卡、推迟开发（开发时间待定）→ 文案“待开发”
  { id: 'ollama', kind: 'llm', name: '本地 Ollama', available: false, preset: false, note: '待开发' },
];
function presetOf(type) { return LLM_TYPES.find(t => t.id === type) || null; }
function isZhipuForcedThinking(model) { return /^glm-5\.[3-9]/i.test(String(model || '')); }
function isGlm4(model) { return /^glm-4/i.test(String(model || '')); }
function isKimiK3(model) { return /^kimi-k3/i.test(String(model || '')); }
function isDeepSeek(type) { return type === 'deepseek'; }

// 思考模式：mode = auto | off | on；effort = low | high | max（留空 = 不发送）
// 返回 { body: 请求体要合并的字段, note: 说明（省略/改写原因）, dropped: 被省略的思考字段名 }
function thinkingFor(type, model, mode, effort) {
  const m = mode === 'off' || mode === 'on' ? mode : 'auto';
  const ef = ['low', 'high', 'max'].includes(effort) ? effort : '';
  const out = { body: {}, note: '' };
  const enable = b => Object.assign(out.body, b);
  if (m === 'on') {
    if (isDeepSeek(type)) enable({ thinking: { type: 'enabled' } });
    else if (type === 'zhipu') enable({ thinking: { type: 'enabled' } });
    if (ef) enable({ reasoning_effort: ef });
    return out;
  }
  // off / auto
  if (isDeepSeek(type)) {
    enable({ thinking: { type: 'disabled' } });
    return out;
  }
  if (type === 'zhipu') {
    if (isZhipuForcedThinking(model)) {
      out.body.reasoning_effort = ef && ef !== 'high' && ef !== 'max' ? ef : 'low';
      out.note = 'GLM-5.x 不支持关闭思考，已按' + (out.body.reasoning_effort === 'low' ? '低' : out.body.reasoning_effort) + '强度';
      return out;
    }
    if (isGlm4(model) || !model) { enable({ thinking: { type: 'disabled' } }); return out; }
    return out;
  }
  if (type === 'kimi' && isKimiK3(model)) {
    out.body.reasoning_effort = ef || 'low';
    out.note = 'kimi-k3.x 思考强度已设为' + out.body.reasoning_effort;
    return out;
  }
  if (ef) enable({ reasoning_effort: ef });
  return out;
}
// temperature：留空 = 不发送；kimi-k3.x 固定 1.0，发送会被拒绝 → 省略
function temperatureFor(type, model, t) {
  if (t === null || t === undefined || t === '') return { value: null, note: '' };
  const n = Number(t);
  if (!isFinite(n) || n < 0 || n >= 2) return { value: null, note: '' };
  if (type === 'kimi' && isKimiK3(model)) return { value: null, note: 'kimi-k3.x 的 temperature 固定 1.0，已省略' };
  return { value: n, note: '' };
}
module.exports = { LLM_TYPES, presetOf, thinkingFor, temperatureFor, isZhipuForcedThinking, isKimiK3 };
