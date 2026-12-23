// P2（D1/D3-A/D4/D5/D9-A）：canonical 引用、执行说明、md+json journal、交付包 exports/。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const D = require('../js/deck-framework.js');
const data = require('../scripts/vcsop-data.js');
const serverMod = require('../hosts/server.js');
const I = serverMod._internal;
const ROOT = path.join(__dirname, '..');
const TMP = path.join(ROOT, 'tmp', 'p2-deck-delivery-test');

function cleanup() { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {} }
function fresh(dir) { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); return dir; }
test.after(cleanup);

const PRIMARY = { promptTemplateID: 'p-15', promptTemplateTitle: '内容框架→完整底稿', promptTemplateDeckRole: 'llmInstruction', promptTemplateContent: { file: './library/llm-instructions/内容框架.md' } };
const RULE_A = { promptTemplateID: 'p-7', promptTemplateTitle: '规则模板A', promptTemplateDeckRole: 'rule', promptTemplateContent: { file: './library/rules/a.md' } };
const RULE_B = { promptTemplateID: 'p-9', promptTemplateTitle: '规则模板B', promptTemplateDeckRole: 'rule', promptTemplateContent: { file: './library/rules/b.md' } };
function sampleTree() {
  return { id: 'root-1', title: '项目', meta: {}, body: '根正文', children: [
    { id: 'n-1', title: '章一', meta: {}, body: '正文一', children: [
      { id: 'n-1-1', title: '要点', meta: {}, body: '要点正文', children: [] }] }] };
}
function build(extra) {
  return D.buildContentFramework(Object.assign({
    tree: sampleTree(), selectedIds: ['n-1'], primary: { ref: PRIMARY, content: '按框架生成底稿。' },
    libraryRules: [{ role: 'rule', ref: RULE_A, content: '规则A正文' }, { role: 'rule', ref: RULE_B, content: '规则B正文' }],
    workspace: { files: [{ path: 'docs/a.txt', size: 5 }] }, fileName: '项目', at: Date.UTC(2026, 11, 23, 4, 30, 0), random: 'test'
  }, extra || {}));
}

