/* VCSOP schema 2. UMD: classic-script and node:test share this implementation.
 * D1 may wrap it as an ES module; C1 does not mix module loading systems.
 * No DOM, storage or network dependencies.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VCSOPParser = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SCHEMA = 2;
  var META_KEYS = ['type', 'priority', 'status', 'module', 'estDays', 'mainline', 'created'];
  var TYPES = { R: true, F: true, P: true };
  var STATUSES = { N: true, O: true, D: true, U: true, C: true };
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var array = function (v) { return Array.isArray(v); };
  var object = function (v) { return v !== null && typeof v === 'object' && !array(v); };
  function error(message) { var e = new Error(message); e.name = 'VCSOPFormatError'; return e; }
  function text(value) { return String(value == null ? '' : value).replace(/^\uFEFF/, '').normalize('NFC').replace(/\r\n?/g, '\n'); }
  function trimBody(value) { return text(value).replace(/^\n+/, '').replace(/\n+$/, ''); }
  function today() { return new Date().toISOString().slice(0, 10); }
  function defaultId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }
  function optionsFor(options) { return options || {}; }
  function idFactory(options) { return typeof options.generateId === 'function' ? options.generateId : defaultId; }

  function journalRef(value) {
    var p = text(value).trim().replace(/\\/g, '/').replace(/^(\.\/)+/, '');
    if (!p || p.length > 4096 || /^[a-zA-Z]:\//.test(p) || p.charAt(0) === '/' || /^[a-z][a-z0-9+.-]*:/i.test(p)) return null;
    var parts = p.split('/');
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i] || parts[i] === '.' || parts[i] === '..' || /[\u0000-\u001f]/.test(parts[i])) return null;
    }
    return p;
  }
  function journalList(value, warnings, strict) {
    if (value == null || value === '') return [];
    if (!array(value)) { if (strict) throw error('journal 必须是相对路径数组'); warnings.push('journal 已忽略非数组内容'); return []; }
    var result = [], seen = Object.create(null);
    for (var i = 0; i < value.length; i++) {
      if (typeof value[i] !== 'string') { if (strict) throw error('journal 第 ' + (i + 1) + ' 项不是字符串'); warnings.push('已忽略非字符串 journal'); continue; }
      var p = journalRef(value[i]);
      if (!p) { if (strict) throw error('journal 不是合法相对路径：' + value[i]); warnings.push('已忽略非法 journal 引用'); continue; }
      if (!seen[p]) { seen[p] = true; result.push(p); }
    }
    return result;
  }
  function normalizeMeta(input, node, warnings, strict) {
    var meta = input == null ? {} : input;
    if (typeof meta === 'string') {
      try {
        var view = JSON.parse(meta);
        meta = view && view.meta;
      } catch (e) { if (strict) throw error('meta JSON 无效'); }
    }
    if (!object(meta)) { if (strict) throw error('meta 必须是对象'); warnings.push('meta 非对象，已使用默认值'); meta = {}; }
    function pick(name) {
      // 运行时字段是唯一真源；meta JSON 只是派生视图，旧视图不能覆盖新修改（C1 修复）
      var v = (node && has(node, name)) ? node[name] : (has(meta, name) ? meta[name] : undefined);
      if (strict && v != null && v !== '' && typeof v !== 'string') throw error('meta.' + name + ' 必须是字符串');
      return v;
    }
    var out = {};
    var type = pick('type');
    type = type == null || type === '' ? 'R' : text(type).trim().toUpperCase();
    if (!TYPES[type]) { if (strict) throw error('meta.type 必须是 R/F/P'); warnings.push('未知 Type 已归为 R'); type = 'R'; }
    out.type = type;
    var status = pick('status');
    status = status == null || status === '' ? 'N' : text(status).trim().toUpperCase();
    if (!STATUSES[status]) { if (strict) throw error('meta.status 必须是 N/O/D/U/C'); warnings.push('未知 Status 已归为 N'); status = 'N'; }
    out.status = status;
    out.priority = text(pick('priority') || '2️⃣').trim() || '2️⃣';
    out.module = text(pick('module') || '').trim();
    out.estDays = text(pick('estDays') || '0').trim() || '0';
    out.mainline = text(pick('mainline') || '🟢').trim() || '🟢';
    out.created = text(pick('created') || today()).trim() || today();
    if (!Array.isArray(node && node.warnings)) { /* warnings belong to the returned node, not the input */ }
    return out;
  }
  // Derived file view of an already-normalized node. It never calls
  // normalizeNodeV2, so setting meta/nodeInfo here cannot recurse.
  // 2026-12-24 节点挂载：links 与 journal 同层，只存链接不存内容。
  // map=todos/*.md 导图；file=参考文件（workdir 相对 / absolute 本机绝对）；url=http(s) 超链接。
  var LINK_TYPES = { map: true, file: true, url: true };
  var LINK_LIMIT = 50;
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function linkTitle(v) { return typeof v === 'string' ? text(v).trim().slice(0, 200) : ''; }
  function linkAbsPath(value) {
    var p = text(value).trim().replace(/\\/g, '/');
    if (!p || p.length > 4096 || /[\u0000-\u001f]/.test(p)) return null;
    if (!/^[a-zA-Z]:\//.test(p) && p.charAt(0) !== '/') return null;
    var parts = p.split('/');
    for (var i = 0; i < parts.length; i++) { if (parts[i] === '..') return null; }
    return p;
  }
  function linkUrl(value) {
    var u = text(value).trim();
    if (!u || u.length > 2048 || /[\s\u0000-\u001f]/.test(u)) return null;
    if (!/^https?:\/\//i.test(u)) return null;
    return u;
  }
  function linkKey(l) {
    if (!l || typeof l !== 'object') return '';
    if (l.type === 'url') return 'url:' + String(l.url || '').toLowerCase();
    return l.type + ':' + (l.base || 'workdir') + ':' + String(l.path || '').toLowerCase();
  }
  function normalizeLink(item, warnings, strict, generateId) {
    if (!object(item)) { if (strict) throw error('links 每一项必须是对象'); warnings.push('已忽略非对象 links 条目'); return null; }
    var type = text(item.type).trim().toLowerCase();
    if (!LINK_TYPES[type]) { if (strict) throw error('links.type 必须是 map/file/url'); warnings.push('已忽略未知 links 类型'); return null; }
    var out = { id: '' };
    var id = text(item.id || '').trim().toLowerCase();
    out.id = UUID_RE.test(id) ? id : String(generateId ? generateId() : defaultId()).toLowerCase();
    out.type = type;
    if (type === 'url') {
      var u = linkUrl(item.url);
      if (!u) { if (strict) throw error('超链接必须以 http:// 或 https:// 开头'); warnings.push('已忽略非法超链接'); return null; }
      out.url = u;
    } else {
      var base = type === 'map' ? 'workdir' : text(item.base || 'workdir').trim().toLowerCase();
      if (base !== 'workdir' && base !== 'absolute') { if (strict) throw error('links.base 必须是 workdir 或 absolute'); warnings.push('已忽略非法 links.base'); return null; }
      var p = base === 'absolute' ? linkAbsPath(item.path) : journalRef(item.path);
      if (!p) { if (strict) throw error('links.path 非法：' + String(item.path || '')); warnings.push('已忽略非法 links.path'); return null; }
      if (type === 'map' && (base !== 'workdir' || p.indexOf('todos/') !== 0 || !/\.md$/i.test(p))) { if (strict) throw error('挂载导图必须是 todos/ 下的 .md：' + p); warnings.push('已忽略非法导图挂载'); return null; }
      out.base = base; out.path = p;
    }
    var title = linkTitle(item.title);
    if (title) out.title = title;
    return out;
  }
  function linkList(value, warnings, strict, generateId) {
    if (value == null || value === '') return [];
    if (!array(value)) { if (strict) throw error('links 必须是数组'); warnings.push('links 已忽略非数组内容'); return []; }
    if (strict && value.length > LINK_LIMIT) throw error('links 不能超过 ' + LINK_LIMIT + ' 条');
    var result = [], seen = Object.create(null);
    for (var i = 0; i < value.length; i++) {
      var l = normalizeLink(value[i], warnings, strict, generateId);
      if (!l) continue;
      var k = linkKey(l);
      if (seen[k]) { warnings.push('links 重复条目已合并：' + (l.path || l.url)); continue; }
      if (result.length >= LINK_LIMIT) { if (strict) throw error('links 不能超过 ' + LINK_LIMIT + ' 条'); warnings.push('links 超过 ' + LINK_LIMIT + ' 条，多余条目已忽略'); break; }
      seen[k] = true; result.push(l);
    }
    return result;
  }
  function metaFromNode(node) {
    var meta = {};
    META_KEYS.forEach(function (k) { if (has(node, k)) meta[k] = node[k]; });
    return meta;
  }
  function fileView(node) {
    var journal = has(node, 'journal') ? node.journal : node.aiTaskJournal;
    var view = { schema: SCHEMA, id: node.id || node.uuid, title: node.title, meta: metaFromNode(node),
      journal: array(journal) ? journal.slice() : [] };
    // 2026-12-24 挂载：links 在 journal 与 body 之间；为空时不输出，已有文件序列化结果保持不变。
    if (array(node.links) && node.links.length) view.links = fileLinks(node.links);
    view.body = has(node, 'body') ? node.body : (has(node, 'request') ? node.request : '');
    return view;
  }
  function fileLinks(list) {
    return list.map(function (l) {
      var o = { id: l.id, type: l.type };
      if (l.type === 'url') o.url = l.url; else { o.base = l.base || 'workdir'; o.path = l.path; }
      if (l.title) o.title = l.title;
      return o;
    });
  }
  function viewString(node) { return JSON.stringify(fileView(node), null, 2) + '\n'; }
  function normalizeNodeV2(input, options) {
    var opts = optionsFor(options), warnings = [];
    if (!object(input)) throw error('节点必须是对象');
    if (input.schema != null && input.schema !== SCHEMA) throw error('不支持的 vcsop schema：' + input.schema);
    var node = {};
    var generate = idFactory(opts), id = text(input.id || input.uuid || '').trim().toLowerCase();
    if (!id) { id = generate(); warnings.push('缺少节点 uuid，已生成'); }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw error('节点 id 必须是 UUID：' + id);
    id = id.toLowerCase();
    node.id = node.uuid = id;
    if (input.uuid && input.id && input.uuid !== input.id) warnings.push('id 与 uuid 不一致，以 id 为准');
    if (input.title != null && typeof input.title !== 'string') throw error('title 必须是字符串');
    node.title = text(input.title || '').trim();
    node.meta = normalizeMeta(input.meta, input, warnings, !!opts.strictMeta);
    node.type = node.meta.type; node.status = node.meta.status; node.priority = node.meta.priority;
    node.module = node.meta.module; node.estDays = node.meta.estDays; node.mainline = node.meta.mainline;
    node.created = node.meta.created;
    if (input.body != null && typeof input.body !== 'string') throw error('body 必须是字符串');
    if (input.request != null && typeof input.request !== 'string') throw error('正文必须是字符串');
    node.body = trimBody(has(input, 'body') ? input.body : input.request || input.description || '');
    node.request = node.body;
    node.journal = journalList(input.journal, warnings, !!opts.strictMeta);
    node.aiTaskJournal = node.journal.join('\n');
    node.links = linkList(input.links, warnings, !!opts.strictMeta, idFactory(opts));
    node.children = [];
    node.warnings = warnings;
    node.meta = viewString(node);
    node.nodeInfo = node.meta;
    node.schema = SCHEMA;
    node._parseWarnings = warnings.slice();
    if (array(input.warnings)) node._parseWarnings = node._parseWarnings.concat(input.warnings);
    if (input.raw != null) node.raw = String(input.raw);
    if (array(input.parseError)) node.parseError = input.parseError.slice();
    else if (input.parseError) node.parseError = [String(input.parseError)];
    // Runtime-only fields survive round-trip inside the application, never in the file.
    ['seq', 'collapsed', 'description', '_manualPos', '_x', '_y', '_customWidth', '_truncText', '_linkState'].forEach(function (k) { if (has(input, k)) node[k] = input[k]; });
    if (opts.cloneChildren !== false && array(input.children)) {
      for (var i = 0; i < input.children.length; i++) node.children.push(normalizeNodeV2(input.children[i], opts).node);
    }
    return { node: node, warnings: warnings };
  }
  function validateNodeV2(root, options) {
    var opts = options || {};
    var errors = [], warnings = [], ids = Object.create(null);
    function visit(node, depth, location) {
      var where = location || '节点';
      if (!object(node)) { errors.push(where + ' 不是对象'); return; }
      // Root is # (level 1); only levels 2-6 are available for children.
      if (depth > 5) errors.push(where + ' 超过 6 级标题深度，不能无损保存');
      if (!node.id && !node.uuid) {
        if (opts.allowMissingId) warnings.push(where + ' 缺少 uuid，保存时生成');
        else errors.push(where + ' 缺少 uuid');
      }
      if (!node.uuid && node.id) warnings.push(where + ' 缺少 uuid，将以 id 修复');
      var id = node.id || node.uuid;
      if (id) {
        id = String(id).toLowerCase();
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) errors.push(where + ' 的 uuid 非法');
        if (ids[id]) errors.push(where + ' 与另一节点 uuid 重复');
        ids[id] = true;
      }
      if (node.id && node.uuid && node.id !== node.uuid) errors.push(where + ' 的 id/uuid 不一致');
      if (typeof node.title !== 'string') errors.push(where + ' 的 title 不是字符串');
      else if (/\r|\n/.test(node.title)) errors.push(where + ' 的 title 不能包含换行');
      else if (!node.title.trim()) errors.push(where + ' 的 title 不能为空');
      else if (/[ \t]#+[ \t]*$/.test(node.title)) errors.push(where + ' 的 title 结尾 # 会与 Markdown 封闭标题冲突，请去掉结尾 #');
      if (node.schema != null && node.schema !== SCHEMA) errors.push(where + ' schema 非 2');
      if (array(node.parseError) && node.parseError.length) errors.push(where + ' 有解析错误，请修复元数据后再保存：' + node.parseError.join('；'));
      if (has(node, 'body') && typeof node.body !== 'string') errors.push(where + ' 的 body 不是字符串');
      if (has(node, 'request') && typeof node.request !== 'string') errors.push(where + ' 的正文不是字符串');
      try {
        var j = has(node, 'journal') && node.journal != null ? node.journal : node.aiTaskJournal;
        if (j != null && j !== '') journalList(j, warnings, true);
        if (has(node, 'links') && array(node.links) && node.links.length) linkList(node.links, warnings, true);
        var effective = {};
        var runtimeMeta = META_KEYS.some(function (k) { return has(node, k); });
        if (runtimeMeta) META_KEYS.forEach(function (k) { if (has(node, k)) effective[k] = node[k]; });
        else {
          var m = node.meta;
          if (typeof m === 'string') {
            var view;
            try { view = JSON.parse(m); } catch (e) { throw error('元数据 JSON 无效'); }
            if (!object(view)) throw error('元数据 JSON 必须是对象');
            effective = view.meta;
          } else effective = m;
        }
        normalizeMeta(effective, node, warnings, true);
      } catch (e) { errors.push(where + '：' + e.message); }
      var body = has(node, 'body') ? node.body : node.request;
        if (typeof body === 'string' && scanMetadataBlocks(body).length) errors.push(where + ' 的正文含未围栏的 vcsop 块，该围栏名称已保留');
      if (node.children != null && !array(node.children)) errors.push(where + ' 的 children 不是数组');
      else (node.children || []).forEach(function (child, i) { visit(child, depth + 1, where + ' > 子节点 ' + (i + 1)); });
    }
    visit(root, 0, '根节点');
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }
  function fileNode(node) {
    var source = { schema: SCHEMA, id: node.id || node.uuid, title: node.title,
      body: has(node, 'body') ? node.body : (has(node, 'request') ? node.request : ''),
      journal: has(node, 'journal') ? node.journal : (has(node, 'aiTaskJournal') ? node.aiTaskJournal : []),
      links: array(node.links) ? node.links.slice() : [] };
    var hasRuntimeMeta = META_KEYS.some(function (k) { return has(node, k); });
    if (hasRuntimeMeta) {
      source.meta = metaFromNode(node);
    } else { source.meta = node.meta; }
    var n = normalizeNodeV2(source, { cloneChildren: false }).node;
    return fileView(n);
  }
  function jsonNode(node) { return JSON.stringify(fileNode(node), null, 2); }
  function serializeNodeV2(node) { return jsonNode(node) + '\n'; }
  function serializeDocument(root, options) {
    var checked = validateNodeV2(root, { allowMissingId: true });
    if (!checked.ok) throw error(checked.errors.join('\n'));
    var normalized = normalizeNodeV2(root, options).node;
    var post = validateNodeV2(normalized);
    if (!post.ok) throw error(post.errors.join('\n'));
    var lines = [];
    function write(node, depth) {
      lines.push(new Array(depth + 2).join('#') + ' ' + node.title);
      lines.push('```vcsop');
      lines.push(jsonNode(node));
      lines.push('```');
      if (node.body) { lines.push(''); lines.push(node.body); }
      node.children.forEach(function (child) { lines.push(''); write(child, depth + 1); });
    }
    write(normalized, 0);
    return lines.join('\n') + '\n';
  }
  function fenceOpen(line) {
    var m = line.match(/^ {0,3}(`{3,}|~{3,})([^\n]*)$/);
    if (!m || (m[1].charAt(0) === '`' && m[2].indexOf('`') !== -1)) return null;
    return { marker: m[1], char: m[1].charAt(0), length: m[1].length, info: m[2].trim() };
  }
  function isClose(line, fence) {
    var m = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
    return !!m && m[1].charAt(0) === fence.char && m[1].length >= fence.length;
  }
  function headings(lines) {
    var result = [], fence = null;
    for (var i = 0; i < lines.length; i++) {
      if (fence) { if (isClose(lines[i], fence)) fence = null; continue; }
      var f = fenceOpen(lines[i]);
      if (f) { fence = f; continue; }
      var m = lines[i].match(/^(#{1,6})[ \t]+(.+)$/);
      if (m) result.push({ line: i, level: m[1].length, title: m[2].replace(/[ \t]+#+[ \t]*$/, '') });
    }
    return result;
  }
  // v2（2026-12-18 调整）：只有“ATX 标题行 + 其后（跳过空行）紧跟 ```vcsop 元数据块”才是节点标题；
  // 正文里的其它 ATX 标题不再被当成子节点，可自由使用，不再要求放进代码围栏。
  function nodeHeadings(lines) {
    var hs = headings(lines);
    if (hs.length <= 1) return hs;
    var result = [hs[0]];
    for (var i = 1; i < hs.length; i++) {
      var end = i + 1 < hs.length ? hs[i + 1].line : lines.length;
      if (!metadata(lines, hs[i].line + 1, end).error) result.push(hs[i]);
    }
    return result;
  }
  function metadata(lines, start, end) {
    var i = start, fence = null;
    while (i < end && !lines[i].trim()) i++;
    if (i >= end) return { error: '缺少 ```vcsop 元数据块', start: i };
    fence = fenceOpen(lines[i]);
    if (!fence || fence.info !== 'vcsop') return { error: '首个非空内容必须是 ```vcsop 元数据块', start: i };
    var json = [], after = i + 1, closed = false;
    for (; after < end; after++) {
      if (isClose(lines[after], fence)) { closed = true; break; }
      var nested = fenceOpen(lines[after]);
      if (nested && nested.info === 'vcsop') return { error: 'vcsop 元数据围栏未闭合（块内出现新的 vcsop 起始行）', start: i, end: end };
      json.push(lines[after]);
    }
    if (!closed) return { error: 'vcsop 元数据围栏未闭合', start: i, end: end };
    return { json: json.join('\n'), bodyStart: after + 1 };
  }
  // Pure scanner shared with the migration tool. It does not infer tree edges
  // or modify text; any vcsop fence inside another code fence is ignored.
  function scanMetadataBlocks(input) {
    var lines = text(input).split('\n'), blocks = [], fence = null;
    for (var i = 0; i < lines.length; i++) {
      if (fence) { if (isClose(lines[i], fence)) fence = null; continue; }
      var open = fenceOpen(lines[i]);
      if (!open) continue;
      if (open.info !== 'vcsop') { fence = open; continue; }
      var json = [], j = i + 1, nestedFence = false;
      while (j < lines.length && !isClose(lines[j], open)) {
        var inner = fenceOpen(lines[j]);
        if (inner && inner.info === 'vcsop') { nestedFence = true; break; }
        json.push(lines[j]); j++;
      }
      if (nestedFence) { blocks.push({ start: i, end: j, error: 'vcsop 围栏未闭合（块内出现新的 vcsop 起始行）' }); break; }
      if (j >= lines.length) { blocks.push({ start: i, end: lines.length, error: 'vcsop 围栏未闭合' }); break; }
      blocks.push({ start: i, end: j + 1, jsonStart: i + 1, jsonEnd: j,
        json: json.join('\n'), char: open.char, length: open.length });
      i = j;
    }
    return blocks;
  }
  function parseDocument(input, options) {
    var source = String(input == null ? '' : input).replace(/^\uFEFF/, '');
    var opts = optionsFor(options), lines = text(input).split('\n'), warnings = [];
    if (!lines.join('').trim()) throw error('Markdown 为空，无法解析 v2');
    var hs = nodeHeadings(lines), root = null, first = 0, baseLevel = 0, rootTitle = '', metaStart = 0, rootEnd = lines.length;
    if (hs.length && hs[0].line === 0) {
      rootTitle = hs[0].title; metaStart = 1; first = 1; baseLevel = hs[0].level; rootEnd = hs.length > 1 ? hs[1].line : lines.length;
    } else {
      root = invalidRoot(lines, '首行必须是根节点标题（# 标题）', source);
      return { root: root, warnings: root._parseWarnings };
    }
    var block = metadata(lines, metaStart, rootEnd);
    if (block.error) {
      root = invalidRoot(lines, '第 ' + (metaStart + 1) + ' 行：' + block.error, source);
      return { root: root, warnings: root._parseWarnings };
    }
    root = nodeFromBlock(lines, 0, rootEnd, rootTitle, block, opts, warnings);
    if (array(root.parseError) && root.parseError.length) {
      root._parseWarnings = warnings.slice();
      return { root: root, warnings: warnings };
    }
    var stack = [{ node: root, depth: 0 }], seen = Object.create(null);
    seen[root.id.toLowerCase()] = true;
    var baseGenerate = idFactory(opts);
    function generateUnique() {
      for (var attempt = 0; attempt < 100; attempt++) {
        var id = baseGenerate();
        if (id && !seen[String(id).toLowerCase()]) return id;
      }
      throw error('无法生成唯一 uuid，请检查 generateId 生成器');
    }
    for (var h = first; h < hs.length; h++) {
      var item = hs[h], end = h + 1 < hs.length ? hs[h + 1].line : lines.length;
      var mb = metadata(lines, item.line + 1, end);
      var node = mb.error ? invalidNode(lines, item, mb.error) : nodeFromBlock(lines, item.line, end, item.title, mb, opts, warnings);
      var depth = Math.min(Math.max(1, item.level - baseLevel), stack[stack.length - 1].depth + 1);
      if (item.level - baseLevel > depth) warnings.push('第 ' + (item.line + 1) + ' 行：标题级别跳变，已接到最近可容纳的父节点');
      while (stack.length > 1 && stack[stack.length - 1].depth >= depth) stack.pop();
      var id = String(node.id).toLowerCase();
      if (seen[id]) {
        id = generateUnique().toLowerCase();
        node.id = node.uuid = id;
        var note = '第 ' + (item.line + 1) + ' 行：重复 uuid，已重新生成';
        warnings.push(note); node._parseWarnings.push(note);
        node.meta = node.nodeInfo = viewString(node);
      }
      seen[id] = true;
      node._parseWarnings = node._parseWarnings.concat(warnings.filter(function (s) { return s.indexOf('第 ' + (item.line + 1) + ' 行') === 0; }));
      stack[stack.length - 1].node.children.push(node);
      stack.push({ node: node, depth: depth });
    }
    // Keep the complete original source when any node is invalid. Normalized
    // body/JSON cannot be trusted to reconstruct the original on save.
    var hasInvalidNode = false;
    (function preserve(n) {
      if (array(n.parseError) && n.parseError.length) { n.raw = source; hasInvalidNode = true; }
      (n.children || []).forEach(preserve);
    })(root);
    if (hasInvalidNode) root.raw = source;
    // 根节点的 _parseWarnings 需要包含文档级警告（如标题级别跳变），与返回的 warnings 一致
    root._parseWarnings = warnings.slice();
    return { root: root, warnings: warnings };
  }
  function invalidRoot(lines, message, source) {
    var n = normalizeNodeV2({ id: defaultId(), title: '格式错误', body: '', journal: [], parseError: [message], raw: text(source), warnings: [message] }).node;
    return n;
  }
  function invalidNode(lines, item, message) {
    var raw = lines.slice(item.line, item.line + (item.end || 0)).join('\n');
    return normalizeNodeV2({ id: defaultId(), title: item.title, body: '', journal: [], raw: raw || lines.slice(item.line).join('\n'), parseError: ['第 ' + (item.line + 1) + ' 行：' + message], warnings: [message] }).node;
  }
  function nodeFromBlock(lines, start, end, title, block, opts, warnings) {
    var parsed;
    try { parsed = JSON.parse(block.json); }
    catch (e) { parsed = null; warnings.push('第 ' + (start + 1) + ' 行：vcsop JSON 无效：' + e.message); return invalidNode(lines, { line: start, end: end - start, title: title }, 'vcsop JSON 无效：' + e.message); }
    if (!object(parsed)) { warnings.push('第 ' + (start + 1) + ' 行：vcsop 必须是对象'); return invalidNode(lines, { line: start, end: end - start, title: title }, 'vcsop 必须是对象'); }
    if (parsed.schema !== SCHEMA) { warnings.push('第 ' + (start + 1) + ' 行：schema 非 2'); return invalidNode(lines, { line: start, end: end - start, title: title }, 'schema 非 2，需要 v2 元数据'); }
    try {
      var result = normalizeNodeV2({ id: parsed.id, uuid: parsed.id, title: has(parsed, 'title') ? parsed.title : title, meta: parsed.meta, body: lines.slice(block.bodyStart, end).join('\n'), journal: parsed.journal, links: parsed.links, schema: SCHEMA }, { generateId: idFactory(opts), strictMeta: true });
      if (typeof result.node.title !== 'string' || !result.node.title) throw error('title 不能为空');
      if (result.node.title !== title) result.warnings.push('第 ' + (start + 1) + ' 行：标题以 JSON 为准');
      if (!has(parsed, 'title')) result.warnings.push('第 ' + (start + 1) + ' 行：缺少 title，已使用标题行');
      if (parsed.body != null && typeof parsed.body !== 'string') throw error('body 必须是字符串');
      if (parsed.body != null && trimBody(parsed.body) !== result.node.body) result.warnings.push('第 ' + (start + 1) + ' 行：body JSON 与文件正文不一致，以文件正文为准');
      result.node._parseWarnings = result.warnings.slice();
      warnings.push.apply(warnings, result.warnings);
      return result.node;
    } catch (e) {
      warnings.push('第 ' + (start + 1) + ' 行：' + e.message);
      return invalidNode(lines, { line: start, end: end - start, title: title }, e.message);
    }
  }
  function addJournal(node, ref) {
    if (!object(node)) throw error('缺少 journal 节点');
    var list = journalList(node.journal, []);
    var p = journalRef(ref);
    if (!p) throw error('journal 引用必须是相对工作目录的路径：' + ref);
    if (list.indexOf(p) === -1) list.push(p);
    node.journal = list; node.aiTaskJournal = list.join('\n');
    node.meta = viewString(node);
    node.nodeInfo = node.meta;
    return node;
  }
  // Replace only the JSON lines of a matching v2 metadata block. Never reformat body.
  function appendJournal(input, refs, options) {
    var opts = optionsFor(options), source = text(input), lines = source.split('\n'), fence = null;
    var wanted = (array(refs) ? refs : [refs]).map(function (r) { var p = journalRef(r); if (!p) throw error('journal 引用非法：' + r); return p; });
    for (var i = 0; i < lines.length; i++) {
      if (fence) { if (isClose(lines[i], fence)) fence = null; continue; }
      var f = fenceOpen(lines[i]);
      if (!f) continue;
      if (f.info !== 'vcsop') { fence = f; continue; }
      var json = [], j = i + 1;
      for (; j < lines.length; j++) { if (isClose(lines[j], f)) break; json.push(lines[j]); }
      if (j >= lines.length) throw error('vcsop 围栏未闭合，拒绝修改');
      var data;
      try { data = JSON.parse(json.join('\n')); } catch (e) { throw error('vcsop JSON 无效，拒绝修改：' + e.message); }
      if (!object(data) || data.schema !== SCHEMA) throw error('不是 v2 元数据，拒绝修改');
      try {
        if (!data.id || typeof data.title !== 'string') throw error('缺少 v2 id/title');
        normalizeNodeV2(data, { strictMeta: true, cloneChildren: false });
      } catch (e) { throw error('v2 元数据无效，拒绝修改：' + e.message); }
      if (opts.id && data.id !== opts.id) { i = j; continue; }
      data.journal = journalList(data.journal, [], true);
      wanted.forEach(function (r) { if (data.journal.indexOf(r) === -1) data.journal.push(r); });
      var block = JSON.stringify(data, null, 2).split('\n');
      lines.splice.apply(lines, [i + 1, json.length].concat(block));
      return lines.join('\n');
    }
    throw error('未找到 v2 元数据块，拒绝追加 journal');
  }
  function setNodeLinks(node, list) {
    if (!object(node)) throw error('缺少节点');
    node.links = linkList(list, [], true);
    node.meta = viewString(node);
    node.nodeInfo = node.meta;
    return node;
  }
  return { SCHEMA: SCHEMA, META_KEYS: META_KEYS, LINK_LIMIT: LINK_LIMIT, normalizeText: text, normalizeJournalRef: journalRef,
    linkList: linkList, linkKey: linkKey, setNodeLinks: setNodeLinks,
    parseDocument: parseDocument, serializeDocument: serializeDocument, serializeNodeV2: serializeNodeV2,
    normalizeNodeV2: normalizeNodeV2, validateNodeV2: validateNodeV2, addJournal: addJournal,
    appendJournal: appendJournal, scanMetadataBlocks: scanMetadataBlocks };
});
