'use strict';
/*
 * VCSOP DeckScript 产物格式：c.md → HTML 单文件渲染器（2026-12-28 第 14+15 批，Q1 A / Q3 A / Q4 A / Q5 A / Q6 A）
 *
 * - 零依赖（marked 用 assets/marked.min.js，惰性 require），不依赖 DOM；hosts/server.js 与 test 直接 require。
 * - c 始终是 Markdown 源：本模块只负责渲染；分段 / 合并 / 附录 D / Slide 解析都不变。
 * - 规格：通用 HTML5、viewport 手机适配、思源宋体（内嵌常用字子集，可切“只用系统宋体”）、正文 16px（小四 = 12pt）、
 *   默认窄边距（手机 10px 内边距、0 外边距；桌面 1100px 居中），阅读器右上角可切换 窄/宽、A-/A+、深/浅/自动。
 * - 附录 A–D 默认折叠；正文原始 HTML 一律转义；```html 块按白名单清洗（去 script / iframe / on* / javascript: / 外链 img）；
 *   ```chart / ```timeline / ```compare / ```flow / ```cards 渲染为内联 SVG / 卡片（第 15 批）。
 * - CSP：default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; img-src data:
 *   → 单文件离线打开，不加载任何外链资源。
 */
const fs = require('fs');
const path = require('path');

const RENDERER_VERSION = '1.0.0';
const FONT_REL = 'assets/fonts/source-han-serif-sc-common.woff2';
const HTML_OPTIONS_DEFAULT = Object.freeze({ font: 'embedded', margins: 'narrow', theme: 'auto', appendix: 'collapsed', timestamps: 'collapsed' });
const APPX_TITLES = { A: '裁剪说明', B: '关键问题与回答要点', C: '结构化附录（JSON）', D: '生成信息（VCSOP 追溯用）' };

// ---------- 基础 ----------
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function unesc(s) {
  return String(s).replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}
