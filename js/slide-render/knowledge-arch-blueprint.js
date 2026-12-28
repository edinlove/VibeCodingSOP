// Faithful CommonJS port of pkuppt/src/renderer/knowledge_arch_blueprint.py.
'use strict';

const L = require('../slide-layouts');

function s(v) { return v ? String(v) : ''; }
function isDict(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function esc(value) { return L.esc(value); }
// Cooked template strings normalize physical source newlines to LF, without
// changing CR/LF characters inside interpolated user values.
function h(strings, ...values) {
  let out = '';
  for (let i = 0; i < strings.length; i++) {
    out += strings[i];
    if (i < values.length) out += values[i];
  }
  return out;
}

function rich(value) {
  let text = esc(value);
  text = text.replace(/&lt;br&gt;/g, '<br>').replace(/&lt;br\/&gt;/g, '<br>');
  const parts = text.split('**');
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) {
      out.push('<span class="rust">' + parts[i] + '</span>');
    } else {
      out.push(parts[i]);
    }
  }
  return out.join('');
}

function splitKv(bullet) {
  const b = s(bullet);
  for (const sep of ['：', ':']) {
    const i = b.indexOf(sep);
    if (i !== -1) {
      const head = b.slice(0, i).trim();
      const tail = b.slice(i + sep.length).trim();
      if (head && tail) return [head, tail];
    }
  }
  return ['', b.trim()];
}

function gridBg() {
  return '<div class="kb-grid-bg"></div>';
}

function footer(left, slideNo, total) {
  return '<div class="kb-footer"><span>' + esc(left) + '</span><span>' + L.pad2(slideNo) + ' / ' + L.pad2(total) + '</span></div>';
}

function section(inner, active, title) {
  const cls = active ? 'slide is-active' : 'slide';
  const dataTitle = title ? ' data-title="' + esc(title) + '"' : '';
  return '<section class="' + cls + '"' + dataTitle + '>' + inner + '</section>';
}

function cover(generic, slideNo, total, active) {
  const title = generic.title || '未命名内容';
  const subtitle = generic.subtitle || '';
  const inner = h`
    ${gridBg()}
    <h1 class="kb-h1">${rich(title)}</h1>
    <p class="kb-sub">${rich(subtitle)}</p>
    <div style="margin-top:30px">
      <span class="kb-insight">
        <span class="kk">INSIGHT</span>
        把原文的结构、流程和重点搬到一张蓝图上。
      </span>
    </div>
    ${footer('cover · blueprint', slideNo, total)}
    `;
  return section(inner, active, s(title));
}

function contents(chapters, slideNo, total) {
  const cards = [];
  const selected = chapters.slice(0, 6);
  for (let i = 0; i < selected.length; i++) {
    const t = selected[i];
    const heroCls = i === 0 ? ' hero' : '';
    cards.push(
      h`
      <div class="kb-step${heroCls}">
        <div class="kb-step-num">PART ${L.pad2(i + 1)}</div>
        <div class="kb-step-title">${rich(t)}</div>
      </div>
            `
    );
  }
  const inner = h`
    ${gridBg()}
    <div class="kb-kicker">Contents</div>
    <h2 class="kb-h1" style="font-size:46px">蓝图 · ${cards.length} 个区段</h2>
    <div class="kb-section-label">structure overview</div>
    <div class="kb-pipeline">${cards.join('')}</div>
    <div class="kb-legend">
      <div class="d"><span class="b rust"></span>核心区段</div>
      <div class="d"><span class="b"></span>支撑区段</div>
    </div>
    ${footer('contents · blueprint', slideNo, total)}
    `;
  return section(inner, false, '目录');
}

function divider(title, points, chapterNo, slideNo, total) {
  const chipRows = points.slice(0, 3).map(function (p) {
    return `<div class="kb-card" style="padding:14px 18px;margin-right:10px;display:inline-block"><h4 style="margin:0;font-size:16px">${rich(p)}</h4></div>`;
  }).join('');
  const inner = h`
    ${gridBg()}
    <div class="kb-kicker">part · ${L.pad2(chapterNo)}</div>
    <div style="display:flex;align-items:baseline;gap:32px;margin-top:14px">
      <div class="kb-big-num">${L.pad2(chapterNo)}</div>
      <div>
        <h2 class="kb-h1" style="font-size:54px">${rich(title)}</h2>
        <p class="kb-sub">先建立结构，再展开重点。</p>
      </div>
    </div>
    <div class="kb-section-label">key points</div>
    <div>${chipRows}</div>
    ${footer(`section · chapter_${L.pad2(chapterNo)}`, slideNo, total)}
    `;
  return section(inner, false, s(title));
}

