// 2026-12-27 第 8 批 D-1：设置 → 大模型API → 文本处理卡片的流式调用（/api/llm/chat 为 SSE：event:/data: 行，空行分隔）。
// 只负责“读流 + 解析事件 + 转发给回调”，不做 UI；解析器为纯函数，可在 Node 测试里直接执行。
export function sseParser() {
  let buf = '';
  return {
    push(text) {
      buf += String(text || '');
      return drain();
    },
    end() {
      // 末尾没有空行也按一条事件处理
      if (buf.trim()) { buf += '\n\n'; return drain(); }
      return [];
    },
  };
  function drain() {
    const out = [];
    let idx;
    while ((idx = buf.search(/\r?\n\r?\n/)) >= 0) {
      const block = buf.slice(0, idx);
      buf = buf.slice(idx).replace(/^\r?\n\r?\n/, '');
      let ev = 'message'; const data = [];
      for (const line of block.split(/\r?\n/)) {
        if (!line || line.startsWith(':')) continue;           // 注释 / ping
        if (line.startsWith('event:')) ev = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
      if (!data.length) continue;
      const raw = data.join('\n');
      let json = null;
      try { json = JSON.parse(raw); } catch (_) { json = null; }
      out.push({ event: ev, data: json, raw });
    }
    return out;
  }
}

// 调用 /api/llm/chat；onEvent(ev, data)。返回 { done, cancelled, error }；HTTP 非 200 抛错（带服务端 message）。
export async function streamChat({ url = '/api/llm/chat', body, signal, onEvent } = {}) {
  const r = await fetch(url, { method: 'POST', cache: 'no-store', signal, headers: { 'Content-Type': 'application/json', 'x-vcsop-api': '1' }, body: JSON.stringify(body || {}) });
  const ctype = r.headers.get('content-type') || '';
  if (!r.ok || !/text\/event-stream/.test(ctype)) {
    let d = null; try { d = await r.json(); } catch (_) { d = null; }
    throw new Error((d && (d.message || d.error)) || ('HTTP ' + r.status));
  }
  const parser = sseParser();
  const reader = r.body.getReader();
  const dec = new TextDecoder('utf-8');
  let result = { done: null, cancelled: false, error: null };
  const handle = list => {
    for (const e of list) {
      if (onEvent) { try { onEvent(e.event, e.data); } catch (_) { /* 回调错误不影响读流 */ } }
      if (e.event === 'done') result.done = e.data;
      else if (e.event === 'error') { result.error = (e.data && (e.data.message || e.data.error)) || '调用失败'; if (e.data && (e.data.status === 'cancelled' || e.data.cancelled)) result.cancelled = true; }
    }
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      handle(parser.push(dec.decode(value, { stream: true })));
    }
    handle(parser.push(dec.decode()));
    handle(parser.end());
  } catch (e) {
    if (signal && signal.aborted) result.cancelled = true;
    else throw e;
  }
  return result;
}
