// Prompt History Log 入口：状态、HTTP 回调与页面事件绑定。
import { listHistoryLog, fetchHistoryLogFile } from './api.js';
import {
  renderFileList,
  renderPagination,
  renderFileName,
  renderFileContent,
  handleTocClick,
  toggleHlToc,
  showToast,
} from './render.js';

var state = {
  currentPage: 1,
  pageSize: 30,
  currentSearchType: 'keyword',
  currentSearchValue: '',
  selectedFile: null,
  hlTocHeadings: [],
};

// ========== 搜索类型切换 ==========
function onSearchTypeChange() {
  state.currentSearchType = document.getElementById('searchType').value;
  var wrap = document.getElementById('searchInputWrap');
  if (state.currentSearchType === 'uuid') {
    wrap.innerHTML = '<input type="text" class="hl-search-input" id="searchInput" placeholder="输入UUID">';
  } else {
    wrap.innerHTML = '<input type="text" class="hl-search-input" id="searchInput" placeholder="输入关键字">';
  }
}

// ========== 加载历史记录 ==========
function loadHistoryLog(page) {
  state.currentPage = page;
  listHistoryLog(state.currentPage, state.pageSize, state.currentSearchType, state.currentSearchValue)
    .then(function(data) {
      renderFileList(data.files || [], state, loadFileContent, exportFile);
      renderPagination(data.totalPages || 1, data.page || 1, onPageClick);
      document.getElementById('listCount').textContent = '共 ' + (data.total || 0) + ' 条';
    })
    .catch(function(err) {
      document.getElementById('fileListBody').innerHTML = '<div class="hl-placeholder">加载失败</div>';
    });
}

function onPageClick(page) {
  state.currentPage = parseInt(page);
  loadHistoryLog(state.currentPage);
}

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
    .catch(function(err) {
      document.getElementById('previewMain').innerHTML = '<div class="hl-placeholder">加载失败</div>';
    });
}

function onTocClick(e) {
  handleTocClick(e, state.hlTocHeadings);
}

function exportFile(fileName) {
  fetchHistoryLogFile(fileName)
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
    .catch(function(err) {
      showToast('导出失败', 2000);
    });
}

// ========== 搜索 ==========
function doSearch() {
  var input = document.getElementById('searchInput');
  state.currentSearchValue = input ? (input.value || '') : '';
  state.currentPage = 1;
  loadHistoryLog(1);
}

function clearSearch() {
  state.currentSearchValue = '';
  state.currentPage = 1;
  onSearchTypeChange();
  loadHistoryLog(1);
}

document.getElementById('searchType').addEventListener('change', onSearchTypeChange);
document.getElementById('hlTocContent').addEventListener('click', onTocClick);
if (document.getElementById('hlTocToggleBtn')) {
  document.getElementById('hlTocToggleBtn').addEventListener('click', toggleHlToc);
}
document.getElementById('searchBtn').addEventListener('click', doSearch);
document.getElementById('clearSearchBtn').addEventListener('click', clearSearch);

// ========== 初始化 ==========
onSearchTypeChange();
loadHistoryLog(1);
