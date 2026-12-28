#!/usr/bin/env node
/**
 * P4（2026-12-23）：Vite 前端构建 + 产物自检。
 * - 5 个页面入口由 vite.config.mjs 声明；assets/styles/js 由插件复制进 dist/。
 * - 2026-12-24：library/frameworks 不再进 dist（属于用户数据 <数据目录>/vcsop/，内置部分在项目根 seeds/）。
 * - 产物检查：页面存在、引用带哈希的 /assets/*.js、不再引用 /src/、运行时静态文件齐全。
 * - VS Code / Obsidian 打包脚本都先调用本脚本，再把 dist/ 内容平铺到包根（宿主包布局不变）。
 * 用法：node scripts/build-frontend.js [--skip-check]
 * 报告：tmp/frontend-build.json
 * 2026-12-27 第 7 批后修：整个构建（vite build + 产物检查）在跨进程锁 node_modules/.vite/vcsop-build.lock 内执行
 * （scripts/build-lock.js），serve:dist:watch、测试与打包脚本同时构建时排队，不再互相清空 dist。
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { withBuildLock } = require('./build-lock.js');
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DIST = path.join(PROJECT_ROOT, 'dist');
// 2026-12-25 阶段 B：deckscript.html（DeckScript：面向对象内容提示词 b）
// 2026-12-25 阶段 C：slide.html（Slide：c → 套模板编译展示页）
// 2026-12-26 voice2md 一期：voice2md.html（语音转写：录音 → 逐字稿 md 写回课程文件夹）
const PAGES = ['index.html', 'table-viewer.html', 'prompt-library.html', 'prompt-optimization.html', 'prompt-historylog.html', 'frameworks.html', 'deckscript.html', 'slide.html', 'voice2md.html'];
// 运行时静态文件（不进 Vite 模块图，由复制插件带入；宿主在包根相对路径读取）
const REQUIRED_STATIC = [
  'js/parser.js', 'js/deck-framework.js', 'js/library-defaults.js', 'js/framework-instantiate.js',
  'js/deckscript-generate.js',
  // 2026-12-28 第 14+15 批：DeckScript HTML 单文件渲染器（服务端 require，不进 Vite 模块图）+ 内嵌思源宋体常用字子集（GB2312 一级 + ASCII + 标点，约 774 KB）
  'js/deck-html.js', 'assets/fonts/source-han-serif-sc-common.woff2',
  'assets/marked.min.js', 'assets/icon-logo.png',
  // 2026-12-24 节点挂载：入口与画布图标
  'assets/icon-attach.png', 'assets/icon-referencefile.png', 'assets/icon-hyperlink.png', 'assets/icon-mindmap-open.png', 'assets/icon-mindmap-close.png',
  'assets/icon-slide.png',
  'styles/scrollbars.css', 'styles/prompt-optimization.css', 'styles/slide.css',
  // 2026-12-25 阶段 C：Slide 编译链（服务端 require，不进 Vite 模块图）
  'js/slide-layouts.js', 'js/slide-c.js', 'js/slide-json.js', 'js/slide-renderer.js', 'js/slide-deck.js', 'js/slide-zip.js', 'js/slide-store.js',
  'js/slide-render/generic.js', 'js/slide-render/pku-red.js',
  'slide-assets/vcsop-bridge.js', 'slide-assets/vcsop-slide.js', 'slide-assets/vcsop-slide.css',
  'vendor/pku-ppt/README.md', 'vendor/pku-ppt/LICENSE-html-ppt.txt',
  'vendor/pku-ppt/shared/assets/base.css', 'vendor/pku-ppt/shared/assets/fonts.css', 'vendor/pku-ppt/shared/assets/runtime.js', 'vendor/pku-ppt/shared/assets/jszip.min.js',
  'vendor/pku-ppt/pku-red/index.html', 'vendor/pku-ppt/pku-red/deck-stage.js', 'vendor/pku-ppt/pku-red/assets/theme-pku-red.css',
  'vendor/pku-ppt/templates/tech-sharing/style.css', 'vendor/pku-ppt/templates/tech-sharing/manifest.json',
  // 2026-12-26 plab 一期：docsify 站点模板（服务端 hosts/plab 请求时注入 namespace/paths；整目录复制，不进 Vite 模块图）
  'plab/index.html', 'plab/assets/style.css', 'plab/assets/vendor/docsify/dist/docsify.min.js', 'plab/assets/vendor/docsify/dist/plugins/search.min.js', 'plab/assets/vendor/katex/dist/katex.min.js',
  'plab/assets/search.js', 'plab/assets/sidebar-groups.js', 'plab/assets/course-nav.js', 'plab/assets/toc.js', 'plab/assets/breadcrumbs.js',
  'assets/icon-plab.png',
  // 2026-12-26 voice2md 一期：页面样式与工具栏图标（Node 后端 voice2md/ 随包复制，见打包脚本）
  'styles/voice2md.css', 'assets/icon-voice2md.png',
];
function runVite() {
  const viteCli = path.join(PROJECT_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteCli)) throw new Error('未找到 vite：请先执行 npm ci');
  console.log('[VITE] vite build');
  // 2026-12-27 第 6 批：独立 cacheDir（命令锁在 <cacheDir>/lock），避免与 14729 的 serve:dist:watch 抢锁；构建后清理
  const cacheDir = path.join(os.tmpdir(), 'vcsop-vite-cache-' + process.pid + '-' + Date.now());
  const r = spawnSync(process.execPath, [viteCli, 'build'], { cwd: PROJECT_ROOT, stdio: 'inherit', env: Object.assign({}, process.env, { VCSOP_VITE_CACHE_DIR: cacheDir }) });
  try { fs.rmSync(cacheDir, { recursive: true, force: true }); } catch (_) {}
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error('vite build 失败，退出码 ' + (r.status === null ? r.signal : r.status));
}
function checkDist() {
  const errors = [];
  const pages = {};
  for (const page of PAGES) {
    const abs = path.join(DIST, page);
    if (!fs.existsSync(abs)) { errors.push(page + ': 产物缺失'); continue; }
    const html = fs.readFileSync(abs, 'utf8');
    const scripts = (html.match(/<script[^>]*type="module"[^>]*src="([^"]+)"/g) || [])
      .map(tag => (tag.match(/src="([^"]+)"/) || [])[1]);
    if (!scripts.length) errors.push(page + ': 缺少 <script type="module" src=…> 入口');
    for (const src of scripts) {
      if (!/^\/?assets\/.+\.js$/.test(src)) errors.push(page + ': 入口脚本不是 assets/*.js 构建产物：' + src);
      if (!fs.existsSync(path.join(DIST, src))) errors.push(page + ': 引用不存在的脚本 ' + src);
    }
    if (/["'(]\s*\/?src\/pages\//.test(html) || /["']\.\/src\//.test(html)) errors.push(page + ': 仍引用源码目录 src/');
    pages[page] = scripts;
  }
  for (const rel of REQUIRED_STATIC) {
    if (!fs.existsSync(path.join(DIST, ...rel.split('/')))) errors.push(rel + ': 产物缺失（检查 vite.config.mjs 复制插件）');
  }
  return { ok: !errors.length, errors, pages };
}
async function build() {
  await withBuildLock(() => {
    runVite();
    // 产物检查也在锁内：保证检查时 dist 是本进程刚写好的，不会被其他构建清空
    checkLocked();
  }, { onWait: (holder) => console.log('[LOCK] 另一个前端构建正在进行（pid ' + (holder && holder.pid) + '，开始于 ' + (holder && new Date(holder.startedAt).toLocaleTimeString()) + '），等待其结束后再构建…') });
}
function checkLocked() {
  if (process.argv.includes('--skip-check')) return;
  const result = checkDist();
  fs.mkdirSync(path.join(PROJECT_ROOT, 'tmp'), { recursive: true });
  fs.writeFileSync(path.join(PROJECT_ROOT, 'tmp', 'frontend-build.json'), JSON.stringify(Object.assign({ createdAt: new Date().toISOString(), dist: 'dist' }, result), null, 2) + '\n');
  if (!result.ok) {
    console.error('[CHECK] 前端产物检查失败：\n  ' + result.errors.join('\n  '));
    process.exitCode = 1;
    return;
  }
  console.log('[CHECK] ' + PAGES.length + ' 个页面与 ' + REQUIRED_STATIC.length + ' 个运行时静态文件检查通过；报告：tmp/frontend-build.json');
}
// 被测试 require 时只导出清单，不触发构建（避免并行测试争用 Vite 锁）
if (require.main === module) {
  build().catch((err) => { console.error('[ERROR] 前端构建失败：' + err.message); process.exitCode = 1; });
}
module.exports = { checkDist, PAGES, REQUIRED_STATIC, DIST, build };
