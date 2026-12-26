// 2026-12-27 页面加载速度“后续小优化②”：JS 字符串里的图标路径（如 img.src = 'assets/icon-folder.png'、
// innerHTML 里的 <img src="assets/icon-deck.png">）Vite 不会识别，dist 里保持原名、无 hash → 服务端只能 no-cache，每次 F5 都回源。
// 做法：构建时把 src/**/*.js 中形如 assets/<名>.<图片扩展名>（可带 ./ 前缀、带引号）的字面量改成同名变量引用，
// 并在模块顶部加 `import <变量> from '<相对路径>?url'`，由 Vite 统一生成带 hash 的产物路径
// （与 HTML / new URL 引用自动去重、同一文件同一 hash；小于 assetsInlineLimit 的图标仍内联为 data:image，不发请求）。
//   代码里的 '…' / "…"       → 变量
//   模板字符串 `…` 里的 "…"   → ${变量}
//   普通字符串 '…' 里的 "…"   → 断成 '…"' + 变量 + '"…'（HTML 片段拼接）
//   注释里的路径不改。源码模式（hosts 下 node server.js）不经过 Vite，字符串保持原样，行为不变。
import { existsSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';

const IMG_EXT = 'png|jpe?g|gif|svg|webp|ico';
// 结束引号可带一个反斜杠（双引号串里写 "<img src=\"assets/x.png\">" 的情况），替换时保留
const REF_RE = new RegExp("(['\"`])(\\./)?assets/([A-Za-z0-9][A-Za-z0-9._-]*\\.(?:" + IMG_EXT + '))(\\\\?\\1)', 'g');
const SRC_RE = /\/src\/.+\.js$/;

// 极简 JS 词法扫描：只区分“代码 / 单引号串 / 双引号串 / 模板串文本 / 注释”，用于判断每个匹配所处的上下文。
// 返回值 kind[i]：0 代码，1 单引号串内，2 双引号串内，3 模板串文本内，4 注释内。
function scanContexts(code) {
  const n = code.length;
  const kind = new Uint8Array(n);
  const st = [{ t: 'code', brace: 0 }];
  let prevSig = '';
  let i = 0;
  while (i < n) {
    const top = st[st.length - 1];
    const c = code[i], c2 = code[i + 1];
    if (top.t === 'code') {
      if (c === '/' && c2 === '/') { st.push({ t: 'lc' }); i += 2; continue; }
      if (c === '/' && c2 === '*') { st.push({ t: 'bc' }); i += 2; continue; }
      if (c === '/' && /[(,=:[!&|?{};+\-*%<>~^]/.test(prevSig || '(')) { st.push({ t: 're' }); i++; continue; }
      if (c === "'") { st.push({ t: 'sq' }); i++; continue; }
      if (c === '"') { st.push({ t: 'dq' }); i++; continue; }
      if (c === '`') { st.push({ t: 'tpl' }); i++; continue; }
      if (c === '{' && st.length > 1) top.brace++;
      else if (c === '}' && st.length > 1) { if (top.brace === 0) st.pop(); else top.brace--; }
      if (!/\s/.test(c)) prevSig = c;
      i++; continue;
    }
    if (top.t === 'lc') { if (c === '\n') { st.pop(); prevSig = ''; } else kind[i] = 4; i++; continue; }
    if (top.t === 'bc') { if (c === '*' && c2 === '/') { st.pop(); i += 2; } else { kind[i] = 4; i++; } continue; }
    if (top.t === 're') { kind[i] = 4; if (c === '\\') { kind[i + 1] = 4; i += 2; continue; } if (c === '/' || c === '\n') st.pop(); i++; continue; }
    // 字符串里的转义：反斜杠不算引用；被转义的字符按字符串内容算（"<img src=\"assets/x.png\">" 里的 \" 算字符串内）
    if (c === '\\') { kind[i] = 4; if (i + 1 < n) kind[i + 1] = top.t === 'tpl' ? 3 : (top.t === 'sq' ? 1 : 2); i += 2; continue; }
    if ((top.t === 'sq' && c === "'") || (top.t === 'dq' && c === '"')) { st.pop(); i++; continue; }
    if (top.t === 'tpl' && c === '`') { st.pop(); i++; continue; }
    if (top.t === 'tpl' && c === '$' && c2 === '{') { st.push({ t: 'code', brace: 0 }); i += 2; continue; }
    kind[i] = top.t === 'tpl' ? 3 : (top.t === 'sq' ? 1 : 2);
    i++;
  }
  return kind;
}

export function vcsopAssetRefs(root) {
  const base = root || process.cwd();
  return {
    name: 'vcsop-asset-refs',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      const q = String(id).indexOf('?');
      const query = q === -1 ? '' : String(id).slice(q + 1);
      if (/(^|&)(url|raw)(&|$)/.test(query)) return null; // ?url / ?raw 取的是文件原文/地址，不是模块代码
      const file = (q === -1 ? String(id) : String(id).slice(0, q)).replace(/\\/g, '/');
      if (!SRC_RE.test(file) || !code.includes('assets/')) return null;
      let kind = null;
      const names = [];
      const index = new Map();
      let count = 0;
      const out = code.replace(REF_RE, (m, q, dot, name, close, offset) => { // 参数顺序：match, p1 q, p2 dot, p3 name, p4 结束引号, offset
        const abs = resolve(base, 'assets', name);
        if (!existsSync(abs)) return m; // 不存在的文件不动，保持原有 404 行为
        if (!kind) kind = scanContexts(code);
        const k = kind[offset];
        if (k === 4 || k === undefined) return m; // 注释（或扫描异常）不改
        if (!index.has(name)) { index.set(name, index.size); names.push(name); }
        const v = '__VCSOP_ASSET_' + index.get(name) + '__';
        count++;
        if (k === 3) return q + '${' + v + '}' + q;     // 模板串文本内：保留引号，${变量}
        if (k === 1 || k === 2) {                       // 普通字符串内的 HTML 片段：保留引号（含转义），拆成拼接
          const d = k === 1 ? "'" : '"';
          // 原写法 "<img src=\"assets/x.png\">"：匹配从被转义的引号开始，前面的反斜杠留在原地。
          //   前半段：引号（与前一个 \ 组成 \"，作为字符串内容）+ 引号（结束字符串）
          //   后半段：引号（开始新字符串）+ \"（内容里的引号，后面的 > 原样跟随）+ 引号（结束字符串）
          if (close.length > 1) return q + q + ' + ' + v + ' + ' + q + '\\' + q;
          return q + d + ' + ' + v + ' + ' + d + q;
        }
        return v;                                       // 代码里的字符串字面量（去掉引号）
      });
      if (!count) return null;
      const imports = names.map((name, i) => {
        let rel = relative(dirname(file), resolve(base, 'assets', name)).replace(/\\/g, '/');
        if (!rel.startsWith('.')) rel = './' + rel;
        return 'import __VCSOP_ASSET_' + i + '__ from ' + JSON.stringify(rel + '?url') + ';';
      });
      return { code: imports.join('\n') + '\n' + out };
    }
  };
}
