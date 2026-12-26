// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { showToastMsg } from '../../core/ui/toast.js';
import { fullRender, updateTransform } from './layout.js';
import { applyFieldToNode, scheduleTodolistRefresh } from './panel.js';
import { selectNode } from './selection.js';
import { findNode } from './tree.js';
import { S } from './state.js';

const todolistSearchBar = document.getElementById('todolistSearchBar');
const todolistSearchInput = document.getElementById('todolistSearchInput');
const todolistSearchType = document.getElementById('todolistSearchType');
const todolistSearchPriority = document.getElementById('todolistSearchPriority');
const todolistSearchStatus = document.getElementById('todolistSearchStatus');
const todolistSearchMainline = document.getElementById('todolistSearchMainline');
const todolistSearchExecBtn = document.getElementById('todolistSearchExecBtn');
document.getElementById('todolistBtn').addEventListener('click', function() {
    S.todolistOpen = !S.todolistOpen;
    if (S.todolistOpen) {
      S.todolistPanel.classList.add('todolist-panel-open');
      // 默认打开"正在进行"面板
      document.getElementById('ongoingTaskBtn').click();
    } else {
      S.todolistPanel.classList.remove('todolist-panel-open');
    }
  });

function getParentNode(nodeId, root) {
    // Find parent node by traversing the tree
    function findParent(current, targetId, parent) {
      if (current.id === targetId) return parent;
      for (var i = 0; i < (current.children || []).length; i++) {
        var result = findParent(current.children[i], targetId, current);
        if (result) return result;
      }
      return null;
    }
    return findParent(root, nodeId, null);
  }

