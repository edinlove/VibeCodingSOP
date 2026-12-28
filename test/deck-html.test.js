// 2026-12-28 第 14+15 批（方案文档《VCSOP-DeckScript产物格式（HTML单文件）方案》Q1 A–Q7 A）测试。
// 覆盖：js/deck-html.js 渲染器（骨架 / viewport / CSP、16px 小四、窄边距、目录、章/页卡片、内嵌思源宋体子集与 system 模式、附录 A–D 拆分与折叠、
//   XSS 清洗与 ```html 白名单、5 类图表块 chart/timeline/compare/flow/cards + 非法 JSON 降级、normalizeHtmlOptions / htmlFileName）；
//   src/core/llmRun.js（C_HTML_NOTE 内容、buildCStages(files, {appendNote}) 追加到每段与合并消息，不传时与以前完全一致）；
//   服务端（/api/deckscript/output format=html 保存 md + 同名 .html 并回写 run.c.html、同名 -2；GET /history/html 只读 history/ 下 .html；
//   POST /history/render-html 未保存 400 / 生成 / 已存在 existed；/history/run 返回 cHtml；按文件视图列出 c-html）；
//   前端静态装配（产物格式下拉 + HTML 选项放在 b 预览“调用大模型生成 c”按钮行，不进工具栏设置；生成记录 c.html 页签与“生成 HTML”）。
// 全部使用本地 Mock OpenAI 兼容服务，不访问公网。
'use strict';
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DH = require(path.join(ROOT, 'js', 'deck-html.js'));
const accounts = require(path.join(ROOT, 'voice2md', 'accounts.js'));
const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const BASE = fs.mkdtempSync(path.join(TMPROOT, 'd14-test-'));
const WORK = path.join(BASE, 'vcsop');
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(BASE, 'config.json');
process.env.MD2MIND_WORK_DIR = WORK;
const KEY = 'sk-d14-test-0123456789abcdef';
const HIST = path.join(WORK, 'deckscript', 'history');
const FONT = path.join(ROOT, 'assets', 'fonts', 'source-han-serif-sc-common.woff2');
let LR = null;

const SAMPLE = [
  '# 面向对象内容：HTML 单文件演示',
  '',
  '> 来源：a.md',
  '',
  '## 第 1 章 背景',
  '### 1.1 背景是什么',
  '- 一句话主门：了解背景',
  '- 要点：{{待补:补充数据}}',
  '```chart',
  '{"type":"bar","title":"人口变化","unit":" 万","source":"a 1.2","series":[{"label":"2021","value":37},{"label":"2026","value":148}]}',
  '```',
  '### 1.2 要点',
  '正文段落。',
  '## 第 2 章 结论',
  '### 2.1 结论一',
  '结论正文。',
  '## 附录 A：裁剪说明',
  '- 删除了 XX',
  '## 附录 D：生成信息',
  '- 实际模型：mock',
  '- 生成日期：2026-12-28',
  '```json',
  '{"title":"演示"}',
  '```',
].join('\n');

before(async () => { LR = await import(pathToFileURL(path.join(ROOT, 'src/core/llmRun.js')).href); });
after(() => { fs.rmSync(BASE, { recursive: true, force: true }); });

