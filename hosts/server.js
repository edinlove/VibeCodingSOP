const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const PORT = parseInt(process.env.DEPLOY_RUN_PORT || '14729', 10);
// 资源根：开发副本 hosts/server.js → 项目根；插件包内 server.js 位于扩展根（含 index.html）→ __dirname
// P4（2026-12-23）：VCSOP_STATIC_DIR 可显式指定静态根（如项目 dist/），用于本地直接预览构建产物与自动测试；
// 插件包内不带 dist 目录，内容已平铺到包根，因此仍走原规则，宿主无需改动。
const BASE_DIR = process.env.VCSOP_STATIC_DIR
  ? path.resolve(process.env.VCSOP_STATIC_DIR)
  : (fs.existsSync(path.join(__dirname, 'index.html')) ? __dirname : path.join(__dirname, '..'));
// D9-A：交付包 md 由归档 JSON 用当前渲染器重新生成（与浏览器共用 js/deck-framework.js）。
const DeckFramework = require(path.join(BASE_DIR, 'js', 'deck-framework.js'));
// 2026-12-25 阶段 B（DeckScript）：面向对象内容提示词 b 组装器（纯函数，零依赖；VCSOP 不调用大模型）。
const DeckScriptGen = require(path.join(BASE_DIR, 'js', 'deckscript-generate.js'));
// 2026-12-28 第 14+15 批（Q1 A / Q5 A）：c.md → HTML 单文件（手机阅读；思源宋体内嵌子集 + 图表块；不调用大模型）。
// dist 预览（VCSOP_STATIC_DIR=dist）时 dist/js、dist/assets 已随构建平铺，__dirname 规则同样成立。
const DeckHtml = require(path.join(BASE_DIR, 'js', 'deck-html.js'));
// 2026-12-28 实时生成：c 任务账本独立于 b run，数据目录注入避免测试/多实例串目录。
const DeckCTasks = require('./deckscript-c-tasks.js');
// WORK_DIR：数据存储根目录。插件调用 startServer(port, workDir) 显式指定，
// 不依赖 require.cache / require.resolve（Obsidian 的 require 不支持这些 Node 专有接口）。
// 独立部署仍可用 MD2MIND_WORK_DIR 或默认 BASE_DIR（插件代码目录）。
// 2026-12-24 文件系统/服务分离：用户配置的是“数据目录”（父目录），全部数据放在其下 vcsop/ 子目录。
// 网页端默认数据目录 = 项目根（VCSOP_STATIC_DIR 预览时为 dist 的上一级）；config.json 的 dataDir 可改。
const DATA_BASE_DIR = process.env.VCSOP_STATIC_DIR ? path.dirname(BASE_DIR) : BASE_DIR;
// 2026-12-25 阶段 C（Slide）：确定性编译器（c → vcsop-slide-json/1 → 模板渲染 → <数据目录>/vcsop/slides/）。不调用大模型。
// dist 预览（VCSOP_STATIC_DIR）时从项目根取 js/vendor/slide-assets（与 seeds 同规则）；插件包内都在包根。
const SLIDE_SRC_DIR = process.env.VCSOP_STATIC_DIR ? DATA_BASE_DIR : BASE_DIR;
const SlideStore = require(path.join(SLIDE_SRC_DIR, 'js', 'slide-store.js'));
function slideVendorOpts() { return { vendorDir: path.join(SLIDE_SRC_DIR, 'vendor', 'pku-ppt'), assetsDir: path.join(SLIDE_SRC_DIR, 'slide-assets') }; }
// 2026-12-26 plab 一期（B1）：Paulolab 知识库站点挂到 /plab/。Node 代码在 hosts/plab/（插件包内平铺到 hosts/plab/）；
// 前端模板在 BASE_DIR/plab/；plab.json 与导航缓存在 <数据目录>/vcsop/plab/（数据目录，升级不覆盖）。
const PLAB_HOSTS_DIR = fs.existsSync(path.join(__dirname, 'plab', 'index.js')) ? path.join(__dirname, 'plab') : path.join(__dirname, 'hosts', 'plab');
const Plab = require(path.join(PLAB_HOSTS_DIR, 'index.js'));
// 2026-12-26 voice2md 一期（B1）：Voice2text 改名 voice2md，Node 移植（voice2md/），路由 /api/voice2md/* 与 /api/accounts/*。
// 数据全部在 <数据目录>/vcsop/{api,voice2md,exports/voice2md,backups/{api,voice2md}}/（三端共用）。
const VOICE2MD_DIR = fs.existsSync(path.join(__dirname, 'voice2md', 'index.js')) ? path.join(__dirname, 'voice2md') : path.join(__dirname, '..', 'voice2md');
const Voice2md = require(path.join(VOICE2MD_DIR, 'index.js'));
// 内置种子（系统服务自带，只读）：插件包/项目根下的 seeds/；MD2MIND_SEEDS_DIR 仅供测试覆盖。
function seedsDir() {
  if (process.env.MD2MIND_SEEDS_DIR) return path.resolve(process.env.MD2MIND_SEEDS_DIR);
  return path.join(process.env.VCSOP_STATIC_DIR ? DATA_BASE_DIR : BASE_DIR, 'seeds');
}
let WORK_DIR = process.env.MD2MIND_WORK_DIR || path.join(DATA_BASE_DIR, 'vcsop');

// 2026-12-26 A2（页面加载速度 A2）：Vite 构建产物文件名带 8 位 base64url hash（如 icon-deck-DvsqNH5k.png、
// index-pCz_LzUg.css），内容变化必然换名 → 可 public, max-age=31536000, immutable，普通刷新不再回源。
// 只认 assets/ 目录下的 8 位 hash 且含大写字母（base64url 必然字符集；纯小写/纯数字视为人工命名，保持 no-cache）。
// 源码 assets/（icon-plab.png、marked.min.js 等）与 index.html 仍 no-cache。漏判只是回到 no-cache，无副作用。
const HASHED_ASSET_RE = /-([A-Za-z0-9_-]{8})\.[A-Za-z0-9]+$/;
function isHashedAssetPath(relPath) {
  const p = String(relPath || '').replace(/\\/g, '/');
  if (!/(^|\/)assets\//.test(p)) return false;
  const m = HASHED_ASSET_RE.exec(p);
  return !!(m && /[A-Z]/.test(m[1]));
}

// 日志级别控制：debug | info | silent。环境变量 MD2MIND_LOG_LEVEL 优先，其次读取 config.json 的 debugLog（6C：设置面板可切换）
let logLevel = process.env.MD2MIND_LOG_LEVEL || 'info';
// MD2MIND_CONFIG_FILE：测试/隔离用，把 config.json 指向临时文件（避免并行测试互写）
function configJsonPath() { return process.env.MD2MIND_CONFIG_FILE || path.join(BASE_DIR, 'config.json'); }
// 读取 config.json（去掉注释）；文件缺失或 JSON 损坏时返回 {}，不影响服务启动
function readProjectConfig(file) {
  const p = file || configJsonPath();
  if (!fs.existsSync(p)) return {};
  try {
    const c = fs.readFileSync(p, 'utf-8');
    return JSON.parse(c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')) || {};
  } catch (_) { return {}; }
}
function applyDebugLogFromConfig() {
  if (process.env.MD2MIND_LOG_LEVEL) return; // 环境变量优先
  const cfg = readProjectConfig();
  logLevel = cfg.debugLog === true ? 'debug' : 'info';
}
// 2026-12-23 23:13（用户需求）：设置页标题后显示版本号。
// VS Code 包根有 package.json；Obsidian 包根只有 manifest.json；开发模式用项目 package.json。缺失时返回空串，界面不显示。
let appVersionCache = null;
function readAppVersion() {
  if (appVersionCache !== null) return appVersionCache;
  appVersionCache = '';
  const candidates = ['package.json', 'manifest.json', path.join('..', 'package.json')];
  for (const file of candidates) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(BASE_DIR, file), 'utf-8'));
      if (j && typeof j.version === 'string' && j.version) { appVersionCache = j.version; break; }
    } catch (_) { /* 下一个候选 */ }
  }
  return appVersionCache;
}
applyDebugLogFromConfig();
// 日志方案 A：<WORK_DIR>/logs/ 下双文件 JSON Lines。
// server.log：服务端事件（info/warn/error 始终写；debug 仅在 debugLog 开启时写）
// client.log：前端上报（POST /api/log：解析失败、保存失败、API 失败、Builder 生成、设置变更、未捕获异常）
// 每个文件 5MB 轮转，保留 5 份 .1~.5；写失败只忽略，不影响主流程。
function logDebug(...args) { if (logLevel === 'debug') { console.log('[DEBUG]', ...args); writeLogLine('server', 'debug', fmtArgs(args)); } }
function logInfo(...args)  { if (logLevel !== 'silent') console.log(...args); writeLogLine('server', 'info', fmtArgs(args)); }
function logWarn(...args)  { console.warn(...args); writeLogLine('server', 'warn', fmtArgs(args)); }
function logError(...args) { console.error(...args); writeLogLine('server', 'error', fmtArgs(args)); }

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.gif':  'image/gif',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
};

// 静态资源 gzip 与 ETag 缓存（B4）
const GZIP_TYPES = new Set(['.html', '.css', '.js', '.json', '.svg', '.md', '.mjs']);
const GZIP_MIN_BYTES = 1024;
const GZIP_CACHE_MAX = 64;
const gzipCache = new Map();

// C2：只有单机本地数据目录（WORK_DIR），不再有 /tmp 生产环境
let DATA_ROOT = WORK_DIR;

let TODO_DIR = path.join(DATA_ROOT, 'todos');
let BACKUP_ROOT = path.join(DATA_ROOT, 'backups');
let BAK_DIR = path.join(BACKUP_ROOT, 'todos');
let LIBRARY_BAK_DIR = path.join(BACKUP_ROOT, 'library');
let PROMPT_DIR = path.join(DATA_ROOT, 'library'); // Library（K1 R2）
let PROMPT_CONFIG_PATH = path.join(PROMPT_DIR, 'promptTemplateConfig.json');
let PROMPT_LIBRARY_PATH = path.join(PROMPT_DIR, 'promptTemplateLibrary.json');
let HISTORY_DIR = path.join(DATA_ROOT, 'historylog');
let EXPORTS_DIR = path.join(DATA_ROOT, 'exports');
let LOG_DIR = path.join(DATA_ROOT, 'logs');
const LOG_MAX_BYTES = 5 * 1024 * 1024;
const LOG_KEEP = 5;
const LOG_LEVELS = ['debug', 'info', 'warn', 'error'];
const CLIENT_LOG_MAX_BODY = 64 * 1024;
let maxBackups = 50;
const MAX_BODY_SIZE = 20 * 1024 * 1024; // 20MB

// ---------- 双文件日志（方案 A） ----------
function fmtArgs(args) {
  return args.map(a => typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch (_) { return String(a); } })()).join(' ');
}
function logPath(stream) {
  return path.join(LOG_DIR, (stream === 'client' ? 'client' : 'server') + '.log');
}
function rotateLogIfNeeded(file) {
  let st;
  try { st = fs.statSync(file); } catch (_) { return; }
  if (!st.isFile() || st.size < LOG_MAX_BYTES) return;
  try { fs.unlinkSync(file + '.' + (LOG_KEEP + 1)); } catch (_) {}
  for (let i = LOG_KEEP; i >= 1; i--) {
    const from = i === 1 ? file : file + '.' + (i - 1);
    try { fs.renameSync(from, file + '.' + i); } catch (_) {}
  }
}
// 2026-12-27 第 8 轮批次 1（C）：日志改为异步批量写入。
// 原来每个请求（debugLog 开启时）同步 open/stat/rotate/write/close，阻塞事件循环；现在 logXxx 只格式化并入内存队列
// （时间戳取调用时刻），setImmediate 后用 fs.promises 异步批量写入（同一文件一批只 open/write/close 一次，轮转在批内做）。
// 读日志（/api/log/tail）前、/api/log 写 client 日志后、进程退出前，先把该文件的队列同步落盘，保证读到的内容完整。
// Windows/SMB 的 O_APPEND 曾返回 EBADF 或写入 NUL：写入方式不变，仍显式写到文件尾；日志失败不影响主流程。
const logQueues = new Map(); // file -> { lines: [], scheduled, flushing, pending }
function logQueue(file) {
  let q = logQueues.get(file);
  if (!q) { q = { lines: [], scheduled: false, flushing: false, pending: null }; logQueues.set(file, q); }
  return q;
}
function takeLogBatch(file) {
  const q = logQueues.get(file);
  if (!q || !q.lines.length) return '';
  return q.lines.splice(0, q.lines.length).join('\n') + '\n';
}
function writeLogBatchSync(file, chunk) {
  if (!chunk || !LOG_DIR) return;
  try {
    if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
    rotateLogIfNeeded(file);
    const exists = fs.existsSync(file);
    const fd = fs.openSync(file, exists ? 'r+' : 'wx');
    try {
      const bytes = Buffer.from(chunk, 'utf-8');
      fs.writeSync(fd, bytes, 0, bytes.length, exists ? fs.fstatSync(fd).size : 0);
    } finally { fs.closeSync(fd); }
  } catch (_) { /* 日志写入失败不影响主流程 */ }
}
async function rotateLogIfNeededAsync(file) {
  let st;
  try { st = await fs.promises.stat(file); } catch (_) { return; }
  if (!st.isFile() || st.size < LOG_MAX_BYTES) return;
  try { await fs.promises.unlink(file + '.' + (LOG_KEEP + 1)); } catch (_) {}
  for (let i = LOG_KEEP; i >= 1; i--) {
    const from = i === 1 ? file : file + '.' + (i - 1);
    try { await fs.promises.rename(from, file + '.' + i); } catch (_) {}
  }
}
async function writeLogBatch(file, chunk) {
  if (!chunk || !LOG_DIR) return;
  try {
    await fs.promises.mkdir(LOG_DIR, { recursive: true });
    await rotateLogIfNeededAsync(file);
    let fh;
    try { fh = await fs.promises.open(file, 'r+'); }
    catch (e) { if (e && e.code === 'ENOENT') fh = await fs.promises.open(file, 'wx'); else throw e; }
    try {
      const st = await fh.stat();
      const bytes = Buffer.from(chunk, 'utf-8');
      await fh.write(bytes, 0, bytes.length, st.size);
    } finally { await fh.close(); }
  } catch (_) { /* 日志写入失败不影响主流程 */ }
}
function flushLogQueue(file) {
  const q = logQueues.get(file);
  if (!q) return Promise.resolve();
  q.scheduled = false;
  if (q.flushing) return q.pending || Promise.resolve();
  if (!q.lines.length) { logQueues.delete(file); return Promise.resolve(); }
  q.flushing = true;
  q.pending = (async () => {
    try {
      while (q.lines.length) await writeLogBatch(file, takeLogBatch(file));
    } finally {
      q.flushing = false;
      if (q.scheduled) { q.scheduled = false; scheduleLogFlush(file); }
      else if (!q.lines.length) logQueues.delete(file);
    }
  })();
  return q.pending;
}
function scheduleLogFlush(file) {
  const q = logQueue(file);
  if (q.scheduled || q.flushing) return;
  q.scheduled = true;
  setImmediate(() => { flushLogQueue(file); });
}
// 把某文件的待写日志同步落盘（读日志前、进程退出前）。
function flushLogsSync(stream) {
  const file = logPath(stream);
  const q = logQueues.get(file);
  if (!q) return;
  q.scheduled = false;
  writeLogBatchSync(file, takeLogBatch(file));
  if (!q.flushing && !q.lines.length) logQueues.delete(file);
}
function writeLogLine(stream, level, msg, data) {
  try {
    if (!LOG_DIR) return;
    let dataStr = null;
    if (data !== undefined && data !== null) {
      try { dataStr = JSON.stringify(data); } catch (_) { dataStr = String(data); }
      if (dataStr && dataStr.length > 4000) dataStr = dataStr.slice(0, 4000) + '…';
    }
    const line = JSON.stringify({ t: new Date().toISOString(), level, msg: String(msg).slice(0, 2000), data: dataStr });
    const file = logPath(stream);
    logQueue(file).lines.push(line);
    scheduleLogFlush(file);
  } catch (_) { /* 日志写入失败不影响主流程 */ }
}
function readLogTail(stream, lines) {
  flushLogsSync(stream);
  let content = '';
  try { content = fs.readFileSync(logPath(stream), 'utf-8'); } catch (_) { return []; }
  const all = content.split('\n').filter(Boolean);
  return all.slice(-lines);
}
process.on('exit', () => { try { flushLogsSync('server'); flushLogsSync('client'); } catch (_) {} });

// ---------- 通用工具（模块级，便于单元测试） ----------

function pad2(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }

// 备份时间戳：yyyyMMdd-HHmmss-SSS（毫秒，同一分钟内多次保存不互相覆盖）
function backupStamp(d) {
  return ymd(d) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()) + '-' + String(d.getMilliseconds()).padStart(3, '0');
}

// K9：<原名>.<时间戳>[.<原因>].bak；原因缺省仍可解析
const NEW_BACKUP_RE = /^(.+)\.(\d{8}-\d{6}-\d{3})(\.[a-z0-9-]+)?\.bak$/;
const LEGACY_BACKUP_RE = /^(.+)_(\d{4}-\d{2}-\d{2}-\d{2}-\d{2})\.(md|json)$/;

// 解析备份文件名：返回 { base, time } 或 null
function parseBackupName(name) {
  let m = NEW_BACKUP_RE.exec(name);
  if (m) {
    const t = m[2];
    return {
      base: m[1],
      reason: m[3] ? m[3].slice(1) : '',
      time: new Date(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(9, 11), +t.slice(11, 13), +t.slice(13, 15), +t.slice(16, 19)).getTime(),
    };
  }
  m = LEGACY_BACKUP_RE.exec(name);
  if (m) {
    const t = m[2];
    return {
      base: m[1],
      reason: m[3] || '',
      time: new Date(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10), +t.slice(11, 13), +t.slice(14, 16)).getTime(),
    };
  }
  return null;
}

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

// 严格校验 todo 文件名：只接受单层 .md 文件名，含路径或非法字符直接拒绝
function sanitizeFileName(name) {
  if (!name || typeof name !== 'string' || name.length > 200) return null;
  if (/[\/\\:*?"<>|\x00-\x1f\x7f]/.test(name)) return null;
  if (!name.toLowerCase().endsWith('.md')) return null;
  const base = name.slice(0, -3).trim();
  if (!base || base.startsWith('.')) return null;
  return name;
}

// 净化名称（用于用户输入的标题 → 文件名），非法字符替换为 -，去首尾点与空格，
// Windows 保留名加 _，超长截断并追加哈希，空名给默认值。与前端 js/common.js 保持一致。
function sanitizeName(name, fallback) {
  let s = String(name || '').replace(/[\x00-\x1f\x7f\/\\:*?"<>|]/g, '-');
  s = s.replace(/^[.\s]+/, '').replace(/[.\s]+$/, '');
  if (!s) s = fallback || ('untitled-' + ymd(new Date()));
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(s)) s = s.replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?=\.|$)/i, '$1_');
  if (s.length > 120) s = s.slice(0, 100) + '-' + crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);
  return s;
}

// 用户输入的标题/文件名 → 净化后的 .md 文件名（扩展名大小写不敏感）
function toMdName(name, fallback) {
  if (typeof name !== 'string') return null;
  const s = sanitizeName(name.replace(/\.md$/i, ''), fallback ? String(fallback).replace(/\.md$/i, '') : undefined);
  return s ? s + '.md' : null;
}

// 解析 baseDir 内的相对文件名，返回绝对路径；越界或为空返回 null
function resolveInside(baseDir, name) {
  if (typeof name !== 'string' || !name) return null;
  // 只接受相对文件名；绝对路径（如 /etc/a.md、C:\x.md）一律拒绝
  if (path.isAbsolute(name)) return null;
  const resolved = path.resolve(baseDir, name);
  const rel = path.relative(baseDir, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return resolved;
}


function createOnlyFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let fd;
  try { fd = fs.openSync(file, 'wx'); }
  catch (e) { if (e.code === 'EEXIST') { const err = new Error('FILE_EXISTS'); err.code = 'FILE_EXISTS'; throw err; } throw e; }
  try { fs.writeFileSync(fd, content || ''); fs.fsyncSync(fd); }
  catch (e) { fs.closeSync(fd); try { fs.unlinkSync(file); } catch (_) {} throw e; }
  fs.closeSync(fd);
  todoFilesIndexDirty = true;
}

let pairTestHook = null; // 仅供 Node 测试模拟第二份写入失败
// ---------- D9-A 交付包：exports/<bundle>/，可重建；不写 journal、不备份、不修改归档 ----------
const EXPORT_EXCLUDED_SEGMENTS = new Set(['.git', '.env', 'node_modules']);
const EXPORT_MAX_FILES = 2000, EXPORT_MAX_BYTES = 200 * 1024 * 1024, EXPORT_MAX_FILE_BYTES = 64 * 1024 * 1024;
let crcTable = null;
function crc32Buffer(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xFF];
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
// store-only zip（UTF-8 文件名 0x0800），与 scripts/vcsop-data.js 同格式，避免宿主 require scripts。
function buildStoreZip(entries, at) {
  if (!Array.isArray(entries) || entries.length > 65535) throw new Error('too many zip entries');
  const d = at instanceof Date ? at : new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const chunks = [], central = [];
  let offset = 0;
  for (const e of entries) {
    if (!e || typeof e.path !== 'string' || !Buffer.isBuffer(e.data)) throw new Error('bad zip entry');
    const name = Buffer.from(e.path, 'utf8'), data = e.data, crc = crc32Buffer(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
    lh.writeUInt16LE(time, 10); lh.writeUInt16LE(date, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(0x0800, 8); cd.writeUInt16LE(0, 10);
    cd.writeUInt16LE(time, 12); cd.writeUInt16LE(date, 14); cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(name.length, 28);
    cd.writeUInt16LE(0, 30); cd.writeUInt16LE(0, 32); cd.writeUInt16LE(0, 34); cd.writeUInt16LE(0, 36); cd.writeUInt32LE(0, 38); cd.writeUInt32LE(offset, 42);
    chunks.push(lh, name, data); central.push(cd, name);
    offset += lh.length + name.length + data.length;
  }
  const cdSize = central.reduce((n, b) => n + b.length, 0), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdSize, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat(chunks.concat(central, [end]));
}
function strictBundleId(id) { return typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(id) ? id : null; }
function exportFail(code, message, status) { const e = new Error(message || code); e.code = code; e.status = status || 400; throw e; }
// 隐私：只复制用户勾选、位于根目录（默认 WORK_DIR，可为 Optimization 配置的树根）内的普通文件；
// 排除 .git/.env/node_modules 及本 exports/（仅当树根在 WORK_DIR 内）。
function collectExportKnowledge(files, baseRoot) {
  const root = baseRoot ? path.resolve(baseRoot) : WORK_DIR;
  const list = [], seen = new Set();
  // P3-5：记录被排除的路径（最多 50 条），交付 README 说明统计范围。
  const excluded = { count: 0, sample: [], rules: ['.git', '.env', 'node_modules', 'exports/（交付目录自身）'] };
  let bytes = 0;
  (Array.isArray(files) ? files : []).forEach(f => {
    const rel = String((f && f.path) || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rel || rel.split('/').some(s => EXPORT_EXCLUDED_SEGMENTS.has(s.toLowerCase()))) { if (rel) { excluded.count++; if (excluded.sample.length < 50) excluded.sample.push(rel); } return; }
    if (seen.has(rel)) return;
    const abs = resolveInside(root, rel);
    if (!abs) exportFail('INVALID_KNOWLEDGE_PATH', '知识文件路径越界：' + rel);
    if (EXPORTS_DIR.startsWith(root + path.sep) && (abs === EXPORTS_DIR || abs.startsWith(EXPORTS_DIR + path.sep))) { excluded.count++; if (excluded.sample.length < 50) excluded.sample.push(rel); return; }
    let st;
    try { st = fs.lstatSync(abs); } catch (_) { exportFail('KNOWLEDGE_MISSING', '知识文件不存在：' + rel); }
    if (!st.isFile()) exportFail('KNOWLEDGE_NOT_FILE', '知识路径不是普通文件（不支持符号链接/目录）：' + rel);
    if (st.size > EXPORT_MAX_FILE_BYTES) exportFail('KNOWLEDGE_TOO_LARGE', '单个知识文件超过 64 MiB：' + rel);
    bytes += st.size;
    if (list.length + 1 > EXPORT_MAX_FILES || bytes > EXPORT_MAX_BYTES) exportFail('KNOWLEDGE_TOO_LARGE', '知识文件超过 ' + EXPORT_MAX_FILES + ' 个或 200 MiB，请减少后重试');
    seen.add(rel); list.push({ path: rel, size: st.size, abs });
  });
  return { list, bytes, excluded };
}
function exportBundle(bundleId, knowledge, options) {
  options = options || {};
  const id = strictBundleId(bundleId);
  if (!id) exportFail('INVALID_BUNDLE', 'bundleId 只能包含字母、数字、点、下划线、短横线');
  // 归档文件名与 bundleId 不同名：优先用客户端给的 jsonFile，其次 <id>.json，最后扫描匹配 bundle.id。
  let jsonPath = null;
  if (options.jsonFile !== undefined && options.jsonFile !== null && options.jsonFile !== '') {
    const name = strictHistoryName(options.jsonFile, 'json');
    jsonPath = name ? resolveInside(HISTORY_DIR, name) : null;
    if (!jsonPath) exportFail('INVALID_BUNDLE', '归档文件名无效');
    if (!fs.existsSync(jsonPath)) exportFail('ARCHIVE_NOT_FOUND', '归档 JSON 不存在：historylog/' + name, 404);
  } else {
    const direct = resolveInside(HISTORY_DIR, id + '.json');
    if (direct && fs.existsSync(direct)) jsonPath = direct;
    else if (fs.existsSync(HISTORY_DIR)) {
      const names = fs.readdirSync(HISTORY_DIR).filter(n => /\.json$/i.test(n)).sort().reverse().slice(0, 5000);
      for (const n of names) {
        const p = resolveInside(HISTORY_DIR, n);
        if (!p) continue;
        try { const j = JSON.parse(fs.readFileSync(p, 'utf-8')); if (j && j.bundle && j.bundle.id === id) { jsonPath = p; break; } } catch (_) {}
      }
    }
    if (!jsonPath) exportFail('ARCHIVE_NOT_FOUND', '找不到 bundleId 对应的归档 JSON：' + id, 404);
  }
  let json;
  try { json = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')); } catch (_) { exportFail('BAD_ARCHIVE', '归档 JSON 无法解析'); }
  if (!json || json.schema !== DeckFramework.SCHEMA || !json.bundle || json.bundle.id !== id) exportFail('BAD_ARCHIVE', '不是本工具的 vcsop-content-framework/1 归档，或 bundleId 不一致');
  const kb = collectExportKnowledge(knowledge, options.knowledgeRoot);
  const render = typeof options.render === 'function' ? options.render : DeckFramework.renderContentFrameworkMd;
  const md = render(json);
  if (!md || typeof md !== 'string') exportFail('RENDER_FAILED', '无法从归档 JSON 重新生成 md', 500);
  const finalDir = resolveInside(EXPORTS_DIR, id);
  if (!finalDir) exportFail('INVALID_BUNDLE', '导出目录越界');
  fs.mkdirSync(EXPORTS_DIR, { recursive: true });
  const staging = path.join(EXPORTS_DIR, '.staging-' + process.pid + '-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'));
  try {
    fs.mkdirSync(staging, { recursive: true });
    writeAtomic(path.join(staging, 'Deck.md'), md);
    const archiveBytes = fs.readFileSync(jsonPath); // 原样复制，不改归档
    writeAtomic(path.join(staging, 'Deck.json'), archiveBytes);
    kb.list.forEach(f => {
      const dst = path.join(staging, 'knowledge', ...f.path.split('/'));
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(f.abs, dst);
    });
    const readme = DeckFramework.renderDeliveryReadme(json, { copied: kb.list.length > 0, knowledgeCount: kb.list.length, knowledgeBytes: kb.bytes, files: json.knowledgeBase && json.knowledgeBase.files || [], zipFile: id + '.zip', excluded: kb.excluded });
    writeAtomic(path.join(staging, 'README.md'), readme);
    const zipEntries = ['Deck.md', 'Deck.json', 'README.md'].map(n => ({ path: n, data: fs.readFileSync(path.join(staging, n)) }))
      .concat(kb.list.map(f => ({ path: 'knowledge/' + f.path, data: fs.readFileSync(path.join(staging, 'knowledge', ...f.path.split('/'))) })));
    writeAtomic(path.join(staging, id + '.zip'), buildStoreZip(zipEntries));
    fs.rmSync(finalDir, { recursive: true, force: true }); // exports/ 可重建，允许替换旧交付包
    fs.renameSync(staging, finalDir);
    return { bundleId: id, dir: finalDir, mdPath: path.join(finalDir, 'Deck.md'), jsonPath: path.join(finalDir, 'Deck.json'),
      readmePath: path.join(finalDir, 'README.md'), zipPath: path.join(finalDir, id + '.zip'), mdText: md,
      knowledge: { count: kb.list.length, bytes: kb.bytes, files: kb.list.map(f => ({ path: f.path, size: f.size })), excluded: kb.excluded } };
  } catch (e) {
    try { fs.rmSync(staging, { recursive: true, force: true }); } catch (_) {}
    throw e;
  }
}
function resolveExportDir(bundleId) {
  const id = strictBundleId(bundleId);
  const dir = id ? resolveInside(EXPORTS_DIR, id) : null;
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) exportFail('EXPORT_NOT_FOUND', '交付包尚未生成', 404);
  return dir;
}
// 打开导出目录：Obsidian/VS Code webview 内由服务端调用系统文件管理器（D9-A 第 3 条）。
function revealExportDir(bundleId) {
  const dir = resolveExportDir(bundleId);
  const cp = require('child_process');
  const cmd = process.platform === 'win32' ? 'explorer' : (process.platform === 'darwin' ? 'open' : 'xdg-open');
  const args = process.platform === 'win32' ? [dir] : [dir];
  const child = cp.spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false });
  if (child && child.unref) child.unref();
  return dir;
}

