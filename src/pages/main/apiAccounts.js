// 2026-12-26 第 4 轮 设置 → 大模型API 重设计（用户确认 Q1–Q10 全 A）：
//   Q1 A 页签内按类型分组（语音识别 / 文本处理；文本处理已启用，Ollama 灰卡“待开发”）；Q2 A 左列窄导航；
//   Q3 A 手风琴（同一时间只展开一张卡）；Q4 A 每张卡片独立表单（切换/折叠不丢输入）；
//   Q5 A 一个“新增账户 ▾”下拉（未启用类型灰色）；Q6 A 保存/停用/删除在卡片底部、只作用于该卡；
//   Q7 A localStorage 记住最后展开的账户；Q8 A 未保存提示 + 取消新增确认 + 刷新页面提示；
//   Q9 A 文本处理模型显示灰卡不可选；Q10 A 左列显示分组标题。
// 唯一真实值：<数据目录>/vcsop/api/accounts.json（服务端 voice2md/accounts.js）；页面只显示掩码；写接口带 Origin + x-vcsop-api: 1。
import { showToastMsg } from '../../core/ui/toast.js';
import { createFold } from '../../core/ui/fold.js';
import { loadPanel } from './panelRegistry.js'; // 2026-12-27 第 8 轮批次 4（B2）：voice2md 浮层懒加载
import { streamChat } from './llmClient.js'; // 2026-12-27 第 8 批 D-1：文本处理卡片流式试调用

