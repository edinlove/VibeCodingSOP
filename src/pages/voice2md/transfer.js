// 2026-12-26 voice2md 一期：页签 ① 语音转写（方案第 13.3–13.5、17.3 节）。
// 区域一 录音工作目录（课程树 + 已选）、区域二 转写配置（账户/档位/格式/高级）、区域三 任务状态表（1.5s 轮询，仅运行中）。
import { S, ACTIVE, RETRYABLE, STATUS_TEXT, MODE_TEXT, $, esc, el, toast, setStatus, readJson, postJson, fmtSize, fmtTime, fmtClock, usableAccounts, missingOf, accountOf, providerOf, confirmV2m, openSettingsApi, copyText } from './state.js';
import { pickFolder } from './browser.js';
import { createFold } from '../../core/ui/fold.js';

let taskByRel = new Map();
// 2026-12-26 第 5 轮：识别选项（与 voice2md/store.js normalizeAsrOptions / asrKey / asrLabel 对应）
const ASR_DEF = { itn: true, punc: true, ddc: true, ssd: '300' };
export function normAsr(o) {
  const x = Object.assign({}, ASR_DEF, o || {});
  return { itn: x.itn !== false, punc: x.punc !== false, ddc: x.ddc !== false, ssd: String(x.ssd) === '200' ? '200' : '300' };
}
export function asrIsDefault(o) { const n = normAsr(o); return n.itn && n.punc && n.ddc && n.ssd === '300'; }
export function asrLabel(o) { const n = normAsr(o); if (asrIsDefault(n)) return '默认'; const p = []; if (!n.itn) p.push('无 ITN'); if (!n.punc) p.push('无标点'); if (!n.ddc) p.push('无顺滑口语'); if (n.ssd !== '300') p.push('说话人分离 2.0'); return p.join(' · '); }
let firstCfg = true;
let cfgFold = null;
let tasksFold = null;

// ───────── 状态与账户 ─────────
export async function loadStatus() {
  const st = await readJson('/api/voice2md/status');
  S.status = st;
  if (firstCfg) {
    firstCfg = false;
    const c = st.config || {};
    S.cfg.mode = c.defaultMode === 'standard' ? 'standard' : 'idle';
    if (Array.isArray(c.formats) && c.formats.length) S.cfg.formats = c.formats.slice();
    S.cfg.workers = c.workers || 3;
    S.cfg.timeout = c.timeoutSeconds || 1800;
    S.cfg.asrOptions = normAsr(c.asrOptions);
  }
  const ff = st.ffmpeg || {};
  const n = $('v2mFfmpegNote');
  if (n) {
    if (ff.available) { n.textContent = 'ffmpeg：已检测（' + (ff.source === 'setting' ? '设置中的路径' : ff.source === 'account' ? '账户设置' : '系统 PATH') + '）'; n.className = 'v2m-note'; }
    else { n.textContent = 'ffmpeg 不可用：aac / amr / spx 与 m4a 兜底转码会失败，mp3 / wav / ogg 不受影响（在 设置 → 配置 → voice2md 里填写 ffmpeg 路径）'; n.className = 'v2m-note is-warn'; }
    n.title = ff.ffmpeg || '';
  }
  return st;
}
export async function loadAccounts() {
  const a = await readJson('/api/accounts');
  S.accounts = a.accounts || [];
  S.accountDefaults = a.defaults || {};
  const usable = usableAccounts();
  const pick = [S.accountId, (S.status && S.status.config && S.status.config.defaultAccountId), S.accountDefaults.asr].map(String);
  const keep = pick.find(id => id && usable.some(u => u.id === id));
  S.accountId = keep || (usable[0] && usable[0].id) || '';
  if (keep && S.status && S.status.config && S.status.config.defaultAccountId !== keep) {
    // 只记录页面选择；不写配置（默认账户在 大模型API 页维护）
  }
}

// ───────── 扫描 ─────────
export async function scan(dir) {
  const body = { accountId: S.accountId || null, asrOptions: S.cfg.asrOptions };
  if (dir) body.dir = dir;
  const r = await postJson('/api/voice2md/scan', body);
  S.scan = r;
  S.scanDir = r.workDir;
  const valid = new Set();
  (r.groups || []).forEach(g => g.audio.forEach(a => valid.add(a.rel)));
  for (const k of Array.from(S.sel)) if (!valid.has(k)) S.sel.delete(k);
  S.cfg.workers = Math.max(1, Math.min(8, S.cfg.workers || 3));
  renderPath(); renderTree(); renderConfig(); renderFooter();
  return r;
}
function renderPath() {
  const r = S.scan; if (!r) return;
  $('v2mPath').textContent = r.workDir;
  $('v2mPath').title = r.workDir;
  $('v2mPathFlag').hidden = !r.isDefault;
  const msg = $('v2mPathMsg');
  const errs = [];
  if (!r.exists) errs.push('目录不存在');
  if (r.accountId && r.accountId !== S.accountId) errs.push('缓存徽标是另一个识别服务的');
  msg.textContent = errs.join('；');
}

