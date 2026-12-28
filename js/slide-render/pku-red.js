'use strict';

// Faithful CommonJS port of pkuppt/src/renderer/__init__.py.
// Python's truthiness, dict.get defaults, and insertion order are preserved.
const fs = require('fs');
const L = require('../slide-layouts');

const HTML_PATH = __dirname + '/../../vendor/pku-ppt/pku-red/index.html';

const DEFAULT_CHAPTERS = [
    { title: '背景和意义', subtitle: 'Background & Significance' },
    { title: '综述和评述', subtitle: 'Literature Review' },
    { title: '思路和内容', subtitle: 'Approach & Content' },
    { title: '过程和方法', subtitle: 'Process & Method' },
    { title: '成果与展望', subtitle: 'Results & Outlook' }
];

// VCSOP has no PKU motto or logo asset. Neither is added unless requested.
const DEFAULT_META = {
    title: '',
    subtitle: 'GRADUATION DEFENSE / OPENING REPORT',
    date: '',
    motto: ''
};

const GENERIC_TO_PKU = {
    cards: 'multi-card',
    bullets: 'section-text',
    'two-column': 'multi-card',
    'three-column': 'multi-card',
    'kpi-grid': 'multi-card',
    'stat-highlight': 'section-text',
    comparison: 'vs',
    'pros-cons': 'vs',
    'big-quote': 'section-text',
    timeline: 'timeline',
    'process-steps': 'method',
    'quote-card': 'section-text'
};

const DIRECT_PKU_LAYOUTS = {
    'multi-card': true,
    'theory-cards': true,
    method: true,
    timeline: true,
    'section-text': true,
    vs: true,
    swot: true,
    framework: true,
    'image-analysis': true,
    'chart-analysis': true
};

function has(obj, key) {
    return obj !== null && obj !== undefined && Object.prototype.hasOwnProperty.call(obj, key);
}

// Python dict.get(key, default=None), not an object-literal truthy fallback.
function get(obj, key, fallback) {
    return has(obj, key) ? obj[key] : (arguments.length > 2 ? fallback : null);
}

function pyTruthy(value) {
    if (value === null || value === undefined || value === false) return false;
    if (typeof value === 'number') return value !== 0 && !Number.isNaN(value);
    if (typeof value === 'bigint') return value !== 0n;
    if (typeof value === 'string' || Array.isArray(value)) return value.length > 0;
    if (typeof value === 'object') return Object.keys(value).length > 0;
    return true;
}

// Python `value or fallback` for the JSON-like values accepted by the compiler.
function pyOr(value, fallback) {
    return pyTruthy(value) ? value : fallback;
}

function deepClone(value) {
    return JSON.parse(JSON.stringify(value));
}

function pythonRepr(value) {
    if (value === null) return 'None';
    if (value === true) return 'True';
    if (value === false) return 'False';
    if (typeof value === 'string') {
        const inner = JSON.stringify(value).slice(1, -1)
            .replace(/\\"/g, '"').replace(/'/g, "\\'");
        return "'" + inner + "'";
    }
    if (Array.isArray(value)) {
        return '[' + value.map(pythonRepr).join(', ') + ']';
    }
    if (typeof value === 'object') {
        return '{' + Object.keys(value).map(function (key) {
            return pythonRepr(key) + ': ' + pythonRepr(value[key]);
        }).join(', ') + '}';
    }
    return String(value);
}

// Python str(value or "") for the values used by the slide schema.
function s(value) {
    if (!pyTruthy(value)) return '';
    if (typeof value === 'string') return value;
    if (value === true) return 'True';
    if (value !== null && typeof value === 'object') return pythonRepr(value);
    return String(value);
}

const PY_WHITESPACE = '\\u0009-\\u000d\\u001c-\\u0020\\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const PY_STRIP_RE = new RegExp('^[' + PY_WHITESPACE + ']+|[' + PY_WHITESPACE + ']+$', 'g');

function strip(value) {
    return s(value).replace(PY_STRIP_RE, '');
}

function titleOf(slide) {
    return strip(pyOr(pyOr(get(slide, 'title'), get(slide, 'section')), ''));
}

