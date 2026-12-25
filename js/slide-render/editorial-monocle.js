'use strict';
const L = require('../slide-layouts');

// Python `str(value or "")`.
function s(v) { return v ? String(v) : ''; }

function esc(value) { return L.esc(s(value)); }

function rich(value) { return L.rich(s(value)); }

function splitKv(bullet) { return L.splitKv(bullet); }

function section(inner, active = false, title = '', extraClass = '') {
  let cls = active ? 'slide is-active' : 'slide';
  if (extraClass) cls += ' ' + extraClass;
  const dataTitle = title ? ' data-title="' + esc(title) + '"' : '';
  return '<section class="' + cls + '"' + dataTitle + '>' + inner + '</section>';
}

function bg() { return '<div class="em-bg"></div>'; }

function chrome(left, right) {
  return '\n'
    + '    <div class="em-chrome">\n'
    + '      <div class="l">' + esc(left) + '<span class="sep"></span></div>\n'
    + '      <div class="r"><span class="sep"></span>' + esc(right) + '</div>\n'
    + '    </div>\n'
    + '    ';
}

function foot(titleText, slideNo, total, tag = 'Field Note') {
  return '\n'
    + '    <div class="em-foot">\n'
    + '      <span>' + esc(tag) + '</span>\n'
    + '      <span class="title">' + rich(titleText) + '</span>\n'
    + '      <span>' + L.pad2(slideNo) + ' / ' + L.pad2(total) + '</span>\n'
    + '    </div>\n'
    + '    ';
}

function cover(generic, slideNo, total, active) {
  const title = generic.title || '未命名内容';
  const subtitle = generic.subtitle || '用编辑设计的眼光把一份文档变成一本可翻页的小杂志。';
  const inner = '\n'
    + '    ' + bg() + '\n'
    + '    <div class="em-cover">\n'
    + '      ' + chrome('Editorial · Issue 01', 'Vol · ' + L.pad2(slideNo) + ' / ' + L.pad2(total)) + '\n'
    + '      <div class="lead-block">\n'
    + '        <div class="em-kicker">cover &middot; manifesto</div>\n'
    + '        <h1 class="em-display">' + rich(title) + '</h1>\n'
    + '        <p class="em-lead"><span class="em-hi">' + rich(subtitle) + '</span></p>\n'
    + '        <div class="em-meta-row">\n'
    + '          <span>Editor &middot; Field Notes</span>\n'
    + '          <span class="dot"></span>\n'
    + '          <span>Editorial &middot; Monocle</span>\n'
    + '          <span class="dot"></span>\n'
    + '          <span>YY.MM.DD</span>\n'
    + '        </div>\n'
    + '      </div>\n'
    + '      <div class="em-cover-sig">\n'
    + '        <span>→ swipe / arrow keys</span>\n'
    + '        <span class="nb">' + L.pad2(slideNo) + ' / ' + L.pad2(total) + '</span>\n'
    + '      </div>\n'
    + '    </div>\n'
    + '    ';
  return section(inner, active, String(title));
}

function contents(chapters, slideNo, total) {
  const rows = [];
  for (const [i, t] of chapters.slice(0, 6).entries()) {
    rows.push('\n'
      + '      <div class="em-toc-row">\n'
      + '        <div class="em-toc-num">' + L.pad2(i + 1) + '</div>\n'
      + '        <div class="em-toc-title">' + rich(t) + '</div>\n'
      + '        <div class="em-toc-meta">Chapter · ' + L.pad2(i + 1) + '</div>\n'
      + '      </div>\n'
      + '            ');
  }
  const inner = '\n'
    + '    ' + bg() + '\n'
    + '    ' + chrome('Contents · Inside this issue', L.pad2(slideNo) + ' / ' + L.pad2(total)) + '\n'
    + '    <div class="em-kicker" style="margin-top:18px">contents</div>\n'
    + '    <h2 class="em-h1">本期共 <em>' + rows.length + '</em> 个章节</h2>\n'
    + '    <p class="em-lead" style="margin-top:16px">沿着目录翻页。每一章先立结构，再展开重点。</p>\n'
    + '    <div class="em-toc">' + rows.join('') + '</div>\n'
    + '    ' + foot('Contents · Inside this issue', slideNo, total, 'Contents') + '\n'
    + '    ';
  return section(inner, false, '目录');
}

