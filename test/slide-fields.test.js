// 2026-12-27 第 7 批（C-4 C）：按字段编辑。
// 覆盖：parsePath / normalizeOp 白名单；applyFieldOps set/insert/remove 与越界、非法路径；diffSlide ↔ applyFieldOps 往返；
// 版式 A 自动重算 / B 锁定 / C 手动同族（跨族 400）、溢出与素材缺失警告；rebuild（deck 备份、id 不变、data/slide.json 不变、
// edits.json 保留查找替换 ops、updatedAt 乐观锁、zip 重新生成）；resetFields（只清字段 / 清全部）；两引擎重建；
// HTTP：GET/POST /api/slide/fields、/api/slide/fields/reset、409；页面静态装配（卡片按钮、抽屉结构、Esc、?v=）。
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const SlideC = require(path.join(ROOT, 'js', 'slide-c.js'));
const SlideStore = require(path.join(ROOT, 'js', 'slide-store.js'));
const F = require(path.join(ROOT, 'js', 'slide-fields.js'));
const C_TEXT = fs.readFileSync(path.join(__dirname, 'fixtures', 'slide', 'c-lecture.md'), 'utf8');
const VENDOR = path.join(ROOT, 'vendor', 'pku-ppt');
const ASSETS = path.join(ROOT, 'slide-assets');
const OPTS = { vendorDir: VENDOR, assetsDir: ASSETS };

const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const WORK = fs.mkdtempSync(path.join(TMPROOT, 'slide-fields-'));
process.env.MD2MIND_WORK_DIR = WORK;
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(WORK, 'config.json');
const BAK = path.join(WORK, 'backups');
const SLIDE_BAK = path.join(BAK, 'slides');
const SLIDE = SlideC.parseSlideScript(C_TEXT, {}).slide;
function compileOne(templateId, extra) {
  return SlideStore.compile(Object.assign({ workDir: WORK, backupRoot: BAK, templateId: templateId, slide: JSON.parse(JSON.stringify(SLIDE)), options: { title: '' } }, extra || {}, OPTS));
}
function deckText(id, rel) { return fs.readFileSync(path.join(SlideStore.deliverableDir(WORK, id), rel), 'utf8'); }
function firstContent(slide) { return slide.slides.findIndex(s => s.type === 'content'); }

test('slide-fields：parsePath / normalizeOp 白名单（防原型污染）', () => {
  assert.deepStrictEqual(F.parsePath('kpis[1].value'), [{ key: 'kpis', index: 1 }, { key: 'value', index: null }]);
  assert.deepStrictEqual(F.parsePath('compare.left.points[0]'), [{ key: 'compare', index: null }, { key: 'left', index: null }, { key: 'points', index: 0 }]);
  assert.throws(() => F.parsePath('__proto__'), /不允许/);
  assert.throws(() => F.parsePath('constructor.prototype.x'), /不允许/);
  assert.throws(() => F.parsePath('a..b'), /无效/);
  assert.throws(() => F.normalizeOp({ type: 'set', slideIndex: -1, path: 'title', value: 'x' }), /slideIndex/);
  assert.throws(() => F.normalizeOp({ type: 'layout', slideIndex: 0, mode: 'manual', layout: 'nope' }), /版式无效/);
  assert.deepStrictEqual(F.normalizeOp({ type: 'layout', slideIndex: 2, mode: 'auto' }), { type: 'layout', slideIndex: 2, mode: 'auto', ts: 0 });
});

