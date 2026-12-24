// 2026-12-24 节点挂载（map 思维导图 / file 参考文件 / url 超链接）
// 设计：挂载不进入 S.data.children（不改变序列化、布局、Deck 遍历）；画布上由“挂载层”独立渲染
// 图标节点、地址标签与只读导图投影（_projected），连线自绘到 S.svg。方案见《VCSOP-节点挂载参考文件与思维导图方案》。
import { VCSOPParser } from '../../core/format.js';
import { clientLog } from '../../core/logger.js';
import { showToastMsg } from '../../core/ui/toast.js';
import { generateUUID } from '../../core/utils.js';
import { saveState } from './history.js';
import { assignPositions, computeSubtreeH, createDropdown, createEmojiDropdown, fullRender, getNodeW } from './layout.js';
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
// 2026-12-24 23:xx 按用户反馈调整：图标 ×1.5（22→33），图标与父节点横向距离 ×1.5（16→24），图标间距 ×2（6→12）
var ICON_SIZE = 33, ICON_GAP_X = 24, ROW_GAP = 12, ADDR_MAX_W = 220, ADDR_OFFSET = 8;
var LINK_DEPTH_MAX = 20;
var SVG_NS = 'http://www.w3.org/2000/svg';

S.linkDocs = S.linkDocs || {};       // linkKey -> { state, root, error, mtime, warnings }
S.linkOpen = S.linkOpen || {};       // link.id -> 是否展开投影
S.linkAddr = S.linkAddr || {};       // link.id -> 是否显示地址
var DOC_CACHE = {};                  // 小写 path -> { mtime, result }（展开/Deck 预载共用）
var returnStack = [];                // “打开此导图为当前文件”的返回栈
var openingForLink = null;           // 正在为挂载链接打开文件（用于保留返回栈）
var attach = null;                   // 挂载编辑草稿
var fb = { cwd: '', sel: null };     // 内置本机文件浏览器（系统对话框不可用时的兜底）
S.linkPos = S.linkPos || {};         // link.id -> { idx, idy, rdx, rdy }：用户拖动的偏移（仅本次会话，不写入文件）
function linkPos(id) { if (!S.linkPos[id]) S.linkPos[id] = { idx: 0, idy: 0, rdx: 0, rdy: 0 }; return S.linkPos[id]; }

function keyOf(l) { try { return VCSOPParser.linkKey(l); } catch (e) { return ''; } }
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
function fmtSize(n) { n = +n || 0; if (n < 1024) return n + ' B'; if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'; return (n / 1024 / 1024).toFixed(1) + ' MB'; }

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
  return link.path;
}

// 实线连线（2026-12-24：用户要求不再使用虚线）
function addSvgPath(x1, y1, x2, y2, cls, stroke) {
  var midX = (x1 + x2) / 2;
  var path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M ' + x1 + ' ' + y1 + ' C ' + midX + ' ' + y1 + ', ' + midX + ' ' + y2 + ', ' + x2 + ' ' + y2);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', stroke || '#8a8a8a');
  path.setAttribute('stroke-width', '1');
  path.setAttribute('class', cls || 'link-path');
  S.svg.appendChild(path);
}

