// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { refreshMdEditorFromCanvas } from './md.js';
import { refreshNodeViews, scheduleTodolistRefresh, syncPanelFromNode, updateBasicInfo } from './panel.js';
import { bindSingleNodeEvents } from './selection.js';
import { scheduleTableUpdate } from './table.js';
import { buildParentMap, findNode, generateMetadata, scheduleAutoTempSave } from './tree.js';
import { S } from './state.js';

window.vcsopLayout = {
    set: function(o) {
      if (!o) return;
      var changed = false;
      if (+o.nodeW > 0 && +o.nodeW !== S.NODE_W) { S.NODE_W = +o.nodeW; changed = true; }
      if (+o.hGap >= 0 && +o.hGap !== S.H_GAP) { S.H_GAP = +o.hGap; changed = true; }
      if (+o.vGap >= 0 && +o.vGap !== S.V_GAP) { S.V_GAP = +o.vGap; changed = true; }
      if (changed && typeof S.data !== 'undefined' && S.data) {
        try { fullRender(); } catch (e) { console.error('重新布局失败', e); }
      }
    }
  };

function sortChildrenByYPos(node) {
    if (!node.children || node.children.length < 2) return;
    node.children.sort(function(a, b) {
      var ay = (typeof a._y === 'number') ? a._y : 0;
      var by = (typeof b._y === 'number') ? b._y : 0;
      return ay - by;
    });
    for (var i = 0; i < node.children.length; i++) {
      sortChildrenByYPos(node.children[i]);
    }
  }

function subtreeH(node) {
    // 优先读取缓存（同一布局周期内有效）
    if (node._subtreeHCacheVer === S.subtreeHCacheVer && node._subtreeHCache !== undefined) {
      return node._subtreeHCache;
    }
    var result;
    if (node.collapsed || !node.children.length) {
      result = S.EST_H;
    } else {
      var t = 0;
      for (var i=0; i<node.children.length; i++) {
        if (i>0) t += S.V_GAP;
        t += subtreeH(node.children[i]);
      }
      result = Math.max(S.EST_H, t);
    }
    node._subtreeHCache = result;
    node._subtreeHCacheVer = S.subtreeHCacheVer;
    return result;
  }

function layoutNode(node, x, y) {
    // If node has been manually positioned (dragged), keep its position
    if (node._manualPos && typeof node._x === 'number' && typeof node._y === 'number') {
      // Still layout children relative to this node's position
      if (!node.collapsed && node.children.length) {
        var totalH = subtreeH(node);
        var cy = node._y - totalH/2;
        for (var i=0; i<node.children.length; i++) {
          var ch = subtreeH(node.children[i]);
          layoutNode(node.children[i], node._x + S.NODE_W + S.H_GAP, cy + ch/2);
          cy += ch + S.V_GAP;
        }
      }
      return;
    }
    node._x = x; node._y = y;
    if (node.collapsed || !node.children.length) return;
    var totalH = subtreeH(node);
    var cy = y - totalH/2;
    for (var i=0; i<node.children.length; i++) {
      var ch = subtreeH(node.children[i]);
      layoutNode(node.children[i], x + S.NODE_W + S.H_GAP, cy + ch/2);
      cy += ch + S.V_GAP;
    }
  }

