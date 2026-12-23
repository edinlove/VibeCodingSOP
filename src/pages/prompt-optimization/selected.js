// 已选模板操作；顺序即 Builder/导出顺序
import { S } from './state.js';
import { escapeHtml, showToast, getTypeName, getTagName, deckRoleBadge } from './utils.js';
import { updateStatTemplates } from './template.js';
import { renderTemplateAll, getFilteredTemplates } from './filters.js';

export function isSelected(id) {
  return S.selectedTemplates.some(function(st) { return st.promptTemplateID === id; });
}

export function toggleSelected(t) {
  if (isSelected(t.promptTemplateID)) {
    S.selectedTemplates = S.selectedTemplates.filter(function(st) { return st.promptTemplateID !== t.promptTemplateID; });
  } else {
    S.selectedTemplates.push(t);
  }
  renderTemplateAll();
}

export function renderTemplateList() {
  var container = document.getElementById('templateListBody');
  var countEl = document.getElementById('selectedCount');
  if (countEl) countEl.textContent = S.selectedTemplates.length;
  if (!S.selectedTemplates || S.selectedTemplates.length === 0) {
    container.innerHTML = '<div class="opt-placeholder" style="padding:6px 4px;font-size:11px;">尚未选择模板：在上方筛选结果中勾选，或点击常用模板</div>';
    updateStatTemplates(0);
    return;
  }
  container.innerHTML = '';
  S.selectedTemplates.forEach(function(t, index) {
    var row = document.createElement('div');
    row.className = 'opt-template-list-row';

    var versionStr = '';
    if (t.promptTemplateVersion) {
      versionStr = t.promptTemplateVersion.major + '.' +
                   t.promptTemplateVersion.minor + '.' +
                   t.promptTemplateVersion.patch;
    }
    var typeName = getTypeName(t.promptTemplateType);
    var tagName = (t.promptTemplateTags || []).map(getTagName).join(', ');

    row.innerHTML =
      '<span class="opt-template-col" style="width:28%" title="' + escapeHtml(t.promptTemplateTitle || '') + '">' + escapeHtml(t.promptTemplateTitle || '') + '</span>' +
      '<span class="opt-template-col" style="width:14%">' + escapeHtml(typeName) + '</span>' +
      '<span class="opt-template-col" style="width:18%" title="' + escapeHtml(tagName) + '">' + escapeHtml(tagName) + '</span>' +
      '<span class="opt-template-col" style="width:10%">' + escapeHtml(t.promptTemplateID || '') + '</span>' +
      '<span class="opt-template-col" style="width:10%">' + escapeHtml(versionStr) + '</span>' +
      '<span class="opt-template-col opt-role-col" style="width:10%"></span>' +
      '<span class="opt-template-col" style="width:10%"><div class="opt-template-actions">' +
        '<button title="上移" data-action="up" data-index="' + index + '">▲</button>' +
        '<button title="下移" data-action="down" data-index="' + index + '">▼</button>' +
        '<button title="删除" data-action="del" data-index="' + index + '">×</button>' +
      '</div></span>';
    row.querySelector('.opt-role-col').appendChild(deckRoleBadge(t));
    container.appendChild(row);
  });

  // 绑定按钮事件
  container.querySelectorAll('.opt-template-actions button').forEach(function(btn) {
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      var action = this.dataset.action;
      var idx = parseInt(this.dataset.index, 10);
      if (action === 'up') moveTemplateUp(idx);
      else if (action === 'down') moveTemplateDown(idx);
      else if (action === 'del') removeTemplate(idx);
    });
  });

  updateStatTemplates(S.selectedTemplates.length);
}

export function moveTemplateUp(index) {
  if (index <= 0 || index >= S.selectedTemplates.length) return;
  var temp = S.selectedTemplates[index];
  S.selectedTemplates[index] = S.selectedTemplates[index - 1];
  S.selectedTemplates[index - 1] = temp;
  renderTemplateList();
}

export function moveTemplateDown(index) {
  if (index < 0 || index >= S.selectedTemplates.length - 1) return;
  var temp = S.selectedTemplates[index];
  S.selectedTemplates[index] = S.selectedTemplates[index + 1];
  S.selectedTemplates[index + 1] = temp;
  renderTemplateList();
}

export function removeTemplate(index) {
  if (index < 0 || index >= S.selectedTemplates.length) return;
  S.selectedTemplates.splice(index, 1);
  renderTemplateAll();
}

export function addAllFiltered() {
  var list = getFilteredTemplates();
  var added = 0;
  list.forEach(function(t) {
    if (!isSelected(t.promptTemplateID)) { S.selectedTemplates.push(t); added++; }
  });
  renderTemplateAll();
  showToast(added > 0 ? ('已加入 ' + added + ' 个模板') : '筛选结果已全部加入');
}
