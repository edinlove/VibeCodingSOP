'use strict';

const L = require('../slide-layouts');

// Python `str(value or "")`
function s(v) { return v ? String(v) : ''; }

const KPI_STATUS = ['good', 'warn', 'bad', ''];
const SHIP_TAGS = ['feat', 'fix', 'exp', 'infra'];

function section(inner, active, title) {
    active = active || false;
    title = title || '';
    const cls = active ? 'slide is-active' : 'slide';
    const dataTitle = title ? ` data-title="${L.esc(title)}"` : '';
    return `<section class="${cls}"${dataTitle}>${inner}</section>`;
}

function footer(left, slideNo, total) {
    return `<div class="deck-footer"><span>${L.esc(left)}</span><span>${L.pad2(slideNo)} / ${L.pad2(total)}</span></div>`;
}

function coverHead(label) {
    label = label || '';
    const chip = label ? `<div class="week-chip">${L.esc(label)}</div>` : '';
    return `<div class="cover-head"><div class="logo"></div>${chip}</div>`;
}

function cover(generic, slideNo, total, active) {
    const title = generic.title || '未命名内容';
    const subtitle = generic.subtitle || '本周内容自动整理';
    const inner = `
    ${coverHead()}
    <h1 class="h1 mt-s">${L.rich(title)}</h1>
    <p class="lede mt-m" style="max-width:880px">${L.rich(subtitle)}</p>
    ${footer('cover', slideNo, total)}
    `;
    return section(inner, active, String(title));
}

function contents(chapters, slideNo, total) {
    const rows = [];
    chapters.slice(0, 8).forEach(function (t, i) {
        const tag = SHIP_TAGS[i % SHIP_TAGS.length];
        rows.push(`<div class="ship-item"><span class="tag ${tag}">PART ${L.pad2(i + 1)}</span><div><b>${L.rich(t)}</b></div></div>`);
    });
    const inner = `
    ${coverHead()}
    <p class="kicker">agenda</p>
    <h2 class="h2">本期议程 · ${rows.length} sections</h2>
    <div class="mt-l">${rows.join('')}</div>
    ${footer('agenda', slideNo, total)}
    `;
    return section(inner, false, '目录');
}

function divider(title, points, chapterNo, slideNo, total) {
    const kpis = [];
    points.slice(0, 3).forEach(function (p, i) {
        const status = KPI_STATUS[i % KPI_STATUS.length];
        const cls = `kpi ${status}`.trim();
        kpis.push(`<div class="${cls}"><div class="label">point ${L.pad2(i + 1)}</div><div class="value" style="font-size:22px;line-height:1.25">${L.rich(p)}</div></div>`);
    });
    const inner = `
    ${coverHead()}
    <p class="kicker">part · ${L.pad2(chapterNo)}</p>
    <h1 class="h1 mt-s">${L.rich(title)}</h1>
    <p class="lede mt-m">先建立结构，再展开重点。</p>
    <div class="grid g3 mt-l">${kpis.join('')}</div>
    ${footer(`section · chapter_${L.pad2(chapterNo)}`, slideNo, total)}
    `;
    return section(inner, false, title);
}

function content(slide, slideNo, total) {
    const layout = L.normalizeLayout(slide.layout, L.getBullets(slide).length);
    const body = L.renderInner(layout, slide);
    const inner = `
    ${coverHead()}
    <p class="kicker">${L.esc(slide.section || 'content')}</p>
    <h2 class="h2">${L.rich(slide.title || '本周内容')}</h2>
    ${body}
    ${footer(`content · ${layout}`, slideNo, total)}
    `;
    return section(inner, false, String(slide.title || '内容'));
}

function closing(slide, slideNo, total) {
    const title = slide.title || 'Thanks';
    const message = slide.notes || slide.speaker_notes || '感谢你看到这里。';
    const inner = `
    ${coverHead()}
    <p class="kicker">end · report</p>
    <h1 class="h1 mt-s">${L.rich(title)}</h1>
    <p class="lede mt-m">${L.rich(message)}</p>
    ${footer('end', slideNo, total)}
    `;
    return section(inner, false, String(title));
}

function renderWeeklyReport(generic, opts) {
    const planned = L.plannedSlides(generic);
    const total = planned.length;
    const chapters = L.chapterTitles(generic);
    const sections = [];
    let chapterNo = 0;
    planned.forEach(function (item, index) {
        const kind = item[0];
        const slide = item[1];
        const idx = index + 1;
        const active = idx === 1;
        if (kind === 'cover') {
            sections.push(cover(generic, idx, total, active));
        } else if (kind === 'contents') {
            sections.push(contents(chapters, idx, total));
        } else if (kind === 'section') {
            chapterNo += 1;
            const title = slide.title || `Part ${chapterNo}`;
            const points = L.getBullets(slide);
            sections.push(divider(title, points, chapterNo, idx, total));
        } else if (kind === 'closing') {
            sections.push(closing(slide, idx, total));
        } else {
            sections.push(content(slide, idx, total));
        }
    });

    const title = L.esc(generic.title || 'Weekly Report 周报');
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
<body class="tpl-weekly-report">
<div class="deck">
${sections.join('')}
</div>
<script src="assets/runtime.js"></script>
</body>
</html>
`;
}

module.exports = { render: renderWeeklyReport };