// ---------- 渲染器 ----------
test('deck-html 渲染：单文件骨架（doctype / viewport-fit / CSP / data-* 属性）、小四 16px、窄边距、目录、章 / 页卡片、待补标记、元信息', () => {
  const html = DH.renderDeckHtml({ md: SAMPLE, meta: { toolVersion: '1.0.35', model: 'mock-model', createdAt: '2026-12-28T10:00:00+08:00', source: 'x.md' }, options: { font: 'system' } });
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="zh-CN" data-theme="auto" data-margin="narrow" data-size="16" data-font="system">/);
  assert.match(html, /<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">/);
  assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; img-src data:">/);
  assert.match(html, /<meta name="generator" content="VCSOP deck-html\/1\.0\.0">/);
  assert.match(html, /<title>面向对象内容：HTML 单文件演示<\/title>/);
  // 小四 = 16px；行高 1.8；思源宋体优先
  assert.ok(html.includes('--fs:16px') && html.includes('font-size:var(--fs)'));
  // 2026-12-28 CDP 发现：A+ 只改 data-size 没有 CSS 规则 → 必须有 17.5px 规则（阅读器 SIZE 含 "17.5"）
  assert.ok(html.includes(':root[data-size="17.5"]{--fs:17.5px}') && html.includes('SIZE=["16","17.5"]'), 'A+ 字号 17.5px 生效');
  assert.ok(html.includes('font-family:"SHS","Source Han Serif SC"'));
  // 窄边距：手机 0 外边距 + 10px 内边距；宽 = 20px
  assert.ok(html.includes('--pad:10px'));
  assert.ok(html.includes(':root[data-margin="narrow"] main{max-width:none;width:100%;margin:0}') && html.includes('--pad:clamp(4px,1.5vw,16px)'));
  assert.ok(html.includes('--pad:20px') && html.includes(':root[data-margin="wide"] main{max-width:820px'));
  // 章 / 页卡片、待补、元信息、目录
  assert.match(html, /<section class="chapter"><h2 id="c1">第 1 章 背景<\/h2>/);
  assert.match(html, /<section class="page"><h3 id="c1-1">1\.1 背景是什么<\/h3>/);
  assert.match(html, /<mark class="dr-todo" title="待补">待补：补充数据<\/mark>/);
  assert.match(html, /<p class="dr-meta">VCSOP 1\.0\.35 · 模型 mock-model · 2026-12-28 10:00 · 源 x\.md<\/p>/);
  assert.ok(html.includes('<a href="#c1" class="l2" data-id="c1">第 1 章 背景</a>'));
  assert.ok(html.includes('<a href="#c2-1" class="l3" data-id="c2-1">2.1 结论一</a>'));
  assert.ok(html.includes('id="drTocBtn"') && html.includes('id="drMargin"') && html.includes('id="drSize"') && html.includes('id="drTheme"') && html.includes('id="drBar"'));
  assert.ok(html.includes('vcsop.reader.'), '阅读器选项记住 localStorage');
  assert.ok(html.includes('prefers-color-scheme:dark') && html.includes(':root[data-theme="dark"]'));
  // 外部资源一律没有：只有内联 <script>（阅读器）与内联 <style>
  assert.ok(!/<script[^>]*\ssrc=/i.test(html));
  assert.ok(!/<link\b/i.test(html));
});

