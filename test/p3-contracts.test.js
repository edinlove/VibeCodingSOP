// P3：质量与范围契约（P3-1 范围声明、P3-2 工期口径/asOf/时区、P3-3 结构化诊断、
// P3-4 待补沿用 {{todo}}、P3-5 知识清单统计范围、P3-6 内置片段对照、P3-7 schema 兼容增量）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
// 2026-12-23：HTTP 测试使用独立临时 config.json，避免与 server.test.js 并行时互写
process.env.MD2MIND_CONFIG_FILE = process.env.MD2MIND_CONFIG_FILE || path.join(__dirname, '..', 'tmp', 'p3-contracts-config-' + process.pid + '.json');

const D = require('../js/deck-framework.js');
const ROOT = path.join(__dirname, '..');
const TMP = path.join(ROOT, 'tmp', 'p3-contracts-test');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
test.after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {} });

const AT = Date.parse('2026-12-23T05:30:00Z');
function tree() {
  return { id: 'r-0', title: '总研究', meta: { estDays: '2', created: '2026-12-20T00:00:00Z' }, body: '根', children: [
    { id: 'a-1', title: '第一章', meta: { module: 'M', estDays: '0', created: '2026-12-23T00:00:00Z' }, body: '甲', children: [
      { id: 'a-2', title: '未知工期', meta: { module: 'M' }, body: '乙' },
      { id: 'a-3', title: '超期项', meta: { module: 'M', estDays: '1', created: '2026-12-10T00:00:00Z' }, body: '丙' }] },
    { id: 'b-1', title: '取消', meta: { status: 'C' }, body: '私密' }] };
}
const PRIMARY = { ref: { id: 'p-15', title: '主指令', file: './library/llm-instructions/m.md' }, content: '按框架生成。' };
function build(extra) {
  return D.buildContentFramework(Object.assign({ tree: tree(), selectedIds: ['r-0'], primary: PRIMARY, fileName: '研究', at: AT, random: 'p3', timeZone: 'Asia/Shanghai' }, extra || {}));
}

test('P3-2 工期口径：0 天 = 当天明确完成；未填/非法 = 未知，不按 0 天处理', () => {
  assert.deepEqual(D.estimateFor({ estDays: '0' }), { state: 'zero', days: 0, text: '当天（0 天）' });
  assert.deepEqual(D.estimateFor({ estDays: '3' }), { state: 'days', days: 3, text: '3 天' });
  for (const estDays of [undefined, '', ' ', 'abc', '-1']) assert.equal(D.estimateFor({ estDays }).state, 'unknown', String(estDays));
  // 0 天且 created 当天 → 未超期；缺 estDays → 无法判定
  assert.deepEqual(D.overdueFor({ created: '2026-12-23T00:00:00Z', estDays: '0' }, AT), { known: true, overdueDays: 0 });
  assert.equal(D.overdueFor({ created: '2026-12-01T00:00:00Z' }, AT).known, false, '缺工期不再默认 0 天');
  assert.equal(D.overdueFor({ created: '2026-12-23T00:00:00Z' }, AT).known, false);
  const snap = D.collectTreeSnapshot(tree(), ['r-0']);
  const nodes = Object.fromEntries(snap.nodes.map(n => [n.id, n]));
  assert.equal(nodes['a-1'].meta.estDays, '0');
  assert.equal(nodes['a-2'].meta.estDays, '');
  const out = build();
  assert.deepEqual(out.json.estDaysPolicy, { zero: '当天明确完成（0 天）', missing: '未知（不按 0 天处理）', overdueFrom: 'created + estDays' });
  assert.match(out.md, /工期口径：0 天 = 当天明确完成；未填 = 未知；超期只按 created \+ estDays 计算/);
  const nodeBlock = out.md.slice(out.md.indexOf('## 第一章'), out.md.indexOf('## 取消'));
  assert.match(nodeBlock, /> 工期=当天（0 天）；超期=无/);
  assert.match(nodeBlock, /> 工期=未知；超期=未知/);
  assert.match(nodeBlock, /> 工期=1 天；超期=\d+ 天/);
  const m = D.buildModuleData(snap, AT)[0];
  assert.deepEqual(m.nodes.map(n => n.estDaysText), ['当天（0 天）', '未知', '1 天']);
  assert.deepEqual(m.nodes.map(n => n.estState), ['zero', 'unknown', 'days']);
});

