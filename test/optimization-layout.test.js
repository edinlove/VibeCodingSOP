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
  return { init: context.initOptimizationLayout, tabs: context.initLibraryTabs, expand: context.expandSection, onExpand: context.onSectionExpanded };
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
  assertCollapsed(first); // 手风琴：展开工作目录后元数据已自动折叠
  first.header.click();
  assertExpanded(first);
  first.header.click();
  assertCollapsed(first);
});

test('布局B：手风琴——任一区域展开时其他区域自动折叠；is-expanded 与展开回调同步；默认仅元数据展开', () => {
  const { doc, rows } = harness();
  const lib = loadLayout({ console });
  const fired = [];
  lib.onExpand(id => fired.push(id));
  assert.equal(lib.init(doc), 3);
  fired.length = 0;
  assert.ok(rows[0].section.classList.contains('is-expanded'));
  rows[1].header.click();
  assert.ok(rows[1].section.classList.contains('is-expanded'));
  assertCollapsed(rows[0]);
  assertCollapsed(rows[2]);
  assert.deepEqual(fired, ['workspaceSection']);
  rows[2].toggle.click();
  assert.ok(rows[2].section.classList.contains('is-expanded'));
  assertCollapsed(rows[0]);
  assertCollapsed(rows[1]);
  assert.deepEqual(fired, ['workspaceSection', 'librarySection']);
  // 折叠当前区域后其余保持折叠（不会自动恢复上一个）
  rows[2].toggle.click();
  assert.ok(rows.every(r => r.section.classList.contains('is-collapsed') && r.body.hidden));
  assert.equal(fired.length, 2, '折叠不触发展开回调');
  assert.equal(lib.expand('metadataSection'), 1);
  assertExpanded(rows[0]);
  assert.deepEqual(fired, ['workspaceSection', 'librarySection', 'metadataSection']);
  assert.equal(lib.expand('missing'), 0);
  assert.ok(!/localStorage/.test(fs.readFileSync(path.join(__dirname, '../src/pages/prompt-optimization/layout.js'), 'utf8')));
});

