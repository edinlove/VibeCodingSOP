// 2026-12-26 plab 一期 B：目录列表指令引擎（qflab scripts/dir_index.py 的 Node 移植，输出逐字一致）。
// 页面里写 <!-- 目录列表 路径 = ./ 深度 = 1 排序 = 时间 -->，服务在返回该 .md 时替换成按文件夹生成的列表；
// vault 文件不被修改。缺目录页的文件夹返回虚拟目录页。
// 时间：Git 提交时间（vault 在 Git 仓库中时）或本机修改时间（mtime）。
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const C = require('./compat');

const COLLECTION = '合集目录.md';
const NUM_RE = /^(\d+)-/;
const PAGE_EXTS = ['.md', '.html', '.htm', '.pdf'];

function isFile(p) { try { return fs.statSync(p, { throwIfNoEntry: false })?.isFile() === true; } catch (_) { return false; } }
function isDir(p) { try { return fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() === true; } catch (_) { return false; } }
function lstat(p) { try { return fs.lstatSync(p); } catch (_) { return null; } }
function readdir(p) { try { return fs.readdirSync(p); } catch (_) { return []; } }
// Python open(encoding='utf-8', errors='replace') 文本模式：通用换行，\r\n 与 \r 统一为 \n
function universalNewlines(s) { return s.indexOf('\r') >= 0 ? s.replace(/\r\n?/g, '\n') : s; }
function readText(p) { try { return universalNewlines(fs.readFileSync(p, 'utf8')); } catch (_) { return null; } }
function realpath(p) { try { return fs.realpathSync(p); } catch (_) { return path.resolve(p); } }

// ---- 通用规则（绑定一个 vault）
function createRules(vault) {
  const visible = name => !(name.startsWith('_') || name.startsWith('.'));
  const visible_file = name => name.endsWith('.md') && visible(name);
  const display_name = name => name.replace(NUM_RE, '');
  const sort_key = name => { const m = NUM_RE.exec(name); return m ? [0, parseInt(m[1], 10), name] : [1, 0, name]; };

  function read_first_line(p, prefix) {
    const text = readText(p);
    if (text === null) return null;
    for (const line of C.splitlines(text)) {
      const s = C.strip(line);
      if (s.startsWith(prefix)) return C.strip(s.slice(prefix.length));
    }
    return null;
  }
  const title_of = p => read_first_line(p, '# ') || extStem(p);
  const HTML_TITLE_RE = /<title[^>]*>(.*?)<\/title>/gis;
  function file_title(p) {
    const ext = path.extname(p).toLowerCase();
    if (ext === '.md') return title_of(p);
    if (ext === '.html' || ext === '.htm') {
      const text = readText(p);
      if (text !== null) {
        const head = C.pySlice(text, 20000);
        HTML_TITLE_RE.lastIndex = 0;
        const m = HTML_TITLE_RE.exec(head);
        if (m && C.strip(m[1])) return C.htmlUnescape(C.strip(m[1]));
      }
    }
    return extStem(p);
  }
  function dir_page(folder) {
    const d = path.join(vault, ...String(folder).split('/').filter(Boolean));
    if (isFile(path.join(d, 'README.md'))) return 'README.md';
    const dname = folder ? C.basename(folder) : path.basename(vault);
    for (const cand of [dname + '.md', display_name(dname) + '.md']) {
      if (isFile(path.join(d, cand))) return cand;
    }
    return null;
  }
  const is_course = folder => isFile(path.join(vault, ...String(folder).split('/').filter(Boolean), COLLECTION));
  const page_route = (folder, fname) => (folder ? `${folder}/${fname.slice(0, -3)}` : fname.slice(0, -3));
  const virtual_route = folder => folder;
  return { vault, visible, visible_file, display_name, sort_key, read_first_line, title_of, file_title, dir_page, is_course, page_route, virtual_route };
}
function extStem(p) { const b = path.basename(p); const ext = C.extname(b); return ext ? b.slice(0, -ext.length) : b; }

