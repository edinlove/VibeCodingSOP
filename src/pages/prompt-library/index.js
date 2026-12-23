// Prompt Library entry: deferred module evaluation starts after the DOM is ready.
// 2026-12-18：增加筛选栏事件；主页面设置保存 Library 配置后通过 RELOAD_CONFIG 通知本页重新加载。
import { S } from './state.js';
import { showToast, notifyLibraryUpdated } from './utils.js';
import { loadLibrary, saveLibrary } from './api.js';
import { renderLibrary } from './render.js';
import { initializeModalOptions, openEditModal } from './modal.js';

const libraryContent = document.getElementById('libraryContent');
const showEmptyGroupsEl = document.getElementById('showEmptyGroups');
const libSearchInput = document.getElementById('libSearchInput');
const libSearchClear = document.getElementById('libSearchClear');

// Card button delegation (edit + favorite)
libraryContent.addEventListener('click', function(e) {
  var favBtn = e.target.closest('.fav-btn');
  if (favBtn) {
    e.stopPropagation();
    var id = favBtn.getAttribute('data-id');
    var tpl = S.library.template.find(function(t) { return t.promptTemplateID === id; });
    if (!tpl) return;
    tpl.promptTemplateFavorite = !tpl.promptTemplateFavorite;
    saveLibrary(S.library).then(function(res) {
      if (res.success) {
        showToast(tpl.promptTemplateFavorite ? '已收藏' : '已取消收藏');
        renderLibrary(true);
        notifyLibraryUpdated();
      } else {
        showToast('操作失败: ' + (res.error || '未知错误'));
      }
    }).catch(function(err) {
      showToast('操作失败: ' + err.message);
    });
    return;
  }
  var btn = e.target.closest('.edit-btn');
  if (!btn) return;
  var id = btn.getAttribute('data-id');
  var tpl = S.library.template.find(function(t) { return t.promptTemplateID === id; });
  if (tpl) openEditModal(tpl);
});

// ---------- Q4.1：筛选 ----------
function readFilters() {
  var get = function(id) { var el = document.getElementById(id); return el ? el.value : ''; };
  S.filters = {
    q: libSearchInput ? libSearchInput.value.trim() : '',
    type: get('libFilterType'),
    tag: get('libFilterTag'),
    scope: get('libFilterScope'),
    model: get('libFilterModel'),
    deckRole: get('libFilterDeckRole'),
    source: get('libFilterSource')
  };
}
var searchTimer = null;
if (libSearchInput) {
  libSearchInput.addEventListener('input', function() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function() { readFilters(); renderLibrary(true); }, 150);
  });
}
['libFilterType', 'libFilterTag', 'libFilterScope', 'libFilterModel', 'libFilterDeckRole', 'libFilterSource'].forEach(function(id) {
  var el = document.getElementById(id);
  if (el) el.addEventListener('change', function() { readFilters(); renderLibrary(true); });
});
if (libSearchClear) {
  libSearchClear.addEventListener('click', function() {
    if (libSearchInput) libSearchInput.value = '';
    ['libFilterType', 'libFilterTag', 'libFilterScope', 'libFilterModel', 'libFilterDeckRole', 'libFilterSource'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.value = '';
    });
    readFilters();
    renderLibrary(true);
  });
}

// 主页面设置保存 Library 配置后通知刷新（modal 选项、筛选下拉、分组）
window.addEventListener('message', function(e) {
  if (e.data && e.data.type === 'RELOAD_CONFIG') {
    loadLibrary(initializeModalOptions, renderLibrary);
  }
});

// Init
if (showEmptyGroupsEl) {
  showEmptyGroupsEl.addEventListener('change', function() { renderLibrary(true); });
}
loadLibrary(initializeModalOptions, renderLibrary);