function createTodolistNode(node) {
    var container = document.createElement('div');
    container.className = 'todolist-node';
    container.dataset.nodeId = node.id;
    
    // Apply ongoing background if status is 'O'
    if (node.status === 'O') {
      container.classList.add('ongoing-bg');
    }
    // Apply red border if mainline is 🔴
    if (node.mainline === '🔴') {
      container.classList.add('red-border');
    }
    
    // Node name area (title only, read-only)
    var nameArea = document.createElement('div');
    nameArea.className = 'node-name-area';
    
    var seq = document.createElement('span');
    seq.className = 'node-seq';
    seq.textContent = (node.seq || '') + '.';
    nameArea.appendChild(seq);
    
    var titleText = document.createElement('span');
    titleText.className = 'node-title-text';
    titleText.textContent = node.title || '未命名';
    nameArea.appendChild(titleText);
    
    container.appendChild(nameArea);
    
    // Node options area (config buttons)
    var optionsArea = document.createElement('div');
    optionsArea.className = 'node-options-area';
    
    // Status dropdown
    var statusDropdown = createTodolistDropdown(node, 'status', ['N', 'O', 'D', 'U', 'C'], '');
    optionsArea.appendChild(statusDropdown);
    
    // Type dropdown
    var typeDropdown = createTodolistDropdown(node, 'type', ['R', 'F', 'P'], '');
    optionsArea.appendChild(typeDropdown);
    
    // Priority dropdown
    var priorityDropdown = createTodolistDropdown(node, 'priority', ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'], '2️⃣');
    optionsArea.appendChild(priorityDropdown);
    
    // Mainline dropdown
    var mainlineDropdown = createTodolistDropdown(node, 'mainline', ['🔴', ''], '');
    optionsArea.appendChild(mainlineDropdown);
    
    container.appendChild(optionsArea);
    
    // Click to jump to node in canvas
    container.addEventListener('click', function(e) {
      // Don't trigger if clicking on dropdown
      if (e.target.closest('.node-dropdown')) return;
      jumpToNodeAndHighlight(node.id);
    });
    
    return container;
  }

function createTodolistDropdown(node, field, options, defaultValue) {
    // Icon paths for status and type
    var iconMap = {
      // 2026-12-27 第 7 轮：完整路径（dist 由 vite-plugin-asset-refs 改成带 hash 的 ?url）
      'status': { 'N': 'assets/icon-N-mini.jpg', 'O': 'assets/icon-O-mini.jpg', 'D': 'assets/icon-D-mini.jpg', 'U': 'assets/icon-U-mini.jpg', 'C': 'assets/icon-C-mini.jpg' },
      'type': { 'R': 'assets/icon-R-mini.jpg', 'F': 'assets/icon-F-mini.jpg', 'P': 'assets/icon-P-mini.jpg' }
    };
    var useIcon = field === 'status' || field === 'type';
    
    var dropdown = document.createElement('div');
    dropdown.className = 'node-dropdown';
    
    var trigger = document.createElement('div');
    trigger.className = 'node-dropdown-trigger';
    
    if (useIcon) {
      var icon = document.createElement('img');
      icon.className = 'node-dropdown-icon';
      var iconFile = iconMap[field][node[field] || defaultValue] || iconMap[field][options[0]];
      icon.src = iconFile;
      icon.alt = node[field] || defaultValue;
      trigger.appendChild(icon);
    } else {
      var emoji = document.createElement('span');
      emoji.className = 'node-dropdown-emoji';
      emoji.textContent = node[field] || defaultValue;
      trigger.appendChild(emoji);
    }
    
    var arrow = document.createElement('span');
    arrow.className = 'node-dropdown-arrow';
    arrow.textContent = '▼';
    trigger.appendChild(arrow);
    
    dropdown.appendChild(trigger);
    
    var menu = document.createElement('div');
    menu.className = 'node-dropdown-menu';
    
    options.forEach(function(opt) {
      var item = document.createElement('div');
      item.className = 'node-dropdown-item';
      item.dataset.value = opt;
      if (opt === (node[field] || defaultValue)) {
        item.classList.add('selected');
      }
      
      if (useIcon) {
        var itemIcon = document.createElement('img');
        var itemIconFile = iconMap[field][opt] || iconMap[field][options[0]];
        itemIcon.src = itemIconFile;
        itemIcon.alt = opt;
        item.appendChild(itemIcon);
      } else {
        var itemEmoji = document.createElement('span');
        itemEmoji.textContent = opt;
        item.appendChild(itemEmoji);
      }
      
      item.addEventListener('click', function(e) {
        e.stopPropagation();
        // B6：字段变更统一走 applyFieldToNode（更新节点/元数据/右侧面板/TodoList）
        applyFieldToNode(node, field, opt);
      });
      
      menu.appendChild(item);
    });
    
    dropdown.appendChild(menu);
    
    // Toggle menu on trigger click
    trigger.addEventListener('click', function(e) {
      e.stopPropagation();
      // Close other open dropdowns
      document.querySelectorAll('.todolist-node .node-dropdown.open').forEach(function(d) {
        if (d !== dropdown) d.classList.remove('open');
      });
      dropdown.classList.toggle('open');
    });
    
    return dropdown;
  }

function syncNodeConfigToCanvas(node) {
    // B6：保留旧接口，委托到统一入口（传入 field/value 时用该字段）
    if (node) { fullRender(); }
  }

function showTodolistControls(show) {
    var el = document.getElementById('todolistControls');
    if (el) el.style.display = show ? 'flex' : 'none';
    if (show) {
      var sel = document.getElementById('todolistSortSelect');
      if (sel) sel.value = todolistSortMode(S.activeTodolistTab);
    }
  }

function todolistSortMode(kind) {
    var sel = document.getElementById('todolistSortSelect');
    if (!sel) return kind === 'delayed' ? 'overdue' : 'priority';
    if (sel.dataset.userChanged !== '1') return kind === 'delayed' ? 'overdue' : 'priority';
    return sel.value;
  }

function todolistCreatedMs(n) {
    var s = String(n.created || '').trim().replace(' ', 'T');
    var t = Date.parse(s);
    return isNaN(t) ? Infinity : t;
  }

function todolistDueMs(n) { var t = todolistCreatedMs(n); return t === Infinity ? Infinity : t + (parseInt(n.estDays, 10) || 0) * 86400000; }

function filterTodolistNodes(nodes) {
    var f = document.getElementById('todolistFilterSelect');
    var v = f ? f.value : '';
    var mi = document.getElementById('todolistFilterModuleInput');
    var m = mi ? String(mi.value || '').trim().toLowerCase() : '';
    var parts = v ? v.split(':') : [];
    var field = parts[0] || '', val = parts.slice(1).join(':');
    return nodes.filter(function(n) {
      if (m && String(n.module || '').toLowerCase().indexOf(m) === -1) return false;
      if (!v) return true;
      if (field === 'status') return (n.status || 'N') === val;
      if (field === 'priority') return (n.priority || '2️⃣') === val;
      if (field === 'mainline') return (n.mainline || '🟢') === val;
      return true;
    });
  }

function sortTodolistNodes(nodes, kind) {
    var mode = todolistSortMode(kind);
    function pa(n) { return S.TODOLIST_PRIORITY[n.priority] || 9; }
    return nodes.slice().sort(function(a, b) {
      var x = pa(a), y = pa(b);
      if (mode === 'priority') {
        if (x !== y) return x - y;
        return todolistCreatedMs(a) - todolistCreatedMs(b);
      }
      if (mode === 'created') {
        var ca = todolistCreatedMs(a), cb = todolistCreatedMs(b);
        if (ca !== cb) return ca - cb;
        return x - y;
      }
      if (mode === 'due' || mode === 'overdue') {
        var da = todolistDueMs(a), db = todolistDueMs(b);
        if (da !== db) return da - db;
        return x - y;
      }
      var ta = String(a.title || ''), tb = String(b.title || '');
      var c = ta.localeCompare(tb, 'zh-Hans-CN');
      if (c !== 0) return c;
      return x - y;
    });
  }

function renderActiveTodolist() {
    if (!S.todolistOpen || !S.activeTodolistTab || S.activeTodolistTab === 'search') return;
    var map = { mainline: 'mainlineTaskBtn', ongoing: 'ongoingTaskBtn', delayed: 'delayedTaskBtn' };
    var btn = document.getElementById(map[S.activeTodolistTab]);
    if (btn) btn.click();
  }

(function bindTodolistControls() {
    var sortSel = document.getElementById('todolistSortSelect');
    if (sortSel) sortSel.addEventListener('change', function() { sortSel.dataset.userChanged = '1'; scheduleTodolistRefresh(true); });
    var filterSel = document.getElementById('todolistFilterSelect');
    if (filterSel) filterSel.addEventListener('change', function() { scheduleTodolistRefresh(true); });
    var mi = document.getElementById('todolistFilterModuleInput');
    var t = null;
    if (mi) mi.addEventListener('input', function() {
      if (t) clearTimeout(t);
      t = setTimeout(function() { scheduleTodolistRefresh(true); }, 200);
    });
  })();

function jumpToNodeAndHighlight(nodeId) {
    // Select the node
    selectNode(nodeId);
    
    // Pan to center the node
    var node = findNode(S.data, nodeId);
    if (node && node._x !== undefined && node._y !== undefined) {
      // Calculate target pan to center the node
      var canvasRect = document.getElementById('mindmapCanvas').getBoundingClientRect();
      var targetPanX = canvasRect.width / 2 - (node._x + 65) * S.scale;
      var targetPanY = canvasRect.height / 2 - (node._y + 29) * S.scale;
      S.panX = targetPanX;
      S.panY = targetPanY;
      updateTransform();
    }
    
    // Highlight the node with animation
    var canvasNode = document.querySelector('.mindmap-node[data-id="' + nodeId + '"]');
    if (canvasNode) {
      // Remove any existing highlight
      canvasNode.classList.remove('jump-highlight');
      // Force reflow
      void canvasNode.offsetWidth;
      // Add highlight class
      canvasNode.classList.add('jump-highlight');
      // Remove after 3 seconds
      setTimeout(function() {
        canvasNode.classList.remove('jump-highlight');
      }, 3000);
    }
  }

document.getElementById('mainlineTaskBtn').addEventListener('click', function() {
    document.getElementById('todolistSearchBar').style.display = 'none';
    S.activeTodolistTab = 'mainline'; showTodolistControls(true);
    // Collect all nodes with Mainline 🔴
    var mainlineNodes = [];
    (function collect(n) {
      if (n.mainline === '🔴') mainlineNodes.push(n);
      (n.children || []).forEach(collect);
    })(S.data);
    mainlineNodes = sortTodolistNodes(filterTodolistNodes(mainlineNodes), 'mainline');

    // Render list
    S.todolistListArea.innerHTML = '';
    if (mainlineNodes.length === 0) {
      S.todolistListArea.innerHTML = '<div class="todolist-empty">暂无主线任务</div>';
      return;
    }

    // Group by parent node
    var groups = {};
    mainlineNodes.forEach(function(n) {
      var parent = getParentNode(n.id, S.data);
      var parentId = parent ? parent.id : 'root';
      var parentTitle = parent ? (parent.title || '未命名') : '根节点';
      if (!groups[parentId]) {
        groups[parentId] = {
          title: parentTitle,
          parent: parent,
          nodes: []
        };
      }
      groups[parentId].nodes.push(n);
    });

    // Sort nodes within each group by priority (5️⃣ highest = first)
    var priorityOrder = {'5️⃣':1,'4️⃣':2,'3️⃣':3,'2️⃣':4,'1️⃣':5};
    Object.keys(groups).forEach(function(parentId) {
      groups[parentId].nodes.sort(function(a, b) {
        return (priorityOrder[a.priority] || 9) - (priorityOrder[b.priority] || 9);
      });
    });

    // Sort groups by parent node priority (5️⃣ highest = first)
    function getParentPriority(parentId) {
      if (parentId === 'root') return 9; // root at the end
      var parent = groups[parentId].parent;
      return priorityOrder[parent.priority] || 9;
    }
    var sortedGroupIds = Object.keys(groups).sort(function(a, b) {
      return getParentPriority(a) - getParentPriority(b);
    });

    // Render groups
    sortedGroupIds.forEach(function(parentId) {
      var group = groups[parentId];
      var isCollapsed = S.mainlineGroupCollapsed[parentId] || false;
      group.nodes = sortTodolistNodes(group.nodes, 'mainline');
      
      // Group container
      var groupContainer = document.createElement('div');
      groupContainer.className = 'todolist-group';
      
      // Group header
      var groupHeader = document.createElement('div');
      groupHeader.className = 'todolist-group-header';
      
      // Group config info (parent node's config)
      var groupConfig = document.createElement('div');
      groupConfig.className = 'todolist-group-config';
      var parent = group.parent;
      if (parent) {
        // Status
        var statusVal = parent.status || 'N';
        var statusIcon = document.createElement('img');
        statusIcon.src = 'assets/icon-' + statusVal + '-mini.jpg';
        statusIcon.title = statusVal;
        groupConfig.appendChild(statusIcon);
        // Type
        var typeVal = parent.type || 'R';
        var typeIcon = document.createElement('img');
        typeIcon.src = 'assets/icon-' + typeVal + '-mini.jpg';
        typeIcon.title = typeVal;
        groupConfig.appendChild(typeIcon);
        // Priority (emoji)
        var priorityVal = parent.priority || '2️⃣';
        var prioritySpan = document.createElement('span');
        prioritySpan.className = 'config-emoji';
        prioritySpan.textContent = priorityVal;
        groupConfig.appendChild(prioritySpan);
        // Mainline (emoji)
        var mainlineVal = parent.mainline || '🟢';
        var mainlineSpan = document.createElement('span');
        mainlineSpan.className = 'config-emoji';
        mainlineSpan.textContent = mainlineVal;
        groupConfig.appendChild(mainlineSpan);
      }
      groupHeader.appendChild(groupConfig);
      
      var groupTitle = document.createElement('span');
      groupTitle.className = 'todolist-group-title';
      groupTitle.textContent = group.title;
      groupHeader.appendChild(groupTitle);
      
      var toggleBtn = document.createElement('div');
      toggleBtn.className = 'todolist-group-toggle';
      toggleBtn.innerHTML = isCollapsed 
        ? '<img src="assets/icon-infobar-add.png" alt="展开" />'
        : '<img src="assets/icon-infobar-reduce.png" alt="折叠" />';
      groupHeader.appendChild(toggleBtn);
      
      groupContainer.appendChild(groupHeader);
      
      // Group content
      var groupContent = document.createElement('div');
      groupContent.className = 'todolist-group-content';
      if (isCollapsed) groupContent.style.display = 'none';
      
      group.nodes.forEach(function(n) {
        var nodeEl = createTodolistNode(n);
        groupContent.appendChild(nodeEl);
      });
      
      groupContainer.appendChild(groupContent);
      S.todolistListArea.appendChild(groupContainer);
      
      toggleBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        S.mainlineGroupCollapsed[parentId] = !S.mainlineGroupCollapsed[parentId];
        groupContent.style.display = S.mainlineGroupCollapsed[parentId] ? 'none' : 'block';
        toggleBtn.innerHTML = S.mainlineGroupCollapsed[parentId]
          ? '<img src="assets/icon-infobar-add.png" alt="展开" />'
          : '<img src="assets/icon-infobar-reduce.png" alt="折叠" />';
      });
    });
  });