// ---- Git 时间
class GitTimes {
  constructor(vault, cacheFile) {
    this.vault = path.resolve(vault);
    this.cacheFile = cacheFile || null;
    this.times = {};
    this.dirty = new Set();
    this.head = '';
    this.ok = false;
    this._load();
  }
  _git(args, at, timeout) {
    try {
      const out = cp.execFileSync('git', ['-C', at || this.vault, ...args], {
        timeout: timeout || 90000, maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
        env: Object.assign({}, process.env, { GIT_OPTIONAL_LOCKS: '0' }),
      });
      return [0, out];
    } catch (e) {
      if (e && typeof e.status === 'number' && e.stdout) return [e.status, e.stdout];
      return [-1, Buffer.alloc(0)];
    }
  }
  _load() {
    const [code, out] = this._git(['rev-parse', '--show-toplevel']);
    if (code !== 0) return; // 不在 Git 仓库中：时间取 mtime
    this.root = out.toString('utf8').replace(/^[\s\ufeff]+|[\s]+$/g, '');
    if (process.platform === 'win32'
      && path.win32.parse(this.vault).root.slice(0, 2).toLowerCase() !== path.win32.parse(this.root).root.slice(0, 2).toLowerCase()) return; // 不在同一磁盘
    const rel = path.relative(this.root, this.vault).replace(/\\/g, '/');
    this.prefix = rel === '.' ? '' : rel;
    const [hc, ho] = this._git(['rev-parse', 'HEAD']);
    this.head = hc === 0 ? ho.toString('utf8').trim() : '';
    this.times = this.head ? this._loadTimes() : {};
    this._loadDirty();
    this.ok = true;
  }
  _toVaultRel(repoPath) {
    const p = repoPath.replace(/\\/g, '/').replace(/^\.+\/+/, '');
    if (!this.prefix) return p;
    if (p === this.prefix) return '';
    if (p.startsWith(this.prefix + '/')) return p.slice(this.prefix.length + 1);
    return null;
  }
  _loadTimes() {
    if (this.cacheFile) {
      try {
        const cached = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
        if (cached && cached.head === this.head && cached.times) return cached.times;
      } catch (_) { /* 无缓存 */ }
    }
    const [, out] = this._git(['log', '--format=@%ct', '--name-status', '-z', '--', this.prefix || '.'], this.root);
    const times = {};
    let cur = null;
    const parts = out.toString('binary').split('\0'); // 按字节切分，避免多字节被拆分错位
    for (let i = 0; i < parts.length;) {
      const s = parts[i].replace(/^\n+|\n+$/g, '');
      if (!s) { i++; continue; }
      if (s.startsWith('@')) { const n = parseInt(s.slice(1), 10); cur = Number.isFinite(n) ? n : null; i++; continue; }
      const st = bufUtf8(parts[i]).replace(/^\n+/, '').slice(0, 1);
      const p1 = i + 1 < parts.length ? C.stripChars(parts[i + 1], '\n') : '';
      if (st === 'R' || st === 'C') {
        const p2 = i + 2 < parts.length ? C.stripChars(parts[i + 2], '\n') : '';
        i += 3;
        if (p2) { const np = bufUtf8(p2); if (!(np in times)) times[np] = cur; }
        continue;
      }
      i += 2;
      if (p1) { const p = bufUtf8(p1); if (!(p in times)) times[p] = cur; }
    }
    const res = {};
    for (const [repoPath, ts] of Object.entries(times)) {
      const rel = this._toVaultRel(repoPath);
      if (rel !== null && ts !== null) res[rel] = ts;
    }
    if (this.cacheFile) {
      try {
        fs.mkdirSync(path.dirname(this.cacheFile), { recursive: true });
        fs.writeFileSync(this.cacheFile, JSON.stringify(C.sortKeysDeep({ head: this.head, times: res }), null, 2) + '\n', 'utf8');
      } catch (_) { /* 缓存写失败不影响 */ }
    }
    return res;
  }
  _loadDirty() {
    const [code, out] = this._git(['status', '--porcelain', '-z', '--untracked-files=all', '--', this.prefix || '.'], this.root);
    if (code !== 0) return;
    const parts = out.toString('binary').split('\0');
    for (let i = 0; i < parts.length;) {
      const e = parts[i];
      if (e.length > 3) {
        const st = bufUtf8(e).slice(0, 2);
        let p = bufUtf8(e.slice(3));
        if (st[0] === 'R' || st[0] === 'C') { if (i + 1 < parts.length) p = bufUtf8(parts[i + 1]); i++; }
        const rel = this._toVaultRel(p);
        if (rel !== null) this.dirty.add(rel);
      }
      i++;
    }
  }
  file_time(rel, st) {
    if (this.dirty.has(rel) || !(rel in this.times)) return st.mtimeMs / 1000;
    return this.times[rel];
  }
}
function bufUtf8(binaryStr) { return Buffer.from(binaryStr, 'binary').toString('utf8'); }

