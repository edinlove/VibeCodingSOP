// 布局B（L 阶段）：用最小 DOM 桩执行真实 layout.js 模块体；不是浏览器视觉布局测量。
// P2/D2-A：模板配置与 Deck 规则合并为 librarySection，内部两个子页签（各自独立状态）。
// L：固定宽区（工作目录 40 / Library 60，不设断点）、默认只展开元数据、生成按钮回到各自子页签操作条。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Element {
  constructor(owner, id = '') {
    this.owner = owner; this.id = id; this.className = ''; this.handlers = {}; this.attrs = {}; this.hidden = false;
    this.classList = {
      toggle: (name, on) => {
        const classes = new Set(this.className.split(/\s+/).filter(Boolean));
        if (on) classes.add(name); else classes.delete(name);
        this.className = [...classes].join(' ');
      },
      add: name => this.classList.toggle(name, true),
      contains: name => this.className.split(/\s+/).includes(name)
    };
  }
  addEventListener(type, cb) { (this.handlers[type] ||= []).push(cb); }
  dispatch(type, extra = {}) { for (const cb of this.handlers[type] || []) cb({ target: this, preventDefault() {}, stopPropagation() {}, ...extra }); }
  click() { this.dispatch('click'); }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  querySelector(sel) { return sel === 'img' ? this.img || null : null; }
}

function harness() {
  const byId = new Map();
  const doc = { byId, getElementById(id) { return byId.get(id) || null; } };
  const sections = [
    ['metadataSection', 'metadataHeader', 'metadataBody', '元数据整合'],
    ['workspaceSection', 'workspaceHeader', 'workspaceBody', '工作目录配置'],
    ['librarySection', 'libraryHeader', 'libraryBody', 'Library 模板与 Deck 规则']
  ];
  const rows = sections.map(([id, headerId, bodyId]) => {
    const section = new Element(doc, id); section.className = 'opt-section opt-collapsible';
    const header = new Element(doc, headerId);
    const body = new Element(doc, bodyId);
    const toggle = new Element(doc, id + 'Toggle'); toggle.className = 'opt-icon-btn opt-section-toggle';
    const img = new Element(doc); toggle.img = img;
    for (const el of [section, header, body, toggle]) byId.set(el.id, el);
    return { section, header, body, toggle, img };
  });
  return { doc, rows };
}

function loadLayout(context) {
  const source = fs.readFileSync(path.join(__dirname, '../src/pages/prompt-optimization/layout.js'), 'utf8')
    .replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
  vm.runInNewContext(source, context);
  return { init: context.initOptimizationLayout, tabs: context.initLibraryTabs, expand: context.expandSection, showTab: context.showLibraryTab };
}

function assertCollapsed(row) {
  assert.ok(row.section.classList.contains('is-collapsed'));
  assert.equal(row.body.hidden, true);
  assert.equal(row.toggle.attrs['aria-expanded'], 'false');
  assert.match(row.toggle.attrs['aria-label'], /^展开/);
  assert.match(row.img.src, /expand-down\.png$/);
}
function assertExpanded(row) {
  assert.equal(row.body.hidden, false);
  assert.equal(row.toggle.attrs['aria-expanded'], 'true');
  assert.match(row.toggle.attrs['aria-label'], /^折叠/);
  assert.match(row.img.src, /expand-up\.png$/);
}

test('布局B：默认只展开“元数据整合”，标题栏点击折叠/展开，图标和 aria 同步', () => {
  const { doc, rows } = harness();
  const init = loadLayout({ console }).init;
  assert.equal(init(doc), 3);
  assertExpanded(rows[0]);
  for (const row of rows.slice(1)) assertCollapsed(row);
  for (const { section } of rows) assert.ok(section.classList.contains('layout-ready'));
  const { section, header, body, toggle, img } = rows[1];
  header.click();
  assertExpanded({ section, body, toggle, img });
  assert.ok(!section.classList.contains('is-collapsed'));
  header.click();
  assertCollapsed({ section, body, toggle, img });
  const first = rows[0];
  first.header.click();
  assertCollapsed(first);
  first.header.click();
  assertExpanded(first);
});

