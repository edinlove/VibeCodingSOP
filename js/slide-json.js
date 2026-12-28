// 2026-12-25 阶段 C（Slide）：vcsop-slide-json/1（通用幻灯片 JSON）构建、校验、布局判定与节奏调整。
// 参考 pkuppt src/schema 与 src/renderer/diversify.py 的逻辑重写（不复制 Python，pkuppt 无许可证）。CommonJS。
(function () {
  'use strict';
  const L = require('./slide-layouts');
  const SLIDE_SCHEMA = 'vcsop-slide-json/1';
  const TYPES = ['cover', 'contents', 'section', 'content', 'closing'];
  const LAYOUTS = ['cards', 'bullets', 'two-column', 'three-column', 'kpi-grid', 'stat-highlight', 'comparison', 'pros-cons', 'big-quote', 'timeline', 'process-steps'];
  const DIGIT_RE = /[0-9０-９]/;
  function s(v) { return v === null || v === undefined ? '' : String(v); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }
  function trim(v) { return s(v).trim(); }
  function hasDigit(v) { return DIGIT_RE.test(s(v)); }

  // 布局判定：只用 c 里真实存在的素材；数字必须来自 c（kpis 需含数字，否则 kpi-grid 会被渲染器降级为卡片）。
  function decideLayout(page) {
    const p = obj(page) || {};
    const bullets = arr(p.bullets);
    const kpis = arr(p.data).filter(function (d) { return obj(d) && hasDigit(d.value); });
    const cmp = obj(p.compare);
    const hasCmp = cmp && ((obj(cmp.left) && arr(cmp.left.points).length) || (obj(cmp.right) && arr(cmp.right.points).length));
    const timeline = arr(p.timeline).filter(obj);
    const steps = arr(p.steps).filter(function (x) { return trim(x); });
    if (kpis.length >= 3) return { layout: 'kpi-grid', reason: '数据 ' + kpis.length + ' 项' };
    if (hasCmp) return { layout: 'comparison', reason: '对比素材' };
    if (timeline.length >= 2) return { layout: 'timeline', reason: '时间线 ' + timeline.length + ' 项' };
    if (steps.length >= 2) return { layout: 'process-steps', reason: '流程 ' + steps.length + ' 步' };
    if (bullets.length === 2 || bullets.length === 3) {
      const three = bullets.length === 3;
      return { layout: three ? 'three-column' : 'two-column', reason: three ? '要点 3 条' : '要点 2 条' };
    }
    if (bullets.length >= 4) return { layout: 'cards', reason: '要点 ' + bullets.length + ' 条' };
    if (bullets.length === 1) return { layout: 'bullets', reason: '要点 1 条' };
    return { layout: 'bullets', reason: '无要点' };
  }
  // 连续同布局最多 2 页：第 3 页起换成同族替代布局（内容不变，只换排版）。
  const FAMILY = {
    'cards': 'cards', 'three-column': 'cards', 'two-column': 'cards',
    'kpi-grid': 'kpi', 'stat-highlight': 'kpi',
    'comparison': 'compare', 'pros-cons': 'compare',
    'timeline': 'steps', 'process-steps': 'steps',
    'bullets': 'bullets', 'big-quote': 'quote'
  };
  const ALTERNATIVES = {
    'cards': ['bullets', 'two-column', 'three-column'],
    'three-column': ['bullets', 'two-column', 'cards'],
    'two-column': ['bullets', 'three-column', 'cards'],
    'kpi-grid': ['cards', 'bullets'],
    'stat-highlight': ['cards', 'bullets'],
    'comparison': ['two-column', 'bullets'],
    'pros-cons': ['two-column', 'bullets'],
    'timeline': ['process-steps', 'cards'],
    'process-steps': ['timeline', 'cards'],
    'bullets': ['cards', 'two-column'],
    'big-quote': ['bullets', 'cards']
  };
  function fits(layout, slide) {
    const bullets = arr(slide && slide.bullets).length;
    if (layout === 'kpi-grid' || layout === 'stat-highlight') return false; // 只有 c 给了数据才用 KPI
    if (layout === 'comparison' || layout === 'pros-cons' || layout === 'timeline' || layout === 'process-steps') return false;
    if (layout === 'big-quote') return false;
    if (layout === 'three-column') return bullets >= 3;
    if (layout === 'two-column') return bullets >= 2;
    if (layout === 'bullets') return bullets >= 1;
    return bullets >= 1;
  }
  function diversify(slides) {
    const changes = [];
    let runFam = null, runLen = 0;
    arr(slides).forEach(function (slide, i) {
      if (!obj(slide) || slide.type !== 'content') { runFam = null; runLen = 0; return; }
      const fam = FAMILY[slide.layout] || slide.layout;
      if (fam === runFam) runLen += 1; else { runFam = fam; runLen = 1; }
      if (runLen <= 2) return;
      const options = ALTERNATIVES[slide.layout] || ['bullets'];
      const pick = options.filter(function (x) { return fits(x, slide); })[0];
      if (pick && pick !== slide.layout) {
        changes.push({ index: i, title: trim(slide.title), from: slide.layout, to: pick });
        slide.layout = pick;
        runFam = FAMILY[pick] || pick;
        runLen = 1;
      } else {
        runLen = 2;
      }
    });
    return changes;
  }
  function bulletText(b) {
    if (typeof b === 'string') return trim(b);
    const o = obj(b) || {};
    const text = trim(o.text);
    if (text) return text;
    const t = trim(o.title), body = trim(o.body);
    if (t && body) return t + '：' + body;
    return t || body;
  }
  function normData(list) {
    return arr(list).filter(obj).map(function (d) {
      return { label: trim(d.label), value: trim(d.value), delta: trim(d.delta), status: trim(d.status), source: trim(d.source) };
    }).filter(function (d) { return d.label || d.value; });
  }
  function normCompare(c) {
    const o = obj(c);
    if (!o) return null;
    function side(x) { const y = obj(x) || {}; return { title: trim(y.title), points: arr(y.points || y.bullets).map(function (p) { return trim(typeof p === 'string' ? p : bulletText(p)); }).filter(Boolean) }; }
    const out = { left: side(o.left), right: side(o.right) };
    if (!out.left.points.length && !out.right.points.length) return null;
    return out;
  }
  function normTimeline(list) {
    return arr(list).filter(obj).map(function (t) { return { when: trim(t.when), title: trim(t.title), body: trim(t.body) }; })
      .filter(function (t) { return t.when || t.title || t.body; });
  }
  function normSteps(list) {
    return arr(list).map(function (x) {
      if (typeof x === 'string') return { when: '', title: trim(x), body: '' };
      const o = obj(x) || {};
      return { when: trim(o.when), title: trim(o.title || o.text), body: trim(o.body) };
    }).filter(function (x) { return x.title || x.body; });
  }
  function contentSlide(page, chapterTitle, chapterIndex, pageIndex) {
    const p = obj(page) || {};
    const dec = p.layout ? { layout: L.normalizeLayout(p.layout, arr(p.bullets).length), reason: '已指定' } : decideLayout(p);
    const bullets = arr(p.bullets).map(bulletText).filter(Boolean);
    const data = normData(p.data);
    let compare = p.compare;
    if (compare && !compare.left && !compare.right && (compare.leftPoints || compare.rightPoints)) {
      compare = { left: { title: compare.left, points: arr(compare.leftPoints) }, right: { title: compare.right, points: arr(compare.rightPoints) } };
    }
    compare = normCompare(compare);
    const timeline = normTimeline(p.timeline);
    const steps = normSteps(p.steps);
    const slide = {
      type: 'content',
      id: trim(p.id) || ('c' + (chapterIndex + 1) + 'p' + (pageIndex + 1)),
      title: trim(p.title),
      section: trim(chapterTitle),
      layout: dec.layout,
      layoutReason: dec.reason,
      keyMessage: trim(p.keyMessage),
      bullets: bullets,
      notes: trim(p.speakerNotes || p.notes),
      visualIntent: trim(p.visualIntent),
      source: trim(p.source),
      todo: arr(p.todo).map(trim).filter(Boolean),
      chapterIndex
    };
    if (data.length) slide.kpis = data.map(function (d) { return { label: d.label, value: d.value, delta: d.delta, status: d.status, source: d.source }; });
    if (compare) slide.compare = compare;
    if (timeline.length) slide.timeline = timeline;
    if (steps.length) {
      slide.steps = (timeline.length ? timeline : steps);
    }
    return slide;
  }
  // script: { title, subtitle, chapters: [{ title, pages: [{ role, title, ... }] }] }
  // opts: { title, subtitle } 可由配置页覆盖
  function buildSlideJson(script, opts) {
    opts = obj(opts) || {};
    const sc = obj(script) || {};
    const chapters = arr(sc.chapters).filter(obj);
    const tocLevel3 = Number(opts.tocLevel) === 3;
    const title = trim(opts.title) || trim(sc.title);
    const subtitle = trim(opts.subtitle) || trim(sc.subtitle);
    const slides = [];
    let coverPage = null, contentsPage = null, closingPage = null;
    const sectionPages = [];
    chapters.forEach(function (ch, ci) {
      const pages = arr(ch.pages).filter(obj);
      let sectionPage = null;
      pages.forEach(function (p, pi) {
        let role = trim(p.role) || 'content';
        // 场景正文常用“总结与速查”“小结”作页标题；这些是正文总结，不是自动致谢。
        if (role === 'content' && !trim(p.roleRaw) && /^(总结|小结|summary|overview|金句|速查)(?:$|[\s:：、·—-]|与|和)/i.test(trim(p.title))) role = 'summary';
        if (role === 'cover') { coverPage = coverPage || p; return; }
        if (role === 'contents') { contentsPage = contentsPage || p; return; }
        if (role === 'closing') { closingPage = p; return; }
        if (role === 'section') { sectionPage = sectionPage || p; return; }
        if (!trim(p.title) && !arr(p.bullets).length) return; // 空页跳过
        const sl = contentSlide(p, ch.title, ci, pi);
        if (role === 'summary') sl.summary = true; // 正文总结仍留在原章节，不提升成 closing
        slides.push({ chapterIndex: ci, slide: sl });
      });
      sectionPages[ci] = sectionPage;
    });
    const out = [];
    const coverBullets = coverPage ? arr(coverPage.bullets).map(bulletText).filter(Boolean) : [];
    out.push({ type: 'cover', title: trim(coverPage && coverPage.title) || title, subtitle: subtitle, bullets: coverBullets, notes: trim(coverPage && coverPage.speakerNotes) });
    // 目录必须来自真实标题，不能使用大模型猜测的目录或固定答辩章。
    const pageToc = chapters.flatMap(function (c) { return arr(c.pages).filter(obj).filter(function (p) { return ['', 'content', 'summary'].indexOf(trim(p.role)) >= 0 && (trim(p.title) || arr(p.bullets).length); }).map(function (p) { return trim(p.title); }); }).filter(Boolean);
    const tocItems = tocLevel3 && pageToc.length ? pageToc : chapters.map(function (c) { return trim(c.title); }).filter(Boolean);
    if (tocItems.length >= 2) out.push({ type: 'contents', title: trim(contentsPage && contentsPage.title) || '目录', bullets: tocItems, notes: trim(contentsPage && contentsPage.speakerNotes) });
    let lastChapter = -1;
    slides.forEach(function (entry) {
      const ci = entry.chapterIndex;
      if (ci !== lastChapter && !tocLevel3) {
        const sp = sectionPages[ci];
        out.push({ type: 'section', title: trim(sp && sp.title) || trim(chapters[ci].title) || ('第 ' + (ci + 1) + ' 章'), bullets: sp ? arr(sp.bullets).map(bulletText).filter(Boolean) : [], notes: trim(sp && sp.speakerNotes) });
        lastChapter = ci;
      }
      out.push(entry.slide);
    });
    const diversifyChanges = diversify(out);
    if (closingPage) out.push({ type: 'closing', title: trim(closingPage.title) || '致谢', bullets: arr(closingPage.bullets).map(bulletText).filter(Boolean), notes: trim(closingPage.speakerNotes) || '' });
    return { schema: SLIDE_SCHEMA, kind: 'vcsop-slide-json', title: title, subtitle: subtitle, slides: out, contents: { title: trim(contentsPage && contentsPage.title) || '目录', bullets: tocItems }, mode: trim(sc.mode) || 'presentation', tocLevel: tocLevel3 ? 3 : 2, sectionTitles: chapters.map(function (c) { return trim(c.title); }).filter(Boolean), diversify: diversifyChanges };
  }
  // 校验（配置页编辑 JSON 后、编译前）
  function validateSlideJson(input) {
    const errors = [], warnings = [];
    const o = obj(input);
    if (!o) return { ok: false, errors: ['JSON 不是对象'], warnings: warnings, value: null };
    if (o.schema && o.schema !== SLIDE_SCHEMA) errors.push('schema 应为 ' + SLIDE_SCHEMA + '，实际 ' + o.schema);
    const slides = arr(o.slides);
    if (!slides.length) errors.push('slides 为空');
    const value = { schema: SLIDE_SCHEMA, kind: 'vcsop-slide-json', title: trim(o.title), subtitle: trim(o.subtitle), slides: [],
      mode: o.mode === 'notes' ? 'notes' : 'presentation', tocLevel: Number(o.tocLevel) === 3 ? 3 : 2, sectionTitles: arr(o.sectionTitles).map(trim).filter(Boolean) };
    const seen = {};
    slides.forEach(function (x, i) {
      const n = i + 1;
      const sl = obj(x);
      if (!sl) { errors.push('第 ' + n + ' 页不是对象'); return; }
      const type = trim(sl.type) || 'content';
      if (TYPES.indexOf(type) < 0) { errors.push('第 ' + n + ' 页 type 未知：' + type); return; }
      const clean = Object.assign({}, sl, { type: type });
      if (type === 'content') {
        clean.bullets = arr(sl.bullets).map(bulletText).filter(Boolean);
        if (sl.layout && LAYOUTS.indexOf(trim(sl.layout)) < 0) { warnings.push('第 ' + n + ' 页 layout 未知（' + sl.layout + '），按要点数推断'); delete clean.layout; }
        if (!clean.layout) clean.layout = decideLayout({ bullets: clean.bullets, data: sl.kpis || sl.data, compare: sl.compare, timeline: sl.timeline, steps: sl.steps }).layout;
        if (sl.kpis && !arr(sl.kpis).length) delete clean.kpis;
        if (!clean.title && !clean.bullets.length && !arr(clean.kpis).length) warnings.push('第 ' + n + ' 页没有标题与内容');
      }
      if (clean.id) { if (seen[clean.id]) warnings.push('id 重复：' + clean.id); seen[clean.id] = true; }
      value.slides.push(clean);
    });
    if (value.slides.length && value.slides[0].type !== 'cover') warnings.push('第一页不是 cover，渲染器会自动补封面');
    diversify(value.slides);
    if (!value.title) value.title = trim(value.slides[0] && value.slides[0].title) || '未命名演示';
    return { ok: !errors.length, errors: errors, warnings: warnings, value: errors.length ? null : value };
  }
  function stats(slideJson) {
    const slides = arr(slideJson && slideJson.slides);
    const layouts = {};
    slides.forEach(function (x) { if (x && x.type === 'content') layouts[x.layout] = (layouts[x.layout] || 0) + 1; });
    return { pages: slides.length, contents: slides.filter(function (x) { return x && x.type === 'content'; }).length, layouts: layouts };
  }
  module.exports = {
    SLIDE_SCHEMA: SLIDE_SCHEMA, TYPES: TYPES, LAYOUTS: LAYOUTS,
    decideLayout: decideLayout, diversify: diversify, buildSlideJson: buildSlideJson,
    validateSlideJson: validateSlideJson, stats: stats,
    bulletText: bulletText, normData: normData, normCompare: normCompare, normTimeline: normTimeline, normSteps: normSteps
  };
})();
