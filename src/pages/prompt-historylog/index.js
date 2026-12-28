// Prompt History Log 入口：状态、HTTP 回调与页面事件绑定。
// 2026-12-18：Q6 自动刷新（保持当前页与选中项，仅 Toast "新增 N 个文件"）；
// Q7.1 搜索项：文件名 / 节点标题 / 最近5个 / 最近1天 / 最近1周 + md/json 复选；
// Q7.2 每页条数按列表区可见高度自动计算，翻页条常驻。
import { listHistoryLog, fetchHistoryLogFile } from './api.js';
import { requestDelivery, renderDeliveryResult } from '../../core/delivery.js';
import {
  renderFileList,
  renderPagination,
  renderFileName,
  renderFileContent,
  handleTocClick,
  toggleHlToc,
  showToast,
} from './render.js';

var ROW_H = 26;        // 与 .hl-file-item 固定行高一致
var BODY_PAD = 8;      // .hl-list-body 上下 padding
var NEW_BADGE_MS = 60000;

var state = {
  currentPage: 1,
  pageSize: 0,
  mode: 'name',
  source: '',          // 2026-12-28 第 13 批（3.6）：来源筛选 builder/prompt/deck/a/llm；'' = 全部
  q: '',
  types: { md: true, json: true },
  selectedFile: null,
  hlTocHeadings: [],
  knownNames: null,    // null = 尚未建立基线（首屏不提示"新增"）
  newFiles: new Set(),
  requestSeq: 0
};

function calcPageSize() {
  var body = document.getElementById('fileListBody');
  var h = body ? body.clientHeight : 0;
  return Math.max(1, Math.floor((h - BODY_PAD) / ROW_H));
}

function typesParam() {
  var out = [];
  if (state.types.md) out.push('md');
  if (state.types.json) out.push('json');
  return out.length ? out.join(',') : 'none'; // 全不选 → 无结果
}

function query(page, size) {
  return listHistoryLog(page, size, { mode: state.mode, q: state.q, types: typesParam(), source: state.source });
}

function itemKey(f) { return f.path || f.name; }
function baseName(p) { return String(p || '').split('/').pop(); }

function needsText() { return state.mode === 'name' || state.mode === 'title'; }

function updateModeUI() {
  var wrap = document.getElementById('searchInputWrap');
  var input = document.getElementById('searchInput');
  if (!wrap || !input) return;
  wrap.style.display = needsText() ? '' : 'none';
  input.placeholder = state.mode === 'title' ? '输入节点标题（匹配文件名或内容 title）' : '输入文件名';
}

// ========== 新文件"新"标记：60 秒后自动清除 ==========
function scheduleNewBadgeClear() {
  var names = Array.from(state.newFiles);
  if (!names.length) return;
  setTimeout(function() {
    names.forEach(function(n) {
      state.newFiles.delete(n);
      document.querySelectorAll('.hl-file-item').forEach(function(el) {
        if (el.getAttribute('data-file') === n) el.classList.remove('is-new');
      });
    });
  }, NEW_BADGE_MS);
}

// ========== 加载历史记录 ==========
function loadHistoryLog(page) {
  state.currentPage = page;
  state.pageSize = calcPageSize();
  var seq = ++state.requestSeq;
  query(state.currentPage, state.pageSize)
    .then(function(data) {
      if (seq !== state.requestSeq) return;
      var totalPages = Math.max(1, data.totalPages || 1);
      if (state.currentPage > totalPages) { loadHistoryLog(totalPages); return; }
      if (state.knownNames === null) state.knownNames = new Set();
      (data.files || []).forEach(function(f) { state.knownNames.add(itemKey(f)); });
      renderFileList(data.files || [], state, loadFileContent, exportFile, deliverFile);
      renderPagination(state.currentPage, totalPages, onPageClick);
      document.getElementById('listCount').textContent = '共 ' + (data.total || 0) + ' 条';
      scheduleNewBadgeClear();
    })
    .catch(function() {
      if (seq !== state.requestSeq) return;
      document.getElementById('fileListBody').innerHTML = '<div class="hl-placeholder">加载失败</div>';
    });
}

function onPageClick(page) {
  page = parseInt(page, 10);
  if (!page || page < 1 || page === state.currentPage) return;
  loadHistoryLog(page);
}

// Q6：收到父页面 RELOAD_HISTORYLOG（切到本选项卡 / Builder 生成文件后）
function refreshFromMessage() {
  query(1, Math.max(1, calcPageSize()))
    .then(function(first) {
      var initialized = state.knownNames !== null;
      if (!initialized) state.knownNames = new Set();
      var fresh = [];
      (first.files || []).forEach(function(f) {
        if (initialized && !state.knownNames.has(itemKey(f))) fresh.push(itemKey(f));
        state.knownNames.add(itemKey(f));
      });
      if (fresh.length) {
        fresh.forEach(function(n) { state.newFiles.add(n); });
        showToast('新增 ' + fresh.length + ' 个文件', 2500);
      }
      loadHistoryLog(state.currentPage); // 5C：不跳页，保持当前页与选中项
    })
    .catch(function() { loadHistoryLog(state.currentPage); });
}

window.addEventListener('message', function(event) {
  if (event.data && event.data.type === 'RELOAD_HISTORYLOG') refreshFromMessage();
});

function setTocHeadings(headings) {
  state.hlTocHeadings = headings;
}

// ========== 加载文件内容 ==========
function loadFileContent(fileName) {
  renderFileName(fileName);
  fetchHistoryLogFile(fileName)
    .then(function(data) {
      renderFileContent(data.content || '', fileName, setTocHeadings);
    })
    .catch(function() {
      document.getElementById('previewMain').innerHTML = '<div class="hl-placeholder">加载失败</div>';
    });
}

