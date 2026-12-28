// 2026-12-26 plab 一期：站点运行配置（R8 A：<数据目录>/vcsop/plab/plab.json 是唯一真实值）。
// Obsidian / VS Code 设置项与 VCSOP 设置页“plab”页签都读写这一个文件；升级系统服务（替换代码）不会触碰它。
// plab.json：{ vaultDir, siteName, cacheTtlSeconds }。vaultDir 留空 = 默认 <数据目录>/vcsop/plab-vault。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULTS = Object.freeze({ vaultDir: '', siteName: 'Paulolab', cacheTtlSeconds: 0 });
const VAULT_URL = '/plab-vault';   // 浏览器取内容的 URL 段：/plab/plab-vault/…（R1）
const SITE_URL = '/plab/';          // 站点入口

// workDir = <数据目录>/vcsop（server.js 的 WORK_DIR）
function paths(workDir) {
  const dataDir = path.join(workDir, 'plab');
  return {
    workDir,
    dataDir,
    configPath: path.join(dataDir, 'plab.json'),
    cacheDir: path.join(dataDir, 'cache'),
    // 二期写 vault 前备份：与 server.js 的 path.join(workDir, 'backups', …) 约定一致 = <数据目录>/vcsop/backups/plab
    // （开发期 = 仓库 vcsop/backups/plab，已被 .gitignore 的 vcsop/ 覆盖；仓库根 backups/ 只有历史阶段 A 备份，不写新文件）
    backupDir: path.join(workDir, 'backups', 'plab'),
  };
}
// 2026-12-26 修复：workDir 就是 <数据目录>/vcsop，开发期默认 vault 在其下（与 .gitignore 的 vcsop/ 一致），
// 之前误用 path.dirname(workDir) 得到 <数据目录>/plab-vault。
function defaultVaultDir(workDir) { return path.join(workDir, 'plab-vault'); }

// 2026-12-29：绝对目录是唯一真实值，绝不追加 plab-vault。
// Windows 的 D:\… 在 macOS 上不是绝对路径；不能交给 path.resolve 当相对路径拼到数据目录后面。
function vaultDirFormatError(raw, platform) {
  const p = String(raw == null ? '' : raw).trim();
  if (!p) return '';
  if (p.includes('\0')) return 'vault 目录包含非法字符';
  if ((platform || process.platform) !== 'win32' && /^[A-Za-z]:[\\/]/.test(p)) {
    return 'vault 目录是 Windows 绝对路径，当前系统不能使用：' + p + '。请选择当前电脑上的 vault 目录；如设置了 md2mind.plabVaultDir，请改为本机路径或清空该宿主覆盖值';
  }
  if ((platform || process.platform) === 'win32' && /^\/(?!\/)/.test(p)) {
    return 'vault 目录是 POSIX 绝对路径，当前系统不能使用：' + p + '。请选择当前电脑上的 vault 目录';
  }
  return '';
}

function invalidVaultDir(raw, platform) {
  const err = new Error(vaultDirFormatError(raw, platform));
  err.code = 'EINVALID_PLAB_VAULT';
  err.statusCode = 409;
  return err;
}

function pathApiFor(platform) {
  return platform === 'win32' ? path.win32 : platform === 'darwin' ? path.posix : path;
}

function expandPath(raw, workDir, platform, pathApi) {
  const pApi = pathApi || pathApiFor(platform || process.platform);
  let p = String(raw == null ? '' : raw).trim();
  if (!p) return '';
  if (p === '~' || p.startsWith('~/') || p.startsWith('~\\')) p = path.join(os.homedir(), p.slice(1));
  p = p.replace(/%([^%]+)%/g, (all, name) => { const v = process.env[name] || process.env[name.toUpperCase()]; return v || all; });
  if (vaultDirFormatError(p, platform)) return p; // 保留原值供状态页诊断，不隐式拼接
  if (!pApi.isAbsolute(p)) p = pApi.resolve(pApi.dirname(workDir), p); // 相对路径按“数据目录”解析（绝对路径原样）
  return pApi.resolve(p);
}

// 纯路径解析，不读目录、不写 plab.json；三端和跨系统回归都使用同一实现。
function resolveVaultPath(raw, workDir, platform, pathApi) {
  return {
    configured: String(raw == null ? '' : raw).trim(),
    dir: expandPath(raw, workDir, platform, pathApi),
    pathError: vaultDirFormatError(raw, platform)
  };
}

function normalizeConfig(obj) {
  const c = Object.assign({}, DEFAULTS, obj && typeof obj === 'object' ? obj : {});
  c.vaultDir = typeof c.vaultDir === 'string' ? c.vaultDir.trim() : '';
  c.siteName = (typeof c.siteName === 'string' && c.siteName.trim()) ? c.siteName.trim() : DEFAULTS.siteName;
  const ttl = Number(c.cacheTtlSeconds);
  c.cacheTtlSeconds = Number.isFinite(ttl) && ttl > 0 ? Math.floor(ttl) : 0;
  return c;
}

