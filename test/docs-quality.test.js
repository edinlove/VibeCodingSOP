'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { checkDocs, extractLinks, sha256, CURRENT_FILES, REQUIRED_SECTIONS } = require('../scripts/check-docs.js');
const { updateBaseline, BEGIN, END } = require('../scripts/update-docs-baseline.js');
const ROOT = path.resolve(__dirname, '..');
function fixture(t, extra = {}) {
  const dir = fs.mkdtempSync(path.join(ROOT, 'tmp/docs-quality-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = Object.assign({
    'README.md': '# 测试\n\n## 快速开始\n\n正文\n',
    'package.json': JSON.stringify({ version: '9.8.7', contributes: { configuration: { title: 'VibeCodingSOP 9.8.7', properties: { 'md2mind.installedVersion': { default: '9.8.7', enum: ['9.8.7'] } } } } }),
    'hosts/obsidian/manifest.json': JSON.stringify({ version: '9.8.7' }),
    'package-lock.json': JSON.stringify({ version: '1.0.0', packages: { '': { version: '1.0.0' } } })
  }, extra);
  for (const [rel, content] of Object.entries(files)) { const abs = path.join(dir, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, content); }
  return dir;
}
function run(dir, extra = {}) { return checkDocs({ root: dir, currentFiles: ['README.md'], requiredSections: {}, versionCheck: false, historyCheck: false, statusCheck: false, archiveIndexCheck: false, ...extra }); }
test('当前真实文档：当前入口链接与必需章节可解析，历史原文逐字保留', () => {
  const r = checkDocs({ root: ROOT });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.checkedFiles, CURRENT_FILES.length);
  assert.ok(r.history.files >= 7);
  assert.equal(r.missingLinks.length, 0);
});
test('缺本地链接阻断，代码围栏、inline-code、外链和锚点不误判', t => {
  const dir = fixture(t, { 'README.md': '## 快速开始\n\n[缺](missing.md)\n\n`[示例](not-link.md)`\n\n```\n[示例](code.md)\n```\n\n[外链](https://example.org/x) [锚点](#快速开始) [中文](docs/中文.md)\n' });
  fs.mkdirSync(path.join(dir, 'docs')); fs.writeFileSync(path.join(dir, 'docs/中文.md'), '# 中文\n');
  const r = run(dir); assert.equal(r.ok, false); assert.deepEqual(r.missingLinks.map(x => x.target), ['missing.md']);
  assert.equal(extractLinks('`[a](b)` [c](d)').length, 1);
});
test('疑似密钥阻断且报告不包含原值', t => {
  const key = 'sk-' + 'fixture123456789012345678901';
  const r = run(fixture(t, { 'README.md': '## 快速开始\n\n' + key + '\n' }));
  assert.equal(r.ok, false); assert.ok(r.errors.some(e => e.code === 'secret-pattern')); assert.ok(!JSON.stringify(r).includes(key));
});
test('缺必需章节阻断；版本源不一致阻断；锁差异仅警告', t => {
  const dir = fixture(t, { 'README.md': '# 无章节\n', 'hosts/obsidian/manifest.json': '{"version":"0.0.1"}' });
  const required = REQUIRED_SECTIONS['README.md'];
  const r = run(dir, { requiredSections: { 'README.md': required }, versionCheck: true, sourcePaths: [] }); assert.equal(r.ok, false);
  assert.ok(r.errors.some(e => e.code === 'missing-section')); assert.ok(r.errors.some(e => e.code === 'manifest-version'));
  assert.ok(r.warnings.some(w => w.code === 'lock-version-metadata'));
  assert.deepEqual(required, ['快速开始', '常用命令', '维护文档', '开发约束']);
});
test('VSIX 版本快照接受匹配版本的构建标识并拒绝版本偏差', t => {
  const snapshot = { sourceVersion: '9.8.7', vsix: { version: '9.8.7', settingsTitle: 'VibeCodingSOP 9.8.7 [B20261229T122429169Z]', installedVersion: { default: '9.8.7' } } };
  const dir = fixture(t, { 'tmp/docs-baseline.json': JSON.stringify(snapshot) });
  let r = run(dir, { versionCheck: true, sourcePaths: [] });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  snapshot.vsix.settingsTitle = 'VibeCodingSOP 9.8.6 [B20261229T122429169Z]';
  fs.writeFileSync(path.join(dir, 'tmp/docs-baseline.json'), JSON.stringify(snapshot));
  r = run(dir, { versionCheck: true, sourcePaths: [] });
  assert.ok(r.errors.some(e => e.code === 'vsix-version'));
});
test('历史副本被改动时阻断；源文件迁移前哈希独立记录', t => {
  const original = '# 历史\r\n原文\r\n'; const changed = '# 历史\n原文\n'; const b = Buffer.from(original, 'utf8');
  const dir = fixture(t, { 'docs/history/manifest.json': JSON.stringify({ entries: [{ original: 'README.md', preserved: 'README-original.md', originalSha256: sha256(b), originalBytes: b.length }] }), 'docs/history/README-original.md': changed });
  const r = run(dir, { historyCheck: true }); assert.equal(r.ok, false); assert.ok(r.errors.some(e => e.code === 'history-hash'));
  fs.writeFileSync(path.join(dir, 'docs/history/README-original.md'), b);
  const restored = run(dir, { historyCheck: true }); assert.equal(restored.ok, true, JSON.stringify(restored.errors));
});
test('基线只替换生成区块，手写上下文完整保留', t => {
  const dir = fixture(t, { 'docs/MAINTENANCE.md': '# 手写标题\n\n## 快速开始\n\n手写上下文\n' + BEGIN + '\n旧值\n' + END + '\n\n## 下一步\n\n手写尾部\n' });
  const evidence = { gitHead: 'abcdef123456', sourceVersion: '9.8.7', environment: { node: 'test', npm: 'test' }, tests: { executed: false, pass: 0, fail: 0, total: 0, files: 0 }, package: { sourceVersion: '9.8.7', manifestVersion: '9.8.7', vsixModules: ['server.js=源码一致'] } };
  const next = updateBaseline(dir, evidence, { ok: true, errors: [], warnings: [], history: { files: 7 } });
  assert.ok(next.startsWith('# 手写标题\n\n## 快速开始\n\n手写上下文\n'));
  assert.ok(next.endsWith('\n\n## 下一步\n\n手写尾部\n')); assert.ok(next.includes('本轮未执行，不沿用旧结果')); assert.ok(!next.includes('\n旧值\n'));
  assert.throws(() => updateBaseline(dir, evidence, { ok: false }), /拒绝写成功基线/);
});
