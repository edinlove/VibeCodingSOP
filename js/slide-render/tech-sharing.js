// Faithful CommonJS port of pkuppt src/renderer/tech_sharing.py.
'use strict';
const L = require('../slide-layouts');

function s(v) { return v ? String(v) : ''; }
function esc(value) { return L.esc(value); }
function list(value) { return value ? Array.from(value) : []; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }

function rich(value) {
  let text = esc(value);
  text = text.replace(/&lt;br&gt;/g, '<br>').replace(/&lt;br\/&gt;/g, '<br>');
  const parts = text.split('**');
  return parts.map(function (part, i) {
    return i % 2 === 1 ? `<span class="gradient-text">${part}</span>` : part;
  }).join('');
}

function splitKv(bullet) {
  for (const sep of ['：', ':']) {
    const i = bullet.indexOf(sep);
    if (i >= 0) {
      const head = bullet.slice(0, i).trim();
      const tail = bullet.slice(i + sep.length).trim();
      if (head && tail) return [head, tail];
    }
  }
  return ['', bullet.trim()];
}

function section(inner, active, title) {
  const cls = active ? 'slide is-active' : 'slide';
  const dataTitle = title ? ` data-title="${esc(title)}"` : '';
  return `<section class="${cls}"${dataTitle}>${inner}</section>`;
}

function footer(left, slideNo, total) {
  return `<div class="deck-footer mono"><span>${esc(left)}</span><span>${L.pad2(slideNo)} / ${L.pad2(total)}</span></div>`;
}

function terminal(bar, body) {
  return `
    <div class="terminal">
      <div class="bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span><span style="margin-left:8px">${esc(bar)}</span></div>
      <pre>${body}</pre>
    </div>
    `;
}

function cover(generic, slideNo, total, active) {
  const title = generic.title || '未命名内容';
  const subtitle = generic.subtitle || '';
  const inner = `
      <h1 class="h1">${rich(title)}</h1>
      <p class="lede mt-m">${rich(subtitle)}</p>
      ${footer('cover', slideNo, total)}
    `;
  return section(inner, active, s(title));
}

function contents(chapters, slideNo, total) {
  const rows = [];
  for (let i = 0; i < Math.min(chapters.length, 6); i++) {
    const t = chapters[i];
    rows.push(`
      <div class="agenda-row">
        <div class="num">${L.pad2(i + 1)}</div>
        <div class="t">${rich(t)}</div>
        <div class="d">// part ${L.pad2(i + 1)}</div>
      </div>
            `);
  }
  const inner = `
      <p class="kicker">cat agenda.md</p>
      <h2 class="h2"># 目录 · ${rows.length} sections</h2>
      <div class="mt-l">${rows.join('')}</div>
      ${footer('agenda', slideNo, total)}
    `;
  return section(inner, false, '目录');
}

function divider(title, points, chapterNo, slideNo, total) {
  const tags = points.slice(0, 4).map(function (p) {
    return `<span class="tag">#${esc(p)}</span>`;
  }).join('');
  const inner = `
      <p class="kicker">chapter · ${L.pad2(chapterNo)}</p>
      <h1 class="h1 mono" style="font-size:140px;background:var(--grad);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent">${L.pad2(chapterNo)}</h1>
      <h2 class="h2" style="margin-top:8px">${rich(title)}</h2>
      <p class="lede mt-m">先建立结构，再展开重点。</p>
      <div class="mt-m" style="display:flex;flex-wrap:wrap;gap:8px">${tags}</div>
      ${footer(`section · chapter_${L.pad2(chapterNo)}`, slideNo, total)}
    `;
  return section(inner, false, title);
}

function cards(slide, slideNo, total) {
  const bullets = list(slide.bullets).filter(function (b) { return typeof b === 'string'; });
  const cells = [];
  for (let i = 0; i < Math.min(bullets.length, 6); i++) {
    const bullet = bullets[i];
    const kv = splitKv(bullet);
    const head = kv[0];
    const body = kv[1];
    const bodyHtml = (head && body)
      ? `<p class="lede" style="font-size:14px;line-height:1.6">${rich(body)}</p>`
      : '';
    cells.push(`
      <div class="card card-accent" style="padding:22px 26px">
        <span class="tag">${L.pad2(i + 1)}</span>
        <h4 style="margin:10px 0 6px;font-size:20px">${rich(head || bullet)}</h4>
        ${bodyHtml}
      </div>
            `);
  }
  if (!cells.length) cells.push(`<div class="card"><h4>${rich(s(slide.title))}</h4></div>`);
  const n = cells.length;
  const gridCls = (n === 3 || n === 6) ? 'grid g3' : 'grid g2';
  const inner = `
      <p class="kicker">${esc(slide.section || 'content')}</p>
      <h2 class="h2">${rich(slide.title || '核心要点')}</h2>
      <div class="${gridCls} mt-l">${cells.join('')}</div>
      ${footer('content · cards', slideNo, total)}
    `;
  return section(inner, false, s(slide.title || '内容'));
}

