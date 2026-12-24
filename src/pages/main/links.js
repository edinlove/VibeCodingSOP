// 2026-12-24 节点挂载（map 思维导图 / file 参考文件 / url 超链接）
// 设计：挂载不进入 S.data.children（不改变序列化、布局、Deck 遍历）；画布上由“挂载层”独立渲染
// 图标节点、地址标签与只读导图投影（_projected），连线自绘到 S.svg。方案见《VCSOP-节点挂载参考文件与思维导图方案》。
import { VCSOPParser } from '../../core/format.js';
import { clientLog } from '../../core/logger.js';
import { showToastMsg } from '../../core/ui/toast.js';
import { generateUUID } from '../../core/utils.js';
import { saveState } from './history.js';
import { fullRender, getNodeW } from './layout.js';
import { collectFormatErrors } from './md.js';
import { getSelected } from './panel.js';
import { findNode, generateMetadata } from './tree.js';
import { hideFilePicker, openFileFromPicker, showFilePicker } from './files.js';
import { S } from './state.js';

var ICONS = {
  file: 'assets/icon-referencefile.png',
  url: 'assets/icon-hyperlink.png',
  mapClosed: 'assets/icon-mindmap-close.png',
  mapOpen: 'assets/icon-mindmap-open.png'
};
var ICON_SIZE = 22, ICON_GAP_X = 16, ROW_GAP = 6, ADDR_MAX_W = 220, ADDR_OFFSET = 8;
var PROJ_ROW_H = 30, PROJ_V_GAP = 6, PROJ_GAP_X = 56, PROJ_W = 140;
var LINK_DEPTH_MAX = 20;
var SVG_NS = 'http://www.w3.org/2000/svg';

S.linkDocs = S.linkDocs || {};       // linkKey -> { state, root, error, mtime, warnings }
S.linkOpen = S.linkOpen || {};       // link.id -> 是否展开投影
S.linkAddr = S.linkAddr || {};       // link.id -> 是否显示地址
var DOC_CACHE = {};                  // 小写 path -> { mtime, result }（展开/Deck 预载共用）
var returnStack = [];                // “打开此导图为当前文件”的返回栈
var openingForLink = null;           // 正在为挂载链接打开文件（用于保留返回栈）
var attach = null;                   // 挂载编辑草稿

