// 2026-12-25 阶段 C（Slide）页面入口（slide.html → ./src/pages/slide/index.js）。
// 页签 ① 配置（输入脚本 c + 演示配置 + 幻灯片结构）；页签 ② SlideLibrary（交付物清单：预览 / 编辑 / 重新打包 / 打开目录 / 删除）。
// 主页面通过 #slideOverlay 内嵌本页；本页只发消息（SLIDE_CLOSE），数据全部经 /api/slide* 读写。
import { S, $, toast, postToParent, readJson } from './state.js';
import { loadDirInfo, loadTree, updateStats, setAsDefault } from './tree.js';
import { initBrowser, openFolderDialog, showBrowser, hideBrowser, isBrowserOpen } from './browser.js';
import { initConfig, loadTemplates, renderDiagnostics, renderStructure } from './config.js';
import { initLibrary, loadLibrary, renderLibrary } from './library.js';
import { initFields, isFieldsOpen, closeFields } from './fields.js';
import { initFolds as initSectionFolds, sectionFolds } from './folds.js';
import { initSlidePreview, openSlidePreview, isSlidePreviewOpen, closeSlidePreview } from './preview.js';

// 2026-12-27 第 7 轮 Bug 3：页签①三个模块加折叠/展开（同 Prompt 页样式）；
// 第 8 轮批次 2 之前改为手风琴（folds.js：同一时间只展开一个，标题栏始终可见，参考 Prompt → Optimization）。

function showTab(tab) {
  S.tab = tab === 'library' ? 'library' : 'config';
  $('slPageConfig').hidden = S.tab !== 'config';
  $('slPageLibrary').hidden = S.tab !== 'library';
  $('slTabConfig').classList.toggle('is-active', S.tab === 'config');
  $('slTabLibrary').classList.toggle('is-active', S.tab === 'library');
  $('slTabConfig').setAttribute('aria-selected', String(S.tab === 'config'));
  $('slTabLibrary').setAttribute('aria-selected', String(S.tab === 'library'));
}
async function refreshAll() {
  await Promise.all([loadDirInfo().then(() => loadTree()), loadTemplates(), loadLibrary()]);
  updateStats();
}
function closePage() {
  postToParent({ type: 'SLIDE_CLOSE' });
  if (window.self === window.top) window.close();
}
function onKeydown(e) {
  if (e.key !== 'Escape') return;
  if (isSlidePreviewOpen()) { e.preventDefault(); e.stopPropagation(); closeSlidePreview(); return; }
  if (isBrowserOpen()) { e.preventDefault(); e.stopPropagation(); hideBrowser(); return; }
  // 2026-12-27 第 7 批（C-4 C）：字段编辑抽屉打开时，Esc 只关抽屉（有未保存修改需再按一次），不退出 Slide 浮层
  if (isFieldsOpen()) { e.preventDefault(); e.stopPropagation(); closeFields(); return; }
  e.preventDefault();
  closePage();
}
window.addEventListener('message', e => {
  const d = e.data;
  if (!d || typeof d !== 'object') return;
  if (d.type === 'RELOAD_DECKSCRIPT_DIR') refreshAll();
  if (d.type === 'RELOAD_SLIDE_DIR') refreshAll();
  if (d.type === 'RELOAD_SLIDES') loadLibrary();
});
function init() {
  showTab('config');
  $('slTabConfig').addEventListener('click', () => showTab('config'));
  $('slTabLibrary').addEventListener('click', () => { showTab('library'); loadLibrary(); });
  $('slClose').addEventListener('click', closePage);
  $('slCancel').addEventListener('click', closePage);
  $('slRefresh').addEventListener('click', refreshAll);
  $('slRefreshTree').addEventListener('click', () => loadTree());
  $('slOpen').addEventListener('click', openFolderDialog);
  $('slSetDefault').addEventListener('click', setAsDefault);
  document.addEventListener('keydown', onKeydown, true);
  initSectionFolds();
  initConfig({ onGenerated: r => {
    S.lastGeneratedId = r.manifest.id;
    const url = r.url;
    // 生成后：在状态行给出预览入口（不强制新开标签页，避免弹窗拦截）
    let a = $('slPreviewLink');
    if (!a) {
      a = document.createElement('button');
      a.type = 'button';
      a.id = 'slPreviewLink';
      a.className = 'ds-btn sl-preview-link';
      a.textContent = '页内预览';
      a.addEventListener('click', () => { if (!a.dataset.url) { toast('还没有生成的交付物'); return; } const card = S.cards.find(c => c.id === S.lastGeneratedId); openSlidePreview(a.dataset.url, card && card.title || 'Slide 交付物', card && card.pages || 1); });
      $('slStatus').appendChild(a);
    }
    a.dataset.url = url;
    a.title = '页内预览刚生成的交付物：' + url;
    loadLibrary().then(() => showTab('library'));
  } });
  initLibrary();
  initFields();
  initSlidePreview();
  S.reloadLibrary = loadLibrary;
  initBrowser();
  refreshAll();
  renderDiagnostics();
  renderStructure();
  // 排查入口（只暴露页面内部动作，不改数据）
  window.__vcsopSlide = { refreshAll, showBrowser, hideBrowser, loadTree, showTab, folds: () => sectionFolds(), fieldsOpen: () => isFieldsOpen() };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
