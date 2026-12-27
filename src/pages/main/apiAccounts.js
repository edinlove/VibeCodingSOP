// 2026-12-26 第 4 轮 设置 → 大模型API 重设计（用户确认 Q1–Q10 全 A）：
//   Q1 A 页签内按类型分组（语音识别 / 文本处理；文本处理阶段 D 启用，本期灰卡）；Q2 A 左列窄导航；
//   Q3 A 手风琴（同一时间只展开一张卡）；Q4 A 每张卡片独立表单（切换/折叠不丢输入）；
//   Q5 A 一个“新增账户 ▾”下拉（未启用类型灰色）；Q6 A 保存/停用/删除在卡片底部、只作用于该卡；
//   Q7 A localStorage 记住最后展开的账户；Q8 A 未保存提示 + 取消新增确认 + 刷新页面提示；
//   Q9 A 文本处理模型显示灰卡不可选；Q10 A 左列显示分组标题。
// 唯一真实值：<数据目录>/vcsop/api/accounts.json（服务端 voice2md/accounts.js）；页面只显示掩码；写接口带 Origin + x-vcsop-api: 1。
import { showToastMsg } from '../../core/ui/toast.js';
import { createFold } from '../../core/ui/fold.js';
import { loadPanel } from './panelRegistry.js'; // 2026-12-27 第 8 轮批次 4（B2）：voice2md 浮层懒加载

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
  return JSON.stringify({ n: v('name'), t: v('type'), e: card.f.enabled.checked, d: card.f.default.checked, r: v('resourceId'), ep: v('endpoint'), b: v('bucket'), rg: v('region'),
    w: v('workers'), to: v('timeout'), ak: v('apiKey'), a1: v('ak'), a2: v('sk'), c: card.clearSecrets.slice() });
}
function updateShort(card) {
  const a = card.data; const els = card.els;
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
  }
  els.sub.textContent = sub; els.sub.title = sub;
  card.el.classList.toggle('is-draft', card.isNew);
  card.el.classList.toggle('is-disabled', !!(a && !a.enabled));
  els.notice.hidden = !card.isNew;
  els.deleteBtn.disabled = card.isNew;
}
function fill(card, a, type) {
  const f = card.f; const els = card.els;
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
  const card = { key: isNew ? 'new-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) : a.id, id: isNew ? '' : a.id, isNew, data: a || null, el: node, els, f, clearSecrets: [], trialTimer: null, fold: null, dirty: false, orig: '' };
  // 服务类型下拉：只列可用的语音识别类型（文本处理类型属阶段 D，不出现在这里）
  f.type.innerHTML = '';
  typesOf('asr').filter(t => t.available).forEach(t => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; f.type.appendChild(o); });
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
  if (S.draft) row(box, S.draft.key, S.draft.f.name.value.trim() || '新账户', ['未保存'], '填好后点卡片底部“保存”', ' is-draft' + (ak === S.draft.key ? ' is-active' : ''), () => openCard(S.draft, true));
  const asr = (S.list.accounts || []).filter(a => a.kind === 'asr');
  if (!asr.length && !S.draft) { const e = document.createElement('div'); e.className = 'v2m-muted v2m-api-empty-row'; e.textContent = '（尚未配置）'; box.appendChild(e); }
  asr.forEach(a => {
    const badges = []; if (a.isDefault) badges.push('默认'); if (!a.enabled) badges.push('停用');
    let sub = a.status && a.status.lastTest ? ('测试 ' + (a.status.lastTestOk ? '通过 ' : '失败 ') + fmt(a.status.lastTest)) : '未测试';
    if (a.status && a.status.lastTrial) sub += ' · 试识别 ' + (a.status.lastTrial.ok ? '成功' : '失败');
    const bad = !a.status || !a.status.lastTest || !a.status.lastTestOk;
    row(box, a.id, a.name, badges, sub, (ak === a.id ? ' is-active' : '') + (a.enabled ? '' : ' is-disabled') + (bad ? ' is-bad-sub' : ''), () => { const c = S.cards.get(a.id); if (c) openCard(c, true); });
  });
  groupHead(box, '文本处理（阶段 D 启用）');
  typesOf('llm').forEach(t => row(box, '', t.name, [], t.note || '阶段 D 启用', ' is-llm-disabled', null));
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
      b.textContent = t.name + (t.available ? '' : '（' + (t.note || '阶段 D 启用') + '）'); b.disabled = !t.available;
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
function dropCard(card) { if (card.trialTimer) { clearInterval(card.trialTimer); card.trialTimer = null; } card.el.remove(); S.cards.delete(card.key); if (S.draft === card) S.draft = null; updateEmpty(); }

// ───────── 保存 / 删除 / 停用 / 测试 / 试识别 ─────────
function collect(card) {
  const v = k => card.f[k].value.trim();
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
  const ok = await confirmBox(`确定删除账户“${a.name}”？${info} TOS 对象需在 voice2md 页签 ③ TOS 对象 手动清理（同样先校验本地结果）。`);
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
  b.title = off ? '重新启用：恢复出现在 voice2md → ① 语音转写 → “识别服务”下拉里' : '停用：不出现在 voice2md → ① 语音转写 → “识别服务”下拉里，凭据不删除，可随时启用';
}
async function toggleEnabled(card) {
  const a = card.data; if (!a || card.isNew) return;
  if (card.dirty && !(await confirmBox('“' + a.name + '”有未保存的修改，切换启用状态会重新读取账户（修改将丢失）。继续？'))) return;
  const next = !a.enabled;
  if (!next) {
    const isDef = !!(S.list && S.list.defaults && S.list.defaults.asr === a.id);
    const ok = await confirmBox('确定停用账户“' + a.name + '”？\n停用后不出现在 voice2md → ① 语音转写 → 转写配置 → “识别服务”下拉里，也不能设为默认；凭据不删除，可随时启用。' + (isDef ? '\n该账户是默认语音识别服务：默认标记保留，重新启用后恢复；已有任务与试识别记录不受影响。' : ''));
    if (!ok) return;
  }
  try {
    msg(next ? '启用中…' : '停用中…');
    const r = await post('/api/accounts/enable', { id: a.id, enabled: next });
    await load(a.id);
    msg('已' + (r.account.enabled ? '启用' : '停用') + '：' + r.account.name + (r.account.enabled ? '' : '（voice2md 的“识别服务”下拉里不再显示）'));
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
    msg('正在测试（TOS HeadBucket + 鉴权查询，不付费）…');
    const r = await post('/api/accounts/test', { id: a.id });
    await load(a.id);
    msg((r.result.ok ? '测试通过：' : '测试失败：') + r.result.message, !r.result.ok);
    toast(r.result.ok ? '测试通过' : '测试失败，见状态行');
  } catch (e) { msg('测试失败：' + e.message, true); }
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