function createNodeEl(node) {
    var el = document.createElement('div');
    el.className = 'mindmap-node';
    el.setAttribute('data-id', node.id);
    if (node.priority) {
      el.setAttribute('data-priority', node.priority);
      var pm = {'1️⃣':'1','2️⃣':'2','3️⃣':'3','4️⃣':'4','5️⃣':'5'};
      if (pm[node.priority]) {
        el.setAttribute('data-priority-num', pm[node.priority]);
        el.classList.add('priority-' + pm[node.priority]);
      }
    }
    if (node.status) el.setAttribute('data-status', node.status);
    if (node.mainline) el.setAttribute('data-mainline', node.mainline);
    if (S.selectedIds.has(node.id)) el.classList.add('selected');
    if (node.mainline === '🔴') el.classList.add('red-border');
    if (node.status === 'O') el.classList.add('ongoing-bg');
    if (node.status === 'D') el.classList.add('done-bg');
    if (node.status === 'C') el.classList.add('cancel-bg');
    el.style.left = node._x + 'px';
    el.style.top = node._y + 'px';
    el.style.transform = 'translate(-50%,-50%)';
    if (node._customWidth) el.style.width = node._customWidth + 'px';

    // Name area
    var name = document.createElement('div');
    name.className = 'node-name-area' + ((!node.title || node.title === '新节点') ? ' is-placeholder' : '');
    name.contentEditable = 'false';
    var seqSpan = document.createElement('span');
    seqSpan.className = 'node-seq';
    seqSpan.contentEditable = 'false';
    seqSpan.textContent = node.seq + '. ';
    name.appendChild(seqSpan);
    var titleSpan = document.createElement('span');
    titleSpan.className = 'node-title-text';
    titleSpan.textContent = node.title || '新节点';
    name.appendChild(titleSpan);
    name.setAttribute('data-node-id', node.id);
    if (node._truncText) {
      name.style.maxHeight = '54px';
      name.style.overflow = 'hidden';
    }
    el.appendChild(name);

    // Options area
    var opts = document.createElement('div');
    opts.className = 'node-options-area';

    // Status dropdown
    opts.appendChild(createDropdown(node, 'status', S.STATUS_MAP, node.status));
    // Type dropdown
    opts.appendChild(createDropdown(node, 'type', S.TYPE_MAP, node.type));
    // Priority dropdown
    opts.appendChild(createEmojiDropdown(node, 'priority', ['1️⃣','2️⃣','3️⃣','4️⃣','5️⃣'], node.priority));
    // Mainline dropdown
    opts.appendChild(createEmojiDropdown(node, 'mainline', ['🔴','🟢'], node.mainline));

    // Collapse toggle button (on right edge center)
    if (node.children.length > 0) {
      var ci = document.createElement('span');
      ci.className = 'node-collapse-toggle';
      ci.textContent = node.collapsed ? '+' : '−';
      ci.setAttribute('data-id', node.id);
      ci.title = node.collapsed ? '展开子节点' : '折叠子节点';
      el.appendChild(ci);
    }

    el.appendChild(opts);
    // 创建节点时立即绑定事件，避免后续 renderNodes 后重复遍历绑定
    bindSingleNodeEvents(el);
    return el;
  }

function createDropdown(node, field, iconMap, selected) {
    var dd = document.createElement('div');
    dd.className = 'node-dropdown';
    dd.setAttribute('data-field', field);
    dd.setAttribute('data-node-id', node.id);

    var trigger = document.createElement('div');
    trigger.className = 'node-dropdown-trigger';
    var img = document.createElement('img');
    img.className = 'node-dropdown-icon';
    img.src = iconMap[selected]; // 2026-12-27 第 7 轮：映射里已是 'assets/…' 完整路径（dist 为带 hash 的 ?url）
    img.alt = selected;
    var arrow = document.createElement('span');
    arrow.className = 'node-dropdown-arrow';
    arrow.textContent = '▾';
    trigger.appendChild(img);
    trigger.appendChild(arrow);

    var menu = document.createElement('div');
    menu.className = 'node-dropdown-menu';
    var keys = Object.keys(iconMap);
    for (var i=0; i<keys.length; i++) {
      var item = document.createElement('div');
      item.className = 'node-dropdown-item';
      if (keys[i]===selected) item.classList.add('selected');
      item.setAttribute('data-value', keys[i]);
      var itemImg = document.createElement('img');
      itemImg.src = iconMap[keys[i]];
      itemImg.alt = keys[i];
      item.appendChild(itemImg);
      menu.appendChild(item);
    }

    dd.appendChild(trigger);
    dd.appendChild(menu);
    return dd;
  }

