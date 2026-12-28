// 2026-12-28 实时生成：不依赖 DOM 的任务状态存储。
// 显示/关闭预览只改变选择，绝不 abort；editor.js 持有 AbortController。
export const TASK_STATUS_LABELS = { queued: '排队中', running: '生成中', done: '已完成', error: '失败', cancelled: '已取消', interrupted: '已中断' };
const tasks = new Map();
const listeners = new Set();
function copy(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
export function normalizeTask(raw) {
  const t = Object.assign({}, raw || {});
  t.id = String(t.id || '');
  t.status = Object.prototype.hasOwnProperty.call(TASK_STATUS_LABELS, t.status) ? t.status : 'queued';
  t.createdAt = t.createdAt || new Date().toISOString();
  t.updatedAt = t.updatedAt || t.createdAt;
  t.stages = Array.isArray(t.stages) ? t.stages : [];
  t.sources = Array.isArray(t.sources) ? t.sources : [];
  t.chars = Number(t.chars) || 0;
  t.stageTotal = Number(t.stageTotal) || t.stages.length;
  t.format = t.format === 'html' ? 'html' : 'md';
  if (t.text == null) t.text = '';
  return t;
}
export function taskActive(t) { return !!t && (t.status === 'queued' || t.status === 'running'); }
export function taskText(t) { return String(t && t.text || ''); }
export function taskTime(t) { return Date.parse(t && (t.createdAt || t.time) || 0) || Number(t && t.time) || 0; }
export function getTask(id) { return tasks.get(String(id || '')) || null; }
export function getTasks() { return Array.from(tasks.values()); }
export function getActiveTask() { return getTasks().find(taskActive) || null; }
export function upsertTask(raw) {
  if (!raw || !raw.id) return null;
  const old = tasks.get(raw.id);
  const prev = old ? copy(old) : null;
  // 列表 JSON 不含实时 text；不能覆盖已有流式内容。服务端持久化返回的新文本则完整合并。
  const t = normalizeTask(Object.assign({}, old || {}, raw));
  if (raw.text == null && old && old.text != null) t.text = old.text;
  // 原地更新：editor 与实时页必须共享任务引用，避免运行回调更新副本、
  // 实时页仍显示排队中，导致无法停止。
  let current = t;
  if (old) { Object.keys(old).forEach(k => delete old[k]); Object.assign(old, t); tasks.set(old.id, old); current = old; }
  else tasks.set(t.id, t);
  listeners.forEach(fn => { try { fn(current, prev); } catch (_) { /* UI 错误不影响生成 */ } });
  return current;
}
export function patchTask(id, patch) { const old = getTask(id); return old ? upsertTask(Object.assign({}, old, patch)) : null; }
export function onTasksChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function publicTask(t, includeText) {
  const out = copy(t);
  if (!includeText) delete out.text;
  out.stages = (out.stages || []).map(s => { const c = Object.assign({}, s); delete c.text; return c; });
  return out;
}
