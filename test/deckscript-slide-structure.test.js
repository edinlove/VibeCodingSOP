// 2026-12-28 第18批：场景结构优先，Slide 真实章节与时间戳去显示，HTML 时间戳/窄边距，页内预览装配。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const G = require(path.join(ROOT, 'js', 'deckscript-generate.js'));
const SC = require(path.join(ROOT, 'js', 'slide-c.js'));
const SJ = require(path.join(ROOT, 'js', 'slide-json.js'));
const PKU = require(path.join(ROOT, 'js', 'slide-render', 'pku-red.js'));
const SR = require(path.join(ROOT, 'js', 'slide-renderer.js'));
const DH = require(path.join(ROOT, 'js', 'deck-html.js'));
const seed = () => JSON.parse(R('seeds/deckscript/scenarios/study-notes-plus2.json'));
const FIXTURE = R('test/fixtures/slide/c-lecture.md');

test('第18批：场景三部分结构优先于固定 c 模板，覆盖与逐项必须包含进入 b', () => {
  const sc = G.normalizeScenario(seed());
  assert.strictEqual(sc.output.mode, 'notes');
  assert.strictEqual(sc.output.finalClosing, false);
  assert.deepStrictEqual(sc.output.parts, ['正式学习笔记', '拓展包', '附录、摸底分析']);
  const must = ['第一项完整保留；不要拆句。', '第二项包含日期 2026-12-28，不新增时间戳。'];
  const r = G.buildPrompt({ scenario: sc, sources: [{ name: 'a.md', content: '逐字稿测试内容' }], overrides: { mustInclude: must }, options: { now: new Date('2026-12-28T10:00:00Z') } });
  const b = Array.isArray(r.files) ? r.files[0].content : r.files[Object.keys(r.files)[0]].content;
  assert.ok(b.includes('正式学习笔记 → 拓展包 → 附录、摸底分析'), '真实三部分顺序');
  assert.ok(b.includes('冲突时场景优先') && b.includes('本节的 Markdown 写法只是技术包装'));
  assert.ok(b.includes('不套用固定答辩章'));
  assert.ok(b.includes('正式学习笔记、拓展包、附录与摸底分析必须齐全'));
  must.forEach(x => assert.ok(b.includes(x), '逐项保留：' + x));
  assert.ok(!b.includes('## 结尾页：致谢'), '阅读材料不自动追加致谢页');
  assert.ok(b.includes('`chapters` 与正文 H2 顺序完全一致'));
  assert.ok(!b.includes('## 附录 A：裁剪说明\n## 附录 B'), '不强制固定技术附录');
  const c = G.cSpec({ output: sc.output, jsonAppendix: false });
  assert.ok(c.indexOf('## <第一部分标题') < c.indexOf('## <该部分下的论断式页标题>'));
  assert.ok(c.includes('不要编造时间戳') || c.includes('日期、事实和引用'));
});

test('第18批：Slide 全出口去时间戳，但保留日期；总结留原章，旧技术附录不进页', () => {
  const md = ['# 学习笔记测试', '> 来源：a.md ｜ 日期：2026-12-28', '## 正式学习笔记（00:00–05:10）', '### 论证链（00:01–01:20）', '- 一句话主旨：理解因果（00:03–00:09）', '- 要点：', '  1. 第一点（00:10–00:30）', '  2. 第二点（01:00-01:20）', '  3. 第三点 [00:21–00:35]', '## 拓展包（[05:10–12:00]）', '### 总结与速查（05:30）', '- 一句话主旨：2026年成立，数据来自 a 2026-12-28', '- 要点：', '  1. 日期保留 2026-12-28，年份保留 2026 年', '## 附录、摸底分析（12:00–18:00）', '### 覆盖率自检', '- 要点：', '  1. 核心知识点全部覆盖', '### 谢谢（18:00）', '- 页类型：结尾页', '- 要点：', '  1. 按场景明确要求的结束语', '## 附录 A：裁剪说明', '### 技术附录不应显示', '- 要点：', '  1. 仅裁剪'].join('\n');
  const p = SC.parseSlideScript(md, {});
  assert.deepStrictEqual(p.slide.sectionTitles, ['正式学习笔记', '拓展包', '附录、摸底分析']);
  assert.strictEqual(p.stats.chapters, 3, '技术附录不计');
  const dump = JSON.stringify(p.slide);
  assert.ok(!/00:0\d|05:10|12:00|18:00/.test(dump), '时间戳全部去显示');
  assert.ok(dump.includes('2026-12-28') && dump.includes('2026 年'), '真实日期年份保留');
  const cleaned = SC.parseSlideScript('# 阅读笔记\n## 正式笔记\n### 真实摘要（[00:00:01]–[00:02:35]）\n- 页类型：内容\n- 要点：\n  1. 正文', {});
  assert.strictEqual(cleaned.slide.slides.find(s => s.type === 'content').title, '真实摘要');
  assert.ok(!JSON.stringify(cleaned.slide).includes('（–）'), '去掉时间范围不残留空装饰');
  const summary = p.slide.slides.find(s => s.title === '总结与速查');
  assert.ok(summary && summary.summary && summary.section === '拓展包');
  assert.ok(p.slide.slides.some(s => s.section === '附录、摸底分析'), '正文附录/摸底完整进入');
  assert.ok(!dump.includes('技术附录不应显示'), '旧 A–D 技术附录不进入');
  assert.strictEqual(p.slide.slides.at(-1).type, 'closing', '显式结尾页才保留');
  assert.ok(!dump.includes('<button'));
});