// ---------- 只读投影：与画布节点同一套 DOM/CSS（不绑定编辑事件） ----------
var PRIORITY_NUM = { '1️⃣': '1', '2️⃣': '2', '3️⃣': '3', '4️⃣': '4', '5️⃣': '5' };
// 2026-12-25：第二行（状态/类型/优先级/主线）复用画布节点的 createDropdown/createEmojiDropdown 同一套 DOM 与样式；
// 只读 → 去掉下拉菜单与“▾”三角，保留与普通节点一致的 2px 间距和独立方块。
function projTriggers(node) {
  var list = [];
  if (node.status && S.STATUS_MAP[node.status]) list.push(createDropdown(node, 'status', S.STATUS_MAP, node.status));
  if (node.type && S.TYPE_MAP[node.type]) list.push(createDropdown(node, 'type', S.TYPE_MAP, node.type));
  if (node.priority) list.push(createEmojiDropdown(node, 'priority', ['1️⃣','2️⃣','3️⃣','4️⃣','5️⃣'], node.priority));
  if (node.mainline) list.push(createEmojiDropdown(node, 'mainline', ['🔴','🟢'], node.mainline));
  list.forEach(function(dd) {
    var menu = dd.querySelector('.node-dropdown-menu'); if (menu) menu.remove();
    var arrow = dd.querySelector('.node-dropdown-arrow'); if (arrow) arrow.remove();
    dd.removeAttribute('data-node-id');
    dd.classList.add('is-readonly');
    dd.title = '只读：编辑请用“打开此导图为当前文件”';
  });
  return list;
}
function createProjNodeEl(node, link) {
  var e = el('div', 'mindmap-node link-proj-node');
  e.setAttribute('data-link-id', link.id || '');
  e.setAttribute('data-proj-id', node.id || '');
  if (node.priority && PRIORITY_NUM[node.priority]) { e.setAttribute('data-priority', node.priority); e.setAttribute('data-priority-num', PRIORITY_NUM[node.priority]); e.classList.add('priority-' + PRIORITY_NUM[node.priority]); }
  if (node.status) e.setAttribute('data-status', node.status);
  if (node.mainline) e.setAttribute('data-mainline', node.mainline);
  if (node.mainline === '🔴') e.classList.add('red-border');
  if (node.status === 'O') e.classList.add('ongoing-bg');
  if (node.status === 'D') e.classList.add('done-bg');
  if (node.status === 'C') e.classList.add('cancel-bg');
  e.style.left = node._x + 'px';
  e.style.top = node._y + 'px';
  e.style.transform = 'translate(-50%,-50%)';
  e.style.width = getNodeW(node) + 'px';
  var name = el('div', 'node-name-area' + ((!node.title || node.title === '新节点') ? ' is-placeholder' : ''));
  name.appendChild(el('span', 'node-seq', (node.seq != null ? node.seq : '') + (node.seq != null ? '. ' : '')));
  name.appendChild(el('span', 'node-title-text', node.title || '新节点'));
  e.appendChild(name);
  var opts = el('div', 'node-options-area');
  projTriggers(node).forEach(function(t) { opts.appendChild(t); });
  e.appendChild(opts);
  if ((node.children || []).length) {
    var ci = el('span', 'node-collapse-toggle', node.collapsed ? '+' : '−');
    ci.title = node.collapsed ? '展开子节点' : '折叠子节点';
    e.appendChild(ci);
  }
  e.title = '只读投影（来自 ' + link.path + '）：点击展开/折叠；编辑请用右侧“打开此导图为当前文件”';
  return e;
}
function nodeWOf(n) { return getNodeW(n); }
function drawProjConns(n) {
  if (n.collapsed || !(n.children || []).length) return;
  n.children.forEach(function(c) {
    addSvgPath(n._x + nodeWOf(n) / 2, n._y, c._x - nodeWOf(c) / 2, c._y, 'link-proj-path normal-path', c.mainline === '🔴' ? '#e02020' : '#ffffff');
    drawProjConns(c);
  });
}
function renderProjNode(layer, link, n) {
  if (n.collapsed) return;
  (n.children || []).forEach(function(c) {
    layer.appendChild(createProjNodeEl(c, link));
    renderProjNode(layer, link, c);
  });
}

// 2026-12-25：挂载图标放在“该节点整棵可见子树”的右侧，避免与子节点/子节点连线相互遮挡
function subtreeRight(node) {
  var r = node._x + getNodeW(node) / 2;
  if (!node.collapsed) (node.children || []).forEach(function(c) { var cr = subtreeRight(c); if (cr > r) r = cr; });
  return r;
}
function shiftProjY(n, dy) { n._y += dy; (n.collapsed ? [] : (n.children || [])).forEach(function(c) { shiftProjY(c, dy); }); }
function projBounds(n, b) {
  var h = n._subtreeH || S.EST_H;
  if (n._y - h / 2 < b.minY) b.minY = n._y - h / 2;
  if (n._y + h / 2 > b.maxY) b.maxY = n._y + h / 2;
  if (!n.collapsed) (n.children || []).forEach(function(c) { projBounds(c, b); });
  return b;
}