test('D1：canonical 引用修复——md/JSON 不再出现 undefined，标题带角色与 ID', () => {
  const out = build();
  assert.equal(D.hasBlocking(out.diagnostics), false, JSON.stringify(out.diagnostics));
  const p = out.json.instructions.primary.ref;
  assert.equal(p.id, 'p-15');
  assert.equal(p.title, '内容框架→完整底稿');
  assert.equal(p.deckRole, 'llmInstruction');
  assert.equal(p.file, './library/llm-instructions/内容框架.md');
  assert.ok(!JSON.stringify(out.json.instructions).includes('undefined'));
  assert.match(out.md, /### 主指令：内容框架→完整底稿（p-15）/);
  assert.match(out.md, /### 规则 1\/2：规则模板A（p-7）/);
  assert.match(out.md, /### 规则 2\/2：规则模板B（p-9）/);
  assert.doesNotMatch(out.md, /undefined/);
  assert.equal(D.validateContentFramework(out.json).length, 0);
});

test('D4：执行说明与范围声明写入 JSON 与 md，预览同源', () => {
  const out = build();
  const tp = out.json.taskPositioning;
  assert.equal(tp.mode, 'draft-from-framework');
  assert.equal(tp.statements.length, D.TASK_STATEMENTS.length);
  // P3-1：范围声明带 mode（选中分支/全树）与文本。
  assert.equal(tp.scope.mode, 'selection');
  assert.deepEqual({ selected: tp.scope.selected, total: tp.scope.total, context: tp.scope.context, cancelled: tp.scope.cancelled }, { selected: 1, total: 2, context: 1, cancelled: 0 });
  assert.match(tp.scope.text, /^选中分支（选中 1 个节点，输出 2 个节点，祖先上下文 1 个，C（取消）0 个/);
  assert.match(out.md, /## 执行说明（任务定位）/);
  assert.match(out.md, /按“规则 1\.\.N”的顺序遵守/);
  assert.match(out.md, /声明范围：选中分支（选中 1 个节点，输出 2 个节点，祖先上下文 1 个，C（取消）0 个；整棵子树不进入正文）。/);
  // 交付时由归档 JSON 重渲染，结果与生成时 md 完全一致（幂等）。
  const rebuilt = D.renderContentFrameworkMd(JSON.parse(JSON.stringify(out.json)));
  assert.equal(rebuilt, out.md);
});

test('D5：缺少主指令引用/名称为阻断错误；空规则与空知识仅为提示', () => {
  const out = build();
  const bad = JSON.parse(JSON.stringify(out.json));
  bad.instructions.primary.ref = { title: '' };
  const codes = D.validateContentFramework(bad).filter(d => d.blocking).map(d => d.code);
  assert.ok(codes.includes('MISSING_PRIMARY_REF'));
  assert.ok(codes.includes('BAD_PRIMARY_TITLE'));
  const lean = build({ libraryRules: [], workspace: { files: [] } });
  const nonBlocking = lean.diagnostics.filter(d => !d.blocking).map(d => d.code);
  assert.ok(nonBlocking.includes('NO_RULES_HINT'));
  assert.ok(nonBlocking.includes('NO_KNOWLEDGE_HINT'));
  assert.equal(D.hasBlocking(lean.diagnostics), false);
});

test('D3-A：UPDATE_JOURNAL entries 解析 md+json 两条，兼容旧单条，去重', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/core/journalEntries.js'), 'utf8').replace(/^export /gm, '');
  const ctx = {};
  vm.runInNewContext(src, ctx);
  const f = ctx.journalEntriesFor;
  assert.equal(JSON.stringify(f({ entries: [{ fileName: 'a.md', filePath: 'historylog/a.md' }, { fileName: 'a.json', filePath: 'historylog/a.json' }] })),
    JSON.stringify([{ fileName: 'a.md', filePath: 'historylog/a.md' }, { fileName: 'a.json', filePath: 'historylog/a.json' }]));
  assert.equal(JSON.stringify(f({ fileName: 'b.md' })), JSON.stringify([{ fileName: 'b.md', filePath: 'historylog/b.md' }]));
  assert.equal(f({ entries: [{ fileName: 'a.md', filePath: 'historylog/a.md' }, { fileName: 'a.md', filePath: 'historylog/a.md' }] }).length, 1);
  assert.equal(f({}).length, 0);
  const promptSrc = fs.readFileSync(path.join(ROOT, 'src/pages/main/prompt.js'), 'utf8');
  assert.match(promptSrc, /journalEntriesFor\(event\.data\)/);
  const outSrc = fs.readFileSync(path.join(ROOT, 'src/pages/prompt-optimization/deckOutput.js'), 'utf8');
  assert.match(outSrc, /entries: \[\{ fileName: b\.mdFile[\s\S]*?fileName: b\.jsonFile/);
});

// 三个 D9-A 用例共享 server.js 模块级 WORK_DIR，必须顺序执行（同一测试内）。
test('D9-A：交付包（重渲染/知识复制/拒绝/HTTP）', async () => {
{
  const work = fresh(path.join(TMP, 'export'));
  I.configureWorkDir(work);
  fs.mkdirSync(path.join(work, 'docs', 'sub'), { recursive: true });
  fs.writeFileSync(path.join(work, 'docs', 'a.txt'), 'hello');
  fs.writeFileSync(path.join(work, 'docs', 'sub', 'b.md'), '# b');
  fs.writeFileSync(path.join(work, '.env'), 'SECRET=1');
  fs.mkdirSync(path.join(work, 'node_modules', 'x'), { recursive: true });
  fs.writeFileSync(path.join(work, 'node_modules', 'x', 'i.js'), 'x');
  const out = build();
  I.savePair(path.join(work, 'historylog'), out.bundle.mdFile, out.md, out.bundle.jsonFile, JSON.stringify(out.json, null, 2) + '\n', out.bundle.id);
  const archiveMd = path.join(work, 'historylog', out.bundle.mdFile), archiveJson = path.join(work, 'historylog', out.bundle.jsonFile);
  fs.writeFileSync(archiveMd, 'STALE-MD（旧归档）bundleId=' + out.bundle.id); // 模拟旧版 md 格式问题，交付必须由 JSON 重渲染
  const jsonBytesBefore = fs.readFileSync(archiveJson);
  const r = I.exportBundle(out.bundle.id, [{ path: 'docs/a.txt' }, { path: 'docs/sub/b.md' }, { path: '.env' }, { path: 'node_modules/x/i.js' }]);
  assert.equal(r.knowledge.count, 2, '.env 与 node_modules 被排除');
  assert.equal(r.knowledge.bytes, Buffer.byteLength('hello') + Buffer.byteLength('# b'));
  assert.equal(path.dirname(r.mdPath), path.join(work, 'exports', out.bundle.id));
  const deckMd = fs.readFileSync(r.mdPath, 'utf8');
  assert.match(deckMd, /## 执行说明（任务定位）/);
  assert.match(deckMd, /### 主指令：内容框架→完整底稿（p-15）/);
  assert.equal(deckMd, D.renderContentFrameworkMd(out.json));
  assert.equal(fs.readFileSync(archiveMd, 'utf8'), 'STALE-MD（旧归档）bundleId=' + out.bundle.id, '归档 md 永不修改');
  assert.deepEqual(fs.readFileSync(archiveJson), jsonBytesBefore, 'Deck.json 为归档副本');
  assert.equal(fs.readFileSync(path.join(work, 'exports', out.bundle.id, 'knowledge', 'docs', 'a.txt'), 'utf8'), 'hello');
  assert.ok(fs.readFileSync(r.readmePath, 'utf8').includes('上传步骤'));
  const zip = data.readZip(fs.readFileSync(r.zipPath));
  assert.deepEqual(zip.errors, []);
  const names = Array.from(zip.entries.keys()).sort();
  assert.deepEqual(names, ['README.md', 'Deck.json', 'Deck.md', 'knowledge/docs/a.txt', 'knowledge/docs/sub/b.md'].sort());
  assert.equal(zip.entries.get('Deck.md').data.toString('utf8'), deckMd);
  // 重建：替换旧交付包，可不复制知识文件。
  const r2 = I.exportBundle(out.bundle.id, []);
  assert.equal(r2.knowledge.count, 0);
  assert.ok(!fs.existsSync(path.join(work, 'exports', out.bundle.id, 'knowledge')));
  assert.ok(fs.existsSync(r2.zipPath));
  // exports/ 不写 journal、不备份
  assert.equal(fs.existsSync(path.join(work, 'todos')), false);
  assert.equal(fs.existsSync(path.join(work, 'backups')), false);
}
{
  const work = fresh(path.join(TMP, 'reject'));
  I.configureWorkDir(work);
  const out = build();
  I.savePair(path.join(work, 'historylog'), out.bundle.mdFile, out.md, out.bundle.jsonFile, JSON.stringify(out.json), out.bundle.id);
  const err = (fn) => { try { fn(); return null; } catch (e) { return e.code; } };
  assert.equal(err(() => I.exportBundle(out.bundle.id, [{ path: '../escape.txt' }])), 'INVALID_KNOWLEDGE_PATH');
  assert.equal(err(() => I.exportBundle(out.bundle.id, [{ path: 'docs/missing.txt' }])), 'KNOWLEDGE_MISSING');
  assert.equal(err(() => I.exportBundle('../' + out.bundle.id, [])), 'INVALID_BUNDLE');
  assert.equal(err(() => I.exportBundle('deck-missing-000', [])), 'ARCHIVE_NOT_FOUND');
  assert.equal(err(() => I.resolveExportDir(out.bundle.id)), 'EXPORT_NOT_FOUND');
  assert.ok(!fs.existsSync(path.join(work, 'exports')), '失败时不留下 exports');
  fs.writeFileSync(path.join(work, 'historylog', 'bad-1.json'), '{"schema":"x"}');
  assert.equal(err(() => I.exportBundle('bad-1', [])), 'BAD_ARCHIVE');
}
{
  const work = fresh(path.join(TMP, 'http'));
  const out = build();
  I.configureWorkDir(work);
  I.savePair(path.join(work, 'historylog'), out.bundle.mdFile, out.md, out.bundle.jsonFile, JSON.stringify(out.json), out.bundle.id);
  const srv = serverMod.startServer(0, work, { seed: false });
  await new Promise(r => srv.once('listening', r));
  const port = srv.address().port;
  try {
    let res = await fetch('http://127.0.0.1:' + port + '/api/prompt/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bundleId: out.bundle.id, knowledge: [] }) });
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.equal(j.bundleId, out.bundle.id);
    assert.match(j.mdText, /执行说明/);
    res = await fetch('http://127.0.0.1:' + port + '/api/prompt/export/' + encodeURIComponent(out.bundle.id) + '/Deck.md');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/markdown/);
    assert.equal(await res.text(), D.renderContentFrameworkMd(out.json));
    res = await fetch('http://127.0.0.1:' + port + '/api/prompt/export/nope-1/Deck.md');
    assert.equal(res.status, 404);
    res = await fetch('http://127.0.0.1:' + port + '/api/prompt/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bundleId: 'nope-1', knowledge: [] }) });
    assert.equal(res.status, 404);
    res = await fetch('http://127.0.0.1:' + port + '/api/prompt/export/reveal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bundleId: 'nope-1' }) });
    assert.equal(res.status, 404, '不存在的交付包不会调用系统文件管理器');
  } finally {
    await new Promise(r => srv.close(r));
  }
}
});