// ---- 指令解析
const KEY_ALIASES = new Map(Object.entries({
  路径: '路径', 目录: '路径', 文件夹: '路径',
  深度: '深度', 层级: '深度',
  类型: '类型', 内容: '类型',
  排序: '排序', 按: '排序',
  顺序: '顺序', 方向: '顺序',
  分组: '分组', 标题: '标题', 标题级别: '标题级别', 级别: '标题级别',
  简介: '简介', 个数: '个数', 限制: '个数', 时间: '时间',
  讲次: '讲次', 隐藏: '隐藏', 空: '空', 展开子项: '展开子项',
}));
const YN_KEYS = new Set(['分组', '简介', '时间', '讲次', '隐藏', '展开子项']);
const START_RE = /<!--\s*目录列表(?=\s|:|：|-->)/g;
const FENCE_RE = /^(`{3,}|~{3,})/;
const KEY_TOKEN_RE = new RegExp('(?:^|(?<=\\s))(' +
  Array.from(KEY_ALIASES.keys()).sort((a, b) => b.length - a.length).map(escapeRe).join('|') + ')\\s*[=:：]\\s*', 'gd');
function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function inlineCodeSpans(line) {
  const spans = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      let j = i;
      while (j < line.length && line[j] === '`') j++;
      const ticks = line.slice(i, j);
      const k = line.indexOf(ticks, j);
      if (k < 0) { i = j; continue; }
      spans.push([i, k + ticks.length]);
      i = k + ticks.length;
    } else i++;
  }
  return spans;
}
function findBlocks(text) {
  const blocks = [];
  let offset = 0, inCode = false, fence = '';
  let lineNo = 0;
  for (const line of C.splitlines(text, true)) {
    lineNo++;
    const m = FENCE_RE.exec(C.lstrip(line));
    if (m) {
      if (!inCode) { inCode = true; fence = m[1]; }
      else if (m[1][0] === fence[0] && m[1].length >= fence.length) inCode = false;
      offset += line.length;
      continue;
    }
    if (!inCode && !C.lstrip(line).startsWith('>')) {
      const spans = inlineCodeSpans(line);
      START_RE.lastIndex = 0;
      let sm;
      while ((sm = START_RE.exec(line)) !== null) {
        const pos = sm.index;
        if (spans.some(([a, b]) => a <= pos && pos < b)) continue;
        const close = line.indexOf('-->', sm.index + sm[0].length);
        if (close >= 0) {
          blocks.push({ start: offset + sm.index, end: offset + close, text: line.slice(sm.index + sm[0].length, close), lineNo });
          continue;
        }
        const end = text.indexOf('-->', offset + sm.index + sm[0].length);
        if (end >= 0) blocks.push({ start: offset + sm.index, end, text: text.slice(offset + sm.index + sm[0].length, end), lineNo });
      }
    }
    offset += line.length;
  }
  return blocks;
}
function splitByKeys(seg) {
  KEY_TOKEN_RE.lastIndex = 0;
  const ms = [];
  let m;
  while ((m = KEY_TOKEN_RE.exec(seg)) !== null) {
    ms.push(m.indices[1][0]); // Python m.start(1)：关键字起点（前缀为零宽断言）
    if (m[0].length === 0) KEY_TOKEN_RE.lastIndex++;
  }
  if (ms.length <= 1) return [seg];
  const out = [];
  const pre = C.strip(seg.slice(0, ms[0]));
  if (pre) out.push(pre);
  for (let i = 0; i < ms.length; i++) {
    const end = i + 1 < ms.length ? ms[i + 1] : seg.length;
    out.push(seg.slice(ms[i], end));
  }
  return out;
}
function parseParams(s) {
  const params = {}, errors = [];
  s = C.strip(s);
  if (s.startsWith(':') || s.startsWith('：')) s = s.slice(1);
  const segments = [];
  for (const seg of s.split(/[;\n]/)) segments.push(...splitByKeys(seg));
  for (let seg of segments) {
    seg = C.strip(seg);
    if (!seg) continue;
    const m = /^([^=:：]+?)\s*[=:：]\s*([\s\S]*)$/.exec(seg);
    if (!m) { errors.push(`“${seg}”应写成“参数 = 值”`); continue; }
    const k = C.strip(m[1]), v = C.strip(m[2]);
    const key = KEY_ALIASES.get(k);
    if (!key) { errors.push(`未知参数“${k}”`); continue; }
    if (key in params) errors.push(`参数“${key}”重复，以后一个为准`);
    params[key] = v;
  }
  return [params, errors];
}
function normalize(params, errors) {
  const p = { 路径: './', 深度: 1, 类型: '全部', 排序: '时间', 顺序: null, 分组: true,
    标题: '', 标题级别: 2, 简介: true, 个数: null, 时间: false, 讲次: true,
    隐藏: false, 空: '（此文件夹暂无内容）', 展开子项: true };
  const yn = (key, val) => {
    if (val === '是' || val === '否') p[key] = val === '是';
    else errors.push(`${key}=${val}（应为 是 或 否）`);
  };
  for (const [key, val] of Object.entries(params)) {
    if (YN_KEYS.has(key)) { yn(key, val); continue; }
    if (key === '路径') p['路径'] = val;
    else if (key === '深度') {
      if (val === '全部') p['深度'] = 6;
      else { const n = C.pyInt(val); if (/^\d+$/.test(C.strip(val)) && n !== null && n >= 1 && n <= 6) p['深度'] = n; else errors.push(`深度=${val}（应为 1～6 或 全部）`); }
    } else if (key === '类型') {
      if (['全部', '文件夹', '文件', '页面'].includes(val)) p['类型'] = val;
      else errors.push(`类型=${val}（应为 全部、文件夹、文件 或 页面）`);
    } else if (key === '排序') {
      if (val === '时间' || val === '名称') p['排序'] = val;
      else errors.push(`排序=${val}（应为 时间 或 名称）`);
    } else if (key === '顺序') {
      if (val === '升序' || val === '降序') p['顺序'] = val;
      else errors.push(`顺序=${val}（应为 升序 或 降序）`);
    } else if (key === '标题') p['标题'] = val;
    else if (key === '标题级别') {
      const n = C.pyInt(val);
      if (/^\d+$/.test(C.strip(val)) && n !== null && n >= 2 && n <= 6) p['标题级别'] = n;
      else errors.push(`标题级别=${val}（应为 2～6）`);
    } else if (key === '个数') {
      if (val === '全部') p['个数'] = null;
      else { const n = C.pyInt(val); if (/^\d+$/.test(C.strip(val)) && n !== null && n > 0) p['个数'] = n; else errors.push(`个数=${val}（应为正整数或 全部）`); }
    } else if (key === '空') p['空'] = val;
  }
  if (p['顺序'] === null) p['顺序'] = p['排序'] === '时间' ? '降序' : '升序';
  return p;
}

