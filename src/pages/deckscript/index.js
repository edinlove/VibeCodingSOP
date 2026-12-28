// 2026-12-25 DeckScript 页面入口（deckscript.html → ./src/pages/deckscript/index.js）。
// 页签 ① 面向对象脚本编辑（工作目录 + 场景配置 + 预览）；页签 ③ 面向对象场景库（参考 Library / 框架管理）。
// 主页面通过 #deckscriptOverlay 内嵌本页；本页只发消息（DECKSCRIPT_CLOSE），数据全部经 /api/deckscript/* 读写。
import { S, $, toast, postToParent } from './state.js';
import { loadDirInfo, loadTree, loadTempTree, setAsDefault } from './tree.js';
import { initBrowser, openFolderDialog, showBrowser, hideBrowser, isBrowserOpen } from './browser.js';
import { initEditor, useScenario, closePreview, isPreviewOpen, updateGenStats } from './editor.js';
import { initLibrary, loadScenarios, isEditOpen, closeEdit } from './library.js';
// 2026-12-28 第 12 批（3.4）：页签 ② 生成记录（第 13 批前按用户要求放在 ③ 场景库之前）
import { openHistory, initHistory, reuseConfig, useAsSourceItem } from './history.js';
import { initLive, openLive } from './live.js';
import { isLlmRunning, stopLlmTask } from './editor.js';
import { getActiveTask } from './tasks.js';
import { createFold } from '../../core/ui/fold.js';

// 2026-12-27 第 7 轮 Bug 2：页签①“面向对象脚本工作目录”“面向对象脚本配置”加折叠/展开（同 Prompt 页样式，createFold）
// 2026-12-27 第 9 批后追加（Q11-1/2）：两分区保持独立折叠；两个都折叠时 #dsTop 加 is-slim（只占两个标题行），
// 空出的高度全部给已展开的 b 预览（deckscript.css 中 #dsTop.is-slim 规则）。
let folds = null;
function syncTopSlim() {
  const top = $('dsTop');
  if (!top || !folds) return;
  top.classList.toggle('is-slim', folds.every(f => !f.open));
}
function initFolds() {
  folds = [
    createFold({ section: $('dsWorkdirSection'), header: $('dsWorkdirHeader'), toggle: $('dsWorkdirToggle'), body: $('dsWorkdirBody'), name: '面向对象脚本工作目录', expanded: true, onChange: syncTopSlim }),
    createFold({ section: $('dsConfigSection'), header: $('dsConfigHeader'), toggle: $('dsConfigToggle'), body: $('dsConfigBody'), name: '面向对象脚本配置', expanded: true, onChange: syncTopSlim })
  ];
  syncTopSlim();
}
function showTab(tab, detail) {
  S.tab = ['library', 'history', 'live'].includes(tab) ? tab : 'editor';
  $('dsPageEditor').hidden = S.tab !== 'editor';
  $('dsPageLibrary').hidden = S.tab !== 'library';
  $('dsPageHistory').hidden = S.tab !== 'history';
  $('dsPageLive').hidden = S.tab !== 'live';
  $('dsTabEditor').classList.toggle('is-active', S.tab === 'editor');
  $('dsTabLibrary').classList.toggle('is-active', S.tab === 'library');
  $('dsTabHistory').classList.toggle('is-active', S.tab === 'history');
  $('dsTabLive').classList.toggle('is-active', S.tab === 'live');
  $('dsTabEditor').setAttribute('aria-selected', String(S.tab === 'editor'));
  $('dsTabLibrary').setAttribute('aria-selected', String(S.tab === 'library'));
  $('dsTabHistory').setAttribute('aria-selected', String(S.tab === 'history'));
  $('dsTabLive').setAttribute('aria-selected', String(S.tab === 'live'));
  // 生成 / 取消按钮行只属于页签①；页签③ 用整块高度显示记录（底部信息栏仍固定）
  const ops = $('dsOpsBar'); if (ops) ops.hidden = S.tab !== 'editor';
  if (S.tab === 'history') openHistory();
  if (S.tab === 'live') openLive(detail);
}
async function refreshAll() {
  await Promise.all([loadDirInfo().then(() => loadTree()), loadScenarios()]);
}
async function reloadDir() {
  await loadDirInfo();
  await loadTree();
  // 2026-12-28 第 11 批（2A）：换工作目录 / 刷新不改场景，保留本次覆盖
  if (S.scenarioId) useScenario(S.scenarioId, { keepOv: true });
}

