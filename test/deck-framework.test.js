// B1：纯 Node，无浏览器/网络；UUID 前缀故意与 children 顺序相反。
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/deck-framework.js');

const ROOT = '00000000-0000-4000-8000-000000000001';
const A = 'ffffffff-ffff-4fff-8fff-000000000002';
const B = '11111111-1111-4111-8111-000000000003';
const C = '22222222-2222-4222-8222-000000000004';
const E = '33333333-3333-4333-8333-000000000005';
const F = '44444444-4444-4444-8444-000000000006';
const NOW = Date.parse('2026-12-19T00:00:00Z');
function node(id, title, meta, body, children) {
  return { id, title, body, request: body, ...meta, children: children || [] };
}
function fixture() {
  return node(ROOT, '总研究', { type: 'R', status: 'N', priority: '1️⃣', created: '2026-12-10T00:00:00Z', estDays: '1', module: '', mainline: '🟢' }, '根事实', [
    node(A, '第一章', { type: 'R', status: 'O', priority: '1️⃣', created: '2026-12-10T00:00:00Z', estDays: '1', module: 'M', mainline: '🟢' }, '事实A', [
      node(C, '第一节', { type: 'F', status: 'D', priority: '2️⃣', created: '2026-12-18T00:00:00Z', estDays: '1', module: 'M', mainline: '🟢' }, '事实C'),
      node(F, '提示页', { type: 'P', status: 'N', priority: '2️⃣', created: '', estDays: '5', module: 'N', mainline: '🟢' }, '提示不是事实')
    ]),
    node(B, '取消章', { type: 'R', status: 'C', priority: '2️⃣', created: '2026-12-18T00:00:00Z', estDays: '1', module: 'M' }, '取消私密正文', [
      node(E, '更新要点', { type: 'F', status: 'U', priority: '5️⃣', created: '2026-12-18T00:00:00Z', estDays: '1', module: 'M', mainline: '🟢' }, '事实E')
    ])
  ]);
}
const primary = { ref: { id: 'p-15', title: '完整底稿指令', file: './prompt/template/main.md' }, content: '主指令完整正文' };
function frameworkInput(extra) {
  return Object.assign({ tree: fixture(), selectedIds: [ROOT], primary, fileName: '研究', at: NOW, random: 'unit', bundleId: 'deck-unit' }, extra || {});
}
test('角色归一化：缺省/未知一律 general，精确区分指令和规则', () => {
  assert.equal(D.normalizeDeckRole(), 'general');
  assert.equal(D.normalizeDeckRole('bad'), 'general');
  assert.equal(D.normalizeDeckRole('rule'), 'rule');
  assert.equal(D.deckRoleLabel('llmInstruction'), 'LLM 指令模板');
});
test('children 顺序而非 UUID 前缀；根 Level=0/order=0，非根 order 从 1', () => {
  const s = D.collectTreeSnapshot(fixture(), [ROOT]);
  assert.equal(s.error, undefined);
  assert.deepEqual(s.nodes.map(n => n.id), [ROOT, A, C, F, B, E]);
  assert.deepEqual(s.nodes.map(n => [n.level, n.levelOrder]), [[0, 0], [1, 1], [2, 1], [2, 2], [1, 2], [2, 1]]);
  assert.deepEqual(s.nodes[4].path, ['总研究', '取消章']);
  const stale = fixture(); stale.children[0].request = '旧别名，不应覆盖 body';
  assert.equal(D.collectTreeSnapshot(stale, [ROOT]).nodes[1].body, '事实A', '正文真源是 body，request 仅兼容回退');
  assert.equal(s.nodes[4].parentId, ROOT);
  assert.equal(s.nodes[0].parentId, null);
  assert.equal(s.scope.total, 6);
  assert.equal(s.scope.contentTotal, 4);
  assert.equal(s.scope.cancelledExcludedCount, 2);
  assert.equal(s.scope.cancelledCount, 1);
  assert.equal(s.nodes[4].cancelled, true);
  assert.equal(s.nodes[5].cancelled, false, "后代继承取消，但自身并非 C 状态");
  assert.equal(s.nodes[5].excludedFromContent, true);
  assert.equal(s.nodes[5].cancelledBy, B);
  assert.equal(s.nodes[5].body, "");
  assert.deepEqual(s.nodes[5].journal, []);
  assert.equal(s.scope.contextCount, 0);
});
test('单/多选完整子树、祖先仅上下文、重叠选择去重、顺序不随输入反转', () => {
  let s = D.collectTreeSnapshot(fixture(), [B, A]);
  assert.deepEqual(s.nodes.map(n => n.id), [ROOT, A, C, F, B, E]);
  assert.deepEqual(s.scope.rootIds, [A, B]);
  assert.deepEqual(s.scope.selectedIds, [A, B]);
  assert.equal(s.scope.total, 5);
  assert.equal(s.scope.contextCount, 1);
  assert.equal(s.nodes[0].contextOnly, true);
  assert.equal(s.nodes[0].body, '');
  assert.deepEqual(s.nodes[0].journal, []);
  s = D.collectTreeSnapshot(fixture(), [C, A, C]);
  assert.deepEqual(s.scope.rootIds, [A]);
  assert.deepEqual(s.nodes.map(n => n.id), [ROOT, A, C, F]);
  assert.equal(s.scope.total, 3);
  s = D.collectTreeSnapshot(fixture(), [ROOT, A]);
  assert.deepEqual(s.scope.rootIds, [ROOT]);
  assert.equal(s.scope.total, 6);
});
test('G2：未选节点禁止生成；不存在的 id 也阻止', () => {
  const t = fixture();
  for (const ids of [[], ['missing-id']]) {
    const out = D.buildContentFramework(frameworkInput({ tree: t, selectedIds: ids }));
    assert.equal(out.json, null);
    assert.equal(out.md, '');
    assert.ok(out.diagnostics.some(d => d.blocking && (d.code === 'NO_SELECTION' || d.code === 'MISSING_NODE')));
  }
  assert.ok(D.hasBlocking(D.collectTreeSnapshot(t, []).diagnostics));
});
test('重复 UUID / parseError 阻止；空标题诊断，不伪造正文', () => {
  const t = fixture();
  t.children[0].children[0].id = A;
  assert.ok(D.collectTreeSnapshot(t, [ROOT]).diagnostics.some(d => d.code === 'DUPLICATE_ID' && d.blocking));
  const t2 = fixture(); t2.parseError = ['坏 JSON']; t2.children[0].title = '';
  const s = D.collectTreeSnapshot(t2, [ROOT]);
  assert.equal(s.nodes[1].title, '未命名节点');
  assert.ok(s.diagnostics.some(d => d.code === 'PARSE_ERROR' && d.blocking));
  assert.ok(s.diagnostics.some(d => d.code === 'EMPTY_TITLE' && !d.blocking));
});
test('1C：四级深度角色、P 默认备注、C 诊断；Journal 原样读取', () => {
  const deepId = '55555555-5555-4555-8555-000000000007';
  const pageId = '66666666-6666-4666-8666-000000000008';
  const t = node(ROOT, '根', {}, '根事实', [
    node(A, '章', {}, '章事实', [
      node(C, '页', { status: 'C' }, '取消正文', [
        node(deepId, '要点', {}, '更深事实')
      ]),
      node(pageId, '提示页', { type: 'P' }, '提示正文')
    ])
  ]);
  t.children[0].journal = ['prompt/.historylog/a.md'];
  const s = D.collectTreeSnapshot(t, [ROOT]);
  assert.equal(s.nodes[0].role, 'root');
  assert.equal(s.nodes[1].role, 'chapter');
  assert.equal(s.nodes[2].role, 'page');
  assert.equal(s.nodes[3].role, 'point');
  assert.equal(s.nodes[4].role, 'note');
  assert.equal(s.nodes[3].level, 3);
  assert.deepEqual(s.nodes[1].journal, t.children[0].journal);
  t.children[0].type = 'P';
  const pSnap = D.collectTreeSnapshot(t, [ROOT]);
  assert.ok(pSnap.diagnostics.some(d => d.code === 'P_CHAPTER'));
  assert.ok(pSnap.diagnostics.some(d => d.code === 'CANCELLED' && d.nodeId === C));
  assert.equal(s.scope.cancelledCount, 1);
});
test('逾期仅由 created + estDays 计算，缺字段不伪造天数', () => {
  assert.deepEqual(D.overdueFor({ created: '2026-12-10T00:00:00Z', estDays: '1' }, NOW), { known: true, overdueDays: 8 });
  for (const meta of [{ created: '', estDays: '2' }, { created: '2026-12-18T00:00:00Z', estDays: 'abc' }, { created: 'bad', estDays: '2' }]) {
    assert.deepEqual(D.overdueFor(meta, NOW), { known: false, overdueDays: 0 });
  }
  const s = D.collectTreeSnapshot(fixture(), [ROOT]);
  assert.ok(D.collectDiagnostics(s).some(d => d.code === 'OVERDUE_UNKNOWN' && d.nodeId === F));
});
test('Module 跨层聚合、默认附录/可选专题、取消整子树排除且不改树序', () => {
  const s = D.collectTreeSnapshot(fixture(), [ROOT]);
  const before = s.nodes.map(n => n.id);
  const m = D.buildModuleSummaries(s, 'appendix', NOW);
  assert.deepEqual(m.map(x => x.module), ['M', 'N']);
  assert.deepEqual(m[0].nodeIds, [A, C]);
  assert.equal(m[0].mode, 'appendix');
  assert.deepEqual(m[0].statusCounts, { O: 1, D: 1 });
  assert.equal(m[0].overdueCount, 1);
  assert.equal(m[0].conclusion, '{{待补}}');
  assert.equal(D.buildModuleSummaries(s, 'chapter', NOW)[0].mode, 'chapter');
  assert.equal(D.buildModuleSummaries(s, 'bad', NOW)[0].mode, 'appendix');
  assert.deepEqual(s.nodes.map(n => n.id), before);
});
test('P1 进度总览与总结复盘：取消整子树排除、N/O/D、主线、超期、下一步排序', () => {
  const s = D.collectTreeSnapshot(fixture(), [ROOT]);
  const [overview, retro] = D.buildProgressSummaries(s, NOW);
  const value = label => overview.rows.find(r => r.label === label).value;
  assert.equal(value('总节点数'), 4);
  assert.equal(value('新建 N'), 2, '根总任务参与状态统计；只有子节点进入行动风险/下一步');
  assert.equal(value('进行中 O'), 1);
  assert.equal(value('完成 D'), 1);
  assert.equal(value('更新 U'), 0, "C 整子树中的 U 不计入行动状态");
  assert.equal(value('取消 C（仅统计）'), 1);
  assert.equal(value('主线节点'), 4, 'F 提示节点本身仍在原树且主线，计入；C 子树中的 U 不计入');
  assert.equal(value('超期节点'), 1);
  assert.deepEqual(retro.sections.map(section => section.heading), ['当前进展', '当前不足与风险', '下一步研究/工作计划', '所需资源与待决问题']);
  assert.match(retro.sections[1].items[0], /第一章.*8 天/);
  assert.match(retro.sections[2].items[0], /第一章/);
  assert.match(retro.sections[2].items[1], /提示页/);
  assert.equal(retro.sections[2].items.length, 2);
  assert.ok(!retro.sections[2].items.some(t => /更新要点/.test(t)));
  assert.ok(!retro.sections[2].items.some(t => /第一节|取消章/.test(t)));
  assert.ok(retro.sections[3].items[0].includes('{{待补'));
});
test('内容框架包：JSON 真源 + MD 投影、显式 Level/LevelOrder/path/parentId、规则顺序', () => {
  const rules = [{ ref: { id: 'r-1', title: '规则一' }, content: '引用必须可追溯' }, { ref: { id: 'r-2', title: '规则二' }, content: '保留待补' }];
  const out = D.buildContentFramework(frameworkInput({ libraryRules: rules, workspace: { files: [{ path: 'paper.md', size: 1024 }] } }));
  assert.deepEqual(out.diagnostics.filter(d => d.blocking), []);
  assert.equal(D.validateContentFramework(out.json).length, 0);
  assert.equal(out.json.schema, D.SCHEMA);
  assert.equal(out.json.instructions.primary.role, 'llmInstruction');
  assert.deepEqual(out.json.rules.library.map(r => r.ref.id), ['r-1', 'r-2']);
  assert.equal(out.json.knowledgeBase.mode, 'file-list');
  assert.equal(out.json.knowledgeBase.files[0].path, 'paper.md');
  assert.ok(!('content' in out.json.knowledgeBase.files[0]));
  assert.ok(!('type' in out.json.knowledgeBase.files[0]), '缺失 type 时不保留 undefined 键');
  assert.equal(out.json.structure.nodes[2].level, 2);
  assert.equal(out.json.structure.nodes[2].levelOrder, 1);
  assert.deepEqual(out.json.structure.nodes[2].path, ['总研究', '第一章', '第一节']);
  assert.equal(out.bundle.mdFile, out.bundle.jsonFile.replace(/\.json$/, '.md'));
  assert.ok(out.md.includes('主指令完整正文'));
  assert.ok(out.md.indexOf('规则一') < out.md.indexOf('规则二'));
  assert.ok(out.md.includes('## 进度总览') && out.md.includes('## 总结与复盘'));
  assert.ok(!out.md.includes('取消私密正文'), 'C 不进 MD 正文');
  assert.ok(!out.md.includes('事实E'), 'C 整子树的正常子节点正文也不进入 MD');
  assert.ok(out.md.includes('更新要点'), '取消子树结构记录保留，便于定位');
  assert.ok(out.json.structure.nodes.find(n => n.id === E).excludedFromContent);
  assert.equal(out.json.contract.cancelledPolicy, 'exclude-whole-subtree');
  assert.ok(!out.md.includes('论文知识正文'), '清单不读取知识全文');
  assert.ok(!/vcsop-deck|narrative|readingMode|slideBudget|briefHints/.test(out.md));
  const parsed = JSON.parse(JSON.stringify(out.json));
  assert.deepEqual(parsed, out.json);
});
test('祖先上下文不携带正文；单/多选命名与非法字符清理', () => {
  const s = D.collectTreeSnapshot(fixture(), [A]);
  const out = D.buildContentFramework(frameworkInput({ snapshot: s, fileName: 'a/b?.md' }));
  assert.equal(out.json.structure.nodes[0].contextOnly, true);
  assert.ok(!out.md.includes('根事实'));
  assert.match(out.bundle.mdFile, /^a-b-第一章-\d{14}-Deck\.md$/);
  const multi = D.buildContentFramework(frameworkInput({ selectedIds: [A, B] }));
  assert.match(multi.bundle.mdFile, /^研究-\d{14}-MultiDeck\.md$/);
  const n = D.deckFileNames('f', 't', false, NOW);
  assert.equal(n.mdFile, 'f-' + n.mdFile.match(/\d{14}/)[0] + '-MultiDeck.md');
});
test('快照可复现：相同 at/bundleId 的 md/json/sourceHash 一致；改顺序改变 hash', () => {
  const first = D.buildContentFramework(frameworkInput());
  const second = D.buildContentFramework(frameworkInput());
  assert.equal(first.md, second.md);
  assert.equal(JSON.stringify(first.json), JSON.stringify(second.json));
  const t = fixture(); t.children.reverse();
  const changed = D.buildContentFramework(frameworkInput({ tree: t }));
  assert.notEqual(first.bundle.sourceHash, changed.bundle.sourceHash);
  assert.deepEqual(changed.json.structure.nodes.map(n => n.title), ['总研究', '取消章', '更新要点', '第一章', '第一节', '提示页']);
});
test('主指令缺失/空正文/数组阻止；文件名和规则角色也校验', () => {
  for (const p of [null, { content: '  ' }, [], {}]) {
    const out = D.buildContentFramework(frameworkInput({ primary: p }));
    assert.equal(out.json, null);
    assert.ok(out.diagnostics.some(d => d.code === 'NO_PRIMARY' && d.blocking));
  }
  const badNames = D.buildContentFramework(frameworkInput({ fileNames: { mdFile: '../x.md', jsonFile: 'x.json' } }));
  assert.equal(badNames.json, null);
  assert.ok(badNames.diagnostics.some(d => d.code === 'BAD_FILE_NAME'));
  const badRule = D.buildContentFramework(frameworkInput({ libraryRules: [{ role: 'general', content: 'x' }] }));
  assert.equal(badRule.json, null);
  assert.ok(badRule.diagnostics.some(d => d.code === 'BAD_RULE_ROLE'));
  const wrongPrimary = D.buildContentFramework(frameworkInput({ primary: { ref: { id: 'p-1', promptTemplateDeckRole: 'general' }, content: 'x' } }));
  assert.equal(wrongPrimary.json, null);
  assert.ok(wrongPrimary.diagnostics.some(d => d.code === 'BAD_PRIMARY_ROLE' && d.blocking));
  const wrongLibraryRule = D.buildContentFramework(frameworkInput({ libraryRules: [{ ref: { id: 'p-2', promptTemplateDeckRole: 'general' }, content: 'x' }] }));
  assert.equal(wrongLibraryRule.json, null);
  assert.ok(wrongLibraryRule.diagnostics.some(d => d.code === 'BAD_RULE_ROLE' && d.blocking));
});
test('安全阈值：规则 256 KiB 警告 / 1 MiB 阻止', () => {
  // D1：规则必须带 canonical 引用（ref.id）；本用例只验证大小阈值。
  const ruleRef = (n) => ({ role: 'rule', ref: { id: 'p-big-' + n, title: '大规则' + n, file: './library/rules/big.md' } });
  const warn = D.buildContentFramework(frameworkInput({ libraryRules: [Object.assign(ruleRef(1), { content: 'x'.repeat(256 * 1024 + 1) })] }));
  assert.ok(warn.json && warn.diagnostics.some(d => d.code === 'RULES_LARGE' && !d.blocking));
  const blocked = D.buildContentFramework(frameworkInput({ libraryRules: [Object.assign(ruleRef(2), { content: 'x'.repeat(1024 * 1024 + 1) })] }));
  assert.equal(blocked.json, null);
  assert.ok(blocked.diagnostics.some(d => d.code === 'RULES_TOO_LARGE' && d.blocking));
});
test('validateContentFramework：主指令角色、缺失字段、祖先正文和阶段 B 泄漏阻止', () => {
  const out = D.buildContentFramework(frameworkInput());
  let bad = JSON.parse(JSON.stringify(out.json)); bad.instructions.primary.role = 'rule';
  assert.ok(D.hasBlocking(D.validateContentFramework(bad)));
  bad = JSON.parse(JSON.stringify(out.json)); bad.brief = {};
  assert.ok(D.hasBlocking(D.validateContentFramework(bad)));
  bad = JSON.parse(JSON.stringify(out.json)); delete bad.structure.nodes[0].levelOrder;
  assert.ok(D.hasBlocking(D.validateContentFramework(bad)));
  bad = JSON.parse(JSON.stringify(out.json)); bad.structure.nodes[0].contextOnly = true;
  assert.ok(D.hasBlocking(D.validateContentFramework(bad)));
  assert.ok(D.hasBlocking(D.validateContentFramework(null)));
});