// ───────── 区域一：课程树 ─────────
function audioOf(rel) {
  if (!S.scan) return null;
  for (const g of S.scan.groups) { const a = g.audio.find(x => x.rel === rel); if (a) return { g, a }; }
  return null;
}
function groupSelState(g) {
  const n = g.audio.filter(a => S.sel.has(a.rel)).length;
  return { all: n === g.audio.length && n > 0, some: n > 0 && n < g.audio.length, n };
}
function taskStatusFor(a) {
  const t = taskByRel.get(a.rel);
  if (t && t.mode === S.cfg.mode) return { status: t.status, suspicious: t.suspicious, outputs: t.outputs, source: 'task' };
  const c = a.cache && a.cache[S.cfg.mode];
  if (c) return { status: c.status, suspicious: c.suspicious, outputs: c.outputs || [], finishedAt: c.finishedAt, source: 'cache' };
  return null;
}
function badgeHtml(st, title) {
  if (!st) return '<span class="v2m-badge muted">未识别</span>';
  const s = st.status;
  if (s === 'done') return '<span class="v2m-badge ok" title="' + esc(title) + '">✓ 已完成</span>';
  if (ACTIVE.includes(s)) return '<span class="v2m-badge run" title="' + esc(title) + '">' + esc(STATUS_TEXT[s] || s) + '</span>';
  return '<span class="v2m-badge bad" title="' + esc(title || st.error || '') + '">' + esc(STATUS_TEXT[s] || s) + '</span>';
}
export function renderTree() {
  const box = $('v2mTree');
  if (!box) return;
  const r = S.scan;
  if (!r) { box.innerHTML = '<div class="v2m-empty">加载中…</div>'; return; }
  if (!r.exists) { box.innerHTML = '<div class="v2m-empty">目录不存在：' + esc(r.workDir) + '<br>可点“打开”选择其他文件夹，或“设为默认”前先创建目录</div>'; return; }
  if (!r.groups.length) { box.innerHTML = '<div class="v2m-empty">这个文件夹里没有课程子文件夹或音频文件（支持 mp3 / wav / ogg / m4a / aac / amr / spx）</div>'; return; }
  const h = [];
  r.groups.forEach(g => {
    const key = g.rel;
    const collapsed = S.collapsed.has(key);
    const ss = groupSelState(g);
    const doneN = g.audio.filter(a => { const s = taskStatusFor(a); return s && s.status === 'done'; }).length;
    let ctx = '<span class="v2m-ctx missing">无 course-context.json</span>';
    if (g.context && g.context.exists) {
      const warn = (g.context.warnings || []).length ? '（' + g.context.warnings.length + ' 个提示）' : '';
      ctx = '<span class="v2m-ctx" data-ctx="' + esc(g.abs) + '" title="只读预览（热词与摘要会作为识别上下文）">上下文 ✓ 摘要 ' + (g.context.summaryChars || 0) + ' 字 · 热词 ' + (g.context.hotwords || 0) + warn + '</span>';
    } else if (g.context && g.context.hasTxt) {
      ctx = '<span class="v2m-ctx" data-ctx="' + esc(g.abs) + '|context.txt" title="只读预览">上下文：context.txt</span>';
    }
    h.push('<div class="v2m-group">');
    h.push('<div class="v2m-group-head' + (g.isCourse ? ' is-course' : '') + '" data-group="' + esc(key) + '">' +
      '<span class="v2m-caret">' + (collapsed ? '▸' : '▾') + '</span>' +
      (g.audio.length ? '<input type="checkbox" data-gsel="' + esc(key) + '"' + (ss.all ? ' checked' : '') + ' title="勾选整个' + (g.isCourse ? '课程' : '组') + '">' : '') +
      '<span class="v2m-audio-name" title="' + esc(g.name) + '">' + esc(g.isCourse ? g.name : '单文件（工作目录根下的音频）') + '</span>' +
      '<span class="v2m-group-meta">' + g.count + ' 段 · ' + esc(g.bytesText) + '</span>' + ctx +
      (doneN ? '<span class="v2m-progress">' + MODE_TEXT[S.cfg.mode] + ' 已生成 ' + doneN + '/' + g.audio.length + '</span>' : '') +
      '</div>');
    if (!collapsed) {
      g.audio.forEach(a => {
        const st = taskStatusFor(a);
        const title = [];
        if (st) { title.push((st.source === 'cache' ? '上次完成 ' : '') + fmtTime(st.finishedAt)); if (st.error) title.push(st.error); }
        const outs = (st && st.outputs || []).filter(o => o && o.abs);
        h.push('<div class="v2m-audio">' +
          '<input type="checkbox" data-sel="' + esc(a.rel) + '"' + (S.sel.has(a.rel) ? ' checked' : '') + '>' +
          '<span class="v2m-audio-name" title="' + esc(a.abs) + '">' + esc(a.name) + '</span>' +
          '<span class="v2m-audio-size">' + esc(a.sizeText) + '</span>' +
          '<span class="v2m-audio-dur">' + esc(a.durationText || '—') + '</span>' +
          badgeHtml(st, title.join(' · ')) +
          (st && st.suspicious ? '<span class="v2m-badge warn" title="definite=false 的存疑句">存疑 ' + st.suspicious + '</span>' : '') +
          outs.slice(0, 4).map(o => '<span class="v2m-link" data-prev="' + esc(o.abs) + '" title="' + esc(o.abs) + '">' + esc(o.name) + '</span>').join('') +
          '</div>');
      });
    }
    h.push('</div>');
  });
  box.innerHTML = h.join('');
  // 三态复选框
  box.querySelectorAll('input[data-gsel]').forEach(cb => {
    const g = r.groups.find(x => x.rel === cb.getAttribute('data-gsel'));
    if (g) { const ss = groupSelState(g); cb.indeterminate = ss.some; cb.checked = ss.all; }
  });
  renderSelected();
}
export function renderSelected() {
  const box = $('v2mSelected');
  const r = S.scan;
  const groups = (r ? r.groups : []).map(g => ({ g, items: g.audio.filter(a => S.sel.has(a.rel)) })).filter(x => x.items.length);
  const total = groups.reduce((a, x) => a + x.items.length, 0);
  $('v2mSelHead').textContent = '已选文件/文件夹（' + total + '）';
  if (!total) { box.innerHTML = '<div class="opt-placeholder">未选择</div>'; $('v2mSelFoot').textContent = ''; return; }
  const h = [];
  groups.forEach(({ g, items }) => {
    const bytes = items.reduce((a, x) => a + x.size, 0);
    const ctx = g.context && (g.context.exists || g.context.hasTxt) ? ' · 上下文✓' : '';
    h.push('<div class="v2m-sel-group"><div class="v2m-sel-head"><span>' + esc(g.isCourse ? g.name : '单文件') + '</span><span class="v2m-muted">' + items.length + ' 段 · ' + fmtSize(bytes) + ctx + '</span><span class="v2m-link" data-rmgroup="' + esc(g.rel) + '">整组移除</span></div>');
    items.forEach(a => {
      const st = taskStatusFor(a);
      h.push('<div class="v2m-sel-item"><span>' + esc(a.name) + '</span><span class="v2m-muted">' + esc(a.sizeText) + '</span>' + badgeHtml(st, '') + '<span class="v2m-link" data-rm="' + esc(a.rel) + '">移除</span></div>');
    });
    h.push('</div>');
  });
  box.innerHTML = h.join('');
  const cached = selectedStats().cached;
  $('v2mSelFoot').textContent = '本次将提交 ' + total + ' 个任务' + (cached && !S.cfg.force ? '（缓存命中 ' + cached + ' 个将跳过）' : '');
}
function selectedStats() {
  let n = 0, bytes = 0, cached = 0;
  const courses = new Set();
  if (S.scan) S.scan.groups.forEach(g => g.audio.forEach(a => {
    if (!S.sel.has(a.rel)) return;
    n++; bytes += a.size; courses.add(g.rel);
    const st = taskStatusFor(a);
    if (st && st.status === 'done') cached++;
  }));
  return { n, bytes, cached, courses: courses.size };
}

