// 2026-12-27 第 6 批（C-5 B）：SlideLibrary 分组 / 标签。
// 覆盖：normalizeGroup / normalizeTags 规则；compile 写入 manifest.group/tags；listGroups（含空分组、未分组）；
// groupAction create/rename/delete（备份、保留名、重名、删除分组不删交付物、index.json 落盘）；
// setMeta（单交付物分组/标签、新分组自动入 index.json、manifest 备份）；HTTP：/api/slides 带 groups、
// /api/slide/groups、/api/slide/meta、/api/slide/compile 带 group/tags；页面静态装配（侧栏、datalist、生成请求带 group/tags）。
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const SlideC = require(path.join(ROOT, 'js', 'slide-c.js'));
const SlideStore = require(path.join(ROOT, 'js', 'slide-store.js'));
const C_TEXT = fs.readFileSync(path.join(__dirname, 'fixtures', 'slide', 'c-lecture.md'), 'utf8');
const VENDOR = path.join(ROOT, 'vendor', 'pku-ppt');
const ASSETS = path.join(ROOT, 'slide-assets');
const OPTS = { vendorDir: VENDOR, assetsDir: ASSETS };

const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const WORK = fs.mkdtempSync(path.join(TMPROOT, 'slide-groups-'));
process.env.MD2MIND_WORK_DIR = WORK;
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(WORK, 'config.json');
const BAK = path.join(WORK, 'backups');
const SLIDE_BAK = path.join(BAK, 'slides');
const SLIDE = SlideC.parseSlideScript(C_TEXT, {}).slide;
function compileOne(templateId, group, tags) {
  return SlideStore.compile(Object.assign({ workDir: WORK, backupRoot: BAK, templateId: templateId, slide: JSON.parse(JSON.stringify(SLIDE)), options: {}, group: group, tags: tags }, OPTS));
}

test('slide-groups：normalizeGroup / normalizeTags 规则', () => {
  assert.strictEqual(SlideStore.normalizeGroup('  论文\n答辩  '), '论文 答辩');
  assert.strictEqual(SlideStore.normalizeGroup('x'.repeat(80)).length, 40);
  assert.deepStrictEqual(SlideStore.normalizeTags('开题, 2026，讲座; 开题'), ['开题', '2026', '讲座']);
  assert.deepStrictEqual(SlideStore.normalizeTags(['a', 'a', ' b ']), ['a', 'b']);
  assert.deepStrictEqual(SlideStore.normalizeTags(null), []);
  assert.throws(() => SlideStore.normalizeTags(['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9']), /最多 8 个/);
  assert.ok(SlideStore.INDEX_SCHEMA === 'vcsop-slide-index/1');
});

test('slide-groups：compile 写入 manifest.group / tags；index.json 不在 /slides/<id>/ 静态映射内', () => {
  const a = compileOne('pku-red', ' 论文答辩 ', '开题，2026');
  assert.strictEqual(a.group, '论文答辩');
  assert.deepStrictEqual(a.tags, ['开题', '2026']);
  const b = compileOne('tech-sharing', '', []);
  assert.strictEqual(b.group, '');
  const listed = SlideStore.list(WORK);
  assert.strictEqual(listed.length, 2);
  assert.ok(listed.some(m => m.group === '论文答辩' && m.tags.length === 2));
  assert.ok(listed.some(m => !m.group && (!m.tags || !m.tags.length)));
  const g = SlideStore.listGroups(WORK);
  assert.strictEqual(g.total, 2);
  assert.strictEqual(g.ungrouped, 1);
  assert.deepStrictEqual(g.groups, [{ name: '论文答辩', count: 1 }]);
  // 兼容：旧 manifest 无 group/tags 字段 → 视为未分组
  const oldDir = path.join(WORK, 'slides', '20260101-000000-legacy');
  fs.mkdirSync(oldDir, { recursive: true });
  fs.writeFileSync(path.join(oldDir, 'manifest.json'), JSON.stringify({ schema: SlideStore.MANIFEST_SCHEMA, id: '20260101-000000-legacy', title: '旧交付物', createdAt: '2026-01-01T00:00:00.000Z' }));
  const g2 = SlideStore.listGroups(WORK);
  assert.strictEqual(g2.total, 3);
  assert.strictEqual(g2.ungrouped, 2);
});

