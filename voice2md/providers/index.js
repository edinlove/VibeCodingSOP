// 识别服务适配器注册表（17.2）：type → provider。任务调度器只认 providerType，加新服务 = 新增适配器 + 注册类型。
'use strict';
const volcengine = require('./volcengine');
const REGISTRY = { [volcengine.id]: volcengine };
function getProvider(type) { return REGISTRY[type] || null; }
function list() {
  return Object.values(REGISTRY).map(p => ({ id: p.id, kind: p.kind, name: p.name, capabilities: p.capabilities }));
}
module.exports = { getProvider, list };
