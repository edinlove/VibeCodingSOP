// 2026-12-27 第 8 轮批次 4（B1）：设置面板内部分组懒加载。
// 背景：settings.js 原先静态 import libraryConfig / frameworkConfig / scenarioConfig / plabPanel，并在 initSettingsExtra()
// 里调用 initLibraryConfig/initFrameworkConfig/initScenarioConfig（各自发 API）+ import voice2mdSettings，
// 而每次打开设置（默认“备份”页签）syncSettingsExtraUI() 又 reload* + loadOptTreeInfo/loadDeckScriptDirInfo/loadSlideDirInfo/loadPlabStatus
// → 首屏多下载约 75 KB 源码，启动/每次打开设置多发约 7 个 API。
// 改为：切到“配置”/“大模型API”页签时才加载（logs.js showSettingsTab → onSettingsTabShown）；
// 首次加载完成后调用 settings.js 注册的 configRefresher（刷新配置页各卡片）；之后每次打开设置且当前是“配置”页签时由
// settings.js refreshConfigTab() 刷新（只对已加载的分组调用 reload*）。
// 本模块是叶子模块：只动态 import（settings.js / logs.js 静态 import 本模块，不会循环）。
const cache = new Map(); // key → Promise
let configMods = null; // { library, framework, scenario }
let voice2mdMod = null;
let configRefresher = null;

export function lazyOnce(key, factory) {
  if (!cache.has(key)) {
    const p = Promise.resolve().then(factory).catch(err => { cache.delete(key); throw err; });
    cache.set(key, p);
  }
  return cache.get(key);
}
export function isLazyLoaded(key) { return cache.has(key); }

// settings.js 注册：配置页各卡片（工作目录 / 面向对象脚本工作目录 / Slide 输入脚本目录 / plab 知识库）的数据刷新
export function setSettingsConfigRefresher(fn) { configRefresher = typeof fn === 'function' ? fn : null; }
export function settingsConfigModules() { return configMods; }
export function settingsVoice2mdModule() { return voice2mdMod; }
export function isSettingsConfigLoaded() { return !!configMods; }
export function isSettingsVoice2mdLoaded() { return !!voice2mdMod; }

// light=true：三个分组卡片刚由 init*() 自己读过数据，refresher 只刷新轻量卡片（避免首开重复请求）
function runConfigRefresher(light) {
  if (!configRefresher) return;
  try { configRefresher(!!light); } catch (e) { console.error('刷新设置-配置页失败', e); }
}

// 配置页“框架分组&标签 / Library分组&标签 / 场景库分组&标签”三个卡片
export function loadSettingsConfig() {
  return lazyOnce('settings.config', () => Promise.all([
    import('./libraryConfig.js'),
    import('./frameworkConfig.js'),
    import('./scenarioConfig.js')
  ]).then(([library, framework, scenario]) => {
    configMods = { library, framework, scenario };
    library.initLibraryConfig();
    framework.initFrameworkConfig();
    scenario.initScenarioConfig();
    runConfigRefresher(true);
    return configMods;
  }));
}
// 配置页“voice2md 语音转写”卡片
export function loadSettingsVoice2md() {
  return lazyOnce('settings.voice2md', () => import('./voice2mdSettings.js').then(m => {
    voice2mdMod = m;
    m.initVoice2mdSettings();
    return m;
  }));
}
// 大模型API 页签（账户与密钥，只显示掩码）
export function loadSettingsApi() {
  return lazyOnce('settings.api', () => import('./apiAccounts.js'));
}

// 页签显示后的加载钩子（logs.js showSettingsTab 调用）。api 页签：模块加载完成后才通知（否则 apiAccounts 的监听还没绑定）
export function onSettingsTabShown(page, detail) {
  if (page === 'config') {
    return loadSettingsConfig().then(loadSettingsVoice2md).catch(err => { console.error('加载设置-配置页失败', err); });
  }
  if (page === 'api') {
    return loadSettingsApi().then(() => {
      try { document.dispatchEvent(new CustomEvent('vcsop-settings-api', { detail: detail || {} })); } catch (_) { /* 忽略 */ }
    }).catch(err => { console.error('加载大模型API 页失败', err); });
  }
  return Promise.resolve();
}
