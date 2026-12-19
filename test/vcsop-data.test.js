// B1/B2 测试：npm test（node --test test/server.test.js test/vcsop-data.test.js）
// 覆盖 zip（UTF-8/CRC）、导出→校验→导入、篡改检测、大小写冲突、NFC、链接重写幂等、doctor、rollback
// 临时目录统一放在项目根目录 tmp/ 下，after() 中清理；不写系统临时目录。
const test = require('node:test');
const { after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const D = require('../scripts/vcsop-data.js');

const TMPROOT = path.join(__dirname, '..', 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const ROOT = fs.mkdtempSync(path.join(TMPROOT, 'b-'));
const DIRS = [];
after(() => {
  for (const d of [ROOT].concat(DIRS)) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} }
});

function tmpDir(name) {
  const d = path.join(ROOT, 'vcsop-' + name + '-' + Date.now() + '-' + Math.random().toString(16).slice(2));
  fs.mkdirSync(d, { recursive: true });
  DIRS.push(d);
  return d;
}
function write(rel, content) {
  const p = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  return p;
}
function lines(arr) { return arr.join('\n'); }

// 用内存条目构造一个合法包（供大小写冲突等无法直接落盘的场景使用）
function makePkg(files) {
  const entries = [];
  const manifestFiles = [];
  for (const f of files) {
    const buf = Buffer.from(f.data);
    const zipPath = 'data/' + f.rel;
    entries.push({ path: zipPath, data: buf, mtime: new Date() });
    manifestFiles.push({ path: zipPath, size: buf.length, mtime: new Date().toISOString(), sha256: D.sha256(buf) });
  }
  const manifest = {
    package: D.PACKAGE_NAME, version: D.PACKAGE_VERSION, schema: D.SCHEMA,
    createdAt: new Date().toISOString(), appVersion: '1.0.0', platform: process.platform,
    counts: { todo: 0, templates: 0, historylog: 0 }, files: manifestFiles, tool: D.TOOL
  };
  return D.buildZip(entries.concat([{ path: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2)), mtime: new Date() }]));
}

// 完整数据目录 fixture（兼容当前旧格式：UUID:: / AITaskJournal::）
const LEGACY_MD = lines([
  '# A',
  '',
  '```',
  'requirementUUID::11111111-aaaa-bbbb-cccc-000000000001',
  'requirementAITaskJournal::[[../prompt/.historylog/x.md]] | [打开文件](../prompt/.historylog/x.md)',
  '```',
  '',
  '> goal',
  '***',
  '正文里的 [[../prompt/.historylog/x.md]] 与 https://example.com/a 不应改动',
  ''
]);
const V2_MD = lines([
  '# B',
  '',
  '```vcsop',
  JSON.stringify({ schema: 2, id: '22222222-aaaa-bbbb-cccc-000000000002', title: 'B', meta: {}, journal: ['../prompt/.historylog/x.md'] }, null, 2),
  '```',
  '',
  '正文',
  ''
]);
const LIB = JSON.stringify({
  template: [
    { promptTemplateID: 't1', promptTemplateTitle: 'T', promptTemplateContent: { file: './prompt/template/T.md' }, promptTemplateEnabled: true },
    { promptTemplateID: 't2', promptTemplateTitle: 'U', promptTemplateContent: { file: 'prompt/template/U.md' }, promptTemplateEnabled: true }
  ]
}, null, 2);

function makeWork() {
  const work = tmpDir('work');
  const w = (rel, c) => { const p = path.join(work, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); return p; };
  w('todo/A.md', LEGACY_MD);
  w('todo/B.md', V2_MD);
  w('todo/.bak/A.20261216-101010-000.bak', 'old');
  w('todo/.DS_Store', 'junk');
  w('prompt/promptTemplateLibrary.json', LIB);
  w('prompt/promptTemplateConfig.json', '{"promptTemplateType":["Development"]}');
  w('prompt/template/T.md', '# T');
  w('prompt/template/U.md', '# U');
  w('prompt/template/orphan.md', '# orphan');
  w('prompt/.historylog/x.md', 'log x');
  w('prompt/.historylog/y.json', '{"a":1}');
  return work;
}

// ---------- zip ----------

test('crc32：与 Node zlib.crc32 一致；空 buffer 为 0', () => {
  const b = Buffer.from('hello 世界', 'utf8');
  assert.strictEqual(D.crc32(b), zlib.crc32(b) >>> 0);
  assert.strictEqual(D.crc32(Buffer.alloc(0)), 0);
});

