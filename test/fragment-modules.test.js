// P2b：Module 片段化（fragment 用途、library/snippets/、Mustache 子集、逐 Module 附录）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');

const D = require('../js/deck-framework.js');
const ROOT = path.join(__dirname, '..');
const TMP = path.join(ROOT, 'tmp', 'p2b-fragment-test');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
test.after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {} });

const NOW = Date.parse('2026-12-23T00:00:00Z');
function tree() {
  return { id: 'r-0', title: '总研究', meta: {}, body: '根', children: [
    { id: 'a-1', title: 'B 第二章', meta: { module: '有道', status: 'D', type: 'B', priority: '1️⃣' }, body: 'b', children: [
      { id: 'a-2', title: '事实B1', meta: { module: '有道', status: 'O', type: 'F', priority: '2️⃣', created: '2026-12-20T00:00:00Z', estDays: '0' }, body: 'b1', journal: ['historylog/x.md'] },
      { id: 'a-3', title: '提示P.2', meta: { module: '有道', status: 'N', type: 'P', priority: '3️⃣' }, body: 'p' }] },
    { id: 'b-1', title: '甲章', meta: { module: '模块甲', status: 'N', type: 'R' }, body: '甲' },
    { id: 'c-1', title: '无模块', meta: {}, body: 'x' },
    { id: 'd-1', title: '取消', meta: { module: '模块乙', status: 'C' }, body: 'c' }] };
}
function primary() { return { ref: { id: 'p-15', title: '主指令', file: './library/llm-instructions/m.md' }, content: '按框架生成。' }; }

test('Mustache 子集：变量/#if/#else/#each/注释/todo；未知变量原样保留', () => {
  const r = D.renderFragment('{{module.name}}{{#if module.title}}（{{module.title}}）{{else}}〔无标题〕{{/if}}\n{{#each module.nodes}}- {{path}} {{#if overdueText}}— {{overdueText}}{{/if}}\n{{/each}}{{! 注释 }}{{todo:说明}} {{bogus}}', {
    module: { name: '有道', title: '', nodes: [{ path: '总研究 / B', overdueText: '超期 3 天' }, { path: '总研究 / P', overdueText: '' }] } });
  assert.equal(r.error, '');
  assert.equal(r.text, '有道〔无标题〕\n- 总研究 / B — 超期 3 天\n- 总研究 / P \n{{待补：说明}} {{bogus}}');
  assert.deepEqual(r.unknown, ['{{bogus}}']);
  assert.match(D.renderFragment('{{#each module.nodes}}{{#if x}}', {}).error, /未闭合/);
  assert.match(D.renderFragment('{{/if}}', {}).error, /不匹配/);
  assert.match(D.renderFragment('{{#each a}}x', {}).error, /未闭合/);
});

test('计算层：Module 数据与旧 buildModuleSummaries 计数一致；取消整子树排除', () => {
  const s = D.collectTreeSnapshot(tree(), ['r-0']);
  const data = D.buildModuleData(s, NOW);
  assert.deepEqual(data.map(m => m.name), ['有道', '模块甲']);
  assert.deepEqual(data[0].status, { N: 1, O: 1, D: 1, U: 0, C: 0 });
  assert.equal(data[0].overdueCount, 1);
  assert.equal(data[0].unknownEstDays, 2, 'B 与提示P.2 没有 created，无法判定超期');
  assert.equal(data[0].nodes[0].overdueText, '未知工期');
  assert.equal(data[0].nodes[1].overdueText, '超期 3 天');
  assert.equal(data[0].nodes[1].journalCount, 1);
  for (const mode of ['appendix', 'chapter']) {
    const old = D.buildModuleSummaries(s, mode, NOW);
    old.forEach((m, i) => {
      assert.deepEqual(m.nodeIds, data[i].nodeIds);
      assert.equal(m.mainlineCount, data[i].mainlineCount);
      assert.equal(m.overdueCount, data[i].overdueCount);
      const nonzero = Object.fromEntries(Object.entries(data[i].status).filter(([, v]) => v));
      assert.deepEqual(m.statusCounts, nonzero);
    });
  }
});