test('第18批：H3 目录扁平保留真实章节归属，PKU 不再固定答辩目录', () => {
  const md = ['# 阅读笔记', '## 正式学习笔记', '### 摘要', '- 页类型：内容', '- 要点：', '  1. 摘要正文', '### 概念', '- 页类型：内容', '- 要点：', '  1. 概念正文', '## 拓展包', '### 记忆卡片', '- 页类型：内容', '- 要点：', '  1. 记忆卡', '## 附录、摸底分析', '### 覆盖率', '- 页类型：总结', '- 要点：', '  1. 覆盖率完成'].join('\n');
  const p = SC.parseSlideScript(md, { tocLevel: 3 });
  assert.strictEqual(p.slide.tocLevel, 3);
  const contents = p.slide.slides.find(s => s.type === 'contents');
  assert.deepStrictEqual(contents.bullets, ['摘要', '概念', '记忆卡片', '覆盖率']);
  assert.ok(!p.slide.slides.some(s => s.type === 'section'), 'H3 目录不生成空章过渡页');
  const memory = p.slide.slides.find(s => s.title === '记忆卡片');
  assert.strictEqual(memory.chapterIndex, 1);
  const out = PKU.compile(p.slide, {});
  assert.deepStrictEqual(out.chapters.map(c => c.title), contents.bullets);
  assert.strictEqual(out.slides.find(s => s.headline === '记忆卡片').chapterIndex, 1);
  assert.ok(!out.slides.some(s => s.layout === 'closing'), '不自动生成感谢页');
  assert.strictEqual(PKU.compile(p.slide, { useDefaultChapters: true }).chapters.length, contents.bullets.length, '真实目录优先，不用兼容选项覆盖');
  assert.strictEqual(PKU.compile({ slides: [] }, { useDefaultChapters: true }).chapters.length, 5, '只有空目录才允许显式旧版兜底');
  const old = SC.parseSlideScript(FIXTURE, {}).slide;
  assert.deepStrictEqual(PKU.compile(old, {}).chapters.map(c => c.title), ['第 1 章 为什么需要 AI 代码审查', '第 2 章 方法与设计', '第 3 章 效果与反思']);
  for (const tpl of SR.listTemplates({ vendorDir: 'vendor/pku-ppt' })) {
    const html = SR.renderDeck(tpl.id, old, { vendorDir: 'vendor/pku-ppt' }).html;
    assert.ok(!/Module complete|Generated by pku_ppt|欢迎继续交流|感谢你完成本模块/.test(html), tpl.id + ' 不自动附加结尾页');
    if (tpl.engine === 'pku-red') continue; // PKU 是单壳 + slides.json，页数由上面 compile 测试校验
    assert.strictEqual((html.match(/<section\b[^>]*class="[^"]*\bslide\b/g) || []).length, old.slides.length, tpl.id + ' 页数与真实脚本一致');
  }
});

test('第18批：HTML 时间戳默认折叠/可开/可隐藏，图标内嵌、日期不误删；窄边距为全宽自适应', () => {
  const md = '# 时间戳\n\n## 章\n\n### 页\n\n- 要点：\n  1. 测试（00:01–01:20），年份 2026 年，日期 2026-12-28。\n  2. `代码（00:02）`';
  const collapsed = DH.renderDeckHtml({ md, options: { font: 'system' } });
  assert.ok(collapsed.includes('class="dr-ts-btn"'));
  assert.strictEqual((collapsed.match(/class="dr-ts-btn"/g) || []).length, 1, '行内代码不误加按钮');
  assert.ok(collapsed.includes('class="dr-ts-value"') && !collapsed.includes('class="dr-ts is-open"'));
  assert.ok(collapsed.includes('data:image/png;base64,') && collapsed.includes('2026-12-28') && collapsed.includes('2026 年'));
  assert.ok(collapsed.includes('aria-expanded="false"'));
  const open = DH.renderDeckHtml({ md, options: { font: 'system', timestamps: 'open' } });
  assert.ok(open.includes('class="dr-ts is-open"') && open.includes('aria-expanded="true"'));
  const hidden = DH.renderDeckHtml({ md, options: { font: 'system', timestamps: 'hidden' } });
  assert.ok(!hidden.includes('class="dr-ts-btn"') && !hidden.includes('00:01'));
  assert.ok(hidden.includes('2026-12-28'));
  assert.ok(collapsed.includes('.dr-ts-btn img{width:18px;height:18px'));
  assert.ok(collapsed.includes('data-margin="narrow"') && collapsed.includes('width:100%;margin:0'));
  assert.ok(collapsed.includes('--pad:clamp(4px,1.5vw,16px)'));
  assert.deepStrictEqual(DH.normalizeHtmlOptions({ timestamps: 'OPEN' }).timestamps, 'open');
  assert.deepStrictEqual(DH.normalizeHtmlOptions({ timestamps: 'bad' }).timestamps, 'collapsed');
  assert.ok(!/<button\b[\s\S]*?<\/button>/.test(DH.sanitizeHtmlFragment('<button>bad</button>').html));
});