test('布局B：标题栏操作按钮不触发折叠；键盘/折叠按钮可用；重新打开恢复默认；expandSection/showLibraryTab 只改显示', () => {
  const { doc, rows } = harness();
  const lib = loadLayout({ console });
  const init = lib.init;
  const S = { deckSelection: { instructionTemplateId: 'llm-1', libraryRuleTemplateIds: ['r-1', 'r-2'], moduleSettings: { defaultMode: 'chapter', appendixFragmentId: '', chapterFragmentId: 'snip-2', order: ['M1'], overrides: { M1: { mode: 'inherit', fragmentId: '', title: '专项' } } } }, selectedTemplates: [{ promptTemplateID: 'g-1' }] };
  const before = JSON.stringify(S);
  init(doc);
  const { section, header, body, toggle } = rows[2];
  const exportBtn = new Element(doc); exportBtn.className = 'opt-icon-btn'; exportBtn.closest = () => exportBtn;
  header.dispatch('click', { target: exportBtn });
  assert.equal(body.hidden, true, '标题栏操作按钮不被折叠逻辑吞掉，也不展开');
  const input = new Element(doc); input.closest = () => new Element(doc);
  header.dispatch('click', { target: input });
  assert.equal(body.hidden, true, '表单输入/下拉等不触发标题折叠');
  header.dispatch('keydown', { key: 'Enter' });
  assert.equal(body.hidden, false);
  header.dispatch('keydown', { key: ' ' });
  assert.equal(body.hidden, true);
  header.dispatch('keydown', { key: 'Escape' });
  assert.equal(body.hidden, true);
  const childButton = new Element(doc); childButton.closest = () => childButton;
  header.dispatch('keydown', { target: childButton, key: 'Enter' });
  assert.equal(body.hidden, true, '按钮 Enter 不重复折叠');
  toggle.click();
  assert.equal(body.hidden, false);
  toggle.click();
  assert.ok(section.classList.contains('is-collapsed'));
  init(doc);
  assert.equal(rows[0].body.hidden, false, '重新打开 iframe 只展开元数据整合');
  assert.ok(rows.slice(1).every(row => row.body.hidden && row.section.classList.contains('is-collapsed')), '工作目录与 Library 默认折叠');
  // 底栏统计链接：展开 Library（不切换其它区域），并切到对应子页签。
  assert.equal(lib.expand('librarySection'), 1);
  assert.equal(rows[2].body.hidden, false);
  assert.equal(rows[1].body.hidden, true, '展开 Library 不改工作目录折叠状态');
  const promptBtn = new Element(doc, 'optTabPromptBtn'), deckBtn = new Element(doc, 'optTabDeckBtn');
  const promptPanel = new Element(doc, 'templateBody'), deckPanel = new Element(doc, 'deckBody');
  for (const el of [promptBtn, deckBtn, promptPanel, deckPanel]) doc.byId.set(el.id, el);
  lib.tabs(doc);
  lib.showTab('deck');
  assert.equal(deckPanel.hidden, false);
  assert.equal(promptPanel.hidden, true);
  assert.equal(lib.showTab('prompt'), 1);
  assert.equal(promptPanel.hidden, false);
  assert.equal(lib.expand('missingSection'), 0);
  assert.equal(JSON.stringify(S), before, '布局不修改主指令、规则顺序、Module 模式或 Prompt 包选择');
});

test('D2-A：Library 子页签切换只改显示，默认 Prompt 包，独立状态不被修改', () => {
  const { doc } = harness();
  const { tabs } = loadLayout({ console });
  const promptBtn = new Element(doc, 'optTabPromptBtn'), deckBtn = new Element(doc, 'optTabDeckBtn');
  const promptPanel = new Element(doc, 'templateBody'), deckPanel = new Element(doc, 'deckBody');
  for (const el of [promptBtn, deckBtn, promptPanel, deckPanel]) doc.byId.set(el.id, el);
  const S = { selectedTemplates: ['a'], deckSelection: { instructionTemplateId: 'p-15', libraryRuleTemplateIds: ['p-7'], moduleSettings: { defaultMode: 'appendix', appendixFragmentId: 'snip-1', chapterFragmentId: '', order: [], overrides: {} } } };
  const before = JSON.stringify(S);
  assert.equal(tabs(doc), 1);
  assert.ok(promptBtn.classList.contains('is-active'));
  assert.equal(promptPanel.hidden, false);
  assert.equal(deckPanel.hidden, true);
  deckBtn.click();
  assert.ok(deckBtn.classList.contains('is-active'));
  assert.equal(deckBtn.attrs['aria-selected'], 'true');
  assert.equal(promptPanel.hidden, true);
  assert.equal(deckPanel.hidden, false);
  deckBtn.dispatch('keydown', { key: 'ArrowLeft' });
  assert.equal(promptPanel.hidden, false);
  deckBtn.dispatch('keydown', { key: 'ArrowRight' });
  assert.equal(deckPanel.hidden, false);
  assert.equal(JSON.stringify(S), before, '子页签不共用或修改选择状态');
  assert.equal(tabs({}), 0);
  assert.equal(tabs(null), 0);
  const source = fs.readFileSync(path.join(__dirname, '../src/pages/prompt-optimization/layout.js'), 'utf8');
  assert.ok(!/localStorage|\.deckSelection\s*=|\.selectedTemplates\s*=|S\./.test(source));
});

