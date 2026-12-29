#!/usr/bin/env node
/* B1 零依赖发布资产检查：源码预检、Obsidian 完整目录、vsce ls 或实际 VSIX ZIP 内容。
 * 只读源资产；报告/清单由调用者写到项目根 ./tmp/。不打包用户 todo/.historylog/.bak。
 * 用法：node scripts/check-package-assets.js [--root=.] [--assets=release/vibecodingsop]
 *      [--vsce-list=tmp/package-assets-vscode-*.txt | --vsix=release/vibecodingsop-x.vsix]
 *      [--report=tmp/package-assets.json]
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { collectHostRuntime } = require('./host-runtime.js');
const { packageRequired } = require('./host-runtime.js');

function posix(p) { return String(p).replace(/\\/g, '/'); }
function inside(root, rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\0') || path.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel)) return null;
  const normalized = rel.replace(/\\/g, '/').replace(/^\.\//, '');
  const absolute = path.resolve(root, ...normalized.split('/'));
  const check = path.relative(root, absolute);
  if (!check || check === '..' || check.startsWith('..' + path.sep) || path.isAbsolute(check)) return null;
  return absolute;
}
function fileAt(root, rel) {
  const abs = inside(root, rel);
  try { return !!abs && fs.statSync(abs).isFile(); } catch (_) { return false; }
}
function readJson(root, rel, errors) {
  const abs = inside(root, rel);
  try { return JSON.parse(fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { errors.push(rel + ': ' + e.message); return null; }
}
const LIBRARY_DIRS = ['llm-instructions', 'rules', 'general', 'snippets'];
function libraryRef(rel) {
  let p = posix(rel).replace(/^\.\//, '');
  if (p.startsWith('library/')) {
    const parts = p.split('/');
    if (parts.length !== 3 || !LIBRARY_DIRS.includes(parts[1]) || !/\.md$/i.test(parts[2])) return '';
    return p;
  }
  p = 'library/general/' + p;
  if (!p || p.startsWith('/') || /^[a-zA-Z]:/.test(p) || p.includes('\0') || p.includes('\\')) return '';
  if (p.split('/').some(s => !s || s === '.' || s === '..')) return '';
  return p.startsWith('library/general/') ? p : '';
}
function walkFiles(root, rel, out) {
  const abs = path.join(root, ...rel.split('/'));
  if (!fs.existsSync(abs)) return;
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    const item = rel + '/' + ent.name;
    if (ent.isDirectory()) walkFiles(root, item, out); else out.push(item);
  }
}
function validateFramework(f, id, errors) {
  if (!f || f.schema !== 'vcsop-framework/1') errors.push(id + ': schema 必须为 vcsop-framework/1');
  if (!f || f.id !== id) errors.push(id + ': 框架 id 与索引不一致');
  const chapterKeys = new Set(), chapters = [], variants = new Set();
  let count = 0;
  function walk(n, depth) {
    if (!n || typeof n !== 'object' || !n.title || !['R', 'F', 'P'].includes(n.type)) { errors.push(id + ': 骨架节点无效'); return; }
    if (depth > 5) errors.push(id + ': 骨架超过 v2 六层深度');
    count++;
    if (depth === 1) { if (n.key) chapterKeys.add(n.key); chapters.push(n); }
    (n.children || []).forEach(c => walk(c, depth + 1));
  }
  walk(f && f.skeleton, 0);
  (f && f.variants || []).forEach(v => {
    if (!v || !v.id || variants.has(v.id) || !Array.isArray(v.include)) errors.push(id + ': 变体格式无效');
    else variants.add(v.id);
    (v && v.include || []).forEach(k => { if (!chapterKeys.has(k)) errors.push(id + ': 变体引用不存在的章 key ' + k); });
  });
  return { nodes: count, chapters: chapters.length, variants: variants.size };
}
function scanSource(root) {
  root = path.resolve(root || path.resolve(__dirname, '..'));
  const report = { ok: false, root, required: [], missing: [], errors: [], libraries: 0, templates: 0, instructionTemplates: 0, frameworks: [], packageForbidden: [] };
  const hostRuntime = fs.existsSync(path.join(root, 'hosts')) ? collectHostRuntime(root) : { entries: [], sourcePaths: [], packagePaths: [], errors: [] };
  report.hostRuntime = hostRuntime;
  for (const e of hostRuntime.errors) report.errors.push(e);
  for (const rel of hostRuntime.sourcePaths) {
    if (!report.required.includes(rel)) report.required.push(rel);
    if (!fileAt(root, rel) && !report.missing.includes(rel)) report.missing.push(rel);
  }
  // 2026-12-24：内置内容（种子）位于 seeds/，安装后只在用户数据目录 vcsop/ 下“只补缺失”。
  const SEEDS = 'seeds/';
  // 2026-12-24 D3-A：不再要求手写 frameworks/index.json；目录由 server.js 按各 framework.json 即时生成。
  for (const rel of [SEEDS + 'library/promptTemplateConfig.json', SEEDS + 'library/promptTemplateLibrary.json', 'js/library-defaults.js', SEEDS + 'frameworks/framework.schema.json', SEEDS + 'frameworks/framework-config.json']) {
    report.required.push(rel);
    if (!fileAt(root, rel)) report.missing.push(rel);
  }
  const cfg = readJson(root, SEEDS + 'library/promptTemplateConfig.json', report.errors);
  if (cfg && !Array.isArray(cfg.promptTemplateType)) report.errors.push('Library 配置缺少 promptTemplateType 数组');
  const lib = readJson(root, SEEDS + 'library/promptTemplateLibrary.json', report.errors);
  if (lib) {
    if (!Array.isArray(lib.template)) report.errors.push('Library 缺少 template 数组');
    else {
      report.libraries = lib.template.length;
      const refs = new Set();
      for (const t of lib.template) {
        const role = t.promptTemplateDeckRole == null ? 'general' : t.promptTemplateDeckRole;
        if (!['general', 'llmInstruction', 'rule', 'fragment'].includes(role)) report.errors.push('未知 Deck 用途：' + t.promptTemplateID);
        if (role === 'llmInstruction' && t.promptTemplateEnabled !== false) report.instructionTemplates++;
        const raw = t.promptTemplateContent && t.promptTemplateContent.file;
        const rel = libraryRef(raw);
        if (!rel) { report.errors.push('模板路径非法或缺失：' + (t.promptTemplateID || '?')); continue; }
        refs.add(rel);
      }
      report.templates = refs.size;
      for (const rel of Array.from(refs).sort()) { report.required.push(SEEDS + rel); if (!fileAt(root, SEEDS + rel)) report.missing.push(SEEDS + rel); }
      const builtin = lib.template.find(t => t.promptTemplateID === 'p-15');
      if (!builtin || builtin.promptTemplateDeckRole !== 'llmInstruction') report.errors.push('内置 p-15“内容框架→完整底稿”必须是 llmInstruction');
    }
  }
  // 扫描 seeds/frameworks/<id>/framework.json（每个子目录一个框架，与 server.js buildFrameworkCatalog 同一规则）
  const fwRoot = path.join(root, SEEDS, 'frameworks');
  let fwDirs = [];
  try { fwDirs = fs.readdirSync(fwRoot, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('_')).map(e => e.name).sort(); } catch (_) { fwDirs = []; }
  const ids = new Set();
  for (const dirName of fwDirs) {
    const frel = SEEDS + 'frameworks/' + dirName + '/framework.json';
    if (!fs.existsSync(path.join(root, ...frel.split('/')))) continue;
    for (const name of ['framework.json', 'outline.md', 'README.md']) {
      const rel = SEEDS + 'frameworks/' + dirName + '/' + name;
      if (!report.required.includes(rel)) report.required.push(rel);
      if (!fileAt(root, rel)) report.missing.push(rel);
    }
    const f = readJson(root, frel, report.errors);
    if (!f) continue;
    const id = typeof f.id === 'string' && f.id ? f.id : dirName;
    if (ids.has(id)) { report.errors.push('框架 id 重复：' + id); continue; }
    ids.add(id);
    if (f.id && f.id !== dirName) report.errors.push(id + ': framework.json 的 id 必须与目录名一致');
    if (f.kind && f.kind !== 'mindmap') continue;
    const counts = validateFramework(f, id, report.errors);
    report.frameworks.push({ id, path: frel, ...counts });
  }
  if (!report.frameworks.length) report.errors.push('seeds/frameworks/ 下没有任何框架');
  // 2026-12-25 阶段 C（Slide）：编译链（js/slide-*.js、js/slide-render/）、交付物注入脚本 slide-assets/、
  // 第三方模板 vendor/pku-ppt/ 由 hosts/server.js 读取，页面与图标随 dist/ 平铺到包根，三端都必须完整。
  const slideRequired = ['slide.html', 'styles/slide.css', 'assets/icon-slide.png',
    'js/slide-layouts.js', 'js/slide-c.js', 'js/slide-json.js', 'js/slide-renderer.js', 'js/slide-deck.js', 'js/slide-zip.js', 'js/slide-store.js',
    'vendor/pku-ppt/pku-red/index.html', 'vendor/pku-ppt/pku-red/deck-stage.js', 'vendor/pku-ppt/shared/assets/runtime.js'];
  const slideDirs = ['js/slide-render', 'slide-assets', 'vendor/pku-ppt'];
  // 单元测试夹具只模拟 Library/框架；真实项目根含 slide.html 或 js/slide-c.js 时强制检查 Slide 全套资产。
  if (fileAt(root, 'slide.html') || fileAt(root, 'js/slide-c.js')) {
    for (const rel of slideRequired) {
      if (!report.required.includes(rel)) report.required.push(rel);
      if (!fileAt(root, rel)) report.missing.push(rel);
    }
    const slideAssets = [];
    for (const dir of slideDirs) walkFiles(root, dir, slideAssets);
    for (const rel of slideAssets) {
      if (/(^|\/)(\.DS_Store|\.bak|\.historylog|__pycache__)$/.test(rel) || /\.(tmp|log|pyc|swp)$/i.test(rel)) continue;
      if (!report.required.includes(rel)) report.required.push(rel);
      if (!fileAt(root, rel)) report.missing.push(rel);
    }
  }
  // 2026-12-26 plab 一期（B1）：docsify 站点模板 plab/（请求时注入 namespace/paths）、Node 后端 hosts/plab/、
  // 工具栏图标 assets/icon-plab.png；三端都随包分发（Obsidian 平铺到包根，VS Code 放 extension/hosts/plab）。
  const plabRequired = ['plab/index.html', 'plab/assets/style.css', 'plab/assets/vendor/docsify/dist/docsify.min.js', 'assets/icon-plab.png',
    'plab/assets/vendor/katex/LICENSE', 'plab/assets/vendor/katex/dist/fonts/OFL.txt',
    'hosts/plab/index.js', 'hosts/plab/compat.js', 'hosts/plab/dir-index.js', 'hosts/plab/preview-data.js', 'hosts/plab/site-config.js'];
  const plabDirs = ['plab'];
  if (fileAt(root, 'plab/index.html')) {
    for (const rel of plabRequired) {
      if (!report.required.includes(rel)) report.required.push(rel);
      if (!fileAt(root, rel)) report.missing.push(rel);
    }
    for (const dir of plabDirs) {
      const plabAssets = [];
      walkFiles(root, dir, plabAssets);
      for (const rel of plabAssets) {
        if (/(^|\/)(\.DS_Store|\.bak|\.historylog|__pycache__)$/.test(rel) || /\.(tmp|log|pyc|swp)$/i.test(rel)) continue;
        if (!report.required.includes(rel)) report.required.push(rel);
        if (!fileAt(root, rel)) report.missing.push(rel);
      }
    }
  }
  // 2026-12-26 voice2md 一期：页面 voice2md.html、Node 后端 voice2md/（server.js require）、测试音频 seeds/voice2md/testfiles/。
  // 2026-12-28 第 14+15 批：DeckScript HTML 单文件渲染器 js/deck-html.js（服务端 require）与内嵌思源宋体子集 assets/fonts/（三端都必须带，否则“HTML 单文件”产物会丢字体）
  const deckRequired = ['js/deck-html.js', 'assets/fonts/source-han-serif-sc-common.woff2'];
  if (fileAt(root, 'deckscript.html')) {
    for (const rel of deckRequired) {
      if (!report.required.includes(rel)) report.required.push(rel);
      if (!fileAt(root, rel)) report.missing.push(rel);
    }
  }
  const v2mRequired = ['voice2md.html', 'styles/voice2md.css', 'assets/icon-voice2md.png',
    'voice2md/index.js', 'voice2md/tasks.js', 'voice2md/store.js', 'voice2md/accounts.js', 'voice2md/tos.js', 'voice2md/format.js', 'voice2md/audio.js',
    'voice2md/providers/index.js', 'voice2md/providers/volcengine.js'];
  if (fileAt(root, 'voice2md.html')) {
    for (const rel of v2mRequired) {
      if (!report.required.includes(rel)) report.required.push(rel);
      if (!fileAt(root, rel)) report.missing.push(rel);
    }
    const v2mFiles = [];
    walkFiles(root, 'voice2md', v2mFiles);
    for (const rel of v2mFiles) {
      if (/(^|\/)(\.DS_Store|\.bak|\.historylog|__pycache__)$/.test(rel) || /\.(tmp|log|pyc|swp)$/i.test(rel)) continue;
      if (!report.required.includes(rel)) report.required.push(rel);
      if (!fileAt(root, rel)) report.missing.push(rel);
    }
    const testFiles = [];
    walkFiles(root, 'seeds/voice2md', testFiles);
    for (const rel of testFiles) {
      if (!report.required.includes(rel)) report.required.push(rel);
      if (!fileAt(root, rel)) report.missing.push(rel);
    }
  }
  // 所有目录中的资产都应进入 Obsidian 包；忽略打包脚本同一套临时/缓存规则。
  const assets = [];
  walkFiles(root, 'seeds/frameworks', assets);
  walkFiles(root, 'seeds/library', assets);
  for (const rel of assets) {
    if (/(^|\/)(\.DS_Store|\.bak|\.historylog|__pycache__)$/.test(rel) || /\.(tmp|log|pyc|swp)$/i.test(rel)) continue;
    if (!report.required.includes(rel)) report.required.push(rel);
    if (!fileAt(root, rel)) report.missing.push(rel);
  }
  report.required = Array.from(new Set(report.required)).sort();
  if (report.instructionTemplates !== 1) report.errors.push('内置 Library 应有且只有 1 个生效 llmInstruction；当前 ' + report.instructionTemplates);
  report.ok = !report.missing.length && !report.errors.length && report.instructionTemplates === 1;
  return report;
}
function parseListing(text, rootPrefix) {
  const root = path.resolve(rootPrefix || '.');
  const files = [], outside = [], errors = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const raw = line.trim();
    if (!raw || /^-+$/.test(raw)) continue;
    if (/^(error|npm error)/i.test(raw)) { errors.push(raw); continue; }
    const found = raw.match(/(?:^|[\s|`\-])(extension\/[^\s|`]+)$/);
    if (!found) { outside.push(raw); continue; }
    const name = posix(found[1]);
    const abs = inside(root, name.slice('extension/'.length));
    if (!abs) { errors.push('非法包内路径：' + name); continue; }
    files.push(abs);
  }
  if (!files.length && !errors.length) errors.push('vsce 清单为空或没有 extension/ 路径');
  return { files: new Set(files), outside, errors };
}
let CRC_TABLE = null;
function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buf[i]) & 0xFF];
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
const VSIX_ROOT_FILES = new Set(['[Content_Types].xml', 'extension.vsixmanifest', 'extension.vsixsignature', '_rels/.rels']);
/** 零依赖读取实际 .vsix 的中央目录；支持 store/deflate，不写解压文件。 */
function readZipListing(buffer) {
  const errors = [], names = [];
  if (!Buffer.isBuffer(buffer)) return { ok: false, files: new Set(), relativeFiles: new Set(), errors: ['ZIP 输入不是 Buffer'], count: 0 };
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0 || eocd + 22 > buffer.length) return { ok: false, files: new Set(), relativeFiles: new Set(), errors: ['不是 ZIP：缺少结束目录'], count: 0 };
  const count = buffer.readUInt16LE(eocd + 10), cdSize = buffer.readUInt32LE(eocd + 12), cdOff = buffer.readUInt32LE(eocd + 16);
  if (count === 0xFFFF || cdOff === 0xFFFFFFFF) errors.push('暂不支持 ZIP64 插件包');
  if (cdOff + cdSize > eocd || cdOff >= buffer.length) errors.push('ZIP 中央目录越界');
  const seen = new Set();
  let p = cdOff;
  for (let n = 0; n < count && !errors.length; n++) {
    if (p + 46 > buffer.length || buffer.readUInt32LE(p) !== 0x02014b50) { errors.push('ZIP 中央目录头损坏 #' + n); break; }
    const flags = buffer.readUInt16LE(p + 8), method = buffer.readUInt16LE(p + 10);
    const expectedCrc = buffer.readUInt32LE(p + 16), csize = buffer.readUInt32LE(p + 20), usize = buffer.readUInt32LE(p + 24);
    const nameLen = buffer.readUInt16LE(p + 28), extraLen = buffer.readUInt16LE(p + 30), commentLen = buffer.readUInt16LE(p + 32);
    const offset = buffer.readUInt32LE(p + 42);
    if (p + 46 + nameLen + extraLen + commentLen > buffer.length) { errors.push('ZIP 中央目录条目越界'); break; }
    const rawName = buffer.subarray(p + 46, p + 46 + nameLen);
    const name = rawName.toString(flags & 0x0800 ? 'utf8' : 'latin1').normalize('NFC');
    p += 46 + nameLen + extraLen + commentLen;
    const segments = name.replace(/\/$/, '').split('/');
    const extensionEntry = name.startsWith('extension/');
    const rootEntry = VSIX_ROOT_FILES.has(name);
    if (!inside(path.resolve('.'), name) || name.includes('\\') || (!extensionEntry && !rootEntry && name !== '_rels/') ||
        segments.some(s => !s || s === '.' || s === '..')) { errors.push('非法包内路径：' + name); break; }
    if (name.endsWith('/')) continue;
    if (seen.has(name)) { errors.push('ZIP 重复条目：' + name); break; }
    seen.add(name);
    if (extensionEntry) names.push(posix(name));
    if (flags & 1) { errors.push('加密 ZIP 条目：' + name); break; }
    if (![0, 8].includes(method) || usize > 128 * 1024 * 1024 || offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== 0x04034b50) { errors.push('ZIP 条目不支持或损坏：' + name); break; }
    const dataStart = offset + 30 + buffer.readUInt16LE(offset + 26) + buffer.readUInt16LE(offset + 28);
    if (dataStart + csize > buffer.length) { errors.push('ZIP 数据被截断：' + name); break; }
    try {
      const data = method === 8 ? zlib.inflateRawSync(buffer.subarray(dataStart, dataStart + csize), { maxOutputLength: Math.max(1, usize) }) : buffer.subarray(dataStart, dataStart + csize);
      if (data.length !== usize || crc32(data) !== expectedCrc) errors.push('ZIP CRC/大小不匹配：' + name);
    } catch (e) { errors.push('ZIP 解压失败：' + name + ': ' + e.message); }
  }
  if (!names.length) errors.push('ZIP 中没有 extension/ 文件');
  const relativeFiles = new Set(names.map(n => n.slice('extension/'.length)));
  return { ok: !errors.length, files: new Set(names), relativeFiles, errors, count };
}
function checkRequired(assetRoot, required) {
  const missing = (required || []).filter(rel => !fileAt(assetRoot, rel));
  return { ok: !missing.length, root: assetRoot, required, missing };
}
function checkListing(assetRoot, required, listing) {
  const parsed = typeof listing === 'string' ? parseListing(listing, assetRoot) : listing;
  const relSet = parsed.relativeFiles || new Set(Array.from(parsed.files || []).map(abs => posix(path.relative(assetRoot, abs))));
  const missing = (required || []).filter(rel => !relSet.has(posix(rel)));
  const forbidden = Array.from(relSet).filter(rel => {
    return /^(vcsop|todos|historylog|exports|backups|logs|todo|data|library|frameworks)\//.test(rel) || /(^|\/)(\.historylog|\.bak)(\/|$)/.test(rel) || /\.(tmp|log)$/i.test(rel) ||
      /^(\.coze|\.manus|\.mcp-results|tmp\.txt|AGENTS\.md|DESIGN\.md)(\/|$)/.test(rel);
  });
  return { ok: !missing.length && !forbidden.length && !parsed.errors.length, root: assetRoot, required, missing, forbidden, errors: parsed.errors || [] };
}
function writeReport(root, rel, report) {
  const file = inside(path.resolve(root), rel);
  if (!file) throw new Error('报告路径必须位于项目内');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n');
  return report;
}
function writeExpected(root, rel) { return writeReport(root, rel, scanSource(root)); }
function formatReport(report) {
  return '资产检查：' + (report.ok ? '通过' : '失败') + '；应有 ' + (report.required || []).length + ' 个文件；Library ' + (report.libraries || 0) + ' 条 / 引用模板 ' + (report.templates || 0) + '；框架 ' + (report.frameworks || []).length +
    (report.missing && report.missing.length ? '\n缺少：\n' + report.missing.join('\n') : '') +
    (report.sourceMissing && report.sourceMissing.length ? '\n源码缺少：\n' + report.sourceMissing.join('\n') : '') +
    (report.forbidden && report.forbidden.length ? '\n不应打包：\n' + report.forbidden.join('\n') : '') +
    (report.errors && report.errors.length ? '\n错误：\n' + report.errors.join('\n') : '');
}
function main(argv) {
  const arg = name => { const a = argv.find(x => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : ''; };
  const root = path.resolve(arg('root') || path.resolve(__dirname, '..'));
  const source = scanSource(root);
  let result = source;
  let ok = source.ok;
  const assetRoot = arg('assets');
  if (assetRoot) {
    const installedRequired = packageRequired(source.required, source.hostRuntime);
    const installed = checkRequired(assetRoot, installedRequired);
    result = { ...source, ...installed, required: installedRequired, sourceMissing: source.missing, errors: source.errors, missing: installed.missing };
    ok = ok && installed.ok;
  }
  const listFile = arg('vsce-list');
  if (listFile) {
    const listingRoot = path.resolve(arg('assets') || root);
    result = { ...result, ...checkListing(listingRoot, packageRequired(source.required, source.hostRuntime), fs.readFileSync(listFile, 'utf8')) };
    ok = ok && result.ok;
  }
  const vsixFile = arg('vsix');
  if (vsixFile) {
    try {
      const parsed = readZipListing(fs.readFileSync(path.resolve(vsixFile)));
      result = { ...result, ...checkListing(path.resolve(arg('assets') || root), packageRequired(source.required, source.hostRuntime), parsed), vsixFile: path.resolve(vsixFile) };
    } catch (e) { result = { ...result, ok: false, errors: [...source.errors, e.message] }; }
    ok = ok && result.ok;
  }
  result.ok = ok;
  const reportFile = arg('report');
  if (reportFile) writeReport(root, reportFile, result);
  console.log(formatReport(result));
  return result.ok ? 0 : 1;
}
module.exports = { inside, libraryRef, validateFramework, walkFiles, scanSource, parseListing, readZipListing, checkRequired, checkListing, writeReport, writeExpected, formatReport };
if (require.main === module) process.exitCode = main(process.argv.slice(2));
