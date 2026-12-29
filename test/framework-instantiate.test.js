// B1/A1：真实框架资产实例化；无 DOM，所有新增节点均为新 UUID。
const test = require('node:test');
const { after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const parser = require('../js/parser.js');
const F = require('../js/framework-instantiate.js');
const ROOT = path.resolve(__dirname, '..');
// 2026-12-24 D3-A：不再有手写 index.json，按 seeds/frameworks/<id>/framework.json 扫描
const FW_ROOT = path.join(ROOT, 'seeds/frameworks');
const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const WORK = fs.mkdtempSync(path.join(TMPROOT, 'framework-instantiate-'));
const savedEnv = { work: process.env.MD2MIND_WORK_DIR, config: process.env.MD2MIND_CONFIG_FILE, log: process.env.MD2MIND_LOG_LEVEL };
process.env.MD2MIND_WORK_DIR = WORK;
process.env.MD2MIND_CONFIG_FILE = path.join(WORK, 'config.json');
process.env.MD2MIND_LOG_LEVEL = 'silent';
fs.cpSync(FW_ROOT, path.join(WORK, 'frameworks'), { recursive: true });
after(() => {
  try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (_) {}
  if (savedEnv.work === undefined) delete process.env.MD2MIND_WORK_DIR; else process.env.MD2MIND_WORK_DIR = savedEnv.work;
  if (savedEnv.config === undefined) delete process.env.MD2MIND_CONFIG_FILE; else process.env.MD2MIND_CONFIG_FILE = savedEnv.config;
  if (savedEnv.log === undefined) delete process.env.MD2MIND_LOG_LEVEL; else process.env.MD2MIND_LOG_LEVEL = savedEnv.log;
});
const ASSETS = fs.readdirSync(FW_ROOT, { withFileTypes: true }).filter(e => e.isDirectory() && fs.existsSync(path.join(FW_ROOT, e.name, 'framework.json'))).sort((a, b) => a.name.localeCompare(b.name)).map(d => {
  const framework = JSON.parse(fs.readFileSync(path.join(FW_ROOT, d.name, 'framework.json'), 'utf8'));
  return { entry: { id: d.name, path: 'frameworks/' + d.name + '/framework.json' }, framework };
});
function uuid(i) { return 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(i + 1).padStart(12, '0'); }
function copy(v) { return JSON.parse(JSON.stringify(v)); }
function count(n) { return 1 + (n.children || []).reduce((s, c) => s + count(c), 0); }
function flatten(n, out) { out = out || []; out.push(n); (n.children || []).forEach(c => flatten(c, out)); return out; }
test('四套资产全部通过框架校验，节点数与目录统计一致，只有根章 key 用于变体', () => {
  const S = require(path.join(ROOT, 'hosts', 'server.js'));
  const cat = S._internal.buildFrameworkCatalog();
  for (const { entry, framework } of ASSETS) {
    const diags = F.validateFrameworkAsset(framework);
    assert.deepEqual(diags.filter(d => d.blocking), [], entry.id + ': ' + JSON.stringify(diags));
    const c = cat.frameworks.find(f => f.id === entry.id);
    assert.ok(c, entry.id + ' 应在目录中');
    assert.equal(count(framework.skeleton), c.nodeCount);
    assert.ok(F.chapterKeys(framework.skeleton).length > 0);
    const rootKeys = F.chapterKeys(framework.skeleton);
    for (const v of framework.variants) assert.ok(v.include.every(k => rootKeys.includes(k)), entry.id + ' / ' + v.id);
    assert.ok(fs.existsSync(path.join(ROOT, 'seeds', path.dirname(entry.path), 'outline.md')));
    assert.ok(fs.existsSync(path.join(ROOT, 'seeds', path.dirname(entry.path), 'README.md')));
  }
});
test('全部框架及变体实例化：新 UUID、v2 parser 往返、结构顺序与源资产不变', () => {
  let instantiated = 0;
  for (const { entry, framework } of ASSETS) {
    const before = JSON.stringify(framework);
    const choices = [null].concat(framework.variants);
    for (const variant of choices) {
      let seq = 0;
      const at = Date.parse('2026-12-19T00:00:00Z');
      const result = F.instantiateFramework(framework, variant ? variant.id : '', { at, uuid: () => uuid(seq++) });
      const where = entry.id + ' / ' + (variant ? variant.id : '完整骨架');
      assert.ok(result.document, where + ': ' + JSON.stringify(result.diagnostics));
      assert.deepEqual(result.diagnostics.filter(d => d.blocking), [], where);
      assert.ok(parser.validateNodeV2(result.document).ok, where);
      const parsed = parser.parseDocument(result.serialized);
      assert.equal(parsed.root.parseError, undefined, where + ' parse errors: ' + JSON.stringify(parsed.root.parseError));
      assert.ok(parser.validateNodeV2(parsed.root).ok, where);
      const expected = F.selectVariantSkeleton(framework, variant ? variant.id : '').skeleton;
      const flat = flatten(parsed.root), original = flatten(expected);
      assert.equal(flat.length, count(expected));
      assert.deepEqual(flat.map(n => n.title), original.map(n => n.title));
      assert.equal(new Set(flat.map(n => n.id)).size, flat.length, '每个任务使用新 UUID');
      flat.forEach((n, i) => {
        assert.equal(n.schema, 2);
        assert.equal(n.type, i === 0 ? 'R' : original[i].type);
        assert.equal(n.status, 'N');
        assert.equal(n.mainline, '🟢');
        assert.equal(n.priority, '2️⃣');
        assert.equal(n.estDays, '0');
        assert.equal(n.module, '');
        assert.deepEqual(n.journal, []);
        assert.equal(n.created, '2026-12-19T00:00:00.000Z');
        assert.ok(!('slideRole' in n) && !('layout' in n) && !('rel' in n));
        if (original[i].hint) assert.ok(n.body.includes(original[i].hint), '任务说明保留为正文提示');
        if (original[i].example) assert.ok(n.body.includes(original[i].example), '示例保留为正文提示');
      });
      assert.ok(parsed.root.body.includes('框架来源：'));
      assert.ok(parsed.root.body.includes('资产 hash：'));
      assert.ok(!/```vcsop-deck/.test(result.serialized));
      assert.ok(!result.fileName.includes('20261219'), '默认文件名不加时间戳');
      instantiated++;
    }
  }
  assert.ok(instantiated >= 18);
});
test('根类型强制 R，其余继承 R/F/P；叶子可选提示，不生成假数据', () => {
  const framework = {
    schema: 'vcsop-framework/1', id: 'fixture', name: '测试',
    skeleton: { title: '任务', type: 'F', hint: '填写说明', children: [
      { title: '目标章', type: 'R', hint: '目标', key: 'c1', children: [{ title: '子项', type: 'F', key: 'c1', hint: '提示' }] },
      { title: '可选章', type: 'P', hint: '可选提示', required: false, key: 'c2', children: [{ title: '提示点', type: 'P', key: 'c2' }] }
    ] },
    variants: [{ id: 'target', name: '目标', include: ['c1'] }],
    qualityChecks: ['证据是否完整']
  };
  assert.deepEqual(F.validateFrameworkAsset(framework).filter(d => d.blocking), [], '子节点重复 key 不应误判');
  const out = F.instantiateFramework(framework, 'target', { uuid: (() => { let n = 0; return () => uuid(n++); })() });
  assert.ok(out.document, JSON.stringify(out.diagnostics));
  assert.equal(out.document.type, 'R');
  assert.equal(out.document.children.length, 1);
  assert.equal(out.document.children[0].type, 'R');
  assert.equal(out.document.children[0].children[0].type, 'F');
  assert.ok(out.document.children[0].children[0].body.includes('没有内容可删除此节点'));
  const full = F.instantiateFramework(framework, '', { uuid: (() => { let n = 100; return () => uuid(n++); })() });
  assert.equal(full.document.children[1].type, 'P');
  assert.ok(full.document.body.includes('可选章'), '根正文列出可选章');
  assert.ok(full.document.body.includes('证据是否完整'));
  assert.equal(out.fileName, '测试-目标.md');
  assert.equal(full.fileName, '测试-完整骨架.md');
  assert.deepEqual(F.validateFrameworkAsset(copy(framework)).filter(d => d.blocking), []);
});
test('无效资产/坏 schema/类型/深度/children/未知变体阻止实例化', () => {
  const base = { schema: 'vcsop-framework/1', id: 'f', skeleton: { title: '任务', type: 'R', children: [] }, variants: [] };
  for (const mutate of [f => { f.schema = 'bad'; }, f => { f.id = ''; }, f => { delete f.skeleton; }, f => { f.skeleton.type = 'X'; }, f => { f.skeleton.title = ''; }, f => { f.skeleton.children = {}; }]) {
    const f = copy(base); mutate(f);
    assert.ok(F.validateFrameworkAsset(f).some(d => d.blocking));
    assert.equal(F.instantiateFramework(f).document, null);
  }
  let n = base.skeleton; for (let i = 0; i < 6; i++) { const c = { title: '深层' + i, type: 'F', children: [] }; n.children = [c]; n = c; }
  assert.ok(F.validateFrameworkAsset(base).some(d => d.code === 'TOO_DEEP' && d.blocking));
  const dup = copy(base); dup.skeleton.children = [{ title: '章一', key: 'c1' }, { title: '章二', key: 'c1' }];
  assert.ok(F.validateFrameworkAsset(dup).some(d => d.code === 'DUP_KEY' && d.blocking));
  const unknown = copy(base); unknown.variants = [{ id: 'x', include: ['missing'] }];
  assert.ok(F.validateFrameworkAsset(unknown).some(d => d.code === 'UNKNOWN_INCLUDE' && !d.blocking));
  assert.throws(() => F.selectVariantSkeleton(base, 'nope'), /未知框架变体/);
  assert.equal(F.instantiateFramework(base, 'nope').document, null);
});
test('变体筛选只保留根级章、原 children 顺序、不修改资产', () => {
  const f = { schema: 'vcsop-framework/1', id: 'f', skeleton: { title: '根', type: 'R', children: [
    { title: '甲', key: 'c2', children: [{ title: '甲子', key: 'c2' }] },
    { title: '乙', key: 'c1', children: [{ title: '乙子', key: 'c1' }] },
    { title: '丙', key: 'c3', children: [] }
  ] }, variants: [{ id: 'v', name: '精简', include: ['c3', 'c1'] }] };
  const before = JSON.stringify(f), chosen = F.selectVariantSkeleton(f, 'v');
  assert.equal(JSON.stringify(f), before);
  assert.deepEqual(chosen.skeleton.children.map(n => n.title), ['乙', '丙']);
  assert.notStrictEqual(chosen.skeleton.children[0], f.skeleton.children[1]);
  chosen.skeleton.children[0].title = '修改副本';
  assert.equal(f.skeleton.children[1].title, '乙');
});
test('命名：可编辑、不覆盖、不自动加序号/时间戳、大小写和 NFC 冲突', () => {
  const f = { name: '研究', id: 'research' }, v = { name: '开题', id: 'proposal' };
  assert.deepEqual(F.buildFrameworkFileName(f, v, '', []), { fileName: '研究-开题.md', conflict: false, error: '' });
  assert.equal(F.buildFrameworkFileName(f, v, '自定义.md', []).fileName, '自定义.md');
  assert.equal(F.buildFrameworkFileName(f, v, '自定义', new Set(['自定义.md'])).conflict, true);
  assert.equal(F.buildFrameworkFileName(f, v, 'CASE', ['case.md']).conflict, true);
  assert.equal(F.buildFrameworkFileName(f, v, 'cafe\u0301', ['caf\u00e9.md']).conflict, true);
  assert.equal(F.buildFrameworkFileName(f, v, '../x', []).conflict, true);
  assert.equal(F.buildFrameworkFileName(f, v, '', []).fileName.includes('研究-开题-1.md'), false);
  const instance = F.instantiateFramework({ schema: 'vcsop-framework/1', id: 'f', name: '测试', skeleton: { title: '根', type: 'R' } }, '', { existingNames: ['测试-完整骨架.md'] });
  assert.equal(instance.conflict, true);
  assert.ok(instance.diagnostics.some(d => d.code === 'FILE_NAME' && d.blocking));
});
test('UUID 生成器可注入且每个节点唯一；根类型保留为 R（不做旧 UI 模型假设）', () => {
  let i = 200; const used = [];
  const result = F.instantiateFramework(ASSETS[0].framework, '', { uuid: seq => { assert.equal(seq, used.length); const id = uuid(i++); used.push(id); return id; } });
  assert.equal(used.length, count(ASSETS[0].framework.skeleton));
  assert.equal(new Set(used).size, used.length);
  assert.equal(result.document.id, used[0]);
  assert.equal(result.document.type, 'R');
});