// ───────── 区域二：转写配置 ─────────
export function renderConfig() {
  const sel = $('v2mAccount');
  const usable = usableAccounts();
  const asrs = S.accounts.filter(a => a.kind === 'asr');
  sel.innerHTML = '';
  asrs.forEach(a => {
    const miss = missingOf(a);
    const o = document.createElement('option');
    o.value = a.id;
    o.textContent = a.name + (a.isDefault ? '（默认）' : '') + (missingOf(a).length ? ' — 缺 ' + miss.join(' / ') : a.enabled ? '' : ' — 已停用');
    if (miss.length || !a.enabled) o.disabled = true;
    if (a.id === S.accountId) o.selected = true;
    sel.appendChild(o);
  });
  if (!asrs.length) { const o = document.createElement('option'); o.value = ''; o.textContent = '（尚未配置语音识别账户）'; sel.appendChild(o); }
  // 2026-12-26 三期（第 3 项）：根因是 CSS .v2m-guide{display:flex} 覆盖了 [hidden]（已在 voice2md.css 统一 [hidden]{display:none!important}）；
  // 文案也改为按实际原因：凭据缺项逐项列出，或“已停用”
  $('v2mGuide').hidden = usable.length > 0;
  $('v2mGuideText').textContent = usable.length ? '' : asrs.length
    ? '没有可用的语音识别账户：' + asrs.map(a => { const miss = missingOf(a); return a.name + '（' + (miss.length ? '缺 ' + miss.join('、') : a.enabled ? '已启用' : '已停用') + '）'; }).join('；') + '。在 设置 → 大模型API 补全凭据或点“启用”。'
    : '尚未配置语音识别服务（火山引擎 SeedASR，需要 API Key 与 TOS 密钥）';
  const acc = accountOf(S.accountId);
  const note = $('v2mAccountNote');
  if (acc) {
    const t = acc.status || {};
    note.innerHTML = t.lastTest ? (t.lastTestOk ? '<span style="color:#2e7d32">上次测试通过</span> ' + esc(fmtTime(t.lastTest)) : '<span class="is-err" style="color:#c62828">上次测试失败</span> ' + esc(fmtTime(t.lastTest))) + ' · ' + esc(t.lastTestMessage || '') : '<span style="color:#b26a00">未测试</span>（在 大模型API 页“测试连接”）';
  } else note.textContent = '';
  // 档位卡片
  const p = acc ? providerOf(acc.type) : null;
  const modes = (p && p.capabilities && p.capabilities.modes) || [
    { id: 'standard', name: '标准版', note: '3 小时内返回；服务端后台轮询（关页面不中断）' },
    { id: 'idle', name: '闲时版', redNote: '说话人分离实测不准确，只适合只要文字、不需要区分说话人的场合' }
  ];
  if (!modes.some(m => m.id === S.cfg.mode)) S.cfg.mode = (S.status && S.status.config && S.status.config.defaultMode === 'standard' && modes.some(m => m.id === 'standard')) ? 'standard' : modes[0].id;
  $('v2mModes').innerHTML = modes.map(m => '<div class="v2m-mode-card' + (m.id === S.cfg.mode ? ' is-on' : '') + '" data-mode="' + esc(m.id) + '">' +
    '<b>' + esc(m.name || MODE_TEXT[m.id] || m.id) + '</b>' + (m.id === (S.status && S.status.config && S.status.config.defaultMode) ? ' <span class="v2m-muted">（设置中的默认）</span>' : '') + '<br>' +
    '<span class="gray">' + esc(m.note || (m.maxWaitHours ? '最长 ' + m.maxWaitHours + ' 小时' : '')) + '</span>' +
    (m.redNote ? '<br><span class="red">' + esc(m.redNote) + '</span>' : '') + '</div>').join('');
  // 格式
  const fmts = (p && p.capabilities && p.capabilities.formats) || ['md', 'txt', 'srt', 'lrc', 'json'];
  $('v2mSectionCfg').querySelectorAll('.v2m-fmt input[type=checkbox]').forEach(cb => {
    cb.checked = S.cfg.formats.includes(cb.value);
    cb.disabled = !fmts.includes(cb.value);
    if (cb.disabled) cb.checked = false;
  });
  if (!S.cfg.formats.some(f => fmts.includes(f))) { S.cfg.formats = ['md']; const cb = $('v2mSectionCfg').querySelector('.v2m-fmt input[value=md]'); if (cb) cb.checked = true; }
  $('v2mForce').checked = !!S.cfg.force;
  const ws = $('v2mWorkers');
  if (!ws.options.length) for (let i = 1; i <= 8; i++) { const o = document.createElement('option'); o.value = String(i); o.textContent = String(i); ws.appendChild(o); }
  ws.value = String(S.cfg.workers || 3);
  $('v2mTimeout').value = String(S.cfg.timeout || 1800);
  // 2026-12-26 第 5 轮：识别选项（DDC / 说话人分离版本）；非默认时提示不命中已有缓存
  $('v2mOptDdc').checked = !!S.cfg.asrOptions.ddc;
  $('v2mOptSsd').value = S.cfg.asrOptions.ssd;
  const asrNd = !asrIsDefault(S.cfg.asrOptions);
  $('v2mOptNote').textContent = asrNd ? '非默认：与已有结果分开缓存，会重新识别（照常计费）' : '';
  $('v2mOptNote').className = asrNd ? 'v2m-note is-warn' : 'v2m-note';
  // 摘要
  const accName = acc ? acc.name : '未配置';
  $('v2mCfgSummary').textContent = '识别服务：' + accName + ' · ' + MODE_TEXT[S.cfg.mode] + ' · 输出：' + S.cfg.formats.join('/') + ' · 并发 ' + (S.cfg.workers || 3) + (S.cfg.force ? ' · 强制重新识别' : ' · 缓存：命中跳过') + (asrNd ? ' · 识别选项：' + asrLabel(S.cfg.asrOptions) : '');
  $('v2mCfgBody').hidden = !S.cfgOpen;
}
// 2026-12-26 三期（第 5 项）：转写配置折叠按钮改为图标按钮（opt-section-toggle），展开配置时折叠工作目录（同 DeckScript）
export function setCfgOpen(open, fromFold) {
  S.cfgOpen = !!open;
  S.dirCollapsed = S.cfgOpen;
  $('v2mSectionDir').querySelector('.opt-tree-split').hidden = S.dirCollapsed;
  $('v2mSectionDir').querySelector('.v2m-path-row').hidden = S.dirCollapsed;
  if (!fromFold && cfgFold) cfgFold.apply(S.cfgOpen, true);
  renderConfig();
}

