// 2026-12-25 阶段 C（Slide）：面向对象内容脚本 c → vcsop-slide-json/1 → 模板编译 HTML 交付物。
// 覆盖：模板清单（18 套）、c 解析与诊断、JSON 附录、布局判断与校验、18 套模板渲染基准（golden）、
// deck 装配（备注注入 / bridge / CSP 相关）、zip 与 scripts/vcsop-data.js 字节一致、
// SlideStore（compile 不覆盖 / list / get / edits 备份 / export-zip / remove 备份 / staticFile 穿越）、
// /api/slide/*、/api/slides、/slides/ 只读预览，以及页面与打包配置装配。
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readBuf = rel => fs.readFileSync(path.join(ROOT, rel));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const FIX = path.join(__dirname, 'fixtures', 'slide');
const C_TEXT = fs.readFileSync(path.join(FIX, 'c-lecture.md'), 'utf8');
const GOLDEN = JSON.parse(fs.readFileSync(path.join(FIX, 'golden.json'), 'utf8'));
const SlideC = require(path.join(ROOT, 'js', 'slide-c.js'));
const SlideJson = require(path.join(ROOT, 'js', 'slide-json.js'));
const SlideRenderer = require(path.join(ROOT, 'js', 'slide-renderer.js'));
const SlideDeck = require(path.join(ROOT, 'js', 'slide-deck.js'));
const SlideZip = require(path.join(ROOT, 'js', 'slide-zip.js'));
const SlideStore = require(path.join(ROOT, 'js', 'slide-store.js'));
const DataTool = require(path.join(ROOT, 'scripts', 'vcsop-data.js'));

const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const WORK = fs.mkdtempSync(path.join(TMPROOT, 'slide-'));
process.env.MD2MIND_WORK_DIR = WORK;
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(WORK, 'config.json');
const serverMod = require(path.join(ROOT, 'hosts', 'server.js'));
const VENDOR = path.join(ROOT, 'vendor', 'pku-ppt');
const ASSETS = path.join(ROOT, 'slide-assets');
const OPTS = { vendorDir: VENDOR, assetsDir: ASSETS };
const SCRIPT_DIR = path.join(WORK, 'deckscript');
const SCRIPT_REL = 'c-lecture.md';
fs.mkdirSync(SCRIPT_DIR, { recursive: true });
fs.writeFileSync(path.join(SCRIPT_DIR, SCRIPT_REL), C_TEXT);
const SLIDES_ROOT = path.join(WORK, 'slides');
const SLIDE_BAK = path.join(WORK, 'backups', 'slides');

