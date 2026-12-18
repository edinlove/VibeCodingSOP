// 前端日志（方案 A：<WORK_DIR>/logs/client.log，由 server.js 的 POST /api/log 落盘）
// 只记消息与摘要，不写节点正文。
export function clientLog(level, msg, data) {
  try {
    // 离线或服务已停止：不发请求（避免控制台/网络面板刷屏），功能不受影响
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (globalThis.__vcsopServerDown === true) return;
    const entry = {
      level: (level === 'error' || level === 'warn' || level === 'debug') ? level : 'info',
      msg: String(msg || '').slice(0, 500),
      data: data || null,
    };
    if (entry.data) {
      try { const ds = JSON.stringify(entry.data); if (ds.length > 1000) entry.data = ds.slice(0, 1000); } catch (e2) { entry.data = null; }
    }
    const body = JSON.stringify(entry);
    if (navigator.sendBeacon) {
      try { if (navigator.sendBeacon('/api/log', new Blob([body], { type: 'application/json' }))) return; } catch (e3) { /* fallthrough */ }
    }
    fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }).catch(function () {});
  } catch (e) { /* 日志失败不影响功能 */ }
}