test('buildZip/readZip：中文文件名、空文件、二进制往返一致，带 UTF-8 标志', () => {
  const entries = [
    { path: 'data/todo/中文 文件.md', data: Buffer.from('# 中文', 'utf8'), mtime: new Date(2026, 11, 16, 10, 11, 12) },
    { path: 'data/todo/empty.md', data: Buffer.alloc(0), mtime: new Date() },
    { path: 'data/bin/x.json', data: Buffer.from([0, 1, 2, 250, 255]), mtime: new Date() }
  ];
  const zip = D.buildZip(entries);
  assert.ok((zip.readUInt16LE(6) & 0x0800) !== 0, 'UTF-8 flag');
  const r = D.readZip(zip);
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.entries.size, 3);
  for (const e of entries) {
    assert.ok(r.entries.get(e.path).data.equals(e.data), e.path);
  }
  assert.strictEqual(r.entries.get(entries[0].path).mtime.getFullYear(), 2026);
  assert.strictEqual(r.entries.get(entries[0].path).mtime.getMinutes(), 11);
});

test('readZip：非 zip 数据返回错误而不是抛异常', () => {
  const r = D.readZip(Buffer.from('not a zip at all'));
  assert.ok(r.errors.length > 0);
  assert.strictEqual(r.entries.size, 0);
});

test('readZip：数据字节被篡改时 CRC 校验失败', () => {
  const zip = makePkg([{ rel: 'todo/A.md', data: 'abcdef' }]);
  const name = Buffer.from('data/todo/A.md');
  const i = zip.indexOf(name);
  assert.ok(i > 0);
  zip[i + name.length + 1] ^= 0xFF;
  const r = D.readZip(zip);
  assert.ok(r.errors.some(e => e.indexOf('CRC') >= 0), r.errors.join(';'));
});

// ---------- 文件名与链接 ----------

test('sanitizeEntryName：非法字符、首尾点空格、CON、超长、NFC', () => {
  assert.strictEqual(D.sanitizeEntryName('todo/a:b?.md'), 'todo/a-b-.md');
  assert.strictEqual(D.sanitizeEntryName('todo/../x.md'), 'todo/x.md');
  assert.strictEqual(D.sanitizeEntryName('todo/CON.md'), 'todo/CON_.md');
  assert.strictEqual(D.sanitizeEntryName('prompt/.historylog/x.md'), 'prompt/.historylog/x.md', '保留隐藏目录');
  assert.strictEqual(D.sanitizeEntryName('todo/.bak/A.20261216-101010-000.bak'), 'todo/.bak/A.20261216-101010-000.bak');
  assert.ok(D.sanitizeEntryName('todo/' + 'x'.repeat(300) + '.md').length <= 125);
  const nfd = 'e\u0301.md';
  assert.strictEqual(D.sanitizeEntryName('todo/' + nfd), 'todo/\u00e9.md');
});

test('rewriteRef：相对化、正斜杠、绝对路径、%20、NFC；幂等；URL 不变', () => {
  const cases = [
    ['../prompt/.historylog/x.md', 'prompt/.historylog/x.md'],
    ['./prompt/template/T.md', 'prompt/template/T.md'],
    ['prompt\\template\\T.md', 'prompt/template/T.md'],
    ['/Users/ed/Documents/Vault/EdPau3/prompt/.historylog/a.md', 'prompt/.historylog/a.md'],
    ['C:\\Users\\ed\\prompt\\.historylog\\a.md', 'prompt/.historylog/a.md'],
    ['../prompt/.historylog/a%20b.md', 'prompt/.historylog/a b.md'],
    ['a/../../prompt/template/T.md', 'prompt/template/T.md']
  ];
  for (const [from, want] of cases) {
    const got = D.rewriteRef(from);
    assert.strictEqual(got, want, from);
    assert.strictEqual(D.rewriteRef(got), got, 'idempotent: ' + from);
  }
  assert.strictEqual(D.rewriteRef('https://example.com/a'), 'https://example.com/a');
  assert.strictEqual(D.rewriteRef('mailto:a@b.com'), 'mailto:a@b.com');
});