document.getElementById('ongoingTaskBtn').addEventListener('click', function() {
    document.getElementById('todolistSearchBar').style.display = 'none';
    S.activeTodolistTab = 'ongoing'; showTodolistControls(true);
    // Collect all nodes with Status 'O' (ongoing)
    var ongoingNodes = [];
    (function collect(n) {
      if (n.status === 'O') ongoingNodes.push(n);
      (n.children || []).forEach(collect);
    })(S.data);
    ongoingNodes = sortTodolistNodes(filterTodolistNodes(ongoingNodes), 'ongoing');

    // Render list
    S.todolistListArea.innerHTML = '';
    if (ongoingNodes.length === 0) {
      S.todolistListArea.innerHTML = '<div class="todolist-empty">暂无正在进行任务</div>';
      return;
    }

    // Group by parent node
    var groups = {};
    ongoingNodes.forEach(function(n) {
      var parent = getParentNode(n.id, S.data);
      var parentId = parent ? parent.id : 'root';
      var parentTitle = parent ? (parent.title || '未命名') : '根节点';
      if (!groups[parentId]) {
        groups[parentId] = {
          title: parentTitle,
          parent: parent,
          nodes: []
        };
      }
      groups[parentId].nodes.push(n);
    });

    // Sort nodes within each group by priority (5️⃣ highest = first)
    var priorityOrder = {'5️⃣':1,'4️⃣':2,'3️⃣':3,'2️⃣':4,'1️⃣':5};
    Object.keys(groups).forEach(function(parentId) {
      groups[parentId].nodes.sort(function(a, b) {
        return (priorityOrder[a.priority] || 9) - (priorityOrder[b.priority] || 9);
      });
    });

    // Sort groups by parent node priority (5️⃣ highest = first)
    function getParentPriority(parentId) {
      if (parentId === 'root') return 9;
      var parent = groups[parentId].parent;
      return priorityOrder[parent.priority] || 9;
    }
    var sortedGroupIds = Object.keys(groups).sort(function(a, b) {
      return getParentPriority(a) - getParentPriority(b);
    });

    // Render groups
    sortedGroupIds.forEach(function(parentId) {
      var group = groups[parentId];
      var isCollapsed = S.ongoingGroupCollapsed[parentId] || false;
      group.nodes = sortTodolistNodes(group.nodes, 'ongoing');
      
      // Group container
      var groupContainer = document.createElement('div');
      groupContainer.className = 'todolist-group';
      
      var groupHeader = document.createElement('div');
      groupHeader.className = 'todolist-group-header';
      
      // Group config info
      var groupConfig = document.createElement('div');
      groupConfig.className = 'todolist-group-config';
      var parent = group.parent;
      if (parent) {
        var statusVal = parent.status || 'N';
        var statusIcon = document.createElement('img');
        statusIcon.src = 'assets/icon-' + statusVal + '-mini.jpg';
        statusIcon.title = statusVal;
        groupConfig.appendChild(statusIcon);
        var typeVal = parent.type || 'R';
        var typeIcon = document.createElement('img');
        typeIcon.src = 'assets/icon-' + typeVal + '-mini.jpg';
        typeIcon.title = typeVal;
        groupConfig.appendChild(typeIcon);
        var priorityVal = parent.priority || '2️⃣';
        var prioritySpan = document.createElement('span');
        prioritySpan.className = 'config-emoji';
        prioritySpan.textContent = priorityVal;
        groupConfig.appendChild(prioritySpan);
        var mainlineVal = parent.mainline || '🟢';
        var mainlineSpan = document.createElement('span');
        mainlineSpan.className = 'config-emoji';
        mainlineSpan.textContent = mainlineVal;
        groupConfig.appendChild(mainlineSpan);
      }
      groupHeader.appendChild(groupConfig);
      
      var groupTitle = document.createElement('span');
      groupTitle.className = 'todolist-group-title';
      groupTitle.textContent = group.title;
      groupHeader.appendChild(groupTitle);
      
      var toggleBtn = document.createElement('div');
      toggleBtn.className = 'todolist-group-toggle';
      toggleBtn.innerHTML = isCollapsed 
        ? '<img src="assets/icon-infobar-add.png" alt="展开" />'
        : '<img src="assets/icon-infobar-reduce.png" alt="折叠" />';
      groupHeader.appendChild(toggleBtn);
      
      groupContainer.appendChild(groupHeader);
      
      var groupContent = document.createElement('div');
      groupContent.className = 'todolist-group-content';
      if (isCollapsed) groupContent.style.display = 'none';
      
      group.nodes.forEach(function(n) {
        var nodeEl = createTodolistNode(n);
        groupContent.appendChild(nodeEl);
      });
      
      groupContainer.appendChild(groupContent);
      S.todolistListArea.appendChild(groupContainer);
      
      toggleBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        S.ongoingGroupCollapsed[parentId] = !S.ongoingGroupCollapsed[parentId];
        groupContent.style.display = S.ongoingGroupCollapsed[parentId] ? 'none' : 'block';
        toggleBtn.innerHTML = S.ongoingGroupCollapsed[parentId]
          ? '<img src="assets/icon-infobar-add.png" alt="展开" />'
          : '<img src="assets/icon-infobar-reduce.png" alt="折叠" />';
      });
    });
  });