test('deck-html 字体：默认内嵌思源宋体常用字子集（base64 woff2），system 模式不带字体；字体文件随项目分发', () => {
  assert.ok(fs.existsSync(FONT), '字体子集存在');
  const st = fs.statSync(FONT);
  assert.ok(st.size > 500 * 1024 && st.size < 1024 * 1024, '字体大小 ' + st.size);
  const buf = fs.readFileSync(FONT);
  assert.strictEqual(buf.slice(0, 4).toString('latin1'), 'wOF2', 'woff2 魔数');
  DH._resetFontCacheForTest();
  const css = DH.embeddedFontCss();
  assert.match(css, /^@font-face\{font-family:'SHS';src:url\(data:font\/woff2;base64,[A-Za-z0-9+/=]+\) format\('woff2'\)/);
  assert.ok(css.length > 600 * 1024, 'base64 长度 ' + css.length);
  assert.strictEqual(css, '@font-face{font-family:\'SHS\';src:url(data:font/woff2;base64,' + buf.toString('base64') + ") format('woff2');font-display:swap;font-weight:400;font-style:normal;}", '与字体文件逐字节一致');
  const emb = DH.renderDeckHtml({ md: '# 标题', options: {} });
  assert.ok(emb.includes('url(data:font/woff2;base64,'));
  assert.match(emb, /data-font="embedded"/);
  const sys = DH.renderDeckHtml({ md: '# 标题', options: { font: 'system' } });
  assert.ok(!sys.includes('@font-face'));
  assert.ok(sys.length < emb.length / 10, 'system 模式文件小（' + sys.length + ' vs ' + emb.length + '）');
  assert.strictEqual(DH.FONT_REL, 'assets/fonts/source-han-serif-sc-common.woff2');
  const bf = R('scripts/build-frontend.js');
  assert.ok(bf.includes("'js/deck-html.js', 'assets/fonts/source-han-serif-sc-common.woff2'"), 'build-frontend REQUIRED_STATIC 含渲染器与字体');
  const cpa = R('scripts/check-package-assets.js');
  assert.ok(/const deckRequired = \['js\/deck-html\.js', 'assets\/fonts\/source-han-serif-sc-common\.woff2'\];/.test(cpa), 'check-package-assets 三端都必须带');
});

test('deck-html 附录：A/B/D（## 附录 X：…）与文末 ```json（附录 C）拆出，默认折叠，可默认展开；正文不含附录', () => {
  const ex = DH.extractAppendices(SAMPLE);
  assert.deepStrictEqual(ex.appendices.map(a => a.key), ['A', 'C', 'D']);
  assert.strictEqual(ex.appendices[1].json, true);
  assert.strictEqual(ex.appendices[1].text, '{"title":"演示"}');
  assert.ok(!ex.body.includes('附录'), '正文已去掉附录');
  const col = DH.renderDeckHtml({ md: SAMPLE, options: { font: 'system' } });
  assert.ok(col.includes('<footer class="dr-appx-wrap">'));
  assert.strictEqual((col.match(/<details class="dr-appx[ "]/g) || []).length, 3);
  assert.ok(col.includes('<details class="dr-appx dr-json-appx"><summary>附录 C：结构化附录（JSON）</summary>'));
  assert.ok(col.includes('<summary>附录 A：裁剪说明</summary>') && col.includes('<summary>附录 D：生成信息</summary>'));
  assert.ok(!/<details class="dr-appx[^>]*\sopen/.test(col), '默认折叠');
  const open = DH.renderDeckHtml({ md: SAMPLE, options: { appendix: 'open', font: 'system' } });
  assert.strictEqual((open.match(/<details class="dr-appx[^>]*\sopen>/g) || []).length, 3, '默认展开');
  const noAppx = DH.renderDeckHtml({ md: '# 只有正文\n正文', options: { font: 'system' } });
  assert.ok(!noAppx.includes('dr-appx-wrap'));
});

test('deck-html XSS：原始 HTML 转义显示；```html 块白名单（去 script / iframe / on* / javascript: / 外链 img / style url()）；链接 javascript: 去掉', () => {
  const md = [
    '# 安全',
    '',
    '<script>alert(1)</script>',
    '',
    '<img src=x onerror=alert(2)>',
    '',
    '[点我](javascript:alert(3))',
    '',
    '[正常](https://example.com/a)',
    '',
    '![图](https://evil.example/x.png)',
    '',
    '```html',
    '<!-- 注释 --><p onclick="x()" class="a" style="color:red;background:url(http://evil.example/x)">t</p>',
    '<iframe src="https://evil.example"></iframe><a href="javascript:x()" title="k">k</a><img src="http://evil.example/y.png">',
    '<svg><script>alert(4)</script></svg>',
    '```',
  ].join('\n');
  const html = DH.renderDeckHtml({ md, options: { font: 'system' } });
  const body = html.slice(html.indexOf('<main>'), html.indexOf('</main>'));
  assert.ok(!/<script(?![^>]*type="application\/json")[^>]*>\s*alert/i.test(html), '没有可执行的注入脚本');
  assert.ok(!/<iframe/i.test(html) && !/<svg/i.test(html));
  assert.ok(!/<[a-z][^>]*\son\w+\s*=/i.test(body), '真实标签里没有 on* 事件属性（原始 HTML 中的 onerror= 只是转义后的文本）');
  assert.ok(!/href="javascript/i.test(body));
  assert.ok(!/evil\.example\/[xy]\.png/i.test(body), '外链图片不加载');
  assert.ok(!/url\(/i.test(body), 'style 中 url() 被去掉');
  assert.ok(body.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), '原始 HTML 以文本显示');
  assert.ok(body.includes('<a href="https://example.com/a" target="_blank" rel="noopener noreferrer">正常</a>'));
  assert.ok(body.includes('［图片：图］'), 'Markdown 图片只显示文字');
  assert.ok(body.includes('<p class="a" style="color:red;background:">t</p>'), '白名单属性保留，url() 去掉');
  const r = DH.sanitizeHtmlFragment('<!-- c --><p onclick="x" class="a" style="a:b; @import url(x); color:red">t</p><iframe>x</iframe><button>b</button>');
  assert.ok(r.removed >= 3);
  assert.ok(!/iframe|button|onclick|@import|url\(|<!--/.test(r.html));
  assert.strictEqual(DH.cleanStyle('color:red;background:url("x.png")'), 'color:red;background:');
});

test('deck-html 图表块：chart（bar / line / donut）、timeline、compare、flow、cards；非法 JSON 降级为原文 + 提示', () => {
  const bar = DH.blockHtml('chart', '{"type":"bar","title":"人口变化","unit":" 万","source":"a 1.2","series":[{"label":"2021","value":37},{"label":"2026","value":148}]}');
  assert.match(bar, /<figure class="dchart" data-type="bar"><figcaption>人口变化<\/figcaption><svg [^>]*class="dc-svg dc-bar">/);
  assert.ok(bar.includes('class="dc-b"') && bar.includes('>148 万<') && bar.includes('来源：a 1.2'));
  const line = DH.blockHtml('chart', '{"type":"line","series":[{"label":"Q1","value":4},{"label":"Q2","value":6},{"label":"Q3","value":5}]}');
  assert.match(line, /data-type="line"/); assert.ok(line.includes('<polyline') && line.includes('class="dc-poly"') && line.includes('class="dc-dot"'));
  const donut = DH.blockHtml('chart', '{"type":"donut","series":[{"label":"甲","value":1},{"label":"乙","value":3}]}');
  assert.match(donut, /data-type="donut"/); assert.ok(donut.includes('dc-donut') && donut.includes('dc-legend') && donut.includes('<b>75%</b>'));
  const tl = DH.blockHtml('timeline', '{"title":"历程","items":[{"time":"2018","event":"成立","note":"起点"}]}');
  assert.match(tl, /data-type="timeline"/); assert.ok(tl.includes('class="dc-tl"') && tl.includes('<b>2018</b>'));
  const cmp = DH.blockHtml('compare', '{"title":"对比","left":{"title":"现状","items":["慢"]},"right":{"title":"目标","items":["快"]}}');
  assert.match(cmp, /data-type="compare"/); assert.ok(cmp.includes('class="dc-cmp"') && cmp.includes('<h4>现状</h4>') && cmp.includes('<li>快</li>'));
  const fl = DH.blockHtml('flow', '[{"step":1,"text":"调研"},{"text":"实施"}]');
  assert.match(fl, /data-type="flow"/); assert.ok(fl.includes('class="dc-flow"') && fl.includes('<i>2</i><span>实施</span>'));
  const cd = DH.blockHtml('cards', '[{"value":148,"unit":"个","label":"项目","note":"a 3"}]');
  assert.match(cd, /data-type="cards"/); assert.ok(cd.includes('class="dc-cards"') && cd.includes('<b>148<small>个</small></b>'));
  for (const [lang, src, msg] of [['chart', '{bad json', 'JSON 格式错误'], ['chart', '{"type":"radar"}', '未知图表类型：radar'], ['timeline', '[]', '时间线需要'], ['compare', '{"left":{}}', '对比需要'], ['flow', '{"a":1}', '流程需要'], ['cards', '{}', '数字卡需要']]) {
    const e = DH.blockHtml(lang, src);
    assert.ok(e.includes('dr-chart-err') && e.includes('class="dc-err"') && e.includes(msg), lang + ' ' + msg);
    assert.ok(e.includes('data-lang="' + lang + '"'), '降级时按原文显示');
  }
  const raw = DH.blockHtml('python', 'print(1)');
  assert.ok(raw.includes('<pre class="dr-code" data-lang="python"><code>print(1)</code></pre>'));
  const tight = DH.renderMarkdown('# T\n\n## 章\n段落正文\n```timeline\n[{"time":"2018","event":"成立"}]\n```');
  assert.match(tight, /段落正文<\/p>[\s\S]*?data-type="timeline"/, '代码块紧贴上一行也渲染（自动补空行）');
  const html = DH.renderDeckHtml({ md: SAMPLE, options: { font: 'system' } });
  assert.match(html, /<section class="page"><h3 id="c1-1">1\.1 背景是什么<\/h3>[\s\S]*?<figure class="dchart" data-type="bar">/);
});

test('deck-html 选项与文件名：normalizeHtmlOptions 只认枚举值（非法回落默认），htmlFileName 同名换 .html', () => {
  assert.deepStrictEqual(DH.normalizeHtmlOptions(), { font: 'embedded', margins: 'narrow', theme: 'auto', appendix: 'collapsed', timestamps: 'collapsed' });
  assert.deepStrictEqual(DH.normalizeHtmlOptions({ font: 'SYSTEM', margins: 'Wide', theme: 'dark', appendix: 'open' , timestamps: 'collapsed' }), { font: 'system', margins: 'wide', theme: 'dark', appendix: 'open', timestamps: 'collapsed' });
  assert.deepStrictEqual(DH.normalizeHtmlOptions({ font: 'x', margins: 1, theme: 'neon', appendix: null }), { font: 'embedded', margins: 'narrow', theme: 'auto', appendix: 'collapsed' , timestamps: 'collapsed' });
  assert.strictEqual(DH.htmlFileName('讲座底稿-面向对象内容-20261228-101010.md'), '讲座底稿-面向对象内容-20261228-101010.html');
  assert.strictEqual(DH.htmlFileName('C:\\x\\y\\a.MD'), 'a.html');
  assert.strictEqual(DH.htmlFileName('a'), 'a.html');
  assert.strictEqual(DH.htmlFileName(''), '未命名.html');
  assert.strictEqual(DH._internal.guessTitle('## x\n# 真标题'), '真标题');
});

// ---------- llmRun ----------
test('llmRun：C_HTML_NOTE 说明 5 类图表块；buildCStages(files, {appendNote}) 追加到每段与合并消息，不传时与以前完全一致', () => {
  assert.ok(LR.C_HTML_NOTE.includes('```chart') && LR.C_HTML_NOTE.includes('```timeline') && LR.C_HTML_NOTE.includes('```compare') && LR.C_HTML_NOTE.includes('```flow') && LR.C_HTML_NOTE.includes('```cards'));
  assert.ok(LR.C_HTML_NOTE.includes('不要写 CSS、HTML 页面、脚本或配色'));
  assert.ok(LR.C_HTML_NOTE.includes('章节与必备部分必须服从场景') && LR.C_HTML_NOTE.includes('文末仅按要求保留一份生成信息附录 D'));
  const files = [
    { name: 'b-1.md', part: 1, parts: 2, content: '第一份 b' },
    { name: 'b-2.md', part: 2, parts: 2, content: '第二份 b' },
    { name: 'b-merge.md', assemble: true, content: '合并指令' },
  ];
  const plain = LR.buildCStages(files);
  const withNote = LR.buildCStages(files, { appendNote: LR.C_HTML_NOTE });
  assert.strictEqual(plain.length, 3);
  assert.strictEqual(plain[0].messages[0].content, '第一份 b', '不传 appendNote 时与以前一致');
  assert.strictEqual(withNote[0].messages[0].content, '第一份 b\n\n' + LR.C_HTML_NOTE);
  assert.strictEqual(withNote[1].messages[0].content, '第二份 b\n\n' + LR.C_HTML_NOTE);
  const prev = ['输出一', '输出二'];
  const a0 = plain[2].build(prev), a1 = withNote[2].build(prev);
  assert.ok(a0.includes('输出一') && a0.includes('输出二') && !a0.includes('产物增强说明'));
  assert.ok(a1.startsWith(a0.replace(/\s+$/, '')) && a1.endsWith(LR.C_HTML_NOTE), '合并阶段也追加说明');
  assert.strictEqual(LR.buildCStages([{ name: 'x.md', content: '' }], { appendNote: LR.C_HTML_NOTE }).length, 0);
  assert.strictEqual(LR.buildCStages([{ name: 'b-1.md', part: 1, content: '唯一' }], { appendNote: '' })[0].messages[0].content, '唯一', '空说明不追加');
});

// ---------- 服务端 ----------
let mockSrv = null, server = null, port = 0;
const C_TEXT = ['# 面向对象内容：演示', '', '> 来源：a.md', '', '## 第 1 章 背景', '### 1.1 背景是什么', '- 要点一', '```cards', '[{"value":3,"unit":"项","label":"结论"}]', '```', '## 附录 D：生成信息', '- 实际模型：mock'].join('\n');
const mockServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', d => { body += d; });
  req.on('end', () => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    C_TEXT.split('\n').forEach(line => res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: line + '\n' } }] }) + '\n\n'));
    res.write('data: ' + JSON.stringify({ model: 'mock-c-actual', choices: [], usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } }) + '\n\n');
    res.end('data: [DONE]\n\n');
  });
});
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
const origin = () => 'http://127.0.0.1:' + port;
const post = (p, obj) => fetch(origin() + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin(), 'x-vcsop-api': '1' }, body: JSON.stringify(obj || {}) }).then(async r => ({ status: r.status, text: await r.text() }));
const postJson = async (p, obj) => { const r = await post(p, obj); return { status: r.status, json: (() => { try { return JSON.parse(r.text); } catch (_) { return {}; } })() }; };
const getJson = async p => { const r = await fetch(origin() + p, { headers: { Origin: origin() } }); return { status: r.status, json: await r.json().catch(() => ({})) }; };
const getRaw = async p => { const r = await fetch(origin() + p, { headers: { Origin: origin() } }); return { status: r.status, type: r.headers.get('content-type') || '', nosniff: r.headers.get('x-content-type-options') || '', text: await r.text() }; };
let A = null;
function srcFile(name, text) { const dir = fs.mkdtempSync(path.join(TMPROOT, 'd14-src-')); fs.writeFileSync(path.join(dir, name), text); return dir; }

