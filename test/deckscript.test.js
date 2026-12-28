// 2026-12-25 阶段 B（DeckScript）：面向对象内容提示词 b 的组装、场景库接口、目录配置与页面装配。
// 覆盖：生成器纯函数（html 转换、分段、诊断、引用模式、覆盖字段、JSON 附录）、
// 场景库（种子补齐、来源推断、收藏/停用、恢复默认、新建/复制、备份）、场景库配置、工作目录配置、
// 目录树 root=deckScript、源脚本读取（穿越/5 MB/引用模式）、生成（dryRun/落盘/不覆盖/exports 副本）。
const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const G = require(path.join(ROOT, 'js', 'deckscript-generate.js'));

const TMPROOT = path.join(ROOT, 'tmp');
fs.mkdirSync(TMPROOT, { recursive: true });
const WORK = fs.mkdtempSync(path.join(TMPROOT, 'ds-'));
process.env.MD2MIND_WORK_DIR = WORK;
process.env.MD2MIND_LOG_LEVEL = 'silent';
process.env.MD2MIND_CONFIG_FILE = path.join(WORK, 'config.json');
const serverMod = require(path.join(ROOT, 'hosts', 'server.js'));
const { _internal: I } = serverMod;
const SCEN = path.join(WORK, 'deckscript', 'scenarios');
const DSBAK = path.join(WORK, 'backups', 'deckscript');