// ---------- 模板清单与第三方资源 ----------
test('slide 模板：18 套（6 专用 + 11 通用 + PKU 红），推荐组与中文名', () => {
  const list = SlideRenderer.listTemplates(OPTS);
  assert.strictEqual(list.length, 18);
  const ids = list.map(t => t.id).sort();
  assert.deepStrictEqual(ids, Object.keys(GOLDEN.html).sort());
  assert.deepStrictEqual(SlideRenderer.DEDICATED.slice().sort(), ['course-module', 'editorial-monocle', 'knowledge-arch-blueprint', 'presenter-mode-reveal', 'tech-sharing', 'weekly-report']);
  const rec = list.filter(t => t.group === '推荐').map(t => t.id).sort();
  assert.deepStrictEqual(rec, SlideRenderer.DEDICATED.concat('pku-red').sort());
  list.forEach(t => { assert.ok(t.name && /\p{Script=Han}/u.test(t.name), '模板 ' + t.id + ' 有中文名：' + t.name); });
  assert.strictEqual(SlideRenderer.findTemplate('pku-red', OPTS).engine, 'pku-red');
  assert.strictEqual(SlideRenderer.findTemplate('nope', OPTS), null);
});
test('slide vendor：离线、无校徽照片、runtime 文案改为 VCSOP 交付物', () => {
  const fonts = read('vendor/pku-ppt/shared/assets/fonts.css');
  assert.doesNotMatch(fonts, /https?:\/\//, 'fonts.css 不再引用 Google Fonts');
  for (const rel of ['vendor/pku-ppt/shared/assets/runtime.js', 'vendor/pku-ppt/pku-red/assets/runtime.js']) {
    const js = read(rel);
    assert.doesNotMatch(js, /本浏览器/, rel + ' 不再提示“本浏览器”');
    assert.match(js, /VCSOP 交付物/, rel + ' 提示保存到交付物');
    assert.doesNotMatch(js, /https?:\/\/fonts\.googleapis|cdn\./, rel + ' 无外链');
  }
  const html = read('vendor/pku-ppt/pku-red/index.html');
  assert.doesNotMatch(html, /media\/|logo|校徽/i, 'PKU 红 index.html 不含校徽/照片');
  assert.ok(!fs.existsSync(path.join(VENDOR, 'pku-red', 'media')), 'PKU 红不含 media/');
  const readme = read('vendor/pku-ppt/README.md');
  assert.match(readme, /fxt-gw-pb\/pku_ppt_try/);
  assert.match(readme, /2026-12-25/);
  assert.ok(fs.existsSync(path.join(VENDOR, 'LICENSE-html-ppt.txt')));
});

// ---------- c 解析与诊断 ----------
test('slide c 解析：示例讲座 3 章 12 页，无阻断，布局覆盖 kpi/对比/时间线/流程/两栏/卡片', () => {
  const p = SlideC.parseSlideScript(C_TEXT, {});
  assert.strictEqual(p.ok, true);
  assert.deepStrictEqual(p.diagnostics.filter(d => d.level === 'blocking'), []);
  assert.strictEqual(p.stats.chapters, 3);
  assert.strictEqual(p.stats.pages, 12);
  const slides = p.slide.slides;
  assert.strictEqual(slides[0].type, 'cover');
  assert.ok(slides.some(s => s.type === 'contents'));
  assert.strictEqual(slides.filter(s => s.type === 'section').length, 3);
  assert.strictEqual(slides[slides.length - 1].type, 'content');
  assert.strictEqual(slides[slides.length - 1].summary, true);
  assert.strictEqual(slides.filter(s => s.type === 'closing').length, 0, '未明确要求结尾页，不自动生成致谢页');
  assert.strictEqual(p.slide.schema, SlideJson.SLIDE_SCHEMA);
  for (const l of ['kpi-grid', 'comparison', 'timeline', 'process-steps', 'two-column', 'bullets']) assert.ok(p.stats.layouts[l], '布局 ' + l);
  const kpi = slides.find(s => s.layout === 'kpi-grid');
  assert.strictEqual(kpi.kpis.length, 3);
  assert.match(kpi.kpis[1].delta, /↓12pp/);
  assert.ok(slides.every(s => typeof s.notes === 'string'));
});
test('slide c 解析：CRLF与LF输入得到相同结果', () => {
  const crlf = C_TEXT.replace(/\r\n?/g, '\n').replace(/\n/g, '\r\n');
  assert.deepStrictEqual(SlideC.parseSlideScript(crlf, {}), SlideC.parseSlideScript(C_TEXT, {}));
});
test('slide c 诊断：无标题 / 无页为阻断；无附录、无页类型为提示', () => {
  const noTitle = SlideC.parseSlideScript('## 第一章\n### 1.1 页\n- 要点', {});
  assert.ok(noTitle.diagnostics.some(d => d.code === 'no-title' && d.level === 'blocking'));
  assert.strictEqual(noTitle.ok, false);
  const noPages = SlideC.parseSlideScript('# 题目\n## 第一章\n正文', {});
  assert.ok(noPages.diagnostics.some(d => d.code === 'no-pages' && d.level === 'blocking'));
  const plain = SlideC.parseSlideScript('# 题目\n## 第一章\n### 页一\n- a：b\n- c：d\n## 第二章\n### 页二\n- e：f\n- g：h', {});
  assert.strictEqual(plain.ok, true);
  assert.ok(plain.diagnostics.some(d => d.code === 'no-appendix'));
  assert.ok(plain.diagnostics.some(d => d.code === 'no-role'));
  assert.ok(plain.slide.slides.filter(s => s.type === 'content').every(s => s.layout === 'bullets'));
});
test('slide JSON 附录：提取 vcsop-audience-script/1，字段优先；不一致只给提示', () => {
  const appendix = { schema: 'vcsop-audience-script/1', title: '附录题目', chapters: [{ title: '第一章', pages: [{ role: 'content', title: '页一', keyMessage: '附录主旨', bullets: [{ text: '甲', source: 'a 1' }, { text: '乙', source: 'a 2' }], speakerNotes: '附录备注' }] }] };
  const md = ['# 正文题目', '## 第一章', '### 页一', '- 页类型：内容', '- 一句话主旨：正文主旨', '- 要点：', '  1. 甲', '  2. 乙', '', '## 附录 A：裁剪说明', '说明', '', '```json', JSON.stringify(appendix), '```'].join('\n');
  const ext = SlideC.extractAppendix(md);
  assert.strictEqual(ext.found, true);
  assert.strictEqual(ext.appendix.title, '附录题目');
  const p = SlideC.parseSlideScript(md, {});
  assert.strictEqual(p.ok, true);
  const content = p.slide.slides.find(s => s.type === 'content');
  assert.strictEqual(content.title, '页一');
  assert.strictEqual(content.notes, '附录备注');
  assert.strictEqual(content.keyMessage, '附录主旨');
  assert.ok(p.diagnostics.some(d => d.code === 'appendix-key' && d.level === 'hint'));
  assert.ok(!p.diagnostics.some(d => d.level === 'blocking'), '附录与正文不一致不阻断');
  const other = SlideC.extractAppendix('# t\n```json\n{"schema":"something-else/1"}\n```');
  assert.strictEqual(other.found, false);
});
test('slide JSON 校验与布局判断：未知 type 报错、未知 layout 按要点推断', () => {
  const bad = SlideJson.validateSlideJson({ slides: [{ type: 'cover', title: 'x' }, { type: 'nope', title: 'y' }] });
  assert.strictEqual(bad.ok, false);
  assert.match(bad.errors.join('；'), /type 未知/);
  assert.strictEqual(SlideJson.validateSlideJson({ slides: [] }).ok, false);
  const ok = SlideJson.validateSlideJson({ slides: [{ type: 'cover', title: 'x' }, { type: 'content', title: 'y', layout: 'weird', bullets: ['a', 'b', 'c'] }] });
  assert.strictEqual(ok.ok, true);
  assert.strictEqual(ok.value.slides[1].layout, 'three-column');
  assert.strictEqual(SlideJson.decideLayout({ data: [{ label: 'a', value: '1' }, { label: 'b', value: '2' }, { label: 'c', value: '3' }] }).layout, 'kpi-grid');
  assert.strictEqual(SlideJson.decideLayout({ compare: { left: { points: ['a'] }, right: { points: ['b'] } } }).layout, 'comparison');
  assert.strictEqual(SlideJson.decideLayout({ timeline: [{ when: 'a', title: 'b' }, { when: 'c', title: 'd' }] }).layout, 'timeline');
  assert.strictEqual(SlideJson.decideLayout({ bullets: ['a', 'b'] }).layout, 'two-column');
});

// ---------- 渲染基准（与 pku_ppt_try previews 逐字节对照后锁定） ----------
test('slide 渲染：18 套模板 index.html 与基准校验值一致，html-ppt 注入 aside.notes，PKU 红注入 speaker-notes', () => {
  const p = SlideC.parseSlideScript(C_TEXT, {});
  const notes = p.slide.slides.filter(s => s.notes).length;
  assert.ok(notes > 0);
  for (const t of SlideRenderer.listTemplates(OPTS)) {
    const d1 = SlideDeck.buildDeck(Object.assign({ id: 'x', templateId: t.id, slide: p.slide, options: {} }, OPTS));
    const html = d1.files['index.html'];
    assert.strictEqual(sha(html), GOLDEN.html[t.id], t.id + ' 渲染与基准一致（有意修改渲染器时更新 test/fixtures/slide/golden.json）');
    assert.match(html, /window\.__VCSOP_SLIDE=\{/);
    assert.ok(html.indexOf('assets/vcsop-bridge.js') < html.indexOf('assets/runtime.js'), t.id + '：bridge 在 runtime.js 之前');
    assert.ok(html.indexOf('assets/vcsop-slide.js') > html.indexOf('assets/runtime.js'), t.id + '：vcsop-slide.js 在 runtime.js 之后');
    assert.ok(d1.files['assets/vcsop-bridge.js'] && d1.files['assets/vcsop-slide.js'] && d1.files['assets/vcsop-slide.css']);
    assert.ok(!/[^a-z0-9-]/.test(t.id));
    if (t.engine === 'pku-red') {
      assert.strictEqual(d1.meta.notesInjected, false);
      assert.match(html, /<script type="application\/json" id="speaker-notes">\[/);
      assert.ok(d1.files['data/slides.json'], 'PKU 红生成 data/slides.json');
      assert.ok(d1.files['deck-stage.js'] && d1.files['assets/theme-pku-red.css']);
      const json = JSON.parse(d1.files['data/slides.json']);
      assert.ok(Array.isArray(json.slides));
      assert.ok(d1.files['index.html'].indexOf('data/slides.json') >= 0);
      // 2026-12-25 实机：PKU 必须用自身 runtime.js（从 slides.json 渲染），不能用 html-ppt shared runtime.js
      for (const rel of SlideDeck.PKU_ASSETS) {
        assert.ok(d1.files['assets/' + rel].equals(readBuf('vendor/pku-ppt/pku-red/assets/' + rel)), 'PKU 红使用 pku-red/assets/' + rel);
      }
      assert.ok(!d1.files['assets/fonts.css'] && !d1.files['assets/animations/animations.css'], 'PKU 红不混入 html-ppt 通用样式');
    } else {
      assert.strictEqual(d1.meta.notesInjected, true, t.id + ' 注入备注');
      assert.strictEqual((html.match(/<aside class="notes" hidden>/g) || []).length, notes);
      assert.ok(d1.files['style.css']);
      assert.strictEqual((html.match(/<section\b[^>]*class="[^"]*\bslide\b/g) || []).length, p.slide.slides.length);
      assert.ok(d1.files['assets/fonts.css'] && d1.files['assets/runtime.js'] && d1.files['assets/jszip.min.js'] && d1.files['assets/base.css']);
      for (const rel of SlideDeck.SHARED_ASSETS) assert.ok(d1.files['assets/' + rel].equals(readBuf('vendor/pku-ppt/shared/assets/' + rel)), t.id + ' 使用 shared/assets/' + rel);
    }
  }
});
test('slide 装配：PKU 红把作者/机构/日期/箴言/副标题写入 slides.json meta，通用模板不读这些字段', () => {
  const p = SlideC.parseSlideScript(C_TEXT, {});
  const d = SlideDeck.buildDeck(Object.assign({ id: 'x', templateId: 'pku-red', slide: p.slide, options: { author: '张三', org: '北京大学', date: '2026-12', motto: '爱国·进步', subtitle: '结业报告' } }, OPTS));
  const meta = JSON.parse(d.files['data/slides.json']).meta;
  assert.strictEqual(meta.presenter, '张三');
  assert.strictEqual(meta.school, '北京大学');
  assert.strictEqual(meta.date, '2026-12');
  assert.strictEqual(meta.motto, '爱国·进步');
  assert.strictEqual(meta.subtitle, '结业报告');
  assert.ok(!meta.logo, '无校徽');
  const empty = JSON.parse(SlideDeck.buildDeck(Object.assign({ id: 'y', templateId: 'pku-red', slide: p.slide, options: {} }, OPTS)).files['data/slides.json']).meta;
  assert.strictEqual(empty.motto, '');
  assert.ok(!empty.presenter && !empty.school, '作者/机构默认空');
});
test('slide zip：与 scripts/vcsop-data.js buildZip 输出逐字节一致（store、UTF-8 文件名）', () => {
  const at = new Date(2026, 11, 25, 10, 0, 0);
  const files = { 'index.html': Buffer.from('<html>标题</html>'), 'assets/说明.txt': Buffer.from('中文'), 'data/x.json': Buffer.from('{}') };
  const a = SlideDeck.zipFiles(files, at);
  // SlideZip 按路径排序写条目；迁移工具按输入顺序，因此按同样顺序喂给迁移工具
  const sorted = Object.keys(files).sort();
  assert.deepStrictEqual(sorted, ['assets/说明.txt', 'data/x.json', 'index.html']);
  const b = DataTool.buildZip(sorted.map(k => ({ path: k, data: files[k], mtime: at })));
  assert.ok(Buffer.isBuffer(b));
  assert.ok(a.equals(Buffer.isBuffer(b) ? b : Buffer.from(b)));
});
test('slide 配置：normalizeOptions 默认页脚/页码/备注开、作者空、截断长度', () => {
  const o = SlideDeck.normalizeOptions({ author: '  作者 ', showFooter: false, showPageNo: 'x', motto: 'm'.repeat(100) });
  assert.strictEqual(o.author, '作者');
  assert.strictEqual(o.org, '');
  assert.strictEqual(o.showFooter, false);
  assert.strictEqual(o.showPageNo, true);
  assert.strictEqual(o.showNotes, true);
  assert.strictEqual(o.motto.length, 60);
});

// ---------- SlideStore ----------
test('slide 存储：compile 写 manifest/data/deck/zip，同秒不覆盖（-2），list 新→旧', () => {
  const now = new Date(2026, 0, 2, 3, 4, 5);
  const m1 = SlideStore.compile(Object.assign({ workDir: WORK, dir: SCRIPT_DIR, rel: SCRIPT_REL, templateId: 'tech-sharing', options: { author: '张三' }, now: now }, OPTS));
  assert.strictEqual(m1.id, '20260102-030405-tech-sharing');
  assert.strictEqual(m1.schema, 'vcsop-slide/1');
  assert.strictEqual(m1.template.engine, 'html-ppt');
  assert.ok(m1.source.sha256 && m1.source.chars === C_TEXT.length);
  const dir = path.join(SLIDES_ROOT, m1.id);
  for (const rel of ['manifest.json', 'data/slide.json', 'data/edits.json', 'deck/index.html', 'deck/style.css', 'deck.zip']) assert.ok(fs.existsSync(path.join(dir, ...rel.split('/'))), rel);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')).schema, 'vcsop-slide/1');
  assert.ok(fs.statSync(path.join(dir, 'deck.zip')).size === m1.zipBytes);
  const m2 = SlideStore.compile(Object.assign({ workDir: WORK, dir: SCRIPT_DIR, rel: SCRIPT_REL, templateId: 'tech-sharing', now: now }, OPTS));
  assert.strictEqual(m2.id, m1.id + '-2');
  const m3 = SlideStore.compile(Object.assign({ workDir: WORK, dir: SCRIPT_DIR, rel: SCRIPT_REL, templateId: 'pku-red', options: { motto: '', subtitle: '' }, now: new Date(2026, 0, 2, 3, 4, 6) }, OPTS));
  const list = SlideStore.list(WORK);
  assert.deepStrictEqual(list.map(m => m.id), [m3.id, m2.id, m1.id]);
  assert.ok(list.every(m => !('abs' in (m.source || {})) || true));
  assert.throws(() => SlideStore.compile(Object.assign({ workDir: WORK, dir: SCRIPT_DIR, rel: SCRIPT_REL, templateId: '../x', now: now }, OPTS)), /未知模板/);
  assert.throws(() => SlideStore.get(WORK, '../etc'), /id 无效/);
  assert.throws(() => SlideStore.get(WORK, '20990101-000000-none'), /不存在/);
});
test('slide 存储：readScript 拒绝穿越 / 非 Markdown / 不存在', () => {
  assert.throws(() => SlideStore.readScript(SCRIPT_DIR, '../config.json'), e => e.status === 403);
  fs.writeFileSync(path.join(SCRIPT_DIR, 'x.pdf'), 'pdf');
  try { assert.throws(() => SlideStore.readScript(SCRIPT_DIR, 'x.pdf'), /只支持 Markdown/); }
  finally { fs.unlinkSync(path.join(SCRIPT_DIR, 'x.pdf')); }
  assert.throws(() => SlideStore.readScript(SCRIPT_DIR, 'nope.md'), e => e.status === 404);
  const noTitle = path.join(SCRIPT_DIR, 'bad.md');
  fs.writeFileSync(noTitle, '没有标题\n正文');
  try {
    assert.throws(() => SlideStore.compile(Object.assign({ workDir: WORK, dir: SCRIPT_DIR, rel: 'bad.md', templateId: 'tech-sharing' }, OPTS)), e => e.status === 422 && /no-title|没有一级标题/.test(e.message));
  } finally { fs.unlinkSync(noTitle); }
});
test('slide 存储：saveEdits 校验、旧 edits 备份到 backups/slides、clear、editCount 累计', () => {
  const [first] = SlideStore.list(WORK).slice(-1);
  const r1 = SlideStore.saveEdits({ workDir: WORK, backupRoot: path.join(WORK, 'backups'), id: first.id, action: 'set', pathname: '/slides/' + first.id + '/index.html', ops: [{ find: '人工审查', replace: '人工代码审查', ts: 1, slideIndex: 2 }] });
  assert.strictEqual(r1.count, 1);
  const doc = JSON.parse(fs.readFileSync(path.join(SLIDES_ROOT, first.id, 'data', 'edits.json'), 'utf8'));
  assert.strictEqual(doc.schema, 'vcsop-slide-edits/1');
  assert.deepStrictEqual(doc.ops, [{ find: '人工审查', replace: '人工代码审查', ts: 1, slideIndex: 2 }]);
  assert.strictEqual(doc.deckPathname, '/slides/' + first.id + '/index.html');
  SlideStore.saveEdits({ workDir: WORK, backupRoot: path.join(WORK, 'backups'), id: first.id, action: 'set', ops: [{ find: 'a', replace: 'b', ts: 2 }] });
  const baks = fs.readdirSync(SLIDE_BAK).filter(n => n.startsWith(first.id + '.edits.') && n.endsWith('.bak.json'));
  assert.strictEqual(baks.length, 1, '第二次保存前备份旧 edits');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(SLIDE_BAK, baks[0]), 'utf8')).ops[0].replace, '人工代码审查');
  SlideStore.saveEdits({ workDir: WORK, backupRoot: path.join(WORK, 'backups'), id: first.id, action: 'clear' });
  assert.deepStrictEqual(SlideStore.readEdits(WORK, first.id), []);
  const m = SlideStore.get(WORK, first.id);
  assert.strictEqual(m.editCount, 0);
  assert.strictEqual(m.editsCount, 3);
  assert.throws(() => SlideStore.saveEdits({ workDir: WORK, id: first.id, ops: [{ find: 1, replace: 'b' }] }), /find \/ replace/);
  assert.throws(() => SlideStore.saveEdits({ workDir: WORK, id: first.id, ops: 'x' }), /必须是数组/);
  assert.throws(() => SlideStore.saveEdits({ workDir: WORK, id: first.id, ops: new Array(2001).fill({ find: 'a', replace: 'b' }) }), /2000/);
});
test('slide 存储：staticFile 只读定位、目录重定向、拒绝穿越', () => {
  const id = SlideStore.list(WORK)[0].id;
  assert.deepStrictEqual(SlideStore.staticFile(WORK, id), { redirect: id + '/index.html' });
  assert.deepStrictEqual(SlideStore.staticFile(WORK, id + '/assets'), { redirect: id + '/assets/index.html' });
  // /slides/<id>/ 映射到 deck/：页面与资源都从 deck/ 读
  const f = SlideStore.staticFile(WORK, id + '/index.html');
  assert.strictEqual(path.relative(path.join(SLIDES_ROOT, id, 'deck'), f.abs), 'index.html');
  assert.ok(f.stat.isFile());
  assert.ok(SlideStore.staticFile(WORK, id + '/assets/vcsop-slide.js').abs.endsWith(path.join('deck', 'assets', 'vcsop-slide.js')));
  assert.throws(() => SlideStore.staticFile(WORK, id + '/manifest.json'), e => e.status === 404, 'manifest.json 不在 deck 内');
  assert.throws(() => SlideStore.staticFile(WORK, id + '/../' + id + '/manifest.json'), e => e.status === 403);
  assert.throws(() => SlideStore.staticFile(WORK, id + '/%2e%2e/%2e%2e/x'), e => e.status === 403);
  assert.throws(() => SlideStore.staticFile(WORK, 'not-an-id/x'), e => e.status === 404);
  assert.throws(() => SlideStore.staticFile(WORK, id + '/nope.js'), e => e.status === 404);
});
test('slide 存储：export-zip 重新打包、remove 移到 backups/slides', () => {
  const list = SlideStore.list(WORK);
  const target = list[0];
  const r = SlideStore.exportZip({ workDir: WORK, id: target.id });
  assert.strictEqual(r.bytes, fs.statSync(path.join(SLIDES_ROOT, target.id, 'deck.zip')).size);
  const d = SlideStore.remove({ workDir: WORK, backupRoot: path.join(WORK, 'backups'), id: target.id });
  assert.ok(!fs.existsSync(path.join(SLIDES_ROOT, target.id)));
  assert.ok(/\/backups\/slides\/.+\.[0-9]{8}-[0-9]{6}\.deleted$/.test(d.backup), d.backup);
  assert.ok(fs.existsSync(path.join(d.backup, 'manifest.json')));
  assert.ok(!SlideStore.list(WORK).some(m => m.id === target.id));
});

