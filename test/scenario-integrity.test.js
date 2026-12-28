// 2026-12-28 第 17 批：场景编辑完整性 + 预览换行 + Prompt/框架静默改写检查。
'use strict';
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const G = require(path.join(ROOT, 'js', 'deckscript-generate.js'));
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const WORK = fs.mkdtempSync(path.join(ROOT, 'tmp', 'integrity-'));
const SCEN = path.join(WORK, 'deckscript', 'scenarios');
const FILE = path.join(SCEN, 'study-notes-plus2.json');
const SEED_FILE = path.join(ROOT, 'seeds', 'deckscript', 'scenarios', 'study-notes-plus2.json');
let I, original, fixture;
process.env.MD2MIND_WORK_DIR = WORK;
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(WORK, 'config.json');
before(() => {
  fs.mkdirSync(SCEN, { recursive: true });
  original = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
  fixture = JSON.parse(JSON.stringify(original));
  fixture.description = '  ' + '描述原文，含逗号、分号。'.repeat(40) + '\n第二段，不能裁剪。  ';
  fixture.audience.roles = '  关注该领域的学习者，需保留原文。  ';
  fixture.audience.concerns = Array.from({ length: 32 }, (_, i) => '  关注点 ' + (i + 1) + '：原因、证据；保留内容。  ');
  fixture.purpose.goal = '目标，原文；不可截断。'.repeat(30);
  fixture.purpose.outcome = '期望结果，原文；不可截断。'.repeat(30);
  fixture.questions = Array.from({ length: 24 }, (_, i) => '问题 ' + (i + 1) + '：为什么、怎么做？');
  fixture.mustInclude = Array.from({ length: 45 }, (_, i) => '必须包含 ' + (i + 1) + '：保留完整段落，不按逗号、顿号、分号拆开。' + '补充原文'.repeat(25));
  fixture.mustExclude = Array.from({ length: 32 }, (_, i) => '必须排除 ' + (i + 1) + '：广告，夸大，无来源内容。');
  fixture.keep = ['保留，重复，重复'];
  fixture.keep.push(fixture.keep[0]); // 重复项也有意义，不能借保存去重
  fixture.narrative = fixture.narrative.concat(fixture.narrative.map(x => x + '（续）'));
  fixture.checks = fixture.checks.concat(fixture.checks);
  fixture.unknownEditorField = { note: '原样保留', nested: ['甲', '乙'] };
  fixture.description = fixture.description.repeat(25); // 明显超过旧 600 字上限
  fixture.unknownEditorField.extra = fixture.keep;
  fs.writeFileSync(FILE, JSON.stringify(fixture, null, 2) + '\n');
  fs.writeFileSync(path.join(WORK, 'seed.json'), JSON.stringify({
    schema: 'vcsop-seed/1', version: 'integrity-test',
    files: { 'deckscript/scenarios/study-notes-plus2.json': sha(SEED_FILE) }
  }) + '\n');
  I = require(path.join(ROOT, 'hosts', 'server.js'))._internal;
});
after(() => { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (_) {} });

test('场景规范化不截断、不拆分、不去重；长列表与缩进原样进入 b，effectiveScenario 无损', () => {
  const sc = G.normalizeScenario(fixture);
  for (const k of Object.keys(fixture).filter(k => k !== 'unknownEditorField')) assert.deepStrictEqual(sc[k], fixture[k], '字段原样：' + k);
  const r = G.buildPrompt({
    scenario: fixture, sources: [{ name: 'a.md', mode: 'embed', text: '# 原文\n正文', ext: '.md' }],
    overrides: { mustInclude: '第一段，包含分号；还有逗号。\n第二段，完整原文。', narrative: '背景、问题、方案', addendum: '强调原文，不截断。'.repeat(250) },
    options: { stamp: 'integrity1' }
  });
  assert.deepStrictEqual(r.effectiveScenario.mustInclude, ['第一段，包含分号；还有逗号。', '第二段，完整原文。']);
  assert.deepStrictEqual(r.effectiveScenario.mustExclude, fixture.mustExclude);
  assert.strictEqual(r.effectiveScenario.keep.length, fixture.keep.length);
  const md = r.files[0].content;
  const originalMd = G.buildPrompt({ scenario: fixture, sources: [{ name: 'a.md', mode: 'embed', text: '# 原文', ext: '.md' }], options: { stamp: 'integrity2' } }).files[0].content;
  for (const s of fixture.mustInclude) assert.ok(originalMd.includes('- ' + s), '场景默认完整必须包含项进入 b');
  assert.ok(md.includes('- 第一段，包含分号；还有逗号。\n- 第二段，完整原文。'), '单字符串仅按换行分项');
  assert.ok(md.includes('1. 背景、问题、方案'), '逗号/顿号不是列表分隔符');
  assert.ok(md.includes(r.addendum), '超长补充说明不被截断');
  assert.ok(!md.includes('第一段，包含分号；\n'), '不在标点处插入项目分隔符');
});