function strictHistoryName(name, ext) {
  if (typeof name !== 'string' || name.length > 200 || !name.toLowerCase().endsWith('.' + ext)) return null;
  if (/[\/\\:*?"<>|\x00-\x1f\x7f]/.test(name) || /^[.\s]/.test(name) || /[.\s]$/.test(name)) return null;
  return name;
}
function commitPairNoClobber(tmp, final) {
  try { fs.linkSync(tmp, final); return; }
  catch (e) {
    if (e.code === 'EEXIST') throw e;
    // Windows SMB 共享不支持硬链接时返回 EINVAL；退回 wx 独占创建，不覆盖已有文件。
    if (['EPERM', 'ENOSYS', 'EXDEV', 'EOPNOTSUPP', 'EINVAL'].indexOf(e.code) < 0) throw e;
  }
  const fd = fs.openSync(final, 'wx');
  try { fs.writeFileSync(fd, fs.readFileSync(tmp)); fs.fsyncSync(fd); }
  catch (e) { fs.closeSync(fd); try { fs.unlinkSync(final); } catch (_) {} throw e; }
  fs.closeSync(fd);
}
function savePair(dir, mdName, mdContent, jsonName, jsonContent, bundleId) {
  const mdPath = resolveInside(dir, mdName), jsonPath = resolveInside(dir, jsonName);
  const fail = (code, message) => { const e = new Error(message || code); e.code = code; throw e; };
  if (!strictHistoryName(mdName, 'md') || !strictHistoryName(jsonName, 'json') || !mdPath || !jsonPath) fail('INVALID_NAME', '文件名必须恰好是一个 .md 和一个 .json，禁止路径');
  if (mdName.replace(/\.md$/i, '').replace(/\.json$/i, '') !== jsonName.replace(/\.json$/i, '') || mdPath.toLowerCase() === jsonPath.toLowerCase()) fail('INVALID_NAME', 'md/json 必须是同一基名的两个不同文件');
  if (!bundleId || typeof bundleId !== 'string' || bundleId.length > 200) fail('MISSING_BUNDLE', '缺少 bundleId');
  // 同名是主键级冲突，先于坏 JSON/大小预检返回 409；不读取或覆盖已有文件。
  if (fs.existsSync(mdPath) || fs.existsSync(jsonPath)) fail('FILE_EXISTS', '同名文件已存在');
  if (Buffer.byteLength(mdContent || '') > 4 * 1024 * 1024 || Buffer.byteLength(jsonContent || '') > 4 * 1024 * 1024) fail('PAIR_TOO_LARGE', '每个文件不得超过 4 MiB');
  let parsed;
  try { parsed = JSON.parse(jsonContent); } catch (_) { fail('BAD_JSON', 'JSON 文件解析失败'); }
  if (!parsed || !parsed.bundle || parsed.bundle.id !== bundleId || parsed.bundle.mdFile !== mdName || parsed.bundle.jsonFile !== jsonName) fail('BUNDLE_MISMATCH', 'md/json 文件名或 bundleId 不一致');
  if (mdContent.indexOf(bundleId) < 0) fail('MD_BUNDLE_MISMATCH', 'md 中缺少 bundleId');
  fs.mkdirSync(dir, { recursive: true });
  const token = '.pair-' + process.pid + '-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex');
  const tmpMd = path.join(dir, token + '.md.tmp'), tmpJson = path.join(dir, token + '.json.tmp');
  let committedMd = false, committedJson = false, cleanupError = null;
  try {
    writeAtomic(tmpMd, mdContent || '');
    writeAtomic(tmpJson, jsonContent || '');
    if (pairTestHook) pairTestHook('beforeCommit');
    commitPairNoClobber(tmpMd, mdPath); committedMd = true;
    if (pairTestHook) pairTestHook('afterMd');
    commitPairNoClobber(tmpJson, jsonPath); committedJson = true;
    historyTextCache = new Map();
    return { success: true, bundleId, mdFile: mdName, jsonFile: jsonName };
  } catch (e) {
    if (committedJson) { try { fs.unlinkSync(jsonPath); } catch (x) { cleanupError = x; } }
    if (committedMd) { try { fs.unlinkSync(mdPath); } catch (x) { cleanupError = x; } }
    if (cleanupError) logError('[historylog/pair] rollback failed:', cleanupError.message, 'bundleId:', bundleId);
    if (e.code === 'EEXIST') e.code = 'FILE_EXISTS';
    e.rollbackOk = !cleanupError;
    throw e;
  } finally {
    try { fs.unlinkSync(tmpMd); } catch (_) {}
    try { fs.unlinkSync(tmpJson); } catch (_) {}
    todoFilesIndexDirty = true;
  }
}

// ---------- 索引缓存（B3）：目录 mtime 变化才重建；写入后置 dirty ----------
let todoFilesIndex = { dirMtimeMs: -1, files: [], at: 0 };
let todoFilesIndexDirty = true;
const FILES_INDEX_TTL_MS = 1000;
const LARGE_DIR_WARN = 5000;
let historyTextCache = new Map();
const HISTORY_CACHE_MAX = 5000;
const HISTORY_INLINE_MAX_BYTES = 2 * 1024 * 1024;

// Deck 用途 → Library 正文目录（H3-A）。角色值/界面标签不变，目录只是投影；改名只改这里。
const LIBRARY_ROLE_DIRS = { llmInstruction: 'llm-instructions', rule: 'rules', general: 'general', fragment: 'snippets' };
const LIBRARY_DIR_ORDER = ['llm-instructions', 'rules', 'general', 'snippets'];
function libraryDirForRole(role) { return LIBRARY_ROLE_DIRS[role] || 'general'; }
// 解析模板引用：./library/<dir>/<名>.md、library/<dir>/<名>.md、旧 ./prompt/template/<名>.md 或裸文件名
function splitTemplateRef(ref) {
  let name = String(ref || '').replace(/\\/g, '/').replace(/^\.\//, '');
  let m = name.match(/^library\/([a-z-]+)\/(.+)$/);
  if (m && LIBRARY_DIR_ORDER.includes(m[1])) return { dir: m[1], file: m[2] };
  m = name.match(/^prompt\/template\/(.+)$/);
  if (m) return { dir: null, file: m[1] };
  return { dir: null, file: name };
}
function findTemplateFile(file) {
  for (const d of LIBRARY_DIR_ORDER) {
    const p = resolveInside(path.join(PROMPT_DIR, d), file);
    if (p && fs.existsSync(p)) return { dir: d, path: p };
  }
  return null;
}

// ===== 2026-12-24：数据目录（文件系统）与系统服务分离 =====
function isInsidePath(child, parent) {
  const r = path.relative(parent, child);
  return r === '' || (!r.startsWith('..' + path.sep) && r !== '..' && !path.isAbsolute(r));
}
// config.json 的 dataDir：空 = 默认（网页端为项目根）；相对路径按 DATA_BASE_DIR 解析，绝对路径原样。
function dataDirSetting() {
  const v = readProjectConfig().dataDir;
  return typeof v === 'string' ? v.trim() : '';
}
// 实际数据根 = <数据目录>/vcsop
function computeWorkDirFrom(dataBase, dataDir) {
  const base = path.resolve(dataBase, dataDir || '.');
  return path.join(base, 'vcsop');
}
function computeDefaultWorkDir() {
  if (process.env.MD2MIND_WORK_DIR) return path.resolve(process.env.MD2MIND_WORK_DIR);
  return computeWorkDirFrom(DATA_BASE_DIR, dataDirSetting());
}
// 写探测：目录不存在则创建；创建或写入失败（EACCES/EPERM/EROFS）给出可操作的错误文案。
function probeWritable(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.vcsop-write-test-' + process.pid + '-' + Date.now());
    fs.writeFileSync(probe, '');
    fs.unlinkSync(probe);
  } catch (err) {
    const e = new Error('数据目录不可写：' + dir + '。请在设置中修改“数据目录”（Obsidian 设置页 / VS Code 侧边栏“选择…” / 网页“设置 → 配置”），或把项目放到可写位置。VCSOP 不会修改或删除已有文件夹。原因：' + (err && err.code ? err.code : String(err && err.message || err)));
    e.code = 'DATA_DIR_NOT_WRITABLE';
    throw e;
  }
}
// 解析 Git index（v2/v3）中的路径；v4 前缀压缩不解析（返回空数组，只少一层保护，不影响启动）。
function parseGitIndexPaths(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12 || buf.toString('ascii', 0, 4) !== 'DIRC') return [];
  const ver = buf.readUInt32BE(4);
  if (ver < 2 || ver > 3) return [];
  const n = buf.readUInt32BE(8);
  const out = [];
  let off = 12;
  for (let i = 0; i < n && off + 62 <= buf.length; i++) {
    const flags = buf.readUInt16BE(off + 60);
    const nameLen = flags & 0xfff;
    const start = off + 62;
    const end = nameLen < 0xfff ? start + nameLen : buf.indexOf(0, start);
    if (end < 0 || end > buf.length) break;
    out.push(buf.toString('utf8', start, end));
    const len = (nameLen < 0xfff ? nameLen : end - start) + 1;
    off += Math.ceil((62 + len) / 8) * 8;
  }
  return out;
}
// Git 防护（K3 重大 Bug 级）：数据目录内必须自我忽略；位于插件包内或已被 Git 跟踪时拒绝启动。
function checkDataDirSafety(workDir, baseDir) {
  const base = baseDir ? path.resolve(baseDir) : BASE_DIR;
  const errors = [];
  const isPackageRoot = fs.existsSync(path.join(base, 'manifest.json')) || fs.existsSync(path.join(base, 'extension.js'));
  if (isPackageRoot && isInsidePath(workDir, base)) {
    errors.push('数据目录位于插件安装目录内：' + workDir + '（升级插件会删除旧包目录）。请在设置中把“数据目录”改到 Vault / 工作区下的其他位置。');
  }
  let repo = path.resolve(workDir);
  if (!fs.existsSync(repo)) repo = path.dirname(repo);
  let gitRoot = null;
  for (;;) {
    if (fs.existsSync(path.join(repo, '.git'))) { gitRoot = repo; break; }
    const up = path.dirname(repo);
    if (up === repo) break;
    repo = up;
  }
  if (gitRoot) {
    const rel = path.relative(gitRoot, path.resolve(workDir)).split(path.sep).join('/');
    const indexFile = path.join(gitRoot, '.git', 'index');
    if (rel && !rel.startsWith('..') && fs.existsSync(indexFile)) {
      try {
        const tracked = parseGitIndexPaths(fs.readFileSync(indexFile)).filter(p => p === rel || p.startsWith(rel + '/'));
        if (tracked.length) {
          errors.push('数据文件已被 Git 跟踪（' + tracked.slice(0, 5).join('、') + (tracked.length > 5 ? ' 等 ' + tracked.length + ' 个' : '') + '）：升级/提交可能覆盖你的数据。请把这些文件移出仓库，或在仓库中执行 git rm --cached 取消跟踪后再启动。');
        }
      } catch (_) { /* 读不到 index 时跳过该检查 */ }
    }
  }
  return errors;
}
function ensureDataProtection(workDir) {
  const gi = path.join(workDir, '.gitignore');
  let ok = false;
  try {
    if (fs.existsSync(gi)) ok = fs.readFileSync(gi, 'utf8').split(/\r?\n/).some(l => l.trim() === '*');
  } catch (_) { ok = false; }
  if (!ok) fs.writeFileSync(gi, '*\n');
  return gi;
}
function sha256File(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }
// ===== 框架管理（2026-12-24）：运行时目录 + 来源徽标 + 卡片信息覆盖 + 分组/标签配置 =====
// D3-A：不再读取手写的 index.json；/api/frameworks/index.json 由本模块按各框架 framework.json 即时生成（单一来源）。
// D2-A：卡片信息（名称/描述/标签/适用场景/默认变体）编辑后只写 <框架目录>/meta.json 覆盖值，framework.json 不动，
//       因此“内置”徽标保持内置；来源 = framework.json 与 seed.json 记录的内置校验值比对。
function readJsonSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (_) { return null; }
}
function frameworkRoot() { return path.join(WORK_DIR, 'frameworks'); }
function seedInfo() {
  const seed = readJsonSafe(path.join(WORK_DIR, 'seed.json')) || {};
  return { version: seed.version || '', files: seed.files && typeof seed.files === 'object' ? seed.files : {},
    versions: seed.versions && typeof seed.versions === 'object' ? seed.versions : {} };
}
function countSkeleton(n) {
  let nodes = 0, maxDepth = 0;
  const walk = (x, d) => {
    if (!x || typeof x !== 'object') return;
    nodes++; if (d > maxDepth) maxDepth = d;
    (Array.isArray(x.children) ? x.children : []).forEach(c => walk(c, d + 1));
  };
  walk(n, 0);
  return { nodes, maxDepth };
}
function strList(v, max) {
  if (!Array.isArray(v)) return [];
  const out = [], seen = new Set();
  for (const x of v) {
    const s = String(x == null ? '' : x).trim().slice(0, 60);
    if (!s || seen.has(s)) continue;
    seen.add(s); out.push(s);
    if (out.length >= (max || 30)) break;
  }
  return out;
}
// 框架元信息是短标签，沿用既有 trim/去重规则；第 17 批取消 60 字截断，不静默截断内容。
function frameworkTextList(v) {
  if (!Array.isArray(v)) return [];
  return Array.from(new Set(v.map(x => String(x == null ? '' : x).trim()).filter(Boolean)));
}
function validFrameworkDirName(name) { return typeof name === 'string' && name && name !== '.' && name !== '..' && !/[\\/]/.test(name) && !/[\x00-\x1f]/.test(name); }
// 扫描 <WORK_DIR>/frameworks/<id>/framework.json（每个子目录一个框架）
function buildFrameworkCatalog() {
  const root = frameworkRoot();
  const seed = seedInfo();
  const out = [];
  let dirs = [];
  try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort(); } catch (_) { return { version: seed.version, frameworks: out }; }
  for (const name of dirs) {
    if (name.startsWith('.') || name.startsWith('_') || !validFrameworkDirName(name)) continue;
    const fwFile = path.join(root, name, 'framework.json');
    if (!fs.existsSync(fwFile)) continue;
    const f = readJsonSafe(fwFile);
    if (!f || typeof f !== 'object') continue;
    const id = typeof f.id === 'string' && f.id ? f.id : name;
    const rel = 'frameworks/' + name + '/framework.json';
    const meta = readJsonSafe(path.join(root, name, 'meta.json')) || {};
    let source = 'custom';
    if (seed.files[rel]) source = sha256File(fwFile) === seed.files[rel] ? 'builtin' : 'builtin-modified';
    const c = countSkeleton(f.skeleton);
    const variants = (Array.isArray(f.variants) ? f.variants : []).filter(v => v && v.id).map(v => ({ id: String(v.id), name: String(v.name || v.id) }));
    const pick = (key, def) => (meta[key] !== undefined ? meta[key] : def);
    out.push({
      id, dir: name, path: rel, dirPath: 'vcsop/frameworks/' + name + '/', kind: f.kind || 'mindmap',
      name: String(pick('name', f.name || id)),
      description: String(pick('description', f.description || '')),
      tags: frameworkTextList(pick('tags', f.tags)),
      useCases: frameworkTextList(pick('useCases', f.useCases)),
      nodeCount: c.nodes, maxDepth: c.maxDepth, variants,
      defaultVariant: variants.some(v => v.id === meta.defaultVariant) ? meta.defaultVariant : '',
      hasOutline: fs.existsSync(path.join(root, name, 'outline.md')),
      source, seedVersion: seed.files[rel] ? seed.version : '',
      favorite: meta.favorite === true, disabled: meta.disabled === true,
      overridden: ['name', 'description', 'tags', 'useCases', 'defaultVariant'].some(k => meta[k] !== undefined)
    });
  }
  return { version: seed.version, frameworks: out };
}
// 兼容旧客户端：/api/frameworks/index.json 结构不变，内容由目录即时生成
function frameworkIndexFromCatalog(catalog) {
  return {
    schema: 'vcsop-framework-index/1', generated: true, version: catalog.version,
    frameworks: catalog.frameworks.filter(f => f.kind === 'mindmap').map(f => ({
      id: f.id, name: f.name, kind: f.kind,
      nodeCount: f.nodeCount, maxDepth: f.maxDepth,
      tags: f.tags, path: f.path
    }))
  };
}
function findFramework(id) {
  const hit = buildFrameworkCatalog().frameworks.find(f => f.id === id);
  if (!hit) { const e = new Error('框架不存在：' + id); e.status = 404; throw e; }
  return hit;
}
function updateFrameworkMeta(id, patch) {
  const fw = findFramework(id);
  const metaPath = path.join(frameworkRoot(), fw.dir, 'meta.json');
  const meta = readJsonSafe(metaPath) || {};
  if (patch.reset === true) {
    for (const k of ['name', 'description', 'tags', 'useCases', 'defaultVariant']) delete meta[k];
  }
  if (typeof patch.favorite === 'boolean') meta.favorite = patch.favorite;
  if (typeof patch.disabled === 'boolean') meta.disabled = patch.disabled;
  const reject = msg => { const e = new Error(msg); e.status = 400; throw e; };
  if (patch.name !== undefined && typeof patch.name !== 'string') reject('名称必须是文本');
  if (patch.description !== undefined && typeof patch.description !== 'string') reject('描述必须是文本');
  for (const k of ['tags', 'useCases']) {
    if (patch[k] !== undefined && (!Array.isArray(patch[k]) || patch[k].some(x => typeof x !== 'string'))) reject('框架列表 ' + k + ' 必须是逐项文本');
  }
  if (typeof patch.name === 'string') { if (!patch.name.trim()) reject('名称不能为空'); meta.name = patch.name; }
  if (typeof patch.description === 'string') meta.description = patch.description;
  // 标签/适用场景沿用既有 trim/去重（不是提示词正文）；只更新实际提交的字段。
  for (const k of ['tags', 'useCases']) if (Array.isArray(patch[k])) meta[k] = frameworkTextList(patch[k]);
  if (typeof patch.defaultVariant === 'string') {
    const v = patch.defaultVariant.trim();
    if (v && !fw.variants.some(x => x.id === v)) { const e = new Error('默认变体不存在：' + v); e.status = 400; throw e; }
    if (v) meta.defaultVariant = v; else delete meta.defaultVariant;
  }
  const INFO_KEYS = ['name', 'description', 'tags', 'useCases', 'defaultVariant'];
  const hasAny = ['favorite', 'disabled'].some(k => typeof patch[k] === 'boolean') || INFO_KEYS.some(k => meta[k] !== undefined) || patch.reset === true;
  if (!hasAny) { const e = new Error('没有可保存的字段'); e.status = 400; throw e; }
  if (fs.existsSync(metaPath)) createBackup(metaPath, path.join(WORK_DIR, 'backups', 'frameworks'), 'meta');
  writeAtomic(metaPath, JSON.stringify(meta, null, 2) + '\n');
  return meta;
}
// ---------- 框架分组&标签配置（vcsop/frameworks/framework-config.json） ----------
function defaultFrameworkConfig() {
  return {
    schema: 'vcsop-framework-config/1',
    groups: [
      { id: 'general', name: '通用与汇报', tags: ['通用', '汇报', '演示', '方案'], ids: ['generic'] },
      { id: 'research', name: '研究', tags: ['研究', '学术', '论文', '文献', '阅读', '科研'], ids: ['academic-research', 'paper-reading', 'book-reading'] }
    ],
    tags: ['通用', '汇报', '项目', '方案', '学术研究', '研究设计', '开题', '论文', '研究方法', '文献阅读', '论文拆解', '文献综述', '批判性阅读', '书籍拆解', '读书笔记', '理论框架', '读书报告'],
    sources: [
      { id: 'builtin', name: '内置' },
      { id: 'builtin-modified', name: '内置·已修改' },
      { id: 'custom', name: '自定义' },
      { id: 'missing', name: '文件缺失' }
    ],
    display: { showDisabled: false, perRow: 3, previewWidth: 40 }
  };
}
function normalizeFrameworkConfig(raw) {
  const def = defaultFrameworkConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const cfg = Object.assign(def, {});
  if (Array.isArray(raw.groups)) {
    const seen = new Set();
    cfg.groups = raw.groups.map((g, i) => {
      const id = String((g && g.id) || '').trim() || ('group-' + (i + 1));
      const name = String((g && g.name) || '').trim().slice(0, 40) || ('分组' + (i + 1));
      return { id: seen.has(id) ? id + '-' + (i + 1) : id, name, tags: strList(g && g.tags, 30), ids: strList(g && g.ids, 50) };
    });
    cfg.groups.forEach(g => seen.add(g.id));
  }
  if (Array.isArray(raw.tags)) cfg.tags = strList(raw.tags, 200);
  const SOURCE_IDS = ['builtin', 'builtin-modified', 'custom', 'missing'];
  if (Array.isArray(raw.sources)) {
    const byId = new Map(raw.sources.map(s => [s && s.id, s]));
    cfg.sources = SOURCE_IDS.map(id => ({ id, name: String((byId.get(id) && byId.get(id).name) || '').trim().slice(0, 20) || def.sources.find(s => s.id === id).name }));
  }
  if (raw.display && typeof raw.display === 'object') {
    cfg.display = {
      showDisabled: raw.display.showDisabled === true,
      perRow: [2, 3, 4].includes(Number(raw.display.perRow)) ? Number(raw.display.perRow) : 3,
      previewWidth: Math.max(25, Math.min(60, Number(raw.display.previewWidth) || 40))
    };
  }
  cfg.schema = 'vcsop-framework-config/1';
  return cfg;
}
function frameworkConfigPath() { return path.join(frameworkRoot(), 'framework-config.json'); }
function readFrameworkConfig() {
  const raw = readJsonSafe(frameworkConfigPath());
  return raw ? normalizeFrameworkConfig(raw) : defaultFrameworkConfig();
}
function saveFrameworkConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { const e = new Error('配置格式错误'); e.status = 400; throw e; }
  const cfg = normalizeFrameworkConfig(raw);
  fs.mkdirSync(frameworkRoot(), { recursive: true });
  const file = frameworkConfigPath();
  if (fs.existsSync(file)) createBackup(file);
  writeAtomic(file, JSON.stringify(cfg, null, 2) + '\n');
  return cfg;
}
// ---------- DeckScript（阶段 B：面向对象内容提示词，2026-12-25） ----------
// 存储（Q10，固定在数据目录内，三端一致；与“面向对象脚本工作目录”无关）：
//   <数据目录>/vcsop/deckscript/scenarios/<id>.json  一个场景一个文件
//   <数据目录>/vcsop/deckscript/scenario-config.json 场景库分组 / 标签 / 来源 / 显示
//   修改前备份到 backups/deckscript/<原名>.<时间戳>.<reason>.bak
// 生成的 b 写到 deckscriptRoot()（config.json 的 deckScriptDir，默认 <数据目录>/vcsop/deckscript/）。
function deckscriptDefaultRoot() { return path.join(WORK_DIR, 'deckscript'); }
function deckscriptRoot() {
  const cfg = readProjectConfig();
  const v = typeof cfg.deckScriptDir === 'string' ? cfg.deckScriptDir.trim() : '';
  const def = deckscriptDefaultRoot();
  if (!v) return { configured: '', root: def, defaultRoot: def };
  return { configured: v, root: path.resolve(WORK_DIR, v), defaultRoot: def };
}
// 2026-12-27 第 7 轮 Bug 1：Slide 输入脚本（c）默认目录（设置 → 配置 →“Slide 输入脚本目录”）。
// config.json 的 slideScriptDir；2026-12-28 第 12 批（Q18）：留空 = 跟随 DeckScript 生成的 c 目录（vcsop/deckscript/history/c/）。
function slideScriptRoot() {
  const cfg = readProjectConfig();
  const v = typeof cfg.slideScriptDir === 'string' ? cfg.slideScriptDir.trim() : '';
  const d = deckscriptRoot();
  const cdir = deckHistoryDir('c');
  if (!v) {
    try { fs.mkdirSync(cdir, { recursive: true }); } catch (_) { /* Slide 打开时会提示目录不存在 */ }
    return { configured: '', root: cdir, defaultRoot: cdir, followsDeckScript: true };
  }
  return { configured: v, root: path.resolve(WORK_DIR, v), defaultRoot: cdir, followsDeckScript: false };
}
function slideScriptInfo() {
  const r = slideScriptRoot();
  let exists = false;
  try { exists = fs.statSync(r.root).isDirectory(); } catch (_) {}
  return { configured: r.configured, root: r.root.replace(/\\/g, '/'), defaultRoot: r.defaultRoot.replace(/\\/g, '/'), exists,
    isDefault: !r.configured, followsDeckScript: r.followsDeckScript };
}
function scenarioRoot() { return path.join(deckscriptDefaultRoot(), 'scenarios'); }
function scenarioConfigPath() { return path.join(deckscriptDefaultRoot(), 'scenario-config.json'); }
// ---------- 2026-12-28 第 12 批（3.2/3.3）：DeckScript 生成记录分区（与 scenarios/ 一样固定在数据目录，不随 deckScriptDir 自定义移动） ----------
//   vcsop/deckscript/history/runs/<runId>.json     一次“生成 b”的记录（3.5：场景 / 源文件 / 选项 / 覆盖 / 输出 / c）
//   vcsop/deckscript/history/b/<runId>/*.md        面向对象内容提示词 b（单份 / part 1..N / -assemble）
//   vcsop/deckscript/history/c/<runId>/*.md        大模型生成的面向对象内容脚本 c（Q14 手动保存）
//   vcsop/deckscript/history/llm/*.md              kind = deck-c 的调用记录（含“## 响应全文”）
// Prompt 侧：vcsop/historylog/ 根（Builder / Deck 规则栈）、a/（全量内容脚本 a）、llm/（deck-a 调用）、trial/（测试连接 / 试调用）、voice2md/（转写报告）
function deckHistoryRoot() { return path.join(deckscriptDefaultRoot(), 'history'); }
function deckHistoryDir(kind) { return path.join(deckHistoryRoot(), kind); }
const deckCTaskStore = DeckCTasks.createStore({ getRoot: () => deckHistoryDir('c-tasks') });
function updateDeckCTask(id, patch) { if (!id || !DeckCTasks.VALID_ID.test(String(id))) return null; try { return deckCTaskStore.update(id, patch); } catch (_) { return null; } }
// 调用记录目录按任务类型分（voice2md/llm-jobs.js 注入）：deck-a → historylog/llm；deck-c → deckscript/history/llm；其它（trial / 试调用）→ historylog/trial
function llmRecordDirFor(kind) {
  const k = String(kind || '');
  if (k === 'deck-a') return path.join(HISTORY_DIR, 'llm');
  if (k === 'deck-c') return deckHistoryDir('llm');
  return path.join(HISTORY_DIR, 'trial');
}
const RUN_ID_RE = /^[0-9A-Za-z][0-9A-Za-z._-]{0,120}$/;
function validRunId(id) { return typeof id === 'string' && RUN_ID_RE.test(id) && id.indexOf('..') === -1; }
function newRunId(stamp) { return (stamp || DeckScriptGen.stampNow(new Date())) + '-' + crypto.randomBytes(3).toString('hex'); }
// 相对数据目录的路径（数据目录外保留绝对路径，仅用于记录与显示）
function dataRel(abs) {
  const r = path.relative(DATA_ROOT, path.resolve(String(abs || '')));
  if (!r || path.isAbsolute(r) || r === '..' || r.startsWith('..' + path.sep)) return String(abs || '').replace(/\\/g, '/');
  return r.replace(/\\/g, '/');
}
function sha256File(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }
function runJsonPath(id) { return path.join(deckHistoryDir('runs'), id + '.json'); }
function readRunRecord(id) {
  if (!validRunId(id)) return null;
  try { const j = JSON.parse(fs.readFileSync(runJsonPath(id), 'utf-8')); return j && typeof j === 'object' ? j : null; } catch (_) { return null; }
}
function writeRunRecord(run) { writeAtomic(runJsonPath(run.id), JSON.stringify(run, null, 2) + '\n'); return run; }
// 2026-12-28 第 14+15 批：为一份 c.md 生成同名 .html（与 md 同目录；同名不覆盖，加 -2）；返回写出的文件信息
function writeChtmlFor(dir, mdName, mdText, meta, options) {
  const opts = DeckHtml.normalizeHtmlOptions(options);
  const html = DeckHtml.renderDeckHtml({ md: mdText, title: meta && meta.title, meta: meta, options: opts });
  const name0 = DeckHtml.htmlFileName(mdName);
  let target = path.join(dir, name0); let n = 2;
  while (fs.existsSync(target)) { target = path.join(dir, name0.replace(/\.html$/i, '') + '-' + n + '.html'); n++; }
  const tmp = target + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, html);
  fs.renameSync(tmp, target);
  return { file: path.basename(target), name: path.basename(target), path: target.replace(/\\/g, '/'), rel: dataRel(target), bytes: Buffer.byteLength(html, 'utf8'), rendererVersion: DeckHtml.RENDERER_VERSION, font: opts.font, options: opts, savedAt: new Date().toISOString() };
}
function cHtmlRecord(info) { return { file: info.name, rel: info.rel, bytes: info.bytes, rendererVersion: info.rendererVersion, font: info.font, createdAt: info.savedAt }; }
function cHtmlMeta(run, mdName) {
  return { toolVersion: run.toolVersion || readAppVersion(), model: String((run.c && run.c.actualModel) || ''), createdAt: new Date().toISOString(), source: String(mdName || ((run.c && run.c.savedFile) ? path.basename(String(run.c.savedFile)) : '')) };
}
function listRunRecords() {
  let names = [];
  try { names = fs.readdirSync(deckHistoryDir('runs')).filter(n => n.endsWith('.json')); } catch (_) { return []; }
  const out = [];
  for (const n of names) { const r = readRunRecord(n.replace(/\.json$/, '')); if (r) out.push(r); }
  out.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return out;
}
// 调用记录头部字段（“- 账户：…”“- 模型：请求 A → 实际 B”“- 状态：…”“- 字符：输入 N · 输出 M”“- 时间：a → b（N 秒）”）
function parseLlmRecordHead(text) {
  const grab = re => { const m = re.exec(text); return m ? m[1].trim() : ''; };
  const model = grab(/^- 模型：请求 (.*?)(?: → 实际 (.*))?$/m);
  const mm = /^- 模型：请求 (.*?)(?: → 实际 (.*))?$/m.exec(text);
  const chars = /^- 字符：输入 (\d+) · 输出 (\d+)/m.exec(text);
  const dur = /^- 时间：.*?（(\d+) 秒）/m.exec(text);
  const task = /^- 任务：(.*?)（(.*?)）/m.exec(text);
  const time = grab(/^- 时间：(\S+?) →/m);
  const created = time ? Date.parse(time) : NaN;
  return {
    task: task ? task[1].trim() : '', taskKind: task ? task[2].trim() : '',
    account: grab(/^- 账户：(.*)$/m), requestedModel: mm ? mm[1].trim() : model, actualModel: mm && mm[2] ? mm[2].trim() : '',
    status: grab(/^- 状态：(.*)$/m), toolVersion: grab(/^- 工具：(.*)$/m),
    inputChars: chars ? Number(chars[1]) : 0, outputChars: chars ? Number(chars[2]) : 0, durationSec: dur ? Number(dur[1]) : 0,
    createdAt: Number.isFinite(created) ? created : 0
  };
}
// 未保存 c 的文本：从调用记录“## 响应全文”截取（服务端截取，不在数据里复制正文）
function extractRecordResponse(text) {
  const s = String(text || '').replace(/\r\n/g, '\n');
  const i = s.indexOf('\n## 响应全文\n');
  if (i < 0) return '';
  let body = s.slice(i + '\n## 响应全文\n'.length);
  body = body.replace(/^\n+/, '').replace(/\n+$/, '');
  return body === '（无响应）' ? '' : body;
}
// 按绝对路径把文件/文件夹移到目标（跨盘时复制后删除）
function movePath(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  let n = 2; let target = dst;
  while (fs.existsSync(target)) { const ext = path.extname(dst); target = dst.slice(0, dst.length - ext.length) + '-' + n + ext; n++; }
  try { fs.renameSync(src, target); } catch (_) { fs.cpSync(src, target, { recursive: true }); fs.rmSync(src, { recursive: true, force: true }); }
  return target;
}
// 记录视图（runs / 文件 / 调用记录共用）：类型、场景、c 状态、时间、搜索
function runOverrides(run) {
  const ov = Array.isArray(run.overrides) ? run.overrides : [];
  const L = DeckScriptGen.OV_LABELS || {};
  return { keys: ov.slice(), labels: ov.map(k => L[k] || k) };
}
// 本次覆盖原值（生成记录“复用本次配置”回填用）：只收 16 项内容策略 + depth / notes / durationMin，值截断
function pickOverrides(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  const keys = [].concat(DeckScriptGen.POLICY_KEYS || [], ['depth', 'notes', 'durationMin']);
  keys.forEach(k => {
    if (!Object.prototype.hasOwnProperty.call(src, k) || src[k] == null) return;
    const v = src[k];
    if (Array.isArray(v)) out[k] = v.slice(0, 60).map(x => String(x == null ? '' : x).slice(0, 2000));
    else out[k] = String(v).slice(0, 4000);
  });
  return out;
}
function runCSaved(run) { return !!(run && run.c && run.c.savedFile); }
const CTASK_STATUSES = ['queued', 'running', 'done', 'error', 'cancelled', 'interrupted'];
function cTaskStatus(t, hasSaved) { return !t ? (hasSaved ? 'saved' : 'none') : (hasSaved || t.savedFile ? 'saved' : t.status === 'done' ? 'unsaved' : t.status); }
function runCStatus(run) { return run && run.cTask ? run.cTask.cStatus : (!run || !run.c ? 'none' : (runCSaved(run) ? 'saved' : 'unsaved')); }
// 第16批：旧 run 记录保持原样，仅在读取时合并同 runId 的最新任务。
// 草稿只进实时生成，不能伪装成 history/c 中的正式文件。
function attachDeckCTasks(runs) {
  const latest = deckCTaskStore.latestByRun();
  runs.forEach(run => {
    let t = latest.get(run.id);
    if (!t) return;
    const saved = runCSaved(run);
    if (saved && DeckCTasks.VALID_ID.test(String(run.c.taskId || ''))) {
      try { t = deckCTaskStore.get(run.c.taskId); } catch (_) { /* 账本归档后仍显示 run.c */ }
    }
    run.cTask = { id: t.id, status: t.status, cStatus: cTaskStatus(t, saved), createdAt: t.createdAt, updatedAt: t.updatedAt,
      parentTaskId: t.parentTaskId, error: t.error || '', reason: t.reason || '', chars: t.chars || 0,
      finishReason: t.finishReason || '', truncated: !!t.truncated, maxTokens: t.maxTokens || null, textRel: t.textRel || '',
      savedFile: t.savedFile || (saved ? run.c.savedFile : ''), savedHtml: t.savedHtml || (saved ? run.c.savedHtml : null) || null, account: t.account, requestedModel: t.requestedModel || '', actualModel: t.actualModel || '', llmRecords: t.llmRecords || [] };
    if (t.savedFile) {
      run.c = Object.assign({}, run.c, { taskId: t.id, savedFile: t.savedFile, savedAt: t.updatedAt, account: t.account,
        requestedModel: t.requestedModel || '', actualModel: t.actualModel || '', status: t.status, savedHtml: t.savedHtml || null });
    }
  });
  return runs;
}
function inRange(time, range) { if (range === 'day1' || range === 'week7') { const span = (range === 'day1' ? 24 : 24 * 7) * 3600 * 1000; return Number(time) >= Date.now() - span; } return true; }
function deckscriptBakDir() { return path.join(BACKUP_ROOT, 'deckscript'); }
function scenarioRel(id) { return 'deckscript/scenarios/' + id + '.json'; }
function validScenarioId(id) { return typeof id === 'string' && /^[a-z0-9][a-z0-9._-]{0,63}$/.test(id); }
// 种子里的场景（内置原文，用于“恢复默认”与来源判断）
function seedScenarioText(id) {
  if (!validScenarioId(id)) return '';
  try { return fs.readFileSync(path.join(seedsDir(), 'deckscript', 'scenarios', id + '.json'), 'utf8'); } catch (_) { return ''; }
}
function scenarioSource(userFile, seedText) {
  if (!seedText) return 'custom';
  try { return fs.readFileSync(userFile, 'utf8').replace(/\r\n/g, '\n') === seedText.replace(/\r\n/g, '\n') ? 'builtin' : 'builtin-modified'; } catch (_) { return 'custom'; }
}
function buildScenarioCatalog() {
  const root = scenarioRoot();
  const out = [];
  let names = [];
  try { names = fs.readdirSync(root).filter(n => /\.json$/i.test(n) && n.toLowerCase() !== 'scenario-config.json').sort(); } catch (_) { return { scenarios: out }; }
  for (const n of names) {
    const file = path.join(root, n);
    const raw = readJsonSafe(file);
    if (!raw || typeof raw !== 'object') continue;
    const sc = DeckScriptGen.normalizeScenario(raw);
    const seedText = seedScenarioText(sc.id);
    out.push(Object.assign(sc, { path: 'vcsop/deckscript/scenarios/' + n, source: scenarioSource(file, seedText), seedAvailable: !!seedText }));
  }
  return { scenarios: out };
}
function findScenario(id) {
  const hit = buildScenarioCatalog().scenarios.find(s => s.id === id);
  if (!hit) { const e = new Error('场景不存在：' + id); e.status = 404; throw e; }
  return hit;
}
function writeScenarioTextFile(file, text, reason) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) createBackup(file, deckscriptBakDir(), reason || 'edit');
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}
function writeScenarioFile(file, data, reason) {
  writeScenarioTextFile(file, JSON.stringify(data, null, 2) + '\n', reason);
}
// 第 17 批：保存只合并本次实际提交的字段；旧值（含未知名、source）原样保留。
// 列表必须为字符串数组，内容不裁剪、不去重、不按标点拆；非法类型明确拒绝，绝不静默转换。
function validateScenarioPatch(raw) {
  const fail = msg => { const e = new Error(msg); e.status = 400; throw e; };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('场景格式错误');
  for (const k of ['name', 'group', 'description', 'notes', 'depth']) {
    if (raw[k] !== undefined && typeof raw[k] !== 'string') fail('场景字段 ' + k + ' 必须是文本');
  }
  for (const [obj, keys] of [[raw.audience, ['roles']], [raw.purpose, ['goal', 'outcome']]]) {
    if (obj === undefined) continue;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) fail('场景对象字段格式错误');
    for (const k of keys) if (obj[k] !== undefined && typeof obj[k] !== 'string') fail('场景字段 ' + k + ' 必须是文本');
  }
  for (const k of ['tags', 'concerns', 'questions', 'narrative', 'focus', 'condense', 'omit', 'keep', 'mustInclude', 'mustExclude', 'evidence', 'highlight', 'checks']) {
    const obj = k === 'concerns' ? raw.audience : raw;
    if (obj === undefined || obj[k] === undefined) continue;
    if (!Array.isArray(obj[k]) || obj[k].some(x => typeof x !== 'string')) fail('场景列表 ' + k + ' 必须是逐行文本');
  }
  for (const k of ['favorite', 'enabled']) if (raw[k] !== undefined && typeof raw[k] !== 'boolean') fail('场景字段 ' + k + ' 必须是布尔值');
  if (raw.output !== undefined) {
    const out = raw.output;
    if (!out || typeof out !== 'object' || Array.isArray(out)) fail('场景输出结构必须是 JSON 对象');
    if (out.mode !== undefined && out.mode !== 'notes' && out.mode !== 'presentation') fail('输出结构 mode 只能是 notes / presentation');
    for (const k of ['chapterLevel', 'pageLevel', 'tocLevel']) if (out[k] !== undefined && ![2, 3, 4, 5, 6].includes(out[k])) fail('输出结构 ' + k + ' 只能是 2–6');
    if (out.finalClosing !== undefined && typeof out.finalClosing !== 'boolean') fail('输出结构 finalClosing 必须是布尔值');
    if (out.parts !== undefined && (!Array.isArray(out.parts) || out.parts.some(p => (typeof p === 'string' ? !p.trim() : (!p || typeof p !== 'object' || Array.isArray(p) || typeof p.title !== 'string' || !p.title.trim() || (p.pages !== undefined && (!Array.isArray(p.pages) || p.pages.some(x => typeof x !== 'string')))))))) fail('输出结构 parts 必须是标题列表，或含 title / pages 的对象列表');
  }
}
function saveScenario(raw, opts) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { const e = new Error('场景格式错误'); e.status = 400; throw e; }
  validateScenarioPatch(raw);
  const targetId = String(raw.id !== undefined ? raw.id : (opts && opts.id != null ? opts.id : ''));
  if (!validScenarioId(targetId)) { const e = new Error('场景 id 只能包含小写字母、数字、点、下划线、短横线'); e.status = 400; throw e; }
  const file = path.join(scenarioRoot(), targetId + '.json');
  const oldRaw = readJsonSafe(file);
  if (opts && opts.create && oldRaw) { const e = new Error('场景 id 已存在：' + raw.id); e.status = 409; throw e; }
  if (!oldRaw && (!String(raw.name == null ? '' : raw.name).trim() || !raw.audience || !String(raw.audience.roles == null ? '' : raw.audience.roles).trim())) {
    const e = new Error('场景名称与受众不能为空'); e.status = 400; throw e;
  }
  // 缺失字段才用默认值；已有文件中的未知字段 / 用户原值优先，不执行 normalizeScenario 的整份重写。
  const data = Object.assign({}, DeckScriptGen.normalizeScenario(raw), oldRaw || {});
  for (const k of ['name', 'group', 'tags', 'description', 'enabled', 'favorite', 'audience', 'purpose', 'questions', 'narrative', 'focus', 'condense', 'omit', 'keep', 'mustInclude', 'mustExclude', 'evidence', 'highlight', 'notes', 'depth', 'checks', 'output']) {
    if (raw[k] !== undefined) data[k] = raw[k];
  }
  for (const [k, keys] of [['audience', ['roles', 'concerns']], ['purpose', ['goal', 'outcome']]]) {
    if (!raw[k]) continue;
    const oldObj = oldRaw && oldRaw[k] && typeof oldRaw[k] === 'object' ? oldRaw[k] : {};
    data[k] = Object.assign({}, oldObj);
    for (const key of keys) if (raw[k][key] !== undefined) data[k][key] = raw[k][key];
  }
  if (!oldRaw || (opts && opts.forceCustom)) data.source = 'custom';
  delete data.path; delete data.seedAvailable;
  const sc = DeckScriptGen.normalizeScenario(data);
  if (!String(sc.name).trim() || !String(sc.audience.roles).trim()) { const e = new Error('场景名称与受众不能为空'); e.status = 400; throw e; }
  data.schema = sc.schema;
  data.id = sc.id;
  data.updatedAt = new Date().toISOString();
  writeScenarioFile(file, data, 'edit');
  return findScenario(sc.id);
}
function duplicateScenario(id, newId, name) {
  const src = findScenario(id);
  const nid = String(newId || '').trim();
  if (!validScenarioId(nid)) { const e = new Error('新场景 id 只能包含小写字母、数字、点、下划线、短横线'); e.status = 400; throw e; }
  if (fs.existsSync(path.join(scenarioRoot(), nid + '.json'))) { const e = new Error('场景 id 已存在：' + nid); e.status = 409; throw e; }
  const copy = Object.assign({}, src, { id: nid, name: String(name || (src.name + '（副本）')).trim(), source: 'custom', favorite: false });
  delete copy.path; delete copy.seedAvailable;
  return saveScenario(copy, { create: true, forceCustom: true });
}
function resetScenario(id) {
  const hit = findScenario(id);
  const text = seedScenarioText(hit.id);
  if (!text) { const e = new Error('该场景没有内置版本，无法恢复默认'); e.status = 400; throw e; }
  let seed; try { seed = JSON.parse(text); } catch (_) { const e = new Error('内置场景文件损坏'); e.status = 500; throw e; }
  // 恢复默认 = 写回内置原文，不二次规范化（保留原文格式与所有字段）。
  writeScenarioTextFile(path.join(scenarioRoot(), hit.id + '.json'), text, 'reset');
  return findScenario(hit.id);
}
function updateScenarioMeta(id, patch) {
  const hit = findScenario(id);
  const file = path.join(scenarioRoot(), path.basename(hit.path));
  const data = readJsonSafe(file) || {};
  let touched = false;
  if (typeof patch.favorite === 'boolean') { data.favorite = patch.favorite; touched = true; }
  if (typeof patch.enabled === 'boolean') { data.enabled = patch.enabled; touched = true; }
  if (!touched) { const e = new Error('没有可保存的字段'); e.status = 400; throw e; }
  // 收藏/停用也只改这两个键，不能借机规范化或截断场景内容。
  writeScenarioFile(file, data, 'meta');
  return findScenario(id);
}
function defaultScenarioConfig() {
  const seedCfg = readJsonSafe(path.join(seedsDir(), 'deckscript', 'scenario-config.json'));
  const groups = (seedCfg && Array.isArray(seedCfg.groups)) ? seedCfg.groups : [];
  const tags = (seedCfg && Array.isArray(seedCfg.tags)) ? seedCfg.tags : [];
  return {
    schema: DeckScriptGen.CONFIG_SCHEMA,
    groups: groups.map((g, i) => ({ id: String(g.id || ('group-' + (i + 1))), name: String(g.name || ('分组' + (i + 1))), tags: strList(g.tags, 30), ids: strList(g.ids, 50) })),
    tags: strList(tags, 200),
    sources: [
      { id: 'builtin', name: '内置' },
      { id: 'builtin-modified', name: '内置·已修改' },
      { id: 'custom', name: '自定义' },
      { id: 'missing', name: '文件缺失' }
    ],
    display: { showDisabled: false, perRow: 3 }
  };
}
function normalizeScenarioConfig(raw) {
  const def = defaultScenarioConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const cfg = Object.assign({}, def);
  if (Array.isArray(raw.groups)) {
    const seen = new Set();
    cfg.groups = raw.groups.slice(0, 40).map((g, i) => {
      let id = String((g && g.id) || '').trim().replace(/[^a-zA-Z0-9_-]/g, '-') || ('group-' + (i + 1));
      if (seen.has(id)) id = id + '-' + (i + 1);
      seen.add(id);
      return { id, name: String((g && g.name) || '').trim().slice(0, 40) || ('分组' + (i + 1)), tags: strList(g && g.tags, 30), ids: strList(g && g.ids, 50) };
    });
  }
  if (Array.isArray(raw.tags)) cfg.tags = strList(raw.tags, 200);
  const SOURCE_IDS = ['builtin', 'builtin-modified', 'custom', 'missing'];
  if (Array.isArray(raw.sources)) {
    const byId = new Map(raw.sources.map(s => [s && s.id, s]));
    cfg.sources = SOURCE_IDS.map(id => ({ id, name: String((byId.get(id) && byId.get(id).name) || '').trim().slice(0, 20) || def.sources.find(s => s.id === id).name }));
  }
  if (raw.display && typeof raw.display === 'object') {
    cfg.display = { showDisabled: raw.display.showDisabled === true, perRow: [2, 3, 4].includes(Number(raw.display.perRow)) ? Number(raw.display.perRow) : 3 };
  }
  cfg.schema = DeckScriptGen.CONFIG_SCHEMA;
  return cfg;
}
function readScenarioConfig() {
  const raw = readJsonSafe(scenarioConfigPath());
  return raw ? normalizeScenarioConfig(raw) : defaultScenarioConfig();
}
function saveScenarioConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { const e = new Error('配置格式错误'); e.status = 400; throw e; }
  const cfg = normalizeScenarioConfig(raw);
  const file = scenarioConfigPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) createBackup(file, deckscriptBakDir(), 'config');
  writeAtomic(file, JSON.stringify(cfg, null, 2) + '\n');
  return cfg;
}
// 读取源脚本 a：dir 为绝对目录（用户选择的“面向对象脚本工作目录”），rel 为树内相对路径；
// 必须位于 dir 之内（防穿越）、必须是文件、≤5 MB；md/txt 原样，html 只在返回时转 Markdown（源文件不改）。
const DECKSCRIPT_READ_MAX = 5 * 1024 * 1024;
function readDeckSource(dir, rel) {
  const base = path.resolve(String(dir || ''));
  const abs = rel ? path.resolve(base, ...String(rel).split('/')) : '';
  const r = abs ? path.relative(base, abs) : '';
  if (!abs || !r || r.startsWith('..') || path.isAbsolute(r)) { const e = new Error('文件路径不在工作目录内'); e.status = 403; throw e; }
  let st; try { st = fs.statSync(abs); } catch (_) { const e = new Error('文件不存在：' + rel); e.status = 404; throw e; }
  if (!st.isFile()) { const e = new Error('不是文件：' + rel); e.status = 400; throw e; }
  if (st.size > DECKSCRIPT_READ_MAX) { const e = new Error('文件超过 5 MB，请先拆分：' + rel); e.status = 413; throw e; }
  const buf = fs.readFileSync(abs);
  const name = path.basename(abs);
  const ext = DeckScriptGen.extOf(name);
  const mode = DeckScriptGen.detectSourceMode(name);
  let text = mode === 'embed' ? DeckScriptGen.normalizeText(buf.toString('utf8'), ext) : '';
  return { name, rel: String(rel), dir: base, ext, mode, size: buf.length, chars: text.length, text, sha256: crypto.createHash('sha256').update(buf).digest('hex'), mtime: st.mtime.toISOString() };
}
// ---------- Library 模板来源（D4-A：推断，不手填） ----------
// 内置：ID 在 seeds/library/promptTemplateLibrary.json 中，且标题/类型/Deck 用途/正文文件（校验值）未改；
// 内置·已修改：ID 在种子库中但上述内容有变化；自定义：种子库中没有该 ID。
const LIB_SOURCE_FIELDS = ['promptTemplateTitle', 'promptTemplateType', 'promptTemplateDeckRole', 'promptTemplateFragmentKind', 'promptTemplateEnabled'];
function libVersionText(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'object') return [v.major, v.minor, v.patch].map(x => x == null ? 0 : x).join('.');
  return String(v);
}
function sha256Text(t) { return crypto.createHash('sha256').update(Buffer.from(String(t), 'utf8')).digest('hex'); }
// P2b 10.7：内置新版提示。对种子库中存在的模板 ID，按正文（或 inline）计算：
//   updates.state = same     当前内容 = 当前内置；
//                   outdated 内容 = 首次补入时的校验值（seed.json.files），但当前内置已变 → “有新版可用”，未静默覆盖；
//                   modified 内容既不是当前内置、也不是首次补入值 → 用户修改（同样不覆盖，有新版时也提示）。
// 来源徽标：内容与元数据字段都自补入后未变（含旧版未改动）→ 内置；否则 → 内置·已修改。
function libraryTemplateSources() {
  const lib = readJsonSafe(PROMPT_LIBRARY_PATH) || {};
  const seedLib = readJsonSafe(path.join(seedsDir(), 'library', 'promptTemplateLibrary.json')) || {};
  const seed = seedInfo();
  const recorded = seed.files && typeof seed.files === 'object' ? seed.files : {};
  const recordedVersions = seed.versions && typeof seed.versions === 'object' ? seed.versions : {};
  const seedById = new Map((Array.isArray(seedLib.template) ? seedLib.template : []).filter(t => t && t.promptTemplateID).map(t => [t.promptTemplateID, t]));
  const out = {}, updates = {};
  for (const t of (Array.isArray(lib.template) ? lib.template : [])) {
    if (!t || !t.promptTemplateID) continue;
    const id = t.promptTemplateID;
    const s = seedById.get(id);
    if (!s) { out[id] = 'custom'; continue; }
    const fieldsSame = LIB_SOURCE_FIELDS.every(k => String(t[k] == null ? '' : t[k]) === String(s[k] == null ? '' : s[k]));
    const tf = String((t.promptTemplateContent && t.promptTemplateContent.file) || '');
    const sf = String((s.promptTemplateContent && s.promptTemplateContent.file) || '');
    const inline = String((t.promptTemplateContent && t.promptTemplateContent.inline) || '');
    let unchangedSinceSeed = false, state = '';
    if (tf) {
      const base = splitTemplateRef(tf).file;
      const found = findTemplateFile(base);
      const rel = found && found.dir ? 'library/' + found.dir + '/' + base : '';
      const known = rel ? recorded[rel] : undefined;
      if (found) {
        const userSha = sha256File(found.path);
        const seedPath = path.join(seedsDir(), 'library', found.dir, base);
        const shippedSha = fs.existsSync(seedPath) ? sha256File(seedPath) : '';
        unchangedSinceSeed = splitTemplateRef(tf).file === splitTemplateRef(sf).file && (known ? userSha === known : userSha === shippedSha);
        if (shippedSha && userSha === shippedSha) state = 'same';
        else if (shippedSha && known && userSha === known) state = 'outdated';
        else if (shippedSha) state = 'modified';
        if (state) updates[id] = { state: state, shippedVersion: libVersionText(s.promptTemplateVersion), recordedVersion: recordedVersions[rel] || '' };
      }
    } else {
      const seedInline = String((s.promptTemplateContent && s.promptTemplateContent.inline) || '');
      const key = 'library/promptTemplateLibrary.json#' + id;
      const known = recorded[key];
      const userSha = sha256Text(inline);
      unchangedSinceSeed = known ? userSha === known : inline === seedInline;
      state = inline === seedInline ? 'same' : (known && userSha === known ? 'outdated' : 'modified');
      updates[id] = { state: state, shippedVersion: libVersionText(s.promptTemplateVersion), recordedVersion: recordedVersions[key] || '' };
    }
    out[id] = unchangedSinceSeed && fieldsSame ? 'builtin' : 'builtin-modified';
  }
  return { sources: out, updates: updates };
}
// R6（1.0 无旧用户）：旧版把数据直接放在“数据目录”本身（todos/library/…）；发现时只提示，不搬迁、不删除。
function legacyDataDirs() {
  const dataDir = path.dirname(WORK_DIR);
  const found = [];
  for (const name of ['todos', 'historylog', 'library', 'frameworks', 'exports']) {
    const p = path.join(dataDir, name);
    if (p === WORK_DIR) continue;
    try { if (fs.statSync(p).isDirectory()) found.push(p); } catch (_) { /* 不存在 */ }
  }
  return found;
}
let legacyWarned = false;
function logWarnLegacyOnce(legacy) {
  if (legacyWarned) return;
  legacyWarned = true;
  console.warn('[VCSOP] 发现旧位置数据（不会自动搬动，请手动确认）：' + legacy.join('、') + '。新版数据统一保存在 ' + WORK_DIR);
}
// P2b 10.7：seed.json.versions 记录“补入时的内置版本”。只有用户当前内容与当前种子逐字一致时才刷新为当前版本，
// 否则保留旧记录（用户修改或旧版未改动都保持原值），供 /api/library/sources 判断“有新版可用”。
function recordSeedVersions(seedRoot, workDir, info) {
  info.versions = info.versions && typeof info.versions === 'object' ? info.versions : {};
  const seedLib = readJsonSafe(path.join(seedRoot, 'library', 'promptTemplateLibrary.json'));
  const userLib = readJsonSafe(path.join(workDir, 'library', 'promptTemplateLibrary.json'));
  if (!seedLib || !Array.isArray(seedLib.template)) return;
  const userById = new Map((userLib && Array.isArray(userLib.template) ? userLib.template : []).filter(t => t && t.promptTemplateID).map(t => [t.promptTemplateID, t]));
  for (const t of seedLib.template) {
    const v = libVersionText(t && t.promptTemplateVersion);
    if (!t || !t.promptTemplateID || !v) continue;
    const content = t.promptTemplateContent || {};
    const f = String(content.file || '').replace(/\\/g, '/').replace(/^\.\//, '');
    const u = userById.get(t.promptTemplateID);
    try {
      if (f) {
        const m = f.match(/^library\/([a-z-]+)\/(.+)$/);
        if (!m) continue;
        const parts = ['library', m[1], m[2]];
        const src = path.join(seedRoot, ...parts), dest = path.join(workDir, ...parts);
        if (fs.existsSync(src) && fs.existsSync(dest)) {
          const sha = sha256File(dest);
          if (sha === sha256File(src)) { info.versions[parts.join('/')] = v; info.files = info.files || {}; if (!info.files[parts.join('/')]) info.files[parts.join('/')] = sha; }
        }
      } else if (u) {
        const seedInline = String(content.inline || ''), userInline = String((u.promptTemplateContent && u.promptTemplateContent.inline) || '');
        if (seedInline === userInline) info.versions['library/promptTemplateLibrary.json#' + t.promptTemplateID] = v;
      }
    } catch (_) { /* 单个模板读失败不影响启动 */ }
  }
}
// 内置种子只补缺失：seeds/<top>/ 下所有文件复制到 workDir/<top>/；已有文件不动。
function seedUserData(seedRoot, workDir) {
  const res = { ok: true, copied: [], error: '' };
  if (!seedRoot || !fs.existsSync(seedRoot)) return res;
  const seedJsonPath = path.join(workDir, 'seed.json');
  let info = {};
  try { info = JSON.parse(fs.readFileSync(seedJsonPath, 'utf8')) || {}; } catch (_) { info = {}; }
  info.files = info.files && typeof info.files === 'object' ? info.files : {};
  const walk = (rel) => {
    const srcDir = path.join(seedRoot, rel);
    if (!fs.existsSync(srcDir)) return;
    for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
      if (ent.name === '.DS_Store') continue;
      const childRel = rel + '/' + ent.name;
      if (ent.isDirectory()) { walk(childRel); continue; }
      const dest = path.join(workDir, ...childRel.split('/'));
      if (fs.existsSync(dest)) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(seedRoot, ...childRel.split('/')), dest);
      info.files[childRel] = sha256File(dest);
      res.copied.push(childRel);
    }
  };
  try {
    walk('library');
    walk('frameworks');
    walk('deckscript'); // 2026-12-25：内置场景模板 seeds/deckscript/** → <数据目录>/vcsop/deckscript/**
    // 内置 LLM 指令按模板 ID 补齐（沿用 library-defaults.js，只增不改，原库先备份）
    const helperPath = path.join(BASE_DIR, 'js', 'library-defaults.js');
    const seedLib = path.join(seedRoot, 'library', 'promptTemplateLibrary.json');
    const userLib = path.join(workDir, 'library', 'promptTemplateLibrary.json');
    if (fs.existsSync(helperPath) && fs.existsSync(seedLib) && fs.existsSync(userLib)) {
      const helper = require(helperPath);
      const merged = helper.mergeDefaultDeckInstructions(seedLib, userLib, path.join(workDir, 'backups', 'library'));
      if (!merged.ok) res.warn = merged.error;
      else if (merged.added && merged.added.length) res.copied.push('library/promptTemplateLibrary.json（补齐内置 LLM 指令 ' + merged.added.join(', ') + '）');
    }
    recordSeedVersions(seedRoot, workDir, info);
    info.version = readAppVersion();
    info.seededAt = new Date().toISOString();
    fs.writeFileSync(seedJsonPath, JSON.stringify(info, null, 2) + '\n');
  } catch (err) {
    res.ok = false;
    res.error = err && err.message ? err.message : String(err);
  }
  return res;
}
function prepareDataRoot(workDir, opts) {
  const errors = checkDataDirSafety(workDir);
  if (errors.length) {
    const e = new Error(errors.join('\n'));
    e.code = 'DATA_DIR_UNSAFE';
    throw e;
  }
  probeWritable(workDir);
  ensureDataProtection(workDir);
  const legacy = legacyDataDirs();
  if (legacy.length) logWarnLegacyOnce(legacy);
  if (!opts || opts.seed !== false) {
    const r = seedUserData(seedsDir(), workDir);
    if (r.copied.length) logInfo('已补齐内置内容：' + r.copied.join('；'));
    if (!r.ok) logError('内置内容补齐失败（不影响已有数据）：' + r.error);
  }
}