function keyOf(l) { try { return VCSOPParser.linkKey(l); } catch (e) { return ''; } }
function mapKey(path) { return 'map:workdir:' + String(path || '').toLowerCase(); }
function nodeLinks(node) { return node && Array.isArray(node.links) ? node.links : []; }
function mapBaseName(path) { return String(path || '').replace(/^todos\//i, ''); }
function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function fmtMs(t0) { return Math.round((performance.now ? performance.now() : Date.now()) - t0); }
function truncMid(p, max) {
  p = String(p || '');
  if (p.length <= max) return p;
  var keep = Math.max(6, Math.floor((max - 1) / 2));
  return p.slice(0, keep) + '…' + p.slice(p.length - keep);
}
function pathSep(p) { return String(p || '').replace(/\\/g, '/'); }
function fileBaseName(p) { var parts = pathSep(p).split('/'); return parts[parts.length - 1] || p; }
function isAbsPath(p) { p = pathSep(p); return /^[a-zA-Z]:\//.test(p) || p.charAt(0) === '/'; }

function postJson(url, body) {
  return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
    .then(function(r) { return r.json().then(function(j) { return { status: r.status, json: j }; }); });
}

function checkLinks(list) {
  if (!list || !list.length) return Promise.resolve([]);
  return postJson('/api/links/check', { links: list })
    .then(function(res) { return (res.json && Array.isArray(res.json.results)) ? res.json.results : list.map(function() { return { state: 'missing' }; }); })
    .catch(function() { return list.map(function() { return { state: 'missing' }; }); });
}

function normalizeProjection(node, source, depth) {
  var n = VCSOPParser.normalizeNodeV2(node, { cloneChildren: false }).node;
  n._projected = true;
  n._projSource = source;
  n.collapsed = true;
  n._manualPos = false;
  var kids = Array.isArray(node && node.children) ? node.children : [];
  n.children = depth < LINK_DEPTH_MAX ? kids.map(function(c) { return normalizeProjection(c, source, depth + 1); }) : [];
  return n;
}

// 读取被挂导图：先 /api/links/check 取 mtime 与状态；mtime 未变复用缓存。
function loadMapDoc(path) {
  var t0 = performance.now();
  var key = String(path || '').toLowerCase();
  return checkLinks([{ type: 'map', path: path }]).then(function(results) {
    var st = results[0] || { state: 'missing' };
    if (st.state !== 'ok') {
      var label = st.state === 'missing' ? '文件缺失' : (st.state === 'type-mismatch' ? '不是导图文件' : '路径无效');
      clientLog('warn', 'attach.missing', { path: path, state: st.state });
      return { state: st.state, error: label };
    }
    var cached = DOC_CACHE[key];
    if (cached && cached.mtime === st.mtime && cached.result.state === 'ok') return cached.result;
    return fetch('/api/todo/read?file=' + encodeURIComponent(mapBaseName(path)))
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (data.error) return { state: 'missing', error: '文件缺失' };
        var result;
        try {
          var parsed = VCSOPParser.parseDocument(data.content || '');
          result = { state: 'ok', root: normalizeProjection(parsed.root, path, 0), warnings: parsed.warnings || [], title: st.title || '' };
        } catch (e) {
          clientLog('warn', 'attach.parse-error', { path: path, error: String(e && e.message || e).slice(0, 300) });
          result = { state: 'parse-error', error: String(e && e.message || e).slice(0, 300) };
        }
        var count = 0;
        (function cnt(n) { if (!n) return; count++; (n.children || []).forEach(cnt); })(result.root);
        clientLog('info', 'attach.load.map', { path: path, nodes: count, ms: fmtMs(t0), state: result.state });
        DOC_CACHE[key] = { mtime: st.mtime, result: result };
        return result;
      });
  }).catch(function(e) {
    clientLog('warn', 'attach.load.map 失败', { path: path, error: String(e && e.message || e).slice(0, 300) });
    return { state: 'missing', error: '网络错误' };
  });
}

// ---------- 画布挂载层 ----------
function linkIconSrc(link, state) {
  if (link.type === 'map') return S.linkOpen[link.id] ? ICONS.mapOpen : ICONS.mapClosed;
  return ICONS[link.type] || ICONS.file;
}
function linkBadgeClass(state) {
  if (!state) return '';
  if (state.state === 'missing' || state.state === 'type-mismatch') return ' is-missing';
  if (state.state === 'parse-error' || state.state === 'invalid') return ' is-error';
  if (state.state === 'cycle') return ' is-cycle';
  return '';
}
function linkStateLabel(state) {
  if (!state) return '';
  return ({ missing: '文件缺失', 'type-mismatch': '不是导图文件', invalid: '路径无效', 'parse-error': '导图格式错误', cycle: '循环引用，未加载', external: '本机外部' })[state.state] || '';
}
function linkAddrText(link) {
  if (link.type === 'url') return link.url;
  if (link.type === 'file' && link.base === 'absolute') return link.path;
  return link.path;
}

function addSvgPath(x1, y1, x2, y2, cls) {
  var midX = (x1 + x2) / 2;
  var path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M ' + x1 + ' ' + y1 + ' C ' + midX + ' ' + y1 + ', ' + midX + ' ' + y2 + ', ' + x2 + ' ' + y2);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke-width', '1');
  path.setAttribute('class', cls || 'link-path');
  S.svg.appendChild(path);
}

function projSelfH(node) {
  var kids = node.collapsed ? [] : (node.children || []);
  if (!kids.length) return PROJ_ROW_H;
  var t = 0;
  kids.forEach(function(c, i) { t += projSelfH(c) + (i ? PROJ_V_GAP : 0); });
  return Math.max(PROJ_ROW_H, t);
}
function layoutProj(node, left, cy) {
  node._px = left; node._py = cy;
  var kids = node.collapsed ? [] : (node.children || []);
  if (!kids.length) return;
  var total = 0;
  kids.forEach(function(c, i) { total += projSelfH(c) + (i ? PROJ_V_GAP : 0); });
  var y = cy - total / 2;
  kids.forEach(function(c, i) {
    var h = projSelfH(c);
    layoutProj(c, left + PROJ_W + PROJ_GAP_X, y + h / 2);
    y += h + (i < kids.length - 1 ? PROJ_V_GAP : 0);
  });
}