// ───────── 底部状态行 ─────────
export function renderFooter() {
  const usable = usableAccounts();
  const s = selectedStats();
  const btn = $('v2mStart');
  const chk = $('v2mCheckBtn');
  const idle = S.cfg.mode === 'idle';
  btn.textContent = idle ? '提交任务' : '开始转写';
  btn.disabled = S.busy || !usable.length || !s.n;
  chk.hidden = !idle;
  if (!S.status) { setStatus('加载中…'); return; }
  if (!usable.length) { setStatus('尚未配置可用的语音识别服务：设置 → 大模型API（需 API Key 与 TOS 密钥）', true); return; }
  if (!s.n) { setStatus('请在上方勾选要转写的音频（勾课程 = 勾其全部音频）'); return; }
  const acc = accountOf(S.accountId);
  setStatus('将转写 ' + s.n + ' 段（' + s.courses + ' 个课程）· ' + (acc ? acc.name + ' · ' : '') + MODE_TEXT[S.cfg.mode] + ' · ' + fmtSize(s.bytes) + '；' +
    (!S.cfg.force && s.cached ? s.cached + ' 段缓存命中将跳过' : '全部付费识别') + (!asrIsDefault(S.cfg.asrOptions) ? ' · 识别选项：' + asrLabel(S.cfg.asrOptions) : '') + (S.busy ? ' · 提交中…' : ''));
}

