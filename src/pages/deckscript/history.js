// 2026-12-28 第 12 批（3.4）：DeckScript 页签 ②“生成记录”（第 13 批前移到 ③ 场景库之前）。
// 数据：<数据目录>/vcsop/deckscript/history/（runs / b / c / llm），与 Prompt → HistoryLog（vcsop/historylog/）分开（Q15）。
// 三个视图：按生成（默认，一行 = 一次 b 生成，含 c 状态）/ 按文件（b 提示词、c 内容）/ 调用记录（deck-c 调用记录）。
// 预览：元信息行 + 文件页签（part 1..N / 合并 / c）+ Markdown（复用 editor.js renderMarkdown）+ 目录；分页按可用高度（同 HistoryLog ROW_H）。
// 操作：复制全文 / 作为源 a 再生成 / 复用本次配置 / 保存 c.md（未保存时）/ 打开所在文件夹（Q19 B：不加“在 Slide 页编译”）/ 移到 backups（Q13 两次确认）。
// 2026-12-28 第 14+15 批（Q1 A / Q7 A）：c.html（HTML 单文件，手机阅读）页签（沙箱 iframe，手机 390 / 面板宽度）；“生成 HTML”把历史 c.md 转成 HTML。
import { S, $, esc, toast, readJson, postJson, copyText, baseName, fmtSize } from './state.js';
import { renderMarkdown, renderToc, applyRunConfig, useAsSource } from './editor.js';

