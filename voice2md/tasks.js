// voice2md 任务调度器：扫描工作目录、提交（付费）、标准版后台轮询、闲时版手动查询、
// 缓存（按服务+档位+音频+上下文）、输出命名与备份、存疑清单、运行报告、TOS 对象记录与删除校验。
// 任务在服务端运行，关页面不中断；服务重启后 submitted/polling 自动继续，queued/uploading/transcoding 标“中断”。
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const audio = require('./audio');
const format = require('./format');
const store = require('./store');
const accounts = require('./accounts');
const providers = require('./providers');
const tos = require('./tos');

const ACTIVE = new Set(['queued', 'uploading', 'transcoding', 'submitted', 'polling']);
const RESUME = new Set(['submitted', 'polling']);
const TRIAL_LOCK = new Map();

function isInside(child, parent) {
  const a = path.resolve(child), b = path.resolve(parent);
  return a === b || a.startsWith(b + path.sep);
}
function sizeText(n) { if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB'; if (n >= 1024) return (n / 1024).toFixed(0) + ' KB'; return n + ' B'; }
function errText(e) { return String((e && e.message) || e || ''); }

class Scheduler {
  constructor(opts) {
    this.opts = opts || {};
    this.log = this.opts.log || console;
    this.states = new Map();
  }
  _log(level, msg) { const f = this.log && this.log[level]; if (f) f.call(this.log, '[voice2md] ' + msg); }
  _wd(workDir) { return path.resolve(workDir || this.opts.getWorkDir()); }
  _state(workDir) {
    const wd = this._wd(workDir);
    let s = this.states.get(wd);
    if (s) return s;
    s = { wd, data: store.loadTasks(wd), running: new Map(), queue: [], loops: new Map(), batches: new Map(), saving: null, dirty: false, hashCache: new Map() };
    this.states.set(wd, s);
    this._recover(s);
    return s;
  }
  _persist(s) {
    store.saveTasks(s.wd, s.data);
  }
  _recover(s) {
    let changed = 0;
    for (const t of Object.values(s.data.tasks)) {
      if (t.status === 'queued' || t.status === 'uploading' || t.status === 'transcoding') {
        t.status = 'interrupted'; t.error = '中断（服务重启），需重新提交'; t.updatedAt = new Date().toISOString(); changed++;
      }
    }
    if (changed) this._persist(s);
    for (const [k, t] of Object.entries(s.data.tasks)) {
      if (RESUME.has(t.status) && t.requestId) this._startPolling(s, k, t);
    }
    // 2026-12-27 第 5 批 V-3：重启前提交的批次，重启后由 _queryOnce/_fail/_settled 继续收尾并补写报告
    for (const id of Object.keys(s.data.batches || {})) this._maybeFinishBatch(s, id);
  }
  _config() { return store.readConfig(this.opts.getWorkDir()); }
  _account(id) { const r = accounts.read(this.opts.getWorkDir()); return { data: r.data, account: r.data.accounts.find(a => a.id === id) || null }; }
  _provider(type) { return providers.getProvider(type); }
  _ffmpegPath(account) {
    const c = this._config();
    return (account && account.settings && account.settings.ffmpegPath) || c.ffmpegPath || '';
  }

  // ───────── 扫描 ─────────
  async scan(workDir, opts) {
    const o = opts || {};
    const wd = this._wd(o.dir || this._config().workDir || store.paths(this.opts.getWorkDir()).workstation);
    const cfg = this._config();
    // 2026-12-26 第 5 轮：缓存徽标按当前识别选项（页面选择，缺省 config.asrOptions）
    const asrOptions = store.normalizeAsrOptions(o.asrOptions || cfg.asrOptions);
    const asrK = store.asrKey(asrOptions);
    const def = store.paths(this.opts.getWorkDir()).workstation;
    let exists = true, names = [];
    try { names = fs.readdirSync(wd, { withFileTypes: true }); } catch (_) { exists = false; }
    const accData = accounts.read(this.opts.getWorkDir()).data;
    const account = o.accountId ? accData.accounts.find(a => a.id === o.accountId) : null;
    const s = this._state();
    s.scanDir = wd;
    const groups = [];
    const pendingHashes = [];
    const addAudio = (abs, rel, group) => {
      let st; try { st = fs.statSync(abs); } catch (_) { return; }
      const dur = audio.probeFast(abs);
      const item = { name: path.basename(abs), rel, abs, size: st.size, sizeText: sizeText(st.size), duration: dur ? Math.round(dur) : null, durationText: audio.durationText(dur), mtime: st.mtime.toISOString(), ext: audio.extOf(abs).slice(1) };
      group.audio.push(item);
      if (account) pendingHashes.push({ item, group });
    };
    const ctxOf = dir => {
      const p = path.join(dir, 'course-context.json');
      const txt = path.join(dir, 'context.txt');
      let info = { exists: false, hasTxt: fs.existsSync(txt), summaryChars: 0, hotwords: 0, warnings: [] };
      if (fs.existsSync(p)) {
        try {
          const r = format.parseContext(fs.readFileSync(p, 'utf8'));
          info = { exists: true, hasTxt: info.hasTxt, summaryChars: r.summary ? Array.from(r.summary).length : 0, hotwords: r.hotwords.length, warnings: r.warnings, summary: r.summary || '', hotwordList: r.hotwords.slice(0, 50) };
        } catch (e) { info.exists = true; info.warnings = [errText(e)]; }
      }
      return info;
    };
    const dirs = names.filter(d => d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('_')).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const loose = [];
    for (const d of names) {
      if (d.isFile() && audio.isAudio(d.name) && !d.name.startsWith('.')) loose.push(d.name);
    }
    const single = { name: '单文件', rel: '.', abs: wd, isCourse: false, audio: [], context: ctxOf(wd) };
    if (loose.length) {
      single.contextSha = store.sha256Text(JSON.stringify({ s: single.context.summary || '', h: single.context.hotwordList || [] }));
      for (const n of loose.sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0))) addAudio(path.join(wd, n), n, single);
    }
    for (const d of dirs) {
      const abs = path.join(wd, d.name);
      const g = { name: d.name, rel: d.name, abs, isCourse: true, audio: [], context: ctxOf(abs) };
      g.contextSha = store.sha256Text(JSON.stringify({ s: g.context.summary || '', h: g.context.hotwordList || [] }));
      let files = [];
      try { files = fs.readdirSync(abs, { withFileTypes: true }); } catch (_) { files = []; }
      const aud = files.filter(f => f.isFile() && audio.isAudio(f.name) && !f.name.startsWith('.') && !f.name.startsWith('_') && !audio.IGNORED_FILES.has(f.name))
        .map(f => f.name).sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0));
      for (const n of aud) addAudio(path.join(abs, n), d.name + '/' + n, g);
      groups.push(g);
    }
    if (single.audio.length) groups.unshift(single);
    // 缓存徽标：按“所选识别服务 + 档位 + 音频 SHA + 上下文 SHA”算键（哈希按 size+mtime 缓存）
    let hi = 0;
    const worker = async () => {
      while (hi < pendingHashes.length) {
        const { item, group } = pendingHashes[hi++];
        let hash = null;
        try { hash = await this._hash(s, item.abs); } catch (_) { hash = null; }
        item.cache = {};
        for (const mode of store.MODES) {
          const key = store.cacheKey({ providerType: account.type, resourceId: account.settings.resourceId, mode, audioSha: hash, contextSha: group.contextSha, asrKey: asrK });
          item.cache[mode] = this._cacheView(s, key);
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    for (const g of groups) {
      delete g.context.summary; delete g.context.hotwordList; delete g.contextSha;
      g.count = g.audio.length;
      g.bytes = g.audio.reduce((a, x) => a + x.size, 0);
      g.bytesText = sizeText(g.bytes);
    }
    return { workDir: wd, defaultDir: def, isDefault: path.resolve(wd) === path.resolve(def), exists, groups, accountId: o.accountId || null, accountsVersion: accData.version, asrOptions, asrLabel: store.asrLabel(asrOptions) };
  }
  _cacheView(s, key) {
    const t = s.data.tasks[key];
    if (!t) return null;
    const outputs = (t.outputs || []).filter(o => { try { return fs.statSync(o).size > 0; } catch (_) { return false; } });
    return { key, status: t.status, accountId: t.accountId, mode: t.mode, requestId: t.requestId || null, finishedAt: t.finishedAt || null, updatedAt: t.updatedAt || null, error: t.error || null, suspicious: t.suspicious || 0, outputs: outputs.map(o => ({ abs: o, name: path.basename(o), rel: this._rel(s.wd, o) })) };
  }
  _rel(wd, abs) { const r = path.relative(wd, abs); return r && !r.startsWith('..') ? r.split(path.sep).join('/') : abs; }

  // ───────── 提交 ─────────
  async submit(workDir, body) {
    const b = body || {};
    const s = this._state();
    const cfg = this._config();
    const { data: ad, account } = this._account(b.accountId || cfg.defaultAccountId);
    if (!account) throw accounts.bad('请先在“设置 → 大模型API”里配置语音识别账户');
    if (!account.enabled) throw accounts.bad('账户已停用：' + account.name);
    const miss = accounts.missing(account);
    if (miss.length) throw accounts.bad('账户“' + account.name + '”凭据不全：缺少 ' + miss.join('、'));
    const provider = this._provider(account.type);
    if (!provider) throw accounts.bad('不支持的服务类型：' + account.type);
    const mode = store.MODES.includes(b.mode) ? b.mode : cfg.defaultMode;
    const asrOptions = store.normalizeAsrOptions(b.asrOptions || cfg.asrOptions);
    const asrK = store.asrKey(asrOptions);
    const formats = (Array.isArray(b.formats) ? b.formats : cfg.formats).filter(f => store.FORMATS.includes(f));
    if (!formats.length) throw accounts.bad('至少选择一种输出格式');
    const workers = Math.max(1, Math.min(8, parseInt(b.workers, 10) || cfg.workers || 3));
    const items = Array.isArray(b.items) ? b.items : [];
    if (!items.length) throw accounts.bad('没有选择音频');
    const ffmpegPath = this._ffmpegPath(account);
    const batch = { id: 'b-' + Date.now().toString(36), startedAt: new Date().toISOString(), accountId: account.id, accountName: account.name, mode, formats, keys: [], accepted: [], cached: [], skipped: [], errors: [], force: !!b.force };
    const seen = new Set();
    const root = s.scanDir || store.paths(this.opts.getWorkDir()).workstation;
    for (const it of items) {
      const folder = String(it.folder || '');
      const name = String(it.audio || '');
      const abs = path.resolve(root, folder === '.' ? name : path.join(folder, name));
      if (!isInside(abs, root) || !audio.isAudio(abs) || !fs.existsSync(abs)) { batch.errors.push({ folder, audio: name, error: '路径无效或不在工作目录内' }); continue; }
      const ctxDir = path.dirname(abs);
      const ctx = this._readContext(ctxDir);
      const contextSha = store.sha256Text(JSON.stringify({ s: ctx.summary || '', h: ctx.hotwords || [] }));
      let audioSha;
      try { audioSha = await this._hash(s, abs); } catch (e) { batch.errors.push({ folder, audio: name, error: '读取失败：' + errText(e) }); continue; }
      const key = store.cacheKey({ providerType: account.type, resourceId: account.settings.resourceId, mode, audioSha, contextSha, asrKey: asrK });
      if (seen.has(key)) continue; seen.add(key);
      const prev = s.data.tasks[key];
      if (!b.force && prev && prev.status === 'done' && store.getResult(s.wd, prev.requestId) && this._outputsOk(prev)) {
        batch.cached.push(key);
        continue;
      }
      if (!b.force && prev && ACTIVE.has(prev.status) && s.running.has(key)) { batch.accepted.push(key); continue; }
      const now = new Date().toISOString();
      const t = prev || { key, createdAt: now };
      Object.assign(t, {
        key, file: abs, rel: this._rel(root, abs), folder: path.relative(root, ctxDir).split(path.sep).join('/') || '.', folderName: path.resolve(ctxDir) === path.resolve(root) ? '单文件' : path.basename(ctxDir),
        audio: name, audioSha, contextSha, providerType: account.type, resourceId: account.settings.resourceId, accountId: account.id,
        mode, formats, asrOptions, status: 'queued', error: null, trial: false, updatedAt: now, finishedAt: null, outputs: b.force ? (t.outputs || []) : (t.outputs || []),
      });
      if (!t.trial) t.batch = batch.id; // 2026-12-27 第 5 批 V-3：所属批次（重启后据此补写报告）
      if (b.force) t.forceCount = (t.forceCount || 0) + 1;
      s.data.tasks[key] = t;
      s.running.set(key, { key, batch: batch.id, phase: 'queued', progress: null, cancelled: false, ffmpegPath });
      batch.keys.push(key); batch.accepted.push(key);
    }
    this._persist(s);
    batch.total = batch.keys.length;
    s.batches.set(batch.id, batch);
    // 2026-12-27 第 5 批 V-3：批次元数据落盘（tasks.json 的 batches，只留最近 50 个），
    // 服务重启后仍能按批汇总状态、写运行报告（reportWritten 防重复）
    this._persistBatch(s, batch);
    if (!batch.keys.length) this._maybeFinishBatch(s, batch.id);
    let i = 0;
    const next = () => {
      if (i >= batch.keys.length) return;
      const k = batch.keys[i++];
      const r = s.running.get(k);
      this._processOne(s, k, r).catch(e => this._log('error', '任务异常 ' + k + '：' + errText(e))).finally(() => { this._settled(s, batch, k); next(); });
    };
    for (let w = 0; w < workers; w++) next();
    return { batchId: batch.id, accepted: batch.accepted.length, cached: batch.cached.length, errors: batch.errors };
  }
  _readContext(dir) {
    const p = path.join(dir, 'course-context.json');
    if (!fs.existsSync(p)) return { summary: null, hotwords: [] };
    try { const r = format.parseContext(fs.readFileSync(p, 'utf8')); return { summary: r.summary, hotwords: r.hotwords, warnings: r.warnings }; } catch (_) { return { summary: null, hotwords: [] }; }
  }
  _hash(s, file) {
    const st = fs.statSync(file); const sig = st.size + ':' + st.mtimeMs;
    const c = s.hashCache.get(file);
    if (c && c.sig === sig) return Promise.resolve(c.hash);
    return store.sha256File(file).then(h => { s.hashCache.set(file, { sig, hash: h }); return h; });
  }
  _outputsOk(t) { const o = (t.outputs || []).filter(x => { try { return fs.statSync(x).size > 0; } catch (_) { return false; } }); return o.length > 0; }
  async _processOne(s, key, rt) {
    const t = s.data.tasks[key];
    const { account } = this._account(t.accountId);
    if (!account) { this._fail(s, t, '账户已删除，无法提交'); return; }
    if (rt.cancelled) return;
    const provider = this._provider(t.providerType);
    const ctx = this._readContext(path.dirname(t.file));
    const fileSize = (() => { try { return fs.statSync(t.file).size; } catch (_) { return 0; } })();
    const trial = !!t.trial;
    t.status = 'uploading'; t.updatedAt = new Date().toISOString();
    rt.phase = 'uploading'; rt.progress = 0;
    this._persist(s);
    const ctxObj = {
      tmpDir: store.ensureDirs(s.wd).tmp, ffmpegPath: rt.ffmpegPath || this._ffmpegPath(account),
      log: this.log, onState: st => { t.status = st; rt.phase = st; t.updatedAt = new Date().toISOString(); this._persist(s); },
    };
    try {
      const r = await provider.submit(ctxObj, account, {
        file: t.file, mode: t.mode, hotwords: ctx.hotwords, summary: ctx.summary, audioSha: t.audioSha, asrOptions: store.normalizeAsrOptions(t.asrOptions),
        onUploadProgress: p => { rt.progress = p; },
      });
      if (rt.cancelled) { t.status = 'cancelled'; t.updatedAt = new Date().toISOString(); this._persist(s); this._cleanTmp(t); return; }
      t.requestId = r.requestId;
      t.submittedAt = t.submittedAt || new Date().toISOString();
      t.attempts = (t.attempts || 0) + 1;
      t.updatedAt = new Date().toISOString();
      t.status = t.mode === 'idle' ? 'submitted' : 'polling';
      t.error = null;
      if (r.storageKey) {
        t.storage = t.storage || [];
        t.storage.push({ bucket: provider.storageOf(account).bucket, key: r.storageKey, size: fileSize, uploadedAt: t.updatedAt, batch: rt.batch || null, deletedAt: null });
      }
      this._persist(s);
      this._cleanTmp(t);
      this._log('info', `已提交 ${t.rel}（${account.name} · ${t.mode}）request_id ${String(r.requestId).slice(0, 8)}`);
      rt.phase = t.mode === 'idle' ? 'submitted' : 'polling';
      if (t.mode !== 'idle') this._startPolling(s, key, t);
    } catch (e) {
      this._fail(s, t, errText(e));
      this._cleanTmp(t);
    }
  }
  _cleanTmp(t) {
    if (!t.converted) return;
    try { fs.unlinkSync(t.converted); } catch (_) { /* 已删除 */ }
    t.converted = null;
  }
  _fail(s, t, error) {
    t.status = 'failed'; t.error = error; t.finishedAt = new Date().toISOString(); t.updatedAt = t.finishedAt;
    const p = this._provider(t.providerType);
    t.advice = p ? p.retryAdvice('failed', error) : '';
    this._persist(s);
    this._log('warn', `失败 ${t.rel}：${error}`);
    this._maybeFinishBatch(s, t.batch);
  }
  _startPolling(s, key, t) {
    if (t.mode === 'idle') return; // Q17 A：闲时版只手动查询（打开页面自动查一次）
    if (s.loops.has(key)) return;
    // 2026-12-27 第 5 批 V-3：超时按 submittedAt 绝对计算（重启不重新计时）；旧任务无 submittedAt 时从本次启动算
    const base = Date.parse(t.submittedAt || '');
    const loop = { key, stopped: false, timer: null, startedAt: Number.isFinite(base) ? base : Date.now(), count: t.pollCount || 0 };
    s.loops.set(key, loop);
    const interval = t.mode === 'idle' ? 30000 : 3000;
    const maxMs = (t.mode === 'idle' ? 24 * 3600 + 600 : (this._config().timeoutSeconds || 1800)) * 1000;
    const tick = async () => {
      if (loop.stopped) return;
      if (Date.now() - loop.startedAt > maxMs) {
        this._fail(s, t, '轮询超时 (' + Math.round(maxMs / 1000) + 's)');
        t.status = 'timeout'; this._persist(s);
        this._endLoop(s, key); this._maybeFinishBatch(s, t.batch); return;
      }
      loop.count++;
      t.pollCount = loop.count;
      let r = null, err = null;
      try { r = await this._queryOnce(s, t); } catch (e) { err = e; }
      if (loop.stopped) return;
      if (err) {
        t.updatedAt = new Date().toISOString(); t.lastPollError = errText(err);
        if (t.mode === 'idle') { t.status = 'submitted'; this._persist(s); this._endLoop(s, key); return; }
      } else if (r && r.state === 'running') {
        t.status = 'polling'; t.updatedAt = new Date().toISOString();
        if (t.mode === 'idle') { this._persist(s); this._endLoop(s, key); return; }
      } else { return; }
      loop.timer = setTimeout(tick, interval);
    };
    loop.timer = setTimeout(tick, t.mode === 'idle' ? 1500 : 3000);
  }
  _endLoop(s, key) { const l = s.loops.get(key); if (l) { l.stopped = true; if (l.timer) clearTimeout(l.timer); } s.loops.delete(key); }
  async _queryOnce(s, t) {
    const { account } = this._account(t.accountId);
    if (!account) { t.status = 'orphaned'; t.error = '账户已删除，无法查询（保留 request_id 供手工查询）'; this._persist(s); this._endLoop(s, t.key); this._maybeFinishBatch(s, t.batch); return { state: 'failed' }; }
    const provider = this._provider(t.providerType);
    const r = await provider.queryTask(account, t.requestId, t.mode);
    const state = provider.stateOf(r.code);
    if (state === 'done') {
      store.saveResult(s.wd, t.requestId, r.body);
      t.updatedAt = new Date().toISOString();
      t.finishedAt = t.updatedAt;
      const utt = format.resultUtterances(r.body);
      t.suspicious = format.getSuspicious(utt).length;
      t.utterances = utt.length;
      const speakers = new Set(); utt.forEach(u => { const sp = format.speakerOf(u); if (sp !== null) speakers.add(sp); });
      t.speakers = speakers.size;
      if (t.trial) { t.status = 'done'; this._ensureTrialMd(s, t, r.body); this._persist(s); }
      else { await this._writeOutputs(s, t, r.body); t.status = 'done'; this._persist(s); }
      if (t.trial) this._updateTrialStatus(t);
      this._endLoop(s, t.key);
      this._log('info', `完成 ${t.rel}（request_id ${String(t.requestId).slice(0, 8)}，存疑 ${t.suspicious}）`);
      this._maybeFinishBatch(s, t.batch);
      return { state: 'done', result: r.body };
    }
    if (state === 'running') return { state: 'running' };
    if (state === 'silent') { this._fail(s, t, '静音/无人声 (20000003)'); this._endLoop(s, t.key); return { state: 'failed' }; } // _fail 内已 _maybeFinishBatch
    this._fail(s, t, '[' + r.code + '] ' + (r.message || '') + (r.logid ? ' (logid: ' + r.logid + ')' : ''));
    this._endLoop(s, t.key);
    return { state: 'failed' };
  }
  // 2026-12-26 三期（第 4 项）：试识别完成后生成 results/<request_id>.md（format.toMd，与“输出格式 md 逐字稿”一致）；
  // 不写回测试文件夹；旧任务在 trials() 读取时惰性补生成（results/ 是唯一存放处）。
  _ensureTrialMd(s, t, body) {
    if (!t || !t.trial || t.status !== 'done' || !t.requestId) return null;
    const md = store.trialMdPath(s.wd, t.requestId);
    try { if (fs.existsSync(md) && fs.statSync(md).size > 0) return md; } catch (_) { /* 继续生成 */ }
    let b = body;
    if (!b) b = store.getResult(s.wd, t.requestId);
    if (!b) return null;
    const { account } = this._account(t.accountId);
    const stem = t.audio.replace(/.[^.]+$/, '');
    const meta = { title: stem, name: t.audio, durationText: t.durationText || '', service: account ? account.name : '（已删除）', modeName: t.mode === 'idle' ? '闲时版' : '标准版', diarized: t.mode === 'standard',
      finishedAt: fmtStamp(t.finishedAt) || store.readableStamp(), requestId: String(t.requestId).slice(0, 8) + '…' };
    try { store.writeAtomic(md, format.formatResult(b, 'md', meta)); return md; } catch (e) { this._log('warn', '写试识别 md 失败：' + errText(e)); return null; }
  }
  // 2026-12-26 三期（第 5 项）：试识别任务删除。运行中不可删；删除 tasks.json 条目 + 本机 results/<rid>.json 与 .md（TOS 对象在 ② 转写记录 里按原规则清理）
  removeTrial(workDir, keys) {
    const s = this._state();
    const out = { removed: [], skipped: [], files: [] };
    for (const k of keys || []) {
      const t = s.data.tasks[k];
      if (!t || !t.trial) { out.skipped.push({ key: k, reason: '试识别任务不存在' }); continue; }
      if (s.running.has(k) || ACTIVE.has(t.status)) { out.skipped.push({ key: k, reason: '试识别进行中，不能删除' }); continue; }
      if (t.requestId) {
        for (const f of [store.resultPath(s.wd, t.requestId), store.trialMdPath(s.wd, t.requestId)]) {
          try { if (fs.existsSync(f)) { fs.unlinkSync(f); out.files.push(f); } } catch (e) { out.skipped.push({ key: k, reason: '删除结果文件失败：' + errText(e) }); }
        }
      }
      if (t.clipFile) { try { fs.unlinkSync(t.clipFile); } catch (_) { /* 忽略 */ } }
      delete s.data.tasks[k];
      out.removed.push(k);
    }
    if (out.removed.length) this._persist(s);
    return out;
  }
  _updateTrialStatus(t) {
    if (!t.trial) return;
    const st = { lastTrial: { at: new Date().toISOString(), ok: t.status === 'done', key: t.key, file: t.audio, mode: t.mode, requestId: t.requestId || null, error: t.error || null, utterances: t.utterances || 0, speakers: t.speakers || 0, suspicious: t.suspicious || 0 } };
    try { accounts.updateStatus(this.opts.getWorkDir(), t.accountId, st); } catch (_) { /* 忽略 */ }
  }
  // 输出命名：默认服务 <stem>.<ext>；其他服务 <stem>.<简称>.<ext>，永不覆盖（Q24 A）
  _isDefaultAccount(accountId) {
    const cfg = this._config(); const ad = accounts.read(this.opts.getWorkDir()).data;
    return (cfg.defaultAccountId || ad.defaults.asr) === accountId;
  }
  _outputName(s, t, ext, account) {
    const dir = path.dirname(t.file); const stem = path.basename(t.file, path.extname(t.file));
    const isDef = this._isDefaultAccount(t.accountId);
    const suffix = isDef ? '' : '.' + accounts.shortName(account ? account.name : t.accountId);
    const owned = new Set((t.outputs || []).map(x => path.resolve(x)));
    for (let n = 1; n < 50; n++) {
      const name = stem + suffix + (n > 1 ? '-' + n : '') + ext;
      const abs = path.join(dir, name);
      if (!fs.existsSync(abs) || owned.has(path.resolve(abs))) return abs;
      const other = Object.values(s.data.tasks).find(x => x.key !== t.key && (x.outputs || []).some(o => path.resolve(o) === path.resolve(abs)));
      if (!other) return null; // 同名但不是我们的文件 → 不覆盖，换名
    }
    return null;
  }
  _backupExisting(s, abs) {
    if (!fs.existsSync(abs)) return null;
    const dir = path.join(store.paths(this.opts.getWorkDir()).backups, store.stamp());
    const rel = this._rel(s.wd, abs).replace(/[\\/]/g, '__');
    const dst = path.join(dir, rel + '.bak');
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(abs, dst);
    return dst;
  }
  async _writeOutputs(s, t, body) {
    const { account } = this._account(t.accountId);
    const dir = path.dirname(t.file); const stem = path.basename(t.file, path.extname(t.file));
    const utt = format.resultUtterances(body);
    const durSec = (() => { try { return audio.probeFast(t.file) || null; } catch (_) { return null; } })();
    const outputs = [];
    const modeName = t.mode === 'idle' ? '闲时版' : '标准版';
    const meta = {
      title: stem, name: path.basename(t.file), durationText: audio.durationText(durSec),
      service: account ? account.name : t.accountId, modeName, diarized: t.mode === 'standard',
      finishedAt: store.readableStamp(), requestId: String(t.requestId || '').slice(0, 8) + '…',
    };
    for (const fmt of (t.formats || ['md'])) {
      const ext = format.EXT_BY_FMT[fmt];
      const abs = this._outputName(s, t, ext, account);
      if (!abs) continue;
      const owned = (t.outputs || []).some(o => path.resolve(o) === path.resolve(abs));
      if (owned) this._backupExisting(s, abs);
      store.writeAtomic(abs, format.formatResult(body, fmt, meta));
      outputs.push(abs);
    }
    const susp = format.getSuspicious(utt);
    const sName = this._outputName(s, t, '-存疑清单.md', account);
    if (sName) {
      if ((t.outputs || []).some(o => path.resolve(o) === path.resolve(sName))) this._backupExisting(s, sName);
      store.writeAtomic(sName, format.formatSuspiciousReport(susp) + '\n');
      outputs.push(sName);
    }
    t.outputs = outputs;
    t.durationSec = durSec ? Math.round(durSec) : null;
    t.durationText = audio.durationText(durSec);
  }
  _settled(s, batch, key) {
    s.running.delete(key);
    const t = s.data.tasks[key];
    if (!t) return;
    batch.results = batch.results || {};
    batch.results[key] = t.status;
    if (t.status === 'done' || t.status === 'submitted') this._cleanTmp(t);
    this._maybeFinishBatch(s, batch.id);
  }
  // ───────── 2026-12-27 第 5 批 V-3：批次收尾（内存批次 + 落盘批次统一走这里） ─────────
  _persistBatch(s, batch) {
    if (!s.data.batches) s.data.batches = {};
    const rec = s.data.batches[batch.id] || {};
    Object.assign(rec, {
      id: batch.id, startedAt: batch.startedAt, accountId: batch.accountId, accountName: batch.accountName,
      mode: batch.mode, formats: batch.formats || [], keys: batch.keys.slice(), cached: (batch.cached || []).slice(),
      total: batch.keys.length,
    });
    s.data.batches[batch.id] = rec;
    const ids = Object.keys(s.data.batches).sort((a, b) => String(s.data.batches[a].startedAt).localeCompare(String(s.data.batches[b].startedAt)));
    while (ids.length > 50) delete s.data.batches[ids.shift()];
  }
  _batchOf(s, id) {
    if (!id) return null;
    const mem = s.batches.get(id);
    const rec = s.data.batches && s.data.batches[id];
    if (mem) { if (rec) Object.assign(mem, { keys: rec.keys, cached: rec.cached, reportWritten: rec.reportWritten, report: rec.report || mem.report, finishedAt: rec.finishedAt }); return mem; }
    if (!rec) return null;
    const b = Object.assign({ skipped: [], errors: [], accepted: rec.keys, results: {} }, rec);
    s.batches.set(id, b);
    return b;
  }
  _maybeFinishBatch(s, batchId) {
    const batch = this._batchOf(s, batchId);
    if (!batch || !batch.keys) return; // 全部缓存命中（keys 为空）的批次也要写报告
    if (batch.reportWritten && batch.report && fs.existsSync(batch.report)) return;
    const fin = ['done', 'failed', 'cancelled', 'timeout', 'interrupted', 'submitted', 'orphaned'];
    // 闲时版的 submitted 是批次终点（要手动查询）；标准版 submitted/polling 仍会被轮询，算未结束（重启后由 _queryOnce 收尾）
    const allFin = batch.keys.every(k => { const x = s.data.tasks[k]; if (!x) return true; if (RESUME.has(x.status) && x.mode !== 'idle') return false; return fin.includes(x.status); });
    if (!allFin) return;
    const file = this._writeReport(s, batch);
    const rec = s.data.batches && s.data.batches[batch.id];
    if (rec) { rec.reportWritten = true; rec.finishedAt = rec.finishedAt || new Date().toISOString(); if (file) rec.report = file; }
    batch.reportWritten = true;
    this._persist(s);
  }
  _writeReport(s, batch) {
    if (batch.reportWritten && batch.report && fs.existsSync(batch.report)) return batch.report;
    const p = store.paths(this.opts.getWorkDir());
    const results = batch.keys.map(k => s.data.tasks[k]).filter(Boolean);
    const provider = results[0] ? this._provider(results[0].providerType) : null;
    const statusMap = { done: '成功', failed: '失败', timeout: '超时', cancelled: '已取消', interrupted: '中断', orphaned: '账户已删除', submitted: '已提交（闲时版，待查询）', polling: '轮询中' };
    const lines = ['# voice2md 运行报告', '', '生成时间: ' + store.readableStamp(), '', '识别服务: ' + batch.accountName + ' · ' + (batch.mode === 'idle' ? '闲时版' : '标准版') + ' · 输出: ' + batch.formats.join(', '), '',
      '| 子文件夹 | 音频 | 状态 | request_id | 错误信息 | 建议 |', '|---|---|---|---|---|---|'];
    for (const t of results) {
      const cached = batch.cached.includes(t.key);
      const status = cached ? '缓存命中' : (statusMap[t.status] || t.status);
      let rid = t.requestId || '-'; if (rid !== '-') rid = String(rid).slice(0, 12) + '...';
      let err = t.error || '-'; if (err.length > 80) err = err.slice(0, 77) + '...';
      const advice = cached ? '-' : (provider ? provider.retryAdvice(t.status, t.error || '') : '-');
      lines.push('| ' + format.escapeCell(t.folderName || '-') + ' | ' + format.escapeCell(t.audio) + ' | ' + status + ' | ' + rid + ' | ' + format.escapeCell(err) + ' | ' + advice + ' |');
    }
    const total = results.length + batch.cached.length;
    const ok = results.filter(t => t.status === 'done').length;
    const failed = results.filter(t => t.status === 'failed').length;
    const to = results.filter(t => t.status === 'timeout').length;
    lines.push('', `**总计**: ${total} | 成功: ${ok} (其中缓存: ${batch.cached.length}) | 失败: ${failed} | 超时: ${to}`);
    // 文件名带批次 id：同一秒结束的两个批次、或重启后补写的批次都不会互相覆盖
    const file = path.join(p.reports, 'voice2md-report-' + store.stamp() + '-' + String(batch.id).replace(/[^A-Za-z0-9-]/g, '') + '.md');
    const text = lines.join('\n') + '\n';
    try { store.writeAtomic(file, text); batch.report = file; } catch (e) { this._log('warn', '写报告失败：' + errText(e)); }
    // 2026-12-27 第 5 批 V-2：报告同时进 HistoryLog（数据目录 vcsop/historylog/，Prompt → HistoryLog 页可预览）
    if (batch.report) {
      // 2026-12-28 第 12 批（3.2）：运行报告移到 historylog/voice2md/（不进 Prompt HistoryLog 列表）
      const hd = this.opts.getHistoryDir ? String(this.opts.getHistoryDir() || '') : '';
      if (hd) {
        const vd = path.join(hd, 'voice2md');
        const hf = path.join(vd, path.basename(file));
        try { fs.mkdirSync(vd, { recursive: true }); store.writeAtomic(hf, text); batch.historyReport = hf; } catch (e) { this._log('warn', '报告写入 historylog/voice2md/ 失败：' + errText(e)); }
      }
    }
    this._log('info', `本次批次结束：成功 ${ok}、缓存 ${batch.cached.length}、失败 ${failed}、超时 ${to}；报告 ${path.basename(file)}`);
    return batch.report || null;
  }

  // ───────── 查询 / 取消 / 重试 ─────────
  async check(workDir, body) {
    const s = this._state();
    const keys = Array.isArray(body && body.keys) && body.keys.length ? body.keys : Object.entries(s.data.tasks).filter(([, t]) => t.status === 'submitted' && t.requestId && !t.trial).map(([k]) => k);
    const out = { checked: 0, done: 0, running: 0, failed: 0 };
    for (const k of keys) {
      const t = s.data.tasks[k];
      if (!t || !t.requestId || !(t.status === 'submitted' || t.status === 'polling')) continue;
      if (t.trial && !(Array.isArray(body && body.keys) && body.keys.includes(k))) continue;
      out.checked++;
      if (s.loops.has(k)) this._endLoop(s, k);
      try { const r = await this._queryOnce(s, t); out[r.state] = (out[r.state] || 0) + 1; }
      catch (e) { t.lastPollError = errText(e); t.updatedAt = new Date().toISOString(); out.failed++; this._persist(s); }
      if (t.trial && (t.status === 'done' || t.status === 'failed')) this._updateTrialStatus(t);
      if (t.status === 'submitted') { /* 仍等待中 */ }
      if (!t.trial && t.batch) this._maybeFinishBatch(s, t.batch);
    }
    return out;
  }
  cancel(workDir, keys) {
    const s = this._state();
    const out = [];
    const touched = new Set();
    for (const k of keys || []) {
      const t = s.data.tasks[k]; if (!t) continue;
      const rt = s.running.get(k);
      if (rt) { rt.cancelled = true; s.running.delete(k); }
      this._endLoop(s, k);
      if (ACTIVE.has(t.status)) { t.status = 'cancelled'; t.error = t.requestId ? '已停止跟踪（已提交的任务不会被撤回，也不会退款）' : '已取消（未提交）'; t.updatedAt = new Date().toISOString(); out.push(k); if (!t.trial && t.batch) touched.add(t.batch); }
    }
    this._persist(s);
    touched.forEach(id => this._maybeFinishBatch(s, id));
    return out;
  }
  retry(workDir, keys) {
    const s = this._state();
    const items = [];
    for (const k of keys || []) {
      const t = s.data.tasks[k];
      if (!t || t.trial) continue;
      if (['failed', 'timeout', 'cancelled', 'interrupted', 'orphaned'].includes(t.status) || !t.requestId) items.push({ folder: t.folder, audio: t.audio });
    }
    return items;
  }

  // ───────── 任务视图（页面轮询） ─────────
  tasksView(workDir) {
    const s = this._state();
    const cfg = this._config();
    const ad = accounts.read(this.opts.getWorkDir()).data;
    const accById = new Map(ad.accounts.map(a => [a.id, a]));
    const list = Object.values(s.data.tasks).filter(t => !t.trial).map(t => {
      const rt = s.running.get(t.key); const l = s.loops.get(t.key);
      const acc = accById.get(t.accountId);
      return {
        key: t.key, file: t.rel, folder: t.folderName, audio: t.audio, status: t.status, mode: t.mode,
        accountId: t.accountId, accountName: acc ? acc.name : (t.accountId + '（已删除）'), deleted: !acc,
        // 2026-12-26 第 5 轮：识别选项（非默认时任务表显示“服务 · 档位 · 无顺滑口语 · 说话人分离 2.0”）
        asrLabel: store.asrLabel(t.asrOptions), asrDefault: store.isDefaultAsrOptions(t.asrOptions),
        // 2026-12-26 三期（第 8 项）：任务表新增提交/完成时间、输出格式、结果句数
        formats: Array.isArray(t.formats) ? t.formats.slice() : [], utterances: t.utterances || 0, speakers: t.speakers || 0, createdAt: t.createdAt || null,
        requestId: t.requestId || null, error: t.error || null, advice: t.advice || (t.status === 'failed' ? (this._provider(t.providerType) || { retryAdvice: () => '' }).retryAdvice('failed', t.error || '') : ''),
        phase: rt ? rt.phase : null, progress: rt ? rt.progress : null,
        pollCount: t.pollCount || 0, startedAt: t.submittedAt || t.createdAt, updatedAt: t.updatedAt,
        finishedAt: t.finishedAt || null, suspicious: t.suspicious || 0, outputs: (t.outputs || []).map(o => ({ abs: o, name: path.basename(o), rel: this._rel(s.wd, o) })),
        trial: !!t.trial,
      };
    }).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    const running = list.filter(t => ACTIVE.has(t.status) && (s.running.has(t.key) || s.loops.has(t.key) || t.status === 'submitted')).length;
    return { workDir: s.wd, running, config: cfg, accountsVersion: ad.version, tasks: list.slice(0, 500) };
  }
  async trial(workDir, body) {
    const b = body || {};
    const wd = this._wd();
    const { account } = this._account(b.accountId);
    if (!account) throw accounts.bad('账户不存在');
    const miss = accounts.missing(account);
    if (miss.length) throw accounts.bad('凭据不全：缺少 ' + miss.join('、'));
    const lock = TRIAL_LOCK.get(account.id);
    if (lock && Date.now() - lock < 60000) throw accounts.bad('试识别冷却中：请 ' + Math.ceil((60000 - (Date.now() - lock)) / 1000) + ' 秒后再试');
    const p = store.paths(wd);
    const seedDir = this.opts.getSeedTestDir ? this.opts.getSeedTestDir() : '';
    if (seedDir) store.copyDirIfMissing(seedDir, p.testfiles);
    let dir = this._config().testDir || p.testfiles;
    let files = [];
    try { files = fs.readdirSync(dir).filter(n => audio.isAudio(n)).sort(); } catch (_) { files = []; }
    const name = b.file && files.includes(b.file) ? b.file : files[0];
    if (!name) throw accounts.bad('测试音频文件夹里没有音频：' + dir);
    const file = path.join(dir, name);
    const mode = store.MODES.includes(b.mode) ? b.mode : 'standard';
    const ff = audio.resolveFfmpeg(this._ffmpegPath(account));
    let use = file, clipped = false;
    if (b.clip !== false && ff.ffmpeg && !audio.extOf(file).match(/\.(mp3)$/)) {
      const dst = path.join(store.ensureDirs(wd).tmp, 'trial-' + Date.now() + '.mp3');
      try { await audio.clipToMp3(ff.ffmpeg, file, dst, 15); use = dst; clipped = true; } catch (_) { use = file; }
    }
    TRIAL_LOCK.set(account.id, Date.now());
    const s = this._state();
    const key = 'trial-' + account.id + '-' + Date.now().toString(36);
    const now = new Date().toISOString();
    const t = { key, file, rel: name, folder: '试识别', folderName: '试识别', audio: name, audioSha: await store.sha256File(file), contextSha: '', providerType: account.type, resourceId: account.settings.resourceId,
      accountId: account.id, mode, formats: [], asrOptions: store.normalizeAsrOptions(this._config().asrOptions), status: 'queued', error: null, trial: true, createdAt: now, updatedAt: now, clipFile: clipped ? use : null, outputs: [] };
    s.data.tasks[key] = t;
    s.running.set(key, { key, batch: null, phase: 'queued', cancelled: false, ffmpegPath: this._ffmpegPath(account) });
    const rt = s.running.get(key);
    this._processOne(s, key, rt).catch(e => this._log('error', '试识别异常：' + errText(e))).finally(() => {
      s.running.delete(key);
      const cur = s.data.tasks[key];
      if (cur && cur.clipFile) { try { fs.unlinkSync(cur.clipFile); } catch (_) {} }
      if (cur && (cur.status === 'done' || cur.status === 'failed' || cur.status === 'cancelled' || cur.status === 'timeout')) this._updateTrialStatus(cur);
    });
    return { key, file: name, mode, clip: clipped };
  }
  trials(workDir) {
    const s = this._state();
    const ad = accounts.read(this.opts.getWorkDir()).data;
    return Object.values(s.data.tasks).filter(t => t.trial).map(t => {
      const a = ad.accounts.find(x => x.id === t.accountId);
      return { key: t.key, audio: t.audio, accountId: t.accountId, accountName: a ? a.name : '（已删除）', mode: t.mode, status: t.status, requestId: t.requestId || null, error: t.error || null,
        finishedAt: t.finishedAt || null, utterances: t.utterances || 0, speakers: t.speakers || 0, suspicious: t.suspicious || 0,
        result: t.requestId ? store.resultPath(s.wd, t.requestId) : null, resultMd: t.requestId ? this._ensureTrialMd(s, t) : null, createdAt: t.createdAt || null };
    }).sort((a, b) => String(b.finishedAt || '').localeCompare(String(a.finishedAt || ''))).slice(0, 50);
  }
  trialStatus(workDir, key) { const t = this._state().data.tasks[key]; if (!t || !t.trial) return null; return this.trials(workDir).find(x => x.key === key) || null; }

  // ───────── 转写记录 ─────────
  records(workDir, body) {
    const b = body || {};
    const s = this._state();
    const ad = accounts.read(this.opts.getWorkDir()).data;
    const accById = new Map(ad.accounts.map(a => [a.id, a]));
    const all = [];
    for (const t of Object.values(s.data.tasks)) {
      if (t.trial) continue;
      if (!['done', 'failed', 'timeout', 'cancelled', 'interrupted', 'orphaned'].includes(t.status)) continue;
      const acc = accById.get(t.accountId);
      const outputs = (t.outputs || []).filter(o => { try { return fs.statSync(o).size > 0; } catch (_) { return false; } });
      for (const abs of outputs) {
        const name = path.basename(abs);
        all.push({ kind: name.endsWith('-存疑清单.md') ? 'suspicious' : 'output', path: abs, rel: this._rel(s.wd, abs), name, folder: t.folderName, audio: t.audio, audioRel: t.rel,
          ext: path.extname(name).slice(1), accountId: t.accountId, accountName: acc ? acc.name : '（已删除）', mode: t.mode, finishedAt: t.finishedAt || t.updatedAt,
          durationText: t.durationText || audio.durationText(t.durationSec), durationSec: t.durationSec || null, suspicious: t.suspicious || 0, requestId: t.requestId || null, key: t.key,
          size: (() => { try { return fs.statSync(abs).size; } catch (_) { return 0; } })() });
      }
      if (t.status !== 'done') all.push({ kind: 'failed', path: null, rel: t.rel, name: t.audio, folder: t.folderName, audio: t.audio, audioRel: t.rel, ext: null, accountId: t.accountId, accountName: acc ? acc.name : '（已删除）', mode: t.mode,
        finishedAt: t.finishedAt || t.updatedAt, durationText: t.durationText || '—', durationSec: t.durationSec || null, suspicious: 0, requestId: t.requestId || null, key: t.key, error: t.error, status: t.status, size: 0 });
    }
    let list = all;
    if (b.account && b.account !== 'all') list = list.filter(r => r.accountId === b.account);
    if (b.format && b.format !== 'all') list = list.filter(r => r.ext === b.format);
    if (b.status === 'ok') list = list.filter(r => r.kind !== 'failed');
    if (b.status === 'failed') list = list.filter(r => r.kind === 'failed');
    if (b.status === 'suspicious') list = list.filter(r => r.kind === 'suspicious');
    if (b.q) { const q = String(b.q).toLowerCase(); list = list.filter(r => String(r.folder).toLowerCase().includes(q) || String(r.name).toLowerCase().includes(q) || String(r.audio).toLowerCase().includes(q)); }
    list.sort((a, x) => String(x.finishedAt || '').localeCompare(String(a.finishedAt || '')) || String(a.name).localeCompare(String(x.name)));
    const total = list.length; const limit = Math.max(1, Math.min(200, parseInt(b.limit, 10) || 50)); const page = Math.max(1, parseInt(b.page, 10) || 1);
    return { total, page, limit, items: list.slice((page - 1) * limit, page * limit) };
  }

  // ───────── TOS 对象 ─────────
  tos(workDir) {
    const s = this._state();
    const ad = accounts.read(this.opts.getWorkDir()).data;
    const accById = new Map(ad.accounts.map(a => [a.id, a]));
    const list = [];
    for (const t of Object.values(s.data.tasks)) {
      for (const o of t.storage || []) {
        const acc = accById.get(t.accountId);
        const v = this._tosCheck(s, t, o);
        // 2026-12-26 三期（第 7 项）：③ TOS 对象页签用 state / resultMd / 关联任务信息（deletable / reason / warning 保持不变）
        const md = !v.ok ? null : t.trial ? (t.requestId && fs.existsSync(store.trialMdPath(s.wd, t.requestId)) ? store.trialMdPath(s.wd, t.requestId) : null) : ((t.outputs || []).find(x => /\.md$/i.test(x) && !/-存疑清单\.md$/i.test(x)) || (t.outputs || []).find(x => /\.md$/i.test(x)) || null);
        list.push({ key: o.key, bucket: o.bucket, size: o.size, sizeText: sizeText(o.size || 0), uploadedAt: o.uploadedAt, deletedAt: o.deletedAt || null, audio: t.audio, rel: t.rel, folder: t.folderName,
          taskKey: t.key, accountId: t.accountId, accountName: acc ? acc.name : '（已删除）', mode: t.mode, trial: !!t.trial, deletable: v.ok, reason: v.reason, warning: v.warning,
          state: o.deletedAt ? 'deleted' : v.ok ? 'deletable' : 'blocked', resultMd: md, requestId: t.requestId || null, taskStatus: t.status, finishedAt: t.finishedAt || null,
          utterances: t.utterances || 0, speakers: t.speakers || 0, suspicious: t.suspicious || 0 });
      }
    }
    list.sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
    const live = list.filter(o => !o.deletedAt);
    return { items: list, active: live.length, activeBytes: live.reduce((a, o) => a + (o.size || 0), 0), activeBytesText: sizeText(live.reduce((a, o) => a + (o.size || 0), 0)), deletable: live.filter(o => o.deletable).length };
  }
  // 2026-12-26 三期（第 7 项）：24 小时预签名 GET 链接（只对 voice2md/ 前缀、未删除、有关联账户凭据的对象；纯本地签名，不访问网络）
  tosLink(workDir, key) {
    const s = this._state();
    const k = String(key || '');
    if (!k.startsWith('voice2md/')) throw accounts.bad('只能生成 voice2md/ 前缀对象的链接', 403);
    const ad = accounts.read(this.opts.getWorkDir()).data;
    for (const t of Object.values(s.data.tasks)) {
      const o = (t.storage || []).find(x => x.key === k);
      if (!o) continue;
      if (o.deletedAt) throw accounts.bad('对象已删除', 404);
      const acc = ad.accounts.find(a => a.id === t.accountId);
      if (!acc) throw accounts.bad('账户已删除，缺少 TOS 凭据', 404);
      const p = this._provider(t.providerType);
      if (!p || typeof p.storageOf !== 'function') throw accounts.bad('该服务不支持生成 TOS 链接');
      const st = p.storageOf(acc);
      const miss = ['endpoint', 'bucket', 'accessKey', 'secretKey'].filter(x => !st[x]);
      if (miss.length) throw accounts.bad('TOS 凭据不全：缺少 ' + miss.join('、'));
      const expiresIn = 86400; const now = new Date();
      return { key: k, bucket: st.bucket, url: tos.presignGet(st, k, expiresIn, now), expiresIn, expiresAt: new Date(now.getTime() + expiresIn * 1000).toISOString() };
    }
    throw accounts.bad('对象不存在', 404);
  }
  _tosCheck(s, t, o) {
    if (o.deletedAt) return { ok: false, reason: '已删除' };
    const warn = [];
    const r = t.requestId ? store.getResult(s.wd, t.requestId) : null;
    const outputs = (t.outputs || []).filter(x => { try { return fs.statSync(x).size > 0; } catch (_) { return false; } });
    if (t.trial) {
      if (t.status !== 'done' || !r) return { ok: false, reason: '试识别结果未完成或本地结果缺失' };
      return { ok: true, warning: '试识别任务（无输出文件）' };
    }
    if (t.status !== 'done') return { ok: false, reason: '转写未完成（' + t.status + '）' };
    if (!r) return { ok: false, reason: '本地原始结果缺失 results/' + (t.requestId || '') + '.json' };
    if (!outputs.length) return { ok: false, reason: path.basename(t.file) + ' 无输出，不可删除（可先重新转写）' };
    if (!fs.existsSync(t.file)) warn.push('源音频已移动');
    if (!outputs.some(x => x.endsWith('-存疑清单.md'))) warn.push('存疑清单缺失');
    return { ok: true, warning: warn.join('；') };
  }
  async tosDelete(workDir, keys) {
    const s = this._state();
    const ad = accounts.read(this.opts.getWorkDir()).data;
    const out = { deleted: [], skipped: [], failed: [] };
    for (const key of keys || []) {
      const t = Object.values(s.data.tasks).find(x => (x.storage || []).some(o => o.key === key && !o.deletedAt));
      if (!t) { out.skipped.push({ key, reason: '对象不存在或已删除' }); continue; }
      const o = t.storage.find(x => x.key === key);
      const v = this._tosCheck(s, t, o);
      if (!v.ok) { out.skipped.push({ key, reason: v.reason }); continue; }
      const acc = ad.accounts.find(a => a.id === t.accountId);
      if (!acc) { out.skipped.push({ key, reason: '账户已删除，缺少凭据' }); continue; }
      const p = this._provider(t.providerType);
      try {
        const r = (await p.cleanStorage(acc, [key]))[0];
        if (r && r.ok) { o.deletedAt = new Date().toISOString(); out.deleted.push(key); }
        else out.failed.push({ key, reason: r ? r.message : '未知错误' });
      } catch (e) { out.failed.push({ key, reason: errText(e) }); }
    }
    this._persist(s);
    return out;
  }
}
function fmtStamp(iso) {
  if (!iso) return '';
  const d = new Date(iso); if (isNaN(d)) return '';
  const q = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + q(d.getMonth() + 1) + '-' + q(d.getDate()) + ' ' + q(d.getHours()) + ':' + q(d.getMinutes());
}
module.exports = { Scheduler, ACTIVE, RESUME, isInside, sizeText, fmtStamp };
