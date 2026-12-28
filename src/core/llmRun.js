// 2026-12-27 第 9 批（D-2 各页面“直接生成”）：Prompt / DeckScript 页面“调用大模型生成”的公共运行器。
// - 账户来自 /api/llm/status（第 8 批），选择记 localStorage `vcsop.llm.account`（两页共用）。第 11 批起只有“文本模型”，没有“目标模型”。
// - 调用走 /api/llm/chat（SSE，流式、可取消、超时、调用记录由服务端负责，记录不含 Key）。
// - 分段：DeckScript 的 b 提示词已按“分段上限”拆成多份（part 1..N）+ 一份合并指令（assemble）；
//   每份 part 单独调用一次；多份时再用合并指令调用一次（只合并不改写，文末只留一份附录 D，见 10.6 / Q10 A）。
// - 纯函数（pickLlmAccount / buildAStages / buildCStages / assembleMessages / fillActualModel / checkGenerationInfo）
//   不依赖 DOM，Node 测试直接执行。
import { streamChat } from '../pages/main/llmClient.js';

export const LLM_ACCOUNT_KEY = 'vcsop.llm.account';
// 2026-12-28 保存故障修复：c 单段可能有一两万字，不能依赖供应商 8250 的默认输出上限。
// 账户 settings.maxTokens 明确配置时优先；普通 a / chat 不擅自提高输出上限。
export const DECK_C_MAX_TOKENS = 32768;