function onTocClick(e) {
  handleTocClick(e, state.hlTocHeadings);
}

function exportFile(key) {
  var fileName = baseName(key);
  fetchHistoryLogFile(key)
    .then(function(data) {
      var blob = new Blob([data.content || ''], {type: 'text/plain;charset=utf-8'});
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('已导出：' + fileName, 2000);
    })
    .catch(function() {
      showToast('导出失败', 2000);
    });
}

// D9-A：由归档 JSON 重新生成 exports/<bundle>/Deck.md（知识文件不复制，在 Optimization 预览里选择）。
var deliverPanel = null;
function showDeliverPanel(result) {
  if (!deliverPanel) {
    deliverPanel = document.createElement('div');
    deliverPanel.className = 'hl-deliver-panel';
    var head = document.createElement('div');
    head.className = 'hl-deliver-head';
    head.textContent = '交付';
    var close = document.createElement('button');
    close.type = 'button'; close.textContent = '×'; close.title = '关闭';
    close.addEventListener('click', function() { deliverPanel.style.display = 'none'; });
    head.appendChild(close);
    var body = document.createElement('div');
    body.className = 'hl-deliver-body';
    deliverPanel.appendChild(head); deliverPanel.appendChild(body);
    document.body.appendChild(deliverPanel);
  }
  deliverPanel.style.display = '';
  renderDeliveryResult(deliverPanel.querySelector('.hl-deliver-body'), result, showToast);
}
function deliverFile(fileName) {
  if (!/\.md$/i.test(fileName || '')) { showToast('请选择 .md 归档生成交付包（自动使用同名 .json）', 3000); return; }
  // 16:49 修复：交付包的 bundleId 以归档 JSON 的 bundle.id 为准（deck-<时间>-<随机>），
  // 不能用归档文件名——文件名含中文/空格时会被服务端 strictBundleId 拒绝。
  var jsonName = fileName.replace(/\.md$/i, '.json');
  showToast('正在读取归档：' + fileName, 2000);
  fetchHistoryLogFile(jsonName)
    .then(function(data) {
      var json = null;
      try { json = JSON.parse((data && data.content) || ''); } catch (_) { json = null; }
      var id = json && json.bundle && typeof json.bundle.id === 'string' ? json.bundle.id : '';
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(id)) {
        throw new Error('同名 .json 不存在或不是 Deck 内容框架归档（需要 historylog/' + jsonName + '）');
      }
      showToast('正在生成交付包：' + id, 2000);
      return requestDelivery(id, [], jsonName);
    })
    .then(function(result) { showDeliverPanel(result); showToast('交付包已生成：exports/' + result.bundleId + '/Deck.md', 3000); })
    .catch(function(e) { showToast('交付失败：' + e.message, 5000); });
}

// ========== 搜索 ==========
function doSearch() {
  state.mode = document.getElementById('searchMode').value;
  var srcSel = document.getElementById('sourceMode');
  state.source = srcSel ? srcSel.value : '';
  state.q = needsText() ? (document.getElementById('searchInput').value || '').trim() : '';
  state.types.md = document.getElementById('typeMd').checked;
  state.types.json = document.getElementById('typeJson').checked;
  state.currentPage = 1; // 搜索/筛选变化回到第 1 页
  loadHistoryLog(1);
}

function clearSearch() {
  state.mode = 'name';
  state.source = '';
  state.q = '';
  state.types = { md: true, json: true };
  document.getElementById('searchMode').value = 'name';
  if (document.getElementById('sourceMode')) document.getElementById('sourceMode').value = '';
  document.getElementById('searchInput').value = '';
  document.getElementById('typeMd').checked = true;
  document.getElementById('typeJson').checked = true;
  state.currentPage = 1;
  updateModeUI();
  loadHistoryLog(1);
}

document.getElementById('searchMode').addEventListener('change', function() {
  state.mode = this.value;
  updateModeUI();
  state.currentPage = 1;
  loadHistoryLog(1);
});
document.getElementById('searchInput').addEventListener('keydown', function(e) {
  if (e.key === 'Enter') doSearch();
});
document.getElementById('typeMd').addEventListener('change', doSearch);
document.getElementById('typeJson').addEventListener('change', doSearch);
if (document.getElementById('sourceMode')) document.getElementById('sourceMode').addEventListener('change', doSearch);
document.getElementById('searchBtn').addEventListener('click', doSearch);
document.getElementById('clearSearchBtn').addEventListener('click', clearSearch);
document.getElementById('hlTocContent').addEventListener('click', onTocClick);
if (document.getElementById('hlTocToggleBtn')) {
  document.getElementById('hlTocToggleBtn').addEventListener('click', toggleHlToc);
}

// ========== Q7.2：列表区高度变化 → 重算每页条数，尽量保持当前首项 ==========
var resizeTimer = null;
var lastSize = 0;
function onListResize() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function() {
    var size = calcPageSize();
    if (!size || size === lastSize) return;
    var oldSize = state.pageSize || size;
    var anchor = (state.currentPage - 1) * oldSize;
    lastSize = size;
    state.pageSize = size;
    loadHistoryLog(Math.floor(anchor / size) + 1);
  }, 150);
}

// ========== 初始化 ==========
updateModeUI();
state.pageSize = calcPageSize();
lastSize = state.pageSize;
loadHistoryLog(1);
if (typeof ResizeObserver !== 'undefined') {
  var body = document.getElementById('fileListBody');
  if (body) new ResizeObserver(onListResize).observe(body);
} else {
  window.addEventListener('resize', onListResize);
}
