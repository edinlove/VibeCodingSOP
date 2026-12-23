// B1：内置 Library 升级纯 Node 测试；临时目录只写项目根 tmp/，结束清理。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { mergeDefaultDeckInstructions } = require('../js/library-defaults.js');

const ROOT = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(ROOT, 'tmp'), { recursive: true });
const TEMP = fs.mkdtempSync(path.join(ROOT, 'tmp', 'library-defaults-'));

function fixture() {
  const dir = fs.mkdtempSync(path.join(TEMP, 'case-'));
  const paths = {
    source: path.join(dir, 'plugin', 'prompt', 'promptTemplateLibrary.json'),
    dest: path.join(dir, 'work', 'prompt', 'promptTemplateLibrary.json'),
    backup: path.join(dir, 'work', 'todo', '.bak')
  };
  paths.dir = dir;
  fs.mkdirSync(path.dirname(paths.source), { recursive: true });
  const source = {
    template: [
      { promptTemplateID: 'p-1', promptTemplateTitle: '旧模板', promptTemplateContent: { file: 'prompt/template/p1.md' } },
      { promptTemplateID: 'p-rule', promptTemplateDeckRole: 'rule', promptTemplateTitle: '补充规则' },
      { promptTemplateID: 'p-15', promptTemplateDeckRole: 'llmInstruction', promptTemplateTitle: '内容框架→完整底稿' }
      , { promptTemplateID: 'snip-1', promptTemplateDeckRole: 'fragment', promptTemplateTitle: '模块附录（默认）' }
    ]
  };
  fs.writeFileSync(paths.source, '\uFEFF' + JSON.stringify(source, null, 2) + '\n');
  return { dir, paths, source };
}
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
function put(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}
test.after(() => { fs.rmSync(TEMP, { recursive: true, force: true }); });

test('新建用户库：完整默认库（含 general/rule/llmInstruction/fragment），幂等且第二次不再写备份', () => {
  const { paths } = fixture();
  const r = mergeDefaultDeckInstructions(paths.source, paths.dest, paths.backup);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.created, true);
  assert.deepEqual(r.added, ['p-15', 'snip-1']);
  assert.deepEqual(readJson(paths.dest), readJson(paths.source));
  assert.equal(fs.existsSync(paths.backup), false);
  const again = mergeDefaultDeckInstructions(paths.source, paths.dest, paths.backup);
  assert.equal(again.ok, true);
  assert.equal(again.created, false);
  assert.deepEqual(again.added, []);
  assert.equal(again.backup, '');
});
test('已有用户库：只补缺失主指令与片段，保留顺序/自定义内容/缺失的 general/rule，原库先备份', () => {
  const { paths } = fixture();
  const existing = {
    template: [
      { promptTemplateID: 'user-1', promptTemplateDeckRole: 'general', promptTemplateTitle: '用户保留', custom: { a: 1 } },
      { promptTemplateID: 'p-rule', promptTemplateDeckRole: 'rule', promptTemplateTitle: '用户改过的规则' }
    ]
  };
  fs.mkdirSync(path.dirname(paths.dest), { recursive: true });
  const original = '\uFEFF' + JSON.stringify(existing, null, 2) + '\n';
  fs.writeFileSync(paths.dest, original, 'utf8');
  const r = mergeDefaultDeckInstructions(paths.source, paths.dest, paths.backup);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.created, false);
  assert.deepEqual(r.added, ['p-15', 'snip-1']);
  const merged = readJson(paths.dest);
  assert.deepEqual(merged.template.slice(0, 2), existing.template);
  assert.equal(merged.template[2].promptTemplateID, 'p-15');
  assert.equal(merged.template[3].promptTemplateID, 'snip-1');
  assert.equal(merged.template[3].promptTemplateDeckRole, 'fragment');
  assert.ok(!merged.template.some(t => t.promptTemplateID === 'p-1'), '不复活用户删除的普通模板');
  assert.equal(fs.readFileSync(r.backup, 'utf8'), original);
  assert.match(path.basename(r.backup), /^promptTemplateLibrary\..+\.default-merge\.bak$/);
  const again = mergeDefaultDeckInstructions(paths.source, paths.dest, paths.backup);
  assert.deepEqual(again.added, []);
  assert.equal(again.backup, '');
  assert.equal(fs.readdirSync(paths.backup).length, 1);
});
test('用户已改 p-15 的用途/正文：不覆盖角色、不恢复另一个同 ID 条目', () => {
  const { paths } = fixture();
  const customized = { promptTemplateID: 'p-15', promptTemplateDeckRole: 'general', promptTemplateTitle: '用户改为一般模板' };
  put(paths.dest, { template: [customized] });
  const r = mergeDefaultDeckInstructions(paths.source, paths.dest, paths.backup);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.added, ['snip-1'], '同 ID 的 p-15 不覆盖；缺失的内置片段仍补齐');
  const merged = readJson(paths.dest);
  assert.deepEqual(merged.template[0], customized);
  assert.equal(merged.template[1].promptTemplateID, 'snip-1');
  assert.ok(r.backup);
});
test('坏用户 JSON / 缺 template / 缺源库：原库保留，不写半文件，不自动创建主指令', () => {
  const { paths } = fixture();
  for (const content of ['{bad json', '{"template":42}\n']) {
    fs.mkdirSync(path.dirname(paths.dest), { recursive: true });
    fs.writeFileSync(paths.dest, content);
    const r = mergeDefaultDeckInstructions(paths.source, paths.dest, paths.backup);
    assert.equal(r.ok, false);
    assert.ok(r.error);
    assert.equal(fs.readFileSync(paths.dest, 'utf8'), content);
    assert.equal(fs.existsSync(r.backup), false);
  }
  fs.unlinkSync(paths.dest);
  const r = mergeDefaultDeckInstructions(path.join(paths.dir, 'missing.json'), paths.dest, paths.backup);
  assert.equal(r.ok, false);
  assert.match(r.error, /插件缺少默认 Library/);
  assert.equal(fs.existsSync(paths.dest), false);
  assert.deepEqual(fs.readdirSync(path.dirname(paths.dest)), [], 'atomic 临时文件已清理');
});
test('第一份 rename 失败：原库原字节回滚、清理临时文件、返回失败', () => {
  const { paths } = fixture();
  put(paths.dest, { template: [{ promptTemplateID: 'keep', promptTemplateTitle: '保留' }] });
  const original = fs.readFileSync(paths.dest, 'utf8');
  const rename = fs.renameSync;
  let calls = 0;
  try {
    fs.renameSync = function () {
      calls++;
      if (calls === 1) throw new Error('模拟 rename 失败');
      return rename.apply(fs, arguments);
    };
    const r = mergeDefaultDeckInstructions(paths.source, paths.dest, paths.backup);
    assert.equal(r.ok, false);
    assert.match(r.error, /模拟 rename 失败/);
    assert.equal(r.rollbackOk, true);
    assert.equal(fs.readFileSync(paths.dest, 'utf8'), original);
    assert.ok(!fs.readdirSync(path.dirname(paths.dest)).some(x => x.endsWith('.tmp')));
    assert.equal(fs.readdirSync(paths.backup).length, 1);
  } finally {
    fs.renameSync = rename;
  }
});
