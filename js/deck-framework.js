/* VCSOP Deck 内容框架纯逻辑（经典 UMD；浏览器 + Node 共用，无 DOM/外部依赖）。
 * 阶段 A 只整理结构/事实/元数据/显式 Library 模板/知识清单；不读取框架视觉字段。
 * 结构顺序始终来自 children 数组；不按 UUID、Priority、Status 重排。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VCSOPDeck = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var SCHEMA = 'vcsop-content-framework/1';
  var META_KEYS = ['type', 'priority', 'status', 'module', 'estDays', 'mainline', 'created'];
  var RULE_WARN = 256 * 1024, RULE_MAX = 1024 * 1024;
  // 2026-12-24：阶段 B/C 专属字段（阶段 A 内容框架包任何层级不得出现）。
  // B 场景配置与叙事密度：受众/意图/期望结果/场景/时长/语言/语气/主旨/叙事/阅读模式/页数；
  // B 页级结构：页类型/一句话主旨/要点/备注/视觉意图/页间关系；C 视觉：主题/配色/字体/字号/版式/呈现锁定；
  // C 输出目标：输出格式/画幅/页码/动画/导出选项；框架层：框架/变体/框架规则/质量检查。
  var PHASE_BC_FIELDS = [
    'frameworks', 'frameworkRules', 'variant', 'qualityChecks',
    'brief', 'audience', 'intent', 'outcome', 'scenario', 'durationMin', 'language', 'tone', 'coreMessage',
    'narrative', 'readingMode', 'slideBudget', 'slideCount', 'slides', 'sections', 'locked',
    'slideRole', 'keyMessage', 'bullets', 'speakerNotes', 'visualIntent', 'rel',
    'layout', 'theme', 'visualTheme', 'colorRoles', 'style', 'palette', 'fontFamily', 'fontSize', 'designSpec', 'deckSpec', 'specLock',
    'outputTarget', 'outputFormat', 'exportFormat', 'aspectRatio', 'pageNumbers', 'animation'
  ];
  var DECK_WARN = 1024 * 1024, DECK_MAX = 4 * 1024 * 1024;

  function normalizeDeckRole(value) {
    var v = String(value == null ? '' : value).trim();
    if (v === 'llmInstruction' || v === 'rule' || v === 'general' || v === 'fragment') return v;
    return 'general';
  }
  function deckRoleLabel(value) {
    var v = normalizeDeckRole(value);
    return v === 'llmInstruction' ? 'LLM 指令模板' : (v === 'rule' ? '规则模板' : (v === 'fragment' ? '片段模板' : '一般模板'));
  }
  // P2b：片段模板（Deck 片段）只被 Module 附录引用，不进入主指令/规则栈。
  var FRAGMENT_KINDS = [
    { value: 'moduleAppendix', label: '模块附录' },
    { value: 'moduleChapter', label: '模块专题章' }
  ];
  function normalizeFragmentKind(value) {
    var v = String(value == null ? '' : value).trim();
    return FRAGMENT_KINDS.some(function(k) { return k.value === v; }) ? v : 'moduleAppendix';
  }
  function fragmentKindLabel(value) {
    var v = normalizeFragmentKind(value);
    return FRAGMENT_KINDS.filter(function(k) { return k.value === v; })[0].label;
  }
  function versionText(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'object') return [v.major, v.minor, v.patch].map(function(x) { return x == null ? 0 : x; }).join('.');
    return String(v);
  }
  // 默认片段（Demo 1/2）。library/snippets/ 下同名文件与这里逐字一致（测试校验）；
  // 用户删除/停用 Library 片段时回退到内置默认，并给出 FRAGMENT_BUILTIN 提示。
  var DEFAULT_FRAGMENTS = [
    { id: 'snip-1', title: '模块附录（默认）', kind: 'moduleAppendix', version: { major: 1, minor: 0, patch: 0 },
      file: './library/snippets/module-appendix-default.md',
      content: [
        '## 模块：{{module.name}}{{#if module.title}}（{{module.title}}）{{/if}}', '',
        '- 关联节点：{{module.count}}（状态 N {{module.status.N}} / O {{module.status.O}} / D {{module.status.D}} / U {{module.status.U}}）',
        '- 主线节点：{{module.mainlineCount}}；超期：{{module.overdueCount}}', '',
        '{{#each module.nodes}}',
        '- {{path}}（{{type}} / {{status}} / {{priority}}）{{#if overdueText}} — {{overdueText}}{{/if}}',
        '{{/each}}', '',
        '- 结论：{{todo:本模块的结论、依据与下一步计划}}'
      ].join('\n') },
    { id: 'snip-2', title: '模块专题章（默认）', kind: 'moduleChapter', version: { major: 1, minor: 0, patch: 0 },
      file: './library/snippets/module-chapter-default.md',
      content: [
        '## 专题：{{module.name}}{{#if module.title}}（{{module.title}}）{{/if}}', '',
        '> 本专题依据导图中 Module=「{{module.name}}」的 {{module.count}} 个节点，位于原树章之后、附录之前。', '',
        '### 研究目标',
        '{{todo:本专题的研究目标}}', '',
        '### 已收集的事实与结论',
        '{{#each module.nodes}}',
        '- **{{title}}**（{{type}} / {{status}}）{{#if journalCount}}——已有 {{journalCount}} 条 HistoryLog 引用{{/if}}',
        '{{/each}}', '',
        '### 风险与下一步',
        '- 超期节点：{{module.overdueCount}} 个',
        '- {{todo:风险、证据缺口与下一步}}'
      ].join('\n') }
  ];
  // 变量契约（10.4）：module.* 来自计算层；节点字段只在 #each module.nodes 内可用。
  var FRAGMENT_VARIABLES = [
    { name: 'module.name', desc: 'Module 名称（meta.module）' },
    { name: 'module.title', desc: 'Deck 区设置的自定义标题（空则不输出）' },
    { name: 'module.mode', desc: 'appendix / chapter' },
    { name: 'module.count', desc: '纳入节点数（排除取消整子树）' },
    { name: 'module.status.N / O / D / U / C', desc: '状态计数（缺失为 0）' },
    { name: 'module.mainlineCount', desc: '主线节点数' },
    { name: 'module.overdueCount', desc: '超期节点数（只算可判定工期）' },
    { name: 'module.unknownEstDays', desc: '工期未知的节点数' },
    { name: 'module.nodes', desc: '#each 循环：节点列表' },
    { name: 'id / title / path / type / status / priority / mainline / estDays / overdueText / journalCount / role / level', desc: '#each 内节点字段' },
    { name: 'todo:说明', desc: '输出 {{待补：说明}}' }
  ];
  function fragmentVariableHelp() { return FRAGMENT_VARIABLES.map(function(v) { return v.name + ' — ' + v.desc; }); }
  function lookupPath(obj, path) {
    var parts = String(path).split('.'), cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null || typeof cur !== 'object' || !(parts[i] in cur)) return { found: false };
      cur = cur[parts[i]];
    }
    return { found: true, value: cur };
  }
  function knownVariable(path) {
    var p = String(path || '');
    if (!/^[A-Za-z_][\w.]*$/.test(p)) return false;
    if (p.split('.')[0] === 'module') return lookupPath({ module: { name: 1, title: 1, mode: 1, count: 1, status: { N: 1, O: 1, D: 1, U: 1, C: 1 }, mainlineCount: 1, overdueCount: 1, unknownEstDays: 1, nodes: 1 } }, p).found;
    if (p.indexOf('.') >= 0) return false;
    return ['id', 'title', 'path', 'type', 'status', 'priority', 'mainline', 'estDays', 'overdueText', 'journalCount', 'role', 'level'].indexOf(p) >= 0;
  }
  function stringifyValue(v) {
    if (v == null) return '';
    if (Array.isArray(v)) return v.join(' / ');
    if (typeof v === 'object') return JSON.stringify(v);
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    return String(v);
  }
  // Mustache 子集：{{var}}、{{#if x}}…{{else}}…{{/if}}、{{#each list}}…{{/each}}、{{!注释}}、{{todo:说明}}。
  // 不执行 JS、不包含其它文件；未知变量原样保留并记录。
  function parseFragment(src) {
    var root = { children: [] }, stack = [root];
    function cur() { var top = stack[stack.length - 1]; return top && top.elseChildren ? { children: top.elseChildren } : top; }
    var re = /\{\{([\s\S]*?)\}\}/g, last = 0, m;
    function text(t) { if (t) cur().children.push({ type: 'text', text: t }); }
    while ((m = re.exec(src))) {
      text(src.slice(last, m.index)); last = re.lastIndex;
      var raw = m[1], tag = raw.trim();
      if (!tag || tag[0] === '!') continue;
      if (tag.indexOf('#if ') === 0 || tag.indexOf('#each ') === 0) {
        if (stack.length > 20) throw new Error('片段嵌套超过 20 层');
        var node = { type: tag.indexOf('#if ') === 0 ? 'if' : 'each', path: tag.replace(/^#(if|each)\s+/, '').trim(), children: [], elseChildren: null };
        cur().children.push(node); stack.push(node); continue;
      }
      if (tag === 'else') {
        var open = stack[stack.length - 1];
        if (stack.length < 2 || open.elseChildren) throw new Error('{{else}} 没有对应的 {{#if}} 或重复');
        open.elseChildren = []; continue;
      }
      if (tag[0] === '/') {
        var want = tag.slice(1).trim(), top = stack[stack.length - 1];
        if (stack.length < 2 || top.type !== want) throw new Error('{{/' + want + '}} 与开标签不匹配');
        stack.pop(); continue;
      }
      if (tag.indexOf('todo:') === 0) { text('{{待补：' + tag.slice(5).trim() + '}}'); continue; }
      if (tag[0] === '#') { cur().children.push({ type: 'raw', raw: '{{' + raw + '}}' }); continue; }
      cur().children.push({ type: 'var', path: tag, raw: '{{' + raw + '}}' });
    }
    text(src.slice(last));
    if (stack.length !== 1) throw new Error('片段中有未闭合的 {{#' + cur().type + '}}');
    return root;
  }
  function renderFragment(template, ctx) {
    var src = String(template || ''), out = [], unknown = [], seen = {};
    function frameValue(path, frames) {
      var head = path.split('.')[0];
      if (head === 'module') return lookupPath(frames[0], path);
      for (var i = frames.length - 1; i >= 0; i--) {
        var r = lookupPath(frames[i], path);
        if (r.found) return r;
        if (i === 0) break;
      }
      return { found: false };
    }
    function renderList(list, frames) {
      (list || []).forEach(function(n) {
        if (n.type === 'text') { out.push(n.text); return; }
        if (n.type === 'raw') { out.push(n.raw); if (!seen[n.raw]) { seen[n.raw] = 1; unknown.push(n.raw); } return; }
        if (n.type === 'var') {
          if (!knownVariable(n.path)) { out.push(n.raw); if (!seen[n.raw]) { seen[n.raw] = 1; unknown.push(n.raw); } return; }
          var r = frameValue(n.path, frames);
          out.push(r.found ? stringifyValue(r.value) : '');
          return;
        }
        var v = frameValue(n.path, frames);
        if (n.type === 'if') {
          var ok = v.found && !!v.value && !(Array.isArray(v.value) && !v.value.length);
          renderList(ok ? n.children : n.elseChildren, frames); return;
        }
        if (n.type === 'each') {
          var list2 = v.found && Array.isArray(v.value) ? v.value : [];
          list2.forEach(function(item) { renderList(n.children, frames.concat([item])); });
        }
      });
    }
    var ast;
    try { ast = parseFragment(src); }
    catch (e) { return { text: '', unknown: [], error: e.message }; }
    renderList(ast.children, [ctx || {}]);
    return { text: out.join(''), unknown: unknown, error: '' };
  }
  function utf8Bytes(text) {
    text = String(text || '');
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
    if (typeof Buffer !== 'undefined') return Buffer.byteLength(text, 'utf8');
    var n = 0;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      n += c < 0x80 ? 1 : (c < 0x800 ? 2 : (c >= 0xd800 && c <= 0xdbff ? 4 : 3));
      if (c >= 0xd800 && c <= 0xdbff) i++;
    }
    return n;
  }
  function fnv1a(text) {
    var h = 0x811c9dc5;
    text = String(text || '');
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return 'fnv1a-' + ('00000000' + h.toString(16)).slice(-8);
  }
  function stableStringify(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
    return '{' + Object.keys(value).sort().map(function(k) {
      return JSON.stringify(k) + ':' + stableStringify(value[k]);
    }).join(',') + '}';
  }
  function parseView(node) {
    var v = node && node.meta;
    if (typeof v === 'string') {
      try { v = JSON.parse(v); } catch (e) { v = null; }
    }
    return v && typeof v === 'object' ? v : {};
  }
  // 2026-12-24 挂载资料（D5=C）：被挂导图/参考文件/超链接全部进入 Deck 结构快照。
  // 被挂导图正文由主页面生成前预载到 node._linkDocs[key]（运行时字段，不写文件）。
  var LINK_DEPTH_MAX = 20, LINK_NODES_MAX = 5000;
  function linkKeyOf(l) {
    if (!l || typeof l !== 'object') return '';
    if (l.type === 'url') return 'url:' + String(l.url || '').toLowerCase();
    return l.type + ':' + (l.base || 'workdir') + ':' + String(l.path || '').toLowerCase();
  }
  function snapshotNodeLinks(node, diagnostics, stack, depth, excluded) {
    var links = Array.isArray(node && node.links) ? node.links : [];
    if (!links.length) return [];
    var docs = node._linkDocs && typeof node._linkDocs === 'object' ? node._linkDocs : {};
    var states = node._linkState && typeof node._linkState === 'object' ? node._linkState : {};
    var nid = String(node.id || '');
    return links.map(function(l) {
      if (!l || typeof l !== 'object') return null;
      if (l.type === 'url') return { kind: 'url', url: String(l.url || ''), title: String(l.title || '') };
      if (l.type === 'file') return { kind: 'file', base: l.base || 'workdir', path: String(l.path || ''), title: String(l.title || ''), state: excluded ? 'excluded' : (states[linkKeyOf(l)] && states[linkKeyOf(l)].state) || 'unchecked' };
      var out = { kind: 'mindmap', path: String(l.path || ''), title: String(l.title || ''), state: 'ok', nodes: [] };
      if (excluded) { out.state = 'excluded'; return out; }
      var key = linkKeyOf(l), doc = docs[key], st = states[key], lower = String(l.path || '').toLowerCase();
      if (st && st.state === 'cycle') { out.state = 'cycle'; diagnostics.push(diagnostic('LINK_CYCLE', '挂载导图循环引用，已跳过：' + stack.concat([lower]).join(' → '), nid, false)); return out; }
      if (st && st.state === 'missing') { out.state = 'missing'; diagnostics.push(diagnostic('LINK_MISSING', '挂载导图文件缺失：' + l.path, nid, false)); return out; }
      if (!doc) { out.state = 'unloaded'; diagnostics.push(diagnostic('LINK_MISSING', '挂载导图未读取（生成前由主页面读取），内容缺失：' + l.path, nid, false)); return out; }
      if (doc.error) { out.state = 'parse-error'; out.error = String(doc.error).slice(0, 300); diagnostics.push(diagnostic('LINK_PARSE_ERROR', '挂载导图格式错误，未带入内容：' + l.path + '（' + out.error + '）', nid, false)); return out; }
      if (stack.indexOf(lower) >= 0) { out.state = 'cycle'; diagnostics.push(diagnostic('LINK_CYCLE', '挂载导图循环引用，已跳过：' + stack.concat([lower]).join(' → '), nid, false)); return out; }
      if (depth >= LINK_DEPTH_MAX) { out.state = 'depth'; diagnostics.push(diagnostic('LINK_DEPTH', '挂载导图超过 ' + LINK_DEPTH_MAX + ' 层，已截断：' + l.path, nid, false)); return out; }
      var nextStack = stack.concat([lower]);
      if (doc.root && !out.title) out.title = titleFor(doc.root);
      (function walk(n, parentId, lvl, order, pathTitles) {
        if (!n || typeof n !== 'object' || out.nodes.length >= LINK_NODES_MAX) return;
        if (out.nodes.length === LINK_NODES_MAX - 1) diagnostics.push(diagnostic('LINK_DEPTH', '挂载导图节点超过 ' + LINK_NODES_MAX + ' 个，已截断：' + l.path, nid, false));
        var titles = pathTitles.concat([titleFor(n)]);
        var rec = { id: String(n.id || ''), title: titleFor(n), level: lvl, levelOrder: order, parentId: parentId ? String(parentId) : null,
          path: titles, meta: metaFor(n), body: bodyFor(n), journal: Array.isArray(n.journal) ? n.journal.slice() : [], linked: true, source: out.path };
        var sub = snapshotNodeLinks(n, diagnostics, nextStack, depth + 1, false);
        if (sub.length) rec.links = sub;
        out.nodes.push(rec);
        var kids = Array.isArray(n.children) ? n.children : [];
        for (var i = 0; i < kids.length; i++) walk(kids[i], n.id, lvl + 1, i + 1, titles);
      })(doc.root, null, 0, 0, []);
      return out;
    }).filter(Boolean);
  }
  function linkStateText(l) {
    var map = { missing: '文件缺失', unloaded: '未读取', 'parse-error': '格式错误', cycle: '循环引用已跳过', depth: '层级超限已截断', excluded: '已取消，未带入', unchecked: '未检测', ok: '正常' };
    return map[l.state] || l.state || '正常';
  }
  function metaFor(node) {
    var view = parseView(node);
    var derived = view.meta && typeof view.meta === 'object' ? view.meta : view;
    var out = {};
    META_KEYS.forEach(function(k) {
      var v = node && node[k] != null && node[k] !== '' ? node[k] : derived[k];
      // P3 / D6-A：0 天 = 明确“当天完成”；未填/空 = 未知，不再默认补 0。
      if (v == null) v = k === 'priority' ? '2️⃣' : (k === 'status' ? 'N' : (k === 'type' ? 'R' : (k === 'mainline' ? '🟢' : '')));
      out[k] = v;
    });
    out.type = String(out.type || 'R').trim().toUpperCase();
    if (['R', 'F', 'P'].indexOf(out.type) < 0) out.type = 'R';
    out.status = String(out.status || 'N').trim().toUpperCase();
    return out;
  }
  function bodyFor(node) {
    var b = node && node.body != null ? node.body : (node && node.request);
    return typeof b === 'string' ? b : '';
  }
  function titleFor(node) { return String(node && node.title || '').trim() || '未命名节点'; }
  function roleFor(level, type) {
    if (type === 'P') return 'note';
    if (level === 0) return 'root';
    if (level === 1) return 'chapter';
    if (level === 2) return 'page';
    return 'point';
  }
  function dayMs() { return 24 * 60 * 60 * 1000; }
  // P3 / D6-A 工期口径：state = 'zero'（0 天，当天明确完成）/ 'days' / 'unknown'（未填或非法）。
  function estimateFor(meta) {
    var raw = String(meta && meta.estDays != null ? meta.estDays : '').trim();
    if (raw === '') return { state: 'unknown', days: null, text: '未知' };
    var days = Number(raw);
    if (!isFinite(days) || days < 0) return { state: 'unknown', days: null, text: '未知' };
    if (days === 0) return { state: 'zero', days: 0, text: '当天（0 天）' };
    return { state: 'days', days: days, text: days + ' 天' };
  }
  function overdueFor(meta, now) {
    var est = estimateFor(meta);
    if (est.state === 'unknown') return { known: false, overdueDays: 0 };
    var created = Date.parse(meta.created || '');
    if (!isFinite(created)) return { known: false, overdueDays: 0 };
    var diff = (Number(now) || Date.now()) - (created + est.days * dayMs());
    return { known: true, overdueDays: diff > 0 ? Math.floor(diff / dayMs()) : 0 };
  }
  function priorityRank(v) {
    var m = String(v || '').match(/[1-5]/);
    return m ? Number(m[0]) : 3;
  }
  function isMainline(v) { return v === true || v === 'true' || v === '🟢' || v === 'yes'; }
  function isCancelled(meta) { return String(meta.status || '').toUpperCase() === 'C'; }
  // P3：结构化诊断——code + severity（blocking/warning/info）+ message + 定位；保留 blocking 布尔兼容。
  var DIAGNOSTIC_INFO_CODES = ['CANCELLED', 'FRAGMENT_BUILTIN'];
  function diagnostic(code, message, nodeId, blocking) {
    var severity = blocking ? 'blocking' : (DIAGNOSTIC_INFO_CODES.indexOf(code) >= 0 ? 'info' : 'warning');
    return { code: code, severity: severity, message: message, nodeId: nodeId || '', blocking: !!blocking };
  }
  function hasBlocking(diagnostics) { return (diagnostics || []).some(function(d) { return d.blocking; }); }
  // P3 / P3-2：生成时间 asOf（本地时间 + UTC 偏移；时区名可选，测试可注入）。
  function asOfInfo(at, timeZone) {
    var d = new Date(Number(at) || Date.now()), pad = function(n) { return String(n).padStart(2, '0'); };
    var off = -d.getTimezoneOffset(), sign = off >= 0 ? '+' : '-', abs = Math.abs(off);
    var tz = timeZone || '';
    if (!tz) { try { tz = (typeof Intl !== 'undefined' && Intl.DateTimeFormat) ? Intl.DateTimeFormat().resolvedOptions().timeZone : ''; } catch (_) { tz = ''; } }
    return { iso: d.toISOString(), local: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()),
      utcOffset: sign + pad(Math.floor(abs / 60)) + ':' + pad(abs % 60), utcOffsetMinutes: off, timeZone: tz || '' };
  }
  function asOfText(a) {
    a = a || {};
    var local = String(a.local || '').replace(/:\d{2}$/, '');
    return (local || a.iso || '—') + '（UTC' + (a.utcOffset || '±00:00') + (a.timeZone ? '，' + a.timeZone : '') + '）';
  }
  // P3 / P3-1：范围声明——选中根即“全树”，否则“选中分支”（多选分支按原树顺序合并）。
  function scopeLabel(scope) {
    scope = scope || {};
    var cancelled = scope.cancelled != null ? scope.cancelled : (scope.cancelledCount || 0);
    if (scope.mode === 'tree') return '全树（' + (scope.total || 0) + ' 个节点' + (cancelled ? '，C（取消）' + cancelled + ' 个' : '') + '）';
    return '选中分支（选中 ' + (scope.selected || (scope.selectedIds || []).length) + ' 个节点，输出 ' + (scope.total || 0) + ' 个节点，祖先上下文 ' + (scope.context != null ? scope.context : (scope.contextCount || 0)) + ' 个，C（取消）' + cancelled + ' 个；整棵子树不进入正文）';
  }

  function buildIndex(tree) {
    var index = {}, diagnostics = [], serial = 0;
    function dfs(node, parent, depth, order, path, cancelledBy) {
      if (!node || typeof node !== 'object' || !node.id) return;
      var id = String(node.id);
      if (index[id]) { diagnostics.push(diagnostic('DUPLICATE_ID', '节点 id 重复：' + id, id, true)); return; }
      var titles = path.concat([titleFor(node)]), ownC = isCancelled(metaFor(node));
      index[id] = { node: node, parentId: parent ? parent.id : '', level: depth, levelOrder: order, path: titles, order: serial++, cancelled: ownC, cancelledBy: cancelledBy || null, excludedFromContent: ownC || !!cancelledBy };
      (Array.isArray(node.children) ? node.children : []).forEach(function(c, i) {
        dfs(c, node, depth + 1, i + 1, titles, cancelledBy || (ownC ? id : null));
      });
    }
    dfs(tree, null, 0, 0, []);
    return { index: index, diagnostics: diagnostics };
  }

  // selectedIds 为空 → NO_SELECTION（G2）；祖先只作 path 上下文，不携带正文。
  function collectTreeSnapshot(tree, selectedIds, options) {
    options = options || {};
    var result = { nodes: [], diagnostics: [], scope: { mode: 'selection', selectedIds: [], rootIds: [], contextCount: 0, total: 0, contentTotal: 0, cancelledCount: 0, cancelledContextCount: 0, cancelledExcludedCount: 0 }, rootTitle: '' };
    if (!tree || typeof tree !== 'object') {
      result.error = 'NO_TREE';
      result.diagnostics.push(diagnostic('NO_TREE', '没有可用的思维导图', '', true));
      return result;
    }
    if (tree.parseError || tree.parseErrors) result.diagnostics.push(diagnostic('PARSE_ERROR', '导图存在格式错误，禁止生成；请先在外部编辑器修复', tree.id, true));
    var idx = buildIndex(tree);
    result.diagnostics = result.diagnostics.concat(idx.diagnostics);
    // 挂载来源栈：主页面预载时写入当前文件名（todos/x.md），用于 A→B→A 循环检测。
    var baseStack = tree._linkSource ? [String(tree._linkSource).toLowerCase()] : [];
    var ids = Array.isArray(selectedIds) ? Array.from(new Set(selectedIds.map(String))).sort(function(a, b) {
      var ra = idx.index[a], rb = idx.index[b];
      if (ra && rb) return ra.order - rb.order;
      return ra ? -1 : (rb ? 1 : 0);
    }) : [];
    result.scope.selectedIds = ids;
    var selected = ids.map(function(id) { return idx.index[id]; }).filter(Boolean);
    ids.forEach(function(id) { if (!idx.index[id]) result.diagnostics.push(diagnostic('MISSING_NODE', '选中的节点不在当前树中：' + id, id, true)); });
    if (!selected.length) {
      result.error = 'NO_SELECTION';
      result.diagnostics.push(diagnostic('NO_SELECTION', '请先在画布选中至少一个节点（G2）', '', true));
      return result;
    }
    var selectedSet = new Set(selected.map(function(r) { return r.node.id; }));
    function hasSelectedAncestor(rec) {
      var cur = rec.parentId;
      while (cur) { if (selectedSet.has(cur)) return true; var p = idx.index[cur]; cur = p ? p.parentId : ''; }
      return false;
    }
    // 多选分支始终按整树 DFS 的原顺序合并，不随点击顺序反转 children。
    var roots = selected.filter(function(r) { return !hasSelectedAncestor(r); }).sort(function(a, b) { return a.order - b.order; });
    var include = new Set(), ancestors = new Set();
    roots.forEach(function(r) {
      function add(n) { if (!n || !n.id) return; include.add(n.id); (Array.isArray(n.children) ? n.children : []).forEach(add); }
      add(r.node);
      var cur = r.parentId;
      while (cur) { ancestors.add(cur); var p = idx.index[cur]; cur = p ? p.parentId : ''; }
    });
    result.scope.rootIds = roots.map(function(r) { return r.node.id; });
    if (roots.some(function(r) { return !r.parentId; })) result.scope.mode = 'tree';
    var cancelRoots = new Set();
    function collectCancelRoot(r) {
      var rec = r;
      while (rec) { if (rec.cancelled) cancelRoots.add(rec); var parent = rec.parentId ? idx.index[rec.parentId] : null; rec = parent; }
    }
    roots.forEach(function(r) { if (r.excludedFromContent && !r.cancelled) collectCancelRoot(r); });
    selected.forEach(function(r) { if (r.cancelled) cancelRoots.add(r); });
    ancestors.forEach(function(id) { var r = idx.index[id]; if (r && r.cancelled) cancelRoots.add(r); });
    var all = Object.keys(idx.index).map(function(id) { return idx.index[id]; }).sort(function(a, b) { return a.order - b.order; });
    all.forEach(function(r) { if (include.has(r.node.id) && r.cancelled) cancelRoots.add(r); });
    all.forEach(function(r) {
      if (!include.has(r.node.id) && !ancestors.has(r.node.id)) return;
      var node = r.node, meta = metaFor(node), contextOnly = !include.has(r.node.id);
      var excludedFromContent = contextOnly || r.excludedFromContent;
      var body = excludedFromContent ? '' : bodyFor(node);
      var title = titleFor(node), cancelled = !contextOnly && r.cancelled;
      var nodeLinks = snapshotNodeLinks(node, result.diagnostics, baseStack, 0, excludedFromContent);
      var entry = {
        id: String(node.id), title: title, level: r.level, levelOrder: r.levelOrder,
        parentId: r.parentId ? String(r.parentId) : null, path: r.path.slice(), role: roleFor(r.level, meta.type),
        meta: meta, body: body, journal: excludedFromContent ? [] : (Array.isArray(node.journal) ? node.journal.slice() : []),
        contextOnly: contextOnly, cancelled: cancelled, cancelledBy: r.cancelledBy,
        excludedFromContent: excludedFromContent, selected: !contextOnly
      };
      if (nodeLinks.length) entry.links = nodeLinks;
      result.nodes.push(entry);
      if (!contextOnly) {
        result.scope.total++;
        if (cancelled) result.scope.cancelledCount++;
        if (r.excludedFromContent) result.scope.cancelledExcludedCount++;
        else result.scope.contentTotal++;
        if (!r.excludedFromContent) {
          if (!body.trim()) result.diagnostics.push(diagnostic('NO_BODY', '节点正文为空：' + title, node.id, false));
          if (meta.type === 'P' && r.level === 1) result.diagnostics.push(diagnostic('P_CHAPTER', 'P（提示）出现在章层，默认作为备注/附录：' + title, node.id, false));
        }
      }
      if (!String(node.title || '').trim()) result.diagnostics.push(diagnostic('EMPTY_TITLE', '节点标题为空，使用“未命名节点”', node.id, false));
    });
    result.scope.contextCount = ancestors.size;
    cancelRoots.forEach(function(r) {
      result.scope.cancelledContextCount += include.has(r.node.id) ? 0 : 1;
      var skipped = 0;
      function count(n) { if (!n || !n.id) return; if (n.id !== r.node.id) skipped++; (Array.isArray(n.children) ? n.children : []).forEach(count); }
      count(r.node);
      result.diagnostics.push(diagnostic('CANCELLED', '取消(C)节点及整棵子树不进入正文、汇总和行动项，保留结构记录用于定位：' + titleFor(r.node) + (skipped ? '（排除后代 ' + skipped + ' 个）' : ''), r.node.id, false));
    });
    result.rootTitle = roots.length === 1 ? titleFor(roots[0].node) : titleFor(tree);
    return result;
  }

  function activeNodes(snapshot, includeCancelled) {
    return (snapshot && snapshot.nodes || []).filter(function(n) { return !n.contextOnly && !n.excludedFromContent; });
  }
  function countBy(nodes, key) {
    var out = {};
    nodes.forEach(function(n) { var v = String(n.meta[key] == null ? '' : n.meta[key]); out[v] = (out[v] || 0) + 1; });
    return out;
  }
  function buildModuleSummaries(snapshot, mode, now) {
    mode = mode === 'chapter' ? 'chapter' : 'appendix';
    return buildModuleData(snapshot, now).map(function(m) {
      var counts = {};
      Object.keys(m.status).forEach(function(k) { if (m.status[k]) counts[k] = m.status[k]; });
      return { module: m.name, mode: mode, nodeIds: m.nodeIds.slice(), titles: m.nodes.map(function(n) { return n.title; }),
        statusCounts: counts, mainlineCount: m.mainlineCount, overdueCount: m.overdueCount, conclusion: '{{待补}}' };
    });
  }
  // P2b 计算层：每个 Module 的数据对象（固定、可测试）；格式由片段模板决定。
  function moduleNodeData(n, now) {
    var o = overdueFor(n.meta, now);
    var est = estimateFor(n.meta);
    return { id: n.id, title: n.title, path: n.path.join(' / '), type: n.meta.type, status: n.meta.status,
      priority: n.meta.priority, mainline: isMainline(n.meta.mainline) ? '🟢' : '—', estDays: n.meta.estDays,
      estDaysText: est.text, estState: est.state,
      overdueText: !o.known ? '未知工期' : (o.overdueDays > 0 ? '超期 ' + o.overdueDays + ' 天' : '未超期'),
      journalCount: (n.journal || []).length, role: n.role, level: n.level };
  }
  function buildModuleData(snapshot, now) {
    var map = {}, order = [];
    activeNodes(snapshot, false).forEach(function(n) {
      var name = String(n.meta.module || '').trim();
      if (!name) return;
      if (!map[name]) { map[name] = { name: name, nodeIds: [], status: { N: 0, O: 0, D: 0, U: 0, C: 0 }, mainlineCount: 0, overdueCount: 0, unknownEstDays: 0, nodes: [] }; order.push(name); }
      var m = map[name], item = moduleNodeData(n, now);
      m.nodeIds.push(n.id); m.nodes.push(item);
      m.status[item.status] = (m.status[item.status] || 0) + 1;
      if (isMainline(n.meta.mainline)) m.mainlineCount++;
      var o = overdueFor(n.meta, now);
      if (o.overdueDays > 0) m.overdueCount++;
      if (!o.known) m.unknownEstDays++;
    });
    return order.map(function(name) { return map[name]; });
  }
  // P3 / P3-6：片段与内置默认对照。same = 与内置一致；modified = 同 ID 但内容不同（本地修改，
  // 不自动覆盖）；builtin = 使用内置回退；'' = 用户自建片段（无内置对照）。
  function fragmentBuiltinState(fragment) {
    if (!fragment) return '';
    if (fragment.builtin) return 'builtin';
    var b = DEFAULT_FRAGMENTS.filter(function(f) { return f.id === String(fragment.id || ''); })[0];
    if (!b) return '';
    var a = String(fragment.content || '').replace(/\s+$/, ''), c = String(b.content || '').replace(/\s+$/, '');
    return a === c ? 'same' : 'modified';
  }
  function fragmentBuiltinById(id) { return DEFAULT_FRAGMENTS.filter(function(f) { return f.id === String(id || ''); })[0] || null; }
  function canonicalFragment(t) {
    t = t || {};
    var content = typeof t.content === 'string' ? t.content : '';
    return { id: String(t.id || '').trim(), title: String(t.title || t.id || '未命名片段').trim(), version: t.version || null,
      file: String(t.file || '').trim(), kind: t.kind ? normalizeFragmentKind(t.kind) : '', hash: fnv1a(content), content: content };
  }
  function fragmentLabel(t) {
    var v = versionText(t.version);
    return (t.title || t.id || '未命名片段') + '（' + (t.id || '无 ID') + (v ? '，' + v : '') + '）';
  }
  // 选择层 → 附录。settings：{defaultMode:'appendix'|'chapter'|'none', appendixFragment, chapterFragment,
  //   order:[模块名], overrides:{模块名:{mode:'inherit'|'appendix'|'chapter'|'none', fragment, title}}}
  function buildModulePages(snapshot, settings, now) {
    settings = settings || {};
    var diags = [];
    var defaultMode = ['appendix', 'chapter', 'none'].indexOf(settings.defaultMode) >= 0 ? settings.defaultMode : (settings.mode === 'chapter' ? 'chapter' : 'appendix');
    var overrides = settings.overrides && typeof settings.overrides === 'object' ? settings.overrides : {};
    var order = Array.isArray(settings.order) ? settings.order.map(String) : [];
    var data = buildModuleData(snapshot, now), byName = {};
    data.forEach(function(m) { byName[m.name] = m; });
    var names = order.filter(function(n, i) { return byName[n] && order.indexOf(n) === i; })
      .concat(data.map(function(m) { return m.name; }).filter(function(n) { return order.indexOf(n) < 0; }));
    if (!data.length && defaultMode !== 'none') diags.push(diagnostic('NO_MODULES_HINT', '当前范围内没有节点填写 Module（meta.module）：不生成 Module 附录', '', false));
    var pages = [];
    names.forEach(function(name) {
      var m = byName[name], ov = overrides[name] && typeof overrides[name] === 'object' ? overrides[name] : {};
      var mode = ['appendix', 'chapter', 'none'].indexOf(ov.mode) >= 0 ? ov.mode : defaultMode;
      if (mode === 'none') return;
      var wantKind = mode === 'chapter' ? 'moduleChapter' : 'moduleAppendix';
      var chosen = ov.fragment && String(ov.fragment.content || '').trim() ? ov.fragment : (mode === 'chapter' ? settings.chapterFragment : settings.appendixFragment);
      var builtin = !(chosen && String(chosen.content || '').trim());
      if (builtin) {
        chosen = DEFAULT_FRAGMENTS.filter(function(f) { return f.kind === wantKind; })[0];
        diags.push(diagnostic('FRAGMENT_BUILTIN', '模块「' + name + '」未选可用片段，使用内置片段：' + chosen.title, '', false));
      } else if (chosen.kind && normalizeFragmentKind(chosen.kind) !== wantKind) {
        diags.push(diagnostic('FRAGMENT_KIND_MISMATCH', '模块「' + name + '」使用' + fragmentKindLabel(wantKind) + '方式，但片段类型为' + fragmentKindLabel(chosen.kind), '', false));
      }
      var tpl = canonicalFragment(chosen), bytes = utf8Bytes(tpl.content);
      if (bytes > RULE_MAX) { diags.push(diagnostic('FRAGMENT_TOO_LARGE', '片段模板超过 1 MiB，已阻止生成：' + fragmentLabel(tpl), '', true)); return; }
      if (bytes > RULE_WARN) diags.push(diagnostic('FRAGMENT_LARGE', '片段模板超过 256 KiB：' + fragmentLabel(tpl), '', false));
      var ctx = { module: { name: m.name, title: String(ov.title || '').trim(), mode: mode, count: m.nodes.length,
        status: { N: m.status.N || 0, O: m.status.O || 0, D: m.status.D || 0, U: m.status.U || 0, C: m.status.C || 0 },
        mainlineCount: m.mainlineCount, overdueCount: m.overdueCount, unknownEstDays: m.unknownEstDays, nodes: m.nodes } };
      var rendered = renderFragment(tpl.content, ctx);
      if (rendered.error) { diags.push(diagnostic('FRAGMENT_RENDER_FAILED', '片段渲染失败（' + fragmentLabel(tpl) + '）：' + rendered.error, '', true)); return; }
      if (rendered.unknown.length) diags.push(diagnostic('FRAGMENT_UNKNOWN_VAR', '片段' + fragmentLabel(tpl) + '包含未知变量（原样保留）：' + rendered.unknown.join('、'), '', false));
      var body = rendered.text.replace(/\s+$/, '');
      if (!body.trim()) { diags.push(diagnostic('FRAGMENT_EMPTY', '片段渲染结果为空：' + fragmentLabel(tpl), '', false)); return; }
      tpl.builtin = builtin;
      tpl.builtinState = fragmentBuiltinState(tpl);
      if (tpl.builtinState === 'modified') diags.push(diagnostic('FRAGMENT_MODIFIED', '片段「' + fragmentLabel(tpl) + '」内容与内置默认不同（本地修改），本次使用当前内容；可在 Library 查看内置原文或恢复内置', '', false));
      pages.push({ module: m.name, title: ctx.module.title, mode: mode, nodeIds: m.nodeIds.slice(),
        statusCounts: { N: m.status.N || 0, O: m.status.O || 0, D: m.status.D || 0, U: m.status.U || 0 },
        mainlineCount: m.mainlineCount, overdueCount: m.overdueCount, unknownEstDays: m.unknownEstDays, nodes: m.nodes,
        template: tpl, md: '> 片段模板：' + fragmentLabel(tpl) + (builtin ? '（内置默认）' : '') + '；文件：' + (tpl.file || '—') + '\n\n' + body });
    });
    return { pages: pages, diagnostics: diags, defaultMode: defaultMode };
  }
  function buildProgressSummaries(snapshot, now) {
    var all = activeNodes(snapshot, true), content = activeNodes(snapshot, false);
    var counts = { N: 0, O: 0, D: 0, U: 0, C: 0 };
    all.forEach(function(n) { counts[n.meta.status] = (counts[n.meta.status] || 0) + 1; });
    counts.C = (snapshot && snapshot.nodes || []).filter(function(n) { return !n.contextOnly && n.cancelled; }).length;
    var mainline = content.filter(function(n) { return isMainline(n.meta.mainline); }).length;
    // 根是研究总标题，参与总数与主线统计，但不计作可执行的逾期/下一步行动项。
    var workItems = content.filter(function(n) { return n.level > 0; });
    var overdue = workItems.filter(function(n) { return overdueFor(n.meta, now).overdueDays > 0; });
    var next = workItems.filter(function(n) { return n.meta.status !== 'D'; }).map(function(n, i) {
      return { node: n, i: i, rank: priorityRank(n.meta.priority), overdue: overdueFor(n.meta, now).overdueDays, mainline: isMainline(n.meta.mainline) };
    }).sort(function(a, b) {
      return a.rank - b.rank || b.overdue - a.overdue || Number(b.mainline) - Number(a.mainline) || a.i - b.i;
    }).map(function(x) { return x.node; });
    var priorityCounts = countBy(content, 'priority');
    var overview = {
      kind: 'progress-overview', title: '进度总览',
      rows: [
        { label: '总节点数', value: all.length }, { label: '新建 N', value: counts.N || 0 },
        { label: '进行中 O', value: counts.O || 0 }, { label: '完成 D', value: counts.D || 0 },
        { label: '更新 U', value: counts.U || 0 }, { label: '取消 C（仅统计）', value: counts.C || 0 },
        { label: '主线节点', value: mainline }, { label: '超期节点', value: overdue.length },
        { label: 'Priority 分布', value: priorityCounts }
      ]
    };
    var retrospective = {
      kind: 'retrospective', title: '总结与复盘',
      sections: [
        { heading: '当前进展', items: ['已完成：' + (counts.D || 0) + ' 个节点；进行中：' + (counts.O || 0) + ' 个节点。'] },
        { heading: '当前不足与风险', items: overdue.length ? ['以下节点已超期：' + overdue.map(function(n) { return n.title + '（' + overdueFor(n.meta, now).overdueDays + ' 天）'; }).join('；')] : ['{{待补：当前研究/工作的不足、风险与证据缺口}}'] },
        { heading: '下一步研究/工作计划', items: next.length ? next.map(function(n) { return n.title + '（Status=' + n.meta.status + '，Priority=' + n.meta.priority + '）'; }) : ['{{待补：下一步计划}}'] },
        { heading: '所需资源与待决问题', items: ['{{待补：所需数据、设备、协作、审批或待决问题}}'] }
      ]
    };
    return [overview, retrospective];
  }
  function collectDiagnostics(snapshot) {
    var out = (snapshot && snapshot.diagnostics || []).slice();
    activeNodes(snapshot, true).forEach(function(n) {
      var o = overdueFor(n.meta, Date.now());
      if (!o.known) out.push(diagnostic('OVERDUE_UNKNOWN', '缺少 created 或 EstDays，无法计算是否超期：' + n.title, n.id, false));
    });
    return out;
  }

  function sanitizePart(value, fallback) {
    var s = String(value || '').replace(/[\x00-\x1f\x7f\/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
    s = s.replace(/^[.\s]+|[.\s]+$/g, '');
    if (!s) s = fallback || '未命名';
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(s)) s = s.replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?=\.|$)/i, '$1_');
    return s.length > 80 ? s.slice(0, 80) : s;
  }
  function deckFileNames(fileName, title, single, at) {
    var d = at ? new Date(at) : new Date(), pad = function(n) { return String(n).padStart(2, '0'); };
    var ts = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
    var base = sanitizePart(String(fileName || '').replace(/\.md$/i, ''), '未命名');
    base = base.replace(/[-\s]+$/, '') || '未命名';
    base += single ? ('-' + sanitizePart(title, '未命名节点') + '-' + ts + '-Deck') : ('-' + ts + '-MultiDeck');
    return { base: base, mdFile: base + '.md', jsonFile: base + '.json' };
  }
  // 2026-12-23 18:08（用户反馈）：交付目录 exports/<id>/ 原来是一串毫秒时间戳，不便阅读；
  // 改为本地时间 deck-YYYYMMDD-HHMMSS-xxxx（4 位随机），仍满足服务端 strictBundleId（字母数字与短横线）。
  // 已归档的旧 ID 不受影响：交付按归档 JSON 里的 bundle.id 查找。
  function bundleIdFor(at, random) {
    var d = new Date(at || Date.now()), pad = function(n) { return String(n).padStart(2, '0'); };
    var day = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
    var time = pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
    var rnd = String(random || Math.random().toString(36).slice(2, 10)).replace(/[^a-z0-9]/gi, '').slice(0, 4) || '0000';
    return 'deck-' + day + '-' + time + '-' + rnd;
  }
  // D1：唯一引用对象。md/预览/JSON 都只读 canonical 字段，不再直接读原始 Library 对象的
  // promptTemplateTitle 等字段（旧版 primary.ref 保存原对象，md 读 ref.title → undefined）。
  // 兼容已归档的 canonical ref（只有 id/title/file 等字段，没有 promptTemplateID）。
  function templateRef(t) {
    t = t || {};
    var id = String(t.promptTemplateID || t.id || '').trim();
    var role = normalizeDeckRole(t.promptTemplateDeckRole != null ? t.promptTemplateDeckRole : (t.deckRole || 'general'));
    return { id: id, title: String(t.promptTemplateTitle || t.title || id || '未命名模板').trim() || id || '未命名模板',
      deckRole: role, roleLabel: deckRoleLabel(role),
      version: t.promptTemplateVersion || t.version || null,
      type: t.promptTemplateType || t.type || '', tags: Array.isArray(t.promptTemplateTags) ? t.promptTemplateTags.slice() : (Array.isArray(t.tags) ? t.tags.slice() : []),
      scope: t.promptTemplateScope || t.scope || '', model: Array.isArray(t.promptTemplateModel) ? t.promptTemplateModel.slice() : (Array.isArray(t.model) ? t.model.slice() : []),
      file: (t.promptTemplateContent && t.promptTemplateContent.file) || t.file || '' };
  }
  function primarySnapshot(primary) {
    if (!primary || Array.isArray(primary)) return null;
    return { role: 'llmInstruction', ref: templateRef(primary.ref || primary), content: primary.content || '' };
  }
  // “名称（ID）”统一写法，md/预览共用。
  function refLabel(ref) {
    ref = ref || {};
    var title = String(ref.title || '').trim(), id = String(ref.id || '').trim();
    if (title && id && title !== id) return title + '（' + id + '）';
    return title || id || '未命名模板';
  }
  // D4-A：输入框架 → 按主指令生成后续底稿；范围声明写进 JSON 与 md。
  var TASK_STATEMENTS = [
    '本包是“内容框架 + 写作要求”，不是成品；请先阅读本文件，再按“主指令”生成后续完整底稿。',
    '按“规则 1..N”的顺序遵守 Library 补充规则（1 为最高优先级）。',
    '导图结构（Level/LevelOrder/children 原始顺序）、节点正文/Journal 事实、选中范围与 C（取消）策略始终优先；规则不得重排结构、改写事实或扩大范围。',
    '缺失事实标注 {{待补}}，不得编造；知识文件请与本包一并上传，清单不等于已读取正文。'
  ];
  function taskPositioning(scope, primary, rules) {
    scope = scope || {};
    var sc = { mode: scope.mode === 'tree' ? 'tree' : 'selection', selected: (scope.selectedIds || []).length, total: scope.total || 0, context: scope.contextCount || 0, cancelled: scope.cancelledCount || 0 };
    sc.text = scopeLabel(sc);
    return { mode: 'draft-from-framework', title: '输入框架 → 按主指令生成后续底稿',
      statements: TASK_STATEMENTS.slice(),
      scope: sc,
      primary: primary ? refLabel(primary.ref) : '', rules: (rules || []).map(function(r) { return refLabel(r.ref); }) };
  }
  // P3 / P3-5：知识清单统计范围（文件树排除项由宿主 /api/files/tree 提供）。
  function knowledgeTreeStats(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var rules = Array.isArray(raw.excludedRules) ? raw.excludedRules.map(String) : [];
    return { mode: 'file-list', treeFiles: Number(raw.treeFiles) || 0, treeDirs: Number(raw.treeDirs) || 0,
      excludedCount: Number(raw.excludedCount) || 0, excludedRules: rules, limited: raw.limited === true };
  }
  function buildContentFramework(input) {
    input = input || {};
    var snapshot = input.snapshot || collectTreeSnapshot(input.tree, input.selectedIds, input);
    var diags = (snapshot.diagnostics || []).slice(), warnings = [];
    if (snapshot.error) diags.push(diagnostic(snapshot.error, '未选中节点或没有可用的导图', '', true));
    var primary = primarySnapshot(input.primary);
    if (!primary || !String(primary.content).trim()) diags.push(diagnostic('NO_PRIMARY', '必须从 Library 选择一个有正文的 LLM 指令模板（恰好 1 个）', '', true));
    if (primary && input.primary.ref && input.primary.ref.promptTemplateDeckRole != null && normalizeDeckRole(input.primary.ref.promptTemplateDeckRole) !== 'llmInstruction') diags.push(diagnostic('BAD_PRIMARY_ROLE', '主指令模板在 Library 中的 Deck 用途必须为 LLM 指令模板', '', true));
    if (primary && !primary.ref.id) diags.push(diagnostic('MISSING_PRIMARY_REF', '主指令缺少模板 ID（canonical 引用）', '', true));
    if (primary && !primary.ref.file) diags.push(diagnostic('MISSING_PRIMARY_FILE', '主指令缺少来源文件（请在 Library 修复正文文件）', '', true));
    var rules = Array.isArray(input.libraryRules) ? input.libraryRules : [];
    var ruleBytes = 0;
    rules.forEach(function(r) { ruleBytes += utf8Bytes(r.content || ''); });
    if (ruleBytes > RULE_MAX) diags.push(diagnostic('RULES_TOO_LARGE', 'Library 规则正文超过 1 MiB，已阻止生成', '', true));
    else if (ruleBytes > RULE_WARN) { warnings.push({ code: 'RULES_LARGE', message: 'Library 规则正文超过 256 KiB，请确认是否需要全部输入' }); diags.push(diagnostic('RULES_LARGE', warnings[warnings.length - 1].message, '', false)); }
    if (snapshot.error) return { json: null, md: '', diagnostics: diags, bundle: null };
    var at = input.at || Date.now(), names = input.fileNames || deckFileNames(input.fileName, snapshot.rootTitle, snapshot.scope.rootIds.length === 1, at);
    if (!names || !/^[^/\\:*?"<>|\x00-\x1f\x7f]+\.md$/.test(names.mdFile || '') || !/^[^/\\:*?"<>|\x00-\x1f\x7f]+\.json$/.test(names.jsonFile || '') || names.mdFile === names.jsonFile) diags.push(diagnostic('BAD_FILE_NAME', '必须是一对合法且不同的单层 .md / .json 文件名', '', true));
    rules.forEach(function(r, i) {
      if (!r || !String(r.content || '').trim()) diags.push(diagnostic('EMPTY_RULE', '第 ' + (i + 1) + ' 个 Library 规则正文为空，禁止生成', '', true));
      if (r && r.role && r.role !== 'rule') diags.push(diagnostic('BAD_RULE_ROLE', 'Library 补充规则用途必须为 rule：' + (r.ref && r.ref.id || ''), '', true));
      if (r && r.ref && r.ref.promptTemplateDeckRole != null && normalizeDeckRole(r.ref.promptTemplateDeckRole) !== 'rule') diags.push(diagnostic('BAD_RULE_ROLE', 'Library 补充规则的 Deck 用途必须为规则模板', '', true));
      if (r && !templateRef(r.ref || r).id) diags.push(diagnostic('MISSING_RULE_REF', '第 ' + (i + 1) + ' 个规则缺少模板 ID（canonical 引用）', '', true));
    });
    // D5-A：质量提示不阻断生成，只提醒用户确认。
    if (!rules.length) diags.push(diagnostic('NO_RULES_HINT', '未选择 Library 补充规则：仅按主指令执行', '', false));
    if (!(input.workspace && Array.isArray(input.workspace.files) && input.workspace.files.length)) diags.push(diagnostic('NO_KNOWLEDGE_HINT', '未选择工作区知识文件：md 只有空清单，大模型没有额外资料', '', false));
    var canonicalRules = rules.map(function(r) { return { role: 'rule', ref: templateRef(r && (r.ref || r)), content: (r && r.content) || '' }; });
    var moduleSettings = input.moduleSettings && typeof input.moduleSettings === 'object' ? input.moduleSettings : { defaultMode: input.moduleMode };
    var moduleResult = buildModulePages(snapshot, moduleSettings, at);
    diags = diags.concat(moduleResult.diagnostics);
    var modulePages = moduleResult.pages;
    var json = {
      schema: SCHEMA, kind: 'vcsop-content-framework', version: 1,
      bundle: { id: input.bundleId || bundleIdFor(at, input.random), createdAt: new Date(at).toISOString(), mdFile: names.mdFile, jsonFile: names.jsonFile,
        // 2026-12-27 批次 3（③ M2）：VCSOP 生成信息（L1）。随归档 JSON 保存，交付重渲染时同样输出；旧归档缺这两项 → 显示“未知/未指定”。
        toolVersion: genInfo(input.toolVersion).slice(0, 40), modelHint: genInfo(input.modelHint).slice(0, 80),
        sourceHash: fnv1a(stableStringify({ nodes: snapshot.nodes, primary: primary, rules: canonicalRules, modules: modulePages.map(function(p) { return p.md; }) })) },
      contract: { structureImmutable: true, factsImmutable: true, treeOrder: 'children', cancelledPolicy: 'exclude-whole-subtree', priority: ['structure', 'facts', 'metadata', 'instruction', 'libraryRules', 'knowledge'] },
      // P3：schema 仍为 content-framework/1（D8-B 兼容增量）；asOf 记录生成时刻与时区，工期 0 天 = 当天。
      asOf: asOfInfo(at, input.timeZone),
      estDaysPolicy: { zero: '当天明确完成（0 天）', missing: '未知（不按 0 天处理）', overdueFrom: 'created + estDays' },
      taskPositioning: taskPositioning(snapshot.scope, primary, canonicalRules),
      scope: snapshot.scope, structure: { nodes: snapshot.nodes },
      instructions: { primary: primary },
      rules: { library: canonicalRules },
      knowledgeBase: { mode: 'file-list', treeStats: knowledgeTreeStats(input.workspace && input.workspace.treeStats), files: (input.workspace && input.workspace.files || []).map(function(f) {
        if (typeof f === 'string') return { path: f };
        var file = { path: f.path };
        if (f.size != null) file.size = f.size;
        if (f.type != null) file.type = f.type;
        return file;
      }),
        notice: '大模型无法访问本地文件；请随本包一并上传这些实际文件。清单不等于已读取正文。' },
      summaries: { moduleSettings: { defaultMode: moduleResult.defaultMode }, modules: modulePages, progress: buildProgressSummaries(snapshot, at) },
      diagnostics: diags, warnings: warnings, limits: { rulesWarnBytes: RULE_WARN, rulesMaxBytes: RULE_MAX, deckWarnBytes: DECK_WARN, deckMaxBytes: DECK_MAX }
    };
    var md = renderContentFrameworkMd(json);
    var bytes = utf8Bytes(md), jsonBytes = utf8Bytes(JSON.stringify(json));
    if (bytes > DECK_MAX || jsonBytes > DECK_MAX) diags.push(diagnostic('DECK_TOO_LARGE', '完整 Deck 超过 4 MiB，已阻止生成', '', true));
    else if (bytes > DECK_WARN || jsonBytes > DECK_WARN) { json.warnings.push({ code: 'DECK_LARGE', message: '完整 Deck 超过 1 MiB，大模型可能截断' }); diags.push(diagnostic('DECK_LARGE', json.warnings[json.warnings.length - 1].message, '', false)); }
    json.diagnostics = diags;
    if (hasBlocking(diags)) return { json: null, md: '', diagnostics: diags, bundle: json.bundle };
    md = renderContentFrameworkMd(json);
    return { json: json, md: md, diagnostics: diags, bundle: json.bundle };
  }

  function quoteBlock(text, prefix) {
    return String(text || '').split(/\r?\n/).map(function(line) { return (prefix || '> ') + line; }).join('\n');
  }
  function renderSummary(summary) {
    var out = ['## ' + summary.title, ''];
    if (summary.rows) summary.rows.forEach(function(r) { out.push('- ' + r.label + '：' + (typeof r.value === 'object' ? JSON.stringify(r.value) : r.value)); });
    if (summary.sections) summary.sections.forEach(function(s) { out.push('### ' + s.heading, ''); s.items.forEach(function(i) { out.push('- ' + i); }); out.push(''); });
    return out;
  }
  function renderContentFrameworkMd(json) {
    if (!json) return '';
    // 交付时由归档 JSON 重新渲染（D9-A）：所有内容只来自 json，不读归档 md。
    var tp = json.taskPositioning || taskPositioning(json.scope || {}, json.instructions && json.instructions.primary, json.rules && json.rules.library || []);
    var out = ['# Deck 内容框架包', '', '## 执行说明（任务定位）', '', '> ' + tp.title + '。本文件只整理内容框架与写作要求，不生成完整底稿，不是 PPT/演示稿。', ''];
    tp.statements.forEach(function(s, i) { out.push((i + 1) + '. ' + s); });
    out.push('');
    var asOf = json.asOf || (json.bundle && { iso: json.bundle.createdAt });
    out.push('生成时间：' + asOfText(asOf), '');
    if (tp.scope) out.push('声明范围：' + (tp.scope.text || scopeLabel(tp.scope)) + '。', '');
    out = out.concat(['## 来源与结构契约', '',
      '- bundleId：' + json.bundle.id, '- 创建时间：' + json.bundle.createdAt, '- 生成时间（本地）：' + asOfText(asOf), '- 结构顺序：children 原始顺序；Level/LevelOrder 不可重排',
      '- 工期口径：0 天 = 当天明确完成；未填 = 未知；超期只按 created + estDays 计算，未知工期不计入超期',
      '- 事实只来自节点正文/Journal 与用户上传的知识文件；缺失内容用 {{待补}}，不得编造', '- 选中的节点范围：' + json.scope.selectedIds.length + ' 个；含祖先定位 ' + json.scope.contextCount + ' 个', '- C（取消）排除整棵子树；结构记录保留用于定位，正文/Journal 清空，不计入汇总或行动项', '']);
    out.push('## 主 LLM 指令模板（任务定义，恰好 1 个）', '');
    if (json.instructions.primary) {
      var p = json.instructions.primary;
      out.push('### 主指令：' + refLabel(p.ref), '', '- 来源：Library ' + (p.ref.roleLabel || 'LLM 指令模板') + '；ID：' + p.ref.id + '；文件：' + (p.ref.file || '—'), '', p.content || '', '');
    } else out.push('（缺少主指令，禁止使用本包）', '');
    out.push('## 导图结构（按 Level / LevelOrder 原顺序）', '');
    json.structure.nodes.forEach(function(n) {
      var h = '##' + '#'.repeat(Math.max(0, Math.min(4, n.level)));
      out.push(h + ' ' + n.title, '');
      out.push('> L=' + n.level + '；LevelOrder=' + n.levelOrder + '；role=' + n.role + '；parentId=' + (n.parentId || '无'));
      out.push('> path=' + n.path.join(' / '));
      out.push('> meta=' + JSON.stringify(n.meta));
      out.push('> 工期=' + estimateFor(n.meta).text + '；超期=' + (function(o) { return !o.known ? '未知' : (o.overdueDays > 0 ? o.overdueDays + ' 天' : '无'); })(overdueFor(n.meta, Date.parse(asOf && (asOf.iso || asOf.createdAt || '')) || undefined)));
      if (n.contextOnly) out.push('> 祖先上下文：仅用于定位，不携带正文');
      else if (n.excludedFromContent) out.push('> 已取消子树：不进入正文、Journal、汇总与行动项，仅保留结构用于定位');
      else {
        if (n.body) out.push('', n.body);
        if (n.journal && n.journal.length) out.push('', 'Journal：' + n.journal.join(' '));
        if (n.links && n.links.length) {
          out.push('', '挂载资料（' + n.links.length + '）：');
          n.links.forEach(function(l) {
            if (l.kind === 'mindmap') out.push('- 导图：' + l.path + (l.title ? '（' + l.title + '）' : '') + ' — ' + linkStateText(l) + (l.nodes && l.nodes.length ? '；' + l.nodes.length + ' 个节点，见文末“挂载资料”' : ''));
            else if (l.kind === 'file') out.push('- 参考文件（仅链接，未读取内容）：' + (l.base === 'absolute' ? '[本机外部] ' : '') + l.path + ' — ' + linkStateText(l));
            else out.push('- 超链接：' + l.url + (l.title ? '（' + l.title + '）' : ''));
          });
        }
      }
      out.push('');
    });
    var linkedAny = json.structure.nodes.some(function(n) { return n.links && n.links.some(function(l) { return l.kind === 'mindmap' && l.nodes && l.nodes.length; }); });
    if (linkedAny) {
      out.push('## 挂载资料（被挂导图全文，只读；属于对应节点的附属资料）', '');
      json.structure.nodes.forEach(function(n) {
        (n.links || []).forEach(function(l) {
          if (l.kind !== 'mindmap' || !l.nodes || !l.nodes.length) return;
          out.push('### 节点「' + n.title + '」挂载的导图：' + l.path + (l.title ? '（' + l.title + '）' : ''), '');
          l.nodes.forEach(function(m) {
            var h = '##' + '#'.repeat(Math.max(0, Math.min(3, m.level + 1)));
            out.push(h + ' ' + m.title, '');
            out.push('> 挂载导图 ' + l.path + '；L=' + m.level + '；LevelOrder=' + m.levelOrder + '；parentId=' + (m.parentId || '无'));
            if (m.body) out.push('', m.body);
            if (m.journal && m.journal.length) out.push('', 'Journal：' + m.journal.join(' '));
            if (m.links && m.links.length) out.push('', '挂载：' + m.links.map(function(x) { return x.kind === 'url' ? x.url : (x.kind + ' ' + x.path); }).join('；'));
            out.push('');
          });
        });
      });
    }
    var libRules = json.rules.library || [], ruleTotal = libRules.length;
    out.push('## Library 补充规则（按用户选择顺序，1 最优先）', '');
    if (!ruleTotal) out.push('（未选择补充规则：仅按主指令执行）');
    libRules.forEach(function(r, i) {
      out.push('### 规则 ' + (i + 1) + '/' + ruleTotal + '：' + refLabel(r.ref), '',
        '- 来源：Library ' + (r.ref && r.ref.roleLabel || '规则模板') + '；ID：' + ((r.ref && r.ref.id) || '—') + '；文件：' + ((r.ref && r.ref.file) || '—'), '', r.content || '', '');
    });
    out.push('## 工作区文件清单（请一并上传实际文件）', '', json.knowledgeBase.notice, '');
    var ts = json.knowledgeBase.treeStats;
    if (ts) out.push('> 统计范围：本包列出 ' + json.knowledgeBase.files.length + ' 个勾选文件；工作目录树 ' + (ts.treeFiles || 0) + ' 个文件 / ' + (ts.treeDirs || 0) + ' 个文件夹；文件树排除 ' + (ts.excludedCount || 0) + ' 项' +
      (ts.excludedRules && ts.excludedRules.length ? '（规则：' + ts.excludedRules.join('、') + '）' : '') + (ts.limited ? '；已达 2000 项/深度上限，未全部列出' : '') + '。交付时另排除 .git/.env/node_modules 与 exports/。', '');
    json.knowledgeBase.files.forEach(function(f) { out.push('- ' + f.path + (f.size != null ? '（' + f.size + ' bytes）' : '')); });
    out.push('');
    // P2b：Module 附录由片段模板渲染（page.md）；旧归档（无 md）仍按旧一行格式渲染。
    (json.summaries && json.summaries.modules || []).forEach(function(m) {
      if (m && typeof m.md === 'string' && m.md.trim()) { out.push(m.md.replace(/\s+$/, ''), ''); return; }
      out.push('## ' + (m.mode === 'chapter' ? 'Module 专题章（放在原树章之后）' : 'Module 专题汇总（附录）') + '：' + m.module, '', '- 关联节点：' + (m.nodeIds || []).length + '；状态：' + JSON.stringify(m.statusCounts) + '；主线：' + m.mainlineCount + '；超期：' + m.overdueCount, '- 结论：' + (m.conclusion || '{{待补}}'), '');
    });
    json.summaries.progress.forEach(function(s) { out = out.concat(renderSummary(s), ['']); });
    // P3 / P3-3：md 只保留阻断/提示摘要；完整结构化诊断（code/severity/message/nodeId）在 JSON。
    out.push('## 诊断与待补', '');
    var sevOf = function(d) { return d.severity || (d.blocking ? 'blocking' : 'warning'); };
    var summaryOf = function(list) {
      var counts = {}, order = [];
      list.forEach(function(d) { if (!counts[d.code]) { counts[d.code] = { n: 0, sample: d.message }; order.push(d.code); } counts[d.code].n++; });
      return order.map(function(c) { return c + (counts[c].n > 1 ? '×' + counts[c].n : '') + '：' + counts[c].sample; }).join('；');
    };
    var blocks = json.diagnostics.filter(function(d) { return sevOf(d) === 'blocking'; });
    var warns = json.diagnostics.filter(function(d) { return sevOf(d) === 'warning'; });
    var infos = json.diagnostics.filter(function(d) { return sevOf(d) === 'info'; });
    if (!json.diagnostics.length) out.push('（无诊断）');
    else {
      if (blocks.length) out.push('- 阻断 ' + blocks.length + ' 项：' + summaryOf(blocks));
      if (warns.length) out.push('- 提示 ' + warns.length + ' 项：' + summaryOf(warns));
      if (infos.length) out.push('- 信息 ' + infos.length + ' 项：' + summaryOf(infos));
      out.push('- 完整诊断（code/severity/message/节点定位）见同名 JSON 的 diagnostics 字段。');
    }
    // 2026-12-27 批次 3（③ M2）：L1 VCSOP 生成信息（自动、可靠）+ L2 要求大模型在 a 文末追加“附录 D：生成信息”。
    // 统一加在渲染最后（不在模板里）：所有模板组合都生效，也不与用户可编辑的模板冲突。
    var gb = json.bundle || {};
    var gTv = genInfo(gb.toolVersion) || '未知', gMh = genInfo(gb.modelHint);
    out.push('', '## 生成信息（VCSOP 自动附加）', '',
      '- 工具：VCSOP ' + gTv + '（Prompt → 生成 Deck 全量内容提示词）',
      '- 生成时间：' + asOfText(asOf),
      '- 指定模型：' + (gMh || '未指定') + '（大模型在附录 D 中如实填写它实际使用的模型与版本）',
      '- 归档：historylog/' + (gb.mdFile || '') + ' + ' + (gb.jsonFile || ''),
      '', '## 输出要求：文末必须追加 附录 D', '',
      '生成全量内容脚本 a 时，在 a 的最末尾（若另有文末 JSON 附录，放在 JSON 代码块之后）追加下面这段（内容原样照填，尖括号处由你填写）：', '',
      '```markdown', generationInfoDraft({ modelHint: gMh, promptFile: gb.mdFile || '', toolVersion: gTv, generatedAt: asOfText(asOf),
        upstream: '无（本文件是阶段 A 提示词生成的 a，没有上游附录 D）' }), '```', '',
      '附录 D 只写生成信息，不复述正文；不得因为它删改正文内容。“实际模型”按你所知如实填写，不确定写“未知”，不得编造。');
    return out.filter(function(l, i, a) { return !(l === '' && a[i - 1] === ''); }).join('\n').replace(/\n+$/, '') + '\n';
  }
  function validateContentFramework(json) {
    var diags = [];
    if (!json || json.schema !== SCHEMA || json.kind !== 'vcsop-content-framework') diags.push(diagnostic('BAD_SCHEMA', '不是 vcsop-content-framework/1 内容框架包', '', true));
    if (!json || !json.instructions || !json.instructions.primary || !String(json.instructions.primary.content || '').trim()) diags.push(diagnostic('NO_PRIMARY', '缺少唯一主 LLM 指令模板', '', true));
    if (json && json.instructions && Array.isArray(json.instructions)) diags.push(diagnostic('BAD_PRIMARY', '主指令只能是一个对象', '', true));
    if (json && json.instructions && json.instructions.primary && json.instructions.primary.role !== 'llmInstruction') diags.push(diagnostic('BAD_PRIMARY_ROLE', '主指令用途必须为 llmInstruction', '', true));
    // D1 回归：canonical 引用必须有 ID 与名称，防止再次输出 undefined。
    if (json && json.instructions && json.instructions.primary) {
      var pr = json.instructions.primary.ref || {};
      if (!String(pr.id || '').trim()) diags.push(diagnostic('MISSING_PRIMARY_REF', '主指令缺少模板 ID', '', true));
      if (!String(pr.title || '').trim() || String(pr.title).indexOf('undefined') >= 0) diags.push(diagnostic('BAD_PRIMARY_TITLE', '主指令缺少模板名称', '', true));
    }
    if (json && json.rules && !Array.isArray(json.rules.library)) diags.push(diagnostic('BAD_RULES', 'Library 规则必须是数组', '', true));
    (json && json.rules && json.rules.library || []).forEach(function(r, i) {
      if (!r || !r.ref || !String(r.ref.id || '').trim()) diags.push(diagnostic('MISSING_RULE_REF', '规则 ' + (i + 1) + ' 缺少模板 ID', '', true));
    });
    if (json && json.bundle && json.bundle.mdFile === json.bundle.jsonFile) diags.push(diagnostic('BAD_BUNDLE', 'md/json 文件名必须不同', '', true));
    (json && json.summaries && Array.isArray(json.summaries.modules) ? json.summaries.modules : []).forEach(function(m, i) {
      if (!m || m.mode === 'none') return;
      if (!m.template || !String(m.template.id || '').trim()) diags.push(diagnostic('MISSING_FRAGMENT_REF', 'Module 附录 ' + (i + 1) + ' 缺少片段模板引用', '', true));
      else if (typeof m.md !== 'string' || !m.md.trim()) diags.push(diagnostic('FRAGMENT_RENDER_FAILED', 'Module 附录 ' + (i + 1) + ' 缺少渲染结果', '', true));
    });
    if (!json || !json.structure || !Array.isArray(json.structure.nodes) || !json.structure.nodes.length) diags.push(diagnostic('NO_NODES', '内容框架没有节点', '', true));
    (json && json.structure && json.structure.nodes || []).forEach(function(n) {
      ['id', 'title', 'level', 'levelOrder', 'parentId', 'path', 'role', 'meta', 'body', 'journal'].forEach(function(k) { if (!(k in n)) diags.push(diagnostic('MISSING_FIELD', '节点缺少 ' + k, n.id, true)); });
      if (n.contextOnly && n.body) diags.push(diagnostic('CONTEXT_BODY', '祖先上下文不应携带正文', n.id, true));
      if (n.excludedFromContent && (n.body || (Array.isArray(n.journal) && n.journal.length))) diags.push(diagnostic('EXCLUDED_CONTENT', '取消子树不应携带正文或 Journal', n.id, true));
      if (n.cancelledBy && !n.excludedFromContent) diags.push(diagnostic('BAD_CANCELLED_BY', '取消来源节点与排除标记不一致', n.id, true));
    });
    // 2026-12-24 用户决定：阶段 B（场景配置、叙事密度、页级结构）与阶段 C（视觉、输出目标）专属字段，
    // 在阶段 A 内容框架包的任何层级都不得出现；框架相关字段只在“从框架新建导图”时使用。
    function leak(obj, where) {
      if (!obj || typeof obj !== 'object') return;
      PHASE_BC_FIELDS.forEach(function(k) { if (Object.prototype.hasOwnProperty.call(obj, k)) diags.push(diagnostic('PHASE_B_LEAK', '阶段 A 不允许字段：' + (where ? where + '.' : '') + k, where || '', true)); });
    }
    leak(json, '');
    (json && json.structure && json.structure.nodes || []).forEach(function(n) { leak(n, 'structure.' + (n && n.id || '')); });
    (json && json.summaries && Array.isArray(json.summaries.modules) ? json.summaries.modules : []).forEach(function(m, i) { leak(m, 'summaries.modules[' + i + ']'); });
    return diags;
  }
  // D9-A 交付包 README：归档 JSON + 当前渲染器生成的 md + 可选 knowledge/ 副本。
  function renderDeliveryReadme(json, info) {
    info = info || {};
    var files = info.files || (json.knowledgeBase && json.knowledgeBase.files) || [];
    var out = ['# 交付包说明：' + ((json.bundle && json.bundle.id) || ''),
      '', '> 由 VibeCodingSOP 从归档 JSON 重新生成；exports/ 可删除或重建，归档文件不会被修改。', '',
      '- 生成时间：' + asOfText(json.asOf || { iso: json.bundle && json.bundle.createdAt }) + '（交付包生成于 ' + asOfText(info.at ? asOfInfo(info.at) : null) + '）', '',
      '## 文件', '',
      '- Deck.md：给大模型的主输入（内容框架 + 执行说明 + 主指令 + 规则）。',
      '- Deck.json：同一份机器可读内容框架（归档 JSON 的副本）。',
      '- README.md：本说明。',
      '- knowledge/：用户勾选复制的工作区文件' + (info.copied ? '（本包 ' + (info.knowledgeCount || 0) + ' 个，' + (info.knowledgeBytes || 0) + ' bytes）' : '（本包未复制）') + '。',
      info.zipFile ? '- ' + info.zipFile + '：上述文件打包（store-only zip，UTF-8 文件名）。' : '',
      '', '## 上传步骤', '',
      '1. 先上传 Deck.md；若有 knowledge/，一并上传其中实际文件。',
      '2. 按 Deck.md 的“执行说明”生成后续底稿：结构、事实、范围与 C（取消）策略优先。',
      '3. 缺失事实用 {{待补}}，不得编造。', '',
      '## 知识文件清单（md 中仅路径）', ''];
    if (!files.length) out.push('（无）');
    files.forEach(function(f) { out.push('- ' + f.path + (f.size != null ? '（' + f.size + ' bytes）' : '')); });
    // P3 / P3-5：导出时排除统计（.git/.env/node_modules、exports/ 自身、非普通文件）。
    if (info.excluded) {
      out.push('', '## 导出时排除', '', '共排除 ' + (info.excluded.count || 0) + ' 项；规则：' + ((info.excluded.rules || []).join('、') || '—') + '。');
      (info.excluded.sample || []).forEach(function(p) { out.push('- ' + p); });
      if ((info.excluded.count || 0) > (info.excluded.sample || []).length) out.push('- …（仅列出前 ' + (info.excluded.sample || []).length + ' 项）');
    }
    out.push('', '## 来源', '', '- 主指令：' + refLabel((json.instructions && json.instructions.primary && json.instructions.primary.ref) || {}),
      '- 规则：' + ((json.rules && json.rules.library || []).map(function(r, i) { return (i + 1) + '. ' + refLabel(r.ref); }).join('；') || '无'),
      '- 归档：historylog/' + ((json.bundle && json.bundle.mdFile) || '') + ' + ' + ((json.bundle && json.bundle.jsonFile) || ''), '');
    return out.filter(function(l, i, a) { return !(l === '' && a[i - 1] === ''); }).join('\n').replace(/\n+$/, '') + '\n';
  }
  function genInfo(v) { return String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').trim(); }
  // 附录 D 草案（Prompt 页的 a 与 DeckScript 的 b 共用同一格式；deckscript-generate.js 内有同格式副本，修改时同步）
  function generationInfoDraft(o) {
    o = o || {};
    return ['## 附录 D：生成信息（VCSOP 追溯用）',
      '- 指定模型：' + (genInfo(o.modelHint) || '未指定'),
      '- 实际模型：<你所使用的模型名称与版本，按你所知如实填写；不确定写“未知”，不得编造>',
      '- 生成日期：<YYYY-MM-DD>',
      '- 提示词：' + genInfo(o.promptFile || '') + '，由 VCSOP ' + genInfo(o.toolVersion || '未知') + ' 生成于 ' + genInfo(o.generatedAt || ''),
      '- 上游：' + genInfo(o.upstream || '无')].join('\n');
  }
  return { SCHEMA: SCHEMA, normalizeDeckRole: normalizeDeckRole, deckRoleLabel: deckRoleLabel, utf8Bytes: utf8Bytes, stableStringify: stableStringify,
    collectTreeSnapshot: collectTreeSnapshot, buildModuleSummaries: buildModuleSummaries, buildProgressSummaries: buildProgressSummaries, collectDiagnostics: collectDiagnostics,
    deckFileNames: deckFileNames, buildContentFramework: buildContentFramework, renderContentFrameworkMd: renderContentFrameworkMd, validateContentFramework: validateContentFramework,
    generationInfoDraft: generationInfoDraft,
    renderDeliveryReadme: renderDeliveryReadme,
    FRAGMENT_KINDS: FRAGMENT_KINDS, normalizeFragmentKind: normalizeFragmentKind, fragmentKindLabel: fragmentKindLabel,
    DEFAULT_FRAGMENTS: DEFAULT_FRAGMENTS, FRAGMENT_VARIABLES: FRAGMENT_VARIABLES, fragmentVariableHelp: fragmentVariableHelp,
    renderFragment: renderFragment, buildModuleData: buildModuleData, buildModulePages: buildModulePages,
    fragmentLabel: fragmentLabel, versionText: versionText,
    templateRef: templateRef, refLabel: refLabel, taskPositioning: taskPositioning, TASK_STATEMENTS: TASK_STATEMENTS,
    overdueFor: overdueFor, hasBlocking: hasBlocking, limits: { rulesWarn: RULE_WARN, rulesMax: RULE_MAX, deckWarn: DECK_WARN, deckMax: DECK_MAX },
    // P3：工期口径、生成时间/时区、范围声明、诊断分级、片段内置对照。
    estimateFor: estimateFor, asOfInfo: asOfInfo, asOfText: asOfText, scopeLabel: scopeLabel,
    fragmentBuiltinState: fragmentBuiltinState, fragmentBuiltinById: fragmentBuiltinById,
    DIAGNOSTIC_INFO_CODES: DIAGNOSTIC_INFO_CODES, knowledgeTreeStats: knowledgeTreeStats,
    PHASE_BC_FIELDS: PHASE_BC_FIELDS };
});