function stripTags(html) { return unesc(String(html || '').replace(/<[^>]*>/g, '')).trim(); }
function cut(s, n) { const t = String(s == null ? '' : s).trim(); return Array.from(t).length > n ? Array.from(t).slice(0, n - 1).join('') + '…' : t; }
function fmtNum(v) {
  const n = Number(v);
  if (!isFinite(n)) return String(v == null ? '' : v);
  if (Math.abs(n) >= 1e8) return (n / 1e8).toFixed(Math.abs(n) >= 1e9 ? 1 : 2).replace(/\.?0+$/, '') + '亿';
  if (Math.abs(n) >= 1e4) return (n / 1e4).toFixed(Math.abs(n) >= 1e5 ? 1 : 2).replace(/\.?0+$/, '') + '万';
  return String(Math.round(n * 100) / 100);
}
function pad2(n) { return n < 10 ? '0' + n : String(n); }
function fmtTime(v) {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(v);
  if (isNaN(d.getTime())) return String(v);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function normalizeHtmlOptions(o) {
  o = o && typeof o === 'object' ? o : {};
  const pick = (k, list) => { const v = String(o[k] || '').toLowerCase(); return list.indexOf(v) >= 0 ? v : HTML_OPTIONS_DEFAULT[k]; };
  return { font: pick('font', ['embedded', 'system']), margins: pick('margins', ['narrow', 'wide']), theme: pick('theme', ['auto', 'light', 'dark']), appendix: pick('appendix', ['collapsed', 'open']), timestamps: pick('timestamps', ['collapsed', 'open', 'hidden']) };
}

let _timestampIcons = null;
function timestampIcons() {
  if (!_timestampIcons) {
    const read = n => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', 'assets', n)).toString('base64');
    _timestampIcons = { expand: read('icon-expand-timestamp.png'), collapse: read('icon-collapse-timestamp.png') };
  }
  return _timestampIcons;
}
function annotateTimestamps(html, mode) {
  const TIME = '(?:\\d{1,2}:\\d{2}(?::\\d{2})?)';
  const RANGE = '(?:\\s*[–—~～-]\\s*\\[?' + TIME + '\\]?)?';
  const re = new RegExp('([（(]\\s*\\[?' + TIME + '\\]?' + RANGE + '\\s*[)）]|\\[' + TIME + '\\]' + RANGE + ')', 'g');
  const icons = timestampIcons();
  let inSkip = 0;
  return String(html).replace(/<[^>]*>|[^<]+/g, part => {
    if (/^</.test(part)) {
      if (/^<(pre|code|script|style)\b/i.test(part)) inSkip++;
      else if (/^<\/(pre|code|script|style)>/i.test(part)) inSkip = Math.max(0, inSkip - 1);
      return part;
    }
    if (inSkip) return part;
    // 只给真正的分/秒时间戳加开关，不把年份/日期/版本号当时间戳。
    // 必须保持 marked 输出为已转义的文本片段，不能先 unesc 再回填（会重新启用原始 HTML）。
    const marked = part.replace(re, (whole, raw) => {
      if (mode === 'hidden') return '';
      const original = whole;
      const btn = '<button type="button" class="dr-ts-btn" data-timestamp="' + esc(original) + '" data-icon-expand="' + icons.expand + '" data-icon-collapse="' + icons.collapse + '" aria-expanded="' + (mode === 'open' ? 'true' : 'false') + '" title="' + (mode === 'open' ? '折叠时间戳' : '展开时间戳') + '"><img alt="" src="' + (mode === 'open' ? icons.collapse : icons.expand) + '"></button>';
      return '<span class="dr-ts' + (mode === 'open' ? ' is-open' : '') + '"><span class="dr-ts-value">' + esc(raw) + '</span>' + btn + '</span>';
    });
    return marked;
  });
}
function htmlFileName(mdName) {
  const n = String(mdName || '未命名.md').split(/[\\/]/).pop() || '未命名.md';
  return /\.md$/i.test(n) ? n.replace(/\.md$/i, '.html') : n + '.html';
}

// ---------- 附录拆分（附录 A/B/D = “## 附录 X：…”；附录 C = 文末 ```json 块） ----------
function takeJsonFence(lines) {
  const s = lines.findIndex(l => /^\s*```json\s*$/i.test(l));
  if (s < 0) return null;
  let e = s + 1;
  while (e < lines.length && !/^\s*```\s*$/.test(lines[e])) e++;
  return { json: lines.slice(s + 1, e).join('\n'), rest: lines.slice(0, s).concat(lines.slice(e + 1)) };
}
function extractAppendices(md) {
  const lines = String(md == null ? '' : md).replace(/\r\n?/g, '\n').split('\n');
  const heads = [];
  lines.forEach((l, i) => {
    const m = l.match(/^##\s*附录\s*([A-D])\s*[：:]\s*(.*)$/);
    if (m) heads.push({ i, key: m[1], title: m[2].trim() });
  });
  const bodyEnd = heads.length ? heads[0].i : lines.length;
  let body = lines.slice(0, bodyEnd);
  const appendices = [];
  let jsonFound = false;
  heads.forEach((h, k) => {
    const seg = lines.slice(h.i + 1, k + 1 < heads.length ? heads[k + 1].i : lines.length);
    let rest = seg;
    const j = takeJsonFence(seg);
    if (j && !jsonFound) { jsonFound = true; appendices.push({ key: 'C', title: APPX_TITLES.C, text: j.json, json: true }); rest = j.rest; }
    appendices.push({ key: h.key, title: h.title || APPX_TITLES[h.key], md: rest.join('\n').trim(), json: false });
  });
  if (!jsonFound) {
    const j = takeJsonFence(body);
    if (j) { jsonFound = true; appendices.push({ key: 'C', title: APPX_TITLES.C, text: j.json, json: true }); body = j.rest; }
  }
  appendices.sort((a, b) => a.key.localeCompare(b.key));
  return { body: body.join('\n'), appendices };
}

// ---------- HTML 片段白名单清洗（```html 块） ----------
const SAFE_TAGS = new Set('div span p ul ol li table thead tbody tfoot tr th td caption b strong i em u s mark small sup sub br hr details summary figure figcaption dl dt dd code pre section h3 h4 h5 h6 blockquote a img'.split(' '));
const SAFE_ATTRS = new Set(['class', 'style', 'colspan', 'rowspan', 'title', 'lang', 'dir', 'open', 'start', 'type', 'scope', 'align', 'href', 'src', 'alt', 'width', 'height', 'aria-label', 'aria-hidden', 'role']);
const DROP_BLOCK = 'iframe|object|embed|form|input|button|select|textarea|video|audio|source|track|link|meta|base|template|noscript|svg|math|canvas|xmp|plaintext|marquee';
function cleanStyle(v) {
  let s = String(v);
  s = s.replace(/url\s*\(\s*(['"]?)[\s\S]*?\1\s*\)/gi, '');
  s = s.replace(/@import[^;]*;?/gi, '');
  s = s.replace(/expression\s*\(/gi, '').replace(/javascript\s*:/gi, '').replace(/behavior\s*:/gi, '');
  return s.trim().replace(/;+$/, '');
}
function sanitizeHtmlFragment(html) {
  let s = String(html == null ? '' : html);
  let removed = 0;
  s = s.replace(/<!--[\s\S]*?-->/g, () => { removed++; return ''; });
  s = s.replace(new RegExp('<(' + DROP_BLOCK + ')\\b[\\s\\S]*?<\\/\\1\\s*>', 'gi'), () => { removed++; return ''; });
  s = s.replace(new RegExp('<\\/?(' + DROP_BLOCK + '|script|style)\\b[^>]*>', 'gi'), () => { removed++; return ''; });
  s = s.replace(/<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g, (tag, slash, name, attrs) => {
    const n = String(name).toLowerCase();
    if (!SAFE_TAGS.has(n)) { removed++; return ''; }
    if (slash) return '</' + n + '>';
    let safe = '';
    const attrRe = /\s+([a-zA-Z_:][-\w:.]*)(\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g;
    let m;
    while ((m = attrRe.exec(attrs))) {
      const an = m[1].toLowerCase();
      if (!m[2]) { if (an === 'open') safe += ' open'; continue; }
      let av = m[3];
      if (/^["']/.test(av)) av = av.slice(1, -1);
      av = unesc(av);
      if (/^on/i.test(an) || !SAFE_ATTRS.has(an)) { removed++; continue; }
      if (an === 'href') {
        const h = av.trim();
        if (/^\s*(javascript|vbscript|data)\s*:/i.test(h)) { removed++; continue; }
        safe += ' href="' + esc(h) + '"' + (/^https?:/i.test(h) ? ' target="_blank" rel="noopener noreferrer"' : '');
        continue;
      }
      if (an === 'src') {
        if (n !== 'img' || !/^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/i.test(av.trim())) { removed++; continue; }
        safe += ' src="' + esc(av.trim()) + '" alt="' + esc('') + '"';
        continue;
      }
      if (an === 'style') { const st = cleanStyle(av); if (st) safe += ' style="' + esc(st) + '"'; continue; }
      if (an === 'type' && !/^[aAiI1]$/.test(av)) { removed++; continue; }
      if (an === 'width' || an === 'height' || an === 'start' || an === 'colspan' || an === 'rowspan') {
        if (!/^\d{1,5}%?$/.test(av.trim())) { removed++; continue; }
      }
      safe += ' ' + an + '="' + esc(av) + '"';
    }
    return '<' + n + safe + '>';
  });
  return { html: s, removed };
}

// ---------- 图表块（第 15 批，Q5 A） ----------
function parseJsonObj(text) {
  try { const v = JSON.parse(String(text || '').trim()); return v && typeof v === 'object' ? v : null; } catch (_) { return null; }
}
function blockErr(lang, src, msg) {
  return '<figure class="dchart dr-chart-err" data-type="' + esc(lang) + '"><div class="dc-err">' + esc(msg) + '，已按原文显示</div><pre class="dr-code" data-lang="' + esc(lang) + '"><code>' + esc(String(src || '').trim()) + '</code></pre></figure>\n';
}
function fig(type, title, source, inner) {
  return '<figure class="dchart" data-type="' + esc(type) + '">' + (title ? '<figcaption>' + esc(title) + '</figcaption>' : '') + inner + (source ? '<div class="dc-src">来源：' + esc(source) + '</div>' : '') + '</figure>\n';
}
function normSeries(m) {
  const list = Array.isArray(m.series) ? m.series : (Array.isArray(m.items) ? m.items : []);
  return list.map(x => {
    if (x == null) return null;
    if (typeof x !== 'object') return { label: String(x), value: NaN, raw: x };
    return { label: String(x.label == null ? (x.name == null ? '' : x.name) : x.label), value: x.value == null ? NaN : Number(String(x.value).replace(/[,\s]/g, '')), raw: x.value, note: x.note == null ? '' : String(x.note) };
  }).filter(Boolean);
}
function chartBar(m) {
  const s = normSeries(m);
  if (!s.length) return blockErr('chart', JSON.stringify(m, null, 2), 'series 为空');
  const vals = s.map(x => (isFinite(x.value) ? x.value : 0));
  const max = Math.max.apply(null, vals.concat([0])) || 1;
  const rowH = 30, top = 6, W = 360, LW = 104, BW = W - LW - 66;
  const H = top * 2 + s.length * rowH;
  const unit = m.unit == null ? '' : String(m.unit);
  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(m.title || '柱状图') + '" class="dc-svg dc-bar">';
  s.forEach((x, i) => {
    const y = top + i * rowH;
    const w = isFinite(x.value) ? Math.max(2, Math.round(BW * Math.max(0, x.value) / max)) : 0;
    const v = isFinite(x.value) ? fmtNum(x.value) + unit : String(x.raw == null ? '-' : x.raw);
    svg += '<text x="0" y="' + (y + 19) + '" class="dc-l">' + esc(cut(x.label, 8)) + '</text>';
    svg += '<rect x="' + LW + '" y="' + (y + 6) + '" width="' + w + '" height="18" rx="3" class="dc-b" style="--i:' + i + '"></rect>';
    svg += '<text x="' + (LW + w + 5) + '" y="' + (y + 19) + '" class="dc-v">' + esc(v) + '</text>';
  });
  svg += '</svg>';
  return fig('bar', m.title, m.source, svg);
}
function chartLine(m) {
  const s = normSeries(m);
  if (s.length < 2) return blockErr('chart', JSON.stringify(m, null, 2), '折线图至少需要 2 个数据点');
  const nums = s.map(x => (isFinite(x.value) ? x.value : 0));
  let lo = Math.min.apply(null, nums), hi = Math.max.apply(null, nums);
  if (lo === hi) { hi = lo + 1; lo = lo - 1; }
  const W = 360, H = 170, L = 34, R = 12, T = 12, B = 30;
  const px = i => L + (W - L - R) * (s.length === 1 ? 0.5 : i / (s.length - 1));
  const py = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const pts = s.map((x, i) => px(i).toFixed(1) + ',' + py(isFinite(x.value) ? x.value : 0).toFixed(1));
  const unit = m.unit == null ? '' : String(m.unit);
  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(m.title || '折线图') + '" class="dc-svg dc-line">';
  svg += '<line x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '" class="dc-axis"></line>';
  svg += '<text x="0" y="' + (T + 8) + '" class="dc-y">' + esc(fmtNum(hi) + unit) + '</text>';
  svg += '<text x="0" y="' + (H - B) + '" class="dc-y">' + esc(fmtNum(lo) + unit) + '</text>';
  svg += '<polyline points="' + pts.join(' ') + '" class="dc-poly"></polyline>';
  const step = Math.ceil(s.length / 6);
  s.forEach((x, i) => {
    const cx = px(i), cy = py(isFinite(x.value) ? x.value : 0);
    svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="3.2" class="dc-dot" style="--i:' + i + '"><title>' + esc(x.label + ' ' + (isFinite(x.value) ? fmtNum(x.value) + unit : x.raw)) + '</title></circle>';
    if (i % step === 0 || i === s.length - 1) svg += '<text x="' + cx.toFixed(1) + '" y="' + (H - B + 16) + '" text-anchor="middle" class="dc-x">' + esc(cut(x.label, 6)) + '</text>';
  });
  svg += '</svg>';
  return fig('line', m.title, m.source, svg);
}
const DONUT_COLORS = ['#9c3d3d', '#3d6c9c', '#6a8f3d', '#b07b2e', '#6d5a8f', '#3d8f86', '#8f3d74', '#7a7a7a'];
function chartDonut(m) {
  const s = normSeries(m).filter(x => isFinite(x.value) && x.value >= 0);
  const total = s.reduce((a, x) => a + x.value, 0);
  if (!s.length || total <= 0) return blockErr('chart', JSON.stringify(m, null, 2), '环形图需要至少 1 个正数数据');
  const R = 46, C = 2 * Math.PI * R, unit = m.unit == null ? '' : String(m.unit);
  let off = 0;
  let svg = '<svg viewBox="0 0 110 110" role="img" aria-label="' + esc(m.title || '环形图') + '" class="dc-svg dc-donut"><g transform="rotate(-90 55 55)">';
  svg += '<circle cx="55" cy="55" r="' + R + '" class="dc-track"></circle>';
  s.forEach((x, i) => {
    const len = C * x.value / total;
    svg += '<circle cx="55" cy="55" r="' + R + '" class="dc-seg" stroke="' + DONUT_COLORS[i % DONUT_COLORS.length] + '" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '"><title>' + esc(x.label + ' ' + fmtNum(x.value) + unit) + '</title></circle>';
    off += len;
  });
  svg += '</g><text x="55" y="52" text-anchor="middle" class="dc-c1">' + esc(fmtNum(total) + unit) + '</text><text x="55" y="66" text-anchor="middle" class="dc-c2">' + esc(cut(m.totalLabel || '合计', 6)) + '</text></svg>';
  const legend = '<ul class="dc-legend">' + s.map((x, i) => '<li><i style="background:' + DONUT_COLORS[i % DONUT_COLORS.length] + '"></i>' + esc(x.label) + ' <b>' + esc(Math.round(x.value / total * 1000) / 10 + '%') + '</b></li>').join('') + '</ul>';
  return fig('donut', m.title, m.source, '<div class="dc-donut-wrap">' + svg + legend + '</div>');
}
function chartOf(lang, src) {
  const m = parseJsonObj(src);
  if (!m) return blockErr(lang, src, 'JSON 格式错误');
  const type = String(m.type || 'bar').toLowerCase();
  if (type === 'bar' || type === 'column') return chartBar(m);
  if (type === 'line' || type === 'area') return chartLine(m);
  if (type === 'donut' || type === 'pie' || type === 'ring') return chartDonut(m);
  return blockErr('chart', src, '未知图表类型：' + type);
}
function blkTimeline(src) {
  let list = parseJsonObj(src);
  if (list && !Array.isArray(list) && Array.isArray(list.items)) list = list.items;
  if (!Array.isArray(list) || !list.length) return blockErr('timeline', src, '时间线需要 JSON 数组 [{time,event,note}]');
  const title = (parseJsonObj(src) || {}).title;
  const items = list.map(x => (x && typeof x === 'object') ? '<li><b>' + esc(x.time == null ? '' : x.time) + '</b><span>' + esc(x.event == null ? '' : x.event) + '</span>' + (x.note ? '<em>' + esc(x.note) + '</em>' : '') + '</li>' : '<li><span>' + esc(x) + '</span></li>').join('');
  return fig('timeline', title, '', '<ol class="dc-tl">' + items + '</ol>');
}
function blkCompare(src) {
  const m = parseJsonObj(src);
  if (!m || !m.left || !m.right) return blockErr('compare', src, '对比需要 {left:{title,items[]},right:{title,items[]}}');
  const col = c => '<div class="dc-cmp-col"><h4>' + esc((c && c.title) || '') + '</h4><ul>' + ((c && Array.isArray(c.items) ? c.items : []).map(x => '<li>' + esc(x) + '</li>').join('')) + '</ul></div>';
  return fig('compare', m.title, m.source, '<div class="dc-cmp">' + col(m.left) + col(m.right) + '</div>');
}
function blkFlow(src) {
  let list = parseJsonObj(src);
  if (list && !Array.isArray(list) && Array.isArray(list.items)) list = list.items;
  if (!Array.isArray(list) || !list.length) return blockErr('flow', src, '流程需要 JSON 数组 [{step,text}]');
  const m = parseJsonObj(src);
  const items = list.map((x, i) => {
    const step = x && typeof x === 'object' ? (x.step == null ? i + 1 : x.step) : i + 1;
    const text = x && typeof x === 'object' ? (x.text == null ? '' : x.text) : x;
    return '<li><i>' + esc(step) + '</i><span>' + esc(text) + '</span></li>';
  }).join('');
  return fig('flow', m && m.title, '', '<ol class="dc-flow">' + items + '</ol>');
}
function blkCards(src) {
  let list = parseJsonObj(src);
  if (list && !Array.isArray(list) && Array.isArray(list.items)) list = list.items;
  if (!Array.isArray(list) || !list.length) return blockErr('cards', src, '数字卡需要 JSON 数组 [{value,unit,label,note}]');
  const m = parseJsonObj(src);
  const items = list.map(x => {
    if (!x || typeof x !== 'object') return '<div class="dc-card"><b>' + esc(x) + '</b></div>';
    return '<div class="dc-card"><b>' + esc(x.value == null ? '' : x.value) + '<small>' + esc(x.unit == null ? '' : x.unit) + '</small></b><span>' + esc(x.label == null ? '' : x.label) + '</span>' + (x.note ? '<em>' + esc(x.note) + '</em>' : '') + '</div>';
  }).join('');
  return fig('cards', m && m.title, m && m.source, '<div class="dc-cards">' + items + '</div>');
}
function blockHtml(lang, src) {
  const text = String(src || '');
  if (lang === 'chart') return chartOf(lang, text);
  if (lang === 'timeline') return blkTimeline(text);
  if (lang === 'compare') return blkCompare(text);
  if (lang === 'flow') return blkFlow(text);
  if (lang === 'cards') return blkCards(text);
  if (lang === 'html') {
    const r = sanitizeHtmlFragment(text);
    return '<figure class="dr-fig dr-html">' + r.html + '</figure>\n';
  }
  return '<pre class="dr-code"' + (lang ? ' data-lang="' + esc(lang) + '"' : '') + '><code>' + esc(text) + '</code></pre>\n';
}

// ---------- Markdown ----------
let _marked = null;
function marked() {
  if (!_marked) _marked = require(path.join(__dirname, '..', 'assets', 'marked.min.js'));
  return _marked.marked || _marked;
}
function safeHref(h) { const s = String(h == null ? '' : h).trim(); return /^\s*(javascript|vbscript|data)\s*:/i.test(s) ? '' : s; }
function wrapSections(html) {
  const parts = String(html).split(/(?=<h2[ >])/);
  const hero = parts[0] || '';
  const chapters = parts.slice(1).map(p => {
    const inner = p.split(/(?=<h3[ >])/);
    const head = inner[0];
    const pages = inner.slice(1).map(x => '<section class="page">' + x.trim() + '</section>').join('\n');
    return '<section class="chapter">' + head.trim() + (pages ? '\n' + pages : '') + '\n</section>';
  }).join('\n');
  return '<header class="dr-hero">' + hero.trim() + '</header>\n' + chapters;
}
function renderMarkdown(md, ctx) {
  ctx = ctx || {};
  if (!ctx.toc) ctx.toc = [];
  // 2026-12-28 第 14+15 批：大模型偶尔把 ```chart 等块紧贴上一段（没有空行）→ marked 会当作段落续行；这里在代码围栏前补空行
  {
    const lines = String(md == null ? '' : md).replace(/\r\n?/g, '\n').split('\n');
    const out = []; let inFence = false;
    for (const l of lines) {
      const isFence = /^\s*```/.test(l);
      if (isFence && !inFence && out.length && out[out.length - 1].trim() !== '') out.push('');
      if (isFence) inFence = !inFence;
      out.push(l);
    }
    md = out.join('\n');
  }
  const M = marked();
  const r = new M.Renderer();
  let h2n = 0, h3n = 0;
  r.heading = function (t) {
    const html = this.parser.parseInline(t.tokens);
    const text = stripTags(html);
    let id = 'top';
    if (t.depth === 2) { h2n++; h3n = 0; id = 'c' + h2n; }
    else if (t.depth >= 3) { if (!h2n) h2n = 1; h3n++; id = 'c' + h2n + '-' + h3n; }
    if (t.depth >= 2 && t.depth <= 3) ctx.toc.push({ level: t.depth, id, text });
    return '<h' + t.depth + ' id="' + esc(id) + '">' + html + '</h' + t.depth + '>\n';
  };
  r.code = function (t) { return blockHtml(String(t.lang || '').toLowerCase(), String(t.text || '')); };
  // 原始 HTML 一律转义显示：块级用 div，行内用 span（不破坏段落结构）
  r.html = function (t) { return t && t.block ? '<div class="dr-raw">' + esc(String(t.text || '').trim()) + '</div>\n' : '<span class="dr-raw">' + esc(String(t.text || '').trim()) + '</span>'; };
  r.image = function (t) { return '<span class="dr-img">［图片：' + esc(t.text || '') + '］</span>'; };
  r.link = function (t) {
    const href = safeHref(t.href);
    const inner = this.parser.parseInline(t.tokens);
    if (!href) return inner;
    const ext = /^https?:/i.test(href);
    return '<a href="' + esc(href) + '"' + (ext ? ' target="_blank" rel="noopener noreferrer"' : '') + (t.title ? ' title="' + esc(t.title) + '"' : '') + '>' + inner + '</a>';
  };
  r.text = function (t) {
    const base = M.Renderer.prototype.text.call(this, t);
    return String(base).replace(/\{\{待补[:：]([^}]*)\}\}/g, (_, x) => '<mark class="dr-todo" title="待补">待补：' + x + '</mark>');
  };
  const out = M.parse(String(md || ''), { gfm: true, breaks: false, renderer: r });
  return wrapSections(out);
}

// ---------- 字体 ----------
let _fontB64 = '';
function fontFile() { return path.join(__dirname, '..', 'assets', 'fonts', 'source-han-serif-sc-common.woff2'); }
function embeddedFontCss() {
  if (!_fontB64) {
    try { _fontB64 = fs.readFileSync(fontFile()).toString('base64'); }
    catch (_) { return ''; }
  }
  return "@font-face{font-family:'SHS';src:url(data:font/woff2;base64," + _fontB64 + ") format('woff2');font-display:swap;font-weight:400;font-style:normal;}";
}
function _resetFontCacheForTest() { _fontB64 = ''; }

// ---------- 模板 ----------
const CSS = [
  ':root{--bg:#faf8f3;--fg:#1f1f1f;--muted:#6b6658;--card:#ffffff;--line:#e4ded0;--accent:#8a2b2b;--soft:#f1ece1;--todo:#ffe58a;--todo-fg:#5a4300;--fs:16px;--pad:10px;color-scheme:light}',
  ':root[data-theme="dark"]{--bg:#141414;--fg:#e6e2d8;--muted:#a39c8d;--card:#1e1e1e;--line:#333333;--accent:#e08787;--soft:#262626;--todo:#6b5a1e;--todo-fg:#ffe9a8;color-scheme:dark}',
  '@media (prefers-color-scheme:dark){:root[data-theme="auto"]{--bg:#141414;--fg:#e6e2d8;--muted:#a39c8d;--card:#1e1e1e;--line:#333333;--accent:#e08787;--soft:#262626;--todo:#6b5a1e;--todo-fg:#ffe9a8;color-scheme:dark}}',
  '*{box-sizing:border-box}html{scroll-behavior:smooth;-webkit-text-size-adjust:100%;text-size-adjust:100%}',
  // 2026-12-28 CDP 发现：A+ 只改了 data-size，没有对应字号规则 → 16px（小四）默认，A+ = 17.5px
  ':root[data-size="17.5"]{--fs:17.5px}',
  'body{margin:0;background:var(--bg);color:var(--fg);font-family:"SHS","Source Han Serif SC","Source Han Serif CN","Noto Serif CJK SC","Noto Serif SC","Songti SC","SimSun",serif;font-size:var(--fs);line-height:1.8;-webkit-font-smoothing:antialiased;overflow-wrap:break-word}',
  '#drBar{position:fixed;left:0;top:0;height:3px;width:0;background:var(--accent);z-index:40;transition:width .1s linear}',
  '.dr-top{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:6px;padding:6px 8px;background:color-mix(in srgb,var(--bg) 92%,transparent);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);border-bottom:1px solid var(--line)}',
  '.dr-ttl{flex:1 1 auto;min-width:0;font-size:14px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '.dr-tools{display:flex;gap:4px;flex:0 0 auto}',
  '.dr-tools button{appearance:none;border:1px solid var(--line);background:var(--card);color:var(--fg);border-radius:6px;min-width:34px;height:30px;padding:0 8px;font:inherit;font-size:13px;cursor:pointer}',
  '.dr-tools button:active{background:var(--soft)}',
  'main{padding:var(--pad) var(--pad) calc(40px + env(safe-area-inset-bottom))}',
  ':root[data-margin="narrow"]{--pad:clamp(4px,1.5vw,16px)}:root[data-margin="narrow"] main{max-width:none;width:100%;margin:0}',
  ':root[data-margin="wide"]{--pad:20px}:root[data-margin="wide"] main{max-width:820px;margin:0 auto;padding-top:24px}',
  '.dr-hero h1{font-size:1.5em;line-height:1.35;margin:.4em 0 .2em}',
  '.dr-meta{color:var(--muted);font-size:.82em;margin:.2em 0 .6em}',
  'blockquote{margin:.6em 0;padding:.2em .8em;border-left:3px solid var(--accent);color:var(--muted);font-size:.88em;background:var(--soft);border-radius:0 6px 6px 0}',
  'blockquote p{margin:.2em 0}',
  'h2{font-size:1.25em;margin:1.4em 0 .5em;padding-top:4px;line-height:1.4}',
  '.chapter h2{position:sticky;top:43px;z-index:10;background:var(--bg);padding:.4em 0 .3em;border-bottom:2px solid var(--accent);margin-top:1em}',
  '.page{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:10px 0}',
  '.page h3{font-size:1.05em;margin:.1em 0 .4em;line-height:1.45;color:var(--accent)}',
  'p{margin:.45em 0}ul,ol{margin:.3em 0;padding-left:1.4em}li{margin:.2em 0}li>strong:first-child{font-weight:700}',
  'li::marker{color:var(--accent)}a{color:var(--accent)}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.88em;background:var(--soft);padding:0 .25em;border-radius:3px}',
  '.dr-code{overflow:auto;background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-size:.8em;line-height:1.5;position:relative}',
  '.dr-code[data-lang]::before{content:attr(data-lang);position:absolute;right:8px;top:4px;font-size:11px;color:var(--muted)}',
  '.dr-code code{background:none;padding:0;font-size:1em;white-space:pre}',
  '.dr-raw{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.8em;color:var(--muted);background:var(--soft);border-radius:4px;padding:0 4px}div.dr-raw{white-space:pre-wrap;padding:6px 8px;margin:.5em 0;border-radius:6px}',
  '.dr-img{color:var(--muted);font-size:.85em;border:1px dashed var(--line);border-radius:6px;padding:0 6px}',
  'mark.dr-todo{background:var(--todo);color:var(--todo-fg);padding:0 3px;border-radius:3px}',
  'table{border-collapse:collapse;width:100%;margin:.6em 0;font-size:.92em;display:block;overflow-x:auto}th,td{border:1px solid var(--line);padding:4px 8px;text-align:left}th{background:var(--soft)}',
  '.dr-fig{margin:.7em 0;padding:8px;border:1px solid var(--line);border-radius:10px;background:var(--card);overflow-x:auto}',
  '.dchart{margin:.8em 0;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--card);opacity:0;transform:translateY(10px);transition:opacity .5s ease,transform .5s ease}',
  '.dchart.in{opacity:1;transform:none}',
  '.dchart figcaption{font-weight:700;font-size:.95em;margin:0 0 .4em}',
  '.dc-src{color:var(--muted);font-size:.78em;margin-top:.3em}',
  '.dc-svg{width:100%;height:auto;display:block;font-family:inherit}',
  '.dc-l{font-size:11.5px;fill:var(--fg)}.dc-v{font-size:11.5px;fill:var(--fg);font-weight:700}',
  '.dc-b{fill:var(--accent);transform:scaleX(0);transform-origin:left center;transition:transform .7s cubic-bezier(.2,.7,.2,1) calc(var(--i,0)*70ms)}',
  '.dchart.in .dc-b{transform:none}',
  '.dc-axis{stroke:var(--line);stroke-width:1}.dc-y{font-size:10.5px;fill:var(--muted)}.dc-x{font-size:10.5px;fill:var(--muted)}',
  '.dc-poly{fill:none;stroke:var(--accent);stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1200;stroke-dashoffset:1200;transition:stroke-dashoffset 1.2s ease}',
  '.dchart.in .dc-poly{stroke-dashoffset:0}.dc-dot{fill:var(--card);stroke:var(--accent);stroke-width:2;opacity:0;transition:opacity .3s ease calc(.3s + var(--i,0)*60ms)}.dchart.in .dc-dot{opacity:1}',
  '.dc-track{fill:none;stroke:var(--soft);stroke-width:16}.dc-seg{fill:none;stroke-width:16}.dc-c1{font-size:15px;font-weight:700;fill:var(--fg)}.dc-c2{font-size:10px;fill:var(--muted)}',
  '.dc-donut-wrap{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.dc-donut-wrap .dc-svg{width:150px;flex:0 0 150px}',
  '.dc-legend{list-style:none;padding:0;margin:0;font-size:.86em;flex:1 1 160px}.dc-legend li{display:flex;align-items:center;gap:6px}.dc-legend i{width:10px;height:10px;border-radius:2px;flex:0 0 10px}',
  '.dc-tl{list-style:none;padding:0;margin:0;border-left:2px solid var(--line);margin-left:6px}.dc-tl li{position:relative;padding:2px 0 8px 14px}',
  '.dc-tl li::before{content:"";position:absolute;left:-6px;top:8px;width:10px;height:10px;border-radius:50%;background:var(--accent)}',
  '.dc-tl b{display:block;font-size:.85em;color:var(--accent)}.dc-tl span{display:block}.dc-tl em{display:block;font-style:normal;color:var(--muted);font-size:.85em}',
  '.dc-cmp{display:grid;grid-template-columns:1fr 1fr;gap:8px}.dc-cmp-col{background:var(--soft);border-radius:8px;padding:8px 10px}.dc-cmp-col h4{margin:0 0 .3em;font-size:.95em}',
  '.dc-cmp-col ul{margin:0;padding-left:1.1em;font-size:.92em}',
  '.dc-flow{list-style:none;padding:0;margin:0;counter-reset:f}.dc-flow li{display:flex;gap:8px;align-items:flex-start;padding:4px 0}.dc-flow i{flex:0 0 auto;width:22px;height:22px;border-radius:50%;background:var(--accent);color:#fff;font-style:normal;font-size:12px;display:inline-flex;align-items:center;justify-content:center;margin-top:2px}',
  '.dc-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}.dc-card{background:var(--soft);border-radius:8px;padding:8px 10px}.dc-card b{display:block;font-size:1.35em;line-height:1.25;color:var(--accent)}.dc-card small{font-size:.6em;font-weight:400;margin-left:2px;color:var(--fg)}',
  '.dc-card span{display:block;font-size:.86em}.dc-card em{display:block;font-style:normal;color:var(--muted);font-size:.78em}',
  '.dc-err{color:#b42318;font-size:.9em;margin-bottom:.3em}',
  '@media (max-width:480px){.dc-cmp{grid-template-columns:1fr}.dc-cards{grid-template-columns:repeat(2,1fr)}}',
  '.dr-appx{margin:12px 0;border:1px solid var(--line);border-radius:10px;background:var(--card)}.dr-appx>summary{cursor:pointer;padding:8px 12px;font-weight:700;list-style:none}.dr-appx>summary::-webkit-details-marker{display:none}',
  '.dr-appx>summary::before{content:"▸ ";color:var(--accent)}.dr-appx[open]>summary::before{content:"▾ "}.dr-appx>div{padding:0 12px 8px}',
  '.dr-json{max-height:320px;overflow:auto;background:var(--soft);border-radius:6px;padding:6px 8px;font-size:.78em}',
  '.dr-end{color:var(--muted);font-size:.78em;text-align:center;margin:24px 0 0}',
  '.dr-ts{display:inline-flex;align-items:center;gap:3px;vertical-align:baseline;line-height:18px;height:18px;max-width:100%;white-space:nowrap;font-size:12px}',
  '.dr-ts-value{display:none;color:var(--muted);font-size:12px;line-height:18px}.dr-ts.is-open .dr-ts-value{display:inline-block}',
  '.dr-ts-btn{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;padding:0;margin:0;border:0;background:transparent;vertical-align:top;cursor:pointer;line-height:18px}',
  '.dr-ts-btn img{width:18px;height:18px;display:block;object-fit:contain}',
  '#drMask{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:29;opacity:0;pointer-events:none;transition:opacity .2s}#drMask.on{opacity:1;pointer-events:auto}',
  '.dr-drawer{position:fixed;top:0;bottom:0;left:0;width:min(78vw,340px);z-index:30;background:var(--card);border-right:1px solid var(--line);transform:translateX(-102%);transition:transform .22s ease;display:flex;flex-direction:column}',
  '.dr-drawer.open{transform:none}.dr-drawer h2{position:static;margin:0;padding:12px;font-size:1em;border-bottom:1px solid var(--line)}',
  '.dr-toc{overflow:auto;padding:6px 4px 20px;flex:1}.dr-toc a{display:block;color:var(--fg);text-decoration:none;padding:6px 12px;border-radius:6px;font-size:.92em;line-height:1.45}',
  '.dr-toc a.l3{padding-left:28px;font-size:.85em;color:var(--muted)}.dr-toc a.on{background:var(--soft);color:var(--accent)}',
  '@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important;scroll-behavior:auto}.dchart{opacity:1;transform:none}.dc-b{transform:none}.dc-poly{stroke-dashoffset:0}.dc-dot{opacity:1}}',
  '@media print{.dr-top,.dr-tools,#drBar,#drMask,.dr-drawer{display:none!important}.dchart{opacity:1;transform:none;break-inside:avoid}.dc-b{transform:none}.dc-poly{stroke-dashoffset:0}.dc-dot{opacity:1}main{max-width:none;padding:0}.page{break-inside:avoid;border-color:#999}.dr-appx{display:block}.dr-appx>div{display:block}.dr-appx>summary::before{content:""}}',
].join('\n');

const READER_JS = [
  '(function(){',
  'var d=document.documentElement,K="vcsop.reader.";',
  'function ls(k){try{return localStorage.getItem(K+k)}catch(e){return null}}function ss(k,v){try{localStorage.setItem(K+k,v)}catch(e){}}',
  '["theme","margin","size"].forEach(function(k){var v=ls(k);if(v)d.setAttribute("data-"+k,v)});',
  'var $=function(s){return document.querySelector(s)};',
  'var THEME={auto:"自动",light:"浅色",dark:"深色"},SIZE=["16","17.5"],MARGIN={narrow:"窄",wide:"宽"};',
  'function sync(){var t=d.getAttribute("data-theme")||"auto";$("#drTheme").textContent=THEME[t]||"自动";$("#drMargin").textContent=MARGIN[d.getAttribute("data-margin")]||"窄";$("#drSize").textContent=(d.getAttribute("data-size")==="17.5")?"A+":"A-";}',
  'function cycle(k,list){var cur=ls(k)||d.getAttribute("data-"+k)||list[0];var i=list.indexOf(cur);var v=list[(i+1)%list.length];d.setAttribute("data-"+k,v);ss(k,v);sync();}',
  'var drawer=$("#drDrawer"),mask=$("#drMask");',
  'function closeDrawer(){drawer.classList.remove("open");mask.classList.remove("on");$("#drTocBtn").setAttribute("aria-expanded","false")}',
  'function openDrawer(){drawer.classList.add("open");mask.classList.add("on");$("#drTocBtn").setAttribute("aria-expanded","true");var a=drawer.querySelector("a.on");if(a)a.scrollIntoView({block:"center"})}',
  '$("#drTocBtn").addEventListener("click",function(){drawer.classList.contains("open")?closeDrawer():openDrawer()});',
  'mask.addEventListener("click",closeDrawer);',
  'document.addEventListener("keydown",function(e){if(e.key==="Escape")closeDrawer()});',
  '$("#drTheme").addEventListener("click",function(){cycle("theme",["auto","light","dark"])});',
  '$("#drSize").addEventListener("click",function(){cycle("size",SIZE)});',
  '$("#drMargin").addEventListener("click",function(){cycle("margin",["narrow","wide"])});',
  'drawer.addEventListener("click",function(e){if(e.target.closest("a")){closeDrawer()}});',
  'var bar=$("#drBar");function prog(){var h=d.scrollHeight-innerHeight;bar.style.width=(h>0?Math.min(100,100*scrollY/h):0)+"%"}',
  'addEventListener("scroll",prog,{passive:true});addEventListener("resize",prog);prog();',
  'document.addEventListener("click",function(e){var b=e.target.closest(".dr-ts-btn");if(!b)return;var w=b.closest(".dr-ts");var open=w.classList.toggle("is-open");var icons=w.querySelector("img");if(icons)icons.src=open?b.getAttribute("data-icon-collapse"):b.getAttribute("data-icon-expand");b.setAttribute("aria-expanded",String(open));b.title=open?"折叠时间戳":"展开时间戳"});',
  'var links={};[].forEach.call(document.querySelectorAll(".dr-toc a"),function(a){links[a.getAttribute("data-id")]=a});',
  'var heads=[].slice.call(document.querySelectorAll("h2[id],h3[id]")).filter(function(h){return links[h.id]});var last="";',
  'function mark(id){if(id===last)return;last=id;for(var k in links)links[k].classList.toggle("on",k===id)}',
  'if("IntersectionObserver" in window){',
  'var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting)mark(e.target.id)})},{rootMargin:"-10% 0px -75% 0px"});',
  'heads.forEach(function(h){io.observe(h)});',
  'var charts=[].slice.call(document.querySelectorAll(".dchart"));',
  'var cio=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("in");cio.unobserve(e.target)}})},{rootMargin:"0px 0px -8% 0px"});',
  'charts.forEach(function(c){cio.observe(c)});',
  '}else{heads.forEach(function(){});mark(heads.length?heads[0].id:"");[].forEach.call(document.querySelectorAll(".dchart"),function(c){c.classList.add("in")})}',
  'sync();',
  '})();',
].join('\n');

function renderAppendix(a, o) {
  const open = o.appendix === 'open' ? ' open' : '';
  const label = '附录 ' + a.key + '：' + a.title;
  if (a.json) return '<details class="dr-appx dr-json-appx"' + open + '><summary>' + esc(label) + '</summary><div><pre class="dr-json">' + esc(a.text) + '</pre></div></details>';
  return '<details class="dr-appx"' + open + '><summary>' + esc(label) + '</summary><div>' + renderMarkdown(a.md, { toc: [] }) + '</div></details>';
}
function guessTitle(md) {
  const m = String(md || '').match(/^\s*#\s+(.+)$/m);
  return m ? stripTags(m[1]).trim() : '';
}
function renderDeckHtml(input) {
  input = input || {};
  const o = normalizeHtmlOptions(input.options);
  const meta = input.meta && typeof input.meta === 'object' ? input.meta : {};
  const src = String(input.md == null ? '' : input.md).replace(/\r\n?/g, '\n');
  const ex = extractAppendices(src);
  const ctx = { toc: [] };
  const bodyHtml = annotateTimestamps(renderMarkdown(ex.body, ctx), o.timestamps);
  const appxHtml = ex.appendices.map(a => renderAppendix(a, o)).join('\n');
  const title = String(input.title || meta.title || guessTitle(src) || 'VCSOP 文档').trim();
  const metaLine = [
    meta.toolVersion ? 'VCSOP ' + String(meta.toolVersion) : '',
    meta.model ? '模型 ' + String(meta.model) : '',
    meta.createdAt ? fmtTime(meta.createdAt) : '',
    meta.source ? '源 ' + String(meta.source) : '',
  ].filter(Boolean).map(esc).join(' · ');
  const tocHtml = ctx.toc.map(t => '<a href="#' + esc(t.id) + '" class="l' + t.level + '" data-id="' + esc(t.id) + '">' + esc(t.text) + '</a>').join('\n');
  const fontCss = o.font === 'embedded' ? embeddedFontCss() : '';
  const csp = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; img-src data:";
  return [
    '<!doctype html>',
    '<html lang="zh-CN" data-theme="' + esc(o.theme) + '" data-margin="' + esc(o.margins) + '" data-size="16" data-font="' + esc(o.font) + '">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
    '<meta http-equiv="Content-Security-Policy" content="' + csp + '">',
    '<meta name="generator" content="VCSOP deck-html/' + RENDERER_VERSION + '">',
    '<meta name="color-scheme" content="light dark">',
    '<title>' + esc(title) + '</title>',
    '<style>', fontCss, CSS, '</style>',
    '</head>',
    '<body>',
    '<div id="drBar"></div>',
    '<header class="dr-top"><span class="dr-ttl" title="' + esc(title) + '">' + esc(title) + '</span>',
    '<div class="dr-tools"><button type="button" id="drTocBtn" aria-expanded="false" aria-controls="drDrawer" title="目录">目录</button>',
    '<button type="button" id="drMargin" title="边距：窄（手机省空间）/ 宽">窄</button>',
    '<button type="button" id="drSize" title="字号：A-（16px 小四）/ A+（17.5px）">A-</button>',
    '<button type="button" id="drTheme" title="主题：自动 / 浅色 / 深色">自动</button></div></header>',
    '<main>',
    metaLine ? '<p class="dr-meta">' + metaLine + '</p>' : '',
    bodyHtml,
    appxHtml ? '<footer class="dr-appx-wrap">' + appxHtml + '</footer>' : '',
    '<p class="dr-end">— VCSOP DeckScript · ' + esc(title) + ' —</p>',
    '</main>',
    '<div id="drMask"></div>',
    '<nav class="dr-drawer" id="drDrawer" aria-label="目录"><h2>目录</h2><div class="dr-toc">' + (tocHtml || '<a class="l2">（无章节）</a>') + '</div></nav>',
    '<script>', READER_JS, '</script>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

module.exports = {
  RENDERER_VERSION, FONT_REL, HTML_OPTIONS_DEFAULT, APPX_TITLES,
  esc, stripTags, fmtNum, normalizeHtmlOptions, htmlFileName,
  extractAppendices, sanitizeHtmlFragment, cleanStyle,
  renderMarkdown, renderDeckHtml, blockHtml, renderAppendix,
  embeddedFontCss, fontFile, _resetFontCacheForTest,
  _internal: { chartBar, chartLine, chartDonut, wrapSections, guessTitle, parseJsonObj },
};
