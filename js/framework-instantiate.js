/* 框架资产 → v2 单根 todo 树（UMD；浏览器与 Node 共用）。不改框架源资产。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./parser.js'));
  } else root.VCSOPFrameworkInstantiate = factory(root.VCSOPParser);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (parser) {
  'use strict';
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function text(v) { return typeof v === 'string' ? v.trim() : ''; }
  function diag(code, message, blocking) { return { code: code, message: message, blocking: !!blocking }; }
  function fnv(textValue) {
    var h = 0x811c9dc5;
    textValue = String(textValue || '');
    for (var i = 0; i < textValue.length; i++) { h ^= textValue.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return 'fnv1a-' + ('00000000' + h.toString(16)).slice(-8);
  }
  function normalizeName(s) {
    return String(s || '').normalize('NFKC').replace(/\.md$/i, '').trim().toLowerCase();
  }
  function cleanFileName(s) {
    s = String(s || '').replace(/\.md$/i, '').replace(/[\x00-\x1f\x7f\/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
    s = s.replace(/^[.\s]+|[.\s]+$/g, '');
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(s)) s = s.replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?=\.|$)/i, '$1_');
    if (s.length > 100) s = s.slice(0, 100);
    return s;
  }
  function cleanTitle(s) { return String(s || '').replace(/\r?\n/g, ' ').replace(/[ \t]#+[ \t]*$/, '').trim(); }
  function validateFrameworkAsset(framework) {
    var out = [];
    if (!framework || typeof framework !== 'object') return [diag('BAD_FRAMEWORK', '框架 JSON 必须是对象', true)];
    if (framework.schema !== 'vcsop-framework/1') out.push(diag('BAD_SCHEMA', '框架 schema 必须为 vcsop-framework/1', true));
    if (!text(framework.id)) out.push(diag('NO_ID', '框架缺少 id', true));
    if (!framework.skeleton || typeof framework.skeleton !== 'object') out.push(diag('NO_SKELETON', '框架缺少 skeleton', true));
    var keys = {};
    function walk(n, depth, path) {
      if (!n || typeof n !== 'object') { out.push(diag('BAD_NODE', '骨架节点必须是对象：' + path, true)); return; }
      if (!text(n.title)) out.push(diag('NO_TITLE', '骨架节点标题为空：' + path, true));
      if (n.type != null && ['R', 'F', 'P'].indexOf(n.type) < 0) out.push(diag('BAD_TYPE', '未知节点类型：' + path, true));
      // 只有根的直接子节点是“章 key”；子孙节点保留自己的 key，不参与章去重。
      if (depth === 1 && n.key) {
        if (keys[n.key]) out.push(diag('DUP_KEY', '章 key 重复：' + n.key, true));
        keys[n.key] = true;
      }
      if (depth > 5) out.push(diag('TOO_DEEP', '骨架超过 v2 六层深度：' + path, true));
      if (n.children != null && !Array.isArray(n.children)) out.push(diag('BAD_CHILDREN', 'children 必须是数组：' + path, true));
      (Array.isArray(n.children) ? n.children : []).forEach(function(c, i) { walk(c, depth + 1, path + ' / ' + i); });
    }
    if (framework.skeleton) walk(framework.skeleton, 0, '根');
    if (framework.variants != null && !Array.isArray(framework.variants)) out.push(diag('BAD_VARIANTS', 'variants 必须是数组', true));
    var variantIds = {};
    (Array.isArray(framework.variants) ? framework.variants : []).forEach(function(v) {
      if (!v || !text(v.id)) out.push(diag('BAD_VARIANT', '变体缺少 id', true));
      else if (variantIds[v.id]) out.push(diag('DUP_VARIANT', '变体 id 重复：' + v.id, true));
      else variantIds[v.id] = true;
      if (!Array.isArray(v.include)) out.push(diag('BAD_INCLUDE', '变体 include 必须是章 key 数组：' + (v.id || ''), true));
      (v && Array.isArray(v.include) ? v.include : []).forEach(function(k) { if (!keys[k]) out.push(diag('UNKNOWN_INCLUDE', '变体引用了不存在的章 key：' + k, false)); });
    });
    if (!out.some(function(d) { return d.blocking; })) {
      var v = parser.validateNodeV2(framework.skeleton, { allowMissingId: true });
      if (!v.ok) out.push(diag('PARSER_INVALID', v.errors.join('；'), true));
    }
    return out;
  }
  function selectVariantSkeleton(framework, variantId) {
    if (!framework || !framework.skeleton) throw new Error('框架缺少骨架');
    var variants = Array.isArray(framework.variants) ? framework.variants : [];
    var variant = null;
    if (variantId != null && variantId !== '') {
      variant = variants.filter(function(v) { return v.id === variantId; })[0];
      if (!variant) throw new Error('未知框架变体：' + variantId);
    }
    var skeleton = clone(framework.skeleton);
    if (!variant) return { skeleton: skeleton, variant: null };
    var include = new Set(variant.include || []);
    skeleton.children = (skeleton.children || []).filter(function(ch) { return include.has(ch.key); }).map(clone);
    return { skeleton: skeleton, variant: variant };
  }
  function chapterKeys(skeleton) { return (skeleton && skeleton.children || []).map(function(c) { return c.key; }).filter(Boolean); }
  function countNodes(node) {
    if (!node) return { nodes: 0, chapters: 0, optional: 0 };
    var out = { nodes: 1, chapters: 0, optional: 0 };
    (node.children || []).forEach(function(c) { var s = countNodes(c); out.nodes += s.nodes; out.chapters += s.chapters; out.optional += s.optional; });
    return out;
  }
  function buildFrameworkFileName(framework, variant, overrideName, existingNames) {
    framework = framework || {};
    var base = cleanFileName(String(text(framework.name) || text(framework.id) || '框架'));
    var suffix = variant ? cleanFileName(text(variant.name) || text(variant.id)) : '完整骨架';
    var requested = overrideName != null && String(overrideName).trim() ? cleanFileName(overrideName) : (base + '-' + suffix);
    if (!requested) return { fileName: '', conflict: true, error: '文件名不能为空' };
    if (/[\/\\]/.test(String(overrideName || ''))) return { fileName: requested, conflict: true, error: '文件名不能包含路径分隔符' };
    var fileName = requested + '.md';
    var names = existingNames instanceof Set ? existingNames : new Set(Array.isArray(existingNames) ? existingNames : []);
    var conflict = Array.from(names).some(function(n) { return normalizeName(n) === normalizeName(fileName); });
    return { fileName: fileName, conflict: conflict, error: conflict ? '同名文件已存在，请改名；不会覆盖或自动加序号' : '' };
  }
  function makeUuid() {
    if (typeof crypto !== 'undefined' && crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    var bytes = [];
    if (typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function') bytes = Array.from(crypto.getRandomValues(new Uint8Array(16)));
    else for (var j = 0; j < 16; j++) bytes.push(Math.floor(Math.random() * 256));
    bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
    var hex = bytes.map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
  }
  function hintBody(node, optional) {
    var lines = [];
    if (node.hint) lines.push('> 任务说明：' + String(node.hint).replace(/\r?\n/g, '\n> '));
    if (node.example) lines.push('> 填写示例：' + String(node.example).replace(/\r?\n/g, '\n> '));
    if (optional || node.required === false) lines.push('> 可选：没有内容可删除此节点。');
    return lines.join('\n> \n');
  }
  function instantiateFramework(framework, variantId, options) {
    options = options || {};
    var diagnostics = validateFrameworkAsset(framework);
    var result = { document: null, diagnostics: diagnostics, fileName: '', conflict: false, variant: null, source: null };
    if (diagnostics.some(function(d) { return d.blocking; })) return result;
    var chosen;
    try { chosen = selectVariantSkeleton(framework, variantId); } catch (e) { result.diagnostics.push(diag('VARIANT', e.message, true)); return result; }
    result.variant = chosen.variant;
    var at = options.at || Date.now(), uuidFn = options.uuid || makeUuid, seq = 0;
    var created = new Date(at).toISOString();
    var source = { frameworkId: framework.id, name: framework.name || framework.id, variantId: chosen.variant ? chosen.variant.id : '', variantName: chosen.variant ? chosen.variant.name : '完整骨架',
      assetHash: fnv(JSON.stringify(framework)), qualityChecks: (framework.qualityChecks || []).map(function(q) { return typeof q === 'string' ? q : (q.title || q.check || JSON.stringify(q)); }) };
    result.source = source;
    var quality = ['> 框架来源：' + source.name + '（' + framework.id + '）', '> 变体：' + source.variantName, '> 资产 hash：' + source.assetHash, '> 本框架是任务起点；hint/example 为填写提示，完成后可删除引用块。'];
    if (source.qualityChecks.length) quality = quality.concat(['', '## 框架质量检查', ''].concat(source.qualityChecks.map(function(q) { return '- ' + q; })));
    function convert(node, depth, parentOptional) {
      var childArray = Array.isArray(node.children) ? node.children : [];
      var optional = parentOptional || childArray.length === 0;
      var doc = {
        schema: 2, id: uuidFn(seq++, depth), title: cleanTitle(node.title) || '未命名任务',
        type: depth === 0 ? 'R' : (['R', 'F', 'P'].indexOf(node.type) >= 0 ? node.type : 'F'),
        priority: '2️⃣', status: 'N', mainline: '🟢', estDays: '0', module: '', created: created,
        body: hintBody(node, optional), journal: [], children: childArray.map(function(c) { return convert(c, depth + 1, parentOptional || node.required === false); })
      };
      if (depth === 0) doc.body = (doc.body ? doc.body + '\n\n' : '') + quality.join('\n');
      if (depth === 0) {
        var optionalChildren = childArray.filter(function(c) { return c.required === false; }).map(function(c) { return c.title; });
        if (optionalChildren.length) doc.body += '\n\n> 可选章（没有内容可删除）：' + optionalChildren.join('、');
      }
      return doc;
    }
    try {
      var raw = convert(chosen.skeleton, 0, false);
      var normalized = parser.normalizeNodeV2(raw);
      var check = parser.validateNodeV2(normalized.node);
      if (!check.ok) throw new Error(check.errors.join('；'));
      result.document = normalized.node;
      result.serialized = parser.serializeDocument(normalized.node);
      result.diagnostics = result.diagnostics.concat(check.warnings.map(function(w) { return diag('PARSER_WARNING', w, false); }));
    } catch (e) { result.document = null; result.diagnostics.push(diag('INSTANTIATE_FAILED', e.message, true)); }
    var named = buildFrameworkFileName(framework, chosen.variant, options.fileName, options.existingNames);
    result.fileName = named.fileName; result.conflict = named.conflict;
    if (named.error) result.diagnostics.push(diag('FILE_NAME', named.error, true));
    return result;
  }
  return { validateFrameworkAsset: validateFrameworkAsset, selectVariantSkeleton: selectVariantSkeleton, instantiateFramework: instantiateFramework,
    buildFrameworkFileName: buildFrameworkFileName, chapterKeys: chapterKeys, countNodes: countNodes, makeUuid: makeUuid };
});
