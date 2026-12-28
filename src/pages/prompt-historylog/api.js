// Prompt History Log API：原页面直接 fetch；共享 getJson 带重试，行为不同。
// 2026-12-18 Q7.1：opts = { mode: name|title|recent5|day1|week7, q: 关键词, types: 'md,json' }
// 2026-12-28 第 13 批（3.6）：opts.source = builder|prompt|deck|a|llm（空 = 全部）；返回项带 path（a/、llm/ 子目录前缀）与 source
export function listHistoryLog(page, pageSize, opts) {
  var o = opts || {};
  var params = new URLSearchParams();
  params.set('page', String(page));
  params.set('limit', String(pageSize));
  if (o.mode) params.set('mode', o.mode);
  if (o.q) params.set('q', o.q);
  if (o.types) params.set('types', o.types);
  if (o.source) params.set('source', o.source);
  return fetch('/api/prompt/historylog?' + params.toString(), { cache: 'no-store' })
    .then(function(res) { return res.json(); });
}

export function fetchHistoryLogFile(fileName) {
  return fetch('/api/prompt/historylog/' + encodeURIComponent(fileName), { cache: 'no-store' })
    .then(function(res) { return res.json(); });
}