// 仅在服务启动前调用；同一端口只允许一个实例，不用于并发修改活动请求的目录。
function configureWorkDir(workDir) {
  const nextWorkDir = workDir === undefined ? computeDefaultWorkDir() : workDir;
  if (typeof nextWorkDir !== 'string' || !nextWorkDir.trim()) {
    throw new Error('服务工作目录无效：需要非空路径');
  }
  WORK_DIR = path.resolve(nextWorkDir);
  DATA_ROOT = WORK_DIR;
  TODO_DIR = path.join(DATA_ROOT, 'todos');
  BACKUP_ROOT = path.join(DATA_ROOT, 'backups');
  BAK_DIR = path.join(BACKUP_ROOT, 'todos');
  LIBRARY_BAK_DIR = path.join(BACKUP_ROOT, 'library');
  PROMPT_DIR = path.join(DATA_ROOT, 'library');
  PROMPT_CONFIG_PATH = path.join(PROMPT_DIR, 'promptTemplateConfig.json');
  PROMPT_LIBRARY_PATH = path.join(PROMPT_DIR, 'promptTemplateLibrary.json');
  HISTORY_DIR = path.join(DATA_ROOT, 'historylog');
  EXPORTS_DIR = path.join(DATA_ROOT, 'exports');
  LOG_DIR = path.join(DATA_ROOT, 'logs');
  todoFilesIndex = { dirMtimeMs: -1, files: [], at: 0 };
  todoFilesIndexDirty = true;
  historyTextCache = new Map();
}