before(async () => {
  const mp = await listen(mockServer);
  A = accounts.save(WORK, { kind: 'llm', type: 'deepseek', name: 'D14 Mock', settings: { baseUrl: 'http://127.0.0.1:' + mp + '/v1', model: 'mock-flash' }, secrets: { apiKey: KEY }, setDefault: true }).account;
  const serverMod = require(path.join(ROOT, 'hosts', 'server.js'));
  await new Promise((resolve, reject) => { server = serverMod.startServer(0, WORK); server.once('error', reject); server.once('listening', () => { port = server.address().port; resolve(); }); });
});
after(async () => {
  await new Promise(r => { if (!server) return r(); const s = server; server = null; s.close(() => r()); s.closeIdleConnections && s.closeIdleConnections(); });
  await new Promise(r => { mockServer.closeAllConnections && mockServer.closeAllConnections(); mockServer.close(() => r()); });
});

const RUN_ID_RE = /^20260302-0900\d\d-[0-9a-f]{6}$/;
async function newRun(stamp) {
  const src = srcFile('讲座底稿.md', '# 背景\n这是全量内容脚本。\n## 方法\n方法正文');
  const r = await post('/api/deckscript/generate', { scenarioId: 'academic-lecture', sources: [{ dir: src, rel: '讲座底稿.md' }], options: { stamp } });
  assert.strictEqual(r.status, 200);
  const j = JSON.parse(r.text);
  assert.ok(RUN_ID_RE.test(j.runId), 'runId=' + j.runId);
  return j.runId;
}

