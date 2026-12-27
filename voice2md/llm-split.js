// 2026-12-27 第 8 批 D-4：长文分段（纯函数）。segments.map(s => s.text).join('') === 原文（逐字可还原）。
// 切分：先按 # / ## / ### 标题切成小节；小节超过上限时按空行段落装包；单段仍超限时按字符硬切（尽量在换行处断）。
'use strict';
const HEADING = /^#{1,3}\s/;

function unitsOf(text) {
  const lines = String(text === undefined || text === null ? '' : text).split('\n');
  const units = [];
  let cur = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] + (i < lines.length - 1 ? '\n' : '');
    const isHeading = HEADING.test(line);
    const blankAfter = cur.endsWith('\n\n');
    if (isHeading && cur && !blankAfter) { units.push(cur); cur = line; continue; }
    cur += line;
    if (blankAfter) { units.push(cur); cur = ''; }
  }
  if (cur) units.push(cur);
  return units;
}
function hardSplit(u, limit) {
  const out = [];
  let rest = u;
  while (rest.length > limit) {
    let cut = limit;
    const nl = rest.lastIndexOf('\n', limit);
    if (nl > limit * 0.6) cut = nl + 1;
    out.push(rest.slice(0, cut)); rest = rest.slice(cut);
  }
  if (rest) out.push(rest);
  return out;
}
function splitText(text, limit) {
  const lim = Math.max(500, parseInt(limit, 10) || 60000);
  const src = String(text === undefined || text === null ? '' : text);
  if (!src) return [];
  const units = unitsOf(src).flatMap(u => (u.length > lim ? hardSplit(u, lim) : [u]));
  const segs = [];
  let cur = '';
  for (const u of units) {
    if (cur && cur.length + u.length > lim) { segs.push(cur); cur = ''; }
    cur += u;
  }
  if (cur) segs.push(cur);
  return segs.map((t, i) => ({ index: i + 1, chars: t.length, text: t }));
}
// 由模型上下文长度得到每段字符上限：取 contextRatio（默认 50%），未给出时用兜底值
function segmentLimit(cfg, contextTokens) {
  const c = cfg || {};
  const ratio = Number(c.contextRatio) > 0 && Number(c.contextRatio) < 1 ? Number(c.contextRatio) : 0.5;
  const fb = Number(c.segmentChars) > 0 ? Number(c.segmentChars) : 60000;
  const t = Number(contextTokens);
  if (t > 0) {
    // 中文约 1 字符 ≈ 0.6–0.7 token：按 token 换算字符后再取比例；上限 400000、下限 5000
    const byCtx = Math.floor(t / 0.7 * ratio);
    return Math.max(5000, Math.min(400000, byCtx));
  }
  return Math.max(5000, Math.min(400000, fb));
}
module.exports = { splitText, segmentLimit, unitsOf };