function renderLinkLayer() {
  if (!S.content || !S.data || !S.svg) return;
  var t0 = performance.now();
  var old = S.content.querySelector('.link-layer');
  if (old) old.remove();
  // 2026-12-25 修复：单独重绘挂载层时（点投影折叠/展开、刷新）必须清掉旧的挂载连线，
  // 否则折叠后连线不消失、重复叠加导致与节点错位。
  var oldPaths = S.svg.querySelectorAll('path.link-path, path.link-proj-path');
  for (var op = 0; op < oldPaths.length; op++) oldPaths[op].remove();
  S.subtreeHCacheVer++;
  var layer = el('div', 'link-layer');
  var count = 0;
  (function walk(node) {
    var links = nodeLinks(node).filter(function(l) { return l && (l.type === 'map' || l.type === 'file' || l.type === 'url'); });
    if (links.length) {
      var right = node._x + getNodeW(node) / 2;
      var baseLeft = Math.max(right, subtreeRight(node)) + ICON_GAP_X;
      var rowH = ICON_SIZE + ROW_GAP;
      var top = node._y - (links.length * rowH - ROW_GAP) / 2 + ICON_SIZE / 2;
      var lanes = []; // 同一节点上已展开的投影占用的纵向区间，后续投影自动下移避开
      links.forEach(function(l, i) {
        var p = linkPos(l.id);
        var iconCx = baseLeft + ICON_SIZE / 2 + p.idx;
        var cy = top + i * rowH + p.idy;
        var iconLeft = iconCx - ICON_SIZE / 2;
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
        addSvgPath(node._x + getNodeW(node) / 2, node._y, iconLeft, cy, 'link-path', '#8a8a8a');
        count++;
        if (S.linkAddr[l.id] && (l.type === 'file' || l.type === 'url')) {
          var a = el('div', 'link-addr', stl && (st.state === 'missing' || st.state === 'invalid') ? stl + '：' + linkAddrText(l) : linkAddrText(l));
          a.style.left = (iconLeft + ICON_SIZE + ADDR_OFFSET) + 'px';
          a.style.top = cy + 'px';
          a.style.maxWidth = ADDR_MAX_W + 'px';
          a.title = linkAddrText(l) + (st && st.external ? '\n（本机外部绝对路径，换电脑可能失效）' : '');
          layer.appendChild(a);
        }
        if (l.type === 'map' && S.linkOpen[l.id]) {
          var doc = S.linkDocs[keyOf(l)];
          var root = doc && doc.root;
          if (root) {
            var rootLeft = iconLeft + ICON_SIZE + S.H_GAP + p.rdx;
            var widths = {};
            computeSubtreeH(root, widths);
            assignPositions(root, rootLeft, cy + p.rdy, widths);
            var bb = projBounds(root, { minY: Infinity, maxY: -Infinity });
            lanes.forEach(function(ln) {
              var b = projBounds(root, { minY: Infinity, maxY: -Infinity });
              if (b.minY < ln.maxY + 16 && b.maxY > ln.minY - 16) shiftProjY(root, ln.maxY + 16 - b.minY);
            });
            bb = projBounds(root, { minY: Infinity, maxY: -Infinity });
            lanes.push(bb);
            addSvgPath(iconLeft + ICON_SIZE, cy, root._x - nodeWOf(root) / 2, root._y, 'link-proj-path normal-path', '#8a8a8a');
            drawProjConns(root);
            layer.appendChild(createProjNodeEl(root, l));
            renderProjNode(layer, l, root);
          } else if (doc && (doc.state === 'parse-error' || doc.state === 'missing')) {
            var er = el('div', 'link-addr is-error', (doc.state === 'parse-error' ? '导图格式错误：' : '文件缺失：') + mapBaseName(l.path));
            er.style.left = (iconLeft + ICON_SIZE + ADDR_OFFSET) + 'px';
            er.style.top = cy + 'px';
            er.title = doc.error || '';
            layer.appendChild(er);
          }
        }
      });
    }
    if (!node.collapsed) (node.children || []).forEach(walk);
  })(S.data);
  bindLayerDrag(layer);
  S.content.appendChild(layer);
  if (count) clientLog('info', 'attach.render', { icons: count, ms: fmtMs(t0) });
}

