// B1：不引入浏览器依赖，用最小 DOM 桩执行真实 frameworkManager 模块体。
// 重点回归：showFrameworkCreate 在名称输入框尚未创建时，不得访问 input.value。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Element {
  constructor(id = '') {
    this.id = id; this.value = ''; this.disabled = false; this.textContent = '';
    this.className = ''; this.children = []; this.style = {}; this.handlers = {};
    this._html = ''; this.classList = { toggle() {} };
  }
  set innerHTML(html) {
    this._html = String(html);
    if (html === '') this.children = [];
    for (const m of this._html.matchAll(/\bid="([A-Za-z0-9_-]+)"/g)) {
      if (!this.owner.byId.has(m[1])) {
        const el = this.owner.el(m[1]); el.owner = this.owner; this.owner.byId.set(m[1], el);
      }
    }
  }
  get innerHTML() { return this._html; }
  appendChild(el) { this.children.push(el); if (el.id) this.owner.byId.set(el.id, el); }
  addEventListener(event, cb) { (this.handlers[event] ||= []).push(cb); }
  click() { for (const cb of this.handlers.click || []) cb({ target: this }); }
}

function harness() {
  const byId = new Map();
  const document = {
    el(id) {
      if (!byId.has(id)) { const el = new Element(id); el.owner = document; byId.set(id, el); }
      return byId.get(id);
    },
    byId,
    getElementById(id) { return byId.get(id) || null; },
    createElement() { return document.el(''); },
    querySelectorAll(sel) { return [...byId.values()].filter(el => el.className.split(/\s+/).includes('fm-list-item')); },
    addEventListener() {},
  };
  for (const id of ['filePickerOverlay', 'frameworkCreateOverlay', 'frameworkCreateConfirm', 'frameworkCreateList', 'frameworkCreateDetail']) document.el(id);
  document.byId.delete('');
  const S = {};
  const toast = [];
  const API = {
    countNodes(s) { return { nodes: 1 + (s.children || []).length, chapters: (s.children || []).length }; },
    validateFrameworkAsset() { return []; },
    selectVariantSkeleton(f) { return { skeleton: f.skeleton }; },
    buildFrameworkFileName(f, variant, name) { return { fileName: (name || f.name + '-完整骨架') + '.md' }; },
  };
  const moduleApi = { loadFrameworkIndex, loadFrameworkAsset, frameworkAssetUrl() { return '/test'; } };
  async function loadFrameworkIndex() { return { frameworks: [{ id: 'research', name: '学术研究', path: 'frameworks/research/framework.json' }] }; }
  async function loadFrameworkAsset() { return { id: 'research', name: '学术研究', description: '测试', skeleton: { title: '研究', type: 'R', children: [{ title: '第一章', type: 'R' }] }, variants: [] }; }
  const context = {
    document, S, console, setTimeout, clearTimeout,
    navigator: {}, globalThis: { VCSOPFrameworkInstantiate: API },
    loadFrameworkIndex, loadFrameworkAsset, frameworkAssetUrl: moduleApi.frameworkAssetUrl,
    escapeHtml: String,
    showToastMsg: msg => toast.push(msg),
    hasFormatErrors: () => false, hasUnsavedChanges: () => false, hideFilePicker() {}, loadTodoFile() {},
    fetch: async () => ({ ok: true, json: async () => ({ files: [] }) }),
    open(id) { document.el(id).style.display = 'flex'; },
    close(id) { const el = document.getElementById(id); if (el) el.style.display = 'none'; },
  };
  return { context, document, toast };
}

function moduleBody() {
  // Windows Git/迁移副本常为 CRLF；Node 26 的 vm 不沿用旧版隐式 ESM 解析。
  // 先规范化行尾，再剥离单行 import/export，执行真实模块函数体。
  return fs.readFileSync(path.join(__dirname, '../src/pages/main/frameworkManager.js'), 'utf8')
    .replace(/\r\n?/g, '\n').replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
}

test('框架新建：初始名称字段尚未创建也能加载索引与第一份框架', async () => {
  const source = moduleBody();
  const { context, document, toast } = harness();
  await vm.runInNewContext(source + '\nshowFrameworkCreate();', context);
  await new Promise(r => setTimeout(r, 20));
  const list = document.el('frameworkCreateList');
  assert.equal(list.children.length, 1);
  assert.ok(!list.innerHTML.includes('加载框架'));
  assert.ok(!list.innerHTML.includes('读取失败'));
  assert.equal(document.el('frameworkCreateName').value, '学术研究-完整骨架');
  assert.equal(document.el('frameworkCreateConfirm').disabled, false);
  assert.deepEqual(toast, []);
});

test('框架新建：框架模块缺失时不打开弹窗、不抛异常', async () => {
  const source = moduleBody();
  const { context, document, toast } = harness();
  context.globalThis = {};
  await vm.runInNewContext(source + '\nshowFrameworkCreate();', context);
  assert.equal(document.el('frameworkCreateOverlay').style.display, undefined);
  assert.equal(toast.length, 1);
  assert.match(toast[0], /框架模块未加载/);
});