test('slide-fields：applyFieldOps set / insert / remove、字段白名单、越界', () => {
  const base = JSON.parse(JSON.stringify(SLIDE));
  const ci = firstContent(base);
  let r = F.applyFieldOps(base, [
    { type: 'set', slideIndex: ci, path: 'title', value: '新标题' },
    { type: 'insert', slideIndex: ci, path: 'bullets', index: 0, value: '新增要点' },
    { type: 'set', slideIndex: 0, path: 'notes', value: '封面备注' }
  ]);
  assert.strictEqual(r.slide.slides[ci].title, '新标题');
  assert.strictEqual(r.slide.slides[ci].bullets[0], '新增要点');
  assert.strictEqual(r.slide.slides[0].notes, '封面备注');
  assert.strictEqual(base.slides[ci].title, SLIDE.slides[ci].title, '不修改传入的 base');
  r = F.applyFieldOps(r.slide, [{ type: 'remove', slideIndex: ci, path: 'bullets[0]' }]);
  assert.notStrictEqual(r.slide.slides[ci].bullets[0], '新增要点');
  assert.throws(() => F.applyFieldOps(base, [{ type: 'set', slideIndex: 0, path: 'layout', value: 'cards' }]), /不能修改字段/);
  assert.throws(() => F.applyFieldOps(base, [{ type: 'set', slideIndex: 99, path: 'title', value: 'x' }]), /不存在/);
  assert.throws(() => F.applyFieldOps(base, [{ type: 'remove', slideIndex: ci, path: 'bullets[99]' }]), /越界/);
  assert.throws(() => F.applyFieldOps(base, [{ type: 'set', slideIndex: ci, path: 'bullets', value: ['x'.repeat(6000)] }]), /超过/);
  assert.throws(() => F.applyFieldOps(base, [{ type: 'insert', slideIndex: ci, path: 'bullets[0]', index: 0, value: 'x' }]), /不能带下标/);
});

test('slide-fields：diffSlide 与 applyFieldOps 往返一致（要点增删、数据项、对比、标题）', () => {
  const base = JSON.parse(JSON.stringify(SLIDE));
  const draft = JSON.parse(JSON.stringify(SLIDE));
  const ci = firstContent(base);
  const c = draft.slides[ci];
  c.title = '人工审查的瓶颈（修订）';
  c.bullets = ['A', 'B', c.bullets[0] || 'C'];
  c.bullets.splice(1, 1); // ['A', 原第一条]
  const kp = draft.slides.find(s => Array.isArray(s.kpis) && s.kpis.length);
  if (kp) { kp.kpis[0].value = '99%'; kp.kpis.push({ label: '新增', value: '1', delta: '' }); }
  const cmp = draft.slides.find(s => s.compare);
  if (cmp) cmp.compare.left.title = '左（改）';
  const ops = F.diffSlide(base, draft);
  assert.ok(ops.some(o => o.type === 'set' && o.path === 'title'));
  const back = F.applyFieldOps(base, ops).slide;
  ['title', 'bullets'].forEach(k => assert.deepStrictEqual(back.slides[ci][k], draft.slides[ci][k], k));
  if (kp) assert.deepStrictEqual(back.slides.find(s => s.id === kp.id).kpis, kp.kpis);
  if (cmp) assert.deepStrictEqual(back.slides.find(s => s.id === cmp.id).compare, cmp.compare);
  assert.deepStrictEqual(F.diffSlide(base, JSON.parse(JSON.stringify(SLIDE))), [], '无改动 → 无 op');
  const bad = JSON.parse(JSON.stringify(SLIDE)); bad.slides.push({ type: 'closing', title: 'x' });
  assert.throws(() => F.diffSlide(base, bad), /页数不能增删/);
});

