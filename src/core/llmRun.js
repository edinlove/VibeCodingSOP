// 2026-12-27 第 9 批（D-2 各页面“直接生成”）：Prompt / DeckScript 页面“调用大模型生成”的公共运行器。
// - 账户来自 /api/llm/status（第 8 批），选择记 localStorage `vcsop.llm.account`（两页共用，与“目标模型”vcsop.deck.modelHint 无关）。
// - 调用走 /api/llm/chat（SSE，流式、可取消、超时、调用记录由服务端负责，记录不含 Key）。
// - 分段：DeckScript 的 b 提示词已按“分段上限”拆成多份（part 1..N）+ 一份合并指令（assemble）；
//   每份 part 单独调用一次；多份时再用合并指令调用一次（只合并不改写，文末只留一份附录 D，见 10.6 / Q10 A）。
// - 纯函数（pickLlmAccount / buildAStages / buildCStages / assembleMessages / fillActualModel / checkGenerationInfo）
//   不依赖 DOM，Node 测试直接执行。
import { streamChat } from '../pages/main/llmClient.js';

export const LLM_ACCOUNT_KEY = 'vcsop.llm.account';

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
export function buildCStages(files) {
  const list = (files || []).filter(f => f && f.content);
  const parts = list.filter(f => !f.assemble).sort((a, b) => (a.part || 0) - (b.part || 0));
  const assemble = list.find(f => f.assemble) || null;
  if (!parts.length) return [];
  const stages = parts.map((f, i) => ({
    kind: 'part', file: f.name, index: i + 1, count: parts.length,
    title: parts.length > 1 ? '第 ' + (i + 1) + ' / ' + parts.length + ' 部分（' + f.name + '）' : f.name,
    chars: f.content.length,
    messages: [{ role: 'user', content: f.content }],
  }));
  if (parts.length > 1 && assemble) {
    stages.push({
      kind: 'assemble', file: assemble.name, title: '合并（只合并不改写，文末只留一份附录 D）',
      chars: assemble.content.length,
      build: prev => assembleMessages(assemble.content, parts, prev),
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
// opts: { accountId, kind, stages, signal, startAt, prevTexts, toolVersion, modelHint, onStage({index,total,stage}), onChunk({index,stage,text}), onStageDone({index,stage,text,done}) }
// 2026-12-27（M3）：toolVersion / modelHint 随请求发给服务端，写进 historylog/llm/*.md 调用记录（toolVersion 留空时服务端用 readAppVersion）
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
    const onAbort = () => { if (!cancelSent && jobId) { cancelSent = true; cancelJob(jobId); } };
    if (opts.signal) opts.signal.addEventListener('abort', onAbort, { once: true });
    try {
      r = await streamChat({
        body: { accountId: opts.accountId || undefined, kind: opts.kind || 'generate', messages, maxTokens: st.maxTokens,
          toolVersion: opts.toolVersion || undefined, modelHint: opts.modelHint || undefined },
        signal: opts.signal,
        onEvent: (ev, d) => {
          if ((ev === 'queued' || ev === 'start') && d && d.job && d.job.id) jobId = d.job.id;
          if (ev === 'chunk' && d && d.text) { text += d.text; if (opts.onChunk) opts.onChunk({ index: i, stage: st, text }); }
        },
      });
    } catch (e) {
      if (opts.signal && opts.signal.aborted) return { results, cancelled: true, failedAt: -1, model };
      return { results, error: (e && e.message) || String(e), failedAt: i, model };
    } finally {
      if (opts.signal) opts.signal.removeEventListener('abort', onAbort);
    }
    if (r.cancelled) return { results, cancelled: true, failedAt: -1, model };
    if (r.error) return { results, error: r.error, failedAt: i, model };
    const done = r.done || {};
    const out = String(done.text || text || '');
    if (!out.trim()) return { results, error: st.title + '：大模型没有返回内容', failedAt: i, model };
    model = done.model || model;
    results.push({ text: out, model: done.model || '', usage: done.usage || null, record: done.record || '', stage: st.title, omitted: done.omitted || [] });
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
