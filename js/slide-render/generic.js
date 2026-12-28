// 2026-12-25 阶段 C（Slide）：通用渲染器（按 pkuppt src/renderer/html_ppt_generic.py 参考重写，CommonJS）。
// 用于没有专用渲染器的 html-ppt 模板；输出完整 index.html（引用交付物内的 assets/fonts.css、base.css、animations、style.css、runtime.js）。
(function () {
  'use strict';
  const L = require('../slide-layouts');
  const esc = L.esc;
  function s(v) { return v ? String(v) : ''; }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function rich(value) {
    const text = esc(value);
    const parts = text.split('**');
    return parts.map(function (p, i) { return i % 2 ? '<span class="gradient-text">' + p + '</span>' : p; }).join('')
      .replace(/&lt;br&gt;/g, '<br>').replace(/&lt;br\/&gt;/g, '<br>');
  }
  function splitKv(bullet) {
    for (const sep of ['：', ':']) {
      const i = bullet.indexOf(sep);
      if (i >= 0) {
        const head = bullet.slice(0, i).trim(), tail = bullet.slice(i + sep.length).trim();
        if (head && tail) return [head, tail];
      }
    }
    return ['', bullet.trim()];
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function section(inner, o) {
    const classes = [o && o.active ? 'slide is-active' : 'slide', o && o.extraClass ? o.extraClass : ''].filter(Boolean).join(' ');
    const title = o && o.title;
    return '<section class="' + classes + '"' + (title ? ' data-title="' + esc(title) + '"' : '') + '>' + inner + '</section>';
  }
  function footer(cur, total) {
    return '<div class="deck-footer"><span>Generated deck</span><span>' + pad2(cur) + ' / ' + pad2(total) + '</span></div>';
  }
  function cover(generic, cur, total, active) {
    const title = generic.title || '未命名内容';
    const subtitle = generic.subtitle || '';
    const inner = '\n      <h1 class="h1">' + rich(title) + '</h1>\n      <p class="lede mt-m">' + rich(subtitle) + '</p>\n      ' + footer(cur, total) + '\n    ';
    return section(inner, { title: s(title), active: active });
  }
  function contents(chapters, cur, total) {
    const items = chapters.slice(0, 6).map(function (t, i) {
      return '\n        <div class="card card-hover">\n          <p class="kicker">Part ' + pad2(i + 1) + '</p>\n          <h4>' + rich(t) + '</h4>\n        </div>\n            ';
    });
    const inner = '\n      <p class="kicker">Contents</p>\n      <h2 class="h2">内容结构</h2>\n      <div class="grid g3 mt-l">' + items.join('') + '</div>\n      ' + footer(cur, total) + '\n    ';
    return section(inner, { title: '目录' });
  }
  function divider(slide, chapterNo, cur, total) {
    const title = slide.title || ('第 ' + chapterNo + ' 部分');
    const bullets = arr(slide.bullets).filter(function (b) { return typeof b === 'string'; }).slice(0, 4);
    const pills = bullets.map(function (b) { return '<span class="pill pill-accent">' + rich(b) + '</span>'; }).join('');
    const inner = '\n      <p class="kicker">Chapter ' + pad2(chapterNo) + '</p>\n      <h1 class="h1">' + rich(title) + '</h1>\n      <p class="lede mt-m">先建立结构，再展开重点。</p>\n      <div class="row wrap mt-l">' + pills + '</div>\n      ' + footer(cur, total) + '\n    ';
    return section(inner, { title: s(title), extraClass: 'full' });
  }
  function cards(slide, cur, total) {
    const bullets = arr(slide.bullets).filter(function (b) { return typeof b === 'string'; });
    let cells = bullets.slice(0, 6).map(function (bullet, i) {
      const kv = splitKv(bullet);
      const head = kv[0], body = kv[1];
      return '\n        <div class="card card-hover">\n          <p class="kicker">' + rich(head || ('Point ' + pad2(i + 1))) + '</p>\n          <h4>' + rich(body || bullet) + '</h4>\n        </div>\n            ';
    });
    if (!cells.length) cells = ['<div class="card"><h4>' + rich(slide.title || '内容') + '</h4></div>'];
    const gridClass = cells.length >= 3 ? 'g3' : 'g2';
    const inner = '\n      <p class="kicker">' + rich(slide.section || 'Content') + '</p>\n      <h2 class="h2">' + rich(slide.title || '核心要点') + '</h2>\n      <div class="grid ' + gridClass + ' mt-l">' + cells.join('') + '</div>\n      ' + footer(cur, total) + '\n    ';
    return section(inner, { title: s(slide.title || '内容') });
  }
  function steps(slide, cur, total) {
    const bullets = arr(slide.bullets).filter(function (b) { return typeof b === 'string'; });
    const rows = bullets.slice(0, 6).map(function (bullet, i) {
      const kv = splitKv(bullet);
      const head = kv[0], body = kv[1];
      return '\n        <div class="row mt-m">\n          <span class="pill pill-accent">' + pad2(i + 1) + '</span>\n          <div>\n            <h4>' + rich(head || bullet) + '</h4>\n            <p class="dim">' + rich(head ? body : '') + '</p>\n          </div>\n        </div>\n            ';
    });
    const inner = '\n      <p class="kicker">Process</p>\n      <h2 class="h2">' + rich(slide.title || '过程拆解') + '</h2>\n      <div class="mt-l">' + rows.join('') + '</div>\n      ' + footer(cur, total) + '\n    ';
    return section(inner, { title: s(slide.title || '过程') });
  }
  function closing(slide, cur, total) {
    const title = slide.title || '谢谢';
    const message = slide.notes || slide.speaker_notes || '欢迎继续交流。';
    const inner = '\n      <p class="kicker">Thanks</p>\n      <h1 class="h1">' + rich(title) + '</h1>\n      <p class="lede mt-m">' + rich(message) + '</p>\n      <div class="row wrap mt-l">\n        <span class="pill pill-accent">Q&A</span>\n        <span class="pill">Generated by pku_ppt</span>\n      </div>\n      ' + footer(cur, total) + '\n    ';
    return section(inner, { title: s(title), extraClass: 'full' });
  }
  function planned(generic) {
    const source = arr(generic.slides).filter(function (x) { return x && typeof x === 'object' && !Array.isArray(x); });
    const out = [['cover', {}]];
    if (source.some(function (x) { return x.type === 'section'; })) out.push(['contents', {}]);
    let closingSlide = null;
    for (const sl of source) {
      const st = sl.type;
      if (st === 'cover' || st === 'contents') continue;
      if (st === 'closing') { closingSlide = sl; continue; }
      out.push([st || 'content', sl]);
    }
    if (closingSlide) out.push(['closing', closingSlide]);
    return out;
  }
  // opts: { templateId, bodyClass, includeAnimations=true }
  function render(generic, opts) {
    opts = opts || {};
    const templateId = opts.templateId || 'generic';
    const includeAnimations = opts.includeAnimations !== false;
    const plan = planned(generic);
    const total = plan.length;
    const chapters = arr(generic.slides).filter(function (x) { return x && typeof x === 'object' && !Array.isArray(x) && x.type === 'section'; })
      .map(function (x) { return s(x.title || x.section).trim(); });
    const sections = [];
    let chapterNo = 0;
    plan.forEach(function (pair, idx) {
      const kind = pair[0], slide = pair[1];
      const i = idx + 1;
      if (kind === 'cover') sections.push(cover(generic, i, total, i === 1));
      else if (kind === 'contents') sections.push(contents(chapters, i, total));
      else if (kind === 'section') { chapterNo += 1; sections.push(divider(slide, chapterNo, i, total)); }
      else if (kind === 'closing') sections.push(closing(slide, i, total));
      else if (slide.layout === 'timeline' || arr(slide.bullets).length >= 5) sections.push(steps(slide, i, total));
      else sections.push(cards(slide, i, total));
    });
    const title = esc(generic.title || templateId);
    const animLink = includeAnimations ? '<link rel="stylesheet" href="assets/animations/animations.css">\n' : '';
    return '<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + title
      + '</title>\n<link rel="stylesheet" href="assets/fonts.css">\n<link rel="stylesheet" href="assets/base.css">\n' + animLink
      + '<link rel="stylesheet" href="style.css">\n</head>\n<body class="' + esc(opts.bodyClass || '') + '">\n<div class="deck">\n' + sections.join('')
      + '\n</div>\n<script src="assets/runtime.js"></script>\n</body>\n</html>\n';
  }
  module.exports = { render: render, render_html_ppt_generic: render };
})();