const ROW_H = 26;          // 与 .dsh-row 固定行高一致
const BODY_PAD = 8;        // .dsh-list 上下 padding
const NEW_MS = 60000;      // 新记录 60 秒“新”标记
const H = {
  inited: false, view: 'runs', page: 1, pageSize: 30, total: 0, totalPages: 1, items: [], now: Date.now(), seq: 0,
  sel: null, run: null, cHtml: null, rendering: false, runReq: null, tabs: [], tabIdx: 0, cText: null, cTextReq: null, meta: { sha: '', tip: '' },
  text: '', textName: '', newTimer: 0, searchT: 0, resizeT: 0
};
const v = id => { const el = $(id); return el ? String(el.value || '').trim() : ''; };
function fmtTime(ts) {
  if (!ts) return '-';
  const d = new Date(Number(ts)); if (isNaN(d.getTime())) return '-';
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
function fmtCount(n) { n = Number(n) || 0; return n >= 10000 ? (n / 10000).toFixed(1) + ' 万字' : n + ' 字'; }
function calcPageSize() {
  const body = $('dshList');
  const h = body ? body.clientHeight : 0;
  return Math.max(1, Math.floor((h - BODY_PAD) / ROW_H));
}
function itemKey(it) {
  if (!it) return '';
  if (H.view === 'runs') return 'run:' + it.id;
  return it.kind + ':' + (it.rel || (it.runId + '/' + it.name));
}
function itemDir(it) {
  if (!it) return '';
  if (it.absDir) return it.absDir;
  if (H.view === 'runs' && H.dirs) return H.dirs.b;
  return '';
}
function modelText(it) {
  if (!it) return '';
  const req = it.requestedModel || '-', act = it.actualModel || '';
  return req + (act ? ' → ' + act : '');
}
const CTASK_LABELS = { queued: '排队中', running: '生成中', done: '已完成', error: '失败', cancelled: '已取消', interrupted: '已中断' };
function cStatusTag(st, task) {
  if (st === 'saved') return '<span class="dsh-tag c" title="c 已保存（deckscript/history/c/）">已保存 c</span>';
  if (st === 'unsaved') return '<span class="dsh-tag unsaved" title="c 已生成但还没保存：可在右侧“保存 c.md”写入 deckscript/history/c/">未保存 c</span>';
  if (CTASK_LABELS[st]) return '<span class="dsh-tag dsl-b-' + esc(st) + '" title="' + esc((task && task.error) || ('实时任务：' + CTASK_LABELS[st]) + '（在② 实时生成中查看）') + '">' + esc(CTASK_LABELS[st]) + '</span>';
  return '<span class="dsh-tag plain" title="这次生成还没有调用大模型生成 c">未生成 c</span>';
}
function newTag(it) { return (it && it.time && H.now - it.time < NEW_MS) ? '<span class="dsh-tag new" title="60 秒内的新记录">新</span>' : ''; }

// ---------- 列表 ----------
function viewTitle() { return H.view === 'runs' ? '按生成' : H.view === 'files' ? '按文件' : '调用记录'; }
function rowHtml(it, key) {
  const on = H.sel === key ? ' is-on' : '';
  const isNew = it.time && H.now - it.time < NEW_MS;
  const t = '<span class="dsh-time">' + esc(fmtTime(it.time)) + '</span>';
  if (H.view === 'runs') {
    const src = it.sourceFirst ? (it.sourceFirst + (it.sourceCount > 1 ? ' 等 ' + it.sourceCount + ' 份' : '')) : '（无源文件）';
    const b = it.parts > 1 ? ('part ' + it.parts + (it.hasAssemble ? ' + 合并' : '')) : (it.bCount ? it.bCount + ' 份' : '0 份');
    return '<div class="dsh-row' + on + (isNew ? ' is-new' : '') + '" data-key="' + esc(key) + '" title="' + esc((it.scenarioName || '自定义') + '\n源文件：' + src + '\nb 文件 ' + it.bCount + ' 个 · ' + fmtCount(it.bChars) + '\n本次覆盖 ' + it.ovCount + ' 项' + (it.ovCount ? '：' + it.ovLabels.join('、') : '') + '\n记录：' + it.id + (it.cTask ? '\n实时任务：' + (CTASK_LABELS[it.cTask.status] || it.cTask.status) + ' · ' + it.cTask.id + (it.cTask.error ? '\n' + it.cTask.error : '') : '')) + '">' + t +
      '<span class="dsh-tag ' + (it.scenarioId ? 'b' : 'plain') + '">' + esc(it.scenarioName || '自定义') + '</span>' +
      '<span class="dsh-name">' + esc(src) + '</span>' + newTag(it) +
      '<span class="dsh-tag plain" title="b 文件">' + esc(b) + '</span>' +
      '<span class="dsh-sub' + (it.ovCount ? ' is-on' : '') + '" title="本次覆盖（只作用于这次生成）">' + (it.ovCount ? '覆盖 ' + it.ovCount : '无覆盖') + '</span>' +
      cStatusTag(it.cStatus, it.cTask) + '</div>';
  }
  if (H.view === 'files') {
    const isHtml = it.kind === 'c-html';
    const tag = isHtml ? '<span class="dsh-tag c" title="c.md 的 HTML 单文件（手机阅读）">HTML 单文件</span>' : it.kind === 'c' ? '<span class="dsh-tag c">c 内容（AI 生成）</span>' : '<span class="dsh-tag b">b 提示词</span>';
    const sub = isHtml ? ('手机阅读 · ' + fmtSize(it.bytes || it.chars || 0)) : it.kind === 'c' ? ((it.account || '未保存') + (it.saved ? '' : '（未保存）')) : ((it.scenarioName || '自定义') + (it.part ? ' · part ' + it.part + '/' + it.parts : it.assemble ? ' · 合并指令' : ''));
    return '<div class="dsh-row' + on + (isNew ? ' is-new' : '') + '" data-key="' + esc(key) + '" title="' + esc(it.name + '\n' + (it.rel || '') + '\n' + (it.kind === 'c' ? '模型：' + modelText(it) + '\n' : '') + fmtCount(it.chars) + ' · ' + fmtTime(it.time)) + '">' + t + tag +
      '<span class="dsh-name">' + esc(it.name) + '</span>' + newTag(it) +
      '<span class="dsh-sub">' + esc(sub) + '</span><span class="dsh-sub" title="' + (isHtml ? '文件大小' : '字符数') + '">' + esc(isHtml ? fmtSize(it.bytes || it.chars || 0) : fmtCount(it.chars)) + '</span></div>';
  }
  const st = String(it.status || '');
  const stCls = /^done/i.test(st) ? 'c' : (/error|fail|timeout/i.test(st) ? 'err' : 'plain');
  return '<div class="dsh-row' + on + (isNew ? ' is-new' : '') + '" data-key="' + esc(key) + '" title="' + esc(it.name + '\n账户：' + (it.account || '-') + '\n模型：' + modelText(it) + '\n状态：' + (st || '-') + '\n' + (it.durationSec || 0) + ' 秒 · 输入 ' + it.inputChars + ' 字 · 输出 ' + it.outputChars + ' 字') + '">' + t +
    '<span class="dsh-tag llm">调用</span><span class="dsh-name">' + esc(it.account || '-') + '</span>' + newTag(it) +
    '<span class="dsh-sub is-on" title="请求 → 实际模型">' + esc(modelText(it)) + '</span>' +
    '<span class="dsh-tag ' + stCls + '">' + esc(st || '-') + '</span><span class="dsh-sub">' + esc((it.durationSec || 0) + ' 秒') + '</span></div>';
}
function renderList() {
  const box = $('dshList');
  $('dshListTitle').textContent = viewTitle();
  $('dshListCount').textContent = H.total + ' 条';
  $('dshCount').textContent = '共 ' + H.total + ' 条' + (H.pageSize && H.total > H.pageSize ? ' · 每页 ' + H.pageSize : '');
  if (!H.items.length) {
    // CDP 发现：筛选条件把全部记录筛掉时也显示“还没有生成记录” → 有筛选时统一“没有匹配的记录”
    const filtered = !!(v('dshType') || v('dshScenario') || v('dshSearch') || v('dshCStatus') || (v('dshRange') && v('dshRange') !== 'all'));
    box.innerHTML = '<div class="opt-placeholder">' + ((H.total || filtered) ? '没有匹配的记录' : (H.view === 'runs' ? '还没有生成记录：在页签① 点“生成Deck（面向对象内容提示词）”后出现' : '没有匹配的记录')) + '</div>';
    return;
  }
  box.innerHTML = H.items.map(it => rowHtml(it, itemKey(it))).join('');
  // 新记录标记到期后重画一次（不重新请求）
  clearTimeout(H.newTimer);
  const pending = H.items.map(it => Number(it.time) || 0).filter(t => t && H.now - t < NEW_MS);
  if (pending.length) H.newTimer = setTimeout(() => { if (!document.hidden) { H.now = Date.now(); renderList(); } }, Math.min.apply(null, pending) + NEW_MS - H.now + 500);
}
function renderPager() {
  const el = $('dshPager');
  const page = H.page, tp = Math.max(1, H.totalPages);
  const cls = (on) => on ? '' : ' is-off';
  const edge = (on) => on ? '' : ' is-off';
  el.innerHTML = '<span>第 ' + page + ' 页</span><span class="dsh-sep">｜</span><span>共 ' + tp + ' 页</span><span class="dsh-sep">｜</span>' +
    '<span class="dsh-page' + cls(page > 1) + '" data-page="' + (page - 1) + '">上一页</span><span class="dsh-sep">｜</span>' +
    '<span class="dsh-page' + cls(page < tp) + '" data-page="' + (page + 1) + '">下一页</span><span class="dsh-sep">｜</span>' +
    '<span class="dsh-page is-edge' + edge(page > 1) + '" data-page="1" title="回到首页">回到首页</span><span class="dsh-sep">｜</span>' +
    '<span class="dsh-page is-edge' + edge(page < tp) + '" data-page="' + tp + '" title="回到尾页">回到尾页</span>';
}
function syncFilterState() {
  const type = $('dshType'), cs = $('dshCStatus');
  if (type) { type.disabled = H.view === 'runs'; type.title = H.view === 'runs' ? '“按生成”视图不区分类型' : '按文件类型筛选'; if (H.view === 'runs') type.value = ''; }
  if (cs) { cs.disabled = H.view === 'llm'; cs.title = H.view === 'llm' ? '调用记录没有 c 状态' : '按 c 的生成 / 保存状态筛选'; if (H.view === 'llm') cs.value = ''; }
  Array.prototype.forEach.call(document.querySelectorAll('#dsPageHistory .dsh-view'), b => {
    const on = b.dataset.view === H.view;
    b.classList.toggle('is-active', on); b.setAttribute('aria-selected', String(on));
  });
}
function fillScenarioFilter(list) {
  const sel = $('dshScenario'); if (!sel) return;
  const cur = sel.value;
  const opts = ['<option value="">全部场景</option>'].concat((list || []).map(s => '<option value="' + esc(s.id) + '">' + esc(s.name || s.id) + '</option>')).join('');
  if (sel.innerHTML !== opts) sel.innerHTML = opts;
  sel.value = cur && (list || []).some(s => s.id === cur) ? cur : '';
}
async function loadList(forceFirst) {
  if (!H.inited) return;
  syncFilterState();
  const seq = ++H.seq;
  const limit = calcPageSize();
  if (forceFirst) H.page = 1;
  H.pageSize = limit;
  const qs = new URLSearchParams({ view: H.view, type: v('dshType'), scenario: v('dshScenario'), cStatus: v('dshCStatus'), range: v('dshRange') || 'all', q: v('dshSearch'), page: String(H.page), limit: String(limit) });
  let d;
  try { d = await readJson('/api/deckscript/history?' + qs.toString()); }
  catch (e) { if (seq === H.seq) $('dshList').innerHTML = '<div class="opt-placeholder deck-error">' + esc('读取生成记录失败：' + (e.message || e)) + '</div>'; return; }
  if (seq !== H.seq) return;
  fillScenarioFilter(d.scenarios);
  if (H.page > d.totalPages) { H.page = d.totalPages; return loadList(); }
  H.items = d.items || []; H.total = d.total || 0; H.totalPages = d.totalPages || 1; H.now = d.now || Date.now();
  renderList(); renderPager();
  const keep = H.sel && H.items.find(it => itemKey(it) === H.sel);
  if (keep) { openItem(keep); return; }
  H.sel = H.items.length ? itemKey(H.items[0]) : null;
  if (H.items.length) openItem(H.items[0], true); else clearPreview('点击左侧记录查看内容');
}
function findItem(key) { return H.items.find(it => itemKey(it) === key) || null; }

// ---------- 预览 ----------
function clearPreview(msg) {
  // 2026-12-28 CDP 发现：原来这里 H.runReq = null，而 openItem 先 ++H.runReq 再 clearPreview → seq 永远 !== null，预览一直“加载中…”
  // 改为递增（让进行中的 openItem 失效）；openItem 在 clearPreview 之后读取 H.runReq 作为自己的 seq。
  H.run = null; H.cHtml = null; H.runReq = (H.runReq || 0) + 1; H.tabs = []; H.tabIdx = 0; H.cText = null; H.cTextReq = null; H.text = ''; H.textName = ''; H.meta = { sha: '', tip: '' };
  $('dshContent').innerHTML = '<div class="opt-placeholder">' + esc(msg || '点击左侧记录查看内容') + '</div>';
  $('dshToc').innerHTML = '';
  $('dshMeta').hidden = true; $('dshFileTabs').hidden = true; $('dshFileTabs').innerHTML = '';
  $('dshPathRow').hidden = true; $('dshPath').textContent = '';
  $('dshPreviewName').textContent = '';
  updateButtons();
}
function runMetaHtml(run, file) {
  const L = [];
  const sc = run.scenario || {};
  L.push('场景：<b>' + esc(sc.name || '自定义') + '</b>' + (sc.id && sc.id !== 'custom' ? '（' + esc(sc.id) + '）' : ''));
  const ov = (run.overrides || []).map(k => (run.ovLabels || {})[k] || k);
  L.push('本次覆盖：' + (ov.length ? '<b>' + ov.length + ' 项</b>（' + esc(ov.join('、')) + '）' : '无'));
  const o = run.options || {};
  L.push('选项：分段上限 ' + (o.maxChars || '-') + ' · JSON 附录 ' + (o.jsonAppendix === false ? '关' : '开') + ' · ' + (o.toolFormat === 'pku' ? 'pku_ppt_try 类' : '通用格式') + (o.copyToExports ? ' · 复制到 exports' : ''));
  L.push('工具：VCSOP ' + esc(run.toolVersion || '未知'));
  L.push('时间：' + esc(fmtTime(Date.parse(run.createdAt) || 0)));
  if (file && file.sha256) L.push('sha256：<span class="dsh-hash" title="' + esc(file.sha256) + '">' + esc(String(file.sha256).slice(0, 8)) + '</span>（' + esc(file.rel || '') + '）');
  const c = run.c;
  if (c) L.push('c：' + esc(((c.account && c.account.name) || '-') + ' · ' + modelText({ requestedModel: c.requestedModel, actualModel: c.actualModel }) + ' · ' + (c.savedFile ? '已保存 ' + c.savedFile : '未保存') + (c.stages > 1 ? ' · ' + c.stages + ' 段' : '')));
  if (run.cTask) {
    const ct = run.cTask;
    L.push('实时生成任务：<b>' + esc(CTASK_LABELS[ct.status] || ct.status) + '</b> · ' + esc(ct.id) + (ct.parentTaskId ? '（续跑自 ' + esc(ct.parentTaskId) + '）' : ''));
    if (ct.error) L.push('任务原因：' + esc(ct.error));
    if (ct.status !== 'done' || !ct.savedFile) L.push('草稿 / 分段 / 保存请在<b>“实时生成任务”</b>中操作；未完成任务不会写入正式 c 或 Slide 脚本列表。');
  }
  // 2026-12-28 第 14+15 批（Q1 A / Q7 A）：HTML 单文件（md 是源，HTML 是本地渲染产物）
  if (c && c.html && c.html.file) {
    const ok = H.cHtml && H.cHtml.rel === c.html.rel;
    L.push('HTML：' + esc(c.html.file) + '（' + (ok ? fmtSize(H.cHtml.bytes || c.html.bytes || 0) : '文件已移走') + ' · 渲染器 ' + esc(c.html.rendererVersion || '?') + ' · 字体 ' + (c.html.font === 'system' ? '系统宋体' : '内嵌思源宋体') + '）');
  } else if (c && c.savedFile) L.push('HTML：未生成（可点上方“生成 HTML”）');
  return L.join('<br>');
}
function renderMeta() {
  const el = $('dshMeta');
  const t = currentTab();
  if (H.run) {
    el.innerHTML = runMetaHtml(H.run, t) + (t && t.note ? '<br>' + esc(t.note) : '');
    el.hidden = false; return;
  }
  if (H.meta.tip) { el.innerHTML = esc(H.meta.tip); el.hidden = false; return; }
  el.hidden = true;
}
function currentTab() { return H.tabs[H.tabIdx] || null; }
function renderTabs() {
  const box = $('dshFileTabs');
  if (!H.tabs.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = H.tabs.map((t, i) => '<button type="button" class="dsh-ftab' + (i === H.tabIdx ? ' is-active' : '') + '" data-idx="' + i + '" title="' + esc(t.label + '（' + (t.kind === 'c-html' ? fmtSize(t.bytes || 0) : t.chars ? fmtCount(t.chars) : t.rel || '') + '）') + '">' + esc(t.label) + '</button>').join('');
}
async function showTab(i) {
  const t = H.tabs[i];
  if (!t) return;
  H.tabIdx = i;
  renderTabs(); renderMeta(); updateButtons();
  const content = $('dshContent'), toc = $('dshToc');
  // 2026-12-28 第 14+15 批（Q1 A）：c.html（HTML 单文件）用沙箱 iframe 预览（allow-scripts，无 same-origin）；可切手机 / 面板宽度
  if (t.kind === 'c-html') {
    const url = '/api/deckscript/history/html?rel=' + encodeURIComponent(t.rel);
    content.classList.add('is-html');
    let w = '390';
    try { w = localStorage.getItem('vcsop.deck.htmlPreviewW') === '0' ? '0' : '390'; } catch (_) { /* 忽略 */ }
    content.innerHTML = '<div class="dsh-html-bar"><span class="ds-muted" title="' + esc(t.rel || '') + '">HTML 单文件 · ' + esc(fmtSize(t.bytes || 0)) + ' · 渲染器 ' + esc(t.renderer || '?') + ' · 字体 ' + (t.font === 'system' ? '系统宋体' : '内嵌思源宋体') + '</span>'
      + '<span class="fw-spacer"></span>'
      + '<button type="button" class="ds-btn" data-w="390" title="按手机宽度（390px，iPhone 尺寸）预览">手机</button>'
      + '<button type="button" class="ds-btn" data-w="0" title="按面板宽度预览">面板</button>'
      + '<a class="ds-btn" href="' + url + '" target="_blank" rel="noopener noreferrer" title="在浏览器新标签页打开（手机上可直接打开保存的 .html 文件）">在新标签打开</a></div>'
      + '<div class="dsh-html-wrap" id="dshHtmlWrap" data-w="' + w + '"><iframe class="dsh-html-frame" id="dshHtmlFrame" sandbox="allow-scripts" referrerpolicy="no-referrer" src="' + url + '" title="HTML 单文件预览"></iframe></div>';
    const wrap = content.querySelector('#dshHtmlWrap');
    const mark = () => { Array.prototype.forEach.call(content.querySelectorAll('.dsh-html-bar button[data-w]'), b => b.classList.toggle('is-on', b.dataset.w === wrap.dataset.w)); };
    Array.prototype.forEach.call(content.querySelectorAll('.dsh-html-bar button[data-w]'), b => b.addEventListener('click', () => {
      wrap.dataset.w = b.dataset.w === '0' ? '0' : '390'; mark();
      try { localStorage.setItem('vcsop.deck.htmlPreviewW', wrap.dataset.w); } catch (_) { /* 忽略 */ }
    }));
    mark();
    toc.innerHTML = '';
    content.scrollTop = 0;
    H.text = ''; H.textName = t.name || '';
    $('dshPreviewName').textContent = (t.label || '') + (t.name ? ' · ' + t.name : '');
    renderMeta(); updateButtons();
    return;
  }
  content.classList.remove('is-html');
  if (t.text == null) {
    content.innerHTML = '<div class="opt-placeholder">加载中…</div>';
    try {
      if (t.kind === 'c' && H.run && (H.run.c || (H.run.cTask && H.run.cTask.status === 'done'))) {
        if (!H.cTextReq) H.cTextReq = readJson('/api/deckscript/history/c?id=' + encodeURIComponent(H.run.id));
        const d = await H.cTextReq; H.cTextReq = null;
        t.text = d.text || ''; t.chars = (d.text || '').length;
        t.note = d.source === 'draft' ? '（完整任务草稿，尚未保存；点上方“去实时生成保存”写入正式 c 与 HTML。草稿不计入“按文件”的正式 c 列表）'
          : d.source === 'record' ? '（未保存：文本来自调用记录 ' + (d.record || '') + ' 的“响应全文”，没有复制到别处）' : '';
        if (d.textTruncated) t.note += '；草稿超过 6 MB，仅显示已截取内容';
      } else {
        const d = await readJson('/api/deckscript/history/text?rel=' + encodeURIComponent(t.rel));
        t.text = d.text || ''; t.chars = t.chars || d.chars;
      }
    } catch (e) {
      t.text = null; t.err = e.message || String(e);
      content.innerHTML = '<div class="opt-placeholder deck-error">' + esc('无法读取：' + t.err) + '</div>';
      toc.innerHTML = ''; return;
    }
  }
  if (currentTab() !== t) return;
  renderMarkdown(content, t.text || '（空）');
  renderToc(content, toc);
  content.scrollTop = 0;
  H.text = t.text || ''; H.textName = t.name || '';
  $('dshPreviewName').textContent = (t.label || '') + (t.name && t.name !== t.label ? ' · ' + t.name : '');
  if (t.note) { const m = $('dshMeta'); m.innerHTML = runMetaHtml(H.run, currentTab()) + '<br>' + esc(t.note); }
  renderMeta();
  updateButtons();
}
async function loadRun(id) {
  return readJson('/api/deckscript/history/run?id=' + encodeURIComponent(id));
}
function ovLabelMap(d) {
  const keys = (d.run && d.run.overrides) || [], labels = d.ovLabels || [];
  return Object.fromEntries(keys.map((k, i) => [k, labels[i] || k]));
}
async function openItem(it, keepTab) {
  const key = itemKey(it);
  H.sel = key;
  Array.prototype.forEach.call($('dshList').querySelectorAll('.dsh-row'), r => r.classList.toggle('is-on', r.dataset.key === key));
  const wantKind = it.kind || (H.view === 'runs' ? 'run' : '');
  const wantName = it.kind ? it.name : '';
  clearPreview('加载中…');
  const seq = H.runReq;
  // CDP 发现：“按生成”的行只有 id 没有 runId（原来 loadRun(it.runId) → 记录不存在：undefined）
  const runId = it.runId || (H.view === 'runs' ? it.id : '');
  // CDP 发现：“按生成”的行没有 kind，原来 wantKind='run' 且 it.runId 不存在 → 误走这里，请求 rel=undefined（403）
  if (H.view === 'llm' || (it.kind && !it.runId)) {
    // 调用记录 / 没有生成记录的 c 文件夹：直接读文件
    H.meta.tip = '文件：' + (it.rel || it.name) + ' · ' + fmtSize(it.chars || 0) + ' · ' + fmtTime(it.time);
    H.tabs = [{ label: it.kind === 'llm' ? '调用记录' : 'c 内容', kind: it.kind, name: it.name, rel: it.rel, chars: it.chars, text: null }];
    renderTabs(); renderMeta(); await showTab(0);
    return;
  }
  let d;
  try { d = await loadRun(runId); } catch (e) {
    if (seq !== H.runReq) return;
    if (it.rel) {
      // 有 c 文件夹但生成记录已不在（早期保存 / 记录被手工移走）：直接读文件
      H.meta.tip = '没有生成记录（文件：' + it.rel + '）';
      H.tabs = [{ label: 'c 内容', kind: it.kind || 'c', name: it.name, rel: it.rel, absDir: it.absDir, chars: it.chars, text: null }];
      renderTabs(); renderMeta(); await showTab(0); return;
    }
    clearPreview('读取生成记录失败：' + (e.message || e)); return;
  }
  if (seq !== H.runReq) return;
  H.run = d.run; H.dirs = d.dirs || null; H.c = d.c || null;
  H.run.ovLabels = ovLabelMap(d);
  H.cHtml = d.cHtml && d.cHtml.exists ? d.cHtml : null;
  H.tabs = (d.files || []).map(f => ({ label: f.part ? 'part ' + f.part + '/' + f.parts : f.assemble ? '合并指令' : 'b 单份', kind: 'b', name: f.name, rel: f.rel, abs: f.abs, absDir: f.absDir, chars: f.chars, sha256: f.sha256, text: f.exists ? f.content : null, missing: !f.exists }));
  if (d.cStatus && d.cStatus !== 'none') H.tabs.push({ label: 'c 内容（AI 生成）', kind: 'c', name: (d.c && d.c.savedFile) ? baseName(d.c.savedFile) : '（未保存）', rel: d.c && d.c.savedFile, abs: d.cAbs || '', absDir: H.dirs && H.dirs.c, chars: (d.c && d.c.savedChars) || 0, text: null });
  // 2026-12-28 第 14+15 批（Q1 A）：c.html（HTML 单文件，手机阅读）页签，紧跟 c
  if (H.cHtml) H.tabs.push({ label: 'c.html（手机阅读）', kind: 'c-html', name: H.cHtml.name, rel: H.cHtml.rel, bytes: H.cHtml.bytes, renderer: H.cHtml.rendererVersion, font: H.cHtml.font, absDir: H.dirs && H.dirs.c, text: null });
  if (!H.tabs.length) { clearPreview('这条生成记录没有 b 文件'); H.run = d.run; H.meta.tip = ''; renderMeta(); return; }
  let idx = 0;
  if (keepTab && it.kind) {
    const k = H.tabs.findIndex(t => t.kind === wantKind && (!wantName || t.name === wantName || (wantKind === 'c' && t.kind === 'c') || (wantKind === 'c-html' && t.kind === 'c-html')));
    if (k >= 0) idx = k;
  } else if (H.view === 'files' && (wantKind === 'c' || wantKind === 'c-html')) {
    const k = H.tabs.findIndex(t => t.kind === wantKind); if (k >= 0) idx = k;
  }
  renderTabs(); renderMeta();
  await showTab(idx);
}
function updateButtons() {
  const t = currentTab();
  const item = findItem(H.sel);
  const cOn = !!(t && (t.kind === 'c' || t.kind === 'c-html'));
  $('dshCopy').disabled = !H.text;
  $('dshCopy').title = H.text ? ('复制当前文件全文（' + fmtCount(H.text.length) + '）') : '没有可复制的内容';
  $('dshAsSource').disabled = !(item && item.kind && (item.kind === 'b' || item.kind === 'c') && item.name && (cOn ? (t.absDir || itemDir(item)) : itemDir(item)));
  const dir = cOn ? ((H.dirs && H.dirs.c) || (item && item.absDir) || '') : (item && item.absDir) || (H.run && H.dirs ? H.dirs.b : '') || '';
  $('dshOpenFolder').disabled = !dir;
  $('dshOpenFolder').title = dir ? ('在运行服务的电脑上打开：' + dir) : '没有可用的文件夹';
  $('dshReuse').disabled = !H.run;
  const cTaskSave = !!(H.run && H.run.cTask && H.run.cTask.status === 'done' && !H.run.cTask.savedFile && !H.run.cTask.truncated && H.run.cTask.finishReason !== 'length');
  const legacySave = !!(H.run && !H.run.cTask && H.run.c && !H.run.c.savedFile && H.c);
  $('dshSaveC').hidden = !((cTaskSave || legacySave) && H.view !== 'llm' && t && t.kind === 'c');
  $('dshSaveC').disabled = $('dshSaveC').hidden;
  $('dshSaveC').textContent = cTaskSave ? '去实时生成保存' : '保存 c.md';
  $('dshSaveC').title = cTaskSave ? '跳转到实时生成并打开该任务；核对完整结果后保存正式 c 与 HTML' : '把未保存 c 文本写入 deckscript/history/c/';
  const live = $('dshTaskLive');
  if (live) { live.hidden = !(H.run && H.run.cTask); live.disabled = live.hidden; live.dataset.id = H.run && H.run.cTask ? H.run.cTask.id : ''; }
  // 2026-12-28 第 14+15 批（Q7 A）：已保存 c.md 但没有 HTML 时，显示“生成 HTML”（历史 c 转换）
  const rh = $('dshRenderHtml');
  if (rh) {
    const can = !!(H.run && H.run.c && H.run.c.savedFile && !(H.cHtml && H.cHtml.rel === (H.run.c.html && H.run.c.html.rel)));
    rh.hidden = !can; rh.disabled = !can || !!H.rendering;
    rh.textContent = H.rendering ? '生成中…' : '生成 HTML';
    rh.title = can ? '为此 c.md 生成 HTML 单文件（手机阅读）：写在同一 c 文件夹，已存在则不覆盖' : '';
  }
  $('dshArchive').disabled = !(H.run && H.run.id);
  $('dshArchive').title = H.run ? ('把记录 ' + H.run.id + ' 及其 b / c 文件夹、调用记录一起移到 backups/deckscript/history/（两次确认，不直接删除）') : '只能移动有生成记录的项目';
}

// ---------- 操作 ----------
function sourceItem() {
  const t = currentTab(), it = findItem(H.sel);
  if (!it || !it.kind || !t) return null;
  const dir = t.absDir || itemDir(it);
  return dir && t.name ? { dir, name: t.name, size: t.chars } : null;
}
async function saveC() {
  if (!H.run || (H.run.c && H.run.c.savedFile)) return;
  if (H.run.cTask) {
    const t = H.run.cTask;
    if (t.truncated || t.finishReason === 'length' || t.status !== 'done') { toast('任务未完整完成：草稿保留，不能正式保存；请到实时生成重试。', 6000); return; }
    window.dispatchEvent(new CustomEvent('ds:open-live', { detail: { id: t.id } }));
    toast('已打开完整任务草稿：确认内容后在右侧点“保存 c.md + c.html 到生成记录”。', 6000);
    return;
  }
  if (!H.run.c) return;
  const btn = $('dshSaveC'); btn.disabled = true; btn.textContent = '保存中…';
  try {
    let text = H.cText;
    if (text == null) { const d = await readJson('/api/deckscript/history/c?id=' + encodeURIComponent(H.run.id)); text = d.text || ''; }
    const c = H.run.c;
    const base = (((H.run.sources || [])[0] || {}).name || '').replace(/\.[^.]+$/, '') || '未命名';
    const r = await postJson('/api/deckscript/output', { kind: 'c', runId: H.run.id, base, content: text,
      meta: { model: c.actualModel, records: c.llmRecords || [], account: c.account, requestedModel: c.requestedModel, status: c.status, stages: c.stages } });
    toast('c.md 已保存：' + r.file.name + ' → ' + r.file.dir + '（Slide 页“输入脚本 c”默认目录即此文件夹）', 7000);
    H.cText = null; H.sel = 'run:' + H.run.id;
    await loadList();
  } catch (e) {
    toast('保存 c.md 失败：' + (e.message || e), 7000);
  } finally {
    btn.textContent = '保存 c.md';
    updateButtons();
  }
}
// 2026-12-28 第 14+15 批（Q7 A）：“为此 c 生成 HTML”——历史已保存 c.md 转为 HTML 单文件（同一 c 文件夹，不覆盖）
async function renderHtml() {
  const run = H.run;
  if (!run || !run.c || !run.c.savedFile || H.rendering) return;
  const id = run.id, keep = H.sel;
  H.rendering = true; updateButtons();
  try {
    const r = await postJson('/api/deckscript/history/render-html', { id });
    const h = r.html || {};
    if (r.existed) toast('HTML 单文件已存在（不覆盖）：' + (h.file || h.name || '') + '\n如需按新渲染器重新生成，请先把它移到 backups。', 7000);
    else toast('已生成 HTML 单文件：' + (h.name || '') + '（' + fmtSize(h.bytes || 0) + '，手机阅读）→ ' + String(h.rel || '').replace(/[^/]+$/, '') + '\nmd 仍是源文件；在 ② 生成记录切到“c.html（手机阅读）”页签可预览。', 8000);
    await loadList();
    const it = findItem(keep) || findItem('run:' + id);
    if (it) {
      await openItem(it);
      const k = H.tabs.findIndex(t => t.kind === 'c-html');
      if (k >= 0) await showTab(k);
    }
  } catch (e) {
    toast('生成 HTML 失败：' + (e.message || e), 7000);
  } finally {
    H.rendering = false; updateButtons();
  }
}
async function archiveRun() {
  const run = H.run; if (!run) return;
  const name = (run.scenario && run.scenario.name) || '自定义';
  const nRec = ((run.c && run.c.llmRecords) || []).length;
  const what = '生成记录 ' + run.id + '（' + name + ' · ' + fmtTime(Date.parse(run.createdAt) || 0) + '）\nb 文件夹 ' + (run.outputs || []).length + ' 个文件' + (run.c && run.c.savedFile ? ' + c 文件 ' + baseName(run.c.savedFile) : '') + (nRec ? ' + 调用记录 ' + nRec + ' 条' : '');
  if (!window.confirm('移到 backups？\n\n' + what + '\n\n会一起移到 backups/deckscript/history/<时间>/，不直接删除（需要时可从那里找回）。\n\n继续？')) return;
  if (!window.confirm('再次确认：把这条生成记录移到 backups？\n\n' + run.id)) return;
  try {
    const r = await postJson('/api/deckscript/history/archive', { id: run.id });
    toast('已移到 ' + r.dest + '（' + (r.moved || []).length + ' 项）\n需要时可从该文件夹找回。', 8000);
    H.sel = null; H.run = null;
    await loadList();
  } catch (e) {
    toast('移动失败：' + (e.message || e), 7000);
  }
}

// ---------- 事件 ----------
function bind() {
  Array.prototype.forEach.call(document.querySelectorAll('#dsPageHistory .dsh-view'), b => b.addEventListener('click', () => {
    if (H.view === b.dataset.view) return;
    H.view = b.dataset.view; H.page = 1; H.sel = null;
    ['dshType', 'dshCStatus'].forEach(id => { const el = $(id); if (el) el.value = ''; });
    clearPreview('加载中…');
    loadList(true);
  }));
  ['dshType', 'dshScenario', 'dshCStatus', 'dshRange'].forEach(id => { const el = $(id); if (el) el.addEventListener('change', () => loadList(true)); });
  const s = $('dshSearch');
  if (s) s.addEventListener('input', () => { clearTimeout(H.searchT); H.searchT = setTimeout(() => loadList(true), 250); });
  if (s) s.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(H.searchT); loadList(true); } });
  $('dshClear').addEventListener('click', () => {
    ['dshType', 'dshScenario', 'dshCStatus', 'dshSearch'].forEach(id => { const el = $(id); if (el) el.value = ''; });
    const r = $('dshRange'); if (r) r.value = 'all';
    loadList(true);
  });
  $('dshList').addEventListener('click', e => { const row = e.target.closest && e.target.closest('.dsh-row'); if (!row) return; const it = findItem(row.dataset.key); if (it) openItem(it); });
  const live = $('dshTaskLive');
  if (live) live.addEventListener('click', () => { const id = live.dataset.id; if (id) window.dispatchEvent(new CustomEvent('ds:open-live', { detail: { id } })); });
  $('dshPager').addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.dsh-page'); if (!b || b.classList.contains('is-off')) return;
    const p = parseInt(b.dataset.page, 10) || 1; if (p === H.page) return; H.page = p; loadList();
  });
  $('dshFileTabs').addEventListener('click', e => { const b = e.target.closest && e.target.closest('.dsh-ftab'); if (b) showTab(parseInt(b.dataset.idx, 10) || 0); });
  $('dshCopy').addEventListener('click', () => { if (H.text) copyText(H.text, '已复制全文：' + (H.textName || '') + '（' + H.text.length + ' 字符）'); });
  $('dshAsSource').addEventListener('click', () => {
    const src = sourceItem();
    if (!src) { toast('该文件没有可用的所在目录（已归档或手工移走）', 5000); return; }
    window.dispatchEvent(new CustomEvent('ds:use-as-source', { detail: src }));
  });
  $('dshReuse').addEventListener('click', () => { if (H.run) window.dispatchEvent(new CustomEvent('ds:reuse-config', { detail: { run: H.run } })); });
  $('dshSaveC').addEventListener('click', saveC);
  const rh = $('dshRenderHtml'); if (rh) rh.addEventListener('click', renderHtml);
  $('dshArchive').addEventListener('click', archiveRun);
  $('dshOpenFolder').addEventListener('click', async () => {
    const t = currentTab(), item = findItem(H.sel);
    const cOn = !!(t && (t.kind === 'c' || t.kind === 'c-html'));
    const dir = cOn ? ((H.dirs && H.dirs.c) || (item && item.absDir) || '') : ((item && item.absDir) || (H.run && H.dirs ? H.dirs.b : '') || '');
    if (!dir) return;
    $('dshPathRow').hidden = false; $('dshPath').textContent = dir; $('dshPath').title = dir;
    try { const r = await postJson('/api/dialog/reveal', { path: dir }); toast(r.message || ('已在文件管理器中打开：' + r.path)); }
    catch (e) { toast('打开文件夹失败：' + (e.message || e), 6000); }
  });
  window.addEventListener('resize', () => { clearTimeout(H.resizeT); H.resizeT = setTimeout(() => { if ($('dsPageHistory') && !$('dsPageHistory').hidden && calcPageSize() !== H.pageSize) loadList(); }, 200); });
}
export function initHistory() {
  if (H.inited) return;
  H.inited = true;
  bind();
  clearPreview('点击左侧记录查看内容');
}
// 页签③ 打开时调用（每次重新读取，保证新生成的 b / c 立即出现）
export function openHistory() {
  initHistory();
  return loadList();
}
// “复用本次配置”：由 index.js 切回页签① 后调用（回填场景 + 本次覆盖 + 运行选项）
export function reuseConfig(run) {
  const n = applyRunConfig(run);
  const name = (run && run.scenario && run.scenario.name) || '自定义';
  toast('已回填本次配置：场景“' + name + '”' + (n ? ' · 本次覆盖 ' + n + ' 项' : ' · 无覆盖') + ' · 运行选项\n源文件请按需重新勾选后点“生成Deck（面向对象内容提示词）”', 7000);
}
export async function useAsSourceItem(src) { return useAsSource(src); }
export const _history = H;