function createEmojiDropdown(node, field, options, selected) {
    var dd = document.createElement('div');
    dd.className = 'node-dropdown';
    dd.setAttribute('data-field', field);
    dd.setAttribute('data-node-id', node.id);

    var trigger = document.createElement('div');
    trigger.className = 'node-dropdown-trigger';
    var emoji = document.createElement('span');
    emoji.className = 'node-dropdown-emoji';
    emoji.textContent = selected;
    var arrow = document.createElement('span');
    arrow.className = 'node-dropdown-arrow';
    arrow.textContent = '▾';
    trigger.appendChild(emoji);
    trigger.appendChild(arrow);

    var menu = document.createElement('div');
    menu.className = 'node-dropdown-menu';
    for (var i=0; i<options.length; i++) {
      var item = document.createElement('div');
      item.className = 'node-dropdown-item';
      if (options[i]===selected) item.classList.add('selected');
      item.setAttribute('data-value', options[i]);
      var sp = document.createElement('span');
      sp.textContent = options[i];
      item.appendChild(sp);
      menu.appendChild(item);
    }

    dd.appendChild(trigger);
    dd.appendChild(menu);
    return dd;
  }

function fullRender(opts) {
    // 使 subtreeH 缓存失效，确保布局使用最新数据
    S.subtreeHCacheVer++;
    buildParentMap(S.data);
    // Check if any node has custom width - if so, use variable width layout
    var hasCustomWidth = (function check(n) {
      if (n._customWidth) return true;
      for (var i = 0; i < (n.children || []).length; i++) {
        if (check(n.children[i])) return true;
      }
      return false;
    })(S.data);
    if (hasCustomWidth) {
      var widths = {};
      (function collect(n) { widths[n.id] = n._customWidth || S.NODE_W; (n.children || []).forEach(collect); })(S.data);
      layoutNodeVariableWidth(S.data, 0, 0, widths);
    } else {
      layoutNode(S.data, 0, 0);
    }
    renderNodes();
    renderConnections();
    syncPanelFromNode();
    updateBasicInfo();
    // Sync markdown panel if open (but not if the update came from textarea itself)
    refreshMdEditorFromCanvas();
    scheduleTodolistRefresh();
    scheduleTableUpdate();
    if (!opts || !opts.skipTempSave) scheduleAutoTempSave();
  }

function updateSingleNode(nodeId) {
    var node = findNode(S.data, nodeId);
    if (!node) return;
    node.nodeInfo = generateMetadata(node);
    refreshNodeViews(node);
    if (S.selectedIds.size <= 1) {
      syncPanelFromNode();
      updateBasicInfo();
    }
    // 画布上的节点标题修改后同步 MD 编辑器，避免点“暂存”时用旧文本回退画布
    refreshMdEditorFromCanvas();
    scheduleAutoTempSave();
  }

function renderNodes() {
    // 使用 DocumentFragment 批量插入，减少 DOM 重排次数
    var fragment = document.createDocumentFragment();
    (function appendNodeR(node) {
      fragment.appendChild(createNodeEl(node));
      if (!node.collapsed) {
        for (var i=0; i<node.children.length; i++) appendNodeR(node.children[i]);
      }
    })(S.data);
    S.content.innerHTML = '';
    S.content.appendChild(fragment);
    // 2026-12-27 第 8 轮批次 2 A：首屏占位根节点（index.html #bootRootNode，画布层 CSS 居中）由真实节点替换
    var bootRoot = document.getElementById('bootRootNode');
    if (bootRoot) bootRoot.remove();
  }

function renderNodeR(node) {
    S.content.appendChild(createNodeEl(node));
    if (!node.collapsed) {
      for (var i=0; i<node.children.length; i++) renderNodeR(node.children[i]);
    }
  }

function renderConnections() {
    S.svg.innerHTML = '';
    drawConns(S.data);
    // 2026-12-24 挂载：挂载图标节点/投影/连线由 links.js 渲染（S.linkLayerRender 由 links.js 注册，避免循环依赖）
    if (typeof S.linkLayerRender === 'function') {
      try { S.linkLayerRender(); } catch (e) { console.error('挂载层渲染失败', e); }
    }
  }

function getNodeW(node) { return node._customWidth || S.NODE_W; }