function renderLinkLayer() {
  if (!S.content || !S.data || !S.svg) return;
  var t0 = performance.now();
  var old = S.content.querySelector('.link-layer');
  if (old) old.remove();
  var layer = el('div', 'link-layer');
  var count = 0;
  (function walk(node) {
    var links = nodeLinks(node).filter(function(l) { return l && (l.type === 'map' || l.type === 'file' || l.type === 'url'); });
    if (links.length) {
      var right = node._x + getNodeW(node) / 2;
      var iconCx = right + ICON_GAP_X + ICON_SIZE / 2;
      var rowH = ICON_SIZE + ROW_GAP;
      var top = node._y - (links.length * rowH - ROW_GAP) / 2 + ICON_SIZE / 2;
      links.forEach(function(l, i) {
        var cy = top + i * rowH;
        var st = node._linkState && node._linkState[keyOf(l)];
        var ic = el('div', 'link-node link-kind-' + l.type + linkBadgeClass(st));
        ic.style.left = iconCx + 'px';
        ic.style.top = cy + 'px';
        ic.style.width = ICON_SIZE + 'px';
        ic.style.height = ICON_SIZE + 'px';
        ic.setAttribute('data-owner', node.id);
        ic.setAttribute('data-link-id', l.id || '');
        ic.setAttribute('data-kind', l.type);
        var img = document.createElement('img');
        img.src = linkIconSrc(l, st);
        img.alt = l.type;
        ic.appendChild(img);
        var tip = (l.type === 'map' ? '思维导图：' : (l.type === 'file' ? '参考文件：' : '超链接：')) + linkAddrText(l);
        var stl = linkStateLabel(st);
        if (stl) { ic.classList.add('has-state'); ic.appendChild(el('span', 'link-dot')); }
        ic.title = tip + (stl ? '（' + stl + '）' : '');
        layer.appendChild(ic);
        addSvgPath(right, node._y, iconCx - ICON_SIZE / 2, cy, 'link-path');
        count++;
        if (S.linkAddr[l.id] && (l.type === 'file' || l.type === 'url')) {
          var a = el('div', 'link-addr', stl && (st.state === 'missing' || st.state === 'invalid') ? stl + '：' + linkAddrText(l) : linkAddrText(l));
          a.style.left = (iconCx + ICON_SIZE / 2 + ADDR_OFFSET) + 'px';
          a.style.top = cy + 'px';
          a.style.maxWidth = ADDR_MAX_W + 'px';
          a.title = linkAddrText(l) + (st && st.external ? '\n（本机外部绝对路径，换电脑可能失效）' : '');
          layer.appendChild(a);
        }
        if (l.type === 'map' && S.linkOpen[l.id]) {
          var doc = S.linkDocs[keyOf(l)];
          var root = doc && doc.root;
          if (root) {
            root._px = iconCx + ICON_SIZE / 2 + PROJ_GAP_X; root._py = cy;
            projSelfH(root); layoutProj(root, root._px, root._py);
            addSvgPath(iconCx + ICON_SIZE / 2, cy, root._px - PROJ_GAP_X, root._py, 'link-proj-path');
            (function renderKids(n) {
              if (n.collapsed) return;
              (n.children || []).forEach(function(c) {
                addSvgPath(n._px + PROJ_W, n._py, c._px - PROJ_GAP_X, c._py, 'link-proj-path');
                renderProjNode(layer, l, c);
                renderKids(c);
              });
            })(root);
            var rn = el('div', 'link-proj-node link-proj-root' + (root.collapsed ? ' is-collapsed' : ''));
            rn.style.left = root._px + 'px'; rn.style.top = root._py + 'px';
            rn.setAttribute('data-link-id', l.id);
            rn.setAttribute('data-proj-id', root.id || '');
            var rh = el('div', 'link-proj-head');
            if ((root.children || []).length) rh.appendChild(el('span', 'link-proj-toggle', root.collapsed ? '+' : '−'));
            rh.appendChild(el('span', 'link-proj-title', root.title || '未命名节点'));
            rn.appendChild(rh);
            rn.appendChild(el('div', 'link-proj-meta', '只读投影 · ' + (doc.state === 'ok' ? linkStateLabel(node._linkState && node._linkState[keyOf(l)]) || '点击展开' : '加载失败')));
            rn.title = '只读投影（来自 ' + l.path + '）：点击展开/折叠；编辑请用右侧“打开此导图为当前文件”';
            layer.appendChild(rn);
          } else if (doc && (doc.state === 'parse-error' || doc.state === 'missing')) {
            var er = el('div', 'link-addr is-error', (doc.state === 'parse-error' ? '导图格式错误：' : '文件缺失：') + mapBaseName(l.path));
            er.style.left = (iconCx + ICON_SIZE / 2 + ADDR_OFFSET) + 'px';
            er.style.top = cy + 'px';
            er.title = doc.error || '';
            layer.appendChild(er);
          }
        }
      });
    }
    if (!node.collapsed) (node.children || []).forEach(walk);
  })(S.data);
  S.content.appendChild(layer);
  if (count) clientLog('info', 'attach.render', { icons: count, ms: fmtMs(t0) });
}

function findOwner(linkId) {
  var found = null;
  (function walk(n) {
    if (found || !n) return;
    if (nodeLinks(n).some(function(l) { return l && l.id === linkId; })) { found = { node: n, link: nodeLinks(n).filter(function(l) { return l && l.id === linkId; })[0] }; return; }
    if (!n.collapsed) (n.children || []).forEach(walk);
  })(S.data);
  return found;
}
function findProjNode(root, id) {
  if (!root) return null;
  if (String(root.id) === String(id)) return root;
  var out = null;
  (root.children || []).forEach(function(c) { if (!out) out = findProjNode(c, id); });
  return out;
}

