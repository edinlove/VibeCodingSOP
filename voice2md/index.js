// voice2md 控制器（挂在 VCSOP 服务 14729 上）：/api/voice2md/* 与 /api/accounts/*（设置 → 大模型API）。
// 模块被宿主复用（Obsidian/VS Code 不清理 require.cache），所以全部按当前 WORK_DIR 惰性取路径（同 plab）。
// 写接口比 plab 更严：必须带 Origin 且与 Host 同源，并带 x-vcsop-voice2md: 1（或账户接口 x-vcsop-api: 1）。
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const accounts = require('./accounts');
const store = require('./store');
const audio = require('./audio');
const format = require('./format');
const providers = require('./providers');
const { Scheduler, isInside } = require('./tasks');

const V2M_HEADER = 'x-vcsop-voice2md';
const API_HEADER = 'x-vcsop-api';
const MAX_PREVIEW = 5 * 1024 * 1024;
// 2026-12-27 第 5 批 V-1：导出到 DeckScript 工作目录时的固定子文件夹
const DECK_EXPORT_SUBDIR = 'voice2md-转写稿';

class Voice2mdController {
  // opts：{ getWorkDir(), getSeedDir?(), getDeckScriptDir?(), getHistoryDir?(), log? }
  constructor(opts) {
    this.opts = opts || {};
    this.log = this.opts.log || console;
    this.scheduler = new Scheduler({
      getWorkDir: () => this.opts.getWorkDir(),
      getSeedTestDir: () => path.join(this.opts.getSeedDir ? this.opts.getSeedDir() : '', 'voice2md', 'testfiles'),
      // 2026-12-27 第 5 批 V-2：运行报告同时写一份到 HistoryLog
      getHistoryDir: () => (this.opts.getHistoryDir ? this.opts.getHistoryDir() : ''),
      log: this.log,
    });
    this.scanRoots = new Set();
  }
  _log(level, msg) { const f = this.log && this.log[level]; if (f) f.call(this.log, '[voice2md] ' + msg); }
  _wd() { return this.opts.getWorkDir(); }
  _allowedRoots() {
    const roots = [path.resolve(this._wd())].concat(Array.from(this.scanRoots));
    const c = store.readConfig(this._wd());
    if (c.workDir) roots.push(path.resolve(c.workDir));
    if (c.testDir) roots.push(path.resolve(c.testDir));
    return roots;
  }
  _checkPath(p, mustFile) {
    const abs = path.resolve(String(p || ''));
    let real = abs;
    try { real = fs.realpathSync.native ? fs.realpathSync.native(abs) : fs.realpathSync(abs); } catch (_) { real = abs; }
    const roots = this._allowedRoots().filter(r => { try { return fs.realpathSync(r); } catch (_) { return false; } });
    if (!roots.some(r => isInside(real, r))) throw accounts.bad('路径不在允许范围（数据目录或已打开的工作目录）内：' + abs, 403);
    if (mustFile) { let st; try { st = fs.statSync(real); } catch (_) { throw accounts.bad('文件不存在：' + abs, 404); } if (!st.isFile()) throw accounts.bad('不是文件：' + abs, 404); }
    return abs;
  }

