#!/usr/bin/env node
/**
 * VibeCodingSOP VS Code 插件打包脚本
 *
 * 功能：
 * 1. 运行工作区本地 @vscode/vsce 的 bin 打包 .vsix 文件（无 shell/npx 调用）
 * 2. 先复制运行时白名单到 tmp/vscode-package-staging（vsce 先 glob 再忽略，不能在源码根打包）
 * 3. 将生成的 .vsix 移动到 release/ 目录，成功后清理临时暂存目录
 *
 * 用法：
 *   node scripts/build-vscode.js
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const assetCheck = require('./check-package-assets.js');
const { packageRequired } = require('./host-runtime.js');
const { createVscodeBuildId, syncVscodePackage } = require('./host-version.js');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const RELEASE_DIR = path.join(PROJECT_ROOT, 'release');
const STAGING_DIR = path.join(PROJECT_ROOT, 'tmp', 'vscode-package-staging');
// P4（2026-12-23）：前端运行时文件与资源来自 Vite 构建产物 dist/，不再打包源码 src/。
const RUNTIME_FILES = [
  'package.json', 'config.json', 'README.md', 'LICENSE'
];
// 2026-12-24：library/frameworks 改为内置种子 seeds/（随服务发布，安装后只补缺失到 <数据目录>/vcsop/）。
// 2026-12-25 阶段 C：vendor（pku-ppt 模板）与 slide-assets（交付物注入脚本）由服务端读取，必须随包分发。
// 2026-12-26 plab 一期：plab/（docsify 站点模板）随包；hosts/plab/（Node 后端）放到 extension/hosts/plab/，
// server.js 在 __dirname 下找不到 plab/index.js 时改用 __dirname/hosts/plab/index.js。
const DIST_DIRS = ['assets', 'js', 'styles', 'vendor', 'slide-assets', 'plab'];
const SEED_DIR = 'seeds';

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function buildFrontend() {
  console.log('[VITE] 构建前端产物 dist/');
  const r = spawnSync(process.execPath, [path.join(PROJECT_ROOT, 'scripts', 'build-frontend.js')], { cwd: PROJECT_ROOT, stdio: 'inherit' });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error('前端构建失败，已中止，未修改 .vsix');
}

function prepareStaging(hostRuntime, buildId) {
  fs.rmSync(STAGING_DIR, { recursive: true, force: true });
  ensureDir(STAGING_DIR);
  for (const name of RUNTIME_FILES) {
    if (name === 'package.json') {
      const pkg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, name), 'utf8'));
      fs.writeFileSync(path.join(STAGING_DIR, name), JSON.stringify(syncVscodePackage(pkg, buildId), null, 2) + '\n');
    } else if (name === 'config.json') {
      const config = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, name), 'utf8'));
      config.debugLog = false;
      fs.writeFileSync(path.join(STAGING_DIR, name), JSON.stringify(config, null, 2) + '\n');
    } else {
      fs.copyFileSync(path.join(PROJECT_ROOT, name), path.join(STAGING_DIR, name));
    }
  }
  for (const rel of hostRuntime.sourcePaths) {
    const dst = path.join(STAGING_DIR, rel.slice('hosts/'.length));
    ensureDir(path.dirname(dst));
    fs.copyFileSync(path.join(PROJECT_ROOT, rel), dst);
  }
  const hostsPlab = path.join(PROJECT_ROOT, 'hosts', 'plab');
  if (fs.existsSync(hostsPlab)) fs.cpSync(hostsPlab, path.join(STAGING_DIR, 'hosts', 'plab'), { recursive: true, force: true, filter: s => !/[\\/](\.DS_Store|\.bak|\.historylog)$/.test(s) && !/\.(tmp|log)$/i.test(s) });
  // 2026-12-26 voice2md 一期：Node 后端 voice2md/ 放到扩展根（server.js 先找 __dirname/voice2md，再找 __dirname/../voice2md）
  const v2mBackend = path.join(PROJECT_ROOT, 'voice2md');
  if (fs.existsSync(v2mBackend)) fs.cpSync(v2mBackend, path.join(STAGING_DIR, 'voice2md'), { recursive: true, force: true, filter: s => !/[\\/](\.DS_Store|\.bak|\.historylog)$/.test(s) && !/\.(tmp|log)$/i.test(s) });
  buildFrontend();
  // dist/ 平铺到扩展根：5 个页面（引用 assets/ 下带哈希的脚本）+ 运行时静态资源；均不含用户数据。
  const dist = path.join(PROJECT_ROOT, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('dist/index.html 不存在：请先构建前端');
  for (const name of DIST_DIRS) {
    fs.cpSync(path.join(dist, name), path.join(STAGING_DIR, name), { recursive: true, force: true, dereference: false, errorOnExist: false });
  }
  fs.cpSync(path.join(PROJECT_ROOT, SEED_DIR), path.join(STAGING_DIR, SEED_DIR), { recursive: true, force: true, errorOnExist: false, filter: s => !/[\\/](\.DS_Store|\.bak|\.historylog)$/.test(s) && !/\.(tmp|log)$/i.test(s) });
  for (const name of fs.readdirSync(dist).filter(f => f.endsWith('.html'))) {
    fs.copyFileSync(path.join(dist, name), path.join(STAGING_DIR, name));
  }
  console.log('[STAGING] 已复制运行时文件到 ' + path.relative(PROJECT_ROOT, STAGING_DIR));
}

function build() {
  try {
    buildPackage();
  } finally {
    fs.rmSync(STAGING_DIR, { recursive: true, force: true });
  }
}

function buildPackage() {
  console.log('=== VibeCodingSOP VS Code 插件打包 ===\n');

  const assets = assetCheck.scanSource(PROJECT_ROOT);
  if (!assets.ok) {
    console.error(assetCheck.formatReport(assets));
    throw new Error('源码发布资产不完整；已中止，未修改 .vsix');
  }
  console.log(assetCheck.formatReport(assets));
  const required = packageRequired(assets.required, assets.hostRuntime);

  // 读取版本号
  const pkgPath = path.join(PROJECT_ROOT, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const version = pkg.version;
  const buildId = createVscodeBuildId();
  console.log('[BUILD] 安装标识:', buildId);

  // 确保 release 目录存在
  ensureDir(RELEASE_DIR);

  // 清理旧的 .vsix 文件
  const oldFiles = fs.readdirSync(RELEASE_DIR).filter(f => f.endsWith('.vsix'));
  for (const file of oldFiles) {
    fs.unlinkSync(path.join(RELEASE_DIR, file));
    console.log(`[CLEAN] 删除旧包: ${file}`);
  }
  prepareStaging(assets.hostRuntime, buildId);

  // 执行 vsce package
  const outputName = `vibecodingsop-${version}.vsix`;
  const outputPath = path.join(RELEASE_DIR, outputName);

  try {
    const vscePackagePath = require.resolve('@vscode/vsce/package.json', { paths: [PROJECT_ROOT] });
    const vscePackage = JSON.parse(fs.readFileSync(vscePackagePath, 'utf8'));
    const vsceCli = path.resolve(path.dirname(vscePackagePath), vscePackage.bin.vsce);
    const args = [vsceCli, 'package', '--no-dependencies', '--allow-missing-repository', '-o', outputPath];
    console.log(`[BUILD] 执行: ${process.execPath} ${args.join(' ')}`);
    const built = spawnSync(process.execPath, args, {
      cwd: STAGING_DIR,
      stdio: 'inherit'
    });
    if (built.error) throw built.error;
    if (built.status !== 0) throw new Error('vsce package 失败，退出码：' + (built.status === null ? built.signal : built.status));
    console.log('[ASSETS] 核对实际 .vsix 文件清单...');
    const zip = assetCheck.readZipListing(fs.readFileSync(outputPath));
    const listing = Array.from(zip.files).sort().join('\n') + '\n' + (zip.errors.length ? '# ZIP errors\n' + zip.errors.join('\n') + '\n' : '');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const listPath = path.join(PROJECT_ROOT, 'tmp', 'package-assets-vscode-' + stamp + '.txt');
    const reportPath = path.join(PROJECT_ROOT, 'tmp', 'package-assets-vscode-' + stamp + '.json');
    fs.mkdirSync(path.dirname(listPath), { recursive: true });
    fs.writeFileSync(listPath, listing);
    fs.writeFileSync(path.join(PROJECT_ROOT, 'tmp', 'package-assets-required.json'), JSON.stringify({ assets: required }, null, 2) + '\n');
    const checked = assetCheck.checkListing(PROJECT_ROOT, required, zip);
    // writeReport 接口要求项目内相对路径；绝对路径在 macOS 上会被拒绝。
    assetCheck.writeReport(PROJECT_ROOT, path.relative(PROJECT_ROOT, reportPath), checked);
    if (!checked.ok) {
      console.error(assetCheck.formatReport(checked));
      throw new Error('VSIX 缺少 Library/框架资产或包含用户数据；清单：' + listPath);
    }
    console.log('[ASSETS] VSIX 内 ' + required.length + ' 个必需文件（含 ' + assets.hostRuntime.packagePaths.length + ' 个服务端模块）完整；清单：' + path.relative(PROJECT_ROOT, listPath));
    console.log('\n=== 打包完成 ===');
    console.log('版本号：', version);
    console.log('输出文件:', outputPath);
  } catch (err) {
    console.error('\n[ERROR] 打包失败:', err.message);
    throw err;
  }
}

try {
  build();
} catch (err) {
  console.error('\n[ERROR] 构建/暂存失败:', err.message);
  if (err.stack) console.error(err.stack);
  process.exitCode = 1;
}