function onLayerClick(e) {
  var t = e.target;
  if (!t || !t.closest) return;
  var pj = t.closest('.link-proj-node');
  if (pj) {
    e.stopPropagation();
    var hit = findOwner(pj.getAttribute('data-link-id'));
    var doc = hit && S.linkDocs[keyOf(hit.link)];
    var pn = doc && findProjNode(doc.root, pj.getAttribute('data-proj-id'));
    if (pn && (pn.children || []).length) { pn.collapsed = !pn.collapsed; renderLinkLayer(); }
    else showToastMsg('只读投影节点：要编辑请点击右侧“打开此导图为当前文件”');
    return;
  }
  var ic = t.closest('.link-node');
  if (!ic) return;
  e.stopPropagation();
  var hit2 = findOwner(ic.getAttribute('data-link-id'));
  if (!hit2) return;
  var link = hit2.link;
  if (link.type === 'map') {
    var st = hit2.node._linkState && hit2.node._linkState[keyOf(link)];
    if (S.linkOpen[link.id]) {
      S.linkOpen[link.id] = false;
      clientLog('info', 'attach.pick.map', { path: link.path, result: 'collapse' });
      renderLinkLayer();
      return;
    }
    if (st && st.state !== 'ok') { showToastMsg('挂载导图' + (linkStateLabel(st) || '不可用') + '：' + link.path); return; }
    loadMapDoc(link.path).then(function(doc) {
      S.linkDocs[keyOf(link)] = doc;
      hit2.node._linkState = hit2.node._linkState || {};
      hit2.node._linkState[keyOf(link)] = { state: doc.state, title: doc.title || '' };
      if (doc.state === 'ok') { S.linkOpen[link.id] = true; clientLog('info', 'attach.pick.map', { path: link.path, result: 'open', nodes: (function c(n) { return n ? 1 + (n.children || []).reduce(function(a, x) { return a + c(x); }, 0) : 0; })(doc.root) }); }
      else showToastMsg('挂载导图' + (linkStateLabel({ state: doc.state }) || '不可用') + '：' + (doc.error || link.path));
      renderLinkLayer();
    });
    return;
  }
  S.linkAddr[link.id] = !S.linkAddr[link.id];
  renderLinkLayer();
}

// ---------- 节点信息栏：挂载数量 + 打开为当前文件 ----------
function refreshLinkPanel(node) {
  var badge = document.getElementById('attachBadge');
  var bi = document.getElementById('biLinks');
  var btn = document.getElementById('attachBtn');
  if (!node || S.selectedIds.size > 1) {
    if (badge) badge.style.display = 'none';
    if (bi) { bi.textContent = '-'; bi.innerHTML = '-'; }
    if (btn) btn.title = '挂载（先选中单个节点）';
    return;
  }
  var links = nodeLinks(node);
  var m = links.filter(function(l) { return l.type === 'map'; }).length;
  var f = links.filter(function(l) { return l.type === 'file'; }).length;
  var u = links.filter(function(l) { return l.type === 'url'; }).length;
  if (badge) { badge.textContent = links.length; badge.style.display = links.length ? '' : 'none'; }
  if (btn) btn.title = links.length ? ('挂载（' + links.length + '）') : '挂载';
  if (!bi) return;
  bi.innerHTML = '';
  if (!links.length) { bi.textContent = '-'; return; }
  bi.appendChild(document.createTextNode('导图 ' + m + ' · 参考 ' + f + ' · 链接 ' + u + ' '));
  links.filter(function(l) { return l.type === 'map'; }).slice(0, 6).forEach(function(l) {
    var b = el('button', 'bi-link-open', mapBaseName(l.path));
    b.type = 'button';
    b.title = '打开此导图为当前文件：' + l.path;
    b.addEventListener('click', function(ev) { ev.stopPropagation(); openLinkedMap(node, l); });
    bi.appendChild(b);
  });
  if (m > 6) bi.appendChild(el('span', 'bi-link-more', '…'));
}

// ---------- 打开为当前文件 + 返回路径 ----------
function renderBreadcrumb() {
  var bc = document.getElementById('linkBreadcrumb');
  var tx = document.getElementById('linkBreadcrumbText');
  if (!bc || !tx) return;
  if (!returnStack.length || !S.currentFileName) { bc.style.display = 'none'; return; }
  var top = returnStack[returnStack.length - 1];
  tx.textContent = '← 返回 ' + returnStack[0].file + (top.ownerTitle ? ' › ' + top.ownerTitle : '') + (top.ownerId ? '' : '');
  bc.style.display = '';
}
function openLinkedMap(node, link) {
  if (!S.currentFileName) { showToastMsg('请先保存当前文件，再打开挂载导图'); return; }
  if (collectFormatErrors(S.data).length) { showToastMsg('当前文件格式有误，已禁止保存；请先修复后再打开挂载导图'); return; }
  var target = mapBaseName(link.path);
  if (target === S.currentFileName) { showToastMsg('已是当前文件：' + target); return; }
  returnStack.push({ file: S.currentFileName, ownerTitle: node.title || '未命名', ownerId: node.id });
  openingForLink = target;
  clientLog('info', 'attach.open', { mode: 'openAsCurrent', node: node.id, file: target });
  openFileFromPicker(target);
  setTimeout(function() { if (openingForLink === target && S.currentFileName !== target) { openingForLink = null; renderBreadcrumb(); } }, 60000);
}
window.addEventListener('vcsop:file-opened', function(e) {
  var fname = e && e.detail ? e.detail.file : '';
  if (!openingForLink || fname !== openingForLink) {
    if (returnStack.length) returnStack = [];
  }
  openingForLink = null;
  renderBreadcrumb();
});
function returnToOriginal() {
  if (!returnStack.length) return;
  var origin = returnStack[0].file;
  returnStack = [];
  openingForLink = null;
  openFileFromPicker(origin);
  setTimeout(renderBreadcrumb, 0);
}

