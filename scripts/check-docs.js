#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');
const { validateCurrentStatus, preflightIndex } = require('./archive-index.js');
const CURRENT_FILES = [
  'README.md', 'README-EN.md', 'README-Config.md', 'AGENTS.md', 'DESIGN.md', 'CHANGELOG.md',
  'docs/MAINTENANCE.md', 'docs/ARCHITECTURE.md', 'docs/DATA-CONTRACTS.md',
  'docs/CONFIG-MATRIX.md', 'docs/HISTORY.md', 'docs/history/README.md'
];
const REQUIRED_SECTIONS = {
  'README.md': ['快速开始', '常用命令', '维护文档', '开发约束'],
  'AGENTS.md': ['权限边界', '数据安全', '版本与缓存', '验证与证据', '交付标准', '历史索引', '待决策'],
  'docs/MAINTENANCE.md': ['当前状态', '快速开始', '执行命令', '数据、隔离与恢复', '代码与数据入口', '配置与版本', '验证与恢复', '历史与下一步'],
  'docs/ARCHITECTURE.md': ['运行链路', '页面入口', '模型契约', '宿主边界', '缓存与打包边界'],
  'docs/DATA-CONTRACTS.md': ['文件归属', '完整性与保存顺序', '场景与框架边界', '种子与恢复'],
  'docs/CONFIG-MATRIX.md': ['版本链', '数据根', 'plab', '三端入口', '模型账户', '验证边界'],
  'docs/HISTORY.md': ['索引', '批次记录格式', '原文与恢复'],
  'docs/history/README.md': ['索引', '使用方式', '原文校验']
};
const REQUIRED_SOURCE_PATHS = [
  'package.json', 'package-lock.json', 'hosts/server.js', 'hosts/extension.js',
  'hosts/obsidian/main.js', 'hosts/obsidian/manifest.json', 'hosts/plab/site-config.js',
  'hosts/deckscript-c-tasks.js', 'js/deckscript-generate.js', 'js/deck-html.js',
  'js/deck-framework.js', 'js/framework-instantiate.js', 'js/parser.js', 'js/slide-store.js',
  'voice2md/index.js', 'voice2md/store.js', 'voice2md/accounts.js', 'voice2md/llm-jobs.js',
  'scripts/build-release.js', 'scripts/build-vscode.js', 'scripts/build-obsidian.js',
  'scripts/build-frontend.js', 'scripts/serve-dist.js', 'scripts/host-runtime.js',
  'scripts/host-version.js', 'scripts/check-package-assets.js', 'scripts/check-docs.js',
  'seeds/library/promptTemplateConfig.json', 'seeds/library/promptTemplateLibrary.json',
  'seeds/frameworks/framework-config.json', 'seeds/deckscript/scenario-config.json'
];
const PAGE_FILES = ['index.html', 'table-viewer.html', 'prompt-library.html', 'prompt-optimization.html', 'prompt-historylog.html', 'frameworks.html', 'deckscript.html', 'slide.html', 'voice2md.html'];
const SECRET_RES = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bsk-[A-Za-z0-9_-]{20,}/,
  /\bAKIA[A-Z0-9]{16}\b/,
  /\bBearer\s+[A-Za-z0-9_-]{30,}/,
  /"apiKey"\s*:\s*"[A-Za-z0-9_-]{24,}"/
];
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex').toUpperCase(); }
function inside(root, file) { const rel = path.relative(root, file); return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel); }
function visibleMarkdown(s) {
  return s.replace(/```[\s\S]*?```/g, '').replace(/~~~[\s\S]*?~~~/g, '')
    .replace(/<!--[\s\S]*?-->/g, '').replace(/`[^`\r\n]*`/g, '');
}
function extractLinks(text) {
  const out = [];
  for (const m of visibleMarkdown(text).matchAll(/!?\[[^\]\r\n]*\]\(\s*(?:<([^>\r\n]+)>|([^\s)]+))(?:\s+"[^"]*")?\s*\)/g)) out.push(m[1] || m[2]);
  return out;
}
function localTarget(raw) {
  const t = String(raw || '').trim();
  if (!t || t.startsWith('#') || /^(https?:|mailto:|command:|file:|data:|vscode:)/i.test(t)) return null;
  if (/^[A-Za-z]:[\\/]/.test(t) || t.startsWith('/')) return null;
  let decoded = t; try { decoded = decodeURIComponent(t); } catch (_) { /* report the original path */ }
  return decoded.split('#')[0].split('?')[0] || null;
}
function checkDocs(opts = {}) {
  const root = path.resolve(opts.root || ROOT);
  const currentFiles = opts.currentFiles || CURRENT_FILES;
  const requiredSections = opts.requiredSections === undefined ? REQUIRED_SECTIONS : opts.requiredSections;
  const versionCheck = opts.versionCheck !== false;
  const historyCheck = opts.historyCheck !== false;
  const statusCheck = opts.statusCheck !== false;
  const archiveIndexCheck = opts.archiveIndexCheck !== false;
  const errors = [], warnings = [], missingLinks = [], externalLinks = [];
  let currentStatus = null, archiveIndex = null;
  const add = (type, code, file, message) => (type === 'error' ? errors : warnings).push({ code, file, message });
  let chars = 0;
  for (const rel of currentFiles) {
    const abs = path.resolve(root, rel);
    if (!inside(root, abs)) { add('error', 'outside-root', rel, '文档路径越界'); continue; }
    if (!fs.existsSync(abs)) { add('error', 'missing-doc', rel, '当前文档不存在'); continue; }
    const buf = fs.readFileSync(abs), s = buf.toString('utf8');
    chars += s.length;
    if (s.includes('\ufffd')) add('error', 'invalid-utf8', rel, '存在 UTF-8 替换字符');
    for (const re of SECRET_RES) if (re.test(s)) add('error', 'secret-pattern', rel, '疑似密钥格式；报告不输出原值');
    for (const heading of (requiredSections || {})[rel] || []) {
      if (!new RegExp('^##\\s+' + heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'm').test(s)) add('error', 'missing-section', rel, '缺少章节：## ' + heading);
    }
    for (const link of extractLinks(s)) {
      if (/^(https?:|mailto:|command:|file:|data:|vscode:)/i.test(link)) { externalLinks.push({ file: rel, target: link }); continue; }
      const target = localTarget(link);
      if (target === null) continue;
      const absTarget = path.resolve(root, path.dirname(rel), target);
      if (!inside(root, absTarget) || !fs.existsSync(absTarget)) missingLinks.push({ file: rel, target: link });
    }
    for (const line of s.split(/\r?\n/)) {
      if (/历史|旧|原 |原文|不要求|禁止|不要|不再|删除|原值|原始|historical|original|not |never|obsolete/i.test(line)) continue;
      if (/pnpm start|localhost:5000|node server\.js\b|\.vscodeignore|todo\/\.bak/.test(line)) add('warning', 'stale-command', rel, '旧命令/路径需标明历史：' + line.trim().slice(0, 140));
    }
    if (/<!-- BEGIN:CURRENT-BASELINE -->[\s\S]*?采集与验证结果由/.test(s)) add('warning', 'baseline-pending', rel, '基线区块尚未更新为实测结果');
  }
  if (statusCheck) {
    try { currentStatus = validateCurrentStatus(root); }
    catch (error) { add('error', 'archive-current-status', 'docs/MAINTENANCE.md / archive-cleanup-plan.md', error.message); }
  }
  if (archiveIndexCheck && fs.existsSync(path.join(root, 'docs/archive/archive-index.json'))) {
    try {
      const index = JSON.parse(fs.readFileSync(path.join(root, 'docs/archive/archive-index.json'), 'utf8'));
      archiveIndex = preflightIndex(index, root);
      if (!archiveIndex.ok) for (const error of archiveIndex.errors) add('error', 'archive-index-' + error.code, 'docs/archive/archive-index.json', '恢复身份发生变化：' + (error.sourcePath || error.batch || '当前状态'));
    } catch (error) { add('error', 'archive-index-read', 'docs/archive/archive-index.json', error.message); }
  }
  for (const miss of missingLinks) add('error', 'missing-local-link', miss.file, '本地链接不存在：' + miss.target);
  if (versionCheck) {
    const sourcePaths = opts.sourcePaths || REQUIRED_SOURCE_PATHS.concat(PAGE_FILES);
    for (const rel of sourcePaths) if (!fs.existsSync(path.join(root, rel))) add('error', 'missing-source-path', rel, '必需源码/种子路径不存在');
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
      const manifest = JSON.parse(fs.readFileSync(path.join(root, 'hosts/obsidian/manifest.json'), 'utf8'));
      const installed = pkg.contributes && pkg.contributes.configuration && pkg.contributes.configuration.properties && pkg.contributes.configuration.properties['md2mind.installedVersion'];
      if (!pkg.version || manifest.version !== pkg.version) add('error', 'manifest-version', 'hosts/obsidian/manifest.json', 'Obsidian manifest.version 必须等于 package.json.version');
      if (installed && (installed.default !== pkg.version || !Array.isArray(installed.enum) || installed.enum.length !== 1 || installed.enum[0] !== pkg.version)) add('warning', 'staged-native-version', 'package.json', '源原生安装版本滞后；当前正式包标题以 VSIX 内清单核验，勿手改枚举');
      const title = pkg.contributes && pkg.contributes.configuration && pkg.contributes.configuration.title;
      if (title && title !== 'VibeCodingSOP ' + pkg.version) add('warning', 'source-native-title', 'package.json', '源 VS Code 设置标题滞后；打包暂存同步');
      const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
      if (lock.version !== pkg.version || lock.packages[''] && lock.packages[''].version !== pkg.version) add('warning', 'lock-version-metadata', 'package-lock.json', '依赖锁版本与用户源版本不同；不升级依赖/不手改锁');
      const snapshotPath = path.join(root, 'tmp/docs-baseline.json');
      if (fs.existsSync(snapshotPath)) {
        const b = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
        const baseTitle = 'VibeCodingSOP ' + pkg.version;
        const snapshotTitle = typeof b.vsix.settingsTitle === 'string' ? b.vsix.settingsTitle.replace(/ \[B\d{8}T\d{9}Z\]$/, '') : '';
        if (b.sourceVersion !== pkg.version || b.vsix.version !== pkg.version || b.vsix.installedVersion.default !== pkg.version || snapshotTitle !== baseTitle) add('error', 'vsix-version', 'tmp/docs-baseline.json', '实测 VSIX 与源版本不同步');
      } else add('warning', 'vsix-not-observed', 'tmp/docs-baseline.json', '本轮未取得实际 VSIX 只读核验；不声称当前包已验收');
    } catch (e) { add('error', 'version-read', 'package.json', '版本清单无法读取：' + e.message); }
  }
  let history = { files: 0, bytes: 0 };
  if (historyCheck) {
    const hp = path.join(root, 'docs/history/manifest.json');
    if (!fs.existsSync(hp)) add('error', 'missing-history-manifest', 'docs/history/manifest.json', '历史迁移哈希清单不存在');
    else {
      try {
        const m = JSON.parse(fs.readFileSync(hp, 'utf8'));
        if (!Array.isArray(m.entries) || !m.entries.length) throw new Error('没有迁移条目');
        for (const e of m.entries) {
          if (!e.original || !e.originalSha256 || !e.originalBytes) { add('error', 'invalid-history-entry', 'docs/history/manifest.json', '迁移条目字段缺失'); continue; }
          if (!e.preserved) continue;
          const abs = path.resolve(root, 'docs/history', e.preserved);
          if (!inside(root, abs) || !fs.existsSync(abs)) { add('error', 'missing-history-copy', e.original, '历史逐字副本不存在'); continue; }
          const b = fs.readFileSync(abs); history.files++; history.bytes += b.length;
          if (b.length !== e.originalBytes || sha256(b) !== e.originalSha256) add('error', 'history-hash', e.original, '历史副本与修改前字节/哈希不一致');
        }
      } catch (e) { add('error', 'history-read', 'docs/history/manifest.json', e.message); }
    }
  }
  return { ok: errors.length === 0, checkedAt: new Date().toISOString(), checkedFiles: currentFiles.length, characters: chars, errors, warnings, missingLinks, externalLinks: externalLinks.length, history, currentStatus, archiveIndex };
}
function main() {
  const args = process.argv.slice(2);
  const root = path.resolve((args.find(a => a.startsWith('--root=')) || '--root=.').slice(7));
  const r = checkDocs({ root });
  const write = (args.find(a => a.startsWith('--write=')) || '').slice(8);
  if (write) {
    const abs = path.resolve(root, write); if (!inside(root, abs)) throw new Error('报告路径必须在项目内');
    fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, JSON.stringify(r, null, 2) + '\n', 'utf8');
  }
  if (args.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    console.log('VCSOP 文档质量：' + r.checkedFiles + ' 份当前文档，' + r.history.files + ' 份历史逐字副本');
    for (const e of r.errors) console.log('ERROR ' + e.code + ' | ' + e.file + ' | ' + e.message);
    for (const w of r.warnings) console.log('WARN ' + w.code + ' | ' + w.file + ' | ' + w.message);
    console.log('结果：' + (r.ok ? 'PASS' : 'FAIL') + '，阻断错误 ' + r.errors.length + '，警告 ' + r.warnings.length);
  }
  if (!r.ok) process.exitCode = 1;
}
if (require.main === module) main();
module.exports = { checkDocs, extractLinks, localTarget, visibleMarkdown, CURRENT_FILES, REQUIRED_SECTIONS, REQUIRED_SOURCE_PATHS, SECRET_RES, sha256 };
