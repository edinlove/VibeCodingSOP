const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { execSync } = require('child_process');

const PORT = parseInt(process.env.DEPLOY_RUN_PORT || '5501', 10);
const BASE_DIR = __dirname;
// WORK_DIR：数据存储根目录。插件调用 startServer(port, workDir) 显式指定，
// 不依赖 require.cache / require.resolve（Obsidian 的 require 不支持这些 Node 专有接口）。
// 独立部署仍可用 MD2MIND_WORK_DIR 或默认 BASE_DIR（插件代码目录）。
let WORK_DIR = process.env.MD2MIND_WORK_DIR || BASE_DIR;

// 日志级别控制：debug | info | silent，通过环境变量 MD2MIND_LOG_LEVEL 或 config.json 设置
const logLevel = process.env.MD2MIND_LOG_LEVEL || 'info';
function logDebug(...args) { if (logLevel === 'debug') console.log('[DEBUG]', ...args); }
function logInfo(...args)  { if (logLevel === 'info' || logLevel === 'debug') console.log(...args); }
function logError(...args) { console.error(...args); }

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

// 在生产环境中使用/tmp目录存储数据
const isProd = process.env.COZE_PROJECT_ENV === 'PROD';
let DATA_ROOT = isProd ? '/tmp' : WORK_DIR;

let TODO_DIR = path.join(DATA_ROOT, 'todo');
let BAK_DIR = path.join(TODO_DIR, '.bak');
const PROD_BAK_DIR = '/tmp/todo/.bak';
let PROMPT_DIR = path.join(DATA_ROOT, 'prompt');
let PROMPT_TEMPLATE_DIR = path.join(PROMPT_DIR, 'template');
let PROMPT_CONFIG_PATH = path.join(PROMPT_DIR, 'promptTemplateConfig.json');
let PROMPT_LIBRARY_PATH = path.join(PROMPT_DIR, 'promptTemplateLibrary.json');
let maxBackups = 50;
const MAX_BODY_SIZE = 20 * 1024 * 1024; // 20MB

// ---------- 通用工具（模块级，便于单元测试） ----------

function pad2(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }

// 备份时间戳：yyyyMMdd-HHmmss-SSS（毫秒，同一分钟内多次保存不互相覆盖）
function backupStamp(d) {
  return ymd(d) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()) + '-' + String(d.getMilliseconds()).padStart(3, '0');
}

const NEW_BACKUP_RE = /^(.+)\.(\d{8}-\d{6}-\d{3})\.bak$/;
const LEGACY_BACKUP_RE = /^(.+)_(\d{4}-\d{2}-\d{2}-\d{2}-\d{2})\.(md|json)$/;

