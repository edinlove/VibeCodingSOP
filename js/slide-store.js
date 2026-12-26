// 2026-12-25 阶段 C（Slide）：交付物存储（<数据目录>/vcsop/slides/<id>/），Node 端（CommonJS，仅本地文件，不调用大模型）。
// 目录：<id>/manifest.json、data/slide.json、data/edits.json、deck/{index.html,style.css,assets/…}、deck.zip；删除移到 backups/slides/。
(function () {
  'use strict';
  const fs = require('fs');
  const path = require('path');
  const crypto = require('crypto');
  const SlideC = require('./slide-c.js');
  const SlideJson = require('./slide-json.js');
  const SlideDeck = require('./slide-deck.js');
  const SlideRenderer = require('./slide-renderer.js');
  const ID_RE = /^[0-9]{8}-[0-9]{6}-[a-z0-9][a-z0-9-]{0,60}$/;
  const MANIFEST_SCHEMA = 'vcsop-slide/1';
  const EDITS_SCHEMA = 'vcsop-slide-edits/1';
  const SCRIPT_MAX = 5 * 1024 * 1024;
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function stamp(d) { d = d || new Date(); return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()); }
  function err(msg, status) { const e = new Error(msg); e.status = status || 400; return e; }
  function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
  function inside(base, p) { const r = path.relative(path.resolve(base), path.resolve(p)); return r && !r.startsWith('..') && !path.isAbsolute(r); }
  function slideRoot(workDir) { return path.join(workDir, 'slides'); }
  function deliverableDir(workDir, id) { return path.join(slideRoot(workDir), id); }
  function validId(id) { return typeof id === 'string' && ID_RE.test(id); }
  function writeAtomic(p, data) {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const tmp = p + '.tmp-' + process.pid + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, p);
  }
  function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (_) { return null; } }
  // 读取 c：dir（绝对目录）+ rel（树内相对路径），必须在 dir 内、是 .md/.markdown/.txt 文件、≤5 MB
  function readScript(dir, rel) {
    const base = path.resolve(String(dir || ''));
    const abs = rel ? path.resolve(base, ...String(rel).split('/')) : '';
    if (!abs || !inside(base, abs) || abs === base) throw err('文件路径不在工作目录内', 403);
    let st; try { st = fs.statSync(abs); } catch (_) { throw err('文件不存在：' + rel, 404); }
    if (!st.isFile()) throw err('不是文件：' + rel, 400);
    if (st.size > SCRIPT_MAX) throw err('文件超过 5 MB：' + rel, 413);
    if (!/\.(md|markdown|txt|mdown|mkd)$/i.test(abs)) throw err('Slide 输入只支持 Markdown（c.md / c.txt）：' + rel, 400);
    const buf = fs.readFileSync(abs);
    let text = buf.toString('utf8').replace(/^\uFEFF/, '');
    if (text.normalize) text = text.normalize('NFC');
    text = text.replace(/\r\n?/g, '\n');
    return { name: path.basename(abs), rel: String(rel), dir: base.replace(/\\/g, '/'), abs: abs.replace(/\\/g, '/'), size: buf.length, chars: text.length, sha256: sha256(buf), mtime: st.mtime.toISOString(), text: text };
  }
  function publicSource(src) { return src ? { name: src.name, rel: src.rel, dir: src.dir, abs: src.abs, size: src.size, chars: src.chars, sha256: src.sha256, mtime: src.mtime } : null; }
  // 解析 c → { ok, diagnostics, slide, meta, stats, source }
  function parseScript(dir, rel, opts) {
    const src = readScript(dir, rel);
    const r = SlideC.parseSlideScript(src.text, opts || {});
    r.source = publicSource(src);
    return r;
  }
  // 解析 c 文本（页面编辑后的内容也可，便于“重新编译”）
  function parseText(text, source) {
    const r = SlideC.parseSlideScript(text, {});
    if (source) r.source = source;
    return r;
  }
  function templates(opts) { return SlideRenderer.listTemplates(opts); }
  // 编译并保存交付物；返回 manifest
  function compile(input) {
    const workDir = input.workDir;
    const templateId = String(input.templateId || '');
    const tpl = SlideRenderer.findTemplate(templateId, input);
    if (!tpl) throw err('未知模板：' + templateId);
    let slide = input.slide || null, source = input.source || null, parse = null;
    if (!slide) {
      parse = parseScript(input.dir, input.rel, {});
      if (!parse.ok) { const e = err('c 解析失败：' + parse.diagnostics.filter(d => d.level === 'blocking').map(d => d.message).join('；')); e.diagnostics = parse.diagnostics; e.status = 422; throw e; }
      slide = parse.slide;
      source = parse.source;
    } else {
      const v = SlideJson.validateSlideJson(slide);
      if (!v.ok) { const e = err('幻灯片 JSON 无效：' + v.errors.join('；')); e.diagnostics = v.errors; e.status = 422; throw e; }
      slide = v.value;
    }
    const now = input.now instanceof Date ? input.now : new Date();
    const st = stamp(now);
    fs.mkdirSync(slideRoot(workDir), { recursive: true });
    let id = st + '-' + templateId, n = 2;
    while (fs.existsSync(deliverableDir(workDir, id))) { id = st + '-' + templateId + '-' + n; n += 1; }
    const dir = deliverableDir(workDir, id);
    const options = SlideDeck.normalizeOptions(input.options);
    const edits = input.edits || [];
    const deck = SlideDeck.buildDeck({ id: id, templateId: templateId, slide: slide, options: options, edits: edits, vendorDir: input.vendorDir, assetsDir: input.assetsDir });
    Object.keys(deck.files).forEach(rel => writeAtomic(path.join(dir, 'deck', rel), deck.files[rel]));
    const zip = SlideDeck.zipFiles(deck.files, now);
    writeAtomic(path.join(dir, 'deck.zip'), zip);
    writeAtomic(path.join(dir, 'data', 'slide.json'), JSON.stringify(slide, null, 2) + '\n');
    writeAtomic(path.join(dir, 'data', 'edits.json'), JSON.stringify({ schema: EDITS_SCHEMA, ops: edits.slice(0, 2000), count: edits.length, updatedAt: now.toISOString() }, null, 2) + '\n');
    const stats = SlideJson.stats(slide);
    const diag = parse ? { blocking: parse.diagnostics.filter(d => d.level === 'blocking').length, hint: parse.diagnostics.filter(d => d.level !== 'blocking').length } : { blocking: 0, hint: 0 };
    const files = Object.keys(deck.files).sort().map(rel => ({ path: 'deck/' + rel.replace(/\\/g, '/'), bytes: Buffer.isBuffer(deck.files[rel]) ? deck.files[rel].length : Buffer.byteLength(String(deck.files[rel]), 'utf8') }));
    const manifest = {
      // 2026-12-27 第 7 轮 Bug 5：题目/标题（options.title）优先，留空才用 c 中 # 后的标题；与 slide-deck.js 渲染一致
      schema: MANIFEST_SCHEMA, id: id, title: String(options.title || slide.title || ''), subtitle: String(options.subtitle || slide.subtitle || ''),
      template: { id: tpl.id, name: tpl.name, engine: deck.meta.engine, renderer: tpl.renderer },
      pages: stats.pages, contentPages: stats.contents, layouts: stats.layouts,
      source: source, options: options, diagnostics: diag,
      createdAt: now.toISOString(), updatedAt: now.toISOString(), editCount: edits.length, editsCount: 0,
      files: files, zipBytes: zip.length, slideJsonSha256: sha256(JSON.stringify(slide)),
      notesInjected: !!deck.meta.notesInjected
    };
    writeAtomic(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    cache.delete(dir);
    return manifest;
  }
  const cache = new Map(); // dir → {mtimeMs, manifest}
  function readManifest(dir) {
    const p = path.join(dir, 'manifest.json');
    let st; try { st = fs.statSync(p); } catch (_) { return null; }
    const hit = cache.get(dir);
    if (hit && hit.mtimeMs === st.mtimeMs) return hit.manifest;
    const m = readJson(p);
    if (!m || m.schema !== MANIFEST_SCHEMA) return null;
    cache.set(dir, { mtimeMs: st.mtimeMs, manifest: m });
    return m;
  }
  function writeManifest(dir, m) { writeAtomic(path.join(dir, 'manifest.json'), JSON.stringify(m, null, 2) + '\n'); cache.delete(dir); }
  function list(workDir) {
    const root = slideRoot(workDir);
    let names = [];
    try { names = fs.readdirSync(root); } catch (_) { return []; }
    const out = [];
    for (const name of names) {
      if (!validId(name)) continue;
      const m = readManifest(path.join(root, name));
      if (m) out.push(m);
    }
    out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || b.id.localeCompare(a.id));
    return out;
  }
  function get(workDir, id) {
    if (!validId(id)) throw err('交付物 id 无效', 400);
    const m = readManifest(deliverableDir(workDir, id));
    if (!m) throw err('交付物不存在：' + id, 404);
    return m;
  }
  // 字段修改（runtime.js 的查找替换 op：{find, replace, slideIndex?, ts}）
  function normalizeOps(ops) {
    if (!Array.isArray(ops)) throw err('ops 必须是数组');
    if (ops.length > 2000) throw err('修改条数超过 2000', 413);
    return ops.map(op => {
      const o = op && typeof op === 'object' ? op : {};
      if (typeof o.find !== 'string' || typeof o.replace !== 'string') throw err('修改条目格式错误：需要 find / replace 字符串');
      if (o.find.length > 20000 || o.replace.length > 20000) throw err('单条修改过长（>20000 字符）', 413);
      const out = { find: o.find, replace: o.replace, ts: Number.isFinite(o.ts) ? o.ts : Date.now() };
      if (Number.isInteger(o.slideIndex) && o.slideIndex >= 0) out.slideIndex = o.slideIndex;
      return out;
    });
  }
  function saveEdits(input) {
    const m = get(input.workDir, input.id);
    const dir = deliverableDir(input.workDir, input.id);
    const action = input.action === 'clear' ? 'clear' : 'set';
    const ops = action === 'clear' ? [] : normalizeOps(input.ops);
    const prev = readJson(path.join(dir, 'data', 'edits.json'));
    if (prev && Array.isArray(prev.ops) && prev.ops.length && input.backupRoot) {
      const bd = path.join(input.backupRoot, 'slides');
      fs.mkdirSync(bd, { recursive: true });
      writeAtomic(path.join(bd, input.id + '.edits.' + stamp(new Date()) + '.bak.json'), JSON.stringify(prev, null, 2) + '\n');
    }
    const now = new Date();
    const doc = { schema: EDITS_SCHEMA, deckPathname: String(input.pathname || '').slice(0, 300), ops: ops, count: ops.length, updatedAt: now.toISOString() };
    writeAtomic(path.join(dir, 'data', 'edits.json'), JSON.stringify(doc, null, 2) + '\n');
    m.updatedAt = now.toISOString();
    m.editCount = ops.length;
    m.editsCount = (Number(m.editsCount) || 0) + (action === 'set' ? 1 : 1);
    writeManifest(dir, m);
    return { count: ops.length, updatedAt: m.updatedAt };
  }
  function readEdits(workDir, id) {
    const doc = readJson(path.join(deliverableDir(workDir, id), 'data', 'edits.json'));
    return doc && Array.isArray(doc.ops) ? doc.ops : [];
  }
  // 删除：整个交付物目录移到 backups/slides/<id>.<时间戳>.deleted/
  function remove(input) {
    const m = get(input.workDir, input.id);
    const src = deliverableDir(input.workDir, input.id);
    const bd = path.join(input.backupRoot, 'slides');
    fs.mkdirSync(bd, { recursive: true });
    let dst = path.join(bd, input.id + '.' + stamp(new Date()) + '.deleted');
    let n = 2;
    while (fs.existsSync(dst)) { dst = path.join(bd, input.id + '.' + stamp(new Date()) + '-' + n + '.deleted'); n += 1; }
    try { fs.renameSync(src, dst); }
    catch (_) { fs.cpSync(src, dst, { recursive: true }); fs.rmSync(src, { recursive: true, force: true }); }
    cache.delete(src);
    return { id: m.id, backup: dst.replace(/\\/g, '/') };
  }
  // 重新打包 zip（读 deck/ 现有文件）
  function exportZip(input) {
    const m = get(input.workDir, input.id);
    const deckDir = path.join(deliverableDir(input.workDir, input.id), 'deck');
    const files = {};
    (function walk(d, rel) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const r = rel ? rel + '/' + e.name : e.name;
        if (e.isDirectory()) walk(path.join(d, e.name), r);
        else files[r] = fs.readFileSync(path.join(d, e.name));
      }
    })(deckDir, '');
    const zip = SlideDeck.zipFiles(files, new Date());
    writeAtomic(path.join(deliverableDir(input.workDir, input.id), 'deck.zip'), zip);
    m.updatedAt = new Date().toISOString();
    m.zipBytes = zip.length;
    writeManifest(deliverableDir(input.workDir, input.id), m);
    return { id: m.id, bytes: zip.length };
  }
  function staticFile(workDir, urlRel) {
    const root = slideRoot(workDir);
    let rel = String(urlRel || '');
    try { rel = decodeURIComponent(rel); } catch (_) { throw err('路径编码错误', 400); }
    if (!rel || rel.includes('\0')) throw err('路径无效', 400);
    const parts = rel.split('/');
    if (!validId(parts[0])) throw err('交付物 id 无效', 404);
    if (parts.length === 1 || (parts.length === 2 && parts[1] === '')) return { redirect: parts[0] + '/index.html' };
    // /slides/<id>/<file> 只映射到该交付物的 deck/（纯静态交付物）；manifest.json、data/ 等不进预览
    const deckBase = path.join(deliverableDir(workDir, parts[0]), 'deck');
    const abs = path.resolve(deckBase, ...parts.slice(1));
    if (!inside(deckBase, abs) || !inside(root, abs)) throw err('拒绝访问', 403);
    let st; try { st = fs.statSync(abs); } catch (_) { throw err('文件不存在', 404); }
    if (!st.isFile() && !st.isDirectory()) throw err('文件不存在', 404);
    if (st.isDirectory()) return { redirect: parts.join('/').replace(/\/+$/, '') + '/index.html' };
    return { abs: abs, stat: st };
  }
  module.exports = {
    ID_RE: ID_RE, MANIFEST_SCHEMA: MANIFEST_SCHEMA, EDITS_SCHEMA: EDITS_SCHEMA,
    stamp: stamp, slideRoot: slideRoot, deliverableDir: deliverableDir, validId: validId, readScript: readScript, publicSource: publicSource,
    parseScript: parseScript, parseText: parseText, templates: templates, compile: compile, list: list, get: get,
    saveEdits: saveEdits, readEdits: readEdits, remove: remove, exportZip: exportZip, staticFile: staticFile
  };
})();