test('P3-2 asOf/时区：本地时间 + UTC 偏移 + 时区名；重渲染幂等；旧归档回退 createdAt', () => {
  const a = D.asOfInfo(AT, 'Asia/Shanghai');
  assert.equal(a.iso, '2026-12-23T05:30:00.000Z');
  assert.equal(a.timeZone, 'Asia/Shanghai');
  assert.equal(a.utcOffsetMinutes, -new Date(AT).getTimezoneOffset());
  assert.match(a.utcOffset, /^[+-]\d{2}:\d{2}$/);
  assert.match(a.local, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.match(D.asOfText(a), /（UTC[+-]\d{2}:\d{2}，Asia\/Shanghai）$/);
  const out = build();
  assert.deepEqual(out.json.asOf, a);
  assert.ok(out.md.includes('生成时间：' + D.asOfText(a)));
  assert.equal(D.renderContentFrameworkMd(JSON.parse(JSON.stringify(out.json))), out.md);
  const legacy = JSON.parse(JSON.stringify(out.json));
  delete legacy.asOf;
  const md = D.renderContentFrameworkMd(legacy);
  assert.ok(md.includes('生成时间：' + D.asOfText({ iso: legacy.bundle.createdAt })), '旧归档无 asOf 时用 createdAt');
});

test('P3-1 范围声明：选中根 = 全树；选中分支 = 选中分支（含祖先上下文与 C 取消）', () => {
  const all = build();
  assert.equal(all.json.scope.mode, 'tree');
  assert.equal(all.json.taskPositioning.scope.mode, 'tree');
  assert.equal(all.json.taskPositioning.scope.text, '全树（5 个节点，C（取消）1 个）');
  assert.match(all.md, /声明范围：全树（5 个节点，C（取消）1 个）。/);
  const part = build({ selectedIds: ['a-2'] });
  assert.equal(part.json.scope.mode, 'selection');
  assert.equal(part.json.taskPositioning.scope.text, '选中分支（选中 1 个节点，输出 1 个节点，祖先上下文 2 个，C（取消）0 个；整棵子树不进入正文）');
  assert.equal(D.scopeLabel({ mode: 'tree', total: 3 }), '全树（3 个节点）');
});

test('P3-3 结构化诊断：blocking/warning/info 分级；md 只保留汇总，JSON 保留完整', () => {
  const out = build({ libraryRules: [], workspace: { files: [] } });
  const d = out.json.diagnostics;
  assert.ok(d.length > 0);
  d.forEach(x => { assert.ok(['blocking', 'warning', 'info'].includes(x.severity), x.code); assert.equal(typeof x.message, 'string'); assert.equal('nodeId' in x, true); });
  assert.equal(d.find(x => x.code === 'CANCELLED').severity, 'info');
  assert.equal(d.find(x => x.code === 'FRAGMENT_BUILTIN').severity, 'info');
  assert.equal(d.find(x => x.code === 'NO_KNOWLEDGE_HINT').severity, 'warning');
  const emptyBody = D.collectTreeSnapshot({ id: 'z', title: 'z', meta: {}, body: '', children: [] }, ['z']);
  assert.equal(emptyBody.diagnostics.find(x => x.code === 'NO_BODY').severity, 'warning');
  const broken = D.collectTreeSnapshot(tree(), []);
  assert.equal(D.hasBlocking(broken.diagnostics), true);
  assert.equal(broken.diagnostics.find(x => x.code === 'NO_SELECTION').severity, 'blocking');
  const md = D.renderContentFrameworkMd(out.json);
  assert.match(md, /- 提示 \d+ 项：/);
  assert.match(md, /- 信息 \d+ 项：CANCELLED/);
  assert.match(md, /完整诊断（code\/severity\/message\/节点定位）见同名 JSON 的 diagnostics 字段。/);
  const diagSection = md.slice(md.indexOf('## 诊断与待补'));
  assert.doesNotMatch(diagSection, /^- \[[A-Z_]+\] /m, 'md 不逐条列出全部诊断');
  assert.equal(diagSection.match(/^- (提示|信息|阻断) \d+ 项/gm).length, 2, '只输出分级汇总行');
  assert.equal(D.renderContentFrameworkMd(JSON.parse(JSON.stringify(out.json))), out.md);
  const v = D.validateContentFramework(JSON.parse(JSON.stringify(out.json)));
  v.forEach(x => assert.equal(x.severity, 'blocking'));
});

test('P3-5 知识清单统计范围：treeStats 写入 JSON 与 md；README 记录导出排除', () => {
  const out = build({ workspace: { files: [{ path: 'docs/a.txt', size: 3 }], treeStats: { treeFiles: 2, treeDirs: 1, excludedCount: 3, excludedRules: ['.git', 'node_modules'], limited: true } } });
  assert.deepEqual(out.json.knowledgeBase.treeStats, { mode: 'file-list', treeFiles: 2, treeDirs: 1, excludedCount: 3, excludedRules: ['.git', 'node_modules'], limited: true });
  assert.match(out.md, /> 统计范围：本包列出 1 个勾选文件；工作目录树 2 个文件 \/ 1 个文件夹；文件树排除 3 项（规则：\.git、node_modules）；已达 2000 项\/深度上限，未全部列出。/);
  const readme = D.renderDeliveryReadme(out.json, { files: out.json.knowledgeBase.files, excluded: { count: 2, rules: ['.git', 'exports/（交付目录自身）'], sample: ['node_modules/x.js', 'docs/.env'] } });
  assert.match(readme, /## 导出时排除\n\n共排除 2 项；规则：\.git、exports\/（交付目录自身）。\n- node_modules\/x\.js\n- docs\/\.env/);
  assert.match(readme, /- 生成时间：/);
});

test('P3-6 内置片段对照：same/modified/builtin/自建；修改仅提示，不覆盖', () => {
  const base = D.DEFAULT_FRAGMENTS[0];
  assert.equal(D.fragmentBuiltinState({ id: base.id, content: base.content }), 'same');
  assert.equal(D.fragmentBuiltinState({ id: base.id, content: base.content + '\n' }), 'same', '末尾空白不算修改');
  assert.equal(D.fragmentBuiltinState({ id: base.id, content: base.content + '\n- 本地补充' }), 'modified');
  assert.equal(D.fragmentBuiltinState({ id: base.id, content: 'x', builtin: true }), 'builtin');
  assert.equal(D.fragmentBuiltinState({ id: 'mine', content: 'x' }), '');
  assert.equal(D.fragmentBuiltinById('snip-2').kind, 'moduleChapter');
  const snap = D.collectTreeSnapshot(tree(), ['r-0']);
  const r = D.buildModulePages(snap, { defaultMode: 'appendix', appendixFragment: { id: base.id, title: '我的附录', file: base.file, kind: 'moduleAppendix', content: base.content + '\n- 本地补充' } }, AT);
  assert.equal(r.pages[0].template.builtinState, 'modified');
  const mod = r.diagnostics.find(x => x.code === 'FRAGMENT_MODIFIED');
  assert.ok(mod && !mod.blocking && mod.severity === 'warning');
  assert.match(r.pages[0].md, /- 本地补充/, '生成使用当前（修改后）内容');
  assert.equal(D.buildModulePages(snap, { defaultMode: 'appendix', appendixFragment: { id: base.id, content: base.content } }, AT).pages[0].template.builtinState, 'same');
  assert.equal(D.buildModulePages(snap, { defaultMode: 'appendix' }, AT).pages[0].template.builtinState, 'builtin');
  const html = fs.readFileSync(path.join(ROOT, 'prompt-library.html'), 'utf8');
  for (const id of ['mBuiltinCompare', 'mBuiltinState', 'mBuiltinView', 'mBuiltinRestore', 'mBuiltinPreview']) assert.match(html, new RegExp('id="' + id + '"'), id);
  assert.match(html, /prompt-library\.css\?v=\d{10}/);
  const modal = fs.readFileSync(path.join(ROOT, 'src/pages/prompt-library/modal.js'), 'utf8');
  assert.match(modal, /saveTemplate\(base, b\.content \+ '\\n', 'fragment'\)/);
  assert.match(modal, /不会被静默覆盖/);
  const out = build();
  assert.ok(out.json.summaries.modules.every(m => m.template.builtinState === 'builtin'));
  const out2 = build({ moduleSettings: { defaultMode: 'appendix', appendixFragment: { id: base.id, content: base.content } } });
  assert.equal(out2.json.summaries.modules[0].template.builtinState, 'same');
});

test('P3-7 schema 兼容增量：仍为 content-framework/1，新增字段不触发 PHASE_B_LEAK', () => {
  const out = build();
  assert.equal(out.json.schema, 'vcsop-content-framework/1');
  assert.equal(out.json.version, 1);
  for (const k of ['asOf', 'estDaysPolicy']) assert.ok(k in out.json, k);
  assert.deepEqual(D.validateContentFramework(out.json), []);
  const src = fs.readFileSync(path.join(ROOT, 'src/pages/prompt-optimization/deckOutput.js'), 'utf8');
  assert.match(src, /getWorkspaceTreeStats\(\)/);
  assert.match(src, /D\.asOfText\(asOf\)/);
  assert.match(src, /severity/);
});

test('2026-12-24 阶段 A 边界：B/C 专属字段（场景/页级结构/视觉/输出目标）任何层级都触发 PHASE_B_LEAK', () => {
  const out = build();
  // 真实输出不含任何 B/C 字段
  assert.deepEqual(D.PHASE_BC_FIELDS.filter(k => k in out.json), []);
  out.json.structure.nodes.forEach(n => assert.deepEqual(D.PHASE_BC_FIELDS.filter(k => k in n), []));
  for (const k of ['audience', 'brief', 'narrative', 'readingMode', 'slideBudget', 'theme', 'colorRoles', 'outputFormat', 'aspectRatio', 'specLock']) {
    const j = JSON.parse(JSON.stringify(out.json)); j[k] = 'x';
    const d = D.validateContentFramework(j).filter(x => x.code === 'PHASE_B_LEAK');
    assert.equal(d.length, 1, k);
    assert.match(d[0].message, new RegExp(k));
  }
  for (const k of ['slideRole', 'layout', 'speakerNotes', 'visualIntent', 'keyMessage']) {
    const j = JSON.parse(JSON.stringify(out.json)); j.structure.nodes[0][k] = 'x';
    const d = D.validateContentFramework(j).filter(x => x.code === 'PHASE_B_LEAK');
    assert.equal(d.length, 1, k);
    assert.match(d[0].message, /structure\./);
  }
  const j = JSON.parse(JSON.stringify(out.json)); j.summaries.modules.forEach(m => { m.locked = true; });
  const d = D.validateContentFramework(j).filter(x => x.code === 'PHASE_B_LEAK');
  assert.equal(d.length, j.summaries.modules.length);
});

test('HTTP：files/tree 返回排除统计；交付包记录导出排除并写入 README', async () => {
  const S = require(path.join(ROOT, 'hosts/server.js'));
  const WORK = path.join(TMP, 'work');
  fs.mkdirSync(WORK, { recursive: true });
  fs.cpSync(path.join(ROOT, 'seeds/library'), path.join(WORK, 'library'), { recursive: true });
  const cfgPath = path.join(WORK, 'library', 'promptTemplateConfig.json');
  const cfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : {};
  cfg.excluded_patterns = ['.git', 'node_modules'];
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  fs.mkdirSync(path.join(WORK, 'docs', 'sub'), { recursive: true });
  fs.mkdirSync(path.join(WORK, '.git'), { recursive: true });
  fs.mkdirSync(path.join(WORK, 'node_modules'), { recursive: true });
  fs.writeFileSync(path.join(WORK, 'docs', 'a.txt'), 'hello');
  fs.writeFileSync(path.join(WORK, 'docs', 'sub', 'b.md'), '# b');
  fs.writeFileSync(path.join(WORK, '.git', 'HEAD'), 'ref');
  fs.writeFileSync(path.join(WORK, 'node_modules', 'x.js'), 'x');
  const srv = S.startServer(0, WORK, { seed: false });
  function req(method, p, body) {
    return new Promise((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port: srv.address().port, path: p, method, headers: { 'Content-Type': 'application/json' } }, res => {
        let d = ''; res.on('data', c => d += c); res.on('end', () => resolve({ status: res.statusCode, text: d }));
      });
      r.on('error', reject); if (body) r.write(JSON.stringify(body)); r.end();
    });
  }
  try {
    await new Promise(r => srv.once('listening', r));
    const t = await req('GET', '/api/files/tree');
    assert.equal(t.status, 200);
    const body = JSON.parse(t.text);
    assert.ok(Array.isArray(body.tree));
    const names = body.tree.map(x => x.name);
    assert.ok(!names.includes('.git') && !names.includes('node_modules'));
    assert.equal(body.stats.excludedCount, 2);
    assert.deepEqual(body.stats.excludedSample.sort(), ['.git', 'node_modules']);
    assert.deepEqual(body.stats.excludedRules, ['.git', 'node_modules']);
    assert.ok(body.stats.files >= 2 && body.stats.dirs >= 3);
    assert.equal(body.stats.limited, false);
    const out = build({ workspace: { files: [{ path: 'docs/a.txt' }, { path: 'docs/sub/b.md' }, { path: '.git/HEAD' }, { path: 'node_modules/x.js' }], treeStats: body.stats } });
    assert.equal(D.hasBlocking(out.diagnostics), false, JSON.stringify(out.diagnostics));
    const save = await req('POST', '/api/prompt/historylog/pair', { mdFileName: out.bundle.mdFile, mdContent: out.md, jsonFileName: out.bundle.jsonFile, jsonContent: JSON.stringify(out.json, null, 2) + '\n', bundleId: out.bundle.id });
    assert.equal(save.status, 200);
    const ex = await req('POST', '/api/prompt/export', { bundleId: out.bundle.id, knowledge: out.json.knowledgeBase.files.map(f => ({ path: f.path })), jsonFile: out.bundle.jsonFile });
    assert.equal(ex.status, 200, ex.text);
    const er = JSON.parse(ex.text);
    assert.equal(er.knowledge.count, 2);
    assert.equal(er.knowledge.excluded.count, 2);
    assert.deepEqual(er.knowledge.excluded.sample.sort(), ['.git/HEAD', 'node_modules/x.js']);
    assert.equal(er.mdText, out.md);
    const readme = fs.readFileSync(er.readmePath, 'utf8');
    assert.match(readme, /## 导出时排除/);
    assert.match(readme, /共排除 2 项/);
    assert.match(readme, /- \.git\/HEAD/);
    assert.ok(readme.indexOf('## 知识文件清单') < readme.indexOf('## 导出时排除'), 'README 先列知识清单再列排除');
    assert.equal(fs.readdirSync(path.join(WORK, 'exports', out.bundle.id, 'knowledge', 'docs')).sort().join(','), 'a.txt,sub');
  } finally {
    await new Promise(r => srv.close(r));
  }
});