document.getElementById('delayedTaskBtn').addEventListener('click', function() {
    document.getElementById('todolistSearchBar').style.display = 'none';
    S.activeTodolistTab = 'delayed'; showTodolistControls(true);
    // Collect nodes that are delayed (Created + EstDays < today and status is not 'D'/'C')
    var delayedNodes = [];
    var now = Date.now();
    (function collect(n) {
      // Check if node has Created date and is not done/cancelled
      if (n.created && n.status !== 'D' && n.status !== 'C') {
        try {
          var createdDate = new Date(n.created);
          var estDays = parseInt(n.estDays) || 0;
          var expectedEndDate = createdDate.getTime() + estDays * 24 * 60 * 60 * 1000;
          // If expected end date is in the past, it's delayed
          if (expectedEndDate < now) {
            delayedNodes.push(n);
          }
        } catch(e) {}
      }
      (n.children || []).forEach(collect);
    })(S.data);
    delayedNodes = sortTodolistNodes(filterTodolistNodes(delayedNodes), 'delayed');

    // Render list
    S.todolistListArea.innerHTML = '';
    if (delayedNodes.length === 0) {
      S.todolistListArea.innerHTML = '<div class="todolist-empty">暂无超时过期任务</div>';
      return;
    }

    // Group by parent node
    var groups = {};
    delayedNodes.forEach(function(n) {
      var parent = getParentNode(n.id, S.data);
      var parentId = parent ? parent.id : 'root';
      var parentTitle = parent ? (parent.title || '未命名') : '根节点';
      if (!groups[parentId]) {
        groups[parentId] = {
          title: parentTitle,
          parent: parent,
          nodes: []
        };
      }
      groups[parentId].nodes.push(n);
    });

    // Sort nodes within each group by delayed days (smaller = more delayed = first)
    // Delayed days = Created + EstDays - today (negative = delayed, positive = not due yet)
    var priorityOrder = {'5️⃣':1,'4️⃣':2,'3️⃣':3,'2️⃣':4,'1️⃣':5};
    Object.keys(groups).forEach(function(parentId) {
      groups[parentId].nodes.sort(function(a, b) {
        // Calculate delayed days: Created + EstDays - today
        var delayA = 0, delayB = 0;
        try {
          if (a.created) {
            var createdDateA = new Date(a.created);
            var estDaysA = parseInt(a.estDays) || 0;
            var expectedEndDateA = createdDateA.getTime() + estDaysA * 24 * 60 * 60 * 1000;
            delayA = Math.floor((expectedEndDateA - now) / (1000 * 60 * 60 * 24));
          }
        } catch(e) {}
        try {
          if (b.created) {
            var createdDateB = new Date(b.created);
            var estDaysB = parseInt(b.estDays) || 0;
            var expectedEndDateB = createdDateB.getTime() + estDaysB * 24 * 60 * 60 * 1000;
            delayB = Math.floor((expectedEndDateB - now) / (1000 * 60 * 60 * 24));
          }
        } catch(e) {}
        
        // Only sort delayed nodes (delay < 0), not due yet nodes (delay >= 0) go to end
        var isDelayedA = delayA < 0;
        var isDelayedB = delayB < 0;
        
        // If one is delayed and one is not, delayed comes first
        if (isDelayedA && !isDelayedB) return -1;
        if (!isDelayedA && isDelayedB) return 1;
        
        // If both are delayed, smaller delay value (more delayed) comes first
        if (isDelayedA && isDelayedB && delayA !== delayB) {
          return delayA - delayB;  // smaller (more negative) = more delayed = first
        }
        
        // If both not delayed or same delay, sort by priority (5️⃣ highest = first)
        return (priorityOrder[a.priority] || 9) - (priorityOrder[b.priority] || 9);
      });
    });

    // Sort groups by parent node priority (5️⃣ highest = first)
    function getParentPriority(parentId) {
      if (parentId === 'root') return 9;
      var parent = groups[parentId].parent;
      return priorityOrder[parent.priority] || 9;
    }
    var sortedGroupIds = Object.keys(groups).sort(function(a, b) {
      return getParentPriority(a) - getParentPriority(b);
    });

    // Render groups
    sortedGroupIds.forEach(function(parentId) {
      var group = groups[parentId];
      var isCollapsed = S.delayedGroupCollapsed[parentId] || false;
      group.nodes = sortTodolistNodes(group.nodes, 'delayed');
      
      // Group container
      var groupContainer = document.createElement('div');
      groupContainer.className = 'todolist-group';
      
      var groupHeader = document.createElement('div');
      groupHeader.className = 'todolist-group-header';
      
      // Group config info
      var groupConfig = document.createElement('div');
      groupConfig.className = 'todolist-group-config';
      var parent = group.parent;
      if (parent) {
        var statusVal = parent.status || 'N';
        var statusIcon = document.createElement('img');
        statusIcon.src = 'assets/icon-' + statusVal + '-mini.jpg';
        statusIcon.title = statusVal;
        groupConfig.appendChild(statusIcon);
        var typeVal = parent.type || 'R';
        var typeIcon = document.createElement('img');
        typeIcon.src = 'assets/icon-' + typeVal + '-mini.jpg';
        typeIcon.title = typeVal;
        groupConfig.appendChild(typeIcon);
        var priorityVal = parent.priority || '2️⃣';
        var prioritySpan = document.createElement('span');
        prioritySpan.className = 'config-emoji';
        prioritySpan.textContent = priorityVal;
        groupConfig.appendChild(prioritySpan);
        var mainlineVal = parent.mainline || '🟢';
        var mainlineSpan = document.createElement('span');
        mainlineSpan.className = 'config-emoji';
        mainlineSpan.textContent = mainlineVal;
        groupConfig.appendChild(mainlineSpan);
      }
      groupHeader.appendChild(groupConfig);
      
      var groupTitle = document.createElement('span');
      groupTitle.className = 'todolist-group-title';
      groupTitle.textContent = group.title;
      groupHeader.appendChild(groupTitle);
      
      var toggleBtn = document.createElement('div');
      toggleBtn.className = 'todolist-group-toggle';
      toggleBtn.innerHTML = isCollapsed 
        ? '<img src="assets/icon-infobar-add.png" alt="展开" />'
        : '<img src="assets/icon-infobar-reduce.png" alt="折叠" />';
      groupHeader.appendChild(toggleBtn);
      
      groupContainer.appendChild(groupHeader);
      
      var groupContent = document.createElement('div');
      groupContent.className = 'todolist-group-content';
      if (isCollapsed) groupContent.style.display = 'none';
      
      group.nodes.forEach(function(n) {
        var nodeEl = createTodolistNode(n);
        groupContent.appendChild(nodeEl);
      });
      
      groupContainer.appendChild(groupContent);
      S.todolistListArea.appendChild(groupContainer);
      
      toggleBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        S.delayedGroupCollapsed[parentId] = !S.delayedGroupCollapsed[parentId];
        groupContent.style.display = S.delayedGroupCollapsed[parentId] ? 'none' : 'block';
        toggleBtn.innerHTML = S.delayedGroupCollapsed[parentId]
          ? '<img src="assets/icon-infobar-add.png" alt="展开" />'
          : '<img src="assets/icon-infobar-reduce.png" alt="折叠" />';
      });
    });
  });