function closePage() {
  if (isLlmRunning() && !window.confirm('关闭 DeckScript 将停止正在生成的 c 任务。\n已生成的内容会保留在“实时生成”任务记录中，未完成草稿不会保存为正式 c。\n继续关闭？')) return;
  const active = getActiveTask();
  if (active) stopLlmTask(active.id);
  postToParent({ type: 'DECKSCRIPT_CLOSE' });
  if (window.self === window.top) window.close();
}

function onKeydown(e) {
  if (e.key !== 'Escape') return;
  if (isBrowserOpen()) { e.preventDefault(); e.stopPropagation(); hideBrowser(); return; }
  if (isEditOpen()) { e.preventDefault(); e.stopPropagation(); closeEdit(); return; }
  // 2026-12-27 批次 1 需求②：预览打开（展开或折叠）时 Esc 只关闭预览，不退出 DeckScript 浮层（同 Optimization）。
  if (isPreviewOpen()) { e.preventDefault(); e.stopPropagation(); closePreview(); return; }
  e.preventDefault();
  closePage();
}

window.addEventListener('message', e => {
  const d = e.data;
  if (!d || typeof d !== 'object') return;
  if (d.type === 'RELOAD_DECKSCRIPT_DIR') reloadDir();
  else if (d.type === 'SCENARIO_CONFIG_UPDATED') loadScenarios();
  else if (d.type === 'DECKSCRIPT_REQUEST_CLOSE') closePage();
});
window.addEventListener('beforeunload', e => {
  if (!isLlmRunning()) return;
  e.preventDefault(); e.returnValue = '';
  return '';
});

window.addEventListener('ds:goto-library', () => showTab('library'));
window.addEventListener('ds:goto-editor', () => showTab('editor'));
window.addEventListener('ds:open-live', e => showTab('live', e.detail));
// 2026-12-28 第 12 批（3.4）：生成记录 →“作为源 a 再生成”/“复用本次配置”，切回页签① 后执行
window.addEventListener('ds:use-as-source', e => {
  const d = (e && e.detail) || {};
  showTab('editor');
  useAsSourceItem(d).catch(err => toast('加入源文件失败：' + ((err && err.message) || err), 6000));
});
window.addEventListener('ds:reuse-config', e => {
  const run = e && e.detail && e.detail.run;
  if (!run) return;
  showTab('editor');
  reuseConfig(run);
});
window.addEventListener('ds:use-scenario', e => {
  const id = e.detail && e.detail.id;
  if (!id) return;
  const sc = S.scenarios.find(s => s.id === id);
  if (sc && sc.enabled === false) { toast('场景已停用：请先在场景库中启用'); return; }
  showTab('editor');
  // 2026-12-28 第 11 批（2A）：已有覆盖时先确认（useScenario 内 window.confirm），取消则不切换、不提示
  const before = S.scenarioId;
  if (!useScenario(id)) return;
  if (before === id) { toast('已在使用该场景：' + ((sc && sc.name) || id)); return; }
  toast('已套用场景：' + ((sc && sc.name) || id) + '（内容覆盖只作用于本次生成，不写回场景库）');
});

function init() {
  initEditor();
  initLive();
  showTab('live');
  $('dsTabEditor').addEventListener('click', () => showTab('editor'));
  $('dsTabLibrary').addEventListener('click', () => showTab('library'));
  $('dsTabHistory').addEventListener('click', () => showTab('history'));
  $('dsTabLive').addEventListener('click', () => showTab('live'));
  $('dsClose').addEventListener('click', closePage);
  $('dsCancel').addEventListener('click', closePage);
  $('dsRefresh').addEventListener('click', refreshAll);
  $('dsRefreshTree').addEventListener('click', () => loadTree());
  $('dsOpen').addEventListener('click', openFolderDialog);
  $('dsSetDefault').addEventListener('click', setAsDefault);
  document.addEventListener('keydown', onKeydown, true);
  initFolds();
  initLibrary();
  initHistory();
  initBrowser();
  postToParent({ type: 'DECKSCRIPT_READY' });
  refreshAll();
  updateGenStats();
  // 排查入口（与日志一致：不改变数据，只暴露页面内部动作）
  window.__vcsopDeckScript = { loadTempTree, showBrowser, hideBrowser, refreshAll, folds: () => folds };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