test('布局B：DOM 不完整时安全跳过，不引用业务状态或持久化接口', () => {
  const { doc, rows } = harness();
  const init = loadLayout({ console }).init;
  doc.byId.delete(rows[0].toggle.id); rows[0].toggle.id = 'missing-toggle';
  assert.equal(init(doc), 2);
  assert.equal(init(null), 0);
  assert.equal(init({}), 0);
  const source = fs.readFileSync(path.join(__dirname, '../src/pages/prompt-optimization/layout.js'), 'utf8');
  assert.ok(!/localStorage|\.deckSelection\s*=|S\./.test(source));
});

function parseDivs(html) {
  const stack = [], all = [];
  for (const match of html.matchAll(/<\/?div\b[^>]*>/g)) {
    const tag = match[0];
    if (tag.startsWith('</')) {
      assert.ok(stack.length, 'HTML 不应出现多余 div 闭合标签');
      stack.pop();
      continue;
    }
    const className = (tag.match(/class="([^"]*)"/) || [,''])[1];
    const id = (tag.match(/id="([^"]*)"/) || [,''])[1];
    const node = { id, className, children: [], parent: stack[stack.length - 1], start: match.index, end: match.index + tag.length };
    if (node.parent) node.parent.children.push(node);
    all.push(node);
    stack.push(node);
  }
  assert.equal(stack.length, 0, 'HTML div 标签必须平衡');
  const byId = id => all.find(n => n.id === id);
  const hasClass = (node, name) => !!node && node.className.split(/\s+/).includes(name);
  const inside = (node, ancestor) => { for (let p = node && node.parent; p; p = p.parent) if (p === ancestor) return true; return false; };
  return { all, byId, hasClass, inside };
}