document.getElementById('nodeSearchBtn').addEventListener('click', function() {
    S.todolistFilterBtns.forEach(function(b) { b.classList.remove('active'); });
    this.classList.add('active');
    S.todolistListArea.innerHTML = '';
    todolistSearchBar.style.display = 'flex';
    S.activeTodolistTab = 'search';
    showTodolistControls(false);
    todolistSearchInput.focus();
  });

function collectAllNodesForSearch(node, list) {
    list.push(node);
    if (node.children) {
      node.children.forEach(function(c) { collectAllNodesForSearch(c, list); });
    }
  }

function getPriorityNum(priority) {
    if (!priority) return 0;
    var map = {'1️⃣':1,'2️⃣':2,'3️⃣':3,'4️⃣':4,'5️⃣':5};
    return map[priority] || 0;
  }

function performTodolistSearch() {
    var type = todolistSearchType.value;
    var query = '';
    if (type === 'mainline') {
      query = todolistSearchMainline.value;
    } else if (type === 'status') {
      query = todolistSearchStatus.value;
    } else if (type === 'priority') {
      query = todolistSearchPriority.value;
    } else {
      query = (todolistSearchInput.value || '').trim();
    }
    if (!query && type !== 'mainline') {
      showToastMsg('请输入搜索内容');
      return;
    }

    var all = [];
    collectAllNodesForSearch(S.data, all);
    var results = [];

    all.forEach(function(node) {
      var match = false;
      if (type === 'title') {
        var text = (node.text || node.title || '').toLowerCase();
        match = text.indexOf(query.toLowerCase()) !== -1;
      } else if (type === 'uuid') {
        var uid = node.uuid || '';
        match = uid.toLowerCase().indexOf(query.toLowerCase()) !== -1;
      } else if (type === 'mainline') {
        match = query === 'true' ? (node.mainline === '🔴') : (node.mainline !== '🔴');
      } else if (type === 'status') {
        match = (node.status || '') === query;
      } else if (type === 'priority') {
        match = (node.priority || '') === query;
      }
      if (match) {
        results.push(node);
      }
    });

    // Sort by priority descending
    results.sort(function(a, b) {
      return getPriorityNum(b.priority) - getPriorityNum(a.priority);
    });

    S.todolistListArea.innerHTML = '';
    if (results.length === 0) {
      S.todolistListArea.innerHTML = '<div class="todolist-empty">未找到匹配的节点</div>';
      return;
    }

    // Group by parent
    var groups = {};
    results.forEach(function(n) {
      var parent = getParentNode(n.id, S.data);
      var parentId = parent ? parent.id : 'root';
      var parentTitle = parent ? (parent.title || '未命名') : '根节点';
      if (!groups[parentId]) {
        groups[parentId] = { title: parentTitle, parent: parent, nodes: [] };
      }
      groups[parentId].nodes.push(n);
    });

    var sortedGroupIds = Object.keys(groups).sort(function(a, b) {
      function getParentPriority(id) {
        var g = groups[id];
        if (!g || !g.parent) return 0;
        return getPriorityNum(g.parent.priority);
      }
      return getParentPriority(a) - getParentPriority(b);
    });

    sortedGroupIds.forEach(function(parentId) {
      var group = groups[parentId];
      var groupContainer = document.createElement('div');
      groupContainer.className = 'todolist-group';

      var groupHeader = document.createElement('div');
      groupHeader.className = 'todolist-group-header';

      var groupConfig = document.createElement('div');
      groupConfig.className = 'todolist-group-config';
      var parent = group.parent;
      if (parent) {
        var statusVal = parent.status || 'N';
        var statusIcon = document.createElement('img');
        statusIcon.src = 'assets/icon-' + statusVal + '-mini.jpg';
        statusIcon.title = statusVal;
        groupConfig.appendChild(statusIcon);
        var typeVal = parent.type || 'R';
        var typeIcon = document.createElement('img');
        typeIcon.src = 'assets/icon-' + typeVal + '-mini.jpg';
        typeIcon.title = typeVal;
        groupConfig.appendChild(typeIcon);
        var priorityVal = parent.priority || '2️⃣';
        var prioritySpan = document.createElement('span');
        prioritySpan.className = 'config-emoji';
        prioritySpan.textContent = priorityVal;
        groupConfig.appendChild(prioritySpan);
        var mainlineVal = parent.mainline || '🟢';
        var mainlineSpan = document.createElement('span');
        mainlineSpan.className = 'config-emoji';
        mainlineSpan.textContent = mainlineVal;
        groupConfig.appendChild(mainlineSpan);
      }
      groupHeader.appendChild(groupConfig);

      var groupTitle = document.createElement('span');
      groupTitle.className = 'todolist-group-title';
      groupTitle.textContent = group.title;
      groupHeader.appendChild(groupTitle);

      var countSpan = document.createElement('span');
      countSpan.className = 'todolist-group-count';
      countSpan.textContent = '(' + group.nodes.length + ')';
      groupHeader.appendChild(countSpan);

      groupContainer.appendChild(groupHeader);

      var groupContent = document.createElement('div');
      groupContent.className = 'todolist-group-content';
      group.nodes.forEach(function(n) {
        var nodeEl = createTodolistNode(n);
        groupContent.appendChild(nodeEl);
      });
      groupContainer.appendChild(groupContent);
      S.todolistListArea.appendChild(groupContainer);
    });
  }