const SRC_SCEN = {
  id: 'demo', name: '演示场景', group: '汇报与沟通', tags: ['进度'],
  audience: { roles: '上级', concerns: ['进度'] }, purpose: { goal: '确认进展', outcome: '' },
  narrative: ['结论', '进展'], focus: ['关键数字'], keep: ['里程碑'], depth: 'concise', notes: 'speaker'
};
function srcFile(dir, rel, text) { const p = path.join(dir, ...rel.split('/')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; }

// ---------- 生成器：纯函数 ----------
test('deckScript 生成器：html 转 Markdown（标题/列表/表格/去脚本样式，源文件不改）', () => {
  const html = '<html><head><title>t</title><style>.a{}</style></head><body><h1>标题</h1><h3>小节</h3><ul><li>甲</li><li>乙</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table><script>alert(1)</script><p>正文 &amp; 结束</p></body></html>';
  const md = G.htmlToMarkdown(html);
  assert.match(md, /^# 标题$/m);
  assert.match(md, /^### 小节$/m);
  assert.match(md, /- 甲/);
  assert.match(md, /\| A \| B \|/);
  assert.match(md, /\| 1 \| 2 \|/);
  assert.match(md, /正文 & 结束/);
  assert.doesNotMatch(md, /alert|<style|<title|<div/);
  assert.match(G.normalizeText('x\r\ny', '.txt'), /^x\ny$/);
});
test('deckScript 生成器：内嵌/引用模式与按标题分段', () => {
  assert.strictEqual(G.detectSourceMode('a.md'), 'embed');
  assert.strictEqual(G.detectSourceMode('a.TXT'), 'embed');
  assert.strictEqual(G.detectSourceMode('a.html'), 'embed');
  assert.strictEqual(G.detectSourceMode('a.pdf'), 'reference');
  assert.strictEqual(G.detectSourceMode('a.docx'), 'reference');
  const text = ['# 一', '甲'.repeat(1500), '## 二', '乙'.repeat(1500), '## 三', '丙'.repeat(1500)].join('\n\n');
  const parts = G.splitByHeadings(text, 3000);
  assert.ok(parts.length >= 2, 'parts=' + parts.length);
  assert.strictEqual(parts.join('\n\n').replace(/\s+/g, ''), text.replace(/\s+/g, ''), '分段不丢内容');
  assert.ok(parts.every(p => p.length <= 3000));
});
test('deckScript 生成器：b 文件名、章节、覆盖字段、必须保留与自检', () => {
  const r = G.buildPrompt({
    scenario: SRC_SCEN,
    overrides: { audience: '项目委员会', mustInclude: '里程碑，风险', addendum: '强调延期风险' },
    sources: [{ name: '讲座底稿.md', displayPath: 'a/讲座底稿.md', mode: 'embed', text: '# 背景\n正文', ext: '.md', size: 10 }],
    extras: [{ name: '附件1', displayPath: '附件1', kind: 'file' }],
    options: { stamp: '20260101-101010', now: '2026-01-01T02:10:10Z' }
  });
  assert.deepStrictEqual(r.diagnostics.filter(d => d.severity === 'error'), []);
  assert.strictEqual(r.files.length, 1);
  const f = r.files[0];
  assert.strictEqual(f.name, '讲座底稿-面向对象-demo-20260101-101010.md');
  assert.match(f.content, /^# 面向对象内容提示词：演示场景$/m);
  for (const h of ['## 0. 使用说明', '## 2. 受众与目的', '## 3. 全量内容脚本（只读输入）', '### 4.1 主线骨架', '### 4.6 必须包含 / 必须排除', '## 5. 改写规则', '## 6. 输出格式（c）', '## 7. 自检清单', '## 附录 D：生成信息（VCSOP 追溯用）']) assert.ok(f.content.includes(h), h);
  assert.ok(!f.content.includes('## 附录 A：裁剪说明') && !f.content.includes('## 附录 B：关键问题与回答要点'), '技术附录不再强制追加到 c 正文');
  assert.ok(f.content.includes('冲突时场景优先') && /- 里程碑，风险\s+必须排除：/.test(f.content) && f.content.includes('并在第 7 节逐条自查'), '场景优先且保留整句及逐项自检');
  assert.match(f.content, /受众：项目委员会/);
  assert.match(f.content, /必须包含：\n- 里程碑，风险/);
  assert.match(f.content, /强调延期风险/);
  assert.match(f.content, /- 里程碑/);
  assert.match(f.content, /```text\n# 背景\n正文\n```/);
  assert.match(f.content, /文件夹：|文件：附件1/);
  assert.match(f.content, /篇幅倾向：精炼/);
  assert.match(f.content, /vcsop-audience-script/, '默认带 JSON 附录');
  assert.doesNotMatch(f.content, /<div/);
});
test('deckScript 生成器：诊断（未选源、引用模式、超长拆分与合并指令）、关闭 JSON 附录', () => {
  const noSrc = G.buildPrompt({ scenario: SRC_SCEN, sources: [], options: { stamp: 's1' } });
  assert.ok(noSrc.diagnostics.some(d => d.code === 'NO_SOURCE' && d.severity === 'error'));
  assert.match(noSrc.files[0].content, /附件：|全量内容脚本/);
  const ref = G.buildPrompt({ scenario: SRC_SCEN, sources: [{ name: 'a.pdf', displayPath: 'a.pdf', mode: 'reference', size: 1000 }], options: { stamp: 's2' } });
  assert.ok(ref.diagnostics.some(d => d.code === 'REFERENCE_MODE'));
  assert.match(ref.files[0].content, /附件：a\.pdf（a\.pdf）/);
  assert.doesNotMatch(ref.files[0].content, /```text/);
  const big = ['# 第一章', '甲'.repeat(18000), '## 第二章', '乙'.repeat(18000), '## 第三章', '丙'.repeat(4000)].join('\n\n');
  const sp = G.buildPrompt({ scenario: SRC_SCEN, sources: [{ name: 'a.md', mode: 'embed', text: big, ext: '.md' }], options: { stamp: 's3' } });
  assert.ok(sp.diagnostics.some(d => d.code === 'SPLIT'));
  assert.ok(sp.files.length >= 3);
  assert.ok(sp.files.some(f => f.assemble && /-assemble\.md$/.test(f.name)));
  assert.ok(sp.files.filter(f => f.part > 0).every(f => /-part\d+of\d+\.md$/.test(f.name)));
  const noJson = G.buildPrompt({ scenario: SRC_SCEN, sources: [{ name: 'a.md', mode: 'embed', text: '# x', ext: '.md' }], options: { stamp: 's4', jsonAppendix: false } });
  assert.doesNotMatch(noJson.files[0].content, /vcsop-audience-script/);
  const pku = G.buildPrompt({ scenario: SRC_SCEN, sources: [{ name: 'a.md', mode: 'embed', text: '# x', ext: '.md' }], options: { stamp: 's5', toolFormat: 'pku' } });
  assert.match(pku.files[0].content, /pku_ppt_try/);
});
test('deckScript 生成器：内置 10 个场景字段完整且无语言/语气/页数', () => {
  const files = fs.readdirSync(path.join(ROOT, 'seeds', 'deckscript', 'scenarios')).filter(f => f.endsWith('.json'));
  assert.strictEqual(files.length, 10);
  for (const f of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'seeds', 'deckscript', 'scenarios', f), 'utf8'));
    const sc = G.normalizeScenario(raw);
    const { output: normalizedOutput, ...withoutOutput } = sc;
    const { output: rawOutput, ...rawWithoutOutput } = raw;
    assert.deepStrictEqual(withoutOutput, rawWithoutOutput, f + ' 内容字段规范化不丢失或改写原文');
    assert.ok(normalizedOutput && ['notes', 'presentation'].includes(normalizedOutput.mode), f + ' 输出结构已规范化');
    if (rawOutput) assert.deepStrictEqual(normalizedOutput, rawOutput, f + ' 显式输出结构不截断');
    assert.strictEqual(f, sc.id + '.json');
    for (const k of ['roles']) assert.ok(sc.audience[k], f + ' ' + k);
    assert.ok(sc.audience.concerns.length && sc.purpose.goal && sc.questions.length >= 2, f);
    assert.ok(sc.narrative.length >= 5 && sc.focus.length && sc.keep.length && sc.checks.length, f);
    for (const k of ['language', 'tone', 'slideBudget', 'pageCount']) assert.strictEqual(raw[k], undefined, f + ' 不含 ' + k);
  }
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'seeds', 'deckscript', 'scenario-config.json'), 'utf8'));
  assert.strictEqual(cfg.schema, 'vcsop-scenario-config/1');
  assert.strictEqual(cfg.groups.length, 3);
});

// ---------- HTTP ----------
let base;
before(async () => {
  serverMod.startServer(0, undefined); // 默认补齐内置内容（seeds/deckscript → WORK/deckscript）
  await new Promise((resolve, reject) => {
    if (serverMod.server.listening) return resolve();
    serverMod.server.once('listening', resolve);
    serverMod.server.once('error', reject);
  });
  base = 'http://127.0.0.1:' + serverMod.server.address().port;
});
after(() => {
  try { serverMod.server.close(); } catch (_) {}
  try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (_) {}
});
async function post(url, body, headers) {
  const r = await fetch(base + url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}), body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
async function getJson(url) { const r = await fetch(base + url); return { status: r.status, json: await r.json().catch(() => ({})) }; }

test('deckScript 场景库：内置补齐、来源推断、配置默认值', async () => {
  assert.ok(fs.existsSync(path.join(SCEN, 'project-progress.json')));
  const seed = JSON.parse(fs.readFileSync(path.join(WORK, 'seed.json'), 'utf8'));
  assert.ok(seed.files['deckscript/scenarios/project-progress.json'], 'seed.json 记录内置场景校验值');
  const r = await getJson('/api/deckscript/scenarios');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.scenarios.length, 10);
  assert.ok(r.json.scenarios.every(s => s.source === 'builtin' && s.seedAvailable));
  assert.strictEqual(r.json.config.groups.length, 3);
  assert.deepStrictEqual(r.json.config.sources.map(s => s.id), ['builtin', 'builtin-modified', 'custom', 'missing']);
  assert.strictEqual(r.json.config.display.perRow, 3);
});
test('deckScript 场景库：收藏/停用写前备份、编辑后来源变为内置·已修改、恢复默认', async () => {
  let r = await post('/api/deckscript/scenarios', { action: 'meta', id: 'project-progress', favorite: true, enabled: false });
  assert.strictEqual(r.status, 200);
  const pp = r.json.scenarios.find(s => s.id === 'project-progress');
  assert.strictEqual(pp.favorite, true);
  assert.strictEqual(pp.enabled, false);
  assert.ok(fs.readdirSync(DSBAK).some(n => n.startsWith('project-progress.') && /\.meta\.bak$/.test(n)), '收藏/停用前备份');
  const cur = JSON.parse(fs.readFileSync(path.join(SCEN, 'project-progress.json'), 'utf8'));
  cur.name = '项目进度汇报（改）';
  r = await post('/api/deckscript/scenarios', { action: 'save', scenario: cur });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.scenario.source, 'builtin-modified');
  assert.ok(fs.readdirSync(DSBAK).some(n => /\.edit\.bak$/.test(n)), '编辑前备份');
  r = await post('/api/deckscript/scenarios', { action: 'save', scenario: { id: 'Bad Id', name: 'x', audience: { roles: 'y' } } });
  assert.strictEqual(r.status, 400, '非法 id 拒绝');
  r = await post('/api/deckscript/scenarios', { action: 'save', scenario: { id: 'x1', name: '', audience: { roles: 'y' } } });
  assert.strictEqual(r.status, 400, '空名称拒绝');
  r = await post('/api/deckscript/scenarios', { action: 'reset', id: 'project-progress' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.scenario.source, 'builtin');
  assert.strictEqual(r.json.scenario.name, '项目进度汇报');
  assert.strictEqual(r.json.scenario.favorite, false, '恢复默认同时清除收藏/停用');
});
test('deckScript 场景库：新建、复制、id 冲突', async () => {
  let r = await post('/api/deckscript/scenarios', { action: 'create', scenario: SRC_SCEN });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.scenario.source, 'custom');
  r = await post('/api/deckscript/scenarios', { action: 'create', scenario: SRC_SCEN });
  assert.strictEqual(r.status, 409);
  r = await post('/api/deckscript/scenarios', { action: 'duplicate', id: 'demo', newId: 'demo-copy' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.scenario.name, '演示场景（副本）');
  assert.strictEqual(r.json.scenario.source, 'custom');
  r = await post('/api/deckscript/scenarios', { action: 'duplicate', id: 'demo', newId: 'demo-copy' });
  assert.strictEqual(r.status, 409);
  r = await post('/api/deckscript/scenarios', { action: 'meta', id: 'nope', enabled: true });
  assert.strictEqual(r.status, 404);
  r = await post('/api/deckscript/scenarios', { action: 'reset', id: 'demo' });
  assert.strictEqual(r.status, 400, '自定义场景没有内置版本');
});
test('deckScript 场景库配置：保存、规范化与备份', async () => {
  const cfgPath = path.join(WORK, 'deckscript', 'scenario-config.json');
  const orig = fs.readFileSync(cfgPath);
  let r = await post('/api/deckscript/config', { config: { groups: [{ id: 'g1', name: '自定义组', ids: ['demo'], tags: ['进度'] }], tags: ['进度', '进度', ' 进度 ', '决策'], sources: [{ id: 'custom', name: '我的' }], display: { showDisabled: true, perRow: 2 } } });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.json.config.tags, ['进度', '决策']);
  assert.strictEqual(r.json.config.sources.find(s => s.id === 'custom').name, '我的');
  assert.strictEqual(r.json.config.sources.find(s => s.id === 'builtin').name, '内置');
  assert.strictEqual(r.json.config.display.showDisabled, true);
  assert.strictEqual(r.json.config.display.perRow, 2);
  assert.ok(fs.readdirSync(DSBAK).some(n => /scenario-config\..*\.config\.bak$/.test(n)), '配置保存前备份');
  r = await post('/api/deckscript/config', { notAnObject: false, config: [1] });
  assert.strictEqual(r.status, 400);
  fs.writeFileSync(cfgPath, orig);
  const g = await getJson('/api/deckscript/config');
  assert.strictEqual(g.json.config.groups.length, 3);
});
test('deckScript 工作目录：默认 <数据目录>/vcsop/deckscript，可改、可恢复、目录不存在拒绝', async () => {
  let r = await getJson('/api/config/deckscript-dir');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.isDefault, true);
  assert.strictEqual(r.json.root.replace(/\//g, path.sep), path.join(WORK, 'deckscript'));
  const alt = path.join(TMPROOT, 'ds-alt-' + Date.now());
  fs.mkdirSync(alt, { recursive: true });
  try {
    r = await post('/api/config/deckscript-dir', { path: path.join(TMPROOT, 'no-such-dir-xyz') });
    assert.strictEqual(r.status, 400);
    r = await post('/api/config/deckscript-dir', { path: alt });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.isDefault, false);
    assert.strictEqual(JSON.parse(fs.readFileSync(process.env.MD2MIND_CONFIG_FILE, 'utf8')).deckScriptDir, alt);
    const t = await getJson('/api/files/tree?root=deckScript');
    assert.strictEqual(t.status, 200);
    assert.strictEqual(t.json.rootKind, 'deckScript');
    assert.strictEqual(t.json.root.replace(/\//g, path.sep), alt);
    r = await post('/api/config/deckscript-dir', { path: '' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.isDefault, true);
    assert.strictEqual(JSON.parse(fs.readFileSync(process.env.MD2MIND_CONFIG_FILE, 'utf8')).deckScriptDir, undefined);
  } finally { try { fs.rmSync(alt, { recursive: true, force: true }); } catch (_) {} }
  assert.strictEqual((await getJson('/api/files/tree?root=bogus')).status, 400);
});
test('deckScript 读取源脚本：md/html/pdf、穿越拒绝、缺失 404、5 MB 上限', async () => {
  const dir = path.join(TMPROOT, 'ds-src-' + Date.now());
  srcFile(dir, 'a.md', '# 底稿\r\n内容\r\n');
  srcFile(dir, 'b.html', '<h2>章</h2><p>段</p>');
  fs.writeFileSync(path.join(dir, 'c.pdf'), Buffer.from('%PDF-1.4'));
  try {
    let r = await post('/api/deckscript/read', { dir, rel: 'a.md' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.mode, 'embed');
    assert.strictEqual(r.json.text, '# 底稿\n内容');
    r = await post('/api/deckscript/read', { dir, rel: 'b.html' });
    assert.strictEqual(r.json.mode, 'embed');
    assert.match(r.json.text, /^## 章\n\n段$/);
    r = await post('/api/deckscript/read', { dir, rel: 'c.pdf' });
    assert.strictEqual(r.json.mode, 'reference');
    assert.strictEqual(r.json.text, '');
    fs.writeFileSync(path.join(dir, '..', 'ds-outside-' + path.basename(dir) + '.md'), 'outside');
    r = await post('/api/deckscript/read', { dir, rel: '../ds-outside-' + path.basename(dir) + '.md' });
    assert.strictEqual(r.status, 403);
    r = await post('/api/deckscript/read', { dir, rel: 'a.md/../b.html' });
    assert.strictEqual(r.status, 200, '目录内 a/../b 仍在目录内，允许');
    fs.rmSync(path.join(dir, '..', 'ds-outside-' + path.basename(dir) + '.md'));
    r = await post('/api/deckscript/read', { dir, rel: 'missing.md' });
    assert.strictEqual(r.status, 404);
    r = await post('/api/deckscript/read', { dir, rel: '' });
    assert.strictEqual(r.status, 403);
    fs.writeFileSync(path.join(dir, 'big.txt'), 'x'.repeat(5 * 1024 * 1024 + 1));
    r = await post('/api/deckscript/read', { dir, rel: 'big.txt' });
    assert.strictEqual(r.status, 413);
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} }
});
test('deckScript 生成：dryRun 预览、落盘到 history/b/<runId>、run 记录、exports 副本、无源不写', async () => {
  const dir = path.join(TMPROOT, 'ds-gen-' + Date.now());
  srcFile(dir, '讲座底稿.md', '# 背景\n这是全量内容脚本。\n## 方法\n方法正文');
  // 2026-12-28 第 12 批（3.2/3.3）：b 不再写工作目录，固定写 <数据目录>/vcsop/deckscript/history/b/<runId>/
  const outDir = path.join(WORK, 'deckscript', 'history', 'b');
  const runsDir = path.join(WORK, 'deckscript', 'history', 'runs');
  try {
    let r = await post('/api/deckscript/generate', { dryRun: true, scenarioId: 'academic-lecture', sources: [{ dir, rel: '讲座底稿.md' }], options: { stamp: '20260102-030405' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.dryRun, true);
    assert.strictEqual(r.json.files.length, 1);
    assert.match(r.json.files[0].name, /^讲座底稿-面向对象-academic-lecture-20260102-030405\.md$/);
    assert.match(r.json.files[0].content, /这是全量内容脚本。/);
    assert.match(r.json.files[0].content, /学术讲座/);
    assert.ok(!fs.existsSync(path.join(outDir, r.json.files[0].name)), 'dryRun 不落盘');
    r = await post('/api/deckscript/generate', { scenarioId: 'academic-lecture', sources: [{ dir, rel: '讲座底稿.md' }], options: { stamp: '20260102-030405' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.dryRun, false);
    const p1 = r.json.files[0].path.replace(/\//g, path.sep);
    assert.ok(fs.existsSync(p1));
    const runId1 = r.json.runId;
    assert.ok(runId1 && /^20260102-030405-[0-9a-f]{6}$/.test(runId1), 'runId = stamp + 6 位随机');
    assert.strictEqual(p1, path.join(outDir, runId1, r.json.files[0].name));
    assert.ok(!fs.existsSync(path.join(WORK, 'deckscript', r.json.files[0].name)), '工作目录根不再出现 b');
    const run1 = JSON.parse(fs.readFileSync(path.join(runsDir, runId1 + '.json'), 'utf8'));
    assert.strictEqual(run1.id, runId1);
    assert.strictEqual(run1.scenario.id, 'academic-lecture');
    assert.strictEqual(run1.sources[0].name, '讲座底稿.md');
    assert.match(run1.sources[0].dir, /ds-gen-/);
    assert.strictEqual(run1.outputs.length, 1);
    assert.strictEqual(run1.outputs[0].sha256.length, 64);
    assert.strictEqual(run1.c, null);
    r = await post('/api/deckscript/generate', { scenarioId: 'academic-lecture', sources: [{ dir, rel: '讲座底稿.md' }], options: { stamp: '20260102-030405' } });
    assert.strictEqual(r.json.files[0].name, '讲座底稿-面向对象-academic-lecture-20260102-030405.md', '每次生成独立文件夹，同名不冲突');
    assert.notStrictEqual(r.json.runId, runId1, '每次生成一个 runId');
    assert.ok(fs.existsSync(p1));
    r = await post('/api/deckscript/generate', { scenario: SRC_SCEN, sources: [{ dir, rel: '讲座底稿.md', mode: 'reference' }], extras: [{ rel: '讲座底稿.md', kind: 'file' }], overrides: { addendum: '补充要求' }, options: { stamp: '20260102-030406', copyToExports: true } });
    assert.strictEqual(r.status, 200);
    assert.ok(r.json.files[0].exportPath.replace(/\//g, path.sep).startsWith(path.join(WORK, 'exports', 'deckscript') + path.sep));
    assert.ok(fs.existsSync(r.json.files[0].exportPath.replace(/\//g, path.sep)));
    assert.match(fs.readFileSync(r.json.files[0].path.replace(/\//g, path.sep), 'utf8'), /补充要求/);
    const run3 = JSON.parse(fs.readFileSync(path.join(runsDir, r.json.runId + '.json'), 'utf8'));
    assert.deepStrictEqual(run3.overrides, ['addendum'], '本次覆盖摘要');
    assert.deepStrictEqual(run3.rawOverrides, { addendum: '补充要求' }, '覆盖原值（复用本次配置）');
    assert.strictEqual(run3.options.copyToExports, true);
    assert.ok(run3.outputs[0].exportPath.startsWith('exports/deckscript/'));
    r = await post('/api/deckscript/generate', { scenarioId: 'academic-lecture', sources: [] });
    assert.ok(r.json.diagnostics.some(d => d.code === 'NO_SOURCE'));
    assert.strictEqual(r.json.blocked, true);
    assert.deepStrictEqual(r.json.files, [], '有阻断诊断时不返回文件');
    r = await post('/api/deckscript/generate', { scenarioId: 'nope', sources: [] });
    assert.strictEqual(r.status, 404);
    r = await post('/api/deckscript/generate', { scenarioId: 'academic-lecture', sources: [{ dir, rel: '讲座底稿.md', mode: 'embed' }] });
    assert.strictEqual(r.status, 200, '未指定 stamp 时自动取当前时间');
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} }
});
test('deckScript 选择文件夹接口：缺少请求头拒绝', async () => {
  const r = await post('/api/dialog/open-folder', {}, {});
  assert.strictEqual(r.status, 403);
  const r2 = await fetch(base + '/api/dialog/open-folder', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' }, body: '{}' });
  assert.strictEqual(r2.status, 403);
});
test('deckScript 纯函数导出：readDeckSource / scenario 函数在 _internal 中', () => {
  for (const k of ['deckscriptRoot', 'scenarioRoot', 'buildScenarioCatalog', 'saveScenario', 'duplicateScenario', 'resetScenario', 'readScenarioConfig', 'saveScenarioConfig', 'readDeckSource', 'DeckScriptGen']) assert.ok(I[k], k);
  assert.strictEqual(I.scenarioRoot(), path.join(WORK, 'deckscript', 'scenarios'));
});

// ---------- 页面装配（P1：入口 + 浮层 + 设置块 + 构建清单） ----------
test('deckScript 主页面：工具栏按钮在 Table 视图与保存之间，浮层懒加载 deckscript.html', () => {
  const html = read('index.html');
  const iTable = html.indexOf('id="tableViewBtn"');
  const iDeck = html.indexOf('id="deckScriptBtn"');
  const iSave = html.indexOf('id="saveBtn"');
  assert.ok(iTable > 0 && iDeck > iTable && iSave > iDeck, '按钮顺序');
  assert.match(html.slice(iDeck - 200, iDeck + 400), /assets\/icon-deck\.png/);
  assert.match(html, /id="deckscriptOverlay"[\s\S]{0,400}id="deckscriptIframe" data-src="deckscript\.html"/);
  const panel = read('src/pages/main/deckscriptPanel.js');
  assert.match(panel, /'deckscriptIframe'/);
  assert.match(panel, /DECKSCRIPT_CLOSE/);
  // 2026-12-27 第 8 轮批次 4（B2）：DeckScript 面板改为懒加载——index.js 不再静态 import，改由 panelRegistry.js 动态加载
  assert.doesNotMatch(read('src/pages/main/index.js'), /import '\.\/deckscriptPanel\.js';/);
  assert.match(read('src/pages/main/panelRegistry.js'), /import\('\.\/deckscriptPanel\.js'\)/);
  assert.match(read('src/pages/main/panelRegistry.js'), /deckscript: \{ button: 'deckScriptBtn'/);
  assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'icon-deck.png')));
});
test('deckScript 设置：面向对象脚本工作目录 + 场景库分组&标签', () => {
  const html = read('index.html');
  for (const id of ['settingsDeckScriptDir', 'settingsScenarioConfig']) assert.match(html, new RegExp('id="' + id + '"'), id);
  const iOpt = html.indexOf('id="settingsOptTreeConfig"');
  const iDs = html.indexOf('id="settingsDeckScriptDir"');
  const iFw = html.indexOf('id="settingsFrameworkConfig"');
  const iLib = html.indexOf('id="settingsLibraryConfig"');
  const iSc = html.indexOf('id="settingsScenarioConfig"');
  assert.ok(iOpt > 0 && iDs > iOpt && iFw > iDs, '工作目录块位于 Optimization 工作目录与框架分组&标签之间');
  assert.ok(iLib > 0 && iSc > iLib, '场景库分组&标签位于 Library 分组&标签下方');
  const settings = read('src/pages/main/settings.js');
  assert.match(settings, /\/api\/config\/deckscript-dir/);
  // 2026-12-27 第 8 轮批次 4（B1）：scenarioConfig 改为切到“配置”页签才加载（settingsLazy.js）
  assert.doesNotMatch(settings, /import [^;]*from '\.\/scenarioConfig\.js'/);
  assert.match(read('src/pages/main/settingsLazy.js'), /import\('\.\/scenarioConfig\.js'\)/);
  const sc = read('src/pages/main/scenarioConfig.js');
  assert.match(sc, /\/api\/deckscript\/config/);
  assert.match(sc, /SCENARIO_CONFIG_UPDATED/);
});
test('deckScript 页面与构建清单：deckscript.html、vite、构建脚本、package files', () => {
  const html = read('deckscript.html');
  for (const id of ['dsTabs', 'dsTabEditor', 'dsTabLibrary', 'dsTree', 'dsSelectedList', 'dsPath', 'dsOpen', 'dsRefresh', 'dsSetDefault', 'dsStatus', 'dsGenerate', 'dsCancel', 'dsPreview']) assert.match(html, new RegExp('id="' + id + '"'), id);
  assert.match(html, /styles\/deckscript\.css/);
  assert.match(html, /type="module" src="\.\/src\/pages\/deckscript\/index\.js"/);
  assert.match(html, /生成Deck（面向对象内容提示词）/);
  assert.match(read('vite.config.mjs'), /deckscript:\s*page\('deckscript\.html'\)/);
  const bf = read('scripts/build-frontend.js');
  assert.match(bf, /deckscript\.html/);
  assert.match(bf, /js\/deckscript-generate\.js/);
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.files.includes('deckscript.html'));
  assert.ok(pkg.files.includes('js/deckscript-generate.js') || pkg.files.includes('js/') || pkg.files.includes('js') || pkg.files.includes('js/**'), '生成器随包发布');
});
// 2026-12-27 批次 3（③ M2）：b 头部 VCSOP 版本、第 8 节“文末生成信息”、合并指令保留附录 D
// 2026-12-28 第 11 批（4C）：附录 D 草案删除“指定模型”，上游只引用“实际模型 / 生成日期”
test('批次3 M2 + 第 11 批 4C：面向对象内容提示词 b 头部写 VCSOP 版本，第 8 节要求附录 D（无“指定模型”），合并指令只保留一份附录 D', () => {
  const r = G.buildPrompt({ scenario: SRC_SCEN, toolVersion: '1.0.33', modelHint: 'Claude Sonnet 4.5',
    sources: [{ name: 'a.md', mode: 'embed', text: '# 一\n\n正文\n\n# 二\n\n更多正文', ext: '.md' }], options: { stamp: 'g1' } });
  const md = r.files[0].content;
  assert.equal(r.toolVersion, '1.0.33');
  assert.ok(md.includes('；VCSOP 版本：1.0.33；场景：'), '头部保留原“由 VCSOP DeckScript 生成于”并追加版本');
  const i7 = md.indexOf('## 7. 自检清单');
  const i8 = md.indexOf('## 8. 文末生成信息（必须附加，不属于正文）');
  assert.ok(i7 > 0 && i8 > i7, '第 8 节在自检清单之后');
  assert.ok(md.slice(i7, i8).includes('文末附录 D 已追加'), '自检清单含附录 D 项');
  assert.ok(md.includes('## 附录 D：生成信息（VCSOP 追溯用）'));
  assert.ok(!md.includes('- 指定模型：'), '4C：b 的附录 D 不再写“指定模型”（传了 modelHint 也不写）');
  assert.equal(r.modelHint, undefined);
  assert.deepEqual(r.overrides, [], '2A：未传覆盖时 overrides 为空');
  assert.ok(md.includes('> 本次覆盖：无（全部用场景默认）'), '2A：b 头部写“本次覆盖”');
  assert.ok(md.includes('- 提示词：' + r.files[0].name + '，由 VCSOP 1.0.33 生成于'));
  assert.ok(md.includes('- 上游：<第 3 节 a 末尾'), 'Q5 A：a 的附录 D 只在“上游”里引用');
  assert.ok(md.includes('第 3 节 a 末尾若有“附录 D：生成信息”，它不是正文'));
  const dflt = G.buildPrompt({ scenario: SRC_SCEN, sources: [{ name: 'a.md', mode: 'embed', text: '# x', ext: '.md' }], options: { stamp: 'g2' } });
  assert.ok(dflt.files[0].content.includes('；VCSOP 版本：未知；') && !dflt.files[0].content.includes('指定模型：'));
  const clean = G.buildPrompt({ scenario: SRC_SCEN, toolVersion: 'a\r\nb', modelHint: 'x'.repeat(200),
    sources: [{ name: 'a.md', mode: 'embed', text: '# x', ext: '.md' }], options: { stamp: 'g3' } });
  assert.equal(clean.toolVersion, 'a b');
  const sp = G.buildPrompt({ scenario: SRC_SCEN, sources: [{ name: 'a.md', mode: 'embed', text: '# 一\n' + '长'.repeat(40000) + '\n# 二\n' + '短'.repeat(5000), ext: '.md' }], options: { stamp: 'g4', maxChars: 30000 } });
  const asm = sp.files.find(f => f.assemble);
  assert.ok(asm, '超长拆分产生合并指令');
  assert.ok(asm.content.includes('- 文末只保留一份附录 D：合并时列出各片段实际使用的模型'));
  const parts = sp.files.filter(f => f.part > 0);
  assert.ok(parts.every(f => f.content.includes('- 提示词：' + f.name + '，由 VCSOP')), '每份 part 写自己的文件名');
});
