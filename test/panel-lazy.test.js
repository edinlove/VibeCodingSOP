// 2026-12-27 第 8 轮批次 4（④ B 大模块懒加载）：B1 设置页内部分组懒加载 + B2 浮层面板注册表懒加载 + B3 悬停预取。
// 纯 Node 检查：panelRegistry.js / settingsLazy.js 的纯函数实际执行（两个模块顶层不碰 DOM）；
// 其余为源码静态装配断言（index.js 不再静态 import 面板 / apiAccounts / frameworkManager；各面板 init() 注册；modals 统一收起）。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const MAIN = 'src/pages/main/';
const load = rel => import(pathToFileURL(path.join(ROOT, rel)).href + '?t=' + Date.now() + Math.random());

test('B2 index.js：不再静态 import 5 个浮层面板 / frameworkManager / apiAccounts，改为 panelLazy.js', () => {
  const idx = read(MAIN + 'index.js');
  for (const m of ['frameworksPanel', 'deckscriptPanel', 'slidePanel', 'plabPanel', 'voice2mdPanel', 'frameworkManager', 'apiAccounts']) {
    assert.doesNotMatch(idx, new RegExp("import '\\./" + m + "\\.js'"), 'index.js 不得静态 import ' + m);
  }
  assert.match(idx, /import '\.\/panelLazy\.js';/);
  // 入口顺序：panelLazy（委托）与 modals（closeAllPanels）不依赖面板模块，保留在 settings/init 之前
  assert.ok(idx.indexOf("'./panelLazy.js'") < idx.indexOf("'./init.js'"));
  assert.match(idx, /B1\/B2|B1\/B2|批次 4/);
});

test('B2 panelRegistry.js：注册表纯函数（注册 / 未知面板 / 收起只关已打开 / 按钮映射）', async () => {
  const R = await load(MAIN + 'panelRegistry.js');
  assert.deepStrictEqual(R.panelNames().sort(), ['deckscript', 'frameworks', 'plab', 'slide', 'voice2md']);
  assert.strictEqual(R.panelButtonId('plab'), 'plabBtn');
  assert.strictEqual(R.panelButtonId('deckscript'), 'deckScriptBtn');
  const target = btn => ({ closest: sel => (sel === '#' + btn ? { id: btn } : null) });
  assert.strictEqual(R.panelNameForTarget(target('slideBtn')), 'slide');
  assert.strictEqual(R.panelNameForTarget(target('settingsBtn')), '');
  assert.strictEqual(R.panelNameForTarget(null), '');
  assert.throws(() => R.registerPanel('nope', {}), /未登记的面板/);
  const calls = [];
  R.registerPanel('plab', { show() {}, hide() { calls.push('plab'); }, isOpen: () => true });
  R.registerPanel('slide', { show() {}, hide() { calls.push('slide'); }, isOpen: () => false });
  R.registerPanel('voice2md', { show() {}, hide() { calls.push('voice2md'); }, isOpen: () => { throw new Error('x'); } });
  assert.ok(R.isPanelRegistered('plab') && !R.isPanelRegistered('frameworks'));
  R.closeLazyPanels();
  assert.deepStrictEqual(calls, ['plab', 'voice2md'], '只收起已打开的面板（isOpen 抛错也收起）');
  R.closeLazyPanels('plab');
  assert.deepStrictEqual(calls, ['plab', 'voice2md', 'voice2md']);
  await assert.rejects(R.loadPanel('nope'), /未知面板/);
  const src = read(MAIN + 'panelRegistry.js');
  for (const [name, file] of [['frameworks', 'frameworksPanel'], ['deckscript', 'deckscriptPanel'], ['slide', 'slidePanel'], ['plab', 'plabPanel'], ['voice2md', 'voice2mdPanel']]) {
    assert.match(src, new RegExp(name + ": \\{ button: '[A-Za-z0-9]+', load: \\(\\) => import\\('\\./" + file + "\\.js'\\)"), name);
  }
  assert.match(src, /mod\.init\(\)/, 'loadPanel 加载后调用 init()');
  assert.match(src, /loading\.delete\(name\)/, '加载失败可重试');
});