test('rewriteTodoText：只改 journal 与 AITaskJournal 行，正文与 URL 不变；二次调用无变化', () => {
  const a = D.rewriteTodoText(LEGACY_MD);
  assert.strictEqual(a.changed, true);
  assert.ok(a.text.indexOf('AITaskJournal::[[prompt/.historylog/x.md]] | [打开文件](prompt/.historylog/x.md)') >= 0, a.text);
  assert.ok(a.text.indexOf('正文里的 [[../prompt/.historylog/x.md]]') >= 0, '正文不改');
  assert.ok(a.text.indexOf('https://example.com/a') >= 0);
  const again = D.rewriteTodoText(a.text);
  assert.strictEqual(again.changed, false);

  const b = D.rewriteTodoText(V2_MD);
  assert.strictEqual(b.changed, true);
  const obj = JSON.parse(b.text.match(/```vcsop\n([\s\S]*?)\n```/)[1]);
  assert.deepStrictEqual(obj.journal, ['prompt/.historylog/x.md']);
  assert.strictEqual(obj.id, '22222222-aaaa-bbbb-cccc-000000000002');
  assert.strictEqual(D.rewriteTodoText(b.text).changed, false);
});

test('rewriteLibrary：file 字段统一为 prompt/template/ 前缀；非法 JSON 原样返回', () => {
  const r = D.rewriteLibrary(LIB);
  assert.strictEqual(r.changed, true);
  const lib = JSON.parse(r.text);
  assert.strictEqual(lib.template[0].promptTemplateContent.file, 'prompt/template/T.md');
  assert.strictEqual(lib.template[1].promptTemplateContent.file, 'prompt/template/U.md');
  assert.strictEqual(D.rewriteLibrary(r.text).changed, false);
  assert.strictEqual(D.rewriteLibrary('{bad').changed, false);
});

// ---------- 导出 / 校验 / 导入 ----------

test('export：默认不带 .bak 与 .DS_Store；--with-backups 才带；manifest 含 sha256 与计数', () => {
  const work = makeWork();
  const out = path.join(tmpDir('out'), 'a.zip');
  const r = D.exportPackage(work, out, {});
  assert.ok(fs.existsSync(out));
  const names = Array.from(D.readZip(fs.readFileSync(out)).entries.keys()).sort();
  assert.ok(names.indexOf('data/todo/A.md') >= 0);
  assert.ok(names.indexOf('data/todo/.bak/A.20261216-101010-000.bak') === -1);
  assert.ok(names.indexOf('data/todo/.DS_Store') === -1);
  assert.strictEqual(names[names.length - 1], 'manifest.json', 'manifest last');
  assert.strictEqual(r.manifest.version, 2);
  assert.strictEqual(r.manifest.counts.todo, 2);
  assert.strictEqual(r.manifest.counts.templates, 3);
  assert.strictEqual(r.manifest.counts.historylog, 2);
  const m = r.manifest.files.find(f => f.path === 'data/todo/A.md');
  assert.match(m.sha256, /^[0-9a-f]{64}$/);

  const out2 = path.join(tmpDir('out2'), 'b.zip');
  const r2 = D.exportPackage(work, out2, { withBackups: true });
  assert.ok(Array.from(D.readZip(fs.readFileSync(out2)).entries.keys()).some(n => n.indexOf('todo/.bak/') >= 0));
  assert.ok(r2.manifest.counts.todo === 2);
});

test('verify：合法包通过；篡改数据、manifest 缺失、非本包均失败', () => {
  const work = makeWork();
  const out = path.join(tmpDir('verify'), 'a.zip');
  D.exportPackage(work, out, {});
  const v = D.verifyPackage(out);
  assert.strictEqual(v.ok, true, v.problems.join(';'));

  const buf = fs.readFileSync(out);
  const name = Buffer.from('data/todo/A.md');
  const i = buf.indexOf(name);
  buf[i + name.length] ^= 0xFF;
  const bad = D.verifyPackage(buf);
  assert.strictEqual(bad.ok, false);
  assert.ok(bad.problems.some(p => /CRC|sha256/.test(p)), bad.problems.join(';'));

  assert.strictEqual(D.verifyPackage(D.buildZip([{ path: 'x.txt', data: Buffer.from('x') }])).ok, false);
  assert.strictEqual(D.verifyPackage(makePkg([])).ok, true);
});