test('C 取消整子树：后代排除、仅选后代不泄露正文、汇总/诊断保持原树定位', () => {
  const s = D.collectTreeSnapshot(fixture(), [E]);
  const e = s.nodes.find(n => n.id === E);
  assert.equal(e.selected, true);
  assert.equal(e.contextOnly, false);
  assert.equal(e.cancelled, false);
  assert.equal(e.excludedFromContent, true);
  assert.equal(e.cancelledBy, B);
  assert.equal(e.body, '');
  assert.deepEqual(e.journal, []);
  assert.equal(s.scope.cancelledCount, 0, '选中后代时 C 祖先属于上下文，不冒充自身取消');
  assert.equal(s.scope.cancelledContextCount, 1);
  assert.equal(s.scope.contentTotal, 0);
  assert.ok(s.diagnostics.some(d => d.code === 'CANCELLED' && d.nodeId === B));
  const [overview] = D.buildProgressSummaries(s, NOW);
  assert.equal(overview.rows.find(r => r.label === '更新 U').value, 0);
  assert.ok(!D.collectDiagnostics(s).some(d => d.code === 'OVERDUE_UNKNOWN' && d.nodeId === E));
  const out = D.buildContentFramework(frameworkInput({ snapshot: s }));
  assert.equal(D.validateContentFramework(out.json).length, 0);
  assert.ok(!out.md.includes('事实E'));
  assert.ok(!out.json.summaries.modules.some(m => m.nodeIds.includes(E)));
  const bad = JSON.parse(JSON.stringify(out.json));
  bad.structure.nodes.find(n => n.id === E).body = '泄露';
  assert.ok(D.hasBlocking(D.validateContentFramework(bad)));
  bad.structure.nodes.find(n => n.id === E).body = '';
  bad.structure.nodes.find(n => n.id === E).journal = ['x.md'];
  assert.ok(D.hasBlocking(D.validateContentFramework(bad)));
});

