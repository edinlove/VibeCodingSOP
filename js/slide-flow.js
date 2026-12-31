// 2026-12-30 PKU 红：由 Markdown 语义块驱动，不改变其他 Slide 模板。
// Marked 仅用于词法解析；输出经白名单转义，不执行 c 中的 HTML/脚本。
(function () {
  'use strict';
  const SlideC = require('./slide-c.js');
  const SCHEMA = 'vcsop-flow-document/1';
  const ALLOWED = new Set(['text', 'strong', 'em', 'codespan', 'link', 'br', 'del', 'escape', 'image']);
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]);
  const trim = s => String(s == null ? '' : s).trim();
  const inlineCache = new Map();
  function safeUrl(url) {
    const t = trim(url);
    return /^(?:https?:|mailto:)/i.test(t) ? esc(t) : '';
  }
  function inlineTokens(tokens, images) {
    return (tokens || []).map(t => {
      if (!ALLOWED.has(t.type)) return esc(t.text != null ? t.text : t.raw || '');
      switch (t.type) {
        case 'text': case 'escape': return esc(t.text);
        case 'strong': case 'em': case 'del':
          return '<' + (t.type === 'del' ? 's' : t.type) + '>' + inlineTokens(t.tokens) + '</' + (t.type === 'del' ? 's' : t.type) + '>';
        case 'codespan': return '<code>' + esc(t.text) + '</code>';
        case 'br': return '<br>';
        case 'image': {
          const alt = esc(t.text || ''), href = safeUrl(t.href);
          if (images) images.push({ alt: t.text || '', src: trim(t.href || ''), title: t.title || '' });
          return '<span class="flow-image-ref">[图片：' + alt + (href ? '｜<a href="' + href + '">' + href + '</a>' : '') + ']</span>';
        }
        case 'link': {
          const href = safeUrl(t.href);
          const inner = inlineTokens(t.tokens);
          if (!href) return inner;
          return '<a href="' + href + '" target="_blank" rel="noopener noreferrer"' + (t.title ? ' title="' + esc(t.title) + '"' : '') + '>' + inner + '</a>';
        }
        default: return esc(t.tokens && t.tokens.length ? plainInline(t.tokens) : (t.text != null ? t.text : t.raw || ''));
      }
    }).join('');
  }
  function plainInline(tokens) {
    return (tokens || []).map(t => {
      if (t.type === 'br') return '\n';
      if (t.type === 'image') return '[图片：' + (t.text || '') + ']';
      if (t.tokens && t.tokens.length) return plainInline(t.tokens);
      return t.text != null ? t.text : (t.raw || '');
    }).join('');
  }
  function inline(tokens, stripTime) {
    const key = JSON.stringify(tokens);
    let v = inlineCache.get(key);
    if (!v) {
      const images = [];
      v = { html: inlineTokens(tokens, images), text: trim(plainInline(tokens)), images };
      inlineCache.set(key, v);
      if (inlineCache.size > 5000) inlineCache.delete(inlineCache.keys().next().value);
    }
    // 时间戳删除仅作用于显示文字，代码块保持字节原样；目录标题不再重复时间戳。
    if (!stripTime) return v;
    const stripText = text => {
      if (!/\S/.test(text)) return text;
      const lead = text.match(/^\s*/)[0], tail = text.match(/\s*$/)[0];
      return lead + SlideC.stripTimestamps(text) + tail;
    };
    return {
      html: v.html.replace(/<[^>]*>|[^<]+/g, token => token.charAt(0) === '<' ? token : stripText(token)),
      text: stripText(v.text), images: v.images
    };
  }
  function simple(type, value) { return Object.assign({ type, id: 'b' + (++counter) }, value); }
  let counter = 0;
  function flatten(tokens, doc, opts) {
    (tokens || []).forEach(t => {
      if (t.type === 'space') return;
      if (t.type === 'heading') {
        const v = inline(t.tokens, true);
        const depth = Math.max(1, Math.min(6, t.depth));
        if (depth === 1) {
          if (!opts.title) opts.title = v.text;
          opts.frontMode = true;
        } else if (depth === 2) {
          opts.frontMode = false;
          const c = { id: 'c' + (doc.chapters.length + 1), title: v.text, html: v.html, blocks: [] };
          doc.chapters.push(c); opts.chapter = c; opts.page = null;
        } else if (depth === 3) {
          const chapter = opts.chapter || ensureIntro(doc);
          const p = { id: 'p' + (chapter.blocks.filter(b => b.type === 'page').length + 1), title: v.text, html: v.html, blocks: [] };
          chapter.blocks.push(p); opts.page = p;
        } else opts.target().push(simple('heading', { depth, html: v.html, text: v.text }));
      } else if (t.type === 'paragraph' || t.type === 'text') {
        const v = inline(t.tokens || [{ type: 'text', text: t.text, tokens: [] }], true);
        if (v.text) opts.target().push(simple('paragraph', { html: v.html, text: v.text, images: v.images }));
      } else if (t.type === 'list') {
        const pushItems = (items, depth) => (items || []).forEach(it => {
          const first = (it.tokens || []).filter(x => x.type !== 'list');
          const v = inline(first.flatMap(x => x.type === 'text' ? x.tokens || [] : [x]), true);
          if (v.text) opts.target().push(simple('list', { depth, ordered: !!t.ordered, number: t.ordered ? (Number(t.start) || 1) + items.indexOf(it) : 0, html: v.html, text: v.text, task: !!it.task, checked: !!it.checked }));
          (it.tokens || []).filter(x => x.type === 'list').forEach(x => pushItems(x.items, depth + 1));
        });
        pushItems(t.items, opts.listDepth || 0);
      } else if (t.type === 'blockquote') {
        const n = opts.target().length;
        flatten(t.tokens || [], doc, Object.assign({}, opts, { quote: true }));
        opts.target().slice(n).forEach(b => { b.quote = true; });
      } else if (t.type === 'code') {
        opts.target().push(simple('code', { lang: trim(t.lang), text: String(t.text || ''), html: esc(t.text || '') }));
      } else if (t.type === 'table') {
        const headers = (t.header || []).map(h => inline(h.tokens, true));
        opts.target().push(simple('table-head', { headers, text: headers.map(h => h.text).join(' | '), html: esc(headers.map(h => h.text).join(' | ')) }));
        (t.rows || []).forEach((row, r) => {
          headers.forEach((h, j) => {
            const v = inline(row[j] && row[j].tokens || [], true);
            const label = h.text || '列 ' + (j + 1);
            const html = '<div class="flow-record"><span class="flow-record-key">' + esc(label) + '</span><span class="flow-record-value">' + v.html + '</span></div>';
            opts.target().push(simple('record', { html, text: label + '：' + v.text, label, row: r + 1, column: j + 1 }));
          });
        });
      } else if (t.type === 'hr') {
        opts.target().push(simple('hr', { text: '', html: '<hr>' }));
      } else if (t.type === 'html') {
        // 原始 HTML 不执行；按浏览器可见文字保留，避免丢内容。
        const text = trim(SlideC.stripTimestamps(String(t.text || t.raw || '')
          .replace(/<script\b[\s\S]*?<\/script>/gi, '')
          .replace(/<style\b[\s\S]*?<\/style>/gi, '')
          .replace(/<br\s*\/?>|<\/(?:p|div|li|h[1-6]|tr)>/gi, '\n')
          .replace(/<[^>]+>/g, '')
          .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
          .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
          .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"')));
        if (text) opts.target().push(simple('paragraph', { text, html: esc(text), images: [] }));
      } else {
        doc.warnings.push('未知 Markdown 块按原文保留：' + t.type);
        const text = trim(t.raw || t.text || '');
        if (text) opts.target().push(simple('paragraph', { text, html: esc(text), images: [] }));
      }
    });
  }
  function ensureIntro(doc) {
    if (!doc.intro) doc.intro = { id: 'intro', title: '正文', html: '正文', blocks: [] };
    return doc.intro;
  }
  function compile(markdown, options) {
    // 服务端只 require 构建链时，不要求隔离测试副本里同时存在前端 assets/。
    const Marked = require('../assets/marked.min.js');
    counter = 0;
    const source = String(markdown == null ? '' : markdown).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const doc = { schema: SCHEMA, title: '', chapters: [], intro: null, front: [], warnings: [], source: { characters: source.length, sha256: require('crypto').createHash('sha256').update(Buffer.from(source, 'utf8')).digest('hex') }, typography: { family: 'Microsoft YaHei, PingFang SC, sans-serif', bodyPx: 88 / 3, lineHeight: 1.6, codePx: 22, titlePx: 36, scale: 'fixed-1280x720' } };
    const tokens = Marked.Lexer.lex(source);
    const opts = { title: '', front: doc.front, frontMode: false, chapter: null, page: null, listDepth: 0, quote: false };
    opts.target = () => opts.frontMode ? doc.front : opts.page ? opts.page.blocks : opts.chapter ? opts.chapter.blocks : ensureIntro(doc).blocks;
    flatten(tokens, doc, opts);
    doc.title = trim(opts.title || options && options.title || '未命名演示');
    if (!opts.title) doc.warnings.push('未找到一级标题，使用演示标题。');
    doc.chapters.forEach(c => { c.blocks.forEach(b => { if (b.blocks) b.blocks.forEach(n => { n.chapter = c.id; }); else b.chapter = c.id; }); });
    if (!doc.chapters.length && !doc.intro) doc.front.push(simple('paragraph', { text: '正文为空', html: '正文为空', images: [] }));
    if (doc.intro) doc.intro.blocks.forEach(n => n.chapter = doc.intro.id);
    return doc;
  }
  function blocksOf(doc) {
    const all = doc.front.slice();
    const add = list => list.forEach(b => { if (b.blocks) add(b.blocks); else all.push(b); });
    if (doc.intro) add(doc.intro.blocks);
    doc.chapters.forEach(c => add(c.blocks));
    return all;
  }
  function stats(doc) {
    const blocks = blocksOf(doc);
    const textOf = list => list.reduce((n, b) => n + String(b.text || '').length, 0);
    const contentCharacters = String(doc.title || '').length + doc.chapters.reduce((n, c) => n + c.title.length, 0) + (doc.intro ? doc.intro.title.length : 0) + textOf(blocks);
    return { blocks: blocks.length, contentCharacters, images: blocks.reduce((n, b) => n + (b.images || []).length, 0), chapters: doc.chapters.length, sourceCharacters: doc.source.characters, warnings: doc.warnings.slice() };
  }
  module.exports = { SCHEMA, compile, stats, blocksOf };
})();