// ---- 渲染
const LINK_MD_RE = /\]\(\s*<?([^)\s>]+?\.md)(?:#[^)]*)?>?(?:\s+"[^"]*")?\s*\)/g;
const TEXT_ESC = new Set('\\`*_{}[]()#+-!|<>'.split(''));
const URL_ESC = { ' ': '%20', '(': '%28', ')': '%29', '"': '%22', '<': '%3C', '>': '%3E', '#': '%23', '?': '%3F', '[': '%5B', ']': '%5D', '^': '%5E', '`': '%60', '{': '%7B', '}': '%7D' };
function esc_text(s) { let out = ''; for (const ch of s) out += TEXT_ESC.has(ch) ? '\\' + ch : ch; return out; }
function esc_url(s) { let out = ''; for (const ch of s) out += (ch in URL_ESC) ? URL_ESC[ch] : ch; return out; }
const DESC_LINK_RE = /!?\[([^\]]*)\]\([^)]*\)/g;
function clean_desc(d, limit) {
  limit = limit || 80;
  d = d.replace(DESC_LINK_RE, '$1');
  for (const ch of ['**', '__', '`', '*']) d = d.split(ch).join('');
  d = C.strip(d.replace(/<[^>]+>/g, ''));
  return C.pyLen(d) <= limit ? d : C.rstrip(C.pySlice(d, limit)) + '…';
}
function front_matter_len(text) {
  if (!text.startsWith('---')) return 0;
  const lines = C.splitlines(text, true);
  if (!lines.length || C.strip(lines[0]) !== '---') return 0;
  for (let i = 1; i < Math.min(lines.length, 31); i++) {
    const s = C.strip(lines[i]);
    if (s === '---') {
      const inner = lines.slice(1, i).map(x => C.strip(x)).filter(Boolean);
      if (!inner.length) return 0;
      if (inner.every(x => /^(- |[\p{L}\p{N}_][\p{L}\p{N}_-]*\s*:)/u.test(x))) return lines.slice(0, i + 1).reduce((n, x) => n + x.length, 0);
      return 0;
    }
  }
  return 0;
}

