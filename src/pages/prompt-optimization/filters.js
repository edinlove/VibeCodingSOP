// 模板加载、筛选、结果列表与常用模板
import { S } from './state.js';
import { getPromptConfig, getPromptLibrary } from './api.js';
import { isCommonTemplate, getTypeName, getTagName } from './utils.js';
import { isSelected, toggleSelected, renderTemplateList, addAllFiltered } from './selected.js';
import { normalizeDeckRole } from '../../core/deckRole.js';

// C 方案（2026-12-23 15:50 用户确认）：Prompt 包只使用一般模板（general）。
// LLM 指令/规则/片段模板只出现在“Deck 规则栈”，不参与 Builder，也不出现在 Prompt 包列表与常用区。
export function isPromptPackageTemplate(t) { return normalizeDeckRole(t) === 'general'; }
export function getPromptTemplates() { return (S.allTemplates || []).filter(isPromptPackageTemplate); }

export function loadTemplateData() {
  Promise.all([
    getPromptConfig(),
    getPromptLibrary()
  ]).then(function(results) {
    S.templateConfig = results[0];
    var libData = results[1];
    var lib = (libData && libData.template) ? libData.template : [];
    // 只保留启用的模板
    S.allTemplates = lib.filter(function(t) {
      return t.promptTemplateEnabled !== false;
    });
    S.templateLibrary = S.allTemplates;
    // 模板库变化（改名、编辑）后清空内容缓存，避免用旧路径的旧内容生成 Builder
    S.templateContentCache = {};
    // 重新加载时：保留已选顺序，剔除已禁用/删除的模板，并刷新为最新数据（收藏状态等）；
    // C 方案：用途在 Library 改为非 general 的模板也移出 Prompt 包（一次性提示数量）。
    var before = S.selectedTemplates.length;
    S.selectedTemplates = S.selectedTemplates.map(function(st) {
      return S.allTemplates.filter(function(t) { return t.promptTemplateID === st.promptTemplateID; })[0];
    }).filter(function(t) { return !!t && isPromptPackageTemplate(t); });
    var removedDeckOnly = before - S.selectedTemplates.length;
    if (removedDeckOnly > 0) {
      showToast('已从 Prompt 包移出 ' + removedDeckOnly + ' 个 Deck 专用模板（Prompt 包只使用一般模板）', 4000);
    }
    populateFilterSelects();
    renderTemplateAll();
    return import('./deckRules.js').then(function(m) { return m.loadDeckRuleSources(); });
  }).catch(function(err) {
    console.error('Load template data failed:', err);
    document.getElementById('templateListBody').innerHTML =
      '<div class="opt-placeholder">加载模板数据失败: ' + err.message + '</div>';
  });
}

export function renderTemplateAll() {
  renderTemplateResults();
  renderTemplateList();
  renderFavoriteSection();
}

export function matchesFilters(t) {
  var type = document.getElementById('tmplFilterType').value;
  var tag = document.getElementById('tmplFilterTag').value;
  var q = document.getElementById('tmplFilterSearch').value.trim().toLowerCase();
  var favOnly = document.getElementById('tmplFilterFavorite').checked;
  if (type && t.promptTemplateType !== type) return false;
  if (tag && !(Array.isArray(t.promptTemplateTags) && t.promptTemplateTags.indexOf(tag) !== -1)) return false;
  if (favOnly && !isCommonTemplate(t)) return false;
  if (q) {
    var s = ((t.promptTemplateTitle || '') + ' ' + (t.promptTemplateID || '') + ' ' + (t.promptTemplateDescription || '')).toLowerCase();
    if (s.indexOf(q) === -1) return false;
  }
  return true;
}

export function getFilteredTemplates() {
  return getPromptTemplates().filter(matchesFilters);
}