// 挂载图标/投影拖动（只移动显示位置与连线，不修改任何节点数据；偏移仅本次会话有效）
var linkDrag = null, suppressLinkClick = false, dragRaf = 0;
function scheduleLayerRender() {
  if (dragRaf) return;
  dragRaf = requestAnimationFrame(function() { dragRaf = 0; renderLinkLayer(); });
}
function bindLayerDrag(layer) {
  layer.addEventListener('mousedown', function(e) {
    if (e.button !== 0 || !e.target.closest) return;
    var pj = e.target.closest('.link-proj-node');
    var ic = e.target.closest('.link-node');
    var t = pj || ic;
    if (!t) return;
    e.preventDefault(); e.stopPropagation();
    linkDrag = { kind: pj ? 'proj' : 'icon', id: t.getAttribute('data-link-id'), x: e.clientX, y: e.clientY, moved: false };
  });
}
document.addEventListener('mousemove', function(e) {
  if (!linkDrag) return;
  var s = S.scale || 1;
  var dx = (e.clientX - linkDrag.x) / s, dy = (e.clientY - linkDrag.y) / s;
  if (!linkDrag.moved && Math.abs(e.clientX - linkDrag.x) + Math.abs(e.clientY - linkDrag.y) < 3) return;
  linkDrag.moved = true;
  var p = linkPos(linkDrag.id);
  if (linkDrag.kind === 'icon') { p.idx += dx; p.idy += dy; } else { p.rdx += dx; p.rdy += dy; }
  linkDrag.x = e.clientX; linkDrag.y = e.clientY;
  scheduleLayerRender();
});
document.addEventListener('mouseup', function() {
  if (!linkDrag) return;
  if (linkDrag.moved) {
    suppressLinkClick = true;
    setTimeout(function() { suppressLinkClick = false; }, 0);
    clientLog('info', 'attach.drag', { kind: linkDrag.kind, link: linkDrag.id });
  }
  linkDrag = null;
});
function resetLinkDocs() {
  DOC_CACHE = {};
  S.linkDocs = {};
  S.linkOpen = {};
  S.linkPos = {};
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
  if (suppressLinkClick) { suppressLinkClick = false; e.stopPropagation(); return; }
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
  tx.textContent = '← 返回 ' + returnStack[0].file + (top.ownerTitle ? ' › ' + top.ownerTitle : '');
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
  // 2026-12-25：打开/切换当前文件时清空被挂导图缓存与展开/拖动状态，
  // 再展开挂载图标会重新读取（/api/links/check 取 mtime），因此能立即看到 B 导图的最新内容。
  resetLinkDocs();
  if (typeof S.linkLayerRender === 'function') S.linkLayerRender();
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
  m.title = msg || '';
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
  if (path.split('/').indexOf('..') >= 0) { attachSetMsg('路径不能包含 ..：' + p, true); return; }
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
  hideFilePicker();
  hideFileBrowser();
  $id('attachOverlay').style.display = 'none';
  $id('attachConfirm').style.display = 'none';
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

// ---------- 本机文件选择：系统对话框 + 内置浏览器兜底 ----------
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
      if (res.status !== 200 || !res.json) { attachDialogFallback('系统对话框不可用（HTTP ' + res.status + '）'); return; }
      if (res.json.cancelled) { attachSetMsg('已取消选择'); return; }
      if (res.json.error) { attachDialogFallback(res.json.error, !!res.json.remote); return; }
      if (res.json.path) { attachAddFile(res.json.path); clientLog('info', 'attach.dialog.result', { ms: fmtMs(t0), ok: true }); }
    })
    .catch(function(e) {
      btn.disabled = false;
      attachDialogFallback('系统对话框调用失败：' + (e && e.message || e));
    });
}
function attachDialogFallback(err, remote) {
  var msg = (remote ? err : '系统对话框不可用：' + err) + '。已切换到“选择本机文件”窗口';
  attachSetMsg(msg, true);
  showToastMsg(remote ? '远程访问：已打开服务器电脑的文件选择窗口' : '系统对话框不可用，已打开内置文件选择窗口');
  clientLog('warn', 'attach.dialog.fallback', { remote: !!remote, error: String(err || '').slice(0, 300) });
  fb.cwd = fb.cwd || (attach && attach.lastDir) || '';
  showFileBrowser(fb.cwd);
}
function showFileBrowser(path) {
  $id('fileBrowserOverlay').style.display = 'flex';
  fb.sel = null;
  fbPickLabel();
  fbLoad(path || fb.cwd || '');
}
function hideFileBrowser() {
  var o = $id('fileBrowserOverlay');
  if (o) o.style.display = 'none';
}
function fbPickLabel() {
  var s = $id('fbSelected'), b = $id('fbPickBtn');
  if (!s || !b) return;
  if (fb.sel) { s.textContent = '已选：' + fb.sel; s.title = fb.sel; b.disabled = false; }
  else { s.textContent = '单击选择文件（单击文件夹进入）'; s.title = ''; b.disabled = true; }
}
function fbLoad(p) {
  var list = $id('fbList');
  list.innerHTML = '';
  list.appendChild(el('div', 'attach-empty', '正在读取…'));
  fetch('/api/dialog/browse?path=' + encodeURIComponent(p || ''))
    .then(function(r) { return r.json().then(function(j) { return { status: r.status, json: j }; }); })
    .then(function(res) {
      if (res.status !== 200 || !res.json || res.json.error) {
        list.innerHTML = '';
        list.appendChild(el('div', 'attach-empty is-err', '无法读取目录：' + ((res.json && res.json.error) || ('HTTP ' + res.status))));
        return;
      }
      fbRender(res.json);
    })
    .catch(function(e) {
      list.innerHTML = '';
      list.appendChild(el('div', 'attach-empty is-err', '网络错误：' + (e && e.message || e)));
    });
}
function fbRender(j) {
  fb.cwd = j.path;
  fb.parent = j.parent || '';
  $id('fbRemoteHint').textContent = j.remote ? ('远程访问：当前浏览的是运行服务电脑（' + (j.client || '服务器') + ' 所在电脑）的文件；浏览器安全限制无法获取 ' + (j.client ? '本机' : '客户端') + ' 文件的完整路径，挂载路径以服务器电脑为准') : '';
  $id('fbPathInput').value = j.path;
  $id('fbUpBtn').disabled = !j.parent;
  var rs = $id('fbRoots');
  rs.innerHTML = '';
  (j.roots || []).forEach(function(r) {
    var o = document.createElement('option');
    o.value = r.path; o.textContent = r.label + '（' + r.path + '）';
    rs.appendChild(o);
  });
  var list = $id('fbList');
  list.innerHTML = '';
  var entries = j.entries || [];
  $id('fbMsg').textContent = entries.length + ' 项' + (j.truncated ? '（仅显示前 3000 项）' : '');
  if (!entries.length) list.appendChild(el('div', 'attach-empty', '（空文件夹）'));
  entries.forEach(function(x) {
    var row = el('div', 'fb-item' + (x.dir ? ' is-dir' : ''));
    var fi = document.createElement('img'); fi.className = 'fb-icon'; fi.src = x.dir ? 'assets/icon-folder.png' : 'assets/icon-file.png'; fi.alt = x.dir ? '文件夹' : '文件'; row.appendChild(fi);
    row.appendChild(el('span', 'fb-name', x.name));
    row.appendChild(el('span', 'fb-size', x.dir ? '' : fmtSize(x.size)));
    row.title = x.path;
    row.addEventListener('click', function() {
      list.querySelectorAll('.fb-item.selected').forEach(function(e) { e.classList.remove('selected'); });
      row.classList.add('selected');
      fb.sel = x.dir ? null : x.path;
      fbPickLabel();
    });
    row.addEventListener('dblclick', function() { if (x.dir) fbLoad(x.path); else fbPick(); });
    list.appendChild(row);
  });
  clientLog('info', 'attach.dialog.browse', { path: j.path, count: entries.length });
}
function fbPick() {
  if (!fb.sel) return;
  if (attach) attach.lastDir = pathSep(fb.sel).replace(/\/[^/]*$/, '');
  attachAddFile(fb.sel);
  hideFileBrowser();
  clientLog('info', 'attach.dialog.result', { ok: true, via: 'browse' });
}
function bindFileBrowser() {
  $id('fbCloseBtn').addEventListener('click', hideFileBrowser);
  $id('fbCancelBtn').addEventListener('click', hideFileBrowser);
  $id('fbPickBtn').addEventListener('click', fbPick);
  $id('fbUpBtn').addEventListener('click', function() { if (fb.parent) fbLoad(fb.parent); });
  $id('fbGoBtn').addEventListener('click', function() { fbLoad($id('fbPathInput').value); });
  $id('fbPathInput').addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); fbLoad(this.value); } });
  $id('fbRoots').addEventListener('change', function() { if (this.value) fbLoad(this.value); });
  var fl = $id('fbList');
  // 列表自己滚动（滚轮/触控板），不冒泡到画布平移
  fl.addEventListener('wheel', function(e) { e.stopPropagation(); }, { passive: true });
}

