// B1：构建资产验收纯 Node；测试目录均在项目根 tmp/，结束自动清理。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const zlib = require('node:zlib');
const A = require('../scripts/check-package-assets.js');
const H = require('../scripts/host-runtime.js');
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
  put(root, 'seeds/library/promptTemplateConfig.json', { promptTemplateType: [{ id: 'Development' }], promptTemplateTags: [], promptTemplateScope: [], promptTemplateModel: [] });
  put(root, 'seeds/library/promptTemplateLibrary.json', { template: [
    { promptTemplateID: 'p-1', promptTemplateEnabled: true, promptTemplateContent: { file: './library/general/general.md' } },
    { promptTemplateID: 'p-15', promptTemplateEnabled: true, promptTemplateDeckRole: 'llmInstruction', promptTemplateContent: { file: 'library/general/main.md' } },
    { promptTemplateID: 'rule', promptTemplateEnabled: true, promptTemplateDeckRole: 'rule', promptTemplateContent: { file: 'bare.md' } }
  ] });
  for (const name of ['general.md', 'main.md', 'bare.md']) put(root, 'seeds/library/general/' + name, '# ' + name + '\n');
  put(root, 'seeds/frameworks/framework.schema.json', {});
  put(root, 'seeds/frameworks/framework-config.json', { groups: [] });
  put(root, 'seeds/frameworks/research/framework.json', { schema: 'vcsop-framework/1', id: 'research', kind: 'mindmap', skeleton: {
    title: '研究', type: 'R', hint: '说明', children: [{ title: '第一章', type: 'R', hint: '说明', key: 'c1', children: [{ title: '子任务', type: 'F', hint: '说明', key: 'c1' }] }]
  }, variants: [{ id: 'proposal', include: ['c1'] }] });
  put(root, 'seeds/frameworks/research/outline.md', '# 研究\n');
  put(root, 'seeds/frameworks/research/README.md', '# 使用说明\n');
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
test('源码预检：配置/库/全部被引用模板/框架目录/schema/README 完整', () => {
  const report = A.scanSource(fixture());
  assert.equal(report.ok, true, A.formatReport(report));
  assert.equal(report.libraries, 3);
  assert.equal(report.templates, 3);
  assert.equal(report.instructionTemplates, 1);
  assert.deepEqual(report.frameworks, [{ id: 'research', path: 'seeds/frameworks/research/framework.json', nodes: 3, chapters: 1, variants: 1 }]);
  assert.ok(report.required.includes('seeds/library/general/bare.md'), '裸文件名按 library/general/ 解析');
  assert.deepEqual(report.missing, []);
});
test('真实项目源码资产可发布（默认库 p-15 + 两个内置片段，四套框架）', () => {
  const report = A.scanSource(ROOT);
  assert.equal(report.ok, true, A.formatReport(report));
  assert.equal(report.frameworks.length, 4);
  // 2026-12-24：默认库剔除测试模板 p-1～p-14，只保留 p-15、snip-1、snip-2
  assert.equal(report.libraries, 3);
});
test('Plab 发布资产必须同时携带 KaTeX MIT 与字体 OFL 许可', () => {
  const root = fixture(), mit = 'plab/assets/vendor/katex/LICENSE', ofl = 'plab/assets/vendor/katex/dist/fonts/OFL.txt';
  put(root, 'plab/index.html', '<!doctype html>');
  let report = A.scanSource(root);
  assert.ok(report.required.includes(mit) && report.missing.includes(mit));
  assert.ok(report.required.includes(ofl) && report.missing.includes(ofl));
  put(root, mit, 'MIT notice'); report = A.scanSource(root);
  assert.ok(!report.missing.includes(mit)); assert.ok(report.missing.includes(ofl));
  put(root, ofl, 'OFL notice'); report = A.scanSource(root);
  assert.ok(!report.missing.includes(mit)); assert.ok(!report.missing.includes(ofl));
});
test('缺模板/库/README 任一被检出，不能只凭“复制目录”判定通过', () => {
  const root = fixture();
  fs.unlinkSync(path.join(root, 'seeds/library/general/main.md'));
  fs.unlinkSync(path.join(root, 'seeds/frameworks/research/README.md'));
  const report = A.scanSource(root);
  assert.equal(report.ok, false);
  assert.ok(report.missing.includes('seeds/library/general/main.md'));
  assert.ok(report.missing.includes('seeds/frameworks/research/README.md'));
  assert.ok(!A.checkRequired(root, report.required).ok);
});
test('模板路径穿越/绝对路径与框架越界拒绝；缺失角色模板不允许作为主指令', () => {
  const root = fixture(), libRel = 'seeds/library/promptTemplateLibrary.json';
  const lib = json(root, libRel); lib.template[0].promptTemplateContent.file = './library/general/../../server.js';
  put(root, libRel, lib);
  assert.equal(A.scanSource(root).ok, false);
  lib.template[0].promptTemplateContent.file = 'C:\\outside.md'; put(root, libRel, lib);
  assert.equal(A.scanSource(root).ok, false);
  lib.template[0].promptTemplateContent.file = 'general.md'; lib.template[1].promptTemplateDeckRole = 'general'; put(root, libRel, lib);
  const r = A.scanSource(root); assert.equal(r.ok, false); assert.ok(r.errors.some(x => x.includes('llmInstruction')));
  // D3-A：目录扫描后 id 必须与目录名一致（防止复制目录后忘记改 id 造成索引混乱）
  const fwRel = 'seeds/frameworks/research/framework.json'; const fw = json(root, fwRel); fw.id = 'other';
  put(root, fwRel, fw); assert.ok(A.scanSource(root).errors.some(x => x.includes('id 必须与目录名一致')));
});
test('Obsidian 产物检查：按清单逐个文件核对，缺一个就失败', () => {
  const root = fixture(), report = A.scanSource(root);
  assert.equal(A.checkRequired(root, report.required).ok, true);
  const installed = path.join(TEMP, 'obsidian-install');
  for (const rel of report.required) put(installed, rel, fs.readFileSync(path.join(root, ...rel.split('/'))));
  assert.equal(A.checkRequired(installed, report.required).ok, true);
  fs.unlinkSync(path.join(installed, 'seeds/frameworks/research/framework.json'));
  assert.deepEqual(A.checkRequired(installed, report.required).missing, ['seeds/frameworks/research/framework.json']);
});
test('Obsidian 目录 CLI 按打包路径检查 hostRuntime，并报告真实缺项', () => {
  const root = fixture();
  put(root, 'hosts/server.js', "require('./deckscript-c-tasks.js');\n");
  put(root, 'hosts/extension.js', 'module.exports = {};\n');
  put(root, 'hosts/deckscript-c-tasks.js', 'module.exports = {};\n');
  const source = A.scanSource(root), installed = path.join(TEMP, 'obsidian-cli-install');
  const packagePaths = H.packageRequired(source.required, source.hostRuntime);
  for (const rel of packagePaths) {
    const hostIndex = source.hostRuntime.packagePaths.indexOf(rel);
    const sourceRel = hostIndex >= 0 ? source.hostRuntime.sourcePaths[hostIndex] : rel;
    const from = path.join(root, ...sourceRel.split('/'));
    const to = path.join(installed, ...rel.split('/'));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
  const script = path.join(ROOT, 'scripts/check-package-assets.js');
  const reportFile = 'tmp/obsidian-cli-assets.json';
  const run = () => spawnSync(process.execPath, [script, '--root=' + root, '--assets=' + installed, '--report=' + reportFile], { cwd: ROOT, encoding: 'utf8' });
  let result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  let checked = json(root, reportFile);
  assert.equal(checked.ok, true);
  assert.ok(checked.required.includes('server.js'));
  assert.ok(!checked.required.includes('hosts/server.js'));
  assert.deepEqual(checked.missing, []);
  fs.unlinkSync(path.join(installed, 'server.js'));
  result = run();
  assert.equal(result.status, 1, result.stdout + result.stderr);
  checked = json(root, reportFile);
  assert.deepEqual(checked.missing, ['server.js']);
  assert.match(result.stdout, /缺少：[\s\S]*server\.js/);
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
  const missing = A.checkListing(root, report.required, ['extension/seeds/library/promptTemplateConfig.json']);
  assert.ok(missing.missing.includes('seeds/library/promptTemplateLibrary.json'));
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
    const missing = A.checkListing(root, report.required, A.readZipListing(makeZip(vsixEntries.filter(e => e.name !== 'extension/seeds/frameworks/research/framework.json'), method)));
    assert.ok(missing.missing.includes('seeds/frameworks/research/framework.json'));
    assert.ok(!missing.missing.includes('seeds/frameworks/framework.schema.json'), '只缺骨架时 schema 仍存在');
    const noSchema = A.checkListing(root, report.required, A.readZipListing(makeZip(vsixEntries.filter(e => e.name !== 'extension/seeds/frameworks/framework.schema.json'), method)));
    assert.ok(noSchema.missing.includes('seeds/frameworks/framework.schema.json'));
    const extra = A.checkListing(root, report.required, A.readZipListing(makeZip(vsixEntries.concat([{ name: 'extension/todo/private.md', data: 'private' }]), method)));
    assert.ok(extra.forbidden.includes('todo/private.md'));
    assert.equal(A.checkListing(root, report.required, A.readZipListing(makeZip(vsixEntries.concat([{ name: 'extension/seeds/frameworks/research/.bak/x.md', data: 'old' }]), method))).ok, false);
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
  // P4（2026-12-23）：前端改为加载 Vite 构建产物，包内不再发布源码 src/
  for (const pattern of ['*.js', 'js/**', 'styles/**',
    'seeds/**']) {
    assert.ok(manifest.files.includes(pattern), pattern);
  }
  assert.ok(!manifest.files.includes('server.js') && !manifest.files.includes('extension.js'), '根 JS 运行时由 *.js 统一覆盖，新增服务端依赖不再漏白名单');
  assert.ok(!manifest.files.includes('src/**'), '不发布源码目录 src/**');
  assert.equal(fs.existsSync(path.join(ROOT, '.vscodeignore')), false,
    'vsce 2.x 不允许 files 与 .vscodeignore 同时使用');
});
test('真实 VSIX 构建在 tmp 暂存，报告路径为相对路径', () => {
  const source = fs.readFileSync(path.join(ROOT, 'scripts/build-vscode.js'), 'utf8');
  assert.ok(source.includes("tmp', 'vscode-package-staging'"));
  assert.ok(source.includes('cwd: STAGING_DIR'));
  assert.ok(source.includes("const DIST_DIRS = ['assets', 'js', 'styles', 'vendor', 'slide-assets', 'plab']") && source.includes("fs.cpSync(path.join(PROJECT_ROOT, SEED_DIR)") && source.includes('hostRuntime.sourcePaths'), '暂存 library/frameworks 与服务端本地依赖（含阶段 C 的 vendor/slide-assets、plab 一期站点模板）');
  assert.ok(source.includes("'hosts', 'plab'"), 'hosts/plab 随 VSIX 分发（server.js 在 extension/hosts/plab 查找）');
  assert.ok(source.includes('path.relative(PROJECT_ROOT, reportPath)'));
  assert.ok(!source.includes("require.resolve('@vscode/vsce/out/main.js')"));
});

test('服务端本地 require 自动进入两个插件包：deckscript-c-tasks.js 不再遗漏；缺失/越界立即报错', () => {
  const runtime = H.collectHostRuntime(ROOT);
  assert.deepEqual(runtime.errors, []);
  assert.ok(runtime.sourcePaths.includes('hosts/deckscript-c-tasks.js'));
  assert.ok(runtime.packagePaths.includes('deckscript-c-tasks.js'));
  const report = A.scanSource(ROOT);
  assert.ok(report.required.includes('hosts/deckscript-c-tasks.js'));
  const packaged = H.packageRequired(report.required, runtime);
  assert.ok(packaged.includes('deckscript-c-tasks.js'));
  assert.ok(!packaged.includes('hosts/deckscript-c-tasks.js'));
  assert.equal(A.checkListing(ROOT, packaged, A.readZipListing(makeZip(packaged.map(rel => ({ name: 'extension/' + rel, data: 'module' })), 0))).ok, true);
  assert.ok(H.packageRequired(report.required, runtime).includes('deckscript-c-tasks.js'));
  const bad = fixture();
  put(bad, 'hosts/server.js', "const a = require('./deckscript-c-tasks.js');\n");
  put(bad, 'hosts/extension.js', 'module.exports = {};\n');
  const missing = H.collectHostRuntime(bad);
  assert.ok(missing.errors.some(e => e.includes('deckscript-c-tasks.js')));
  assert.equal(A.scanSource(bad).ok, false);
  put(bad, 'hosts/deckscript-c-tasks.js', "require('../../escape.js');\n");
  assert.ok(H.collectHostRuntime(bad).errors.some(e => e.includes('越界')));
  for (const name of ['build-vscode.js', 'build-obsidian.js']) {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', name), 'utf8');
    assert.match(src, /packageRequired\(assets\.required, assets\.hostRuntime\)/);
    assert.match(src, /hostRuntime\.sourcePaths/);
  }
});
