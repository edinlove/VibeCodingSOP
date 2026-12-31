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
  // 2026-12-27 第 7 批（C-4 C）：按字段编辑（field op 存在 data/edits.json 的 fieldOps；data/slide.json 保持生成时内容）
  const SlideFields = require('./slide-fields.js');
  const ID_RE = /^[0-9]{8}-[0-9]{6}-[a-z0-9][a-z0-9-]{0,60}$/;
  const MANIFEST_SCHEMA = 'vcsop-slide/1';
  const EDITS_SCHEMA = 'vcsop-slide-edits/1';
  // 2026-12-27 第 6 批（C-5 B）：分组定义 index.json（含空分组 / 顺序）；交付物自身 manifest 存 group / tags。
  const INDEX_SCHEMA = 'vcsop-slide-index/1';
  const RESERVED_GROUPS = ['全部', '未分组'];
  const GROUP_MAX = 40;
  const TAGS_MAX = 8;
  const TAG_MAX = 20;
  const FIELD_OPS_MAX = 4000;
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
  function indexPath(workDir) { return path.join(slideRoot(workDir), 'index.json'); }
  function cleanText(v, max) { return String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').trim().slice(0, max); }
  function normalizeGroup(v) { return cleanText(v, GROUP_MAX); }
  function normalizeTags(v) {
    let list = v;
    if (typeof list === 'string') list = list.split(/[,，;；]/);
    if (!Array.isArray(list)) list = [];
    const out = [];
    list.forEach(t => {
      const s = cleanText(t, TAG_MAX);
      if (s && out.indexOf(s) < 0) out.push(s);
    });
    if (out.length > TAGS_MAX) throw err('标签最多 ' + TAGS_MAX + ' 个', 400);
    return out;
  }
  function readIndex(workDir) {
    const doc = readJson(indexPath(workDir));
    const groups = doc && Array.isArray(doc.groups) ? doc.groups : [];
    const names = [];
    groups.forEach(g => {
      const n = normalizeGroup(g && typeof g === 'object' ? g.name : g);
      if (n && RESERVED_GROUPS.indexOf(n) < 0 && names.indexOf(n) < 0) names.push(n);
    });
    return names;
  }
  function writeIndex(workDir, backupRoot, names) {
    const p = indexPath(workDir);
    const prev = readJson(p);
    if (prev && backupRoot) {
      const bd = path.join(backupRoot, 'slides');
      fs.mkdirSync(bd, { recursive: true });
      writeAtomic(path.join(bd, 'index.' + stamp(new Date()) + '.bak.json'), JSON.stringify(prev, null, 2) + '\n');
    }
    const now = new Date();
    const doc = { schema: INDEX_SCHEMA, groups: names.map((name, i) => ({ name: name, order: i })), updatedAt: now.toISOString() };
    writeAtomic(p, JSON.stringify(doc, null, 2) + '\n');
    return names;
  }
  function backupManifest(workDir, backupRoot, id) {
    if (!backupRoot) return null;
    const src = path.join(deliverableDir(workDir, id), 'manifest.json');
    if (!fs.existsSync(src)) return null;
    const bd = path.join(backupRoot, 'slides');
    fs.mkdirSync(bd, { recursive: true });
    const dst = path.join(bd, id + '.manifest.' + stamp(new Date()) + '.bak.json');
    writeAtomic(dst, fs.readFileSync(src));
    return dst;
  }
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
  // 2026-12-27（M3）：来源模型（c 文末附录 D：生成信息）→ manifest.generation；旧 manifest 缺省 null（只改返回值，不回写）
  const GEN_FIELDS = ['specified', 'actual', 'date', 'toolVersion', 'promptFile', 'generatedAt', 'upstream'];
  function normalizeGeneration(g) {
    if (!g || typeof g !== 'object' || Array.isArray(g)) return null;
    const o = {}; let any = false;
    GEN_FIELDS.forEach(function (k) {
      const v = String(g[k] == null ? '' : g[k]).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 160);
      o[k] = v; if (v) any = true;
    });
    return any ? o : null;
  }
  // 解析 c → { ok, diagnostics, slide, meta, stats, source }
  function parseScript(dir, rel, opts) {
    const src = readScript(dir, rel);
    const r = SlideC.parseSlideScript(src.text, opts || {});
    r.source = publicSource(src);
    return r;
  }
  // 解析 c 文本（页面编辑后的内容也可，便于“重新编译”）
  function parseText(text, source) {
    const r = SlideC.parseSlideScript(text, { tocLevel: Number(source && source.tocLevel) === 3 ? 3 : 2 });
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
    let sourceText = input.sourceText || null;
    if (!slide) {
      parse = parseScript(input.dir, input.rel, { tocLevel: Number(input.options && input.options.tocLevel) === 3 ? 3 : 2 });
      if (!parse.ok) { const e = err('c 解析失败：' + parse.diagnostics.filter(d => d.level === 'blocking').map(d => d.message).join('；')); e.diagnostics = parse.diagnostics; e.status = 422; throw e; }
      slide = parse.slide;
      source = parse.source;
      sourceText = readScript(input.dir, input.rel).text;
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
    const deck = SlideDeck.buildDeck({ id: id, templateId: templateId, slide: slide, options: options, edits: edits, sourceText: sourceText, vendorDir: input.vendorDir, assetsDir: input.assetsDir });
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
      pagination: deck.meta.pagination, flowStats: deck.meta.flowStats,
      pages: stats.pages, contentPages: stats.contents, layouts: stats.layouts,
      group: normalizeGroup(input.group), tags: normalizeTags(input.tags || []),
      source: source, generation: normalizeGeneration(input.generation || (parse && parse.generation)), options: options, diagnostics: diag,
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
      if (!m) continue;
      // 2026-12-27 第 6 批（C-5 B）：旧 manifest 无 group/tags → 输出统一补 '' / []（只改返回值，不回写文件）
      m.group = normalizeGroup(m.group);
      if (!Array.isArray(m.tags)) m.tags = [];
      m.generation = normalizeGeneration(m.generation);
      out.push(m);
    }
    out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || b.id.localeCompare(a.id));
    return out;
  }
  function get(workDir, id) {
    if (!validId(id)) throw err('交付物 id 无效', 400);
    const m = readManifest(deliverableDir(workDir, id));
    if (!m) throw err('交付物不存在：' + id, 404);
    m.generation = normalizeGeneration(m.generation); // 2026-12-27（M3）：旧 manifest 缺省 null（只改返回值）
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
    if (prev && ((Array.isArray(prev.ops) && prev.ops.length) || (Array.isArray(prev.fieldOps) && prev.fieldOps.length)) && input.backupRoot) {
      const bd = path.join(input.backupRoot, 'slides');
      fs.mkdirSync(bd, { recursive: true });
      writeAtomic(path.join(bd, input.id + '.edits.' + stamp(new Date()) + '.bak.json'), JSON.stringify(prev, null, 2) + '\n');
    }
    const now = new Date();
    // 第 7 批：查找替换（ops，浏览器端重放）与按字段修改（fieldOps，服务端重建）共用一个文件，互不覆盖
    const fieldOps = prev && Array.isArray(prev.fieldOps) ? prev.fieldOps : [];
    const doc = { schema: EDITS_SCHEMA, deckPathname: String(input.pathname || (prev && prev.deckPathname) || '').slice(0, 300), ops: ops, fieldOps: fieldOps, count: ops.length, fieldCount: fieldOps.length, updatedAt: now.toISOString() };
    writeAtomic(path.join(dir, 'data', 'edits.json'), JSON.stringify(doc, null, 2) + '\n');
    m.updatedAt = now.toISOString();
    m.editCount = ops.length;
    m.fieldEditCount = fieldOps.length;
    m.editsCount = (Number(m.editsCount) || 0) + 1;
    writeManifest(dir, m);
    return { count: ops.length, fieldCount: fieldOps.length, updatedAt: m.updatedAt };
  }
  function readEdits(workDir, id) {
    const doc = readJson(path.join(deliverableDir(workDir, id), 'data', 'edits.json'));
    return doc && Array.isArray(doc.ops) ? doc.ops : [];
  }
  function readEditsDoc(workDir, id) {
    const doc = readJson(path.join(deliverableDir(workDir, id), 'data', 'edits.json')) || {};
    return {
      ops: Array.isArray(doc.ops) ? doc.ops : [],
      fieldOps: Array.isArray(doc.fieldOps) ? doc.fieldOps : [],
      deckPathname: String(doc.deckPathname || '')
    };
  }
  function readBaseSlide(workDir, id) {
    const p = path.join(deliverableDir(workDir, id), 'data', 'slide.json');
    const s = readJson(p);
    if (!s || !Array.isArray(s.slides)) throw err('交付物缺少有效的 data/slide.json：' + id, 500);
    return s;
  }
  // 有效 slide（base + fieldOps，含版式解析 / 节奏调整）；GET /api/slide/fields 与 rebuild 共用
  function effectiveSlide(workDir, id, fieldOps) {
    const base = readBaseSlide(workDir, id);
    const fin = SlideFields.finalize(base, fieldOps || []);
    return { base: base, fin: fin };
  }
  function fieldState(workDir, id) {
    if (!validId(id)) throw err('交付物 id 无效', 400);
    const m = get(workDir, id);
    const doc = readEditsDoc(workDir, id);
    const r = effectiveSlide(workDir, id, doc.fieldOps);
    return {
      id: m.id, manifest: m, base: r.base, effective: r.fin.slide, layouts: r.fin.layouts, warnings: r.fin.warnings,
      fieldOps: doc.fieldOps, ops: doc.ops, updatedAt: m.updatedAt
    };
  }
  function backupDeck(workDir, backupRoot, id) {
    if (!backupRoot) return null;
    const dir = deliverableDir(workDir, id);
    const bd = path.join(backupRoot, 'slides');
    fs.mkdirSync(bd, { recursive: true });
    let dst = path.join(bd, id + '.deck.' + stamp(new Date()));
    let n = 2;
    while (fs.existsSync(dst)) { dst = path.join(bd, id + '.deck.' + stamp(new Date()) + '-' + n); n += 1; }
    fs.mkdirSync(dst, { recursive: true });
    const deckSrc = path.join(dir, 'deck');
    if (fs.existsSync(deckSrc)) fs.cpSync(deckSrc, path.join(dst, 'deck'), { recursive: true });
    const zipSrc = path.join(dir, 'deck.zip');
    if (fs.existsSync(zipSrc)) fs.copyFileSync(zipSrc, path.join(dst, 'deck.zip'));
    return dst;
  }
  // 清掉 deck/ 下不再出现的旧文件（重建后模板产物集合可能变化）
  function pruneDeck(deckDir, keep) {
    if (!fs.existsSync(deckDir)) return;
    (function walk(d, rel) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const r = rel ? rel + '/' + e.name : e.name;
        const abs = path.join(d, e.name);
        if (e.isDirectory()) { walk(abs, r); try { if (!fs.readdirSync(abs).length) fs.rmdirSync(abs); } catch (_) {} }
        else if (!keep[r]) fs.rmSync(abs, { force: true });
      }
    })(deckDir, '');
  }
  // 按字段保存并重建：input { workDir, id, slide?, fieldOps?, clearAll?, expectUpdatedAt?, vendorDir, assetsDir, backupRoot }
  // - slide：抽屉里的有效 slide → diffSlide(base, slide) 得到 fieldOps
  // - fieldOps：直接给出（测试 / 重置）
  // 旧 deck/ 与 deck.zip 先整体备份到 backups/slides/<id>.deck.<时间戳>/，id 不变。
  function rebuild(input) {
    const workDir = input.workDir, id = String(input.id || '');
    if (!validId(id)) throw err('交付物 id 无效', 400);
    const m = get(workDir, id);
    if (input.expectUpdatedAt && m.updatedAt && m.updatedAt !== input.expectUpdatedAt) throw err('交付物已在他处修改（updatedAt 不一致），请刷新后再保存', 409);
    const dir = deliverableDir(workDir, id);
    const doc = readEditsDoc(workDir, id);
    const base = readBaseSlide(workDir, id);
    let fieldOps;
    if (input.fieldOps !== undefined) fieldOps = Array.isArray(input.fieldOps) ? input.fieldOps.slice(0, FIELD_OPS_MAX) : [];
    else if (input.slide) fieldOps = SlideFields.diffSlide(base, input.slide);
    else fieldOps = doc.fieldOps;
    if (fieldOps.length > FIELD_OPS_MAX) throw err('修改条数超过 ' + FIELD_OPS_MAX);
    const fin = SlideFields.finalize(base, fieldOps);
    const slide = fin.slide;
    const templateId = String(m.template && m.template.id || '');
    const tpl = SlideRenderer.findTemplate(templateId, input);
    if (!tpl) throw err('交付物模板不存在：' + templateId, 409);
    const flowPath = path.join(dir, 'deck', 'data', 'flow.json');
    const flowDocument = tpl.engine === 'pku-red' && fs.existsSync(flowPath) ? readJson(flowPath) : null;
    if (flowDocument && fieldOps.length) throw err('PKU 红流式版暂不支持页面字段编辑：请修改 c 后重新生成；原交付物未改动。', 409);
    const options = SlideDeck.normalizeOptions(m.options);
    const findOps = input.clearAll ? [] : doc.ops;
    const deck = SlideDeck.buildDeck({ id: id, templateId: templateId, slide: slide, options: options, edits: findOps, flowDocument: flowDocument, vendorDir: input.vendorDir, assetsDir: input.assetsDir });
    const now = input.now instanceof Date ? input.now : new Date();
    const backup = backupDeck(workDir, input.backupRoot, id);
    if ((doc.ops.length || doc.fieldOps.length) && input.backupRoot) {
      const bd = path.join(input.backupRoot, 'slides');
      fs.mkdirSync(bd, { recursive: true });
      const prev = readJson(path.join(dir, 'data', 'edits.json'));
      if (prev) writeAtomic(path.join(bd, id + '.edits.' + stamp(now) + '.bak.json'), JSON.stringify(prev, null, 2) + '\n');
    }
    const keep = {};
    Object.keys(deck.files).forEach(rel => { keep[rel.replace(/\\/g, '/')] = true; writeAtomic(path.join(dir, 'deck', rel), deck.files[rel]); });
    pruneDeck(path.join(dir, 'deck'), keep);
    const zip = SlideDeck.zipFiles(deck.files, now);
    writeAtomic(path.join(dir, 'deck.zip'), zip);
    writeAtomic(path.join(dir, 'data', 'edits.json'), JSON.stringify({ schema: EDITS_SCHEMA, deckPathname: doc.deckPathname, ops: input.clearAll ? [] : findOps, fieldOps: fieldOps, count: input.clearAll ? 0 : findOps.length, fieldCount: fieldOps.length, updatedAt: now.toISOString() }, null, 2) + '\n');
    const stats = SlideJson.stats(slide);
    const files = Object.keys(deck.files).sort().map(rel => ({ path: 'deck/' + rel.replace(/\\/g, '/'), bytes: Buffer.isBuffer(deck.files[rel]) ? deck.files[rel].length : Buffer.byteLength(String(deck.files[rel]), 'utf8') }));
    m.title = String(options.title || slide.title || m.title || '');
    m.subtitle = String(options.subtitle || slide.subtitle || '');
    m.template = Object.assign({}, m.template, { engine: deck.meta.engine });
    m.pagination = deck.meta.pagination; m.flowStats = deck.meta.flowStats;
    m.pages = stats.pages; m.contentPages = stats.contents; m.layouts = stats.layouts;
    m.updatedAt = now.toISOString();
    m.fieldEditCount = (Number(m.fieldEditCount) || 0) + 1;
    m.editCount = findOps.length;
    m.files = files; m.zipBytes = zip.length;
    m.slideJsonSha256 = sha256(JSON.stringify(slide));
    m.notesInjected = !!deck.meta.notesInjected;
    writeManifest(dir, m);
    return { manifest: m, effective: slide, layouts: fin.layouts, warnings: fin.warnings, fieldOps: fieldOps, backup: backup ? backup.replace(/\\/g, '/') : null };
  }
  // 清空：all=false 只清 field op（回到生成时内容）；all=true 连同查找替换（ops）一起清空，然后重建
  function resetFields(input) {
    // all=true：连同查找替换 ops 一起清空；backupRoot 存在时重建前的 edits.json / deck 都会备份
    return rebuild(Object.assign({}, input, { fieldOps: [], clearAll: !!input.all }));
  }
  // 分组树数据：index.json 定义（含空分组）+ 清单里出现但未定义的分组（追加在后）+ 未分组数量
  function listGroups(workDir) {
    const cards = list(workDir);
    const counts = {};
    let ungrouped = 0;
    cards.forEach(m => {
      const g = normalizeGroup(m.group);
      if (g) counts[g] = (counts[g] || 0) + 1; else ungrouped += 1;
    });
    const names = readIndex(workDir);
    Object.keys(counts).forEach(g => { if (names.indexOf(g) < 0) names.push(g); });
    names.sort((a, b) => {
      const ia = counts[a] || 0, ib = counts[b] || 0;
      return ib - ia || a.localeCompare(b, 'zh');
    });
    return { total: cards.length, ungrouped: ungrouped, groups: names.map(name => ({ name: name, count: counts[name] || 0 })) };
  }
  function assertGroupName(name) {
    const g = normalizeGroup(name);
    if (!g) throw err('分组名不能为空', 400);
    if (RESERVED_GROUPS.indexOf(g) >= 0) throw err('“' + g + '”是保留分组名', 400);
    return g;
  }
  // 交付物逐个改 manifest.group（改前备份），返回改动的交付物 id
  function setGroupOnManifests(workDir, backupRoot, from, to) {
    const changed = [];
    list(workDir).forEach(m => {
      if (normalizeGroup(m.group) !== from) return;
      backupManifest(workDir, backupRoot, m.id);
      const dir = deliverableDir(workDir, m.id);
      m.group = to; m.updatedAt = new Date().toISOString();
      writeManifest(dir, m);
      changed.push(m.id);
    });
    return changed;
  }
  // {action:'create'|'rename'|'delete', name, newName}
  function groupAction(input) {
    const workDir = input.workDir, backupRoot = input.backupRoot;
    const action = String(input.action || '');
    const names = readIndex(workDir);
    if (action === 'create') {
      const g = assertGroupName(input.name);
      if (names.indexOf(g) < 0) { names.push(g); writeIndex(workDir, backupRoot, names); }
      return Object.assign({ changed: [] }, listGroups(workDir));
    }
    if (action === 'rename') {
      const from = assertGroupName(input.name);
      const to = assertGroupName(input.newName);
      if (from === to) return Object.assign({ changed: [] }, listGroups(workDir));
      const i = names.indexOf(from);
      if (i < 0 && !list(workDir).some(m => normalizeGroup(m.group) === from)) throw err('分组不存在：' + from, 404);
      if (names.indexOf(to) >= 0 || list(workDir).some(m => normalizeGroup(m.group) === to)) throw err('分组已存在：' + to, 409);
      const changed = setGroupOnManifests(workDir, backupRoot, from, to);
      if (i >= 0) names[i] = to; else names.push(to);
      writeIndex(workDir, backupRoot, names);
      return Object.assign({ changed: changed }, listGroups(workDir));
    }
    if (action === 'delete') {
      const g = assertGroupName(input.name);
      if (names.indexOf(g) < 0 && !list(workDir).some(m => normalizeGroup(m.group) === g)) throw err('分组不存在：' + g, 404);
      const changed = setGroupOnManifests(workDir, backupRoot, g, '');
      const left = names.filter(n => n !== g);
      writeIndex(workDir, backupRoot, left);
      return Object.assign({ changed: changed }, listGroups(workDir));
    }
    throw err('未知操作：' + action);
  }
  // 单个交付物改分组 / 标签（新分组名自动写入 index.json）
  function setMeta(input) {
    const workDir = input.workDir, backupRoot = input.backupRoot;
    const m = get(workDir, input.id);
    const group = input.group == null ? normalizeGroup(m.group) : normalizeGroup(input.group);
    if (group && RESERVED_GROUPS.indexOf(group) >= 0) throw err('“' + group + '”是保留分组名', 400);
    const tags = input.tags == null ? normalizeTags(m.tags || []) : normalizeTags(input.tags);
    backupManifest(workDir, backupRoot, m.id);
    const dir = deliverableDir(workDir, m.id);
    m.group = group; m.tags = tags; m.updatedAt = new Date().toISOString();
    writeManifest(dir, m);
    if (group) {
      const names = readIndex(workDir);
      if (names.indexOf(group) < 0) { names.push(group); writeIndex(workDir, backupRoot, names); }
    }
    return Object.assign({ id: m.id, group: group, tags: tags }, listGroups(workDir));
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
    INDEX_SCHEMA: INDEX_SCHEMA, normalizeGroup: normalizeGroup, normalizeTags: normalizeTags, indexPath: indexPath, readIndex: readIndex,
    stamp: stamp, slideRoot: slideRoot, deliverableDir: deliverableDir, validId: validId, readScript: readScript, publicSource: publicSource,
    parseScript: parseScript, parseText: parseText, templates: templates, compile: compile, list: list, get: get,
    saveEdits: saveEdits, readEdits: readEdits, remove: remove, exportZip: exportZip, staticFile: staticFile,
    listGroups: listGroups, groupAction: groupAction, setMeta: setMeta,
    normalizeGeneration: normalizeGeneration,
    fieldState: fieldState, rebuild: rebuild, resetFields: resetFields, readEditsDoc: readEditsDoc
  };
})();