  // 2026-12-26 第 4 轮（用户需求 1）：预览/打开文件夹允许数据目录与工作目录以外的任意本地路径。
  // 仍要求绝对路径、存在、文件（预览时）；预览仍限 md/txt/srt/lrc/json 且 ≤ MAX_PREVIEW，只读。
  _anyPath(p, mustFile) {
    const raw = String(p || '');
    if (!raw || !path.isAbsolute(raw)) throw accounts.bad('请提供绝对路径：' + (raw || '(空)'), 403);
    const abs = path.resolve(raw);
    let real = abs;
    try { real = fs.realpathSync.native ? fs.realpathSync.native(abs) : fs.realpathSync(abs); } catch (_) { throw accounts.bad('文件或文件夹不存在：' + abs, 404); }
    if (mustFile) {
      let st; try { st = fs.statSync(real); } catch (_) { throw accounts.bad('文件不存在：' + abs, 404); }
      if (!st.isFile()) throw accounts.bad('不是文件：' + abs, 404);
    }
    return real;
  }
  handle(req, res, urlPath) {
    try {
      if (urlPath === '/api/accounts' || urlPath.startsWith('/api/accounts/')) return this._accounts(req, res, urlPath);
      if (urlPath === '/api/voice2md' || urlPath.startsWith('/api/voice2md/')) return this._api(req, res, urlPath);
      this._json(res, 404, { ok: false, error: 'Not Found' });
      return true;
    } catch (err) {
      this._log('error', '请求处理失败 ' + urlPath + '：' + (err && err.stack || err));
      const code = err && err.statusCode ? err.statusCode : 500;
      try { this._json(res, code, { ok: false, error: code === 403 ? 'FORBIDDEN' : code === 404 ? 'NOT_FOUND' : 'INTERNAL', message: err && err.message || String(err) }); } catch (_) { /* 已发送 */ }
      return true;
    }
  }
  _text(res, code, body) { res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(body); }
  _json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
  _writeCheck(req, res, header) {
    const origin = String(req.headers.origin || '');
    const host = String(req.headers.host || '');
    const okOrigin = !!origin && (origin === 'http://' + host || origin === 'https://' + host);
    if (!okOrigin || String(req.headers[header] || '') !== '1') {
      this._json(res, 403, { ok: false, error: 'FORBIDDEN', message: '写接口需要同源页面（Origin）并携带 ' + header + ': 1' });
      return false;
    }
    return true;
  }
  _readJson(req, res, limit, cb) {
    let body = '', size = 0, tooLarge = false;
    req.setEncoding('utf8');
    req.on('data', chunk => { size += chunk.length; if (size > limit) tooLarge = true; else body += chunk; });
    req.on('end', () => {
      if (tooLarge) { this._json(res, 413, { ok: false, error: 'BODY_TOO_LARGE' }); return; }
      let data = {};
      try { data = body ? JSON.parse(body) : {}; } catch (_) { this._json(res, 400, { ok: false, error: 'Invalid JSON' }); return; }
      if (!data || typeof data !== 'object' || Array.isArray(data)) data = {};
      const done = fn => {
        Promise.resolve().then(fn).catch(err => {
          const code = err && err.statusCode ? err.statusCode : 400;
          if (!err || !err.statusCode) this._log('warn', '接口失败：' + (err && err.message || err));
          try { this._json(res, code, { ok: false, error: code === 403 ? 'FORBIDDEN' : 'BAD_REQUEST', message: err && err.message || String(err) }); } catch (_) { /* 已发送 */ }
        });
      };
      cb(data, done);
    });
  }
  _q(req) { return new URLSearchParams((req.url.split('?')[1] || '')); }

