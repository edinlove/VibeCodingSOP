// 2026-12-26 plab 一期 B/D：把 Paulolab 知识库站点挂到 VCSOP 服务 14729 的 /plab/ 子路径。
// - GET /plab/                     → plab/index.html（请求时注入 search.namespace/paths 与站名；CSP nonce）
// - GET /plab/assets/*             → plab/assets/*；_sidebar.md、navigation.json、course_index.json、
//                                    sidebar.json、file_times.json 从 <数据目录>/vcsop/plab/cache/ 返回
// - GET /plab/plab-vault/*         → vault 只读（.md 渲染目录列表指令/虚拟目录页；其余原样）
// - GET /api/plab/status           → vault 解析、缓存状态
// - POST /api/plab/rebuild         → 重建导航缓存（Origin + x-vcsop-plab 校验）
// - POST /api/plab/config          → 保存 vaultDir / siteName（plab.json 唯一真实值，R8 A）
// vault 目录解析与 plab.json 读写见 site-config.js；生成逻辑见 preview-data.js / dir-index.js。
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const SiteConfig = require('./site-config');
const PreviewData = require('./preview-data');
const { DirIndex, universalNewlines } = require('./dir-index');
const Collection = require('./collection');
const Audit = require('./audit');

const PLAB_MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.eot': 'application/vnd.ms-fontobject',
  '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.zip': 'application/zip', '.webmanifest': 'application/manifest+json',
};
const GZ_TYPES = new Set(['.html', '.htm', '.css', '.js', '.mjs', '.json', '.md', '.svg', '.txt', '.xml', '.csv', '.map', '.webmanifest']);
const GENERATED = { '_sidebar.md': '_sidebar.md', 'navigation.json': 'navigation.json', 'course_index.json': 'course_index.json', 'sidebar.json': 'sidebar.json', 'file_times.json': 'file_times.json' };
const WRITE_HEADER = 'x-vcsop-plab';

function contentType(ext) { return PLAB_MIME[ext] || 'application/octet-stream'; }
function normalizeWebviewCspSource(source) {
  if (typeof source !== 'string' || source.length > 512) return '';
  const value = source.trim();
  if (!value) return '';
  const sources = [];
  for (const token of value.split(/\s+/)) {
    if (token === "'self'") continue;
    const allowed = /^https:\/\/(?:\*\.)?(?:[a-z0-9+_-]+\.)*vscode-cdn\.net$/i.test(token)
      || /^vscode-webview:\/\/[a-z0-9._-]+$/i.test(token)
      || /^vscode-file:\/\/vscode-app$/i.test(token)
      || /^(?:vscode-webview|vscode-resource):$/i.test(token);
    if (!allowed) return '';
    if (!sources.includes(token)) sources.push(token);
  }
  return sources.join(' ');
}
function isInside(child, parent) {
  const a = path.resolve(child), b = path.resolve(parent);
  return a === b || a.startsWith(b + path.sep);
}

