// 2026-12-28 第 11 批：DeckScript 配置区（4C 删除“目标模型” + 2A 16 项统一覆盖 + 3A 场景包选择）。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n?/g, '\n');
const G = require(path.join(ROOT, 'js', 'deckscript-generate.js'));

const SCEN = {
  id: 'talk', name: '学术讲座',
  audience: { roles: '研究生', concerns: ['方法', '结论'] }, purpose: { goal: '介绍方法', outcome: '会复现' },
  questions: ['为什么', '怎么做'], narrative: ['背景', '方法'], focus: ['方法'], condense: ['细节'], omit: ['致谢'], keep: ['数字'],
  mustInclude: ['方法比较'], mustExclude: ['商业广告'], evidence: ['数据'], highlight: ['对比'], checks: ['术语一致']
};
function build(overrides, opts) {
  const r = G.buildPrompt(Object.assign({ scenario: SCEN, overrides, sources: [{ name: 'a.md', mode: 'embed', text: '# 一\n\n正文', ext: '.md' }], options: { stamp: 't1' } }, opts || {}));
  return { r, md: r.files[0].content };
}
const pick = (md, re) => (re.exec(md) || [''])[0];

// ---------- 4C：删除“目标模型” ----------
test('4C：src/core/modelHint.js 已删除；服务端 / 前端都不再传 modelHint；调用记录不再写“目标模型”', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'src/core/modelHint.js')), 'Q21 A：modelHint.js 删除');
  const srv = read('hosts/server.js');
  assert.match(srv, /const built = DeckScriptGen\.buildPrompt\(\{ scenario, overrides: data\.overrides, sources, extras, options,\s*\n\s*toolVersion: readAppVersion\(\) \}\);/);
  assert.ok(!/data\.modelHint/.test(srv.replace(/\/\/.*$/gm, '')), 'generate / llm chat 不再读 data.modelHint');
  const jobs = read('voice2md/llm-jobs.js').replace(/\/\/.*$/gm, '');
  assert.ok(!/modelHint/.test(jobs), 'llm-jobs 无 modelHint');
  assert.match(jobs, /L\.push\('- 工具：VCSOP ' \+ \(job\.toolVersion \|\| '未知'\)\)/);
  const st = read('src/pages/slide/state.js');
  assert.match(st, /g\.specified\) return g\.specified \+ '（旧记录“指定模型”）'/, '旧 c 的“指定模型”只作旧记录附注');
  assert.match(st, /指定模型（旧版提示词残留/);
  const cfg = read('src/pages/slide/config.js');
  assert.match(cfg, /g\.specified && !g\.actual \? '旧记录“指定模型” ' \+ g\.specified/);
  // 两处附录 D 草案（deck-framework / deckscript-generate）都不再写“指定模型”，字段一致
  const D = require(path.join(ROOT, 'js', 'deck-framework.js'));
  const a = D.generationInfoDraft({ promptFile: 'p.md', toolVersion: '1.0.34', generatedAt: 'x' }).split('\n');
  const b = build({}, { toolVersion: '1.0.34' }).md.split('\n');
  const draftOf = L => { const i = L.findIndex(l => l.startsWith('## 附录 D：生成信息')); return L.slice(i + 1, i + 5); };
  const key = l => (/^- ([^：]+)：/.exec(l) || [])[1];
  assert.deepEqual(draftOf(a).map(key), ['实际模型', '生成日期', '提示词', '上游']);
  assert.deepEqual(draftOf(b).map(key), ['实际模型', '生成日期', '提示词', '上游']);
  assert.ok(!draftOf(b).some(l => l.includes('指定模型：')));
});

