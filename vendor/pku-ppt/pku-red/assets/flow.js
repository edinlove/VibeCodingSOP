/* VCSOP 2026-12-30：无 AI、真实 DOM 测量、固定 1280×720 的 PKU 红排版。
 * 不按观点数量选卡片布局；标题、正文、列表和表格都进入同一块流。
 * 仅流式引擎的新建交付物使用此运行时；旧 PKU 交付物仍使用原 runtime。
 */
(function () {
  'use strict';
  const NS = window.PKUFlow = window.PKUFlow || {};
  const W = 1280, H = 720, PAD_X = 48, PAD_TOP = 36, PAD_BOTTOM = 30;
  const CONTENT_W = W - PAD_X * 2;
  const BOTTOM = H - PAD_BOTTOM;
  const FOOTER_H = 28;
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]);
  const el = (tag, cls) => { const n = document.createElement(tag); if (cls) n.className = cls; return n; };
  function html(tag, cls, value) { const n = el(tag, cls); n.innerHTML = value || ''; return n; }
  let measureHost, measureBody, headerHost;
  function prepare() {
    // 保留 slide 的字体/字距，显式改成内容高度；测量节点不能直接挂到 deck-stage。
    measureHost = el('div', 'slide flow-page flow-measure');
    measureHost.style.cssText = 'position:fixed;left:-20000px;top:0;width:' + W + 'px;height:' + H + 'px;font-family:Microsoft YaHei,PingFang SC,sans-serif;font-size:29.333333px;line-height:1.6;';
    measureHost.style.fontFamily = getComputedStyle(document.body).fontFamily;
    measureBody = el('div', 'flow-body'); measureBody.style.width = CONTENT_W + 'px'; measureHost.appendChild(measureBody);
    headerHost = el('div', 'slide flow-page flow-measure');
    headerHost.style.cssText = measureHost.style.cssText;
    headerHost.style.fontFamily = measureHost.style.fontFamily;
    headerHost.style.height = 'auto'; headerHost.style.minHeight = '0';
    document.body.append(measureHost, headerHost);
  }
  function makeBlock(b, text, fragment) {
    const n = el('div', 'flow-block flow-' + b.type);
    const id = b.id; n.dataset.flowBlock = id;
    if (fragment != null) n.dataset.flowFragment = String(fragment);
    if (b.type === 'toc') n.classList.add('flow-toc-item');
    if (b.type === 'heading') { n.classList.add('flow-heading'); n.innerHTML = fragment == null ? b.html : esc(text); }
    else if (b.type === 'list') {
      n.style.setProperty('--flow-depth', b.depth || 0);
      const m = el('span', 'flow-marker'); m.textContent = b.task ? (b.checked ? '[✓]' : '[ ]') : (b.ordered ? String(b.number || 1) + '.' : '•');
      const v = html('div', 'flow-list-text', fragment == null ? b.html : esc(text)); n.append(m, v);
    } else if (b.type === 'code') {
      n.classList.add('flow-code'); const label = el('div', 'flow-code-label'); label.textContent = b.lang ? b.lang : '代码';
      n.append(label, html('pre', '', fragment == null ? b.html : esc(text)));
    } else if (b.type === 'table-head') { n.textContent = b.headers.map(h => h.text).join('  |  '); }
    else if (b.type === 'record') {
      n.classList.add('flow-record-row');
      if (fragment == null) n.innerHTML = b.html;
      else {
        const key = el('span', 'flow-record-key'); key.textContent = b.label || '表格';
        const value = el('span', 'flow-record-value'); value.textContent = text;
        const row = el('div', 'flow-record'); row.append(key, value); n.append(row);
      }
    }
    else n.innerHTML = fragment == null ? b.html : esc(text);
    if (b.quote) n.classList.add('flow-quote');
    return n;
  }
  function contentHeight(node) {
    measureBody.innerHTML = ''; measureBody.appendChild(node);
    return measureBody.getBoundingClientRect().height || measureBody.scrollHeight;
  }
  function makeHeader(page, cont) {
    const h = el('div', 'flow-header');
    h.append(html('div', 'flow-crumb', esc(page.crumb || '') + (cont ? ' <span class="flow-continuation">（续）</span>' : '')));
    h.append(html('h1', 'flow-title', page.titleHtml != null ? page.titleHtml : esc(page.title || '')));
    h.append(el('div', 'flow-rule'));
    return h;
  }
  function makePage(page, cont) {
    const n = el('section', 'slide flow-page ' + (page.kind === 'cover' ? 'flow-cover' : page.kind === 'section' ? 'flow-section' : page.kind === 'toc' ? 'flow-toc' : 'flow-content'));
    n.style.setProperty('--flow-depth', '0');
    const inner = el('div', 'flow-inner');
    if (page.kind === 'cover' || page.kind === 'section') {
      const header = el('div', 'flow-header');
      if (page.crumb) header.append(html('div', 'flow-crumb', esc(page.crumb) + (cont ? '（续）' : '')));
      header.append(html('h1', 'flow-title', page.titleHtml != null ? page.titleHtml : esc(page.title || '')));
      inner.append(header);
    } else inner.append(makeHeader(page, cont));
    const body = el('div', 'flow-body'); inner.append(body);
    const footer = el('div', 'flow-footer'); footer.innerHTML = '<span>VCSOP · PKU 红 · 流式版式</span><span class="flow-page-no"></span>';
    inner.append(footer); n.append(inner);
    return { node: n, body: body, footer: footer, page: page, kind: page.kind, title: page.title, titleHtml: page.titleHtml, crumb: page.crumb, cont: cont, height: 0, avail: 0 };
  }
  function available(p) {
    headerHost.innerHTML = '';
    const inner = el('div', 'flow-inner'); headerHost.append(inner);
    if (p.kind === 'cover' || p.kind === 'section') {
      const header = el('div', 'flow-header');
      header.append(html('h1', 'flow-title', p.titleHtml != null ? p.titleHtml : esc(p.title || '')));
      inner.append(header);
    } else inner.append(makeHeader(p, !!p.cont));
    const h = inner.firstChild.getBoundingClientRect().height + (p.kind === 'cover' || p.kind === 'section' ? 42 : 20);
    return BOTTOM - PAD_TOP - FOOTER_H - 18 - h;
  }
  function cloneBlock(b, text, fragment) { const n = makeBlock(b, text, fragment); return { node: n, height: contentHeight(n), text: text == null ? b.text : text, block: b, fragment: fragment }; }
  function fitTitle(page, text, maxH, cls) {
    const host = el('div', 'slide flow-page ' + (cls || 'flow-content'));
    host.style.cssText = 'position:fixed;left:-20000px;top:0;width:' + W + 'px;height:auto;min-height:0;';
    const inner = el('div', 'flow-inner'); const header = el('div', 'flow-header'); const title = el('h1', 'flow-title'); title.textContent = text; header.append(title); inner.append(header); host.append(inner);
    document.body.append(host);
    function fits(s) { title.textContent = s; return title.getBoundingClientRect().height <= maxH; }
    if (fits(text)) { host.remove(); return [text]; }
    const parts = units(text); const out = []; let part = '';
    for (const unit of parts) {
      const next = part + unit;
      if (part && !fits(next)) { out.push(part); part = unit; }
      else if (!fits(next)) {
        for (const g of Array.from(unit)) {
          if (part && !fits(part + g)) { out.push(part); part = g; }
          else part += g;
        }
      } else part = next;
    }
    if (part) out.push(part); host.remove(); return out;
  }
  function units(text) {
    const t = String(text || '');
    if (!t) return [];
    const chunks = t.match(/[^\n。！？!?；;：:]+[。！？!?；;：:]?|\n+|\s+/gu) || [t];
    const out = [];
    for (const chunk of chunks) {
      if (chunk.length <= 160) { out.push(chunk); continue; }
      // 超长英文 URL / 无标点串按字素切分；不删字、不缩字号。
      for (let i = 0; i < chunk.length;) {
        const part = Array.from(chunk.slice(i)).slice(0, 80).join('');
        out.push(part); i += part.length;
      }
    }
    return out;
  }
  function chunksOf(b) {
    let text = String(b.text || '');
    if (b.type === 'table-head') return [{ text: '', frag: 0 }];
    if (b.type === 'code') {
      const lines = text.match(/[^\n]*\n|[^\n]+$/gu) || [];
      const chunks = []; let part = '';
      const emit = () => { if (part.length) { chunks.push({ text: part, frag: chunks.length }); part = ''; } };
      lines.forEach(line => {
        const chars = Array.from(line), segments = [];
        for (let i = 0; i < chars.length; i += 160) segments.push(chars.slice(i, i + 160).join(''));
        if (!segments.length) segments.push('');
        segments.forEach(seg => {
          if (part.length + seg.length > 180) emit();
          part += seg;
          if (seg.length >= 160) emit();
        });
      });
      emit(); return chunks.length ? chunks : [{ text: '', frag: 0 }];
    }
    const out = []; let part = '';
    units(text).forEach(unit => {
      if (part && (part + unit).length > 240) { out.push(part); part = unit; }
      else part += unit;
    });
    if (part) out.push(part);
    return out.length ? out.map((text, frag) => ({ text, frag })) : [{ text: '', frag: 0 }];
  }
  // 每轮都让搜索上界向 start 收敛；不允许 lo 在原地重复。
  function* fragments(b, maxH, parentFrag, currentText) {
    const fullText = String(b.text || '');
    const valueText = b.type === 'record' ? fullText.slice(String(b.label || '表格').length + 1) : fullText;
    const source = Object.assign({}, b, { text: currentText == null ? valueText : currentText });
    const parts = chunksOf(source); let start = 0;
    while (start < parts.length) {
      let lo = start, hi = parts.length, best = -1;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        const text = parts.slice(start, mid).map(p => p.text).join('');
        if (contentHeight(makeBlock(source, text, start)) <= maxH) { best = mid; lo = mid + 1; }
        else hi = mid - 1;
      }
      if (best < 0) {
        const chars = Array.from(parts[start].text);
        if (chars.length > 1) {
          const half = Math.ceil(chars.length / 2);
          parts.splice(start, 1, { text: chars.slice(0, half).join(''), frag: start + .1 }, { text: chars.slice(half).join(''), frag: start + .2 });
          continue;
        }
        best = start + 1;
      }
      yield parts.slice(start, best).map((p, i) => cloneBlock(source, p.text, parentFrag == null ? start + i : String(parentFrag) + '.' + (start + i)));
      start = best;
    }
  }
  function pageShell(title, crumb, kind) { return makePage({ kind: kind || 'content', title, titleHtml: esc(title), crumb }, false); }
  async function run(doc) {
    prepare();
    if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 4000))]);
    const pages = [], diagnostics = [], unplaced = [];
    let errors = 0;
    function finalize(p) { if (p.body.children.length || p.kind === 'cover' || p.kind === 'section' || p.kind === 'toc') pages.push(p); }
    // 封面：只额外占一页，不把源文中的 H1 当章节，不改标题措辞。
    const coverTitle = doc.displayTitle || doc.title;
    const coverParts = fitTitle({ kind: 'cover', title: coverTitle, titleHtml: esc(coverTitle) }, coverTitle, 250, 'flow-cover');
    for (let i = 0; i < coverParts.length; i++) {
      const part = coverParts[i];
      const p = makePage({ kind: 'cover', title: part, titleHtml: esc(part), crumb: i ? '封面' : '' }, i > 0);
      p.avail = available(p); p.height = 0;
      finalize(p);
      if (i !== coverParts.length - 1) continue;
      let current = p, queue = doc.front.map(b => ({ block: b, text: b.text, fragment: 0, whole: true }));
      const newCoverPage = () => { const cont = makePage({ kind: 'cover', title: '封面（续）', titleHtml: '封面（续）', crumb: '封面' }, true); cont.avail = available(cont); cont.height = 0; pages.push(cont); return cont; };
      while (queue.length) {
        const pending = queue.shift();
        const item = cloneBlock(pending.block, pending.text, pending.fragment);
        if (item.height <= current.avail && current.height + item.height <= current.avail) {
          current.body.append(item.node); current.height += item.height + 18; continue;
        }
        if (current.body.children.length) { current = newCoverPage(); queue.unshift(pending); continue; }
        if (pending.whole && item.height > current.avail) {
          const pieces = chunksOf(pending.block);
          queue = pieces.map(piece => ({ block: pending.block, text: piece.text, fragment: piece.frag, whole: false })).concat(queue);
          continue;
        }
        // 一个完整字素仍不装下时保留全部内容并报告，不静默删块。
        current.body.append(item.node); current.height += item.height + 18;
        if (current.height > current.avail) { errors++; unplaced.push({ id: pending.block.id, overflowPx: current.height - current.avail, page: pages.indexOf(current) + 1 }); }
        current = newCoverPage();
      }
    }
    // 目录：标题超过一个画布时继续分页，不缩字，不裁切。
    if (doc.chapters.length) {
      let p = pageShell('目录', 'CONTENTS', 'toc');
      p.avail = available(p);
      const entries = doc.chapters.map((c, i) => ({ type: 'toc', id: 'toc' + i, text: c.title, html: '<span class="flow-toc-number">' + String(i + 1).padStart(2, '0') + '</span><span>' + c.html + '</span>' }));
      let queue = entries.map(b => cloneBlock(b));
      while (queue.length) {
        const item = queue.shift();
        if (item.height <= p.avail && p.height + item.height <= p.avail) { p.body.append(item.node); p.height += item.height + 18; continue; }
        if (p.body.children.length) { finalize(p); p = makePage({ kind: 'toc', title: '目录', titleHtml: '目录', crumb: 'CONTENTS' }, true); p.avail = available(p); queue.unshift(item.block); continue; }
        const parts = Array.from(fragments(item.block, p.avail)); const first = parts.shift() || [];
        first.forEach(f => { p.body.append(f.node); p.height += f.height + 18; });
        finalize(p); p = makePage({ kind: 'toc', title: '目录', titleHtml: '目录', crumb: 'CONTENTS' }, true); p.avail = available(p); queue = parts.flat().concat(queue);
      }
      finalize(p);
    }
    const groups = [];
    if (doc.intro && doc.intro.blocks.length) groups.push({ chapter: doc.intro, page: { title: '正文', html: '正文' }, direct: true, blocks: doc.intro.blocks });
    doc.chapters.forEach(c => {
      const divider = makePage({ kind: 'section', title: c.title, titleHtml: c.html, crumb: '第 ' + String(doc.chapters.indexOf(c) + 1).padStart(2, '0') + ' 章' }, false);
      pages.push(divider);
      const direct = c.blocks.filter(b => !b.blocks);
      if (direct.length) groups.push({ chapter: c, page: { title: c.title, html: c.html }, direct: true, blocks: direct });
      c.blocks.filter(b => b.blocks).forEach(pg => groups.push({ chapter: c, page: pg, direct: false, blocks: pg.blocks }));
    });
    for (const g of groups) {
      let p = pageShell(g.page.title, g.chapter.title, 'content');
      p.titleHtml = g.page.html; p.avail = available(p);
      if (!Array.isArray(g.blocks)) throw new Error('流式正文分组缺少 blocks 数组，请保留此诊断用于定位：' + g.page.title);
      let queue = g.blocks.map(b => cloneBlock(b));
      let pageIterations = 0;
      while (queue.length) {
        if (++pageIterations > 10000) throw new Error('排版循环超过安全上限，请保留此诊断用于定位：' + g.page.title);
        const item = queue.shift();
        if (item.height <= p.avail && p.body.children.length && p.height + item.height > p.avail) {
          finalize(p); p = makePage({ kind: 'content', title: g.page.title, titleHtml: g.page.html, crumb: g.chapter.title }, true); p.avail = available(p);
        }
        if (item.height <= p.avail && (!p.body.children.length || p.height + item.height <= p.avail)) {
          if (p.body.children.length && p.height + item.height > p.avail) { finalize(p); p = makePage({ kind: 'content', title: g.page.title, titleHtml: g.page.html, crumb: g.chapter.title }, true); p.avail = available(p); }
          p.body.append(item.node); p.height += item.height + 18;
          continue;
        }
        if (p.body.children.length) {
          finalize(p); p = makePage({ kind: 'content', title: g.page.title, titleHtml: g.page.html, crumb: g.chapter.title }, true); p.avail = available(p);
          queue.unshift(item); continue; // 换页不能丢弃尚未落页的超长块。
        }
        const parts = Array.from(fragments(item.block, p.avail, item.fragment, item.fragment == null ? undefined : item.text));
        if (!parts.length) {
          errors++; unplaced.push({ id: item.block.id, reason: 'empty-fragments', textLength: String(item.block.text || '').length });
          p.body.append(item.node); p.height += item.height + 18;
          finalize(p); p = makePage({ kind: 'content', title: g.page.title, titleHtml: g.page.html, crumb: g.chapter.title }, true); p.avail = available(p);
          continue;
        }
        const first = parts.shift();
        first.forEach(f => { p.body.append(f.node); p.height += f.height + 18; });
        if (p.height > p.avail + .01) { errors++; unplaced.push({ id: item.block.id, overflowPx: p.height - p.avail }); }
        finalize(p); p = makePage({ kind: 'content', title: g.page.title, titleHtml: g.page.html, crumb: g.chapter.title }, true); p.avail = available(p);
        const rest = parts.flat(); if (rest.length) queue = rest.concat(queue);
      }
      finalize(p);
    }
    if (!pages.length) pages.push(pageShell('演示为空', 'VCSOP'));
    const expectedIds = new Set();
    doc.front.forEach(b => expectedIds.add(b.id));
    if (doc.intro) doc.intro.blocks.forEach(b => expectedIds.add(b.id));
    doc.chapters.forEach(c => c.blocks.forEach(b => {
      if (b.blocks) b.blocks.forEach(n => { if (n.type !== 'heading') expectedIds.add(n.id); });
      else if (b.type !== 'heading') expectedIds.add(b.id);
    }));
    const placedIds = new Set(pages.flatMap(p => Array.from(p.node.querySelectorAll('.flow-block[data-flow-block]'))).map(n => n.dataset.flowBlock));
    const missingBlocks = Array.from(expectedIds).filter(id => !placedIds.has(id));
    if (missingBlocks.length) errors += missingBlocks.length;
    // 按块重拼实际 DOM 文字；续页重复键名/代码标签不参与完整性计算。
    const expectedText = new Map();
    const expectedType = new Map();
    const collectExpected = b => {
      if (b.blocks) { b.blocks.forEach(collectExpected); return; }
      if (b.type === 'heading') return; // H3 文字由页面标题呈现，不是丢失正文块。
      expectedType.set(b.id, b.type);
      expectedText.set(b.id, b.type === 'record' ? String(b.text || '').slice(String(b.label || '表格').length + 1) : String(b.text || ''));
    };
    doc.front.forEach(collectExpected);
    if (doc.intro) collectExpected(doc.intro);
    doc.chapters.forEach(collectExpected);
    const actualText = new Map(), fontViolations = [];
    const bodyPx = parseFloat(getComputedStyle(document.body).getPropertyValue('--flow-body')) || 88 / 3;
    pages.forEach(p => p.node.querySelectorAll('.flow-block[data-flow-block]').forEach(n => {
      const id = n.dataset.flowBlock;
      let text;
      if (n.classList.contains('flow-record-row')) { const value = n.querySelector('.flow-record-value'); text = value ? value.textContent : ''; }
      else if (n.classList.contains('flow-code')) { const pre = n.querySelector('pre'); text = pre ? pre.textContent : ''; }
      else if (n.classList.contains('flow-list')) { const value = n.querySelector('.flow-list-text'); text = value ? value.textContent : ''; }
      else text = n.textContent;
      actualText.set(id, (actualText.get(id) || '') + text);
      if (p.page.kind === 'content' || p.page.kind === 'toc') {
        const own = n.classList.contains('flow-toc-item') ? 30 : n.classList.contains('flow-code') ? 22 : n.classList.contains('flow-heading') ? 30 : n.classList.contains('flow-tablehead') ? 24 : bodyPx;
        if (Math.abs(parseFloat(getComputedStyle(n).fontSize) - own) > .1) fontViolations.push({ id, expected: own, actual: getComputedStyle(n).fontSize });
        n.querySelectorAll('.flow-record-value').forEach(v => {
          if (Math.abs(parseFloat(getComputedStyle(v).fontSize) - bodyPx) > .1) fontViolations.push({ id, expected: bodyPx, actual: getComputedStyle(v).fontSize });
        });
      }
    }));
    const integrityFailures = [];
    expectedText.forEach((expected, id) => {
      let actual = actualText.get(id) || '';
      if (expectedType.get(id) === 'table-head') actual = actual.replace(/\s+/g, ' ');
      if (actual !== expected) integrityFailures.push({ id, expectedCharacters: expected.length, placedCharacters: actual.length });
    });
    errors += integrityFailures.length + fontViolations.length;
    const fragmentedBlocks = Array.from(new Set(pages.flatMap(p => Array.from(p.node.querySelectorAll('.flow-block[data-flow-fragment]'))).map(n => n.dataset.flowBlock)));
    let maxOccupancy = 0;
    const horizontalOverflow = [];
    // deck-stage 会按视口缩放；不能拿缩放后的 rect 与 1280×720 常量比较。
    const verifyHost = el('div');
    verifyHost.style.cssText = 'position:fixed;left:-20000px;top:0;width:' + W + 'px;height:' + H + 'px;overflow:hidden;';
    document.body.append(verifyHost);
    pages.forEach(p => verifyHost.append(p.node));
    pages.forEach((p, i) => {
      p.node.dataset.screenLabel = String(i + 1).padStart(2, '0') + ' ' + (p.page.title || '封面');
      p.node.dataset.flowPage = p.kind || 'content';
      p.node.dataset.flowReady = 'true';
      p.footer.querySelector('.flow-page-no').textContent = String(i + 1) + ' / ' + pages.length;
      const bodyRect = p.body.getBoundingClientRect(), footerRect = p.footer.getBoundingClientRect();
      const occupied = Math.max(0, p.body.scrollHeight, bodyRect.height);
      const bottom = bodyRect.top + occupied;
      const ratio = p.avail > 0 ? occupied / p.avail : 0;
      maxOccupancy = Math.max(maxOccupancy, ratio);
      p.node.dataset.flowOverflow = 'false';
      if (occupied > p.avail + .5 || bottom > footerRect.top - 12 + .5) {
        errors++; p.node.dataset.flowOverflow = 'true';
        diagnostics.push({ page: i + 1, code: 'body-overflow', occupiedPx: occupied, availablePx: p.avail, footerGapPx: footerRect.top - bottom });
      }
      p.node.dataset.flowOccupancy = ratio.toFixed(4);
      // 长单词、URL、代码行必须自动折行，不能因 overflow:hidden 静默横向截断。
      const horizontalNodes = [p.crumb, p.title].concat(Array.from(p.body.querySelectorAll('.flow-block, .flow-code pre, .flow-record-value, .flow-list-text')));
      horizontalNodes.forEach(n => {
        if (!n || !n.isConnected || !n.getClientRects().length) return;
        const rect = n.getBoundingClientRect();
        const block = /^(block|list-item|table|flow-root|grid|flex)$/.test(getComputedStyle(n).display);
        const visible = rect.width > .5 && rect.height > .5;
        // 行内 span 的 clientWidth 为 0；其容器块已检查 scrollWidth，不能拿自身 0 宽误报。
        if ((block && n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 1) || (visible && (rect.right > bodyRect.right + 1 || rect.left < bodyRect.left - 1))) {
          horizontalOverflow.push({ page: i + 1, id: n.dataset.flowBlock || n.className, clientWidth: n.clientWidth, scrollWidth: n.scrollWidth, left: rect.left, right: rect.right, bodyLeft: bodyRect.left, bodyRight: bodyRect.right });
          p.node.dataset.flowOverflow = 'true';
        }
      });
    });
    pages.forEach(p => p.node.remove());
    verifyHost.remove();
    measureHost.remove(); headerHost.remove();
    const report = { schema: 'vcsop-flow-layout-report/1', width: W, height: H, sourceSha256: doc.source && doc.source.sha256, pages: pages.length, contentPages: pages.filter(p => p.page.kind === 'content').length, bodyPx, codePx: 22, lineHeightPx: bodyPx * 1.6, maxOccupancy, missingBlocks, overflowPages: diagnostics.length + unplaced.length + missingBlocks.length + integrityFailures.length + fontViolations.length + horizontalOverflow.length, integrityFailures, fontViolations, horizontalOverflow: horizontalOverflow.slice(0, 100), fragmentedBlocks, unplaced, diagnostics: diagnostics.slice(0, 100), underfullPages: pages.filter(p => Number(p.node.dataset.flowOccupancy) < .3 && p.page.kind === 'content').length, fontFamily: getComputedStyle(document.body).fontFamily };
    NS.report = report; window.__VCSOP_FLOW_REPORT__ = report;
    const tag = html('script', '', JSON.stringify(report)); tag.id = 'flow-layout-report'; tag.type = 'application/json'; document.head.append(tag);
    return pages.map(p => p.node);
  }
  async function render(deck, stage) {
    try {
      const doc = deck || window.__PKU_FLOW_INLINE || await (await fetch('data/flow.json')).json();
      const pages = await run(doc);
      stage.innerHTML = ''; pages.forEach(n => stage.append(n));
      return pages;
    } catch (error) {
      const report = { schema: 'vcsop-flow-layout-report/1', width: W, height: H, status: 'error', message: String(error && error.stack || error), pages: 0, overflowPages: 1, missingBlocks: [] };
      NS.report = report; window.__VCSOP_FLOW_REPORT__ = report;
      const tag = html('script', '', JSON.stringify(report)); tag.id = 'flow-layout-report'; tag.type = 'application/json'; document.head.append(tag);
      const section = el('section', 'slide flow-page');
      section.innerHTML = '<div class="flow-inner"><div class="flow-header"><h1 class="flow-title">排版诊断</h1></div><div class="flow-body"><p class="flow-block"></p></div></div>';
      section.querySelector('.flow-block').textContent = '流式版式未生成：' + String(error && error.message || error) + '。原 Markdown 未修改，请保留此错误信息用于诊断。';
      stage.innerHTML = ''; stage.append(section);
      return [section];
    }
  }
  NS.render = render; NS.run = run;
  // 新交付物额外加载 flow.js：复用原模板的异步启动、导航和打印入口，
  // 不修改旧 runtime；没有流式文档的旧交付物不会加载本脚本。
  if (window.PKU) window.PKU.render = function (_deck, stage) { return render(null, stage); };
})();
