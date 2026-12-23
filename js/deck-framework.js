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
  var DECK_WARN = 1024 * 1024, DECK_MAX = 4 * 1024 * 1024;

  function normalizeDeckRole(value) {
    var v = String(value == null ? '' : value).trim();
    if (v === 'llmInstruction' || v === 'rule' || v === 'general') return v;
    return 'general';
  }
  function deckRoleLabel(value) {
    var v = normalizeDeckRole(value);
    return v === 'llmInstruction' ? 'LLM 指令模板' : (v === 'rule' ? '规则模板' : '一般模板');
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
  function metaFor(node) {
    var view = parseView(node);
    var derived = view.meta && typeof view.meta === 'object' ? view.meta : view;
    var out = {};
    META_KEYS.forEach(function(k) {
      var v = node && node[k] != null && node[k] !== '' ? node[k] : derived[k];
      if (v == null) v = k === 'priority' ? '2️⃣' : (k === 'status' ? 'N' : (k === 'type' ? 'R' : (k === 'estDays' ? '0' : (k === 'mainline' ? '🟢' : ''))));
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
  function overdueFor(meta, now) {
    var created = Date.parse(meta.created || '');
    var days = Number(meta.estDays);
    if (!isFinite(created) || !isFinite(days) || days < 0 || String(meta.estDays).trim() === '') {
      return { known: false, overdueDays: 0 };
    }
    var diff = (Number(now) || Date.now()) - (created + days * dayMs());
    return { known: true, overdueDays: diff > 0 ? Math.floor(diff / dayMs()) : 0 };
  }
  function priorityRank(v) {
    var m = String(v || '').match(/[1-5]/);
    return m ? Number(m[0]) : 3;
  }
  function isMainline(v) { return v === true || v === 'true' || v === '🟢' || v === 'yes'; }
  function isCancelled(meta) { return String(meta.status || '').toUpperCase() === 'C'; }
  function diagnostic(code, message, nodeId, blocking) {
    return { code: code, message: message, nodeId: nodeId || '', blocking: !!blocking };
  }
  function hasBlocking(diagnostics) { return (diagnostics || []).some(function(d) { return d.blocking; }); }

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
    var result = { nodes: [], diagnostics: [], scope: { selectedIds: [], rootIds: [], contextCount: 0, total: 0, contentTotal: 0, cancelledCount: 0, cancelledContextCount: 0, cancelledExcludedCount: 0 }, rootTitle: '' };
    if (!tree || typeof tree !== 'object') {
      result.error = 'NO_TREE';
      result.diagnostics.push(diagnostic('NO_TREE', '没有可用的思维导图', '', true));
      return result;
    }
    if (tree.parseError || tree.parseErrors) result.diagnostics.push(diagnostic('PARSE_ERROR', '导图存在格式错误，禁止生成；请先在外部编辑器修复', tree.id, true));
    var idx = buildIndex(tree);
    result.diagnostics = result.diagnostics.concat(idx.diagnostics);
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
      result.nodes.push({
        id: String(node.id), title: title, level: r.level, levelOrder: r.levelOrder,
        parentId: r.parentId ? String(r.parentId) : null, path: r.path.slice(), role: roleFor(r.level, meta.type),
        meta: meta, body: body, journal: excludedFromContent ? [] : (Array.isArray(node.journal) ? node.journal.slice() : []),
        contextOnly: contextOnly, cancelled: cancelled, cancelledBy: r.cancelledBy,
        excludedFromContent: excludedFromContent, selected: !contextOnly
      });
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
    var map = {}, order = [];
    activeNodes(snapshot, false).forEach(function(n) {
      var m = String(n.meta.module || '').trim();
      if (!m) return;
      if (!map[m]) { map[m] = { module: m, mode: mode, nodeIds: [], titles: [], statusCounts: {}, mainlineCount: 0, overdueCount: 0, conclusion: '{{待补}}' }; order.push(m); }
      var s = map[m]; s.nodeIds.push(n.id); s.titles.push(n.title);
      s.statusCounts[n.meta.status] = (s.statusCounts[n.meta.status] || 0) + 1;
      if (isMainline(n.meta.mainline)) s.mainlineCount++;
      if (overdueFor(n.meta, now).overdueDays > 0) s.overdueCount++;
    });
    return order.map(function(m) { return map[m]; });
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
  function bundleIdFor(at, random) {
    var d = new Date(at || Date.now());
    return 'deck-' + d.getTime() + '-' + String(random || Math.random().toString(36).slice(2, 10)).replace(/[^a-z0-9]/gi, '');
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
    return { mode: 'draft-from-framework', title: '输入框架 → 按主指令生成后续底稿',
      statements: TASK_STATEMENTS.slice(),
      scope: { selected: (scope.selectedIds || []).length, total: scope.total || 0, context: scope.contextCount || 0, cancelled: scope.cancelledCount || 0 },
      primary: primary ? refLabel(primary.ref) : '', rules: (rules || []).map(function(r) { return refLabel(r.ref); }) };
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
    var json = {
      schema: SCHEMA, kind: 'vcsop-content-framework', version: 1,
      bundle: { id: input.bundleId || bundleIdFor(at, input.random), createdAt: new Date(at).toISOString(), mdFile: names.mdFile, jsonFile: names.jsonFile,
        sourceHash: fnv1a(stableStringify({ nodes: snapshot.nodes, primary: primary, rules: canonicalRules })) },
      contract: { structureImmutable: true, factsImmutable: true, treeOrder: 'children', cancelledPolicy: 'exclude-whole-subtree', priority: ['structure', 'facts', 'metadata', 'instruction', 'libraryRules', 'knowledge'] },
      taskPositioning: taskPositioning(snapshot.scope, primary, canonicalRules),
      scope: snapshot.scope, structure: { nodes: snapshot.nodes },
      instructions: { primary: primary },
      rules: { library: canonicalRules },
      knowledgeBase: { mode: 'file-list', files: (input.workspace && input.workspace.files || []).map(function(f) {
        if (typeof f === 'string') return { path: f };
        var file = { path: f.path };
        if (f.size != null) file.size = f.size;
        if (f.type != null) file.type = f.type;
        return file;
      }),
        notice: '大模型无法访问本地文件；请随本包一并上传这些实际文件。清单不等于已读取正文。' },
      summaries: { modules: buildModuleSummaries(snapshot, input.moduleMode, at), progress: buildProgressSummaries(snapshot, at) },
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
    if (tp.scope) out.push('声明范围：选中 ' + tp.scope.selected + ' 个节点，输出 ' + tp.scope.total + ' 个节点，祖先上下文 ' + tp.scope.context + ' 个，C（取消）' + tp.scope.cancelled + ' 个（整棵子树不进入正文）。', '');
    out = out.concat(['## 来源与结构契约', '',
      '- bundleId：' + json.bundle.id, '- 创建时间：' + json.bundle.createdAt, '- 结构顺序：children 原始顺序；Level/LevelOrder 不可重排',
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
      if (n.contextOnly) out.push('> 祖先上下文：仅用于定位，不携带正文');
      else if (n.excludedFromContent) out.push('> 已取消子树：不进入正文、Journal、汇总与行动项，仅保留结构用于定位');
      else {
        if (n.body) out.push('', n.body);
        if (n.journal && n.journal.length) out.push('', 'Journal：' + n.journal.join(' '));
      }
      out.push('');
    });
    var libRules = json.rules.library || [], ruleTotal = libRules.length;
    out.push('## Library 补充规则（按用户选择顺序，1 最优先）', '');
    if (!ruleTotal) out.push('（未选择补充规则：仅按主指令执行）');
    libRules.forEach(function(r, i) {
      out.push('### 规则 ' + (i + 1) + '/' + ruleTotal + '：' + refLabel(r.ref), '',
        '- 来源：Library ' + (r.ref && r.ref.roleLabel || '规则模板') + '；ID：' + ((r.ref && r.ref.id) || '—') + '；文件：' + ((r.ref && r.ref.file) || '—'), '', r.content || '', '');
    });
    out.push('## 工作区文件清单（请一并上传实际文件）', '', json.knowledgeBase.notice, '');
    json.knowledgeBase.files.forEach(function(f) { out.push('- ' + f.path + (f.size != null ? '（' + f.size + ' bytes）' : '')); });
    out.push('');
    json.summaries.modules.forEach(function(m) {
      out.push('## ' + (m.mode === 'chapter' ? 'Module 专题章（放在原树章之后）' : 'Module 专题汇总（附录）') + '：' + m.module, '', '- 关联节点：' + m.nodeIds.length + '；状态：' + JSON.stringify(m.statusCounts) + '；主线：' + m.mainlineCount + '；超期：' + m.overdueCount, '- 结论：' + m.conclusion, '');
    });
    json.summaries.progress.forEach(function(s) { out = out.concat(renderSummary(s), ['']); });
    out.push('## 诊断与待补', '');
    if (!json.diagnostics.length) out.push('（无诊断）');
    json.diagnostics.forEach(function(d) { out.push('- [' + d.code + '] ' + d.message); });
    return out.join('\n') + '\n';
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
    if (!json || !json.structure || !Array.isArray(json.structure.nodes) || !json.structure.nodes.length) diags.push(diagnostic('NO_NODES', '内容框架没有节点', '', true));
    (json && json.structure && json.structure.nodes || []).forEach(function(n) {
      ['id', 'title', 'level', 'levelOrder', 'parentId', 'path', 'role', 'meta', 'body', 'journal'].forEach(function(k) { if (!(k in n)) diags.push(diagnostic('MISSING_FIELD', '节点缺少 ' + k, n.id, true)); });
      if (n.contextOnly && n.body) diags.push(diagnostic('CONTEXT_BODY', '祖先上下文不应携带正文', n.id, true));
      if (n.excludedFromContent && (n.body || (Array.isArray(n.journal) && n.journal.length))) diags.push(diagnostic('EXCLUDED_CONTENT', '取消子树不应携带正文或 Journal', n.id, true));
      if (n.cancelledBy && !n.excludedFromContent) diags.push(diagnostic('BAD_CANCELLED_BY', '取消来源节点与排除标记不一致', n.id, true));
    });
    ['frameworks', 'frameworkRules', 'brief', 'narrative', 'readingMode', 'slideBudget', 'slideRole', 'layout', 'rel'].forEach(function(k) { if (json && k in json) diags.push(diagnostic('PHASE_B_LEAK', '阶段 A 不允许字段：' + k, '', true)); });
    return diags;
  }
  // D9-A 交付包 README：归档 JSON + 当前渲染器生成的 md + 可选 knowledge/ 副本。
  function renderDeliveryReadme(json, info) {
    info = info || {};
    var files = info.files || (json.knowledgeBase && json.knowledgeBase.files) || [];
    var out = ['# 交付包说明：' + ((json.bundle && json.bundle.id) || ''),
      '', '> 由 VibeCodingSOP 从归档 JSON 重新生成；exports/ 可删除或重建，归档文件不会被修改。', '',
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
    out.push('', '## 来源', '', '- 主指令：' + refLabel((json.instructions && json.instructions.primary && json.instructions.primary.ref) || {}),
      '- 规则：' + ((json.rules && json.rules.library || []).map(function(r, i) { return (i + 1) + '. ' + refLabel(r.ref); }).join('；') || '无'),
      '- 归档：historylog/' + ((json.bundle && json.bundle.mdFile) || '') + ' + ' + ((json.bundle && json.bundle.jsonFile) || ''), '');
    return out.filter(function(l, i, a) { return !(l === '' && a[i - 1] === ''); }).join('\n').replace(/\n+$/, '') + '\n';
  }
  return { SCHEMA: SCHEMA, normalizeDeckRole: normalizeDeckRole, deckRoleLabel: deckRoleLabel, utf8Bytes: utf8Bytes, stableStringify: stableStringify,
    collectTreeSnapshot: collectTreeSnapshot, buildModuleSummaries: buildModuleSummaries, buildProgressSummaries: buildProgressSummaries, collectDiagnostics: collectDiagnostics,
    deckFileNames: deckFileNames, buildContentFramework: buildContentFramework, renderContentFrameworkMd: renderContentFrameworkMd, validateContentFramework: validateContentFramework,
    renderDeliveryReadme: renderDeliveryReadme,
    templateRef: templateRef, refLabel: refLabel, taskPositioning: taskPositioning, TASK_STATEMENTS: TASK_STATEMENTS,
    overdueFor: overdueFor, hasBlocking: hasBlocking, limits: { rulesWarn: RULE_WARN, rulesMax: RULE_MAX, deckWarn: DECK_WARN, deckMax: DECK_MAX } };
});