const OPEN_KEY = 'vcsop.api.openId';
const S = { list: null, cards: new Map(), draft: null, openId: '' };
const $ = id => document.getElementById(id);
const toast = m => { try { showToastMsg(m); } catch (_) { /* 忽略 */ } };
function msg(t, err) { const el = $('v2mApiMsg'); if (el) { el.textContent = t || ''; el.title = t || ''; el.classList.toggle('is-err', !!err); } }
async function api(url, opt) {
  const o = Object.assign({ cache: 'no-store' }, opt || {});
  if (o.body && typeof o.body !== 'string') { o.body = JSON.stringify(o.body); o.headers = Object.assign({ 'Content-Type': 'application/json' }, o.headers || {}); }
  const r = await fetch(url, o);
  let d = null; try { d = await r.json(); } catch (_) { d = null; }
  if (!r.ok) throw new Error((d && (d.message || d.error)) || ('HTTP ' + r.status));
  return d;
}
const post = (url, body, header) => api(url, { method: 'POST', body: body || {}, headers: { [header || 'x-vcsop-api']: '1' } });
function fmt(iso) { if (!iso) return '-'; const d = new Date(iso); if (isNaN(d)) return String(iso); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
export function shortOf(name) { return String(name || '').replace(/火山引擎|Volcengine|volcengine|SeedASR|seedasr|语音识别|ASR/g, '').replace(/[\\/:*?"<>|\r\n\t]/g, '').replace(/[（）()]/g, '').trim().replace(/\s+/g, '-').slice(0, 30) || 'service'; }
function readOpen() { try { return localStorage.getItem(OPEN_KEY) || ''; } catch (_) { return ''; } }
function writeOpen(id) { try { if (id) localStorage.setItem(OPEN_KEY, id); else localStorage.removeItem(OPEN_KEY); } catch (_) { /* 忽略 */ } }
function typesOf(kind) { return ((S.list && S.list.providerTypes) || []).filter(t => t.kind === kind); }
function typeName(id) { const t = ((S.list && S.list.providerTypes) || []).find(x => x.id === id); return t ? t.name : (id || ''); }
function firstCard() { const L = Array.from(S.cards.values()); return L.find(c => !c.isNew) || L[0] || null; }
function openKey() { for (const c of S.cards.values()) if (c.fold && c.fold.open) return c.key; return ''; }

// ───────── 卡片 ─────────
function snapshot(card) {
  const v = k => String(card.f[k].value || '');
  const base = { n: v('name'), t: v('type'), e: card.f.enabled.checked, d: card.f.default.checked, ak: v('apiKey'), a1: v('ak'), a2: v('sk'), c: card.clearSecrets.slice() };
  if (card.kind === 'llm') Object.assign(base, { bu: v('llmBaseUrl'), m: v('llmModel'), tp: v('temperature'), mt: v('maxTokens'), tm: v('thinkMode'), te: v('thinkEffort'), cx: String(card.ctx || '') });
  else Object.assign(base, { r: v('resourceId'), ep: v('endpoint'), b: v('bucket'), rg: v('region'), w: v('workers'), to: v('timeout') });
  return JSON.stringify(base);
}
function updateShort(card) {
  const a = card.data; const els = card.els;
  if (card.kind === 'llm') { els.short.textContent = '简称：' + shortOf(card.f.name.value || (a && a.name)); return; }
  if (card.isNew) { els.short.textContent = '简称：' + shortOf(card.f.name.value); return; }
  els.short.textContent = a && a.isDefault ? '简称：-（默认服务输出 01.md）' : '简称：' + shortOf(card.f.name.value || (a && a.name)) + '（输出 01.' + shortOf(card.f.name.value || (a && a.name)) + '.md）';
}
function updateDirty(card) {
  card.dirty = !!card.orig && snapshot(card) !== card.orig;
  card.els.dirty.hidden = !(card.dirty && !card.isNew);
  updateHead(card);
}
function onEdit(card) { if (card.isNew) updateShort(card); updateDirty(card); if (card.isNew && openKey() === card.key) renderList(); }
function updateHead(card) {
  const a = card.data; const els = card.els;
  els.dot.className = 'v2m-dot ' + (!card.isNew && a && a.status && a.status.lastTestOk ? 'ok' : (!card.isNew && a && a.status && a.status.lastTest ? 'bad' : ''));
  els.title.textContent = card.isNew ? (card.f.name.value.trim() || '新账户') : (a ? a.name : '');
  const b = [];
  if (card.isNew || (card.dirty && !card.isNew)) b.push('<span class="v2m-badge warn">未保存</span>');
  b.push('<span class="v2m-badge">' + (a && a.kind === 'llm' ? '文本处理' : '语音识别') + '</span>');
  if (a && a.isDefault) b.push('<span class="v2m-badge">默认</span>');
  if (a && !a.enabled) b.push('<span class="v2m-badge muted">停用</span>');
  els.badges.innerHTML = b.join('');
  let sub = '';
  if (card.isNew) sub = '填好后点卡片底部“保存”；保存前不会写入 accounts.json';
  else if (a) {
    sub = typeName(a.type);
    sub += ' · ' + (a.status && a.status.lastTest ? ('测试 ' + (a.status.lastTestOk ? '通过 ' : '失败 ') + fmt(a.status.lastTest)) : '未测试');
    if (a.status && a.status.lastTrial) sub += ' · 试识别 ' + (a.status.lastTrial.ok ? '成功' : '失败');
    if (a.kind === 'llm' && a.status && a.status.lastChat) sub += ' · 试调用 ' + (a.status.lastChat.ok ? '成功' : '失败');
  }
  els.sub.textContent = sub; els.sub.title = sub;
  card.el.classList.toggle('is-draft', card.isNew);
  card.el.classList.toggle('is-disabled', !!(a && !a.enabled));
  els.notice.hidden = !card.isNew;
  els.deleteBtn.disabled = card.isNew;
}
function fill(card, a, type) {
  const f = card.f; const els = card.els;
  if (card.kind === 'llm') {
    const s = (a && a.settings) || {};
    if (a) { f.name.value = a.name || ''; f.type.value = a.type || type || 'deepseek'; f.enabled.checked = !!a.enabled; f.default.checked = !!a.isDefault; }
    else {
      f.name.value = typeName(type || 'deepseek') + '（主）';
      f.type.value = type || 'deepseek';
      f.enabled.checked = true; f.default.checked = !(S.list && S.list.defaults && S.list.defaults.llm);
    }
    const preset = ((S.list && S.list.providerTypes) || []).find(t => t.id === f.type.value);
    const presetModel = preset && preset.models && preset.models[0];
    f.llmBaseUrl.value = (a && s.baseUrl) || (preset && preset.baseUrl) || '';
    f.llmBaseUrl.placeholder = (preset && preset.baseUrl) || 'https://api.deepseek.com/v1';
    f.llmModel.value = (a && s.model) || presetModel || '';
    f.llmModel.placeholder = presetModel || '模型 ID';
    f.temperature.value = s.temperature === null || s.temperature === undefined ? '' : String(s.temperature);
    f.maxTokens.value = s.maxTokens === null || s.maxTokens === undefined ? '' : String(s.maxTokens);
    f.thinkMode.value = (s.thinking && s.thinking.mode) || 'auto';
    f.thinkEffort.value = (s.thinking && s.thinking.effort) || '';
    card.ctx = s.contextTokens || 0;
    els.llmModelsSel.hidden = true; els.llmModelsSel.innerHTML = '';
    els.apiKeyMask.textContent = a && a.secretsMasked && a.secretsMasked.apiKey ? a.secretsMasked.apiKey : '未配置';
    updateCtx(card);
    card.chat = null; chatBusy(card, false); els.chatOut.hidden = true; els.chatOut.textContent = ''; els.chatInfo.textContent = '';
    loadJobs(card);
    f.apiKey.value = ''; els.apiKeyRow.hidden = true;
    card.clearSecrets = [];
    updateShort(card); card.orig = snapshot(card); updateDirty(card);
    return;
  }
  if (a) {
    f.name.value = a.name || ''; f.type.value = a.type || 'volcengine-seedasr';
    f.enabled.checked = !!a.enabled; f.default.checked = !!a.isDefault;
    f.resourceId.value = (a.settings && a.settings.resourceId) || '';
    const st = a.storage || {};
    f.endpoint.value = st.endpoint || ''; f.bucket.value = st.bucket || ''; f.region.value = st.region || '';
    f.workers.value = String((a.settings && a.settings.maxConcurrentTasks) || 3);
    f.timeout.value = String((a.settings && a.settings.timeoutSeconds) || 1800);
    const m = a.secretsMasked || {};
    els.apiKeyMask.textContent = m.apiKey || '未配置';
    els.akMask.textContent = m.accessKey || '未配置';
    els.skMask.textContent = m.secretKey || '未配置';
  } else {
    const n = ((S.list && S.list.accounts) || []).filter(x => x.kind === 'asr').length;
    f.name.value = '火山引擎 SeedASR' + (n ? '（' + (n + 1) + '）' : '（主）');
    f.type.value = type || 'volcengine-seedasr';
    f.enabled.checked = true; f.default.checked = !(S.list && S.list.defaults && S.list.defaults.asr);
    f.resourceId.value = 'volc.seedasr.auc';
    f.endpoint.value = 'https://tos-s3-cn-beijing.volces.com'; f.bucket.value = ''; f.region.value = 'cn-beijing';
    f.workers.value = '3'; f.timeout.value = '1800';
    els.apiKeyMask.textContent = els.akMask.textContent = els.skMask.textContent = '未配置';
  }
  f.apiKey.value = ''; f.ak.value = ''; f.sk.value = '';
  els.apiKeyRow.hidden = true; els.akRow.hidden = true; els.skRow.hidden = true;
  card.clearSecrets = [];
  updateShort(card); updateStats(card); updateToggle(card); trialBusy(card, false); trialGo(card, !!(a && a.status && a.status.lastTrial));
  loadTrialFiles(card);
  card.orig = snapshot(card);
  updateDirty(card);
}
function buildCard(a, type) {
  const isNew = !a;
  const node = $('v2mApiCardTpl').content.firstElementChild.cloneNode(true);
  const els = {}; node.querySelectorAll('[data-el]').forEach(e => { els[e.dataset.el] = e; });
  const f = {}; node.querySelectorAll('[data-f]').forEach(e => { f[e.dataset.f] = e; });
  const kind = a ? a.kind : (((S.list && S.list.providerTypes) || []).find(t => t.id === type) || {}).kind || 'asr';
  const card = { key: isNew ? 'new-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) : a.id, id: isNew ? '' : a.id, isNew, kind, data: a || null, el: node, els, f, clearSecrets: [], trialTimer: null, fold: null, dirty: false, orig: '', chat: null };
  // 服务类型下拉：按卡片类型只列可用类型（2026-12-27 第 8 批：文本处理类已启用）
  f.type.innerHTML = '';
  typesOf(kind).filter(t => t.available).forEach(t => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; f.type.appendChild(o); });
  if (kind === 'llm') {
    node.classList.add('is-llm');
    els.asrBody.hidden = true; els.llmBody.hidden = false;
    els.enabledLabel.textContent = '启用（停用后不出现在“文本模型”下拉里）';
    els.defaultLabel.textContent = '设为默认文本模型';
    els.testBtn.hidden = true;
  }
  f.type.addEventListener('change', () => {
    const t = ((S.list && S.list.providerTypes) || []).find(x => x.id === f.type.value);
    if (t && f.llmBaseUrl && !f.llmBaseUrl.value && t.baseUrl) { f.llmBaseUrl.value = t.baseUrl; f.llmBaseUrl.placeholder = t.baseUrl; }
    if (t && f.llmModel && t.models && t.models[0]) { f.llmModel.value = t.models[0]; f.llmModel.placeholder = t.models[0]; }
  });
  fill(card, a, type);
  node.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('[data-el]'); if (!b) return; const k = b.dataset.el;
    if (k === 'saveBtn') save(card);
    else if (k === 'cancel') cancelDraft(card);
    else if (k === 'deleteBtn') del(card);
    else if (k === 'toggleBtn') toggleEnabled(card);
    else if (k === 'testBtn') testConn(card);
    else if (k === 'trialBtn') trial(card);
    else if (k === 'trialGo') { if (!openRecordsTab()) msg('请在 voice2md → ② 转写记录 → 试识别任务 查看', false); }
    else if (k === 'apiKeyEdit') toggleSecrets(card, [f.apiKey], [els.apiKeyRow], b);
    else if (k === 'storageKeyEdit') toggleSecrets(card, [f.ak, f.sk], [els.akRow, els.skRow], b);
    else if (k === 'apiKeyClear') { if (!card.isNew) { card.clearSecrets.push('apiKey'); els.apiKeyMask.textContent = '保存后清除'; updateDirty(card); } }
    else if (k === 'storageKeyClear') { if (!card.isNew) { card.clearSecrets.push('accessKey', 'secretKey'); els.akMask.textContent = els.skMask.textContent = '保存后清除'; updateDirty(card); } }
    else if (k === 'llmTestBtn') testConn(card);
    else if (k === 'modelsBtn') fetchModels(card);
    else if (k === 'chatBtn') chat(card);
    else if (k === 'chatCancel') cancelChat(card);
    else if (k === 'splitBtn') splitPreview(card);
  });
  if (f.llmModels) f.llmModels.addEventListener('change', () => {
    const m = f.llmModels.value; if (!m) return;
    f.llmModel.value = m;
    const opt = f.llmModels.options[f.llmModels.selectedIndex];
    const ctx = opt && opt.dataset.context ? Number(opt.dataset.context) : 0;
    if (ctx) { card.ctx = ctx; updateCtx(card); }
    onEdit(card);
  });
  Object.keys(f).forEach(k => { const el = f[k]; el.addEventListener('input', () => onEdit(card)); el.addEventListener('change', () => onEdit(card)); });
  card.fold = createFold({
    section: node, header: els.head, toggle: els.fold, body: els.body, name: '账户', expanded: false,
    onChange: open => { node.classList.toggle('is-open', open); if (open) { closeOthers(card); onOpened(card); } },
  });
  return card;
}
function onOpened(card) {
  if (card.id) { S.openId = card.id; writeOpen(card.id); }
  renderList();
  if (card.isNew) return;
  const a = card.data;
  if (a && a.status && a.status.lastTest) msg('“' + a.name + '”上次测试 ' + fmt(a.status.lastTest) + (a.status.lastTestOk ? ' 通过' : ' 失败') + '：' + (a.status.lastTestMessage || ''), !a.status.lastTestOk);
  else msg('“' + (a && a.name) + '”尚未测试', false);
}
function closeOthers(card) { for (const c of S.cards.values()) if (c !== card && c.fold && c.fold.open) c.fold.apply(false); }
function openCard(card, scroll) { if (!card) return; closeOthers(card); card.fold.apply(true); onOpened(card); if (scroll && card.el.scrollIntoView) card.el.scrollIntoView({ block: 'nearest' }); }
function updateEmpty() { const e = $('v2mApiEmpty'); if (e) e.hidden = S.cards.size > 0; }

// ───────── 左列导航 ─────────
function row(box, key, name, badges, sub, cls, onClick) {
  const r = document.createElement('div');
  r.className = 'v2m-api-row' + (cls || '');
  const n = document.createElement('div'); n.className = 'v2m-api-row-name';
  n.appendChild(document.createTextNode(name));
  badges.forEach(t => { const b = document.createElement('span'); b.className = 'v2m-badge' + (t === '停用' ? ' muted' : t === '未保存' ? ' warn' : ''); b.textContent = t; n.appendChild(b); });
  const s = document.createElement('div'); s.className = 'v2m-api-row-sub' + (cls && cls.includes('is-bad-sub') ? ' is-bad' : ''); s.textContent = sub;
  r.appendChild(n); r.appendChild(s);
  if (onClick) r.addEventListener('click', onClick);
  box.appendChild(r);
}
function groupHead(box, title) { const h = document.createElement('div'); h.className = 'v2m-api-group'; h.textContent = title; box.appendChild(h); }
function renderList() {
  const box = $('v2mApiList'); if (!box || !S.list) return;
  box.innerHTML = ''; const ak = openKey();
  groupHead(box, '语音识别');
  if (S.draft && S.draft.kind === 'asr') row(box, S.draft.key, S.draft.f.name.value.trim() || '新账户', ['未保存'], '填好后点卡片底部“保存”', ' is-draft' + (ak === S.draft.key ? ' is-active' : ''), () => openCard(S.draft, true));
  const asr = (S.list.accounts || []).filter(a => a.kind === 'asr');
  if (!asr.length && !(S.draft && S.draft.kind === 'asr')) { const e = document.createElement('div'); e.className = 'v2m-muted v2m-api-empty-row'; e.textContent = '（尚未配置）'; box.appendChild(e); }
  asr.forEach(a => {
    const badges = []; if (a.isDefault) badges.push('默认'); if (!a.enabled) badges.push('停用');
    let sub = a.status && a.status.lastTest ? ('测试 ' + (a.status.lastTestOk ? '通过 ' : '失败 ') + fmt(a.status.lastTest)) : '未测试';
    if (a.status && a.status.lastTrial) sub += ' · 试识别 ' + (a.status.lastTrial.ok ? '成功' : '失败');
    const bad = !a.status || !a.status.lastTest || !a.status.lastTestOk;
    row(box, a.id, a.name, badges, sub, (ak === a.id ? ' is-active' : '') + (a.enabled ? '' : ' is-disabled') + (bad ? ' is-bad-sub' : ''), () => { const c = S.cards.get(a.id); if (c) openCard(c, true); });
  });
  // 2026-12-27 第 8 批（D-1）：文本处理已启用（DeepSeek / 千问 / 智谱 / Kimi / OpenAI 兼容）；Ollama 继续灰卡（用户：推迟开发、文案“待开发”）
  groupHead(box, '文本处理（文本模型）');
  if (S.draft && S.draft.kind === 'llm') row(box, S.draft.key, S.draft.f.name.value.trim() || '新账户', ['未保存'], '填好后点卡片底部“保存”', ' is-draft' + (ak === S.draft.key ? ' is-active' : ''), () => openCard(S.draft, true));
  const llm = (S.list.accounts || []).filter(a => a.kind === 'llm');
  if (!llm.length && !(S.draft && S.draft.kind === 'llm')) { const e = document.createElement('div'); e.className = 'v2m-muted v2m-api-empty-row'; e.textContent = '（尚未配置）'; box.appendChild(e); }
  llm.forEach(a => {
    const badges = []; if (a.isDefault) badges.push('默认'); if (!a.enabled) badges.push('停用');
    let sub = ((a.settings && a.settings.model) || '未选模型') + ' · ' + (a.status && a.status.lastTest ? ('测试 ' + (a.status.lastTestOk ? '通过 ' : '失败 ') + fmt(a.status.lastTest)) : '未测试');
    const bad = !a.status || !a.status.lastTest || !a.status.lastTestOk;
    row(box, a.id, a.name, badges, sub, (ak === a.id ? ' is-active' : '') + (a.enabled ? '' : ' is-disabled') + (bad ? ' is-bad-sub' : ''), () => { const c = S.cards.get(a.id); if (c) openCard(c, true); });
  });
  typesOf('llm').filter(t => !t.available).forEach(t => row(box, '', t.name, [], t.note || '暂未启用', ' is-llm-disabled', null));
}

// ───────── 新增 ─────────
function toggleMenu(show) {
  const m = $('v2mApiNewMenu'); const btn = $('v2mApiNewBtn'); if (!m || !btn) return;
  if (show === undefined) show = m.hidden;
  if (!show) { m.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
  m.innerHTML = '';
  const grp = (title, kind) => {
    groupHead(m, title);
    typesOf(kind).forEach(t => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'v2m-api-new-item'; b.setAttribute('role', 'menuitem');
      b.textContent = t.name + (t.available ? '' : '（' + (t.note || '待开发') + '）'); b.disabled = !t.available;
      if (t.available) b.addEventListener('click', () => { toggleMenu(false); startDraft(t); });
      m.appendChild(b);
    });
  };
  grp('语音识别', 'asr'); grp('文本处理', 'llm');
  m.hidden = false; btn.setAttribute('aria-expanded', 'true');
}
function startDraft(t) {
  if (S.draft) { msg('已有一个未保存的新账户（“' + (S.draft.f.name.value.trim() || '新账户') + '”），请先保存或取消新增', true); openCard(S.draft, true); return; }
  const card = buildCard(null, t.id);
  S.cards.set(card.key, card); S.draft = card;
  const box = $('v2mApiCards'); box.insertBefore(card.el, box.firstElementChild);
  updateEmpty();
  // 2026-12-26 第 4 轮（用户需求）：新增时已有账户全部折叠，再展开新卡 —— 避免看起来像在改已有账户
  openCard(card, true);
  card.f.name.focus(); card.f.name.select();
  msg('新增账户：填好后点卡片底部“保存”；保存前不会写入 accounts.json，也不会改动已有账户。');
}
async function cancelDraft(card) {
  if (!card || !card.isNew) return;
  const ok = await confirmBox('新账户“' + (card.f.name.value.trim() || '未命名') + '”尚未保存，放弃？');
  if (!ok) return;
  dropCard(card);
  const prev = (S.openId && S.cards.get(S.openId)) || firstCard();
  if (prev) openCard(prev, true);
  renderList();
  msg('已取消新增（未写入 accounts.json）');
}
function dropCard(card) {
  if (card.trialTimer) { clearInterval(card.trialTimer); card.trialTimer = null; }
  if (card.chat) { try { card.chat.ctl.abort(); } catch (_) { /* 忽略 */ } card.chat = null; }
  card.el.remove(); S.cards.delete(card.key); if (S.draft === card) S.draft = null; updateEmpty();
}

// ───────── 保存 / 删除 / 停用 / 测试 / 试识别 ─────────
function collect(card) {
  const v = k => card.f[k].value.trim();
  if (card.kind === 'llm') {
    const secrets = {};
    if (v('apiKey')) secrets.apiKey = v('apiKey');
    const tp = v('temperature'), mt = v('maxTokens');
    return {
      id: card.isNew ? undefined : card.id, kind: 'llm', type: card.f.type.value || 'deepseek', name: v('name'),
      enabled: card.f.enabled.checked, setDefault: card.f.default.checked,
      settings: {
        baseUrl: v('llmBaseUrl'), model: v('llmModel'),
        temperature: tp === '' ? null : Number(tp), maxTokens: mt === '' ? null : Number(mt),
        thinking: { mode: card.f.thinkMode.value || 'auto', effort: card.f.thinkEffort.value || '' },
        contextTokens: card.ctx || 0,
      },
      secrets, clearSecrets: card.clearSecrets.slice(),
    };
  }
  const secrets = {};
  if (v('apiKey')) secrets.apiKey = v('apiKey');
  if (v('ak')) secrets.accessKey = v('ak');
  if (v('sk')) secrets.secretKey = v('sk');
  if (v('endpoint')) secrets.endpoint = v('endpoint');
  if (v('bucket')) secrets.bucket = v('bucket');
  if (v('region')) secrets.region = v('region');
  return {
    id: card.isNew ? undefined : card.id, kind: 'asr', type: card.f.type.value || 'volcengine-seedasr', name: v('name'),
    enabled: card.f.enabled.checked, setDefault: card.f.default.checked,
    settings: { resourceId: v('resourceId'), maxConcurrentTasks: Number(card.f.workers.value), timeoutSeconds: Number(card.f.timeout.value) },
    secrets, clearSecrets: card.clearSecrets.slice(),
  };
}
async function save(card) {
  if (!card.f.name.value.trim()) { msg('名称不能为空', true); card.f.name.focus(); return; }
  try {
    msg('保存中…');
    const r = await post('/api/accounts/save', collect(card));
    msg('已保存：' + r.account.name); toast('账户已保存');
    S.openId = r.account.id; writeOpen(r.account.id);
    if (card.isNew) dropCard(card);   // 第 4 轮：保存成功后移除未保存草稿卡，load() 按服务端数据重建
    await load(r.account.id);
    notifyReload();
  } catch (e) { msg('保存失败：' + e.message, true); }
}
function confirmBox(text) {
  return new Promise(resolve => {
    const o = $('v2mConfirmOverlay'); $('v2mConfirmMsg').textContent = text;
    o.style.display = 'flex';
    const yes = $('v2mConfirmYes'), no = $('v2mConfirmNo');
    const done = v => { o.style.display = 'none'; yes.onclick = null; no.onclick = null; o.onclick = null; resolve(v); };
    yes.onclick = () => done(true); no.onclick = () => done(false);
    o.onclick = ev => { if (ev.target === o) done(false); };
  });
}
async function del(card) {
  if (card.isNew) { cancelDraft(card); return; }
  const a = card.data; if (!a) return;
  let info = '';
  try {
    const t = await api('/api/voice2md/tasks');
    const mine = (t.tasks || []).filter(x => x.accountId === a.id);
    const active = mine.filter(x => ['queued', 'uploading', 'transcoding', 'submitted', 'polling'].includes(x.status)).length;
    info = `该账户有 ${active} 个排队/轮询中任务、${mine.length} 条任务记录；删除后这些任务显示“账户已删除”，缓存记录保留。`;
  } catch (_) { info = ''; }
  // 2026-12-28 第 12 批（3.3）：调用记录按用途分目录（historylog/llm、historylog/trial、deckscript/history/llm）
  const tail = card.kind === 'llm' ? ' 调用记录（historylog/llm/、historylog/trial/、deckscript/history/llm/）保留，不自动删除。' : ' TOS 对象需在 voice2md 页签 ③ TOS 对象 手动清理（同样先校验本地结果）。';
  const ok = await confirmBox(`确定删除账户“${a.name}”？${info}${tail}`);
  if (!ok) return;
  try {
    await post('/api/accounts/delete', { id: a.id, confirmText: a.name });
    msg('已删除账户：' + a.name); toast('账户已删除');
    if (S.openId === a.id) { S.openId = ''; writeOpen(''); }
    await load(''); notifyReload();
  } catch (e) { msg('删除失败：' + e.message, true); }
}
function updateToggle(card) {
  const b = card.els.toggleBtn; const a = card.data;
  if (!a || card.isNew) { b.disabled = true; b.textContent = '停用'; b.title = '新增账户保存后可停用'; return; }
  const off = !a.enabled;
  b.disabled = false; b.textContent = off ? '启用' : '停用';
  const where = card.kind === 'llm' ? '“文本模型”下拉' : 'voice2md → ① 语音转写 → “识别服务”下拉';
  b.title = off ? '重新启用：恢复出现在' + where + '里' : '停用：不出现在' + where + '里，凭据不删除，可随时启用';
}
async function toggleEnabled(card) {
  const a = card.data; if (!a || card.isNew) return;
  if (card.dirty && !(await confirmBox('“' + a.name + '”有未保存的修改，切换启用状态会重新读取账户（修改将丢失）。继续？'))) return;
  const next = !a.enabled;
  if (!next) {
    const isDef = !!(S.list && S.list.defaults && S.list.defaults[a.kind || 'asr'] === a.id);
    const where = card.kind === 'llm' ? '各页面的“文本模型”下拉' : 'voice2md → ① 语音转写 → 转写配置 → “识别服务”下拉';
    const ok = await confirmBox('确定停用账户“' + a.name + '”？\n停用后不出现在' + where + '里，也不能设为默认；凭据不删除，可随时启用。' + (isDef ? '\n该账户是默认服务：默认标记保留，重新启用后恢复；已有任务与试识别记录不受影响。' : ''));
    if (!ok) return;
  }
  try {
    msg(next ? '启用中…' : '停用中…');
    const r = await post('/api/accounts/enable', { id: a.id, enabled: next });
    await load(a.id);
    msg('已' + (r.account.enabled ? '启用' : '停用') + '：' + r.account.name + (r.account.enabled ? '' : '（下拉里不再显示）'));
    toast('账户已' + (r.account.enabled ? '启用' : '停用'));
    notifyReload();
  } catch (e) { msg('操作失败：' + e.message, true); }
}
function updateStats(card) {
  const el = card.els.stats; const a = card.data;
  if (!a) { el.textContent = '-'; return; }
  const lt = a.status && a.status.lastTrial;
  el.textContent = lt ? ('试识别：' + fmt(lt.at) + ' · ' + (lt.ok ? '成功 · ' + (lt.utterances || 0) + ' 句 · 说话人 ' + (lt.speakers || 0) + ' 人' : '失败：' + (lt.error || ''))) : '试识别：未试过';
}
async function loadTrialFiles(card) {
  try {
    const st = await api('/api/voice2md/status');
    const sel = card.f.trialFile;
    const keep = sel.value; sel.innerHTML = '<option value="">中文模糊.mp3（默认）</option><option value="中英混合.m4a">中英混合.m4a</option><option value="中文模糊.mp3">中文模糊.mp3</option>';
    sel.value = keep || '';
    if (st && st.testDir) sel.title = '测试音频文件夹：' + st.testDir;
  } catch (_) { /* 忽略 */ }
}
async function testConn(card) {
  if (card.isNew) { msg('请先保存账户再测试', true); return; }
  const a = card.data; if (!a) return;
  if (card.dirty && !(await confirmBox('“' + a.name + '”有未保存的修改，测试使用已保存的配置（修改将丢失）。继续？'))) return;
  try {
    const isLlm = card.kind === 'llm';
    msg(isLlm ? '正在测试（发送 1 次极短请求，消耗少量 tokens）…' : '正在测试（TOS HeadBucket + 鉴权查询，不付费）…');
    const r = isLlm ? await post('/api/llm/test', { accountId: a.id }) : await post('/api/accounts/test', { id: a.id });
    await load(a.id);
    msg((r.result.ok ? '测试通过：' : '测试失败：') + r.result.message, !r.result.ok);
    toast(r.result.ok ? '测试通过' : '测试失败，见状态行');
  } catch (e) { msg('测试失败：' + e.message, true); }
}
// ───────── 文本模型（2026-12-27 第 8 批 D-1）─────────
function updateCtx(card) {
  const el = card.els.ctxInfo; if (!el) return;
  if (card.ctx) el.textContent = card.ctx + ' tokens（来自模型列表；分段阈值 ≈ ' + Math.max(5000, Math.min(400000, Math.floor(card.ctx / 0.7 * 0.5))) + ' 字）';
  else el.textContent = '未记录（按设置 → 配置的分段阈值）';
}
async function fetchModels(card) {
  if (card.isNew) { msg('请先保存账户再获取模型列表（使用已保存的 Base URL 与 Key）', true); return; }
  const a = card.data; if (!a) return;
  try {
    msg('正在获取模型列表…');
    const r = await api('/api/llm/models?accountId=' + encodeURIComponent(a.id));
    const sel = card.els.llmModelsSel || card.f.llmModels; sel.innerHTML = '<option value="">选择模型…</option>';
    (r.models || []).forEach(m => { const o = document.createElement('option'); o.value = m.id; o.textContent = m.id + (m.context ? '（' + m.context + ' tokens）' : ''); if (m.context) o.dataset.context = String(m.context); sel.appendChild(o); });
    sel.value = card.f.llmModel.value;
    sel.hidden = false;
    msg('获取到 ' + (r.models || []).length + ' 个模型；下拉选择后点“保存”生效', !(r.models || []).length);
  } catch (e) { msg('获取模型列表失败：' + e.message, true); }
}
function chatBusy(card, busy) {
  card.els.chatBtn.disabled = !!busy; card.els.chatCancel.hidden = !busy;
  card.els.chatBtn.textContent = busy ? '生成中…' : '发送（流式）';
}
async function chat(card) {
  if (card.isNew) { msg('请先保存账户再试调用', true); return; }
  if (card.chat) return;
  const a = card.data; if (!a) return;
  if (card.dirty && !(await confirmBox('“' + a.name + '”有未保存的修改，试调用使用已保存的配置。继续？'))) return;
  const text = String(card.f.trialPrompt.value || '').trim() || '用三句话介绍你自己，并说明你能做什么。';
  const out = card.els.chatOut; out.hidden = false; out.textContent = ''; card.els.chatInfo.textContent = '';
  const ctl = new AbortController(); card.chat = { ctl, jobId: '' };
  chatBusy(card, true);
  const t0 = Date.now();
  let remote = null;
  try {
    const r = await streamChat({
      body: { accountId: a.id, kind: 'trial', messages: [{ role: 'user', content: text }] }, signal: ctl.signal,
      onEvent: (ev, d) => {
        if (ev === 'remote') { remote = d.remote; }
        else if (ev === 'queued') { card.chat.jobId = d.job.id; card.els.chatInfo.textContent = '排队中（#' + d.position + '）'; }
        else if (ev === 'start') { card.chat.jobId = d.job.id; card.els.chatInfo.textContent = '生成中…'; }
        else if (ev === 'chunk') { out.textContent += d.text; out.scrollTop = out.scrollHeight; }
        else if (ev === 'usage') { card.els.chatInfo.textContent = '生成中… tokens ' + (d.usage ? d.usage.prompt + '/' + d.usage.completion + '/' + d.usage.total : '-') + (d.reasoningChars ? ' · 思考 ' + d.reasoningChars + ' 字' : ''); }
      },
    });
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    if (r.cancelled) { msg('已取消（已停止读取；服务端收到取消后中止上游请求）', false); card.els.chatInfo.textContent = '已取消 · ' + sec + ' 秒'; }
    else if (r.error) { msg('试调用失败：' + r.error, true); card.els.chatInfo.textContent = '失败 · ' + sec + ' 秒'; }
    else if (r.done) {
      const u = r.done.usage;
      msg('试调用成功 · 模型 ' + (r.done.model || '-') + ' · ' + sec + ' 秒' + (u ? ' · tokens ' + u.prompt + '/' + u.completion + '/' + u.total : '') + (r.done.notes && r.done.notes.length ? ' · ' + r.done.notes.join('；') : '') + '（' + (remote && remote.allowed ? remote.category : '远程') + '）');
      toast('试调用成功');
      card.els.chatInfo.textContent = '完成 · ' + (r.done.outputChars || out.textContent.length) + ' 字 · ' + sec + ' 秒' + (r.done.record ? ' · 记录 ' + String(r.done.record).split(/[\\/]/).pop() : '');
    } else msg('流已结束但没有 done 事件（连接可能中断）', true);
  } catch (e) { msg('试调用失败：' + e.message, true); card.els.chatInfo.textContent = '失败'; }
  finally {
    if (card.chat && card.chat.ctl === ctl) card.chat = null;
    chatBusy(card, false);
    // 等服务端写完记录再刷新“最近调用”（取消/完成都在这里统一刷新）
    setTimeout(() => { loadJobs(card); }, 400);
  }
}
async function cancelChat(card) {
  const c = card.chat; if (!c) return;
  if (c.jobId) { try { await post('/api/llm/cancel', { jobId: c.jobId }); } catch (_) { /* 任务可能已结束 */ } }
  try { c.ctl.abort(); } catch (_) { /* 忽略 */ }
  msg('取消中…');
}
async function splitPreview(card) {
  const text = String(card.f.trialPrompt.value || '');
  if (!text.trim()) { msg('请先在试调用文本框输入要分段的内容', true); return; }
  try {
    const r = await post('/api/llm/split', { text, accountId: card.id || undefined });
    const out = card.els.chatOut; out.hidden = false;
    out.textContent = '分段预览（只计算，不调用模型）：阈值 ' + r.limit + ' 字（' + (r.source === 'context' ? '按模型上下文' : '按设置 → 配置的分段阈值') + '）· 共 ' + text.length + ' 字 → ' + r.segments.length + ' 段 · 逐字还原' + (r.exact ? '一致' : '不一致！') + '\n\n' + r.segments.map(s => '第 ' + s.index + ' 段 · ' + s.chars + ' 字：' + s.preview + '…').join('\n');
    card.els.chatInfo.textContent = r.segments.length + ' 段';
  } catch (e) { msg('分段预览失败：' + e.message, true); }
}
const JOB_ST = { queued: '排队', running: '生成中', done: '完成', error: '失败', cancelled: '已取消', timeout: '超时' };
function jobLine(j) {
  const u = j.usage ? ' · tokens ' + j.usage.prompt + '/' + j.usage.completion + '/' + j.usage.total : '';
  return fmt(j.createdAt) + ' · ' + (JOB_ST[j.status] || j.status) + ' · ' + (j.requestedModel || '-') + (j.model && j.model !== j.requestedModel ? ' → ' + j.model : '') + u + ' · ' + (j.inputChars || 0) + '→' + (j.outputChars || 0) + ' 字 · ' + (j.durationMs ? (j.durationMs / 1000).toFixed(1) + ' 秒' : '-') + (j.error ? ' · ' + j.error : '') + (j.omitted && j.omitted.length ? ' · 已省略 ' + j.omitted.join('/') : '');
}
function renderJobs(card, jobs) {
  if (jobs) card.jobs = jobs;
  const box = card.els.jobs; if (!box) return;
  const list = (card.jobs || []).filter(j => j.accountId === card.id).slice(0, 6);
  box.innerHTML = '';
  if (!list.length) { box.textContent = card.id ? '（本次运行尚无调用记录）' : '-'; return; }
  list.forEach(j => { const d = document.createElement('div'); d.className = 'v2m-llm-job is-' + j.status; d.textContent = jobLine(j); d.title = j.preview || ''; box.appendChild(d); });
}
async function loadJobs(card) {
  if (!card.id) { renderJobs(card, []); return; }
  try { const r = await api('/api/llm/jobs?limit=50'); renderJobs(card, r.jobs || []); } catch (_) { renderJobs(card, []); }
}
const TRIAL_ST = { queued: '排队中', uploading: '上传音频到 TOS', transcoding: '转码中', submitted: '已提交，等待识别', polling: '识别中，查询结果' };
function trialGo(card, show) { const b = card.els.trialGo; if (b) b.hidden = !show; }
function trialBusy(card, busy) { const b = card.els.trialBtn; if (!b) return; b.disabled = !!busy; b.textContent = busy ? '试识别中…' : '试识别 1 段…'; }
async function trial(card) {
  if (card.isNew) { msg('请先保存账户再试识别', true); return; }
  const a = card.data; if (!a) return;
  if (card.dirty && !(await confirmBox('“' + a.name + '”有未保存的修改，试识别使用已保存的配置（修改将丢失）。继续？'))) return;
  const file = card.f.trialFile.value || '中文模糊.mp3';
  const mode = card.f.trialMode.value === 'idle' ? 'idle' : 'standard';
  const size = file === '中文模糊.mp3' ? '约 1.4 MB / 2 分钟' : '约 1.5 MB / 48 秒';
  const last = a.status && a.status.lastTrial && a.status.lastTrial.ok;
  const ok = await confirmBox(`将用“${file}”（${size}，整段不截取）以${mode === 'idle' ? '闲时版' : '标准版'}试识别 1 次，会产生火山引擎费用。${last ? '上次成功于 ' + fmt(a.status.lastTrial.at) + '，确定再次付费？' : '确定？'}`);
  if (!ok) { msg('已取消，未提交（不产生费用）'); return; }
  trialBusy(card, true);
  try {
    const r = await post('/api/voice2md/trial', { accountId: a.id, file, mode }, 'x-vcsop-voice2md');
    const where = mode === 'idle'
      ? '闲时版最长 24 小时；稍后到 voice2md → ② 转写记录 → 下方“试识别任务”点“查询结果”。'
      : '标准版约 1–5 分钟出结果：结果会自动显示在本页下方这一行；也可到 voice2md → ② 转写记录 → 下方“试识别任务”查看。';
    msg(`已提交付费试识别：${r.trial.file} · ${mode === 'idle' ? '闲时版' : '标准版'} · 排队中。${where}`);
    toast('已提交付费试识别（' + (mode === 'idle' ? '闲时版' : '标准版') + '）');
    trialGo(card, true);
    if (mode !== 'standard') { trialBusy(card, false); await load(a.id).catch(() => {}); return; }
    const key = r.trial.key; const t0 = Date.now();
    if (card.trialTimer) clearInterval(card.trialTimer);
    const iv = setInterval(async () => {
      try {
        const s = await post('/api/voice2md/trial-status', { key }, 'x-vcsop-voice2md');
        const t = s.trial; if (!t) return;
        if (['done', 'failed', 'timeout', 'cancelled'].includes(t.status)) {
          clearInterval(iv); card.trialTimer = null; trialBusy(card, false);
          const go = '也可点右侧“去 ② 转写记录 查看”。';
          msg(t.status === 'done' ? `试识别成功 · 返回 ${t.utterances} 句 · 说话人 ${t.speakers} 人 · 存疑 ${t.suspicious} · 耗时 ${Math.round((Date.now() - t0) / 1000)} 秒 · request_id ${String(t.requestId).slice(0, 8)}… ${go}` : '试识别失败：' + (t.error || t.status) + '。' + go, t.status !== 'done');
          toast(t.status === 'done' ? '试识别成功' : '试识别失败，见状态行');
          await load(a.id);
        } else {
          msg(`付费试识别进行中：${TRIAL_ST[t.status] || t.status} · 已等待 ${Math.round((Date.now() - t0) / 1000)} 秒。标准版约 1–5 分钟，结果会自动显示在这里；也可到 voice2md → ② 转写记录 → 下方“试识别任务”查看。`);
        }
      } catch (_) { /* 继续 */ }
    }, 4000);
    card.trialTimer = iv;
    setTimeout(() => { clearInterval(iv); if (card.trialTimer === iv) card.trialTimer = null; trialBusy(card, false); }, 30 * 60 * 1000);
  } catch (e) { trialBusy(card, false); msg('试识别提交失败：' + e.message, true); }
}
function toggleSecrets(card, ids, rowIds, btn) {
  const show = rowIds.every(i => i.hidden);
  rowIds.forEach(i => { i.hidden = !show; });
  if (!show) ids.forEach(i => { i.value = ''; });
  btn.textContent = show ? '收起' : '修改';
  if (show && ids[0]) ids[0].focus();
  updateDirty(card);
}
function openRecordsTab() {
  // 设置页在主页面内（不是 iframe）：用 document 自定义事件通知 voice2mdPanel.js → 关设置面板 → 打开 voice2md 浮层 → 切到 ② 转写记录。
  // 2026-12-27 第 8 轮批次 4（B2）：voice2mdPanel.js 改为懒加载，先加载（init 绑定该事件监听）再派发。
  return loadPanel('voice2md').then(() => {
    try { document.dispatchEvent(new CustomEvent('vcsop-voice2md-open-records')); return true; } catch (_) { /* 忽略 */ }
    return false;
  }).catch(() => false);
}
function notifyReload() {
  try { if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'VOICE2MD_RELOAD' }, '*'); } catch (_) { /* 忽略 */ }
  try { document.dispatchEvent(new CustomEvent('vcsop-voice2md-reload')); } catch (_) { /* 忽略 */ }
}