function divider(title, points, chapterNo, slideNo, total) {
  const pills = points.slice(0, 3).map(function (p) {
    return '<span class="em-pill">' + rich(p) + '</span>';
  }).join('');
  const strip = pills ? '<div class="em-divider-strip">' + pills + '</div>' : '';
  const inner = '\n'
    + '    ' + bg() + '\n'
    + '    ' + chrome('Chapter · ' + L.pad2(chapterNo), L.pad2(slideNo) + ' / ' + L.pad2(total)) + '\n'
    + '    <div class="em-divider-stage">\n'
    + '      <div class="em-divider-num">' + L.pad2(chapterNo) + '</div>\n'
    + '      <h2 class="em-divider-title">' + rich(title) + '</h2>\n'
    + '      <p class="em-lead" style="margin-top:6px">先建立这一章的结构，再展开关键点。</p>\n'
    + '      ' + strip + '\n'
    + '    </div>\n'
    + '    ' + foot(title, slideNo, total, 'Chapter ' + L.pad2(chapterNo)) + '\n'
    + '    ';
  return section(inner, false, title);
}

function contentHeader(slide, label) {
  const title = slide.title || '核心要点';
  return '\n'
    + '    <div class="em-kicker">' + esc(label) + '</div>\n'
    + '    <h2 class="em-h2">' + rich(title) + '</h2>\n'
    + '    ';
}

function cards(slide, slideNo, total) {
  const bullets = (slide.bullets || []).filter(function (b) { return typeof b === 'string'; });
  const cardRows = [];
  const heroIdx = 0;
  for (const [i, bullet] of bullets.slice(0, 6).entries()) {
    const [head, body] = splitKv(bullet);
    const heroCls = i === heroIdx ? ' hero' : '';
    const bodyHtml = head && body ? '<p>' + rich(body) + '</p>' : '';
    cardRows.push('\n'
      + '      <div class="em-card' + heroCls + '" data-n="' + L.pad2(i + 1) + '">\n'
      + '        <div class="em-card-num">Point ' + L.pad2(i + 1) + '</div>\n'
      + '        <h4>' + rich(head || bullet) + '</h4>\n'
      + '        ' + bodyHtml + '\n'
      + '      </div>\n'
      + '            ');
  }
  if (!cardRows.length) {
    cardRows.push('<div class="em-card"><h4>' + rich(slide.title || '') + '</h4></div>');
  }
  const n = Math.max(2, Math.min(4, cardRows.length));
  const inner = '\n'
    + '    ' + bg() + '\n'
    + '    ' + chrome(slide.section || 'Content', L.pad2(slideNo) + ' / ' + L.pad2(total)) + '\n'
    + '    ' + contentHeader(slide, 'editorial cards') + '\n'
    + '    <div class="em-cards" style="--n:' + n + '">' + cardRows.join('') + '</div>\n'
    + '    ' + foot(slide.title || '内容', slideNo, total, 'Content') + '\n'
    + '    ';
  return section(inner, false, String(slide.title || '内容'));
}

function steps(slide, slideNo, total) {
  const bullets = (slide.bullets || []).filter(function (b) { return typeof b === 'string'; });
  const stepRows = [];
  const heroIdx = 0;
  for (const [i, bullet] of bullets.slice(0, 5).entries()) {
    const [head, body] = splitKv(bullet);
    const heroCls = i === heroIdx ? ' hero' : '';
    const bodyHtml = head || body ? '<p>' + rich(head ? body : bullet) + '</p>' : '';
    stepRows.push('\n'
      + '      <div class="em-step' + heroCls + '">\n'
      + '        <div class="nb">' + L.pad2(i + 1) + '</div>\n'
      + '        <div>\n'
      + '          <h4>' + rich(head || '阶段 ' + (i + 1)) + '</h4>\n'
      + '          ' + bodyHtml + '\n'
      + '        </div>\n'
      + '        <div class="meta">Step · ' + L.pad2(i + 1) + '</div>\n'
      + '      </div>\n'
      + '            ');
  }
  const inner = '\n'
    + '    ' + bg() + '\n'
    + '    ' + chrome(slide.section || 'Pipeline', L.pad2(slideNo) + ' / ' + L.pad2(total)) + '\n'
    + '    ' + contentHeader(slide, 'pipeline') + '\n'
    + '    <div class="em-steps">' + stepRows.join('') + '</div>\n'
    + '    ' + foot(slide.title || '过程', slideNo, total, 'Pipeline') + '\n'
    + '    ';
  return section(inner, false, String(slide.title || '过程'));
}

