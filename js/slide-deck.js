// 2026-12-25 阶段 C（Slide）：交付物 deck 装配（index.html + style.css + assets/ + data/slides.json），CommonJS（Node 端）。
// 输出均为确定性结果：同一 slide JSON + 模板 + 配置 → 同一组文件（时间戳只在 zip 条目时间上，由调用方决定）。
(function () {
  'use strict';
  const fs = require('fs');
  const path = require('path');
  const R = require('./slide-renderer');
  const SlideZip = require('./slide-zip.js');
  const SlideFlow = require('./slide-flow.js');
  const SHARED_ASSETS = ['base.css', 'fonts.css', 'runtime.js', 'jszip.min.js', 'animations/animations.css'];
  // PKU 红是独立引擎：用 vendor/pku-ppt/pku-red/assets 自己的 base.css / runtime.js（从 slides.json 渲染）/ jszip.min.js，
  // 不能混用 html-ppt 的 shared runtime.js（2026-12-25 实机发现：被覆盖后只显示 LOADING 骨架，不渲染页面）。
  const PKU_ASSETS = ['base.css', 'jszip.min.js', 'runtime.js'];
  const VCSOP_ASSETS = ['vcsop-bridge.js', 'vcsop-slide.css', 'vcsop-slide.js'];
  function assetsDir(opts) { return path.resolve((opts && opts.assetsDir) || path.join(__dirname, '..', 'slide-assets')); }
  function escHtml(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function readBuf(p) { return fs.readFileSync(p); }
  function normalizeOptions(raw) {
    const o = raw && typeof raw === 'object' ? raw : {};
    const s = function (v, n) { return String(v == null ? '' : v).trim().slice(0, n || 120); };
    return {
      author: s(o.author, 60), org: s(o.org, 80), date: s(o.date, 40),
      showFooter: o.showFooter !== false, showNotes: o.showNotes !== false, showPageNo: o.showPageNo !== false,
      motto: s(o.motto, 60), title: s(o.title, 200), subtitle: s(o.subtitle, 200)
    };
  }
  // 给每一页 <section class="slide…"> 末尾注入 <aside class="notes">（html-ppt runtime 的 N / S 演示者模式读取 .notes）
  function injectNotes(html, slides) {
    const re = /<section\b[^>]*class="[^"]*\bslide\b[^"]*"[^>]*>/g;
    const positions = [];
    let m;
    while ((m = re.exec(html))) positions.push(m.index + m[0].length);
    if (!positions.length || positions.length !== slides.length) return { html: html, injected: false, sections: positions.length };
    let out = '', last = 0;
    positions.forEach(function (pos, i) {
      out += html.slice(last, pos);
      const notes = String((slides[i] && slides[i].notes) || '').trim();
      if (notes) out += '<aside class="notes" hidden>' + escHtml(notes).replace(/\n/g, '<br>') + '</aside>';
      last = pos;
    });
    out += html.slice(last);
    return { html: out, injected: true, sections: positions.length };
  }
  function bridgeTag(id, options, edits) {
    const payload = { id: id, options: options, edits: Array.isArray(edits) ? edits : [] };
    return '<script>window.__VCSOP_SLIDE=' + JSON.stringify(payload).replace(/</g, '\\u003c') + ';</script>\n<script src="assets/vcsop-bridge.js"></script>\n';
  }
  // buildDeck({id, templateId, slide, options, edits, vendorDir, assetsDir}) → {html, files:{relpath:Buffer|string}, meta}
  function buildDeck(input) {
    const id = String(input.id || 'slide');
    const templateId = String(input.templateId || '');
    const slide = input.slide;
    const options = normalizeOptions(input.options);
    const vendor = R.vendorDir(input);
    const tpl = R.findTemplate(templateId, { vendorDir: vendor });
    const flowDoc = tpl && tpl.engine === 'pku-red'
      ? (input.flowDocument || (typeof input.sourceText === 'string' ? SlideFlow.compile(input.sourceText, options) : null))
      : null;
    if (flowDoc) flowDoc.displayTitle = options.title || flowDoc.title;
    // presenter/school/date/motto 只被 PKU 红编译使用（作者→presenter，机构→school）；其它渲染器忽略这些键
    const rendered = R.renderDeck(templateId, slide, {
      vendorDir: vendor, title: options.title || slide.title, subtitle: options.subtitle || slide.subtitle,
      presenter: options.author, school: options.org, date: options.date, motto: options.motto
    });
    const files = {};
    if (tpl.engine === 'pku-red') {
      PKU_ASSETS.forEach(function (rel) { files['assets/' + rel] = readBuf(path.join(vendor, 'pku-red', 'assets', rel)); });
    } else {
      SHARED_ASSETS.forEach(function (rel) { const p = path.join(vendor, 'shared', 'assets', rel); if (fs.existsSync(p)) files['assets/' + rel] = readBuf(p); });
    }
    VCSOP_ASSETS.forEach(function (rel) { files['assets/' + rel] = readBuf(path.join(assetsDir(input), rel)); });
    let html = rendered.html;
    let noteInfo = { injected: false, sections: 0 };
    if (tpl.engine === 'pku-red') {
      ['deck-stage.js'].forEach(function (rel) { files[rel] = readBuf(path.join(vendor, 'pku-red', rel)); });
      files['assets/theme-pku-red.css'] = readBuf(path.join(vendor, 'pku-red', 'assets', 'theme-pku-red.css'));
      const notesJson = JSON.stringify((slide.slides || []).map(function (s) { return String(s.notes || ''); })).replace(/</g, '\\u003c');
      html = html.replace('</body>', '<script type="application/json" id="speaker-notes">' + notesJson + '</script>\n</body>');
      if (flowDoc) {
        ['flow.js', 'flow.css'].forEach(rel => { files['assets/' + rel] = readBuf(path.join(vendor, 'pku-red', 'assets', rel)); });
        files['data/flow.json'] = JSON.stringify(flowDoc, null, 2) + '\n';
        const inline = JSON.stringify(flowDoc).replace(/</g, '\\u003c');
        const legacyInline = JSON.stringify(rendered.data && rendered.data['data/slides.json'] || {}).replace(/</g, '\\u003c');
        html = html.replace('</head>', '<link rel="stylesheet" href="assets/flow.css">\n<script>window.__PKU_DECK_INLINE=' + legacyInline + ';window.__PKU_FLOW_INLINE=' + inline + ';</script>\n</head>');
        html = html.replace('<script src="assets/runtime.js"></script>', '<script src="assets/runtime.js"></script>\n<script src="assets/flow.js"></script>');
      }
    } else {
      files['style.css'] = readBuf(path.join(vendor, 'templates', templateId, 'style.css'));
      noteInfo = injectNotes(html, slide.slides || []);
      html = noteInfo.html;
    }
    Object.keys(rendered.files || {}).forEach(function (rel) {
      const v = rendered.files[rel];
      files[rel] = Buffer.isBuffer(v) ? v : (typeof v === 'string' ? v : JSON.stringify(v, null, 2) + '\n');
    });
    // 注入 VCSOP 脚本：bridge 在 runtime.js 之前；vcsop-slide.js 在 runtime.js 之后
    const runtimeTag = '<script src="assets/runtime.js"></script>';
    if (html.indexOf(runtimeTag) >= 0) html = html.replace(runtimeTag, bridgeTag(id, options, input.edits) + runtimeTag);
    else html = html.replace('</head>', bridgeTag(id, options, input.edits) + '</head>');
    if (html.indexOf('</body>') >= 0) html = html.replace('</body>', '<script src="assets/vcsop-slide.js"></script>\n</body>');
    else html += '<script src="assets/vcsop-slide.js"></script>\n';
    if (html.indexOf('vcsop-slide.css') < 0) {
      if (html.indexOf('</head>') >= 0) html = html.replace('</head>', '<link rel="stylesheet" href="assets/vcsop-slide.css">\n</head>');
      else html = '<link rel="stylesheet" href="assets/vcsop-slide.css">\n' + html;
    }
    files['index.html'] = html;
    return { html: html, files: files, meta: { templateId: templateId, templateName: tpl.name, engine: tpl.engine, notesInjected: noteInfo.injected, pagination: flowDoc ? 'flow' : 'fixed', flowStats: flowDoc ? SlideFlow.stats(flowDoc) : null } };
  }
  // 文件表 → zip（buildZip：store-only、UTF-8 文件名）；只收 deck 内文件
  function zipFiles(files, mtime) {
    const entries = Object.keys(files).sort().map(function (rel) { return { path: rel.replace(/\\/g, '/'), data: Buffer.isBuffer(files[rel]) ? files[rel] : Buffer.from(String(files[rel]), 'utf8'), mtime: mtime || new Date() }; });
    return SlideZip.buildZip(entries);
  }
  module.exports = { buildDeck: buildDeck, zipFiles: zipFiles, normalizeOptions: normalizeOptions, injectNotes: injectNotes, SHARED_ASSETS: SHARED_ASSETS, PKU_ASSETS: PKU_ASSETS, VCSOP_ASSETS: VCSOP_ASSETS };
})();
