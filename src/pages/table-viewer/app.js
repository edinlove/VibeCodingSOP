export function startTableApp() {
    var table = null;
    var nodeData = [];
    var currentFileName = '';
    
    // Toast提示
    function showToast(msg) {
      var toast = document.getElementById('toast');
      toast.textContent = msg;
      toast.classList.add('show');
      setTimeout(function() {
        toast.classList.remove('show');
      }, 2000);
    }
    
    // 向父窗口发送消息
    function sendToParent(type, data) {
      if (window.parent !== window) {
        window.parent.postMessage({ type: type, data: data }, '*');
      }
    }
    
    // Mainline转换：🔴=true, 🟢=false
    function mainlineToBool(val) {
      return val === '🔴';
    }
    
    // Priority转换：emoji转数字
    function priorityToNum(val) {
      var map = {'1️⃣': 1, '2️⃣': 2, '3️⃣': 3, '4️⃣': 4, '5️⃣': 5};
      return map[val] || 2;
    }
    
    // 转换节点数据用于显示
    function convertDataForDisplay(nodes) {
      return nodes.map(function(node) {
        var converted = {};
        for (var key in node) {
          converted[key] = node[key];
        }
        // Mainline: 🔴=true, 🟢=false
        if (converted.mainline !== undefined) {
          converted.mainline = mainlineToBool(converted.mainline);
        }
        // Priority: emoji转数字
        if (converted.priority !== undefined) {
          converted.priority = priorityToNum(converted.priority);
        }
        return converted;
      });
    }
    
    // 只读列定义：Table 视图是节点数据的只读展示（编辑统一在画布/右侧信息栏，B6 单一真源）
    var COLUMNS = [
      {title: "Title", field: "title", headerFilter: "input", minWidth: 150},
      {title: "Type", field: "type", headerFilter: "input", width: 80},
      {title: "Mainline", field: "mainline", headerFilter: "input", width: 100, formatter: function(cell) {
        var val = cell.getValue();
        return val ? "true (🔴)" : "false (🟢)";
      }},
      {title: "Priority", field: "priority", headerFilter: "input", width: 80},
      {title: "Status", field: "status", headerFilter: "input", width: 80},
      {title: "Module", field: "module", headerFilter: "input", width: 100},
      {title: "Created", field: "created", headerFilter: "input", width: 130},
      {title: "EstDays", field: "estDays", headerFilter: "input", width: 80},
      {title: "ID", field: "id", headerFilter: "input", width: 80, cssClass: "readonly-cell"},
      {title: "ParentID", field: "parentId", headerFilter: "input", width: 80, cssClass: "readonly-cell"},
      {title: "Level", field: "level", headerFilter: "input", width: 60, cssClass: "readonly-cell"},
      {title: "LevelOrder", field: "levelOrder", headerFilter: "input", width: 90, cssClass: "readonly-cell"},
      {title: "SonsCount", field: "sonsCount", headerFilter: "input", width: 90, cssClass: "readonly-cell"}
    ];

    // 初始化/刷新数据：保留表头筛选与滚动位置（只读、不可选中，不触发任何回写）
    function renderRows(displayData) {
      if (!displayData.length) {
        if (table) { try { table.destroy(); } catch (e) {} table = null; }
        var es0 = document.getElementById('emptyState');
        if (es0) { es0.style.display = 'flex'; }
        else { document.getElementById('tableContent').innerHTML = '<div class="empty-state" id="emptyState" style="display:flex"><p>暂无数据</p></div>'; }
        return;
      }
      var es1 = document.getElementById('emptyState');
      if (es1) es1.style.display = 'none';
      if (!table) {
        table = new Tabulator("#tableContent", {
          data: displayData,
          layout: "fitColumns",
          height: "100%",
          pagination: false,
          movableColumns: true,
          placeholder: "暂无数据",
          headerFilterPlaceholder: "筛选...",
          columns: COLUMNS
        });
        return;
      }
      var filters = [], holder = document.querySelector('.tabulator-tableholder'), scrollTop = 0;
      try { filters = table.getHeaderFilters(); } catch (e) {}
      if (holder) scrollTop = holder.scrollTop;
      table.setData(displayData);
      filters.forEach(function(f) { try { table.setHeaderFilterValue(f.field, f.value); } catch (e) {} });
      if (holder && scrollTop) holder.scrollTop = scrollTop;
    }

    function initTable(data) {
      nodeData = data.nodes || [];
      currentFileName = data.fileName || '';
      renderRows(convertDataForDisplay(nodeData));
    }

    // 刷新按钮
    document.getElementById('refreshBtn').addEventListener('click', function() {
      sendToParent('refreshData', {});
      showToast('正在刷新...');
    });
    
    // 导出按钮
    document.getElementById('exportBtn').addEventListener('click', function() {
      if (table) {
        table.download("csv", (currentFileName || "export") + ".csv");
        showToast('已导出CSV');
      }
    });
    
    // 监听父窗口消息
    window.addEventListener('message', function(event) {
      var msg = event.data;
      
      if (msg.type === 'initData') {
        initTable(msg.data);
      } else if (msg.type === 'updateData') {
        // 节点数据变化后自动刷新（只读视图，保留筛选/滚动位置，行不可选中）
        if (msg.data && msg.data.fileName) currentFileName = msg.data.fileName;
        nodeData = (msg.data && msg.data.nodes) || [];
        renderRows(convertDataForDisplay(nodeData));
      }
    });
    
    // Tabulator 就绪后通知父窗口（B5：不再依赖 window load）
    sendToParent('iframeReady', {});
}