  // ───────── 账户（设置 → 大模型API） ─────────
  _accounts(req, res, urlPath) {
    const wd = this._wd();
    const m = req.method;
    if (urlPath === '/api/accounts' && m === 'GET') {
      const l = accounts.list(wd);
      this._json(res, 200, Object.assign({ ok: true, path: accounts.paths(wd).file }, l, { providerTypes: accounts.TYPES, providers: providers.list() }));
      return true;
    }
    if (urlPath === '/api/accounts/types' && m === 'GET') { this._json(res, 200, { ok: true, types: accounts.TYPES, providers: providers.list() }); return true; }
    const actions = { '/api/accounts/save': 1, '/api/accounts/delete': 1, '/api/accounts/test': 1, '/api/accounts/default': 1, '/api/accounts/enable': 1 };
    if (actions[urlPath]) {
      if (m !== 'POST') { this._json(res, 405, { ok: false, error: 'Method Not Allowed', allow: 'POST' }); return true; }
      if (!this._writeCheck(req, res, API_HEADER)) return true;
      this._readJson(req, res, 64 * 1024, (data, done) => done(async () => {
        if (urlPath === '/api/accounts/save') {
          const r = accounts.save(wd, data);
          this._log('info', `账户已保存：${r.account.name}（${r.account.kind} · ${r.account.type}）`);
          this._json(res, 200, { ok: true, account: accounts.publicView(r.account, r.data.defaults), version: r.data.version });
        } else if (urlPath === '/api/accounts/delete') {
          const r = accounts.remove(wd, data.id, data.confirmText);
          this._log('warn', `账户已删除：${r.account.name}（任务记录保留并标“账户已删除”）`);
          this._json(res, 200, { ok: true, version: r.data.version });
        } else if (urlPath === '/api/accounts/default') {
          const r = accounts.setDefault(wd, data.id);
          this._json(res, 200, { ok: true, account: accounts.publicView(r.account, r.data.defaults), version: r.data.version });
        } else if (urlPath === '/api/accounts/enable') {
          // 2026-12-26 三期（第 3 项）：保存按钮后的“停用/启用”。只切换 enabled，不提交表单字段
          const r = accounts.setEnabled(wd, data.id, data.enabled !== false);
          this._log('info', '账户' + (r.account.enabled ? '已启用：' : '已停用：') + r.account.name);
          this._json(res, 200, { ok: true, account: accounts.publicView(r.account, r.data.defaults), version: r.data.version });
        } else {
          const acc = accounts.read(wd).data.accounts.find(a => a.id === data.id);
          if (!acc) throw accounts.bad('账户不存在', 404);
          const miss = accounts.missing(acc);
          if (miss.length) throw accounts.bad('凭据不全：缺少 ' + miss.join('、'));
          const p = providers.getProvider(acc.type);
          if (!p) throw accounts.bad('不支持的服务类型：' + acc.type);
          const r = await p.testAccount(acc);
          const status = Object.assign({}, acc.status || {}, { lastTest: new Date().toISOString(), lastTestOk: r.ok, lastTestMessage: r.message });
          accounts.updateStatus(wd, acc.id, status);
          this._log(r.ok ? 'info' : 'warn', `账户测试：${acc.name} → ${r.ok ? '通过' : '失败'}（${r.message}）`);
          this._json(res, 200, { ok: true, result: r, status });
        }
      }));
      return true;
    }
    if (/^\/api\/accounts(\/.*)?$/.test(urlPath)) { this._json(res, 404, { ok: false, error: 'Not Found' }); return true; }
    this._json(res, 404, { ok: false, error: 'Not Found' });
    return true;
  }

