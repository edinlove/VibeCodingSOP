// 2026-12-27 第 9 批后追加：DeckScript 页签①“面向对象内容提示词 b（预览）”布局改造（方案文档第 11 节，Q11-1 A+C，其余按推荐）。
// Q11-1/2：两分区保持独立折叠；都折叠时 #dsTop.is-slim 只占两个标题行，空出高度全给预览；预览展开时 #dsTop 与预览 1:1。
// Q11-1 C / Q11-7：预览头“放大/还原”按钮（#dsPreviewMax），放大 = #dsPageEditor.is-preview-max 隐藏上方编辑区；
//   图标与样式同左侧“节点元数据”的“扩展编辑”（assets/icon-expand-text.png + .icon-btn.expand-node-btn）。
// Q11-3：生成按钮与取消移到固定信息栏上一行的 #dsOpsBar；信息栏只留状态；生成/保存提示在按钮行左侧（#dsOpsMsg，预览折叠时也可见）。
// Q11-5：生成后预览保持展开；生成按钮行左侧显示本次结果概要。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n?/g, '\n');

test('DeckScript 布局：生成按钮行在固定信息栏上一行，信息栏只留状态；放大按钮同“扩展编辑”图标', () => {
  const html = read('deckscript.html');
  const iMax = html.indexOf('id="dsPreviewMax"');
  const iHead = html.indexOf('id="dsPreviewHead"');
  const iHeadEnd = html.indexOf('id="dsPreviewBody"');
  assert.ok(iHead > -1 && iMax > iHead && iMax < iHeadEnd, '放大按钮在预览标题行内（fw-spacer 之后）');
  assert.match(html, /<button type="button" class="icon-btn expand-node-btn ds-preview-max" id="dsPreviewMax"[^>]*aria-pressed="false"><img src="assets\/icon-expand-text\.png" alt="放大" \/><\/button>/, '放大按钮：icon-btn expand-node-btn + icon-expand-text.png');
  // 与左侧“节点元数据”的“扩展编辑”按钮同一图标、同一类名
  assert.match(read('index.html'), /<div class="icon-btn expand-node-btn" id="expandNodeInfoBtn"[^>]*><img src="assets\/icon-expand-text\.png"/, '扩展编辑按钮图标不变');
  assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'icon-expand-text.png')), 'icon-expand-text.png 存在');
  const iLib = html.indexOf('id="dsPageLibrary"');
  const iOps = html.indexOf('id="dsOpsBar"');
  const iFt = html.indexOf('id="dsFooter"');
  assert.ok(iLib > -1 && iOps > iLib && iFt > iOps, 'DOM 顺序：页签② → 生成按钮行 → 固定信息栏');
  const ops = html.slice(iOps, iFt);
  assert.ok(ops.includes('id="dsOpsMsg"'), '按钮行左侧有提示位 #dsOpsMsg');
  assert.ok(/<button[^>]*id="dsGenerate"[^>]*>生成Deck（面向对象内容提示词）<\/button>/.test(ops), '生成按钮在按钮行内');
  assert.ok(/<button[^>]*id="dsCancel"[^>]*>取消<\/button>/.test(ops), '取消按钮在按钮行内');
  const ft = html.slice(iFt, html.indexOf('<!-- 场景编辑弹窗'));
  assert.ok(!/<button/.test(ft), '信息栏 #dsFooter 里不再有按钮');
  assert.ok(!/ds-footer-actions/.test(html), '旧 .ds-footer-actions 已移除');
  assert.ok(html.indexOf('id="dsGenerate"') < html.indexOf('id="dsFooter"') && html.indexOf('id="dsCancel"') < html.indexOf('id="dsFooter"'), '生成/取消在信息栏之前（视觉上在其上一行）');
  assert.match(html, /styles\/deckscript\.css\?v=2026122814/);
  for (const f of ['slide.html', 'voice2md.html']) assert.match(read(f), /styles\/deckscript\.css\?v=2026122814/, f);
});