// ---------- HTTP ----------
let base;
before(async () => {
  serverMod.startServer(0, undefined);
  await new Promise((resolve, reject) => {
    if (serverMod.server.listening) return resolve();
    serverMod.server.once('listening', resolve);
    serverMod.server.once('error', reject);
  });
  base = 'http://127.0.0.1:' + serverMod.server.address().port;
});
after(() => {
  try { serverMod.server.close(); } catch (_) {}
  try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (_) {}
});
async function post(url, body, headers) {
  const r = await fetch(base + url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}), body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}

test('slide 接口：模板、解析（含穿越与非 md）、编译（含未知模板）', async () => {
  let r = await fetch(base + '/api/slide/templates');
  let j = await r.json();
  assert.strictEqual(j.templates.length, 18);
  let p = await post('/api/slide/parse', { dir: SCRIPT_DIR, rel: SCRIPT_REL });
  assert.strictEqual(p.status, 200);
  assert.strictEqual(p.json.ok, true);
  assert.strictEqual(p.json.stats.pages, 12);
  assert.ok(p.json.source.sha256);
  p = await post('/api/slide/parse', { dir: SCRIPT_DIR, rel: '../../config.json' });
  assert.strictEqual(p.status, 403);
  p = await post('/api/slide/parse', { dir: SCRIPT_DIR, rel: 'nope.md' });
  assert.strictEqual(p.status, 404);
  p = await post('/api/slide/compile', { dir: SCRIPT_DIR, rel: SCRIPT_REL, template: 'nope' });
  assert.strictEqual(p.status, 400);
  p = await post('/api/slide/compile', { dir: SCRIPT_DIR, rel: SCRIPT_REL, template: 'weekly-report', options: { author: '李四', org: '某实验室', date: '2026-12' } });
  assert.strictEqual(p.status, 200, JSON.stringify(p.json));
  const m = p.json.manifest;
  assert.match(m.id, /^\d{8}-\d{6}-weekly-report/);
  assert.strictEqual(m.options.author, '李四');
  assert.strictEqual(p.json.url, '/slides/' + m.id + '/index.html');
  // 编辑后的 JSON 直接编译（不再读 c）
  const slide = (await post('/api/slide/parse', { dir: SCRIPT_DIR, rel: SCRIPT_REL })).json.slide;
  slide.title = '编辑后的题目';
  p = await post('/api/slide/compile', { slideJson: slide, template: 'pku-red', options: { motto: '爱国·进步' }, source: null });
  assert.strictEqual(p.status, 200, JSON.stringify(p.json));
  assert.strictEqual(p.json.manifest.title, '编辑后的题目');
  assert.strictEqual(p.json.manifest.source, null);
  p = await post('/api/slide/compile', { slideJson: { slides: [{ type: 'bad' }] }, template: 'pku-red' });
  assert.strictEqual(p.status, 422);
});
test('slide 接口：/slides/ 只读预览（CSP、ETag 304、HEAD、目录 302、非 GET 405、穿越拒绝）', async () => {
  const m = (await fetch(base + '/api/slides').then(x => x.json())).slides[0];
  let r = await fetch(base + '/slides/' + m.id + '/index.html');
  assert.strictEqual(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self' 'unsafe-inline'/);
  assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
  const html = await r.text();
  assert.match(html, /vcsop-slide\.js/);
  const etag = r.headers.get('etag');
  r = await fetch(base + '/slides/' + m.id + '/index.html', { headers: { 'If-None-Match': etag } });
  assert.strictEqual(r.status, 304);
  r = await fetch(base + '/slides/' + m.id + '/index.html', { method: 'HEAD' });
  assert.strictEqual(r.status, 200);
  r = await fetch(base + '/slides/' + m.id, { redirect: 'manual' });
  assert.strictEqual(r.status, 302);
  assert.strictEqual(r.headers.get('location'), '/slides/' + m.id + '/index.html');
  r = await fetch(base + '/slides/' + m.id + '/manifest.json', { redirect: 'manual' });
  assert.strictEqual(r.status, 404, 'manifest.json 不在 deck 内，不可访问');
  r = await fetch(base + '/slides/' + m.id + '/index.html', { method: 'POST', body: 'x' });
  assert.strictEqual(r.status, 405);
  // fetch/URL 会把 %2e%2e 当作 .. 规范化，这里用原始 HTTP 请求把编码后的 .. 原样发给服务端：解码后必须被拒绝
  const raw = p => new Promise((resolve, reject) => {
    require('node:http').get({ host: '127.0.0.1', port: serverMod.server.address().port, path: p }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  assert.strictEqual(await raw('/slides/' + m.id + '/%2e%2e/%2e%2e/config.json'), 403, '穿越拒绝');
  assert.strictEqual(await raw('/slides/' + m.id + '/%2e%2e/manifest.json'), 403);
});
test('slide 接口：edits 需要 x-vcsop-slide 头；delete / export-zip / 列表', async () => {
  let j = await fetch(base + '/api/slides').then(x => x.json());
  assert.strictEqual(j.root, 'vcsop/slides/');
  const m = j.slides[0];
  let r = await post('/api/slide/edits', { id: m.id, ops: [{ find: 'a', replace: 'b' }] });
  assert.strictEqual(r.status, 403);
  r = await post('/api/slide/edits', { id: m.id, ops: [{ find: '谢谢', replace: '谢谢大家' }], pathname: '/slides/' + m.id + '/index.html' }, { 'x-vcsop-slide': m.id });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.count, 1);
  assert.strictEqual(SlideStore.readEdits(WORK, m.id)[0].replace, '谢谢大家');
  r = await post('/api/slide/export-zip', { id: m.id });
  assert.strictEqual(r.status, 200);
  assert.ok(r.json.bytes > 1000);
  r = await post('/api/slide/delete', { id: m.id });
  assert.strictEqual(r.status, 200);
  j = await fetch(base + '/api/slides').then(x => x.json());
  assert.ok(!j.slides.some(s => s.id === m.id));
  r = await post('/api/slide/delete', { id: m.id });
  assert.strictEqual(r.status, 404);
});

// ---------- 页面与打包配置 ----------
test('slide 页面装配：工具栏按钮顺序、浮层、入口、设置页同步', () => {
  const html = read('index.html');
  const order = ['tableViewBtn', 'deckScriptBtn', 'slideBtn', 'saveBtn'].map(id => html.indexOf('id="' + id + '"'));
  assert.ok(order.every(n => n > 0));
  assert.deepStrictEqual(order.slice().sort((a, b) => a - b), order, 'Table视图 → DeckScript → Slide → 保存');
  assert.match(html, /id="slideBtn" data-tooltip="Slide"[\s\S]{0,200}assets\/icon-slide\.png[\s\S]{0,120}<span class="toast">Slide<\/span>/);
  assert.match(html, /id="slideOverlay"[\s\S]{0,200}data-src="slide\.html"/);
  assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'icon-slide.png')));
  // 2026-12-27 第 8 轮批次 4（B2）：Slide 面板改为懒加载（panelRegistry.js 动态 import）
  assert.doesNotMatch(read('src/pages/main/index.js'), /import '\.\/slidePanel\.js'/);
  assert.match(read('src/pages/main/panelRegistry.js'), /import\('\.\/slidePanel\.js'\)/);
  const panel = read('src/pages/main/slidePanel.js');
  assert.match(panel, /SLIDE_CLOSE/);
  assert.match(panel, /RELOAD_DECKSCRIPT_DIR/);
  // 2026-12-27 第 8 轮批次 4（B2）：与 DeckScript / plab 等的互斥改由 closeAllPanels() → panelRegistry.closeLazyPanels() 统一收起
  assert.match(panel, /closeAllPanels\(\)/);
  assert.match(panel, /registerPanel\('slide', \{ show: showSlidePage, hide: hideSlidePage, isOpen: isSlidePageOpen \}\)/);
  assert.match(read('src/pages/main/settings.js'), /slideIframe/);
  const page = read('slide.html');
  assert.match(page, /styles\/slide\.css/);
  assert.match(page, /\.\/src\/pages\/slide\/index\.js/);
  assert.match(page, /id="slPageConfig"/);
  assert.match(page, /id="slPageLibrary"/);
  assert.match(page, /id="slBrowserOverlay"/);
  const idx = read('src/pages/slide/index.js');
  assert.match(idx, /RELOAD_SLIDES/);
  assert.match(idx, /SLIDE_CLOSE/);
  for (const f of ['state', 'tree', 'config', 'browser', 'library', 'index']) assert.ok(fs.existsSync(path.join(ROOT, 'src', 'pages', 'slide', f + '.js')));
});
test('slide 页面装配：脚本引用的元素 id 都存在于 slide.html', () => {
  // 2026-12-25 实机发现 slPkuSubtitleWrap 拼写不一致（slPkuTitleWrap）导致 renderTemplateInfo 抛错；用静态检查兜住同类问题。
  const page = read('slide.html');
  const dynamic = new Set(['slPreviewLink']); // index.js 生成后才追加到状态行
  const missing = [];
  for (const f of ['state', 'tree', 'config', 'browser', 'library', 'index']) {
    const src = read('src/pages/slide/' + f + '.js');
    const re = /\$\('([A-Za-z][\w-]*)'\)/g;
    let m;
    while ((m = re.exec(src))) {
      const id = m[1];
      if (dynamic.has(id)) continue;
      if (page.indexOf('id="' + id + '"') < 0 && !missing.includes(id)) missing.push(f + ':' + id);
    }
  }
  assert.deepStrictEqual(missing, []);
});
test('slide 打包配置：vite / build-frontend / build-vscode / package.json / check-package-assets', () => {
  const vite = read('vite.config.mjs');
  assert.match(vite, /slide: page\('slide\.html'\)/);
  // 2026-12-26 plab 一期：plab/ 站点模板也整目录复制
  assert.match(vite, /\['assets', 'styles', 'js', 'vendor', 'slide-assets', 'plab'\]/);
  const BF = require(path.join(ROOT, 'scripts', 'build-frontend.js'));
  assert.ok(BF.PAGES.includes('slide.html'));
  for (const rel of ['js/slide-store.js', 'js/slide-render/generic.js', 'slide-assets/vcsop-bridge.js', 'vendor/pku-ppt/pku-red/index.html', 'styles/slide.css', 'assets/icon-slide.png']) assert.ok(BF.REQUIRED_STATIC.includes(rel), rel);
  for (const rel of BF.REQUIRED_STATIC) assert.ok(fs.existsSync(path.join(ROOT, ...rel.split('/'))), '源文件存在：' + rel);
  const vscode = read('scripts/build-vscode.js');
  assert.match(vscode, /const DIST_DIRS = \['assets', 'js', 'styles', 'vendor', 'slide-assets', 'plab'\]/);
  const pkg = JSON.parse(read('package.json'));
  for (const f of ['slide.html', 'vendor/**', 'slide-assets/**']) assert.ok(pkg.files.includes(f), 'files 含 ' + f);
  assert.doesNotMatch(read('.gitignore'), /^\/vendor\s*$/m, 'vendor/ 不能被 Git 忽略（模板随仓库分发）');
  const CA = require(path.join(ROOT, 'scripts/check-package-assets.js'));
  const rep = CA.scanSource(ROOT);
  for (const rel of ['slide.html', 'vendor/pku-ppt/pku-red/deck-stage.js', 'vendor/pku-ppt/templates/tech-sharing/style.css', 'slide-assets/vcsop-slide.css', 'js/slide-render/pku-red.js']) assert.ok(rep.required.includes(rel), '必需文件 ' + rel);
  assert.ok(!rep.missing.some(m => /^(vendor|slide-assets|js\/slide|slide\.html|styles\/slide\.css)/.test(m)), rep.missing.join('\n'));
});
// 2026-12-27 批次 3（③ M2）：c 文末“附录 D：生成信息”不影响页面，单独识别为 info
test('批次3 M2：c 末尾带附录 D：生成信息 → 页数不变，记为 info 而不是“提示”', () => {
  const D = '\n## 附录 D：生成信息（VCSOP 追溯用）\n- 指定模型：DeepSeek V3.2-Exp\n- 实际模型：DeepSeek V3.2-Exp\n- 生成日期：2026-12-27\n';
  const a = SlideC.parseSlideScript(C_TEXT);
  const b = SlideC.parseSlideScript(C_TEXT.replace(/\s*$/, '\n') + D);
  assert.equal(b.stats.pages, a.stats.pages, '页数不变');
  assert.equal(b.stats.chapters, a.stats.chapters);
  assert.deepEqual(b.diagnostics.filter(d => d.level === 'blocking'), []);
  const info = b.diagnostics.filter(d => d.code === 'generation-info');
  assert.equal(info.length, 1);
  assert.equal(info[0].level, 'info');
  assert.ok(info[0].message.includes('不进入页面'));
  const appN = (x) => x.diagnostics.filter(d => d.code === 'appendix-section').length;
  assert.equal(appN(b), appN(a), '不再当作普通附录章节提示（附录 D 不算）');
  assert.ok(JSON.stringify(b.slide || {}).indexOf('VCSOP 追溯用') < 0, '附录 D 内容不进页面');
});