test('布局B：标题栏操作按钮不触发折叠；键盘/折叠按钮可用；重新打开恢复默认', () => {
  const { doc, rows } = harness();
  const init = loadLayout({ console }).init;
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
      stack.pop().closeEnd = match.index + 6;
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

test('布局B：五块区域顺序（元数据 → 工作目录在上、Library 在下 → Deck 预览原位 → 状态行）；生成按钮在子页签操作条；状态行固定底部并预留空间', () => {
  const html = fs.readFileSync(path.join(__dirname, '../prompt-optimization.html'), 'utf8');
  const { byId, hasClass, inside } = parseDivs(html);
  const footer = byId('optFooter');
  assert.ok(footer && hasClass(footer.parent, 'opt-container'));
  const containerChildren = footer.parent.children;
  const footerIndex = containerChildren.indexOf(footer);
  assert.equal(footerIndex, containerChildren.length - 1, '第五块状态行是容器最后一个子元素');
  const preview = containerChildren[footerIndex - 1];
  assert.equal(preview.id, 'deckPreviewOverlay', '第四块 Deck 预览紧跟状态行之前');
  assert.ok(hasClass(preview, 'deck-preview-block'), '预览按正常流块渲染，不再是全屏弹窗');
  const row = containerChildren[footerIndex - 2];
  assert.ok(hasClass(row, 'opt-bottom-row'), '工作目录 + Library 分组');
  assert.deepEqual(row.children.map(c => c.id), ['workspaceSection', 'librarySection'], '工作目录在上、Library 在下');
  assert.equal(containerChildren[0].id, 'metadataSection', '第一块：元数据整合');

  // 预览块：标题、状态行与“生成交付包/取消/确认成对保存”保持原位置（不移到操作条）。
  assert.ok(!inside(preview, byId('librarySection')) && !inside(preview, byId('deckBody')), '预览块独立于 Library 区域');
  const sliceOf = node => html.slice(node.start, node.closeEnd);
  const previewHtml = sliceOf(preview);
  const titleAt = previewHtml.indexOf('生成 Deck 内容框架包');
  const contentAt = previewHtml.indexOf('id="deckPreviewContent"');
  const footerAt = previewHtml.indexOf('id="deckPreviewStatus"');
  assert.ok(titleAt > -1 && titleAt < contentAt && contentAt < footerAt, '标题 → 内容 → 状态行顺序不变');
  assert.match(previewHtml, /id="deckPreviewClose"/);
  const order = ['deckPreviewStatus', 'deckPreviewExport', 'deckPreviewCancel', 'deckPreviewConfirm'].map(id => previewHtml.indexOf('id="' + id + '"'));
  assert.ok(order.every(i => i > -1) && order.every((v, i) => i === 0 || v > order[i - 1]), '状态行后依次为 生成交付包 → 取消 → 确认成对保存');
  assert.match(previewHtml, /class="primary" id="deckPreviewConfirm"/);

  // 操作条：Builder 属于 Prompt 包子页签，Deck 生成按钮属于 Deck 子页签；操作条不含确认/交付/取消。
  const promptOps = byId('promptOpsBar'), deckOps = byId('deckOpsBar');
  assert.ok(promptOps && deckOps);
  assert.ok(hasClass(promptOps, 'opt-ops-bar') && hasClass(deckOps, 'opt-ops-bar'));
  assert.ok(inside(promptOps, byId('templateBody')), 'Builder 按钮在 Prompt 包子页签内');
  assert.ok(inside(deckOps, byId('deckBody')), 'Deck 按钮在 Deck 子页签内');
  const barOf = sliceOf;
  assert.match(barOf(promptOps), /id="builderMdBtn"/);
  assert.match(barOf(promptOps), /id="builderJsonBtn"/);
  assert.match(barOf(deckOps), /id="deckBtn"/);
  assert.match(barOf(promptOps), /class="opt-btn opt-btn-secondary opt-cancel-btn"/, 'Prompt 包子页签内有取消');
  assert.match(barOf(deckOps), /class="opt-btn opt-btn-secondary opt-cancel-btn"/, 'Deck 子页签内有取消');
  assert.doesNotMatch(barOf(deckOps), /deckPreview(Confirm|Export|Cancel)/, '预览按钮暂不移动');
  const pv = html.indexOf('id="deckPreviewPanel"');
  assert.ok(pv > html.indexOf('id="optTabDeckBtn"') && pv < html.indexOf('id="optFooter"'), '17:30：预览面板在第四块（预览块内），位于状态行之前');

  // 第五块：只有状态信息（无任何按钮）。
  const left = byId('optFooterLeft');
  assert.equal(byId('optFooterRight'), undefined, '状态行右侧取消已移除');
  assert.doesNotMatch(sliceOf(footer), /<button/, '状态行不含按钮');
  const leftIds = [...sliceOf(left).matchAll(/id="([^"]*)"/g)].map(m => m[1]);
  for (const id of ['statSelectedNodes', 'statRelatedNodes', 'statFolders', 'statFiles', 'statTemplates', 'statDeckRules']) assert.ok(leftIds.includes(id), id);
  assert.match(sliceOf(left), /Prompt 包模板数：<b id="statTemplates">/);
  assert.match(sliceOf(left), /Deck 规则：<b id="statDeckRules">/);
  assert.doesNotMatch(html, /statPromptLink|statDeckLink|statDeckSummary/);
  for (const id of ['builderMdBtn', 'builderJsonBtn', 'deckBtn', 'deckPreviewConfirm', 'deckPreviewExport']) assert.ok(!html.slice(footer.start).includes('id="' + id + '"'), id + ' 不在状态行');
  assert.ok(!html.includes('id="cancelBtn"'), '旧底栏取消 id 已移除');
  assert.match(html, /id="workspaceTreeRoot"/);

  assert.match(html, /id="optTabPromptBtn"[\s\S]*id="optTabDeckBtn"/);
  assert.match(html, /id="deckPrimaryResults"/);
  // L7（15:50 C + D4～D7）：Deck 规则栈上下三段；主指令/规则各带筛选、已选侧栏与常用区
  assert.doesNotMatch(html, /deckAddRulesFromPrompt|deckGeneralBox|deckGeneralResults/);
  const deckBody = html.slice(html.indexOf('id="deckBody"'), html.indexOf('id="deckOpsBar"'));
  const secAt = ['deckPrimarySection', 'deckRuleSection', 'deckModuleSection'].map(id => { const i = deckBody.indexOf('id="' + id + '"'); assert.ok(i > -1, id); return i; });
  assert.ok(secAt[0] < secAt[1] && secAt[1] < secAt[2], '主指令 → 补充规则 → Module 附录');
  // 17:30 用户澄清：只去掉折叠按钮，标题行保留（与前两段同款 deck-stack-head，含 Module 数量）
  assert.match(deckBody, /id="deckModuleSection"[^>]*>[\s\n]*<div class="deck-stack-head"><span class="deck-subsection-heading">Module 附录（<b id="deckModuleCount">/, 'Module 附录标题行保留');
  const moduleBox = deckBody.slice(deckBody.indexOf('id="deckModuleSection"'), deckBody.indexOf('id="deckNodeScope"'));
  assert.doesNotMatch(moduleBox, /<details|<summary|SectionToggle|opt-section-toggle/, '无折叠按钮/折叠三角');
  assert.match(read('styles/prompt-optimization.css'), /#deckModuleSection \.deck-stack-head \{ border-left-color:#7aa7ff; \}/);
  for (const id of ['deckPrimarySearch', 'deckPrimaryTag', 'deckPrimaryFavorite', 'deckRuleSearch', 'deckRuleTag', 'deckRuleFavorite', 'deckAddAllFiltered', 'deckAddAllRules', 'deckRuleFavList', 'deckRuleFavToggle', 'deckGeneralHint']) {
    assert.match(deckBody, new RegExp('id="' + id + '"'), id);
  }
  assert.equal((deckBody.match(/class="deck-split"/g) || []).length, 2, '主指令与规则各一个 2/3 + 1/3 分栏');
  for (const id of ['deckModuleDefaultMode', 'deckAppendixFragment', 'deckChapterFragment', 'deckAppendixFragView', 'deckChapterFragView', 'deckModuleRefresh', 'deckModuleTableBody', 'deckFragViewerOverlay', 'deckFragViewerSource']) {
    assert.match(html, new RegExp('id="' + id + '"'), id);
  }
  assert.doesNotMatch(html, /id="deckModuleMode"/, '旧二选一下拉已被逐模块设置替换');
  assert.ok(html.indexOf('id="deckFragViewerOverlay"') > html.indexOf('id="deckPreviewOverlay"'), '片段原文查看器独立于预览块');

  const css = fs.readFileSync(path.join(__dirname, '../styles/prompt-optimization.css'), 'utf8');
  const layout = css.slice(css.lastIndexOf('/* 布局A'));
  // 17:30：状态行回到正常流（紧贴内容，无大间隙），容器固定视口高度，展开区在框内滚动
  const rules = [...layout.matchAll(/\.opt-footer\s*\{([^}]*)\}/g)].map(m => m[1]).filter(r => /position/.test(r));
  const footerRule = rules[rules.length - 1] || '';
  assert.match(footerRule, /position\s*:\s*fixed/, '17:52：状态行始终固定在视口底部');
  assert.match(footerRule, /top\s*:\s*auto/);
  assert.match(footerRule, /bottom\s*:\s*0/);
  assert.match(footerRule, /left\s*:\s*0/);
  assert.match(footerRule, /right\s*:\s*0/);
  const containerRules = [...layout.matchAll(/\.opt-container\s*\{([^}]*)\}/g)].map(m => m[1]);
  // 18:02 起底部内边距单独成规则，取含 height 的规则做断言
  const containerRule = containerRules.filter(r => /height\s*:\s*100vh/.test(r)).pop() || '';
  const padRule = containerRules.filter(r => /padding\s*:/.test(r)).pop() || '';
  assert.match(containerRule, /height\s*:\s*100vh/, '容器固定为视口高度，页面本身不滚动');
  assert.match(containerRule, /min-height\s*:\s*0/);
  assert.match(padRule, /padding\s*:\s*3px 3px 24px/, '容器为固定状态行预留底部内边距');
  assert.match(layout, /\.deck-preview-block\.is-expanded \{ flex:1 1 0; min-height:0; max-height:none; \}/, '18:02：预览展开时占满剩余高度，紧贴状态行');
  const blockRule = (layout.match(/\.deck-preview-block\s*\{([^}]*)\}/) || [,''])[1];
  assert.match(blockRule, /position\s*:\s*relative/, '预览块不再覆盖页面');
  assert.match(blockRule, /display\s*:\s*block/);
  assert.match(layout, /\.deck-preview-block\.is-expanded \{ flex:1 1 0;/, '17:30：预览块展开时与 Library 分配剩余高度');
  const rowRule = [...layout.matchAll(/\.opt-bottom-row\s*\{([^}]*)\}/g)].map(m => m[1]).filter(r => /flex-direction/.test(r)).pop() || '';
  assert.match(rowRule, /flex-direction\s*:\s*column/, '工作目录与 Library 上下排列');
  assert.doesNotMatch(rowRule, /flex-direction\s*:\s*row/);
  assert.match(layout, /#workspaceSection, #librarySection\s*\{[^}]*width\s*:\s*100%/, '两区整行宽度');
  assert.doesNotMatch(layout, /#(workspace|library)Section\s*\{[^}]*flex\s*:\s*[23]\s+1\s+0/, '不再 40/60 并排');
  assert.doesNotMatch(layout, /@media\s*\(max-width\s*:\s*(860|700)px\)/, '不设窄区/宽区断点');
  assert.match(css, /\.deck-split\s*\{[^}]*grid-template-columns\s*:\s*minmax\(0,2fr\) minmax\(0,1fr\)/, 'Deck 段内结果 2/3 + 已选 1/3');
  const opsRule = (layout.match(/\.opt-ops-bar\s*\{([^}]*)\}/) || [,''])[1];
  assert.match(opsRule, /position\s*:\s*sticky/);
  assert.match(opsRule, /bottom\s*:\s*0/);
  // 手风琴：展开区占满剩余高度、区间距一致；文本框两倍高度。
  assert.match(layout, /\.opt-collapsible\.is-expanded\s*\{[^}]*flex\s*:\s*1\s+1\s+auto/);
  assert.match(layout, /\.opt-collapsible\.is-expanded\s*>\s*\.opt-section-body\s*\{[^}]*flex\s*:\s*1\s+1\s+auto/);
  assert.match(layout, /\.opt-bottom-row\.has-expanded\s*\{[^}]*flex\s*:\s*1\s+1\s+auto/);
  assert.match(layout, /\.meta-prompt-textarea\s*\{[^}]*min-height\s*:\s*100px/, '元数据文本框高度为原来两倍');
  assert.match(layout, /\.opt-section\.layout-ready\s*\{[^}]*overflow\s*:\s*visible/, 'sticky 标题不被 overflow:hidden 截断');
  const hdrRule = (layout.match(/\.opt-section\s*>\s*\.opt-section-header\s*\{([^}]*)\}/) || [,''])[1];
  assert.match(hdrRule, /position\s*:\s*sticky/, '三个区域标题行吸顶');
  assert.match(hdrRule, /top\s*:\s*0/);
  // 工作目录标题：刷新按钮在折叠/展开按钮左边，复用刷新图标
  const wsHeader = html.slice(html.indexOf('id="workspaceHeader"'), html.indexOf('id="workspaceBody"'));
  const refreshAt = wsHeader.indexOf('id="refreshWorkspaceBtn"'), toggleAt = wsHeader.indexOf('id="workspaceSectionToggle"');
  assert.ok(refreshAt > -1 && refreshAt < toggleAt, '刷新按钮在折叠按钮左边');
  assert.match(wsHeader.slice(refreshAt, toggleAt), /icon-refresh\.png/);
  assert.match(html, /prompt-optimization\.css\?v=2026122802/);
  const cssMain = fs.readFileSync(path.join(__dirname, '../styles/main.css'), 'utf8');
  assert.match(cssMain, /\.settings-panel #libCfgList\s*\{\s*max-height\s*:\s*none/, 'Library 分组配置完整展示');
  const wsSrc = fs.readFileSync(path.join(__dirname, '../src/pages/prompt-optimization/workspace.js'), 'utf8');
  assert.match(wsSrc, /refreshWorkspaceBtn'\)/);
  assert.match(fs.readFileSync(path.join(__dirname, '../src/pages/prompt-optimization/index.js'), 'utf8'), /RELOAD_FILE_TREE'\) loadFileTree\(\)/);
});

test('L：设置面板新增“配置”页（外观之前），工作目录路径配置 + Library 分组模块移入；日志映射同步', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const at = s => { const i = html.indexOf(s); assert.ok(i > -1, s); return i; };
  const backupTab = at('id="settingsTabBackup"'), configTab = at('id="settingsTabConfig"'), appearanceTab = at('id="settingsTabAppearance"');
  assert.ok(backupTab < configTab && configTab < appearanceTab, '页签顺序：备份 → 配置 → 外观');
  assert.match(html, /id="settingsTabConfig" data-page="config" type="button">配置</);
  const backupPage = at('id="settingsPageBackup"'), configPage = at('id="settingsPageConfig"'), appearancePage = at('id="settingsPageAppearance"');
  assert.ok(backupPage < configPage && configPage < appearancePage, '配置页在备份页之后、外观页之前');
  const libCfg = at('id="settingsLibraryConfig"');
  assert.ok(libCfg > configPage && libCfg < appearancePage, 'Library 分组&amp;标签模块位于配置页');
  const configPageHtml = html.slice(configPage, appearancePage);
  for (const id of ['settingsOptTreeInput', 'settingsOptTreeSaveBtn', 'settingsOptTreeResetBtn', 'settingsOptTreeResolved', 'libCfgList', 'libCfgSaveBtn']) {
    assert.match(configPageHtml, new RegExp('id="' + id + '"'), id);
  }
  const logs = fs.readFileSync(path.join(__dirname, '../src/pages/main/logs.js'), 'utf8');
  assert.match(logs, /config: 'settingsPageConfig'/);
  const settings = fs.readFileSync(path.join(__dirname, '../src/pages/main/settings.js'), 'utf8');
  assert.match(settings, /\/api\/config\/optimization-tree/);
  assert.match(settings, /initOptTreeConfig\(\);/);
});

test('L：工作目录树展开到第二层级——第 0/1 层文件夹展开、第 2 层折叠，重复调用幂等', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/pages/prompt-optimization/workspace.js'), 'utf8')
    .replace(/\r\n/g, '\n').replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
  function row(level, open) {
    const classes = new Set(open ? ['expanded'] : []);
    const children = [];
    const r = {
      dataset: { level: String(level) }, children,
      classList: { contains: c => classes.has(c), toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); } }
    };
    const wrap = { className: 'opt-file-tree-children', classList: { contains: c => classes.has(c), toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); } } };
    const toggle = { className: 'opt-file-tree-toggle', src: open ? './assets/icon-folder-fold.png' : './assets/icon-folder-unfold.png' };
    children.push(toggle, wrap);
    r.wrap = wrap; r.toggle = toggle;
    return r;
  }
  const rows = [row(0), row(1), row(2, true), row(3, true)];
  const root = { querySelectorAll: sel => (sel === '.opt-file-tree-item.folder' ? rows : []) };
  const context = { S: {}, showToast() {}, document: { getElementById: id => (id === 'workspaceFileTree' ? root : null) } };
  vm.runInNewContext(source + '\n;globalThis.__expand = expandTreeToLevel2;', context);
  assert.equal(context.__expand(), 4, '展开 0/1 层、折叠 2/3 层共 4 个变化');
  for (const r of rows.slice(0, 2)) { assert.ok(r.wrap.classList.contains('expanded')); assert.ok(r.classList.contains('expanded')); assert.match(r.toggle.src, /fold\.png$/); }
  for (const r of rows.slice(2)) { assert.ok(!r.wrap.classList.contains('expanded')); assert.match(r.toggle.src, /unfold\.png$/); }
  assert.equal(context.__expand(), 0, '重复调用不产生变化（幂等）');
  const html = fs.readFileSync(path.join(__dirname, '../prompt-optimization.html'), 'utf8');
  assert.match(html, /id="workspaceTreeRoot"/);
  const index = fs.readFileSync(path.join(__dirname, '../src/pages/prompt-optimization/index.js'), 'utf8');
  assert.match(index, /onSectionExpanded\(function\(id\) \{\s*if \(id === 'workspaceSection'\) expandTreeToLevel2\(\);/);
});