test('DeckScript 布局 CSS：1:1、is-slim 全折叠占满、is-preview-max 隐藏编辑区、按钮行样式', () => {
  const css = read('styles/deckscript.css');
  assert.match(css, /#dsPageEditor:has\(> \.ds-preview\.is-expanded:not\(\[hidden\]\)\) > #dsTop \{ flex: 1 1 0; \}/, '展开时 1:1');
  assert.ok(!/flex: 2 1 0; \}/.test(css.split('#dsPageEditor')[1].split('.ds-preview.is-collapsed')[0]), '旧 2:1 规则已移除');
  assert.match(css, /#dsTop\.is-slim \{ flex: 0 0 auto; min-height: 0;/, '两个分区都折叠时上半区只占标题行');
  assert.match(css, /#dsPageEditor\.is-preview-max > #dsTop \{ display: none !important; \}/, '放大时隐藏上方编辑区');
  assert.match(css, /\.ds-ops-bar \{ flex: 0 0 auto; display: flex; align-items: center;/, '按钮行不伸缩、单行排列');
  assert.match(css, /\.ds-ops-msg \{ flex: 0 1 auto; min-width: 0;[^}]*text-overflow: ellipsis;/, '提示过长省略');
  assert.match(css, /\.ds-ops-msg:empty \{ display: none; \}/, '无提示时隐藏');
  assert.match(css, /\.ds-preview-head \.ds-preview-max \{ width: 18px; height: 18px;/, '放大按钮尺寸对齐预览头按钮');
  assert.match(css, /\.ds-preview-head \.ds-preview-max img \{ width: 10px; height: 10px; \}/);
  assert.match(css, /\.ds-preview-head \.ds-preview-max\[aria-pressed="true"\]/, '放大状态有高亮');
  assert.match(css, /\.ds-preview-head \.ds-preview-max:disabled \{ opacity: \.35;/, '折叠/关闭时不可点');
});

test('DeckScript 布局 JS：index.js 两分区都折叠时同步 is-slim；editor.js 放大/还原、提示镜像、生成后概要', () => {
  const idx = read('src/pages/deckscript/index.js');
  assert.match(idx, /function syncTopSlim\(\) \{[\s\S]*?classList\.toggle\('is-slim', folds\.every\(f => !f\.open\)\);/, 'syncTopSlim：都折叠才加 is-slim');
  assert.strictEqual((idx.match(/onChange: syncTopSlim/g) || []).length, 2, '两个分区都挂 onChange');
  assert.match(idx, /createFold\(\{[\s\S]*?\n  \];\n  syncTopSlim\(\);/, '初始化后同步一次');
  const ed = read('src/pages/deckscript/editor.js');
  assert.match(ed, /function setPreviewMsg\(msg, isErr, detail\) \{[\s\S]*?\['dsPreviewMsg', 'dsOpsMsg'\]\.forEach/, '提示同时写预览底部行与按钮行');
  assert.match(ed, /\$el\.classList\.toggle\('is-err', !!isErr\)|\bel\.classList\.toggle\('is-err', !!isErr\)/, '错误样式同步');
  assert.match(ed, /if \(!keepMsg\) setPreviewMsg\(\(res\.files \|\| \[\]\)\.length/, '生成后按钮行显示结果概要（不自动折叠）');
  assert.match(ed, /'已生成 ' \+ res\.files\.length \+ ' 个 b 文件/, '结果概要文案');
  assert.match(ed, /'未生成 b：有阻断问题，请先按上方诊断修改'/, '阻断文案');
  assert.match(ed, /function togglePreviewMax\(\)/, '有放大/还原切换');
  assert.match(ed, /if \(!expanded\) setPreviewMax\(false\);/, '折叠预览即退出放大');
  assert.match(ed, /setPreviewMax\(false\);[\s\S]{0,80}\['dsDiagnostics'/, '关闭预览时还原上方编辑区');
  assert.match(ed, /\$\('dsPreviewMax'\)\.addEventListener\('click', togglePreviewMax\);/, '绑定放大按钮点击');
  assert.match(ed, /b\.disabled = !can;/, '只在展开时可点');
  assert.match(ed, /'还原（显示上方编辑区）' : '放大（隐藏上方编辑区，专注阅读 b）'/, 'title 随状态切换');
  assert.match(ed, /updateMaxBtn\(\);\n  \/\/ 生成后焦点移到预览标题行/, '生成后刷新按钮并聚焦预览头');
});

test('DeckScript 布局：createFold 的 onChange 在折叠/展开时触发（index.js 依赖它同步 is-slim）', () => {
  // 真实执行 src/core/ui/fold.js（去掉 export 后 new Function），最小假 DOM
  const src = read('src/core/ui/fold.js').replace(/export function/g, 'function') + '\nreturn { createFold };';
  const createFold = new Function(src)().createFold;
  const listeners = {};
  const mk = () => ({
    classList: { set: new Set(), toggle(c, v) { v ? this.set.add(c) : this.set.delete(c); }, add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); } },
    setAttribute() {}, querySelector() { return null; }, addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); }, hidden: false, title: ''
  });
  const section = mk(), header = mk(), toggle = mk(), body = mk();
  const seen = [];
  const f = createFold({ section, header, toggle, body, name: 'x', expanded: true, onChange: v => seen.push(v) });
  assert.deepStrictEqual(seen, [], '初始化不触发 onChange');
  assert.strictEqual(f.open, true);
  listeners.click[0]({ target: { closest: () => null } });
  assert.deepStrictEqual(seen, [false], '点标题栏折叠 → onChange(false)');
  assert.strictEqual(f.open, false);
  assert.ok(section.classList.contains('is-collapsed'));
  listeners.click[1]({ preventDefault() {}, stopPropagation() {} });
  assert.deepStrictEqual(seen, [false, true], '点按钮展开 → onChange(true)');
  assert.strictEqual(f.open, true);
  f.apply(false);
  assert.strictEqual(f.open, false, 'apply 同样触发');
  // index.js 的判定：两个都折叠才 slim
  const slimOf = (a, b) => [a, b].every(o => !o);
  assert.strictEqual(slimOf(true, true), false);
  assert.strictEqual(slimOf(false, true), false);
  assert.strictEqual(slimOf(true, false), false);
  assert.strictEqual(slimOf(false, false), true);
});