test('服务端：/api/deckscript/output kind=c format=html → 保存 md + 同名 .html（同一 c 文件夹），回写 run.c.html；同名再保存 md 加 -2', async () => {
  const id = await newRun('20260302-090001');
  const o = await postJson('/api/deckscript/output', { kind: 'c', runId: id, base: '讲座底稿', content: C_TEXT, format: 'html', htmlOptions: { font: 'system', margins: 'wide', theme: 'dark', appendix: 'open', timestamps: 'collapsed' },
    meta: { model: 'mock-c-actual', account: { id: A.id, name: A.name }, requestedModel: 'mock-flash', status: 'done', stages: 1 } });
  assert.strictEqual(o.status, 200);
  const j = o.json;
  assert.ok(j.html && !j.html.error, 'html 无错误：' + (j.html && j.html.error));
  const cDir = path.join(HIST, 'c', id);
  assert.strictEqual(path.dirname(j.file.path), cDir.split(path.sep).join('/'));
  assert.match(j.file.name, /^讲座底稿-面向对象内容-\d{8}-\d{6}\.md$/);
  assert.strictEqual(j.html.name, j.file.name.replace(/\.md$/, '.html'), 'HTML 与 c.md 同名');
  // 2026-12-28 CDP 发现：editor.js saveLlmC 按 r.html.file 判断 → 服务端必须返回 file（与 name 相同）
  assert.strictEqual(j.html.file, j.html.name, 'html.file 与 name 相同');
  const hAbs = path.join(cDir, j.html.name);
  assert.ok(fs.existsSync(hAbs));
  const h = fs.readFileSync(hAbs, 'utf8');
  assert.ok(h.startsWith('<!doctype html>'));
  assert.match(h, /data-theme="dark" data-margin="wide" data-size="16" data-font="system"/);
  assert.ok(!h.includes('@font-face'));
  assert.ok(h.includes('class="dc-cards"') && h.includes('<b>3<small>项</small></b>'), 'c 里的 ```cards 块渲染成数字卡');
  assert.ok(h.includes('附录 D：生成信息'));
  assert.strictEqual(j.html.bytes, Buffer.byteLength(h, 'utf8'));
  assert.strictEqual(j.html.font, 'system');
  assert.strictEqual(j.html.rendererVersion, DH.RENDERER_VERSION);
  assert.strictEqual(j.html.rel, 'deckscript/history/c/' + id + '/' + j.html.name);
  const rj = JSON.parse(fs.readFileSync(path.join(HIST, 'runs', id + '.json'), 'utf8'));
  assert.strictEqual(rj.c.html.file, j.html.name);
  assert.strictEqual(rj.c.html.rel, j.html.rel);
  assert.strictEqual(rj.c.html.bytes, j.html.bytes);
  assert.strictEqual(rj.c.html.rendererVersion, '1.0.0');
  assert.strictEqual(rj.c.html.font, 'system');
  assert.ok(Date.parse(rj.c.html.createdAt) > 0);
  // 不带 format 再保存一次（例如生成记录里“保存 c.md”）：md 加 -2，不覆盖
  // 显式同 name 才稳定覆盖命名分支；不能依赖两次 HTTP 调用偶然落在同一秒。
  const o2 = await postJson('/api/deckscript/output', { kind: 'c', runId: id, name: j.file.name, content: C_TEXT });
  assert.strictEqual(o2.status, 200);
  assert.match(o2.json.file.name, /-2\.md$/);
  assert.strictEqual(o2.json.html, null);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(HIST, 'runs', id + '.json'), 'utf8')).c.html.rel, j.html.rel, '再次保存 md 不冲掉 c.html');
});