function drawConns(node) {
    if (node.collapsed || !node.children.length) return;
    for (var i=0; i<node.children.length; i++) {
      var c = node.children[i];
      // Node center is (node._x, node._y) due to translate(-50%,-50%)
      // Start: right edge center of parent
      var x1 = node._x + getNodeW(node) / 2;
      var y1 = node._y;
      // End: left edge center of child
      var x2 = c._x - getNodeW(c) / 2;
      var y2 = c._y;
      // Bezier curve - use midpoint for smooth S-curve in any direction
      var midX = (x1 + x2) / 2;
      var path = document.createElementNS('http://www.w3.org/2000/svg','path');
      path.setAttribute('d','M '+x1+' '+y1+' C '+midX+' '+y1+', '+midX+' '+y2+', '+x2+' '+y2);
      // If child's mainline is 🔴, use red; otherwise white
      path.setAttribute('stroke', c.mainline === '🔴' ? '#e02020' : '#ffffff');
      path.setAttribute('stroke-width','1');
      path.setAttribute('fill','none');
      if (c.mainline === '🔴') {
        path.classList.add('mainline-path');
      } else {
        path.classList.add('normal-path');
      }
      S.svg.appendChild(path);
      drawConns(c);
    }
  }

function initCanvas() {
    var rect = S.canvas.getBoundingClientRect();
    S.panX = rect.width / 2;
    S.panY = rect.height / 2;
    updateTransform();
  }

function centerCanvas() {
    initCanvas();
  }

function expandAllNodes(node) {
    node.collapsed = false;
    if (node.children) node.children.forEach(function(c){ expandAllNodes(c); });
  }

function collapseAllNodes(node) {
    if (node.children && node.children.length > 0) node.collapsed = true;
    if (node.children) node.children.forEach(function(c){ collapseAllNodes(c); });
  }

function zoomIn() { S.scale = Math.min(5, S.scale + 0.1); updateTransform(); }

function zoomOut() { S.scale = Math.max(0.1, S.scale - 0.1); updateTransform(); }

function resetZoom() { S.scale = 1; updateTransform(); }

function alignLayout() {
    // Sort children by current Y position before layout
    sortChildrenByYPos(S.data);
    // Clear all manual positions so layout recalculates
    (function clearManual(n) { n._manualPos = false; n._customWidth = null; n._truncText = false; (n.children || []).forEach(clearManual); })(S.data);
    // Reset zoom
    S.scale = 1;
    // Count text lines and calculate custom widths (same as relayout)
    var BASE_W = 130;
    var nodeWidths = {};
    (function countLines(n) {
      var lc = getNodeLineCount(n);
      if (lc > 9) nodeWidths[n.id] = BASE_W * 2;
      else if (lc > 6) nodeWidths[n.id] = BASE_W * 2;
      else if (lc > 3) nodeWidths[n.id] = BASE_W * 1.5;
      else nodeWidths[n.id] = BASE_W;
      (n.children || []).forEach(countLines);
    })(S.data);
    // Set custom widths
    (function setWidths(n) { n._customWidth = nodeWidths[n.id]; if (nodeWidths[n.id] > BASE_W * 1.5) n._truncText = true; (n.children || []).forEach(setWidths); })(S.data);
    // Layout with variable widths (left-aligned children)
    layoutNodeVariableWidth(S.data, 0, 0, nodeWidths);
    // Build parent map and update metadata
    buildParentMap(S.data);
    (function updateMeta(n, lv) { n.nodeInfo = generateMetadata(n, lv); (n.children || []).forEach(function(c) { updateMeta(c, lv + 1); }); })(S.data, 0);
    // Render without re-layout (positions already set by layoutNodeVariableWidth)
    renderNodes();
    renderConnections();
    syncPanelFromNode();
    updateBasicInfo();
    // Position root: left edge 10px from page left, centered vertically
    var canvasRect = document.getElementById('mindmapCanvas').getBoundingClientRect();
    var canvasH = canvasRect.height;
    S.panX = 5 + (nodeWidths[S.data.id] || BASE_W) / 2;
    S.panY = canvasH / 2;
    updateTransform();
  }

function showAutoToast(msg) {
    var t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:#2d2d2d;color:#d4d4d4;padding:12px 24px;border-radius:4px;font-size:14px;z-index:99999;pointer-events:none;white-space:nowrap;';
    document.body.appendChild(t);
    setTimeout(function() { t.remove(); }, 2000);
  }