// ---------- 挂载编辑 ----------
function $id(id) { return document.getElementById(id); }
function attachDirty() {
  if (!attach) return false;
  return JSON.stringify(attach.init) !== JSON.stringify({ map: attach.map.map(function(x) { return x.path; }), file: attach.file.map(function(x) { return x.path; }), url: attach.url.map(function(x) { return x.url; }) });
}
function attachSetMsg(msg, isErr) {
  var m = $id('attachMsg');
  if (!m) return;
  m.textContent = msg || '';
  m.className = 'attach-msg' + (isErr ? ' is-err' : '');
}
function attachStats(extra) {
  var s = '思维导图 ' + attach.map.length + ' · 参考文件 ' + attach.file.length + ' · 超链接 ' + attach.url.length;
  var total = attach.map.length + attach.file.length + attach.url.length;
  if (extra) s += extra;
  $id('attachStats').textContent = s + '（上限 ' + VCSOPParser.LINK_LIMIT + '，共 ' + total + '）';
}
function attachItemRow(iconSrc, title, sub, onDelete, titleAttr) {
  var row = el('div', 'attach-item');
  var im = document.createElement('img'); im.src = iconSrc; im.alt = ''; row.appendChild(im);
  var box = el('div', 'attach-item-text');
  box.appendChild(el('div', 'attach-item-title', title));
  if (sub) { var sb = el('div', 'attach-item-sub', sub); box.appendChild(sb); }
  box.title = titleAttr || title;
  row.appendChild(box);
  var del = el('button', 'attach-del', '');
  del.type = 'button';
  del.title = '删除';
  var di = document.createElement('img'); di.src = 'assets/icon_node_delete.png'; di.alt = '删除'; del.appendChild(di);
  del.addEventListener('click', function(e) { e.stopPropagation(); onDelete(); });
  row.appendChild(del);
  return row;
}
function attachRender() {
  var ml = $id('attachMapList'), fl = $id('attachFileList'), ul = $id('attachUrlList');
  ml.innerHTML = ''; fl.innerHTML = ''; ul.innerHTML = '';
  attach.map.forEach(function(x) {
    var st = x.state && x.state.state;
    var sub = (x.title || '') + (st && st !== 'ok' ? (x.title ? ' · ' : '') + linkStateLabel(x.state) : '');
    ml.appendChild(attachItemRow(ICONS.mapClosed, x.name, sub, function() {
      attach.map = attach.map.filter(function(y) { return y !== x; });
      clientLog('info', 'attach.pick.map', { path: x.path, result: 'remove' });
      attachRender();
    }, x.path));
  });
  if (!attach.map.length) ml.appendChild(el('div', 'attach-empty', '未挂载思维导图'));
  attach.file.forEach(function(x) {
    fl.appendChild(attachItemRow(ICONS.file, fileBaseName(x.path), truncMid(x.path, 46), function() {
      attach.file = attach.file.filter(function(y) { return y !== x; });
      attachRender();
    }, x.path));
  });
  if (!attach.file.length) fl.appendChild(el('div', 'attach-empty', '未挂载参考文件'));
  attach.url.forEach(function(x) {
    ul.appendChild(attachItemRow(ICONS.url, x.url, x.state ? linkStateLabel(x.state) : '', function() {
      attach.url = attach.url.filter(function(y) { return y !== x; });
      attachRender();
    }, x.url));
  });
  if (!attach.url.length) ul.appendChild(el('div', 'attach-empty', '未添加超链接'));
  $id('attachMapCount').textContent = attach.map.length;
  $id('attachFileCount').textContent = attach.file.length;
  $id('attachUrlCount').textContent = attach.url.length;
  attachStats();
}
function attachAddMap(fname) {
  if (!fname) return;
  if (fname === S.currentFileName) { attachSetMsg('不能挂载当前文件：' + fname, true); showToastMsg('不能挂载当前文件'); return; }
  var path = 'todos/' + fname;
  if (attach.map.some(function(x) { return x.path.toLowerCase() === path.toLowerCase(); })) { attachSetMsg('已存在：' + fname, true); clientLog('info', 'attach.add.dup', { path: path }); return; }
  attach.map.push({ path: path, name: fname, title: '', mtime: attach.pickerMeta[fname] || '' });
  clientLog('info', 'attach.pick.map', { path: path, result: 'add' });
  attachSetMsg('已加入：' + fname);
  attachRender();
}
function attachAddFile(p) {
  var path = pathSep(String(p || '').trim());
  if (!path) return;
  if (!isAbsPath(path)) { attachSetMsg('请使用绝对路径：' + p, true); clientLog('info', 'attach.add.invalid', { path: p }); showToastMsg('请使用绝对路径（如 D:\\资料\\a.pdf 或 /Users/me/a.pdf）'); return; }
  if (path.indexOf('..') >= 0 && path.split('/').indexOf('..') >= 0) { attachSetMsg('路径不能包含 ..：' + p, true); return; }
  if (attach.file.some(function(x) { return x.path.toLowerCase() === path.toLowerCase(); })) { attachSetMsg('已存在：' + path, true); clientLog('info', 'attach.add.dup', { path: path }); showToastMsg('已存在：' + path); return; }
  attach.file.push({ path: path, base: 'absolute' });
  clientLog('info', 'attach.pick.ref', { path: path, result: 'add' });
  attachSetMsg('已加入参考文件：' + fileBaseName(path));
  attachRender();
}
function attachAddUrl(raw) {
  var u = String(raw || '').trim();
  if (!u) return;
  if (!/^https?:\/\//i.test(u)) {
    var hint = /^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? '仅支持 http:// 或 https:// 开头的链接' : '请以 http:// 或 https:// 开头（不会自动补全，请手动改正）';
    attachSetMsg(hint, true);
    clientLog('info', 'attach.add.invalid', { url: u });
    showToastMsg(hint);
    return;
  }
  if (/\s/.test(u) || u.length > 2048) { attachSetMsg('网址不能包含空格或过长', true); clientLog('info', 'attach.add.invalid', { url: u.slice(0, 80) }); return; }
  if (attach.url.some(function(x) { return x.url.toLowerCase() === u.toLowerCase(); })) { attachSetMsg('已存在：' + u, true); clientLog('info', 'attach.add.dup', { url: u }); showToastMsg('已存在'); return; }
  attach.url.push({ url: u });
  clientLog('info', 'attach.add.url', { url: u });
  attachSetMsg('已添加超链接');
  $id('attachUrlInput').value = '';
  attachRender();
}
function openAttachEditor() {
  if (attach) return;
  var node = getSelected();
  if (!node) { showToastMsg('请先在画布中选中一个节点'); return; }
  if (S.selectedIds.size > 1) { showToastMsg('挂载编辑只针对单个节点'); return; }
  if (collectFormatErrors(S.data).length) { showToastMsg('当前文件格式有误，已禁止编辑挂载'); return; }
  var links = nodeLinks(node);
  attach = {
    nodeId: node.id,
    map: links.filter(function(l) { return l.type === 'map'; }).map(function(l) { return { path: l.path, name: mapBaseName(l.path), title: l.title || '', id: l.id, state: node._linkState && node._linkState[keyOf(l)] }; }),
    file: links.filter(function(l) { return l.type === 'file'; }).map(function(l) { return { path: l.path, base: l.base || 'workdir', id: l.id }; }),
    url: links.filter(function(l) { return l.type === 'url'; }).map(function(l) { return { url: l.url, title: l.title || '', id: l.id }; }),
    pickerMeta: {}
  };
  attach.init = { map: attach.map.map(function(x) { return x.path; }), file: attach.file.map(function(x) { return x.path; }), url: attach.url.map(function(x) { return x.url; }) };
  $id('attachTitle').textContent = '挂载编辑 — 节点：' + (node.title || '未命名');
  $id('attachUrlInput').value = '';
  $id('attachPasteInput').value = '';
  $id('attachPasteRow').style.display = 'none';
  $id('attachConfirm').style.display = 'none';
  attachSetMsg('');
  attachRender();
  $id('attachOverlay').style.display = 'flex';
  clientLog('info', 'attach.open', { node: node.id, links: links.length });
}
function closeAttachEditor() {
  if (!attach) return;
  $id('attachOverlay').style.display = 'none';
  $id('attachConfirm').style.display = 'none';
  hideFilePicker();
  clientLog('info', 'attach.cancel', { node: attach.nodeId });
  attach = null;
}
function requestCloseAttach() {
  if (!attach) return;
  if (!attachDirty()) { closeAttachEditor(); return; }
  $id('attachConfirm').style.display = 'flex';
}
function saveAttachEditor() {
  if (!attach) return;
  var t0 = performance.now();
  var node = findNode(S.data, attach.nodeId);
  if (!node) { showToastMsg('节点已不存在，挂载未保存'); closeAttachEditor(); return; }
  var total = attach.map.length + attach.file.length + attach.url.length;
  if (total > VCSOPParser.LINK_LIMIT) { attachSetMsg('每个节点最多 ' + VCSOPParser.LINK_LIMIT + ' 条挂载（当前 ' + total + '）', true); showToastMsg('每个节点最多 ' + VCSOPParser.LINK_LIMIT + ' 条挂载'); return; }
  var old = nodeLinks(node), oldByKey = {};
  old.forEach(function(l) { oldByKey[keyOf(l)] = l; });
  var next = [], kept = 0, added = 0;
  attach.map.forEach(function(x) { var l = { id: x.id || generateUUID(), type: 'map', base: 'workdir', path: x.path }; if (x.title) l.title = x.title; if (oldByKey[keyOf(l)]) kept++; else added++; next.push(l); });
  attach.file.forEach(function(x) { var l = { id: x.id || generateUUID(), type: 'file', base: x.base === 'workdir' ? 'workdir' : 'absolute', path: x.path }; if (oldByKey[keyOf(l)]) kept++; else added++; next.push(l); });
  attach.url.forEach(function(x) { var l = { id: x.id || generateUUID(), type: 'url', url: x.url }; if (x.title) l.title = x.title; if (oldByKey[keyOf(l)]) kept++; else added++; next.push(l); });
  var removed = old.filter(function(l) { return !next.some(function(n) { return keyOf(n) === keyOf(l); }); }).length;
  saveState();
  try {
    VCSOPParser.setNodeLinks(node, next);
  } catch (e) {
    showToastMsg('挂载保存失败：' + (e && e.message || e));
    clientLog('error', 'attach.save 失败', { node: node.id, error: String(e && e.message || e) });
    attachSetMsg('保存失败：' + (e && e.message || e), true);
    return;
  }
  generateMetadata(node);
  // 已展开导图按新 linkKey 保留展开状态；新增默认折叠
  var nid = node.id;
  closeAttachEditor();
  fullRender();
  var m = node.links.filter(function(l) { return l.type === 'map'; }).length;
  var f = node.links.filter(function(l) { return l.type === 'file'; }).length;
  var u = node.links.filter(function(l) { return l.type === 'url'; }).length;
  clientLog('info', 'attach.save', { node: nid, added: added, removed: removed, kept: kept, map: m, file: f, url: u, ms: fmtMs(t0) });
  showToastMsg('已保存挂载：导图 ' + m + ' / 参考 ' + f + ' / 链接 ' + u);
  refreshPanelLinkState(node);
}