test('slide-groups：create / rename / delete（保留名、重名、备份、删除分组不删交付物）', () => {
  let r = SlideStore.groupAction({ workDir: WORK, backupRoot: BAK, action: 'create', name: '空分组' });
  assert.ok(r.groups.some(x => x.name === '空分组' && x.count === 0), '空分组保留');
  assert.throws(() => SlideStore.groupAction({ workDir: WORK, backupRoot: BAK, action: 'create', name: '  ' }), /不能为空/);
  assert.throws(() => SlideStore.groupAction({ workDir: WORK, backupRoot: BAK, action: 'create', name: '未分组' }), /保留/);
  assert.throws(() => SlideStore.groupAction({ workDir: WORK, backupRoot: BAK, action: 'create', name: '全部' }), /保留/);
  assert.throws(() => SlideStore.groupAction({ workDir: WORK, backupRoot: BAK, action: 'rename', name: '空分组', newName: '论文答辩' }), /已存在/);
  const idx = JSON.parse(fs.readFileSync(SlideStore.indexPath(WORK), 'utf8'));
  assert.strictEqual(idx.schema, 'vcsop-slide-index/1');
  assert.deepStrictEqual(idx.groups.map(x => x.name), ['空分组']);
  r = SlideStore.groupAction({ workDir: WORK, backupRoot: BAK, action: 'rename', name: '论文答辩', newName: '答辩' });
  assert.strictEqual(r.changed.length, 1);
  assert.ok(SlideStore.list(WORK).some(m => m.group === '答辩'));
  const bak = fs.readdirSync(SLIDE_BAK).filter(n => /\.manifest\.\d{8}-\d{6}\.bak\.json$/.test(n));
  assert.ok(bak.length >= 1, '改 manifest 前备份到 backups/slides/');
  r = SlideStore.groupAction({ workDir: WORK, backupRoot: BAK, action: 'delete', name: '答辩' });
  assert.strictEqual(r.changed.length, 1);
  assert.strictEqual(SlideStore.list(WORK).length, 3, '删除分组不删交付物');
  assert.ok(!SlideStore.readIndex(WORK).includes('答辩'));
  assert.ok(fs.readdirSync(SLIDE_BAK).some(n => /^index\.\d{8}-\d{6}\.bak\.json$/.test(n)), 'index.json 覆盖前备份');
  assert.throws(() => SlideStore.groupAction({ workDir: WORK, backupRoot: BAK, action: 'delete', name: '不存在' }), /不存在/);
});

test('slide-groups：setMeta 单交付物分组 / 标签，新分组自动写入 index.json', () => {
  const id = SlideStore.list(WORK).find(m => m.template.id === 'pku-red').id;
  const r = SlideStore.setMeta({ workDir: WORK, backupRoot: BAK, id: id, group: '课程讲义', tags: ['讲座', ' c ', '讲座'] });
  assert.strictEqual(r.group, '课程讲义');
  assert.deepStrictEqual(r.tags, ['讲座', 'c']);
  assert.ok(SlideStore.readIndex(WORK).includes('课程讲义'));
  const m = SlideStore.get(WORK, id);
  assert.strictEqual(m.group, '课程讲义');
  assert.deepStrictEqual(m.tags, ['讲座', 'c']);
  assert.throws(() => SlideStore.setMeta({ workDir: WORK, backupRoot: BAK, id: id, group: '未分组' }), /保留/);
  assert.throws(() => SlideStore.setMeta({ workDir: WORK, backupRoot: BAK, id: 'bad-id', group: 'x' }), /无效/);
  SlideStore.setMeta({ workDir: WORK, backupRoot: BAK, id: id, group: '', tags: '' });
  assert.strictEqual(SlideStore.get(WORK, id).group, '');
});