class PlabController {
  // opts：{ getWorkDir(), plabDir(), getHome?(), getFrameAncestorSource?(), log?: {info,warn,error} }
  constructor(opts) {
    this.opts = opts;
    this.log = opts.log || console;
    this.reset();
    this.gzipCache = new Map();
  }
  reset() {
    this.workKey = null;
    this.state = null;
    this.index = null;
    this.htmlCache = null;
  }
  _sync() {
    const workDir = this.opts.getWorkDir();
    if (this.workKey === workDir && this.state) return;
    const r = SiteConfig.readConfig(workDir, this.log);
    const vault = SiteConfig.resolveVault(workDir, r.config);
    this.workKey = workDir;
    this.state = { config: r.config, paths: r.paths, vault, created: r.created, meta: null, rebuiltAt: null, lastError: null, rebuiltThisProcess: false };
    this.index = null;
    this.htmlCache = null;
    if (r.created) this._log('info', '[plab] 已创建 ' + r.paths.configPath + '（vaultDir=' + r.config.vaultDir + '）');
    for (const w of vault.warnings) this._log(w.startsWith('vault 目录不存在') || w.startsWith('vault 路径不是') ? 'warn' : 'info', '[plab] ' + w);
  }
  _log(level, msg) { const f = this.log && this.log[level]; if (f) f.call(this.log, msg); }
  get plabDir() { return this.opts.plabDir(); }
  status() {
    this._sync();
    const s = this.state;
    const cacheFiles = {};
    for (const name of Object.values(GENERATED)) {
      try { const st = fs.statSync(path.join(s.paths.cacheDir, name)); cacheFiles[name] = { size: st.size, mtime: st.mtime.toISOString() }; } catch (_) { cacheFiles[name] = null; }
    }
    return {
      ok: true,
      siteUrl: SiteConfig.SITE_URL,
      vaultUrl: SiteConfig.SITE_URL.replace(/\/$/, '') + SiteConfig.VAULT_URL + '/',
      configPath: s.paths.configPath,
      cacheDir: s.paths.cacheDir,
      siteName: s.config.siteName,
      cacheTtlSeconds: s.config.cacheTtlSeconds,
      vault: { dir: s.vault.dir, defaultDir: s.vault.defaultDir, configured: s.vault.configured, configuredResolved: s.vault.configuredResolved, configPath: s.vault.configPath, dataRoot: s.vault.dataRoot, isDefault: s.vault.isDefault, exists: s.vault.exists, inRepo: s.vault.inRepo, safe: s.vault.safe, pathError: s.vault.pathError, warnings: s.vault.warnings },
      cache: { files: cacheFiles, meta: s.meta, rebuiltAt: s.rebuiltAt },
      home: this.opts.getHome ? this.opts.getHome() : null,
      lastError: s.lastError,
    };
  }
  // 首次请求 / 首页为 plab 时调用：重建导航缓存并创建目录列表引擎
  ensure(reason) {
    this._sync();
    const s = this.state;
    if (s.rebuiltThisProcess && this.index) return;
    let meta = null;
    try { meta = JSON.parse(fs.readFileSync(path.join(s.paths.cacheDir, 'meta.json'), 'utf8')); } catch (_) { meta = null; }
    const cacheComplete = ['_sidebar.md', 'navigation.json', 'course_index.json', 'sidebar.json'].every(n => fs.existsSync(path.join(s.paths.cacheDir, n)));
    if (meta && cacheComplete && meta.vault === s.vault.real && Array.isArray(meta.order)) {
      s.meta = meta;
      this.index = new DirIndex(s.vault.real, { gitCacheFile: path.join(s.paths.cacheDir, 'file_times.json') });
      s.rebuiltThisProcess = true;
      this._log('debug', '[plab] 使用已有导航缓存（' + meta.builtAt + '）');
      return;
    }
    this.rebuild(reason || '首次访问');
  }
  rebuild(reason) {
    this._sync();
    const s = this.state;
    if (!s.vault.exists) { s.lastError = 'vault 目录不存在：' + s.vault.dir; this.index = null; throw new Error(s.lastError); }
    const t0 = Date.now();
    const r = PreviewData.generate(s.vault.real, s.paths.cacheDir);
    s.meta = r.meta;
    s.rebuiltAt = new Date().toISOString();
    s.rebuiltThisProcess = true;
    s.lastError = null;
    this.index = new DirIndex(s.vault.real, { gitCacheFile: path.join(s.paths.cacheDir, 'file_times.json') });
    this.htmlCache = null;
    const g = this.index.git;
    this._log('info', `[plab] 导航缓存已重建（${reason || '手动'}）：vault=${s.vault.dir} 页面 ${r.meta.pages}，搜索路径 ${r.meta.paths}，虚拟目录页 ${r.meta.virtual}，课程 ${r.meta.courses}，侧栏 ${r.meta.sidebarLines} 行，namespace=${r.meta.namespace}，${Date.now() - t0}ms；Git：${g && g.ok ? 'HEAD ' + String(g.head).slice(0, 10) + '，已提交时间 ' + Object.keys(g.times).length + ' 个' : '未使用（时间取 mtime）'}`);
    for (const no of r.warnings.bad) this._log('warn', `[plab] 警告：_侧栏设置.md 第 ${no} 行层级不是整数，已忽略`);
    for (const p of r.warnings.missing) this._log('warn', `[plab] 警告：_侧栏设置.md 的目录“${p}”未匹配到左侧目录中的分组`);
    return r.meta;
  }
  saveConfig(patch) {
    this._sync();
    const workDir = this.workKey;
    const next = SiteConfig.saveConfig(workDir, patch || {});
    const before = this.state.vault.dir;
    this.reset();
    this._sync();
    const changed = before !== this.state.vault.dir;
    if (changed) this._log('info', '[plab] vault 目录已切换：' + this.state.vault.dir + '（重建导航缓存或重启服务后生效）');
    return { config: next, vaultChanged: changed, status: this.status() };
  }

