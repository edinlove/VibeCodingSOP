// 2026-12-30 PKU红真实浏览器验收。只写 tmp/，不调用模型、不启动业务端口。
// 用法：node scripts/verify-slide-flow-browser.js [可选Markdown路径]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '..');
const Store = require(path.join(ROOT, 'js', 'slide-store.js'));
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const out = path.join(ROOT, 'tmp', 'pku-flow-browser-' + stamp);
const inputPath = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'test', 'fixtures', 'slide', 'flow-layout-stress.md');
if (!fs.existsSync(inputPath) || !fs.statSync(inputPath).isFile()) {
  console.error(JSON.stringify({ error: 'Markdown 输入文件不存在或不是普通文件', inputPath }));
  process.exit(1);
}
fs.mkdirSync(out, { recursive: true });
const sourceDir = path.join(out, 'source'); fs.mkdirSync(sourceDir);
const sourceName = 'flow-source.md';
const source = path.join(sourceDir, sourceName);
if (inputPath !== source) fs.copyFileSync(inputPath, source);
const before = fs.readFileSync(source);
const manifest = Store.compile({ workDir: out, dir: sourceDir, rel: sourceName, templateId: 'pku-red', options: { author: '验收员', org: 'VCSOP', date: '2026-12-30' }, vendorDir: path.join(ROOT, 'vendor', 'pku-ppt'), assetsDir: path.join(ROOT, 'slide-assets') });
const candidates = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'];
const browser = process.env.VCSOP_BROWSER || candidates.find(p => fs.existsSync(p));
if (!browser) throw new Error('未找到Microsoft Edge；可设置VCSOP_BROWSER指向Chrome/Edge可执行文件');
const profile = path.join(out, 'edge-profile');
const url = 'file:///' + path.join(out, 'slides', manifest.id, 'deck', 'index.html').replace(/\\/g, '/');
const run = spawnSync(browser, ['--headless', '--disable-gpu', '--disable-extensions', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--user-data-dir=' + profile, '--virtual-time-budget=30000', '--dump-dom', url], { cwd: ROOT, encoding: 'utf8', timeout: 120000, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
if (run.error) throw run.error;
fs.writeFileSync(path.join(out, 'browser-dump.html'), run.stdout || '', 'utf8');
fs.writeFileSync(path.join(out, 'browser-stderr.log'), run.stderr || '', 'utf8');
const dom = fs.readFileSync(path.join(out, 'browser-dump.html'), 'utf8');
const match = dom.match(/<script\b[^>]*id=["']flow-layout-report["'][^>]*>([\s\S]*?)<\/script>/);
if (!match) throw new Error('浏览器没有输出flow-layout-report；退出码=' + run.status + '，日志=' + out);
const report = JSON.parse(match[1]);
const flow = JSON.parse(fs.readFileSync(path.join(out, 'slides', manifest.id, 'deck', 'data', 'flow.json'), 'utf8'));
const leafBlocks = [...flow.front, ...(flow.intro ? flow.intro.blocks : []), ...flow.chapters.flatMap(c => c.blocks.flatMap(p => p.blocks || [p]))].filter(b => !b.blocks && b.type !== 'heading' && String(b.text || '').trim());
const longCell = leafBlocks.find(b => b.id === 'b46');
const pageDom = dom.slice(dom.indexOf('<deck-stage'), dom.indexOf('</deck-stage>') + '</deck-stage>'.length);
const visibleDom = pageDom.replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/\s+/g, ' ').trim();
const normalize = text => String(text).replace(/\s+/g, ' ').trim();
const markerBlocks = [leafBlocks[0], leafBlocks[leafBlocks.length - 1], leafBlocks.slice().sort((a, b) => String(b.text).length - String(a.text).length)[0]].filter((b, i, list) => b && list.indexOf(b) === i);
const synthetic = inputPath === path.join(ROOT, 'test', 'fixtures', 'slide', 'flow-layout-stress.md');
const markerText = b => {
  let text = b.type === 'record' ? String(b.text).slice(String(b.label || '表格').length + 1) : b.type === 'table-head' ? (b.headers || []).map(h => h.text).join(' ') : String(b.text);
  return text.split(/\n/).map(normalize).sort((a, z) => z.length - a.length)[0];
};
const markers = markerBlocks.map(b => ({ id: b.id, text: markerText(b) }));
if (synthetic) {
  for (const text of ['第30项观点', '原始HTML可见文字必须保留', '来源四', 'const row79 = 79;', '本页内容8。', '很长的标题']) markers.push({ id: 'synthetic-marker', text });
}
const missingMarkers = markers.filter(m => !pageDom.includes(m.text.length > 40 ? m.text.slice(-40) : m.text));
const missingVisibleMarkers = markers.filter(m => !visibleDom.includes(m.text.length > 40 ? m.text.slice(-40) : m.text));
const expectedSourceHash = crypto.createHash('sha256').update(before).digest('hex');
const checks = { browserExitCode: run.status, runtimeStatus: report.status || 'ok', runtimeMessage: report.message || '', pagesPositive: report.pages > 0, deterministicSourceHash: report.sourceSha256 === expectedSourceHash, sourceUnchanged: before.equals(fs.readFileSync(source)), missingBlocks: (report.missingBlocks || []).length, overflowPages: report.overflowPages, integrityFailures: (report.integrityFailures || []).length, fontViolations: (report.fontViolations || []).length, horizontalOverflow: (report.horizontalOverflow || []).length, longCellCharacters: synthetic ? (longCell ? longCell.text.length : 0) : leafBlocks.reduce((n, b) => n + String(b.text).length, 0), longCellFragmented: (report.fragmentedBlocks || []).includes('b46'), missingMarkers: missingMarkers.map(m => m.id), missingVisibleMarkers: missingVisibleMarkers.map(m => m.id), scriptInjection: /__FLOW_BAD_SCRIPT\s*=\s*1/.test(dom) };
checks.ok = checks.browserExitCode === 0 && checks.runtimeStatus === 'ok' && checks.pagesPositive && checks.deterministicSourceHash && checks.sourceUnchanged && !checks.missingBlocks && !checks.overflowPages && !checks.integrityFailures && !checks.fontViolations && !checks.horizontalOverflow && (!synthetic || checks.longCellFragmented) && !missingMarkers.length && !missingVisibleMarkers.length && !checks.scriptInjection;
const final = { schema: 'vcsop-pku-flow-browser-verification/1', at: new Date().toISOString(), sourcePath: inputPath, sourceExists: fs.existsSync(inputPath), sourceSha256: expectedSourceHash, sourceBytes: before.length, manifest, report, checks, artifactDir: out };
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(final, null, 2) + '\n', 'utf8');
// 独立查看首屏。仅运行刚创建的headless进程，不碰用户浏览器或14729。
spawnSync(browser, ['--headless', '--disable-gpu', '--disable-extensions', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--user-data-dir=' + profile, '--virtual-time-budget=15000', '--window-size=1440,900', '--screenshot=' + path.join(out, 'first-page.png'), url], { cwd: ROOT, encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024, windowsHide: true });
console.log(JSON.stringify({ artifactDir: out, sourcePath: inputPath, checks, pages: report.pages, contentPages: report.contentPages, maxOccupancy: report.maxOccupancy, fontFamily: report.fontFamily }, null, 2));
if (!checks.ok) process.exitCode = 1;