test('import：空目标全链路——内容一致、库与 journal 链接重写、报告生成、doctor 通过', () => {
  const work = makeWork();
  const out = path.join(tmpDir('imp'), 'a.zip');
  D.exportPackage(work, out, {});
  const target = tmpDir('target');
  const reportPath = path.join(ROOT, 'report-1.json');
  const r = D.importPackage(out, { target, report: reportPath });
  assert.strictEqual(r.verify.ok, true, JSON.stringify(r.verify));
  assert.strictEqual(r.written, 9, 'written=' + r.written);
  assert.ok(fs.existsSync(path.join(target, 'todo', 'A.md')));
  assert.ok(fs.existsSync(path.join(target, 'prompt', '.historylog', 'x.md')), 'historylog 目录名不被净化');
  const a = fs.readFileSync(path.join(target, 'todo', 'A.md'), 'utf8');
  assert.ok(a.indexOf('AITaskJournal::[[prompt/.historylog/x.md]]') >= 0);
  const b = fs.readFileSync(path.join(target, 'todo', 'B.md'), 'utf8');
  assert.deepStrictEqual(JSON.parse(b.match(/```vcsop\n([\s\S]*?)\n```/)[1]).journal, ['prompt/.historylog/x.md']);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(target, 'prompt', 'promptTemplateLibrary.json'), 'utf8')).template[0].promptTemplateContent.file, 'prompt/template/T.md');
  const rep = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  assert.strictEqual(rep.filesTotal, 9);
  assert.strictEqual(rep.written, 9);
  assert.strictEqual(rep.verify.ok, true);
  assert.ok(rep.rollbackCommand === '');
  const d = D.doctor(target);
  assert.strictEqual(d.ok, true, JSON.stringify(d.issues));
  // 没有残留 staging 目录
  assert.ok(!fs.readdirSync(target).some(n => n.indexOf('.migrate-staging-') === 0));
});

test('import：目标非空且无 --merge 拒绝；--merge 生成 .migrate-backup 且保留目标文件；rollback 还原', () => {
  const work = makeWork();
  const out = path.join(tmpDir('imp2'), 'a.zip');
  D.exportPackage(work, out, {});
  const target = tmpDir('target2');
  fs.mkdirSync(path.join(target, 'todo'), { recursive: true });
  fs.writeFileSync(path.join(target, 'todo', 'A.md'), 'target-old');
  fs.writeFileSync(path.join(target, 'todo', 'old.md'), 'keep-me');

  assert.throws(() => D.importPackage(out, { target }), /not empty/);
  assert.throws(() => D.importPackage(out, { target }), e => e.code === 'TARGET_NOT_EMPTY');

  const r = D.importPackage(out, { target, merge: true, report: path.join(ROOT, 'report-2.json') });
  assert.ok(r.verify.ok, JSON.stringify(r.verify));
  assert.strictEqual(fs.readFileSync(path.join(target, 'todo', 'A.md'), 'utf8'), 'target-old', '冲突保留目标');
  assert.strictEqual(fs.readFileSync(path.join(target, 'todo', 'old.md'), 'utf8'), 'keep-me');
  assert.ok(fs.existsSync(path.join(target, 'todo', 'B.md')));
  const backups = fs.readdirSync(target).filter(n => n.indexOf('.migrate-backup-') === 0);
  assert.strictEqual(backups.length, 1);
  assert.ok(r.rollbackCommand.indexOf('.migrate-backup-') > 0);
  assert.ok(r.conflicts.some(c => c.path === 'todo/A.md'));

  const rb = D.rollback(path.join(target, backups[0]), target);
  assert.deepStrictEqual(rb.restored, ['todo']);
  assert.strictEqual(fs.readFileSync(path.join(target, 'todo', 'A.md'), 'utf8'), 'target-old');
  assert.ok(!fs.existsSync(path.join(target, 'todo', 'B.md')));
  assert.strictEqual(fs.readFileSync(path.join(target, 'todo', 'old.md'), 'utf8'), 'keep-me');
  assert.ok(!fs.existsSync(path.join(target, 'prompt')));
});

test('import：dry-run 不写任何文件；大小写冲突自动改名 -1', () => {
  const out = path.join(tmpDir('case'), 'c.zip');
  fs.writeFileSync(out, makePkg([{ rel: 'todo/Foo.md', data: 'a' }, { rel: 'todo/foo.md', data: 'b' }]));
  const target = tmpDir('target3');
  const dry = D.importPackage(out, { target, dryRun: true });
  assert.strictEqual(dry.dryRun, true);
  assert.strictEqual(fs.readdirSync(target).length, 0);
  assert.strictEqual(dry.renames.length, 1);

  const r = D.importPackage(out, { target, report: path.join(ROOT, 'report-3.json') });
  assert.strictEqual(r.verify.ok, true, JSON.stringify(r.verify));
  const names = fs.readdirSync(path.join(target, 'todo')).sort();
  assert.deepStrictEqual(names, ['Foo.md', 'foo-1.md']);
  assert.strictEqual(fs.readFileSync(path.join(target, 'todo', 'Foo.md'), 'utf8'), 'a');
  assert.strictEqual(fs.readFileSync(path.join(target, 'todo', 'foo-1.md'), 'utf8'), 'b');
});

