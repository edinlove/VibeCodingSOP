// 紧凑行号（D2-06h）：编辑区 textarea 行号栏 + Markdown 预览区“块起始行号”
// 只读取 value/textContent，不修改节点数据；预览行号为近似映射（块起始行）
var editorTas = [];
var previews = [];

function numText(n) { var a = []; for (var i = 1; i <= n; i++) a.push(i); return a.join('\n'); }

function ensureEditorGutter(ta) {
  if (!ta || ta._lnGutter || !ta.parentElement) return;
  var host = ta.parentElement;
  host.classList.add('ln-host');
  var g = document.createElement('div');
  g.className = 'ln-gutter';
  var inner = document.createElement('div');
  inner.className = 'ln-gutter-inner';
  g.appendChild(inner);
  host.appendChild(g);
  ta._lnGutter = { host: host, el: g, inner: inner, count: -1, pad: null };
  ta.addEventListener('scroll', function() { syncEditor(ta); });
  ta.addEventListener('input', function() { syncEditor(ta); });
  ta.addEventListener('focus', function() { syncEditor(ta); });
  ta.addEventListener('mouseup', function() { syncEditor(ta); });
  editorTas.push(ta);
}

function syncEditor(ta) {
  var g = ta._lnGutter;
  if (!g) return;
  if (!ta.offsetParent || !ta.getClientRects().length) { g.el.style.display = 'none'; return; }
  var cs = getComputedStyle(ta);
  var lh = parseFloat(cs.lineHeight);
  if (!(lh > 0)) lh = parseFloat(cs.fontSize) * 1.4;
  var padTop = parseFloat(cs.paddingTop) || 0, padBottom = parseFloat(cs.paddingBottom) || 0;
  var bTop = parseFloat(cs.borderTopWidth) || 0, bBot = parseFloat(cs.borderBottomWidth) || 0;
  if (g.pad === null) g.pad = parseFloat(cs.paddingLeft) || 0;
  var wantPad = (g.pad + 30) + 'px';
  if (ta.style.paddingLeft !== wantPad) ta.style.setProperty('padding-left', wantPad);
  if (document.body.classList.contains('ln-off')) {
    g.el.style.display = 'none';
    if (g.pad !== null) ta.style.setProperty('padding-left', g.pad + 'px');
    return;
  }
  var lines = String(ta.value || '').split('\n').length;
  if (lines !== g.count) {
    g.count = lines;
    g.inner.textContent = numText(lines);
  }
  var hr = g.host.getBoundingClientRect(), tr = ta.getBoundingClientRect();
  var top = tr.top - hr.top - bTop, left = tr.left - hr.left;
  var h = tr.height - 2 * bBot;
  g.el.style.display = 'block';
  g.el.style.top = Math.max(0, top) + 'px';
  g.el.style.left = left + 'px';
  g.el.style.height = Math.max(0, h) + 'px';
  g.el.style.lineHeight = lh + 'px';
  g.el.style.fontSize = Math.max(9, Math.min(11, lh - 6)) + 'px';
  g.inner.style.paddingTop = (bTop + padTop) + 'px';
  g.inner.style.paddingBottom = padBottom + 'px';
  g.inner.style.transform = 'translateY(' + (-ta.scrollTop) + 'px)';
}

export function applyLineNumbersVisible(on) {
  document.body.classList.toggle('ln-off', !on);
  for (var i = 0; i < editorTas.length; i++) syncEditor(editorTas[i]);
}
function readLnSetting() {
  try { var v = localStorage.getItem('md_line_numbers'); return !(v === '0'); } catch (e) { return true; }
}

export function initLineNumbers() {
  applyLineNumbersVisible(readLnSetting());
  var list = document.querySelectorAll('textarea');
  for (var i = 0; i < list.length; i++) {
    // 节点元数据（v2 JSON 只读文本框）不显示行号：nodeTextarea（右侧元数据）、modalTextarea（节点信息全文）；
    // mdTextarea 隐藏不用；行号只用于正文编辑框（nodeBodyTextarea、bodyModalEditor）与 Markdown 预览。
    var id = list[i].id;
    if (id === 'mdTextarea' || id === 'nodeTextarea' || id === 'modalTextarea') continue;
    ensureEditorGutter(list[i]);
  }
  for (var j = 0; j < editorTas.length; j++) syncEditor(editorTas[j]);
  if (!window.__vcsopLnTimer) {
    window.__vcsopLnTimer = setInterval(function() {
      for (var k = 0; k < editorTas.length; k++) syncEditor(editorTas[k]);
      syncPreviews();
    }, 350);
  }
}

// ---- 预览：为每个块级元素标注其“在源文本中的起始行号”（近似） ----
function normLn(s) { return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
function snippetOf(el) {
  if (el.classList && el.classList.contains('metadata-wrapper')) return '```vcsop';
  var c = el.cloneNode(true);
  var h = c.querySelector && c.querySelector('.metadata-header');
  if (h) h.remove();
  return normLn(c.textContent).slice(0, 24);
}
function findLine(lines, cursor, snip) {
  if (!snip) return cursor;
  var probe = snip.replace(/^[#>*\-+\s|`~]+/, '').slice(0, 16);
  if (!probe) probe = snip;
  for (var i = cursor; i < lines.length; i++) {
    var n = normLn(lines[i]);
    if (n.indexOf(probe) !== -1) return i;
  }
  for (var k = 0; k < lines.length; k++) { if (normLn(lines[k]).indexOf(probe) !== -1) return k; }
  return cursor;
}
function buildPreviewGutter(c) {
  var old = c.querySelectorAll(':scope > .md-line-no');
  for (var o = 0; o < old.length; o++) old[o].remove();
  var lines = String(c._lnSrc || '').split('\n'), cursor = 0;
  var kids = Array.prototype.slice.call(c.children);
  for (var i = 0; i < kids.length; i++) {
    var el = kids[i];
    if (!el.tagName || el.classList.contains('md-line-no')) continue;
    var idx = findLine(lines, cursor, snippetOf(el));
    cursor = idx;
    var sp = document.createElement('span');
    sp.className = 'md-line-no';
    sp.textContent = String(idx + 1);
    sp.style.top = (el.offsetTop + 2) + 'px';
    c.appendChild(sp);
  }
}
function syncPreviews() {
  for (var i = 0; i < previews.length; i++) {
    var c = previews[i];
    if (!c || !c.isConnected || c._lnSrc == null) continue;
    if (!c.offsetParent && c.getClientRects().length === 0) continue;
    var blocks = 0;
    for (var b = 0; b < c.children.length; b++) { if (!c.children[b].classList.contains('md-line-no')) blocks++; }
    var sig = c._lnSrc.length + '|' + blocks + '|' + c._lnHash + '|' + c.clientHeight + '|' + (c.firstElementChild ? c.firstElementChild.offsetHeight : 0);
    if (c._lnSig === sig) continue;
    c._lnSig = sig;
    buildPreviewGutter(c);
  }
}
export function attachPreviewLineNumbers(container, sourceText) {
  if (!container || !container.classList) return;
  container.classList.add('ln-preview');
  container._lnSrc = String(sourceText == null ? '' : sourceText);
  var h = 0, t = container._lnSrc; for (var q = 0; q < t.length; q += 7) h = (h * 31 + t.charCodeAt(q)) | 0;
  container._lnHash = h;
  container._lnSig = null;
  if (previews.indexOf(container) === -1) previews.push(container);
  if (container.getClientRects().length) buildPreviewGutter(container);
}