// ───────── 任务表 ─────────
export async function loadTasks() {
  const r = await readJson('/api/voice2md/tasks');
  S.tasks = r;
  taskByRel = new Map();
  (r.tasks || []).filter(t => !t.trial).forEach(t => taskByRel.set(t.file, t));
  renderTasks();
  return r;
}
// 2026-12-26 三期（第 8 项 Q4 A）：9 列，去掉“操作”列（预览/打开文件夹在 ② 转写记录，结果 JSON/MD 在那里预览）；
// 操作（取消/停止跟踪/查询结果/重试）并入“状态”列下方的小链接；新增提交时间、完成时间、用时、输出格式、结果列。
export function renderTasks() {
  const box = $('v2mTasks');
  const r = S.tasks;
  if (!r) { box.innerHTML = '<div class="v2m-empty">加载中…</div>'; return; }
  const list = (r.tasks || []).filter(t => !t.trial);
  const running = list.filter(t => ACTIVE.includes(t.status)).length;
  const done = list.filter(t => t.status === 'done').length;
  const failed = list.filter(t => RETRYABLE.includes(t.status)).length;
  const tab = $('v2mTabTrans');
  tab.textContent = '① 语音转写' + (running ? '（运行 ' + running + '）' : '');
  $('v2mTasksNote').textContent = list.length ? '共 ' + list.length + ' 个 · 完成 ' + done + ' · 失败/中断 ' + failed + ' · 运行 ' + running + '（最近更新在前；最多 500 个）' : '';
  if (!list.length) { box.innerHTML = '<div class="v2m-empty">暂无任务：勾选音频后点下方“' + (S.cfg.mode === 'idle' ? '提交任务' : '开始转写') + '”</div>'; return; }
  const h = ['<table class="v2m-table v2m-task-table"><thead><tr><th>课程 / 音频</th><th>状态</th><th>提交时间</th><th>完成时间</th><th>用时</th><th>服务 · 档位</th><th>输出格式</th><th>结果</th><th>说明</th></tr></thead><tbody>'];
  list.forEach(t => {
    const s = t.status;
    const cls = s === 'done' ? 'ok' : ACTIVE.includes(s) ? 'run' : 'bad';
    let dur = '—';
    let durTitle = '';
    if (s === 'uploading') { const pct = Math.round((Number(t.progress) || 0) * 100); dur = '<div class="v2m-bar" title="上传 ' + pct + '%"><i style="width:' + pct + '%"></i></div>'; }
    else if (s === 'submitted') dur = t.requestId ? 'request_id ' + esc(String(t.requestId).slice(0, 8)) + '…' : '等待提交';
    else if (s === 'polling') dur = '第 ' + (t.pollCount || 0) + ' 次 · 已等 ' + fmtClock(Date.now() - new Date(t.startedAt).getTime());
    else if (s === 'queued') dur = '等待上传';
    else if (s === 'transcoding') dur = '转码中';
    else if (t.finishedAt && t.startedAt) dur = '用时 ' + fmtClock(new Date(t.finishedAt) - new Date(t.startedAt));
    if (typeof dur === 'string') durTitle = dur;
    const ops = [];
    if (ACTIVE.includes(s)) ops.push('<span class="v2m-link" data-op="cancel" data-key="' + esc(t.key) + '">' + (t.requestId ? '停止跟踪' : '取消') + '</span>');
    if (s === 'submitted' && t.mode === 'idle') ops.push('<span class="v2m-link" data-op="check" data-key="' + esc(t.key) + '">查询结果</span>');
    if (RETRYABLE.includes(s) && !t.trial) ops.push('<span class="v2m-link" data-op="retry" data-key="' + esc(t.key) + '">重试</span>');
    const fmts = Array.isArray(t.formats) && t.formats.length ? t.formats.join(' ') : '—';
    const cnt = (t.outputs || []).length;
    let res = '—';
    if (s === 'done') res = (t.utterances || 0) + ' 句 · ' + (t.speakers || 0) + ' 人' + (t.suspicious ? ' <span class="v2m-badge warn" title="definite=false 的存疑句">存疑 ' + t.suspicious + '</span>' : '');
    else if (t.error) res = '<span class="v2m-err" title="' + esc(t.error) + '">' + esc(t.error) + '</span>';
    let msg = '';
    if (t.advice) msg = '<span title="' + esc(t.advice) + '">' + esc(t.advice) + '</span>';
    if (t.deleted) msg += '<span class="v2m-muted">账户已删除</span>';
    if (!msg) msg = '—';
    h.push('<tr title="' + esc(t.file) + '">' +
      '<td class="v2m-ell" title="' + esc(t.file) + '">' + esc(t.folder) + ' / ' + esc(t.audio) + '</td>' +
      '<td><span class="v2m-badge ' + cls + '">' + esc(STATUS_TEXT[s] || s) + '</span>' + (ops.length ? '<div class="v2m-task-ops">' + ops.join(' ') + '</div>' : '') + '</td>' +
      '<td class="v2m-ell" title="' + esc(t.createdAt ? fmtTime(t.createdAt) : '') + '">' + esc(t.createdAt ? fmtTime(t.createdAt) : '—') + '</td>' +
      '<td class="v2m-ell" title="' + esc(t.finishedAt ? fmtTime(t.finishedAt) : '') + '">' + esc(t.finishedAt ? fmtTime(t.finishedAt) : '—') + '</td>' +
      '<td class="v2m-ell" title="' + esc(durTitle) + '">' + dur + '</td>' +
      '<td class="v2m-ell" title="' + esc(t.accountName + ' · ' + (MODE_TEXT[t.mode] || t.mode) + (t.asrDefault === false ? ' · ' + (t.asrLabel || '') : '')) + '">' + esc(t.accountName) + '<br><span class="v2m-muted">' + esc(MODE_TEXT[t.mode] || t.mode) + (t.asrDefault === false ? ' · ' + esc(t.asrLabel || '') : '') + '</span></td>' +
      '<td class="v2m-ell" title="' + esc(fmts + (cnt ? ' · 输出 ' + cnt + ' 个文件' : '')) + '">' + esc(fmts) + (cnt ? '<br><span class="v2m-muted">' + cnt + ' 个文件</span>' : '') + '</td>' +
      '<td class="v2m-ell">' + res + '</td>' +
      '<td class="v2m-ell">' + msg + '</td></tr>');
  });
  h.push('</tbody></table>');
  box.innerHTML = h.join('');
}

