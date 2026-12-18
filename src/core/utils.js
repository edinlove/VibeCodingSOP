// 通用工具（D1：由原 js/utils.js 改为 ES module，行为不变）
export function now() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' +
    String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// 与 index.html 原内联 escapeHtml 一致：只转义 & < >（js/utils.js 版本还转义引号，这里不沿用）
export function escapeHtml(text) {
  if (!text) return '';
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function debounce(fn, ms) {
  let timer = null;
  return function () {
    const args = arguments, self = this;
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { timer = null; fn.apply(self, args); }, ms);
  };
}

// Markdown 渲染（marked 为经典脚本全局变量 assets/marked.min.js v15）
// ++下划线++ -> <u>；HTML（<u>、<span style="color">、<!-- 注释 -->）原样保留（marked 默认不转义）
export function ensureMarkedExtensions() {
  if (typeof marked === 'undefined' || typeof marked.use !== 'function') return;
  if (typeof window !== 'undefined' && window.__vcsopMdExtReady) return;
  if (typeof window !== 'undefined') window.__vcsopMdExtReady = true;
  marked.use({
    gfm: true,
    breaks: true, // GFM 软换行：段落内单个回车即换行（只影响预览，不改文件内容）
    extensions: [{
      name: 'underline',
      level: 'inline',
      start(src) { return src.indexOf('++'); },
      tokenizer(src) {
        const m = /^\+\+([^+\n]+?)\+\+/.exec(src);
        if (m) return { type: 'underline', raw: m[0], tokens: this.lexer.inlineTokens(m[1]) };
        return undefined;
      },
      renderer(token) { return '<u>' + this.parser.parseInline(token.tokens) + '</u>'; }
    }]
  });
}
export function renderMarkdown(text) {
  if (typeof marked === 'undefined') return String(text == null ? '' : text);
  ensureMarkedExtensions();
  return marked.parse(String(text == null ? '' : text));
}
// 站内锚点（href="#..."）保持原行为；其余链接一律新标签页打开
export function hardenLinks(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return root;
  root.querySelectorAll('a[href]').forEach(function(a) {
    const href = a.getAttribute('href') || '';
    if (href.charAt(0) === '#') return;
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });
  return root;
}