test('场景保存：仅改描述，未编辑的长字段/未知字段/顺序/缩进完全不变，恢复默认写回种子原文', () => {
  const before = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const changed = I.saveScenario({ id: fixture.id, name: fixture.name, description: '只改这一段描述。' });
  assert.strictEqual(changed.description, '只改这一段描述。');
  const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  for (const k of Object.keys(before)) {
    if (k === 'description' || k === 'updatedAt') continue;
    assert.deepStrictEqual(saved[k], before[k], '未编辑字段不变：' + k);
  }
  assert.strictEqual(I.buildScenarioCatalog().scenarios.find(s => s.id === fixture.id).source, 'builtin-modified');
  // 真实浏览器差异 patch 只带 id + 变更字段；信封 id 也兼容，不能要求整份场景。
  const deltaBefore = fs.readFileSync(FILE, 'utf8');
  I.saveScenario({ id: fixture.id, description: '信封 patch 仅描述' }, { id: fixture.id });
  const envelopeSaved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  for (const k of Object.keys(JSON.parse(deltaBefore))) if (!['description', 'updatedAt'].includes(k)) assert.deepStrictEqual(envelopeSaved[k], JSON.parse(deltaBefore)[k], '差异 patch 未编辑字段不变：' + k);
  assert.strictEqual(envelopeSaved.description, '信封 patch 仅描述');
  assert.throws(() => I.saveScenario(null), e => e.status === 400);
  // 收藏/停用也不经过规范化重写（服务端保存入口只改两个布尔值）。
  const metaBefore = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  I.saveScenario({ id: fixture.id, favorite: true, enabled: false });
  const metaSaved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  for (const k of Object.keys(metaBefore)) if (!['updatedAt', 'favorite', 'enabled'].includes(k)) assert.deepStrictEqual(metaSaved[k], metaBefore[k], '收藏保存不改内容：' + k);
  I.resetScenario(fixture.id);
  assert.strictEqual(sha(FILE), sha(SEED_FILE), '恢复默认 = 写回原始种子，无二次格式化/裁剪');
  assert.strictEqual(I.buildScenarioCatalog().scenarios.find(s => s.id === fixture.id).source, 'builtin');
});

test('服务端拒绝非文本列表，不静默转 [object Object]；未传嵌套字段时保留关注点与目的', () => {
  const before = fs.readFileSync(FILE);
  assert.throws(() => I.saveScenario({ id: fixture.id, mustInclude: [123] }), e => e.status === 400);
  assert.deepStrictEqual(fs.readFileSync(FILE), before);
  const old = JSON.parse(before.toString());
  I.saveScenario({ id: fixture.id, audience: { roles: '仅改受众' } });
  const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  assert.deepStrictEqual(saved.audience.concerns, old.audience.concerns);
  assert.deepStrictEqual(saved.purpose, old.purpose);
  assert.strictEqual(saved.audience.roles, '仅改受众');
});