test('Module 附录：默认方式/逐 Module 覆盖/顺序/不输出/自定义标题；内置默认回退', () => {
  const s = D.collectTreeSnapshot(tree(), ['r-0']);
  let r = D.buildModulePages(s, { defaultMode: 'appendix' }, NOW);
  assert.deepEqual(r.pages.map(p => [p.module, p.mode, p.template.id]), [['有道', 'appendix', 'snip-1'], ['模块甲', 'appendix', 'snip-1']]);
  assert.ok(r.diagnostics.every(d => d.code === 'FRAGMENT_BUILTIN' && !d.blocking));
  assert.match(r.pages[0].md, /^> 片段模板：模块附录（默认）（snip-1，1.0\.0）（内置默认）；文件：\.\/library\/snippets\/module-appendix-default\.md\n\n## 模块：有道\n/);
  assert.match(r.pages[0].md, /- 关联节点：3（状态 N 1 \/ O 1 \/ D 1 \/ U 0）/);
  assert.match(r.pages[0].md, /超期 3 天/);
  assert.match(r.pages[0].md, /\{\{待补：本模块的结论、依据与下一步计划\}\}/);
  r = D.buildModulePages(s, { defaultMode: 'appendix', order: ['模块甲'], overrides: { '有道': { mode: 'chapter', title: '有道专项' }, '模块甲': { mode: 'none' } } }, NOW);
  assert.deepEqual(r.pages.map(p => [p.module, p.mode, p.title, p.template.id]), [['模块甲', 'none', '', '']].slice(0, 0).concat([['有道', 'chapter', '有道专项', 'snip-2']]));
  assert.match(r.pages[0].md, /## 专题：有道（有道专项）/);
  assert.match(r.pages[0].md, /——已有 1 条 HistoryLog 引用/);
  assert.equal(D.buildModulePages(s, { defaultMode: 'none' }, NOW).pages.length, 0);
  assert.ok(D.buildModulePages(s, { defaultMode: 'none' }, NOW).diagnostics.every(d => d.code !== 'NO_MODULES_HINT'));
  const empty = D.buildModulePages(D.collectTreeSnapshot({ id: 'z', title: 'z', meta: {}, body: '', children: [] }, ['z']), {}, NOW);
  assert.deepEqual(empty.pages, []);
  assert.ok(empty.diagnostics.some(d => d.code === 'NO_MODULES_HINT'));
});

test('自定义片段：kind 不匹配提示、未知变量提示、语法错误/超大阻断；片段名进 md 与 JSON', () => {
  const s = D.collectTreeSnapshot(tree(), ['r-0']);
  const frag = { id: 'snip-9', title: '我的附录', version: '2.1.0', file: './library/snippets/my.md', kind: 'moduleAppendix', content: '### {{module.name}}（{{module.nodes.length}}）{{x.y}}' };
  const r = D.buildModulePages(s, { defaultMode: 'chapter', chapterFragment: frag }, NOW);
  const codes = r.diagnostics.map(d => d.code);
  assert.ok(codes.includes('FRAGMENT_KIND_MISMATCH') && codes.includes('FRAGMENT_UNKNOWN_VAR'));
  assert.ok(r.diagnostics.every(d => !d.blocking));
  assert.equal(r.pages[0].template.id, 'snip-9');
  assert.match(r.pages[0].template.hash, /^fnv1a-/);
  assert.ok(!r.pages[0].template.builtin);
  assert.match(r.pages[0].md, /^> 片段模板：我的附录（snip-9，2\.1\.0）/);
  assert.ok(r.pages[0].md.includes('{{x.y}}'), '未知变量原样保留');
  const bad = D.buildModulePages(s, { defaultMode: 'appendix', appendixFragment: { id: 'x', title: '坏', content: '{{#if module.name}}' } }, NOW);
  assert.ok(bad.diagnostics.some(d => d.code === 'FRAGMENT_RENDER_FAILED' && d.blocking));
  assert.equal(bad.pages.length, 0);
  const big = D.buildModulePages(s, { defaultMode: 'appendix', appendixFragment: { id: 'big', title: '大', content: 'x'.repeat(1024 * 1024 + 1) } }, NOW);
  assert.ok(big.diagnostics.some(d => d.code === 'FRAGMENT_TOO_LARGE' && d.blocking));
});

test('内容框架包：Module 附录写入 md/JSON、重渲染幂等、validate 通过；旧归档仍按旧格式渲染', () => {
  const input = {
    tree: tree(), selectedIds: ['r-0'], primary: primary(), fileName: '研究', at: NOW, random: 'frag', bundleId: 'deck-frag',
    moduleSettings: { defaultMode: 'appendix', appendixFragment: { id: 'snip-9', title: '我的附录', version: { major: 1, minor: 2, patch: 3 }, file: './library/snippets/my.md', kind: 'moduleAppendix', content: '## 模块：{{module.name}}\n{{#each module.nodes}}- {{title}}（{{status}}）\n{{/each}}' } }
  };
  const out = D.buildContentFramework(input);
  assert.equal(D.hasBlocking(out.diagnostics), false, JSON.stringify(out.diagnostics));
  assert.equal(out.json.summaries.moduleSettings.defaultMode, 'appendix');
  const m = out.json.summaries.modules[0];
  assert.equal(m.module, '有道');
  assert.equal(m.template.id, 'snip-9');
  assert.deepEqual(m.template.version, { major: 1, minor: 2, patch: 3 });
  assert.ok(m.md.includes('## 模块：有道') && m.md.includes('- 事实B1（O）'));
  assert.ok(out.md.includes(m.md.trimEnd()), '内容框架 md 含渲染结果');
  assert.deepEqual(D.validateContentFramework(out.json), []);
  assert.equal(D.renderContentFrameworkMd(out.json), out.md, '交付重渲染幂等');
  const again = D.buildContentFramework(input);
  assert.equal(again.bundle.sourceHash, out.bundle.sourceHash);
  assert.equal(again.md, out.md);
  const legacy = JSON.parse(JSON.stringify(out.json));
  legacy.summaries.modules = [{ module: '旧', mode: 'chapter', nodeIds: ['a', 'b'], statusCounts: { N: 1 }, mainlineCount: 1, overdueCount: 0, conclusion: '{{待补}}' }];
  const legacyMd = D.renderContentFrameworkMd(legacy);
  assert.match(legacyMd, /## Module 专题章（放在原树章之后）：旧/);
  const broken = JSON.parse(JSON.stringify(out.json));
  broken.summaries.modules[0].md = '';
  assert.ok(D.validateContentFramework(broken).some(d => d.code === 'FRAGMENT_RENDER_FAILED' && d.blocking));
});

test('Library：片段用途归一化；默认片段文件与代码内置逐字一致；默认库含 snip-1/snip-2', () => {
  assert.equal(D.normalizeDeckRole('fragment'), 'fragment');
  assert.equal(D.deckRoleLabel('fragment'), '片段模板');
  // 2026-12-24：Library 筛选栏“全部 Deck 用途”补上片段模板（与卡片上的 Deck 用途一致）
  assert.ok(fs.readFileSync(path.join(ROOT, 'src/pages/prompt-library/render.js'), 'utf8').includes("{id:'fragment',name:'片段模板'}"));
  assert.equal(D.normalizeFragmentKind('bad'), 'moduleAppendix');
  assert.equal(D.fragmentKindLabel('moduleChapter'), '模块专题章');
  const lib = JSON.parse(fs.readFileSync(path.join(ROOT, 'seeds/library/promptTemplateLibrary.json'), 'utf8'));
  for (const f of D.DEFAULT_FRAGMENTS) {
    const entry = lib.template.find(t => t.promptTemplateID === f.id);
    assert.ok(entry, f.id);
    assert.equal(entry.promptTemplateDeckRole, 'fragment');
    assert.equal(entry.promptTemplateFragmentKind, f.kind);
    assert.equal(entry.promptTemplateContent.file, f.file);
    const text = fs.readFileSync(path.join(ROOT, 'seeds', f.file.replace(/^\.\//, '')), 'utf8');
    assert.equal(text.replace(/\r\n/g, '\n'), f.content + '\n', f.id + ' 文件与 DEFAULT_FRAGMENTS 一致');
  }
  const core = fs.readFileSync(path.join(ROOT, 'src/core/deckRole.js'), 'utf8');
  assert.match(core, /fragment: 'snippets'/);
  const html = fs.readFileSync(path.join(ROOT, 'prompt-library.html'), 'utf8');
  assert.match(html, /<option value="fragment">片段模板（Deck Module 附录）<\/option>/);
  assert.match(html, /id="mFragmentKind"/);
  // 2026-12-24 用户反馈：编辑弹窗不再常驻显示“片段原文”（原文在 Optimization → Deck 的片段原文查看器查看），保留内置对照。
  assert.doesNotMatch(html, /mSourcePreview|片段原文（只读）/);
  assert.match(html, /id="mBuiltinDiff"/);
  const modal = fs.readFileSync(path.join(ROOT, 'src/pages/prompt-library/modal.js'), 'utf8');
  assert.match(modal, /promptTemplateFragmentKind = normalizeFragmentKind/);
  const render = fs.readFileSync(path.join(ROOT, 'src/pages/prompt-library/render.js'), 'utf8');
  assert.match(render, /fragmentKindLabel\(t\.promptTemplateFragmentKind\)/);
});

test('ESM 模块体（DOM 桩）：deckRole 归一化、deckRules 片段选项与设置解析', async () => {
  const ctx = { console };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src/core/deckRole.js'), 'utf8').replace(/^export /gm, ''), ctx);
  assert.equal(ctx.normalizeDeckRole('fragment'), 'fragment');
  assert.equal(ctx.templateFilePath('fragment', 'a.md'), './library/snippets/a.md');
  const src = fs.readFileSync(path.join(ROOT, 'src/pages/prompt-optimization/deckRules.js'), 'utf8')
    .replace(/\r\n/g, '\n')
    .replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
  const S = { deckSelection: { instructionTemplateId: '', libraryRuleTemplateIds: [], moduleSettings: { defaultMode: 'appendix', appendixFragmentId: 'snip-1', chapterFragmentId: 'gone', order: [], overrides: { X: { mode: 'inherit', fragmentId: 'snip-2', title: ' t ' } } } },
    deckFragments: [{ id: 'snip-1', title: '附录', kind: 'moduleAppendix', content: 'a', ok: true }, { id: 'snip-2', title: '专题', kind: 'moduleChapter', content: 'b', ok: true }],
    deckEnabledTemplates: [], selectedTemplates: [] };
  const sandbox = Object.assign(ctx, {
    S, document: { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null, createElement: () => ({ style: {}, append() {}, appendChild() {}, setAttribute() {}, addEventListener() {} }), addEventListener() {}, dispatchEvent() {} },
    globalThis: null, CustomEvent: class { constructor(type) { this.type = type; } },
    VCSOPDeck: D, fetch: async () => { throw new Error('no network'); }, normalizeDeckRole: ctx.normalizeDeckRole,
    fragmentKindLabel: ctx.fragmentKindLabel, normalizeFragmentKind: ctx.normalizeFragmentKind,
    getPromptConfig: async () => ({}), getPromptLibrary: async () => ({ template: [] }), fetchTemplateText: async () => ''
  });
  sandbox.globalThis = sandbox;
  vm.runInNewContext(src, sandbox);
  // 模块体初始化会重置 deckSelection/deckFragments，加载后恢复夹具。
  S.deckSelection.moduleSettings = { defaultMode: 'appendix', appendixFragmentId: 'snip-1', chapterFragmentId: 'gone', order: [], overrides: { X: { mode: 'inherit', fragmentId: 'snip-2', title: ' t ' } } };
  S.deckFragments = [{ id: 'snip-1', title: '附录', kind: 'moduleAppendix', content: 'a', ok: true }, { id: 'snip-2', title: '专题', kind: 'moduleChapter', content: 'b', ok: true }];
  const settings = sandbox.buildModuleSettingsForDeck();
  assert.equal(settings.defaultMode, 'appendix');
  assert.equal(settings.appendixFragment.id, 'snip-1');
  assert.equal(settings.chapterFragment, null, '不存在的片段 id 不传给渲染层');
  assert.equal(settings.overrides.X.fragment.id, 'snip-2');
  assert.equal(settings.overrides.X.title, ' t ');
  assert.deepEqual(sandbox.getDeckFragments('moduleChapter').map(f => f.id), ['snip-2']);
  // validateDeckSelection：显式片段缺失/不可读 → 阻断
  S.deckFragments.push({ id: 'broken', title: '坏', kind: 'moduleAppendix', content: '', ok: false, error: 'E' });
  S.deckSelection.moduleSettings.overrides.X.fragmentId = 'broken';
  const diags = sandbox.validateDeckSelection();
  assert.ok(diags.some(d => d.code === 'FRAGMENT_UNREADABLE' && d.blocking));
});

test('HTTP：snippets 原文可读；Module 附录随 md 交付（归档重渲染一致）', async () => {
  const S = require(path.join(ROOT, 'hosts/server.js'));
  const WORK = path.join(TMP, 'work');
  fs.mkdirSync(WORK, { recursive: true });
  fs.cpSync(path.join(ROOT, 'seeds/library'), path.join(WORK, 'library'), { recursive: true });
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
    const tpl = await req('GET', '/api/prompt/template/' + encodeURIComponent('library/snippets/module-appendix-default.md'));
    assert.equal(tpl.status, 200);
    assert.equal(tpl.text.replace(/\r\n/g, '\n'), D.DEFAULT_FRAGMENTS[0].content + '\n');
    const out = D.buildContentFramework({ tree: tree(), selectedIds: ['r-0'], primary: primary(), fileName: '冒烟', at: NOW, random: 'frag', moduleSettings: { defaultMode: 'chapter', overrides: { '模块甲': { mode: 'none' } } } });
    assert.equal(D.hasBlocking(out.diagnostics), false);
    const save = await req('POST', '/api/prompt/historylog/pair', { mdFileName: out.bundle.mdFile, mdContent: out.md, jsonFileName: out.bundle.jsonFile, jsonContent: JSON.stringify(out.json, null, 2) + '\n', bundleId: out.bundle.id });
    assert.equal(save.status, 200);
    const ex = await req('POST', '/api/prompt/export', { bundleId: out.bundle.id, knowledge: [], jsonFile: out.bundle.jsonFile });
    assert.equal(ex.status, 200, ex.text);
    const er = JSON.parse(ex.text);
    assert.equal(er.mdText, out.md);
    assert.ok(er.mdText.includes('## 专题：有道'));
    assert.ok(!er.mdText.includes('## 专题：模块甲'));
    const md = await req('GET', '/api/prompt/export/' + encodeURIComponent(out.bundle.id) + '/Deck.md');
    assert.equal(md.status, 200);
    assert.equal(md.text, out.md);
  } finally {
    await new Promise(r => srv.close(r));
  }
});
