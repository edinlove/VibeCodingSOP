// Rendering stays local so escaped quotes and exact HTML/count semantics are unchanged.
// 2026-12-18：Q4.1 筛选（关键字/类型/标签/作用域/模型，AND）；Q2 组内拖拽排序（排序号 1..N 自动生成）。
import { S } from './state.js';
import { escapeHtml, isCommonTemplate, notifyLibraryUpdated, showToast } from './utils.js';
import { saveLibrary } from './api.js';
import { normalizeDeckRole, deckRoleLabel, fragmentKindLabel } from '../../core/deckRole.js';

const libraryContent = document.getElementById('libraryContent');
const toolbarStats = document.getElementById('toolbarStats');
const showEmptyGroupsEl = document.getElementById('showEmptyGroups');
const libSearchCount = document.getElementById('libSearchCount');

// 2026-12-24 D4-A：模板来源（推断，只读）。名称可在 设置 → 配置 → Library分组&标签 → 模板来源 改名/排序
const DEFAULT_LIB_SOURCES = [{ id: 'builtin', name: '内置' }, { id: 'builtin-modified', name: '内置·已修改' }, { id: 'custom', name: '自定义' }];
export function libSourceList() {
  const cfg = S.config && Array.isArray(S.config.promptTemplateSources) ? S.config.promptTemplateSources : [];
  return DEFAULT_LIB_SOURCES.map(d => { const c = cfg.find(x => x && x.id === d.id); return { id: d.id, promptTemplateSourceName: (c && c.promptTemplateSourceName) || d.name }; });
}
export function libSourceLabel(id) { const s = libSourceList().find(x => x.id === id); return s ? s.promptTemplateSourceName : ''; }
export function libSourceOf(t) { return (S.sources && S.sources[t && t.promptTemplateID]) || ''; }

function getTypeName(type) {
  if (type === 'Unknown') return '未分类';
  return (S.typeMap[type] || type);
}