export function renderTemplateResults() {
  var container = document.getElementById('tmplResultList');
  var list = getFilteredTemplates();
  var total = getPromptTemplates().length;
  document.getElementById('tmplFilterCount').textContent = '匹配 ' + list.length + ' / ' + total + ' 个一般模板';
  container.innerHTML = '';
  if (list.length === 0) {
    container.innerHTML = '<div class="opt-placeholder" style="padding:6px 4px;font-size:11px;">' + (total === 0 ? 'Library 中没有一般模板（Prompt 包只使用一般模板）' : '没有匹配的模板，请调整筛选条件') + '</div>';
    return;
  }
  list.forEach(function(t) {
    var row = document.createElement('label');
    row.className = 'opt-template-result-row' + (isSelected(t.promptTemplateID) ? ' is-selected' : '');
    var cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'opt-template-result-cb';
    cb.checked = isSelected(t.promptTemplateID);
    cb.addEventListener('change', function() { toggleSelected(t); });
    var name = document.createElement('span');
    name.className = 'opt-template-col';
    name.style.width = '46%';
    name.title = t.promptTemplateTitle || '';
    name.textContent = (isCommonTemplate(t) ? '★ ' : '') + (t.promptTemplateTitle || t.promptTemplateID);
    var type = document.createElement('span');
    type.className = 'opt-template-col';
    type.style.width = '18%';
    type.textContent = getTypeName(t.promptTemplateType);
    var tags = document.createElement('span');
    tags.className = 'opt-template-col';
    tags.style.width = '30%';
    tags.title = (t.promptTemplateTags || []).map(getTagName).join(', ');
    tags.textContent = (t.promptTemplateTags || []).map(getTagName).join(', ') || '无标签';
    row.appendChild(cb);
    row.appendChild(name);
    row.appendChild(type);
    row.appendChild(tags);
    container.appendChild(row);
  });
}

export function renderFavoriteSection() {
  var container = document.getElementById('favoriteList');
  var toggleBtn = document.getElementById('favToggleBtn');
  container.innerHTML = '';
  var favorites = getPromptTemplates().filter(isCommonTemplate);
  document.getElementById('favCount').textContent = '（' + favorites.length + '）';
  if (favorites.length === 0) {
    container.innerHTML = '<span class="opt-placeholder" style="font-size:11px;">无常用模板（在 Library 页添加“常用”标签或点 ♥ 收藏）</span>';
    if (toggleBtn) toggleBtn.style.display = 'none';
    return;
  }
  favorites.forEach(function(t) {
    var label = document.createElement('label');
    label.className = 'opt-favorite-item';
    var cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = isSelected(t.promptTemplateID);
    cb.addEventListener('change', function() { toggleSelected(t); });
    var span = document.createElement('span');
    span.textContent = t.promptTemplateTitle || t.promptTemplateID;
    span.title = t.promptTemplateTitle || t.promptTemplateID;
    label.appendChild(cb);
    label.appendChild(span);
    container.appendChild(label);
  });
  container.classList.toggle('expanded', !S.favCollapsed);
  requestAnimationFrame(function() {
    var overflow = container.scrollHeight > container.clientHeight + 1;
    if (toggleBtn) {
      toggleBtn.style.display = (overflow || !S.favCollapsed) ? '' : 'none';
      toggleBtn.textContent = S.favCollapsed ? ('展开（' + favorites.length + '）') : '收起';
    }
  });
}

export function populateFilterSelects() {
  var typeSel = document.getElementById('tmplFilterType');
  var tagSel = document.getElementById('tmplFilterTag');
  typeSel.innerHTML = '<option value="">全部类型</option>';
  if (S.templateConfig && S.templateConfig.promptTemplateType) {
    S.templateConfig.promptTemplateType.forEach(function(t) {
      var o = document.createElement('option');
      o.value = t.id;
      o.textContent = t.promptTemplateTypeName || t.id;
      typeSel.appendChild(o);
    });
  }
  tagSel.innerHTML = '<option value="">全部标签</option>';
  if (S.templateConfig && S.templateConfig.promptTemplateTags) {
    S.templateConfig.promptTemplateTags.forEach(function(t) {
      var o = document.createElement('option');
      o.value = t.id;
      o.textContent = t.promptTemplateTagName || t.id;
      tagSel.appendChild(o);
    });
  }
}

export function bindFilterEvents() {
  document.getElementById('favToggleBtn').addEventListener('click', function() {
    S.favCollapsed = !S.favCollapsed;
    renderFavoriteSection();
  });
  ['tmplFilterType', 'tmplFilterTag', 'tmplFilterFavorite'].forEach(function(id) {
    document.getElementById(id).addEventListener('change', renderTemplateResults);
  });
  document.getElementById('tmplFilterSearch').addEventListener('input', renderTemplateResults);
  document.getElementById('tmplAddAllBtn').addEventListener('click', addAllFiltered);
}