// ==================== 2026-12-23 15:18：已选列表 / 节点只读预览 / 全局滚动条 ====================
const ROOT = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('L6：工作目录区左树 2/3 + 右“已选文件/文件夹”1/3（中间分割线），结构在 workspaceBody 内', () => {
  const html = read('prompt-optimization.html');
  const { byId, hasClass, inside } = parseDivs(html);
  const split = byId('workspaceFileTree').parent;
  assert.ok(hasClass(split, 'opt-tree-split'), '文件树在 opt-tree-split 内');
  const selected = split.children.find(c => hasClass(c, 'opt-selected-pane'));
  assert.ok(selected, '右侧已选面板存在');
  assert.equal(split.children.indexOf(byId('workspaceFileTree')) + 1, split.children.indexOf(selected), '已选面板紧跟文件树（右侧）');
  assert.ok(inside(byId('workspaceSelectedHead'), selected) && inside(byId('workspaceSelectedTree'), selected));
  assert.ok(inside(selected, byId('workspaceBody')));
  const css = read('styles/prompt-optimization.css');
  const splitRule = (css.match(/\.opt-tree-split\s*\{([^}]*)\}/) || [,''])[1];
  assert.match(splitRule, /grid-template-columns\s*:\s*minmax\(0,\s*2fr\)\s+minmax\(0,\s*1fr\)/, '左 2/3、右 1/3');
  const paneRule = (css.match(/\.opt-selected-pane\s*\{([^}]*)\}/) || [,''])[1];
  assert.match(paneRule, /border-left\s*:\s*2px solid #6c9/, '明显分割线');
  const ws = read('src/pages/prompt-optimization/workspace.js');
  assert.match(ws, /export function renderSelectedList\(\)/);
  assert.match(ws, /function updateWorkspaceStats\(\)[\s\S]*?renderSelectedList\(\);/, '勾选变化即刷新已选列表');
  assert.match(ws, /'已选文件\/文件夹（' \+ checked.length \+ '）'/);
  assert.match(ws, /icon-folder\.png' : '\.\/assets\/icon-file\.png/, '与左侧文件树同样式图标');
});