function isDict(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// These local extractors mirror layouts.py. The shared JS s() helper uses
// JavaScript's native object conversion, unlike Python's str/repr semantics.
function getColumns(slide, expected) {
    const raw = get(slide, 'columns');
    if (Array.isArray(raw) && raw.length) {
        const cols = raw.filter(isDict);
        if (cols.length) {
            return cols.slice(0, expected).map(function (c) {
                return {
                    title: s(pyOr(get(c, 'title'), '')),
                    body: s(pyOr(get(c, 'body'), '')),
                    kicker: s(pyOr(get(c, 'kicker'), ''))
                };
            });
        }
    }
    const cols = L.getBullets(slide).slice(0, expected).map(function (b) {
        const kv = L.splitKv(b);
        return { title: pyOr(kv[0], b.slice(0, 14)), body: pyOr(kv[1], b), kicker: '' };
    });
    while (cols.length < expected) {
        cols.push({ title: '维度 ' + (cols.length + 1), body: '', kicker: '' });
    }
    return cols;
}

function getKpis(slide, maxN) {
    const raw = get(slide, 'kpis');
    if (!Array.isArray(raw)) return [];
    const items = [];
    for (const k of raw.slice(0, maxN)) {
        if (!isDict(k)) continue;
        const value = strip(pyOr(get(k, 'value'), ''));
        if (!L.hasRealNumber(value)) continue;
        items.push({
            label: strip(pyOr(get(k, 'label'), '')),
            value: value,
            delta: strip(pyOr(get(k, 'delta'), '')),
            status: strip(pyOr(get(k, 'status'), ''))
        });
    }
    return items;
}

function getStat(slide) {
    const raw = get(slide, 'stat');
    if (!isDict(raw)) return null;
    const value = strip(pyOr(get(raw, 'value'), ''));
    if (!L.hasRealNumber(value)) return null;
    return {
        value: value,
        label: strip(pyOr(pyOr(get(raw, 'label'), get(slide, 'title')), '')),
        sub: strip(pyOr(get(raw, 'sub'), '')),
        delta: strip(pyOr(get(raw, 'delta'), ''))
    };
}

function getQuote(slide) {
    const raw = get(slide, 'quote');
    if (isDict(raw) && pyTruthy(get(raw, 'text'))) {
        return { text: s(pyOr(get(raw, 'text'), '')), author: s(pyOr(get(raw, 'author'), '')) };
    }
    const bullets = L.getBullets(slide).filter(function (b) { return pyTruthy(strip(b)); });
    const text = bullets.length ? bullets[0] : pyOr(get(slide, 'title'), '');
    const author = !bullets.length ? get(slide, 'notes') : (bullets.length > 1 ? bullets[1] : '');
    return { text: s(pyOr(text, '')), author: s(pyOr(author, '')) };
}

function getCompare(slide) {
    const raw = get(slide, 'compare');
    if (isDict(raw)) {
        const out = {};
        for (const side of ['left', 'right']) {
            const o = get(raw, side);
            if (!isDict(o)) {
                out[side] = { title: '', points: [] };
                continue;
            }
            let points = pyOr(pyOr(get(o, 'points'), get(o, 'bullets')), []);
            if (!Array.isArray(points)) points = [];
            out[side] = {
                title: s(pyOr(get(o, 'title'), '')),
                points: points.filter(function (p) { return typeof p === 'string'; }).map(s)
            };
        }
        if (out.left.points.length || out.right.points.length) return out;
    }
    const bullets = L.getBullets(slide);
    const mid = bullets.length ? Math.max(1, Math.floor(bullets.length / 2)) : 0;
    return {
        left: { title: pyOr(get(slide, 'title'), '现状'), points: bullets.slice(0, mid) },
        right: { title: '对照', points: bullets.slice(mid) }
    };
}

function getSteps(slide, maxN) {
    const raw = get(slide, 'steps');
    if (Array.isArray(raw) && raw.length) {
        const items = [];
        for (const st of raw.slice(0, maxN)) {
            if (!isDict(st)) continue;
            items.push({
                when: s(pyOr(get(st, 'when'), '')),
                title: s(pyOr(get(st, 'title'), '')),
                body: s(pyOr(get(st, 'body'), ''))
            });
        }
        if (items.length) return items;
    }
    return L.getBullets(slide).slice(0, maxN).map(function (b, i) {
        const kv = L.splitKv(b);
        return { when: 'STEP ' + L.pad2(i + 1), title: pyOr(kv[0], '阶段 ' + (i + 1)), body: pyOr(kv[1], b) };
    });
}

function asCardsFromBullets(bullets) {
    return bullets.map(function (b, i) {
        const kv = L.splitKv(b);
        return {
            title: pyOr(kv[0], '要点 ' + (i + 1)),
            body: pyOr(kv[1], b),
            tag: L.pad2(i + 1)
        };
    });
}

function asMethodCardsFromBullets(bullets) {
    return bullets.map(function (b, i) {
        const kv = L.splitKv(b);
        return {
            title: pyOr(kv[0], '方法 ' + (i + 1)),
            en: 'METHOD ' + String.fromCharCode(64 + i + 1),
            body: pyOr(kv[1], b)
        };
    });
}

function asBlocksFromBullets(bullets) {
    return bullets.map(function (b, i) {
        const kv = L.splitKv(b);
        return {
            label: pyOr(kv[0], '要点 ' + L.pad2(i + 1)),
            text: pyOr(kv[1], b)
        };
    });
}

function asStepsFromBullets(bullets) {
    return bullets.map(function (b, i) {
        const kv = L.splitKv(b);
        return {
            label: 'S' + (i + 1),
            title: pyOr(kv[0], '阶段 ' + (i + 1)),
            body: pyOr(kv[1], b)
        };
    });
}

function kpiCards(slide) {
    return getKpis(slide, 4).map(function (k, i) {
        const parts = ['**' + k.value + '**'];
        if (pyTruthy(get(k, 'delta'))) parts.push(k.delta);
        return {
            title: pyOr(k.label, '指标 ' + (i + 1)),
            body: parts.join('<br>'),
            tag: L.pad2(i + 1)
        };
    });
}

function theoryCardsFromColumns(slide, n) {
    return getColumns(slide, n).map(function (c, i) {
        return {
            title: pyOr(c.title, '维度 ' + (i + 1)),
            body: c.body,
            tag: L.pad2(i + 1)
        };
    });
}

function vsFromCompare(slide, prosCons) {
    const cmp = getCompare(slide);
    const left = cmp.left;
    const right = cmp.right;
    return {
        leftKicker: prosCons ? 'PROS · 优势' : 'BEFORE · 现状',
        leftTitle: pyOr(left.title, prosCons ? '我们的优势' : '现状'),
        leftItems: left.points.slice(0, 6).map(function (p) { return { body: p }; }),
        rightKicker: prosCons ? 'CONS · 局限' : 'AFTER · 改进',
        rightTitle: pyOr(right.title, prosCons ? '仍存局限' : '改进后'),
        rightItems: right.points.slice(0, 6).map(function (p) { return { body: p }; })
    };
}

function methodFromSteps(slide) {
    return getSteps(slide, 4).map(function (st, i) {
        return {
            title: pyOr(st.title, '方法 ' + (i + 1)),
            en: pyOr(get(st, 'when'), 'METHOD ' + String.fromCharCode(64 + i + 1)),
            body: pyOr(get(st, 'body'), '')
        };
    });
}

function timelineFromSteps(slide) {
    return getSteps(slide, 6).map(function (st, i) {
        return {
            label: pyOr(get(st, 'when'), 'S' + (i + 1)),
            title: pyOr(st.title, '阶段 ' + (i + 1)),
            body: pyOr(get(st, 'body'), '')
        };
    });
}

function quoteBlocks(slide) {
    const q = getQuote(slide);
    const blocks = [{ label: '引述', text: '**' + q.text + '**' }];
    if (pyTruthy(get(q, 'author'))) blocks.push({ label: '出处', text: q.author });
    return blocks;
}

function statBlocks(slide) {
    const st = getStat(slide);
    if (!st) return null;
    let text = '**' + st.value + '**';
    if (pyTruthy(get(st, 'sub'))) text += '<br>' + st.sub;
    const blocks = [{ label: pyOr(st.label, '关键数字'), text: text }];
    if (pyTruthy(get(st, 'delta'))) {
        blocks.push({ label: '对比基线', text: st.delta });
    }
    for (const b of L.getBullets(slide).slice(1, 4)) {
        const kv = L.splitKv(b);
        blocks.push({ label: pyOr(kv[0], '—'), text: pyOr(kv[1], b) });
    }
    return blocks;
}

function resolvePkuLayout(slide) {
    const hint = get(slide, 'layout');
    if (pyTruthy(hint)) {
        if (has(DIRECT_PKU_LAYOUTS, hint)) return hint;
        if (has(GENERIC_TO_PKU, hint)) return GENERIC_TO_PKU[hint];
    }
    const n = L.getBullets(slide).length;
    return n >= 2 && n <= 4 ? 'multi-card' : 'section-text';
}

function renderContent(slide, chapterIdx, sectionTitle) {
    const bullets = L.getBullets(slide);
    let layout = resolvePkuLayout(slide);
    const hint = pyOr(get(slide, 'layout'), '');
    const base = {
        layout: layout,
        chapterIndex: chapterIdx,
        sectionTitle: pyOr(sectionTitle, get(slide, 'title', '')),
        sectionTitleEn: '',
        headline: get(slide, 'title', '')
    };

    if (layout === 'multi-card') {
        const cards = (hint === 'kpi-grid' || pyTruthy(get(slide, 'kpis'))) ? kpiCards(slide) : [];
        if (cards.length) {
            base.cards = cards;
            base.cols = Math.min(Math.max(cards.length, 2), 4);
        } else if (hint === 'two-column' || (pyTruthy(get(slide, 'columns')) && !pyTruthy(get(slide, 'kpis')))) {
            const n = hint === 'two-column' ? 2 : (hint === 'three-column' ? 3 : pyOr(get(slide, 'columns'), []).length);
            base.cards = theoryCardsFromColumns(slide, n);
            base.cols = hint === 'two-column' ? 2 : Math.min(Math.max(base.cards.length, 2), 4);
        } else if (hint === 'three-column') {
            base.cards = theoryCardsFromColumns(slide, 3);
            base.cols = 3;
        } else {
            const fallback = asCardsFromBullets(bullets);
            base.cards = pyOr(fallback, [{ title: get(slide, 'title', '要点'), body: '' }]);
            base.cols = Math.min(Math.max(bullets.length, 2), 4);
        }
    } else if (layout === 'theory-cards') {
        const fallback = asCardsFromBullets(bullets).map(function (c) {
            return { title: c.title, label: c.tag, body: c.body };
        });
        base.cards = pyOr(fallback, [{ title: get(slide, 'title', '要点'), body: '' }]);
    } else if (layout === 'method') {
        base.methods = pyTruthy(get(slide, 'steps')) ? methodFromSteps(slide) : asMethodCardsFromBullets(bullets);
        if (!pyTruthy(base.methods)) {
            base.methods = [{ title: get(slide, 'title', '方法'), en: 'METHOD', body: '' }];
        }
        base.cols = Math.min(Math.max(base.methods.length, 2), 4);
    } else if (layout === 'timeline') {
        base.steps = pyTruthy(get(slide, 'steps')) ? timelineFromSteps(slide) : asStepsFromBullets(bullets);
        if (!pyTruthy(base.steps)) {
            base.steps = [{ label: 'S1', title: get(slide, 'title', '阶段'), body: '' }];
        }
    } else if (layout === 'vs') {
        Object.assign(base, vsFromCompare(slide, hint === 'pros-cons'));
    } else if (layout === 'swot') {
        const cmp = getCompare(slide);
        base.strengths = cmp.left.points.slice(0, 4) || [];
        base.weaknesses = cmp.right.points.slice(0, 4) || [];
        base.opportunities = [];
        base.threats = [];
    } else if (layout === 'framework') {
        let steps = getSteps(slide, 5);
        if (!pyTruthy(steps)) {
            steps = bullets.map(function (b) {
                const kv = L.splitKv(b);
                return { title: pyOr(kv[0], b), body: kv[1], when: '' };
            });
        }
        base.nodes = steps.map(function (st, i) {
            return { title: st.title, body: pyOr(get(st, 'body'), ''), primary: i === 0 };
        });
    } else if (layout === 'image-analysis' || layout === 'chart-analysis') {
        // No image assets are emitted: both routes degrade to text.
        base.layout = 'section-text';
        layout = 'section-text';
    }

    if (layout === 'section-text') {
        if (hint === 'big-quote' || pyTruthy(get(slide, 'quote'))) {
            base.blocks = quoteBlocks(slide);
            base.mood = 'quote';
        } else {
            const blocks = (hint === 'stat-highlight' || pyTruthy(get(slide, 'stat'))) ? statBlocks(slide) : null;
            if (blocks) {
                base.blocks = blocks;
                base.mood = 'stat';
            } else {
                const fallback = asBlocksFromBullets(bullets);
                base.blocks = pyOr(fallback, [{ label: '要点 01', text: get(slide, 'title', '') }]);
            }
        }
    }
    return base;
}

function compile(generic, opts) {
    const options = pyOr(opts, {});
    const meta = deepClone(DEFAULT_META);
    // A deleted sentinel preserves Python's optional logo insertion position.
    meta.logo = null;
    meta.title = pyOr(get(generic, 'title', ''), meta.title);
    if (pyTruthy(get(generic, 'subtitle'))) meta.subtitle = get(generic, 'subtitle');
    // VCSOP：页面“封面副标题（PKU 红）”填写后优先于 c 的副标题（Python 原版只读 generic.subtitle）
    for (const key of ['subtitle', 'presenter', 'advisor', 'school', 'date', 'motto', 'logo']) {
        if (pyTruthy(get(options, key))) meta[key] = get(options, key);
    }
    if (!pyTruthy(get(options, 'logo'))) delete meta.logo;

    const chapterTitles = pyOr(get(generic, 'sectionTitles'), []).filter(function (x) { return typeof x === 'string' && x; });
    for (const slide of pyOr(get(generic, 'slides', []), [])) {
        if (get(slide, 'type') === 'section') {
            const title = titleOf(slide);
            if (title && !chapterTitles.includes(title)) chapterTitles.push(title);
        }
    }
    let chapters;
    if (chapterTitles.length && chapterTitles.length <= 12) {
        chapters = chapterTitles.map(function (title) {
            return { title: title, subtitle: '' };
        });
    } else if (options.useDefaultChapters === true) {
        chapters = deepClone(DEFAULT_CHAPTERS);
    } else {
        chapters = [];
    }
    const titleToIdx = new Map(chapters.map(function (c, i) { return [c.title, i]; }));
    const tocChapters = Number(generic && generic.tocLevel) === 3
        ? pyOr(pyOr(get(generic, 'contents'), {}).bullets, []).filter(function (x) { return typeof x === 'string'; }).map(function (title) { return { title: title, subtitle: '' }; })
        : chapters;

    const pkuSlides = [];
    let currentChapter = 0;
    let currentSectionTitle = '';
    let hasCover = false;

    for (const slide of pyOr(get(generic, 'slides', []), [])) {
        const type = get(slide, 'type');
        if (type === 'cover') {
            pkuSlides.push({ layout: 'cover' });
            hasCover = true;
        } else if (type === 'contents') {
            pkuSlides.push({ layout: 'contents' });
        } else if (type === 'section') {
            const title = strip(get(slide, 'title', ''));
            if (titleToIdx.has(title)) currentChapter = titleToIdx.get(title);
            currentSectionTitle = title;
            const bullets = pyOr(get(slide, 'bullets'), []).filter(function (b) { return typeof b === 'string'; });
            pkuSlides.push({
                layout: 'section-divider',
                chapterIndex: currentChapter,
                points: pyOr(bullets.slice(0, 5), [pyOr(title, '章节要点')])
            });
        } else if (type === 'closing') {
            pkuSlides.push({
                layout: 'closing',
                title: get(slide, 'title', '感谢您的倾听！'),
                subtitle: '',
                message: [].concat(pyOr(get(slide, 'bullets'), []), [pyOr(get(slide, 'notes'), get(slide, 'speaker_notes'))]).filter(Boolean).join('\n')
            });
        } else if (type === 'content') {
            const section = strip(pyOr(pyOr(get(slide, 'section'), currentSectionTitle), ''));
            if (section && titleToIdx.has(section)) {
                currentChapter = titleToIdx.get(section);
                currentSectionTitle = section;
            }
            // 章节索引以通用 JSON 的真实目录归属为准；标题匹配只作兼容，不用默认目录兜底。
            const ci = Number(get(slide, 'chapterIndex'));
            if (Number.isInteger(ci) && ci >= 0 && ci < chapterTitles.length) currentChapter = ci;
            else if (section && currentSectionTitle && section !== currentSectionTitle && chapterTitles.indexOf(section) >= 0) currentChapter = chapterTitles.indexOf(section);
            pkuSlides.push(renderContent(slide, currentChapter, pyOr(chapters[currentChapter] && chapters[currentChapter].title, currentSectionTitle)));
        }
    }

    if (!hasCover) pkuSlides.unshift({ layout: 'cover' });
    return { meta: meta, chapters: tocChapters, slides: pkuSlides };
}

function render(generic, opts) {
    const data = compile(generic, opts);
    const html = fs.readFileSync(HTML_PATH, 'utf8');
    const title = s(pyOr(data.meta.title, '')).replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
    return {
        html: html.replace(/(<title>)[\s\S]*?(<\/title>)/i, function (_, open, close) {
            return open + title + close;
        }),
        data: { 'data/slides.json': data }
    };
}

module.exports = { compile: compile, render: render };