export function startTasksPolling() {
  if (S.taskTimer) return;
  S.taskTimer = setTimeout(tickTasks, 1500);
}
export function stopTasksPolling() {
  if (S.taskTimer) { clearTimeout(S.taskTimer); S.taskTimer = null; }
}
async function tickTasks() {
  S.taskTimer = null;
  try {
    if (!document.hidden) {
      const r = await loadTasks();
      const running = (r.tasks || []).filter(t => !t.trial && ACTIVE.includes(t.status)).length;
      if (S.prevRunning > 0 && running === 0) onAllSettled(r);
      S.prevRunning = running;
      if (running > 0) { S.taskTimer = setTimeout(tickTasks, 1500); return; }
      return;
    }
  } catch (_) { /* 网络抖动：继续轮询 */ }
  S.taskTimer = setTimeout(tickTasks, 3000);
}
async function onAllSettled(r) {
  const list = (r.tasks || []).filter(t => !t.trial);
  const ok = list.filter(t => t.status === 'done').length;
  const bad = list.filter(t => !ACTIVE.includes(t.status) && t.status !== 'done').length;
  toast('转写结束：成功 ' + ok + '、失败/中断 ' + bad + '（结果已写回音频所在文件夹；详见“转写记录”）', 5000);
  try { await scan(); } catch (_) { /* 忽略 */ }
  document.dispatchEvent(new CustomEvent('v2m-tasks-settled', { detail: r }));
}
async function refreshAfterTasks() {
  const r = await loadTasks();
  renderTree();
  renderSelected();
  const running = (r.tasks || []).filter(t => !t.trial && ACTIVE.includes(t.status)).length;
  S.prevRunning = running;
  if (running > 0) startTasksPolling(); else stopTasksPolling();
  return r;
}