  // ---- HTTP
  handles(urlPath) { return urlPath === '/plab' || urlPath.startsWith('/plab/') || urlPath === '/api/plab' || urlPath.startsWith('/api/plab/'); }
  handle(req, res, urlPath) {
    const method = req.method;
    const head = method === 'HEAD';
    try {
      if (urlPath === '/api/plab' || urlPath.startsWith('/api/plab/')) return this._api(req, res, urlPath);
      if (urlPath === '/plab') { this._redirect(res, '/plab/' + (this._query(req))); return true; }
      if (!head && method !== 'GET') { this._text(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' }); return true; }
      if (urlPath === '/plab/') return this._index(req, res, head);
      if (urlPath === '/plab/index.html') return this._index(req, res, head);
      if (urlPath.startsWith('/plab/assets/')) return this._asset(req, res, urlPath.slice('/plab/assets/'.length), head);
      if (urlPath === '/plab/plab-vault' || urlPath.startsWith('/plab/plab-vault/')) return this._vault(req, res, urlPath.slice('/plab/plab-vault'.length), head);
      this._text(res, 404, 'Not Found'); return true;
    } catch (err) {
      this._log('error', '[plab] 请求处理失败 ' + urlPath + '：' + (err && err.stack || err));
      try { this._text(res, 500, 'plab 服务内部错误：' + (err && err.message || err)); } catch (_) { /* 已发送 */ }
      return true;
    }
  }
  _query(req) { const i = req.url.indexOf('?'); return i >= 0 ? req.url.slice(i) : ''; }
  _redirect(res, loc) { res.writeHead(302, { Location: loc, 'Cache-Control': 'no-store' }); res.end(); }
  _text(res, code, body, extra) { res.writeHead(code, Object.assign({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, extra || {})); res.end(body); }
  _json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }

  _api(req, res, urlPath) {
    if (urlPath === '/api/plab/status' && req.method === 'GET') {
      try { this.ensure('status 读取'); } catch (_) { /* 状态里带 lastError */ }
      this._json(res, 200, this.status()); return true;
    }
    // 二期维护工具：文件夹树（只读）
    if (urlPath === '/api/plab/tree' && req.method === 'GET') {
      this._sync();
      const s = this.state;
      if (!s.vault.exists) { this._json(res, 409, { ok: false, error: 'VAULT_MISSING', message: 'vault 目录不存在：' + s.vault.dir }); return true; }
      const q = new URLSearchParams(this._query(req).replace(/^\?/, ''));
      const rel = String(q.get('path') || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      const depth = q.has('depth') ? Number(q.get('depth')) : 2;
      const r = Collection.folderTree(s.vault.real, rel, depth);
      if (r.error) { this._json(res, /不在 vault 内|不合法/.test(r.error) ? 403 : 404, { ok: false, error: r.error }); return true; }
      this._json(res, 200, Object.assign({ ok: true, vault: s.vault.dir, max: Collection.MAX_FOLDERS }, r)); return true;
    }
    if (urlPath === '/api/plab/collection' && req.method === 'POST') {
      if (!this._writeCheck(req, res)) return true;
      this._readJson(req, res, 256 * 1024, data => {
        this._sync();
        const s = this.state;
        if (!s.vault.exists) { this._json(res, 409, { ok: false, error: 'VAULT_MISSING', message: 'vault 目录不存在：' + s.vault.dir }); return; }
        const folders = Array.isArray(data.folders) ? data.folders.slice(0, Collection.MAX_FOLDERS + 1) : [];
        const force = !!data.force;
        if (data.dryRun) {
          const items = Collection.planCollections(s.vault.real, folders, { force });
          this._json(res, 200, { ok: true, dryRun: true, items, written: 0, entries: 0, backupDir: null, errors: items.filter(it => it.status === 'error'), max: Collection.MAX_FOLDERS });
          return;
        }
        const r = Collection.writeCollections(s.vault.real, folders, { force, backupDir: s.paths.backupDir, tmpDir: path.join(s.paths.cacheDir, 'tmp') });
        let meta = null;
        if (r.ok && r.written) { try { meta = this.rebuild('生成合集目录'); } catch (err) { r.ok = false; r.errors.push({ error: '导航缓存重建失败：' + (err && err.message || err) }); } }
        this._log(r.ok ? 'info' : 'warn', `[plab] 生成合集目录：请求 ${folders.length} 个文件夹，写入 ${r.written} 个、${r.entries} 个条目，备份 ${r.backupDir || '无'}${r.errors.length ? '；问题：' + r.errors.map(e => e.error).join('；') : ''}`);
        this._json(res, r.ok ? 200 : 500, { ok: r.ok, dryRun: false, items: r.items, written: r.written, entries: r.entries, backupDir: r.backupDir, errors: r.errors, meta, max: Collection.MAX_FOLDERS });
      });
      return true;
    }
    if (urlPath === '/api/plab/audit' && req.method === 'POST') {
      if (!this._writeCheck(req, res)) return true;
      this._readJson(req, res, 256 * 1024, data => {
        this._sync();
        const s = this.state;
        if (!s.vault.exists) { this._json(res, 409, { ok: false, error: 'VAULT_MISSING', message: 'vault 目录不存在：' + s.vault.dir }); return; }
        const mode = data.mode === 'strip' ? 'strip' : 'report';
        if (mode === 'report') { this._json(res, 200, Object.assign({ ok: true, mode }, Audit.scan(s.vault.real))); return; }
        const r = Audit.strip(s.vault.real, Array.isArray(data.items) ? data.items : [], s.paths.backupDir);
        try { this.rebuild('删除重复行'); } catch (_) { /* 报告里带 fresh */ }
        const report = Audit.scan(s.vault.real);
        this._log(r.removed ? 'info' : 'warn', `[plab] 重复检查删除：${r.removed} 行，备份 ${r.backupDir || '无'}${r.errors.length ? '；跳过：' + r.errors.map(e => e.file).join('、') : ''}`);
        this._json(res, 200, Object.assign({ mode }, r, { report }));
      });
      return true;
    }
    if ((urlPath === '/api/plab/rebuild' || urlPath === '/api/plab/config') && req.method === 'POST') {
      if (!this._writeCheck(req, res)) return true;
      let body = '', size = 0, tooLarge = false;
      req.setEncoding('utf8');
      req.on('data', chunk => { size += chunk.length; if (size > 64 * 1024) tooLarge = true; else body += chunk; });
      req.on('end', () => {
        if (tooLarge) { this._json(res, 413, { ok: false, error: 'BODY_TOO_LARGE' }); return; }
        let data = {};
        try { data = body ? JSON.parse(body) : {}; } catch (_) { this._json(res, 400, { ok: false, error: 'Invalid JSON' }); return; }
        try {
          if (urlPath === '/api/plab/rebuild') {
            const meta = this.rebuild(data.reason ? String(data.reason) : '手动重建');
            this._json(res, 200, { ok: true, meta, status: this.status() });
          } else {
            const patch = {};
            if (data && Object.prototype.hasOwnProperty.call(data, 'vaultDir')) patch.vaultDir = String(data.vaultDir == null ? '' : data.vaultDir);
            if (data && Object.prototype.hasOwnProperty.call(data, 'siteName')) patch.siteName = String(data.siteName == null ? '' : data.siteName);
            if (data && Object.prototype.hasOwnProperty.call(data, 'cacheTtlSeconds')) patch.cacheTtlSeconds = Number(data.cacheTtlSeconds) || 0;
            const r = this.saveConfig(patch);
            // 首页显示（R9 H1）：只接受 vcsop / plab；由 server.js 写入 config.json（宿主动态传入的 options.home 优先）
            let homeChanged = false;
            if (data && (data.home === 'vcsop' || data.home === 'plab') && typeof this.opts.setHome === 'function') {
              const before = this.status().home;
              const after = this.opts.setHome(data.home);
              homeChanged = !!after && after !== before;
            }
            this._json(res, 200, { ok: true, config: r.config, vaultChanged: r.vaultChanged, homeChanged, status: this.status() });
          }
        } catch (err) {
          this._json(res, err && err.statusCode || 500, { ok: false, error: err && err.code || 'PLAB_CONFIG_ERROR', message: err && err.message || String(err), status: this.status() });
        }
      });
      return true;
    }
    if (/^\/api\/plab\/(status|tree|rebuild|config|collection|audit)$/.test(urlPath)) {
      this._json(res, 405, { ok: false, error: 'Method Not Allowed', allow: (urlPath === '/api/plab/status' || urlPath === '/api/plab/tree') ? 'GET' : 'POST' }); return true;
    }
    this._json(res, 404, { ok: false, error: 'Not Found' }); return true;
  }

  _writeCheck(req, res) {
    const origin = req.headers.origin;
    const host = req.headers.host;
    if ((origin && origin !== 'http://' + host) || String(req.headers[WRITE_HEADER] || '') !== '1') {
      this._json(res, 403, { ok: false, error: 'FORBIDDEN', message: '写接口需要同源页面并携带 ' + WRITE_HEADER + ': 1' });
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
      try { cb(data); }
      catch (err) {
        this._log('error', '[plab] 接口处理失败：' + (err && err.stack || err));
        try { this._json(res, 500, { ok: false, error: err && err.message || String(err) }); } catch (_) { /* 已发送 */ }
      }
    });
  }

  _nonce() { return crypto.randomBytes(12).toString('base64'); }
  _index(req, res, head) {
    this.ensure('首页访问');
    const s = this.state;
    const templateFile = path.join(this.plabDir, 'index.html');
    const st = fs.statSync(templateFile);
    const key = st.mtimeMs + '|' + s.config.siteName + '|' + (s.meta && s.meta.builtAt);
    if (!this.htmlCache || this.htmlCache.key !== key) {
      const html = PreviewData.injectIndex(fs.readFileSync(templateFile, 'utf8'), s.meta, s.config.siteName);
      this.htmlCache = { key, html };
    }
    const nonce = this._nonce();
    const html = this.htmlCache.html.replace(/<script(?![^>]*\bsrc=)/g, `<script nonce="${nonce}"`);
    const frameAncestors = ["'self'"];
    try {
      const source = typeof this.opts.getFrameAncestorSource === 'function'
        ? normalizeWebviewCspSource(this.opts.getFrameAncestorSource())
        : '';
      if (source) frameAncestors.push(source);
    } catch (_) { /* 宿主来源不可用时 fail closed：仅允许 self */ }
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'nonce-${nonce}'`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "media-src 'self' blob:",
      "connect-src 'self'",
      "worker-src 'self' blob:",
      "frame-src 'self'",
      `frame-ancestors ${frameAncestors.join(' ')}`,
      "base-uri 'self'",
      "form-action 'none'",
      "object-src 'none'",
    ].join('; ');
    const headers = {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': csp,
    };
    const data = Buffer.from(html, 'utf8');
    const gz = this._maybeGzip(req, data, '.html');
    if (gz) { headers['Content-Encoding'] = 'gzip'; headers.Vary = 'Accept-Encoding'; }
    res.writeHead(200, headers);
    res.end(head ? undefined : (gz || data));
    return true;
  }
  _maybeGzip(req, data, ext) {
    if (!GZ_TYPES.has(ext) || data.length <= 1024) return null;
    if (!/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) return null;
    return zlib.gzipSync(data);
  }
  _sendFile(req, res, abs, head, extraHeaders, options) {
    options = options || {};
    let st;
    try { st = fs.statSync(abs); } catch (_) { this._text(res, 404, 'Not Found'); return true; }
    if (!st.isFile()) { this._text(res, 404, 'Not Found'); return true; }
    const ext = path.extname(abs).toLowerCase();
    const etag = 'W/"' + st.mtimeMs.toString(36) + '-' + st.size.toString(36) + '"';
    const headers = Object.assign({
      'Content-Type': options.type || contentType(ext),
      'Cache-Control': 'no-cache',
      'ETag': etag,
      'Last-Modified': st.mtime.toUTCString(),
      'X-Content-Type-Options': 'nosniff',
    }, extraHeaders || {});
    const inm = String(req.headers['if-none-match'] || '');
    if (inm && inm.split(',').map(x => x.trim()).indexOf(etag) >= 0) { res.writeHead(304, headers); res.end(); return true; }
    if (head) { res.writeHead(200, headers); res.end(); return true; }
    let data;
    try { data = fs.readFileSync(abs); } catch (_) { this._text(res, 404, 'Not Found'); return true; }
    const gzCandidate = GZ_TYPES.has(ext) && data.length > 1024;
    if (gzCandidate) {
      headers.Vary = 'Accept-Encoding';
      if (/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
        const key = abs + '|' + etag;
        let gz = this.gzipCache.get(abs);
        if (!gz || gz.key !== key) {
          gz = { key, buf: zlib.gzipSync(data) };
          this.gzipCache.set(abs, gz);
          if (this.gzipCache.size > 64) this.gzipCache.delete(this.gzipCache.keys().next().value);
        }
        headers['Content-Encoding'] = 'gzip';
        res.writeHead(200, headers); res.end(gz.buf); return true;
      }
    }
    res.writeHead(200, headers);
    res.end(data);
    return true;
  }
  _sendMarkdown(res, head, body) {
    const data = Buffer.from(body, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Length': String(data.length), 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.end(head ? undefined : data);
    return true;
  }
  _safeParts(rest) {
    let decoded;
    try { decoded = decodeURIComponent(rest); } catch (_) { return null; }
    const parts = decoded.split('/').filter(x => x !== '' && x !== '.');
    if (parts.some(x => x === '..' || x.includes('\\') || x.includes('\0') || x.startsWith('.'))) return null;
    return parts;
  }
  _asset(req, res, rest, head) {
    this._sync();
    if (rest === '_sidebar.md' || rest === 'navigation.json') { this.ensure('导航资源访问'); }
    const s = this.state;
    const generated = GENERATED[rest];
    if (generated) {
      if (!s.meta && !fs.existsSync(path.join(s.paths.cacheDir, generated))) { this._json(res, 503, { ok: false, error: 'NAV_CACHE_MISSING', message: '导航缓存未生成：' + s.lastError }); return true; }
      return this._sendFile(req, res, path.join(s.paths.cacheDir, generated), head);
    }
    const parts = this._safeParts(rest);
    if (!parts || !parts.length) { this._text(res, 403, 'Forbidden'); return true; }
    const abs = path.join(this.plabDir, 'assets', ...parts);
    if (!isInside(abs, path.join(this.plabDir, 'assets'))) { this._text(res, 403, 'Forbidden'); return true; }
    return this._sendFile(req, res, abs, head);
  }
  _vault(req, res, rest, head) {
    this.ensure('vault 访问');
    const s = this.state;
    const index = this.index;
    if (!index || !s.vault.exists) { this._text(res, 503, 'plab vault 不可用：' + (s.lastError || s.vault.dir)); return true; }
    const clean = rest.split('?')[0];
    if (clean === '' || clean === '/') { this._redirect(res, '/plab/plab-vault/' + (this._query(req))); return true; }
    const parts = this._safeParts(clean);
    if (!parts) { this._text(res, 403, 'Forbidden'); return true; }
    const rel = parts.join('/');
    if (rel === '_sidebar.md') return this._sendFile(req, res, path.join(s.paths.cacheDir, '_sidebar.md'), head);
    const vaultReal = s.vault.real;
    const abs = path.join(vaultReal, ...parts);
    if (!isInside(abs, vaultReal)) { this._text(res, 403, 'Forbidden'); return true; }
    let st = null;
    try { st = fs.lstatSync(abs); } catch (_) { st = null; }
    if (st && st.isDirectory()) {
      if (!clean.endsWith('/')) { this._redirect(res, '/plab/plab-vault' + clean + '/' + this._query(req)); return true; }
      this._text(res, 404, 'Not Found'); return true;
    }
    let real = null;
    if (st) { try { real = fs.realpathSync(abs); } catch (_) { real = null; } }
    if (real && !isInside(real, vaultReal)) { this._text(res, 403, 'Forbidden'); return true; }
    if (rel.toLowerCase().endsWith('.md')) {
      if (real && st.isFile()) {
        const text = universalNewlines(fs.readFileSync(real, 'utf8')); // 与 qflab（Python 文本模式）一致：CRLF → LF
        const body = index.render_page(text, rel);
        if (body !== text) return this._sendMarkdown(res, head, body);
        return this._sendFile(req, res, real, head);
      }
      const vp = index.virtual_page_for(rel);
      if (vp !== null) return this._sendMarkdown(res, head, vp);
      this._text(res, 404, 'Not Found'); return true;
    }
    return this._sendFile(req, res, abs, head);
  }
}

function create(opts) { return new PlabController(opts); }

module.exports = { create, PlabController, SiteConfig, PreviewData, Collection, Audit, PLAB_MIME, GENERATED, WRITE_HEADER };
