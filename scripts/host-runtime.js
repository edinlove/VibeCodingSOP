// 2026-12-29：服务端/扩展入口的静态本地依赖必须随两个插件包发布。
// 插件包把 hosts/<file> 平铺到包根，不能只白名单 server.js / extension.js。
const fs = require('fs');
const path = require('path');

const ENTRY_FILES = ['server.js', 'extension.js'];
const LOCAL_REQUIRE = /\brequire\s*\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;

function collectHostRuntime(root) {
  root = path.resolve(root || path.resolve(__dirname, '..'));
  const hostRoot = path.join(root, 'hosts');
  const seen = new Set(), queue = ENTRY_FILES.map(name => 'hosts/' + name);
  const sourcePaths = [], packagePaths = [], errors = [];
  while (queue.length) {
    const rel = queue.pop();
    if (seen.has(rel)) continue;
    seen.add(rel);
    const abs = path.resolve(root, rel);
    if (!abs.startsWith(path.resolve(hostRoot) + path.sep)) {
      errors.push('服务端依赖越界：' + rel); continue;
    }
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      errors.push('服务端本地模块缺失：' + rel); continue;
    }
    sourcePaths.push(rel);
    packagePaths.push(rel.split('/').slice(1).join('/'));
    if (!/\.(?:c|m)?js$/i.test(abs)) continue; // 非 JS 本地依赖仍复制；仅静态扫描 JS
    const src = fs.readFileSync(abs, 'utf8');
    for (const m of src.matchAll(LOCAL_REQUIRE)) {
      const next = path.resolve(path.dirname(abs), m[1]);
      const js = fs.existsSync(next) ? next : next + '.js';
      const localRel = path.relative(root, js).split(path.sep).join('/');
      if (!localRel.startsWith('hosts/')) { errors.push('服务端依赖越界：' + rel + ' -> ' + m[1]); continue; }
      if (seen.has(localRel)) continue;
      if (!fs.existsSync(js)) { errors.push('服务端本地模块缺失：' + localRel + '（引用自 ' + rel + '）'); continue; }
      queue.push(localRel);
    }
  }
  return { entries: sourcePaths.map(rel => rel.split('/').pop()), sourcePaths: sourcePaths.sort(), packagePaths: packagePaths.sort(), errors: Array.from(new Set(errors)) };
}

function packageRequired(required, hostRuntime) {
  return Array.from(new Set((required || []).filter(rel => !/^hosts\//.test(rel)).concat(hostRuntime.packagePaths))).sort();
}

module.exports = { collectHostRuntime, packageRequired, ENTRY_FILES };