function steps(slide, slideNo, total) {
  const bullets = list(slide.bullets).filter(function (b) { return typeof b === 'string'; });
  const lines = [];
  for (let i = 0; i < Math.min(bullets.length, 6); i++) {
    const bullet = bullets[i];
    const kv = splitKv(bullet);
    const head = kv[0];
    const body = kv[1];
    const titlePart = rich(head || `step ${L.pad2(i + 1)}`);
    const bodyPart = rich(head ? body : bullet);
    lines.push(
      `<span class="cmt"># step ${L.pad2(i + 1)}</span>\n` +
      `<span class="kw">${titlePart}</span>` +
      ` <span class="num">→</span> ${bodyPart}`
    );
  }
  const codeInner = lines.join('\n\n') || '<span class="cmt"># no steps</span>';
  const inner = `
      <p class="kicker">./pipeline</p>
      <h2 class="h2">${rich(slide.title || '过程拆解')}</h2>
      <div class="mt-l" style="max-width:980px">${terminal('$ ./pipeline.sh', codeInner)}</div>
      ${footer('content · pipeline', slideNo, total)}
    `;
  return section(inner, false, s(slide.title || '过程'));
}

function closing(slide, slideNo, total) {
  const title = slide.title || 'Thanks';
  const message = slide.notes || slide.speaker_notes || '感谢你看到这里。session closed.';
  const inner = `
      <p class="kicker">exit 0</p>
      <h1 class="h1">${rich(title)}</h1>
      <p class="lede mt-m">${rich(message)}</p>
      ${footer('end · eof', slideNo, total)}
    `;
  return section(inner, false, s(title));
}

function plannedSlides(generic) {
  const slides = list(generic.slides).filter(isObject);
  const planned = [['cover', {}]];
  const chapters = slides.filter(function (slide) { return slide.type === 'section'; }).map(function (slide) {
    return s(slide.title || slide.section).trim();
  });
  if (chapters.length) planned.push(['contents', {}]);
  let closingSlide = null;
  for (const slide of slides) {
    const stype = slide.type;
    if (stype === 'cover' || stype === 'contents') continue;
    if (stype === 'closing') {
      closingSlide = slide;
      continue;
    }
    planned.push([stype, slide]);
  }
  if (closingSlide) planned.push(['closing', closingSlide]);
  return planned;
}

function renderTechSharing(generic, opts) {
  const planned = plannedSlides(generic);
  const total = planned.length;
  const sections = [];
  let chapterNo = 0;
  const chapters = list(generic.slides).filter(function (slide) {
    return isObject(slide) && slide.type === 'section';
  }).map(function (slide) {
    return s(slide.title || slide.section).trim();
  });
  for (let i = 0; i < planned.length; i++) {
    const idx = i + 1;
    const kind = planned[i][0];
    const slide = planned[i][1];
    const active = idx === 1;
    if (kind === 'cover') {
      sections.push(cover(generic, idx, total, active));
    } else if (kind === 'contents') {
      sections.push(contents(chapters, idx, total));
    } else if (kind === 'section') {
      chapterNo += 1;
      const title = slide.title || `chapter ${L.pad2(chapterNo)}`;
      const points = list(slide.bullets).filter(function (b) { return typeof b === 'string'; });
      sections.push(divider(title, points, chapterNo, idx, total));
    } else if (kind === 'closing') {
      sections.push(closing(slide, idx, total));
    } else {
      const bullets = list(slide.bullets).filter(function (b) { return typeof b === 'string'; });
      const layout = L.normalizeLayout(slide.layout, bullets.length);
      if (layout === 'cards') {
        sections.push(cards(slide, idx, total));
      } else if (layout === 'bullets') {
        sections.push(steps(slide, idx, total));
      } else {
        const body = L.renderInner(layout, slide);
        const inner = `
      <p class="kicker">${esc(slide.section || 'content')}</p>
      <h2 class="h2">${rich(slide.title || '')}</h2>
      ${body}
      ${footer(`content · ${layout}`, idx, total)}
    `;
        sections.push(section(inner, false, s(slide.title || '')));
      }
    }
  }

  const title = esc(generic.title || 'Tech Sharing 技术分享');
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
<body class="tpl-tech-sharing">
<div class="deck">
${sections.join('')}
</div>
<script src="assets/runtime.js"></script>
</body>
</html>
`;
}

module.exports = { render: renderTechSharing };
