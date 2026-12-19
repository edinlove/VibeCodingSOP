// B1：构建资产验收纯 Node；测试目录均在项目根 tmp/，结束自动清理。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const A = require('../scripts/check-package-assets.js');
const ROOT = path.resolve(__dirname, '..');
const TEMP = fs.mkdtempSync(path.join(ROOT, 'tmp', 'assets-'));
function put(root, rel, content) {
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2) + '\n');
}
function json(root, rel) { return JSON.parse(fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8')); }
function fixture() {
  const root = path.join(TEMP, 'fixture-' + Math.random().toString(16).slice(2));
  put(root, 'js/library-defaults.js', 'module.exports = {};\n');
  put(root, 'prompt/promptTemplateConfig.json', { promptTemplateType: [{ id: 'Development' }], promptTemplateTags: [], promptTemplateScope: [], promptTemplateModel: [] });
  put(root, 'prompt/promptTemplateLibrary.json', { template: [
    { promptTemplateID: 'p-1', promptTemplateEnabled: true, promptTemplateContent: { file: './prompt/template/general.md' } },
    { promptTemplateID: 'p-15', promptTemplateEnabled: true, promptTemplateDeckRole: 'llmInstruction', promptTemplateContent: { file: 'prompt/template/main.md' } },
    { promptTemplateID: 'rule', promptTemplateEnabled: true, promptTemplateDeckRole: 'rule', promptTemplateContent: { file: 'bare.md' } }
  ] });
  for (const name of ['general.md', 'main.md', 'bare.md']) put(root, 'prompt/template/' + name, '# ' + name + '\n');
  put(root, 'templates/frameworks/framework.schema.json', {});
  put(root, 'templates/frameworks/index.json', { schema: 'vcsop-framework-index/1', frameworks: [
    { id: 'research', kind: 'mindmap', path: 'templates/frameworks/research/framework.json', nodeCount: 3 }
  ] });
  put(root, 'templates/frameworks/research/framework.json', { schema: 'vcsop-framework/1', id: 'research', skeleton: {
    title: '研究', type: 'R', hint: '说明', children: [{ title: '第一章', type: 'R', hint: '说明', key: 'c1', children: [{ title: '子任务', type: 'F', hint: '说明', key: 'c1' }] }]
  }, variants: [{ id: 'proposal', include: ['c1'] }] });
  put(root, 'templates/frameworks/research/outline.md', '# 研究\n');
  put(root, 'templates/frameworks/research/README.md', '# 使用说明\n');
  return root;
}
function makeZip(entries, method) {
  const local = [], central = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8'), data = Buffer.from(entry.data);
    const body = method === 8 ? zlib.deflateRawSync(data) : data;
    const crc = zlib.crc32(data) >>> 0;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6);
    h.writeUInt16LE(method, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18);
    h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8); cd.writeUInt16LE(method, 10); cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(body.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(name.length, 28);
    cd.writeUInt32LE(offset, 42);
    local.push(h, name, body); central.push(cd, name);
    offset += h.length + name.length + body.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}
test.after(() => { fs.rmSync(TEMP, { recursive: true, force: true }); });
test('源码预检：配置/库/全部被引用模板/框架 index/schema/README 完整', () => {
  const report = A.scanSource(fixture());
  assert.equal(report.ok, true, A.formatReport(report));
  assert.equal(report.libraries, 3);
  assert.equal(report.templates, 3);
  assert.equal(report.instructionTemplates, 1);
  assert.deepEqual(report.frameworks, [{ id: 'research', path: 'templates/frameworks/research/framework.json', nodes: 3, chapters: 1, variants: 1 }]);
  assert.ok(report.required.includes('prompt/template/bare.md'), '裸文件名按 prompt/template/ 解析');
  assert.deepEqual(report.missing, []);
});
test('真实项目源码资产可发布（含 Library p-15 与四套框架）', () => {
  const report = A.scanSource(ROOT);
  assert.equal(report.ok, true, A.formatReport(report));
  assert.equal(report.frameworks.length, 4);
  assert.ok(report.libraries >= 15);
});
test('缺模板/库/README 任一被检出，不能只凭“复制目录”判定通过', () => {
  const root = fixture();
  fs.unlinkSync(path.join(root, 'prompt/template/main.md'));
  fs.unlinkSync(path.join(root, 'templates/frameworks/research/README.md'));
  const report = A.scanSource(root);
  assert.equal(report.ok, false);
  assert.ok(report.missing.includes('prompt/template/main.md'));
  assert.ok(report.missing.includes('templates/frameworks/research/README.md'));
  assert.ok(!A.checkRequired(root, report.required).ok);
});
test('模板路径穿越/绝对路径与框架越界拒绝；缺失角色模板不允许作为主指令', () => {
  const root = fixture(), libRel = 'prompt/promptTemplateLibrary.json';
  const lib = json(root, libRel); lib.template[0].promptTemplateContent.file = './prompt/template/../../server.js';
  put(root, libRel, lib);
  assert.equal(A.scanSource(root).ok, false);
  lib.template[0].promptTemplateContent.file = 'C:\\outside.md'; put(root, libRel, lib);
  assert.equal(A.scanSource(root).ok, false);
  lib.template[0].promptTemplateContent.file = 'general.md'; lib.template[1].promptTemplateDeckRole = 'general'; put(root, libRel, lib);
  const r = A.scanSource(root); assert.equal(r.ok, false); assert.ok(r.errors.some(x => x.includes('llmInstruction')));
  const indexRel = 'templates/frameworks/index.json'; const index = json(root, indexRel); index.frameworks[0].path = '../outside/framework.json';
  put(root, indexRel, index); assert.ok(A.scanSource(root).errors.some(x => x.includes('路径')));
});
test('Obsidian 产物检查：按清单逐个文件核对，缺一个就失败', () => {
  const root = fixture(), report = A.scanSource(root);
  assert.equal(A.checkRequired(root, report.required).ok, true);
  const installed = path.join(TEMP, 'obsidian-install');
  for (const rel of report.required) put(installed, rel, fs.readFileSync(path.join(root, ...rel.split('/'))));
  assert.equal(A.checkRequired(installed, report.required).ok, true);
  fs.unlinkSync(path.join(installed, 'templates/frameworks/research/framework.json'));
  assert.deepEqual(A.checkRequired(installed, report.required).missing, ['templates/frameworks/research/framework.json']);
});
test('vsce ls 清单：extension/ 路径存在且不包含 todo/logs/.historylog/.bak', () => {
  const root = fixture(), report = A.scanSource(root);
  const text = ['│  ├── extension/' + report.required.join('\n├── extension/'), 'extension/todo/private.md', 'extension/logs/client.log', 'extension/prompt/.historylog/a.md'].join('\n');
  const r = A.checkListing(root, report.required, text);
  assert.equal(r.ok, false);
  assert.deepEqual(r.missing, []);
  assert.ok(r.forbidden.includes('todo/private.md'));
  assert.ok(r.forbidden.includes('logs/client.log'));
  assert.ok(r.forbidden.includes('prompt/.historylog/a.md'));
  const good = A.checkListing(root, report.required, report.required.map(x => 'extension/' + x).join('\n'));
  assert.equal(good.ok, true, JSON.stringify(good));
  const missing = A.checkListing(root, report.required, ['extension/prompt/promptTemplateConfig.json']);
  assert.ok(missing.missing.includes('prompt/promptTemplateLibrary.json'));
  assert.equal(A.parseListing('npm error something').errors.length, 1);
  assert.equal(A.parseListing('').errors.length, 1);
});
for (const method of [0, 8]) {
  test('实际 VSIX ZIP（' + (method === 8 ? 'deflate' : 'store') + '）：按中央目录检查全部必需文件并校验 CRC', () => {
    const root = fixture(), report = A.scanSource(root);
    const entries = report.required.map(rel => ({ name: 'extension/' + (rel.includes('内容框架') ? rel.normalize('NFD') : rel), data: fs.readFileSync(path.join(root, ...rel.split('/'))) }));
    const metadata = ['[Content_Types].xml', 'extension.vsixmanifest', 'extension.vsixsignature', '_rels/.rels', '_rels/'].map(name => ({ name, data: 'metadata' }));
    const vsixEntries = metadata.concat(entries);
    const parsed = A.readZipListing(makeZip(vsixEntries, method));
    assert.equal(parsed.ok, true, parsed.errors.join('\n'));
    assert.equal(parsed.files.size, report.required.length);
    assert.equal(A.checkListing(root, report.required, parsed).ok, true);
    const missing = A.checkListing(root, report.required, A.readZipListing(makeZip(vsixEntries.filter(e => e.name !== 'extension/templates/frameworks/research/framework.json'), method)));
    assert.ok(missing.missing.includes('templates/frameworks/research/framework.json'));
    assert.ok(!missing.missing.includes('templates/frameworks/framework.schema.json'), '只缺骨架时 schema 仍存在');
    const noSchema = A.checkListing(root, report.required, A.readZipListing(makeZip(vsixEntries.filter(e => e.name !== 'extension/templates/frameworks/framework.schema.json'), method)));
    assert.ok(noSchema.missing.includes('templates/frameworks/framework.schema.json'));
    const extra = A.checkListing(root, report.required, A.readZipListing(makeZip(vsixEntries.concat([{ name: 'extension/todo/private.md', data: 'private' }]), method)));
    assert.ok(extra.forbidden.includes('todo/private.md'));
    assert.equal(A.checkListing(root, report.required, A.readZipListing(makeZip(vsixEntries.concat([{ name: 'extension/templates/frameworks/research/.bak/x.md', data: 'old' }]), method))).ok, false);
    for (const name of ['.coze', '.manus/x.json', '.mcp-results/x.json', 'tmp.txt', 'AGENTS.md']) {
      const dev = A.readZipListing(makeZip(vsixEntries.concat([{ name, data: 'development' }]), method));
      assert.equal(dev.ok, false, name);
      assert.ok(dev.errors.some(x => x.includes(name)));
    }
    assert.equal(A.readZipListing(makeZip(vsixEntries.concat([{ name: 'extension/js/a.js', data: '1' }, { name: 'extension/js/a.js', data: '2' }]), method)).ok, false);
    const corrupt = makeZip(vsixEntries, method);
    const centralOffset = corrupt.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    assert.ok(centralOffset >= 0);
    corrupt[centralOffset + 16] ^= 0xFF; // 中央目录 CRC32，不是本地文件头名称
    assert.equal(A.readZipListing(corrupt).ok, false);
    assert.equal(A.readZipListing(makeZip([{ name: 'extension/../escape.md', data: 'bad' }], method)).ok, false);
    assert.equal(A.readZipListing(Buffer.from('not zip')).ok, false);
    assert.equal(A.readZipListing(makeZip(vsixEntries, method).subarray(0, 40)).ok, false);
  });
}
test('报告只写调用者指定的项目内路径', () => {
  const root = fixture();
  const out = A.writeExpected(root, 'tmp/assets-report.json');
  assert.equal(out.ok, true);
  assert.ok(fs.existsSync(path.join(root, 'tmp/assets-report.json')));
  assert.throws(() => A.writeExpected(root, '../escape.json'), /项目内/);
  assert.throws(() => A.writeExpected(root, path.join(root, 'tmp', 'absolute.json')), /项目内/);
});
test('VS Code 运行时白名单完整，且不与 .vscodeignore 混用', () => {
  const manifest = json(ROOT, 'package.json');
  for (const pattern of ['server.js', 'extension.js', 'js/**', 'src/**', 'styles/**',
    'prompt/promptTemplateConfig.json', 'prompt/promptTemplateLibrary.json',
    'prompt/template/*.md', 'templates/frameworks/**']) {
    assert.ok(manifest.files.includes(pattern), pattern);
  }
  assert.equal(fs.existsSync(path.join(ROOT, '.vscodeignore')), false,
    'vsce 2.x 不允许 files 与 .vscodeignore 同时使用');
});
test('真实 VSIX 构建在 tmp 暂存，报告路径为相对路径', () => {
  const source = fs.readFileSync(path.join(ROOT, 'scripts/build-vscode.js'), 'utf8');
  assert.ok(source.includes("tmp', 'vscode-package-staging'"));
  assert.ok(source.includes('cwd: STAGING_DIR'));
  assert.ok(source.includes("entry.name.endsWith('.md')"));
  assert.ok(source.includes('path.relative(PROJECT_ROOT, reportPath)'));
  assert.ok(!source.includes("require.resolve('@vscode/vsce/out/main.js')"));
});
