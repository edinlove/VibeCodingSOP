'use strict';

const L = require('../slide-layouts');

// Python `str(value or "")` semantics.
function s(v) { return v ? String(v) : ''; }

function isDict(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function esc(value) {
  return L.esc(value);
}

function rich(value) {
  let text = esc(value);
  text = text.replace(/&lt;br&gt;/g, '<br>').replace(/&lt;br\/&gt;/g, '<br>');
  const parts = text.split('**');
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i % 2 === 1) {
      out.push('<b>' + part + '</b>');
    } else {
      out.push(part);
    }
  }
  return out.join('');
}

function splitKv(bullet) {
  return L.splitKv(bullet);
}

function section(inner, active, title, full) {
  const classes = ['slide', active ? 'is-active' : '', full ? 'full' : '']
    .filter(function (c) { return c; }).join(' ');
  const dataTitle = title ? ' data-title="' + esc(title) + '"' : '';
  return '<section class="' + classes + '"' + dataTitle + '>' + inner + '</section>';
}

function footer(slideNo, total, label) {
  return '<div class="deck-footer mono"><span>' + esc(label) + '</span><span>'
    + L.pad2(slideNo) + ' / ' + L.pad2(total) + '</span></div>';
}

function sidebar(chapters, currentIdx, doneUntil) {
  const items = [];
  for (let i = 0; i < chapters.length; i++) {
    const t = chapters[i];
    let cls;
    if (i < doneUntil) {
      cls = 'done';
    } else if (i === currentIdx) {
      cls = 'current';
    } else {
      cls = '';
    }
    items.push('<li class="' + cls + '">' + rich(t) + '</li>');
  }
  return `
    <aside class="sidebar">
      <h5>Course outline</h5>
      <ul class="obj-list">${items.join('')}</ul>
    </aside>
    `;
}

function cover(generic, slideNo, total, active) {
  const title = generic.title || '未命名内容';
  const subtitle = generic.subtitle || '';
  const inner = `
      <h1 class="h1 mt-s">${rich(title)}</h1>
      <p class="lede mt-m" style="max-width:900px">${rich(subtitle)}</p>
      ${footer(slideNo, total, 'cover')}
    `;
  return section(inner, active, s(title), true);
}

function contents(chapters, slideNo, total) {
  const cells = [];
  const visibleChapters = chapters.slice(0, 6);
  for (let i = 0; i < visibleChapters.length; i++) {
    const t = visibleChapters[i];
    cells.push(`
      <div class="concept-box">
        <p class="kicker">PART ${L.pad2(i + 1)}</p>
        <h4>${rich(t)}</h4>
      </div>
            `);
  }
  const gridCls = cells.length >= 3 ? 'grid g3' : 'grid g2';
  const side = sidebar(chapters, -1, 0);
  const inner = `
    ${side}
    <div class="main">
      <p class="kicker">COURSE OUTLINE</p>
      <h2 class="h2">本模块共 ${cells.length} 个章节</h2>
      <div class="${gridCls} mt-l">${cells.join('')}</div>
      ${footer(slideNo, total, 'contents')}
    </div>
    `;
  return section(inner, false, '目录', false);
}

function divider(title, points, chapterNo, slideNo, total) {
  const pills = points.slice(0, 4).map(function (p) {
    return '<span class="pill-academic" style="margin-right:8px">' + esc(p) + '</span>';
  }).join('');
  const inner = `
      <p class="kicker">CHAPTER · ${L.pad2(chapterNo)}</p>
      <h1 class="h1 mt-s">${rich(title)}</h1>
      <p class="lede mt-m" style="max-width:880px">先建立结构，再展开重点。</p>
      <div class="mt-l">${pills}</div>
      <div class="callout mt-l"><b>Section objective</b><br>在这一节里我们将拆解 ${esc(title)}。</div>
      ${footer(slideNo, total, `section · chapter_${L.pad2(chapterNo)}`)}
    `;
  return section(inner, false, title, true);
}

function cards(slide, chapters, currentIdx, slideNo, total) {
  const bullets = (slide.bullets || []).filter(function (b) {
    return typeof b === 'string';
  });
  const cells = [];
  const visibleBullets = bullets.slice(0, 6);
  for (let i = 0; i < visibleBullets.length; i++) {
    const bullet = visibleBullets[i];
    const kv = splitKv(bullet);
    const head = kv[0], body = kv[1];
    const bodyHtml = (head && body)
      ? '<p style="font-size:14px;color:var(--text-2);line-height:1.55;margin-top:6px">' + rich(body) + '</p>'
      : '';
    cells.push(`
      <div class="concept-box">
        <p class="kicker">POINT ${L.pad2(i + 1)}</p>
        <h4>${rich(head || bullet)}</h4>
        ${bodyHtml}
      </div>
            `);
  }
  if (!cells.length) {
    cells.push('<div class="concept-box"><h4>' + rich(slide.title || '') + '</h4></div>');
  }
  const n = cells.length;
  const gridCls = (n === 2 || n === 4) ? 'grid g2' : 'grid g3';
  const side = sidebar(chapters, currentIdx, Math.max(currentIdx, 0));
  const inner = `
    ${side}
    <div class="main">
      <p class="kicker">${esc(slide.section || 'concepts')}</p>
      <h2 class="h2">${rich(slide.title || '核心概念')}</h2>
      <div class="${gridCls} mt-l">${cells.join('')}</div>
      ${footer(slideNo, total, 'content · concepts')}
    </div>
    `;
  return section(inner, false, s(slide.title || '内容'), false);
}