test('slide-fields：版式 A 自动 / B 锁定 / C 手动同族；溢出与素材缺失警告', () => {
  const base = JSON.parse(JSON.stringify(SLIDE));
  const ci = base.slides.findIndex(s => s.type === 'content' && (s.bullets || []).length >= 2 && !s.compare && !s.kpis && !s.timeline && !s.steps);
  const idx = ci >= 0 ? ci : firstContent(base);
  // A：删到 2 条 → 自动重算
  const ops = [
    { type: 'set', slideIndex: idx, path: 'bullets', value: ['一', '二', '三', '四'] },
    { type: 'set', slideIndex: idx, path: 'bullets', value: ['一', '二'] }
  ];
  let r = F.finalize(base, ops);
  assert.strictEqual(r.slide.slides[idx].layout, 'two-column');
  // B：锁定 cards，再删成 1 条 → 版式保持 cards
  r = F.finalize(base, [{ type: 'set', slideIndex: idx, path: 'bullets', value: ['一', '二', '三', '四'] }, { type: 'layout', slideIndex: idx, mode: 'lock', layout: 'cards' }, { type: 'remove', slideIndex: idx, path: 'bullets[0]' }]);
  assert.strictEqual(r.slide.slides[idx].layout, 'cards');
  assert.strictEqual(r.slide.slides[idx].layoutMode, 'lock');
  // 溢出警告
  r = F.finalize(base, [{ type: 'set', slideIndex: idx, path: 'bullets', value: ['1', '2', '3', '4', '5', '6', '7', '8'] }, { type: 'layout', slideIndex: idx, mode: 'lock', layout: 'three-column' }]);
  assert.ok(r.warnings.some(w => w.indexOf('three-column 版式建议不超过 3 条') >= 0), '三栏超过 3 条 → 溢出警告');
  // C：手动同族 ok，跨族 400
  r = F.finalize(base, [{ type: 'set', slideIndex: idx, path: 'bullets', value: ['一', '二', '三'] }, { type: 'layout', slideIndex: idx, mode: 'manual', layout: 'bullets' }]);
  assert.strictEqual(r.slide.slides[idx].layout, 'bullets');
  assert.strictEqual(r.slide.slides[idx].layoutMode, 'manual');
  assert.throws(() => F.finalize(base, [{ type: 'layout', slideIndex: idx, mode: 'manual', layout: 'timeline' }]), /不同族/);
  // 对比素材缺失
  const t = base.slides.findIndex(s => s.type === 'content' && s.timeline && s.timeline.length >= 2);
  if (t >= 0) {
    r = F.finalize(base, [{ type: 'layout', slideIndex: t, mode: 'lock', layout: 'timeline' }, { type: 'set', slideIndex: t, path: 'timeline', value: [] }]);
    assert.ok(r.warnings.some(w => w.indexOf('第 ' + (t + 1) + ' 页') === 0), '锁定时间线但清空素材 → 警告');
  }
  // 非内容页不受影响
  r = F.finalize(base, []);
  assert.strictEqual(r.layouts[0].mode, 'fixed');
});

test('slide-fields：rebuild 备份旧 deck、id 不变、data/slide.json 不变、edits.json 保留查找替换、两引擎、乐观锁', () => {
  const m = compileOne('pku-red');
  const basePath = path.join(SlideStore.deliverableDir(WORK, m.id), 'data', 'slide.json');
  const baseBefore = fs.readFileSync(basePath, 'utf8');
  // 先在预览页里做一次查找替换（bridge → /api/slide/edits）
  SlideStore.saveEdits({ workDir: WORK, backupRoot: BAK, id: m.id, ops: [{ find: 'zzz-not-there', replace: 'x' }], pathname: '/slides/' + m.id + '/index.html' });
  let st = SlideStore.fieldState(WORK, m.id);
  const draft = JSON.parse(JSON.stringify(st.effective));
  const ci = firstContent(draft);
  draft.slides[ci].title = '重建后的标题甲';
  const r = SlideStore.rebuild(Object.assign({ workDir: WORK, backupRoot: BAK, id: m.id, slide: draft, expectUpdatedAt: st.updatedAt }, OPTS));
  assert.strictEqual(r.manifest.id, m.id, 'id 不变');
  assert.strictEqual(fs.readFileSync(basePath, 'utf8'), baseBefore, 'data/slide.json 保持生成时内容');
  assert.ok(r.backup && fs.existsSync(path.join(r.backup, 'deck', 'index.html')), '旧 deck 备份到 backups/slides/<id>.deck.<stamp>/');
  assert.ok(fs.existsSync(path.join(r.backup, 'deck.zip')), '旧 deck.zip 备份');
  const html = deckText(m.id, 'deck/index.html');
  assert.ok(deckText(m.id, 'deck/data/slides.json').includes('重建后的标题甲'), 'pku-red：正文进 deck/data/slides.json');
  const edits = JSON.parse(fs.readFileSync(path.join(SlideStore.deliverableDir(WORK, m.id), 'data', 'edits.json'), 'utf8'));
  assert.strictEqual(edits.fieldOps.length, r.fieldOps.length);
  assert.strictEqual(edits.ops.length, 1, '查找替换 ops 保留');
  assert.ok(html.includes('zzz-not-there'), 'bridge 仍注入查找替换');
  const zip = fs.statSync(path.join(SlideStore.deliverableDir(WORK, m.id), 'deck.zip'));
  assert.ok(zip.size > 1000, 'deck.zip 重新生成');
  const m2 = SlideStore.get(WORK, m.id);
  assert.strictEqual(m2.fieldEditCount, 1);
  assert.notStrictEqual(m2.updatedAt, m.updatedAt);
  assert.notStrictEqual(m2.slideJsonSha256, m.slideJsonSha256);
  // 乐观锁
  assert.throws(() => SlideStore.rebuild(Object.assign({ workDir: WORK, id: m.id, slide: draft, expectUpdatedAt: st.updatedAt }, OPTS)), /已在他处修改/);
  // saveEdits 不覆盖 fieldOps
  SlideStore.saveEdits({ workDir: WORK, backupRoot: BAK, id: m.id, ops: [{ find: 'a', replace: 'b' }] });
  assert.strictEqual(SlideStore.readEditsDoc(WORK, m.id).fieldOps.length, r.fieldOps.length);
  // html-ppt 引擎
  const h = compileOne('tech-sharing');
  const hs = SlideStore.fieldState(WORK, h.id);
  const hd = JSON.parse(JSON.stringify(hs.effective));
  hd.slides[firstContent(hd)].title = '通用引擎标题乙';
  SlideStore.rebuild(Object.assign({ workDir: WORK, backupRoot: BAK, id: h.id, slide: hd, expectUpdatedAt: hs.updatedAt }, OPTS));
  assert.ok(deckText(h.id, 'deck/index.html').includes('通用引擎标题乙'));
});

