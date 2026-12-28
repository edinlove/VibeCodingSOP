// 2026-12-25 阶段 C（Slide）：html-ppt 模板渲染器的共享辅助（按 pkuppt src/renderer/layouts.py 参考重写，CommonJS）。
// 纯函数、零依赖，供 js/slide-render/*.js 与测试共用。不读文件、不访问 DOM。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlideLayouts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DIGIT_RE = /[0-9]/;
  // Python `str(value or "")`
  function s(v) { return v ? String(v) : ''; }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }

  function hasRealNumber(value) { return DIGIT_RE.test(s(value)); }

  function esc(value) {
    return s(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
  }
  function _richBase(value, wrap) {
    let text = esc(value).replace(/&lt;br&gt;/g, '<br>').replace(/&lt;br\/&gt;/g, '<br>');
    const parts = text.split('**');
    return parts.map(function (p, i) { return i % 2 === 1 ? wrap(p) : p; }).join('');
  }
  function rich(value, accentTag) { const t = accentTag || 'em'; return _richBase(value, function (p) { return '<' + t + '>' + p + '</' + t + '>'; }); }
  function richGrad(value) { return _richBase(value, function (p) { return '<span class="gradient-text">' + p + '</span>'; }); }
  function deckSubtitle(generic, fallback) {
    const sub = generic && typeof generic === 'object' ? s(generic.subtitle).trim() : '';
    return sub || fallback || '';
  }
  function splitKv(bullet) {
    const b = s(bullet);
    for (const sep of ['：', ':']) {
      const i = b.indexOf(sep);
      if (i >= 0) {
        const head = b.slice(0, i).trim(), tail = b.slice(i + sep.length).trim();
        if (head && tail) return [head, tail];
      }
    }
    return ['', b.trim()];
  }
  function titleOf(x) { return s(x.title || x.section).trim(); }
  function chapterTitles(generic) {
    return arr(generic.slides).filter(function (x) { return obj(x) && x.type === 'section'; }).map(titleOf);
  }
  function plannedSlides(generic) {
    const slides = arr(generic.slides).filter(obj);
    const planned = [['cover', {}]];
    if (chapterTitles(generic).length) planned.push(['contents', {}]);
    let closing = null;
    for (const slide of slides) {
      const stype = slide.type;
      if (stype === 'cover' || stype === 'contents') continue;
      if (stype === 'closing') { closing = slide; continue; }
      planned.push([stype || 'content', slide]);
    }
    if (closing) planned.push(['closing', closing]);
    return planned;
  }
  function bulletsOf(slide) { return arr(slide.bullets).filter(function (b) { return typeof b === 'string'; }); }
  function getColumns(slide, expected) {
    const raw = slide.columns;
    if (Array.isArray(raw) && raw.length) {
      const cols = raw.filter(obj);
      if (cols.length) {
        return cols.slice(0, expected).map(function (c) { return { title: s(c.title), body: s(c.body), kicker: s(c.kicker) }; });
      }
    }
    const cols = bulletsOf(slide).slice(0, expected).map(function (b) {
      const kv = splitKv(b);
      return { title: kv[0] || b.slice(0, 14), body: kv[1] || b, kicker: '' };
    });
    while (cols.length < expected) cols.push({ title: '维度 ' + (cols.length + 1), body: '', kicker: '' });
    return cols;
  }
  function getKpis(slide, maxN) {
    const max = maxN || 4;
    const raw = slide.kpis;
    if (!Array.isArray(raw)) return [];
    const items = [];
    for (const k of raw.slice(0, max)) {
      if (!obj(k)) continue;
      const value = s(k.value).trim();
      if (!hasRealNumber(value)) continue;
      items.push({ label: s(k.label).trim(), value: value, delta: s(k.delta).trim(), status: s(k.status).trim() });
    }
    return items;
  }
  function getStat(slide) {
    const raw = obj(slide.stat);
    if (!raw) return null;
    const value = s(raw.value).trim();
    if (!hasRealNumber(value)) return null;
    return { value: value, label: s(raw.label || slide.title).trim(), sub: s(raw.sub).trim(), delta: s(raw.delta).trim() };
  }
  function getQuote(slide) {
    const raw = obj(slide.quote);
    if (raw && raw.text) return { text: s(raw.text), author: s(raw.author) };
    const bullets = bulletsOf(slide).filter(function (b) { return b.trim(); });
    const text = bullets.length ? bullets[0] : s(slide.title);
    const author = !bullets.length ? s(slide.notes) : (bullets.length > 1 ? bullets[1] : '');
    return { text: s(text), author: s(author) };
  }
  function getCompare(slide) {
    const raw = obj(slide.compare);
    if (raw) {
      const out = {};
      for (const side of ['left', 'right']) {
        const o = obj(raw[side]);
        if (!o) { out[side] = { title: '', points: [] }; continue; }
        let points = o.points || o.bullets || [];
        if (!Array.isArray(points)) points = [];
        out[side] = { title: s(o.title), points: points.filter(function (p) { return typeof p === 'string'; }).map(String) };
      }
      if (out.left.points.length || out.right.points.length) return out;
    }
    const bullets = bulletsOf(slide);
    const mid = bullets.length ? Math.max(1, Math.floor(bullets.length / 2)) : 0;
    return {
      left: { title: s(slide.title) || '现状', points: bullets.slice(0, mid) },
      right: { title: '对照', points: bullets.slice(mid) }
    };
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function getSteps(slide, maxN) {
    const max = maxN || 6;
    const raw = slide.steps;
    if (Array.isArray(raw) && raw.length) {
      const items = [];
      for (const st of raw.slice(0, max)) {
        if (!obj(st)) continue;
        items.push({ when: s(st.when), title: s(st.title), body: s(st.body) });
      }
      if (items.length) return items;
    }
    return bulletsOf(slide).slice(0, max).map(function (b, i) {
      const kv = splitKv(b);
      return { when: 'STEP ' + pad2(i + 1), title: kv[0] || ('阶段 ' + (i + 1)), body: kv[1] || b };
    });
  }
  const LAYOUT_ALIASES = {
    'multi-card': 'cards', 'theory-cards': 'cards', 'method': 'process-steps', 'section-text': 'bullets',
    'vs': 'comparison', 'swot': 'comparison', 'framework': 'process-steps', 'image-analysis': 'cards',
    'chart-analysis': 'kpi-grid', 'quote-card': 'big-quote'
  };
  const LAYOUTS = ['cards', 'bullets', 'two-column', 'three-column', 'kpi-grid', 'stat-highlight', 'comparison', 'pros-cons', 'big-quote', 'timeline', 'process-steps'];
  function normalizeLayout(layout, bulletsCount) {
    if (layout) {
      layout = LAYOUT_ALIASES[layout] || layout;
      if (LAYOUTS.indexOf(layout) >= 0) return layout;
    }
    if (bulletsCount >= 2 && bulletsCount <= 4) return 'cards';
    if (bulletsCount >= 5) return 'bullets';
    return 'cards';
  }
  function gridClass(n) { return n >= 4 ? 'grid g4' : n === 3 ? 'grid g3' : 'grid g2'; }
  function innerCards(slide, opts) {
    const accentGrad = opts && opts.accentGrad;
    const rf = accentGrad ? richGrad : rich;
    const cells = bulletsOf(slide).slice(0, 6).map(function (bullet, i) {
      const kv = splitKv(bullet);
      const head = kv[0], body = kv[1];
      const bodyHtml = (head && body) ? '<p class="dim" style="font-size:15px;line-height:1.55;margin-top:6px">' + rich(body) + '</p>' : '';
      return '<div class="card"><span class="pill pill-accent">' + pad2(i + 1) + '</span>'
        + '<h4 style="margin:10px 0 0;font-size:22px;font-weight:800">' + rf(head || bullet) + '</h4>' + bodyHtml + '</div>';
    });
    if (!cells.length) cells.push('<div class="card"><h4>' + rich(slide.title) + '</h4></div>');
    return '<div class="' + gridClass(cells.length) + ' mt-l content-cards">' + cells.join('') + '</div>';
  }
  function innerBullets(slide) {
    const rows = bulletsOf(slide).slice(0, 7).map(function (b, i) {
      return '<div class="bl-row"><div class="ord">' + pad2(i + 1) + '</div><div class="txt">' + rich(b) + '</div></div>';
    });
    return '<div class="mt-l content-bullets">' + rows.join('') + '</div>';
  }
  function innerColumns(slide, n) {
    const nn = n || 2;
    const blocks = getColumns(slide, nn).map(function (c) {
      const kicker = c.kicker ? '<p class="ckicker">' + esc(c.kicker) + '</p>' : '';
      return '<div class="col">' + kicker + '<h4>' + rich(c.title) + '</h4><p>' + rich(c.body) + '</p></div>';
    });
    return '<div class="content-cols cols-' + nn + '" style="--n:' + nn + '">' + blocks.join('') + '</div>';
  }
  function innerKpiGrid(slide) {
    const cells = getKpis(slide, 4).map(function (k) {
      const cls = ('kpi ' + k.status).trim();
      const delta = k.delta ? '<div class="delta">' + esc(k.delta) + '</div>' : '';
      return '<div class="' + cls + '"><div class="lbl">' + esc(k.label) + '</div><div class="val">' + esc(k.value) + '</div>' + delta + '</div>';
    });
    const n = cells.length;
    const grid = n === 4 ? 'g4' : n === 3 ? 'g3' : 'g2';
    return '<div class="grid ' + grid + ' mt-l content-kpis">' + cells.join('') + '</div>';
  }
  function innerStat(slide) {
    const st = getStat(slide);
    if (!st) return innerCards(slide);
    const delta = st.delta ? '<div class="sg-delta">' + esc(st.delta) + '</div>' : '';
    const sub = st.sub ? '<div class="sg-sub">' + rich(st.sub) + '</div>' : '';
    return '<div class="content-stat"><div class="sg-val">' + esc(st.value) + '</div><div class="sg-lbl">'
      + rich(st.label || slide.title) + '</div>' + sub + delta + '</div>';
  }
  function innerComparison(slide, opts) {
    const prosCons = opts && opts.prosCons;
    const cmp = getCompare(slide);
    const left = cmp.left, right = cmp.right;
    const leftLis = left.points.slice(0, 6).map(function (p) { return '<li>' + rich(p) + '</li>'; }).join('');
    const rightLis = right.points.slice(0, 6).map(function (p) { return '<li>' + rich(p) + '</li>'; }).join('');
    const cls = prosCons ? 'content-vs pc' : 'content-vs';
    const mid = prosCons ? '✓/✗' : '→';
    const lTag = prosCons ? 'PROS' : 'BEFORE', rTag = prosCons ? 'CONS' : 'AFTER';
    return '<div class="' + cls + '">'
      + '<div class="vs-side left"><span class="vs-tag">' + lTag + '</span><h3>' + rich(left.title) + '</h3><ul>' + leftLis + '</ul></div>'
      + '<div class="vs-mid">' + mid + '</div>'
      + '<div class="vs-side right"><span class="vs-tag">' + rTag + '</span><h3>' + rich(right.title) + '</h3><ul>' + rightLis + '</ul></div>'
      + '</div>';
  }
  function innerQuote(slide) {
    const q = getQuote(slide);
    const author = q.author ? '<div class="qs-author">— ' + esc(q.author) + '</div>' : '';
    return '<div class="content-quote"><div class="qs-mark">"</div><blockquote class="qs-text">' + rich(q.text) + '</blockquote>' + author + '</div>';
  }
  function innerTimeline(slide) {
    const steps = getSteps(slide, 6);
    const n = Math.max(steps.length, 3);
    const items = steps.map(function (st) {
      return '<div class="tl-item"><div class="tl-when">' + esc(st.when || st.title.slice(0, 14)) + '</div><div class="tl-dot"></div>'
        + '<h4>' + rich(st.title) + '</h4><p>' + rich(st.body) + '</p></div>';
    });
    return '<div class="content-timeline"><div class="tl-line"></div><div class="tl-row" style="--n:' + n + '">' + items.join('') + '</div></div>';
  }
  function innerProcessSteps(slide) {
    const steps = getSteps(slide, 4);
    const n = Math.max(steps.length, 2);
    const items = steps.map(function (st, i) {
      return '<div class="ps-step" data-n="' + pad2(i + 1) + '"><div class="ps-num">STEP ' + pad2(i + 1) + '</div><h4>' + rich(st.title) + '</h4><p>' + rich(st.body) + '</p></div>';
    });
    return '<div class="content-steps" style="--n:' + n + '">' + items.join('') + '</div>';
  }
  function renderInner(layout, slide, opts) {
    const accentGrad = opts && opts.accentGrad;
    if (layout === 'kpi-grid') return getKpis(slide).length >= 2 ? innerKpiGrid(slide) : innerCards(slide, { accentGrad: accentGrad });
    if (layout === 'stat-highlight') {
      if (getStat(slide)) return innerStat(slide);
      return bulletsOf(slide).length >= 3 ? innerBullets(slide) : innerCards(slide, { accentGrad: accentGrad });
    }
    if (layout === 'comparison') return innerComparison(slide);
    if (layout === 'pros-cons') return innerComparison(slide, { prosCons: true });
    if (layout === 'big-quote') return innerQuote(slide);
    if (layout === 'timeline') return innerTimeline(slide);
    if (layout === 'process-steps') return innerProcessSteps(slide);
    if (layout === 'two-column') return innerColumns(slide, 2);
    if (layout === 'three-column') return innerColumns(slide, 3);
    if (layout === 'bullets') return innerBullets(slide);
    return innerCards(slide, { accentGrad: accentGrad });
  }
  return {
    pad2: pad2, hasRealNumber: hasRealNumber, esc: esc, rich: rich, richGrad: richGrad, deckSubtitle: deckSubtitle,
    splitKv: splitKv, plannedSlides: plannedSlides, chapterTitles: chapterTitles,
    getColumns: getColumns, getKpis: getKpis, getStat: getStat, getQuote: getQuote, getCompare: getCompare,
    getSteps: getSteps, getBullets: bulletsOf, normalizeLayout: normalizeLayout,
    innerCards: innerCards, innerBullets: innerBullets, innerColumns: innerColumns, innerKpiGrid: innerKpiGrid,
    innerStat: innerStat, innerComparison: innerComparison, innerQuote: innerQuote, innerTimeline: innerTimeline,
    innerProcessSteps: innerProcessSteps, renderInner: renderInner,
    // snake_case 别名（与 layouts.py 同名，便于逐个对照移植）
    rich_grad: richGrad, split_kv: splitKv, deck_subtitle: deckSubtitle, has_real_number: hasRealNumber,
    planned_slides: plannedSlides, chapter_titles: chapterTitles, get_columns: getColumns, get_kpis: getKpis,
    get_stat: getStat, get_quote: getQuote, get_compare: getCompare, get_steps: getSteps, get_bullets: bulletsOf,
    normalize_layout: normalizeLayout, render_inner: renderInner
  };
});