function steps(slide, chapters, currentIdx, slideNo, total) {
  const bullets = (slide.bullets || []).filter(function (b) {
    return typeof b === 'string';
  });
  const rows = [];
  const visibleBullets = bullets.slice(0, 6);
  for (let i = 0; i < visibleBullets.length; i++) {
    const bullet = visibleBullets[i];
    const kv = splitKv(bullet);
    const head = kv[0], body = kv[1];
    rows.push(`
      <div class="mcq">
        <div class="letter">${String.fromCharCode(65 + i)}</div>
        <div>
          <b style="font-size:17px">${rich(head || `步骤 ${i + 1}`)}</b>
          <p style="font-size:14px;color:var(--text-2);line-height:1.55;margin-top:4px">${rich(head ? body : bullet)}</p>
        </div>
      </div>
            `);
  }
  const side = sidebar(chapters, currentIdx, Math.max(currentIdx, 0));
  const inner = `
    ${side}
    <div class="main">
      <p class="kicker">${esc(slide.section || 'exercise')}</p>
      <h2 class="h2">${rich(slide.title || '练习与拆解')}</h2>
      <div class="mt-l">${rows.join('')}</div>
      <div class="exercise mt-l">${rich(slide.notes || slide.speaker_notes || '尝试用一句话总结这一节的要点。')}</div>
      ${footer(slideNo, total, 'content · exercise')}
    </div>
    `;
  return section(inner, false, s(slide.title || '过程'), false);
}

function closing(slide, slideNo, total) {
  const title = slide.title || 'Module complete';
  const message = slide.notes || slide.speaker_notes || '感谢你完成本模块。下一步：练习上面的概念，把它讲给同伴听。';
  const inner = `
      <p class="kicker">END · MODULE</p>
      <h1 class="h1 mt-s">${rich(title)}</h1>
      <p class="lede mt-m" style="max-width:920px">${rich(message)}</p>
      <div class="callout mt-l"><b>Next module</b><br>把本节的概念整理成一份学习笔记，或者尝试解释给同伴听。</div>
      ${footer(slideNo, total, 'module · end')}
    `;
  return section(inner, false, s(title), true);
}

function plannedSlides(generic) {
  const slides = (generic.slides || []).filter(isDict);
  const planned = [['cover', {}]];
  const chapters = slides.filter(function (slide) {
    return slide.type === 'section';
  }).map(function (slide) {
    return s(slide.title || slide.section).trim();
  });
  if (chapters.length) {
    planned.push(['contents', {}]);
  }
  let closingSlide;
  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i];
    const stype = slide.type;
    if (stype === 'cover' || stype === 'contents') {
      continue;
    }
    if (stype === 'closing') {
      closingSlide = slide;
      continue;
    }
    planned.push([stype, slide]);
  }
  if (closingSlide) planned.push(['closing', closingSlide]);
  return planned;
}

function renderCourseModule(generic, opts) {
  const planned = plannedSlides(generic);
  const total = planned.length;
  const sections = [];
  let chapterNo = 0;
  const chapters = (generic.slides || []).filter(function (slide) {
    return isDict(slide) && slide.type === 'section';
  }).map(function (slide) {
    return s(slide.title || slide.section).trim();
  });
  for (let idx = 1; idx <= planned.length; idx++) {
    const entry = planned[idx - 1];
    const kind = entry[0], slide = entry[1];
    const active = idx === 1;
    if (kind === 'cover') {
      sections.push(cover(generic, idx, total, active));
    } else if (kind === 'contents') {
      sections.push(contents(chapters, idx, total));
    } else if (kind === 'section') {
      chapterNo += 1;
      const title = slide.title || `Chapter ${chapterNo}`;
      const points = (slide.bullets || []).filter(function (b) {
        return typeof b === 'string';
      });
      sections.push(divider(title, points, chapterNo, idx, total));
    } else if (kind === 'closing') {
      sections.push(closing(slide, idx, total));
    } else {
      const currentIdx = Math.max(chapterNo - 1, 0);
      const bullets = (slide.bullets || []).filter(function (b) {
        return typeof b === 'string';
      });
      const layout = L.normalizeLayout(slide.layout, bullets.length);
      if (layout === 'cards') {
        sections.push(cards(slide, chapters, currentIdx, idx, total));
      } else if (layout === 'bullets') {
        sections.push(steps(slide, chapters, currentIdx, idx, total));
      } else {
        const body = L.renderInner(layout, slide);
        const side = sidebar(chapters, currentIdx, Math.max(currentIdx, 0));
        const inner = `
    ${side}
    <div class="main">
      <p class="kicker">${esc(slide.section || 'concepts')}</p>
      <h2 class="h2">${rich(slide.title || '')}</h2>
      ${body}
      ${footer(idx, total, `content · ${layout}`)}
    </div>
    `;
        sections.push(section(inner, false, s(slide.title || ''), false));
      }
    }
  }

  const title = esc(generic.title || 'Course Module 教学模块');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="assets/fonts.css">
<link rel="stylesheet" href="assets/base.css">
<link rel="stylesheet" href="style.css">
</head>
<body class="tpl-course-module">
<div class="deck">
${sections.join('')}
</div>
<script src="assets/runtime.js"></script>
</body>
</html>
`;
}

module.exports = { render: renderCourseModule };