function writeJsonAtomic(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.' + Date.now().toString(36) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

// 读取 plab.json；缺失时写入默认值（含 vaultDir 默认绝对路径：之后改数据目录不会悄悄移动 vault）
function readConfig(workDir, log) {
  const P = paths(workDir);
  let raw = null, corrupt = false;
  try { raw = JSON.parse(fs.readFileSync(P.configPath, 'utf8')); } catch (e) {
    if (e && e.code !== 'ENOENT') corrupt = true;
  }
  let created = false;
  if (!raw || typeof raw !== 'object') {
    if (corrupt && log && log.warn) log.warn('[plab] plab.json 解析失败，已按默认值重建（原文件另存 .bad）');
    if (corrupt) { try { fs.copyFileSync(P.configPath, P.configPath + '.bad-' + Date.now()); } catch (_) {} }
    raw = Object.assign({}, DEFAULTS, { vaultDir: defaultVaultDir(workDir) });
    try { writeJsonAtomic(P.configPath, raw); created = true; } catch (e) { if (log && log.warn) log.warn('[plab] 写入 plab.json 失败：' + e.message); }
  }
  const config = normalizeConfig(raw);
  return { config, paths: P, created, extra: raw };
}

function saveConfig(workDir, patch) {
  const P = paths(workDir);
  // 保存前校验，不在宿主无效路径 / 错误系统路径时覆盖 plab.json 的有效配置。
  if (patch && Object.prototype.hasOwnProperty.call(patch, 'vaultDir') && String(patch.vaultDir || '').trim()) {
    if (vaultDirFormatError(patch.vaultDir)) throw invalidVaultDir(patch.vaultDir);
  }
  let cur = {};
  try { cur = JSON.parse(fs.readFileSync(P.configPath, 'utf8')) || {}; } catch (_) { cur = {}; }
  const next = Object.assign({}, DEFAULTS, cur, patch || {});
  if (patch && Object.prototype.hasOwnProperty.call(patch, 'vaultDir') && !String(patch.vaultDir || '').trim()) {
    next.vaultDir = defaultVaultDir(workDir); // 清空 = 回到开发期默认位置（明确写入，避免隐式漂移）
  }
  const config = normalizeConfig(next);
  writeJsonAtomic(P.configPath, Object.assign({}, cur, config));
  return config;
}

function hasGitAncestor(dir) {
  let d = path.resolve(dir);
  for (;;) {
    if (fs.existsSync(path.join(d, '.git'))) return true;
    const up = path.dirname(d);
    if (up === d) return false;
    d = up;
  }
}
function isInside(child, parent) {
  const a = path.resolve(child), b = path.resolve(parent);
  return a === b || a.startsWith(b + path.sep);
}

// vault 解析与校验：返回 { dir, configured, isDefault, exists, isDir, inRepo, safe, warnings[] }
function resolveVault(workDir, config) {
  const P = paths(workDir);
  const cfg = config || readConfig(workDir).config;
  const def = defaultVaultDir(workDir);
  const formatError = vaultDirFormatError(cfg.vaultDir);
  const expanded = expandPath(cfg.vaultDir, workDir);
  const isDefault = !expanded || path.resolve(expanded) === path.resolve(def);
  const dir = expanded || def;
  let real = dir;
  let exists = false, isDirFlag = false;
  if (!formatError) { try { const st = fs.statSync(dir); exists = true; isDirFlag = st.isDirectory(); real = fs.realpathSync(dir); } catch (_) { exists = false; } }
  const safeRoot = path.resolve(workDir); // WORK_DIR = <数据目录>/vcsop：与系统服务分离的数据区（.gitignore）
  const inRepo = exists ? hasGitAncestor(real) : hasGitAncestor(dir);
  const safe = isInside(real, safeRoot);
  const warnings = [];
  if (formatError) warnings.push(formatError);
  else if (!exists) warnings.push('vault 目录不存在：' + dir + '\n配置值：' + (cfg.vaultDir || '（空，使用默认目录）') + '\n配置文件：' + P.configPath + '\n数据根：' + safeRoot);
  else if (!isDirFlag) warnings.push('vault 路径不是文件夹：' + dir);
  if (inRepo && !safe) warnings.push('vault 位于 VCSOP 仓库内且不在 vcsop/ 数据区；升级或 git 操作可能覆盖内容，建议移到项目外');
  if (isDefault) warnings.push('开发期默认位置（' + def + '）；正式使用前请在 Obsidian / VS Code 设置中改为项目外的绝对路径');
  // 2026-12-27 第 5 批 L-5：defaultDir 供三端设置页显示“默认 = …”（清空 / 恢复默认时写回此路径）
  return { dir, real, defaultDir: def, configured: cfg.vaultDir || '', configuredResolved: expanded, configPath: P.configPath, dataRoot: safeRoot, isDefault, exists: exists && isDirFlag, inRepo, safe, pathError: formatError, warnings, siteName: cfg.siteName, cacheTtlSeconds: cfg.cacheTtlSeconds };
}

module.exports = { DEFAULTS, VAULT_URL, SITE_URL, paths, defaultVaultDir, vaultDirFormatError, invalidVaultDir, expandPath, resolveVaultPath, normalizeConfig, readConfig, saveConfig, resolveVault, hasGitAncestor, writeJsonAtomic };
