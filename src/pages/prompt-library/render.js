// Rendering stays local so escaped quotes and exact HTML/count semantics are unchanged.
import { S } from './state.js';
import { escapeHtml, isCommonTemplate } from './utils.js';

const libraryContent = document.getElementById('libraryContent');
const toolbarStats = document.getElementById('toolbarStats');
const showEmptyGroupsEl = document.getElementById('showEmptyGroups');

function getTypeName(type) {
  if (type === 'Unknown') return '未分类';
  return (S.typeMap[type] || type);
}

// 把模板的类型归一到配置里的 id（大小写/空白容错）；未知类型归入 Unknown（未分类）
function normalizeType(type) {
  var t = String(type || '').trim();
  if (!t) return 'Unknown';
  if (S.config && Array.isArray(S.config.promptTemplateType)) {
    for (var i = 0; i < S.config.promptTemplateType.length; i++) {
      var id = S.config.promptTemplateType[i].id;
      if (id === t || String(id).toLowerCase() === t.toLowerCase()) return id;
    }
  }
  return 'Unknown';
}

function getTagNames(tags) {
  if (!Array.isArray(tags)) return [];
  return tags.map(function(t) { return S.tagMap[t] || t; });
}

function formatVersion(v) {
  if (!v || typeof v !== 'object') return '';
  return (v.major || 0) + '.' + (v.minor || 0) + '.' + (v.patch || 0);
}

// preserveState: true = keep current collapse/expand state
export function renderLibrary(preserveState) {
  // Save current collapse state
  var collapseState = {};
  if (preserveState) {
    document.querySelectorAll('.group-header').forEach(function(h) {
      collapseState[h.getAttribute('data-group')] = h.classList.contains('collapsed');
    });
  }

  // 只统计“生效”的模板；分组、计数、工具栏统计都来自同一个数组
  var showEmpty = showEmptyGroupsEl && showEmptyGroupsEl.checked;
  var enabled = (S.library && Array.isArray(S.library.template))
    ? S.library.template.filter(function(t) { return t.promptTemplateEnabled !== false; })
    : [];
  // Build group map from config types
  var groups = {};
  if (S.config && S.config.promptTemplateType && Array.isArray(S.config.promptTemplateType)) {
    S.config.promptTemplateType.forEach(function(t) {
      groups[t.id] = [];
    });
  }

  // Populate with templates
  enabled.forEach(function(t) {
    var type = normalizeType(t.promptTemplateType);
    if (!groups[type]) groups[type] = [];
    groups[type].push(t);
  });

  // Sort templates within each group by favorites first, then order
  Object.keys(groups).forEach(function(type) {
    groups[type].sort(function(a, b) {
      if (isCommonTemplate(a) && !isCommonTemplate(b)) return -1;
      if (!isCommonTemplate(a) && isCommonTemplate(b)) return 1;
      var oa = a.promptTemplateTypeOrder || 999;
      var ob = b.promptTemplateTypeOrder || 999;
      return oa - ob;
    });
  });

  // Get type order from config
  var typeOrder = {};
  if (S.config && S.config.promptTemplateType) {
    S.config.promptTemplateType.forEach(function(t, i) {
      typeOrder[t.id] = t.order || i;
    });
  }

  // Sort group keys by type order；空分组默认隐藏（未分类放最后）
  var groupKeys = Object.keys(groups).filter(function(k) {
    return showEmpty || groups[k].length > 0;
  }).sort(function(a, b) {
    return (a === 'Unknown' ? 1000 : (typeOrder[a] || 999)) - (b === 'Unknown' ? 1000 : (typeOrder[b] || 999));
  });

  // 顶部汇总：共 N 个，按类型列出计数，便于与分组标题核对
  var summaryParts = [];
  groupKeys.forEach(function(k) {
    if (groups[k].length > 0) summaryParts.push(getTypeName(k) + ' ' + groups[k].length);
  });
  var commonCount = enabled.filter(isCommonTemplate).length;
  var summaryHtml = '<div class="library-summary">共 ' + enabled.length + ' 个模板' +
    (summaryParts.length ? '：' + escapeHtml(summaryParts.join('、')) : '') +
    '；常用 ' + commonCount + ' 个</div>';

  // 诊断日志：分组统计之和应等于 enabled.length
  try {
    console.log('[Library] 分组统计', groupKeys.map(function(k) { return getTypeName(k) + '=' + groups[k].length; }).join(', '), '合计', enabled.length);
  } catch (e) {}

  var html = summaryHtml;
  groupKeys.forEach(function(type) {
    var templates = groups[type];
    var typeName = getTypeName(type);
    var hasTemplates = templates.length > 0;
    var isCollapsed = preserveState ? collapseState[type] !== false : true;
    html += '<div class="template-group">';
    html += '<div class="group-header ' + (isCollapsed ? 'collapsed' : '') + '" data-group="' + escapeHtml(type) + '">';
    html += '<img class="group-type-icon" src="assets/icon-template-typegroup.png" alt="' + escapeHtml(typeName) + '">';
    html += '<span class="group-name">' + escapeHtml(typeName) + '</span>';
    html += '<span class="group-count' + (templates.length ? ' has-items' : '') + '">' + templates.length + '</span>';
    html += '<span class="group-toggle">';
    html += '<img class="group-toggle-icon" src="assets/icon-template-expand-' + (isCollapsed ? 'down' : 'up') + '.png" alt="' + (isCollapsed ? '展开' : '折叠') + '">';
    html += '</span>';
    html += '</div>';
    html += '<div class="group-content ' + (isCollapsed ? 'hidden' : '') + '" data-group-content="' + escapeHtml(type) + '">';
    if (hasTemplates) {
      templates.forEach(function(t) {
        html += renderTemplateCard(t);
      });
    } else {
      html += '<div class="group-empty">该分组下暂无模板，待添加。</div>';
    }
    html += '</div></div>';
  });

  if (groupKeys.length === 0) {
    libraryContent.innerHTML = '<div class="empty-state">暂无配置信息</div>';
    return;
  }

  libraryContent.innerHTML = html;

  // Bind group toggle events
  document.querySelectorAll('.group-header').forEach(function(header) {
    header.addEventListener('click', function() {
      var group = header.getAttribute('data-group');
      var content = document.querySelector('[data-group-content="' + group + '"]');
      var icon = header.querySelector('.group-toggle-icon');
      header.classList.toggle('collapsed');
      content.classList.toggle('hidden');
      if (icon) {
        if (content.classList.contains('hidden')) {
          icon.src = 'assets/icon-template-expand-down.png';
          icon.alt = '展开';
        } else {
          icon.src = 'assets/icon-template-expand-up.png';
          icon.alt = '折叠';
        }
      }
    });
  });

  // Update toolbar stats
  updateToolbarStats();
}