class DirIndex {
  constructor(vault, opts) {
    opts = opts || {};
    this.vault = path.resolve(vault);
    this.rules = createRules(this.vault);
    this.git = opts.useGit === false ? null : new GitTimes(this.vault, opts.gitCacheFile);
    this.page_cache = new Map();
    this.virtual_cache = new Map();
    this._realBase = realpath(this.vault);
  }
  _abs(rel) { return rel ? path.join(this.vault, ...rel.split('/')) : this.vault; }
  _inside(p) { const real = realpath(p); const base = this._realBase; return real === base || real.startsWith(base + path.sep); }
  _resolve(raw, page_rel) {
    raw = C.strip(C.stripChars(C.strip(raw || ''), '`'));
    const page_folder = C.dirname(page_rel || '');
    let rel;
    if (raw === '' || raw === '.' || raw === './') rel = page_folder;
    else if (raw.startsWith('/')) rel = C.stripChars(raw, '/');
    else rel = C.normpath(C.join([page_folder, raw]));
    if (rel === '.') rel = '';
    if (rel.startsWith('..') || rel.startsWith('/')) return [null, `路径超出 vault：${raw}`];
    if (!isDir(this._abs(rel))) return [null, `目录不存在：${raw}`];
    if (!this._inside(this._abs(rel))) return [null, `路径超出 vault：${raw}`];
    return [rel, null];
  }
  _rel_link(target_rel) { return esc_url('/' + target_rel.replace(/\\/g, '/').replace(/^\/+/, '')); }
  file_time(rel) {
    const p = this._abs(rel);
    const st = lstat(p);
    if (!st) return null;
    if (this.git && this.git.ok && !st.isSymbolicLink()) return this.git.file_time(rel, st);
    return st.mtimeMs / 1000;
  }
  folder_time(folder, memo) {
    memo = memo || {};
    if (folder in memo) return memo[folder];
    const names = readdir(this._abs(folder));
    if (!names) return null;
    let best = null;
    for (const name of names) {
      if (!this.rules.visible(name)) continue;
      const rel = folder ? `${folder}/${name}` : name;
      const st = lstat(this._abs(rel));
      const t = (st && st.isDirectory()) ? this.folder_time(rel, memo) : this.file_time(rel);
      if (t !== null && t !== undefined && (best === null || t > best)) best = t;
    }
    memo[folder] = best;
    return best;
  }
  collection_lectures(folder) {
    const p = path.join(this._abs(folder), COLLECTION);
    if (!isFile(p)) return new Set();
    const text = readText(p);
    if (text === null) return new Set();
    const out = new Set();
    let inCode = false, fence = '';
    for (const line of C.splitlines(text)) {
      const m = FENCE_RE.exec(C.lstrip(line));
      if (m) {
        if (!inCode) { inCode = true; fence = m[1]; }
        else if (m[1][0] === fence[0] && m[1].length >= fence.length) inCode = false;
        continue;
      }
      if (inCode || C.lstrip(line).startsWith('>')) continue;
      LINK_MD_RE.lastIndex = 0;
      let mm;
      while ((mm = LINK_MD_RE.exec(line)) !== null) {
        const raw = C.strip(mm[1]);
        const rel = raw.startsWith('/') ? C.normpath(C.stripChars(raw, '/')) : C.normpath(C.join([folder, raw]));
        if (rel.startsWith('..')) continue;
        out.add(rel);
      }
    }
    return out;
  }
  _count_pages(folder, limit) {
    limit = limit || 1000;
    let n = 0, stop = false;
    const walk = rel => {
      if (stop) return;
      const abs = this._abs(rel);
      let entries;
      try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch (_) { entries = []; }
      const dirs = entries.filter(e => e.isDirectory() && this.rules.visible(e.name)).map(e => e.name);
      n += entries.filter(e => !e.isDirectory() && this.rules.visible_file(e.name)).length;
      if (n >= limit) { stop = true; return; }
      for (const d of dirs) walk(rel ? `${rel}/${d}` : d);
    };
    walk(folder);
    return n;
  }
  _desc_of_md(p) {
    const text = readText(p);
    if (text === null) return '';
    for (const line of C.splitlines(text)) {
      const s = C.strip(line);
      if (s.startsWith('>')) {
        const d = C.strip(C.stripChars(s, '>'));
        if (d) return clean_desc(d);
      }
    }
    return '';
  }
  _items(folder, spec, page_rel) {
    const R = this.rules;
    const dp = R.dir_page(folder);
    const name = folder ? C.basename(folder) : '';
    const excl = new Set([COLLECTION]);
    if (dp) excl.add(dp);
    if (folder) excl.add(R.display_name(name) + '.md');
    const lectures = (R.is_course(folder) && spec['讲次']) ? this.collection_lectures(folder) : new Set();
    const memo = {};
    const items = [];
    for (const eName of readdir(this._abs(folder))) {
      if (!spec['隐藏'] && !R.visible(eName)) continue;
      const rel = folder ? `${folder}/${eName}` : eName;
      const st = lstat(this._abs(rel));
      const isdir = !!st && st.isDirectory();
      if (isdir) {
        if (spec['类型'] === '文件' || spec['类型'] === '页面') continue;
        let title = R.dir_page(rel);
        title = title ? R.title_of(path.join(this._abs(rel), title)) : R.display_name(eName);
        let desc = '';
        if (spec['简介'] && R.dir_page(rel)) desc = this._desc_of_md(path.join(this._abs(rel), R.dir_page(rel)));
        const it = { kind: 'dir', name: eName, rel, title, desc, ts: this.folder_time(rel, memo), course_count: null, page_count: null, collection: false };
        if (R.is_course(rel)) it.course_count = this.collection_lectures(rel).size;
        items.push(it);
        continue;
      }
      const ext = C.extname(eName).toLowerCase();
      if (spec['类型'] === '文件夹' || excl.has(eName) || rel === page_rel) continue;
      if (spec['类型'] === '页面' && !PAGE_EXTS.includes(ext)) continue;
      if (ext === '.md' && lectures.has(rel)) continue;
      const p = this._abs(rel);
      const title = PAGE_EXTS.includes(ext) ? R.file_title(p) : eName;
      const desc = (spec['简介'] && ext === '.md') ? this._desc_of_md(p) : '';
      items.push({ kind: 'file', name: eName, rel, title, desc, ts: this.file_time(rel), course_count: null, page_count: null, collection: false });
    }
    if (lectures.size) {
      const ts = this.file_time(`${folder}/${COLLECTION}`);
      items.push({ kind: 'file', name: COLLECTION, rel: `${folder}/${COLLECTION}`, title: `讲次目录：${lectures.size} 讲`, desc: '', ts, course_count: null, page_count: null, collection: true });
    }
    return items;
  }
  _sorted(items, spec) {
    const asc = spec['顺序'] === '升序';
    const nameCmp = (a, b) => C.cmpLists(this.rules.sort_key(a.name), this.rules.sort_key(b.name));
    const tsCmp = (a, b) => C.cmpLists([a.ts !== null && a.ts !== undefined, a.ts || 0], [b.ts !== null && b.ts !== undefined, b.ts || 0]);
    const keyCmp = (a, b) => {
      if (spec['排序'] === '名称') return nameCmp(a, b);
      const an = a.ts === null || a.ts === undefined, bn = b.ts === null || b.ts === undefined;
      if (an !== bn) return an ? 1 : -1;
      const tc = tsCmp(a, b);
      if (tc) return asc ? tc : -tc;
      return nameCmp(a, b);
    };
    const reverse = spec['排序'] === '名称' && !asc;
    const cmp = reverse ? (a, b) => keyCmp(b, a) : keyCmp;
    const groups = spec['分组'] ? [items.filter(i => i.kind === 'dir'), items.filter(i => i.kind === 'file')] : [items];
    return [].concat(...groups.map(g => g.slice().sort(cmp)));
  }
  _label(it, spec, level) {
    const parts = [];
    if (it.desc) parts.push(`<span class="dir-desc">（${C.htmlEscape(it.desc)}）</span>`);
    if (it.course_count) parts.push(`<span class="dir-count">（${it.course_count} 讲）</span>`);
    else if (it.kind === 'dir' && !spec['展开子项'] && level >= 1) {
      it.page_count = this._count_pages(it.rel);
      parts.push(`<span class="dir-count">（${it.page_count} 页）</span>`);
    }
    if (spec['时间'] && it.ts) {
      const d = new Date(it.ts * 1000);
      const p2 = n => (n < 10 ? '0' : '') + n;
      parts.push(`<span class="dir-date">（${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}）</span>`);
    }
    return parts.join(' ');
  }
  _link(it) {
    let target;
    if (it.kind === 'dir') {
      const dp = this.rules.dir_page(it.rel);
      target = dp ? `${it.rel}/${dp}` : this.rules.virtual_route(it.rel) + '.md';
    } else target = it.rel;
    const href = this._rel_link(target);
    if (it.kind === 'file' && ['.html', '.htm', '.pdf'].includes(C.extname(it.name).toLowerCase())) {
      return `<a href="${href}" target="_blank" rel="noopener">${esc_text(it.title)}</a>`;
    }
    return `[${esc_text(it.title)}](${href})`;
  }
  _render_level(folder, spec, page_rel, level, out) {
    const items = this._sorted(this._items(folder, spec, page_rel), spec);
    const limit = spec['个数'] || (level >= 2 ? 50 : null);
    const shown = limit ? items.slice(0, limit) : items;
    const indent = '    '.repeat(level - 1);
    if (!shown.length) return;
    for (const it of shown) {
      const label = this._label(it, spec, level);
      out.push(`${indent}- ${this._link(it)}` + (label ? ' ' + label : ''));
      if (it.kind === 'dir' && level < spec['深度']) {
        if (it.course_count && spec['讲次']) continue;
        if (!spec['展开子项'] && level >= 1) continue;
        this._render_level(it.rel, spec, page_rel, level + 1, out);
      }
    }
    if (limit && items.length > limit) out.push(`${indent}- （…还有 ${items.length - limit} 项未显示）`);
  }
  render_list(folder, spec, page_rel) {
    const out = [];
    this._render_level(folder, spec, page_rel, 1, out);
    return out.length ? out.join('\n') : spec['空'];
  }
  static _prev_is_heading(text, start) {
    const prev = C.rstrip(text.slice(0, start));
    if (!prev) return false;
    const line = C.strip(prev.split('\n').pop());
    return /^#{1,6}\s/.test(line);
  }
  _signature(folder, spec) {
    const R = this.rules;
    const parts = [];
    const walk = (rel, level) => {
      const abs = this._abs(rel);
      let entries;
      try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch (_) { return; }
      for (const e of entries) {
        if (!spec['隐藏'] && !R.visible(e.name)) continue;
        let st;
        try { st = fs.lstatSync(path.join(abs, e.name)); } catch (_) { continue; }
        parts.push(`${e.name}\u0000${Math.round(st.mtimeMs * 1e6)}\u0000${st.size}\u001e`);
        if (st.isDirectory() && level < spec['深度']) {
          if (spec['讲次'] && R.is_course(`${rel}/${e.name}`)) continue;
          walk(`${rel}/${e.name}`, level + 1);
        }
      }
    };
    walk(folder, 1);
    const head = (this.git && this.git.ok) ? this.git.head : '';
    return C.sha1hex(parts.join('') + head);
  }
  _render_block_text(block, page_rel, page_text) {
    const [params, errors] = parseParams(block.text);
    const spec = normalize(params, errors);
    const [folder, err] = this._resolve(spec['路径'], page_rel);
    let warn = '';
    if (errors.length) warn = `<p class="dir-list-warn">目录列表参数有误（第 ${block.lineNo} 行）：${errors.join('；')}</p>\n\n`;
    if (folder === null) return warn + `<p class="dir-list-warn">目录列表：${err}</p>`;
    const sig = this._signature(folder, spec);
    const key = `${page_rel}\u0000${block.lineNo}\u0000${C.sha1hex(block.text)}\u0000${sig}`;
    let hit = this.page_cache.get(key);
    if (hit === undefined) {
      hit = this.render_list(folder, spec, page_rel);
      if (this.page_cache.size > 2000) this.page_cache.clear();
      this.page_cache.set(key, hit);
    }
    let heading;
    if (spec['标题'] && spec['标题'] !== '无') heading = `${'#'.repeat(spec['标题级别'])} ${spec['标题']}\n\n`;
    else if (DirIndex._prev_is_heading(page_text || '', block.start)) heading = '';
    else heading = '## 本目录内容\n\n';
    return warn + heading + hit;
  }
  render_page(text, page_rel) {
    const blocks = findBlocks(text);
    if (!blocks.length) return text;
    const out = [];
    let last = 0;
    for (const b of blocks) {
      out.push(text.slice(last, b.start));
      out.push(this._render_block_text(b, page_rel, text));
      last = b.end + 3;
    }
    out.push(text.slice(last));
    const res = out.join('');
    const n = front_matter_len(res);
    return n ? res.slice(n).replace(/^[\r\n]+/, '') : res;
  }
  virtual_page(folder) {
    const sig = this._signature(folder, { '深度': 1, '隐藏': false, '讲次': true });
    const key = `${folder}\u0000${sig}`;
    let hit = this.virtual_cache.get(key);
    if (hit === undefined) {
      const R = this.rules;
      const spec = normalize({}, []);
      spec['讲次'] = true;
      const title = R.dir_page(folder);
      const name = title ? R.title_of(path.join(this._abs(folder), title)) : R.display_name(C.basename(folder));
      hit = `# ${name}\n\n> 此目录暂无目录页，以下内容根据文件夹结构自动生成。新建 \`README.md\` 或与文件夹同名的页面即可替换本页。\n\n## 本目录内容\n\n${this.render_list(folder, spec, null)}\n`;
      if (this.virtual_cache.size > 1000) this.virtual_cache.clear();
      this.virtual_cache.set(key, hit);
    }
    return hit;
  }
  virtual_page_for(url_rel) {
    let rel = String(url_rel || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    let folder;
    if (rel.endsWith('/README.md')) folder = rel.slice(0, -'/README.md'.length);
    else if (rel.endsWith('.md')) folder = rel.slice(0, -3);
    else return null;
    folder = C.normpath(folder);
    if (folder === '.' || folder === '' || folder.startsWith('..') || folder.includes('\\') || folder.includes('\x00')) return null;
    const p = this._abs(folder);
    if (!isDir(p) || this.rules.dir_page(folder)) return null;
    if (!this._inside(p)) return null;
    return this.virtual_page(folder);
  }
}

module.exports = { createRules, DirIndex, GitTimes, findBlocks, parseParams, normalize, clean_desc, front_matter_len, esc_text, esc_url, universalNewlines, COLLECTION, PAGE_EXTS, KEY_ALIASES };
