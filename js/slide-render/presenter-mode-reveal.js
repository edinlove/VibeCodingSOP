'use strict';

const L = require('../slide-layouts');

const ACCENT_COLORS = ['blue', 'green', 'orange', 'purple', 'red'];

function s(v) { return v ? String(v) : ''; }

function esc(value) { return L.esc(value); }

function rich(value) {
  let text = esc(value).replace(/&lt;br&gt;/g, '<br>').replace(/&lt;br\/&gt;/g, '<br>');
  const parts = text.split('**');
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i % 2 === 1) out.push(`<span class="accent">${part}</span>`);
    else out.push(part);
  }
  return out.join('');
}

function splitKv(bullet) {
  for (const sep of ['：', ':']) {
    const index = bullet.indexOf(sep);
    if (index >= 0) {
      let head = bullet.slice(0, index).trim();
      let tail = bullet.slice(index + sep.length).trim();
      if (head && tail) return [head, tail];
    }
  }
  return ['', bullet.trim()];
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function section(inner, options) {
  const active = options && options.active;
  const title = options && options.title || '';
  const notes = options && options.notes || '';
  const cls = active ? 'slide is-active' : 'slide';
  const dataTitle = title ? ` data-title="${esc(title)}"` : '';
  const dataNotes = notes ? ` data-notes="${esc(notes)}"` : '';
  return `<section class="${cls}"${dataTitle}${dataNotes}>${inner}</section>`;
}

function footer(slideNo, total, label) {
  return `<div class="deck-footer mono"><span>${esc(label)}</span><span>${L.pad2(slideNo)} / ${L.pad2(total)}</span></div>`;
}

function cover(generic, slideNo, total, active) {
  const title = generic.title || '未命名内容';
  const subtitle = generic.subtitle || '';
  const inner = `
      <h1 class="h1">${rich(title)}</h1>
      <p class="lede">${rich(subtitle)}</p>
      ${footer(slideNo, total, 'cover')}
    `;
  return section(inner, { active: active, title: String(title), notes: '按 P 进入演讲者视图。' });
}

function contents(chapters, slideNo, total) {
  const rows = [];
  for (let i = 0; i < Math.min(chapters.length, 8); i++) {
    const t = chapters[i];
    rows.push(`
      <div class="agenda-row">
        <div class="num">${L.pad2(i + 1)}</div>
        <div class="t">${rich(t)}</div>
        <div class="d">// auto-grouped</div>
      </div>
            `);
  }
  const inner = `
      <p class="kicker">agenda · ${L.pad2(rows.length)}</p>
      <h2 class="h2">本次分享分为 ${rows.length} 个主题</h2>
      <div class="stack mt-l">${rows.join('')}</div>
      ${footer(slideNo, total, 'contents')}
    `;
  return section(inner, { title: '目录' });
}

function divider(title, points, chapterNo, slideNo, total) {
  const rules = [];
  for (let i = 0; i < Math.min(points.length, 3); i++) {
    const p = points[i];
    const color = ACCENT_COLORS[(chapterNo + i) % ACCENT_COLORS.length];
    rules.push(`
      <div class="rule-row">
        <div class="num ${color}">${L.pad2(i + 1)}</div>
        <div><b>${rich(p)}</b><p class="dim">本节将围绕这一点展开。</p></div>
      </div>
            `);
  }
  const inner = `
      <p class="kicker">chapter · ${L.pad2(chapterNo)}</p>
      <h1 class="h1">${rich(title)}</h1>
      <p class="lede mt-s">先建立结构，再展开重点。</p>
      <div class="mt-l">${rules.join('')}</div>
      ${footer(slideNo, total, `section · ${L.pad2(chapterNo)}`)}
    `;
  return section(inner, { title: title, notes: `Chapter ${chapterNo}: ${title}` });
}

function cards(slide, slideNo, total) {
  const bullets = (slide.bullets || []).filter(value => typeof value === 'string');
  const rows = [];
  for (let i = 0; i < Math.min(bullets.length, 6); i++) {
    const bullet = bullets[i];
    const [head, body] = splitKv(bullet);
    const color = ACCENT_COLORS[i % ACCENT_COLORS.length];
    rows.push(`
      <div class="feature-row">
        <div class="num ${color}">${L.pad2(i + 1)}</div>
        <div><b>${rich(head || bullet)}</b><p class="dim">${rich(head ? body : '')}</p></div>
      </div>
            `);
  }
  if (!rows.length) {
    rows.push(`<div class="feature-row"><b>${rich(slide.title || '')}</b></div>`);
  }
  const inner = `
      <p class="kicker">${esc(slide.section || 'content')}</p>
      <h2 class="h2">${rich(slide.title || '核心要点')}</h2>
      <div class="card card-accent mt-l">${rows.join('')}</div>
      ${footer(slideNo, total, 'content · rows')}
    `;
  const notes = slide.notes || slide.speaker_notes || '';
  return section(inner, { title: String(slide.title || '内容'), notes: String(notes) });
}

function steps(slide, slideNo, total) {
  const bullets = (slide.bullets || []).filter(value => typeof value === 'string');
  const lines = [];
  for (let i = 0; i < Math.min(bullets.length, 6); i++) {
    const bullet = bullets[i];
    const [head, body] = splitKv(bullet);
    const titlePart = rich(head || `step ${L.pad2(i + 1)}`);
    const bodyPart = rich(head ? body : bullet);
    lines.push(`<span class="comment"># step ${L.pad2(i + 1)}</span>\n` +
      `<span class="cmd">${titlePart}</span> ` +
      `<span class="flag">→</span> ${bodyPart}`);
  }
  const codeInner = lines.join('\n\n') || '<span class="comment"># no steps</span>';
  const inner = `
      <p class="kicker">${esc(slide.section || 'process')}</p>
      <h2 class="h2">${rich(slide.title || '过程')}</h2>
      <div class="code-block mt-l">${codeInner}</div>
      ${footer(slideNo, total, 'content · code')}
    `;
  const notes = slide.notes || slide.speaker_notes || '';
  return section(inner, { title: String(slide.title || '过程'), notes: String(notes) });
}

function closing(slide, slideNo, total) {
  const title = slide.title || 'Thanks';
  const message = slide.notes || slide.speaker_notes || '感谢你看到这里。按 P 切换演讲者视图。';
  const inner = `
      <p class="kicker">end · presenter</p>
      <h1 class="h1">${rich(title)}</h1>
      <p class="lede">${rich(message)}</p>
      ${footer(slideNo, total, 'end')}
    `;
  return section(inner, { title: String(title), notes: String(message) });
}

function chapterTitles(generic) {
  const slides = Array.isArray(generic.slides) ? generic.slides : [];
  return slides.filter(slide => isObject(slide) && slide.type === 'section')
    .map(slide => String(slide.title || slide.section || '').trim());
}

function plannedSlides(generic) {
  const slides = (generic.slides || []).filter(isObject);
  const planned = [['cover', {}]];
  const chapters = chapterTitles(generic);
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

function renderPresenterModeReveal(generic, opts) {
  generic = generic || {};
  const planned = plannedSlides(generic);
  const total = planned.length;
  const sections = [];
  let chapterNo = 0;
  const chapters = chapterTitles(generic);
  for (let i = 0; i < planned.length; i++) {
    const idx = i + 1;
    const [kind, slide] = planned[i];
    const active = idx === 1;
    if (kind === 'cover') {
      sections.push(cover(generic, idx, total, active));
    } else if (kind === 'contents') {
      sections.push(contents(chapters, idx, total));
    } else if (kind === 'section') {
      chapterNo += 1;
      const title = slide.title || `Chapter ${chapterNo}`;
      const points = (slide.bullets || []).filter(value => typeof value === 'string');
      sections.push(divider(title, points, chapterNo, idx, total));
    } else if (kind === 'closing') {
      sections.push(closing(slide, idx, total));
    } else {
      const bullets = (slide.bullets || []).filter(value => typeof value === 'string');
      const layout = L.normalizeLayout(slide.layout, bullets.length);
      if (layout === 'cards') {
        sections.push(cards(slide, idx, total));
      } else if (layout === 'bullets') {
        sections.push(steps(slide, idx, total));
      } else {
        const body = L.renderInner(layout, slide);
        const notes = slide.notes || slide.speaker_notes || '';
        const inner = `
      <p class="kicker">${esc(slide.section || 'content')}</p>
      <h2 class="h2">${rich(slide.title || '')}</h2>
      ${body}
      ${footer(idx, total, `content · ${layout}`)}
    `;
        sections.push(section(inner, { title: String(slide.title || ''), notes: String(notes) }));
      }
    }
  }

  const title = esc(generic.title || '演讲者模式 Reveal');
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
<body class="tpl-presenter-mode-reveal">
<div class="deck">
${sections.join('')}
</div>
<script src="assets/runtime.js"></script>
</body>
</html>
`;
}

module.exports = { render: renderPresenterModeReveal };