  // ───────── voice2md ─────────
  _api(req, res, urlPath) {
    const wd = this._wd();
    const m = req.method;
    const q = this._q(req);
    if (urlPath === '/api/voice2md/status' && m === 'GET') {
      const p = store.ensureDirs(wd);
      const c = store.readConfig(wd);
      const ff = audio.resolveFfmpeg(c.ffmpegPath);
      const ad = accounts.list(wd);
      this._json(res, 200, { ok: true, workDir: wd, paths: p, config: c, defaultDir: p.workstation, ffmpeg: { available: !!ff.ffmpeg, ffprobe: !!ff.ffprobe, source: ff.source, ffmpeg: ff.ffmpeg }, accounts: { version: ad.version, total: ad.accounts.length, asr: ad.accounts.filter(a => a.kind === 'asr' && a.enabled && a.secretsConfigured.apiKey && a.storage.configured).length }, modes: store.MODES, formats: store.FORMATS, providers: providers.list() });
      return true;
    }
    if (urlPath === '/api/voice2md/tasks' && m === 'GET') { this._json(res, 200, Object.assign({ ok: true }, this.scheduler.tasksView(wd), { trials: this.scheduler.trials(wd) })); return true; }
    if (urlPath === '/api/voice2md/tos' && m === 'GET') { this._json(res, 200, Object.assign({ ok: true }, this.scheduler.tos(wd))); return true; }
    // 2026-12-26 三期（第 7 项）：③ TOS 对象详情“复制 24 小时链接”（GET，纯签名；不存在/已删除 404，非 voice2md/ 前缀 403）
    if (urlPath === '/api/voice2md/tos-link') {
      if (m !== 'GET') { this._json(res, 405, { ok: false, error: 'METHOD_NOT_ALLOWED' }); return true; }
      this._json(res, 200, Object.assign({ ok: true }, this.scheduler.tosLink(wd, q.get('key')))); return true;
    }
    if (urlPath === '/api/voice2md/context' && m === 'GET') {
      const abs = this._checkPath(q.get('path'), true);
      if (path.basename(abs) !== 'course-context.json' && path.basename(abs) !== 'context.txt') throw accounts.bad('只能预览 course-context.json / context.txt');
      const text = fs.readFileSync(abs, 'utf8');
      let parsed = null;
      if (path.basename(abs) === 'course-context.json') parsed = format.parseContext(text);
      this._json(res, 200, { ok: true, name: path.basename(abs), text: text.slice(0, 200 * 1024), parsed });
      return true;
    }
    if (urlPath === '/api/voice2md/file' && m === 'GET') {
      const abs = q.get('any') === '1' ? this._anyPath(q.get('path'), true) : this._checkPath(q.get('path'), true);
      const st = fs.statSync(abs);
      const ext = audio.extOf(abs).slice(1);
      if (!store.FORMATS.includes(ext)) throw accounts.bad('只能预览 md / txt / srt / lrc / json 文件');
      if (st.size > MAX_PREVIEW) throw accounts.bad('文件超过 5 MB，请用“打开所在文件夹”查看');
      this._json(res, 200, { ok: true, name: path.basename(abs), path: abs.replace(/\\/g, '/'), ext, size: st.size, mtime: st.mtime.toISOString(), content: fs.readFileSync(abs, 'utf8') });
      return true;
    }
    const posts = {
      '/api/voice2md/config': 64 * 1024, '/api/voice2md/scan': 64 * 1024, '/api/voice2md/submit': 2 * 1024 * 1024,
      '/api/voice2md/check': 256 * 1024, '/api/voice2md/cancel': 256 * 1024, '/api/voice2md/retry': 256 * 1024,
      '/api/voice2md/records': 64 * 1024, '/api/voice2md/trial': 16 * 1024, '/api/voice2md/trial-status': 16 * 1024,
      '/api/voice2md/export': 1024 * 1024, '/api/voice2md/tos-delete': 1024 * 1024, '/api/voice2md/reveal': 16 * 1024,
      '/api/voice2md/trial-delete': 64 * 1024,
    };
    if (posts[urlPath]) {
      if (m !== 'POST') { this._json(res, 405, { ok: false, error: 'Method Not Allowed', allow: 'POST' }); return true; }
      if (!this._writeCheck(req, res, V2M_HEADER)) return true;
      this._readJson(req, res, posts[urlPath], (data, done) => done(async () => {
        if (urlPath === '/api/voice2md/config') {
          const patch = {};
          for (const k of ['defaultMode', 'formats', 'workers', 'timeoutSeconds', 'ffmpegPath', 'testDir', 'defaultAccountId', 'asrOptions']) if (Object.prototype.hasOwnProperty.call(data, k)) patch[k] = data[k];
          if (Object.prototype.hasOwnProperty.call(data, 'workDir')) {
            const abs = path.resolve(String(data.workDir || ''));
            try { fs.mkdirSync(abs, { recursive: true }); } catch (e) { throw accounts.bad('无法创建工作目录：' + abs + '（' + e.message + '）'); }
            patch.workDir = abs;
          }
          if (Object.prototype.hasOwnProperty.call(data, 'resetWorkDir')) patch.workDir = '';
          const c = store.writeConfig(wd, patch);
          this._json(res, 200, { ok: true, config: c });
        } else if (urlPath === '/api/voice2md/scan') {
          const dir = data.dir ? path.resolve(String(data.dir)) : '';
          if (dir) { let st; try { st = fs.statSync(dir); } catch (_) { throw accounts.bad('工作目录不存在：' + dir, 404); } if (!st.isDirectory()) throw accounts.bad('不是文件夹：' + dir); this.scanRoots.add(dir); }
          const r = await this.scheduler.scan(wd, { dir: dir || undefined, accountId: data.accountId || null, asrOptions: data.asrOptions || null });
          this._json(res, 200, Object.assign({ ok: true }, r));
        } else if (urlPath === '/api/voice2md/submit') {
          const r = await this.scheduler.submit(wd, data);
          this._log('info', `提交转写：账户 ${data.accountId || '默认'} · ${data.mode} · 受理 ${r.accepted}、缓存 ${r.cached}、错误 ${r.errors.length}`);
          this._json(res, 200, Object.assign({ ok: true }, r));
        } else if (urlPath === '/api/voice2md/check') {
          const r = await this.scheduler.check(wd, data);
          this._json(res, 200, Object.assign({ ok: true }, r));
        } else if (urlPath === '/api/voice2md/cancel') {
          const keys = Array.isArray(data.keys) ? data.keys.map(String) : [];
          const r = this.scheduler.cancel(wd, keys);
          this._json(res, 200, { ok: true, cancelled: r });
        } else if (urlPath === '/api/voice2md/retry') {
          const keys = Array.isArray(data.keys) ? data.keys.map(String) : [];
          const items = this.scheduler.retry(wd, keys);
          if (!items.length) { this._json(res, 200, { ok: true, accepted: 0, cached: 0, errors: [], message: '没有可重试的任务' }); return; }
          const cfg = store.readConfig(wd);
          const first = Object.values(this.scheduler._state().data.tasks).find(t => keys.includes(t.key));
          const r = await this.scheduler.submit(wd, { accountId: (first && first.accountId) || cfg.defaultAccountId, items, mode: (first && first.mode) || cfg.defaultMode, formats: (first && first.formats) || cfg.formats, force: true, workers: data.workers, asrOptions: (first && first.asrOptions) || cfg.asrOptions });
          this._json(res, 200, Object.assign({ ok: true }, r));
        } else if (urlPath === '/api/voice2md/records') {
          this._json(res, 200, Object.assign({ ok: true }, this.scheduler.records(wd, data)));
        } else if (urlPath === '/api/voice2md/trial') {
          const r = await this.scheduler.trial(wd, data);
          this._log('warn', `付费试识别已提交：${r.file} · ${r.mode}（账户 ${data.accountId}）`);
          this._json(res, 200, { ok: true, trial: r });
        } else if (urlPath === '/api/voice2md/trial-status') {
          const t = this.scheduler.trialStatus(wd, String(data.key || ''));
          this._json(res, 200, { ok: true, trial: t });
        } else if (urlPath === '/api/voice2md/export') {
          // 2026-12-27 第 5 批 V-1：to='deckscript' → 复制到 <DeckScript 工作目录>/voice2md-转写稿/<课程>/<文件>
          // （DeckScript 工作目录 = config.json deckScriptDir，留空 = 数据目录 vcsop/deckscript；保留课程层级，默认不覆盖）
          let target;
          const toDeck = data.to === 'deckscript';
          if (toDeck) {
            const base = this.opts.getDeckScriptDir ? String(this.opts.getDeckScriptDir() || '') : '';
            if (!base) throw accounts.bad('未配置 DeckScript 工作目录', 400);
            target = path.join(path.resolve(base), DECK_EXPORT_SUBDIR);
            try { fs.mkdirSync(target, { recursive: true }); } catch (e) { throw accounts.bad('无法创建 DeckScript 导出文件夹：' + target + '（' + e.message + '）', 500); }
          } else {
            target = path.resolve(String(data.targetDir || ''));
            let st; try { st = fs.statSync(target); } catch (_) { throw accounts.bad('导出目标文件夹不存在：' + target, 404); }
            if (!st.isDirectory()) throw accounts.bad('导出目标不是文件夹：' + target);
          }
          const out = { ok: true, to: toDeck ? 'deckscript' : 'custom', copied: [], skipped: [], targetDir: target.replace(/\\/g, '/') };
          const overwrite = toDeck ? false : !!data.overwrite;
          for (const p of (Array.isArray(data.paths) ? data.paths : []).slice(0, 200)) {
            const abs = this._checkPath(p, true);
            const folder = path.dirname(abs);
            const parent = path.dirname(folder);
            const isCourse = this._allowedRoots().some(r => isInside(folder, r) && path.resolve(folder) !== path.resolve(r) && isInside(parent, r) && path.resolve(parent) !== path.resolve(folder));
            const rel = isCourse ? path.join(path.basename(folder), path.basename(abs)) : path.basename(abs);
            const dst = path.join(target, rel);
            if (fs.existsSync(dst) && !overwrite) { out.skipped.push({ path: abs, reason: '目标已存在同名文件' }); continue; }
            fs.mkdirSync(path.dirname(dst), { recursive: true });
            fs.copyFileSync(abs, dst);
            out.copied.push(dst.replace(/\\/g, '/'));
          }
          if (toDeck && out.copied.length) this._log('info', '已导出到 DeckScript 工作目录：' + out.copied.length + ' 个文件 → ' + out.targetDir);
          this._json(res, 200, out);
        } else if (urlPath === '/api/voice2md/tos-delete') {
          const keys = Array.isArray(data.keys) ? data.keys.map(String).slice(0, 2000) : [];
          const r = await this.scheduler.tosDelete(wd, keys);
          this._log(r.deleted.length ? 'warn' : 'info', `TOS 删除：${r.deleted.length} 个，跳过 ${r.skipped.length}，失败 ${r.failed.length}`);
          this._json(res, 200, Object.assign({ ok: true }, r, { list: this.scheduler.tos(wd) }));
        } else if (urlPath === '/api/voice2md/trial-delete') {
          // 2026-12-26 三期（第 5 项）：删除试识别任务（二次确认在前端；运行中不可删）
          const keys = Array.isArray(data.keys) ? data.keys.map(String).slice(0, 500) : [];
          const r = this.scheduler.removeTrial(wd, keys);
          if (r.removed.length) this._log('warn', '试识别任务已删除：' + r.removed.length + ' 个（同时删除本机 results/ 中的 JSON 与 MD）');
          this._json(res, 200, Object.assign({ ok: true }, r));
        } else if (urlPath === '/api/voice2md/reveal') {
          const abs = data && data.any ? this._anyPath(data.path, false) : this._checkPath(data.path);
          const dir = (() => { try { return fs.statSync(abs).isDirectory() ? abs : path.dirname(abs); } catch (_) { return path.dirname(abs); } })();
          const cmd = process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open';
          try {
            const child = cp.spawn(cmd, process.platform === 'win32' && dir.startsWith('\\\\') ? ['" ' + dir + '"'] : [dir], { detached: true, stdio: 'ignore', windowsHide: false });
            child.on('error', () => {}); child.unref();
          } catch (e) { throw accounts.bad('无法打开文件管理器：' + e.message, 500); }
          const cip = String((req.socket && req.socket.remoteAddress) || '');
          const remote = !!cip && !(cip === '127.0.0.1' || cip === '::1' || cip === '::ffff:127.0.0.1');
          this._json(res, 200, { ok: true, path: dir.replace(/\\/g, '/'), remote, message: remote ? '已在运行服务的电脑上打开：' + dir : '' });
        }
      }));
      return true;
    }
    this._json(res, 404, { ok: false, error: 'Not Found' });
    return true;
  }
}
module.exports = { Voice2mdController, create: opts => new Voice2mdController(opts), V2M_HEADER, API_HEADER };