todolistSearchType.addEventListener('change', function() {
    var type = todolistSearchType.value;
    todolistSearchInput.style.display = (type === 'mainline' || type === 'status' || type === 'priority') ? 'none' : 'inline-block';
    todolistSearchMainline.style.display = type === 'mainline' ? 'inline-block' : 'none';
    todolistSearchStatus.style.display = type === 'status' ? 'inline-block' : 'none';
    todolistSearchPriority.style.display = type === 'priority' ? 'inline-block' : 'none';
    if (type !== 'mainline' && type !== 'status' && type !== 'priority') {
      todolistSearchInput.focus();
    }
  });

todolistSearchExecBtn.addEventListener('click', performTodolistSearch);

todolistSearchInput.addEventListener('keydown', function(e) {
    if (e.key === 'Enter') performTodolistSearch();
  });

document.addEventListener('click', function(e) {
    if (!e.target.closest('.node-dropdown')) {
      document.querySelectorAll('.todolist-node .node-dropdown.open').forEach(function(d) {
        d.classList.remove('open');
      });
    }
  });

export { collectAllNodesForSearch, createTodolistDropdown, createTodolistNode, filterTodolistNodes, getParentNode, getPriorityNum, jumpToNodeAndHighlight, performTodolistSearch, renderActiveTodolist, showTodolistControls, sortTodolistNodes, syncNodeConfigToCanvas, todolistCreatedMs, todolistDueMs, todolistSortMode };
