// Prompt Library entry: deferred module evaluation starts after the DOM is ready.
import { S } from './state.js';
import { showToast, notifyLibraryUpdated } from './utils.js';
import { loadLibrary, saveLibrary } from './api.js';
import { renderLibrary } from './render.js';
import { initializeModalOptions, openEditModal } from './modal.js';

const libraryContent = document.getElementById('libraryContent');
const showEmptyGroupsEl = document.getElementById('showEmptyGroups');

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

// Init
if (showEmptyGroupsEl) {
  showEmptyGroupsEl.addEventListener('change', function() { renderLibrary(true); });
}
loadLibrary(initializeModalOptions, renderLibrary);