test('第18批：页内预览左侧缩略图/右侧画布/全屏还原装配，来源与 origin 校验，关闭释放 iframe', () => {
  const js = R('src/pages/slide/preview.js');
  const html = R('slide.html');
  for (const id of ['slPreviewModal', 'slPreviewThumbs', 'slPreviewMain', 'slPreviewFull', 'slPreviewClose', 'slPreviewPrev', 'slPreviewNext']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.ok(/<div class="sl-preview-modal"[^>]*hidden/.test(html));
  assert.ok(js.includes("u.searchParams.set('_snthumb', '1')"));
  assert.ok(js.includes("u.hash = String(n)"));
  assert.ok(js.includes('IntersectionObserver') && js.includes('loading="lazy"'));
  assert.ok(js.includes("sandbox=\"allow-scripts allow-same-origin\""));
  assert.ok(js.includes("e.origin !== location.origin || e.source !== current.frame.contentWindow"));
  assert.ok(js.includes('document.exitFullscreen') && js.includes("textContent = on ? '还原' : '全屏'"));
  assert.ok(js.includes('io.disconnect()') && js.includes("replaceChildren()"));
  assert.ok(js.includes('Number.isInteger(d.slideIndexChanged)'));
  assert.ok(js.includes('stage.shadowRoot') && js.includes('.overlay,.rail,.ctxmenu') && js.includes('vcsop-slide-preview-only'));
  assert.ok(js.includes('.chapter-nav,.cover-footer{display:none!important}'));
  assert.ok(!R('js/slide-render/pku-red.js').includes('vcsop-slide-preview-only'), '预览样式不能写进正式输出');
  const sandbox = { URL, location: { origin: 'http://127.0.0.1:14797', hash: '0' } };
  const fnStart = js.indexOf('function pageUrl('), fnEnd = js.indexOf('function frame(');
  vm.runInNewContext(js.slice(fnStart, fnEnd), sandbox);
  assert.strictEqual(sandbox.pageUrl('/slides/x/index.html?slide=0', 2), '/slides/x/index.html?slide=0&_snthumb=1#2');
  // hash 在 runtime 异步载入前不会生效；加载后必须对真实 deck-stage 调用 goTo，不能只改页码文字。
  const calls = [], controls = { overlay: {}, rail: {}, ctxmenu: {} };
  const styles = {};
  const makeDoc = () => ({
    getElementById: id => styles[id] || null,
    createElement: () => ({ id: '', textContent: '' }),
    head: { appendChild: el => { styles[el.id] = el; } }
  });
  const d = makeDoc();
  const stage = {
    length: 8, index: 0, goTo: n => calls.push(n),
    shadowRoot: {
      getElementById: id => styles[id] || null,
      appendChild: el => { styles[el.id] = el; },
      querySelectorAll: () => Object.values(controls)
    }
  };
  d.querySelector = () => stage;
  const frame = { isConnected: true, classList: { contains: () => false }, contentDocument: d };
  const navStart = js.indexOf('function navigateFrame('), navEnd = js.indexOf('function loadFrame(');
  sandbox.frameTimers = new Map();
  sandbox.setTimeout = () => 1;
  sandbox.clearTimeout = () => {};
  vm.runInNewContext(js.slice(navStart, navEnd), sandbox);
  sandbox.navigateFrame(frame, 2);
  assert.deepStrictEqual(calls, [2]);
  assert.ok(Object.values(controls).every(el => el.hidden === true), '必须隐藏模板 shadow 内的 overlay/rail/ctxmenu');
  assert.ok(styles['vcsop-slide-preview-only'].textContent.includes('.pdf-export-btn,.edit-panel-toggle-btn,.edit-panel,.nav-arrows{display:none!important}'));
  assert.ok(!styles['vcsop-slide-preview-only'].textContent.includes('.chapter-nav'));
  frame.classList.contains = cls => cls === 'sl-preview-thumb-frame';
  stage.index = 2;
  sandbox.navigateFrame(frame, 2);
  assert.ok(styles['vcsop-slide-preview-only'].textContent.includes('.chapter-nav,.cover-footer{display:none!important}'), '仅缩略图隐藏章节导航与封面页脚');
  assert.deepStrictEqual(calls, [2], '已经位于目标页时不重复 goTo');
  assert.ok(R('js/slide-render/pku-red.js').includes('options.useDefaultChapters === true'));
});
