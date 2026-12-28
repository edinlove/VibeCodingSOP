#!/usr/bin/env node
'use strict';
// Archive/quarantine only. Never loads application modules, reads accounts or deletes files.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const posix = p => p.replace(/\\/g, '/');
const sha = b => crypto.createHash('sha256').update(b).digest('hex').toUpperCase();
const APPROVED_ARCHIVE = new Set([
  'VCSOP-A阶段验证清单.md', 'VCSOP-B6实现笔记.md', 'VCSOP-Builder输出与Deck内容框架衔接设计方案.md',
  'VCSOP-Builder输出与Deck内容框架衔接设计方案-V2.md', 'VCSOP-B阶段实现笔记.md', 'VCSOP-B阶段自动测试修复记录.md',
  'VCSOP-B阶段验证清单.md', 'VCSOP-C1格式v2执行计划.md', 'VCSOP-C1格式v2验证清单.md', 'VCSOP-C2到C4用户配合清单.md',
  'VCSOP-D1D2主页面模块化验证.md', 'VCSOP-D3其余页面模块化验证.md', 'VCSOP-Deck内容框架验证.md',
  'VCSOP-Deck分层集成方案.md', 'VCSOP-Deck规则选择与交付产物诊断.md', 'VCSOP-Deck阶段B汇报脚本方案.md',
  'VCSOP-D阶段前置检查清单.md', 'VCSOP-Obsidian手动启动与本地开发评估.md', 'VCSOP-Obsidian服务控制方案.md',
  'VCSOP-Optimization布局优化方案.md', 'VCSOP-Optimization窄区与生成按钮归类方案.md', 'VCSOP-Prompt常用标签同步修复.md',
  'VCSOP-Prompt库与HistoryLog整改方案.md', 'VCSOP-Prompt面板交互整改方案.md', 'VCSOP-Table视图只读与配色整改.md',
  'VCSOP-Vite环境搭建步骤.md', 'VCSOP-Vite首次构建报错处理.md', 'VCSOP-回归测试清单.md', 'VCSOP-审查总览与整改清单.md',
  'VCSOP-开发计划-任务明细.md', 'VCSOP-数据存储评估与数据库建议.md', 'VCSOP-数据目录与框架管理方案-第三轮.md',
  'VCSOP-数据目录与框架管理方案-第二轮.md', 'VCSOP-整合qflab方案评估.md', 'VCSOP-整合Voice2text方案评估.md',
  'VCSOP-画布键盘快捷键方案.md', 'VCSOP-节点同步问题分析与修复方案.md', 'VCSOP-节点挂载参考文件与思维导图方案.md',
  'VCSOP-设置与日志整改验证.md', 'VCSOP-阶段A中的阶段B功能排查清单.md', 'VCSOP-页面加载速度排查与优化建议.md',
  'VCSOP-风险登记（归档）.md',
  'docs/superpowers/plans/2026-12-28-deckscript-live-generation.md',
  'docs/superpowers/plans/2026-12-28-deckscript-slide-structure.md',
  'docs/superpowers/plans/2026-12-28-deckscript-truncation-save-recovery.md'
]);
const PROTECTED = new Set(['.git', 'vcsop', 'node_modules', 'seeds', 'hosts', 'js', 'src', 'scripts', 'assets', 'styles', 'vendor', 'plab', 'voice2md', 'test', 'release', 'dist', '.manus', '.coze']);
function inside(root, abs) { const rel = path.relative(root, abs); return !!rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel); }
function relPath(root, abs) { return posix(path.relative(root, abs)); }
function rejectSymlinkPath(root, abs, lstat = fs.lstatSync) {
  const rel = path.relative(root, abs); if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('路径必须位于项目内：' + abs);
  let p = root; for (const part of rel.split(path.sep)) {
    p = path.join(p, part);
    try { if (lstat(p).isSymbolicLink()) throw new Error('拒绝符号链接路径：' + relPath(root, p)); }
    catch (err) { if (err.code !== 'ENOENT') throw err; }
  }
}
function treeMetadata(abs, root) {
  const st = fs.lstatSync(abs); if (st.isSymbolicLink()) throw new Error('拒绝符号链接源：' + relPath(root, abs));
  if (st.isFile()) { const b = fs.readFileSync(abs); return { type: 'file', count: 1, bytes: b.length, symlinks: 0, hash: sha(b), hashType: 'sha256-bytes-v1' }; }
  if (!st.isDirectory()) throw new Error('不支持特殊文件：' + relPath(root, abs));
  const h = crypto.createHash('sha256'); const stack = [abs]; let count = 0, bytes = 0, symlinks = 0;
  while (stack.length) {
    const d = stack.pop(); for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name), rel = relPath(root, f), s = fs.lstatSync(f);
      if (e.isSymbolicLink() || s.isSymbolicLink()) throw new Error('目录内有符号链接，拒绝移动：' + rel);
      if (e.isDirectory()) { stack.push(f); continue; }
      if (!e.isFile()) throw new Error('目录内有特殊文件，拒绝移动：' + rel);
      const entryPath = relPath(abs, f);
      count++; bytes += s.size; h.update('F\0' + entryPath + '\0' + s.size + '\0' + s.mtimeMs + '\n');
    }
  }
  return { type: 'directory', count, bytes, symlinks, hash: h.digest('hex').toUpperCase(), hashType: 'sha256-tree-metadata-v1' };
}
function currentHead(root) { try { return cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_) { return null; } }
function validatePlan(plan, root, opts = {}) {
  if (!plan || plan.schema !== 'vcsop-archive-plan/1' || !Array.isArray(plan.entries)) throw new Error('归档计划格式无效');
  const head = currentHead(root);
  if (plan.expectedHead && plan.expectedHead !== head && !opts.ignoreHead) throw new Error('Git HEAD 已变化，拒绝执行旧计划');
  const seenSource = new Set(), seenTarget = new Set(), entries = [];
  for (const [index, e] of plan.entries.entries()) {
    const action = e.action === 'delete-candidate' ? 'quarantine' : e.action;
    if (!['archive', 'quarantine', 'keep'].includes(action)) throw new Error('不支持的动作：' + e.action);
    const source = path.resolve(root, e.source || ''), target = e.destination ? path.resolve(root, e.destination) : null;
    rejectSymlinkPath(root, source, opts.stat);
    const top = relPath(root, source).split('/')[0]; if (PROTECTED.has(top)) throw new Error('保护路径不能归档/隔离：' + top);
    if (!e.source || !fs.existsSync(source)) throw new Error('源不存在：' + e.source);
    if (action === 'archive' && !APPROVED_ARCHIVE.has(e.source)) throw new Error('归档源不在本轮文档白名单：' + e.source);
    if (action === 'quarantine' && !(relPath(root, source).startsWith('tmp/') && !relPath(root, source).slice(4).includes('/'))) throw new Error('隔离只接受 tmp 一级目录/文件：' + e.source);
    if (seenSource.has(source)) throw new Error('重复源路径：' + e.source); seenSource.add(source);
    if (action !== 'keep') {
      if (!target || !inside(root, target)) throw new Error('目标必须在项目内：' + e.destination);
      rejectSymlinkPath(root, target, opts.stat);
      if (action === 'archive' && !relPath(root, target).startsWith('docs/archive/2026-12-pre-1.0/original/')) throw new Error('文档归档必须在本轮冻结 original 目录');
      if (action === 'quarantine' && !relPath(root, target).startsWith('.quarantine/')) throw new Error('临时隔离必须在 .quarantine/');
      if (!inside(root, source) || !inside(root, target)) throw new Error('路径越界');
      if (source === target || target.startsWith(source + path.sep) || source.startsWith(target + path.sep)) throw new Error('源目标相互包含');
      if (fs.existsSync(target)) throw new Error('目标已存在，不覆盖：' + e.destination);
      if (seenTarget.has(target)) throw new Error('重复目标：' + e.destination); seenTarget.add(target);
      if (!e.reason || !String(e.reason).trim()) throw new Error('缺少移动理由：' + e.source);
    }
    entries.push({ index, action, source: relPath(root, source), destination: action === 'keep' ? null : relPath(root, target), reason: e.reason || '', sourceAbs: source, targetAbs: target, status: action === 'keep' ? 'kept' : 'planned', ...(action !== 'keep' ? treeMetadata(source, root) : {}) });
  }
  return { entries, head };
}
function atomicJson(file, obj) { fs.mkdirSync(path.dirname(file), { recursive: true }); const temp = file + '.' + process.pid + '.tmp'; fs.writeFileSync(temp, JSON.stringify(obj, null, 2) + '\n', 'utf8'); fs.renameSync(temp, file); }
function summary(journal) {
  const out = { schema: 'vcsop-archive-journal/1', createdAt: journal.createdAt, head: journal.head, status: 'planned', operations: journal.entries.filter(e => e.action !== 'keep') };
  if (out.operations.some(x => x.status === 'moved' || x.status === 'rolled-back')) out.status = 'partial';
  return out;
}
function executePlan(plan, opts = {}) {
  const root = path.resolve(opts.root || ROOT), apply = opts.apply === true;
  const v = validatePlan(plan, root, opts), reportPath = opts.reportPath || path.join(root, 'tmp/archive-execution-report.json');
  const report = { schema: 'vcsop-archive-report/1', createdAt: new Date().toISOString(), head: v.head, apply, ok: true, entries: v.entries.map(({ sourceAbs, targetAbs, ...e }) => e), failures: [] };
  if (!inside(root, reportPath)) throw new Error('报告路径必须在项目内');
  if (!apply) { report.entries = report.entries.map(e => e.action === 'keep' ? e : { ...e, status: 'dry-run' }); if (opts.writeReport !== false) atomicJson(reportPath, report); return report; }
  for (const e of v.entries) {
    if (e.action === 'keep') continue;
    try {
      const before = treeMetadata(e.sourceAbs, root);
      if (before.count !== e.count || before.bytes !== e.bytes || before.hash !== e.hash) throw new Error('源清单已变化');
      fs.mkdirSync(path.dirname(e.targetAbs), { recursive: true });
      fs.renameSync(e.sourceAbs, e.targetAbs);
      const after = treeMetadata(e.targetAbs, root);
      if (after.count !== before.count || after.bytes !== before.bytes || after.hash !== before.hash) {
        if (!fs.existsSync(e.sourceAbs)) fs.renameSync(e.targetAbs, e.sourceAbs);
        throw new Error('移动后清单/哈希不一致，已尝试恢复');
      }
      Object.assign(e, { status: 'moved', movedAt: new Date().toISOString(), beforeBytes: before.bytes, afterBytes: after.bytes, beforeSha256: before.hash, afterSha256: after.hash, hashType: before.hashType });
      Object.assign(report.entries[e.index], { status: e.status, movedAt: e.movedAt, beforeBytes: e.beforeBytes, afterBytes: e.afterBytes, beforeSha256: e.beforeSha256, afterSha256: e.afterSha256, hashType: e.hashType });
      const clean = summary({ createdAt: report.createdAt, head: v.head, entries: v.entries });
      if (opts.writeReport !== false) atomicJson(reportPath, clean);
    } catch (err) {
      Object.assign(e, { status: 'failed', error: err.message }); Object.assign(report.entries[e.index], { status: e.status, error: e.error }); report.failures.push({ source: e.source, destination: e.destination, error: err.message }); report.ok = false;
    }
  }
  if (opts.writeReport !== false) { const clean = { ...report, entries: report.entries.map(({ sourceAbs, targetAbs, ...e }) => e) }; atomicJson(reportPath, clean); atomicJson(reportPath.replace(/\.json$/, '-journal.json'), summary({ createdAt: report.createdAt, head: v.head, entries: v.entries })); }
  return report;
}
function rollbackJournal(journal, opts = {}) {
  const root = path.resolve(opts.root || ROOT);
  if (!journal || journal.schema !== 'vcsop-archive-journal/1' || !Array.isArray(journal.operations)) throw new Error('回滚日志格式无效');
  const report = { schema: 'vcsop-archive-rollback-report/1', createdAt: new Date().toISOString(), ok: true, entries: [], failures: [] };
  for (const original of journal.operations.slice().reverse()) {
    const e = { ...original }; delete e.sourceAbs; delete e.targetAbs;
    const source = path.resolve(root, e.source), target = path.resolve(root, e.destination);
    try {
      rejectSymlinkPath(root, source); rejectSymlinkPath(root, target);
      if (e.status !== 'moved' || !fs.existsSync(target)) throw new Error('目标不存在或该操作未完成，拒绝回滚');
      if (fs.existsSync(source)) throw new Error('源路径已被占用，拒绝覆盖');
      const before = treeMetadata(target, root);
      if (before.count !== e.count || before.bytes !== e.bytes || before.hash !== e.hash) throw new Error('目标清单/哈希变化，拒绝回滚');
      fs.renameSync(target, source);
      const after = treeMetadata(source, root); if (after.hash !== before.hash || after.count !== before.count || after.bytes !== before.bytes) throw new Error('恢复校验失败，请保留现场人工处理');
      Object.assign(e, { status: 'rolled-back', rolledBackAt: new Date().toISOString() }); report.entries.push(e);
    } catch (err) { e.status = 'rollback-failed'; e.error = err.message; report.failures.push({ source: e.source, destination: e.destination, error: err.message }); report.entries.push(e); report.ok = false; }
  }
  return report;
}
function parseArgs(args) {
  const o = { apply: false, root: ROOT }; for (let i = 0; i < args.length; i++) {
    const a = args[i]; if (a === '--apply') o.apply = true;
    else if (a === '--dry-run') o.apply = false;
    else if (/^--(?:plan|report|rollback|root)=/.test(a)) { const [k, ...rest] = a.slice(2).split('='); o[k] = rest.join('='); }
    else throw new Error('不支持的参数：' + a);
  }
  return o;
}
function main() {
  try {
    const o = parseArgs(process.argv.slice(2)), root = path.resolve(o.root || ROOT);
    const allowed = p => { const abs = path.resolve(root, p); if (!inside(root, abs)) throw new Error('输入文件必须在项目内'); return abs; };
    let report;
    if (o.rollback) report = rollbackJournal(JSON.parse(fs.readFileSync(allowed(o.rollback), 'utf8')), { root });
    else { if (!o.plan) throw new Error('必须显式传 --plan=项目内JSON'); const reportPath = allowed(o.report || 'tmp/archive-execution-report.json'); report = executePlan(JSON.parse(fs.readFileSync(allowed(o.plan), 'utf8')), { root, apply: o.apply, reportPath }); }
    const out = path.resolve(root, o.report || (o.rollback ? 'tmp/archive-rollback-report.json' : 'tmp/archive-execution-report.json')); atomicJson(out, report);
    console.log(JSON.stringify({ ok: report.ok, apply: report.apply, mode: o.rollback ? 'rollback' : report.apply ? 'apply' : 'dry-run', moved: report.entries.filter(e => e.status === 'moved').length, failed: report.failures.length, report: relPath(root, out) }, null, 2));
    if (!report.ok) process.exitCode = 1;
  } catch (e) { console.error('归档工具拒绝执行：' + e.message); process.exitCode = 1; }
}
if (require.main === module) main();
module.exports = { executePlan, rollbackJournal, validatePlan, parseArgs, treeMetadata, inside, PROTECTED };
