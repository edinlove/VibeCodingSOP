// 2026-12-25 阶段 C（Slide）：解析“面向对象内容脚本 c”（Markdown 页级结构 + 可选 vcsop-audience-script/1 JSON 附录）。
// 规则（设计方案 1.2）：以 Markdown 正文为准；有 JSON 附录时附录字段优先，两者不一致只提示不阻断。不调用大模型。CommonJS。
(function () {
  'use strict';
  const SJ = require('./slide-json');
  const APPENDIX_SCHEMA = 'vcsop-audience-script/1';
  const APPENDIX_KIND = 'vcsop-audience-script';
  const FIELD_ALIASES = {
    '页类型': 'role', '类型': 'role', 'role': 'role',
    '一句话主旨': 'keyMessage', '主旨': 'keyMessage', '一句话结论': 'keyMessage', 'keymessage': 'keyMessage',
    '要点': 'bullets', '核心要点': 'bullets', 'bullets': 'bullets',
    '结构化素材': 'material', '素材': 'material', '结构化数据': 'material', 'material': 'material',
    '视觉意图': 'visualIntent', '视觉': 'visualIntent', 'visualintent': 'visualIntent',
    '讲稿备注': 'speakerNotes', '讲稿': 'speakerNotes', '备注': 'speakerNotes', 'speakernotes': 'speakerNotes', 'notes': 'speakerNotes',
    '来源': 'source', 'source': 'source'
  };
  const MATERIAL_ALIASES = { '数据': 'data', '关键数据': 'data', 'data': 'data', '对比': 'compare', 'compare': 'compare', '时间线': 'timeline', '时间轴': 'timeline', 'timeline': 'timeline', '流程': 'steps', '步骤': 'steps', '过程': 'steps', 'steps': 'steps' };
  const ROLE_MAP = [
    [/^(封面|标题页|cover)$/i, 'cover'], [/^(目录|contents|agenda)$/i, 'contents'],
    [/^(章节扉页|章节页|章节过渡|过渡页|section|divider)$/i, 'section'],
    [/^(总结|小结|summary|overview|金句|速查)(?:$|[\s:：、·—-])/i, 'summary'],
    [/^(结尾页|结束页|致谢页|结尾|结束|致谢|closing|end)(?:$|[\s:：、·—-])/i, 'closing'],
    [/^(内容|正文|content)$/i, 'content']
  ];
  // 第18批：Markdown c 保留定位时间戳；Slide 在唯一解析出口去时间戳与按钮。
  // 只识别时分秒范围，不误删真实年份/日期/ID；保留原句，不删除整段内容。
  const TIME = '(?:\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\.\\d+)?)';
  const TIME_RANGE = TIME + '(?:\\s*[–—~～-]\\s*' + TIME + ')?';
  function stripTimestamps(text) {
    return s(text).replace(/<button\b[^>]*(?:data-(?:timestamp|time)|class=[\"'][^\"']*(?:ts-|timestamp))[^>]*>[\s\S]*?<\/button>/gi, '')
      .replace(new RegExp('\\[@?' + TIME_RANGE + '\\]', 'g'), '')
      .replace(new RegExp('@' + TIME_RANGE, 'g'), '')
      .replace(new RegExp('[（(]\\s*' + TIME_RANGE + '(?:\\s*(?:，|,)\\s*)?[)）]', 'g'), '')
      .replace(/[（(]\s*[–—~～-]+\s*[)）]/g, '')
      .replace(/[（(]\s*[)）]/g, '').replace(/[ \t]{2,}/g, ' ').trim();
  }
  function s(v) { return v === null || v === undefined ? '' : String(v); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }
  function trim(v) { return s(v).trim(); }
  function normLines(text) {
    let t = s(text).replace(/^\uFEFF/, '');
    t = t.replace(/\r\n?/g, '\n');
    if (typeof t.normalize === 'function') t = t.normalize('NFC');
    return t.split('\n');
  }
  // 去掉 Markdown 强调与列表前缀，得到纯文字
  function clean(text) {
    return trim(s(text).replace(/^[\s>*\-+]+/, '').replace(/^\d+[.、)）]\s*/, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]*)`/g, '$1'));
  }
  function stripHeadingNo(text) {
    return trim(s(text)
      .replace(/^(第\s*\d+\s*[章节部分课时讲]\s*|附录\s*[A-Za-zＡ-Ｚ一-龥0-9]+\s*[:：、.\-]?\s*)/, '')
      .replace(/^\d+(?:\.\d+)*[.、．]?\s+/, '')
      .replace(/^[（(]\s*\d+\s*[)）]\s*/, ''));
  }
  // 围栏扫描：返回 fenced 行标记与围栏块列表
  function scanFences(lines) {
    const fenced = new Array(lines.length).fill(false);
    const blocks = [];
    let open = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const m = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line);
      if (!open && m) { open = { start: i, fence: m[2], info: trim(m[3]), body: [] }; fenced[i] = true; continue; }
      if (open) {
        const cm = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
        if (cm && cm[1][0] === open.fence[0] && cm[1].length >= open.fence.length) { open.end = i; blocks.push(open); open = null; }
        else open.body.push(line);
        fenced[i] = true;
      }
    }
    if (open) { open.end = -1; open.unclosed = true; blocks.push(open); }
    return { fenced: fenced, blocks: blocks };
  }
  function extractAppendix(text) {
    const lines = normLines(text);
    const scan = scanFences(lines);
    let found = null, foundLines = null;
    scan.blocks.forEach(function (b) {
      if (!/json/i.test(b.info) || b.unclosed) return;
      let data = null;
      try { data = JSON.parse(b.body.join('\n')); } catch (e) { return; }
      const o = obj(data);
      if (o && (o.schema === APPENDIX_SCHEMA || o.kind === APPENDIX_KIND)) { found = o; foundLines = b; }
    });
    let mdLines = lines;
    if (foundLines) {
      mdLines = lines.slice();
      for (let i = foundLines.start; i <= foundLines.end; i++) mdLines[i] = '';
    }
    return { appendix: found, md: mdLines.join('\n'), found: !!found };
  }
  function fieldKey(text) {
    const m = /^\s*(?:[-*+]\s+)?(?:\*\*|【)?\s*([^\s*【】:：]{1,40})\s*(?:\*\*|】)?\s*[:：]\s*(.*)$/.exec(text);
    if (!m) return null;
    const raw = m[1].trim().replace(/[（(][^）)]*[）)]\s*$/, '').trim();
    const key = FIELD_ALIASES[raw] || FIELD_ALIASES[raw.toLowerCase()];
    if (!key) return null;
    return { key: key, value: m[2] };
  }
  function subItem(line) {
    const m = /^(\s*)(?:[-*+]\s+|\d+[.、)）]\s+)(.*)$/.exec(line);
    if (!m) return null;
    return { indent: m[1].replace(/\t/g, '  ').length, text: trim(m[2]) };
  }
  function materialKey(text) {
    const m = /^(?:\*\*|【)?\s*([^\s*【】:：]{1,8})\s*(?:\*\*|】)?\s*[:：]\s*(.*)$/.exec(text);
    if (!m) return null;
    const k = MATERIAL_ALIASES[m[1]] || MATERIAL_ALIASES[m[1].toLowerCase()];
    if (!k) return null;
    return { key: k, value: m[2] };
  }
  function roleOf(text) {
    const t = clean(text);
    for (const pair of ROLE_MAP) if (pair[0].test(t)) return pair[1];
    return 'content';
  }
  function splitSource(text) {
    const m = /^(.*?)\s*(?:[｜|]\s*|[(（]\s*)?来源\s*[:：]\s*(.+?)\s*[)）]?$/.exec(text);
    if (m) return { text: trim(m[1]), source: trim(m[2]) };
    const p = text.split(/\s*[｜|]\s*/);
    if (p.length >= 2) return { text: trim(p[0]), source: trim(p.slice(1).join(' ')) };
    return { text: trim(text), source: '' };
  }
  function parseData(text) {
    const sp = splitSource(clean(text));
    let body = sp.text, label = '', value = '', delta = '';
    const kv = /^(.+?)\s*[:：]\s*(.+)$/.exec(body);
    if (kv) {
      label = trim(kv[1]);
      const rest = trim(kv[2]).split(/\s+/);
      const vi = rest.findIndex(function (t) { return /[0-9０-９]/.test(t); });
      if (vi >= 0) { value = rest.slice(0, vi + 1).join(' '); delta = rest.slice(vi + 1).join(' '); }
      else value = kv[2].trim();
    } else {
      const tokens = body.split(/\s+/).filter(Boolean);
      const vi = tokens.findIndex(function (t) { return /[0-9０-９]/.test(t); });
      if (vi < 0) { label = tokens.join(' '); value = ''; }
      else { label = tokens.slice(0, vi).join(' '); value = tokens[vi]; delta = tokens.slice(vi + 1).join(' '); }
    }
    return { label: label, value: value, delta: delta, source: sp.source };
  }
  function parseCompareHead(text) {
    let t = clean(text).replace(/[，,]\s*各\s*\d+(\s*[-–~至]\s*\d+)?\s*条.*$/, '').replace(/[。.]$/, '');
    const parts = t.split(/\s+vs\.?\s+|\s+VS\s+|\s+对比\s+|→\s*/);
    const left = parts.length > 1 ? trim(parts[0]) : '';
    const right = parts.length > 1 ? trim(parts.slice(1).join(' ')) : '';
    return { left: left, right: right, raw: t };
  }
  function parseTimeline(text) {
    const t = clean(text);
    const m = /^(\S+)\s*(.*)$/.exec(t);
    let when = '', rest = t;
    if (m && /(\d|[一二三四五六七八九十]+(月|年|期|周|季度)|Q[1-4]|第|T\+|M\+|阶段|初始|启动|结束|最终)/.test(m[1])) { when = m[1]; rest = m[2]; }
    let title = rest, body = '';
    const kv = /^(.+?)\s*[:：，,]\s*(.+)$/.exec(rest);
    if (kv) { title = trim(kv[1]); body = trim(kv[2]); }
    else { const ws = rest.split(/\s+/); if (ws.length > 1 && !/[\u4e00-\u9fa5]{6,}/.test(ws[0])) { title = ws[0]; body = ws.slice(1).join(' '); } }
    return { when: when, title: trim(title), body: trim(body) };
  }
  function parseSteps(text) { return clean(text).split(/\s*(?:→|->|=>|＞|—>)\s*/).map(function (x) { return trim(x); }).filter(Boolean); }
  function parsePage(heading, bodyLines, lineNo) {
    const page = { title: stripHeadingNo(heading), role: '', roleRaw: '', keyMessage: '', bullets: [], data: [], compare: null, timeline: [], steps: [], visualIntent: '', speakerNotes: '', source: '', line: lineNo, warnings: [], bodyLines: [] };
    let cur = null; // 当前字段
    let curMaterial = null; // 当前素材项
    bodyLines.forEach(function (raw) {
      const line = raw.replace(/\t/g, '  ');
      if (!line.trim()) { if (cur === 'speakerNotes' || cur === 'visualIntent') page[cur] += '\n'; return; }
      const fk0 = fieldKey(line);
      const sub = fk0 ? null : subItem(line);
      if (fk0) {
        cur = fk0.key; curMaterial = null;
        const v0 = clean(fk0.value);
        if (fk0.key === 'role') { page.roleRaw = v0; page.role = roleOf(fk0.value); }
        else if (fk0.key === 'keyMessage' || fk0.key === 'source' || fk0.key === 'visualIntent' || fk0.key === 'speakerNotes') page[fk0.key] = trim(page[fk0.key] + ' ' + v0);
        else if (fk0.key === 'bullets' && v0) page.bullets.push({ text: v0, title: '', body: '', source: '' });
        else if (fk0.key === 'material' && v0) { const mk0 = materialKey(fk0.value); if (mk0) { curMaterial = mk0; if (mk0.key === 'data') page.data.push(parseData(mk0.value)); else if (mk0.key === 'compare') page.compare = Object.assign(parseCompareHead(mk0.value), { leftPoints: [], rightPoints: [] }); else if (mk0.key === 'timeline') page.timeline.push(parseTimeline(mk0.value)); else if (mk0.key === 'steps') page.steps = page.steps.concat(parseSteps(mk0.value)); } }
        return;
      }
      if (sub) {
        const mk = materialKey(sub.text);
        if (cur === 'material') {
          if (mk) {
            curMaterial = mk;
            if (mk.key === 'data') page.data.push(parseData(mk.value));
            else if (mk.key === 'compare') page.compare = Object.assign(parseCompareHead(mk.value), { leftPoints: [], rightPoints: [] });
            else if (mk.key === 'timeline') page.timeline.push(parseTimeline(mk.value));
            else if (mk.key === 'steps') page.steps = page.steps.concat(parseSteps(mk.value));
            return;
          }
          if (curMaterial && curMaterial.key === 'compare' && page.compare) {
            const m = /^(?:左(?:侧)?|L|left|现状|before|前)[\s\d.、:：-]*[:：]?\s*(.*)$/i.exec(sub.text);
            const r = /^(?:右(?:侧)?|R|right|目标|after|后|对照)[\s\d.、:：-]*[:：]\s*(.*)$/i.exec(sub.text);
            if (m && /[:：]/.test(sub.text)) page.compare.leftPoints.push(clean(m[1]));
            else if (r) page.compare.rightPoints.push(clean(r[1]));
            else { const t = clean(sub.text); if (page.compare.leftPoints.length <= page.compare.rightPoints.length) page.compare.leftPoints.push(t); else page.compare.rightPoints.push(t); }
            return;
          }
          if (curMaterial && curMaterial.key === 'timeline' && page.timeline.length) { const t = page.timeline[page.timeline.length - 1]; t.body = trim((t.body ? t.body + ' ' : '') + clean(sub.text)); return; }
          if (curMaterial && curMaterial.key === 'steps' && page.steps.length) { page.steps[page.steps.length - 1] = trim(page.steps[page.steps.length - 1] + ' ' + clean(sub.text)); return; }
          page.warnings.push('未识别的结构化素材：' + clean(sub.text));
          return;
        }
        if (cur === 'bullets') {
          const t = clean(sub.text);
          if (t) page.bullets.push({ text: t, title: '', body: '', source: '' });
          return;
        }
        if (cur === 'keyMessage' || cur === 'source' || cur === 'visualIntent' || cur === 'speakerNotes') { page[cur] = trim(page[cur] + (cur === 'keyMessage' || cur === 'source' ? ' ' : '\n') + clean(sub.text)); return; }
        page.warnings.push('字段外的内容：' + clean(sub.text));
        return;
      }
      const fk = fieldKey(line);
      if (fk) {
        cur = fk.key; curMaterial = null;
        if (fk.key === 'role') { page.roleRaw = clean(fk.value); page.role = roleOf(fk.value); }
        else if (fk.key === 'keyMessage' || fk.key === 'source' || fk.key === 'visualIntent' || fk.key === 'speakerNotes') page[fk.key] = trim(page[fk.key] + ' ' + clean(fk.value));
        else if (fk.key === 'bullets' && trim(fk.value)) page.bullets.push({ text: clean(fk.value), title: '', body: '', source: '' });
        else if (fk.key === 'material' && trim(fk.value)) { const mk = materialKey(fk.value); if (mk) { curMaterial = mk; if (mk.key === 'steps') page.steps = page.steps.concat(parseSteps(mk.value)); } }
        return;
      }
      // 纯文本行：续到当前字段
      if (cur === 'bullets') { const t = clean(line); if (t) page.bullets.push({ text: t, title: '', body: '', source: '' }); }
      else if (cur === 'keyMessage' || cur === 'source') page[cur] = trim(page[cur] + ' ' + clean(line));
      else if (cur === 'visualIntent' || cur === 'speakerNotes') page[cur] = trim(page[cur] + '\n' + clean(line));
    });
    page.bullets.forEach(function (b) {
      const kv = /^(.{1,40}?)\s*[:：]\s*(.+)$/.exec(b.text);
      if (kv) { b.title = trim(kv[1]); b.body = trim(kv[2]); }
      else b.title = b.text;
    });
    if (page.compare) {
      if (!page.compare.leftPoints.length && !page.compare.rightPoints.length) { page.warnings.push('对比素材没有条目'); page.compare = null; }
      else page.compare = { left: { title: page.compare.left, points: page.compare.leftPoints }, right: { title: page.compare.right, points: page.compare.rightPoints } };
    }
    return page;
  }
  // 2026-12-27（M3）：c 文末“附录 D：生成信息”→ 来源模型（指定模型 / 实际模型 / 生成日期 / 由 VCSOP 哪个版本生成）。
  // 格式与 deck-framework.js 的 generationInfoDraft、deckscript-generate.js 第 8 节一致；尖括号占位视为未填写。
  // 注意：不能用 clean()——它会去掉“1.”这类列表编号，把版本号 1.0.33 变成 0.33
  function genVal(v) { v = s(v || '').replace(/^\s*[-*+]\s+/, '').replace(/\*\*(.+?)\*\*/g, '$1').trim(); if (/^<.*>$/.test(v)) return ''; return v.slice(0, 160); }
  function parseGenerationInfo(lines) {
    if (!lines || !lines.length) return null;
    const o = { specified: '', actual: '', date: '', toolVersion: '', promptFile: '', generatedAt: '', upstream: '' };
    lines.forEach(function (l) {
      const m = /^\s*[-*]?\s*(指定模型|实际模型|生成日期|提示词|上游)\s*[:：]\s*(.*)$/.exec(String(l || ''));
      if (!m) return;
      const k = m[1], v = genVal(m[2]);
      if (k === '指定模型') o.specified = v === '未指定' ? '' : v;
      else if (k === '实际模型') o.actual = v;
      else if (k === '生成日期') o.date = v;
      else if (k === '上游') o.upstream = v;
      else if (k === '提示词') {
        const pm = /^(.*?)[，,]\s*由\s*VCSOP\s+(.+?)\s+生成于\s+(.+)$/.exec(v);
        if (pm) { o.promptFile = genVal(pm[1]); o.toolVersion = genVal(pm[2]).slice(0, 40); o.generatedAt = genVal(pm[3]).slice(0, 60); }
        else o.promptFile = v;
      }
    });
    if (!o.specified && !o.actual && !o.date && !o.toolVersion) return null;
    return o;
  }
  function parseMarkdownC(md) {
    const lines = md.split('\n');
    const scan = scanFences(lines);
    const doc = { title: '', subtitle: '', meta: {}, chapters: [], warnings: [], infos: [] };
    let chapter = null, page = null, chapterNo = 0, genLines = null;
    const flush = function () { if (page && chapter) chapter.pages.push(parsePage(page.heading, page.bodyLines, page.line)); page = null; };
    for (let i = 0; i < lines.length; i++) {
      if (scan.fenced[i]) { if (page) page.bodyLines.push(lines[i]); continue; }
      const rawLine = lines[i];
      let m = /^(#{1,6})\s+(.*)$/.exec(rawLine);
      if (m) {
        const level = m[1].length;
        m[2] = stripTimestamps(m[2]);
        if (genLines && level <= 2) genLines = null; // 附录 D 内容到下一个一/二级标题为止
        if (level === 1) { flush(); if (chapter) { doc.chapters.push(chapter); chapter = null; } if (!doc.title) doc.title = stripHeadingNo(m[2]); continue; }
        if (level === 2) {
          flush(); if (chapter) doc.chapters.push(chapter);
          chapterNo += 1;
          chapter = { no: chapterNo, title: trim(m[2]), pages: [] };
          // 2026-12-27 批次 3（③ M2）：c 文末“附录 D：生成信息”是 VCSOP 追溯信息，单独识别为 info，不进“提示”计数
          if (/^附录\s*[DＤ]\s*[:：]?\s*生成信息/.test(trim(m[2]))) { doc.infos.push({ code: 'generation-info', message: '已读取附录 D：生成信息（VCSOP 追溯信息，不进入页面）' }); chapter = null; doc.inAppendix = true; genLines = []; }
          // 第18批：只排除旧版技术附录 A–D；“附录、摸底分析”等场景正文必须保留为真实章节。
          else if (/^附录\s*[A-DＡ-Ｄ]\s*[:：]/.test(trim(m[2]))) { chapter = null; doc.inAppendix = true; }
          else doc.inAppendix = false;
          continue;
        }
        if (level === 3) { if (doc.inAppendix || !chapter) continue; flush(); page = { heading: m[2], line: i + 1, bodyLines: [] }; continue; }
        if (page) page.bodyLines.push(rawLine);
        continue;
      }
      if (genLines) { genLines.push(rawLine); continue; }
      if (doc.inAppendix) continue;
      const line = stripTimestamps(rawLine);
      if (page) { page.bodyLines.push(line); continue; }
      const q = /^\s*>\s*(.*)$/.exec(line);
      if (q) {
        const metaLine = clean(q[1]);
        const parts = metaLine.split(/\s*[｜|]\s*/);
        parts.forEach(function (p) {
          const kv = /^([^:：]{1,6})\s*[:：]\s*(.*)$/.exec(p);
          if (kv) doc.meta[trim(kv[1])] = trim(kv[2]);
        });
        if (!doc.subtitle && parts.length) doc.subtitle = doc.meta['主线'] || parts.map(function (p) { const kv = /^[^:：]{1,6}\s*[:：]\s*(.*)$/.exec(p); return kv ? trim(kv[1]) : p; }).join(' ｜ ');
      }
    }
    flush(); if (chapter) doc.chapters.push(chapter);
    doc.generation = parseGenerationInfo(genLines);
    return doc;
  }
  function countPages(doc) { return doc.chapters.reduce(function (n, c) { return n + c.pages.length; }, 0); }
  // 附录与正文合并：附录字段优先（非空时），正文有值且不一致 → 提示
  function mergeAppendix(doc, apx, diags) {
    const chapters = arr(apx.chapters).filter(obj);
    const mdChapters = doc.chapters;
    if (chapters.length !== mdChapters.length) diags.push({ level: 'hint', code: 'appendix-chapters', message: 'JSON 附录章节数（' + chapters.length + '）与正文（' + mdChapters.length + '）不一致，按顺序对照' });
    chapters.forEach(function (ac, ci) {
      const mc = mdChapters[ci] || { title: '', pages: [] };
      if (trim(ac.title) && mc.title && stripHeadingNo(ac.title) !== stripHeadingNo(mc.title)) diags.push({ level: 'hint', code: 'appendix-chapter-title', message: '第 ' + (ci + 1) + ' 章标题不一致：正文“' + mc.title + '”/附录“' + trim(ac.title) + '”，按附录' });
      if (trim(ac.title) && mc.title) mc.title = trim(ac.title);
      const aPages = arr(ac.pages).filter(obj);
      if (aPages.length > mc.pages.length) diags.push({ level: 'hint', code: 'appendix-pages', message: '第 ' + (ci + 1) + ' 章附录页数（' + aPages.length + '）多于正文（' + mc.pages.length + '）' });
      else if (aPages.length && aPages.length < mc.pages.length) diags.push({ level: 'hint', code: 'appendix-pages', message: '第 ' + (ci + 1) + ' 章附录页数（' + aPages.length + '）少于正文（' + mc.pages.length + '），只覆盖前几页' });
      aPages.forEach(function (ap, pi) {
        const mp = mc.pages[pi];
        if (!mp) {
          const extra = parseAppendixOnlyPage(ap, ac.title);
          mc.pages.push(extra);
          diags.push({ level: 'hint', code: 'appendix-extra-page', message: '附录多出页“' + trim(ap.title) + '”，已按附录补入' });
          return;
        }
        if (trim(ap.title) && stripHeadingNo(ap.title) !== mp.title) diags.push({ level: 'hint', code: 'appendix-page-title', message: '第 ' + (ci + 1) + ' 章第 ' + (pi + 1) + ' 页标题不一致：正文“' + mp.title + '”/附录“' + trim(ap.title) + '”，按附录' });
        if (trim(ap.title)) mp.title = stripHeadingNo(ap.title);
        if (trim(ap.role)) { const r = roleOf(ap.role); if (mp.role && mp.role !== r && r !== 'content') diags.push({ level: 'hint', code: 'appendix-role', message: '“' + mp.title + '”页类型不一致：正文“' + mp.roleRaw + '”/附录“' + trim(ap.role) + '”，按附录' }); mp.role = r; mp.roleRaw = trim(ap.role); }
        if (trim(ap.keyMessage)) {
          if (mp.keyMessage && mp.keyMessage !== trim(ap.keyMessage)) diags.push({ level: 'hint', code: 'appendix-key', message: '“' + trim(ap.title || mp.title) + '”一句话主旨不一致，按附录' });
          mp.keyMessage = trim(ap.keyMessage);
        }
        const ab = arr(ap.bullets).map(function (b) { return typeof b === 'string' ? { text: b } : obj(b) || {}; }).filter(function (b) { return trim(b.text) || trim(b.title); });
        if (ab.length) {
          const mdTexts = mp.bullets.map(function (b) { return b.text; }).join('|');
          const apTexts = ab.map(function (b) { return trim(b.text) || (trim(b.title) + (trim(b.body) ? '：' + trim(b.body) : '')); }).join('|');
          if (mp.bullets.length && mdTexts !== apTexts) diags.push({ level: 'hint', code: 'appendix-bullets', message: '“' + trim(ap.title || mp.title) + '”要点与正文不一致，按附录' });
          mp.bullets = ab.map(function (b) {
            const text = trim(b.text) || (trim(b.title) + (trim(b.body) ? '：' + trim(b.body) : ''));
            const kv = /^(.{1,40}?)\s*[:：]\s*(.+)$/.exec(text);
            return { text: text, title: trim(b.title) || (kv ? trim(kv[1]) : text), body: trim(b.body) || (kv ? trim(kv[2]) : ''), source: trim(b.source) };
          });
        }
        const ad = arr(ap.data).filter(obj).map(function (d) { return { label: trim(d.label), value: trim(d.value), delta: trim(d.delta), source: trim(d.source) }; }).filter(function (d) { return d.label || d.value; });
        if (ad.length) {
          if (mp.data.length && JSON.stringify(mp.data.map(function (d) { return [d.label, d.value, d.delta, d.source]; })) !== JSON.stringify(ad.map(function (d) { return [d.label, d.value, d.delta, d.source]; }))) diags.push({ level: 'hint', code: 'appendix-data', message: '“' + trim(ap.title || mp.title) + '”数据与正文不一致，按附录' });
          mp.data = ad;
        }
        const ac2 = obj(ap.compare);
        if (ac2) {
          const norm = SJ.normCompare(ac2);
          if (norm) mp.compare = norm;
        }
        const at = arr(ap.timeline).filter(obj).map(function (t) { return { when: trim(t.when), title: trim(t.title), body: trim(t.body) }; });
        if (at.length) mp.timeline = at;
        const ast = arr(ap.steps).map(function (x) { return typeof x === 'string' ? x : (obj(x) ? trim(x.title || x.text) : ''); }).filter(Boolean);
        if (ast.length) mp.steps = ast;
        if (trim(ap.visualIntent)) mp.visualIntent = trim(ap.visualIntent);
        if (trim(ap.speakerNotes)) {
          if (mp.speakerNotes && mp.speakerNotes !== trim(ap.speakerNotes)) diags.push({ level: 'hint', code: 'appendix-notes', message: '“' + trim(ap.title || mp.title) + '”讲稿备注不一致，按附录' });
          mp.speakerNotes = trim(ap.speakerNotes);
        }
        if (arr(ap.todo).length) mp.todo = arr(ap.todo).map(trim).filter(Boolean);
        if (trim(ap.id)) mp.id = trim(ap.id);
      });
    });
    const apxTitle = stripHeadingNo(apx.title);
    if (apxTitle && doc.title && apxTitle !== doc.title) diags.push({ level: 'hint', code: 'appendix-title', message: '题目不一致：正文“' + doc.title + '”/附录“' + trim(apx.title) + '”，按附录' });
    if (apxTitle) doc.title = apxTitle;
    if (obj(apx.questions) || arr(apx.questions).length) doc.questions = arr(apx.questions).filter(obj).map(function (q) { return { q: trim(q.q), a: arr(q.a).map(trim).filter(Boolean) }; });
    return doc;
  }
  function parseAppendixOnlyPage(ap, chapterTitle) {
    const page = { title: trim(ap.title), role: roleOf(ap.role || 'content'), roleRaw: trim(ap.role), keyMessage: trim(ap.keyMessage), bullets: arr(ap.bullets).map(SJ.bulletText).filter(Boolean).map(function (t) { const kv = /^(.{1,40}?)\s*[:：]\s*(.+)$/.exec(t); return { text: t, title: kv ? trim(kv[1]) : t, body: kv ? trim(kv[2]) : '', source: '' }; }), data: SJ.normData(ap.data), compare: SJ.normCompare(ap.compare), timeline: SJ.normTimeline(ap.timeline), steps: SJ.normSteps(ap.steps).map(function (x) { return x.title; }), visualIntent: trim(ap.visualIntent), speakerNotes: trim(ap.speakerNotes), source: '', chapter: chapterTitle, warnings: [] };
    if (trim(ap.id)) page.id = trim(ap.id);
    return page;
  }
  // 主入口：text → { ok, diagnostics, slide, stats, meta }
  function parseSlideScript(text, opts) {
    opts = obj(opts) || {};
    const diagnostics = [];
    const ext = extractAppendix(stripTimestamps(text));
    const doc = parseMarkdownC(ext.md);
    (doc.infos || []).forEach(function (w) { diagnostics.push({ level: 'info', code: w.code, message: w.message }); });
    doc.warnings.forEach(function (w) { diagnostics.push({ level: 'hint', code: w.code, message: w.message }); });
    if (!doc.title) diagnostics.push({ level: 'blocking', code: 'no-title', message: '没有一级标题“# 题目”' });
    if (!ext.found) diagnostics.push({ level: 'hint', code: 'no-appendix', message: '文末没有 vcsop-audience-script JSON 附录：按 Markdown 正文解析，布局判断会弱一些' });
    if (ext.found) mergeAppendix(doc, ext.appendix, diagnostics);
    const pages = countPages(doc);
    if (!pages) diagnostics.push({ level: 'blocking', code: 'no-pages', message: '没有“### 页”标题：至少需要一页内容' });
    if (!doc.chapters.length && pages === 0) diagnostics.push({ level: 'blocking', code: 'no-chapters', message: '没有“## 章节”标题' });
    let noRole = 0, noSource = 0, fewBullets = 0;
    doc.chapters.forEach(function (c) {
      c.pages.forEach(function (p) {
        (p.warnings || []).forEach(function (w) { diagnostics.push({ level: 'hint', code: 'page-warning', message: '“' + p.title + '”：' + w }); });
        if (!p.roleRaw && p.role !== 'content') diagnostics.push({ level: 'hint', code: 'no-role', message: '“' + p.title + '”没有“页类型”，按内容页处理' });
        if (!p.roleRaw && p.role === 'content' && !p.keyMessage) noRole += 1;
        p.data.forEach(function (d) { if (!d.source) noSource += 1; });
        if (p.role === 'content' && p.bullets.length < 2 && !p.compare && !p.timeline.length && !p.steps.length && !p.data.length) fewBullets += 1;
      });
    });
    if (noRole) diagnostics.push({ level: 'hint', code: 'no-role', message: noRole + ' 页没有“页类型/一句话主旨”，按内容页处理' });
    if (noSource) diagnostics.push({ level: 'hint', code: 'data-no-source', message: noSource + ' 条数据缺少来源' });
    if (fewBullets) diagnostics.push({ level: 'hint', code: 'few-bullets', message: fewBullets + ' 个内容页要点少于 2 条' });
    const slide = SJ.buildSlideJson(doc, { title: opts.title, subtitle: opts.subtitle, tocLevel: Number(opts.tocLevel) === 3 ? 3 : 2 });
    slide.diagnosticsCount = { blocking: diagnostics.filter(function (d) { return d.level === 'blocking'; }).length, hint: diagnostics.filter(function (d) { return d.level !== 'blocking'; }).length };
    if (opts.questions !== false && arr(doc.questions).length) slide.questions = doc.questions;
    const st = SJ.stats(slide);
    // 递归清理所有文本（含 JSON 附录、布局素材、讲稿备注与问题），同一出口供全部模板使用。
    const cleanTree = x => {
      if (typeof x === 'string') return stripTimestamps(x);
      if (Array.isArray(x)) return x.map(cleanTree);
      if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, cleanTree(v)]));
      return x;
    };
    const cleanSlide = cleanTree(slide);
    const roles = {};
    doc.chapters.forEach(function (c) { c.pages.forEach(function (p) { roles[p.role] = (roles[p.role] || 0) + 1; }); });
    return {
      ok: !diagnostics.some(function (d) { return d.level === 'blocking'; }),
      diagnostics: diagnostics,
      slide: cleanSlide,
      generation: doc.generation || null,
      meta: { title: doc.title, subtitle: doc.subtitle, meta: doc.meta, scenario: trim(ext.appendix && ext.appendix.scenario), chapters: doc.chapters.map(function (c) { return c.title; }), appendix: ext.found, roles: roles, crop: ext.found ? obj(ext.appendix.crop) || null : null, questions: arr(doc.questions).length },
      stats: { chapters: doc.chapters.length, pages: st.pages, contentPages: st.contents, layouts: st.layouts, diversify: slide.diversify.length }
    };
  }
  module.exports = {
    APPENDIX_SCHEMA: APPENDIX_SCHEMA, parseSlideScript: parseSlideScript, extractAppendix: extractAppendix,
    parseMarkdownC: parseMarkdownC, mergeAppendix: mergeAppendix, parsePage: parsePage, roleOf: roleOf, clean: clean, parseGenerationInfo: parseGenerationInfo,
    stripTimestamps: stripTimestamps
  };
})();
