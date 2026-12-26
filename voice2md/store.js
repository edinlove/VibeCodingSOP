// voice2md 数据布局（全部在 <数据目录>/vcsop/voice2md/，三端共用；这里的 workDir 即服务端 WORK_DIR = <数据目录>/vcsop 数据根）：
//   config.json 非敏感配置；tasks.json 缓存/任务记录（键 = 缓存键）；results/<request_id>.json 原始结果；
//   tmp/ 转码临时文件；reports/ 运行报告；WorkStation/ 默认录音工作目录；testfiles/ 测试音频。
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function paths(workDir) {
  const root = path.resolve(workDir); // 2026-12-26：WORK_DIR 已经是数据根（<数据目录>/vcsop），不再拼 'vcsop'
  const v = path.join(root, 'voice2md');
  return {
    root, v2m: v, config: path.join(v, 'config.json'), tasks: path.join(v, 'tasks.json'),
    results: path.join(v, 'results'), tmp: path.join(v, 'tmp'), reports: path.join(v, 'reports'),
    workstation: path.join(v, 'WorkStation'), testfiles: path.join(v, 'testfiles'),
    backups: path.join(root, 'backups', 'voice2md'), exports: path.join(root, 'exports', 'voice2md'),
  };
}
// 2026-12-26 第 5 轮：识别选项（用户确认可配置）。DDC（顺滑口语）与说话人分离版本可改；ITN 与标点保持默认开启（字段保留，只用于归一化与缓存键）。
const ASR_DEFAULTS = { itn: true, punc: true, ddc: true, ssd: '300' };
const SSD_VERSIONS = ['200', '300'];
const DEFAULTS = { defaultMode: 'idle', formats: ['md'], workers: 3, timeoutSeconds: 1800, ffmpegPath: '', testDir: '', defaultAccountId: null, workDir: '', asrOptions: ASR_DEFAULTS };
const MODES = ['idle', 'standard'];
const FORMATS = ['md', 'txt', 'srt', 'lrc', 'json'];
function readConfig(workDir) {
  const p = paths(workDir);
  let c = {};
  try { c = JSON.parse(fs.readFileSync(p.config, 'utf8')); } catch (_) { c = {}; }
  return normalizeConfig(c);
}
function normalizeConfig(c) {
  const o = Object.assign({}, DEFAULTS, c || {});
  o.defaultMode = MODES.includes(o.defaultMode) ? o.defaultMode : 'idle';
  let f = Array.isArray(o.formats) ? o.formats.filter(x => FORMATS.includes(x)) : [];
  if (!f.length) f = ['md'];
  o.formats = FORMATS.filter(x => f.includes(x));
  o.workers = clampInt(o.workers, 3, 1, 8);
  o.timeoutSeconds = clampInt(o.timeoutSeconds, 1800, 60, 3 * 3600);
  o.ffmpegPath = String(o.ffmpegPath || '');
  o.testDir = String(o.testDir || '');
  o.workDir = String(o.workDir || '');
  o.defaultAccountId = o.defaultAccountId ? String(o.defaultAccountId) : null;
  o.asrOptions = normalizeAsrOptions(o.asrOptions);
  return o;
}
function clampInt(v, d, min, max) { const n = parseInt(v, 10); if (!isFinite(n)) return d; return Math.max(min, Math.min(max, n)); }
function boolOf(v, d) { if (v === undefined || v === null || v === '') return d; if (v === false || v === 0 || v === '0' || v === 'false') return false; return true; }
function normalizeAsrOptions(o) {
  const x = (o && typeof o === 'object') ? o : {};
  return { itn: boolOf(x.itn, ASR_DEFAULTS.itn), punc: boolOf(x.punc, ASR_DEFAULTS.punc), ddc: boolOf(x.ddc, ASR_DEFAULTS.ddc), ssd: SSD_VERSIONS.includes(String(x.ssd)) ? String(x.ssd) : ASR_DEFAULTS.ssd };
}
function isDefaultAsrOptions(o) { const n = normalizeAsrOptions(o); return n.itn === ASR_DEFAULTS.itn && n.punc === ASR_DEFAULTS.punc && n.ddc === ASR_DEFAULTS.ddc && n.ssd === ASR_DEFAULTS.ssd; }
// 缓存键后缀：默认参数返回空串（与旧版缓存键逐字一致，已有结果继续命中）；非默认按固定顺序列出
function asrKey(o) { const n = normalizeAsrOptions(o); if (isDefaultAsrOptions(n)) return ''; const p = []; if (!n.itn) p.push('noitn'); if (!n.punc) p.push('nopunc'); if (!n.ddc) p.push('nodd'); if (n.ssd !== ASR_DEFAULTS.ssd) p.push('ssd' + n.ssd); return p.join('+'); }
function asrLabel(o) { const n = normalizeAsrOptions(o); if (isDefaultAsrOptions(n)) return '默认'; const p = []; if (!n.itn) p.push('无 ITN'); if (!n.punc) p.push('无标点'); if (!n.ddc) p.push('无顺滑口语'); if (n.ssd !== ASR_DEFAULTS.ssd) p.push('说话人分离 ' + (n.ssd === '200' ? '2.0' : n.ssd)); return p.join(' · '); }
function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.' + crypto.randomBytes(3).toString('hex') + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  try { fs.renameSync(tmp, file); } catch (e) { try { fs.unlinkSync(tmp); } catch (_) {} throw e; }
}
function writeConfig(workDir, patch) {
  const p = paths(workDir);
  const cur = readConfig(workDir);
  const next = normalizeConfig(Object.assign({}, cur, patch || {}));
  if (fs.existsSync(p.config)) {
    fs.mkdirSync(path.dirname(p.backups), { recursive: true });
    // 2026-12-26 第 5 轮：Windows 上刚替换/新建的 config.json 偶尔在 existsSync 与 copyFileSync 之间不可见（ENOENT），备份失败不阻断保存
    try { fs.copyFileSync(p.config, path.join(p.backups, 'config.json.' + stamp() + '.bak')); } catch (_) { /* 跳过本次备份 */ }
  }
  writeAtomic(p.config, JSON.stringify(next, null, 2) + '\n');
  return next;
}
function stamp() {
  const d = new Date(); const q = n => String(n).padStart(2, '0');
  return d.getFullYear() + q(d.getMonth() + 1) + q(d.getDate()) + '-' + q(d.getHours()) + q(d.getMinutes()) + q(d.getSeconds());
}
function readableStamp() {
  const d = new Date(); const q = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + q(d.getMonth() + 1) + '-' + q(d.getDate()) + ' ' + q(d.getHours()) + ':' + q(d.getMinutes());
}
function loadTasks(workDir) {
  const p = paths(workDir);
  let d = null;
  try { d = JSON.parse(fs.readFileSync(p.tasks, 'utf8')); } catch (_) { d = null; }
  if (!d || typeof d !== 'object' || typeof d.tasks !== 'object' || !d.tasks) d = { schema: 1, version: 0, tasks: {} };
  return d;
}
function saveTasks(workDir, d) {
  d.version = (Number(d.version) || 0) + 1;
  d.updatedAt = new Date().toISOString();
  writeAtomic(paths(workDir).tasks, JSON.stringify(d, null, 1) + '\n');
}
function resultPath(workDir, requestId) { return path.join(paths(workDir).results, String(requestId).replace(/[^A-Za-z0-9-]/g, '') + '.json'); }
// 2026-12-26 三期：试识别任务的 md 逐字稿与原始结果同目录（results/<request_id>.md），只读、不写回测试文件夹
function trialMdPath(workDir, requestId) { return path.join(paths(workDir).results, String(requestId).replace(/[^A-Za-z0-9-]/g, '') + '.md'); }
function saveResult(workDir, requestId, body) {
  const f = resultPath(workDir, requestId);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  writeAtomic(f, JSON.stringify(body, null, 2));
  return f;
}
function getResult(workDir, requestId) {
  try { const t = fs.readFileSync(resultPath(workDir, requestId), 'utf8'); return t.trim() ? JSON.parse(t) : null; } catch (_) { return null; }
}
function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256'); const s = fs.createReadStream(file);
    s.on('data', d => h.update(d)); s.on('error', reject); s.on('end', () => resolve(h.digest('hex')));
  });
}
function sha256Text(t) { return crypto.createHash('sha256').update(String(t || ''), 'utf8').digest('hex'); }
// 缓存键：sha256(providerType + resourceId + mode + audioSha + contextSha)，不含 accountId（17.4）
// 2026-12-26 第 5 轮：非默认识别选项追加 '|o:' + asrKey（默认不加，保持旧键兼容）
function cacheKey(p) { const b = [p.providerType, p.resourceId || '', p.mode, p.audioSha, p.contextSha || ''].join('|'); return sha256Text(p.asrKey ? b + '|o:' + p.asrKey : b); }
function copyDirIfMissing(srcDir, dstDir) {
  let copied = [];
  try {
    if (!fs.existsSync(srcDir)) return copied;
    fs.mkdirSync(dstDir, { recursive: true });
    for (const name of fs.readdirSync(srcDir)) {
      if (name.startsWith('.')) continue;
      const s = path.join(srcDir, name), d = path.join(dstDir, name);
      try { if (fs.statSync(s).isFile() && !fs.existsSync(d)) { fs.copyFileSync(s, d); copied.push(name); } } catch (_) { /* 跳过 */ }
    }
  } catch (_) { /* 忽略 */ }
  return copied;
}
function ensureDirs(workDir) {
  const p = paths(workDir);
  for (const d of [p.v2m, p.results, p.tmp, p.reports, p.workstation]) fs.mkdirSync(d, { recursive: true });
  return p;
}
module.exports = { trialMdPath,
  MODES, FORMATS, DEFAULTS, paths, readConfig, normalizeConfig, writeConfig, loadTasks, saveTasks,
  resultPath, saveResult, getResult, sha256File, sha256Text, cacheKey, copyDirIfMissing, ensureDirs,
  writeAtomic, stamp, readableStamp,
  ASR_DEFAULTS, SSD_VERSIONS, normalizeAsrOptions, isDefaultAsrOptions, asrKey, asrLabel,
};