function getRuntimePaths() {
  return { workDir: WORK_DIR, todoDir: TODO_DIR, bakDir: BAK_DIR, libraryDir: PROMPT_DIR, libraryBakDir: LIBRARY_BAK_DIR, historyDir: HISTORY_DIR, exportsDir: EXPORTS_DIR };
}

// L 阶段（2026-12-23）：Optimization“工作目录（可读写）配置”文件树根目录。
// config.json 的 optimizationTreeDir：空/缺失 = 服务工作目录（默认）；相对路径按服务工作目录解析，
// 绝对路径（Windows C:\…、macOS /Users/…）原样使用。持久化为用户输入的原文，跨机器可改。
function optimizationTreeRoot() {
  const cfg = readProjectConfig();
  const v = typeof cfg.optimizationTreeDir === 'string' ? cfg.optimizationTreeDir.trim() : '';
  if (!v) return { configured: '', root: WORK_DIR, defaultRoot: WORK_DIR };
  return { configured: v, root: path.resolve(WORK_DIR, v), defaultRoot: WORK_DIR };
}

configureWorkDir();

// todo 文件列表：目录 mtime 不变且未超过 TTL 时直接返回缓存
function listTodoFiles() {
  let stat;
  try { stat = fs.statSync(TODO_DIR); } catch (e) { return []; }
  const now = Date.now();
  if (!todoFilesIndexDirty && todoFilesIndex.dirMtimeMs === stat.mtimeMs && (now - todoFilesIndex.at) < FILES_INDEX_TTL_MS) {
    return todoFilesIndex.files;
  }
  const files = fs.readdirSync(TODO_DIR)
    .filter(f => f.endsWith('.md'))
    .map(f => {
      try {
        const st = fs.statSync(path.join(TODO_DIR, f));
        return { name: f, size: st.size, modified: st.mtime };
      } catch (_) { return null; }
    })
    .filter(Boolean);
  if (files.length > LARGE_DIR_WARN) {
    console.warn('[files] todo 目录文件数 ' + files.length + ' 超过 ' + LARGE_DIR_WARN + '，列表接口可能变慢');
  }
  todoFilesIndex = { dirMtimeMs: stat.mtimeMs, files, at: now };
  todoFilesIndexDirty = false;
  return files;
}

// historylog：只对 mtime 变化的文件重新读取并转小写；超大文件不入缓存（搜索时按需读取）
// 2026-12-28 第 12 批（3.2/3.3）：根目录（Builder / Deck 规则栈 md/json）+ a/（全量内容脚本 a）+ llm/（deck-a 调用记录）；
//   voice2md/（转写报告）与 trial/（测试连接 / 试调用）不进 HistoryLog；旧版根目录 voice2md-report-*.md 不再列出。
const HISTORY_SUBDIRS = ['a', 'llm'];
// 2026-12-28 第 13 批（3.6）：来源识别。builder（Builder-md/json）→ builder；Deck 归档 md/json → deck；
//   a/ → a（全量内容脚本 a）；llm/ → llm（调用记录）；根目录其它 md（模板整合导出等）→ prompt（Prompt 包）。
//   文件名后缀优先（builder.js / deckOutput.js 的命名），再看内容标记（旧记录文件名不规范时）。
const HISTORY_SOURCES = ['builder', 'prompt', 'deck', 'a', 'llm'];
const historySourceCache = new Map();
function historySourceOf(sub, name, lowerHead) {
  if (sub === 'llm/') return 'llm';
  if (sub === 'a/') return 'a';
  if (/-multibuilder\.(md|json)$/i.test(name) || /-builder\.(md|json)$/i.test(name)) return 'builder';
  if (/-(deck|multideck)\.(md|json)$/i.test(name)) return 'deck';
  const t = lowerHead || '';
  if (t.indexOf('"kind": "vcsop-builder"') >= 0 || t.indexOf('"kind":"vcsop-builder"') >= 0 || /^# builder\b/.test(t)) return 'builder';
  if (t.indexOf('vcsop-content-framework/1') >= 0 || t.indexOf('# deck 内容框架包') === 0) return 'deck';
  return 'prompt';
}
function historySourceCached(g, name, abs, mtimeMs) {
  const key = g.sub + name;
  const rec = historySourceCache.get(key);
  if (rec && rec.mtimeMs === mtimeMs) return rec.source;
  let head = '';
  try {
    const fd = fs.openSync(abs, 'r');
    const buf = Buffer.alloc(8192);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    head = buf.slice(0, n).toString('utf-8').toLowerCase();
  } catch (_) { head = ''; }
  const source = historySourceOf(g.sub, name, head);
  historySourceCache.set(key, { mtimeMs, source });
  return source;
}
function listHistoryFiles(dir) {
  const groups = [{ sub: '', dir }].concat(HISTORY_SUBDIRS.map(s => ({ sub: s + '/', dir: path.join(dir, s) })));
  const list = [];
  const seen = new Set();
  for (const g of groups) {
    let names = [];
    try { names = fs.readdirSync(g.dir).filter(f => f.endsWith('.md') || f.endsWith('.json')); } catch (_) { continue; }
    for (const name of names) {
      if (!g.sub && /^voice2md-report-/.test(name)) continue;
      const abs = path.join(g.dir, name);
      let st;
      try { st = fs.statSync(abs); } catch (_) { continue; }
      if (!st.isFile()) continue;
      const key = g.sub + name;
      const mtimeMs = st.mtimeMs;
      let rec = historyTextCache.get(key);
      if (!rec || rec.mtimeMs !== mtimeMs) {
        rec = { mtimeMs, lowerText: null, big: st.size > HISTORY_INLINE_MAX_BYTES };
        if (!rec.big) {
          try { rec.lowerText = fs.readFileSync(abs, 'utf-8').toLowerCase(); } catch (_) { rec = null; }
        }
        if (rec) historyTextCache.set(key, rec); else historyTextCache.delete(key);
      }
      seen.add(key);
      list.push({ name, path: key, sub: g.sub, type: /\.json$/i.test(name) ? 'json' : 'md', source: historySourceCached(g, name, abs, mtimeMs), time: st.mtime.getTime(), lowerText: rec ? rec.lowerText : null, big: !!(rec && rec.big), dir: g.dir });
    }
  }
  for (const k of Array.from(historyTextCache.keys())) if (!seen.has(k)) historyTextCache.delete(k);
  for (const k of Array.from(historySourceCache.keys())) if (!seen.has(k)) historySourceCache.delete(k);
  if (seen.size > HISTORY_CACHE_MAX) {
    console.warn('[historylog] 文件数 ' + seen.size + ' 超过 ' + HISTORY_CACHE_MAX + '，搜索可能变慢');
  }
  list.sort((a, b) => b.time - a.time);
  return list;
}

function historyMatches(f, s) {
  if (f.lowerText != null) return f.lowerText.indexOf(s) >= 0;
  try { return fs.readFileSync(path.join(f.dir, f.name), 'utf-8').toLowerCase().indexOf(s) >= 0; } catch (_) { return false; }
}

// 节点标题搜索：文件名子串 + 内容中 JSON 的 "title": "..." 子串（Builder .md/.json 都含该字段）
function historyTitleMatches(f, q) {
  if (!q) return true;
  if (f.name.toLowerCase().indexOf(q) >= 0) return true;
  let text = f.lowerText;
  if (text == null) {
    try { text = fs.readFileSync(path.join(f.dir, f.name), 'utf-8').toLowerCase(); } catch (_) { return false; }
  }
  const esc = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('"title"\\s*:\\s*"[^"]*' + esc).test(text);
}

// 原子写：临时文件与目标同目录 → fsync → rename；失败时删除临时文件，原文件不动
function writeAtomic(file, data) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, '.' + path.basename(file) + '.' + process.pid + '.' + Date.now() + '.tmp');
  try {
    fs.writeFileSync(tmp, data);
    const fd = fs.openSync(tmp, 'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    try {
      fs.renameSync(tmp, file);
    } catch (e) {
      // Windows 上极少数情况下 rename 覆盖失败：先删原文件再 rename
      if (process.platform === 'win32' && fs.existsSync(file)) {
        fs.rmSync(file, { force: true });
        fs.renameSync(tmp, file);
      } else {
        throw e;
      }
    }
    todoFilesIndexDirty = true;
    historyTextCache = new Map();
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) {}
    throw e;
  }
}

let cleanupTimer = null;
function scheduleCleanup() {
  if (cleanupTimer) return;
  cleanupTimer = setTimeout(function() {
    cleanupTimer = null;
    try { cleanupOldBackups(); } catch (e) { logError('backup cleanup error:', e.message); }
  }, 0);
  if (cleanupTimer.unref) cleanupTimer.unref();
}

// 列出某个文件（base 为不含扩展名的文件名）的备份，按时间倒序
function listBackups(base, bakDir) {
  const dir = bakDir || BAK_DIR;
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const info = parseBackupName(name);
    if (info) {
      if (info.base !== base) continue;
      const st = fs.statSync(path.join(dir, name));
      out.push({ name: name, time: info.time, size: st.size });
    } else if (name.endsWith('.md') || name.endsWith('.json')) {
      // 旧版 /api/todo/backup 写入的无时间戳文件，按 mtime 识别
      if (path.basename(name, path.extname(name)) !== base) continue;
      const st = fs.statSync(path.join(dir, name));
      out.push({ name: name, time: st.mtimeMs, size: st.size });
    }
  }
  return out.sort((a, b) => b.time - a.time);
}

// 备份已有文件；与最新备份内容相同则跳过（自动保存不膨胀）
function createBackup(srcPath, bakDir, reason) {
  if (!fs.existsSync(srcPath)) return null;
  const dir = bakDir || BAK_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const content = fs.readFileSync(srcPath);
  const base = path.basename(srcPath).replace(/\.(md|json)$/i, '');
  const latest = listBackups(base, dir)[0];
  if (latest && sha256(fs.readFileSync(path.join(dir, latest.name))) === sha256(content)) {
    return { backupFile: latest.name, skipped: true };
  }
  const name = base + '.' + backupStamp(new Date()) + '.' + (reason || 'save') + '.bak';
  writeAtomic(path.join(dir, name), content);
  scheduleCleanup();
  return { backupFile: name, backupPath: path.join(dir, name) };
}

// 备份一段内容（来自暂存），base 为原文件名（不含扩展名）
function createBackupContent(base, content, bakDir, reason) {
  const dir = bakDir || BAK_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const buf = Buffer.from(content || '');
  const latest = listBackups(base, dir)[0];
  if (latest && sha256(fs.readFileSync(path.join(dir, latest.name))) === sha256(buf)) {
    return { backupFile: latest.name, skipped: true };
  }
  const name = base + '.' + backupStamp(new Date()) + '.' + (reason || 'save') + '.bak';
  writeAtomic(path.join(dir, name), buf);
  scheduleCleanup();
  return { backupFile: name, backupPath: path.join(dir, name) };
}