// ---------- 账户 ----------
export function pickLlmAccount(list, storedId, defaultId) {
  const ready = (list || []).filter(a => a && a.enabled !== false && a.ready !== false);
  if (storedId && ready.some(a => a.id === storedId)) return ready.find(a => a.id === storedId);
  if (defaultId && ready.some(a => a.id === defaultId)) return ready.find(a => a.id === defaultId);
  return ready.find(a => a.isDefault) || ready[0] || null;
}
export function accountLabel(a) {
  if (!a) return '';
  const m = (a.settings && a.settings.model) || a.type || '';
  return a.name + (m ? ' · ' + m : '');
}
export function llmStateText(status) {
  if (!status) return '正在读取文本模型…';
  if (!status.accounts || !status.accounts.length) return '未配置文本模型：设置 → 大模型API → 新增账户 → 文本处理';
  if (status.remote && status.remote.allowed === false) return '当前访问来源不允许调用大模型（设置 → 配置 → 大模型调用）';
  return '';
}
export async function fetchLlmStatus() {
  const r = await fetch('/api/llm/status', { cache: 'no-store' });
  let d = null; try { d = await r.json(); } catch (_) { d = null; }
  if (!r.ok || !d || d.ok === false) throw new Error((d && (d.message || d.error)) || ('HTTP ' + r.status));
  const accounts = (d.accounts || []).map(a => Object.assign({}, a, { ready: a.enabled !== false && !(a.missing && a.missing.length) }));
  return { remote: d.remote || null, accounts, defaultId: accounts.find(a => a.isDefault && a.enabled !== false) ? accounts.find(a => a.isDefault).id : '' };
}
export function fillAccountSelect(select, status) {
  if (!select) return null;
  let stored = ''; try { stored = localStorage.getItem(LLM_ACCOUNT_KEY) || ''; } catch (_) { stored = ''; }
  const ready = (status.accounts || []).filter(a => a.ready);
  select.innerHTML = ready.map(a => '<option value="' + String(a.id).replace(/"/g, '&quot;') + '">' + accountLabel(a).replace(/</g, '&lt;') + '</option>').join('');
  const pick = pickLlmAccount(ready, stored, status.defaultId);
  if (pick) select.value = pick.id;
  select.disabled = !ready.length;
  return pick;
}
export function bindAccountSelect(select) {
  if (!select) return;
  select.addEventListener('change', () => { try { localStorage.setItem(LLM_ACCOUNT_KEY, select.value); } catch (_) { /* 忽略 */ } });
}

// ---------- 分段 ----------
export function fmtChars(n) { n = Number(n) || 0; return n >= 10000 ? (n / 10000).toFixed(1) + ' 万字' : n + ' 字'; }

// Prompt 页：a.md = 大模型对“Deck 全量内容提示词”md 的输出（单段；a 提示词本身已由 VCSOP 控制体积）。
export function buildAStages(promptMd, title) {
  const content = String(promptMd || '');
  if (!content.trim()) return [];
  return [{ kind: 'a', title: title || '全量内容脚本 a', chars: content.length, messages: [{ role: 'user', content }] }];
}

// DeckScript 页：b 文件（dryRun 的 files）→ 各段调用 + 合并调用。
// part 阶段：messages = [b 的第 i 份原文]；合并阶段：build(prevTexts) 生成消息（附各段输出）。
// 2026-12-28 第 14+15 批（Q2 A）：产物格式选“HTML 单文件”时传 opts.appendNote（C_HTML_NOTE），追加在每段 / 合并消息末尾；
// 只影响本次调用，不写进 b 文件；选 Markdown 时原样不追加（b 与以前完全一致）。
export const C_HTML_NOTE = [
  '---',
  '',
  '## 产物增强说明（VCSOP：本次最终产物为 HTML 单文件，由 VCSOP 渲染；你仍按上面的 Markdown 结构写 c）',
  '',
  'c 仍是 Markdown，章节与必备部分必须服从场景（第 6 节只是技术格式）；保留原时间戳定位，不为了 HTML 删除或改写。正文可用下面 5 种代码块补充图表，没有合适内容不要硬加，每章 0–2 个即可。数字必须来自 a，并写 source。',
  '',
  '1）数据图：```chart 后跟 JSON，type 为 bar（横向柱状，适合 2–8 项对比）/ line（趋势，至少 2 点）/ donut（占比，正数）：',
  '```chart',
  '{"type":"bar","title":"图标题","unit":" 个","source":"a 1.2","series":[{"label":"2021","value":37},{"label":"2026","value":148}]}',
  '```',
  '（line 用 "series":[{"label":"Q1","value":4.2},…]；donut 可加 "totalLabel":"合计"。）',
  '2）时间线：```timeline 后跟 JSON 数组 [{"time":"2018","event":"事件","note":"说明"}]。',
  '3）对比：```compare 后跟 {"title":"…","left":{"title":"左","items":["…"]},"right":{"title":"右","items":["…"]}}。',
  '4）流程：```flow 后跟 JSON 数组 [{"step":1,"text":"步骤"}]。',
  '5）大数字卡：```cards 后跟 JSON 数组 [{"value":148,"unit":"个","label":"标签","note":"来源"}]。',
  '',
  '不要写 CSS、HTML 页面、脚本或配色；若启用了文末 JSON 附录，则与正文一致；文末仅按要求保留一份生成信息附录 D。',
].join('\n');
function withNote(content, note) { return note ? String(content || '').replace(/\s+$/, '') + '\n\n' + note : content; }
export function buildCStages(files, opts) {
  const note = opts && opts.appendNote ? String(opts.appendNote) : '';
  const list = (files || []).filter(f => f && f.content);
  const parts = list.filter(f => !f.assemble).sort((a, b) => (a.part || 0) - (b.part || 0));
  const assemble = list.find(f => f.assemble) || null;
  if (!parts.length) return [];
  const stages = parts.map((f, i) => ({
    kind: 'part', file: f.name, index: i + 1, count: parts.length,
    title: parts.length > 1 ? '第 ' + (i + 1) + ' / ' + parts.length + ' 部分（' + f.name + '）' : f.name,
    chars: f.content.length,
    messages: [{ role: 'user', content: withNote(f.content, note) }],
    maxTokens: DECK_C_MAX_TOKENS,
  }));
  if (parts.length > 1 && assemble) {
    stages.push({
      kind: 'assemble', file: assemble.name, title: '合并（只合并不改写，文末只留一份附录 D）',
      chars: assemble.content.length,
      maxTokens: DECK_C_MAX_TOKENS,
      build: prev => withNote(assembleMessages(assemble.content, parts, prev), note),
    });
  }
  return stages;
}
export function assembleMessages(assembleContent, parts, outputs) {
  const L = [String(assembleContent || '').trim(), '', '---', '', '## 附：前面各段大模型的输出（按顺序，原文）', ''];
  parts.forEach((p, i) => {
    const out = String((outputs && outputs[i]) || '');
    L.push('### ' + (p.part || (i + 1)) + '. ' + p.name + ' 的输出');
    L.push('');
    L.push('```markdown');
    L.push(out.replace(/```/g, '``\u200b`'));
    L.push('```');
    L.push('');
  });
  L.push('请严格按上面的合并规则处理：只按顺序合并、去重、统一编号，**不改写正文内容**；文末只保留一份附录 D（列出各片段实际使用的模型）。');
  L.push('');
  return L.join('\n');
}
export function stageMessages(stage, prevTexts) {
  if (!stage) return [];
  if (typeof stage.build === 'function') return [{ role: 'user', content: String(stage.build(prevTexts || []) || '') }];
  return stage.messages || [];
}

// 服务端只在 /api/llm/cancel 时结束任务；浏览器 abort fetch 只断开 SSE，任务会继续跑并占着并发位
// → 中止时按 job.id 显式取消（失败不影响本地“已取消”）。
export function cancelJob(jobId) {
  if (!jobId) return Promise.resolve(false);
  return fetch('/api/llm/cancel', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'x-vcsop-api': '1' }, body: JSON.stringify({ jobId }) })
    .then(r => r.ok).catch(() => false);
}

// ---------- 运行 ----------
// opts: { accountId, kind, stages, signal, startAt, prevTexts, toolVersion, onStage({index,total,stage}), onChunk({index,stage,text}), onStageDone({index,stage,text,done}) }
// 2026-12-27（M3）：toolVersion 随请求发给服务端，写进 historylog/llm/*.md 调用记录（留空时服务端用 readAppVersion）；modelHint 第 11 批（4C）删除
// 返回 { results:[{text,model,usage,record,stage}], model, cancelled, error, failedAt }；cancelled 时保留已完成段。
export async function runStages(opts) {
  const stages = opts.stages || [];
  const startAt = Math.max(0, opts.startAt || 0);
  const results = ((opts.prevTexts || []).slice(0, startAt)).map(t => (typeof t === 'string' ? { text: t } : Object.assign({}, t)));
  let model = results.map(r => r.model).filter(Boolean).pop() || '';
  for (let i = startAt; i < stages.length; i++) {
    if (opts.signal && opts.signal.aborted) return { results, cancelled: true, failedAt: -1, model };
    const st = stages[i];
    const messages = stageMessages(st, results.map(r => r.text));
    if (opts.onStage) opts.onStage({ index: i, total: stages.length, stage: st });
    let text = '';
    let r;
    let jobId = '';
    let cancelSent = false;
    let abortRequested = false;
    const onAbort = () => { abortRequested = true; if (!cancelSent && jobId) { cancelSent = true; cancelJob(jobId); } };
    if (opts.signal) opts.signal.addEventListener('abort', onAbort, { once: true });
    if (opts.signal && opts.signal.aborted) onAbort();
    try {
      r = await streamChat({
        body: { accountId: opts.accountId || undefined, kind: opts.kind || 'generate', messages, maxTokens: st.maxTokens,
          toolVersion: opts.toolVersion || undefined, taskId: opts.taskId || undefined },
        signal: opts.signal,
        onEvent: (ev, d) => {
          if (['queued', 'start', 'done', 'error'].includes(ev) && d && d.job && d.job.id) {
            jobId = d.job.id;
            if (opts.onJob) opts.onJob(d.job, i);
            if (abortRequested) onAbort();
          }
          if (ev === 'chunk' && d && d.text) { text += d.text; if (opts.onChunk) opts.onChunk({ index: i, stage: st, text }); }
        },
      });
    } catch (e) {
      if (opts.signal && opts.signal.aborted) return { results, cancelled: true, failedAt: i, model, partialText: text };
      return { results, error: (e && e.message) || String(e), failedAt: i, model, partialText: text };
    } finally {
      if (opts.signal) opts.signal.removeEventListener('abort', onAbort);
    }
    if (r.cancelled) return { results, cancelled: true, failedAt: i, model, partialText: text };
    if (r.error) return { results, error: r.error, failedAt: i, model, partialText: text };
    const done = r.done || {};
    const out = String(done.text || text || '');
    if (!out.trim()) return { results, error: st.title + '：大模型没有返回内容', failedAt: i, model, partialText: text };
    if (done.finishReason === 'length' || (done.job && (done.job.truncated || done.job.finishReason === 'length'))) {
      return { results, error: st.title + '：模型输出达到上限，内容未完成（finish_reason=length）；已保留部分草稿，请重试，不能保存为正式 c。', failedAt: i, model, partialText: text, truncated: true };
    }
    model = done.model || model;
    results.push({ text: out, model: done.model || '', usage: done.usage || null, record: done.record || '', stage: st.title, omitted: done.omitted || [], finishReason: done.finishReason || (done.job && done.job.finishReason) || '', maxTokens: done.maxTokens || (done.job && done.job.maxTokens) || null });
    if (opts.onStageDone) opts.onStageDone({ index: i, stage: st, text: out, done });
  }
  return { results, model };
}

// ---------- 附录 D ----------
const ACTUAL_PLACEHOLDER = /^(\s*-?\s*实际模型\s*[：:]\s*)<[^\n>]*>\s*$/m;
// 把大模型输出里“附录 D”的“实际模型：<占位>”替换为本次 API 返回的 model（确定信息，不靠大模型自报）。
// 找不到占位（大模型已填/格式不同）时原样返回，由 checkGenerationInfo 提示。
export function fillActualModel(text, model) {
  const s = String(text || '');
  const m = String(model || '').trim();
  if (!m) return { text: s, filled: false };
  if (!/附录\s*D\s*[：:]?\s*生成信息/.test(s)) return { text: s, filled: false };
  if (!ACTUAL_PLACEHOLDER.test(s)) return { text: s, filled: false };
  return { text: s.replace(ACTUAL_PLACEHOLDER, (_, p) => p + m), filled: true };
}
export function checkGenerationInfo(text, filled) {
  const s = String(text || '');
  const hasAppendix = /附录\s*D\s*[：:]?\s*生成信息/.test(s);
  const stillPlaceholder = /实际模型\s*[：:]\s*</.test(s);
  const hasModel = /\n?-?\s*实际模型\s*[：:]\s*\S/.test(s);
  const notes = [];
  if (!hasAppendix) notes.push('输出里没有“附录 D：生成信息”（提示词要求大模型在文末追加；可重新生成或在 c 里手动补）');
  else if (stillPlaceholder) notes.push('“实际模型”仍是尖括号占位（大模型没有填写）');
  else if (!hasModel) notes.push('“实际模型”为空');
  else if (filled) notes.push('已用 API 返回的模型名填入“实际模型”');
  return { ok: hasAppendix && !stillPlaceholder, hasAppendix, filled: !!filled, notes };
}
