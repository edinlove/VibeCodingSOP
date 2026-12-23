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

const PROJECT_ROOT = path.resolve(__dirname, '..');
const RELEASE_DIR = path.join(PROJECT_ROOT, 'release');
const STAGING_DIR = path.join(PROJECT_ROOT, 'tmp', 'vscode-package-staging');
const RUNTIME_FILES = [
  'package.json', 'index.html', 'table-viewer.html', 'prompt-library.html',
  'prompt-optimization.html', 'prompt-historylog.html',
  'config.json', 'README.md'
];
const RUNTIME_DIRS = ['assets', 'js', 'src', 'styles', 'library', 'frameworks'];
// 入口源码在 hosts/，包内放到扩展根（extension.js 以 __dirname/.. 为资源根）
const HOST_ENTRIES = ['server.js', 'extension.js'];

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function prepareStaging() {
  fs.rmSync(STAGING_DIR, { recursive: true, force: true });
  ensureDir(STAGING_DIR);
  for (const name of RUNTIME_FILES) {
    fs.copyFileSync(path.join(PROJECT_ROOT, name), path.join(STAGING_DIR, name));
  }
  for (const name of HOST_ENTRIES) {
    fs.copyFileSync(path.join(PROJECT_ROOT, 'hosts', name), path.join(STAGING_DIR, name));
  }
  // library/ 是默认库（配置、库、按角色目录的正文）；frameworks/ 是内置框架；均不含用户数据。
  for (const name of RUNTIME_DIRS) {
    fs.cpSync(path.join(PROJECT_ROOT, name), path.join(STAGING_DIR, name), {
      recursive: true,
      force: true,
      dereference: false,
      errorOnExist: false
    });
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

  // 读取版本号
  const pkgPath = path.join(PROJECT_ROOT, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const version = pkg.version;

  // 确保 release 目录存在
  ensureDir(RELEASE_DIR);

  // 清理旧的 .vsix 文件
  const oldFiles = fs.readdirSync(RELEASE_DIR).filter(f => f.endsWith('.vsix'));
  for (const file of oldFiles) {
    fs.unlinkSync(path.join(RELEASE_DIR, file));
    console.log(`[CLEAN] 删除旧包: ${file}`);
  }
  prepareStaging();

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
    fs.writeFileSync(path.join(PROJECT_ROOT, 'tmp', 'package-assets-required.json'), JSON.stringify({ assets: assets.required }, null, 2) + '\n');
    const checked = assetCheck.checkListing(PROJECT_ROOT, assets.required, zip);
    // writeReport 接口要求项目内相对路径；绝对路径在 macOS 上会被拒绝。
    assetCheck.writeReport(PROJECT_ROOT, path.relative(PROJECT_ROOT, reportPath), checked);
    if (!checked.ok) {
      console.error(assetCheck.formatReport(checked));
      throw new Error('VSIX 缺少 Library/框架资产或包含用户数据；清单：' + listPath);
    }
    console.log('[ASSETS] VSIX 内 ' + assets.required.length + ' 个 Library/框架必需文件完整；清单：' + path.relative(PROJECT_ROOT, listPath));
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