// ---------- 2A：16 项统一覆盖（键存在即用；留空 = 本次“无”） ----------
test('2A：POLICY_KEYS / OV_LABELS 与前端 state.js POLICY_GROUPS 一致（16 项，三组）', () => {
  assert.equal(G.POLICY_KEYS.length, 16);
  assert.deepEqual(G.POLICY_KEYS, ['audience', 'concerns', 'purpose', 'outcome', 'narrative', 'focus', 'condense', 'omit', 'keep', 'addendum', 'mustInclude', 'mustExclude', 'questions', 'evidence', 'highlight', 'checks']);
  const st = read('src/pages/deckscript/state.js');
  const labels = (/\{\s*audience: '受众'[\s\S]*?checks: '自检清单' \}/.exec(st) || [])[0];
  assert.ok(labels, 'state.js OV_LABELS');
  for (const k of G.POLICY_KEYS) assert.ok(labels.includes(k + ': '), 'OV_LABELS 缺 ' + k);
  for (const k of G.POLICY_KEYS) assert.ok(new RegExp("key: '" + k + "'").test(st), 'POLICY_GROUPS 缺 ' + k);
  assert.match(st, /export const POLICY_GROUPS = \[\s*\{ id: 'aud', label: '受众与目的'/);
  assert.match(st, /\{ id: 'trim', label: '裁剪策略'/);
  assert.match(st, /\{ id: 'req', label: '要求与自检'/);
  assert.match(st, /export const POLICY_TEXT_KEYS = /);
  assert.match(st, /export function scenarioDefault\(sc, key\)/);
});

test('2A：不勾覆盖 = 场景默认；勾上留空 = 本次“无”（受众 / 期望结果 / 必须排除 / 自检清单）', () => {
  const base = build({});
  assert.equal(pick(base.md, /^- 受众：.*$/m), '- 受众：研究生');
  assert.ok(base.md.includes('- 期望结果：会复现'));
  assert.ok(base.md.includes('必须排除：\n- 商业广告'));
  assert.ok(base.md.includes('- [ ] 术语一致'));
  assert.equal(pick(base.md, /^> 本次覆盖：.*$/m), '> 本次覆盖：无（全部用场景默认）');
  assert.deepEqual(base.r.overrides, []);
  const ov = build({ audience: '', outcome: '', mustExclude: [], checks: '' });
  assert.equal(pick(ov.md, /^- 受众：.*$/m), '- 受众：（未填写，请按场景默认受众）', '空字符串也算覆盖 → 不回退到场景受众');
  assert.ok(ov.r.diagnostics.some(d => d.code === 'NO_AUDIENCE' && d.severity === 'warn'));
  assert.ok(!ov.md.includes('- 期望结果：'), '空覆盖不写期望结果行');
  assert.ok(ov.md.includes('必须排除：\n- 无'));
  assert.ok(!ov.md.includes('- [ ] 术语一致'), '自检清单覆盖为空 → 只剩通用项');
  assert.deepEqual(ov.r.overrides, ['audience', 'outcome', 'mustExclude', 'checks']);
  assert.equal(pick(ov.md, /^> 本次覆盖：.*$/m), '> 本次覆盖：受众、期望结果、必须排除、自检清单');
  // 显式 null 视同未传（按场景默认）
  const nl = build({ concerns: null });
  assert.deepEqual(nl.r.overrides, []);
  assert.ok(nl.md.includes('- 方法\n- 结论'), '关注点默认');
});

test('2A：受众 / 目的 / 关注点 / 主线 / 补充说明覆盖生效；必须包含“每行一项”（不按顿号拆）', () => {
  const { r, md } = build({
    audience: '企业研发负责人', purpose: '申请立项', concerns: '预算\n排期', narrative: ['背景', '问题', '方案'],
    mustInclude: '方法与数据、对比实验', addendum: '控制 20 分钟'
  });
  assert.ok(md.includes('- 受众：企业研发负责人'));
  assert.ok(md.includes('- 目的：申请立项'));
  const i2 = md.indexOf('## 2. 受众与目的'), i3 = md.indexOf('## 3. 全量内容脚本');
  const sec2 = md.slice(i2, i3);
  assert.ok(sec2.includes('- 预算\n- 排期'), '关注点每行一项');
  assert.ok(md.includes('1. 背景\n2. 问题\n3. 方案'), '主线覆盖：逐项数组保留顺序');
  assert.ok(md.includes('必须包含：\n- 方法与数据、对比实验'), '单字符串必须包含：顿号与逗号不拆分');
  assert.ok(md.includes('### 4.9 补充说明\n\n控制 20 分钟'));
  assert.deepEqual(r.overrides.sort(), ['addendum', 'audience', 'concerns', 'mustInclude', 'narrative', 'purpose'].sort());
});

test('2A：buildRequest 单行项传字符串、列表项传每行一项的数组（editor.js）', () => {
  const ed = read('src/pages/deckscript/editor.js');
  assert.match(ed, /ov\[f\.key\] = POLICY_TEXT_KEYS\.includes\(f\.key\) \? s : splitLines\(s\);/);
  assert.ok(!/if \(v\('dsAudience'\)\) ov\.audience/.test(ed), '旧的非空才覆盖已删除');
  assert.ok(!/body\.modelHint/.test(ed));
  assert.ok(!/\$\(id\)\.addEventListener\('change', updateGenStats\)/.test(ed) || !/\[[^\]]*'dsAudience'/.test(ed), 'initEditor 不再监听已删除的输入框');
  const html = read('deckscript.html');
  for (const id of ['dsAudience', 'dsPurpose', 'dsMustInclude', 'dsMustExclude', 'dsAddendum', 'dsScenarioSelect', 'dsModelHint']) assert.ok(!html.includes('id="' + id + '"'), 'deckscript.html 不应再有 #' + id);
  assert.match(html, /内容策略（场景默认 \+ 本次覆盖）/);
  assert.match(html, /留空 = 本次“无”/);
});

test('2A：切换场景有覆盖 → 确认后清除；编辑 / 重置当前场景、换目录、刷新 → 保留覆盖', () => {
  const ed = read('src/pages/deckscript/editor.js');
  assert.match(ed, /if \(next !== S\.scenarioId && n && !opts\.keepOv\) \{/);
  assert.match(ed, /window\.confirm\('切换为「' \+ nx\.name \+ '」将清除本次 ' \+ n \+ ' 项内容覆盖/);
  assert.match(ed, /if \(!ok\) \{ renderScenarioOptions\(\); return false; \}/);
  assert.match(ed, /export function useScenario\(id, opts\)/);
  const lib = read('src/pages/deckscript/library.js');
  assert.match(lib, /function keepCurrentOverrides\(sc, quiet\) \{[\s\S]*useScenario\(S\.scenarioId, \{ keepOv: true \}\);[\s\S]*return n;/);
  assert.equal((lib.match(/keepCurrentOverrides\(/g) || []).length, 5, '定义 / postScenario / 卡片 reset / saveEdit / resetFromEdit');
  assert.match(lib, /const kept = keepCurrentOverrides\(r\.scenario, true\);/);
  assert.match(lib, /本次 ' \+ kept \+ ' 项覆盖已保留/);
  assert.match(read('src/pages/deckscript/index.js'), /if \(S\.scenarioId\) useScenario\(S\.scenarioId, \{ keepOv: true \}\);/);
  assert.match(read('src/pages/deckscript/index.js'), /if \(!useScenario\(id\)\) return;/);
  const st = read('src/pages/deckscript/editor.js');
  assert.match(st, /sc\.textContent = \(S\.scenarioId \? \(\(currentScenario\(\) \|\| \{\}\)\.name \|\| S\.scenarioId\) : '自定义'\) \+ \(n \? '（覆盖 ' \+ n \+ '）' : ''\)/);
  // CDP 发现：勾选覆盖时组头“覆盖 N”就地更新；清除覆盖时选择列表的“覆盖 N”徽标同时刷新
  assert.match(st, /updateGroupBadge\(card\);/);
  assert.match(st, /function updateGroupBadge\(card\) \{[\s\S]*'覆盖 ' \+ n;/);
  assert.match(st, /export function clearOverrides\(quiet\) \{[\s\S]*renderDetail\(\);\n[\s\S]{0,200}renderScenarioOptions\(\);/);
  // 场景包/保存信息悬停 Toast 是多行文本：默认 nowrap 改为 pre-line，并允许长文件名和路径自然换行
  assert.match(read('styles/deckscript.css'), /#toastMsg\{white-space:pre-line;max-width:min\(720px,90vw\);text-align:left;overflow-wrap:anywhere;word-break:break-word\}/);
});

// ---------- 3A：场景包选择 ----------
test('3A：deckscript.html 场景包选择（筛选栏 + 单选列表 + 当前场景摘要），删除“场景”下拉', () => {
  const html = read('deckscript.html');
  assert.match(html, /<div class="ds-sp" id="dsScenarioPicker">/);
  for (const id of ['dsSpGroup', 'dsSpTag', 'dsSpSearch', 'dsSpFav', 'dsSpDisabled', 'dsSpCount', 'dsSpList', 'dsScenarioUseLib', 'dsScenarioDetail']) assert.ok(html.includes('id="' + id + '"'), '#' + id);
  assert.match(html, /<div class="ds-sp-list" id="dsSpList" role="radiogroup"/);
  assert.ok(html.indexOf('id="dsScenarioPicker"') < html.indexOf('id="dsScenarioDetail"'), '选择列表在摘要之前');
  assert.ok(html.indexOf('id="dsScenarioDetail"') < html.indexOf('id="dsSourceList"'), '摘要在选择列表与源文件之间');
  const ed = read('src/pages/deckscript/editor.js');
  assert.match(ed, /export function filterScenarioList\(list, f\) \{/);
  assert.match(ed, /\(b\.favorite - a\.favorite\) \|\| String\(a\.name\)\.localeCompare\(String\(b\.name\), 'zh-CN'\)/, '常用置顶');
  assert.match(ed, /自定义（不套用场景）/);
  assert.match(ed, /id = "dsClearOv"|id="dsClearOv"/);
  assert.match(ed, /window\.dispatchEvent\(new CustomEvent\('ds:edit-scenario', \{ detail: \{ id: sc\.id \} \}\)\)/);
  assert.match(read('src/pages/deckscript/library.js'), /window\.addEventListener\('ds:edit-scenario'/);
  assert.match(ed, /hoverT = setTimeout\(\(\) => \{ hoverTip = tip; toast\(tip, 5200\); \}, 350\);/, '悬停 350 ms 显示 Toast');
  assert.match(ed, /data-tip="' \+ esc\(scenarioTip\(sc\)\) \+ '"/);
  const css = read('styles/deckscript.css');
  assert.match(css, /\.ds-sp-row\.is-on \{ background: #26415e;/);
  assert.match(css, /\.ds-sp-list \{[^}]*max-height: 196px;[^}]*overflow-y: auto;/);
  assert.match(css, /\.ds-pg-head \{ display: flex;/);
  assert.ok(!/\.ds-model-custom\s*\{/.test(css), '目标模型样式已删除');
  assert.ok(!/\.opt-model-hint\s*[{ ]/.test(read('styles/prompt-optimization.css')), 'Prompt 页目标模型样式已删除');
});