test('布局B：底栏紧跟双列（Library 在后），生成按钮回到各子页签操作条，预览内嵌 Deck 子页签，固定宽区无断点', () => {
  const html = fs.readFileSync(path.join(__dirname, '../prompt-optimization.html'), 'utf8');
  const { byId, hasClass, inside } = parseDivs(html);
  const footer = byId('optFooter');
  assert.ok(footer && hasClass(footer.parent, 'opt-container'));
  const containerChildren = footer.parent.children;
  const footerIndex = containerChildren.indexOf(footer);
  assert.ok(footerIndex > 0);
  assert.ok(hasClass(containerChildren[footerIndex - 1], 'opt-bottom-row'), '底栏紧跟工作目录 + Library 双列');
  assert.equal(containerChildren[footerIndex - 1].children[0].id, 'workspaceSection', '工作目录在左');
  assert.equal(containerChildren[footerIndex - 1].children[1].id, 'librarySection', 'Library 在“工作目录”后面（右）');
  assert.equal(footerIndex, containerChildren.length - 1, '底栏是容器最后一个子元素');
  assert.equal(byId('deckPreviewOverlay'), undefined, 'Deck 预览弹窗已移除');
  assert.doesNotMatch(html, /id="deckPreviewClose"/);

  // 操作条：Builder 属于 Prompt 包子页签，Deck 生成/关闭/确认/交付属于 Deck 子页签。
  const promptOps = byId('promptOpsBar'), deckOps = byId('deckOpsBar'), preview = byId('deckPreviewPanel');
  assert.ok(promptOps && deckOps && preview);
  assert.ok(hasClass(promptOps, 'opt-ops-bar') && hasClass(deckOps, 'opt-ops-bar'));
  assert.ok(inside(promptOps, byId('templateBody')), 'Builder 按钮在 Prompt 包子页签内');
  assert.ok(inside(deckOps, byId('deckBody')), 'Deck 按钮在 Deck 子页签内');
  assert.ok(inside(preview, byId('deckBody')), '预览面板内嵌在 Deck 子页签');
  assert.ok(deckOps.start > preview.end, '预览面板在操作条之前');
  assert.match(html, /<div class="deck-rule-grid">[\s\S]*?id="deckPreviewPanel"/, '预览面板在规则双列之后');
  const promptBar = html.slice(promptOps.start, promptOps.end + html.slice(promptOps.end).indexOf('</div>'));
  const deckBar = html.slice(deckOps.start, deckOps.end + html.slice(deckOps.end).indexOf('</div>'));
  assert.match(promptBar, /id="builderMdBtn"/);
  assert.match(promptBar, /id="builderJsonBtn"/);
  for (const id of ['deckBtn', 'deckPreviewConfirm', 'deckPreviewExport', 'deckPreviewCancel']) assert.match(deckBar, new RegExp('id="' + id + '"'), id);
  assert.match(deckBar, /id="deckPreviewConfirm"[^>]*hidden/);
  assert.match(deckBar, /id="deckPreviewExport"[^>]*hidden/);

  // 底栏：左侧统计（Prompt 包 / Deck 可点击跳转），右侧只剩取消。
  const left = byId('optFooterLeft'), right = byId('optFooterRight');
  const idsOf = node => node ? [node.id, ...node.children.flatMap(idsOf)] : [];
  const sliceOf = node => html.slice(node.start, html.indexOf('</div>', node.end) + 6);
  const leftIds = [...sliceOf(left).matchAll(/id="([^"]*)"/g)].map(m => m[1]);
  for (const id of ['statSelectedNodes', 'statRelatedNodes', 'statFolders', 'statFiles', 'statPromptLink', 'statTemplates', 'statDeckLink', 'statDeckSummary', 'statDeckRules']) assert.ok(leftIds.includes(id), id);
  assert.deepEqual([...sliceOf(right).matchAll(/id="([^"]*)"/g)].map(m => m[1]), ['optFooterRight', 'cancelBtn'], '底栏右侧只保留取消');
  for (const id of ['builderMdBtn', 'builderJsonBtn', 'deckBtn']) assert.ok(!idsOf(footer).includes(id), id + ' 不在底栏');
  assert.match(html, /id="statPromptLink"[\s\S]*?id="statDeckLink"/);

  assert.match(html, /id="optTabPromptBtn"[\s\S]*id="optTabDeckBtn"/);
  assert.match(html, /id="deckPrimaryResults"/);
  assert.match(html, /id="deckAddRulesFromPrompt"/);
  for (const id of ['deckModuleDefaultMode', 'deckAppendixFragment', 'deckChapterFragment', 'deckAppendixFragView', 'deckChapterFragView', 'deckModuleRefresh', 'deckModuleTableBody', 'deckFragViewerOverlay', 'deckFragViewerSource']) {
    assert.match(html, new RegExp('id="' + id + '"'), id);
  }
  assert.doesNotMatch(html, /id="deckModuleMode"/, '旧二选一下拉已被逐模块设置替换');
  assert.ok(html.indexOf('id="deckFragViewerOverlay"') > html.indexOf('id="deckOpsBar"'), '片段原文查看器独立于 Deck 操作条');

  const css = fs.readFileSync(path.join(__dirname, '../styles/prompt-optimization.css'), 'utf8');
  const layout = css.slice(css.lastIndexOf('/* 布局A'));
  const footerRule = (layout.match(/\.opt-footer\s*\{([^}]*)\}/) || [,''])[1];
  assert.match(footerRule, /position\s*:\s*sticky/);
  assert.match(footerRule, /bottom\s*:\s*0/);
  assert.match(footerRule, /flex\s*:\s*0\s+0\s+auto/);
  assert.match(footerRule, /width\s*:\s*100%/);
  const containerRule = (layout.match(/\.opt-container\s*\{([^}]*)\}/) || [,''])[1];
  assert.doesNotMatch(containerRule, /min-height\s*:\s*100vh/);
  assert.match(containerRule, /min-height\s*:\s*0/);
  assert.doesNotMatch(layout, /padding-bottom\s*:\s*52px/);
  assert.match(layout, /#workspaceSection\s*\{[^}]*flex\s*:\s*2\s+1\s+0/, '工作目录固定 40');
  assert.match(layout, /#librarySection\s*\{[^}]*flex\s*:\s*3\s+1\s+0/, 'Library 固定 60');
  assert.doesNotMatch(layout, /@media\s*\(max-width\s*:\s*(860|700)px\)/, '不设窄区/宽区断点');
  assert.doesNotMatch(layout, /\.opt-bottom-row\s*\{[^}]*flex-direction\s*:\s*column/, '双列不随宽度堆叠');
  const opsRule = (layout.match(/\.opt-ops-bar\s*\{([^}]*)\}/) || [,''])[1];
  assert.match(opsRule, /position\s*:\s*sticky/);
  assert.match(opsRule, /bottom\s*:\s*0/);
  assert.match(html, /prompt-optimization\.css\?v=2026122317/);
});
