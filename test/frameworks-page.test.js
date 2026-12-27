// 2026-12-24 框架管理页（一期）：静态装配检查；不依赖浏览器。
// 布局参考 Prompt Library；右侧 Markdown 预览与工具栏“Markdown预览”共用 src/core/mdPreview.js。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('frameworks.html：引用预览面板、目录与列表容器，入口为 ES module', () => {
  const html = read('frameworks.html');
  for (const id of ['fwList', 'fwPreviewPanel', 'fwPreviewContent', 'fwToc', 'fwTocToggle', 'fwTocWrapper', 'fwSearch', 'fwFilterTag', 'fwFilterSource', 'fwShowDisabled', 'fwClose']) {
    assert.match(html, new RegExp('id="' + id + '"'), id);
  }
  assert.match(html, /styles\/frameworks\.css/);
  assert.match(html, /styles\/scrollbars\.css/);
  assert.match(html, /assets\/marked\.min\.js/);
  assert.match(html, /type="module" src="\.\/src\/pages\/frameworks\/index\.js"/);
  assert.match(html, /class="md-preview-resize-handle"/, '与工具栏 Markdown预览相同的可调宽分割线');
  assert.doesNotMatch(html, /<script>(?!<\/script>)/, '无内联脚本');
});

test('框架页脚本：配置驱动分组/标签/来源/显示；收藏、停用（隐藏/显示图标）、下载、复制路径、编辑卡片信息、从框架新建', () => {
  const src = read('src/pages/frameworks/index.js');
  assert.match(src, /createMdPreviewPanel/);
  for (const act of ['preview', 'favorite', 'toggleDisable', 'download', 'copy', 'create', 'edit']) assert.match(src, new RegExp("'" + act + "'"), act);
  assert.match(src, /FRAMEWORK_CREATE/);
  assert.match(src, /FRAMEWORK_CLOSE/);
  assert.match(src, /\/api\/frameworks\/meta/);
  assert.match(src, /\/api\/frameworks\/config/, '分组/标签/来源/显示来自设置');
  assert.match(src, /reset: true/, '恢复默认信息');
  assert.match(src, /icon-framework-disable\.png/);
  assert.match(src, /icon-framework-enable\.png/);
  assert.match(src, /icon-edit-node-info\.png/, '编辑按钮复用已有编辑图标');
  assert.match(src, /FRAMEWORK_CONFIG_UPDATED/);
  assert.match(src, /'vcsop\/frameworks\/' \+ \(it\.dir \|\| it\.id\) \+ '\/'/);
  assert.doesNotMatch(src, /index\.json 中没有框架/, '空列表文案不再引用手写 index.json');
  assert.doesNotMatch(read('frameworks.html'), /fwTabPreview|fwDownload|md-panel-tabs/, '预览头部不再有预览/下载按钮');
  assert.doesNotMatch(src, /downloadBtn|getFileName/, '不再绑定预览头部下载');
  assert.match(src, /自定义框架不能停用/);
  assert.doesNotMatch(src, /data-act="(delete|new)"|createFrameworkFile/, '不做框架新建/删除文件（骨架只读，F2）');
  const html = read('frameworks.html');
  for (const id of ['fwEditOverlay', 'fwEditName', 'fwEditDesc', 'fwEditTags', 'fwEditUseCases', 'fwEditDefaultVariant', 'fwEditReset', 'fwEditSave', 'fwEditReadonly', 'fwTagOptions']) {
    assert.match(html, new RegExp('id="' + id + '"'), id);
  }
  const css = read('styles/frameworks.css');
  for (const cls of ['.fw-edit-overlay', '.fw-edit-modal', '.fw-edited', '--fw-cols']) assert.ok(css.includes(cls), cls);
  for (const png of ['assets/icon-framework-disable.png', 'assets/icon-framework-enable.png']) assert.ok(fs.existsSync(path.join(ROOT, png)), png);
});

test('主页面框架按钮：浮层内嵌 frameworks.html；旧“框架管理”弹窗已删除，“从框架新建”预选默认变体', () => {
  const panel = read('src/pages/main/frameworksPanel.js');
  assert.match(panel, /'frameworksIframe'/);
  assert.match(panel, /FRAMEWORK_CLOSE/);
  assert.match(panel, /FRAMEWORK_CREATE/);
  assert.match(panel, /requestFrameworkCreate/);
  // 2026-12-27 第 8 轮批次 4（B2）：框架面板改为懒加载（panelRegistry.js 动态 import，点击“框架”按钮时加载）
  assert.doesNotMatch(read('src/pages/main/index.js'), /import '\.\/frameworksPanel\.js';/);
  assert.match(read('src/pages/main/panelRegistry.js'), /import\('\.\/frameworksPanel\.js'\)/);
  const html = read('index.html');
  assert.match(html, /id="frameworksBtn" data-tooltip="框架"/);
  assert.match(html, /id="frameworksOverlay"/);
  assert.match(html, /id="frameworksIframe"[^>]*data-src="frameworks\.html"/);
  assert.doesNotMatch(html, /frameworkManageOverlay|frameworkManageBtn|frameworkManageList/, '旧框架管理弹窗已删除');
  const mgr = read('src/pages/main/frameworkManager.js');
  assert.match(mgr, /function visibleFrameworks\(\) \{ return index \? index\.frameworks\.filter\(f => !\(metaMap\.get\(f\.id\) \|\| \{\}\)\.disabled\) : \[\]; \}/);
  assert.match(mgr, /export async function requestFrameworkCreate\(id\)/);
  assert.doesNotMatch(mgr, /showFrameworkManager|frameworkManageDetail/);
  assert.match(mgr, /defaultVariant/);
  assert.match(read('styles/main.css'), /\.frameworks-page-overlay/);
  // 2026-12-24：从框架新建不关闭框架页；子弹窗可见时 Esc 不关框架页
  const branch = panel.slice(panel.indexOf("event.data.type === 'FRAMEWORK_CREATE'"));
  assert.doesNotMatch(branch.slice(0, branch.indexOf('});')), /hideFrameworksPage\(\)/, '打开新建弹窗时框架页保持显示');
  assert.match(panel, /if \(dialogOpen\(\)\)/, '子弹窗打开时 Esc 只关子弹窗');
  assert.match(html, /<button type="button" class="prompt-close-btn" id="frameworkCreateClose"/, '新建弹窗关闭按钮与框架页同款');
});