test('import：非法文件名净化；NFC 规范化；--no-links 不重写', () => {
  const out = path.join(tmpDir('name'), 'n.zip');
  fs.writeFileSync(out, makePkg([
    { rel: 'todo/a:b?.md', data: '# x' },
    { rel: 'todo/' + 'e\u0301.md', data: '# y' }
  ]));
  const target = tmpDir('target4');
  D.importPackage(out, { target, noLinks: true, report: path.join(ROOT, 'report-4.json') });
  const names = fs.readdirSync(path.join(target, 'todo'));
  assert.ok(names.indexOf('a-b-.md') >= 0, names.join(','));
  assert.ok(names.some(n => n === '\u00e9.md'), names.join(','));
});

// ---------- doctor ----------

test('doctor：发现悬空引用、孤儿模板、缺 uuid、重复 uuid、重复文件名；正常目录通过', () => {
  const work = makeWork();
  const ok = D.doctor(work);
  assert.strictEqual(ok.ok, true, JSON.stringify(ok.issues));
  assert.ok(ok.issues.some(i => i.code === 'orphan-template' && i.level === 'warn'));
  assert.ok(ok.issues.some(i => i.code === 'backups' && i.level === 'info'));

  const bad = tmpDir('bad');
  const w = (rel, c) => { const p = path.join(bad, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); };
  w('todo/noUuid.md', '# x\n正文\n');
  w('todo/dup1.md', '```\nUUID::same-id\n```\n');
  w('todo/dup2.md', '```\nUUID::same-id\n```\n');
  w('todo/link.md', '```\nUUID::link-id\nAITaskJournal::[[../prompt/.historylog/missing.md]]\n```\n');
  w('todo/badjson.md', '# B\n\n```vcsop\n{bad json\n```\n');
  w('prompt/promptTemplateLibrary.json', '{"template":[{"promptTemplateID":"t1","promptTemplateContent":{"file":"./prompt/template/nope.md"}}]}');
  w('prompt/template/orphan.md', '# o');
  const r = D.doctor(bad);
  assert.strictEqual(r.ok, false);
  const codes = r.issues.map(i => i.code);
  for (const c of ['missing-uuid', 'duplicate-uuid', 'dangling-link', 'invalid-json', 'dangling-template-ref', 'orphan-template']) {
    assert.ok(codes.indexOf(c) >= 0, c + ' in ' + codes.join(','));
  }
});

// ---------- CLI ----------

test('CLI：export → verify → doctor → import → rollback 全流程退出码正确', () => {
  const work = makeWork();
  const out = path.join(tmpDir('cli'), 'a.zip');
  assert.strictEqual(D.main(['export', '--work-dir', work, '--out', out]), 0);
  assert.strictEqual(D.main(['verify', out]), 0);
  assert.strictEqual(D.main(['doctor', '--work-dir', work]), 0);
  const target = tmpDir('cli-target');
  assert.strictEqual(D.main(['import', out, '--target', target, '--report', path.join(ROOT, 'report-cli.json')]), 0);
  // 负例必须失败，但预期诊断被捕获断言，不能把“错误：ENOENT”误认为测试失败。
  const runNegative = (argv, expectedExit) => {
    const stdout = [], stderr = [];
    const originalLog = console.log, originalError = console.error;
    console.log = (...args) => stdout.push(args.join(' '));
    console.error = (...args) => stderr.push(args.join(' '));
    try {
      assert.strictEqual(D.main(argv), expectedExit);
    } finally {
      console.log = originalLog;
      console.error = originalError;
    }
    return { stdout: stdout.join('\n'), stderr: stderr.join('\n') };
  };
  const missing = runNegative(['verify', path.join(target, 'x-not-exist.zip')], 1);
  assert.match(missing.stderr, /ENOENT/);
  assert.equal(missing.stdout, '');
  const unknown = runNegative(['unknown-cmd'], 2);
  assert.match(unknown.stdout, /VCSOP 数据迁移工具 v1/);
  assert.equal(unknown.stderr, '');
});