// 清理备份：按原文件名分组，每组只保留最近 keep 份（默认 maxBackups）
function cleanupOldBackups(limit, bakDir) {
  const keep = limit || maxBackups;
  const dir = bakDir || BAK_DIR;
  try {
    if (!fs.existsSync(dir)) return 0;
    const groups = new Map();
    for (const name of fs.readdirSync(dir)) {
      if (name.endsWith('.tmp')) continue;
      const info = parseBackupName(name);
      let base;
      if (info) base = info.base;
      else if (name.endsWith('.md') || name.endsWith('.json')) base = name.slice(0, -3);
      else continue;
      if (!groups.has(base)) groups.set(base, []);
      groups.get(base).push(name);
    }
    let removed = 0;
    for (const [base, names] of groups) {
      const sorted = names
        .map(n => ({ name: n, mtime: fs.statSync(path.join(dir, n)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      for (const f of sorted.slice(keep)) {
        fs.unlinkSync(path.join(dir, f.name));
        removed++;
      }
    }
    if (removed) logInfo('Cleaned up', removed, 'old backups in', dir, '(kept', keep, 'per file)');
    return removed;
  } catch (err) {
    logError('Backup cleanup error:', err.message);
    return 0;
  }
}

logInfo('Server config:', { WORK_DIR, TODO_DIR, BAK_DIR, PROMPT_DIR, HISTORY_DIR, LOG_DIR });

// 2026-12-26 plab：首页显示（R9 H1）。宿主启动时 options.home 优先（Obsidian / VS Code 设置），
// 网页端独立运行读 config.json 的 home（'vcsop' | 'plab'，默认 vcsop）。只影响 '/'，不影响 /index.html 与 /plab/。
function computeHome(options) {
  const o = options && options.home;
  if (o === 'plab' || o === 'vcsop') return o;
  const cfg = readProjectConfig();
  return cfg.home === 'plab' ? 'plab' : 'vcsop';
}
let homeMode = computeHome();
let plabController = null;
let plabFrameAncestorSourceProvider = null;
function getPlab() {
  if (!plabController) {
    plabController = Plab.create({
      getWorkDir: () => WORK_DIR,
      plabDir: () => path.join(BASE_DIR, 'plab'),
      getHome: () => homeMode,
      getFrameAncestorSource: () => {
        if (typeof plabFrameAncestorSourceProvider !== 'function') return '';
        try { return plabFrameAncestorSourceProvider(); } catch (_) { return ''; }
      },
      // 设置页“plab”页签“首页显示”：写 config.json 的 home（保留其他键，原子写），立即生效（只影响 '/'）。
      // 宿主启动时传入的 options.home（Obsidian / VS Code 设置）优先于本值。
      setHome: h => {
        if (h !== 'vcsop' && h !== 'plab') return null;
        try {
          const cfg = readProjectConfig();
          cfg.home = h;
          writeAtomic(configJsonPath(), JSON.stringify(cfg, null, 2) + '\n');
        } catch (err) {
          logWarn('[plab] 写入 config.json 的 home 失败：' + (err && err.message || err));
        }
        homeMode = h;
        logInfo('[plab] 首页显示已改为 ' + h + '（config.json；宿主设置存在时以宿主设置为准）');
        return homeMode;
      },
      log: {
        info: msg => logInfo(msg),
        warn: msg => logWarn(msg),
        error: msg => logError(msg),
        debug: msg => logDebug(msg),
      },
    });
  }
  return plabController;
}
let voice2mdController = null;
function getVoice2md() {
  if (!voice2mdController) {
    voice2mdController = Voice2md.create({
      getWorkDir: () => WORK_DIR,
      getSeedDir: () => seedsDir(),
      // 2026-12-27 第 5 批 V-1：导出到 DeckScript 工作目录（config.json deckScriptDir，留空 = 数据目录 vcsop/deckscript）
      getDeckScriptDir: () => deckscriptRoot().root,
      getHistoryDir: () => HISTORY_DIR,
      // 2026-12-28 第 12 批（3.3）：调用记录按任务类型分目录（deck-a → historylog/llm；deck-c → deckscript/history/llm；trial → historylog/trial）
      getRecordDir: kind => llmRecordDirFor(kind),
      updateCTask: (id, patch) => updateDeckCTask(id, patch),
      getCTask: id => deckCTaskStore.get(id),
      // 2026-12-27（M3）：HistoryLog 大模型调用记录写 VCSOP 版本
      getAppVersion: () => readAppVersion(),
      // 2026-12-27 第 8 批 D-1：大模型调用按来源 IP 判定远程档位（环境变量 VCSOP_LLM_CLIENT_IP 仅供测试/CDP 模拟）
      getClientIp: req => process.env.VCSOP_LLM_CLIENT_IP || (req.socket && req.socket.remoteAddress),
      log: {
        info: msg => logInfo(msg),
        warn: msg => logWarn(msg),
        error: msg => logError(msg),
        debug: msg => logDebug(msg),
      },
    });
  }
  return voice2mdController;
}

const server = http.createServer((req, res) => {
  let urlPath = req.url.split('?')[0];
  logDebug('request', req.method, urlPath);
  // 服务端访问日志：非 GET 的 API（写操作）记 info，>=400 记 warn/error；GET 成功不记，避免噪音
  res.on('finish', () => {
    try {
      if (!urlPath.startsWith('/api/') || urlPath === '/api/log' || urlPath === '/api/log/tail') return;
      const st = res.statusCode;
      if (st < 400 && req.method === 'GET') return;
      const lvl = st >= 500 ? 'error' : (st >= 400 ? 'warn' : 'info');
      writeLogLine('server', lvl, req.method + ' ' + urlPath, { status: st });
    } catch (_) {}
  });

  // 2026-12-26 plab：/plab/*（站点、只读 vault、缓存资源）与 /api/plab/*（状态、重建、配置）
  if (urlPath === '/plab' || urlPath.startsWith('/plab/') || urlPath === '/api/plab' || urlPath.startsWith('/api/plab/')) {
    getPlab().handle(req, res, urlPath);
    return;
  }
  // 2026-12-26 voice2md：/api/voice2md/*（转写）与 /api/accounts/*（设置 → 大模型API）
  // 2026-12-27 第 8 批 D-1：/api/llm/*（文本模型调用，远程档位见 voice2md/net.js）
  if (urlPath === '/api/voice2md' || urlPath.startsWith('/api/voice2md/') || urlPath === '/api/accounts' || urlPath.startsWith('/api/accounts/') || urlPath === '/api/llm' || urlPath.startsWith('/api/llm/')) {
    getVoice2md().handle(req, res, urlPath);
    return;
  }

  // --- Todo File APIs ---

  // GET /api/todo/files — list .md files in todo directory
  if (urlPath === '/api/todo/files' && req.method === 'GET') {
    try {
      if (!fs.existsSync(TODO_DIR)) {
        fs.mkdirSync(TODO_DIR, { recursive: true });
      }
      const files = listTodoFiles();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ files }));
    } catch (err) {
      console.error('[files] Error:', err.message);
      try {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err.message }));
      } catch(e) {}
    }
    return;
  }

  // GET /api/todo/read?file=xxx — read a file from todo directory
  if (urlPath === '/api/todo/read' && req.method === 'GET') {
    const params = new URL(req.url, 'http://localhost');
    const file = params.searchParams.get('file');
    const safeFile = sanitizeFileName(file);
    if (!safeFile) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid file name' }));
      return;
    }
    const filePath = path.join(TODO_DIR, safeFile);
    if (!filePath.startsWith(TODO_DIR)) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Forbidden' }));
      return;
    }
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ file, content }));
    } catch (err) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'File not found' }));
    }
    return;
  }

  // POST /api/todo/save — save content to a file in todo directory
  if (urlPath === '/api/todo/save' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Request too large' }));
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      let backupInfo = null;
      let responseSent = false;
      try {
        const payload = JSON.parse(body);
        const { file, content } = payload;
        const safeFile = sanitizeFileName(file);
        if (!safeFile) {
          responseSent = true;
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Invalid file name' }));
          return;
        }
        const filePath = path.join(TODO_DIR, safeFile);
        if (!filePath.startsWith(TODO_DIR)) {
          responseSent = true;
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Forbidden' }));
          return;
        }
        if (!fs.existsSync(TODO_DIR)) {
          fs.mkdirSync(TODO_DIR, { recursive: true });
        }

        // createOnly：框架新建独占创建；任何情况下都不覆盖已有 todo。
        if (payload.createOnly) {
          try { createOnlyFile(filePath, content || ''); }
          catch (e) {
            if (e.code === 'FILE_EXISTS') {
              res.writeHead(409, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ error: 'FILE_EXISTS', file: safeFile }));
              return;
            }
            throw e;
          }
        } else {
          backupInfo = createBackup(filePath);
          writeAtomic(filePath, content || '');
        }
        responseSent = true;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: true, backup: backupInfo }));
      } catch (err) {
        console.error('[save] Error:', err.message, 'stack:', err.stack);
        console.error('[save] TODO_DIR:', TODO_DIR, 'exists:', fs.existsSync(TODO_DIR));
        console.error('[save] BAK_DIR:', BAK_DIR, 'exists:', fs.existsSync(BAK_DIR));
        if (!responseSent) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message, details: 'Check server logs for more info' }));
        }
      }
    });
    return;
  }

  // POST /api/todo/rename — 重命名文件（备份原文件+创建新文件）
  if (urlPath === '/api/todo/rename' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      let backupInfo = null;
      let responseSent = false;
      try {
        const parsed = JSON.parse(body);
        const oldFile = sanitizeFileName(parsed.oldFile);
        const newFile = toMdName(parsed.newFile, parsed.oldFile);
        if (!oldFile || !newFile) {
          responseSent = true;
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Invalid file names' }));
          return;
        }
        const content = parsed.content;

        const oldFilePath = resolveInside(TODO_DIR, oldFile);
        const newFilePath = resolveInside(TODO_DIR, newFile);
        if (!oldFilePath || !newFilePath) {
          responseSent = true;
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Forbidden' }));
          return;
        }

        fs.mkdirSync(TODO_DIR, { recursive: true });

        // 目标文件已存在且与源文件不同：默认不覆盖，返回 409
        if (oldFile !== newFile && fs.existsSync(newFilePath)) {
          responseSent = true;
          res.writeHead(409, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Target file already exists: ' + newFile, newFile: newFile }));
          return;
        }

        // 先备份原文件，再原子写入新文件，最后删除原文件
        backupInfo = createBackup(oldFilePath);
        writeAtomic(newFilePath, content || '');
        if (oldFile !== newFile && fs.existsSync(oldFilePath)) {
          fs.unlinkSync(oldFilePath);
        }

        responseSent = true;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ 
          success: true, 
          backup: backupInfo,
          oldFile: oldFile,
          newFile: newFile
        }));
      } catch (err) {
        console.error('[rename] Error:', err.message, 'stack:', err.stack);
        if (!responseSent) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        }
      }
    });
    return;
  }

  // POST /api/todo/backup — 备份暂存文件到.bak目录
  if (urlPath === '/api/todo/backup' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      let responseSent = false;
      try {
        const parsed = JSON.parse(body);
        const safeFile = sanitizeFileName(parsed.file);
        if (!safeFile) {
          responseSent = true;
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Invalid file name' }));
          return;
        }
        // 备份名：原文件名（不含扩展名）+ 毫秒时间戳，便于按文件列出与恢复
        const base = safeFile.replace(/\.md$/i, '');
        const info = createBackupContent(base, parsed.content);
        responseSent = true;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: true, backupFile: info.backupFile }));
      } catch (err) {
        console.error('[backup] Error:', err.message);
        if (!responseSent) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        }
      }
    });
    return;
  }

  // GET /api/todo/backups?file=xxx.md — 列出某个文件的备份（新的毫秒级命名与旧版分钟级命名均可）
  if (urlPath === '/api/todo/backups' && req.method === 'GET') {
    try {
      const q = new URL(req.url, 'http://localhost').searchParams.get('file');
      const safeFile = sanitizeFileName(q);
      if (!safeFile) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Invalid file name' }));
        return;
      }
      const base = safeFile.replace(/\.md$/i, '');
      const list = listBackups(base).map(b => ({ name: b.name, time: new Date(b.time).toISOString(), size: b.size }));
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ file: safeFile, backups: list, maxBackups: maxBackups }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // POST /api/todo/restore — 从备份恢复：先备份当前文件，再原子写回
  if (urlPath === '/api/todo/restore' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        const safeFile = sanitizeFileName(parsed.file);
        const backupName = parsed.backup;
        if (!safeFile || typeof backupName !== 'string' || backupName.includes('/') || backupName.includes('\\') || backupName.includes('..')) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Invalid file name' }));
          return;
        }
        const filePath = resolveInside(TODO_DIR, safeFile);
        const backupPath = resolveInside(BAK_DIR, backupName);
        if (!filePath || !backupPath) {
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Forbidden' }));
          return;
        }
        // 校验：该备份必须属于这个文件
        const base = safeFile.replace(/\.md$/i, '');
        const owned = listBackups(base).some(b => b.name === backupName);
        if (!owned || !fs.existsSync(backupPath)) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Backup not found for this file' }));
          return;
        }
        const content = fs.readFileSync(backupPath);
        // 先备份当前文件（若不存在则跳过），再写回
        const pre = createBackup(filePath);
        writeAtomic(filePath, content);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: true, file: safeFile, restored: backupName, previousBackup: pre ? pre.backupFile : null }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // POST /api/todo/upload — upload file to todo directory
  if (urlPath === '/api/todo/upload' && req.method === 'POST') {
    let body = [];
    let isFormData = false;
    let bodySize = 0;

    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'File too large' }));
        req.destroy();
        return;
      }
      body.push(chunk);
    });
    
    req.on('end', () => {
      try {
        const rawData = Buffer.concat(body);
        
        // Get boundary from Content-Type header
        const contentType = req.headers['content-type'] || '';
        const boundaryMatch = contentType.match(/boundary=([^;]+)/);
        if (!boundaryMatch) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Invalid upload format: no boundary' }));
          return;
        }
        
        const boundary = boundaryMatch[1];
        const rawDataStr = rawData.toString();
        const parts = rawDataStr.split('--' + boundary).filter(p => p.trim() && !p.includes('--'));
        
        let uploadedFileName = 'unknown.md';
        let uploadedContent = '';

        for (const part of parts) {
          const headerEnd = part.indexOf('\r\n\r\n');
          if (headerEnd === -1) continue;
          
          const headers = part.substring(0, headerEnd);
          const content = part.substring(headerEnd + 4);
          
          if (headers.includes('filename=')) {
            const nameMatch = headers.match(/filename="([^"]+)"/);
            if (nameMatch) {
              uploadedFileName = nameMatch[1];
            }
          }
          
          if (headers.includes('name="file"') && !headers.includes('filename=')) {
            // Regular form field
          }
          
          // Content-Disposition with filename means file upload
          if (headers.includes('name="file"') && headers.includes('filename=')) {
            uploadedContent = content;
          }
        }
        
        // Sanitize and validate file name
        const safeUploadedName = sanitizeFileName(uploadedFileName);
        if (!safeUploadedName) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Invalid file name' }));
          return;
        }
        uploadedFileName = safeUploadedName;
        
        // C2：只有本地 todo/ 目标目录
        const targetDir = TODO_DIR;
        fs.mkdirSync(targetDir, { recursive: true });
        
        // Handle filename conflict
        let finalFileName = uploadedFileName;
        let counter = 1;
        while (fs.existsSync(path.join(targetDir, finalFileName))) {
          const ext = path.extname(uploadedFileName);
          const base = path.basename(uploadedFileName, ext);
          finalFileName = base + '(' + counter + ')' + ext;
          counter++;
        }
        
        const filePath = path.join(targetDir, finalFileName);
        writeAtomic(filePath, uploadedContent);
        
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: true, filename: finalFileName }));
      } catch (err) {
        console.error('[upload] Error:', err.message);
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    
    return;
  }

  // POST /api/todo/archive — archive and backup a file in local todo
  if (urlPath === '/api/todo/archive' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    let bodySize = 0;
    req.on('data', chunk => { 
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Request too large' }));
        req.destroy();
        return;
      }
      body += chunk; 
    });
    req.on('end', () => {
      let responseSent = false;
      try {
        const { file } = JSON.parse(body);
        const safeFile = sanitizeFileName(file);
        if (!safeFile) {
          responseSent = true;
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Invalid file name' }));
          return;
        }
        
        const filePath = path.join(TODO_DIR, safeFile);
        if (!filePath.startsWith(TODO_DIR)) {
          responseSent = true;
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Forbidden' }));
          return;
        }
        
        if (!fs.existsSync(BAK_DIR)) {
          fs.mkdirSync(BAK_DIR, { recursive: true });
        }

        if (!fs.existsSync(filePath)) {
          responseSent = true;
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'File not found' }));
          return;
        }
        
        // Generate timestamped backup filename
        const now = new Date();
        const timestamp = now.getFullYear() + '-' + 
          String(now.getMonth() + 1).padStart(2, '0') + '-' + 
          String(now.getDate()).padStart(2, '0') + '-' + 
          String(now.getHours()).padStart(2, '0') + '-' + 
          String(now.getMinutes()).padStart(2, '0');
        const backupFile = safeFile.replace('.md', '_' + timestamp + '.md');
        const backupPath = path.join(BAK_DIR, backupFile);
        
        // Copy file to backup
        fs.copyFileSync(filePath, backupPath);

        // Delete original file
        fs.unlinkSync(filePath);
        
        cleanupOldBackups();
        
        responseSent = true;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: true, backup: backupFile }));
      } catch (err) {
        console.error('[archive] Error:', err.message);
        if (!responseSent) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        }
      }
    });
    return;
  }

  // --- Prompt Template APIs ---

  // GET /api/prompt/config — read prompt template config
  if (urlPath === '/api/prompt/config' && req.method === 'GET') {
    try {
      if (!fs.existsSync(PROMPT_CONFIG_PATH)) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Config not found' }));
        return;
      }
      const content = fs.readFileSync(PROMPT_CONFIG_PATH, 'utf-8');
      const config = JSON.parse(content);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(config));
    } catch (err) {
      console.error('Prompt config read error:', err.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // POST /api/prompt/config — 保存 Library 分组/标签/作用域/模型配置（2026-12-18 Q1，自动备份）
  if (urlPath === '/api/prompt/config' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Request too large' }));
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      try {
        const cfg = JSON.parse(body);
        if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error('配置格式错误');
        fs.mkdirSync(PROMPT_DIR, { recursive: true });
        createBackup(PROMPT_CONFIG_PATH);
        writeAtomic(PROMPT_CONFIG_PATH, JSON.stringify(cfg, null, 2));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (err) {
        console.error('Prompt config save error:', err.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // GET /api/prompt/library — read prompt template library
  if (urlPath === '/api/prompt/library' && req.method === 'GET') {
    try {
      if (!fs.existsSync(PROMPT_LIBRARY_PATH)) {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ template: [] }));
        return;
      }
      const content = fs.readFileSync(PROMPT_LIBRARY_PATH, 'utf-8');
      const library = JSON.parse(content);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(library));
    } catch (err) {
      console.error('Prompt library read error:', err.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // POST /api/prompt/library — save prompt template library
  if (urlPath === '/api/prompt/library' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Request too large' }));
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      try {
        const library = JSON.parse(body);
        fs.mkdirSync(PROMPT_DIR, { recursive: true });
        createBackup(PROMPT_LIBRARY_PATH);
        writeAtomic(PROMPT_LIBRARY_PATH, JSON.stringify(library, null, 2));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (err) {
        console.error('Prompt library save error:', err.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // POST /api/prompt/template — save a prompt template md file
  if (urlPath === '/api/prompt/template' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Request too large' }));
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        const safeFile = sanitizeFileName(parsed.fileName);
        if (!safeFile) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid file name' }));
          return;
        }
        // 读写 WORK_DIR/library/<角色目录>/（P1）；角色由前端随保存传入
        const dirName = libraryDirForRole(parsed.deckRole);
        const dirPath = path.join(PROMPT_DIR, dirName);
        const filePath = resolveInside(dirPath, safeFile);
        if (!filePath) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Forbidden' }));
          return;
        }
        fs.mkdirSync(dirPath, { recursive: true });
        createBackup(filePath, LIBRARY_BAK_DIR, 'template');
        writeAtomic(filePath, parsed.content || '');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, file: safeFile, relPath: 'library/' + dirName + '/' + safeFile }));
      } catch (err) {
        console.error('Prompt template save error:', err.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // POST /api/prompt/template/rename — 模板文件改名（标题/版本/日期变化时使用，A5 D-04）
  if (urlPath === '/api/prompt/template/rename' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        const oldFile = sanitizeFileName(splitTemplateRef(parsed.oldFile).file);
        const newFile = toMdName(parsed.newFile, parsed.oldFile);
        const targetDir = libraryDirForRole(parsed.deckRole);
        const oldRef = splitTemplateRef(parsed.oldFile);
        const found = oldRef.dir ? resolveInside(path.join(PROMPT_DIR, oldRef.dir), oldFile || '') && { path: resolveInside(path.join(PROMPT_DIR, oldRef.dir), oldFile || '') } : (oldFile ? findTemplateFile(oldFile) : null);
        const oldPath = found ? found.path : resolveInside(path.join(PROMPT_DIR, oldRef.dir || 'general'), oldFile || '');
        const newPath = resolveInside(path.join(PROMPT_DIR, targetDir), newFile || '');
        if (!oldPath || !newPath) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid file names' }));
          return;
        }
        if (!fs.existsSync(oldPath)) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Template not found' }));
          return;
        }
        const relPath = 'library/' + targetDir + '/' + newFile;
        if (oldPath === newPath) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, oldFile: oldFile, newFile: newFile, relPath: relPath }));
          return;
        }
        if (fs.existsSync(newPath)) {
          res.writeHead(409, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Target file already exists: ' + newFile, newFile: newFile }));
          return;
        }
        const backup = createBackup(oldPath, LIBRARY_BAK_DIR, 'rename');
        fs.mkdirSync(path.dirname(newPath), { recursive: true });
        fs.renameSync(oldPath, newPath);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, oldFile: oldFile, newFile: newFile, relPath: relPath, backup: backup }));
      } catch (err) {
        console.error('Prompt template rename error:', err.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // GET /api/prompt/template/:file — read a prompt template md file
  if (urlPath.startsWith('/api/prompt/template/') && req.method === 'GET') {
    try {
      let name = decodeURIComponent(urlPath.slice('/api/prompt/template/'.length));
      // 模板库中 promptTemplateContent.file 为 ./library/<角色目录>/<名>.md；裸文件名按角色目录顺序查找（P1）。
      const ref = splitTemplateRef(name);
      const safeFile = sanitizeFileName(ref.file);
      if (!safeFile) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid file name' }));
        return;
      }
      // library/<目录>/<名>：按目录读取；裸文件名：按角色目录顺序查找
      const hit = ref.dir ? { path: resolveInside(path.join(PROMPT_DIR, ref.dir), safeFile) } : findTemplateFile(safeFile);
      const fullPath = hit && hit.path;
      if (!fullPath) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Forbidden' }));
        return;
      }
      if (!fullPath || !fs.existsSync(fullPath)) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'File not found' }));
        return;
      }
      const content = fs.readFileSync(fullPath, 'utf-8');
      res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' });
      res.end(content);
    } catch (err) {
      console.error('Prompt template read error:', err.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // POST /api/prompt/backup — backup a prompt file before modification
  if (urlPath === '/api/prompt/backup' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Request too large' }));
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        const safeFile = sanitizeFileName(parsed.file);
        if (!safeFile) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid file name' }));
          return;
        }
        const ref = parsed.sourceDir === 'template' ? splitTemplateRef(parsed.file) : { dir: null, file: safeFile };
        const hit = parsed.sourceDir === 'template' && !ref.dir ? findTemplateFile(safeFile) : null;
        const filePath = hit ? hit.path : resolveInside(path.join(PROMPT_DIR, ref.dir || 'general'), safeFile);
        if (!filePath) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Forbidden' }));
          return;
        }
        const info = createBackup(filePath, parsed.sourceDir === 'template' ? LIBRARY_BAK_DIR : BAK_DIR, parsed.sourceDir === 'template' ? 'template' : 'save');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, backup: info ? info.backupFile : null }));
      } catch (err) {
        console.error('Prompt backup error:', err.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // GET /api/log/tail?stream=server|client&lines=200 — 读取日志末尾若干行（原始 JSON Lines，供设置面板展示）
  if (urlPath === '/api/log/tail' && req.method === 'GET') {
    const q = new URL(req.url, 'http://localhost').searchParams;
    const stream = q.get('stream') === 'client' ? 'client' : 'server';
    let lines = parseInt(q.get('lines'), 10);
    if (!(lines > 0)) lines = 200;
    if (lines > 500) lines = 500;
    try {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ stream, file: logPath(stream), lines: readLogTail(stream, lines) }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // POST /api/log — 前端上报（client.log），上限 64KB；只记摘要，不记节点正文
  if (urlPath === '/api/log' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    let size = 0;
    req.on('data', chunk => { size += chunk.length; if (size <= CLIENT_LOG_MAX_BODY) body += chunk; });
    req.on('end', async () => {
      if (size > CLIENT_LOG_MAX_BODY) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'log body too large' }));
        return;
      }
      let parsed;
      try { parsed = JSON.parse(body); } catch (_) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'invalid log body' }));
        return;
      }
      const level = LOG_LEVELS.indexOf(parsed && parsed.level) >= 0 ? parsed.level : 'info';
      const msg = String((parsed && parsed.msg) || '').slice(0, 2000) || '(empty)';
      writeLogLine('client', level, msg, parsed ? parsed.data : null);
      // 2026-12-27 批次 1（C）：client 日志量小，响应前落盘，前端上报后立即 /api/log/tail 能读到。
      try { flushLogsSync('client'); } catch (_) {}
      res.writeHead(204);
      res.end();
    });
    return;
  }

  // /api/config — Read project configuration
  if (urlPath === '/api/config') {
    try {
      const configPath = configJsonPath();
      let config = {};
      if (fs.existsSync(configPath)) {
        const content = fs.readFileSync(configPath, 'utf-8');
        // Remove comments before parsing JSON
        config = JSON.parse(content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ...config,
        debugLog: config.debugLog === true,
        version: readAppVersion(),
        workDir: WORK_DIR,
        // 2026-12-24：数据目录 = 数据根（vcsop/）的上一级；网页端由 config.json 的 dataDir 决定
        dataDir: path.basename(WORK_DIR) === 'vcsop' ? path.dirname(WORK_DIR) : WORK_DIR,
        dataDirSetting: dataDirSetting(),
        defaultWorkDir: computeWorkDirFrom(DATA_BASE_DIR, dataDirSetting()),
        dataBaseDir: DATA_BASE_DIR,
        seedsDir: seedsDir(),
        legacyDataDirs: legacyDataDirs(),
        localTodoDir: TODO_DIR,
        // 2026-12-23：设置页显示真实目录（旧界面把 Prompt 目录写成 WORK_DIR/prompt/，已过期）
        todosDir: TODO_DIR,
        libraryDir: PROMPT_DIR,
        historyDir: HISTORY_DIR,
        exportsDir: EXPORTS_DIR,
        backupsDir: BACKUP_ROOT,
        maxBackups: maxBackups,
        optimizationTreeDir: optimizationTreeRoot().configured,
        optimizationTreeRoot: optimizationTreeRoot().root,
        logLevel: logLevel,
        logDir: LOG_DIR,
        serverLog: logPath('server'),
        clientLog: logPath('client')
      }));
    } catch (err) {
      console.error('Config read error:', err.message);
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Failed to read config');
    }
    return;
  }

  // /api/config/debug — 6C：诊断开关，写入 config.json 的 debugLog（保留其他键，原子写）
  if (urlPath === '/api/config/debug' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    let size = 0;
    req.on('data', chunk => { size += chunk.length; if (size <= 64 * 1024) body += chunk; });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        if (typeof parsed.debugLog !== 'boolean') throw new Error('debugLog must be boolean');
        const cfg = readProjectConfig();
        cfg.debugLog = parsed.debugLog;
        writeAtomic(configJsonPath(), JSON.stringify(cfg, null, 2) + '\n');
        applyDebugLogFromConfig();
        logInfo('debugLog updated to', cfg.debugLog, '(logLevel=' + logLevel + ')');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, debugLog: cfg.debugLog, logLevel: logLevel }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // /api/config/max-backups - Update max backups count
  if (urlPath === '/api/config/max-backups' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        const newVal = parseInt(parsed.maxBackups, 10);
        if (isNaN(newVal) || newVal < 1) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid value' }));
          return;
        }
        maxBackups = newVal;
        logInfo('maxBackups updated to', maxBackups);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, maxBackups: maxBackups }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid request' }));
      }
    });
    return;
  }

  // /api/config/max-backups - Get current max backups count
  if (urlPath === '/api/config/max-backups' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ maxBackups: maxBackups }));
    return;
  }

  // /api/files/tree - Get directory tree with exclusion support
  // Optimization 工作目录路径配置（2026-12-23）：GET 读取；POST { path } 保存（空 = 恢复默认服务工作目录）。
  if (urlPath === '/api/config/optimization-tree') {
    const info = optimizationTreeRoot();
    let exists = false;
    try { exists = fs.statSync(info.root).isDirectory(); } catch (_) {}
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ configured: info.configured, root: info.root, defaultRoot: WORK_DIR, exists, isDefault: !info.configured }));
      return;
    }
    if (req.method === 'POST') {
      let body = '', size = 0;
      req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
      req.on('data', chunk => { size += chunk.length; if (size <= 8 * 1024) body += chunk; });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const raw = parsed.path === undefined || parsed.path === null ? '' : String(parsed.path).trim();
          if (raw.length > 1024 || raw.indexOf('\u0000') !== -1) throw new Error('路径过长或包含非法字符');
          const resolved = raw ? path.resolve(WORK_DIR, raw) : WORK_DIR;
          let st = null;
          try { st = fs.statSync(resolved); } catch (_) {}
          if (!st || !st.isDirectory()) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'TREE_DIR_NOT_FOUND', message: '目录不存在或不是文件夹：' + resolved }));
            return;
          }
          const cfg = readProjectConfig();
          if (raw) cfg.optimizationTreeDir = raw; else delete cfg.optimizationTreeDir;
          writeAtomic(configJsonPath(), JSON.stringify(cfg, null, 2) + '\n');
          logInfo('optimizationTreeDir updated to', raw || '(默认工作目录)', '->', resolved);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, configured: raw, root: resolved, defaultRoot: WORK_DIR, exists: true, isDefault: !raw }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'INVALID_PATH', message: err.message }));
        }
      });
      return;
    }
  }
  // 2026-12-25 DeckScript“面向对象脚本工作目录”（设置 → 配置）：GET 读取；POST { path } 保存（空 = 恢复默认）。
  // 与 Optimization 工作目录相同的规则：持久化用户输入原文，相对路径按服务工作目录解析，绝对路径原样使用。
  if (urlPath === '/api/config/deckscript-dir') {
    const info = deckscriptRoot();
    let exists = false;
    try { exists = fs.statSync(info.root).isDirectory(); } catch (_) {}
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      // 2026-12-28 第 12 批（3.2）：b/c/调用记录固定在 <数据目录>/vcsop/deckscript/history/（不随工作目录移动），供信息栏显示“输出目录”
      res.end(JSON.stringify({ configured: info.configured, root: info.root.replace(/\\/g, '/'), defaultRoot: info.defaultRoot.replace(/\\/g, '/'), exists, isDefault: !info.configured,
        historyRoot: dataRel(deckHistoryRoot()), historyDir: deckHistoryRoot().replace(/\\/g, '/') }));
      return;
    }
    if (req.method === 'POST') {
      let body = '', size = 0;
      req.setEncoding('utf8');
      req.on('data', chunk => { size += chunk.length; if (size <= 8 * 1024) body += chunk; });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const raw = parsed.path === undefined || parsed.path === null ? '' : String(parsed.path).trim();
          if (raw.length > 1024 || raw.indexOf('\u0000') !== -1) throw new Error('路径过长或包含非法字符');
          const resolved = raw ? path.resolve(WORK_DIR, raw) : deckscriptDefaultRoot();
          let st = null;
          try { st = fs.statSync(resolved); } catch (_) {}
          if (!st || !st.isDirectory()) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'TREE_DIR_NOT_FOUND', message: '目录不存在或不是文件夹：' + resolved }));
            return;
          }
          const cfg = readProjectConfig();
          if (raw) cfg.deckScriptDir = raw; else delete cfg.deckScriptDir;
          writeAtomic(configJsonPath(), JSON.stringify(cfg, null, 2) + '\n');
          logInfo('deckScriptDir updated to', raw || '(默认)', '->', resolved);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, configured: raw, root: resolved.replace(/\\/g, '/'), defaultRoot: deckscriptDefaultRoot().replace(/\\/g, '/'), exists: true, isDefault: !raw }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'INVALID_PATH', message: err.message }));
        }
      });
      return;
    }
  }
  // 2026-12-27 第 7 轮 Bug 1：Slide“输入脚本（c）默认目录”（设置 → 配置 →“Slide 输入脚本目录”）。
  // GET 读取；POST { path } 保存（空 = 恢复默认 = 跟随 DeckScript 生成的 c 目录 vcsop/deckscript/history/c/，2026-12-28 第 12 批 Q18）。规则同 /api/config/deckscript-dir。
  if (urlPath === '/api/config/slide-dir') {
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(slideScriptInfo()));
      return;
    }
    if (req.method === 'POST') {
      let body = '', size = 0;
      req.setEncoding('utf8');
      req.on('data', chunk => { size += chunk.length; if (size <= 8 * 1024) body += chunk; });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const raw = parsed.path === undefined || parsed.path === null ? '' : String(parsed.path).trim();
          if (raw.length > 1024 || raw.indexOf('\u0000') !== -1) throw new Error('路径过长或包含非法字符');
          const resolved = raw ? path.resolve(WORK_DIR, raw) : deckHistoryDir('c');
          let st = null;
          try { st = fs.statSync(resolved); } catch (_) {}
          if (!raw && !st) { try { fs.mkdirSync(resolved, { recursive: true }); st = fs.statSync(resolved); } catch (_) { st = null; } }
          if (!st || !st.isDirectory()) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'TREE_DIR_NOT_FOUND', message: '目录不存在或不是文件夹：' + resolved }));
            return;
          }
          const cfg = readProjectConfig();
          if (raw) cfg.slideScriptDir = raw; else delete cfg.slideScriptDir;
          writeAtomic(configJsonPath(), JSON.stringify(cfg, null, 2) + '\n');
          logInfo('slideScriptDir updated to', raw || '(跟随 DeckScript 生成记录 c 目录)', '->', resolved);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(Object.assign({ success: true }, slideScriptInfo())));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'INVALID_PATH', message: err.message }));
        }
      });
      return;
    }
  }
  // ===== 2026-12-24 节点挂载：有效性检测 + 本机文件对话框 =====
  // 只读检测：map 读根标题；file 只 stat 不读内容；url 只校验格式。路径穿越一律拒绝。
  function linkInside(base, rel) {
    if (typeof rel !== 'string' || !rel || path.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel)) return null;
    const abs = path.resolve(base, ...rel.split('/'));
    const r = path.relative(base, abs);
    if (!r || r.startsWith('..') || path.isAbsolute(r)) return null;
    return abs;
  }
  function linkRootTitle(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    for (const line of lines) { const m = line.match(/^#\s+(.+)$/); if (m) return m[1].trim().slice(0, 120); if (line.trim()) break; }
    return '';
  }
  function checkOneLink(entry) {
    const out = { state: 'ok', exists: false };
    const type = entry && entry.type;
    if (type === 'url') {
      const u = String(entry.url || '');
      out.exists = true;
      if (!/^https?:\/\/[^\s]+$/i.test(u)) out.state = 'invalid';
      return out;
    }
    if (type !== 'map' && type !== 'file') { out.state = 'invalid'; return out; }
    const base = type === 'map' ? 'workdir' : (entry.base === 'absolute' ? 'absolute' : 'workdir');
    let abs = null;
    if (base === 'absolute') {
      if (!path.isAbsolute(String(entry.path || '')) || String(entry.path || '').split(/[\\/]/).includes('..')) { out.state = 'invalid'; return out; }
      abs = path.normalize(String(entry.path)); out.external = true;
    } else {
      abs = linkInside(WORK_DIR, String(entry.path || ''));
      if (!abs) { out.state = 'invalid'; return out; }
      if (type === 'map' && !abs.startsWith(TODO_DIR + path.sep)) { out.state = 'invalid'; return out; }
    }
    out.path = abs;
    try {
      const st = fs.statSync(abs);
      out.exists = true; out.size = st.size; out.mtime = st.mtime.toISOString(); out.kind = st.isFile() ? 'file' : (st.isDirectory() ? 'directory' : 'other');
      if (type === 'map' || out.kind !== 'file') {
        if (type === 'map' && (!st.isFile() || !/\.md$/i.test(abs))) out.state = 'type-mismatch';
        else if (type === 'map' && st.isFile()) {
          try { out.title = linkRootTitle(fs.readFileSync(abs, 'utf-8')); } catch (_) {}
        }
      }
    } catch (e) { out.state = 'missing'; }
    return out;
  }
  if (urlPath === '/api/links/check' && req.method === 'POST') {
    let body = '', bodySize = 0, tooLarge = false;
    req.setEncoding('utf8');
    req.on('data', chunk => { bodySize += chunk.length; if (bodySize > 1024 * 1024) tooLarge = true; else body += chunk; });
    req.on('end', () => {
      const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
      if (tooLarge) return send(413, { error: 'Request too large' });
      let data; try { data = JSON.parse(body || '{}'); } catch (e) { return send(400, { error: 'Invalid JSON' }); }
      const list = Array.isArray(data.links) ? data.links.slice(0, 200) : null;
      if (!list) return send(400, { error: 'links 必须是数组' });
      const results = list.map(x => { try { return checkOneLink(x); } catch (e) { return { state: 'invalid', exists: false, error: e.message }; } });
      try { writeLogLine('server', 'info', '[links] check', { count: list.length, missing: results.filter(r => r.state === 'missing').length }); } catch (_) {}
      send(200, { results });
    });
    return;
  }
  // 本机系统文件对话框（只选单个文件，不校验格式，只返回绝对路径，不读内容）。三端共用同一实现。
  // 2026-12-25 DeckScript：kind = 'file'（选择参考文件）| 'folder'（选择文件夹，/api/dialog/open-folder）。
  // 2026-12-26 plab：可选 initial（绝对路径，已存在）作为对话框初始位置；只影响打开位置，不改变选择结果。
  function dialogScript(kind, initial) {
    const isFolder = kind === 'folder';
    const title = isFolder ? '选择文件夹' : '选择参考文件';
    const init = initial && path.isAbsolute(initial) ? initial : '';
    const psq = (s) => '"' + String(s).replace(/`/g, '``').replace(/"/g, '""') + '"';
    const os = require('os');
    const dir = path.join(os.tmpdir(), 'vcsop-dialog');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = Date.now() + '-' + process.pid;
    if (process.platform === 'win32') {
      const ps1 = path.join(dir, 'open-' + stamp + '.ps1');
      const out = path.join(dir, 'open-' + stamp + '.txt');
      const err = path.join(dir, 'open-' + stamp + '.err');
      // 2026-12-24 修复：Windows PowerShell 5.1 按系统 ANSI 代码页读取 .ps1，UTF-8 无 BOM 的中文标题会被误解析（退出码 1）；
      // 必须写 UTF-8 BOM。错误信息另写 UTF-8 的 .err 文件，避免 stderr 的 OEM 编码在 Node 中显示为乱码。
      fs.writeFileSync(ps1, '\uFEFF' + [
        'param([string]$OutFile)',
        '$ErrorActionPreference = "Stop"',
        'try {',
        'Add-Type -AssemblyName System.Windows.Forms',
        isFolder ? '$d = New-Object System.Windows.Forms.FolderBrowserDialog' : '$d = New-Object System.Windows.Forms.OpenFileDialog',
        isFolder ? ('$d.Description = "' + title + '"') : ('$d.Title = "' + title + '"'),
        isFolder ? '$d.ShowNewFolderButton = $true' : '$d.CheckFileExists = $true',
        isFolder ? '' : '$d.Multiselect = $false',
        init ? (isFolder ? '$d.SelectedPath = ' + psq(init) : '$d.InitialDirectory = ' + psq(init)) : '',
        '$w = New-Object System.Windows.Forms.Form',
        '$w.TopMost = $true; $w.ShowInTaskbar = $false; $w.WindowState = "Minimized"',
        '$w.Show(); $w.Activate() | Out-Null',
        '$r = $d.ShowDialog($w)',
        '$w.Close()',
        isFolder ? 'if ($r -eq "OK" -and $d.SelectedPath) { [IO.File]::WriteAllText($OutFile, $d.SelectedPath, (New-Object Text.UTF8Encoding($false))) } else { exit 2 }' : 'if ($r -eq "OK") { [IO.File]::WriteAllText($OutFile, $d.FileName, (New-Object Text.UTF8Encoding($false))) } else { exit 2 }',
        '} catch { [IO.File]::WriteAllText($OutFile + ".err", $_.Exception.Message, (New-Object Text.UTF8Encoding($false))); exit 1 }'
      ].filter(Boolean).join('\r\n'), 'utf8');
      return { cmd: 'powershell', args: ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', ps1, out], out, err, cleanup: [ps1, out, err] };
    }
    if (process.platform === 'darwin') {
      return { cmd: 'osascript', args: ['-e', 'POSIX path of (choose ' + (isFolder ? 'folder' : 'file') + ' with prompt "' + title + '"' + (init ? ' default location POSIX file "' + init.replace(/\\/g, '/').replace(/"/g, '\\"') + '"' : '') + ')'], stdout: true };
    }
    const zenInit = init ? ['--filename=' + (isFolder ? init.replace(/\/?$/, '/') : init)] : [];
    return { cmd: 'zenity', args: isFolder ? ['--file-selection', '--directory', '--title=' + title].concat(zenInit) : ['--file-selection', '--title=' + title].concat(zenInit), stdout: true };
  }
  // 内置本机文件浏览器（系统对话框在 macOS 权限/无 GUI 会话下可能不可用时兜底；只列目录，不读文件内容）
  function browseRoots() {
    const os = require('os');
    const roots = [];
    const home = os.homedir();
    roots.push({ label: '工作目录', path: path.resolve(WORK_DIR).replace(/\\/g, '/') });
    if (home) roots.push({ label: '用户主目录', path: home.replace(/\\/g, '/') });
    if (process.platform === 'win32') {
      for (let c = 65; c <= 90; c++) { const d = String.fromCharCode(c) + ':/'; try { if (fs.existsSync(d)) roots.push({ label: String.fromCharCode(c) + ' 盘', path: d }); } catch (_) {} }
    } else {
      roots.push({ label: '根目录', path: '/' });
      if (process.platform === 'darwin') { try { for (const n of fs.readdirSync('/Volumes')) roots.push({ label: '宗卷', path: '/Volumes/' + n }); } catch (_) {} }
      else { for (const p of ['/mnt', '/media']) { try { for (const n of fs.readdirSync(p)) roots.push({ label: p, path: p + '/' + n }); } catch (_) {} } }
    }
    return roots;
  }
  if (urlPath === '/api/dialog/browse' && req.method === 'GET') {
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
    const os = require('os');
    let p = String((req.url.split('?')[1] || '').split('&').map(x => x.split('=')).filter(x => x[0] === 'path').map(x => { try { return decodeURIComponent(x.slice(1).join('=')); } catch (_) { return ''; } })[0] || '').trim();
    if (!p || p === '~') p = os.homedir();
    else if (p.startsWith('~/') || p.startsWith('~\\')) p = path.join(os.homedir(), p.slice(2));
    let abs = path.resolve(p);
    try {
      if (fs.statSync(abs).isFile()) abs = path.dirname(abs);
      const names = fs.readdirSync(abs);
      const truncated = names.length > 3000;
      const entries = names.slice(0, 3000).map(n => {
        const full = path.join(abs, n);
        try { const st = fs.statSync(full); return { name: n, path: full.replace(/\\/g, '/'), dir: st.isDirectory(), size: st.isFile() ? st.size : 0, mtime: st.mtimeMs }; }
        catch (_) { return null; }
      }).filter(Boolean).sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name, 'zh'));
      const parent = path.dirname(abs);
      const cip = String((req.socket && req.socket.remoteAddress) || '');
      const remote = !!cip && !(cip === '127.0.0.1' || cip === '::1' || cip === '::ffff:127.0.0.1');
      try { writeLogLine('server', 'info', '[attach] dialog.browse', { path: abs, count: entries.length, remote }); } catch (_) {}
      send(200, { path: abs.replace(/\\/g, '/'), parent: parent === abs ? '' : parent.replace(/\\/g, '/'), entries, roots: browseRoots(), truncated, remote, client: cip.replace(/^::ffff:/, '') });
    } catch (e) { send(404, { error: e && e.code === 'EACCES' ? '没有权限读取该文件夹' : String(e && e.message || e).slice(0, 200) }); }
    return;
  }
  function handleOpenDialog(kind) {
    const isFolder = kind === 'folder';
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
    const origin = req.headers.origin || '';
    if (origin && origin !== 'http://' + req.headers.host) return send(403, { error: 'Forbidden origin' });
    if (req.headers['x-vcsop-dialog'] !== '1') return send(403, { error: 'Forbidden' });
    // 2026-12-25：系统对话框只能出现在“运行服务的电脑”上。远程访问（如 Mac 通过局域网打开 Windows 上的服务）时跳过，
    // 直接让前端用内置“选择本机文件”浏览服务器电脑的文件，避免对话框弹在另一台电脑上、120 秒超时。
    const clientIp = String((req.socket && req.socket.remoteAddress) || '');
    const isLoopback = !clientIp || clientIp === '127.0.0.1' || clientIp === '::1' || clientIp === '::ffff:127.0.0.1';
    if (!isLoopback) {
      const shown = clientIp.replace(/^::ffff:/, '');
      try { writeLogLine('server', 'info', '[attach] dialog.remote', { client: shown }); } catch (_) {}
      return send(200, { cancelled: false, remote: true, error: '远程访问（来自 ' + shown + '）：系统文件对话框只会在运行服务的电脑上弹出，已改用“选择本机文件”浏览服务器电脑上的文件' });
    }
    let spec;
    // ?initial=：打开位置（plab 设置页“浏览…”传当前 vault 目录）；不存在或非绝对路径时忽略
    let initial = '';
    try {
      const q = (req.url.split('?')[1] || '').split('&').map(x => x.split('=')).filter(x => x[0] === 'initial').map(x => { try { return decodeURIComponent(x.slice(1).join('=')); } catch (_) { return ''; } })[0] || '';
      if (q && path.isAbsolute(q)) { try { if (fs.statSync(q).isDirectory()) initial = path.normalize(q); } catch (_) {} }
    } catch (_) {}
    try { spec = dialogScript(kind, initial); } catch (e) { return send(500, { error: e.message }); }
    const started = Date.now();
    try { writeLogLine('server', 'info', isFolder ? '[deckscript] dialog.open-folder' : '[attach] dialog.open', { platform: process.platform }); } catch (_) {}
    // 2026-12-25 修复：超时/error/close 可能先后触发，done 必须只执行一次（否则 ERR_HTTP_HEADERS_SENT 会让整个服务崩溃）
    let settled = false;
    const done = (obj) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      for (const p of spec.cleanup || []) { try { fs.unlinkSync(p); } catch (_) {} }
      try { writeLogLine('server', obj.error ? 'warn' : 'info', '[attach] dialog.result', { cancelled: !!obj.cancelled, error: obj.error || '', ms: Date.now() - started }); } catch (_) {}
      send(200, obj);
    };
    let child;
    try { child = require('child_process').spawn(spec.cmd, spec.args, { windowsHide: true }); }
    catch (e) { return done({ cancelled: false, error: '无法启动系统对话框：' + e.message }); }
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d.toString(); });
    child.stderr.on('data', d => { stderr += d.toString(); });
    const timer = setTimeout(() => { done({ cancelled: false, error: '对话框超时（120 秒），请重试或使用“选择本机文件”或“粘贴路径”' }); try { child.kill(); } catch (_) {} }, 120000);
    child.on('error', e => done({ cancelled: false, error: '系统对话框不可用：' + e.message }));
    child.on('close', code => {
      if (settled) return;
      clearTimeout(timer);
      if (code === 2 || (process.platform === 'darwin' && /User canceled|-128|-1743/.test(stderr))) return done({ cancelled: true });
      if (code !== 0) {
        let detail = (stderr || '').trim();
        if (spec.err) { try { const t = fs.readFileSync(spec.err, 'utf8').trim(); if (t) detail = t; } catch (_) {} }
        if (process.platform === 'darwin' && /-1743/.test(detail)) detail = 'macOS 未授权“自动化/控制其他应用”，请在“系统设置 → 隐私与安全性 → 自动化”中允许 Chrome 终端等宿主控制系统';
        return done({ cancelled: false, error: '系统对话框失败（退出码 ' + code + '）：' + detail.slice(0, 300) });
      }
      let picked = stdout;
      if (spec.out) { try { picked = fs.readFileSync(spec.out, 'utf8'); } catch (_) { picked = ''; } }
      picked = String(picked || '').replace(/[\r\n]+$/, '');
      if (!picked) return done({ cancelled: true });
      if (isFolder) {
        try { if (!fs.statSync(picked).isDirectory()) return done({ cancelled: false, error: '选择的不是文件夹' }); } catch (e) { return done({ cancelled: false, error: '选择的文件夹不可访问：' + e.message }); }
      } else {
        try { if (!fs.statSync(picked).isFile()) return done({ cancelled: false, error: '选择的不是文件' }); }
      catch (e) { return done({ cancelled: false, error: '选择的文件不可访问：' + e.message }); }
      }
      done({ cancelled: false, path: path.resolve(picked).replace(/\\/g, '/') });
    });
  }
  if (urlPath === '/api/dialog/open-file' && req.method === 'POST') { handleOpenDialog('file'); return; }
  if (urlPath === '/api/dialog/open-folder' && req.method === 'POST') { handleOpenDialog('folder'); return; }
  // 2026-12-25 DeckScript：在“运行服务的电脑”上用文件管理器打开一个已有文件夹（不选择、不阻塞）。
  if (urlPath === '/api/dialog/reveal' && req.method === 'POST') {
    readBodyJson(req, res, 8 * 1024, data => {
      const p = path.resolve(String((data && data.path) || ''));
      let st = null; try { st = fs.statSync(p); } catch (_) {}
      if (!st || !st.isDirectory()) { const e = new Error('文件夹不存在：' + p); e.status = 404; throw e; }
      const cmd = process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open';
      try {
        const child = require('child_process').spawn(cmd, [p], { detached: true, stdio: 'ignore', windowsHide: false });
        child.on('error', () => {});
        child.unref();
      } catch (e) { const err = new Error('无法打开文件管理器：' + e.message); err.status = 500; throw err; }
      const cip = String((req.socket && req.socket.remoteAddress) || '');
      const remote = !!cip && !(cip === '127.0.0.1' || cip === '::1' || cip === '::ffff:127.0.0.1');
      try { writeLogLine('server', 'info', '[deckscript] dialog.reveal', { path: p, remote }); } catch (_) {}
      sendJson(res, { ok: true, path: p.replace(/\\/g, '/'), remote, message: remote ? '已在运行服务的电脑上打开：' + p : '' });
    });
    return;
  }

  if (urlPath === '/api/files/tree' && req.method === 'GET') {
    try {
      const configPath = PROMPT_CONFIG_PATH;
      let excludedPatterns = [];
      if (fs.existsSync(configPath)) {
        const configContent = fs.readFileSync(configPath, 'utf-8');
        const configData = JSON.parse(configContent);
        excludedPatterns = configData.excluded_patterns || [];
      }
      const queryPath = new URL(req.url, 'http://localhost').searchParams.get('path');
      // 工作目录树（A1）：插件模式下 BASE_DIR 是插件代码目录，数据在 WORK_DIR；
      // L 阶段起根目录可由设置“配置”页指定（默认 WORK_DIR）。
      // 2026-12-25 DeckScript：?root=deckScript 时改用“面向对象脚本工作目录”（只允许 opt / deckScript 两个根）。
      // 2026-12-27 第 7 轮：新增 ?root=slide（Slide 输入脚本 c 的默认目录，默认跟随 deckScript，可在设置中单独指定）。
      const rootParam = new URL(req.url, 'http://localhost').searchParams.get('root') || 'opt';
      if (rootParam !== 'opt' && rootParam !== 'deckScript' && rootParam !== 'slide') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'INVALID_ROOT' }));
        return;
      }
      const treeRoot = rootParam === 'deckScript' ? deckscriptRoot().root : rootParam === 'slide' ? slideScriptRoot().root : optimizationTreeRoot().root;
      if (!fs.existsSync(treeRoot)) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'TREE_DIR_NOT_FOUND', message: '工作目录配置路径不存在：' + treeRoot, root: treeRoot }));
        return;
      }
      const targetPath = queryPath ? resolveInside(treeRoot, queryPath) : treeRoot;
      if (!targetPath) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Access denied' }));
        return;
      }

      let itemCount = 0, fileCount = 0, dirCount = 0;
      // P3 / P3-5：知识清单统计范围——记录被 excluded_patterns 排除的项（名称、数量），不列内容。
      const excludedStats = { count: 0, sample: [], rules: excludedPatterns.slice(0, 50) };
      const MAX_DEPTH = 8;
      const MAX_ITEMS = 2000;
      function buildTree(dirPath, relPath, depth) {
        const items = [];
        if (depth > MAX_DEPTH) return items;
        let entries;
        try { entries = fs.readdirSync(dirPath, { withFileTypes: true }); } catch (e) { return items; }
        for (const entry of entries) {
          if (itemCount >= MAX_ITEMS) break;
          const name = entry.name;
          const itemRelPath = relPath ? relPath + '/' + name : name;
          let excluded = false;
          for (const pattern of excludedPatterns) {
            if (name === pattern || itemRelPath === pattern || itemRelPath.startsWith(pattern + '/')) {
              excluded = true; break;
            }
          }
          if (excluded) { excludedStats.count++; if (excludedStats.sample.length < 20) excludedStats.sample.push(itemRelPath); continue; }
          itemCount++;
          if (entry.isDirectory()) {
            dirCount++;
            const children = buildTree(path.join(dirPath, name), itemRelPath, depth + 1);
            items.push({ name: name, type: 'dir', path: itemRelPath, children: children });
          } else {
            fileCount++;
            items.push({ name: name, type: 'file', path: itemRelPath });
          }
        }
        return items;
      }

      const tree = buildTree(targetPath, queryPath || '', 0);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      // 2026-12-25：root 保持原有格式（path.resolve 结果，Windows 为反斜杠）；新增 rootKind 供 DeckScript 页识别。
      res.end(JSON.stringify({ tree: tree, root: treeRoot, rootKind: rootParam, stats: { files: fileCount, dirs: dirCount, excludedCount: excludedStats.count,
        excludedSample: excludedStats.sample, excludedRules: excludedStats.rules, limited: itemCount >= MAX_ITEMS } }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }


  // D9-A 交付包：由归档 JSON 重新渲染 md → exports/<bundle>/（不修改归档、不写 journal、不备份）
  if (urlPath === '/api/prompt/export' && req.method === 'POST') {
    let body = '', bodySize = 0, tooLarge = false;
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        tooLarge = true;
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'BODY_TOO_LARGE' }));
      } else if (!tooLarge) body += chunk;
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        const data = JSON.parse(body || '{}');
        const result = exportBundle(data.bundleId, data.knowledge, { jsonFile: data.jsonFile, knowledgeRoot: optimizationTreeRoot().root });
        logInfo('[export] bundle', result.bundleId, 'knowledge', result.knowledge.count, 'bytes', result.knowledge.bytes);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(result));
      } catch (e) {
        logWarn('[export]', e.code || e.message);
        res.writeHead(e.status || 500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: e.code || 'EXPORT_FAILED', message: e.message }));
      }
    });
    return;
  }
  if (urlPath === '/api/prompt/export/reveal' && req.method === 'POST') {
    let body = '', bodySize = 0, tooLarge = false;
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > 64 * 1024) {
        tooLarge = true;
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'BODY_TOO_LARGE' }));
      } else if (!tooLarge) body += chunk;
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        const data = JSON.parse(body || '{}');
        const dir = revealExportDir(data.bundleId);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ dir }));
      } catch (e) {
        res.writeHead(e.status || 500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: e.code || 'REVEAL_FAILED', message: e.message }));
      }
    });
    return;
  }
  const exportDeckMatch = urlPath.match(/^\/api\/prompt\/export\/([^/]+)\/Deck\.md$/);
  if (exportDeckMatch && req.method === 'GET') {
    try {
      const dir = resolveExportDir(decodeURIComponent(exportDeckMatch[1]));
      const md = fs.readFileSync(path.join(dir, 'Deck.md'), 'utf-8');
      res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(md);
    } catch (e) {
      res.writeHead(e.status || 500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: e.code || 'EXPORT_READ_FAILED', message: e.message }));
    }
    return;
  }

  // B1/F1：成对保存，放在 historylog/:file 通用 GET 路由之前。
  if (urlPath === '/api/prompt/historylog/pair' && req.method === 'POST') {
    let body = '', bodySize = 0, tooLarge = false;
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        tooLarge = true;
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'PAIR_TOO_LARGE' }));
      } else if (!tooLarge) body += chunk;
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        const data = JSON.parse(body);
        const result = savePair(HISTORY_DIR, data.mdFileName, data.mdContent, data.jsonFileName, data.jsonContent, data.bundleId);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(result));
      } catch (e) {
        const status = e.code === 'FILE_EXISTS' ? 409 : (['INVALID_NAME', 'MISSING_BUNDLE', 'BAD_JSON', 'BUNDLE_MISMATCH', 'MD_BUNDLE_MISMATCH', 'PAIR_TOO_LARGE'].indexOf(e.code) >= 0 ? 400 : 500);
        logWarn('[historylog/pair]', e.code || e.message);
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: e.code || 'PAIR_SAVE_FAILED', message: e.message, rollbackOk: e.rollbackOk !== false }));
      }
    });
    return;
  }

  // /api/prompt/historylog - Create or list history log files
  const historyLogMatch = urlPath.match(/^\/api\/prompt\/historylog\/?$/);
  if (historyLogMatch) {
    if (!fs.existsSync(HISTORY_DIR)) fs.mkdirSync(HISTORY_DIR, { recursive: true });

    if (req.method === 'GET') {
      try {
        const urlObj = new URL(req.url, 'http://localhost');
        const page = parseInt(urlObj.searchParams.get('page') || '1');
        const limit = parseInt(urlObj.searchParams.get('limit') || '30');
        const searchType = urlObj.searchParams.get('searchType') || '';
        const search = urlObj.searchParams.get('search') || '';
        // 2026-12-18：HistoryLog 搜索项 = 文件名 / 节点标题 / 最近5个 / 最近1天 / 最近1周；types = md,json
        const mode = urlObj.searchParams.get('mode') || '';
        const q = (urlObj.searchParams.get('q') || '').toLowerCase();
        const typesParam = (urlObj.searchParams.get('types') || 'md,json').toLowerCase();
        const wantMd = typesParam.indexOf('md') >= 0;
        const wantJson = typesParam.indexOf('json') >= 0;
        // 2026-12-28 第 13 批（3.6）：source=builder,prompt,deck,a,llm（逗号分隔；缺省 = 全部）
        const sourceParam = (urlObj.searchParams.get('source') || '').toLowerCase().split(',').map(s => s.trim()).filter(s => HISTORY_SOURCES.indexOf(s) >= 0);
        let files = [];
        if (fs.existsSync(HISTORY_DIR)) files = listHistoryFiles(HISTORY_DIR);
        if (!wantMd || !wantJson) {
          files = files.filter(f => (/\.json$/i.test(f.name) ? wantJson : wantMd));
        }
        if (sourceParam.length && sourceParam.length < HISTORY_SOURCES.length) {
          files = files.filter(f => sourceParam.indexOf(f.source) >= 0);
        }
        if (mode === 'name' && q) {
          files = files.filter(f => f.name.toLowerCase().indexOf(q) >= 0);
        } else if (mode === 'title' && q) {
          files = files.filter(f => historyTitleMatches(f, q));
        } else if (mode === 'recent5') {
          files = files.slice(0, 5);
        } else if (mode === 'day1' || mode === 'week7') {
          const span = (mode === 'day1' ? 24 : 24 * 7) * 3600 * 1000;
          const from = Date.now() - span;
          files = files.filter(f => f.time >= from);
        } else if (!mode && search) {
          // 兼容旧参数（searchType=uuid 按文件名，keyword 按内容）
          const s = search.toLowerCase();
          if (searchType === 'uuid') {
            files = files.filter(f => f.name.toLowerCase().indexOf(s) >= 0);
          } else {
            // keyword: search file content（只读 mtime 变化的文件，B3）
            files = files.filter(f => historyMatches(f, s));
          }
        }
        // 2026-12-28 第 12 批（3.3）：返回 {name, path, type, time}；path 相对 vcsop/historylog/（根目录 = name，a/、llm/ 子目录带前缀）
        // 2026-12-28 第 13 批（3.6）：加 source（builder / prompt / deck / a / llm）
        files = files.map(f => ({ name: f.name, path: f.path, type: f.type, source: f.source, time: f.time }));
        const total = files.length;
        const start = (page - 1) * limit;
        const paginated = files.slice(start, start + limit);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          files: paginated,
          total: total,
          page: page,
          totalPages: Math.ceil(total / limit)
        }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }

    if (req.method === 'POST') {
      try {
        let body = '';
        req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
          try {
            const data = JSON.parse(body);
            const rawName = data.fileName || ('prompt-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.md');
            // 保留扩展名：.md（Builder-md）与 .json（Builder-json）；只对基名净化
            const extMatch = /\.(md|json)$/i.exec(String(rawName));
            const ext = extMatch ? extMatch[1].toLowerCase() : 'md';
            const base = sanitizeName(String(rawName).replace(/\.(md|json)$/i, ''), 'prompt-' + Date.now());
            const safeName = base + '.' + ext;
            const filePath = resolveInside(HISTORY_DIR, safeName || '');
            if (!filePath) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Invalid file name' }));
              return;
            }
            // 2026-12-18：Builder 同秒同名不覆盖、不 +1，返回 409；overwrite 仅供测试/维护使用
            if (fs.existsSync(filePath) && !data.overwrite) {
              res.writeHead(409, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'FILE_EXISTS', file: path.basename(filePath) }));
              return;
            }
            writeAtomic(filePath, data.content || '');
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, file: path.basename(filePath) }));
          } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err.message }));
          }
        });
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }
  }

  // /api/prompt/historylog/:file - Get single history log file content
  const historyLogFileMatch = urlPath.match(/^\/api\/prompt\/historylog\/(.+)$/);
  if (historyLogFileMatch && req.method === 'GET') {
    try {
      const fileName = decodeURIComponent(historyLogFileMatch[1]);
      // 2026-12-28 第 12 批：支持子目录（a/<名>.md、llm/<名>.md）；不存在的子目录或越界路径 → 403
      const segs = fileName.split('/');
      const subOk = segs.length === 1 || (segs.length === 2 && HISTORY_SUBDIRS.indexOf(segs[0]) >= 0);
      const base = segs[segs.length - 1];
      const safeName = subOk ? (sanitizeFileName(base) || (/\.json$/i.test(base) && /^[^\/\\:*?"<>|]+$/.test(base) ? base : null)) : null;
      const filePath = safeName ? resolveInside(segs.length === 2 ? path.join(HISTORY_DIR, segs[0]) : HISTORY_DIR, safeName) : null;
      if (!filePath) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Access denied' }));
        return;
      }
      if (!fs.existsSync(filePath)) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'File not found' }));
        return;
      }
      const content = fs.readFileSync(filePath, 'utf-8');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ content: content }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // /api/frameworks/meta — 运行时目录（D3-A）+ 来源、收藏/停用、卡片信息覆盖（必须放在文件路由之前）
  if (urlPath === '/api/frameworks/meta') {
    if (req.method === 'GET') {
      try {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ ok: true, ...buildFrameworkCatalog() }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }
    if (req.method === 'POST') {
      let body = '', size = 0;
      req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
      req.on('data', chunk => { size += chunk.length; if (size <= 64 * 1024) body += chunk; });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const id = String(parsed.id || '').trim();
          if (!id || id.length > 128) throw new Error('缺少框架 id');
          const patch = {};
          if (typeof parsed.favorite === 'boolean') patch.favorite = parsed.favorite;
          if (typeof parsed.disabled === 'boolean') patch.disabled = parsed.disabled;
          if (parsed.reset === true) patch.reset = true;
          for (const k of ['name', 'description', 'defaultVariant']) if (typeof parsed[k] === 'string') patch[k] = parsed[k];
          for (const k of ['tags', 'useCases']) if (Array.isArray(parsed[k])) patch[k] = parsed[k].map(x => String(x));
          const meta = updateFrameworkMeta(id, patch);
          const item = buildFrameworkCatalog().frameworks.find(f => f.id === id) || null;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, id, meta, framework: item }));
        } catch (err) {
          res.writeHead(err.status || 400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }
  }

  // /api/frameworks/index.json — 兼容旧客户端；由 framework.json 即时生成，不再读取手写 index.json
  if (urlPath === '/api/frameworks/index.json' && req.method === 'GET') {
    try {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(frameworkIndexFromCatalog(buildFrameworkCatalog())));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // /api/frameworks/config — 框架分组&标签（设置 → 配置）；GET 缺失时返回默认值，POST 规范化后写入并备份
  if (urlPath === '/api/frameworks/config') {
    if (req.method === 'GET') {
      try {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ ok: true, path: 'vcsop/frameworks/framework-config.json', config: readFrameworkConfig() }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }
    if (req.method === 'POST') {
      let body = '', size = 0;
      req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
      req.on('data', chunk => { size += chunk.length; if (size <= 256 * 1024) body += chunk; });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const cfg = saveFrameworkConfig(parsed.config || parsed);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, config: cfg }));
        } catch (err) {
          res.writeHead(err.status || 400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }
  }

  // /api/library/sources — Library 模板来源（D4-A 推断：内置 / 内置·已修改 / 自定义）+ 内置新版提示（P2b 10.7）
  if (urlPath === '/api/library/sources' && req.method === 'GET') {
    try {
      const r = libraryTemplateSources();
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, sources: r.sources, updates: r.updates }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // ===== 2026-12-25 DeckScript（阶段 B：面向对象内容提示词）=====
  // 场景库 / 场景库配置 / 读取源脚本 a / 生成 b。只读写本地文件与纯函数拼接，不调用任何大模型。
  function readBodyJson(req, res, limit, cb) {
    let body = '', size = 0, tooLarge = false;
    req.setEncoding('utf8'); // 按字符串解码，避免多字节字符跨 chunk 被拆成 U+FFFD
    req.on('data', chunk => { size += chunk.length; if (size > (limit || 256 * 1024)) tooLarge = true; else body += chunk; });
    req.on('end', () => {
      if (tooLarge) { res.writeHead(413, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'BODY_TOO_LARGE' })); return; }
      let data; try { data = JSON.parse(body || '{}'); } catch (_) { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Invalid JSON' })); return; }
      try { cb(data); } catch (err) { res.writeHead(err.status || 500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: err.message })); }
    });
  }
  function sendJson(res, obj) { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
  if (urlPath === '/api/deckscript/c-tasks' || urlPath === '/api/deckscript/c-tasks/item' || urlPath === '/api/deckscript/c-tasks/update') {
    if (req.method === 'GET') {
      try {
        if (urlPath === '/api/deckscript/c-tasks/item') { const id = new URL(req.url, 'http://localhost').searchParams.get('id'); if (!DeckCTasks.VALID_ID.test(String(id || ''))) { const e = new Error('任务 id 格式错误'); e.status = 400; throw e; } sendJson(res, { ok: true, task: deckCTaskStore.get(id) }); }
        else { const u = new URL(req.url, 'http://localhost'); sendJson(res, Object.assign({ ok: true, dir: 'vcsop/deckscript/history/c-tasks/' }, deckCTaskStore.list({ page: u.searchParams.get('page'), limit: u.searchParams.get('limit'), status: u.searchParams.get('status'), q: u.searchParams.get('q'), runId: u.searchParams.get('runId') }))); }
      } catch (e) { res.writeHead(e.status || 500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: e.message })); }
      return;
    }
    if (req.method === 'POST') {
      readBodyJson(req, res, DeckCTasks.MAX_TEXT + 256 * 1024, data => {
        const origin = req.headers.origin || '';
        if (req.headers['x-vcsop-api'] !== '1' || (origin && origin !== 'http://' + req.headers.host)) { const e = new Error('Forbidden origin / missing x-vcsop-api'); e.status = 403; throw e; }
        if (urlPath === '/api/deckscript/c-tasks/update' && !DeckCTasks.VALID_ID.test(String(data.id || ''))) { const e = new Error('任务 id 格式错误'); e.status = 400; throw e; }
        const task = urlPath === '/api/deckscript/c-tasks' ? deckCTaskStore.create(data) : deckCTaskStore.update(data.id, data);
        sendJson(res, { ok: true, task });
      });
      return;
    }
  }
  if (urlPath === '/api/deckscript/scenarios') {
    if (req.method === 'GET') {
      try { sendJson(res, Object.assign({ ok: true, config: readScenarioConfig(), root: 'vcsop/deckscript/scenarios/' }, buildScenarioCatalog())); }
      catch (err) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: err.message })); }
      return;
    }
    if (req.method === 'POST') {
      readBodyJson(req, res, 512 * 1024, data => {
        const action = String(data.action || 'save');
        let scenario;
        if (action === 'save') scenario = saveScenario(data.scenario, { id: data.id });
        else if (action === 'create') {
          const id = String((data.scenario && data.scenario.id) || '');
          if (validScenarioId(id) && fs.existsSync(path.join(scenarioRoot(), id + '.json'))) { const e = new Error('场景 id 已存在：' + id); e.status = 409; throw e; }
          scenario = saveScenario(data.scenario);
        } else if (action === 'duplicate') scenario = duplicateScenario(data.id, data.newId, data.name);
        else if (action === 'meta') scenario = updateScenarioMeta(data.id, data);
        else if (action === 'reset') scenario = resetScenario(data.id);
        else { const e = new Error('未知操作：' + action); e.status = 400; throw e; }
        sendJson(res, Object.assign({ ok: true, action, scenario, config: readScenarioConfig() }, buildScenarioCatalog()));
      });
      return;
    }
  }
  if (urlPath === '/api/deckscript/config') {
    if (req.method === 'GET') { sendJson(res, { ok: true, path: 'vcsop/deckscript/scenario-config.json', config: readScenarioConfig(), defaults: defaultScenarioConfig() }); return; }
    if (req.method === 'POST') {
      readBodyJson(req, res, 256 * 1024, data => { sendJson(res, { ok: true, config: saveScenarioConfig(data.config || data) }); });
      return;
    }
  }
  if (urlPath === '/api/deckscript/read' && req.method === 'POST') {
    readBodyJson(req, res, 64 * 1024, data => {
      try { sendJson(res, Object.assign({ ok: true }, readDeckSource(data.dir, data.rel))); }
      catch (err) { res.writeHead(err.status || 500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: err.message, code: err.status || 500 })); }
    });
    return;
  }
  if (urlPath === '/api/deckscript/generate' && req.method === 'POST') {
    readBodyJson(req, res, 512 * 1024, data => {
      const scenario = data.scenario && typeof data.scenario === 'object' ? data.scenario
        : (data.scenarioId ? findScenario(String(data.scenarioId)) : DeckScriptGen.normalizeScenario({ id: 'custom', name: '自定义' }));
      const opts = data.options && typeof data.options === 'object' ? data.options : {};
      const srcs = Array.isArray(data.sources) ? data.sources.slice(0, 12) : [];
      const sources = [];
      for (const s of srcs) {
        const r = readDeckSource(s && s.dir, s && s.rel);
        const mode = s.mode === 'embed' || s.mode === 'reference' ? s.mode : r.mode;
        if (mode === 'embed' && r.mode !== 'embed') { const e = new Error('该格式只能按附件引用：' + r.name); e.status = 400; throw e; }
        sources.push({ name: r.name, displayPath: r.rel, absDir: r.dir, effMode: mode, mode, text: mode === 'embed' ? r.text : '', ext: r.ext, size: mode === 'embed' ? r.chars : r.size });
      }
      const extras = (Array.isArray(data.extras) ? data.extras.slice(0, 50) : []).map(x => {
        const name = String((x && (x.name || x.rel)) || '').split('/').filter(Boolean).pop() || '';
        return { name: name.slice(0, 120), displayPath: String((x && (x.rel || x.name)) || '').slice(0, 400), kind: x && x.kind === 'dir' ? 'dir' : 'file' };
      }).filter(x => x.name);
      const options = {
        maxChars: Math.max(3000, Math.min(200000, parseInt(opts.maxChars, 10) || DeckScriptGen.DEFAULT_MAX_CHARS)),
        jsonAppendix: opts.jsonAppendix !== false,
        toolFormat: opts.toolFormat === 'pku' ? 'pku' : 'generic'
      };
      // 文件名时间戳：默认取服务端当前时间；仅测试/脚本可传 stamp 覆盖（页面不传）
      if (opts.stamp && /^[0-9A-Za-z-]{1,40}$/.test(String(opts.stamp))) options.stamp = String(opts.stamp);
        // 2026-12-27 批次 3（③ M2）：b 头部与文末“附录 D：生成信息”写 VCSOP 版本；2026-12-28 第 11 批（4C）删除“目标模型”
        const built = DeckScriptGen.buildPrompt({ scenario, overrides: data.overrides, sources, extras, options,
          toolVersion: readAppVersion() });
      const result = { ok: true, dryRun: !!data.dryRun, base: built.base, totalChars: built.totalChars, diagnostics: built.diagnostics,
        files: built.files.map(f => ({ name: f.name, part: f.part, parts: f.parts, assemble: !!f.assemble, chars: f.content.length, content: f.content })) };
      if (built.diagnostics.some(d => d.severity === 'error')) { result.blocked = true; result.files = []; sendJson(res, result); return; }
      if (data.dryRun) { sendJson(res, result); return; }
      // 2026-12-28 第 12 批（3.2/3.3，Q15/Q16）：b 写到 deckscript/history/b/<runId>/（不再写“面向对象脚本工作目录”根目录，不加前缀）；
      // 同一次生成写一份 history/runs/<runId>.json（3.5 字段），生成记录页签“③ 生成记录”按它列出。
      const runId = newRunId(options.stamp);
      const outDir = path.join(deckHistoryDir('b'), runId);
      fs.mkdirSync(outDir, { recursive: true });
      const uniquePath = (dir, name) => {
        let p = path.join(dir, name); let n = 2;
        while (fs.existsSync(p)) { p = path.join(dir, name.replace(/(\.md)?$/, '-') + n + '.md'); n++; }
        return p;
      };
      const exportDir = opts.copyToExports === true ? path.join(EXPORTS_DIR, 'deckscript') : '';
      if (exportDir) fs.mkdirSync(exportDir, { recursive: true });
      const written = [];
      for (const f of built.files) {
        const target = uniquePath(outDir, f.name);
        const tmp = target + '.tmp-' + process.pid + '-' + Date.now();
        fs.writeFileSync(tmp, f.content);
        fs.renameSync(tmp, target);
        const item = { name: path.basename(target), path: target.replace(/\\/g, '/'), chars: f.content.length, part: f.part, assemble: !!f.assemble };
        item.rel = dataRel(target); item.sha256 = crypto.createHash('sha256').update(f.content, 'utf8').digest('hex'); item.parts = f.parts || 0;
        if (exportDir) { const ex = path.join(exportDir, path.basename(target)); fs.writeFileSync(ex, f.content); item.exportPath = ex.replace(/\\/g, '/'); }
        written.push(item);
      }
      const eff = built.effectiveScenario || built.scenario || {};
      const scId = String(scenario.id || '');
      const run = {
        schema: 1, id: runId, createdAt: new Date().toISOString(), toolVersion: readAppVersion(),
        scenario: { id: scId, name: String(scenario.name || ''), file: scId && scId !== 'custom' ? scenarioRel(scId) : '', updatedAt: String((built.scenario && built.scenario.updatedAt) || '') },
        sources: sources.map(s => ({ dir: dataRel(s.absDir || ''), rel: s.displayPath, name: s.name, size: s.size, mode: s.effMode })),
        extras, options: Object.assign({}, options, { stamp: options.stamp || runId.slice(0, 15), copyToExports: !!exportDir }),
        overrides: (built.overrides || []).slice(), rawOverrides: pickOverrides(data.overrides), effectiveScenario: eff, addendum: String(built.addendum || ''),
        outputs: written.map(w => ({ name: w.name, rel: w.rel, chars: w.chars, part: w.part, parts: w.parts, assemble: w.assemble, exportPath: w.exportPath ? dataRel(w.exportPath) : '', sha256: w.sha256 })),
        totalChars: built.totalChars || 0, c: null, archived: false
      };
      try { writeRunRecord(run); } catch (e) { try { writeLogLine('server', 'warn', '[deckscript] 写 run 记录失败：' + e.message); } catch (_) { /* 忽略 */ } }
      result.dryRun = false;
      result.outDir = outDir.replace(/\\/g, '/');
      result.runId = runId;
      result.files = written;
      try { writeLogLine('server', 'info', '[deckscript] generate', { runId, scenario: scenario.id, sources: sources.length, files: written.length, outDir }); } catch (_) {}
      sendJson(res, result);
    });
    return;
  }
  // 2026-12-27 第 9 批（D-2）：“调用大模型生成”的 a.md / c.md 保存。2026-12-28 第 12 批（3.3，Q15）改路径：
  //   kind=a（Prompt 页导出 / 生成的 a.md）→ historylog/a/；kind=c → deckscript/history/c/<runId>/（客户端带 runId，无则新建 c/<stamp>-<rand>/）。
  // 不覆盖：同名自动加 -2、-3（与 b 的保存规则一致）；文件名只取 basename 并去掉 Windows 非法字符；时间戳用服务端本机时间。
  // meta.records：本次调用的记录（绝对路径，只认 historylog/llm 与 deckscript/history/llm 下真实存在的文件）→ 末尾追加“已保存为”引用，不含 Key。
  // c 保存后回写 run 记录 run.c（3.5：account / requestedModel / actualModel / status / llmRecords / savedFile）。
  if (urlPath === '/api/deckscript/output' && req.method === 'POST') {
    readBodyJson(req, res, 8 * 1024 * 1024, data => {
      const kind = data.kind === 'c' ? 'c' : 'a';
      const content = String(data.content == null ? '' : data.content);
      if (!content.trim()) { const e = new Error('内容为空，未保存'); e.status = 400; throw e; }
      if (content.length > 6 * 1024 * 1024) { const e = new Error('内容过大（超过 6 MB），未保存'); e.status = 413; throw e; }
      const stamp = DeckScriptGen.stampNow(new Date());
      const base = DeckScriptGen.sanitizeSegment(String(data.base || '未命名'), 60) || '未命名';
      const defName = base + (kind === 'c' ? '-面向对象内容-' : '-全量内容-') + stamp + '.md';
      let name = String(data.name || '').split(/[\\/]/).pop();
      name = name.replace(/[\x00-\x1f\x7f<>:"|?*]/g, '').trim();
      if (!name || name === '.md') name = defName;
      if (!/\.md$/i.test(name)) name += '.md';
      if (name.length > 150) name = name.slice(0, 147).replace(/\.md$/i, '') + '.md';
      const meta = data.meta && typeof data.meta === 'object' ? data.meta : {};
      const taskId = String(meta.taskId || '');
      if (kind === 'c' && taskId) {
        if (!DeckCTasks.VALID_ID.test(taskId)) { const e = new Error('任务 id 格式错误'); e.status = 400; throw e; }
        let task;
        try { task = deckCTaskStore.get(taskId); } catch (_) { const e = new Error('实时生成任务不存在，不能保存正式 c'); e.status = 404; throw e; }
        if (task.status !== 'done' || task.truncated || task.textTruncated || task.finishReason === 'length') {
          const e = new Error('任务未完整完成（状态：' + task.status + (task.finishReason ? '，finish_reason=' + task.finishReason : '') + '），已保留草稿；请重试/提高输出上限后再保存，未写入正式 c 或 HTML。');
          e.status = 422; throw e;
        }
        const contentBytes = Buffer.byteLength(content, 'utf8');
        if (task.textBytes && contentBytes !== task.textBytes) {
          const e = new Error('保存内容与完整任务不一致（任务 ' + task.textBytes + ' 字节，提交 ' + contentBytes + ' 字节），未写入正式 c；请重新打开该任务读取全文后保存。');
          e.status = 409; throw e;
        }
      }
      let run = null, runId = '';
      let dir;
      if (kind === 'c') {
        runId = validRunId(String(data.runId || '')) ? String(data.runId) : '';
        run = runId ? readRunRecord(runId) : null;
        if (!run) runId = newRunId(stamp);
        dir = path.join(deckHistoryDir('c'), runId);
      } else {
        dir = path.join(HISTORY_DIR, 'a');
      }
      fs.mkdirSync(dir, { recursive: true });
      let target = path.join(dir, name); let n = 2;
      while (fs.existsSync(target)) { target = path.join(dir, name.replace(/\.md$/i, '') + '-' + n + '.md'); n++; }
      const tmp = target + '.tmp-' + process.pid + '-' + Date.now();
      fs.writeFileSync(tmp, content);
      fs.renameSync(tmp, target);
      const rel = dataRel(target);
      const llmDirs = [path.resolve(path.join(HISTORY_DIR, 'llm')), path.resolve(deckHistoryDir('llm'))];
      const records = [];
      (Array.isArray(meta.records) ? meta.records.slice(0, 16) : []).forEach(rp => {
        try {
          // 绝对路径，或相对数据目录（如 deckscript/history/llm/xxx.md，“③ 生成记录”里保存未保存 c 时传 rel）
          const raw = String(rp || '').replace(/\\/g, '/');
          const abs = path.resolve(DATA_ROOT, raw);
          if (!llmDirs.some(d => abs.startsWith(d + path.sep)) || !fs.existsSync(abs)) return;
          fs.appendFileSync(abs, '\n> 本记录的输出已保存为：`' + rel + '`（' + (kind === 'c' ? '面向对象内容脚本 c' : '全量内容脚本 a') + '）\n');
          records.push(abs.replace(/\\/g, '/'));
        } catch (_) { /* 引用失败不影响保存 */ }
      });
      if (kind === 'c') {
        const acc = meta.account && typeof meta.account === 'object' ? meta.account : {};
        const c = {
          account: { id: String(acc.id || '').slice(0, 80), name: String(acc.name || '').slice(0, 120) },
          requestedModel: String(meta.requestedModel || '').slice(0, 120), actualModel: String(meta.model || '').slice(0, 120),
          status: String(meta.status || 'done').slice(0, 40), savedFile: rel, savedChars: content.length, savedAt: new Date().toISOString(),
          taskId: taskId.slice(0, 100), llmRecords: records.map(r => dataRel(r)), stages: Math.max(1, Math.min(64, parseInt(meta.stages, 10) || 1))
        };
        if (run) {
          const prev = run.c && typeof run.c === 'object' ? run.c : {};
          // 再次保存（例如“生成记录 → 保存 c.md”）没带 meta 时，不把已有的账户 / 模型 / 段数冲成空
          const keep = Object.assign({}, c);
          if (!c.requestedModel && prev.requestedModel) keep.requestedModel = prev.requestedModel;
          if (!c.actualModel && prev.actualModel) keep.actualModel = prev.actualModel;
          if (!c.account.name && prev.account && prev.account.name) keep.account = prev.account;
          if ((parseInt(meta.stages, 10) || 0) < 1 && prev.stages > 1) keep.stages = prev.stages;
          run.c = Object.assign({}, prev, keep, { llmRecords: Array.from(new Set([].concat(prev.llmRecords || [], c.llmRecords))) });
          try { writeRunRecord(run); } catch (e) { try { writeLogLine('server', 'warn', '[deckscript] 更新 run 记录失败：' + e.message); } catch (_) { /* 忽略 */ } }
        }
      }
      try { writeLogLine('server', 'info', '[deckscript] output', { kind, runId: runId || undefined, name: path.basename(target), chars: content.length, model: String(meta.model || '').slice(0, 120) }); } catch (_) {}
      // 2026-12-28 第 14+15 批（Q2 A：产物格式在“调用大模型生成 c”处选）：format=html → md 照常保存，再渲染同名 .html
      let chtml = null;
      if (kind === 'c' && data.format === 'html') {
        try {
          chtml = writeChtmlFor(dir, path.basename(target), content, { toolVersion: readAppVersion(), model: String(meta.model || ''), createdAt: new Date().toISOString(), source: path.basename(target) }, data.htmlOptions);
          if (run) { run.c = Object.assign({}, run.c || {}, { html: cHtmlRecord(chtml) }); try { writeRunRecord(run); } catch (_) { /* 记录回写失败不影响文件 */ } }
        } catch (e) { chtml = { error: e.message || String(e) }; }
      }
      sendJson(res, { ok: true, kind, runId: runId || undefined, file: { name: path.basename(target), path: target.replace(/\\/g, '/'), rel, chars: content.length, dir: dir.replace(/\\/g, '/') }, records, html: chtml });
    });
    return;
  }

  // ===== 2026-12-28 第 12 批（3.4）：DeckScript“③ 生成记录”（数据：deckscript/history/，与 Prompt HistoryLog 分开） =====
  // GET /api/deckscript/history?view=runs|files|llm&type=&scenario=&q=&cStatus=&range=&page=&limit=
  // GET /api/deckscript/history/run?id=     一次生成的记录 + 各 b 文件原文
  // GET /api/deckscript/history/c?id=       c 文本（已保存读文件；未保存从调用记录“## 响应全文”截取）
  // POST /api/deckscript/history/archive    记录 + 其 b/c 文件夹 + 调用记录移到 backups/deckscript/history/<stamp>/（Q13：不直接删除）
  if (urlPath === '/api/deckscript/history' && req.method === 'GET') {
    try {
      const u = new URL(req.url, 'http://localhost');
      const view = ['runs', 'files', 'llm'].indexOf(u.searchParams.get('view') || 'runs') >= 0 ? (u.searchParams.get('view') || 'runs') : 'runs';
      const type = ['b', 'c', 'llm'].indexOf(u.searchParams.get('type') || '') >= 0 ? u.searchParams.get('type') : '';
      const scenario = String(u.searchParams.get('scenario') || '');
      const q = String(u.searchParams.get('q') || '').trim().toLowerCase();
      const cStatus = ['none', 'unsaved', 'saved'].concat(CTASK_STATUSES).indexOf(u.searchParams.get('cStatus') || '') >= 0 ? u.searchParams.get('cStatus') : '';
      const range = ['recent5', 'day1', 'week7'].indexOf(u.searchParams.get('range') || '') >= 0 ? u.searchParams.get('range') : 'all';
      const page = Math.max(1, parseInt(u.searchParams.get('page'), 10) || 1);
      const limit = Math.max(1, Math.min(200, parseInt(u.searchParams.get('limit'), 10) || 30));
      const runs = attachDeckCTasks(listRunRecords());
      const scenariosSeen = new Map();
      runs.forEach(r => { const id = String((r.scenario && r.scenario.id) || ''); if (!scenariosSeen.has(id)) scenariosSeen.set(id, String((r.scenario && r.scenario.name) || id)); });
      let items = [];
      const hay = r => [r.name, r.title, r.scenarioName, r.account, r.requestedModel, r.actualModel, (r.sources || []).join(' '), (r.q || '')].join(' ').toLowerCase();
      if (view === 'runs') {
        items = runs.filter(r => inRange(Date.parse(r.createdAt) || 0, range)).map(r => {
          const srcs = (r.sources || []).map(s => s.name).filter(Boolean);
          const outs = (r.outputs || []);
          const parts = outs.filter(o => o.part > 0).length;
          const ov = runOverrides(r);
          return {
            id: r.id, time: Date.parse(r.createdAt) || 0, createdAt: r.createdAt, scenarioId: String((r.scenario && r.scenario.id) || ''), scenarioName: String((r.scenario && r.scenario.name) || ''),
            sourceFirst: srcs[0] || '', sourceCount: srcs.length, sources: srcs, extras: (r.extras || []).length,
            bCount: outs.length, parts, hasAssemble: outs.some(o => o.assemble), bNames: outs.map(o => o.name), bChars: outs.reduce((n, o) => n + (o.chars || 0), 0),
            ovCount: ov.keys.length, ovLabels: ov.labels, cStatus: runCStatus(r), cFile: (r.c && r.c.savedFile) || (r.cTask && r.cTask.savedFile) || '', cTask: r.cTask || null, archived: !!r.archived
          };
        }).filter(x => (!scenario || x.scenarioId === scenario) && (!q || hay(x).indexOf(q) >= 0) && (!cStatus || x.cStatus === cStatus));
        if (type) items = [];
      } else if (view === 'files') {
        const knownC = new Set();
        const knownH = new Set(); // 2026-12-28 第 14+15 批：run 记录已列出的 c.html（rel），下面按文件夹枚举时跳过（否则同一 .html 列两次）
        runs.forEach(r => {
          const srcs = (r.sources || []).map(s => s.name).filter(Boolean);
          const base = { runId: r.id, time: Date.parse(r.createdAt) || 0, scenarioId: String((r.scenario && r.scenario.id) || ''), scenarioName: String((r.scenario && r.scenario.name) || ''), sources: srcs };
          const bDir = path.join(deckHistoryDir('b'), r.id).replace(/\\/g, '/');
          (r.outputs || []).forEach(o => items.push(Object.assign({}, base, { kind: 'b', name: o.name, rel: o.rel, absDir: bDir, chars: o.chars || 0, part: o.part || 0, parts: o.parts || 0, assemble: !!o.assemble, exists: !!o.rel && fs.existsSync(path.join(DATA_ROOT, o.rel)), time: o.writtenAt || base.time })));
          if (r.c && (!r.cTask || r.cTask.savedFile)) {
            const saved = !!r.c.savedFile;
            if (saved) knownC.add(String(r.c.savedFile));
            items.push(Object.assign({}, base, { kind: 'c', name: saved ? path.basename(r.c.savedFile) : ((srcs[0] || '未命名').replace(/\.[^.]+$/, '') + '-面向对象内容-（未保存）.md'), rel: r.c.savedFile || '', absDir: path.join(deckHistoryDir('c'), r.id).replace(/\\/g, '/'), saved, chars: r.c.savedChars || 0,
              account: (r.c.account && r.c.account.name) || '', accountId: (r.c.account && r.c.account.id) || '', requestedModel: r.c.requestedModel || '', actualModel: r.c.actualModel || '', status: r.c.status || '', time: Date.parse(r.c.savedAt) || base.time }));
            // 2026-12-28 第 14+15 批：c.html（HTML 单文件）也按文件列出（kind='c-html'）
            if (saved && r.c.html && r.c.html.rel && fs.existsSync(path.join(DATA_ROOT, String(r.c.html.rel)))) {
              knownH.add(String(r.c.html.rel));
              items.push(Object.assign({}, base, { kind: 'c-html', name: r.c.html.file || path.basename(String(r.c.html.rel)), rel: r.c.html.rel, absDir: path.join(deckHistoryDir('c'), r.id).replace(/\\/g, '/'), saved: true, chars: r.c.html.bytes || 0, bytes: r.c.html.bytes || 0, account: '', requestedModel: '', actualModel: '', status: '', time: Date.parse(r.c.html.createdAt) || base.time }));
            }
          }
        });
        // 没有 run 记录的 c 文件夹（早期保存 / 记录被手工移走）：按文件列出
        try {
          const croot = deckHistoryDir('c');
          for (const id of fs.readdirSync(croot)) {
            const d = path.join(croot, id);
            let st; try { st = fs.statSync(d); } catch (_) { continue; }
            if (!st.isDirectory()) continue;
            for (const n of fs.readdirSync(d).filter(f => /\.md$/i.test(f))) {
              const abs = path.join(d, n); const relC = dataRel(abs);
              if (knownC.has(relC)) continue;
              let fst; try { fst = fs.statSync(abs); } catch (_) { continue; }
              items.push({ runId: id, kind: 'c', name: n, rel: relC, absDir: d.replace(/\\/g, '/'), saved: true, chars: fst.size, sources: [], scenarioId: '', scenarioName: '', account: '', requestedModel: '', actualModel: '', time: fst.mtimeMs });
            }
            for (const n of fs.readdirSync(d).filter(f => /\.html$/i.test(f))) {
              const abs = path.join(d, n); let fst; try { fst = fs.statSync(abs); } catch (_) { continue; }
              const relH = dataRel(abs);
              if (knownH.has(relH)) continue;
              items.push({ runId: id, kind: 'c-html', name: n, rel: relH, absDir: d.replace(/\\/g, '/'), saved: true, chars: fst.size, bytes: fst.size, sources: [], scenarioId: '', scenarioName: '', account: '', requestedModel: '', actualModel: '', time: fst.mtimeMs });
            }
          }
        } catch (_) { /* 无 c 目录 */ }
        // kind=c-html 归在类型“c”下；c 状态：已保存 c 即 saved（与 c.md 同步出现）
        items = items.filter(x => (!type || x.kind === type || (type === 'c' && x.kind === 'c-html')) && (!scenario || x.scenarioId === scenario) && (!q || hay(x).indexOf(q) >= 0)
          && (!cStatus || ((x.kind === 'c' || x.kind === 'c-html') ? (x.saved ? 'saved' : 'unsaved') : 'none') === cStatus) && inRange(x.time, range));
      } else {
        try {
          const ldir = deckHistoryDir('llm');
          for (const n of fs.readdirSync(ldir).filter(f => /\.md$/i.test(f))) {
            const abs = path.join(ldir, n); let st; try { st = fs.statSync(abs); } catch (_) { continue; }
            if (!st.isFile()) continue;
            let text = ''; try { text = fs.readFileSync(abs, 'utf-8'); } catch (_) { continue; }
            const h = parseLlmRecordHead(text);
            const relRecord = dataRel(abs);
            const run = h.task ? runs.find(r => (r.c && (r.c.llmRecords || []).indexOf(relRecord) >= 0) || (r.cTask && (r.cTask.llmRecords || []).indexOf(relRecord) >= 0)) : null;
            items.push({ kind: 'llm', runId: run ? run.id : '', name: n, rel: dataRel(abs), absDir: ldir.replace(/\\/g, '/'), chars: text.length, time: st.mtimeMs, scenarioId: run ? String((run.scenario && run.scenario.id) || '') : '',
              scenarioName: run ? String((run.scenario && run.scenario.name) || '') : '', sources: run ? (run.sources || []).map(s => s.name) : [],
              account: h.account, requestedModel: h.requestedModel, actualModel: h.actualModel, status: h.status, durationSec: h.durationSec, inputChars: h.inputChars, outputChars: h.outputChars, task: h.task });
          }
        } catch (_) { /* 无调用记录 */ }
        items = items.filter(x => (!type || type === 'llm') && (!scenario || x.scenarioId === scenario) && (!q || hay(x).indexOf(q) >= 0) && (!cStatus || cStatus === 'none') && inRange(x.time, range));
      }
      items.sort((a, b) => b.time - a.time);
      if (range === 'recent5') items = items.slice(0, 5);
      const total = items.length;
      const start = (page - 1) * limit;
      sendJson(res, { ok: true, view, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)), items: items.slice(start, start + limit),
        scenarios: Array.from(scenariosSeen.entries()).map(([id, name]) => ({ id, name })), now: Date.now() });
    } catch (err) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: err.message })); }
    return;
  }
  // 第 12 批 CDP/测试发现：这三个 GET 里 throw 的 e.status 错误没有兜底 → 未捕获异常（服务进程崩溃/请求挂起）；统一在这里转成 JSON 错误
  const dshGet = fn => {
    try { fn(); } catch (err) {
      if (!res.headersSent) { res.writeHead(err.status || 500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: err.message })); }
    }
  };
  if (urlPath === '/api/deckscript/history/run' && req.method === 'GET') {
    dshGet(() => {
    const id = new URL(req.url, 'http://localhost').searchParams.get('id') || '';
    let run = readRunRecord(id);
    if (!run) { const e = new Error('记录不存在：' + id); e.status = 404; throw e; }
    attachDeckCTasks([run]);
    const ov = runOverrides(run);
    const files = (run.outputs || []).map(o => {
      let content = '', exists = false;
      try { if (o.rel) { content = fs.readFileSync(path.join(DATA_ROOT, o.rel), 'utf-8'); exists = true; } } catch (_) { /* 已归档或手工移走 */ }
      return { name: o.name, rel: o.rel, abs: o.rel && path.isAbsolute(o.rel) ? o.rel : path.join(DATA_ROOT, String(o.rel || '')), absDir: path.join(deckHistoryDir('b'), id).replace(/\\/g, '/'),
        chars: o.chars || content.length, part: o.part || 0, parts: o.parts || 0, assemble: !!o.assemble, sha256: o.sha256 || '', exportPath: o.exportPath || '', exists, content };
    });
    const cDir = path.join(deckHistoryDir('c'), id).replace(/\\/g, '/');
    const cAbs = run.c && run.c.savedFile ? path.join(DATA_ROOT, run.c.savedFile) : '';
    // 2026-12-28 第 14+15 批：c.html（HTML 单文件）信息与文件是否还在（“② 生成记录”预览与“为此 c 生成 HTML”用）
    let cHtml = null;
    if (run.c && run.c.html && run.c.html.rel) {
      const hAbs = path.join(DATA_ROOT, String(run.c.html.rel));
      let hExists = false, hSize = run.c.html.bytes || 0;
      try { const st = fs.statSync(hAbs); hExists = st.isFile(); hSize = st.size; } catch (_) { /* 已移走 */ }
      cHtml = { rel: run.c.html.rel, name: run.c.html.file || path.basename(hAbs), abs: hAbs.replace(/\\/g, '/'), exists: hExists, bytes: hSize, rendererVersion: run.c.html.rendererVersion || '', font: run.c.html.font || '', createdAt: run.c.html.createdAt || '' };
    }
    sendJson(res, { ok: true, run, ovLabels: ov.labels, files, dirs: { b: path.join(deckHistoryDir('b'), id).replace(/\\/g, '/'), c: cDir }, cAbs, cStatus: runCStatus(run), c: run.c || null, cHtml });
    });
    return;
  }
  if (urlPath === '/api/deckscript/history/c' && req.method === 'GET') {
    dshGet(() => {
    const id = new URL(req.url, 'http://localhost').searchParams.get('id') || '';
    const run = readRunRecord(id);
    if (!run) { const e = new Error('生成记录不存在：' + id); e.status = 404; throw e; }
    attachDeckCTasks([run]);
    if (!run.c && run.cTask && run.cTask.status === 'done' && !run.cTask.savedFile) {
      // 只给“已完整完成但未保存”的任务一个可查看的草稿入口；失败/截断/进行中任务不伪装成 c。
      let t;
      try { t = deckCTaskStore.get(run.cTask.id); } catch (_) { /* 账本已移走 */ }
      if (t && t.status === 'done' && !t.truncated && t.finishReason !== 'length' && t.text) {
        sendJson(res, { ok: true, id, source: 'draft', draft: true, taskId: t.id, file: t.textRel, name: 'c（未保存草稿）.md',
          chars: t.chars, text: t.text, textTruncated: !!t.textTruncated,
          c: { account: t.account, requestedModel: t.requestedModel, actualModel: t.actualModel, status: 'done', savedFile: '', llmRecords: t.llmRecords || [], stages: t.stageTotal || t.stages.length } });
        return;
      }
    }
    if (!run.c) { const e = new Error('该记录还没有生成 c：' + id); e.status = 404; throw e; }
    if (run.c.savedFile) {
      try {
        const abs = path.join(DATA_ROOT, run.c.savedFile);
        sendJson(res, { ok: true, id, source: 'file', file: run.c.savedFile, name: path.basename(run.c.savedFile), chars: fs.statSync(abs).size, text: fs.readFileSync(abs, 'utf-8'), c: run.c });
        return;
      } catch (e) { /* 文件被移走 → 退回调用记录 */ }
    }
    for (const rp of (run.c.llmRecords || []).slice().reverse()) {
      try {
        const abs = path.join(DATA_ROOT, rp);
        const text = extractRecordResponse(fs.readFileSync(abs, 'utf-8'));
        if (text) { sendJson(res, { ok: true, id, source: 'record', record: rp, name: (run.c.account && run.c.account.name) || '', chars: text.length, text, c: run.c }); return; }
      } catch (_) { /* 下一条 */ }
    }
    const e = new Error('没有找到 c 文本（调用记录不存在或响应为空）'); e.status = 404; throw e;
    });
    return;
  }
  // 生成记录页签预览：只读 vcsop/deckscript/history/ 下的 .md（调用记录 / 没有 run 记录的 c 文件夹 / b 文件），≤6 MB
  if (urlPath === '/api/deckscript/history/text' && req.method === 'GET') {
    dshGet(() => {
    const rel = String(new URL(req.url, 'http://localhost').searchParams.get('rel') || '').replace(/\\/g, '/');
    const abs = path.resolve(DATA_ROOT, rel);
    const root = path.resolve(deckHistoryRoot());
    if (!rel || !/\.md$/i.test(abs) || !(abs.startsWith(root + path.sep))) { const e = new Error('只能读取 vcsop/deckscript/history/ 下的 .md 文件'); e.status = 403; throw e; }
    let st = null; try { st = fs.statSync(abs); } catch (_) { /* 不存在 */ }
    if (!st || !st.isFile()) { const e = new Error('文件不存在：' + rel); e.status = 404; throw e; }
    if (st.size > 6 * 1024 * 1024) { const e = new Error('文件过大（超过 6 MB）'); e.status = 413; throw e; }
    sendJson(res, { ok: true, rel, name: path.basename(abs), chars: st.size, time: st.mtimeMs, text: fs.readFileSync(abs, 'utf-8') });
    });
    return;
  }
  if (urlPath === '/api/deckscript/history/archive' && req.method === 'POST') {
    readBodyJson(req, res, 16 * 1024, data => {
      const id = String(data.id || '');
      const run = readRunRecord(id);
      if (!run) { const e = new Error('记录不存在：' + id); e.status = 404; throw e; }
      const dest = path.join(deckscriptBakDir(), 'history', backupStamp(new Date()));
      const moved = [];
      const moveOne = (src, sub) => { if (!fs.existsSync(src)) return; const t = movePath(src, path.join(dest, sub, path.basename(src))); moved.push(dataRel(t)); };
      // 记录 + b/c 文件夹 + 引用到的调用记录一起移走（先移动，即备份；不直接删除）
      moveOne(runJsonPath(id), 'runs');
      moveOne(path.join(deckHistoryDir('b'), id), 'b');
      moveOne(path.join(deckHistoryDir('c'), id), 'c');
      ((run.c && run.c.llmRecords) || []).forEach(rp => { if (String(rp).startsWith('deckscript/history/llm/')) moveOne(path.join(DATA_ROOT, String(rp)), 'llm'); });
      // 同一个 c 文件夹里没有 run 记录的其它文件也一起移走
      try {
        for (const n of fs.readdirSync(path.join(deckHistoryDir('c'), id))) moveOne(path.join(deckHistoryDir('c'), id, n), 'c/' + id);
        fs.rmSync(path.join(deckHistoryDir('c'), id), { recursive: true, force: true });
      } catch (_) { /* 无该文件夹 */ }
      try { writeLogLine('server', 'info', '[deckscript] history.archive', { id, dest: dataRel(dest), moved: moved.length }); } catch (_) { /* 忽略 */ }
      sendJson(res, { ok: true, id, dest: dataRel(dest), moved });
    });
    return;
  }
  // 2026-12-28 第 14+15 批：生成记录里的 HTML 单文件（只读 vcsop/deckscript/history/ 下的 .html，≤12 MB；“在新标签打开”/iframe 预览同用）
  if (urlPath === '/api/deckscript/history/html' && req.method === 'GET') {
    dshGet(() => {
      const rel = String(new URL(req.url, 'http://localhost').searchParams.get('rel') || '').replace(/\\/g, '/');
      const abs = path.resolve(DATA_ROOT, rel);
      const root = path.resolve(deckHistoryRoot());
      if (!rel || !/\.html$/i.test(abs) || !abs.startsWith(root + path.sep)) { const e = new Error('只能读取 vcsop/deckscript/history/ 下的 .html 文件'); e.status = 403; throw e; }
      let st = null; try { st = fs.statSync(abs); } catch (_) { /* 不存在 */ }
      if (!st || !st.isFile()) { const e = new Error('HTML 不存在：' + rel); e.status = 404; throw e; }
      if (st.size > 12 * 1024 * 1024) { const e = new Error('文件过大（超过 12 MB）'); e.status = 413; throw e; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(fs.readFileSync(abs));
    });
    return;
  }
  // 2026-12-28 第 14+15 批（Q7 A）：对已保存的 c.md 生成 HTML（“生成记录 → 为此 c 生成 HTML”）；已有且文件还在时不重复写
  if (urlPath === '/api/deckscript/history/render-html' && req.method === 'POST') {
    readBodyJson(req, res, 64 * 1024, data => {
      const id = String(data.id || data.runId || '');
      const run = readRunRecord(id);
      if (!run) { const e = new Error('记录不存在：' + id); e.status = 404; throw e; }
      const c = run.c && typeof run.c === 'object' ? run.c : null;
      if (!c || !c.savedFile) { const e = new Error('还没有保存 c.md：请先在“① 面向对象脚本编辑 → 调用大模型生成 c”里点“保存 c.md 到生成记录”'); e.status = 400; throw e; }
      const root = path.resolve(deckHistoryRoot());
      const abs = path.resolve(DATA_ROOT, String(c.savedFile));
      if (!abs.startsWith(root + path.sep) || !/\.md$/i.test(abs)) { const e = new Error('c.md 不在生成记录目录'); e.status = 403; throw e; }
      if (c.html && c.html.rel) {
        const have = path.resolve(DATA_ROOT, String(c.html.rel));
        if (have.startsWith(root + path.sep) && fs.existsSync(have)) { sendJson(res, { ok: true, existed: true, runId: id, html: Object.assign({}, c.html, { path: have.replace(/\\/g, '/') }) }); return; }
      }
      let st = null; try { st = fs.statSync(abs); } catch (_) { /* 不存在 */ }
      if (!st || !st.isFile()) { const e = new Error('c.md 文件不存在：' + c.savedFile); e.status = 404; throw e; }
      if (st.size > 6 * 1024 * 1024) { const e = new Error('c.md 过大（超过 6 MB）'); e.status = 413; throw e; }
      const info = writeChtmlFor(path.dirname(abs), path.basename(abs), fs.readFileSync(abs, 'utf8'), cHtmlMeta(run, path.basename(abs)), data.options);
      run.c = Object.assign({}, c, { html: cHtmlRecord(info) });
      writeRunRecord(run);
      try { writeLogLine('server', 'info', '[deckscript] history.render-html', { id, name: info.name, bytes: info.bytes }); } catch (_) { /* 忽略 */ }
      sendJson(res, { ok: true, existed: false, runId: id, html: info });
    });
    return;
  }

  // ===== 2026-12-25 阶段 C（Slide）：确定性编译（c.md → vcsop-slide-json/1 → 模板渲染），不调用大模型 =====
  // 数据：<数据目录>/vcsop/slides/<id>/{manifest.json,data/slide.json,data/edits.json,deck/,deck.zip}；删除移到 backups/slides/。
  if (urlPath === '/api/slide/templates' && req.method === 'GET') {
    sendJson(res, { ok: true, templates: SlideStore.templates(slideVendorOpts()) });
    return;
  }
  if (urlPath === '/api/slide/parse' && req.method === 'POST') {
    // 2026-12-27 第 9 批（D-2）：DeckScript 页“调用大模型生成 c”在保存前用 Slide 解析器诊断（只提示，不阻断）。
    // 传 {text} 时直接解析文本（不落盘）；传 {dir, rel} 时读取文件（原用法）。
    readBodyJson(req, res, 8 * 1024 * 1024, data => {
      const parseOpts = { tocLevel: Number(data.tocLevel) === 3 ? 3 : 2 };
      const r = typeof data.text === 'string'
        ? SlideStore.parseText(data.text, Object.assign({ name: String(data.name || '（未保存）').slice(0, 200) }, parseOpts))
        : SlideStore.parseScript(data.dir, data.rel, parseOpts);
      // 2026-12-27（M3）：generation = c 文末“附录 D：生成信息”的指定模型 / 实际模型 / 生成日期 / VCSOP 版本
      sendJson(res, { ok: r.ok, diagnostics: r.diagnostics, slide: r.slide, meta: r.meta, stats: r.stats, source: r.source, generation: r.generation || null });
    });
    return;
  }
  if (urlPath === '/api/slide/compile' && req.method === 'POST') {
    readBodyJson(req, res, 8 * 1024 * 1024, data => {
      const input = Object.assign({ workDir: WORK_DIR, backupRoot: BACKUP_ROOT, templateId: String(data.template || '') }, slideVendorOpts());
      input.options = data.options && typeof data.options === 'object' ? data.options : {};
      // 2026-12-27 第 6 批（C-5 B，Q6）：生成时可选分组 / 标签，写入 manifest（不进 deck options）
      input.group = data.group; input.tags = data.tags;
      if (data.slideJson && typeof data.slideJson === 'object') { input.slide = data.slideJson; input.source = data.source && typeof data.source === 'object' ? data.source : null; }
      else { input.dir = data.dir; input.rel = data.rel; }
      // 2026-12-27（M3）：来源模型写入 manifest（slide-store 校验字段与长度；旧 manifest 缺省为 null）
      if (data.generation && typeof data.generation === 'object' && !Array.isArray(data.generation)) input.generation = data.generation;
      const m = SlideStore.compile(input);
      try { writeLogLine('server', 'info', '[slide] compile', { id: m.id, template: m.template.id, pages: m.pages }); } catch (_) {}
      sendJson(res, { ok: true, manifest: m, url: '/slides/' + m.id + '/index.html' });
    });
    return;
  }
  if (urlPath === '/api/slides' && req.method === 'GET') {
    sendJson(res, { ok: true, root: 'vcsop/slides/', dir: SlideStore.slideRoot(WORK_DIR).replace(/\\/g, '/'), slides: SlideStore.list(WORK_DIR), groups: SlideStore.listGroups(WORK_DIR) });
    return;
  }
  // 2026-12-27 第 6 批（C-5 B）：分组树（index.json 定义 + 交付物 group 汇总）
  if (urlPath === '/api/slide/groups' && req.method === 'GET') {
    sendJson(res, Object.assign({ ok: true }, SlideStore.listGroups(WORK_DIR)));
    return;
  }
  if (urlPath === '/api/slide/groups' && req.method === 'POST') {
    readBodyJson(req, res, 16 * 1024, data => {
      const r = SlideStore.groupAction({ workDir: WORK_DIR, backupRoot: BACKUP_ROOT, action: data.action, name: data.name, newName: data.newName });
      try { writeLogLine('server', 'info', '[slide] group', { action: String(data.action || ''), changed: r.changed.length }); } catch (_) {}
      sendJson(res, Object.assign({ ok: true }, r));
    });
    return;
  }
  if (urlPath === '/api/slide/meta' && req.method === 'POST') {
    readBodyJson(req, res, 16 * 1024, data => {
      const r = SlideStore.setMeta({ workDir: WORK_DIR, backupRoot: BACKUP_ROOT, id: String(data.id || ''), group: data.group, tags: data.tags });
      sendJson(res, Object.assign({ ok: true }, r));
    });
    return;
  }
  // 2026-12-27 第 7 批（C-4 C）：按字段编辑 —— 读取 base + 有效 slide（field op 重放结果 + 版式），保存后服务端重建 deck
  if (urlPath === '/api/slide/fields' && req.method === 'GET') {
    const q = new URL(req.url, 'http://localhost');
    const r = SlideStore.fieldState(WORK_DIR, String(q.searchParams.get('id') || ''));
    sendJson(res, Object.assign({ ok: true }, r));
    return;
  }
  if (urlPath === '/api/slide/fields' && req.method === 'POST') {
    readBodyJson(req, res, 4 * 1024 * 1024, data => {
      const input = Object.assign({ workDir: WORK_DIR, backupRoot: BACKUP_ROOT, id: String(data.id || ''), expectUpdatedAt: String(data.expectUpdatedAt || '') }, slideVendorOpts());
      if (data.slide && typeof data.slide === 'object') input.slide = data.slide;
      const r = SlideStore.rebuild(input);
      try { writeLogLine('server', 'info', '[slide] fields rebuild', { id: r.manifest.id, fieldOps: r.fieldOps.length, warnings: r.warnings.length }); } catch (_) {}
      sendJson(res, Object.assign({ ok: true }, r));
    });
    return;
  }
  if (urlPath === '/api/slide/fields/reset' && req.method === 'POST') {
    readBodyJson(req, res, 16 * 1024, data => {
      const r = SlideStore.resetFields(Object.assign({ workDir: WORK_DIR, backupRoot: BACKUP_ROOT, id: String(data.id || ''), all: !!data.all, expectUpdatedAt: String(data.expectUpdatedAt || '') }, slideVendorOpts()));
      try { writeLogLine('server', 'info', '[slide] fields reset', { id: r.manifest.id, all: !!data.all }); } catch (_) {}
      sendJson(res, Object.assign({ ok: true }, r));
    });
    return;
  }
  // 字段修改（交付物内 vcsop-bridge.js 调用）：只接受带 x-vcsop-slide: <id> 头的请求，保存到该交付物的 data/edits.json
  if (urlPath === '/api/slide/edits' && req.method === 'POST') {
    readBodyJson(req, res, 4 * 1024 * 1024, data => {
      const id = String(data.id || '');
      if (String(req.headers['x-vcsop-slide'] || '') !== id) { const e = new Error('缺少 x-vcsop-slide 头'); e.status = 403; throw e; }
      const r = SlideStore.saveEdits({ workDir: WORK_DIR, backupRoot: BACKUP_ROOT, id: id, action: data.action, ops: data.ops, pathname: data.pathname });
      sendJson(res, Object.assign({ ok: true, id: id }, r));
    });
    return;
  }
  if (urlPath === '/api/slide/delete' && req.method === 'POST') {
    readBodyJson(req, res, 8 * 1024, data => {
      const r = SlideStore.remove({ workDir: WORK_DIR, backupRoot: BACKUP_ROOT, id: String(data.id || '') });
      try { writeLogLine('server', 'info', '[slide] delete', r); } catch (_) {}
      sendJson(res, Object.assign({ ok: true }, r));
    });
    return;
  }
  if (urlPath === '/api/slide/export-zip' && req.method === 'POST') {
    readBodyJson(req, res, 8 * 1024, data => {
      const r = SlideStore.exportZip({ workDir: WORK_DIR, id: String(data.id || '') });
      sendJson(res, Object.assign({ ok: true, zip: '/slides/' + r.id + '/deck.zip' }, r));
    });
    return;
  }
  if (urlPath === '/api/slide/reveal' && req.method === 'POST') {
    readBodyJson(req, res, 8 * 1024, data => {
      const m = SlideStore.get(WORK_DIR, String(data.id || ''));
      const p = SlideStore.deliverableDir(WORK_DIR, m.id);
      const cmd = process.platform === 'win32' ? 'explorer' : (process.platform === 'darwin' ? 'open' : 'xdg-open');
      const child = require('child_process').spawn(cmd, [p], { detached: true, stdio: 'ignore', windowsHide: false });
      child.on('error', () => {});
      child.unref();
      const cip = String((req.socket && req.socket.remoteAddress) || '');
      const remote = !!cip && !(cip === '127.0.0.1' || cip === '::1' || cip === '::ffff:127.0.0.1');
      sendJson(res, { ok: true, path: p.replace(/\\/g, '/'), remote, message: remote ? '已在运行服务的电脑上打开：' + p : '' });
    });
    return;
  }

  // /api/frameworks/<相对路径> — 2026-12-24：框架数据随用户数据（WORK_DIR/frameworks），三端统一。
  // 只读；拒绝 ..、绝对路径与目录穿越；缺失目录（如旧包未种子化）返回 404。
  if (urlPath.startsWith('/api/frameworks/') && req.method === 'GET') {
    let rel;
    try { rel = decodeURIComponent(urlPath.slice('/api/frameworks/'.length)); } catch (_) { rel = null; }
    const root = path.join(WORK_DIR, 'frameworks');
    const target = rel && !rel.includes('\0') ? path.resolve(root, ...rel.split('/')) : null;
    if (!target || !isInsidePath(target, root) || target === root) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Access denied' }));
      return;
    }
    let stat = null;
    try { stat = fs.statSync(target); } catch (_) { stat = null; }
    if (!stat || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'File not found', path: 'vcsop/frameworks/' + rel }));
      return;
    }
    const type = /\.json$/i.test(target) ? 'application/json; charset=utf-8'
      : /\.(md|txt)$/i.test(target) ? 'text/markdown; charset=utf-8'
      : /\.css$/i.test(target) ? 'text/css; charset=utf-8'
      : /\.js$/i.test(target) ? 'application/javascript; charset=utf-8' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(fs.readFileSync(target));
    return;
  }

  // 2026-12-25 阶段 C（Slide）：交付物只读预览 /slides/<id>/<file>（纯静态，禁止写入；CSP 只允许同目录资源）
  if (urlPath.startsWith('/slides/') && (req.method === 'GET' || req.method === 'HEAD')) {
    let r;
    try { r = SlideStore.staticFile(WORK_DIR, urlPath.slice('/slides/'.length)); }
    catch (e) { res.writeHead(e.status || 500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(String(e.message || e)); return; }
    if (r.redirect) { res.writeHead(302, { 'Location': '/slides/' + r.redirect, 'Cache-Control': 'no-store' }); res.end(); return; }
    const sExt = path.extname(r.abs).toLowerCase();
    const sHeaders = {
      'Content-Type': MIME[sExt] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'ETag': 'W/"' + r.stat.mtimeMs.toString(36) + '-' + r.stat.size.toString(36) + '"',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-src 'self' blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"
    };
    const sInm = String(req.headers['if-none-match'] || '');
    if (sInm && sInm.split(',').map(x => x.trim()).indexOf(sHeaders.ETag) >= 0) { res.writeHead(304, sHeaders); res.end(); return; }
    if (req.method === 'HEAD') { res.writeHead(200, sHeaders); res.end(); return; }
    let sData; try { sData = fs.readFileSync(r.abs); } catch (_) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not Found'); return; }
    const sGz = GZIP_TYPES.has(sExt) && sData.length > GZIP_MIN_BYTES && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
    if (sGz) { sHeaders['Content-Encoding'] = 'gzip'; sHeaders['Vary'] = 'Accept-Encoding'; sData = zlib.gzipSync(sData); }
    res.writeHead(200, sHeaders);
    res.end(sData);
    return;
  }
  if (urlPath.startsWith('/slides/')) { res.writeHead(405, { 'Content-Type': 'text/plain', 'Allow': 'GET, HEAD' }); res.end('Method Not Allowed'); return; }

  // 2026-12-26 plab：首页显示 = plab 时，'/' 302 到 /plab/（/index.html 深链接不受影响，R9）
  if (urlPath === '/') {
    if (homeMode === 'plab') { res.writeHead(302, { Location: '/plab/', 'Cache-Control': 'no-store' }); res.end(); return; }
    urlPath = '/index.html';
  }
  // 单机离线：浏览器默认请求 /favicon.ico，映射到本地图标，避免 404 噪音
  if (urlPath === '/favicon.ico') urlPath = '/assets/icon-logo.png';

  let decodedUrlPath = urlPath;
  try { decodedUrlPath = decodeURIComponent(urlPath); } catch (_) { /* 非法编码按原样处理 */ }
  const filePath = path.join(BASE_DIR, decodedUrlPath);
  // Prevent directory traversal
  const basePrefix = BASE_DIR.endsWith(path.sep) ? BASE_DIR : BASE_DIR + path.sep;
  if (!filePath.startsWith(basePrefix) && filePath !== BASE_DIR) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }
  // 2026-12-26 voice2md：数据目录（accounts.json 含密钥）与 .git 不通过静态服务暴露（开发期数据目录 vcsop/ 在项目根下）
  {
    const real = p => { try { return fs.realpathSync(p); } catch (_) { return path.resolve(p); } };
    const rf = real(filePath);
    const inside = (p, r) => p === r || p.startsWith(r.endsWith(path.sep) ? r : r + path.sep);
    const realBase = real(BASE_DIR);
    const realWork = real(WORK_DIR);
    // 静态目录本身位于数据目录内（如测试夹具）时不拦截，否则整个站点 403
    // 2026-12-26 二期：静态根下的 vcsop/（开发期真实数据目录）始终拦截；WORK_DIR 另拦
    const dirs = [path.join(BASE_DIR, '.git'), path.join(BASE_DIR, 'vcsop')].concat(inside(realBase, realWork) ? [] : [WORK_DIR]);
    const blocked = dirs.some(d => inside(rf, real(d)));
    if (blocked) {
      res.writeHead(403, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      res.end('Forbidden');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  // 2026-12-26 A2：带 hash 的构建产物长缓存（见下方 isHashedAssetPath）；其余文件仍 no-cache + ETag
  // 2026-12-27 小优化①：非 hash 的经典脚本/样式/图标（js/parser.js、assets/marked.min.js 等）在页面里带 ?v=<版本>
  //   → 同一 URL 内容视为不变，可长缓存；改文件时页面里的 v 要一起改（否则浏览器不重新下载）。
  const staticRelUrl = '/' + path.relative(BASE_DIR, filePath).split(path.sep).join('/');
  const staticVersioned = !!new URL(req.url, 'http://localhost').searchParams.get('v') && /\.(js|mjs|css|png|jpe?g|gif|svg|webp|woff2?|ttf)$/.test(ext);
  const staticImmutable = isHashedAssetPath(staticRelUrl) || staticVersioned;
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }
    const ct = MIME[ext] || 'application/octet-stream';
    const etag = 'W/"' + st.mtimeMs.toString(36) + '-' + st.size.toString(36) + '"';
    const headers = {
      'Content-Type': ct,
      'Cache-Control': staticImmutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      'ETag': etag,
      'Last-Modified': st.mtime.toUTCString()
    };
    // If-None-Match 命中 → 304，不传响应体（API 响应不使用此路径）
    const inm = String(req.headers['if-none-match'] || '');
    if (inm && inm.split(',').map(s => s.trim()).indexOf(etag) >= 0) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    fs.readFile(filePath, (err2, data) => {
      if (err2) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
        return;
      }
      const gzCandidate = GZIP_TYPES.has(ext) && data.length > GZIP_MIN_BYTES;
      if (gzCandidate) headers['Vary'] = 'Accept-Encoding';
      const acceptsGzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
      if (gzCandidate && acceptsGzip) {
        const key = st.mtimeMs + ':' + st.size;
        let gz = gzipCache.get(filePath);
        if (!gz || gz.key !== key) {
          gz = { key, buf: zlib.gzipSync(data) };
          gzipCache.set(filePath, gz);
          if (gzipCache.size > GZIP_CACHE_MAX) gzipCache.delete(gzipCache.keys().next().value);
        }
        headers['Content-Encoding'] = 'gzip';
        res.writeHead(200, headers);
        res.end(gz.buf);
        return;
      }
      res.writeHead(200, headers);
      res.end(data);
    });
  });
});

let hourlyTimer = null;
server.on('close', function() {
  if (hourlyTimer) { clearInterval(hourlyTimer); hourlyTimer = null; }
});

// Node 19 之前 server.close() 不会主动关闭空闲 keep-alive socket。
// 跟踪请求数：停服先安全回收空闲连接；超时后再由宿主决定是否中断在途请求。
const serverSockets = new Set();
const activeRequestsBySocket = new Map();
server.prependListener('request', (req, res) => {
  const socket = req.socket;
  activeRequestsBySocket.set(socket, (activeRequestsBySocket.get(socket) || 0) + 1);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activeRequestsBySocket.set(socket, Math.max(0, (activeRequestsBySocket.get(socket) || 0) - 1));
  };
  res.once('finish', release);
  res.once('close', release);
});
function closeIdleServerConnections() {
  let closed = 0;
  for (const socket of serverSockets) {
    if ((activeRequestsBySocket.get(socket) || 0) === 0) { socket.destroy(); closed++; }
  }
  return closed;
}
function closeAllServerConnections() {
  let closed = 0;
  for (const socket of serverSockets) { socket.destroy(); closed++; }
  return closed;
}
function getServerConnectionStats() {
  let activeRequests = 0;
  for (const count of activeRequestsBySocket.values()) activeRequests += count;
  return { connections: serverSockets.size, activeRequests };
}

// 2026-12-27 首屏卡顿排查：Node 默认 keepAliveTimeout=5s，空闲 5 秒后服务端主动断开，
// 浏览器下次请求要重新建 TCP 连接（个别机器上每次建连/首包要 1 秒以上），冷加载 90 个左右
// 请求会被拆成十几批慢连接。延长到 30 秒，并发 6 个连接基本整页复用。
// headersTimeout 必须大于 keepAliveTimeout（Node 要求），保留 5 秒余量。
server.keepAliveTimeout = 30000;
server.headersTimeout = 35000;
// TCP 层保活：只用于避免长连接被中间设备（防火墙/杀毒的网络层）提前回收，开销可忽略
server.on('connection', (socket) => {
  serverSockets.add(socket);
  activeRequestsBySocket.set(socket, 0);
  socket.once('close', () => { serverSockets.delete(socket); activeRequestsBySocket.delete(socket); });
  try { socket.setKeepAlive(true, 10000); } catch (_) {}
});

// 2026-12-24：第三参 options：{ seed:false } 供测试跳过种子复制（避免污染 tmp 夹具与项目）。
// 2026-12-26：options.home：'vcsop' | 'plab'（宿主设置：首页显示）。
// 2026-12-29：options.plabVaultDir：宿主原生选择的绝对文件夹，原样使用；覆盖旧持久化值，不追加目录。
// 2026-12-29：options.getPlabFrameAncestorSource：宿主可提供可信的 Webview CSP 来源，HTTP 请求不能覆盖。
function startServer(customPort, workDir, options) {
  const listenPort = customPort !== undefined ? customPort : PORT;
  if (!Number.isInteger(listenPort) || listenPort < 0 || listenPort > 65535) {
    throw new Error('服务端口无效：' + listenPort);
  }
  plabFrameAncestorSourceProvider = options && typeof options.getPlabFrameAncestorSource === 'function'
    ? options.getPlabFrameAncestorSource
    : null;
  // 新实例启动前显式切换路径，复用模块也能读取新 WORK_DIR，不要求重载代码。
  configureWorkDir(workDir);
  if (options && typeof options.plabVaultDir === 'string' && options.plabVaultDir.trim()) {
    const selected = options.plabVaultDir; // 原样使用：不 join、不追加 vcsop/plab-vault
    const formatError = Plab.SiteConfig.vaultDirFormatError(selected);
    if (formatError) throw Plab.SiteConfig.invalidVaultDir(selected);
    let stat;
    try { stat = fs.statSync(selected); } catch (_) { throw new Error('plab vault 目录不存在：' + selected); }
    if (!stat.isDirectory()) throw new Error('plab vault 不是文件夹：' + selected);
    getPlab().saveConfig({ vaultDir: selected });
  }
  homeMode = computeHome(options);
  // 数据根准备：安全检测（插件包内/Git 跟踪）→ 可写探测 → 自我忽略 → 只补缺失的内置内容。
  // 失败直接抛错，由宿主展示原因，不会修改已有文件夹。
  prepareDataRoot(WORK_DIR, options);
  try { deckCTaskStore.markInterrupted(); } catch (e) { logWarn('[DeckScript] 恢复 c 任务记录失败：' + e.message); }
  server.listen(listenPort, '0.0.0.0', () => {
    const addr = server.address();
    const actualPort = addr ? addr.port : listenPort;
    logInfo(`Server running at http://0.0.0.0:${actualPort}/`);
    // 每小时清理旧备份；定时器 unref，不阻止进程退出，关闭时清除（P-07）
    if (!hourlyTimer) {
      hourlyTimer = setInterval(function() {
        try {
          cleanupOldBackups(maxBackups);
          if (logLevel !== 'silent') {
            console.log('Hourly backup cleanup completed. maxBackups =', maxBackups);
          }
        } catch (err) {
          console.error('Hourly backup cleanup error:', err.message);
        }
      }, 60 * 60 * 1000);
      if (hourlyTimer.unref) hourlyTimer.unref();
    }
    if (logLevel !== 'silent') {
      console.log('Hourly backup cleanup scheduled');
    }
    // 首页为 plab 时，启动后异步重建导航缓存（不阻塞 listen；失败只记日志，首次访问会重试）
    if (homeMode === 'plab') {
      setImmediate(function() {
        try { getPlab().ensure('服务启动（首页为 plab）'); }
        catch (err) { logWarn('[plab] 启动时生成导航缓存失败：' + (err && err.message || err)); }
      });
    }
  });
  return server;
}

if (typeof require.main !== 'undefined' && require.main === module) {
  var cmdPort = process.argv[2] ? parseInt(process.argv[2], 10) : undefined;
  server.on('error', function(err) {
    if (err && err.code === 'EADDRINUSE') {
      console.error('端口 ' + (cmdPort !== undefined ? cmdPort : PORT) + ' 已被占用。请关闭另一个 VibeCodingSOP 实例后重试。');
    } else {
      console.error('Server error:', err && err.message);
    }
    process.exit(1);
  });
  startServer(cmdPort);
}

module.exports = {
  startServer,
  configureWorkDir,
  getWorkDir: () => WORK_DIR,
  server,
  _internal: {
    closeIdleServerConnections,
    closeAllServerConnections,
    getServerConnectionStats,
    isHashedAssetPath,
    slideScriptRoot,
    slideScriptInfo,
    configureWorkDir,
    getRuntimePaths,
    sanitizeFileName,
    sanitizeName,
    toMdName,
    resolveInside,
    writeAtomic,
    listTodoFiles,
    listHistoryFiles,
    parseBackupName,
    backupStamp,
    listBackups,
    createBackup,
    createBackupContent,
    cleanupOldBackups,
    MAX_BODY_SIZE,
    flushLogsSync,
    flushLogQueue,
    logQueues,
    writeLogLine,
    readProjectConfig,
    readAppVersion,
    configJsonPath,
    computeWorkDirFrom,
    computeDefaultWorkDir,
    checkDataDirSafety,
    ensureDataProtection,
    probeWritable,
    seedUserData,
    parseGitIndexPaths,
    seedsDir,
    DATA_BASE_DIR,
    listFrameworkMeta: buildFrameworkCatalog,
  buildFrameworkCatalog,
  frameworkIndexFromCatalog,
    readFrameworkConfig,
    saveFrameworkConfig,
    // 2026-12-25 DeckScript
    DeckScriptGen,
    deckscriptRoot,
    deckscriptDefaultRoot,
    scenarioRoot,
    scenarioConfigPath,
    buildScenarioCatalog,
    findScenario,
    saveScenario,
    duplicateScenario,
    resetScenario,
    updateScenarioMeta,
    readScenarioConfig,
    saveScenarioConfig,
    defaultScenarioConfig,
    readDeckSource,
    seedScenarioText,
    // 2026-12-28 第 12 批（3.2/3.3）：生成记录分区（测试与维护脚本用）
    deckHistoryRoot,
    deckHistoryDir,
    llmRecordDirFor,
    newRunId,
    validRunId,
    readRunRecord,
    writeRunRecord,
    listRunRecords,
    extractRecordResponse,
    parseLlmRecordHead,
    // 2026-12-25 阶段 C（Slide）
    SlideStore,
    slideVendorOpts,
    // 2026-12-26 plab（宿主设置读写 plab.json 共用同一实现，R8 A）
    Plab,
    getPlab,
    plabConfig: {
      paths: workDir => Plab.SiteConfig.paths(workDir || WORK_DIR),
      read: (workDir) => Plab.SiteConfig.readConfig(workDir || WORK_DIR).config,
      validate: raw => Plab.SiteConfig.vaultDirFormatError(raw),
      resolve: (workDir) => Plab.SiteConfig.resolveVault(workDir || WORK_DIR),
      // 与当前服务数据目录相同时走控制器（立即切换 vault）；否则直接写该目录的 plab.json（服务未启动时）
      save: (patch, workDir) => {
        const wd = workDir || WORK_DIR;
        if (path.resolve(wd) === path.resolve(WORK_DIR)) return getPlab().saveConfig(patch || {}).config;
        return Plab.SiteConfig.saveConfig(wd, patch || {});
      },
      status: () => getPlab().status(),
    },
    getHomeMode: () => homeMode,
    // 2026-12-26 voice2md
    Voice2md,
    getVoice2md,
    voice2mdPaths: (workDir) => require(path.join(VOICE2MD_DIR, 'store.js')).paths(workDir || WORK_DIR),
    accountsPaths: (workDir) => require(path.join(VOICE2MD_DIR, 'accounts.js')).paths(workDir || WORK_DIR),
    libraryTemplateSources,
    updateFrameworkMeta,
    writeLogLine,
    readLogTail,
    rotateLogIfNeeded,
    logPath,
    getLogDir: () => LOG_DIR,
    LOG_MAX_BYTES,
    LOG_KEEP,
    CLIENT_LOG_MAX_BODY,
    savePair,
    createOnlyFile,
    setPairTestHook: hook => { pairTestHook = hook || null; },
    exportBundle,
    buildStoreZip,
    crc32Buffer,
    collectExportKnowledge,
    resolveExportDir,
  },
};
