#!/usr/bin/env node
/**
 * VibeCodingSOP Obsidian 插件构建脚本
 *
 * 功能：
 * 1. 从 package.json 读取版本号，自动同步到 obsidian/manifest.json
 * 2. 将前端资源 + Obsidian 插件入口打包到 release/vibecodingsop/ 目录
 * 3. 支持 --install 参数直接安装到 Vault
 *
 * 用法：
 *   node scripts/build-obsidian.js
 *   node scripts/build-obsidian.js --install /path/to/Vault/.obsidian/plugins/vibecodingsop
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const assetCheck = require('./check-package-assets.js');
const { packageRequired } = require('./host-runtime.js');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const RELEASE_DIR = path.join(PROJECT_ROOT, 'release');
const DIST_DIR = path.join(RELEASE_DIR, 'vibecodingsop');

// P4（2026-12-23）：5 个页面与 styles/assets/js 来自 Vite 构建产物 dist/（见 copyDist）。
// 2026-12-24：library/frameworks 改为内置种子 seeds/（从项目根复制，安装后只补缺失到 <Vault>/<数据目录>/vcsop/）。
// 需要复制到插件目录的文件列表
const filesToCopy = [
  // Obsidian 插件入口文件
  { src: 'hosts/obsidian/manifest.json', dst: 'manifest.json' },
  { src: 'hosts/obsidian/main.js', dst: 'main.js' },
  { src: 'hosts/obsidian/styles.css', dst: 'styles.css' },

  // 配置文件
  { src: 'config.json', dst: 'config.json' },
  { src: 'LICENSE', dst: 'LICENSE' }
];

// 先运行 Vite 构建（含产物自检），失败即中止，不改 release/
function buildFrontend() {
  const r = spawnSync(process.execPath, [path.join(PROJECT_ROOT, 'scripts', 'build-frontend.js')], { cwd: PROJECT_ROOT, stdio: 'inherit' });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error('前端构建失败，已中止，未修改 release/');
}

// 把 dist/ 内容平铺到插件根（server.js 的 BASE_DIR 规则与旧包一致：包根含 index.html）
function copyDist() {
  const dist = path.join(PROJECT_ROOT, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('dist/index.html 不存在：请先构建前端');
  for (const entry of fs.readdirSync(dist)) {
    const src = path.join(dist, entry);
    const dst = path.join(DIST_DIR, entry);
    if (fs.statSync(src).isDirectory()) fs.cpSync(src, dst, { recursive: true });
    else fs.copyFileSync(src, dst);
  }
  console.log('[COPY] dist/ -> (插件根)');
}

// C4：不进入发布包的目录名与文件名后缀（系统垃圾、日志、缓存、构建产物）
const SKIP_NAMES = new Set([
  '.DS_Store', '.historylog', '.bak', '__pycache__', 'node_modules',
  'dist', 'release', 'obsidian-dist', 'tmp', 'coverage', '.git', 'logs'
]);
const SKIP_SUFFIXES = ['.tmp', '.pyc', '.log', '.swp'];
function shouldSkip(entry) {
  if (SKIP_NAMES.has(entry.name)) return true;
  return SKIP_SUFFIXES.some(s => entry.name.endsWith(s));
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function syncVersion() {
  const pkgPath = path.join(PROJECT_ROOT, 'package.json');
  const manifestPath = path.join(PROJECT_ROOT, 'hosts', 'obsidian', 'manifest.json');

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  const version = pkg.version;
  if (manifest.version !== version) {
    manifest.version = version;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    console.log(`[SYNC] 版本号已同步: ${version} (package.json -> hosts/obsidian/manifest.json)`);
  } else {
    console.log(`[SYNC] 版本号已一致: ${version}`);
  }
  return version;
}

function copyFile(src, dst) {
  const srcPath = path.join(PROJECT_ROOT, src);
  const dstPath = path.join(DIST_DIR, dst);
  if (!fs.existsSync(srcPath)) {
    console.warn(`[SKIP] 源文件不存在: ${src}`);
    return;
  }
  ensureDir(path.dirname(dstPath));
  if (src === 'config.json') {
    const config = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
    config.debugLog = false;
    fs.writeFileSync(dstPath, JSON.stringify(config, null, 2) + '\n');
  } else {
    fs.copyFileSync(srcPath, dstPath);
  }
  console.log(`[COPY] ${src} -> ${dst}`);
}

function copyDir(src, dst) {
  const srcPath = path.join(PROJECT_ROOT, src);
  const dstPath = path.join(DIST_DIR, dst);
  if (!fs.existsSync(srcPath)) {
    console.warn(`[SKIP] 源目录不存在: ${src}`);
    return;
  }
  ensureDir(dstPath);

  function walk(currentSrc, currentDst) {
    const entries = fs.readdirSync(currentSrc, { withFileTypes: true });
    let skipped = 0;
    for (const entry of entries) {
      if (shouldSkip(entry)) { skipped++; continue; }
      const srcEntry = path.join(currentSrc, entry.name);
      const dstEntry = path.join(currentDst, entry.name);
      if (entry.isDirectory()) {
        ensureDir(dstEntry);
        walk(srcEntry, dstEntry);
      } else {
        fs.copyFileSync(srcEntry, dstEntry);
      }
    }
    if (skipped) console.log(`[SKIP] ${path.relative(PROJECT_ROOT, currentSrc)}: 跳过 ${skipped} 项（.DS_Store/.historylog/.bak/*.tmp 等）`);
  }

  walk(srcPath, dstPath);
  console.log(`[COPY] ${src}/ -> ${dst}/`);
}

function build() {
  console.log('=== VibeCodingSOP Obsidian 插件构建 ===\n');

  const assets = assetCheck.scanSource(PROJECT_ROOT);
  if (!assets.ok) {
    console.error(assetCheck.formatReport(assets));
    throw new Error('源码发布资产不完整；已中止，未修改 release/');
  }
  console.log(assetCheck.formatReport(assets));
  const required = packageRequired(assets.required, assets.hostRuntime);

  // 同步版本号
  const version = syncVersion();

  // 清理旧构建产物
  if (fs.existsSync(DIST_DIR)) {
    console.log('清理旧构建产物...');
    fs.rmSync(DIST_DIR, { recursive: true });
  }
  ensureDir(DIST_DIR);

  buildFrontend();
  // 复制文件
  for (const item of filesToCopy) {
    copyFile(item.src, item.dst);
  }
  // HTTP Server + 所有本地 require 模块，插件包内统一平铺到根（server.js 使用 __dirname）。
  for (const rel of assets.hostRuntime.sourcePaths) {
    copyFile(rel, rel.slice('hosts/'.length));
  }

  // 前端构建产物（页面 + 静态资源）
  copyDist();
  // 2026-12-26 plab 一期：Node 后端 hosts/plab/（server.js 先找 __dirname/plab，再找 __dirname/hosts/plab）
  copyDir('hosts/plab', 'hosts/plab');
  // 2026-12-26 voice2md 一期：Node 后端 voice2md/（server.js 先找 __dirname/voice2md）
  copyDir('voice2md', 'voice2md');
  // 内置种子（Library 与框架），启动时只补缺失到用户数据目录
  copyDir('seeds', 'seeds');

  const installed = assetCheck.checkRequired(DIST_DIR, required);
  assetCheck.writeReport(PROJECT_ROOT, 'tmp/package-assets-obsidian.json', { ...assets, ...installed });
  fs.writeFileSync(path.join(PROJECT_ROOT, 'tmp/package-assets-required.json'), JSON.stringify({ assets: required }, null, 2) + '\n');
  if (!installed.ok) {
    console.error(assetCheck.formatReport({ ...assets, ...installed }));
    throw new Error('Obsidian 产物缺少 Library/框架资产；请不要安装该产物');
  }
  console.log('[ASSETS] Obsidian 包内 ' + required.length + ' 个必需文件（含 ' + assets.hostRuntime.packagePaths.length + ' 个服务端模块）完整；报告：tmp/package-assets-obsidian.json');

  console.log('\n=== 构建完成 ===');
  console.log('版本号:', version);
  console.log('输出目录:', DIST_DIR);

  // 统计文件数
  let fileCount = 0;
  function countFiles(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        countFiles(fullPath);
      } else {
        fileCount++;
      }
    }
  }
  countFiles(DIST_DIR);
  console.log('总文件数:', fileCount);

  // --install 参数：直接安装到指定 Vault
  const installArg = process.argv.find(arg => arg.startsWith('--install='));
  if (installArg) {
    const installPath = installArg.split('=')[1];
    if (installPath) {
      console.log('\n安装到:', installPath);
      ensureDir(installPath);
      const entries = fs.readdirSync(DIST_DIR);
      for (const entry of entries) {
        const src = path.join(DIST_DIR, entry);
        const dst = path.join(installPath, entry);
        if (fs.statSync(src).isDirectory()) {
          if (fs.existsSync(dst)) {
            fs.rmSync(dst, { recursive: true });
          }
          fs.cpSync(src, dst, { recursive: true });
        } else {
          fs.copyFileSync(src, dst);
        }
      }
      console.log('安装完成！请重启 Obsidian 或重新加载插件。');
    }
  } else {
    console.log('\n使用方式:');
    console.log('  将 release/vibecodingsop/ 复制到 Vault 目录:');
    console.log('     cp -r release/vibecodingsop /path/to/Vault/.obsidian/plugins/');
    console.log('  或在构建时直接安装:');
    console.log('     node scripts/build-obsidian.js --install=/path/to/Vault/.obsidian/plugins/vibecodingsop');
  }
}

build();