function functionSource(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name + ' 存在');
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error('unterminated ' + name);
}
test('前端编辑弹窗：逐行原文收集、差异 patch 只有描述；不 trim、不按标点拆列表', () => {
  const src = read('src/pages/deckscript/library.js');
  const values = new Map();
  for (const k of ['Name', 'Id', 'Desc', 'Roles', 'Goal', 'Outcome', 'MustInclude', 'MustExclude', 'Output']) values.set('dsEdit' + k, '');
  values.set('dsEditId', fixture.id); values.set('dsEditName', fixture.name);
  values.set('dsEditDesc', '  ' + fixture.description + '  '); values.set('dsEditRoles', fixture.audience.roles);
  values.set('dsEditGoal', fixture.purpose.goal); values.set('dsEditOutcome', fixture.purpose.outcome);
  values.set('dsEditMustInclude', fixture.mustInclude.join('\n')); values.set('dsEditMustExclude', fixture.mustExclude.join('\n'));
  for (const k of ['Concerns', 'Questions', 'Narrative', 'Focus', 'Condense', 'Omit', 'Keep', 'Evidence', 'Highlight', 'Checks']) {
    const key = k[0].toLowerCase() + k.slice(1);
    const v = key === 'concerns' ? fixture.audience.concerns : fixture[key];
    values.set('dsEdit' + k, v.join('\n'));
  }
  const document = { getElementById: id => ({ value: values.has(id) ? values.get(id) : (fixture[keyFor(id)] == null ? '' : fixture[keyFor(id)]),
    checked: id === 'dsEditEnabled' ? fixture.enabled : id === 'dsEditFavorite' ? fixture.favorite : true }) };
  function keyFor(id) { const k = id.replace(/^dsEdit/, ''); return k === 'Notes' ? 'notes' : k === 'Depth' ? 'depth' : k[0].toLowerCase() + k.slice(1); }
  const $ = id => document.getElementById(id);
  const collectEdit = new Function('$', 'LIST_FIELDS', 'splitList', 'splitLines',
    functionSource(src, 'collectEdit') + '\nreturn collectEdit();')($, ['concerns', 'questions', 'narrative', 'focus', 'condense', 'omit', 'keep', 'mustInclude', 'mustExclude', 'evidence', 'highlight', 'checks'],
    t => String(t || '').split(/[,，、;；\n]+/).map(s => s.trim()).filter(Boolean),
    t => String(t || '').replace(/\r\n?/g, '\n').split('\n').filter(Boolean));
  for (const k of ['mustInclude', 'mustExclude', 'narrative', 'questions', 'checks', 'keep']) assert.deepStrictEqual(collectEdit[k], fixture[k], '收集列表原文：' + k);
  assert.strictEqual(collectEdit.description, '  ' + fixture.description + '  ');
  assert.strictEqual(collectEdit.audience.roles, fixture.audience.roles);
  assert.deepStrictEqual(collectEdit.audience.concerns, fixture.audience.concerns);
  const patchFn = new Function('sc', 'before', functionSource(src, 'scenarioEditPatch') + '\nreturn scenarioEditPatch(sc, before);');
  collectEdit.description = '仅改描述';
  const baseline = G.normalizeScenario(fixture);
  assert.deepStrictEqual(patchFn(collectEdit, baseline), { id: fixture.id, description: '仅改描述' }, '只提交目标 id 与变更字段');
  const delta = JSON.parse(JSON.stringify(collectEdit));
  delta.mustInclude[0] = '编辑后的句子，有逗号；有分号。';
  delta.audience.concerns[0] = '仅改一个关注点';
  assert.deepStrictEqual(patchFn(delta, baseline), { id: fixture.id, description: '仅改描述', mustInclude: delta.mustInclude, audience: { concerns: delta.audience.concerns } });
  assert.ok(!/sc\.mustInclude\s*=\s*splitList/.test(src));
  assert.ok(!/g\('dsEdit(Desc|Roles|Goal|Outcome)'\)\.trim\(\)/.test(src));
});
test('预览只替换显示分隔符；state 列表解析保留原文，框架保存只提交差异；Prompt 正文原样保存', () => {
  const ed = read('src/pages/deckscript/editor.js');
  assert.ok(ed.includes("function listText(arr) { return (arr && arr.length) ? arr.map(String).join('\\n') : '—'; }"));
  assert.ok(ed.includes("esc(listText(sc.audience.concerns))"));
  assert.ok(!ed.includes("sc.audience.concerns.join('；')"));
  assert.ok(ed.includes('<div><b>必须包含</b>') && ed.includes('<div><b>必须排除</b>'));
  const css = read('styles/deckscript.css');
  assert.match(css, /\.ds-detail-grid > div \{[^}]*white-space: pre-wrap;[^}]*overflow-wrap: anywhere;/);
  const st = read('src/pages/deckscript/state.js');
  assert.ok(st.includes("String(text || '').replace(/\\r\\n?/g, '\\n').split('\\n').filter(Boolean)"));
  assert.ok(!/String\(text \|\| ''\)\.split\(\/\\r\?\\n\/\)\.map\(s => s\.trim\(\)\)/.test(st));
  const fw = read('src/pages/frameworks/index.js');
  assert.ok(fw.includes('let editingBaseline = null;'));
  assert.ok(fw.includes('if (!editingBaseline || JSON.stringify(values[k]) !== JSON.stringify(editingBaseline[k])) patch[k] = values[k];'));
  assert.ok(fw.includes("editingBaseline = { name: it.name, description: it.description || ''"));
  const srv = read('hosts/server.js');
  assert.ok(srv.includes("const library = JSON.parse(body);") && srv.includes('writeAtomic(PROMPT_LIBRARY_PATH, JSON.stringify(library, null, 2));'), 'Prompt 库保存不改变模板正文');
  assert.ok(srv.includes("if (patch.name !== undefined && typeof patch.name !== 'string') reject('名称必须是文本');"));
  assert.ok(srv.includes("createBackup(metaPath, path.join(WORK_DIR, 'backups', 'frameworks'), 'meta')"));
  const cat = srv.slice(srv.indexOf('function buildFrameworkCatalog()'), srv.indexOf('function frameworkIndexFromCatalog('));
  assert.ok(!/\.slice\(0, (120|600|60)\)/.test(cat), '框架目录显示不截断原值');
});
