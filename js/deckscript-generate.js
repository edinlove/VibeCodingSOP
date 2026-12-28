// 2026-12-25 阶段 B（DeckScript）：面向对象内容提示词（b）组装器。
// 纯函数、零依赖，CommonJS + 浏览器兼容写法（与 js/deck-framework.js 一致），供 hosts/server.js 与测试共用。
// VCSOP 不调用大模型：本模块只把“全量内容脚本 a + 场景模板 + 页面选项”拼成给大模型用的提示词 b。
// 设计依据：《VCSOP-DeckScript面向对象内容脚本设计方案》第 4、5.5、9 节。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DeckScriptGenerate = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SCENARIO_SCHEMA = 'vcsop-audience-scenario/1';
  const CONFIG_SCHEMA = 'vcsop-scenario-config/1';
  const SCRIPT_SCHEMA = 'vcsop-audience-script/1';
  const DEFAULT_MAX_CHARS = 30000;
  const EMBED_EXTS = ['.md', '.markdown', '.txt', '.text', '.html', '.htm'];
  const DEPTH_LABEL = {  concise: '精炼', standard: '标准', detailed: '详尽', expand: '拓展' };
  const NOTES_LABEL = { speaker: '讲稿备注', qa: 'Q&A 预案', none: '不写备注' };
  const DEPTH_RULE = {
    concise: '每页 3–4 条要点，每条正文 20–45 字；只保留对主线有用的内容。',
    standard: '每页 3–5 条要点，每条“标题：正文”，标题 4–12 字，正文 30–60 字。',
    detailed: '每页 4–7 条要点，每条正文 40–80 字，可保留更多论据、数据与案例细节。',
    expand: '查资料、补背景、核事实，并产出学习记忆卡片与行动清单'
  };
  // 2026-12-28 第 11 批（2A）：内容策略 16 项统一覆盖的键与短标签（编辑器卡片、b 头部“本次覆盖”行共用）
  const POLICY_KEYS = ['audience', 'concerns', 'purpose', 'outcome', 'narrative', 'focus', 'condense', 'omit', 'keep', 'addendum',
    'mustInclude', 'mustExclude', 'questions', 'evidence', 'highlight', 'checks'];
  const OV_LABELS = { audience: '受众', concerns: '关注点', purpose: '目的', outcome: '期望结果', narrative: '主线骨架', focus: '焦点议题',
    condense: '压缩为一句', omit: '默认忽略', keep: '必须保留', addendum: '补充说明', mustInclude: '必须包含', mustExclude: '必须排除',
    questions: '关键问题', evidence: '证据', highlight: '亮点手法', checks: '自检清单' };

  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function stampNow(d) {
    d = d || new Date();
    return '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
  }
  function str(v) { return v == null ? '' : String(v); }
  function strList(v, max) {
    if (!Array.isArray(v)) return [];
    const out = [], seen = new Set();
    for (const x of v) {
      const s = str(x).trim();
      if (!s || seen.has(s)) continue;
      seen.add(s); out.push(s);
      if (max && out.length >= max) break;
    }
    return out;
  }
  // 第 17 批：内容字段只去空行/空项，不改标点、空格、顺序、重复项，不截断。
  // 结构化标签继续用 strList；场景内容与本次覆盖必须原样进入 b。
  function textLines(v) {
    if (!Array.isArray(v)) return [];
    return v.map(x => str(x).replace(/\r\n?/g, '\n')).filter(s => s.length > 0);
  }
  // 文件名片段：非法字符替换为 -，去首尾点与空格，限长
  function sanitizeSegment(s, max) {
    let v = str(s).replace(/[\x00-\x1f\x7f\/\\:*?"<>|]/g, '-').replace(/\s+/g, '-');
    v = v.replace(/^[-.]+/, '').replace(/[-.]+$/, '');
    if (!v) v = 'untitled';
    const lim = max || 60;
    return v.length > lim ? v.slice(0, lim) : v;
  }
  function extOf(name) { const m = /(\.[^.\\/]+)$/.exec(str(name)); return m ? m[1].toLowerCase() : ''; }
  // md/txt/html 可内嵌；其余（含 pdf）只能引用模式
  function detectSourceMode(name) { return EMBED_EXTS.indexOf(extOf(name)) >= 0 ? 'embed' : 'reference'; }

  // ---------- HTML → Markdown（仅用于内嵌到 b；源文件不改） ----------
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', middot: '·', times: '×' };
  function decodeEnt(s) {
    return str(s).replace(/&#x([0-9a-f]+);/gi, (m, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch (_) { return m; } })
      .replace(/&#(\d+);/g, (m, d) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch (_) { return m; } })
      .replace(/&([a-z]+);/gi, (m, n) => (ENT[n.toLowerCase()] !== undefined ? ENT[n.toLowerCase()] : m));
  }
  function htmlToMarkdown(html) {
    let s = str(html).replace(/^\uFEFF/, '');
    s = s.replace(/<!--[\s\S]*?-->/g, '');
    s = s.replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, '');
    s = s.replace(/<br\s*\/?>/gi, '\n');
    s = s.replace(/<hr\s*\/?>/gi, '\n---\n');
    s = s.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (m, code) => '\n```\n' + decodeEnt(code.replace(/<[^>]+>/g, '')) + '\n```\n');
    s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (m, c) => '`' + decodeEnt(c.replace(/<[^>]+>/g, '')) + '`');
    s = s.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (m, t, c) => '**' + c.trim() + '**');
    s = s.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (m, t, c) => '*' + c.trim() + '*');
    s = s.replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (m, href, c) => { const t = c.replace(/<[^>]+>/g, '').trim(); return href && /^https?:/i.test(href) && t ? t + '（' + href + '）' : t; });
    s = s.replace(/<img\b[^>]*alt="([^"]*)"[^>]*>/gi, (m, alt) => (alt ? '［图片：' + alt + '］' : ''));
    s = s.replace(/<img\b[^>]*>/gi, '［图片］');
    s = s.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (m, t) => '\n' + tableToMd(t) + '\n');
    s = s.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (m, c) => '\n' + c.split('\n').map(l => (l.trim() ? '> ' + l.trim() : '')).join('\n') + '\n');
    s = s.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (m, lv, c) => '\n' + '#'.repeat(Number(lv)) + ' ' + c.replace(/<[^>]+>/g, '').trim() + '\n');
    s = s.replace(/<li\b[^>]*>/gi, '\n- ');
    s = s.replace(/<\/(p|div|section|article|header|footer|li|ul|ol|h[1-6]|tr|dl|dt|dd)>/gi, '\n');
    s = s.replace(/<(p|div|section|article|header|footer|ul|ol|dl|tr|td|th|dt|dd)\b[^>]*>/gi, '\n');
    s = s.replace(/<[^>]+>/g, '');
    s = decodeEnt(s);
    s = s.replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n');
    return s.trim();
  }
  function tableToMd(t) {
    const rows = [];
    const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let m;
    while ((m = trRe.exec(t))) {
      const cells = [];
      const cRe = /<(t[dh])\b[^>]*>([\s\S]*?)<\/\1>/gi;
      let c, head = false;
      while ((c = cRe.exec(m[1]))) { if (c[1].toLowerCase() === 'th') head = true; cells.push(decodeEnt(c[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim()); }
      if (cells.length) rows.push({ cells, head });
    }
    if (!rows.length) return '';
    const out = ['| ' + rows[0].cells.join(' | ') + ' |', '| ' + rows[0].cells.map(() => '---').join(' | ') + ' |'];
    rows.slice(1).forEach(r => out.push('| ' + r.cells.join(' | ') + ' |'));
    return out.join('\n');
  }

  // ---------- 超长拆分（按 # / ## 标题；单节过长再按段落硬切） ----------
  function splitByHeadings(text, maxChars) {
    const max = Math.max(2000, Number(maxChars) || DEFAULT_MAX_CHARS);
    const lines = str(text).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
    const sections = [];
    let cur = { title: '前言', lines: [] };
    let sawHeading = false;
    for (const line of lines) {
      const h = /^(#{1,2})\s+(.+)$/.exec(line);
      if (h) { if (cur.lines.length || sawHeading) sections.push(cur); cur = { title: h[2].trim(), lines: [line] }; sawHeading = true; }
      else cur.lines.push(line);
    }
    sections.push(cur);
    if (!sawHeading) return hardSplit(str(text), max);
    const parts = [];
    let buf = null;
    for (const sec of sections) {
      const t = sec.lines.join('\n').replace(/^\n+|\n+$/g, '');
      if (!t) continue;
      if (t.length > max) { if (buf) { parts.push(buf); buf = null; } hardSplit(t, max).forEach(p => parts.push(p)); continue; }
      if (buf && buf.length + t.length + 2 > max) { parts.push(buf); buf = null; }
      buf = buf === null ? t : buf + '\n\n' + t;
    }
    if (buf) parts.push(buf);
    return parts.length ? parts : [str(text)];
  }
  function hardSplit(text, max) {
    const paras = str(text).replace(/\r\n/g, '\n').split(/\n{2,}/);
    const out = []; let buf = '';
    for (const p of paras) {
      if (p.length > max) {
        if (buf) { out.push(buf); buf = ''; }
        for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max));
        continue;
      }
      if (buf && buf.length + p.length + 2 > max) { out.push(buf); buf = p; }
      else buf = buf ? buf + '\n\n' + p : p;
    }
    if (buf) out.push(buf);
    return out.length ? out : [''];
  }

  // ---------- 场景字段规范化 ----------
  function normalizeOutput(raw, sc) {
    const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const infer = () => {
      const items = sc && Array.isArray(sc.narrative) ? sc.narrative : [];
      const text = items.slice(0, 8).join('\n');
      if (!(/正式学习笔记/.test(text) && /拓展包/.test(text) && /附录/.test(text) && /摸底/.test(text))) return { mode: 'presentation', parts: [] };
      const parts = [];
      items.forEach(x => {
        const m = /(?:输出[一二三四五六七八九十\d]+[、：:]|最后输出|最后)\s*(正式学习笔记|拓展包|附录[、，：:]?\s*摸底分析)/.exec(String(x));
        if (m && !parts.includes(m[1])) parts.push(m[1]);
      });
      return { mode: 'notes', parts: parts.length >= 3 ? parts : ['正式学习笔记', '拓展包', '附录、摸底分析'] };
    };
    const base = infer();
    const level = (k, n) => { const v = Number(o[k]); return [2, 3, 4, 5, 6].indexOf(v) >= 0 ? v : n; };
    const parts = Array.isArray(o.parts) ? o.parts.filter(x => typeof x === 'string' || (x && typeof x === 'object')).map(x => {
      if (typeof x === 'string') return str(x);
      return { title: str(x.title), pages: Array.isArray(x.pages) ? x.pages.filter(p => typeof p === 'string').map(str) : [] };
    }).filter(x => typeof x === 'string' ? !!x : !!x.title) : base.parts;
    return { schema: 'vcsop-deckscript-output/1', mode: o.mode === 'notes' || o.mode === 'presentation' ? o.mode : base.mode,
      chapterLevel: level('chapterLevel', 2), pageLevel: level('pageLevel', 3), tocLevel: level('tocLevel', 2),
      parts, finalClosing: o.finalClosing === true };
  }

  function normalizeScenario(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const aud = raw.audience && typeof raw.audience === 'object' ? raw.audience : {};
    const pur = raw.purpose && typeof raw.purpose === 'object' ? raw.purpose : {};
    return {
      schema: SCENARIO_SCHEMA,
      id: sanitizeSegment(raw.id || 'custom', 64),
      name: str(raw.name || '自定义场景') || '自定义场景',
      group: str(raw.group || ''),
      tags: strList(raw.tags, 30),
      source: raw.source === 'builtin' || raw.source === 'builtin-modified' || raw.source === 'custom' || raw.source === 'missing' ? raw.source : 'custom',
      description: str(raw.description || ''),
      enabled: raw.enabled !== false,
      favorite: raw.favorite === true,
      audience: { roles: str(aud.roles || ''), concerns: textLines(aud.concerns) },
      purpose: { goal: str(pur.goal || ''), outcome: str(pur.outcome || '') },
      questions: textLines(raw.questions),
      narrative: textLines(raw.narrative),
      focus: textLines(raw.focus),
      condense: textLines(raw.condense),
      omit: textLines(raw.omit),
      keep: textLines(raw.keep),
      mustInclude: textLines(raw.mustInclude),
      mustExclude: textLines(raw.mustExclude),
      evidence: textLines(raw.evidence),
      highlight: textLines(raw.highlight),
      notes: raw.notes === 'qa' || raw.notes === 'none' ? raw.notes : 'speaker',
      depth: raw.depth === 'concise' || raw.depth === 'detailed' || raw.depth === 'expand' ? raw.depth : 'standard',
      checks: textLines(raw.checks),
      output: normalizeOutput(raw.output, { narrative: textLines(raw.narrative) }),
      updatedAt: str(raw.updatedAt || '')
    };
  }

  // ---------- 输出文件名 ----------
  function outputBaseName(srcNames, scenarioId, stamp) {
    const first = Array.isArray(srcNames) && srcNames.length ? srcNames[0] : 'source';
    const base = sanitizeSegment(str(first).replace(/\.[^.]+$/, ''), 60);
    return base + '-面向对象-' + sanitizeSegment(scenarioId || 'custom', 40) + '-' + stamp;
  }

  // ---------- 第 6 节：c 结构规范 ----------
  function cSpec(opts) {
    const lines = [];
    const output = (opts && opts.output) || normalizeOutput(null, { narrative: [] });
    const h = n => '#'.repeat(n);
    const parts = output.parts.map(p => typeof p === 'string' ? p : p.title);
    const notes = output.mode === 'notes';
    lines.push('**结构优先级：第 4 节的场景内容策略（含本次覆盖）决定内容、章节、顺序与必备部分；本节的 Markdown 写法只是技术包装。** 冲突时场景优先，不能因固定模板省略、合并或重排场景要求的章节。场景未规定章数时按内容需要组织，不套用固定答辩章。');
    lines.push('');
    lines.push('c 要能直接交给 Slide 编译器排版。只按要求保留原文中存在的日期、事实和引用；本节的页面字段格式不新增事实。');
    lines.push('');
    lines.push('```markdown');
    lines.push('# <题目>（面向：<场景名>）');
    lines.push('> 来源：<a 文件名> ｜ 场景：<场景名> ｜ 主线：<一句话>');
    lines.push('');
    if (notes) {
      lines.push('## <第一部分标题，必须对应第 4.1 节的完整产出结构>');
      lines.push('### <该部分下的论断式页标题>');
      if (parts.length) { lines.push(''); lines.push('本场景固定目录（必须逐项完整输出，不得删去最后一部分）：' + parts.join(' → ')); }
    } else if (parts.length) {
      lines.push('## ' + parts.join('\n## '));
      lines.push('### <该章节下的论断式页标题>');
    } else {
      lines.push('## <第 4.1 节规定的章节名>');
      lines.push('### <该章节下的论断式页标题>');
    }
    lines.push('- 页类型：封面 / 目录 / 章节扉页 / 内容 / 总结');
    lines.push('- 一句话主旨：<对方记住这一页的一句话>');
    lines.push('- 要点：');
    lines.push('  1. <标题>：<正文>');
    lines.push('  2. …');
    lines.push('- 结构化素材（有则写，无则整段省略）：');
    lines.push('  - 数据：<label> <value><单位> <变化> ｜ 来源：<a 章节>');
    lines.push('  - 对比：<左侧标题> vs <右侧标题>，各 2–4 条');
    lines.push('  - 时间线：<时间> <事件> <说明>');
    lines.push('  - 流程：<步骤 1> → <步骤 2> → …');
    lines.push('- 视觉意图：<图表 / 示意图 / 照片的内容描述，不指定模板、配色>');
    lines.push('- 讲稿备注：<口语化，现场讲时；按第 5 节的备注要求>');
    lines.push('- 来源：<a 中的章节 / 小节名>');
    lines.push('');
    if (output.finalClosing) lines.push('## 结尾页：致谢\n- 仅使用场景明确要求的结束语，不添加场景未要求的“谢谢”。');
    lines.push('```');
    lines.push('');
    lines.push('约束：封面、目录、章节扉页、总结页都算页；不要在 c 里写布局名、配色、字号、模板名（这些属于阶段 C）。' + (notes ? '本次为学习笔记/阅读材料：H2 为第 4.1 节规定的三大产出部分，H3 为该部分的具体内容页；正式学习笔记、拓展包、附录与摸底分析必须齐全。' : 'H2 为场景规定的章，H3 为页；每个内容页至少 2 条要点。'));
    lines.push('总结/速查/金句/记忆卡片是正文内容页，保留在所属章节，不能改成空泛结尾页。只有场景明确要求结尾页时才添加；没有明确要求就不自动添加结尾页。');
    if (opts && opts.toolFormat === 'pku') {
      lines.push('');
      lines.push('输出目标工具为 pku_ppt_try 一类工具：`#` 只用于题目，`##` 用于场景规定章节（章数服从场景，不限制 3–6 章），`###` 用于页；不要加入默认答辩目录。');
    }
    if (!opts || opts.jsonAppendix !== false) {
      lines.push('');
      lines.push('**文末 JSON 附录（必须输出）**——在 c 末尾加一个 ```json 代码块。`chapters` 与正文 H2 顺序完全一致（学习笔记模式下即正式笔记、拓展包、附录与摸底分析），不把正文三级页提升成章：');
      lines.push('');
      lines.push('```json');
      lines.push(JSON.stringify({
        schema: SCRIPT_SCHEMA,
        kind: 'vcsop-audience-script',
        scenario: '<场景 id>',
        mode: output.mode,
        title: '<题目>',
        chapters: [{ id: 'c1', title: '<章节名>', pages: [{ id: 'p1', role: 'content', title: '<页标题>', keyMessage: '<一句话主旨>', bullets: [{ text: '<标题：正文>', source: '<a 章节>' }], data: [{ label: '', value: '', delta: '', source: '' }], compare: { left: { title: '', points: [] }, right: { title: '', points: [] } }, timeline: [{ when: '', title: '', body: '' }], steps: [''], visualIntent: '', speakerNotes: '', todo: [] }] }],
        questions: [{ q: '<关键问题>', a: ['<回答要点>'] }],
        crop: { expanded: [], condensed: [], omitted: [] }
      }, null, 2));
      lines.push('```');
      lines.push('JSON 必须与正文一致；没有的字段用空数组或空字符串，不要编造数字。');
    }
    return lines.join('\n');
  }

  // ---------- 组装 b ----------
  function notesRule(sc) {
    const dur = sc.durationMin ? '本次讲述约 ' + sc.durationMin + ' 分钟，备注长度按 1 页 1–2 分钟估算。' : '';
    if (sc.notes === 'qa') return '不写逐页讲稿备注；在附录 B 写关键问题与回答要点（2–3 条，标注来源）。' + dur;
    if (sc.notes === 'none') return '不写讲稿备注（阅读材料）。' + dur;
    return '每页写 60–150 字口语化的讲稿备注：这一页为什么讲、要强调什么、如何过渡到下一页。' + dur;
  }

  function buildPrompt(opts) {
    opts = opts || {};
    const sc = normalizeScenario(opts.scenario);
    const ov = opts.overrides && typeof opts.overrides === 'object' ? opts.overrides : {};
    const options = Object.assign({ maxChars: DEFAULT_MAX_CHARS, jsonAppendix: true, toolFormat: 'generic' }, opts.options || {});
    const stamp = options.stamp || stampNow(options.now ? new Date(options.now) : new Date());
    const generatedAt = options.now ? new Date(options.now).toISOString() : new Date().toISOString();
    // 2026-12-27 批次 3（③ M2）：VCSOP 生成信息（L1）+ 文末“附录 D：生成信息”要求（L2）。
    const toolVersion = String(opts.toolVersion == null ? '' : opts.toolVersion).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 40) || '未知';
    // 2026-12-28 第 11 批（4C）：删除“目标模型”（modelHint），附录 D 只留“实际模型”（调用时由 API 返回自动填）
    const gen = { toolVersion, generatedAt };
    const sources = Array.isArray(opts.sources) ? opts.sources.filter(s => s && s.name) : [];
    const extras = Array.isArray(opts.extras) ? opts.extras.filter(x => x && x.name) : [];
    const diagnostics = [];
    // 页面“内容策略”覆盖（第 11 批 2A：16 项统一覆盖）：传字符串（逗号/换行分隔）或数组；
    // **键存在即覆盖**（空字符串 = 本次“无”），键不存在 = 用场景默认
    const hasOv = k => Object.prototype.hasOwnProperty.call(ov, k) && ov[k] != null;
    // 第 17 批：覆盖文本原样进入 b；字符串列表仅按换行拆分，绝不按逗号/分号拆。
    const textOv = (k, def) => (hasOv(k) ? (Array.isArray(ov[k]) ? ov[k].map(str).join('\n') : str(ov[k])) : def);
    const listOv = (k, max, def) => (hasOv(k) ? textLines(Array.isArray(ov[k]) ? ov[k] : splitLines(str(ov[k]))) : (def || []).slice());
    const scenario = {
      id: sc.id, name: sc.name,
      audience: { roles: textOv('audience', sc.audience.roles), concerns: listOv('concerns', 20, sc.audience.concerns) },
      purpose: { goal: textOv('purpose', sc.purpose.goal), outcome: textOv('outcome', sc.purpose.outcome) },
      questions: listOv('questions', 12, sc.questions),
      narrative: listOv('narrative', 24, sc.narrative), focus: listOv('focus', 20, sc.focus), condense: listOv('condense', 20, sc.condense),
      omit: listOv('omit', 20, sc.omit), keep: listOv('keep', 20, sc.keep),
      mustInclude: listOv('mustInclude', 30, sc.mustInclude),
      mustExclude: listOv('mustExclude', 30, sc.mustExclude),
      evidence: listOv('evidence', 20, sc.evidence), highlight: listOv('highlight', 20, sc.highlight),
      notes: ['speaker', 'qa', 'none'].indexOf(ov.notes) >= 0 ? ov.notes : sc.notes,
      depth: ['concise', 'standard', 'detailed', 'expand'].indexOf(ov.depth) >= 0 ? ov.depth : sc.depth,
      checks: listOv('checks', 20, sc.checks),
      durationMin: Math.max(0, Math.min(600, parseInt(ov.durationMin, 10) || 0)) || 0
    };
    scenario.output = sc.output;
    const addendum = hasOv('addendum') ? textOv('addendum', '') : '';
    const ovKeys = POLICY_KEYS.filter(hasOv);
    if (!sources.length) diagnostics.push({ severity: 'error', code: 'NO_SOURCE', message: '未选择源脚本（a）：请在第 3 节选入全量内容脚本' });
    if (!scenario.audience.roles) diagnostics.push({ severity: 'warn', code: 'NO_AUDIENCE', message: '受众为空：建议填写受众或从场景库选一个场景' });
    if (!scenario.narrative.length) diagnostics.push({ severity: 'warn', code: 'NO_NARRATIVE', message: '场景没有主线骨架：大模型将自行组织章节顺序' });

    const embed = [], refs = [];
    sources.forEach(s => {
      const mode = s.mode === 'reference' ? 'reference' : (s.mode === 'embed' ? 'embed' : detectSourceMode(s.name));
      if (mode === 'reference') refs.push(s);
      else embed.push(s);
    });
    if (refs.length) diagnostics.push({ severity: 'info', code: 'REFERENCE_MODE', message: '以下文件按附件引用（b 不含正文，需与大模型对话时一并上传）：' + refs.map(s => s.name).join('、') });

    // 内嵌正文：单源可直接拆分；多源按顺序拼接后统一拆分
    let parts = [];
    if (embed.length) {
      const joined = embed.map(s => (embed.length > 1 ? '<!-- 源文件：' + s.name + ' -->\n' : '') + normalizeText(s.text, s.ext)).join('\n\n');
      const total = joined.length;
      parts = total > options.maxChars ? splitByHeadings(joined, options.maxChars) : [joined];
      if (parts.length > 1) diagnostics.push({ severity: 'warn', code: 'SPLIT', message: '源脚本约 ' + total + ' 字符，超过 ' + options.maxChars + '，已拆成 ' + parts.length + ' 份 part + 1 份合并指令' });
    }

    const names = sources.map(s => s.name);
    const base = outputBaseName(names, sc.id, stamp);
    const files = [];
    if (!embed.length) {
      const name = base + '.md';
      files.push({ name, part: 0, parts: 0, content: renderOne({ scenario, addendum, ovKeys, extras, options, sources, embed, refs, body: '', total: 0, partTitle: '', partIdx: 0, partCount: 0, generatedAt, sc, gen, name }) });
    } else if (parts.length === 1) {
      const name = base + '.md';
      files.push({ name, part: 0, parts: 1, content: renderOne({ scenario, extras, embed, refs, options, sources, addendum, ovKeys, body: parts[0], total: parts[0].length, partTitle: '', partIdx: 1, partCount: 1, generatedAt, sc, gen, name }) });
    } else {
      parts.forEach((p, i) => {
        const firstLine = (/^(#{1,6})\s+(.+)$/m.exec(p) || []);
        const partTitle = (firstLine[2] || ('第 ' + (i + 1) + ' 部分')).trim().slice(0, 80);
        const name = base + '-part' + (i + 1) + 'of' + parts.length + '.md';
        files.push({ name, part: i + 1, parts: parts.length, content: renderOne({ scenario, addendum, ovKeys, extras, options, sources, embed, refs, body: p, total: p.length, partTitle, partIdx: i + 1, partCount: parts.length, generatedAt, sc, gen, name }) });
      });
      files.push({ name: base + '-assemble.md', part: 0, parts: parts.length, assemble: true, content: renderAssemble({ scenario, sc, files, refs, options, ovKeys }) });
    }
    // 2026-12-28 第 12 批（3.5）：effectiveScenario = 场景默认 + 本次覆盖合并后的快照（生成记录“复用本次配置”用）；addendum 单独返回
    return { files, diagnostics, scenario: sc, effectiveScenario: scenario, addendum, base, toolVersion, overrides: ovKeys.slice(), totalChars: sources.reduce((n, s) => n + (Number(s.size) || 0), 0) };
  }

  function normalizeText(text, ext) {
    let t = str(text).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    if (ext === '.html' || ext === '.htm' || /\.html?$/i.test(ext || '')) t = htmlToMarkdown(t);
    return t.trim();
  }
  function splitLines(t) { return str(t).replace(/\r\n?/g, '\n').split('\n'); }
  function bullets(list, empty) { return list && list.length ? list.map(x => '- ' + x).join('\n') : '- ' + (empty || '无（由大模型判断）'); }
  function ordered(list, empty) { return list && list.length ? list.map((x, i) => (i + 1) + '. ' + x).join('\n') : '- ' + (empty || '无（由大模型判断）'); }

  function renderOne(c) {
    const { scenario, addendum, ovKeys, extras, options, sources, embed, refs, body, partIdx, partCount, partTitle, generatedAt, gen, name } = c;
    const g = gen || { toolVersion: '未知' };
    const L = [];
    L.push('# 面向对象内容提示词：' + scenario.name);
    L.push('');
    L.push('> 由 VCSOP DeckScript 生成于 ' + generatedAt + '；VCSOP 版本：' + g.toolVersion + '；场景：' + scenario.name + '（' + scenario.id + '）');
    L.push('> 源脚本：' + sources.map(s => s.name).join('、'));
    // 2026-12-28 第 11 批（2A）：哪些字段是“本次覆盖”，一目了然（其余全部用场景默认）
    L.push('> 本次覆盖：' + (ovKeys && ovKeys.length ? ovKeys.map(k => OV_LABELS[k] || k).join('、') : '无（全部用场景默认）'));
    L.push('');
    L.push('## 0. 使用说明');
    L.push('');
    L.push('你是内容改写助手。请把第 3 节的“全量内容脚本 a”改写为面向本次场景的内容脚本 c。**第 4 节场景要求（含本次覆盖）优先，第 6 节只规定技术格式，不得覆盖场景的必备章节、顺序或内容要求。** 第 4.6 节每一条必须包含都必须落实，并在第 7 节逐条自查。不得编造原文不存在的事实；按场景要求的日期等占位信息只能如实标注，不能猜测。');
    L.push(refs.length ? '第 3 节列出了需要以附件提供的源脚本：开始前先阅读附件（' + refs.map(s => s.name).join('、') + '），以附件内容为准。' : '本文件已包含源脚本全文，无需其他附件。');
    if (partCount > 1) {
      L.push('');
      L.push('**分段任务**：这是第 ' + partIdx + ' / ' + partCount + ' 部分（' + partTitle + '）。只改写本部分内容，保留其章节标题与来源；各部分写完后再按合并指令统一页编号、补附录 A/B。');
      L.push('本段只处理自己负责的部分，不得把场景要求的其他部分删去；合并时必须保留完整的第 4.1 结构。');
    }
    L.push('');
    L.push('## 1. 角色与任务');
    L.push('');
    L.push('你是一位同时懂内容组织和现场表达的作者。本次场景是「' + scenario.name + '」。你的任务是：保留对本次场景有用的内容并展开成亮点，把次要内容压缩为一句，把无关内容删去，按第 4.1 节的主线重排，让读者或听众按这个顺序就能听懂、被说服。');
    L.push('');
    L.push('## 2. 受众与目的');
    L.push('');
    L.push('- 受众：' + (scenario.audience.roles || '（未填写，请按场景默认受众）'));
    L.push('- 关注点：');
    L.push(bullets(scenario.audience.concerns, '（未填写）'));
    L.push('- 目的：' + (scenario.purpose.goal || '（未填写）'));
    if (scenario.purpose.outcome) L.push('- 期望结果：' + scenario.purpose.outcome);
    L.push('');
    L.push('## 3. 全量内容脚本（只读输入）');
    L.push('');
    if (refs.length) {
      L.push('以下文件请以附件形式阅读，以附件内容为准，不得凭记忆补写：');
      refs.forEach(r => L.push('- 附件：' + r.name + (r.displayPath ? '（' + r.displayPath + '）' : '')));
      L.push('');
    }
    if (embed.length && body) {
      L.push('来源：' + embed.map(s => s.name).join('、') + '，本部分共 ' + body.length + ' 字符' + (partCount > 1 ? '（第 ' + partIdx + ' 部分）' : ''));
      L.push('');
      L.push('```text');
      L.push(body);
      L.push('```');
    }
    L.push('');
    L.push('## 4. 内容策略');
    L.push('');
    L.push('### 4.1 主线骨架（按此顺序组织章节）');
    L.push('');
    L.push(ordered(scenario.narrative, '按内容自然顺序'));
    L.push('');
    L.push('### 4.2 焦点议题（展开，作为亮点）');
    L.push('');
    L.push(bullets(scenario.focus, '无'));
    L.push('');
    L.push('### 4.3 压缩为一句');
    L.push('');
    L.push(bullets(scenario.condense, '无'));
    L.push('');
    L.push('### 4.4 默认忽略（不出现，除非必须保留）');
    L.push('');
    L.push(bullets(scenario.omit, '无'));
    L.push('');
    L.push('### 4.5 必须保留的信息');
    L.push('');
    L.push(bullets(scenario.keep, '无'));
    if (scenario.keep.length) { L.push(''); L.push('a 中属于上述类型的表格、数字、日期、里程碑、风险、待决事项照原样保留（可改表述，不可丢弃），并在 c 的结构化素材中逐项列出。'); }
    L.push('');
    L.push('### 4.6 必须包含 / 必须排除');
    L.push('');
    L.push('必须包含：');
    L.push(bullets(scenario.mustInclude, '无'));
    L.push('');
    L.push('必须排除：');
    L.push(bullets(scenario.mustExclude, '无'));
    L.push('');
    L.push('### 4.7 关键问题（c 必须能回答）');
    L.push('');
    L.push(bullets(scenario.questions, '无'));
    L.push('');
    L.push('### 4.8 证据与亮点手法');
    L.push('');
    L.push(bullets(scenario.evidence, '无'));
    L.push('');
    L.push(bullets(scenario.highlight, '无'));
    L.push('');
    L.push('### 4.9 补充说明');
    L.push('');
    L.push(addendum || '无');
    L.push('');
    L.push('### 4.10 补充资料（只列路径，不读取）');
    L.push('');
    L.push(extras.length ? extras.map(x => '- ' + (x.kind === 'dir' ? '文件夹：' : '文件：') + x.name + (x.displayPath ? '（' + x.displayPath + '）' : '')).join('\n') : '- 无');
    if (extras.length) { L.push(''); L.push('补充资料只能作为“可参考的外部资料”提及；a 中没有的事实不得从补充资料直接写成断言，需要写入时标 {{待补:补充资料}}。'); }
    L.push('');
    L.push('## 5. 改写规则');
    L.push('');
    L.push('- 不得新增 a 中没有的事实、数字、引文；缺数据写 `{{待补:说明}}`');
    L.push('- 每个数字保留单位、量级、正负号，并标注来源章节');
    L.push('- 专有名词、方法名、公式符号照抄 a，不做同义替换');
    L.push('- 保留 a 的章节归属：每页“来源”写 a 的章节或小节名');
    L.push('- 篇幅倾向：' + DEPTH_LABEL[scenario.depth] + '。' + DEPTH_RULE[scenario.depth]);
    L.push('- 讲稿备注：' + NOTES_LABEL[scenario.notes] + '。' + notesRule(scenario));
    L.push('- 语言沿用 a 的语言；语气由 a 决定，不做统一');
    L.push('');
    L.push('## 6. 输出格式（c）');
    L.push('');
    L.push(cSpec({ jsonAppendix: options.jsonAppendix !== false, toolFormat: options.toolFormat, output: scenario.output }));
    L.push('');
    L.push('## 7. 自检清单');
    L.push('');
    const checks = scenario.checks.slice().concat(scenario.mustInclude.map((x, i) => '【必须包含 ' + (i + 1) + '】' + x));
    const common = ['焦点议题是否都已展开', '默认忽略项是否没有出现', '每个数字是否带单位和来源', '关键问题是否都能在 c 中找到回答', '必须排除项是否都不在', '场景规定的所有章节与正文总结是否完整，JSON chapters 是否与正文 H2 一致', '文末附录 D 已追加（在 JSON 附录之后），且没有因此删改正文'];
    const jsonNote = options.jsonAppendix !== false ? '文末 JSON 附录与正文一致' : '结构符合第 6 节';
    L.push(checks.concat(common, [jsonNote]).map(x => '- [ ] ' + x).join('\n'));
    L.push('');
    L.push('完成后先逐条自查，在正文开头一行写“自检：通过”或“自检：第 N 条未通过（原因）”。');
    L.push('');
    // 2026-12-27 批次 3（③ M2）：L2——要求大模型在 c 文末追加“附录 D：生成信息”（Q4：放在 JSON 附录之后）。
    // 阶段 B 的 a 末尾若已有附录 D（Q5 A）：只在“上游”里引用，不当正文改写。
    L.push('## 8. 文末生成信息（必须附加，不属于正文）');
    L.push('');
    L.push('在输出脚本 c 的最末尾（若启用了文末 JSON 附录，放在 JSON 代码块之后）追加下面这段，尖括号处由你填写：');
    L.push('');
    L.push('```markdown');
    L.push('## 附录 D：生成信息（VCSOP 追溯用）');
    L.push('- 实际模型：<你所使用的模型名称与版本，按你所知如实填写；不确定写“未知”，不得编造>');
    L.push('- 生成日期：<YYYY-MM-DD>');
    L.push('- 提示词：' + (name || '') + '，由 VCSOP ' + g.toolVersion + ' 生成于 ' + generatedAt);
    L.push('- 上游：<第 3 节 a 末尾“附录 D：生成信息”的“实际模型 / 生成日期”等行（a 里旧版的“指定模型”行不要抄）；a 没有附录 D 写“无”>');
    L.push('```');
    L.push('');
    L.push('第 3 节 a 末尾若有“附录 D：生成信息”，它不是正文：不要改写、不要把其中内容写进页面或章节，只在上面的“上游”里引用。附录 D 只写生成信息，不复述正文；不得因为它删改正文内容。用 VCSOP“调用大模型生成 c”时，“实际模型”会自动填入 API 返回的模型名。');
    L.push('');
    return L.join('\n');
  }

  function renderAssemble(c) {
    const { scenario, sc, files, refs, ovKeys } = c;
    const parts = files.filter(f => f.part > 0);
    const L = [];
    L.push('# 合并指令：面向对象内容提示词 ' + scenario.name);
    L.push('');
    L.push('源脚本较长，已拆成 ' + parts.length + ' 份提示词分别交给大模型。请把大模型对每份的输出按顺序合并成一份内容脚本 c：');
    L.push('');
    parts.forEach(p => {
      const m = /第 \d+ \/ \d+ 部分（([^）]*)）/.exec(p.content || '');
      L.push(p.part + '. ' + p.name + ' → 输出（' + ((m && m[1]) || ('第 ' + p.part + ' 部分')) + '）');
    });
    L.push('');
    L.push('合并规则：');
    L.push('- 按顺序拼接，页编号与章节编号统一连续，但完整保留场景规定的 H2 结构与顺序（学习笔记模式必须保留正式学习笔记/拓展包/附录摸底三部分）');
    L.push('- 目录、封面只保留一份；正文总结/速查保留在各自所属章节，不合并、不删除；只有场景显式要求的结尾页才保留');
    L.push('- 文末只补一份完整 JSON 附录，与正文章节一致；正文总结不可删，结尾页仅按场景显式要求保留');
    L.push('- 文末只保留一份附录 D：合并时列出各片段实际使用的模型；各片段模型不同则逐条列出');
    L.push('- 合并后按原提示词第 7 节自检清单逐条检查');
    L.push('');
    if (refs.length) { L.push('需要以附件提供的源脚本：' + refs.map(r => r.name).join('、')); L.push(''); }
    L.push('场景：' + scenario.name + '（' + sc.id + '）；篇幅倾向：' + DEPTH_LABEL[scenario.depth] + '。');
    L.push('本次覆盖：' + (ovKeys && ovKeys.length ? ovKeys.map(k => OV_LABELS[k] || k).join('、') : '无（全部用场景默认）') + '（各分片相同，合并时只保留这一行说明即可）。');
    L.push('');
    return L.join('\n');
  }

  return {
    SCENARIO_SCHEMA, CONFIG_SCHEMA, SCRIPT_SCHEMA, DEFAULT_MAX_CHARS, EMBED_EXTS, DEPTH_LABEL, NOTES_LABEL, DEPTH_RULE,
    POLICY_KEYS, OV_LABELS,
    stampNow, sanitizeSegment, extOf, detectSourceMode, decodeEnt, htmlToMarkdown, splitByHeadings, hardSplit,
    normalizeScenario, outputBaseName, cSpec, buildPrompt, normalizeText
  };
});
