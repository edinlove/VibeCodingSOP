/* B1/P2b：宿主共用的内置 Library 补齐。只补缺失的 LLM 指令与片段模板条目，不覆盖用户库。
 * 不自动选中；用户已改角色、删除的普通条目、顺序与正文文件均保留。
 * CommonJS，仅用 Node 内置 fs/path；零第三方依赖，不进入浏览器模块图。 */
const fs = require('fs');
const path = require('path');

// 内置可补齐用途：主指令 + 片段模板（P2b）。片段被用户删除时由 Deck 回退到内置默认并提示。
const DEFAULT_ROLES = ['llmInstruction', 'fragment'];
function isDefaultEntry(t) {
  return !!(t && DEFAULT_ROLES.indexOf(t.promptTemplateDeckRole) >= 0);
}
function atomic(file, text) {
  const tmp = file + '.' + process.pid + '-' + Date.now() + '.defaults.tmp';
  let fd;
  try {
    fd = fs.openSync(tmp, 'wx');
    fs.writeFileSync(fd, text);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmp, file);
  } catch (e) {
    if (fd !== null) { try { fs.closeSync(fd); } catch (_) {} }
    try { fs.unlinkSync(tmp); } catch (_) {}
    throw e;
  }
}
function backupName(backupDir) {
  const d = new Date();
  const stamp = d.toISOString().replace(/[-:Z.]/g, '').replace('T', '-');
  return path.join(backupDir, 'promptTemplateLibrary.' + stamp + '-' + process.pid + '-'
    + Math.random().toString(36).slice(2, 8) + '.default-merge.bak');
}

/** sourceFile: 插件自带库；destFile: WORK_DIR 用户库；backupDir: todo/.bak。
 * 返回 {ok, created, added:[id], backup, error}；失败不覆盖原库。
 * 只新增缺失的 llmInstruction/fragment；不补缺失的 general/rule，尊重用户删除。 */
function mergeDefaultDeckInstructions(sourceFile, destFile, backupDir) {
  const result = { ok: false, created: false, added: [], backup: '', error: '' };
  let original = null;
  try {
    if (!fs.existsSync(sourceFile)) throw new Error('插件缺少默认 Library：' + sourceFile);
    const source = JSON.parse(fs.readFileSync(sourceFile, 'utf8').replace(/^\uFEFF/, ''));
    if (!source || !Array.isArray(source.template)) throw new Error('默认 Library 缺少 template 数组');
    const defaults = source.template.filter(t => t && t.promptTemplateID && isDefaultEntry(t));
    if (!fs.existsSync(destFile)) {
      fs.mkdirSync(path.dirname(destFile), { recursive: true });
      atomic(destFile, JSON.stringify(source, null, 2) + '\n');
      result.ok = true;
      result.created = true;
      result.added = defaults.map(t => t.promptTemplateID);
      return result;
    }
    original = fs.readFileSync(destFile, 'utf8');
    const dest = JSON.parse(original.replace(/^\uFEFF/, ''));
    if (!dest || !Array.isArray(dest.template)) throw new Error('用户 Library 缺少 template 数组，已保留原文件');
    const ids = new Set(dest.template.map(t => t && t.promptTemplateID));
    const missing = defaults.filter(t => !ids.has(t.promptTemplateID));
    if (!missing.length) { result.ok = true; return result; }
    fs.mkdirSync(backupDir, { recursive: true });
    const backup = backupName(backupDir);
    fs.writeFileSync(backup, original, { flag: 'wx' });
    result.backup = backup;
    dest.template.push(...missing.map(t => JSON.parse(JSON.stringify(t))));
    atomic(destFile, JSON.stringify(dest, null, 2) + '\n');
    result.ok = true;
    result.added = missing.map(t => t.promptTemplateID);
    return result;
  } catch (e) {
    result.error = e.message;
    if (original !== null) {
      try {
        if (fs.existsSync(destFile) && fs.readFileSync(destFile, 'utf8') !== original) atomic(destFile, original);
        result.rollbackOk = true;
      } catch (_) { result.rollbackOk = false; }
    }
    return result;
  }
}

module.exports = { mergeDefaultDeckInstructions: mergeDefaultDeckInstructions };