test('服务端：GET /api/deckscript/history/html 只读 deckscript/history/ 下 .html（text/html + nosniff，越界 / 非 html 403，不存在 404）；history/run 返回 cHtml', async () => {
  const runs = (await getJson('/api/deckscript/history?view=runs&limit=50')).json.items;
  const it = runs.find(x => x.cStatus === 'saved' && x.cFile);
  assert.ok(it, '有已保存 c 的生成记录');
  const d = await getJson('/api/deckscript/history/run?id=' + it.id);
  assert.strictEqual(d.status, 200);
  assert.ok(d.json.cHtml && d.json.cHtml.exists, 'cHtml.exists');
  assert.strictEqual(d.json.cHtml.rel, d.json.run.c.html.rel);
  assert.strictEqual(d.json.cHtml.bytes, fs.statSync(path.join(WORK, ...d.json.cHtml.rel.split('/'))).size);
  assert.strictEqual(d.json.cHtml.font, 'system');
  const r = await getRaw('/api/deckscript/history/html?rel=' + encodeURIComponent(d.json.cHtml.rel));
  assert.strictEqual(r.status, 200);
  assert.match(r.type, /^text\/html; charset=utf-8$/);
  assert.strictEqual(r.nosniff, 'nosniff');
  assert.ok(r.text.startsWith('<!doctype html>'));
  // 按文件视图：type=c 同时列出 c.md 与 c.html（kind=c / c-html）
  const f = (await getJson('/api/deckscript/history?view=files&type=c&limit=50')).json.items.filter(x => x.runId === it.id);
  assert.ok(f.some(x => x.kind === 'c' && /\.md$/.test(x.name)), '按文件列出 c.md');
  const fh = f.find(x => x.kind === 'c-html');
  assert.ok(fh && fh.name === d.json.cHtml.name && fh.rel === d.json.cHtml.rel && fh.bytes > 0, '按文件列出 c.html');
  const saved = (await getJson('/api/deckscript/history?view=files&type=c&cStatus=saved&limit=50')).json.items.filter(x => x.runId === it.id);
  assert.strictEqual(saved.filter(x => x.kind === 'c').length, 2, 'c 状态 = 已保存（c.md 两份：原 + -2）');
  assert.strictEqual(saved.filter(x => x.kind === 'c-html').length, 1, 'c.html 一份');
  assert.ok((await getJson('/api/deckscript/history?view=files&q=' + encodeURIComponent('.html'))).json.total >= 1, '搜索 .html');
  // 越界 / 类型 / 不存在
  const mdRel = d.json.c.savedFile;
  assert.strictEqual((await getRaw('/api/deckscript/history/html?rel=' + encodeURIComponent(mdRel))).status, 403, '只读 .html');
  assert.strictEqual((await getRaw('/api/deckscript/history/html?rel=' + encodeURIComponent('../config.json'))).status, 403, '越界');
  assert.strictEqual((await getRaw('/api/deckscript/history/html?rel=' + encodeURIComponent('historylog/x.html'))).status, 403, '不在 deckscript/history/ 下');
  assert.strictEqual((await getRaw('/api/deckscript/history/html?rel=' + encodeURIComponent(d.json.cHtml.rel.replace(/\.html$/, '-none.html')))).status, 404, '不存在 404');
  assert.strictEqual((await getRaw('/api/deckscript/history/html')).status, 403, '缺 rel 403');
});