test('slide-groups：页面静态装配（侧栏、datalist、生成请求带 group/tags、卡片入口）', () => {
  const html = read('slide.html');
  assert.match(html, /<aside class="sl-groups" id="slGroups"/);
  assert.match(html, /id="slGroupTree"/);
  assert.match(html, /id="slGroupNew"[^>]*title="新建分组"/);
  assert.match(html, /<input type="text" id="slGroup" list="slGroupList"/);
  assert.match(html, /<datalist id="slGroupList"><\/datalist>/);
  assert.match(html, /<input type="text" id="slTags"/);
  assert.match(html, /styles\/slide\.css\?v=2026122812/);
  const lib = read('src/pages/slide/library.js');
  assert.match(lib, /S\.groups = r\.groups/);
  assert.match(lib, /actBtn\('meta', IC\.meta/);
  assert.match(lib, /postJson\('\/api\/slide\/meta'/);
  assert.match(lib, /postJson\('\/api\/slide\/groups'/);
  assert.doesNotMatch(lib, /window\.prompt\(|prompt\(/, '不用 prompt()（iframe 内会被拦截）');
  assert.match(lib, /if \(S\.groupSel === NONE\)/, '分组过滤');
  assert.ok(lib.indexOf("closest('.sl-meta-form')") < lib.indexOf("closest('.sl-card')"), '表单按钮（不在 .sl-card 内）要先处理，否则保存无效');
  assert.match(lib, /value="__new__"/, '卡片表单可新建分组');
  const cfg = read('src/pages/slide/config.js');
  assert.match(cfg, /group: \$\('slGroup'\)\.value\.trim\(\), tags: \$\('slTags'\)\.value\.trim\(\) \}/, '生成请求带分组/标签');
  assert.match(cfg, /export function refreshGroupOptions/);
  assert.match(read('styles/slide.css'), /\.sl-lib-layout/);
  const server = read('hosts/server.js');
  assert.match(server, /urlPath === '\/api\/slide\/groups' && req\.method === 'GET'/);
  assert.match(server, /urlPath === '\/api\/slide\/meta' && req\.method === 'POST'/);
  assert.match(server, /input\.group = data\.group; input\.tags = data\.tags;/);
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

test('slide-groups HTTP：/api/slides 带 groups；groups 创建；meta 保存；compile 带 group/tags', async () => {
  let r = await fetch(base + '/api/slides').then(x => x.json());
  assert.ok(r.groups && r.groups.total === SlideStore.list(WORK).length);
  assert.ok(Array.isArray(r.groups.groups));
  assert.ok(r.slides.every(m => 'group' in m && Array.isArray(m.tags)));
  let p = await post('/api/slide/groups', { action: 'create', name: '汇报' });
  assert.strictEqual(p.status, 200);
  let j = await p.json();
  assert.ok(j.groups.some(g => g.name === '汇报'));
  const id = (await fetch(base + '/api/slides').then(x => x.json())).slides[0].id;
  p = await post('/api/slide/meta', { id: id, group: '汇报', tags: '周报, Q4' });
  assert.strictEqual(p.status, 200);
  j = await p.json();
  assert.deepStrictEqual(j.tags, ['周报', 'Q4']);
  assert.ok(j.groups.some(g => g.name === '汇报' && g.count === 1));
  p = await post('/api/slide/meta', { id: 'nope', group: 'x' });
  assert.strictEqual(p.status, 400);
  p = await post('/api/slide/groups', { action: 'rename', name: '汇报', newName: '汇报会' });
  j = await p.json();
  assert.ok(j.groups.some(g => g.name === '汇报会'));
  p = await post('/api/slide/compile', { template: 'weekly-report', slideJson: SLIDE, options: {}, group: '汇报会', tags: '周报' });
  assert.strictEqual(p.status, 200);
  j = await p.json();
  assert.strictEqual(j.manifest.group, '汇报会');
  assert.deepStrictEqual(j.manifest.tags, ['周报']);
  p = await post('/api/slide/groups', { action: 'delete', name: '未分组' });
  assert.strictEqual(p.status, 400);
});