function updateToolbarStats() {
  if (!S.library || !S.library.template) return;
  var all = S.library.template;
  var enabled = all.filter(function(t) { return t.promptTemplateEnabled !== false; }).length;
  var common = all.filter(function(t) {
    return t.promptTemplateEnabled !== false && isCommonTemplate(t);
  }).length;
  var groupCount = 0;
  if (S.config && S.config.promptTemplateType) groupCount = S.config.promptTemplateType.length;
  toolbarStats.innerHTML = '<span class="stat-pill">分组 ' + groupCount + '</span><span class="stat-pill">模板 ' + all.length + '</span><span class="stat-pill">生效 ' + enabled + '</span><span class="stat-pill">常用 ' + common + '</span>';
}

function renderTemplateCard(t) {
  var title = t.promptTemplateTitle || '未命名';
  var version = formatVersion(t.promptTemplateVersion);
  var tags = getTagNames(t.promptTemplateTags);
  var scope = t.promptTemplateScope || '';
  var desc = t.promptTemplateDescription || '';
  var model = '';
  if (Array.isArray(t.promptTemplateModel)) {
    model = t.promptTemplateModel.join(', ');
  } else if (t.promptTemplateModel) {
    model = String(t.promptTemplateModel);
  }
  var isFav = t.promptTemplateFavorite;

  var html = '<div class="template-card" data-id="' + escapeHtml(t.promptTemplateID || '') + '">';
  html += '<div class="card-header">';
  html += '<span class="card-title" title="' + escapeHtml(title) + '">' + escapeHtml(title) + '</span>';
  html += '<div class="card-header-right">';
  html += '<span class="card-version">' + escapeHtml(version) + '</span>';
  html += '<button class="fav-btn ' + (isFav ? 'active' : '') + '" data-id="' + escapeHtml(t.promptTemplateID || '') + '" title="收藏（也计入常用模板）">';
  html += '<img src="assets/' + (isFav ? 'icon-like-done.png' : 'icon-like.png') + '" alt="收藏">';
  html += '</button>';
  html += '</div>';
  html += '</div>';
  html += '<div class="card-meta">';
  tags.forEach(function(tag) {
    html += '<span class="meta-tag">' + escapeHtml(tag) + '</span>';
  });
  if (tags.length === 0) {
    html += '<span class="meta-tag">无标签</span>';
  }
  html += '</div>';
  if (desc) {
    html += '<div class="card-desc" title="' + escapeHtml(desc) + '">' + escapeHtml(desc) + '</div>';
  }
  html += '<div class="card-footer">';
  html += '<span class="card-scope">' + escapeHtml(scope) + (model ? ' | ' + escapeHtml(model) : '') + '</span>';
  html += '<div class="card-actions">';
  html += '<button class="icon-btn edit-btn" data-id="' + escapeHtml(t.promptTemplateID || '') + '" title="编辑">';
  html += '<img src="assets/icon-edit-node-info.png" alt="编辑">';
  html += '</button>';
  html += '</div>';
  html += '</div>';
  html += '</div>';
  return html;
}