test('服务端：POST /history/render-html（Q7 A “为此 c 生成 HTML”）：未保存 c 400；已保存 → 生成并回写；再次调用 existed；c.md 不在 history 下 403', async () => {
  const id = await newRun('20260302-090002');
  const r0 = await postJson('/api/deckscript/history/render-html', { id });
  assert.strictEqual(r0.status, 400, '还没保存 c.md');
  assert.ok(r0.json.error, '有错误说明');
  assert.strictEqual((await postJson('/api/deckscript/history/render-html', { id: 'nope' })).status, 404);
  const o = await postJson('/api/deckscript/output', { kind: 'c', runId: id, base: '讲座底稿', content: C_TEXT, meta: { model: 'mock-c-actual' } });
  assert.strictEqual(o.status, 200);
  assert.strictEqual(o.json.html, null, '不带 format 不生成 HTML');
  const before1 = await getJson('/api/deckscript/history/run?id=' + id);
  assert.ok(before1.json.cHtml == null && before1.json.c.savedFile);
  const r1 = await postJson('/api/deckscript/history/render-html', { id });
  assert.strictEqual(r1.status, 200);
  assert.strictEqual(r1.json.existed, false);
  assert.strictEqual(r1.json.html.name, path.basename(o.json.file.name).replace(/\.md$/, '.html'));
  assert.strictEqual(r1.json.html.font, 'embedded', '默认内嵌字体');
  const hAbs = path.join(WORK, ...r1.json.html.rel.split('/'));
  assert.ok(fs.existsSync(hAbs));
  const h = fs.readFileSync(hAbs, 'utf8');
  assert.ok(h.includes('url(data:font/woff2;base64,'), '历史 c 转 HTML 也内嵌思源宋体');
  assert.ok(h.includes('模型 mock-c-actual'), '元信息写模型');
  const after1 = await getJson('/api/deckscript/history/run?id=' + id);
  assert.ok(after1.json.cHtml && after1.json.cHtml.exists && after1.json.cHtml.rel === r1.json.html.rel);
  const r2 = await postJson('/api/deckscript/history/render-html', { id });
  assert.strictEqual(r2.status, 200);
  assert.strictEqual(r2.json.existed, true, '已存在不重复写');
  assert.strictEqual(fs.readdirSync(path.dirname(hAbs)).filter(n => /\.html$/.test(n)).length, 1);
  // 手写一条 run 记录：c.md 不在 deckscript/history/ 下 → 403
  const bad = { schema: 'vcsop-deckscript-run/1', id: '20260302-090099-abcdef', createdAt: new Date().toISOString(), toolVersion: '1.0.35', scenario: {}, sources: [], outputs: [], overrides: [], c: { savedFile: 'historylog/a/x.md', savedAt: new Date().toISOString() } };
  fs.writeFileSync(path.join(HIST, 'runs', bad.id + '.json'), JSON.stringify(bad));
  const r3 = await postJson('/api/deckscript/history/render-html', { id: bad.id });
  assert.strictEqual(r3.status, 403, 'c.md 不在生成记录目录');
});