function relayout() {
    if (!S.selectedId) {
      showAutoToast('必须选择一个节点，才能以选中节点为中心对齐显示。');
      return;
    }
    // Sort children by current Y position before layout
    sortChildrenByYPos(S.data);
    // Step 1: Reset custom widths first so line count is calculated based on base width
    (function resetWidths(n) { n._customWidth = null; n._truncText = false; (n.children || []).forEach(resetWidths); })(S.data);

    // Step 2: Count text lines for each node and determine custom widths
    var BASE_W = 130;
    var nodeWidths = {}; // id -> width
    var nodeTrunc = {};  // id -> whether to truncate

    (function calcWidths(n) {
      var lineCount = getNodeLineCount(n);
      var w = BASE_W;
      var trunc = false;
      if (lineCount > 9) {
        w = BASE_W * 2;
        trunc = true;
      } else if (lineCount > 6) {
        w = BASE_W * 2;
      } else if (lineCount > 3) {
        w = BASE_W * 1.5;
      }
      nodeWidths[n.id] = w;
      nodeTrunc[n.id] = trunc;
      (n.children || []).forEach(calcWidths);
    })(S.data);

    // Step 3: Clear all manual positions so layout recalculates
    (function clearManual(n) { n._manualPos = false; (n.children || []).forEach(clearManual); })(S.data);

    // Step 3: Apply widths and truncation to node data first
    (function applyWidths(n) {
      n._customWidth = nodeWidths[n.id];
      n._truncText = nodeTrunc[n.id];
      (n.children || []).forEach(applyWidths);
    })(S.data);

    // Step 4: Recalculate layout using variable widths
    layoutNodeVariableWidth(S.data, 0, 0, nodeWidths);

    // Step 5: Rebuild parent map and update metadata
    buildParentMap(S.data);

    // Step 6: Render without re-layout (positions already set)
    renderNodes();
    renderConnections();
    syncPanelFromNode();
    updateBasicInfo();
    updateTransform();

    // Step 7: Center the selected node - left edge 10px from toolbar, vertically centered
    var selNode = findNode(S.data, S.selectedId);
    if (!selNode) { updateTransform(); return; }
    var selW = selNode._customWidth || S.NODE_W;
    var toolbarW = 36;
    S.panX = -(selNode._x - selW / 2) + toolbarW + 5;
    // Vertically center the selected node
    var canvasH = document.getElementById('mindmapCanvas').clientHeight;
    S.panY = canvasH / 2 - selNode._y;
    updateTransform();
  }

function getNodeLineCount(node) {
    // Estimate line count based on text length and node width
    var text = node.title || '';
    if (!text) return 1;
    var nodeW = node._customWidth || S.NODE_W;
    var usableW = nodeW - 8; // padding 4px each side
    var fontSize = 14;
    // CJK char ~14px, full-width punctuation ~14px, ASCII char ~8.4px average
    var cjkCount = 0, asciiCount = 0;
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code >= 0x4E00 && code <= 0x9FFF) cjkCount++;       // CJK Unified Ideographs
      else if (code >= 0x3000 && code <= 0x303F) cjkCount++;   // CJK Symbols and Punctuation (full-width)
      else if (code >= 0xFF00 && code <= 0xFFEF) cjkCount++;   // Full-width Forms
      else if (code >= 0xFE30 && code <= 0xFE4F) cjkCount++;   // CJK Compatibility Forms
      else asciiCount++;
    }
    // Use slightly wider estimates to account for font rendering
    var textWidth = cjkCount * fontSize + asciiCount * (fontSize * 0.65);
    // Add space for seq number prefix (e.g. "1. " rendered at 11px font)
    if (node.seq !== undefined) {
      var seqText = node.seq + '. ';
      textWidth += seqText.length * 7; // 11px font * 0.65 average width
    }
    var lineCount = Math.ceil(textWidth / usableW);
    return Math.max(1, lineCount);
  }

function layoutNodeVariableWidth(node, x, y, widths) {
    // Two-pass layout: bottom-up compute subtree heights, top-down assign positions
    // Pass 1: compute subtree bounding heights (bottom-up)
    computeSubtreeH(node, widths);
    // Pass 2: assign positions (top-down), starting from (x, y)
    assignPositions(node, x, y, widths);
  }