function cards(slide, slideNo, total) {
  const bullets = Array.isArray(slide.bullets) ? slide.bullets.filter(function (b) { return typeof b === 'string'; }) : [];
  const cells = [];
  const selected = bullets.slice(0, 6);
  for (let i = 0; i < selected.length; i++) {
    const bullet = selected[i];
    const kv = splitKv(bullet);
    const head = kv[0], body = kv[1];
    const bodyHtml = (head && body) ? `<p>${rich(body)}</p>` : '';
    cells.push(
      h`
      <div class="kb-card">
        <div class="kb-step-num">POINT ${L.pad2(i + 1)}</div>
        <h4>${rich(head || bullet)}</h4>
        ${bodyHtml}
      </div>
            `
    );
  }
  if (!cells.length) {
    cells.push(`<div class="kb-card"><h4>${rich(slide.title || '')}</h4></div>`);
  }
  const sectionLabel = esc(slide.section || 'core blueprint');
  const nCells = cells.length;
  const insightBlock = nCells ? (
    '<div style="margin-top:22px"><span class="kb-insight">' +
    `<span class="kk">${sectionLabel.toUpperCase()} · ${L.pad2(nCells)} POINTS</span>` +
    `本部分共 ${L.pad2(nCells)} 个要点，覆盖 ${esc(slide.title || '核心议题')} 的关键面。</span></div>`
  ) : '';
  const inner = h`
    ${gridBg()}
    <div class="kb-kicker">${esc(slide.section || 'content')}</div>
    <h2 class="kb-h1" style="font-size:48px">${rich(slide.title || '核心要点')}</h2>
    <div class="kb-section-label">key cards</div>
    <div class="kb-grid-2">${cells.join('')}</div>
    ${insightBlock}
    ${footer('content · cards', slideNo, total)}
    `;
  return section(inner, false, s(slide.title || '内容'));
}

function steps(slide, slideNo, total) {
  const bullets = Array.isArray(slide.bullets) ? slide.bullets.filter(function (b) { return typeof b === 'string'; }) : [];
  const out = [];
  const heroIdx = 0;
  const selected = bullets.slice(0, 5);
  for (let i = 0; i < selected.length; i++) {
    const bullet = selected[i];
    const kv = splitKv(bullet);
    const head = kv[0], body = kv[1];
    const heroCls = i === heroIdx ? ' hero' : '';
    out.push(
      h`
      <div class="kb-step${heroCls}">
        <div class="kb-step-num">STEP ${L.pad2(i + 1)}</div>
        <div class="kb-step-title">${rich(head || `步骤 ${i + 1}`)}</div>
        <div class="kb-step-body">${rich(head ? body : bullet)}</div>
      </div>
            `
    );
  }
  const inner = h`
    ${gridBg()}
    <div class="kb-kicker">${esc(slide.section || 'pipeline')}</div>
    <h2 class="kb-h1" style="font-size:48px">${rich(slide.title || '过程拆解')}</h2>
    <div class="kb-section-label">pipeline</div>
    <div class="kb-pipeline">${out.join('')}</div>
    ${footer('content · pipeline', slideNo, total)}
    `;
  return section(inner, false, s(slide.title || '过程'));
}

function closing(slide, slideNo, total) {
  const title = slide.title || 'Thank you';
  const message = slide.notes || slide.speaker_notes || '感谢你看到这里。';
  const inner = h`
    ${gridBg()}
    <div class="kb-kicker">end · blueprint</div>
    <h1 class="kb-h1"><span class="rust">${rich(title)}</span></h1>
    <p class="kb-sub">${rich(message)}</p>
    ${footer('end · eof', slideNo, total)}
    `;
  return section(inner, false, s(title));
}

function plannedSlides(generic) {
  const slides = Array.isArray(generic.slides) ? generic.slides.filter(isDict) : [];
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

function chapterTitles(generic) {
  const slides = Array.isArray(generic.slides) ? generic.slides.filter(isDict) : [];
  return slides.filter(function (slide) { return slide.type === 'section'; }).map(function (slide) {
    return s(slide.title || slide.section).trim();
  });
}

function renderKnowledgeArchBlueprint(generic, opts) {
  // opts is accepted for the renderer contract and intentionally ignored.
  generic = generic || {};
  const planned = plannedSlides(generic);
  const total = planned.length;
  const sections = [];
  let chapterNo = 0;
  const chapters = chapterTitles(generic);
  for (let i = 0; i < planned.length; i++) {
    const idx = i + 1;
    const kind = planned[i][0], slide = planned[i][1];
    const active = idx === 1;
    if (kind === 'cover') {
      sections.push(cover(generic, idx, total, active));
    } else if (kind === 'contents') {
      sections.push(contents(chapters, idx, total));
    } else if (kind === 'section') {
      chapterNo += 1;
      const title = slide.title || `Part ${chapterNo}`;
      const points = Array.isArray(slide.bullets) ? slide.bullets.filter(function (b) { return typeof b === 'string'; }) : [];
      sections.push(divider(title, points, chapterNo, idx, total));
    } else if (kind === 'closing') {
      sections.push(closing(slide, idx, total));
    } else {
      const bullets = Array.isArray(slide.bullets) ? slide.bullets.filter(function (b) { return typeof b === 'string'; }) : [];
      const layout = L.normalizeLayout(slide.layout, bullets.length);
      if (layout === 'cards') {
        sections.push(cards(slide, idx, total));
      } else if (layout === 'bullets') {
        sections.push(steps(slide, idx, total));
      } else {
        const body = L.renderInner(layout, slide);
        const inner = h`
    ${gridBg()}
    <div class="kb-kicker">${esc(slide.section || 'content')}</div>
    <h2 class="kb-h1" style="font-size:48px">${rich(slide.title || '')}</h2>
    <div class="kb-section-label">${esc(layout)}</div>
    ${body}
    ${footer(`content · ${layout}`, idx, total)}
    `;
        sections.push(section(inner, false, s(slide.title || '')));
      }
    }
  }

  const title = esc(generic.title || '奶油蓝图架构');
  return h`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="assets/fonts.css">
<link rel="stylesheet" href="assets/base.css">
<link rel="stylesheet" href="style.css">
</head>
<body class="tpl-knowledge-arch-blueprint">
<div class="deck">
${sections.join('')}
</div>
<script src="assets/runtime.js"></script>
</body>
</html>
`;
}

module.exports = { render: renderKnowledgeArchBlueprint };