test('L6：元数据区左卡片 2/3 + 右只读 Markdown 预览 1/3；“显示”按钮（眼睛图标）触发 metaShowNode', () => {
  const html = read('prompt-optimization.html');
  const { byId, hasClass, inside } = parseDivs(html);
  const split = byId('metaCards').parent;
  assert.ok(hasClass(split, 'meta-split'));
  assert.equal(split.children[0], byId('metaCards'), '左：节点卡片');
  assert.ok(inside(byId('metaCards'), byId('metadataBody')));
  const splitHtml = html.slice(split.start, split.closeEnd);
  const cardsAt = splitHtml.indexOf('id="metaCards"'), prevAt = splitHtml.indexOf('<aside class="meta-preview" id="metaPreview"');
  assert.ok(prevAt > cardsAt, '右：只读预览（aside 在卡片之后）');
  const prev = splitHtml.slice(prevAt);
  for (const id of ['metaPreviewTitle', 'metaPreviewTocToggle', 'metaPreviewFoldAll', 'metaPreviewToc', 'metaPreviewContent']) assert.match(prev, new RegExp('id="' + id + '"'), id);
  assert.match(prev, /节点预览（只读）/);
  // 15:34 修正：目录在预览内容右侧、默认折叠（按钮初始为“展开目录”+ unfold 图标）
  assert.match(prev, /id="metaPreviewTocToggle" title="展开目录" aria-expanded="false"><img src="\.\/assets\/icon-contentsindex-unfold\.png"/);
  const mainAt = prev.indexOf('class="meta-preview-main"'), tocAt = prev.indexOf('id="metaPreviewToc"'), contentAt = prev.indexOf('id="metaPreviewContent"');
  assert.ok(contentAt > mainAt && tocAt > contentAt, '目录位于预览内容之后（右侧）');
  assert.ok(tocAt < prev.indexOf('</aside>'), '目录在预览面板内');
  assert.match(prev.slice(tocAt, tocAt + 40), /id="metaPreviewToc" hidden/);
  // 本页此前未加载 marked，预览依赖本地 assets/marked.min.js，且在页面模块之前加载
  // 2026-12-27 第 7 轮：经典脚本带 ?v= 版本号（服务端对 ?v= 给长缓存），改文件时同步改版本号
  const markedAt = html.indexOf('src="assets/marked.min.js?v=');
  assert.ok(markedAt > -1 && markedAt < html.indexOf('src="./src/pages/prompt-optimization/index.js"'), 'marked 在入口模块前加载');
  const css = read('styles/prompt-optimization.css');
  const splitRule = (css.match(/\.meta-split\s*\{([^}]*)\}/) || [,''])[1];
  assert.match(splitRule, /grid-template-columns\s*:\s*minmax\(0,\s*2fr\)\s+minmax\(0,\s*1fr\)/);
  assert.match(css, /\.meta-preview\s*\{[^}]*border-left\s*:\s*2px solid #6c9/);
  const meta = read('src/pages/prompt-optimization/metadata.js');
  assert.match(meta, /getElementById\('metaCards'\)/);
  assert.match(meta, /var body = document\.getElementById\('metaCards'\)/, '占位与卡片只写入左列容器，不覆盖右侧预览');
  assert.match(meta, /className = 'meta-show-btn'/);
  assert.match(meta, /icon-preview-node-info\.png/, '复用项目中的眼睛预览图标');
  assert.match(meta, /new CustomEvent\('metaShowNode', \{ detail: \{ id: targetId/);
  assert.match(meta, /classList\.toggle\('is-expanded'\)|expanded/, '不改变原有卡片展开逻辑');
  const index = read('src/pages/prompt-optimization/index.js');
  assert.match(index, /import \{ bindNodePreviewEvents \} from '\.\/metadataPreview\.js'/);
  assert.match(index, /bindNodePreviewEvents\(\)/);
  const mp = read('src/pages/prompt-optimization/metadataPreview.js');
  assert.match(mp, /globalThis\.marked\.parse/);
  assert.match(mp, /name\.startsWith\('on'\)/, '清除事件属性');
  assert.match(mp, /script, style, iframe/, '清除可执行标签');
  assert.match(mp, /rel = 'noopener noreferrer'/);
  assert.match(mp, /'# ' \+ title \+ \(body \? '\\n\\n' \+ body : ''\)/, '标题与正文合并为一个 Markdown 文档');
  assert.match(mp, /icon-contentsindex-unfold\.png/);
  assert.match(mp, /metaDataRendered/);
  assert.match(mp, /let tocOpen = false;/, '目录默认折叠');
  assert.match(mp, /classList\.toggle\('toc-open', tocOpen\)/);
  const paneRule2 = (css.match(/\.opt-selected-pane\s*\{([^}]*)\}/) || [,''])[1];
  assert.match(paneRule2, /position\s*:\s*sticky/, '已选面板吸顶');
  assert.match(paneRule2, /top\s*:\s*0/);
  assert.match(css, /\.opt-selected-tree\s*\{[^}]*overflow\s*:\s*auto/, '已选列表自身限高滚动');
  assert.match(css, /\.meta-preview\.toc-open \.meta-preview-toc\s*\{[^}]*width\s*:\s*140px/);
});

function previewHarness(htmlText) {
  const byId = new Map();
  const mk = (id) => {
    const el = { id, innerHTML: '', textContent: '', title: '', hidden: false, scrollTop: 0, handlers: {}, src: '', alt: '', querySelectorAll: () => [], attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); },
      classList: { set: new Set(), contains(c) { return this.set.has(c); }, add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, toggle(c, on) { if (on) this.set.add(c); else this.set.delete(c); } },
      addEventListener(t, cb) { (this.handlers[t] ||= []).push(cb); },
      dispatch(t, e = {}) { for (const cb of this.handlers[t] || []) cb({ preventDefault() {}, stopPropagation() {}, target: this, ...e }); } };
    byId.set(id, el);
    return el;
  };
  const box = mk('metaPreviewContent');
  const img = { src: './assets/icon-contentsindex-fold.png', alt: '' };
  const tocBtn = mk('metaPreviewTocToggle'); tocBtn.querySelector = () => img;
  ['metaPreviewTitle', 'metaPreviewToc', 'metaPreviewFoldAll', 'metaPreview'].forEach(mk);
  const empty = { querySelectorAll: () => [] };
  box.querySelectorAll = sel => (sel === 'h1, h2, h3, h4, h5, h6' ? htmlText : empty.querySelectorAll());
  Object.defineProperty(box, 'innerHTML', { get() { return this._h || ''; }, set(v) { this._h = v; } });
  const documentHandlers = {};
  const document = {
    getElementById: id => byId.get(id) || null,
    addEventListener(t, cb) { (documentHandlers[t] ||= []).push(cb); },
    dispatchEvent(ev) { for (const cb of documentHandlers[ev.type] || []) cb(ev); }
  };
  const node = { id: 'n-1', title: '需求 A', body: '## 子标题\n内容' };
  const context = {
    S: { currentTree: { id: 'n-1', children: [] } }, escapeHtml: s => String(s), findNodeInTree: (r, id) => (id === 'n-1' ? node : null),
    document, CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }, console
    , marked: { parse: t => t }
  };
  const source = read('src/pages/prompt-optimization/metadataPreview.js').replace(/\r\n/g, '\n').replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
  vm.runInNewContext(source, context);
  return { byId, img, node, context, box };
}

function heading(tag, next) {
  const h = { tagName: tag, id: '', textContent: tag, hidden: false, title: '', handlers: {}, next: null,
    classList: { set: new Set(), contains(c) { return this.set.has(c); }, add(c) { this.set.add(c); }, toggle(c, on) { if (on) this.set.add(c); else this.set.delete(c); } },
    addEventListener(t, cb) { (this.handlers[t] ||= []).push(cb); }, click() { for (const cb of this.handlers.click || []) cb(); } };
  Object.defineProperty(h, 'nextElementSibling', { get: () => h.next });
  return h;
}