// ---------- 前端静态 ----------
test('前端静态：产物格式下拉 + HTML 选项在 b 预览“调用大模型生成 c”按钮行（不进工具栏设置）；生成记录 c.html 页签与“生成 HTML”；?v= 已升级', () => {
  const html = R('deckscript.html');
  assert.match(html, /产物格式[\s\S]{0,300}?<select id="dsCFormat"><option value="md">Markdown（默认）<\/option><option value="html">Markdown \+ HTML 单文件（手机阅读）<\/option><\/select>/);
  const bar = html.slice(html.indexOf('<div class="ds-preview-actions">'), html.indexOf('id="dsLlmGenC"'));
  assert.ok(bar.length > 0);
  for (const id of ['dsLlmAccount', 'dsCFormat', 'dsHtmlOptBtn', 'dsHtmlOpt', 'dsHtmlFont', 'dsHtmlMargins', 'dsHtmlTheme', 'dsHtmlAppendix']) assert.ok(bar.includes('id="' + id + '"'), '按钮行含 ' + id);
  assert.ok(html.includes('目标工具格式'), '配置区原名“输出格式”改为“目标工具格式”（与产物格式区分）');
  assert.match(html, /<button type="button" class="ds-btn" id="dshRenderHtml" hidden title="为此 c\.md 生成 HTML 单文件（手机阅读）">生成 HTML<\/button>/);
  assert.ok(html.indexOf('id="dsCFormat"') > html.indexOf('class="ds-preview-actions"') && html.indexOf('id="dsCFormat"') < html.indexOf('id="dsLlmGenC"'), 'dsCFormat 在“调用大模型生成 c”按钮行');
  for (const f of ['index.html', 'settings.html', 'prompt-optimization.html']) {
    if (!fs.existsSync(path.join(ROOT, f))) continue;
    const s = R(f);
    assert.ok(!s.includes('dsCFormat') && !s.includes('dsHtmlFont'), f + ' 不出现产物格式 / HTML 选项（不进工具栏设置）');
  }
  const css = R('styles/deckscript.css');
  assert.ok(css.includes('.ds-preview-actions { position: relative; }'));
  assert.ok(css.includes('.ds-html-opt { position: absolute; right: 8px; bottom: calc(100% + 2px);'));
  assert.ok(css.includes('#dshContent.is-html') && css.includes('.dsh-html-frame') && css.includes('.dsh-html-wrap[data-w="390"] .dsh-html-frame { width: 390px;'));
  const ed = R('src/pages/deckscript/editor.js');
  assert.ok(ed.includes("const CFMT_KEY = 'vcsop.deck.cFormat';") && ed.includes("const HTML_OPT_KEY = 'vcsop.deck.htmlOpt';"));
  assert.ok(ed.includes('appendNote: C_HTML_NOTE') && ed.includes("format: t.format === 'html' ? 'html' : undefined") && ed.includes('htmlOptions: t.format === \'html\' ? (t.htmlOptions || HTML_OPT_DEFAULT) : undefined'));
  assert.ok(ed.includes('bindHtmlOpt();') && ed.includes('保存 c.md + c.html 到生成记录'));
  assert.ok(ed.includes('r.html && (r.html.file || r.html.name)'), 'saveLlmTask 按 file 或 name 判断 HTML 已生成');
  assert.ok(ed.includes('saveTextFor(cFormat())') && ed.includes("return fmt === 'html' ? '保存 c.md + c.html 到生成记录'"), '按钮文案按格式');
  const hj = R('src/pages/deckscript/history.js');
  assert.ok(hj.includes("kind: 'c-html'") && hj.includes('/api/deckscript/history/render-html') && hj.includes('sandbox="allow-scripts"') && hj.includes("'/api/deckscript/history/html?rel='"));
  assert.ok(hj.includes("'vcsop.deck.htmlPreviewW'") && hj.includes('HTML：未生成'));
  const pkg = JSON.parse(R('package.json'));
  assert.ok(pkg.scripts.test.includes('test/deck-html.test.js'), 'package.json 纳入测试');
  for (const f of ['deckscript.html', 'slide.html', 'voice2md.html']) assert.match(R(f), /styles\/deckscript\.css\?v=2026122813/, f);
});
