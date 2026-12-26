// 2026-12-26 设置 → 大模型API：外部服务账户（一期：火山引擎语音识别，可多账户；DeepSeek / OpenAI 兼容 / Ollama 灰卡“阶段 D 启用”）。
// 唯一真实值：<数据目录>/vcsop/api/accounts.json（服务端 voice2md/accounts.js）；页面只显示掩码；写接口带 Origin + x-vcsop-api: 1。
import { showToastMsg } from '../../core/ui/toast.js';
const S = { list: null, cur: null, isNew: false, clearSecrets: [] };
function $(id) { return document.getElementById(id); }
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

async function load(selectId) {
  try {
    S.list = await api('/api/accounts');
    renderList(selectId || (S.cur && S.cur.id) || '');
  } catch (e) { msg('读取账户失败：' + e.message, true); }
}
function renderList(selectId) {
  const box = $('v2mApiList'); if (!box) return;
  const L = S.list; box.innerHTML = '';
  const asr = L.accounts.filter(a => a.kind === 'asr');
  const llm = L.accounts.filter(a => a.kind === 'llm');
  const group = (title, items, empty) => {
    const h = document.createElement('div'); h.className = 'v2m-api-group'; h.textContent = title; box.appendChild(h);
    if (!items.length && empty) { const e = document.createElement('div'); e.className = 'v2m-muted v2m-api-empty-row'; e.textContent = empty; box.appendChild(e); }
    items.forEach(a => {
      const row = document.createElement('div');
      row.className = 'v2m-api-row' + (S.cur && S.cur.id === a.id ? ' is-active' : '') + (a.enabled ? '' : ' is-disabled');
      const n = document.createElement('div'); n.className = 'v2m-api-row-name';
      const dot = document.createElement('span'); dot.className = 'v2m-dot ' + (a.status && a.status.lastTestOk ? 'ok' : (a.status && a.status.lastTest ? 'bad' : ''));
      n.appendChild(dot); n.appendChild(document.createTextNode(a.name));
      if (a.isDefault) { const b = document.createElement('span'); b.className = 'v2m-badge'; b.textContent = '默认'; n.appendChild(b); }
      if (!a.enabled) { const b = document.createElement('span'); b.className = 'v2m-badge muted'; b.textContent = '停用'; n.appendChild(b); }
      const s = document.createElement('div'); s.className = 'v2m-api-row-sub';
      s.textContent = a.status && a.status.lastTest ? ('测试 ' + (a.status.lastTestOk ? '通过 ' : '失败 ') + fmt(a.status.lastTest)) : '未测试';
      if (a.status && a.status.lastTrial) s.textContent += ' · 试识别 ' + (a.status.lastTrial.ok ? '成功' : '失败');
      if (!a.status || !a.status.lastTest || !a.status.lastTestOk) s.classList.add('is-bad');
      row.appendChild(n); row.appendChild(s);
      row.addEventListener('click', () => select(a.id));
      box.appendChild(row);
    });
  };
  group('语音识别', asr, '（尚未配置）');
  group('大语言模型（阶段 D 启用）', llm, '');
  (L.providerTypes || []).filter(t => t.kind === 'llm').forEach(t => {
    const row = document.createElement('div'); row.className = 'v2m-api-row is-llm-disabled';
    row.innerHTML = ''; const n = document.createElement('div'); n.className = 'v2m-api-row-name'; n.textContent = t.name;
    const s = document.createElement('div'); s.className = 'v2m-api-row-sub'; s.textContent = t.note || '阶段 D 启用';
    row.appendChild(n); row.appendChild(s); box.appendChild(row);
  });
  const types = (L.providerTypes || []).filter(t => t.kind === 'asr' && t.available);
  const ts = $('v2mAccType'); ts.innerHTML = '';
  types.forEach(t => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; ts.appendChild(o); });
  if (selectId) select(selectId); else if (!S.cur && asr.length) select(asr[0].id);
}
function select(id) {
  const a = (S.list.accounts || []).find(x => x.id === id);
  if (!a) return;
  S.cur = a; S.isNew = false; S.clearSecrets = [];
  renderList('');
  $('v2mApiEmpty').hidden = true; $('v2mApiForm').hidden = false;
  $('v2mAccName').value = a.name; $('v2mAccType').value = a.type;
  $('v2mAccEnabled').checked = !!a.enabled; $('v2mAccDefault').checked = !!a.isDefault;
  $('v2mAccResourceId').value = (a.settings && a.settings.resourceId) || '';
  $('v2mAccEndpoint').value = a.storage.endpoint || ''; $('v2mAccBucket').value = a.storage.bucket || ''; $('v2mAccRegion').value = a.storage.region || '';
  $('v2mAccWorkers').value = String((a.settings && a.settings.maxConcurrentTasks) || 3);
  $('v2mAccTimeout').value = String((a.settings && a.settings.timeoutSeconds) || 1800);
  $('v2mAccApiKey').value = ''; $('v2mAccAk').value = ''; $('v2mAccSk').value = '';
  $('v2mAccApiKeyRow').hidden = true; $('v2mAccStorageKeyRow').hidden = true; $('v2mAccStorageKeyRow2').hidden = true;
  $('v2mAccApiKeyMask').textContent = a.secretsMasked.apiKey || '未配置';
  $('v2mAccAkMask').textContent = a.secretsMasked.accessKey || '未配置';
  $('v2mAccSkMask').textContent = a.secretsMasked.secretKey || '未配置';
  $('v2mAccDeleteBtn').disabled = false;
  $('v2mAccShort').textContent = a.isDefault ? '简称：-（默认服务输出 01.md）' : '简称：' + shortOf(a.name) + '（输出 01.' + shortOf(a.name) + '.md）';
  updateStats();
  loadTrialFiles();
  msg(a.status && a.status.lastTest ? ('上次测试 ' + fmt(a.status.lastTest) + (a.status.lastTestOk ? ' 通过' : ' 失败') + '：' + (a.status.lastTestMessage || '')) : '尚未测试', !!(a.status && a.status.lastTest && !a.status.lastTestOk));
}
function newAccount() {
  S.cur = null; S.isNew = true; S.clearSecrets = [];
  renderList('');
  $('v2mApiEmpty').hidden = true; $('v2mApiForm').hidden = false;
  $('v2mAccName').value = '火山引擎 SeedASR' + ((S.list.accounts || []).filter(a => a.kind === 'asr').length ? '（' + (S.list.accounts.filter(a => a.kind === 'asr').length + 1) + '）' : '（主）');
  $('v2mAccType').value = 'volcengine-seedasr';
  $('v2mAccEnabled').checked = true; $('v2mAccDefault').checked = !S.list.defaults.asr;
  $('v2mAccResourceId').value = 'volc.seedasr.auc';
  $('v2mAccEndpoint').value = 'https://tos-s3-cn-beijing.volces.com'; $('v2mAccBucket').value = ''; $('v2mAccRegion').value = 'cn-beijing';
  $('v2mAccWorkers').value = '3'; $('v2mAccTimeout').value = '1800';
  ['v2mAccApiKey', 'v2mAccAk', 'v2mAccSk'].forEach(i => { $(i).value = ''; });
  ['v2mAccApiKeyRow', 'v2mAccStorageKeyRow', 'v2mAccStorageKeyRow2'].forEach(i => { $(i).hidden = false; });
  $('v2mAccApiKeyMask').textContent = '未配置'; $('v2mAccAkMask').textContent = '未配置'; $('v2mAccSkMask').textContent = '未配置';
  $('v2mAccDeleteBtn').disabled = true; $('v2mAccShort').textContent = '简称：' + shortOf($('v2mAccName').value);
  $('v2mAccStats').textContent = '-';
  msg('新增账户：API Key 与 TOS 密钥保存后只显示掩码');
  loadTrialFiles();
}
function updateStats() {
  const a = S.cur; const el = $('v2mAccStats');
  if (!a) { el.textContent = '-'; return; }
  const lt = a.status && a.status.lastTrial;
  el.textContent = lt ? ('试识别：' + fmt(lt.at) + ' · ' + (lt.ok ? '成功 · ' + (lt.utterances || 0) + ' 句 · 说话人 ' + (lt.speakers || 0) + ' 人' : '失败：' + (lt.error || ''))) : '试识别：未试过';
}
async function loadTrialFiles() {
  try {
    const st = await api('/api/voice2md/status');
    const sel = $('v2mAccTrialFile');
    if (!sel) return;
    const keep = sel.value; sel.innerHTML = '<option value="">中文模糊.mp3（默认）</option><option value="中英混合.m4a">中英混合.m4a</option><option value="中文模糊.mp3">中文模糊.mp3</option>';
    sel.value = keep || '';
    const clip = $('v2mAccTrialClip');
    if (st.ffmpeg && !st.ffmpeg.available && clip) { clip.checked = false; clip.disabled = true; clip.title = 'ffmpeg 不可用：将整段上传（测试文件只有 1.5 MB）'; }
  } catch (_) { /* 忽略 */ }
}
function collect() {
  const v = id => $(id).value.trim();
  const secrets = {};
  if (v('v2mAccApiKey')) secrets.apiKey = v('v2mAccApiKey');
  if (v('v2mAccAk')) secrets.accessKey = v('v2mAccAk');
  if (v('v2mAccSk')) secrets.secretKey = v('v2mAccSk');
  if (v('v2mAccEndpoint')) secrets.endpoint = v('v2mAccEndpoint');
  if (v('v2mAccBucket')) secrets.bucket = v('v2mAccBucket');
  if (v('v2mAccRegion')) secrets.region = v('v2mAccRegion');
  return {
    id: S.isNew ? undefined : S.cur.id, kind: 'asr', type: $('v2mAccType').value || 'volcengine-seedasr', name: v('v2mAccName'),
    enabled: $('v2mAccEnabled').checked, setDefault: $('v2mAccDefault').checked,
    settings: { resourceId: v('v2mAccResourceId'), maxConcurrentTasks: Number($('v2mAccWorkers').value), timeoutSeconds: Number($('v2mAccTimeout').value) },
    secrets, clearSecrets: S.clearSecrets.slice(),
  };
}
async function save() {
  if (!$('v2mAccName').value.trim()) { msg('名称不能为空', true); $('v2mAccName').focus(); return; }
  try {
    msg('保存中…');
    const r = await post('/api/accounts/save', collect());
    S.cur = r.account; S.isNew = false; S.clearSecrets = [];
    await load(r.account.id);
    msg('已保存：' + r.account.name); toast('账户已保存');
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
async function del() {
  const a = S.cur; if (!a) return;
  let info = '';
  try {
    const t = await api('/api/voice2md/tasks');
    const mine = (t.tasks || []).filter(x => x.accountId === a.id);
    const active = mine.filter(x => ['queued', 'uploading', 'transcoding', 'submitted', 'polling'].includes(x.status)).length;
    info = `该账户有 ${active} 个排队/轮询中任务、${mine.length} 条任务记录；删除后这些任务显示“账户已删除”，缓存记录保留。`;
  } catch (_) { info = ''; }
  const ok = await confirmBox(`确定删除账户“${a.name}”？${info} TOS 对象需在 voice2md 页签 ② 手动清理（同样先校验本地结果）。`);
  if (!ok) return;
  try {
    await post('/api/accounts/delete', { id: a.id, confirmText: a.name });
    S.cur = null; $('v2mApiForm').hidden = true; $('v2mApiEmpty').hidden = false;
    await load(''); msg('已删除账户：' + a.name); toast('账户已删除'); notifyReload();
  } catch (e) { msg('删除失败：' + e.message, true); }
}
async function testConn() {
  if (S.isNew || !S.cur) { msg('请先保存账户再测试', true); return; }
  try {
    msg('正在测试（TOS HeadBucket + 鉴权查询，不付费）…');
    const r = await post('/api/accounts/test', { id: S.cur.id });
    await load(S.cur.id);
    msg((r.result.ok ? '测试通过：' : '测试失败：') + r.result.message, !r.result.ok);
    toast(r.result.ok ? '测试通过' : '测试失败，见状态行');
  } catch (e) { msg('测试失败：' + e.message, true); }
}
async function trial() {
  if (S.isNew || !S.cur) { msg('请先保存账户再试识别', true); return; }
  const file = $('v2mAccTrialFile').value || '中文模糊.mp3';
  const mode = $('v2mAccTrialMode').value;
  const clip = $('v2mAccTrialClip').checked && !$('v2mAccTrialClip').disabled;
  const size = file === '中文模糊.mp3' ? '1.4 MB' : '1.5 MB';
  const last = S.cur.status && S.cur.status.lastTrial && S.cur.status.lastTrial.ok;
  const ok = await confirmBox(`将用“${file}”（${size}${clip ? '，截取前 15 秒' : ''}）以${mode === 'idle' ? '闲时版' : '标准版'}试识别 1 次，会产生火山引擎费用（按火山当前计价，见费用页）。${last ? '上次成功于 ' + fmt(S.cur.status.lastTrial.at) + '，确定再次付费？' : '确定？'}`);
  if (!ok) return;
  try {
    const r = await post('/api/voice2md/trial', { accountId: S.cur.id, file, mode, clip }, 'x-vcsop-voice2md');
    msg('已提交试识别：' + r.trial.file + ' · ' + (mode === 'idle' ? '闲时版（最长 24 小时，可在 voice2md 页“查询结果”）' : '标准版（几分钟内，结果见下方）') + ' request 进行中…');
    toast('已提交付费试识别');
    const key = r.trial.key; const t0 = Date.now();
    const iv = setInterval(async () => {
      try {
        const s = await post('/api/voice2md/trial-status', { key }, 'x-vcsop-voice2md');
        const t = s.trial; if (!t) return;
        if (['done', 'failed', 'timeout', 'cancelled'].includes(t.status)) {
          clearInterval(iv);
          msg(t.status === 'done' ? `试识别成功 · 返回 ${t.utterances} 句 · 说话人 ${t.speakers} 人 · 存疑 ${t.suspicious} · 耗时 ${Math.round((Date.now() - t0) / 1000)} 秒 · request_id ${String(t.requestId).slice(0, 8)}…` : '试识别失败：' + (t.error || t.status), t.status !== 'done');
          toast(t.status === 'done' ? '试识别成功' : '试识别失败');
          await load(S.cur.id);
        }
      } catch (_) { /* 继续 */ }
    }, 4000);
    setTimeout(() => clearInterval(iv), 30 * 60 * 1000);
  } catch (e) { msg('试识别失败：' + e.message, true); }
}
function notifyReload() {
  try { if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'VOICE2MD_RELOAD' }, '*'); } catch (_) { /* 忽略 */ }
}
function toggleSecrets(ids, rowIds, btn) {
  const show = rowIds.every(i => $(i).hidden);
  rowIds.forEach(i => { $(i).hidden = !show; });
  if (!show) ids.forEach(i => { $(i).value = ''; });
  btn.textContent = show ? '收起' : '修改';
}
function bind() {
  const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
  on('v2mApiNewBtn', 'click', newAccount);
  on('v2mAccSaveBtn', 'click', save);
  on('v2mAccDeleteBtn', 'click', del);
  on('v2mAccTestBtn', 'click', testConn);
  on('v2mAccTrialBtn', 'click', trial);
  on('v2mAccApiKeyEdit', 'click', () => toggleSecrets(['v2mAccApiKey'], ['v2mAccApiKeyRow'], $('v2mAccApiKeyEdit')));
  on('v2mAccStorageKeyEdit', 'click', () => toggleSecrets(['v2mAccAk', 'v2mAccSk'], ['v2mAccStorageKeyRow', 'v2mAccStorageKeyRow2'], $('v2mAccStorageKeyEdit')));
  on('v2mAccApiKeyClear', 'click', () => { if (!S.isNew) { S.clearSecrets.push('apiKey'); $('v2mAccApiKeyMask').textContent = '保存后清除'; } });
  on('v2mAccStorageKeyClear', 'click', () => { if (!S.isNew) { S.clearSecrets.push('accessKey', 'secretKey'); $('v2mAccAkMask').textContent = $('v2mAccSkMask').textContent = '保存后清除'; } });
  on('v2mAccName', 'input', () => { if (S.isNew) $('v2mAccShort').textContent = '简称：' + shortOf($('v2mAccName').value); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const o = $('v2mConfirmOverlay'); if (o && o.style.display !== 'none') { o.style.display = 'none'; e.stopImmediatePropagation(); }
  }, true);
}
bind();
document.addEventListener('vcsop-settings-api', e => {
  const id = e && e.detail && e.detail.accountId;
  load(id || '').then(() => { const row = document.querySelector('#v2mApiList .v2m-api-row.is-active'); if (row) row.scrollIntoView({ block: 'nearest' }); });
});