// 保存后异步检测：缺失/无效计入状态行与画布图标
function refreshPanelLinkState(node) {
  var entries = [], keys = [];
  nodeLinks(node).forEach(function(l) {
    if (l.type === 'url') return;
    entries.push({ type: l.type, base: l.base, path: l.path });
    keys.push(keyOf(l));
  });
  if (!entries.length) return;
  checkLinks(entries).then(function(results) {
    node._linkState = node._linkState || {};
    results.forEach(function(r, i) { if (keys[i]) node._linkState[keys[i]] = r; });
    renderLinkLayer();
    var bad = results.filter(function(r) { return r.state && r.state !== 'ok'; }).length;
    var ext = results.filter(function(r) { return r.external; }).length;
    if (bad || ext) clientLog('info', 'attach.check', { node: node.id, bad: bad, external: ext });
  });
}

function openSystemFileDialog() {
  var btn = $id('attachOpenFileBtn');
  if (btn.disabled) return;
  btn.disabled = true;
  attachSetMsg('正在打开系统文件对话框…');
  var t0 = performance.now();
  fetch('/api/dialog/open-file', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Vcsop-Dialog': '1' }, body: '{}' })
    .then(function(r) { return r.json().then(function(j) { return { status: r.status, json: j }; }); })
    .then(function(res) {
      btn.disabled = false;
      if (res.status !== 200 || !res.json) { attachSetMsg('系统对话框不可用（HTTP ' + res.status + '），请用“粘贴路径”', true); $id('attachPasteRow').style.display = ''; return; }
      if (res.json.cancelled) { attachSetMsg('已取消选择'); return; }
      if (res.json.error) { attachSetMsg('系统对话框不可用：' + res.json.error + '，请用“粘贴路径”', true); $id('attachPasteRow').style.display = ''; return; }
      if (res.json.path) { attachAddFile(res.json.path); clientLog('info', 'attach.dialog.result', { ms: fmtMs(t0), ok: true }); }
    })
    .catch(function(e) {
      btn.disabled = false;
      attachSetMsg('系统对话框调用失败：' + (e && e.message || e) + '，请用“粘贴路径”', true);
      $id('attachPasteRow').style.display = '';
    });
}

function bindAttachEvents() {
  $id('attachBtn').addEventListener('click', function(e) { e.stopPropagation(); openAttachEditor(); });
  $id('attachCloseBtn').addEventListener('click', requestCloseAttach);
  $id('attachCancelBtn').addEventListener('click', requestCloseAttach);
  $id('attachSaveBtn').addEventListener('click', saveAttachEditor);
  $id('attachDiscardBtn').addEventListener('click', closeAttachEditor);
  $id('attachKeepBtn').addEventListener('click', function() { $id('attachConfirm').style.display = 'none'; });
  $id('attachOpenMapBtn').addEventListener('click', function() {
    S.attachPickMap = attachAddMap;
    showFilePicker('attach-map');
  });
  $id('attachOpenFileBtn').addEventListener('click', openSystemFileDialog);
  $id('attachPasteToggle').addEventListener('click', function() { var r = $id('attachPasteRow'); r.style.display = r.style.display === 'none' ? '' : 'none'; if (r.style.display !== 'none') $id('attachPasteInput').focus(); });
  $id('attachPasteAdd').addEventListener('click', function() { attachAddFile($id('attachPasteInput').value); $id('attachPasteInput').value = ''; });
  $id('attachPasteInput').addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); attachAddFile(this.value); this.value = ''; } });
  $id('attachUrlAddBtn').addEventListener('click', function() { attachAddUrl($id('attachUrlInput').value); });
  $id('attachUrlInput').addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); attachAddUrl(this.value); } });
  $id('filePickerCloseBtn').addEventListener('click', function() { hideFilePicker(); });
  $id('linkBreadcrumb').addEventListener('click', returnToOriginal);
}