// 把模板的类型归一到配置里的 id（大小写/空白容错）；未知类型归入 Unknown（未分类）
export function normalizeType(type) {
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

// 配置顺序优先：把模板标签按 promptTemplateTags 的 order 排序（未配置的放末尾，保持原顺序）
function getTagNames(tags) {
  if (!Array.isArray(tags)) return [];
  var order = {};
  if (S.config && Array.isArray(S.config.promptTemplateTags)) {
    S.config.promptTemplateTags.forEach(function(t, i) { order[t.id] = (typeof t.order === 'number') ? t.order : i; });
  }
  var arr = tags.slice();
  arr.sort(function(a, b) {
    var oa = order.hasOwnProperty(a) ? order[a] : 9999;
    var ob = order.hasOwnProperty(b) ? order[b] : 9999;
    return oa - ob;
  });
  return arr.map(function(t) { return S.tagMap[t] || t; });
}

function formatVersion(v) {
  if (!v || typeof v !== 'object') return '';
  return (v.major || 0) + '.' + (v.minor || 0) + '.' + (v.patch || 0);
}

function isFilterActive() {
  var f = S.filters || {};
  return !!(f.q || f.type || f.tag || f.scope || f.model || f.deckRole || f.source);
}

function matchesFilter(t) {
  var f = S.filters || {};
  if (f.q) {
    var s = ((t.promptTemplateTitle || '') + ' ' + (t.promptTemplateID || '')).toLowerCase();
    if (s.indexOf(f.q.toLowerCase()) === -1) return false;
  }
  if (f.type && normalizeType(t.promptTemplateType) !== f.type) return false;
  if (f.tag && !(Array.isArray(t.promptTemplateTags) && t.promptTemplateTags.indexOf(f.tag) !== -1)) return false;
  if (f.scope && (t.promptTemplateScope || '') !== f.scope) return false;
  if (f.model && !(Array.isArray(t.promptTemplateModel) && t.promptTemplateModel.indexOf(f.model) !== -1)) return false;
  if (f.deckRole && normalizeDeckRole(t) !== f.deckRole) return false;
  if (f.source && libSourceOf(t) !== f.source) return false;
  return true;
}

// 填充筛选下拉框（保留当前选择值）
function populateFilterSelects() {
  var defs = [
    { id: 'libFilterType', list: (S.config && S.config.promptTemplateType) || [], nameKey: 'promptTemplateTypeName', all: '全部类型' },
    { id: 'libFilterTag', list: (S.config && S.config.promptTemplateTags) || [], nameKey: 'promptTemplateTagName', all: '全部标签' },
    { id: 'libFilterScope', list: (S.config && Array.isArray(S.config.promptTemplateScope) && S.config.promptTemplateScope.length) ? S.config.promptTemplateScope : [{ id: 'Global', promptTemplateScopeName: 'Global' }, { id: 'Project', promptTemplateScopeName: 'Project' }, { id: 'Task', promptTemplateScopeName: 'Task' }], nameKey: 'promptTemplateScopeName', all: '全部作用域' },
    { id: 'libFilterModel', list: null, nameKey: 'promptTemplateModelName', all: '全部模型' },
  { id: 'libFilterDeckRole', list: [{id:'general',name:'一般模板'},{id:'llmInstruction',name:'LLM 指令模板'},{id:'rule',name:'规则模板'},{id:'fragment',name:'片段模板'}], nameKey: 'name', all: '全部 Deck 用途' },
    { id: 'libFilterSource', list: libSourceList(), nameKey: 'promptTemplateSourceName', all: '全部模板来源' }
  ];
  // 模型：配置 + 库中已有值（去重）
  var modelList = [];
  var seen = {};
  var addModel = function(id) {
    var k = String(id || '').trim();
    if (!k || seen[k]) return;
    seen[k] = 1;
    modelList.push({ id: k, promptTemplateModelName: k });
  };
  if (S.config && Array.isArray(S.config.promptTemplateModel)) S.config.promptTemplateModel.forEach(function(m) { addModel(m.id); });
  ((S.library && S.library.template) || []).forEach(function(t) {
    (Array.isArray(t.promptTemplateModel) ? t.promptTemplateModel : []).forEach(addModel);
  });
  defs[3].list = modelList;

  defs.forEach(function(d) {
    var el = document.getElementById(d.id);
    if (!el) return;
    var cur = el.value;
    el.innerHTML = '<option value="">' + d.all + '</option>';
    d.list.forEach(function(item) {
      var o = document.createElement('option');
      o.value = item.id;
      o.textContent = item[d.nameKey] || item.id;
      el.appendChild(o);
    });
    if (cur && d.list.some(function(item) { return item.id === cur; })) el.value = cur;
    else el.value = '';
  });
}

// preserveState: true = keep current collapse/expand state
export function renderLibrary(preserveState) {
  populateFilterSelects();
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
  var filtering = isFilterActive();
  var matched = filtering ? enabled.filter(matchesFilter) : enabled;

  if (libSearchCount) libSearchCount.textContent = filtering ? ('匹配 ' + matched.length + ' / ' + enabled.length) : '';

  // Build group map from config types
  var groups = {};
  if (S.config && S.config.promptTemplateType && Array.isArray(S.config.promptTemplateType)) {
    S.config.promptTemplateType.forEach(function(t) {
      groups[t.id] = [];
    });
  }
  // Populate with templates
  matched.forEach(function(t) {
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
      if (oa !== ob) return oa - ob;
      return String(a.promptTemplateTitle || a.promptTemplateID || '').localeCompare(String(b.promptTemplateTitle || b.promptTemplateID || ''));
    });
  });

  // Get type order from config
  var typeOrder = {};
  if (S.config && S.config.promptTemplateType) {
    S.config.promptTemplateType.forEach(function(t, i) {
      typeOrder[t.id] = t.order || i;
    });
  }
  // Sort group keys by type order；空分组默认隐藏（未分类放最后）；筛选时空分组不显示
  var groupKeys = Object.keys(groups).filter(function(k) {
    if (filtering) return groups[k].length > 0;
    return showEmpty || groups[k].length > 0;
  }).sort(function(a, b) {
    return (a === 'Unknown' ? 1000 : (typeOrder[a] || 999)) - (b === 'Unknown' ? 1000 : (typeOrder[b] || 999));
  });

  // 顶部汇总：共 N 个，按类型列出计数，便于与分组标题核对
  var summaryParts = [];
  groupKeys.forEach(function(k) {
    if (groups[k].length > 0) summaryParts.push(getTypeName(k) + ' ' + groups[k].length);
  });
  var commonCount = matched.filter(isCommonTemplate).length;
  var summaryHtml = '<div class="library-summary">' + (filtering ? ('匹配 ' + matched.length + ' / ' + enabled.length + ' 个模板') : ('共 ' + enabled.length + ' 个模板')) +
    (summaryParts.length ? '：' + escapeHtml(summaryParts.join('、')) : '') +
    '；常用 ' + commonCount + ' 个</div>';

  var html = summaryHtml;
  groupKeys.forEach(function(type) {
    var templates = groups[type];
    var typeName = getTypeName(type);
    var hasTemplates = templates.length > 0;
    // 筛选时强制展开命中的分组
    var isCollapsed = filtering ? false : (preserveState ? collapseState[type] !== false : true);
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
        html += renderTemplateCard(t, !isCommonTemplate(t) && !filtering);
      });
    } else {
      html += '<div class="group-empty">该分组下暂无模板，待添加。</div>';
    }
    html += '</div></div>';
  });
  if (groupKeys.length === 0) {
    libraryContent.innerHTML = '<div class="empty-state">' + (filtering ? '没有匹配的模板，请调整筛选条件' : '暂无配置信息') + '</div>';
    updateToolbarStats();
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
  bindDragSort();
  // Update toolbar stats
  updateToolbarStats();
}