test('B2 面板模块：监听搬进 init()（幂等）并 registerPanel；不再互相静态 import', () => {
  const map = { frameworksPanel: 'frameworks', deckscriptPanel: 'deckscript', slidePanel: 'slide', plabPanel: 'plab', voice2mdPanel: 'voice2md' };
  const showFn = { frameworks: 'showFrameworksPage', deckscript: 'showDeckScriptPage', slide: 'showSlidePage', plab: 'showPlabPage', voice2md: 'showVoice2mdPage' };
  for (const [file, name] of Object.entries(map)) {
    const src = read(MAIN + file + '.js');
    assert.match(src, /let inited = false;\s*export function init\(\) \{\s*if \(inited\) return;/, file + '：init() 幂等');
    assert.match(src, new RegExp("registerPanel\\('" + name + "', \\{ show: " + showFn[name] + ', hide: \\w+, isOpen: \\w+ \\}\\)'), file + '：注册');
    assert.match(src, /^init\(\);$/m, file + '：加载即 init');
    assert.match(src, /addEventListener\('keydown'/, file + '：Esc 处理在 init 内');
    for (const other of Object.values(map).filter(n => n !== name)) {
      assert.doesNotMatch(src, new RegExp("from '\\./" + other + "Panel\\.js'"), file + ' 不再静态 import ' + other + 'Panel');
    }
    assert.doesNotMatch(src, /^document\.addEventListener\('click'/m, file + '：顶层不再直接绑定 click（全部在 init 内）');
    assert.doesNotMatch(src, /^window\.addEventListener\('message'/m, file + '：顶层不再直接绑定 message');
  }
  const lazy = read(MAIN + 'panelLazy.js');
  assert.match(lazy, /addEventListener\('click'/);
  assert.match(lazy, /\}, true\);/, '捕获阶段委托（先于面板自身监听）');
  assert.match(lazy, /openPanel\(name\)/);
  assert.match(lazy, /HOVER_DELAY = 100/, 'B3 悬停 100 ms 预取');
  assert.match(lazy, /addEventListener\('pointerover'/);
  assert.match(lazy, /closest\('#frameworkNewBtn'\)/, '“从框架新建”首次点击才加载 frameworkManager.js');
  assert.match(lazy, /m\.beginFrameworkCreate\(\)/);
});

test('B2 modals.js：closeAllPanels 统一收起懒加载面板', () => {
  const src = read(MAIN + 'modals.js');
  assert.match(src, /import \{ closeLazyPanels \} from '\.\/panelRegistry\.js';/);
  const body = src.slice(src.indexOf('function closeAllPanels()'), src.indexOf('function openSettingsPanel()'));
  assert.match(body, /S\.tableViewOpen = false;[\s\S]*?closeLazyPanels\(\);/, 'closeAllPanels 末尾 closeLazyPanels()');
  assert.doesNotMatch(src, /from '\.\/(frameworksPanel|deckscriptPanel|slidePanel|plabPanel|voice2mdPanel)\.js'/);
});

test('B1 settingsLazy.js：lazyOnce 缓存 / 失败可重试；settings.js 去掉 4 个静态 import', async () => {
  const L = await load(MAIN + 'settingsLazy.js');
  let n = 0;
  const a = L.lazyOnce('t.ok', () => { n++; return Promise.resolve(n); });
  const b = L.lazyOnce('t.ok', () => { n++; return Promise.resolve(n); });
  assert.strictEqual(a, b, '同一 key 返回同一个 Promise');
  assert.strictEqual(await a, 1);
  assert.strictEqual(n, 1);
  assert.ok(L.isLazyLoaded('t.ok'));
  assert.ok(!L.isLazyLoaded('t.bad'));
  await assert.rejects(L.lazyOnce('t.bad', () => { throw new Error('boom'); }), /boom/);
  assert.ok(!L.isLazyLoaded('t.bad'), '失败不缓存');
  assert.strictEqual(await L.lazyOnce('t.bad', () => Promise.resolve('retry')), 'retry');
  assert.strictEqual(L.settingsConfigModules(), null);
  assert.strictEqual(L.settingsVoice2mdModule(), null);
  await L.onSettingsTabShown('backup', {}); // 其他页签不发请求、不加载
  await L.onSettingsTabShown('log', {});
  assert.strictEqual(L.settingsConfigModules(), null);
  assert.strictEqual(L.settingsVoice2mdModule(), null);
  assert.doesNotMatch(read(MAIN + 'settingsLazy.js'), /from '\.\/(libraryConfig|frameworkConfig|scenarioConfig|voice2mdSettings|apiAccounts)\.js'/, 'settingsLazy 只用动态 import');

  const s = read(MAIN + 'settings.js');
  for (const m of ['libraryConfig', 'frameworkConfig', 'scenarioConfig', 'plabPanel']) {
    assert.doesNotMatch(s, new RegExp("import [^;]*from '\\./" + m + "\\.js'"), 'settings.js 不得静态 import ' + m);
  }
  assert.match(s, /import \{ openPanel \} from '\.\/panelRegistry\.js';/);
  assert.match(s, /setSettingsConfigRefresher\(refreshConfigTab\)/);
  assert.match(s, /function refreshConfigTab\(light\)/);
  assert.match(s, /if \(mods && !light\)/, '首开（light）不重复 reload 三个分组卡片');
  assert.match(s, /if \(isSettingsConfigLoaded\(\)\)|var mods = settingsConfigModules\(\);/, 'reload* 只对已加载分组调用');
  assert.match(s, /if \(currentSettingsPage\(\) === 'config'\) refreshConfigTab\(\);/);
  const initBody = s.slice(s.indexOf('function initSettingsExtra()'), s.indexOf('export { applyBodyDefault'));
  for (const fn of ['initLibraryConfig', 'initFrameworkConfig', 'initScenarioConfig', "import('./voice2mdSettings.js')"]) {
    assert.ok(!initBody.includes(fn), 'initSettingsExtra 不再调用 ' + fn);
  }
  const initSlide = s.slice(s.indexOf('function initSlideDirConfig()'), s.indexOf('// 2026-12-26 plab 一期'));
  assert.doesNotMatch(initSlide, /loadSlideDirInfo\(\);/, 'initSlideDirConfig 启动时不再读目录');
  assert.match(s, /openBtn\.addEventListener\('click', function\(\) \{ closeSettingsPanel\(\); openPanel\('plab'\)/, '打开 plab 页走注册表懒加载');

  const logs = read(MAIN + 'logs.js');
  assert.match(logs, /import \{ onSettingsTabShown \} from '\.\/settingsLazy\.js';/);
  assert.match(logs, /if \(page === 'config' \|\| page === 'api'\) onSettingsTabShown\(page, detail\);/);
  assert.doesNotMatch(logs, /document\.dispatchEvent\(new CustomEvent\('vcsop-settings-api'/, 'api 页签通知移到 settingsLazy（模块加载后）');

  const api = read(MAIN + 'apiAccounts.js');
  assert.match(api, /import \{ loadPanel \} from '\.\/panelRegistry\.js';/);
  assert.match(api, /loadPanel\('voice2md'\)\.then\(\(\) => \{\s*try \{ document\.dispatchEvent\(new CustomEvent\('vcsop-voice2md-open-records'\)\)/);
});