function bindAttachEvents() {
  $id('attachBtn').addEventListener('click', function(e) { e.stopPropagation(); openAttachEditor(); });
  var ov = $id('attachOverlay');
  ['mousedown', 'pointerdown'].forEach(function(ev) { ov.addEventListener(ev, function(e) { e.stopPropagation(); }); });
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
  bindFileBrowser();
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
    var fbOv = document.getElementById('fileBrowserOverlay');
    if (fbOv && fbOv.style.display === 'flex') { e.preventDefault(); e.stopImmediatePropagation(); hideFileBrowser(); return; }
    var fp = document.getElementById('filePickerOverlay');
    if (fp && fp.style.display === 'flex') { e.stopPropagation(); hideFilePicker(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    requestCloseAttach();
  }
}, true);

// 2026-12-25：被挂导图文件更新后，窗口重新获得焦点时自动复查已展开的导图（按 mtime 判断，未变则复用缓存）
function revalidateOpenMaps() {
  if (!S.data) return;
  var jobs = [];
  (function walk(n) {
    if (!n) return;
    nodeLinks(n).forEach(function(l) {
      if (!l || l.type !== 'map' || !S.linkOpen[l.id]) return;
      var k = keyOf(l);
      jobs.push(loadMapDoc(l.path).then(function(doc) {
        n._linkState = n._linkState || {};
        if (doc.state !== 'ok') { n._linkState[k] = { state: doc.state }; return; }
        var old = S.linkDocs[k];
        if (old && old.root === doc.root) { n._linkState[k] = { state: 'ok', title: doc.title || '' }; return; }
        S.linkDocs[k] = doc;
        n._linkState[k] = { state: 'ok', title: doc.title || '' };
        clientLog('info', 'attach.reload.map', { path: l.path, nodes: (function c(x) { return x ? 1 + (x.children || []).reduce(function(a, y) { return a + c(y); }, 0) : 0; })(doc.root) });
      }));
    });
    if (!n.collapsed) (n.children || []).forEach(walk);
  })(S.data);
  if (!jobs.length) return;
  Promise.all(jobs).then(function() { renderLinkLayer(); }).catch(function() {});
}
var lastFocusCheck = 0;
window.addEventListener('focus', function() {
  var now = Date.now();
  if (now - lastFocusCheck < 1500) return;
  lastFocusCheck = now;
  revalidateOpenMaps();
});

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
