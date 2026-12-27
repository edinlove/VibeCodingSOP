// 2026-12-27 性能：首帧主题 / 网格类（index.html 内联脚本）+ 面板 iframe 悬停预取 / plab 空闲预载
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');
const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const MAIN = 'src/pages/main/';
const load = rel => import(pathToFileURL(path.join(ROOT, rel)).href + '?t=' + Date.now() + Math.random());

function bootScript() {
  const html = read('index.html');
  const b = html.indexOf('<body>');
  assert.ok(b > 0, 'index.html 有 <body>');
  const s = html.indexOf('<script>', b);
  const e = html.indexOf('</script>', s);
  const toast = html.indexOf('id="globalToast"', b);
  assert.ok(s > b && s < toast, '启动脚本紧跟在 <body> 之后、globalToast 之前（首帧前执行）');
  return html.slice(s + 8, e);
}
function runBoot(ls) {
  const classes = new Set();
  const classList = { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c), toggle: (c, on) => { on ? classes.add(c) : classes.delete(c); } };
  vm.runInNewContext(bootScript(), { document: { body: { classList } }, localStorage: { getItem: k => (k in ls ? ls[k] : null) }, Object });
  return classes;
}

test('首帧：index.html 启动脚本在 <body> 后立即给网格 / 主线条加类（默认开）', () => {
  const c = runBoot({});
  assert.ok(c.has('style-grid-bg'), '网格默认开');
  assert.ok(c.has('style-priority-band') && c.has('style-status-band'));
  for (const k of ['style-mainline-red', 'style-mainline-thick', 'style-conn-anim', 'style-node-glow']) assert.ok(c.has(k), k);
  assert.ok(!c.has('vcsop-light'), '默认深色');
});

test('首帧：键名与 state.js / modals.js / settings.js 一致，用户关闭网格 / 浅色 / 字号也首帧生效', () => {
  const state = read(MAIN + 'state.js');
  const boot = bootScript();
  for (const [id, cls] of [['stylePriorityBand', 'style-priority-band'], ['styleStatusBand', 'style-status-band'], ['styleGridBg', 'style-grid-bg']]) {
    assert.match(state, new RegExp("id: '" + id + "',\\s+cls: '" + cls + "'"), 'state.js 定义 ' + id);
    assert.ok(boot.includes(id + ": '" + cls + "'"), '启动脚本包含 ' + id);
  }
  const always = (state.match(/S\.ALWAYS_ON_STYLES = \[([^\]]+)\]/) || [])[1] || '';
  const list = always.split(',').map(s => s.trim().replace(/'/g, '')).filter(Boolean);
  assert.ok(list.length >= 4);
  for (const cls of list) assert.ok(boot.includes("'" + cls + "'"), '启动脚本包含常驻类 ' + cls);
  assert.match(read(MAIN + 'modals.js'), /var key = 'md_style_' \+ item\.id;/, 'modals 用 md_style_ + id');
  assert.match(read(MAIN + 'settings.js'), /document\.body\.classList\.toggle\('vcsop-light', theme === 'light'\)/);
  let c = runBoot({ md_style_styleGridBg: '0' });
  assert.ok(!c.has('style-grid-bg') && c.has('style-status-band'), '关闭网格');
  c = runBoot({ md_theme: 'light', md_font_size: '14' });
  assert.ok(c.has('vcsop-light') && c.has('vcsop-font-14'));
  c = runBoot({ md_font_size: '13' });
  assert.ok(!c.has('vcsop-font-13') && !c.has('vcsop-font-12'));
});

test('面板预取：panelRegistry 的面板 → iframe 映射齐全，iframe 在 index.html 中带 data-src；prefetchPanelFrame 只设一次 src', async () => {
  const R = await load(MAIN + 'panelRegistry.js');
  const html = read('index.html');
  const expect = { frameworks: 'frameworksIframe', deckscript: 'deckscriptIframe', slide: 'slideIframe', plab: 'plabIframe', voice2md: 'voice2mdIframe', prompt: 'promptOptimizationFrame' };
  for (const [name, id] of Object.entries(expect)) {
    assert.strictEqual(R.panelFrameId(name), id);
    const tag = (html.match(new RegExp('<iframe[^>]*id="' + id + '"[^>]*>')) || [''])[0];
    assert.ok(/data-src=/.test(tag), id + ' 是 data-src 懒加载');
  }
  const el = { attrs: { 'data-src': 'slide.html' }, getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; } };
  const sets = [];
  global.document = { getElementById: id => (id === 'slideIframe' ? { getAttribute: el.getAttribute.bind(el), setAttribute: (k, v) => { sets.push(k + '=' + v); el.attrs[k] = v; } } : null) };
  try {
    assert.ok(R.prefetchPanelFrame('slide'));
    assert.deepStrictEqual(sets, ['src=slide.html']);
    R.prefetchPanelFrame('slide');
    assert.deepStrictEqual(sets, ['src=slide.html'], '已设 src 不重复');
    assert.strictEqual(R.prefetchPanelFrame('nope'), null);
  } finally { delete global.document; }
  const src = read(MAIN + 'panelRegistry.js');
  assert.match(src, /export function prefetchPanelFrame\(name\)/);
});

test('面板预取：panelLazy 悬停后加载模块并预取 iframe；Prompt 按钮也预取；空闲只预载 plab', () => {
  const src = read(MAIN + 'panelLazy.js');
  assert.match(src, /loadPanel\(name\)\.then\(\(\) => prefetchPanelFrame\(name\)\)/);
  assert.match(src, /closest\('#promptBtn'\)[\s\S]{0,200}prefetchPanelFrame\('prompt'\)/);
  assert.match(src, /export const IDLE_PRELOAD = \['plab'\];/);
  assert.match(src, /requestIdleCallback[\s\S]{0,200}timeout: 2500/);
  assert.match(src, /window\.__vcsopNoIdlePreload/);
  assert.match(src, /window\.addEventListener\('load', start, \{ once: true \}\)/);
  assert.match(src, /loadPanel\('plab'\)\.then\(\(\) => prefetchPanelFrame\('plab'\)\)/);
});
