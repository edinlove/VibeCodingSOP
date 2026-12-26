// voice2md 格式化：txt / srt / lrc / json 与 Python 原版（volc_asr/core.py）逐字一致；md 为本项目新增（Q13 A）。
'use strict';
const SUMMARY_MAX_CHARS = 500;
const HOTWORDS_MAX_COUNT = 5000;

function speakerOf(seg) {
  const a = seg && seg.additions;
  return a && a.speaker !== undefined && a.speaker !== null ? a.speaker : null;
}
function pad(n, w) { return String(n).padStart(w, '0'); }
// Python: f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"（ms = int(seconds % 1 * 1000)，不加 epsilon：IEEE754 下与 Python 逐位相同）
function formatTime(seconds) {
  const h = Math.trunc(seconds / 3600);
  const m = Math.trunc((seconds % 3600) / 60);
  const s = Math.trunc(seconds % 60);
  const ms = Math.trunc((seconds % 1) * 1000);
  return pad(h, 2) + ':' + pad(m, 2) + ':' + pad(s, 2) + ',' + pad(ms, 3);
}
function toSrt(utterances) {
  const lines = [];
  let i = 0;
  for (const seg of utterances) {
    i += 1;
    const start = seg.start_time / 1000;
    const end = seg.end_time / 1000;
    const spk = speakerOf(seg);
    let text = seg.text;
    if (spk !== null) text = '[说话人' + spk + '] ' + text;
    lines.push(String(i));
    lines.push(formatTime(start) + ' --> ' + formatTime(end));
    lines.push(text);
    lines.push('');
  }
  return lines.join('\n');
}
// Python: f"[{total_min:02d}:{s:05.2f}]{prefix}{text}"
function lrcStamp(seconds) {
  const totalMin = Math.trunc(seconds / 60);
  const s = seconds % 60;
  const ss = s.toFixed(2);
  return '[' + pad(totalMin, 2) + ':' + (s < 10 ? '0' + ss : ss) + ']';
}
function toLrc(utterances) {
  const lines = [];
  for (const seg of utterances) {
    const start = seg.start_time / 1000;
    const spk = speakerOf(seg);
    const prefix = spk !== null ? '[说话人' + spk + '] ' : '';
    lines.push(lrcStamp(start) + prefix + seg.text);
  }
  return lines.join('\n');
}
function toTxt(utterances) {
  const lines = [];
  for (const seg of utterances) {
    const text = String(seg.text === undefined || seg.text === null ? '' : seg.text).trim();
    if (!text) continue;
    const startMs = seg.start_time || 0;
    const h = Math.trunc(startMs / 3600000);
    const m = Math.trunc((startMs % 3600000) / 60000);
    const s = Math.trunc((startMs % 60000) / 1000);
    const ts = '[' + pad(h, 2) + ':' + pad(m, 2) + ':' + pad(s, 2) + ']';
    const spk = speakerOf(seg);
    lines.push(spk !== null ? ts + ' [说话人' + spk + '] ' + text : ts + ' ' + text);
  }
  return lines.join('\n');
}
function clock(ms) {
  const t = Math.trunc((ms || 0) / 1000);
  return pad(Math.trunc(t / 3600), 2) + ':' + pad(Math.trunc((t % 3600) / 60), 2) + ':' + pad(t % 60, 2);
}
function getSuspicious(utterances) {
  const out = [];
  utterances.forEach((seg, i) => {
    if (!seg.definite) {
      out.push({ index: i + 1, text: seg.text || '', start_ms: seg.start_time || 0, end_ms: seg.end_time || 0, speaker: speakerOf(seg) });
    }
  });
  return out;
}
function escapeCell(s) { return String(s === undefined || s === null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' '); }
// 与 Python format_suspicious_report 逐字一致（无存疑时返回“无存疑内容。”）
function formatSuspiciousReport(suspicious) {
  if (!suspicious.length) return '无存疑内容。';
  const lines = ['## 存疑分句清单（definite=false，可能识别有误）\n'];
  lines.push('| # | 时间 | 文本 |');
  lines.push('|---|---|---|');
  for (const s of suspicious) {
    const startSec = s.start_ms / 1000;
    const m = Math.trunc(startSec / 60);
    const sec = Math.trunc(startSec) % 60;
    lines.push('| ' + s.index + ' | ' + pad(m, 2) + ':' + pad(sec, 2) + ' | ' + s.text + ' |');
  }
  return lines.join('\n');
}
// md 逐字稿（13.4）：# 标题 / 来源引用块 / 按说话人分段；存疑句行尾 ⚠
function toMd(utterances, meta) {
  const m = meta || {};
  const title = m.title || (m.name ? String(m.name).replace(/\.[^.]+$/, '') : '逐字稿');
  const spkLabel = m.diarized ? '说话人分离是' : '说话人分离否';
  const src = ['来源：' + (m.name || '-'), m.durationText || '—', '服务 ' + (m.service || '-'), m.modeName || '', spkLabel,
    '转写时间 ' + (m.finishedAt || '-'), 'request_id ' + (m.requestId || '-')].filter(Boolean).join(' · ');
  const out = ['# ' + title, '', '> ' + src, ''];
  let cur = null;
  let section = [];
  const flush = () => { if (section.length) { out.push(section.join('\n')); out.push(''); } section = []; };
  for (const seg of utterances) {
    const text = String(seg.text === undefined || seg.text === null ? '' : seg.text).trim();
    if (!text) continue;
    const spk = speakerOf(seg);
    // 部分句子有说话人、部分没有时（火山偶尔不返回 additions），归到“未标注说话人”，不写“说话人null”
    if (m.diarized && spk !== cur) { flush(); cur = spk; out.push('## ' + (spk === null ? '未标注说话人' : '说话人' + spk)); out.push(''); }
    section.push('- [' + clock(seg.start_time) + '] ' + text + (seg.definite ? '' : ' ⚠'));
  }
  flush();
  return out.join('\n').replace(/\n+$/, '') + '\n';
}
function resultText(body) { const r = (body && body.result) || {}; return r.text || ''; }
function resultUtterances(body) { const r = (body && body.result) || {}; return Array.isArray(r.utterances) ? r.utterances : []; }
// fmt: md / txt / srt / lrc / json
function formatResult(body, fmt, meta) {
  if (fmt === 'json') return JSON.stringify(body, null, 2);
  const utt = resultUtterances(body);
  if (fmt === 'md') return toMd(utt, meta);
  if (fmt === 'txt') return utt.length ? toTxt(utt) : resultText(body);
  if (fmt === 'lrc') return utt.length ? toLrc(utt) : resultText(body);
  return utt.length ? toSrt(utt) : resultText(body);
}
// 与 Python parse_context_file 相同规则：summary ≤500 字截断、热词去空去重 ≤5000 个
function parseContext(text) {
  const warnings = [];
  if (!text || !String(text).trim()) return { summary: null, hotwords: [], warnings: ['空文件'] };
  let data;
  try { data = JSON.parse(String(text).replace(/^\uFEFF/, '')); }
  catch (e) { return { summary: null, hotwords: [], warnings: ['JSON 解析失败：' + (e && e.message || e)] }; }
  let summary = String((data && data.summary) || '').trim();
  const raw = Array.isArray(data && data.hotwords) ? data.hotwords : [];
  const seen = new Set();
  let hotwords = [];
  for (const w of raw) {
    if (typeof w !== 'string') continue;
    const s = w.trim();
    // 与 Python 相同：按去空格后的值判空/去重，但列表里保留原文
    if (s && !seen.has(s)) { seen.add(s); hotwords.push(w); }
  }
  if (summary.length > SUMMARY_MAX_CHARS) { warnings.push('summary 超过 ' + SUMMARY_MAX_CHARS + ' 字（当前 ' + summary.length + ' 字），已截断'); summary = Array.from(summary).slice(0, SUMMARY_MAX_CHARS).join(''); }
  if (hotwords.length > HOTWORDS_MAX_COUNT) { warnings.push('hotwords 超过 ' + HOTWORDS_MAX_COUNT + ' 个（当前 ' + hotwords.length + ' 个），已截断'); hotwords = hotwords.slice(0, HOTWORDS_MAX_COUNT); }
  return { summary: summary || null, hotwords, warnings };
}
const EXT_BY_FMT = { md: '.md', txt: '.txt', srt: '.srt', lrc: '.lrc', json: '.json' };
const FORMATS = ['md', 'txt', 'srt', 'lrc', 'json'];
module.exports = {
  SUMMARY_MAX_CHARS, HOTWORDS_MAX_COUNT, FORMATS, EXT_BY_FMT,
  formatTime, toSrt, toLrc, toTxt, toMd, clock, getSuspicious, formatSuspiciousReport, escapeCell,
  formatResult, resultText, resultUtterances, parseContext, speakerOf,
};