test('slide-fields：resetFields 只清字段 / 清全部（含查找替换）', () => {
  const m = compileOne('pku-red');
  const st = SlideStore.fieldState(WORK, m.id);
  const origTitle = st.effective.slides[firstContent(st.effective)].title;
  const draft = JSON.parse(JSON.stringify(st.effective));
  draft.slides[firstContent(draft)].title = '临时标题';
  const r1 = SlideStore.rebuild(Object.assign({ workDir: WORK, backupRoot: BAK, id: m.id, slide: draft }, OPTS));
  SlideStore.saveEdits({ workDir: WORK, backupRoot: BAK, id: m.id, ops: [{ find: 'x', replace: 'y' }] });
  let r = SlideStore.resetFields(Object.assign({ workDir: WORK, backupRoot: BAK, id: m.id, all: false, expectUpdatedAt: SlideStore.get(WORK, m.id).updatedAt }, OPTS));
  assert.strictEqual(r.fieldOps.length, 0);
  let doc = SlideStore.readEditsDoc(WORK, m.id);
  assert.strictEqual(doc.ops.length, 1, 'all=false 保留查找替换');
  const html = deckText(m.id, 'deck/index.html');
  assert.ok(!html.includes('临时标题'), '回到生成时内容');
  assert.ok(SlideStore.fieldState(WORK, m.id).effective.slides[firstContent(st.effective)].title === origTitle);
  r = SlideStore.resetFields(Object.assign({ workDir: WORK, backupRoot: BAK, id: m.id, all: true, expectUpdatedAt: SlideStore.get(WORK, m.id).updatedAt }, OPTS));
  doc = SlideStore.readEditsDoc(WORK, m.id);
  assert.strictEqual(doc.ops.length, 0, 'all=true 清空查找替换');
  assert.ok(!deckText(m.id, 'deck/index.html').includes('"find"'), 'bridge 不再带旧 ops');
  assert.ok(r1.manifest.id === m.id);
  assert.ok(fs.readdirSync(SLIDE_BAK).some(n => new RegExp('^' + m.id + '\\.edits\\.\\d{8}-\\d{6}\\.bak\\.json$').test(n)), '重建前备份 edits.json');
});