// ---------- Q2：组内拖拽排序（2026-12-18 改版：手柄 + Pointer 事件，不用 HTML5 drag） ----------
// 原 HTML5 draggable 在 iframe（Obsidian / VS Code webview）下不稳定，且整张卡片可拖容易误触；
// 现在只有卡片左侧的“≡”手柄可拖：按住手柄拖动 → 蓝色插入线 → 松手自动重排 1..N 并写入库。
// 常用（收藏/常用标签）置顶且没有手柄；筛选状态下整组不生成手柄；不跨组。
function bindDragSort() {
  document.querySelectorAll('.group-content').forEach(function(content) {
    content.querySelectorAll('.template-card[data-sortable="1"]').forEach(function(card) {
      var handle = card.querySelector('.card-drag-handle');
      if (!handle) return;
      handle.addEventListener('pointerdown', function(e) {
        if (e.button !== 0 || !e.isPrimary) return;
        e.preventDefault();
        var startX = e.clientX, startY = e.clientY;
        var active = false;
        var cancelled = false;
        var drop = null; // { el, after } | { append:true } | null
        var onMove = function(ev) {
          if (!active) {
            if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 4) return;
            active = true;
            card.classList.add('dragging');
            document.body.classList.add('card-sorting');
          }
          drop = null;
          content.querySelectorAll('.template-card').forEach(function(c) { c.classList.remove('drop-before', 'drop-after'); });
          var under = document.elementFromPoint(ev.clientX, ev.clientY);
          var target = under && under.closest ? under.closest('.template-card') : null;
          if (target && target !== card && target.parentNode === content) {
            var r = target.getBoundingClientRect();
            var after = ev.clientX > r.left + r.width / 2;
            target.classList.add(after ? 'drop-after' : 'drop-before');
            drop = { el: target, after: after };
            return;
          }
          // 指针在组内空白处、且位于最后一张卡片下方 → 放到组末尾
          var cr = content.getBoundingClientRect();
          if (ev.clientX >= cr.left && ev.clientX <= cr.right && ev.clientY >= cr.top && ev.clientY <= cr.bottom) {
            var last = null;
            content.querySelectorAll('.template-card').forEach(function(c) { if (c !== card) last = c; });
            if (last) {
              var lr = last.getBoundingClientRect();
              if (ev.clientY > lr.bottom - lr.height / 2) drop = { append: true };
            }
          }
        };
        var onKey = function(ev) {
          if (ev.key === 'Escape' && active) { cancelled = true; onUp(); }
        };
        var onUp = function() {
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          document.removeEventListener('pointercancel', onUp);
          document.removeEventListener('keydown', onKey, true);
          card.classList.remove('dragging');
          document.body.classList.remove('card-sorting');
          content.querySelectorAll('.template-card').forEach(function(c) { c.classList.remove('drop-before', 'drop-after'); });
          if (!active) return;
          if (cancelled) { renderLibrary(true); return; } // Esc：取消拖动，顺序不变
          if (drop && drop.append) {
            content.appendChild(card);
          } else if (drop && drop.el && drop.el.parentNode === content) {
            if (drop.after) content.insertBefore(card, drop.el.nextSibling);
            else content.insertBefore(card, drop.el);
          } else {
            renderLibrary(true); // 位置没变：仅清除拖动状态
            return;
          }
          persistOrder(content.getAttribute('data-group-content'), content);
        };
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
        document.addEventListener('pointercancel', onUp);
        document.addEventListener('keydown', onKey, true);
      });
    });
  });
}

