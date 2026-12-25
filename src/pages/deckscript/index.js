// 2026-12-25 DeckScript 页面入口（deckscript.html → ./src/pages/deckscript/index.js）。
// 页签 ① 面向对象脚本编辑（工作目录 + 场景配置 + 预览）；页签 ② 面向对象场景库（参考 Library / 框架管理）。
// 主页面通过 #deckscriptOverlay 内嵌本页；本页只发消息（DECKSCRIPT_CLOSE），数据全部经 /api/deckscript/* 读写。
import { S, $, toast, postToParent } from './state.js';
import { loadDirInfo, loadTree, loadTempTree, setAsDefault } from './tree.js';
import { initBrowser, openFolderDialog, showBrowser, hideBrowser, isBrowserOpen } from './browser.js';
import { initEditor, useScenario, closePreview, updateGenStats } from './editor.js';
import { initLibrary, loadScenarios, isEditOpen, closeEdit } from './library.js';

function showTab(tab) {
  S.tab = tab === 'library' ? 'library' : 'editor';
  $('dsPageEditor').hidden = S.tab !== 'editor';
  $('dsPageLibrary').hidden = S.tab !== 'library';
  $('dsTabEditor').classList.toggle('is-active', S.tab === 'editor');
  $('dsTabLibrary').classList.toggle('is-active', S.tab === 'library');
  $('dsTabEditor').setAttribute('aria-selected', String(S.tab === 'editor'));
  $('dsTabLibrary').setAttribute('aria-selected', String(S.tab === 'library'));
}
async function refreshAll() {
  await Promise.all([loadDirInfo().then(() => loadTree()), loadScenarios()]);
}
async function reloadDir() {
  await loadDirInfo();
  await loadTree();
  if (S.scenarioId) useScenario(S.scenarioId);
}

function closePage() {
  postToParent({ type: 'DECKSCRIPT_CLOSE' });
  if (window.self === window.top) window.close();
}

function onKeydown(e) {
  if (e.key !== 'Escape') return;
  if (isBrowserOpen()) { e.preventDefault(); e.stopPropagation(); hideBrowser(); return; }
  if (isEditOpen()) { e.preventDefault(); e.stopPropagation(); closeEdit(); return; }
  const pv = $('dsPreview');
  if (pv && !pv.hidden && !pv.classList.contains('is-collapsed')) { e.preventDefault(); e.stopPropagation(); closePreview(); return; }
  e.preventDefault();
  closePage();
}

window.addEventListener('message', e => {
  const d = e.data;
  if (!d || typeof d !== 'object') return;
  if (d.type === 'RELOAD_DECKSCRIPT_DIR') reloadDir();
  else if (d.type === 'SCENARIO_CONFIG_UPDATED') loadScenarios();
});

window.addEventListener('ds:goto-library', () => showTab('library'));
window.addEventListener('ds:use-scenario', e => {
  const id = e.detail && e.detail.id;
  if (!id) return;
  const sc = S.scenarios.find(s => s.id === id);
  if (sc && sc.enabled === false) { toast('场景已停用：请先在场景库中启用'); return; }
  showTab('editor');
  useScenario(id);
  toast('已套用场景：' + ((sc && sc.name) || id) + '（页面上的修改只作用于本次生成）');
});

function init() {
  showTab('editor');
  $('dsTabEditor').addEventListener('click', () => showTab('editor'));
  $('dsTabLibrary').addEventListener('click', () => showTab('library'));
  $('dsClose').addEventListener('click', closePage);
  $('dsCancel').addEventListener('click', closePage);
  $('dsRefresh').addEventListener('click', refreshAll);
  $('dsRefreshTree').addEventListener('click', () => loadTree());
  $('dsOpen').addEventListener('click', openFolderDialog);
  $('dsSetDefault').addEventListener('click', setAsDefault);
  document.addEventListener('keydown', onKeydown, true);
  initEditor();
  initLibrary();
  initBrowser();
  refreshAll();
  updateGenStats();
  // 排查入口（与日志一致：不改变数据，只暴露页面内部动作）
  window.__vcsopDeckScript = { loadTempTree, showBrowser, hideBrowser, refreshAll };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