test('L6：只读预览——显示节点（标题+正文合并）、目录、标题折叠/展开、全部折叠、目录折叠，不修改节点', () => {
  const p1 = heading('P'), h2a = heading('H2'), p2 = heading('P'), h3 = heading('H3'), p3 = heading('P'), h2b = heading('H2'), h1 = heading('H1');
  [h1, h2a, p2, h3, p3, h2b].forEach((n, i, a) => { n.next = a[i + 1] || null; });
  const ph = previewHarness([h1, h2a, p2, h3, p3, h2b]);
  const { img, node, context, box } = ph;
  const byId = id => ph.byId.get(id);
  const before = JSON.stringify(node);
  context.bindNodePreviewEvents();
  context.document.dispatchEvent(new context.CustomEvent('metaShowNode', { detail: { id: 'n-1' } }));
  assert.match(box.innerHTML, /^# 需求 A\n\n## 子标题\n内容$/, '标题与正文在同一个 Markdown 文本中');
  assert.match(byId('metaPreviewTitle').textContent, /节点预览：需求 A/);
  assert.equal(byId('metaPreviewFoldAll').hidden, false);
  // 15:34 修正：目录默认折叠（不渲染列表），点按钮展开后才列出全部标题
  assert.equal(byId('metaPreviewToc').hidden, true, '目录默认折叠');
  assert.match(img.src, /icon-contentsindex-unfold\.png$/);
  byId('metaPreviewTocToggle').dispatch('click');
  assert.equal(byId('metaPreviewToc').hidden, false);
  assert.match(byId('metaPreviewToc').innerHTML, /data-toc-id="meta-md-h-2"/, '目录列出全部标题');
  assert.ok(byId('metaPreview').classList.contains('toc-open'), '展开时预览面板加 toc-open（右侧目录列）');
  assert.match(img.src, /icon-contentsindex-fold\.png$/);
  assert.equal(byId('metaPreviewTocToggle').attrs['aria-expanded'], 'true');
  // 折叠 H2：其下内容（p2、h3、p3）隐藏，直到下一个 H2
  h2a.click();
  assert.ok(h2a.classList.contains('collapsed') && p2.hidden && h3.hidden && p3.hidden && !h2b.hidden);
  h2a.click();
  assert.ok(!p2.hidden && !h3.hidden && !p3.hidden, '再次点击展开');
  byId('metaPreviewFoldAll').dispatch('click');
  assert.ok(p2.hidden && h3.hidden && p3.hidden && h2b.hidden, '全部折叠（H1 段落）');
  assert.equal(byId('metaPreviewFoldAll').textContent, '全部展开');
  byId('metaPreviewFoldAll').dispatch('click');
  assert.ok(!p2.hidden && !h2b.hidden);
  byId('metaPreviewTocToggle').dispatch('click');
  assert.equal(byId('metaPreviewToc').hidden, true);
  assert.match(img.src, /icon-contentsindex-unfold\.png$/, '目录折叠按钮图标切换');
  assert.ok(!byId('metaPreview').classList.contains('toc-open'));
  // 节点被编辑后（metaDataRendered）预览刷新；节点移除后清空
  node.body = '新正文';
  context.document.dispatchEvent(new context.CustomEvent('metaDataRendered', {}));
  assert.match(box.innerHTML, /新正文/);
  context.S.currentTree = null;
  context.document.dispatchEvent(new context.CustomEvent('metaDataRendered', {}));
  // 16:49：清空时显示“节点已不在当前选中范围”占位文本（不留空文本框）
  assert.match(box.innerHTML, /opt-placeholder meta-preview-empty/);
  assert.match(box.innerHTML, /节点已不在当前选中范围/);
  assert.match(byId('metaPreviewToc').innerHTML, /节点已不在当前选中范围/);
  assert.equal(node.title, '需求 A', '预览只读，不改标题');
  assert.ok(before.indexOf('"body"') > -1);
});

test('L6：全局滚动条——styles/scrollbars.css 最细 4px、深灰滑块，5 个页面全部引用（无白色）', () => {
  const css = read('styles/scrollbars.css');
  assert.match(css, /::-webkit-scrollbar\s*\{\s*width:\s*4px;\s*height:\s*4px;/, '最细 4px');
  assert.match(css, /::-webkit-scrollbar-thumb\s*\{\s*background:\s*#4a4a4a/);
  assert.match(css, /::-webkit-scrollbar-track\s*\{\s*background:\s*transparent/);
  assert.match(css, /scrollbar-color:\s*#555 transparent/, 'Firefox/新版 Chromium 同样深色细条');
  assert.doesNotMatch(css, /#fff|#ffffff|white/i);
  for (const page of ['index.html', 'table-viewer.html', 'prompt-library.html', 'prompt-optimization.html', 'prompt-historylog.html', 'frameworks.html']) {
    const html = read(page);
    assert.match(html, /<link rel="stylesheet" href="\/?styles\/scrollbars\.css\?v=2026122322">/, page + ' 引用全局滚动条样式');
    assert.ok(html.indexOf('scrollbars.css') < html.indexOf('</head>'), page + ' 在 head 中');
  }
});

// ==================== 2026-12-23 15:50（用户确认 C + D3～D7）：Prompt 包只含一般模板；Deck 规则栈重排 ====================
function fakeEl(id) {
  return { id, value: '', checked: false, textContent: '', innerHTML: '', title: '', hidden: false, style: {}, className: '', children: [],
    appendChild(c) { this.children.push(c); }, append(...c) { this.children.push(...c); }, setAttribute() {}, addEventListener() {}, querySelectorAll: () => [] };
}
function baseSandbox(ids) {
  const els = new Map(ids.map(id => [id, fakeEl(id)]));
  const sandbox = {
    S: { allTemplates: [], selectedTemplates: [], templateConfig: null, deckSelection: { instructionTemplateId: '', libraryRuleTemplateIds: [], moduleSettings: { defaultMode: 'appendix', appendixFragmentId: '', chapterFragmentId: '', order: [], overrides: {} } }, deckEnabledTemplates: [], deckFragments: [], deckSources: { config: {}, primary: null, libraryRules: [], failed: [], loaded: true, loading: false }, deckTemplateCache: {}, deckFavCollapsed: true, currentTree: null, selectedNodeIds: [], fileTreeData: [] },
    toasts: [],
    showToast(msg) { sandbox.toasts.push(msg); },
    document: { getElementById: id => els.get(id) || null, createElement: () => fakeEl(''), querySelectorAll: () => [], addEventListener() {}, dispatchEvent() {} },
    requestAnimationFrame: () => {}, console, CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } },
    isSelected: () => false, toggleSelected() {}, renderTemplateList() {}, addAllFiltered() {},
    isCommonTemplate: t => !!t && (t.promptTemplateFavorite === true || (t.promptTemplateTags || []).includes('常用')),
    getTypeName: t => t, getTagName: t => ({ common: '常用' })[t] || t,
    getPromptConfig: async () => ({}), getPromptLibrary: async () => ({ template: [] }), fetchTemplateText: async () => ''
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/core/deckRole.js').replace(/\r\n/g, '\n').replace(/^export /gm, ''), sandbox);
  return { sandbox, els };
}
function loadModule(file, sandbox, exportNames) {
  const src = read(file).replace(/\r\n/g, '\n').replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
  vm.runInNewContext(src, sandbox);
  return sandbox;
}
const T = (id, role, extra) => Object.assign({ promptTemplateID: id, promptTemplateTitle: id, promptTemplateEnabled: true, promptTemplateDeckRole: role, promptTemplateTags: [], promptTemplateContent: { file: './library/x/' + id + '.md' } }, extra);

test('L7：C 方案——Prompt 包只列一般模板；加载时移出 Deck 专用模板并提示；结果列表无“Deck 用途”列', async () => {
  const { sandbox, els } = baseSandbox(['tmplFilterType', 'tmplFilterTag', 'tmplFilterSearch', 'tmplFilterFavorite', 'tmplFilterCount', 'tmplResultList', 'favoriteList', 'favCount', 'favToggleBtn', 'templateListBody', 'selectedCount']);
  const g1 = T('g-1', 'general', { promptTemplateTags: ['常用'] }), p1 = T('p-1', 'llmInstruction'), r1 = T('r-1', 'rule'), s1 = T('s-1', 'fragment'), n1 = T('n-1', undefined);
  sandbox.getPromptLibrary = async () => ({ template: [g1, p1, r1, s1, n1] });
  loadModule('src/pages/prompt-optimization/filters.js', sandbox);
  assert.equal(sandbox.isPromptPackageTemplate(g1), true);
  assert.equal(sandbox.isPromptPackageTemplate(n1), true, '未填写用途 = 一般模板');
  for (const t of [p1, r1, s1]) assert.equal(sandbox.isPromptPackageTemplate(t), false, t.promptTemplateDeckRole);
  sandbox.S.selectedTemplates = [g1, p1, r1, s1];
  await sandbox.loadTemplateData();
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(sandbox.S.selectedTemplates.map(t => t.promptTemplateID), ['g-1'], '非 general 移出 Prompt 包（不参与 Builder）');
  assert.ok(sandbox.toasts.some(m => /移出 3 个 Deck 专用模板/.test(m)));
  assert.equal(sandbox.getPromptTemplates().map(t => t.promptTemplateID).join(','), 'g-1,n-1');
  assert.deepEqual(sandbox.getFilteredTemplates().map(t => t.promptTemplateID), ['g-1', 'n-1'], '筛选与全部加入只用一般模板');
  assert.match(els.get('tmplFilterCount').textContent, /匹配 2 \/ 2 个一般模板/);
  const filters = read('src/pages/prompt-optimization/filters.js');
  assert.doesNotMatch(filters, /deckRoleBadge/, '结果列表不再显示 Deck 用途');
  const selected = read('src/pages/prompt-optimization/selected.js');
  assert.match(selected, /export function removeDeckOnlySelected\(\)/);
  assert.match(selected, /deck-only/);
  const html = read('prompt-optimization.html');
  assert.match(html, /id="promptGeneralHint"/);
  assert.match(html, /id="removeDeckOnlyBtn"[^>]*hidden/);
  const tmplHeader = html.slice(html.indexOf('id="tmplResultSection"'), html.indexOf('id="tmplResultList"'));
  assert.doesNotMatch(tmplHeader, /Deck 用途/);
});

test('L7：D3/D7——移除 GENERAL_NOT_IN_DECK 与“从 Prompt 包加入”；规则可“全部加入（筛选）”或“添加全部规则”', () => {
  const { sandbox, els } = baseSandbox(['deckRuleTag', 'deckRuleSearch', 'deckRuleFavorite', 'deckPrimarySearch', 'deckPrimaryTag', 'deckPrimaryFavorite', 'deckRuleFavList', 'deckRuleFavCount', 'deckRuleFavToggle', 'deckRuleSelected', 'deckRuleCount', 'deckRuleResults']);
  const S = sandbox.S;
  const p1 = T('p-1', 'llmInstruction'), r1 = T('r-1', 'rule'), r2 = T('r-2', 'rule', { promptTemplateTags: ['common', '常用'] }), g1 = T('g-1', 'general');
  loadModule('src/pages/prompt-optimization/deckRules.js', sandbox);
  // 模块顶层会把 S.deckEnabledTemplates 重置为 []，夹具必须在加载后再设置
  S.deckEnabledTemplates = [p1, r1, r2, g1];
  S.selectedTemplates = [g1];
  sandbox.getPromptLibrary = async () => ({ template: S.deckEnabledTemplates });
  const f = { tag: '', fav: false, search: '' };
  assert.equal(sandbox.deckTemplateMatches(r1, f), true);
  assert.equal(sandbox.deckTemplateMatches(r1, { ...f, tag: 'common' }), false);
  assert.equal(sandbox.deckTemplateMatches(r2, { ...f, tag: 'common' }), true);
  assert.equal(sandbox.deckTemplateMatches(r2, { ...f, fav: true }), true);
  assert.equal(sandbox.deckTemplateMatches(r1, { ...f, fav: true }), false);
  assert.equal(sandbox.deckTemplateMatches(r1, { ...f, search: 'r-1' }), true);
  assert.equal(sandbox.deckTemplateMatches(r1, { ...f, search: 'zzz' }), false);
  sandbox.addAllDeckRules();
  // vm 内数组原型来自另一 realm，deepStrictEqual 会失败；转成本 realm 副本再比较
  assert.deepEqual(Array.from(S.deckSelection.libraryRuleTemplateIds), ['r-1', 'r-2'], '添加全部规则 = Library 全部规则，不含主指令/一般模板');
  sandbox.addAllDeckRules();
  assert.ok(sandbox.toasts.includes('没有新的规则模板可加入'), '重复添加不产生副本');
  S.deckSelection.libraryRuleTemplateIds = [];
  els.get('deckRuleTag').value = 'common';
  sandbox.addAllFilteredDeckRules();
  assert.deepEqual(Array.from(S.deckSelection.libraryRuleTemplateIds), ['r-2'], '全部加入只加当前筛选结果');
  const diags = sandbox.validateDeckSelection();
  assert.ok(!diags.some(d => d.code === 'GENERAL_NOT_IN_DECK'), 'Prompt 包与 Deck 独立，不再提示 general 未进入 Deck');
  const src = read('src/pages/prompt-optimization/deckRules.js');
  assert.doesNotMatch(src, /generalNotInDeck|addRulesFromPrompt|GENERAL_NOT_IN_DECK/);
  assert.doesNotMatch(read('src/pages/prompt-optimization/deckOutput.js'), /GENERAL_NOT_IN_DECK/);
});

// ==================== 2026-12-23 16:49 用户反馈：节点预览占位 / Deck 三段标题醒目 / Module 默认展开 / HistoryLog 交付 bundleId ====================
test('L8：节点预览未选择时显示占位文本；绑定事件后即出现；选中后清除占位类', () => {
  const h1 = heading('H1'); h1.next = null;
  const ph = previewHarness([h1]);
  const box = ph.byId.get('metaPreviewContent');
  ph.context.bindNodePreviewEvents();
  assert.match(box.innerHTML, /meta-preview-empty/, '初始化即有占位');
  assert.match(box.innerHTML, /祖宗节点元数据集/, '提示显示按钮位置');
  assert.ok(box.classList.contains('is-empty'));
  assert.equal(ph.byId.get('metaPreviewFoldAll').hidden, true);
  ph.context.S.currentTree = { id: 'n-1', title: '需求 A', meta: {}, body: '内容', children: [] };
  ph.context.showNodePreview('n-1');
  assert.ok(!box.classList.contains('is-empty'), '选中后移除占位样式');
  assert.doesNotMatch(box.innerHTML, /meta-preview-empty/);
});
test('L8：Deck 三段标题醒目（底色/左侧色条/加粗），Module 附录展开且无折叠按钮', () => {
  const css = read('styles/prompt-optimization.css');
  const tail = css.slice(css.lastIndexOf('16:49（用户反馈）'));
  assert.match(tail, /\.deck-stack-head \{ padding:[^}]*background:#383838;[^}]*border-left:4px solid/);
  assert.match(tail, /#deckPrimarySection \.deck-stack-head \{ border-left-color:#6c9/);
  assert.match(tail, /#deckRuleSection \.deck-stack-head \{ border-left-color:#e9b949/);
  assert.match(tail, /\.deck-subsection-heading \{ font-size:13px; font-weight:700; color:#fff;/);
  assert.match(tail, /#deckModuleSection \.deck-stack-head \{ border-left-color:#7aa7ff; \}/);
  assert.match(tail, /#deckModuleSection #deckModuleBox \{ margin:0; border-left:4px solid #7aa7ff; \}/);
});
test('L8：HistoryLog 交付使用归档 JSON 的 bundle.id（不再用文件名，中文名不再报 bundleId 错误）', () => {
  const src = read('src/pages/prompt-historylog/index.js');
  const fn = src.slice(src.indexOf('function deliverFile'), src.indexOf('// ========== 搜索'));
  assert.match(fn, /fetchHistoryLogFile\(jsonName\)/, '先读取同名 .json');
  assert.match(fn, /json\.bundle\.id/, '从归档取 bundle.id');
  assert.match(fn, /requestDelivery\(id, \[\], jsonName\)/);
  assert.doesNotMatch(fn, /var bundleId = fileName\.replace/, '不再用文件名当 bundleId');
  const server = read('hosts/server.js');
  assert.match(server, /function strictBundleId\(id\)/, '服务端仍只接受 ASCII 安全 ID（导出目录名/URL 安全）');
});

// ==================== 2026-12-23 17:05 方案 A 改为 17:30 CSS flex（用户反馈间隙）+ 结果逐行 + 预览可折叠 ====================
test('L10：展开区由 CSS flex 占满；状态行固定视口底部；容器固定视口高度，展开区至少 160px', () => {
  const css = read('styles/prompt-optimization.css');
  const tail = css.slice(css.lastIndexOf('17:30（用户反馈）'));
  assert.match(tail, /\.opt-container \{ height:100vh; min-height:0; max-height:100vh; overflow:auto; padding:3px; \}/);
  assert.match(read('styles/prompt-optimization.css'), /#metadataSection\.is-expanded, #workspaceSection\.is-expanded, #librarySection\.is-expanded \{ flex:1 1 0; min-height:0; display:flex; flex-direction:column; \}/, 'ID 优先级覆盖 flex:0 0 auto，展开区占满剩余高度');
  const src = read('src/pages/prompt-optimization/layout.js');
  assert.match(src, /function syncRow\(\)/, '展开工作目录/Library 后按整行同步 has-expanded（折叠回调不覆盖）');
  assert.doesNotMatch(src, /parent\.classList\.toggle\('has-expanded'/, '不再由单个区域的折叠覆盖 has-expanded');
  const out = read('src/pages/prompt-optimization/deckOutput.js');
  assert.match(out, /deckPreviewOverlay'\)\.style\.display = 'flex'/, '预览块内联显示用 flex，否则内容撑出容器');
  assert.match(tail, /\.opt-collapsible\.is-expanded > \.opt-section-body \{ min-height:160px; \}/);
  assert.match(tail, /:has\(> \.deck-preview-block\.is-expanded\) \.opt-bottom-row\.has-expanded \{ flex:2 1 0; \}/);
  assert.match(css, /#workspaceBody, #metadataBody, #libraryBody \{ overscroll-behavior: contain; \}/);
  assert.match(src, /MIN_BODY_HEIGHT = 160;/);
  assert.doesNotMatch(src, /fitExpandedBody|ResizeObserver/, '不再用 JS 测量写内联高度');
});
test('L10：主指令/补充规则结果逐行排列；预览块带折叠/展开按钮，生成后默认展开，折叠只留标题行', () => {
  const css = read('styles/prompt-optimization.css');
  const tail = css.slice(css.lastIndexOf('17:30（用户反馈）'));
  assert.match(tail, /\.deck-split > \.deck-rule-results \{ display:flex; flex-direction:column;/);
  const html = read('prompt-optimization.html');
  assert.match(html, /id="deckPreviewToggle" aria-expanded="true" aria-controls="deckPreviewPanel"/);
  assert.match(html, /id="deckPreviewClose"/);
  assert.match(html, /<div id="deckPreviewPanel" class="deck-preview-panel">[\s\n]*<div class="framework-modal-body deck-preview-body">[\s\n]*<!--[\s\S]*?-->[\s\n]*<div class="deck-llm-box" id="deckLlmBox" hidden>[\s\S]*?<div id="deckPreviewContent"><\/div>[\s\n]*<div class="deck-delivery-result" id="deckDeliveryResult" hidden><\/div>[\s\n]*<\/div>[\s\n]*<div class="framework-modal-footer">/, '标题行与按钮行保持原位');
  assert.match(tail, /\.deck-preview-block\.is-collapsed \.deck-preview-panel \{ display:none !important; \}/);
  const out = read('src/pages/prompt-optimization/deckOutput.js');
  assert.match(out, /setDeckPreviewExpanded\(true\);/, '每次生成默认展开');
  // vm：initDeckPreviewFold 切换类名/aria/图标
  const { sandbox } = baseSandbox([]);
  const els = new Map();
  const cls = { set: new Set(), contains(c) { return this.set.has(c); }, toggle(c, on) { const v = on === undefined ? !this.set.has(c) : !!on; if (v) this.set.add(c); else this.set.delete(c); return v; } };
  const img = { src: '' };
  const mk = (attrs = {}) => Object.assign({ _attrs: {}, classList: Object.assign(Object.create(cls), { set: new Set() }), setAttribute(k, v) { this._attrs[k] = v; }, addEventListener(t, fn) { this['on' + t] = fn; }, querySelector: () => img }, attrs);
  for (const id of ['deckPreviewOverlay', 'deckPreviewHeader', 'deckPreviewToggle', 'deckPreviewPanel']) els.set(id, mk());
  const doc = { getElementById: id => els.get(id) || null };
  vm.runInNewContext(read('src/pages/prompt-optimization/layout.js').replace(/\r\n/g, '\n').replace(/^import .*;\n/gm, '').replace(/^export /gm, ''), sandbox);
  assert.equal(sandbox.initDeckPreviewFold(doc), 1);
  const block = els.get('deckPreviewOverlay'), toggle = els.get('deckPreviewToggle');
  assert.ok(block.classList.contains('is-expanded'));
  toggle.onclick({ preventDefault() {}, stopPropagation() {} });
  assert.ok(block.classList.contains('is-collapsed'));
  assert.equal(toggle._attrs['aria-expanded'], 'false');
  assert.match(img.src, /icon-template-expand-down\.png/);
  els.get('deckPreviewHeader').onclick({ target: { closest: () => null } });
  assert.ok(block.classList.contains('is-expanded'));
  assert.equal(toggle._attrs['aria-expanded'], 'true');
  assert.equal(sandbox.setDeckPreviewExpanded(false, doc), 1);
  assert.ok(block.classList.contains('is-collapsed'));
});
test('L9：Deck 检查清单——按 8 组归类（含节点挂载）；全部通过显示绿色“检查通过”；有问题时列出检查项与逐条问题', () => {
  const { sandbox } = baseSandbox([]);
  const extra = { getCheckedWorkspaceFiles: () => [], escapeHtml: t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'), S: sandbox.S, document: sandbox.document, globalThis: sandbox, CustomEvent: sandbox.CustomEvent };
  Object.assign(sandbox, extra);
  vm.runInNewContext(read('src/pages/prompt-optimization/deckOutput.js').replace(/\r\n/g, '\n').replace(/^import .*;\n/gm, '').replace(/^export /gm, ''), sandbox);
  const scope = { selectedIds: ['a'], total: 3, contextCount: 1, cancelledCount: 0 };
  let html = sandbox.diagnosticsHtml({ diagnostics: [], snapshot: { scope }, json: null });
  assert.match(html, /deck-check-ok deck-check-head/);
  assert.match(html, /✔ 检查通过：8 项检查未发现阻断或提示/);
  assert.match(html, /已选 1 个节点；范围 3 个；祖先上下文 1 个/);
  assert.match(html, /主指令（恰好 1 个/);
  assert.match(html, /知识库清单/);
  assert.doesNotMatch(html, /无诊断/);
  const diags = [
    { code: 'NO_PRIMARY', severity: 'blocking', blocking: true, message: '请选择恰好 1 个 LLM 指令模板' },
    { code: 'RULES_LARGE', severity: 'warning', blocking: false, message: 'Library 规则正文超过 256 KiB，请确认' },
    { code: 'NO_RULES_HINT', severity: 'info', blocking: false, message: '未选择 Library 补充规则' }
  ];
  html = sandbox.diagnosticsHtml({ diagnostics: diags, snapshot: { scope }, json: null });
  assert.match(html, /✖ 检查发现 1 个阻断、1 个提示（共检查 8 项）/);
  assert.match(html, /<li class="deck-error">✖ 主指令[^<]*（阻断 1）/);
  assert.match(html, /<li class="fm-hint">⚠ Library 补充规则[^<]*（提示 1；说明 1）/);
  assert.match(html, /发现的问题（逐条）：/);
  assert.match(html, /\[blocking\] \[NO_PRIMARY\] 请选择恰好 1 个/);
  assert.match(html, /\[warning\] \[RULES_LARGE\]/);
  assert.doesNotMatch(html, /\[info\] \[NO_RULES_HINT\]/, 'info 不计入问题');
  const groups = sandbox.groupDeckDiagnostics(diags.concat([{ code: 'X_UNKNOWN', severity: 'info' }]));
  assert.equal(groups.length, 9, '未知码归入“其他检查”');
  assert.equal(groups[2].label, '节点挂载（被挂导图可读、无循环、层级不超限；参考文件只带路径；超链接只带地址）');
  assert.equal(groups[8].label, '其他检查');
});

test('2026-12-25：Prompt 包子页签 Builder 行紧贴状态行，多余高度按结果 3 : 已选 1 分配', () => {
  const css = fs.readFileSync(path.join(ROOT, 'styles', 'prompt-optimization.css'), 'utf8');
  assert.match(css, /#templateBody \{ display:flex; flex-direction:column;/);
  assert.match(css, /#templateBody > #tmplResultSection \{ flex:3 1 70px; \}/);
  assert.match(css, /#templateBody > \.opt-selected-section \{ flex:1 1 44px; max-height:none; \}/);
  assert.match(css, /#templateBody > \.opt-ops-bar \{ flex:0 0 auto; margin-top:auto;/);
  assert.match(css, /#libraryBody\.opt-template-body \{ padding-bottom:0; \}/);
});

// ==================== 2026-12-23 16:49 用户反馈：节点预览占位 / Deck 三段标题醒目 / Module 默认展开 / HistoryLog 交付 bundleId ====================
test('L8：节点预览未选择时显示占位文本；绑定事件后即出现；选中后清除占位类', () => {
  const h1 = heading('H1'); h1.next = null;
  const ph = previewHarness([h1]);
  const box = ph.byId.get('metaPreviewContent');
  ph.context.bindNodePreviewEvents();
  assert.match(box.innerHTML, /meta-preview-empty/, '初始化即有占位');
  assert.match(box.innerHTML, /祖宗节点元数据集/, '提示显示按钮位置');
  assert.ok(box.classList.contains('is-empty'));
  assert.equal(ph.byId.get('metaPreviewFoldAll').hidden, true);
  ph.context.S.currentTree = { id: 'n-1', title: '需求 A', meta: {}, body: '内容', children: [] };
  ph.context.showNodePreview('n-1');
  assert.ok(!box.classList.contains('is-empty'), '选中后移除占位样式');
  assert.doesNotMatch(box.innerHTML, /meta-preview-empty/);
});
test('L8：Deck 三段标题醒目（底色/左侧色条/加粗），Module 追加页展开且无折叠按钮', () => {
  const css = read('styles/prompt-optimization.css');
  const tail = css.slice(css.lastIndexOf('16:49（用户反馈）'));
  assert.match(tail, /\.deck-stack-head \{ padding:[^}]*background:#383838;[^}]*border-left:4px solid/);
  assert.match(tail, /#deckPrimarySection \.deck-stack-head \{ border-left-color:#6c9/);
  assert.match(tail, /#deckRuleSection \.deck-stack-head \{ border-left-color:#e9b949/);
  assert.match(tail, /\.deck-subsection-heading \{ font-size:13px; font-weight:700; color:#fff;/);
  assert.match(tail, /\.deck-module-box > summary \{ display:none; \}/);
});
test('L8：HistoryLog 交付使用归档 JSON 的 bundle.id（不再用文件名，中文名不再报 bundleId 错误）', () => {
  const src = read('src/pages/prompt-historylog/index.js');
  const fn = src.slice(src.indexOf('function deliverFile'), src.indexOf('// ========== 搜索'));
  assert.match(fn, /fetchHistoryLogFile\(jsonName\)/, '先读取同名 .json');
  assert.match(fn, /json\.bundle\.id/, '从归档取 bundle.id');
  assert.match(fn, /requestDelivery\(id, \[\], jsonName\)/);
  assert.doesNotMatch(fn, /var bundleId = fileName\.replace/, '不再用文件名当 bundleId');
  const server = read('hosts/server.js');
  assert.match(server, /function strictBundleId\(id\)/, '服务端仍只接受 ASCII 安全 ID（导出目录名/URL 安全）');
});

// ==================== 2026-12-23 17:05：方案 A（展开区占满剩余视口高度）+ Deck 检查清单 ====================
test('L9：方案 A——展开区高度 = 视口 − 其他块，最小 160px；折叠后清除内联高度；resize 重新计算', () => {
  const { sandbox } = baseSandbox([]);
  const cls = names => ({ set: new Set(names), contains(c) { return this.set.has(c); }, toggle() {} });
  const kids = [];
  const mkEl = (h, name) => ({ offsetHeight: h, hidden: false, style: {}, classList: cls(name), children: [], setAttribute() {}, addEventListener() {}, querySelector: () => null, parentNode: null });
  const metaBody = mkEl(300, 'opt-section-body'), wsBody = mkEl(0, 'opt-section-body'), libBody = mkEl(0, 'opt-section-body');
  const mkSec = (headerH, body, parent) => { const sec = mkEl(headerH + body.offsetHeight, 'opt-section'); sec.appendChild = () => {}; sec._children = []; sec.appendChild(sec._children.push.bind(sec._children)); sec.appendChild(sec._children.pop ? undefined : undefined); sec.children = sec._children; sec._children.push(body); body.parentNode = sec; sec.parentNode = parent; return sec; };
  const deck = mkEl(200, 'opt-deck-section');
  const row = { offsetHeight: 0, classList: cls(['opt-bottom-row']), children: [], parentNode: null };
  const wsSec = mkSec(26, wsBody, row), libSec = mkSec(26, libBody, row);
  row._children = [wsSec, libSec]; row.children = row._children; row.offsetHeight = 52;
  const container = { offsetHeight: 0, classList: cls(['opt-container']), children: [mkEl(326, 'opt-section'), row, deck], parentNode: null };
  container.children[0].children = [mkEl(26, 'opt-section-header'), metaBody]; metaBody.parentNode = container.children[0];
  row.parentNode = container;
  const win = { innerHeight: 900, getComputedStyle: () => ({ rowGap: '3px', paddingBottom: '38px' }), addEventListener() {} };
  vm.runInNewContext(read('src/pages/prompt-optimization/layout.js').replace(/\r\n/g, '\n').replace(/^import .*;\n/gm, '').replace(/^export /g, ''), sandbox);
  // 视口 900 − 内边距 38 − 其他块(326 + 52 + 200) − 间距 3×2 − 2 = 276
  assert.equal(sandbox.fitExpandedBody(wsSec, wsBody, win), 276);
  assert.equal(wsBody.style.height, '276px');
  win.innerHeight = 300;
  assert.equal(sandbox.fitExpandedBody(wsSec, wsBody, win), sandbox.MIN_BODY_HEIGHT, '窗口过小时至少 160px');
  assert.equal(sandbox.MIN_BODY_HEIGHT, 160);
  wsBody.hidden = true;
  assert.equal(sandbox.fitExpandedBody(wsSec, wsBody, win), 0, '折叠时不计算');
  const src = read('src/pages/prompt-optimization/layout.js');
  assert.match(src, /addEventListener\('resize'/, '窗口变化重新计算');
  assert.match(src, /ResizeObserver/, 'Deck 预览块等变化时重新计算');
  assert.match(read('styles/prompt-optimization.css'), /#workspaceBody, #metadataBody, #libraryBody \{ overscroll-behavior: contain; \}/);
});
test('L9：Deck 检查清单——按 7 组归类；全部通过显示绿色“检查通过”；有问题时列出检查项与逐条问题', () => {
  const { sandbox } = baseSandbox([]);
  const extra = { getCheckedWorkspaceFiles: () => [], S: sandbox.S, document: sandbox.document, globalThis: sandbox, CustomEvent: sandbox.CustomEvent };
  Object.assign(sandbox, extra);
  vm.runInNewContext(read('src/pages/prompt-optimization/deckOutput.js').replace(/\r\n/g, '\n').replace(/^import .*;\n/gm, '').replace(/^export /g, ''), sandbox);
  const scope = { selectedIds: ['a'], total: 3, contextCount: 1, cancelledCount: 0 };
  let html = sandbox.diagnosticsHtml({ diagnostics: [], snapshot: { scope }, json: null });
  assert.match(html, /deck-check-ok deck-check-head/);
  assert.match(html, /✔ 检查通过：7 项检查未发现阻断或提示/);
  assert.match(html, /已选 1 个节点；范围 3 个；祖先上下文 1 个/);
  assert.match(html, /主指令（恰好 1 个/);
  assert.match(html, /知识库清单/);
  assert.doesNotMatch(html, /无诊断/);
  const diags = [
    { code: 'NO_PRIMARY', severity: 'blocking', blocking: true, message: '请选择恰好 1 个 LLM 指令模板' },
    { code: 'RULES_LARGE', severity: 'warning', blocking: false, message: 'Library 规则正文超过 256 KiB，请确认' },
    { code: 'NO_RULES_HINT', severity: 'info', blocking: false, message: '未选择 Library 补充规则' }
  ];
  html = sandbox.diagnosticsHtml({ diagnostics: diags, snapshot: { scope }, json: null });
  assert.match(html, /✖ 检查发现 1 个阻断、1 个提示（共检查 7 项）/);
  assert.match(html, /<li class="deck-error">✖ 主指令[^<]*（阻断 1）/);
  assert.match(html, /<li class="fm-hint">⚠ Library 补充规则[^<]*（提示 1；说明 1）/);
  assert.match(html, /发现的问题（逐条）：/);
  assert.match(html, /\[blocking\] \[NO_PRIMARY\] 请选择恰好 1 个/);
  assert.match(html, /\[warning\] \[RULES_LARGE\]/);
  assert.doesNotMatch(html, /\[info\] \[NO_RULES_HINT\]/, 'info 不计入问题');
  const groups = sandbox.groupDeckDiagnostics(diags.concat([{ code: 'X_UNKNOWN', severity: 'info' }]));
  assert.equal(groups.length, 8, '未知码归入“其他检查”');
  assert.equal(groups[7].label, '其他检查');
});