// 解析备份文件名：返回 { base, time } 或 null
function parseBackupName(name) {
  let m = NEW_BACKUP_RE.exec(name);
  if (m) {
    const t = m[2];
    return {
      base: m[1],
      time: new Date(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(9, 11), +t.slice(11, 13), +t.slice(13, 15), +t.slice(16, 19)).getTime(),
    };
  }
  m = LEGACY_BACKUP_RE.exec(name);
  if (m) {
    const t = m[2];
    return {
      base: m[1],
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

// ---------- 索引缓存（B3）：目录 mtime 变化才重建；写入后置 dirty ----------
let todoFilesIndex = { dirMtimeMs: -1, files: [], at: 0 };
let todoFilesIndexDirty = true;
const FILES_INDEX_TTL_MS = 1000;
const LARGE_DIR_WARN = 5000;
let historyTextCache = new Map();
const HISTORY_CACHE_MAX = 5000;
const HISTORY_INLINE_MAX_BYTES = 2 * 1024 * 1024;

// 仅在服务启动前调用；同一端口只允许一个实例，不用于并发修改活动请求的目录。
function configureWorkDir(workDir) {
  const nextWorkDir = workDir === undefined
    ? (process.env.MD2MIND_WORK_DIR || BASE_DIR)
    : workDir;
  if (typeof nextWorkDir !== 'string' || !nextWorkDir.trim()) {
    throw new Error('服务工作目录无效：需要非空路径');
  }
  WORK_DIR = path.resolve(nextWorkDir);
  DATA_ROOT = isProd ? '/tmp' : WORK_DIR;
  TODO_DIR = path.join(DATA_ROOT, 'todo');
  BAK_DIR = path.join(TODO_DIR, '.bak');
  PROMPT_DIR = path.join(DATA_ROOT, 'prompt');
  PROMPT_TEMPLATE_DIR = path.join(PROMPT_DIR, 'template');
  PROMPT_CONFIG_PATH = path.join(PROMPT_DIR, 'promptTemplateConfig.json');
  PROMPT_LIBRARY_PATH = path.join(PROMPT_DIR, 'promptTemplateLibrary.json');
  todoFilesIndex = { dirMtimeMs: -1, files: [], at: 0 };
  todoFilesIndexDirty = true;
  historyTextCache = new Map();
}

function getRuntimePaths() {
  return { workDir: WORK_DIR, todoDir: TODO_DIR, bakDir: BAK_DIR, promptDir: PROMPT_DIR };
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
function listHistoryFiles(dir) {
  const names = fs.readdirSync(dir).filter(f => f.endsWith('.md') || f.endsWith('.json'));
  const list = [];
  const seen = new Set();
  for (const name of names) {
    let st;
    try { st = fs.statSync(path.join(dir, name)); } catch (_) { continue; }
    const mtimeMs = st.mtimeMs;
    let rec = historyTextCache.get(name);
    if (!rec || rec.mtimeMs !== mtimeMs) {
      rec = { mtimeMs, lowerText: null, big: st.size > HISTORY_INLINE_MAX_BYTES };
      if (!rec.big) {
        try { rec.lowerText = fs.readFileSync(path.join(dir, name), 'utf-8').toLowerCase(); } catch (_) { rec = null; }
      }
      if (rec) historyTextCache.set(name, rec); else historyTextCache.delete(name);
    }
    seen.add(name);
    list.push({ name, time: st.mtime.getTime(), lowerText: rec ? rec.lowerText : null, big: !!(rec && rec.big), dir });
  }
  for (const k of Array.from(historyTextCache.keys())) if (!seen.has(k)) historyTextCache.delete(k);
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
function createBackup(srcPath, bakDir) {
  if (!fs.existsSync(srcPath)) return null;
  const dir = bakDir || BAK_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const content = fs.readFileSync(srcPath);
  const base = path.basename(srcPath).replace(/\.(md|json)$/i, '');
  const latest = listBackups(base, dir)[0];
  if (latest && sha256(fs.readFileSync(path.join(dir, latest.name))) === sha256(content)) {
    return { backupFile: latest.name, skipped: true };
  }
  const name = base + '.' + backupStamp(new Date()) + '.bak';
  writeAtomic(path.join(dir, name), content);
  scheduleCleanup();
  return { backupFile: name, backupPath: path.join(dir, name) };
}

// 备份一段内容（来自暂存），base 为原文件名（不含扩展名）
function createBackupContent(base, content, bakDir) {
  const dir = bakDir || BAK_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const buf = Buffer.from(content || '');
  const latest = listBackups(base, dir)[0];
  if (latest && sha256(fs.readFileSync(path.join(dir, latest.name))) === sha256(buf)) {
    return { backupFile: latest.name, skipped: true };
  }
  const name = base + '.' + backupStamp(new Date()) + '.bak';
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

function cleanupOldBackupsProd(limit) {
  try {
    if (!fs.existsSync(PROD_BAK_DIR)) return;
    cleanupOldBackups(limit, PROD_BAK_DIR);
  } catch (err) {
    logError('Prod backup cleanup error:', err.message);
  }
}

logInfo('Server config:', { isProd, DATA_ROOT, TODO_DIR, BAK_DIR });

const server = http.createServer((req, res) => {
  let urlPath = req.url.split('?')[0];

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
        const { file, content } = JSON.parse(body);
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

        // 备份原文件（如果存在），再原子写入新内容
        backupInfo = createBackup(filePath);
        writeAtomic(filePath, content || '');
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

  // GET /api/todo/files-prod — list .md files in prod todo directory
  if (urlPath === '/api/todo/files-prod' && req.method === 'GET') {
    const PROD_TODO_DIR = '/tmp/todo';
    try {
      if (!fs.existsSync(PROD_TODO_DIR)) {
        fs.mkdirSync(PROD_TODO_DIR, { recursive: true });
      }
      const files = fs.readdirSync(PROD_TODO_DIR)
        .filter(f => f.endsWith('.md'))
        .map(f => {
          const stat = fs.statSync(path.join(PROD_TODO_DIR, f));
          return { name: f, size: stat.size, modified: stat.mtime };
        });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ files }));
    } catch (err) {
      console.error('[files-prod] Error:', err.message);
      try {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err.message }));
      } catch(e) {}
    }
    return;
  }

  // GET /api/todo/read-prod?file=xxx — read a file from prod todo directory
  if (urlPath === '/api/todo/read-prod' && req.method === 'GET') {
    const PROD_TODO_DIR = '/tmp/todo';
    const params = new URL(req.url, 'http://localhost');
    const file = params.searchParams.get('file');
    const safeFile = sanitizeFileName(file);
    if (!safeFile) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Invalid file name' }));
      return;
    }
    const filePath = path.join(PROD_TODO_DIR, safeFile);
    if (!filePath.startsWith(PROD_TODO_DIR)) {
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

  // POST /api/todo/save-prod — save content to a file in prod todo directory
  if (urlPath === '/api/todo/save-prod' && req.method === 'POST') {
    const PROD_TODO_DIR = '/tmp/todo';
    const PROD_BAK_DIR = path.join(PROD_TODO_DIR, '.bak');
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      let backupInfo = null;
      let responseSent = false;
      try {
        const { file, content, newFile } = JSON.parse(body);
        const targetFile = sanitizeFileName(newFile || file);
        if (!targetFile) {
          responseSent = true;
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Invalid file name' }));
          return;
        }
        const filePath = path.join(PROD_TODO_DIR, targetFile);
        if (!filePath.startsWith(PROD_TODO_DIR)) {
          responseSent = true;
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Forbidden' }));
          return;
        }
        if (!fs.existsSync(PROD_TODO_DIR)) {
          fs.mkdirSync(PROD_TODO_DIR, { recursive: true });
        }
        
        // 备份原文件（如果存在）
        if (fs.existsSync(filePath)) {
          if (!fs.existsSync(PROD_BAK_DIR)) {
            fs.mkdirSync(PROD_BAK_DIR, { recursive: true });
          }
          const now = new Date();
          const timestamp = now.getFullYear() + '-' + 
            String(now.getMonth() + 1).padStart(2, '0') + '-' + 
            String(now.getDate()).padStart(2, '0') + '-' + 
            String(now.getHours()).padStart(2, '0') + '-' + 
            String(now.getMinutes()).padStart(2, '0');
          const backupFile = targetFile.replace('.md', '_' + timestamp + '.md');
          const backupPath = path.join(PROD_BAK_DIR, backupFile);
          fs.copyFileSync(filePath, backupPath);
          backupInfo = { backupFile, backupPath };
        }
        
        fs.writeFileSync(filePath, content, 'utf-8');
        
        // 如果重命名，删除旧文件
        if (newFile && newFile !== file && fs.existsSync(path.join(PROD_TODO_DIR, file))) {
          fs.unlinkSync(path.join(PROD_TODO_DIR, file));
        }
        
        responseSent = true;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: true, backup: backupInfo, renamed: newFile !== file }));
      } catch (err) {
        console.error('[save-prod] Error:', err.message);
        if (!responseSent) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        }
      }
    });
    return;
  }

  // POST /api/todo/upload — upload file to todo directory
  if (urlPath === '/api/todo/upload' && req.method === 'POST') {
    const PROD_TODO_DIR = '/tmp/todo';
    
    let body = [];
    let isFormData = false;
    
    req.on('data', chunk => { 
      body.push(chunk); 
      if (chunk.length > 10 * 1024 * 1024) { // 10MB threshold
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'File too large' }));
        req.destroy();
      }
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
        let targetEnv = 'local';
        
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
          
          if (headers.includes('name="env"')) {
            targetEnv = content.trim();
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
        
        // Determine target directory
        const targetDir = targetEnv === 'prod' ? PROD_TODO_DIR : TODO_DIR;
        
        // Ensure directory exists
        if (!fs.existsSync(targetDir)) {
          fs.mkdirSync(targetDir, { recursive: true });
        }
        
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
        fs.writeFileSync(filePath, uploadedContent, 'utf-8');
        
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
    req.on('data', chunk => { body += chunk; });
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
        if (fs.existsSync(filePath)) {
          fs.copyFileSync(filePath, backupPath);
        }
        
        // Delete original file
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
        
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

  // POST /api/todo/archive-prod — archive and backup a file in prod todo
  if (urlPath === '/api/todo/archive-prod' && req.method === 'POST') {
    const PROD_TODO_DIR = '/tmp/todo';
    const PROD_BAK_DIR = path.join(PROD_TODO_DIR, '.bak');
    let body = '';
    let bodySize = 0;
    req.on('data', chunk => {
      bodySize += chunk.length;
      if (bodySize > MAX_BODY_SIZE) {
        if (!res.headersSent) {
          res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Request too large' }));
        }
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
        
        const filePath = path.join(PROD_TODO_DIR, safeFile);
        if (!filePath.startsWith(PROD_TODO_DIR)) {
          responseSent = true;
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Forbidden' }));
          return;
        }
        
        if (!fs.existsSync(PROD_BAK_DIR)) {
          fs.mkdirSync(PROD_BAK_DIR, { recursive: true });
        }
        
        // Generate timestamped backup filename
        const now = new Date();
        const timestamp = now.getFullYear() + '-' + 
          String(now.getMonth() + 1).padStart(2, '0') + '-' + 
          String(now.getDate()).padStart(2, '0') + '-' + 
          String(now.getHours()).padStart(2, '0') + '-' + 
          String(now.getMinutes()).padStart(2, '0');
        const backupFile = safeFile.replace('.md', '_' + timestamp + '.md');
        const backupPath = path.join(PROD_BAK_DIR, backupFile);
        
        // Copy file to backup
        if (fs.existsSync(filePath)) {
          fs.copyFileSync(filePath, backupPath);
        }
        
        // Delete original file
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
        
        responseSent = true;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: true, backup: backupFile }));
      } catch (err) {
        console.error('[archive-prod] Error:', err.message);
        if (!responseSent) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: err.message }));
        }
      }
    });
    return;
  }

  // /download — dynamically create and serve a tar.gz of all project files
  if (urlPath === '/download') {
    try {
      const tmpArchive = '/tmp/project-export.tar.gz';
      // Get all tracked files from git
      const files = execSync('git ls-files', { cwd: BASE_DIR, encoding: 'utf-8' })
        .trim().split('\n').filter(Boolean);
      // Create tar.gz from git-tracked files
      execSync(`tar -czf "${tmpArchive}" ${files.map(f => '"' + f.replace(/"/g, '\\"') + '"').join(' ')}`, { cwd: BASE_DIR, stdio: 'pipe' });
      const stat = fs.statSync(tmpArchive);
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="project.tar.gz"',
        'Content-Length': stat.size,
      });
      const stream = fs.createReadStream(tmpArchive);
      stream.pipe(res);
      stream.on('end', () => { try { fs.unlinkSync(tmpArchive); } catch(e) {} });
    } catch (err) {
      console.error('Download error:', err.message);
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Failed to generate download');
    }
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
        // 读写都使用 WORK_DIR 下的 prompt/template（A1）
        const filePath = resolveInside(PROMPT_TEMPLATE_DIR, safeFile);
        if (!filePath) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Forbidden' }));
          return;
        }
        fs.mkdirSync(PROMPT_TEMPLATE_DIR, { recursive: true });
        createBackup(filePath);
        writeAtomic(filePath, parsed.content || '');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, file: safeFile }));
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
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        const oldFile = sanitizeFileName(parsed.oldFile);
        const newFile = toMdName(parsed.newFile, parsed.oldFile);
        const oldPath = resolveInside(PROMPT_TEMPLATE_DIR, oldFile || '');
        const newPath = resolveInside(PROMPT_TEMPLATE_DIR, newFile || '');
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
        if (oldFile === newFile) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, oldFile: oldFile, newFile: newFile }));
          return;
        }
        if (fs.existsSync(newPath)) {
          res.writeHead(409, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Target file already exists: ' + newFile, newFile: newFile }));
          return;
        }
        const backup = createBackup(oldPath);
        fs.renameSync(oldPath, newPath);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, oldFile: oldFile, newFile: newFile, backup: backup }));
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
      // 兼容模板库中 promptTemplateContent.file 的写法（./prompt/template/<名>.md、prompt/template/<名>.md），
      // 统一取文件名，读取 WORK_DIR/prompt/template/<名>.md。此前只接受单层文件名，导致前端带前缀时返回 400
      // "Invalid file name"，Builder 把错误 JSON 当成模板内容写进了生成文件。
      name = name.replace(/\\/g, '/').replace(/^\.\//, '');
      const tplPrefix = 'prompt/template/';
      if (name.toLowerCase().indexOf(tplPrefix) === 0) name = name.slice(tplPrefix.length);
      const safeFile = sanitizeFileName(name);
      if (!safeFile) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid file name' }));
        return;
      }
      // 读取与写入同一目录（WORK_DIR/prompt/template），A1
      const fullPath = resolveInside(PROMPT_TEMPLATE_DIR, safeFile);
      if (!fullPath) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Forbidden' }));
        return;
      }
      if (!fs.existsSync(fullPath)) {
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
        const srcDir = parsed.sourceDir === 'template' ? PROMPT_TEMPLATE_DIR : PROMPT_DIR;
        const filePath = resolveInside(srcDir, safeFile);
        if (!filePath) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Forbidden' }));
          return;
        }
        const info = createBackup(filePath);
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

  // /api/config — Read project configuration
  if (urlPath === '/api/config') {
    try {
      const configPath = path.join(BASE_DIR, 'config.json');
      let config = {};
      if (fs.existsSync(configPath)) {
        const content = fs.readFileSync(configPath, 'utf-8');
        // Remove comments before parsing JSON
        config = JSON.parse(content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ...config,
        isProd: isProd,
        workDir: WORK_DIR,
        localTodoDir: path.join(WORK_DIR, 'todo'),
        prodTodoDir: '/tmp/todo',
        maxBackups: maxBackups
      }));
    } catch (err) {
      console.error('Config read error:', err.message);
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Failed to read config');
    }
    return;
  }

  // /api/config/max-backups - Update max backups count
  if (urlPath === '/api/config/max-backups' && req.method === 'POST') {
    let body = '';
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
  if (urlPath === '/api/files/tree' && req.method === 'GET') {
    try {
      const configPath = path.join(PROMPT_DIR, 'promptTemplateConfig.json');
      let excludedPatterns = [];
      if (fs.existsSync(configPath)) {
        const configContent = fs.readFileSync(configPath, 'utf-8');
        const configData = JSON.parse(configContent);
        excludedPatterns = configData.excluded_patterns || [];
      }
      const queryPath = new URL(req.url, 'http://localhost').searchParams.get('path');
      // 工作目录树（A1）：插件模式下 BASE_DIR 是插件代码目录，数据在 WORK_DIR
      const targetPath = queryPath ? resolveInside(WORK_DIR, queryPath) : WORK_DIR;
      if (!targetPath) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Access denied' }));
        return;
      }

      let itemCount = 0;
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
          if (excluded) continue;
          itemCount++;
          if (entry.isDirectory()) {
            const children = buildTree(path.join(dirPath, name), itemRelPath, depth + 1);
            items.push({ name: name, type: 'dir', path: itemRelPath, children: children });
          } else {
            items.push({ name: name, type: 'file', path: itemRelPath });
          }
        }
        return items;
      }

      const tree = buildTree(targetPath, queryPath || '', 0);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(tree));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // /api/prompt/historylog - Create or list history log files
  const historyLogMatch = urlPath.match(/^\/api\/prompt\/historylog\/?$/);
  if (historyLogMatch) {
    const HISTORY_DIR = path.join(PROMPT_DIR, '.historylog');
    if (!fs.existsSync(HISTORY_DIR)) fs.mkdirSync(HISTORY_DIR, { recursive: true });

    if (req.method === 'GET') {
      try {
        const urlObj = new URL(req.url, 'http://localhost');
        const page = parseInt(urlObj.searchParams.get('page') || '1');
        const limit = parseInt(urlObj.searchParams.get('limit') || '30');
        const searchType = urlObj.searchParams.get('searchType') || '';
        const search = urlObj.searchParams.get('search') || '';
        let files = [];
        if (fs.existsSync(HISTORY_DIR)) files = listHistoryFiles(HISTORY_DIR);
        // Apply search filter
        if (search) {
          const s = search.toLowerCase();
          if (searchType === 'uuid') {
            files = files.filter(f => f.name.toLowerCase().indexOf(s) >= 0);
          } else {
            // keyword: search file content（只读 mtime 变化的文件，B3）
            files = files.filter(f => historyMatches(f, s));
          }
        }
        files = files.map(f => ({ name: f.name, time: f.time }));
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
      const HISTORY_DIR = path.join(PROMPT_DIR, '.historylog');
      const fileName = decodeURIComponent(historyLogFileMatch[1]);
      const safeName = sanitizeFileName(fileName) || (/\.json$/i.test(fileName) && /^[^\/\\:*?"<>|]+$/.test(fileName) ? fileName : null);
      const filePath = resolveInside(HISTORY_DIR, safeName || '');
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

  if (urlPath === '/') urlPath = '/index.html';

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

  const ext = path.extname(filePath).toLowerCase();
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
      'Cache-Control': 'no-cache',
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

function startServer(customPort, workDir) {
  const listenPort = customPort !== undefined ? customPort : PORT;
  if (!Number.isInteger(listenPort) || listenPort < 0 || listenPort > 65535) {
    throw new Error('服务端口无效：' + listenPort);
  }
  // 新实例启动前显式切换路径，复用模块也能读取新 WORK_DIR，不要求重载代码。
  configureWorkDir(workDir);
  server.listen(listenPort, '0.0.0.0', () => {
    const addr = server.address();
    const actualPort = addr ? addr.port : listenPort;
    logInfo(`Server running at http://0.0.0.0:${actualPort}/`);
    // 每小时清理旧备份；定时器 unref，不阻止进程退出，关闭时清除（P-07）
    if (!hourlyTimer) {
      hourlyTimer = setInterval(function() {
        try {
          cleanupOldBackups(maxBackups);
          cleanupOldBackupsProd(maxBackups);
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
  },
};