// 按卡片当前 DOM 顺序，把排序号重排为 1..N（常用模板仍在前）并保存
function persistOrder(type, content) {
  var ids = Array.from(content.querySelectorAll('.template-card')).map(function(c) { return c.getAttribute('data-id'); });
  var byId = {};
  ids.forEach(function(id, i) { byId[id] = i; });
  var backup = JSON.stringify(S.library.template);
  var groupTemplates = S.library.template.filter(function(t) { return normalizeType(t.promptTemplateType) === type; });
  groupTemplates.sort(function(a, b) { return (byId[a.promptTemplateID] || 0) - (byId[b.promptTemplateID] || 0); });
  groupTemplates.forEach(function(t, i) { t.promptTemplateTypeOrder = i + 1; });
  saveLibrary(S.library).then(function(res) {
    if (res && res.success) {
      showToast('组内排序已保存');
      renderLibrary(true);
      notifyLibraryUpdated();
    } else {
      throw new Error((res && res.error) || '未知错误');
    }
  }).catch(function(err) {
    try { S.library.template = JSON.parse(backup).template; } catch (e) {}
    renderLibrary(true);
    // 用页面顶部提示，不依赖 modal.js 的 Toast
    var note = document.createElement('div');
    note.className = 'lib-order-error';
    note.textContent = '排序保存失败：' + err.message;
    libraryContent.prepend(note);
    setTimeout(function() { note.remove(); }, 3000);
  });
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

function renderTemplateCard(t, draggable) {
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
  var html = '<div class="template-card" data-id="' + escapeHtml(t.promptTemplateID || '') + '"' + (draggable ? ' data-sortable="1"' : '') + '>';
  html += '<div class="card-header">';
  if (draggable) html += '<span class="card-drag-handle" title="拖动排序（组内，松手后自动编号 1..N）">≡</span>';
  html += '<span class="card-title" title="' + escapeHtml(title) + '">' + escapeHtml(title) + '</span>';
  html += '<div class="card-header-right">';
  html += '<span class="card-version">' + escapeHtml(version) + '</span>';
  var role = normalizeDeckRole(t);
  var roleText = deckRoleLabel(role) + (role === 'fragment' ? ' · ' + fragmentKindLabel(t.promptTemplateFragmentKind) : '');
  html += '<span class="card-deck-role role-' + role + '" title="Deck 用途' + (role === 'fragment' ? '：只在 Deck Module 追加页中由用户选用，不进入主指令/规则栈' : '') + '">' + escapeHtml(roleText) + '</span>';
  // 2026-12-24 D4-A：模板来源徽标（放在“一般模板”右侧，同款样式；只读，按文件自动推断）
  var src = libSourceOf(t);
  if (src) {
    var srcTitle = src === 'builtin' ? '模板来源：与内置种子库一致（只读）' : src === 'builtin-modified' ? '模板来源：内置模板已修改（标题/类型/Deck 用途/正文与内置不同）' : '模板来源：自定义（内置种子库中没有该模板）';
    html += '<span class="card-deck-role card-source source-' + src + '" title="' + escapeHtml(srcTitle) + '">' + escapeHtml(libSourceLabel(src)) + '</span>';
  }
  // 2026-12-24 P2b 10.7：内置新版提示（只提示，不覆盖；编辑弹窗可查看差异 / 恢复内置）
  var up = S.updates && S.updates[t.promptTemplateID];
  if (role === 'fragment' && up && (up.state === 'outdated' || (up.state === 'modified' && up.recordedVersion && up.recordedVersion !== up.shippedVersion))) {
    var upTitle = '内置模板有新版可用' + (up.shippedVersion ? '（内置 v' + up.shippedVersion + '）' : '') + (up.recordedVersion ? '，本机为 v' + up.recordedVersion : '') + '；编辑可查看差异 / 恢复内置，不会静默覆盖。';
    html += '<span class="card-deck-role card-source lib-builtin-new" title="' + escapeHtml(upTitle) + '">有新版</span>';
  }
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
  var cardFile = String((t.promptTemplateContent && t.promptTemplateContent.file) || '');
  var cardDir = cardFile ? cardFile.replace(/^\.\//, '').split('/').slice(0, -1).join('/') : '';
  html += '<span class="card-scope">' + escapeHtml(scope) + (model ? ' | ' + escapeHtml(model) : '') + (cardDir ? ' | ' + escapeHtml(cardDir + '/') : '') + '</span>';
  html += '<div class="card-actions">';
  html += '<button class="icon-btn edit-btn" data-id="' + escapeHtml(t.promptTemplateID || '') + '" title="编辑">';
  html += '<img src="assets/icon-edit-node-info.png" alt="编辑">';
  html += '</button>';
  html += '</div>';
  html += '</div>';
  html += '</div>';
  return html;
}
