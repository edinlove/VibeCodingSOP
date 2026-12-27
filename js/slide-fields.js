// 2026-12-27 第 7 批（C-4 C 按字段编辑）：field op（set / insert / remove / layout）的应用、diff 与版式规则。
// 纯函数、CommonJS（Node 端与测试直接执行），不读写文件。
// 原则：data/slide.json 保存“生成时的内容”（base，不可变）；用户在抽屉里的修改由 diffSlide(base, draft) 得到 field op，
// 存入 data/edits.json 的 fieldOps；预览/重建时 finalize(base, fieldOps) 重放得到有效 slide（effective），再交给渲染器。
// 版式（用户决策 A+B+C）：auto = 按内容自动重算（默认）；lock = 锁定保存时的版式；manual = 同族版式中手动选择。
(function () {
  'use strict';
  const SlideJson = require('./slide-json.js');
  const L = require('./slide-layouts.js');
  const SCHEMA = 'vcsop-slide-fieldop/1';
  const TEXT_MAX = 5000;
  const FIELD_MAX = 1000;
  const ITEMS_MAX = 30;
  const OPS_MAX = 4000;
  const TYPES = SlideJson.TYPES;
  const LAYOUTS = SlideJson.LAYOUTS;
  const FAMILY = {
    'cards': 'cards', 'three-column': 'cards', 'two-column': 'cards', 'bullets': 'cards',
    'kpi-grid': 'kpi', 'stat-highlight': 'kpi',
    'comparison': 'compare', 'pros-cons': 'compare',
    'timeline': 'steps', 'process-steps': 'steps',
    'big-quote': 'quote'
  };
  const FAMILY_LAYOUTS = {
    cards: ['cards', 'two-column', 'three-column', 'bullets'],
    kpi: ['kpi-grid', 'stat-highlight'],
    compare: ['comparison', 'pros-cons'],
    steps: ['timeline', 'process-steps'],
    quote: ['big-quote']
  };
  // 每页各版式能“舒服”放下的条目上限（超出只给溢出警告，不阻断；锁定版式时尤其常见）
  const CAPACITY = {
    'cards': 6, 'three-column': 3, 'two-column': 6, 'bullets': 8,
    'kpi-grid': 4, 'stat-highlight': 3, 'comparison': 8, 'pros-cons': 8,
    'timeline': 6, 'process-steps': 6, 'big-quote': 1
  };
  // 各类型页可编辑的字段（与 slide.html 抽屉表单一致）
  const EDITABLE = {
    cover: ['title', 'subtitle', 'bullets', 'notes'],
    contents: ['title', 'bullets', 'notes'],
    section: ['title', 'bullets', 'notes'],
    content: ['title', 'section', 'keyMessage', 'bullets', 'kpis', 'compare', 'timeline', 'steps', 'notes'],
    closing: ['title', 'bullets', 'notes']
  };
  const SUBKEYS = {
    kpis: ['label', 'value', 'delta', 'status', 'source'],
    timeline: ['when', 'title', 'body'],
    steps: ['when', 'title', 'body'],
    compare: ['left', 'right'],
    'compare.left': ['title', 'points'],
    'compare.right': ['title', 'points']
  };
  const BAD_KEYS = ['__proto__', 'prototype', 'constructor'];
  function err(msg, status) { const e = new Error(msg); e.status = status || 400; return e; }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function same(a, b) { return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); }
  function editableKeys(slide) {
    const t = isObj(slide) && TYPES.indexOf(slide.type) >= 0 ? slide.type : 'content';
    return EDITABLE[t] || EDITABLE.content;
  }
  function checkText(v, what) {
    if (typeof v !== 'string') throw err(what + ' 必须是字符串');
    if (v.length > TEXT_MAX) throw err(what + ' 超过 ' + TEXT_MAX + ' 字符');
    if (v.indexOf('\0') >= 0) throw err(what + ' 含非法字符');
    return v;
  }
  // 'bullets' / 'bullets[2]' / 'kpis[1].value' / 'compare.left.points[0]' → [{key}, {index}, …]
  function parsePath(p) {
    const s = String(p == null ? '' : p);
    if (!s || s.length > 80) throw err('字段路径无效：' + s);
    const segs = [];
    let i = 0;
    while (i < s.length) {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)(?:\[(\d+)\])?/.exec(s.slice(i));
      if (!m) throw err('字段路径无效：' + s);
      if (BAD_KEYS.indexOf(m[1]) >= 0) throw err('字段路径不允许：' + s);
      segs.push({ key: m[1], index: m[2] === undefined ? null : parseInt(m[2], 10) });
      i += m[0].length;
      if (i < s.length) {
        if (s[i] !== '.') throw err('字段路径无效：' + s);
        i += 1;
        if (i >= s.length) throw err('字段路径无效：' + s);
      }
    }
    return segs;
  }
  function pathKey(segs) { return segs.map(x => x.key + (x.index === null ? '' : '[' + x.index + ']')).join('.'); }
  function pathParent(segs) {
    const last = segs[segs.length - 1];
    return { parentSegs: segs.slice(0, -1), key: last.key, index: last.index };
  }
  // 解析并校验路径是否落在该页可编辑字段内
  function checkPath(slide, segs) {
    const keys = editableKeys(slide);
    const top = segs[0].key;
    if (keys.indexOf(top) < 0) throw err('该页不能修改字段：' + top);
    if (segs.length === 1) return;
    let prefix = top;
    for (let i = 1; i < segs.length; i++) {
      const seg = segs[i];
      const sub = SUBKEYS[prefix];
      if (!sub) throw err('字段路径无效：' + pathKey(segs));
      if (sub.indexOf(seg.key) < 0) throw err('字段路径无效：' + pathKey(segs));
      prefix = prefix + '.' + seg.key;
    }
    // 最后一段若是数组元素，需要路径里带下标（如 bullets[2]）
    const last = segs[segs.length - 1];
    if ((last.key === 'points' || last.key === 'bullets') && last.index === null) return; // 整个数组
    if (['kpis', 'timeline', 'steps'].indexOf(last.key) >= 0 && last.index === null) return; // 整个数组
  }
  function checkValue(segs, value) {
    const last = segs[segs.length - 1];
    const key = last.key;
    if (key === 'bullets' || key === 'points') {
      if (!Array.isArray(value)) throw err('要点必须是数组');
      if (value.length > ITEMS_MAX) throw err('每页最多 ' + ITEMS_MAX + ' 条');
      value.forEach((x, i) => checkText(x, '第 ' + (i + 1) + ' 条'));
      return;
    }
    if (key === 'kpis' || key === 'timeline' || key === 'steps') {
      if (!Array.isArray(value)) throw err(key + ' 必须是数组');
      if (value.length > ITEMS_MAX) throw err('每页最多 ' + ITEMS_MAX + ' 项');
      const subs = SUBKEYS[key];
      value.forEach((x, i) => {
        if (!isObj(x)) throw err(key + '[' + i + '] 必须是对象');
        subs.forEach(k => { if (x[k] !== undefined) checkText(x[k], key + '[' + i + '].' + k); });
      });
      return;
    }
    if (key === 'compare') {
      if (!isObj(value)) throw err('compare 必须是对象');
      ['left', 'right'].forEach(side => {
        if (value[side] === undefined) return;
        const o = value[side];
        if (!isObj(o)) throw err('compare.' + side + ' 必须是对象');
        if (o.title !== undefined) checkText(o.title, 'compare.' + side + '.title');
        if (o.points !== undefined) checkValue([{ key: 'compare', index: null }, { key: side, index: null }, { key: 'points', index: null }], arr(o.points));
      });
      return;
    }
    if (value !== null && typeof value !== 'string') throw err('字段值必须是字符串：' + key);
    if (typeof value === 'string' && value.length > TEXT_MAX) throw err('字段过长：' + key);
  }
  function getAt(root, segs) {
    let cur = root;
    for (const s of segs) {
      if (cur == null || typeof cur !== 'object') return undefined;
      if (s.index === null) cur = cur[s.key]; else cur = Array.isArray(cur[s.key]) ? cur[s.key][s.index] : undefined;
    }
    return cur;
  }
  function setAt(root, segs, value) {
    const { parentSegs, key, index } = pathParent(segs);
    const parent = getAt(root, parentSegs);
    if (!isObj(parent)) throw err('字段路径不存在：' + pathKey(parentSegs));
    if (index === null) { parent[key] = value; return; }
    if (!Array.isArray(parent[key])) throw err('字段不是数组：' + key);
    if (index > parent[key].length) throw err('位置越界：' + pathKey(segs));
    parent[key][index] = value;
  }
  function removeAt(root, segs) {
    const { parentSegs, key, index } = pathParent(segs);
    const parent = getAt(root, parentSegs);
    if (!isObj(parent)) throw err('字段路径不存在：' + pathKey(parentSegs));
    const list = index === null ? null : parent[key];
    if (!Array.isArray(list)) throw err('只能删除数组中的条目：' + pathKey(segs));
    if (index >= list.length) throw err('位置越界：' + pathKey(segs));
    list.splice(index, 1);
  }
  function insertAt(root, segs, index, value) {
    const { parentSegs, key, index: idx } = pathParent(segs);
    if (idx !== null) throw err('insert 路径不能带下标：' + pathKey(segs));
    const parent = getAt(root, parentSegs);
    if (!isObj(parent)) throw err('字段路径不存在：' + pathKey(parentSegs));
    if (!Array.isArray(parent[key])) throw err('字段不是数组：' + key);
    const at = index == null ? parent[key].length : index;
    if (!Number.isInteger(at) || at < 0 || at > parent[key].length) throw err('插入位置越界：' + key + '[' + at + ']');
    parent[key].splice(at, 0, value);
  }
  function normalizeOp(op) {
    const o = isObj(op) ? op : {};
    const slideIndex = Number(o.slideIndex);
    if (!Number.isInteger(slideIndex) || slideIndex < 0) throw err('修改条目缺少页号 slideIndex');
    const type = String(o.type || 'set');
    if (type === 'layout') {
      const mode = String(o.mode || 'auto');
      if (['auto', 'lock', 'manual'].indexOf(mode) < 0) throw err('版式模式无效：' + mode);
      const out = { type: 'layout', slideIndex: slideIndex, mode: mode, ts: Number.isFinite(o.ts) ? o.ts : 0 };
      if (mode !== 'auto') {
        const layout = String(o.layout || '');
        if (LAYOUTS.indexOf(layout) < 0) throw err('版式无效：' + layout);
        out.layout = layout;
      }
      return out;
    }
    if (['set', 'insert', 'remove'].indexOf(type) < 0) throw err('未知修改类型：' + type);
    const segs = parsePath(o.path);
    const out = { type: type, slideIndex: slideIndex, path: pathKey(segs), ts: Number.isFinite(o.ts) ? o.ts : 0 };
    if (type === 'insert') {
      if (o.index != null && (!Number.isInteger(o.index) || o.index < 0)) throw err('插入位置无效');
      out.index = o.index == null ? null : o.index;
      out.value = o.value;
    } else if (type === 'set') out.value = o.value;
    return out;
  }
  // 重放 field op：返回 { slide, warnings }
  function applyFieldOps(base, ops) {
    const list = arr(ops);
    if (list.length > OPS_MAX) throw err('修改条数超过 ' + OPS_MAX);
    const slide = clone(base);
    const warnings = [];
    list.forEach((raw, n) => {
      const op = normalizeOp(raw);
      const sl = arr(slide.slides)[op.slideIndex];
      if (!isObj(sl)) throw err('第 ' + (op.slideIndex + 1) + ' 页不存在（修改条目 #' + (n + 1) + '）');
      if (op.type === 'layout') {
        sl.layoutMode = op.mode;
        if (op.mode !== 'auto') sl.layout = op.layout;
        return;
      }
      const segs = parsePath(op.path);
      checkPath(sl, segs);
      if (op.type === 'set') {
        checkValue(segs, op.value);
        setAt(sl, segs, clone(op.value));
      } else if (op.type === 'insert') {
        checkValue(segs, [op.value]); // insert 只插入单个条目
        insertAt(sl, segs, op.index, clone(op.value));
      } else {
        removeAt(sl, segs);
      }
    });
    return { slide: slide, warnings: warnings };
  }
  // 数组 diff：相同前缀 / 后缀保留，中间部分 → 先删（下标大的先删）再插
  function diffArray(out, slideIndex, path, a, b) {
    if (same(a, b)) return;
    if (!Array.isArray(a) || !Array.isArray(b)) { out.push({ type: 'set', slideIndex: slideIndex, path: path, value: clone(b) }); return; }
    let p = 0;
    while (p < a.length && p < b.length && same(a[p], b[p])) p += 1;
    let s = 0;
    while (s < a.length - p && s < b.length - p && same(a[a.length - 1 - s], b[b.length - 1 - s])) s += 1;
    for (let i = a.length - s - 1; i >= p; i--) out.push({ type: 'remove', slideIndex: slideIndex, path: path + '[' + i + ']' });
    for (let j = p; j < b.length - s; j++) out.push({ type: 'insert', slideIndex: slideIndex, path: path, index: p + (j - p), value: clone(b[j]) });
  }
  function diffCompare(out, slideIndex, a, b) {
    if (!a && !b) return;
    if (!a || !b) { out.push({ type: 'set', slideIndex: slideIndex, path: 'compare', value: b ? clone(b) : null }); return; }
    ['left', 'right'].forEach(side => {
      const x = isObj(a[side]) ? a[side] : {}, y = isObj(b[side]) ? b[side] : {};
      if (!same(x.title, y.title)) out.push({ type: 'set', slideIndex: slideIndex, path: 'compare.' + side + '.title', value: String(y.title == null ? '' : y.title) });
      diffArray(out, slideIndex, 'compare.' + side + '.points', arr(x.points), arr(y.points));
    });
  }
  // base（生成时）与 draft（抽屉里编辑后）→ field op 列表
  function diffSlide(base, draft) {
    if (!isObj(base) || !isObj(draft)) throw err('幻灯片 JSON 无效');
    const bs = arr(base.slides), ds = arr(draft.slides);
    if (bs.length !== ds.length) throw err('页数不能增删（' + bs.length + ' → ' + ds.length + '）');
    const out = [];
    ds.forEach((d, i) => {
      const b = bs[i];
      if (!isObj(d)) throw err('第 ' + (i + 1) + ' 页无效');
      if (String(d.type || 'content') !== String(b.type || 'content')) throw err('第 ' + (i + 1) + ' 页类型不能修改');
      const keys = editableKeys(b);
      keys.forEach(key => {
        const bv = b[key], dv = d[key];
        if (key === 'bullets') { diffArray(out, i, 'bullets', arr(bv), arr(dv)); return; }
        if (key === 'kpis' || key === 'timeline' || key === 'steps') {
          if (!bv && !dv) return;
          if (!bv && arr(dv).length === 0) return;
          if (same(arr(bv), arr(dv))) return;
          // 逐项对齐（简单 diff），保持 edits.json 可读；空数组用 set 清空
          if (!arr(dv).length) { out.push({ type: 'set', slideIndex: i, path: key, value: [] }); return; }
          if (!arr(bv).length) { out.push({ type: 'set', slideIndex: i, path: key, value: clone(arr(dv)) }); return; }
          diffArray(out, i, key, arr(bv), arr(dv));
          return;
        }
        if (key === 'compare') { diffCompare(out, i, bv, dv); return; }
        if (!same(bv === undefined ? '' : bv, dv === undefined ? '' : dv)) out.push({ type: 'set', slideIndex: i, path: key, value: String(dv == null ? '' : dv) });
      });
      // 版式：draft.layoutMode 缺省 = auto
      const mode = String(d.layoutMode || 'auto');
      if (mode !== 'auto') {
        const layout = String(d.layout || b.layout || '');
        if (LAYOUTS.indexOf(layout) < 0) throw err('第 ' + (i + 1) + ' 页版式无效：' + layout);
        out.push({ type: 'layout', slideIndex: i, mode: mode, layout: layout });
      }
    });
    if (out.length > OPS_MAX) throw err('修改条数超过 ' + OPS_MAX);
    return out;
  }
  function hasDigit(v) { return /[0-9０-９]/.test(v == null ? '' : String(v)); }
  function pageMaterial(p) {
    return { bullets: arr(p.bullets).length, kpis: arr(p.kpis || p.data).filter(d => isObj(d) && hasDigit(d.value)).length, compare: !!p.compare, timeline: arr(p.timeline).filter(isObj).length, steps: arr(p.steps).filter(x => (isObj(x) && (x.title || x.body)) || String(x || '').trim()).length };
  }
  function autoDecide(p) { const d = SlideJson.decideLayout({ bullets: p.bullets, data: p.kpis || p.data, compare: p.compare, timeline: p.timeline, steps: p.steps }); return d; }
  function familyOf(layout) { return FAMILY[layout] || 'cards'; }
  // 版式规则：auto 重算（c 里“已指定”且同族的保留）/ lock 保持 op 给的版式 / manual 校验同族
  function resolveLayouts(slide, warnings) {
    const info = [];
    arr(slide.slides).forEach((p, i) => {
      if (!isObj(p)) return;
      const n = i + 1;
      if (p.type !== 'content') { info.push({ index: i, layout: '', mode: 'fixed', family: '', options: [], reason: '非内容页' }); return; }
      const auto = autoDecide(p);
      const mode = String(p.layoutMode || 'auto');
      let layout, reason;
      if (mode === 'manual' || mode === 'lock') {
        layout = String(p.layout || '');
        if (LAYOUTS.indexOf(layout) < 0) throw err('第 ' + n + ' 页版式无效：' + layout);
        reason = mode === 'lock' ? '锁定版式' : '手动选择';
        const fam = familyOf(layout), autoFam = familyOf(auto.layout);
        if (mode === 'manual' && fam !== autoFam) throw err('第 ' + n + ' 页手动版式 ' + layout + ' 与内容素材不同族（应为：' + FAMILY_LAYOUTS[autoFam].join(' / ') + '）');
        if (fam === 'compare' && !p.compare) warnings.push('第 ' + n + ' 页“' + (p.title || '') + '”选择了对比版式，但该页没有对比素材，渲染可能不完整');
        if (fam === 'kpi' && pageMaterial(p).kpis < 2) warnings.push('第 ' + n + ' 页“' + (p.title || '') + '”选择了数据版式，但带数字的数据少于 2 项');
        if (fam === 'steps' && p.timeline && arr(p.timeline).length < 2 && arr(p.steps).length < 2) warnings.push('第 ' + n + ' 页“' + (p.title || '') + '”选择了时间线 / 流程版式，但只有 ' + arr(p.timeline).length + ' 项');
        if (fam === 'quote') warnings.push('第 ' + n + ' 页“' + (p.title || '') + '”使用大引言版式，只会显示标题 / keyMessage');
        if (layout === 'bullets' && arr(p.bullets).length > 1) warnings.push('第 ' + n + ' 页“' + (p.title || '') + '”有 ' + arr(p.bullets).length + ' 条要点；部分模板（如 PKU 红）的“要点列表”只显示第 1 条，建议改用卡片 / 两栏 / 三栏');
      } else {
        if (p.layout && p.layoutReason === '已指定' && familyOf(p.layout) === familyOf(auto.layout)) { layout = p.layout; reason = '已指定（保留）'; }
        else { layout = auto.layout; reason = auto.reason; }
      }
      const cap = CAPACITY[layout] || 8;
      const count = pageMaterial(p).bullets;
      if (count > cap) warnings.push('第 ' + n + ' 页“' + (p.title || '') + '”有 ' + count + ' 条要点，' + layout + ' 版式建议不超过 ' + cap + ' 条（可能溢出）');
      p.layout = layout;
      p.layoutReason = reason;
      p.layoutMode = mode;
      info.push({ index: i, layout: layout, mode: mode, family: familyOf(auto.layout), options: FAMILY_LAYOUTS[familyOf(auto.layout)] || [], reason: reason, capacity: cap });
    });
    return info;
  }
  // 连续同族最多 2 页（与 slide-json.diversify 同规则）；locked / manual 页不换，并打断连续计数
  function diversify(slides, info, warnings) {
    let runFam = null, runLen = 0;
    arr(slides).forEach((p, i) => {
      if (!isObj(p) || p.type !== 'content') { runFam = null; runLen = 0; return; }
      if (p.layoutMode === 'lock' || p.layoutMode === 'manual') { runFam = null; runLen = 0; return; }
      const fam = familyOf(p.layout);
      if (fam === runFam) runLen += 1; else { runFam = fam; runLen = 1; }
      if (runLen <= 2) return;
      const options = { cards: ['bullets', 'two-column', 'three-column'], kpi: ['cards', 'bullets'], compare: ['two-column', 'bullets'], steps: ['process-steps', 'timeline', 'cards'], quote: ['bullets', 'cards'] }[fam] || ['bullets'];
      const m = pageMaterial(p);
      const fit = x => {
        if (fam === 'cards' || fam === 'quote') return (x === 'three-column' ? m.bullets >= 3 : x === 'two-column' ? m.bullets >= 2 : m.bullets >= 1) && x !== p.layout;
        if (fam === 'steps') return (x === 'timeline' ? arr(p.timeline).length >= 2 : x === 'process-steps' ? (arr(p.steps).length >= 2 || arr(p.timeline).length >= 2) : true) && x !== p.layout;
        return x !== p.layout;
      };
      const pick = options.filter(fit)[0];
      if (pick) {
        if (info && info[i]) { warnings.push('第 ' + (i + 1) + ' 页连续同族版式超过 2 页，已换为 ' + pick); }
        p.layout = pick;
        p.layoutReason = (p.layoutReason || '') + ' → 节奏调整';
        runFam = familyOf(pick); runLen = 1;
      } else runLen = 2;
    });
  }
  // base + field op → 有效 slide（预览 / 重建都用这个）
  function finalize(base, ops) {
    const r = applyFieldOps(base, ops);
    const slide = r.slide;
    const warnings = [];
    const info = resolveLayouts(slide, warnings);
    diversify(slide.slides, info, warnings);
    // 换版式后同步 info
    arr(slide.slides).forEach((p, i) => { if (info[i] && isObj(p)) info[i].layout = p.layout || ''; });
    const stats = SlideJson.stats(slide);
    return { slide: slide, warnings: warnings, layouts: info, stats: stats };
  }
  // 版式 op 规范化（供 diff 之外的调用）
  function layoutOp(slideIndex, mode, layout) { return normalizeOp({ type: 'layout', slideIndex: slideIndex, mode: mode, layout: layout }); }
  module.exports = {
    SCHEMA: SCHEMA, TEXT_MAX: TEXT_MAX, ITEMS_MAX: ITEMS_MAX, OPS_MAX: OPS_MAX, EDITABLE: EDITABLE, FAMILY: FAMILY, FAMILY_LAYOUTS: FAMILY_LAYOUTS, CAPACITY: CAPACITY,
    parsePath: parsePath, normalizeOp: normalizeOp, applyFieldOps: applyFieldOps, diffSlide: diffSlide, finalize: finalize,
    resolveLayouts: resolveLayouts, diversify: diversify, familyOf: familyOf, layoutOp: layoutOp, clone: clone
  };
})();