// ───────── 加载与渲染 ─────────
async function load(selectId) {
  try { S.list = await api('/api/accounts'); } catch (e) { msg('读取账户失败：' + e.message, true); return; }
  const box = $('v2mApiCards');
  for (const c of Array.from(S.cards.values())) {
    if (!c.isNew) { if (c.trialTimer) clearInterval(c.trialTimer); c.el.remove(); S.cards.delete(c.key); }
  }
  (S.list.accounts || []).forEach(a => { const c = buildCard(a, a.type); S.cards.set(c.key, c); box.appendChild(c.el); });
  updateEmpty(); renderList();
  const want = selectId || S.openId || readOpen();
  const target = (want && S.cards.get(want)) || firstCard();
  if (target) openCard(target, true);
  else if (S.draft) openCard(S.draft, true);
}

function bind() {
  const nb = $('v2mApiNewBtn');
  if (nb) nb.addEventListener('click', e => { e.stopPropagation(); toggleMenu(); });
  document.addEventListener('click', e => {
    const m = $('v2mApiNewMenu');
    if (m && !m.hidden && e.target.closest && !e.target.closest('#v2mApiNewMenu') && !e.target.closest('#v2mApiNewBtn')) toggleMenu(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const m = $('v2mApiNewMenu'); if (m && !m.hidden) { toggleMenu(false); e.stopImmediatePropagation(); return; }
    const o = $('v2mConfirmOverlay'); if (o && o.style.display !== 'none') { o.style.display = 'none'; e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('beforeunload', e => {
    for (const c of S.cards.values()) if (c.dirty) { e.preventDefault(); e.returnValue = ''; return; }
  });
}
bind();
document.addEventListener('vcsop-settings-api', e => {
  const id = e && e.detail && e.detail.accountId;
  load(id || '').then(() => { const c = id && S.cards.get(id); if (c) openCard(c, true); });
});
load('');