// ───────── 动作 ─────────
export async function submit() {
  const acc = accountOf(S.accountId);
  if (!acc) { toast('请先在 设置 → 大模型API 配置语音识别服务'); openSettingsApi(''); return; }
  const items = [];
  if (S.scan) S.scan.groups.forEach(g => g.audio.forEach(a => { if (S.sel.has(a.rel)) items.push({ folder: g.isCourse ? g.rel : '.', audio: a.name }); }));
  if (!items.length) { toast('请先勾选音频'); return; }
  if (!S.cfg.formats.length) { toast('至少选择一种输出格式'); return; }
  const st = selectedStats();
  const idle = S.cfg.mode === 'idle';
  const paid = S.cfg.force ? st.n : st.n - st.cached;
  let msg = '识别服务：' + acc.name + ' · ' + MODE_TEXT[S.cfg.mode] + '\n';
  if (idle) msg += '将提交 ' + paid + ' 个闲时版任务（成本最低，最长 24 小时返回，说话人分离不准确）。提交后可以关闭页面和电脑，之后回来点“查询结果”。';
  else msg += '将提交 ' + st.n + ' 段音频（' + st.courses + ' 个课程，共 ' + fmtSize(st.bytes) + '），其中 ' + (!S.cfg.force ? st.cached : 0) + ' 段缓存命中将跳过；共 ' + paid + ' 个付费任务。服务端后台运行，关闭页面不会中断。';
  if (S.cfg.force && st.cached) msg += '\n其中 ' + st.cached + ' 段已有结果，勾选了“强制重新识别”，会重新付费。';
  if (!asrIsDefault(S.cfg.asrOptions)) msg += '\n识别选项（非默认）：' + asrLabel(S.cfg.asrOptions) + '（与默认参数的结果分开缓存）。';
  msg += '\n输出格式：' + S.cfg.formats.join(' / ') + '（写回音频所在文件夹；多格式同一次识别只付一次费）。\n确定' + (idle ? '提交' : '开始') + '？';
  if (!(await confirmV2m(msg, idle ? '提交' : '开始转写'))) return;
  S.busy = true; renderFooter();
  try {
    const r = await postJson('/api/voice2md/submit', { accountId: acc.id, items, mode: S.cfg.mode, formats: S.cfg.formats, force: !!S.cfg.force, workers: S.cfg.workers, asrOptions: S.cfg.asrOptions });
    let t = '已受理 ' + r.accepted + ' 个任务' + (r.cached ? '，缓存命中 ' + r.cached + ' 个已跳过' : '');
    if ((r.errors || []).length) { t += '，' + r.errors.length + ' 个路径错误（' + r.errors[0].error + '）'; toast(t, 6000); }
    else toast(t);
    S.cfg.force = false;
    await refreshAfterTasks();
    renderFooter();
  } catch (e) {
    toast('提交失败：' + (e.message || e));
  } finally {
    S.busy = false; renderFooter();
  }
}
export async function checkResults(keys) {
  const btn = $('v2mCheckBtn');
  btn.disabled = true;
  try {
    const r = await postJson('/api/voice2md/check', keys && keys.length ? { keys } : {});
    toast(r.checked ? ('查询完成：检查 ' + r.checked + '，完成 ' + r.done + '，处理中 ' + r.running + '，失败 ' + r.failed) : '没有已提交、等待查询的任务');
    const tr = await refreshAfterTasks();
    if (r.done) { try { await scan(); } catch (_) { /* 忽略 */ } }
    if (r.done || r.failed) document.dispatchEvent(new CustomEvent('v2m-tasks-settled', { detail: tr }));
  } catch (e) {
    toast('查询失败：' + (e.message || e));
  } finally { btn.disabled = false; }
}
async function cancelTask(t) {
  if (!t) return;
  const msg = t.requestId
    ? '停止跟踪“' + t.audio + '”？已提交到火山引擎的任务不会被撤回，也不会退款。'
    : '取消排队中的任务“' + t.audio + '”？（尚未提交，不产生费用）';
  if (!(await confirmV2m(msg, t.requestId ? '停止跟踪' : '取消任务'))) return;
  try {
    const r = await postJson('/api/voice2md/cancel', { keys: [t.key] });
    toast(r.cancelled.length ? '已取消 1 个任务' : '任务已是终态');
    await refreshAfterTasks();
    try { await scan(); } catch (_) { /* 忽略 */ }
  } catch (e) { toast('取消失败：' + (e.message || e)); }
}
async function retryTask(t) {
  if (!t) return;
  if (!(await confirmV2m('重新提交“' + t.audio + '”（' + (MODE_TEXT[t.mode] || t.mode) + '）？会重新付费。', '重新提交'))) return;
  try {
    const r = await postJson('/api/voice2md/retry', { keys: [t.key], workers: S.cfg.workers });
    toast(r.accepted ? '已重新提交 ' + r.accepted + ' 个任务' : (r.message || '没有可重试的任务'));
    await refreshAfterTasks();
  } catch (e) { toast('重试失败：' + (e.message || e)); }
}
export async function reveal(path) {
  try {
    const r = await postJson('/api/voice2md/reveal', { path, any: true });
    toast(r.remote ? '已在运行服务的电脑上打开：' + r.path : '已打开：' + r.path, 4000);
  } catch (e) { toast('打开失败：' + (e.message || e)); }
}

