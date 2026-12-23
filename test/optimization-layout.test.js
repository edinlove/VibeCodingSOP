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
  assert.doesNotMatch(html, /id="deckPreviewPanel"/, '上一版内嵌预览面板已移除');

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
  assert.match(html, /id="deckAddRulesFromPrompt"/);
  for (const id of ['deckModuleDefaultMode', 'deckAppendixFragment', 'deckChapterFragment', 'deckAppendixFragView', 'deckChapterFragView', 'deckModuleRefresh', 'deckModuleTableBody', 'deckFragViewerOverlay', 'deckFragViewerSource']) {
    assert.match(html, new RegExp('id="' + id + '"'), id);
  }
  assert.doesNotMatch(html, /id="deckModuleMode"/, '旧二选一下拉已被逐模块设置替换');
  assert.ok(html.indexOf('id="deckFragViewerOverlay"') > html.indexOf('id="deckPreviewOverlay"'), '片段原文查看器独立于预览块');

  const css = fs.readFileSync(path.join(__dirname, '../styles/prompt-optimization.css'), 'utf8');
  const layout = css.slice(css.lastIndexOf('/* 布局A'));
  const rules = [...layout.matchAll(/\.opt-footer\s*\{([^}]*)\}/g)].map(m => m[1]).filter(r => /position/.test(r));
  const footerRule = rules[rules.length - 1] || '';
  assert.match(footerRule, /position\s*:\s*fixed/, '状态行固定在页面底部');
  assert.match(footerRule, /bottom\s*:\s*0/);
  assert.match(footerRule, /left\s*:\s*0/);
  assert.match(footerRule, /right\s*:\s*0/);
  const containerRule = (layout.match(/\.opt-container\s*\{([^}]*)\}/) || [,''])[1];
  assert.doesNotMatch(containerRule, /min-height\s*:\s*100vh/);
  assert.match(containerRule, /min-height\s*:\s*0/);
  assert.match(containerRule, /padding\s*:[^;]*calc\([^)]*\)/, '容器底部预留状态行高度，末尾内容不被遮挡');
  assert.doesNotMatch(layout, /padding-bottom\s*:\s*52px/);
  const blockRule = (layout.match(/\.deck-preview-block\s*\{([^}]*)\}/) || [,''])[1];
  assert.match(blockRule, /position\s*:\s*relative/, '预览块不再覆盖页面');
  assert.match(blockRule, /display\s*:\s*block/);
  const rowRule = [...layout.matchAll(/\.opt-bottom-row\s*\{([^}]*)\}/g)].map(m => m[1]).filter(r => /flex-direction/.test(r)).pop() || '';
  assert.match(rowRule, /flex-direction\s*:\s*column/, '工作目录与 Library 上下排列');
  assert.doesNotMatch(rowRule, /flex-direction\s*:\s*row/);
  assert.match(layout, /#workspaceSection, #librarySection\s*\{[^}]*width\s*:\s*100%/, '两区整行宽度');
  assert.doesNotMatch(layout, /#(workspace|library)Section\s*\{[^}]*flex\s*:\s*[23]\s+1\s+0/, '不再 40/60 并排');
  assert.doesNotMatch(layout, /@media\s*\(max-width\s*:\s*(860|700)px\)/, '不设窄区/宽区断点');
  assert.match(layout, /\.deck-rule-grid\s*\{[^}]*grid-template-columns\s*:\s*minmax\(0, \.9fr\) minmax\(0, 1\.1fr\)/, 'Deck 区始终双列');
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
  assert.match(html, /prompt-optimization\.css\?v=2026122321/);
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