test('设置 → 配置：框架分组&标签在 Library 上方，四子页签；Library 增加“模板来源”子页签（模板标签之后）', () => {
  const html = read('index.html');
  const fw = html.indexOf('id="settingsFrameworkConfig"'), lib = html.indexOf('id="settingsLibraryConfig"');
  assert.ok(fw > -1 && fw < lib, '框架分组&标签位于 Library分组&标签 上方');
  const block = html.slice(fw, lib);
  for (const id of ['fwCfgSubtabs', 'fwCfgList', 'fwCfgAddBtn', 'fwCfgSaveBtn', 'fwCfgResetBtn', 'fwCfgShowDisabled', 'fwCfgPerRow', 'fwCfgPreviewWidth', 'fwCfgDisplay']) assert.match(block, new RegExp('id="' + id + '"'), id);
  for (const kind of ['group', 'tag', 'source', 'display']) assert.match(block, new RegExp('data-kind="' + kind + '"'), kind);
  const libBlock = html.slice(lib, html.indexOf('id="settingsPageAppearance"'));
  assert.match(libBlock, /data-kind="tag">模板标签<\/button>\s*<button type="button" class="settings-subtab" data-kind="source">模板来源<\/button>/, '模板来源在模板标签之后');
  const fc = read('src/pages/main/frameworkConfig.js');
  assert.match(fc, /\/api\/frameworks\/config/);
  assert.match(fc, /splitList/);
  assert.match(read('styles/main.css'), /\.fwcfg-row \{[^}]*flex-wrap: nowrap;/, '框架分组每行单行不换行');
  // 2026-12-27 第 8 轮批次 4（B1）：initFrameworkConfig 移到 settingsLazy.js（切到“配置”页签时加载）
  assert.match(read('src/pages/main/settingsLazy.js'), /initFrameworkConfig\(\);/);
  assert.match(read('src/pages/main/settings.js'), /reloadFrameworkConfig\(\)/);
  const lc = read('src/pages/main/libraryConfig.js');
  assert.match(lc, /promptTemplateSources/);
  assert.match(lc, /noAdd: true, noDelete: true/);
});

test('Library：模板来源筛选、卡片“一般模板”右侧同款徽标、编辑弹窗只读来源', () => {
  const html = read('prompt-library.html');
  assert.match(html, /id="libFilterSource"><option value="">全部模板来源/);
  assert.match(html, /id="mSourceRow" hidden/);
  const render = read('src/pages/prompt-library/render.js');
  assert.match(render, /\/api\/library\/sources|S\.sources/);
  assert.match(render, /f\.source && libSourceOf\(t\) !== f\.source/);
  assert.match(render, /card-deck-role card-source source-' \+ src/, '来源徽标与 Deck 用途同款样式');
  const idx = render.indexOf("card-deck-role role-'"), src = render.indexOf('card-deck-role card-source');
  assert.ok(idx > -1 && src > idx, '来源徽标紧跟“一般模板”右侧');
  const modal = read('src/pages/prompt-library/modal.js');
  assert.match(modal, /function renderSource\(template\)/);
  assert.match(modal, /loadSources\(\)/);
  const api = read('src/pages/prompt-library/api.js');
  assert.match(api, /export function loadSources\(\)/);
});

test('构建入口：Vite、build-frontend、插件包白名单均包含 frameworks.html；seeds 随包发布', () => {
  assert.match(read('vite.config.mjs'), /frameworks: page\('frameworks\.html'\)/);
  const bf = require(path.join(ROOT, 'scripts', 'build-frontend.js'));
  assert.ok(bf.PAGES.includes('frameworks.html'));
  const pkg = JSON.parse(read('package.json'));
  const files = pkg.files.join(' ');
  assert.match(files, /frameworks\.html/);
  assert.match(files, /seeds/);
  assert.doesNotMatch(files.split(/\s+/).filter(f => /^\/?(library|frameworks)\/?$/.test(f)).join(' '), /./, '包根不含用户数据目录');
});

test('共享预览模块导出与工具栏预览一致的辅助函数', () => {
  const src = read('src/core/mdPreview.js');
  for (const fn of ['collectHeadings', 'tocHtml', 'renderMarkdownPreview', 'toggleToc', 'createMdPreviewPanel']) {
    assert.match(src, new RegExp('export (async )?function ' + fn + '\\b'), fn);
  }
  const css = read('styles/frameworks.css');
  for (const cls of ['.md-panel-header', '.md-preview-container', '.md-preview-content', '.toc-wrapper', '.toc-toggle-btn', '.md-preview-toc', '.metadata-header', '.metadata-content', '.fw-card', '.fw-source']) {
    assert.ok(css.includes(cls), cls);
  }
});