function computeSubtreeH(node, widths) {
    // 优先读取缓存（同一布局周期内有效）
    if (node._computeSubHVer === S.subtreeHCacheVer && node._computeSubHCache !== undefined) {
      node._subtreeH = node._computeSubHCache;
      return node._computeSubHCache;
    }
    var w = widths[node.id] || S.NODE_W;
    var selfH = getNodeHeight(node, w);
    var result;
    if (node.collapsed || !node.children.length) {
      result = selfH;
    } else {
      var totalChildH = 0;
      for (var i = 0; i < node.children.length; i++) {
        if (i > 0) totalChildH += S.V_GAP;
        totalChildH += computeSubtreeH(node.children[i], widths);
      }
      result = Math.max(selfH, totalChildH);
    }
    node._subtreeH = result;
    node._computeSubHCache = result;
    node._computeSubHVer = S.subtreeHCacheVer;
    return result;
  }

function assignPositions(node, x, y, widths) {
    var w = widths[node.id] || S.NODE_W;
    node._x = x + w / 2; // center point (for translate -50%)
    node._y = y;
    if (node.collapsed || !node.children.length) return;
    // All children left-aligned: their left edge starts at parent's right edge + H_GAP
    var childLeftEdge = x + w + S.H_GAP;
    // Distribute children vertically centered around parent's Y
    var totalChildH = 0;
    for (var i = 0; i < node.children.length; i++) {
      if (i > 0) totalChildH += S.V_GAP;
      totalChildH += node.children[i]._subtreeH;
    }
    var cy = y - totalChildH / 2;
    for (var i = 0; i < node.children.length; i++) {
      var ch = node.children[i]._subtreeH;
      assignPositions(node.children[i], childLeftEdge, cy + ch / 2, widths);
      cy += ch + S.V_GAP;
    }
  }

function getNodeHeight(node, width) {
    // Calculate actual rendered height of a node with generous safety margin
    // Name area: padding 3px top/bottom + lines + border-bottom 1px
    var lineCount = getNodeLineCount(node);
    var lineH = 14 * 1.3; // font-size 14px * line-height 1.3
    var nameH = 6 + lineCount * lineH + 1; // 3px padding top + 3px bottom + 1px border-bottom
    nameH = Math.max(nameH, 21); // min-height 20px + border
    if (node._truncText) nameH = Math.min(nameH, 6 + 3 * lineH + 1);
    // Options area: 4 dropdowns, each 19px + padding
    // With gap 2px and padding 2px top/bottom
    var optsW = width - 8; // padding 4px each side
    var triggerW = 28; // approximate width of each trigger (icon + arrow + padding)
    var triggersPerRow = Math.max(1, Math.floor((optsW + 2) / (triggerW + 2)));
    var numRows = Math.ceil(4 / triggersPerRow);
    var optsH = 4 + numRows * 19 + (numRows - 1) * 2; // padding 2+2 + triggers + gaps
    optsH = Math.max(optsH, 21); // min-height 21px
    // Border: 1px top + 1px bottom
    var borderH = 2;
    // Safety margin: 8px to account for font rendering differences and sub-pixel rounding
    return nameH + optsH + borderH + 8;
  }

function updateTransform() {
    S.content.style.transform = 'translate('+S.panX+'px,'+S.panY+'px) scale('+S.scale+')';
    S.svg.style.transform = 'translate('+S.panX+'px,'+S.panY+'px) scale('+S.scale+')';
    S.svg.style.transformOrigin = '0 0';
    S.zoomInd.textContent = Math.round(S.scale*100)+'%';
  }

export { alignLayout, assignPositions, centerCanvas, collapseAllNodes, computeSubtreeH, createDropdown, createEmojiDropdown, createNodeEl, drawConns, expandAllNodes, fullRender, getNodeHeight, getNodeLineCount, getNodeW, initCanvas, layoutNode, layoutNodeVariableWidth, relayout, renderConnections, renderNodeR, renderNodes, resetZoom, showAutoToast, sortChildrenByYPos, subtreeH, updateSingleNode, updateTransform, zoomIn, zoomOut };
