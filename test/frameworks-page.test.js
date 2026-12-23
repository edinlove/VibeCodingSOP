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

test('框架页脚本：分组、收藏、停用、下载、复制路径、从框架新建；编辑/新建框架入口不存在（F2 只读）', () => {
  const src = read('src/pages/frameworks/index.js');
  assert.match(src, /createMdPreviewPanel/);
  for (const act of ['preview', 'favorite', 'toggleDisable', 'download', 'copy', 'create']) assert.match(src, new RegExp("'" + act + "'"), act);
  assert.match(src, /FRAMEWORK_CREATE/);
  assert.match(src, /FRAMEWORK_CLOSE/);
  assert.match(src, /\/api\/frameworks\/meta/);
  assert.match(src, /'vcsop\/frameworks\/' \+ it\.id \+ '\/'/);
  assert.ok(/academic-research\|paper-reading\|book-reading/.test(src), '研究类分组规则（研究/学术/论文 标签或内置研究框架）');
  assert.ok(/\\u7814\\u7a76|研究/.test(src) && /演示|汇报/.test(src), '按标签分组');
  assert.match(src, /自定义框架不能停用/);
  assert.doesNotMatch(src, /data-act="(edit|delete|new)"|openEditModal/, '一期不做框架编辑/删除/新建');
});

test('主页面框架按钮：浮层内嵌 frameworks.html；关闭/新建消息转发到旧创建弹窗（保留至用户确认）', () => {
  const panel = read('src/pages/main/frameworksPanel.js');
  assert.match(panel, /'frameworksIframe'/);
  assert.match(panel, /FRAMEWORK_CLOSE/);
  assert.match(panel, /FRAMEWORK_CREATE/);
  assert.match(panel, /requestFrameworkCreate/);
  assert.match(read('src/pages/main/index.js'), /import '\.\/frameworksPanel\.js';/);
  const html = read('index.html');
  assert.match(html, /id="frameworksBtn" data-tooltip="框架"/);
  assert.match(html, /id="frameworksOverlay"/);
  assert.match(html, /id="frameworksIframe"[^>]*data-src="frameworks\.html"/);
  const mgr = read('src/pages/main/frameworkManager.js');
  assert.match(mgr, /function visibleFrameworks\(\) \{ return index \? index\.frameworks\.filter\(f => !\(metaMap\.get\(f\.id\) \|\| \{\}\)\.disabled\) : \[\]; \}/);
  assert.match(mgr, /export async function requestFrameworkCreate\(id\)/);
  assert.match(read('styles/main.css'), /\.frameworks-page-overlay/);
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