test('交付目录 ID：本地可读时间 deck-YYYYMMDD-HHMMSS-xxxx，满足服务端 strictBundleId', () => {
  const out = D.buildContentFramework(frameworkInput({ bundleId: undefined }));
  const id = out.bundle.id;
  assert.match(id, /^deck-\d{8}-\d{6}-[a-z0-9]{1,4}$/, id);
  const d = new Date(out.bundle.createdAt);
  const pad = n => String(n).padStart(2, '0');
  assert.ok(id.startsWith('deck-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-'), '日期取自生成时间');
});
// 2026-12-27 批次 3（③ M2）：VCSOP 生成信息（L1）+ 文末“附录 D：生成信息”要求（L2）
// 2026-12-28 第 11 批（4C）：删除“目标模型”（modelHint），生成信息只写工具版本与时间
test('批次3 M2 + 第 11 批 4C：Deck 全量内容提示词末尾追加 VCSOP 生成信息与附录 D 要求，版本写入 bundle，不再有“指定模型”', () => {
  const out = D.buildContentFramework(frameworkInput({ toolVersion: '1.0.33', modelHint: 'DeepSeek V3.2-Exp' }));
  assert.deepEqual(out.diagnostics.filter(d => d.blocking), []);
  assert.equal(out.bundle.toolVersion, '1.0.33');
  assert.equal(out.bundle.modelHint, undefined, '4C：传了 modelHint 也不再写入 bundle');
  assert.equal(D.validateContentFramework(out.json).length, 0, '新增 bundle 字段不破坏校验');
  const iSrc = out.md.indexOf('\n## 诊断与待补\n');
  const iGen = out.md.indexOf('## 生成信息（VCSOP 自动附加）');
  const iReq = out.md.indexOf('## 输出要求：文末必须追加 附录 D');
  assert.ok(iSrc > 0 && iGen > iSrc && iReq > iGen, '顺序：诊断与待补 → 生成信息 → 输出要求 ' + JSON.stringify({ iSrc, iGen, iReq, tail: out.md.slice(-300) }));
  assert.ok(out.md.trimEnd().endsWith('不得编造。'), '生成信息 + 输出要求位于 md 最末');
  assert.ok(out.md.includes('VCSOP 1.0.33（Prompt → 生成 Deck 全量内容提示词）'));
  assert.ok(!out.md.includes('指定模型'), '4C：不再写“指定模型”');
  assert.ok(out.md.includes('## 附录 D：生成信息（VCSOP 追溯用）'));
  assert.ok(out.md.includes('- 实际模型：<你所使用的模型名称与版本'));
  assert.ok(out.md.includes('- 提示词：' + out.bundle.mdFile + '，由 VCSOP 1.0.33 生成于'));
  assert.ok(out.md.includes('上游：无（本文件是阶段 A 提示词生成的 a'));
  // 控制字符清理；未传 → 未知/未指定；交付重渲染（只有 json）输出一致
  const x = D.buildContentFramework(frameworkInput({ toolVersion: '1.0\n33', modelHint: '' }));
  assert.equal(x.bundle.toolVersion, '1.0 33');
  assert.ok(!x.md.includes('指定模型'));
  const re = D.renderContentFrameworkMd(JSON.parse(JSON.stringify(out.json)));
  assert.equal(re, out.md);
  const old = JSON.parse(JSON.stringify(out.json)); delete old.bundle.toolVersion; old.bundle.modelHint = '旧记录';
  const oldMd = D.renderContentFrameworkMd(old);
  assert.ok(oldMd.includes('工具：VCSOP 未知') && !oldMd.includes('指定模型'), '旧归档缺版本时显示“未知”；旧归档的 modelHint 不再渲染');
  assert.ok(!out.md.includes('取消私密正文'));
});
