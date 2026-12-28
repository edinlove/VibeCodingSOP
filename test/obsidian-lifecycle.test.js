'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');

const ROOT = path.resolve(__dirname, '..');
const notices = [];
class Plugin {
  constructor(app) { this.app = app; }
  addRibbonIcon() { return {}; }
  registerView() {}
  addCommand(command) { this.command = command; }
  addSettingTab(tab) { this.settingTab = tab; }
  async loadData() { return null; }
  async saveData() {}
}
class Notice {
  constructor(message) { notices.push(message); }
}
class Setting {
  constructor(containerEl) { this.containerEl = containerEl; (containerEl.settings || (containerEl.settings = [])).push(this); }
  setName(name) { this.name = name; return this; }
  setDesc(desc) { this.desc = desc; return this; }
}
const originalLoad = Module._load;
let Main;
try {
  Module._load = function (request, parent, isMain) {
    if (request === 'obsidian') {
      return { Plugin, Notice, Setting, ItemView: class {}, Modal: class {}, PluginSettingTab: class {} };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  Main = require(path.join(ROOT, 'hosts', 'obsidian', 'main.js'));
} finally {
  Module._load = originalLoad;
}

function createPlugin(tmpDir) {
  const plugin = Object.create(Main.prototype);
  plugin.initializeRuntime();
  plugin.settings = { dataDir: 'EdPau3' };
  plugin.app = { vault: { adapter: { basePath: tmpDir } }, workspace: { getLeavesOfType: () => [] } };
  plugin.loadSettings = async () => { plugin.settings = { dataDir: 'EdPau3' }; };
  plugin.saveData = async () => {};
  plugin.getPluginDir = () => path.join(tmpDir, 'missing-plugin-assets');
  return plugin;
}
function withTmp(run) {
  return async () => {
    const dir = fs.mkdtempSync(path.join(ROOT, 'tmp', 'obsidian-lifecycle-' + crypto.randomUUID() + '-'));
    try { await run(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  };
}

test('加载 Obsidian 只注册入口，不启动服务、不创建视图', withTmp(async dir => {
  const plugin = createPlugin(dir);
  let starts = 0;
  plugin.startServer = async () => { starts += 1; };
  let ribbon;
  plugin.addRibbonIcon = (icon, title, callback) => { ribbon = callback; return {}; };
  await plugin.onload();
  assert.equal(starts, 0);
  assert.equal(plugin.serverState, 'stopped');
  assert.equal(typeof ribbon, 'function');
  assert.equal(typeof plugin.command.callback, 'function');
  notices.length = 0;
  await ribbon();
  assert.equal(starts, 0);
  assert.equal(plugin.serverState, 'stopped');
  assert.equal(plugin.app.workspace.getLeavesOfType('vibecodingsop-view').length, 0);
  assert.match(notices[0], /服务尚未启动.*启动服务/);
}));

test('未启动时打开只提示设置页启动；手动启动后才允许打开视图', withTmp(async dir => {
  const plugin = createPlugin(dir);
  let starts = 0;
  let viewStateWrites = 0;
  const leaf = {
    setViewState: async () => { viewStateWrites += 1; },
  };
  plugin.app.workspace = { getLeavesOfType: () => [], getLeaf: () => leaf, revealLeaf: () => {} };
  plugin.startServer = async () => {
    starts += 1;
    plugin.serverState = 'running';
    plugin.serverPort = 14729;
  };
  notices.length = 0;
  await plugin.openView();
  assert.equal(starts, 0);
  assert.equal(viewStateWrites, 0);
  assert.match(notices[0], /服务尚未启动.*启动服务/);

  await plugin.startServer(); // 模拟用户在设置页显式点击“启动服务”。
  await plugin.openView();
  assert.equal(starts, 1);
  assert.equal(viewStateWrites, 1);
}));

test('启动失败不会因 Ribbon 点击自动重试，已有视图仅显示状态', withTmp(async dir => {
  const plugin = createPlugin(dir);
  let starts = 0;
  let reveals = 0;
  const existing = {};
  plugin.serverState = 'error';
  plugin.lastError = '端口 14729 已被占用';
  plugin.app.workspace = {
    getLeavesOfType: () => [existing],
    revealLeaf: leaf => { assert.equal(leaf, existing); reveals += 1; },
    getLeaf: () => { throw new Error('不应创建新视图'); },
  };
  plugin.startServer = async () => { starts += 1; };
  notices.length = 0;
  await plugin.openView();
  assert.equal(starts, 0);
  assert.equal(reveals, 1);
  assert.match(notices[0], /服务尚未启动/);
  assert.match(notices[0], /端口 14729 已被占用/);
}));

function fakeElement() {
  return {
    children: [], classes: new Set(), style: {}, text: '', listeners: {},
    addEventListener(name, listener) { this.listeners[name] = listener; },
    trigger(name) { if (this.listeners[name]) this.listeners[name](); },
    addClass(name) { this.classes.add(name); },
    removeClass(name) { this.classes.delete(name); },
    empty() { this.children = []; },
    setText(text) { this.text = text; },
    createDiv() { const child = fakeElement(); this.children.push(child); return child; },
    createEl(tag, options = {}) {
      const child = fakeElement();
      child.tag = tag;
      child.text = options.text || '';
      this.children.push(child);
      return child;
    },
  };
}
function viewFor(plugin) {
  const view = Object.create(Main._testing.VibeCodingSOPView.prototype);
  view.plugin = plugin;
  view.needsReload = true;
  view.iframe = null;
  view.containerEl = fakeElement();
  view.containerEl.children = [null, fakeElement()];
  plugin.onStatusChange = listener => {
    listener(plugin.getStatus());
    return () => {};
  };
  return view;
}

test('视图打开不自动启动；状态卡“启动服务”才是显式启动入口', withTmp(async dir => {
  const plugin = createPlugin(dir);
  let starts = 0;
  plugin.startServer = async () => { starts += 1; };
  const view = viewFor(plugin);
  await view.onOpen();
  assert.equal(starts, 0);
  assert.match(view.overlayDetail.text, /服务尚未启动.*启动服务/);
  assert.equal(view.retryButton.style.display, '');
  assert.equal(view.iframe, null);
  view.retryButton.trigger('click');
  assert.equal(starts, 1);
  await view.onClose();
  assert.equal(view.overlay, null);
}));

test('Obsidian 原生设置页显示当前插件 manifest 安装版本，不展示数据目录或服务状态冒充版本', () => {
  const containerEl = fakeElement();
  Main._testing.renderInstalledVersion(containerEl, { version: '9.8.7-test' });
  const setting = containerEl.settings[0];
  assert.equal(setting.name, '插件安装版本');
  assert.equal(setting.desc, '9.8.7-test');
  const tab = Object.create(Main._testing.VibeCodingSOPSettingTab.prototype);
  tab.plugin = { manifest: { version: '9.8.7-test' } };
  tab.containerEl = fakeElement();
  Main._testing.renderInstalledVersion(tab.containerEl, tab.plugin.manifest);
  assert.equal(tab.containerEl.settings[0].desc, tab.plugin.manifest.version);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'hosts', 'obsidian', 'manifest.json'), 'utf8'));
  assert.equal(pkg.version, manifest.version, 'Obsidian 安装版本与 VSCode 源版本一致；均由用户维护');
});