function closing(slide, slideNo, total) {
  const title = slide.title || 'Build a model. Run forever.';
  const message = slide.notes || slide.speaker_notes || '把每个章节落到一句话上。一本可翻页的小杂志收束于此。';
  const bullets = (slide.bullets || []).filter(function (b) { return typeof b === 'string'; }).slice(0, 3);
  const rows = [];
  for (const [i, b] of bullets.entries()) {
    const [head, body] = splitKv(b);
    const bodyHtml = head || body ? '<p>' + rich(head ? body : b) + '</p>' : '';
    rows.push('\n'
      + '      <div class="em-closing-row">\n'
      + '        <div class="nb">' + L.pad2(i + 1) + '</div>\n'
      + '        <div>\n'
      + '          <h4>' + rich(head || 'Takeaway ' + L.pad2(i + 1)) + '</h4>\n'
      + '          ' + bodyHtml + '\n'
      + '        </div>\n'
      + '      </div>\n'
      + '            ');
  }
  const rules = rows.length ? '<div class="em-closing-rules">' + rows.join('') + '</div>' : '';
  const inner = '\n'
    + '    ' + bg() + '\n'
    + '    ' + chrome('Closing · Manifesto', L.pad2(slideNo) + ' / ' + L.pad2(total)) + '\n'
    + '    <div class="em-closing">\n'
    + '      <div class="em-closing-left">\n'
    + '        <div>\n'
    + '          <div class="em-kicker">manifesto</div>\n'
    + '          <span class="em-closing-mark">&ldquo;</span>\n'
    + '          <h2 class="em-display" style="margin-top:14px">' + rich(title) + '</h2>\n'
    + '          <p class="em-lead" style="margin-top:18px">' + rich(message) + '</p>\n'
    + '        </div>\n'
    + '        <div class="em-meta-row">\n'
    + '          <span>End of issue</span>\n'
    + '          <span class="dot"></span>\n'
    + '          <span>' + L.pad2(slideNo) + ' / ' + L.pad2(total) + '</span>\n'
    + '        </div>\n'
    + '      </div>\n'
    + '      ' + rules + '\n'
    + '    </div>\n'
    + '    ' + foot(title, slideNo, total, 'Closing') + '\n'
    + '    ';
  return section(inner, false, String(title));
}

function renderEditorialMonocle(generic, opts) {
  generic = generic || {};
  const planned = L.plannedSlides(generic);
  const total = planned.length;
  const chapters = L.chapterTitles(generic);
  const sections = [];
  let chapterNo = 0;

  for (const [index, entry] of planned.entries()) {
    const idx = index + 1;
    const kind = entry[0];
    const slide = entry[1];
    const active = idx === 1;
    if (kind === 'cover') {
      sections.push(cover(generic, idx, total, active));
    } else if (kind === 'contents') {
      sections.push(contents(chapters, idx, total));
    } else if (kind === 'section') {
      chapterNo += 1;
      const title = slide.title || 'Chapter ' + chapterNo;
      const points = (slide.bullets || []).filter(function (b) { return typeof b === 'string'; });
      sections.push(divider(title, points, chapterNo, idx, total));
    } else if (kind === 'closing') {
      sections.push(closing(slide, idx, total));
    } else {
      const bullets = (slide.bullets || []).filter(function (b) { return typeof b === 'string'; });
      const layout = L.normalizeLayout(slide.layout, bullets.length);
      if (layout === 'cards') {
        sections.push(cards(slide, idx, total));
      } else if (layout === 'bullets') {
        sections.push(steps(slide, idx, total));
      } else {
        const body = L.renderInner(layout, slide);
        const inner = '\n'
          + '    ' + bg() + '\n'
          + '    ' + chrome(slide.section || 'Content', L.pad2(idx) + ' / ' + L.pad2(total)) + '\n'
          + '    ' + contentHeader(slide, layout.replace(/-/g, ' ')) + '\n'
          + '    ' + body + '\n'
          + '    ' + foot(slide.title || '内容', idx, total, 'Content') + '\n'
          + '    ';
        sections.push(section(inner, false, String(slide.title || '')));
      }
    }
  }

  const title = esc(generic.title || 'Editorial Monocle · Field Notes');
  return '<!DOCTYPE html>\n'
    + '<html lang="zh-CN">\n'
    + '<head>\n'
    + '<meta charset="UTF-8">\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
    + '<title>' + title + '</title>\n'
    + '<link rel="stylesheet" href="assets/fonts.css">\n'
    + '<link rel="stylesheet" href="assets/base.css">\n'
    + '<link rel="stylesheet" href="style.css">\n'
    + '</head>\n'
    + '<body class="tpl-editorial-monocle">\n'
    + '<div class="deck">\n'
    + sections.join('') + '\n'
    + '</div>\n'
    + '<script src="assets/runtime.js"></script>\n'
    + '</body>\n'
    + '</html>\n';
}

module.exports = { render: renderEditorialMonocle };
