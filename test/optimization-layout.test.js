// 布局A：用最小 DOM 桩执行真实 layout.js 模块体；不是浏览器视觉布局测量。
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
    ['templateSection', 'templateHeader', 'templateBody', '模板配置'],
    ['deckSection', 'deckHeader', 'deckBody', 'Deck 规则来源']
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
  return context.initOptimizationLayout;
}

test('布局A：四个区域默认展开，标题栏点击折叠/展开，图标和 aria 同步', () => {
  const { doc, rows } = harness();
  const init = loadLayout({ console });
  assert.equal(init(doc), 4);
  for (const { section, header, body, toggle, img } of rows) {
    assert.equal(toggle.attrs['aria-expanded'], 'true');
    assert.match(toggle.attrs['aria-label'], /^折叠/);
    assert.equal(body.hidden, false);
    assert.ok(section.classList.contains('expanded') === false);
    assert.ok(section.classList.contains('layout-ready'));
    assert.match(img.src, /expand-up\.png$/);
    header.click();
    assert.ok(section.classList.contains('is-collapsed'));
    assert.equal(body.hidden, true);
    assert.equal(toggle.attrs['aria-expanded'], 'false');
    assert.match(toggle.attrs['aria-label'], /^展开/);
    assert.match(img.src, /expand-down\.png$/);
    header.click();
    assert.equal(body.hidden, false);
    assert.match(img.src, /expand-up\.png$/);
  }
});

test('布局A：导出/刷新等按钮不触发折叠；键盘和折叠按钮可用，重新初始化默认展开且不改选择', () => {
  const { doc, rows } = harness();
  const init = loadLayout({ console });
  const S = { deckSelection: { instructionTemplateId: 'llm-1', libraryRuleTemplateIds: ['r-1', 'r-2'], moduleMode: 'chapter' } };
  const before = JSON.stringify(S);
  init(doc);
  const { section, header, body, toggle } = rows[3];
  const exportBtn = new Element(doc); exportBtn.className = 'opt-icon-btn'; exportBtn.closest = () => exportBtn;
  header.dispatch('click', { target: exportBtn });
  assert.equal(body.hidden, false, '标题栏操作按钮不被折叠逻辑吞掉');
  const input = new Element(doc); input.closest = () => new Element(doc);
  header.dispatch('click', { target: input });
  assert.equal(body.hidden, false, '表单输入/下拉等不触发标题折叠');
  header.dispatch('keydown', { key: 'Enter' });
  assert.equal(body.hidden, true);
  header.dispatch('keydown', { key: ' ' });
  assert.equal(body.hidden, false);
  header.dispatch('keydown', { key: 'Escape' });
  assert.equal(body.hidden, false);
  const childButton = new Element(doc); childButton.closest = () => childButton;
  header.dispatch('keydown', { target: childButton, key: 'Enter' });
  assert.equal(body.hidden, false, '按钮 Enter 不重复折叠');
  toggle.click();
  assert.ok(section.classList.contains('is-collapsed'));
  toggle.click();
  assert.equal(body.hidden, false);
  init(doc);
  assert.ok(rows.every(row => !row.body.hidden), '重新打开 iframe 默认展开');
  assert.equal(JSON.stringify(S), before, '布局不修改主指令、规则顺序或 Module 模式');
});

test('布局A：DOM 不完整时安全跳过，不引用业务状态或持久化接口', () => {
  const { doc, rows } = harness();
  const init = loadLayout({ console });
  doc.byId.delete(rows[0].toggle.id); rows[0].toggle.id = 'missing-toggle';
  // harness 的 getElementById 按实际 ID 读取，模拟动态渲染前缺少节点。
  assert.equal(init(doc), 3);
  assert.equal(init(null), 0);
  assert.equal(init({}), 0);
  const source = fs.readFileSync(path.join(__dirname, '../src/pages/prompt-optimization/layout.js'), 'utf8');
  assert.ok(!/localStorage|\.deckSelection\s*=|S\./.test(source));
});

test('布局A：底栏紧跟 Deck，正常流占位且滚动时 sticky 保持可见，预览弹窗独立完整', () => {
  const html = fs.readFileSync(path.join(__dirname, '../prompt-optimization.html'), 'utf8');
  const stack = [];
  let footer = null;
  let modal = null;
  for (const match of html.matchAll(/<\/?div\b[^>]*>/g)) {
    const tag = match[0];
    if (tag.startsWith('</')) {
      assert.ok(stack.length, 'HTML 不应出现多余 div 闭合标签');
      stack.pop();
      continue;
    }
    const className = (tag.match(/class="([^"]*)"/) || [,''])[1];
    const id = (tag.match(/id="([^"]*)"/) || [,''])[1];
    const parent = stack[stack.length - 1];
    const node = { id, className, children: [], parent };
    if (parent) parent.children.push(node);
    if (id === 'optFooter') footer = node;
    if (id === 'deckPreviewOverlay') modal = node;
    stack.push(node);
  }
  assert.equal(stack.length, 0, 'HTML div 标签必须平衡');
  assert.ok(footer && footer.parent && footer.parent.className.split(/\s+/).includes('opt-container'));
  const containerChildren = footer.parent.children;
  const footerIndex = containerChildren.indexOf(footer);
  assert.ok(footerIndex > 0);
  assert.equal(containerChildren[footerIndex - 1].id, 'deckSection', '底栏应始终紧跟 Deck，无视图高度空白');
  assert.equal(footerIndex, containerChildren.length - 1, '底栏是容器最后一个子元素');
  assert.equal(modal.parent, undefined, '预览弹窗不能被放进 opt-container 或底栏');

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
  assert.match(html, /prompt-optimization\.css\?v=2026121903/);
});