document.addEventListener('keydown', function(e) {
  if (!attach) return;
  var key = String(e.key || '').toLowerCase();
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && key === 's') {
    e.preventDefault(); e.stopImmediatePropagation();
    saveAttachEditor();
    return;
  }
  if (e.key === 'Escape') {
    var fp = document.getElementById('filePickerOverlay');
    if (fp && fp.style.display === 'flex') { e.stopPropagation(); hideFilePicker(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    requestCloseAttach();
  }
}, true);

S.linkLayerRender = renderLinkLayer;
S.linkPanelRefresh = refreshLinkPanel;
S.attachPickMap = null;

// ---------- Deck / Optimization 生成前的被挂导图预载 ----------
function preloadLinkDocs(tree, ids) {
  if (!tree) return Promise.resolve();
  try { tree._linkSource = S.currentFileName ? 'todos/' + S.currentFileName : ''; } catch (e) {}
  var fileChecks = [];
  var jobs = [];
  var t0 = performance.now();
  function visit(n, stack, depth) {
    if (!n) return;
    n._linkDocs = n._linkDocs || {};
    n._linkState = n._linkState || {};
    var ps = [];
    nodeLinks(n).forEach(function(l) {
      if (!l || l.type === 'url') return;
      var k = keyOf(l);
      if (l.type === 'file') { fileChecks.push({ node: n, key: k, entry: { type: 'file', base: l.base, path: l.path } }); return; }
      var lower = String(l.path || '').toLowerCase();
      if (stack.indexOf(lower) >= 0) { n._linkState[k] = { state: 'cycle' }; clientLog('info', 'attach.cycle', { path: l.path, stack: stack.slice(-4) }); return; }
      if (depth >= LINK_DEPTH_MAX) { n._linkState[k] = { state: 'depth' }; clientLog('info', 'attach.depth', { path: l.path }); return; }
      ps.push(loadMapDoc(l.path).then(function(doc) {
        n._linkState[k] = { state: doc.state, title: doc.title || '' };
        S.linkDocs[k] = doc;
        if (doc.root) { n._linkDocs[k] = { root: doc.root }; visit(doc.root, stack.concat([lower]), depth + 1); }
      }));
    });
    (n.children || []).forEach(function(c) { visit(c, stack, depth); });
    return Promise.all(ps);
  }
  try { visit(tree, [], 0); } catch (e) { clientLog('warn', 'attach.preload 失败', { error: String(e && e.message || e) }); }
  if (fileChecks.length) {
    jobs.push(checkLinks(fileChecks.map(function(x) { return x.entry; })).then(function(results) {
      results.forEach(function(r, i) { var x = fileChecks[i]; if (x) x.node._linkState[x.key] = r; });
    }));
  }
  return Promise.all(jobs).then(function() { clientLog('info', 'attach.preload', { files: fileChecks.length, ms: fmtMs(t0) }); });
}
S.linkHooks = { preloadLinkDocs: preloadLinkDocs };

document.addEventListener('click', onLayerClick, false);
bindAttachEvents();
export { renderLinkLayer, openLinkedMap, preloadLinkDocs, openAttachEditor };