// ───────── 事件 ─────────
export function initTransfer(dialogs) {
  $('v2mOpenDir').addEventListener('click', async () => {
    const btn = $('v2mOpenDir'); btn.disabled = true;
    try {
      const p = await pickFolder({ title: '选择录音工作目录', start: S.scanDir, onStatus: (m, err) => setStatus(m, err) });
      if (p) await scan(p);
      else renderFooter();
    } catch (e) { setStatus('扫描失败：' + (e.message || e), true); }
    finally { btn.disabled = false; }
  });
  $('v2mRefreshTree').addEventListener('click', () => refreshTree());
  $('v2mSetDefault').addEventListener('click', async () => {
    if (!S.scanDir) return;
    try {
      await postJson('/api/voice2md/config', { workDir: S.scanDir });
      toast('已设为默认录音工作目录（设置 → 配置 → voice2md，三端共用）');
      await loadStatus();
      renderPath();
    } catch (e) { toast('保存失败：' + (e.message || e)); }
  });
  // 2026-12-26 三期（第 5 项）：转写配置 / 任务状态表（本次运行）标题行折叠/展开，图标与样式复用 Prompt 页
  cfgFold = createFold({ section: $('v2mSectionCfg'), header: $('v2mCfgHeader'), toggle: $('v2mCfgToggle'), body: $('v2mCfgBody'), name: '转写配置', expanded: !!S.cfgOpen, onChange: open => setCfgOpen(open, true) });
  setCfgOpen(!!S.cfgOpen, true);
  tasksFold = createFold({ section: $('v2mSectionTasks'), header: $('v2mTasksHeader'), toggle: $('v2mTasksToggle'), body: $('v2mTasks'), name: '任务状态表（本次运行）', expanded: true });
  $('v2mGuideBtn').addEventListener('click', () => openSettingsApi(''));
  $('v2mManageBtn').addEventListener('click', () => openSettingsApi(S.accountId));
  $('v2mTosNote').addEventListener('click', () => document.dispatchEvent(new CustomEvent('v2m-goto-tab', { detail: 'tos' })));
  $('v2mAccount').addEventListener('change', async function () {
    S.accountId = this.value || '';
    renderConfig(); renderFooter();
    await rescanForAccount();
  });
  $('v2mModes').addEventListener('click', e => {
    const c = e.target.closest('.v2m-mode-card'); if (!c) return;
    S.cfg.mode = c.getAttribute('data-mode');
    renderConfig(); renderFooter(); renderTree();
  });
  $('v2mSectionCfg').addEventListener('change', e => {
    const t = e.target;
    if (t.closest('.v2m-fmt') && t.type === 'checkbox') {
      const all = Array.from($('v2mSectionCfg').querySelectorAll('.v2m-fmt input:not(:disabled)')).filter(x => x.checked).map(x => x.value);
      if (!all.length) { t.checked = true; toast('至少选择一种输出格式'); return; }
      S.cfg.formats = all;
    }
    if (t.id === 'v2mForce') S.cfg.force = t.checked;
    if (t.id === 'v2mWorkers') S.cfg.workers = parseInt(t.value, 10) || 3;
    if (t.id === 'v2mTimeout') { const v = Math.max(60, Math.min(10800, parseInt(t.value, 10) || 1800)); S.cfg.timeout = v; t.value = String(v); }
    if (t.id === 'v2mOptDdc' || t.id === 'v2mOptSsd') {
      S.cfg.asrOptions = normAsr(Object.assign({}, S.cfg.asrOptions, t.id === 'v2mOptDdc' ? { ddc: t.checked } : { ssd: t.value }));
      persistAsrOptions();
      renderConfig(); renderFooter();
      rescanForAccount();
      return;
    }
    renderConfig(); renderFooter(); renderTree();
  });
  // 树：勾选/展开/上下文/输出预览
  const tree = $('v2mTree');
  tree.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('input[data-sel]')) {
      const rel = t.getAttribute('data-sel');
      if (t.checked) S.sel.add(rel); else S.sel.delete(rel);
      renderTree(); renderFooter();
    } else if (t.matches('input[data-gsel]')) {
      const g = S.scan.groups.find(x => x.rel === t.getAttribute('data-gsel'));
      if (!g) return;
      g.audio.forEach(a => { if (t.checked) S.sel.add(a.rel); else S.sel.delete(a.rel); });
      renderTree(); renderFooter();
    }
  });
  tree.addEventListener('click', e => {
    const ctx = e.target.closest('[data-ctx]');
    if (ctx) { dialogs.openContext(ctx.getAttribute('data-ctx')); return; }
    const prev = e.target.closest('[data-prev]');
    if (prev) { dialogs.openFile(prev.getAttribute('data-prev')); return; }
    const head = e.target.closest('.v2m-group-head');
    if (head && !e.target.matches('input')) {
      const k = head.getAttribute('data-group');
      if (S.collapsed.has(k)) S.collapsed.delete(k); else S.collapsed.add(k);
      renderTree();
    }
  });
  $('v2mSelected').addEventListener('click', e => {
    const g = e.target.closest('[data-rmgroup]');
    if (g && S.scan) {
      const gr = S.scan.groups.find(x => x.rel === g.getAttribute('data-rmgroup'));
      if (gr) gr.audio.forEach(a => S.sel.delete(a.rel));
      renderTree(); renderFooter(); return;
    }
    const r = e.target.closest('[data-rm]');
    if (r) { S.sel.delete(r.getAttribute('data-rm')); renderTree(); renderFooter(); }
  });
  // 任务表
  $('v2mTasks').addEventListener('click', e => {
    const prev = e.target.closest('[data-prev]');
    if (prev) { dialogs.openFile(prev.getAttribute('data-prev')); return; }
    const op = e.target.closest('[data-op]');
    if (!op || !S.tasks) return;
    const t = (S.tasks.tasks || []).find(x => x.key === op.getAttribute('data-key'));
    if (!t) return;
    const a = op.getAttribute('data-op');
    if (a === 'cancel') cancelTask(t);
    else if (a === 'retry') retryTask(t);
    else if (a === 'check') checkResults([t.key]);
    else if (a === 'reveal') reveal(((t.outputs || [])[0] && t.outputs[0].abs) || joinPath(S.scanDir, t.file));
  });
  $('v2mStart').addEventListener('click', submit);
  $('v2mCheckBtn').addEventListener('click', () => checkResults());
}
export function joinPath(dir, rel) {
  const d = String(dir || '').replace(/[\\/]+$/, '');
  const r = String(rel || '').replace(/^[\\/]+/, '');
  return d + (d.includes('\\') ? '\\' : '/') + r.replace(/\//g, d.includes('\\') ? '\\' : '/');
}
export async function refreshTree() {
  try { await scan(S.scanDir || undefined); toast('已重新扫描：' + (S.scan ? S.scan.groups.reduce((a, g) => a + g.count, 0) : 0) + ' 段音频'); }
  catch (e) { setStatus('扫描失败：' + (e.message || e), true); toast('扫描失败：' + (e.message || e)); }
}
async function persistAsrOptions() {
  try {
    await postJson('/api/voice2md/config', { asrOptions: S.cfg.asrOptions });
    toast(asrIsDefault(S.cfg.asrOptions) ? '识别选项已恢复默认（三端共用）' : '识别选项已保存：' + asrLabel(S.cfg.asrOptions) + '（三端共用；与默认参数分开缓存）', 4000);
  } catch (e) { toast('保存识别选项失败：' + (e.message || e)); }
}
async function rescanForAccount() {
  if (!S.scanDir) return;
  try { await scan(S.scanDir); } catch (e) { toast('扫描失败：' + (e.message || e)); }
}