test('slide-fields：页面静态装配（卡片按钮、抽屉结构、Esc、保存/重置接口、?v=）', () => {
  const html = read('slide.html');
  assert.match(html, /<div class="sl-fd-overlay" id="slFieldDrawer" hidden>/);
  for (const id of ['slFdTitle', 'slFdMeta', 'slFdMsg', 'slFdReload', 'slFdReset', 'slFdResetAll', 'slFdPreview', 'slFdSave', 'slFdClose', 'slFdPages', 'slFdForm']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.match(html, /id="slFdClose"[^>]*class="settings-close-btn"|class="settings-close-btn" id="slFdClose"/);
  assert.match(html, /styles\/slide\.css\?v=2026122706/, '第 7 批改 slide.css → ?v=2026122706');
  const lib = read('src/pages/slide/library.js');
  assert.match(lib, /actBtn\('fields', IC\.fields/);
  assert.match(lib, /import \{ openFields \} from '\.\/fields\.js'/);
  const fld = read('src/pages/slide/fields.js');
  assert.match(fld, /postJson\('\/api\/slide\/fields'/);
  assert.match(fld, /postJson\('\/api\/slide\/fields\/reset'/);
  assert.match(fld, /expectUpdatedAt: f\.expectUpdatedAt/);
  assert.match(fld, /锁定当前版式/);
  assert.match(fld, /自动重算（按内容）/);
  assert.match(fld, /手动选择（同族）/);
  const idx = read('src/pages/slide/index.js');
  assert.match(idx, /if \(isFieldsOpen\(\)\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); closeFields\(\); return; \}/);
  assert.ok(idx.indexOf('isBrowserOpen()') < idx.indexOf('isFieldsOpen()'), '浏览器弹窗优先于抽屉处理 Esc');
  const css = read('styles/slide.css');
  assert.match(css, /\.sl-fd-overlay \{ position: fixed; inset: 0;/);
  assert.match(css, /body\.sl-fd-open \.ds-footer \{ visibility: hidden; \}/);
  const server = read('hosts/server.js');
  assert.match(server, /urlPath === '\/api\/slide\/fields' && req\.method === 'GET'/);
  assert.match(server, /urlPath === '\/api\/slide\/fields' && req\.method === 'POST'/);
  assert.match(server, /urlPath === '\/api\/slide\/fields\/reset' && req\.method === 'POST'/);
});

let base;
let serverMod;
before(async () => {
  serverMod = require(path.join(ROOT, 'hosts', 'server.js'));
  await new Promise((resolve, reject) => {
    if (serverMod.server && serverMod.server.listening) return resolve();
    serverMod.startServer(0, undefined);
    serverMod.server.once('listening', resolve);
    serverMod.server.once('error', reject);
  });
  base = 'http://127.0.0.1:' + serverMod.server.address().port;
});
after(() => { try { serverMod.server.close(); } catch (_) {} });
const post = (url, body) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('slide-fields HTTP：GET fields → POST 重建 → 409 乐观锁 → 跨族 400 → reset', async () => {
  const m = compileOne('weekly-report');
  let r = await fetch(base + '/api/slide/fields?id=' + encodeURIComponent(m.id)).then(x => x.json());
  assert.ok(r.ok && r.effective && r.base && Array.isArray(r.layouts));
  const draft = r.effective;
  const ci = firstContent(draft);
  draft.slides[ci].title = 'HTTP 改标题';
  let p = await post('/api/slide/fields', { id: m.id, expectUpdatedAt: r.updatedAt, slide: draft });
  assert.strictEqual(p.status, 200);
  let j = await p.json();
  assert.ok(j.fieldOps.length >= 1);
  assert.ok(j.manifest.id === m.id);
  const html = await fetch(base + '/slides/' + m.id + '/index.html').then(x => x.text());
  assert.ok(html.includes('HTTP 改标题'));
  p = await post('/api/slide/fields', { id: m.id, expectUpdatedAt: r.updatedAt, slide: draft });
  assert.strictEqual(p.status, 409);
  const d2 = j.effective;
  d2.slides[ci].layoutMode = 'manual';
  d2.slides[ci].layout = 'timeline';
  p = await post('/api/slide/fields', { id: m.id, expectUpdatedAt: j.manifest.updatedAt, slide: d2 });
  assert.strictEqual(p.status, 400);
  j = await (await fetch(base + '/api/slide/fields?id=' + encodeURIComponent(m.id))).json();
  p = await post('/api/slide/fields/reset', { id: m.id, all: false, expectUpdatedAt: j.updatedAt });
  assert.strictEqual(p.status, 200);
  j = await p.json();
  assert.strictEqual(j.fieldOps.length, 0);
  const html2 = await fetch(base + '/slides/' + m.id + '/index.html').then(x => x.text());
  assert.ok(!html2.includes('HTTP 改标题'));
  p = await post('/api/slide/fields', { id: 'bad', slide: draft });
  assert.strictEqual(p.status, 400);
});
