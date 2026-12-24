// 2026-12-18 Q1：设置 → 外观 → Library分组&标签（页内嵌列表，不使用嵌套弹窗）。
// 配置项：模板类型（分组）、模板标签、模板作用域、模板支持模型；均支持新增、删除、↑↓排序。
// 保存写回 vcsop/library/promptTemplateConfig.json（POST /api/prompt/config，服务端自动备份）；
// 删除/改名会同步到模板库（类型被删 → 归入未分类；标签/作用域/模型被删或改名 → 模板同步更新）。
//
// 21:58 删除方案 A（用户 2026-12-18 21:54 选定）：
//   点“×” → 弹出应用内确认弹窗（单层，非弹窗套弹窗）：
//     · 显示“有 N 个模板正在使用”；
//     · 让用户选择处理方式：类型 → 归入“未分类”或改为另一个类型；标签/模型 → 移除或替换为另一个值；
//       作用域 → 改为另一个作用域（无其他作用域时改为 Global）；
//     · 确认后立即写入 config + 模板库（自动备份），Toast 报告“已删除，影响 N 个模板”。
//   同时把事件绑定改为 document 捕获阶段的委托（不受设置面板重绘 / 绑定时机影响）。
import { showToastMsg } from '../../core/ui/toast.js';
import { clientLog } from '../../core/logger.js';

const KINDS = [
  { key: 'type', listKey: 'promptTemplateType', nameKey: 'promptTemplateTypeName', label: '模板类型', fixedId: true, placeholder: '新类型' },
  { key: 'tag', listKey: 'promptTemplateTags', nameKey: 'promptTemplateTagName', label: '模板标签', fixedId: false, placeholder: '新标签' },
  // 2026-12-24 D4-A：模板来源由文件自动推断（内置种子 / 修改 / 自定义），这里只能改名与排序
  { key: 'source', listKey: 'promptTemplateSources', nameKey: 'promptTemplateSourceName', label: '模板来源', fixedId: true, noAdd: true, noDelete: true, placeholder: '' },
  { key: 'scope', listKey: 'promptTemplateScope', nameKey: 'promptTemplateScopeName', label: '模板作用域', fixedId: false, placeholder: '新作用域' },
  { key: 'model', listKey: 'promptTemplateModel', nameKey: 'promptTemplateModelName', label: '支持模型', fixedId: false, placeholder: '新模型' }
];
const DEFAULT_SCOPES = ['Global', 'Project', 'Task'];
const DEFAULT_MODELS = ['Kimi2.6', 'Kimi 2.7', 'GPT 5.1', 'QCode 3.0'];
const DEFAULT_SOURCES = [
  { id: 'builtin', name: '内置' }, { id: 'builtin-modified', name: '内置·已修改' },
  { id: 'custom', name: '自定义' }, { id: 'missing', name: '文件缺失' }
];
const NOTE_DEFAULT = '保存后写入 vcsop/library/promptTemplateConfig.json（自动备份）；删除或改名会同步到模板库。';
const NOTE_SOURCE = '模板来源按文件自动推断：ID 在内置种子库且标题/类型/Deck 用途/正文未改 = 内置；有改动 = 内置·已修改；种子库中没有 = 自定义。这里只能改名与排序，保存后写入 promptTemplateConfig.json 的 promptTemplateSources。';
const NOTE_DIRTY = '有未保存的修改（新增/改名/排序），点击“保存配置”写入文件；删除会立即写入。';

let config = null;
let library = null;
let rows = { type: [], tag: [], scope: [], model: [] };
let sourceMap = {}; // 2026-12-24：模板 ID → 推断来源（/api/library/sources）
let activeKey = 'type';
let loaded = false;
let dirty = false; // 有未保存编辑时，重新打开设置不覆盖用户输入
let pendingReplace = null; // { kind, oldId, newId|null }：本次删除的替换指令，仅 saveImpl 读取一次
let pendingDeleteInfo = null; // { kindLabel, name, count, action }：删除成功后的 Toast 文案

const elSubtabs = () => document.getElementById('libCfgSubtabs');
const elList = () => document.getElementById('libCfgList');
const elNote = () => document.getElementById('libCfgNote');

function kindDef(key) { return KINDS.filter(function(k) { return k.key === key; })[0]; }
function getJson(url) { return fetch(url).then(function(r) { return r.json(); }); }
function postJson(url, body) {
  return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(function(r) {
      return r.json().catch(function() { return {}; }).then(function(j) {
        if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
        return j;
      });
    });
}

function defaultRows(kind, lib) {
  if (kind.key === 'source') return DEFAULT_SOURCES.map(function(s) { return { id: s.id, name: s.name, origId: s.id, isNew: false, deleted: false }; });
  if (kind.key === 'scope') return DEFAULT_SCOPES.map(function(n) { return { id: n, name: n, origId: n, isNew: false, deleted: false }; });
  if (kind.key === 'model') {
    var out = [];
    var seen = {};
    DEFAULT_MODELS.concat(((lib && lib.template) || []).reduce(function(acc, t) {
      return acc.concat(Array.isArray(t.promptTemplateModel) ? t.promptTemplateModel : []);
    }, [])).forEach(function(m) {
      if (!m || seen[m]) return;
      seen[m] = 1;
      out.push({ id: m, name: m, origId: m, isNew: false, deleted: false });
    });
    return out;
  }
  return [];
}

function loadRows() {
  rows = {};
  KINDS.forEach(function(kind) {
    var list = (config && Array.isArray(config[kind.listKey])) ? config[kind.listKey] : null;
    // 来源：固定 4 个 id；配置缺项时补默认名（顺序以配置为准）
    if (kind.key === 'source') {
      var byId = {};
      (list || []).forEach(function(item) { if (item && item.id) byId[item.id] = item; });
      rows[kind.key] = (list && list.length ? list.map(function(item) { return item.id; }) : []).concat(DEFAULT_SOURCES.map(function(s) { return s.id; }))
        .filter(function(id, i, arr) { return id && DEFAULT_SOURCES.some(function(s) { return s.id === id; }) && arr.indexOf(id) === i; })
        .map(function(id) { var item = byId[id] || {}; var d = DEFAULT_SOURCES.filter(function(s) { return s.id === id; })[0]; return { id: id, name: item[kind.nameKey] || d.name, origId: id, isNew: false, deleted: false }; });
      return;
    }
    if (!list || !list.length) {
      rows[kind.key] = defaultRows(kind, library);
      return;
    }
    var sorted = list.slice().sort(function(a, b) {
      var oa = (typeof a.order === 'number') ? a.order : 0;
      var ob = (typeof b.order === 'number') ? b.order : 0;
      return oa - ob;
    });
    rows[kind.key] = sorted.map(function(item) {
      return { id: item.id, name: item[kind.nameKey] || item.id, origId: item.id, isNew: false, deleted: false };
    });
  });
}

function usageCount(kind, id) {
  if (!library || !Array.isArray(library.template) || !id) return 0;
  return library.template.filter(function(t) {
    if (kind.key === 'type') return (t.promptTemplateType || '') === id;
    if (kind.key === 'tag') return Array.isArray(t.promptTemplateTags) && t.promptTemplateTags.indexOf(id) !== -1;
    if (kind.key === 'scope') return (t.promptTemplateScope || '') === id;
    if (kind.key === 'model') return Array.isArray(t.promptTemplateModel) && t.promptTemplateModel.indexOf(id) !== -1;
    if (kind.key === 'source') return sourceMap[t.promptTemplateID] === id;
    return false;
  }).length;
}

function setDirty(v) {
  dirty = v;
  if (elNote()) {
    elNote().textContent = dirty ? NOTE_DIRTY : (activeKey === 'source' ? NOTE_SOURCE : NOTE_DEFAULT);
    elNote().classList.toggle('dirty', !!dirty);
  }
}

function renderSubtabs() {
  var el = elSubtabs();
  if (!el) return;
  el.querySelectorAll('.settings-subtab').forEach(function(b) {
    b.classList.toggle('active', b.getAttribute('data-kind') === activeKey);
  });
  var kind = kindDef(activeKey);
  var add = document.getElementById('libCfgAddBtn');
  if (add) add.style.display = kind && kind.noAdd ? 'none' : '';
  if (!dirty) setDirty(false);
}

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderList() {
  var el = elList();
  if (!el) return;
  var kind = kindDef(activeKey);
  var list = rows[activeKey];
  var visible = list.filter(function(r) { return !r.deleted; });
  if (!visible.length) {
    el.innerHTML = '<div class="libcfg-empty">暂无配置，点下方“新增”添加。</div>';
    return;
  }
  var html = '';
  list.forEach(function(r, idx) {
    if (r.deleted) return;
    var n = usageCount(kind, r.id);
    html += '<div class="libcfg-row" data-idx="' + idx + '">' +
      '<span class="libcfg-ord">' + (visible.indexOf(r) + 1) + '</span>' +
      '<input type="text" class="libcfg-name" data-idx="' + idx + '" value="' + esc(r.name) + '" placeholder="' + esc(kind.placeholder) + '" title="' + esc(r.id) + '">' +
      (kind.fixedId && !r.isNew ? '<span class="libcfg-id">' + esc(r.id) + '</span>' : '') +
      '<span class="libcfg-usage' + (n ? ' has-use' : '') + '">' + (n ? n + ' 个模板' : '未使用') + '</span>' +
      '<button type="button" class="settings-btn libcfg-act" data-act="up" data-idx="' + idx + '" title="上移">↑</button>' +
      '<button type="button" class="settings-btn libcfg-act" data-act="down" data-idx="' + idx + '" title="下移">↓</button>' +
      (kind.noDelete ? '' : '<button type="button" class="settings-btn libcfg-act libcfg-del" data-act="del" data-idx="' + idx + '" title="删除">×</button>') + '</div>';
  });
  el.innerHTML = html;
}

function render() {
  renderSubtabs();
  renderList();
}

// ---------- 删除确认弹窗（方案 A，单层弹窗） ----------
let dlgOverlay = null;
let dlgOnOk = null;

function ensureDialog() {
  if (dlgOverlay && document.body.contains(dlgOverlay)) return dlgOverlay;
  dlgOverlay = document.createElement('div');
  dlgOverlay.className = 'libcfg-dialog-overlay';
  dlgOverlay.id = 'libCfgDeleteOverlay';
  dlgOverlay.innerHTML =
    '<div class="libcfg-dialog" role="dialog" aria-modal="true" aria-labelledby="libCfgDeleteTitle">' +
    '<div class="libcfg-dialog-title" id="libCfgDeleteTitle"></div>' +
    '<div class="libcfg-dialog-text" id="libCfgDeleteText"></div>' +
    '<div class="libcfg-dialog-field" id="libCfgDeleteField"><label for="libCfgDeleteSelect">处理方式</label>' +
    '<select id="libCfgDeleteSelect" class="libcfg-dialog-select"></select></div>' +
    '<div class="libcfg-dialog-actions">' +
    '<button type="button" class="settings-btn" id="libCfgDeleteCancel">取消</button>' +
    '<button type="button" class="settings-btn libcfg-danger" id="libCfgDeleteOk">确认删除</button>' +
    '</div></div>';
  document.body.appendChild(dlgOverlay);
  dlgOverlay.addEventListener('click', function(e) { if (e.target === dlgOverlay) closeDeleteDialog(); });
  document.getElementById('libCfgDeleteCancel').addEventListener('click', closeDeleteDialog);
  document.getElementById('libCfgDeleteOk').addEventListener('click', function() {
    var fn = dlgOnOk;
    closeDeleteDialog();
    if (fn) fn();
  });
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape' && dlgOverlay.classList.contains('show')) closeDeleteDialog();
  });
  return dlgOverlay;
}

function closeDeleteDialog() {
  if (dlgOverlay) dlgOverlay.classList.remove('show');
  dlgOnOk = null;
}

// 为“删除使用中的项”生成处理方式选项：[{ value, label, action }]
function buildReplaceOptions(kind, row) {
  var list = rows[kind.key].filter(function(r) { return !r.deleted && r !== row; });
  var opts = [];
  if (kind.key === 'type') {
    opts.push({ value: '', label: '归入“未分类”', action: '归入“未分类”' });
    list.forEach(function(r) { opts.push({ value: r.id, label: '改为“' + r.name + '”', action: '改为“' + r.name + '”' }); });
  } else if (kind.key === 'scope') {
    var target = list[0];
    opts.push(target
      ? { value: target.id, label: '改为“' + target.name + '”', action: '改为“' + target.name + '”' }
      : { value: 'Global', label: '改为“Global”', action: '改为“Global”' });
    list.forEach(function(r, i) { if (i > 0) opts.push({ value: r.id, label: '改为“' + r.name + '”', action: '改为“' + r.name + '”' }); });
  } else {
    var noun = kind.key === 'tag' ? '标签' : '模型';
    opts.push({ value: '', label: '从相关模板中移除该' + noun, action: '移除该' + noun });
    list.forEach(function(r) { opts.push({ value: r.id, label: '替换为“' + r.name + '”', action: '替换为“' + r.name + '”' }); });
  }
  return opts;
}

function openDeleteDialog(kind, row) {
  if (!config || !library) { showToastMsg('配置尚未加载完成，请稍后再试'); return; }
  var oldId = row.origId || row.id;
  var n = usageCount(kind, oldId);
  var overlay = ensureDialog();
  document.getElementById('libCfgDeleteTitle').textContent = '删除' + kind.label + '「' + row.name + '」';
  document.getElementById('libCfgDeleteText').textContent = n > 0
    ? '当前有 ' + n + ' 个模板正在使用它。删除后，这些模板将按下方的“处理方式”调整；删除会立即写入配置文件与模板库（自动备份），不需要再点“保存配置”。'
    : '当前没有模板使用它。删除会立即写入配置文件（自动备份），不需要再点“保存配置”。';
  var field = document.getElementById('libCfgDeleteField');
  var sel = document.getElementById('libCfgDeleteSelect');
  var opts = n > 0 ? buildReplaceOptions(kind, row) : [];
  if (n > 0) {
    sel.innerHTML = opts.map(function(o) { return '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>'; }).join('');
    field.style.display = '';
  } else {
    sel.innerHTML = '';
    field.style.display = 'none';
  }
  overlay.classList.add('show');
  dlgOnOk = function() {
    var chosen = null;
    if (n > 0) {
      var o = opts[sel.selectedIndex] || opts[0];
      chosen = { value: sel.value, action: o.action };
    }
    pendingReplace = n > 0 ? { kind: kind.key, oldId: oldId, newId: chosen.value || null } : null;
    pendingDeleteInfo = { kindLabel: kind.label, name: row.name, count: n, action: chosen ? chosen.action : '' };
    row.deleted = true;
    renderList();
    setDirty(true);
    save(); // 立即写入 config + 模板库
  };
}

// ---------- 列表操作 ----------
function onListAct(btn) {
  var act = btn.getAttribute('data-act');
  var idx = parseInt(btn.getAttribute('data-idx'), 10);
  var list = rows[activeKey];
  var r = list[idx];
  if (!r) return;
  if (act === 'del') {
    if (r.isNew) { list.splice(idx, 1); setDirty(true); renderList(); }
    else openDeleteDialog(kindDef(activeKey), r);
    return;
  }
  if (act === 'up' || act === 'down') {
    var visible = list.filter(function(x) { return !x.deleted; });
    var vIdx = visible.indexOf(r);
    var target = act === 'up' ? vIdx - 1 : vIdx + 1;
    if (target < 0 || target >= visible.length) return;
    var a = list.indexOf(visible[vIdx]);
    var b = list.indexOf(visible[target]);
    var tmp = list[a]; list[a] = list[b]; list[b] = tmp;
    setDirty(true);
    renderList();
  }
}

function onListInput(e) {
  var inp = e.target;
  if (!inp || !inp.classList || !inp.classList.contains('libcfg-name')) return;
  var el = elList();
  if (!el || !el.contains(inp)) return;
  var idx = parseInt(inp.getAttribute('data-idx'), 10);
  if (rows[activeKey][idx]) { rows[activeKey][idx].name = inp.value; setDirty(true); }
}

function addRow() {
  var kind = kindDef(activeKey);
  if (kind.noAdd) { showToastMsg(kind.label + '为固定项（按文件自动推断），不能新增；可改名与排序'); return; }
  var list = rows[activeKey];
  var n = 1;
  var base = kind.placeholder;
  var names = list.filter(function(r) { return !r.deleted; }).map(function(r) { return r.name; });
  while (names.indexOf(base + n) !== -1) n++;
  list.push({ id: '', name: base + n, origId: null, isNew: true, deleted: false });
  setDirty(true);
  renderList();
  var inputs = elList().querySelectorAll('.libcfg-name');
  if (inputs.length) { inputs[inputs.length - 1].focus(); inputs[inputs.length - 1].select(); }
}

function newIdFor(kind, name, usedIds) {
  if (kind.key === 'type') {
    var base = 'Type-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    var id = base;
    while (usedIds[id]) id = base + Math.random().toString(36).slice(2, 4);
    usedIds[id] = 1;
    return id;
  }
  return name;
}

// 保存：配置 + 模板库同步（删除/改名/替换）。save() 仅做异常兜底：任何同步异常都必须有 Toast
function save() {
  try {
    saveImpl();
  } catch (err) {
    var msg = String((err && err.message) || err || '未知错误');
    showToastMsg('Library 配置保存失败：' + msg, 6000);
    try { clientLog('error', 'Library 配置保存失败', { error: msg }); } catch (e) {}
    var b = document.getElementById('libCfgSaveBtn');
    if (b) { b.disabled = false; b.textContent = '保存配置'; }
  }
}

function saveImpl() {
  if (!config || !library) { showToastMsg('配置尚未加载完成，请稍后再试'); return; }
  var saveBtn = document.getElementById('libCfgSaveBtn');
  var replace = pendingReplace; // 仅本次保存有效
  var delInfo = pendingDeleteInfo;
  pendingReplace = null;
  // 校验
  var nextArrays = {};
  var idMap = {}; // kind.key -> oldId -> newId|null
  for (var ki = 0; ki < KINDS.length; ki++) {
    var kind = KINDS[ki];
    var visible = rows[kind.key].filter(function(r) { return !r.deleted; });
    var usedIds = {};
    var names = {};
    var arr = [];
    for (var i = 0; i < visible.length; i++) {
      var r = visible[i];
      var name = String(r.name || '').trim();
      if (!name) { showToastMsg(kind.label + '不能为空（第 ' + (i + 1) + ' 行）'); return; }
      if (names[name]) { showToastMsg(kind.label + '“' + name + '”重复'); return; }
      names[name] = 1;
      var id = kind.fixedId ? (r.isNew ? newIdFor(kind, name, usedIds) : r.origId) : newIdFor(kind, name, usedIds);
      if (kind.fixedId && !r.isNew && r.origId) usedIds[r.origId] = 1;
      var item = { id: id, order: i + 1 };
      item[kind.nameKey] = name;
      arr.push(item);
    }
    nextArrays[kind.listKey] = arr; // 键必须用 listKey（promptTemplateType/…），下方模板同步按此读取
    // oldId -> newId|null（null = 移除/归入未分类）
    var map = {};
    rows[kind.key].forEach(function(r) {
      if (!r.origId) return;
      if (r.deleted) {
        map[r.origId] = (replace && replace.kind === kind.key && replace.oldId === r.origId) ? (replace.newId || null) : null;
        return;
      }
      var matched = null;
      for (var j = 0; j < visible.length; j++) {
        if (visible[j] === r) {
          matched = kind.fixedId ? visible[j].origId : String(visible[j].name || '').trim();
          break;
        }
      }
      map[r.origId] = matched;
    });
    idMap[kind.key] = map;
  }

  // 模板库同步
  var lib = JSON.parse(JSON.stringify(library));
  var typeIds = {};
  nextArrays.promptTemplateType.forEach(function(t) { typeIds[t.id] = 1; });
  var scopeIds = {};
  nextArrays.promptTemplateScope.forEach(function(t) { scopeIds[t.id] = 1; });
  var firstScope = nextArrays.promptTemplateScope.length ? nextArrays.promptTemplateScope[0].id : 'Global';
  var mapType = idMap.type, mapTag = idMap.tag, mapScope = idMap.scope, mapModel = idMap.model;
  var changed = 0;
  (lib.template || []).forEach(function(t) {
    // 类型：被删类型 → 用户选择的替换类型；没有替换 → 未分类
    var ty = t.promptTemplateType || '';
    if (ty && !typeIds[ty]) {
      var nt = (mapType && mapType.hasOwnProperty(ty) && mapType[ty]) ? mapType[ty] : null;
      t.promptTemplateType = nt || 'Unknown';
      changed++;
    }
    // 标签：mapTag 值为 null → 移除；为字符串 → 替换/改名
    if (Array.isArray(t.promptTemplateTags)) {
      var newTags = [];
      var seenTag = {};
      t.promptTemplateTags.forEach(function(tag) {
        var nv = mapTag.hasOwnProperty(tag) ? mapTag[tag] : tag;
        if (nv && !seenTag[nv]) { seenTag[nv] = 1; newTags.push(nv); }
      });
      if (JSON.stringify(newTags) !== JSON.stringify(t.promptTemplateTags)) { t.promptTemplateTags = newTags; changed++; }
    }
    // 作用域
    var sc = t.promptTemplateScope || '';
    if (sc && !scopeIds[sc]) {
      var ns = (mapScope && mapScope.hasOwnProperty(sc) && mapScope[sc]) ? mapScope[sc] : null;
      t.promptTemplateScope = ns || firstScope;
      changed++;
    } else if (sc && mapScope.hasOwnProperty(sc) && mapScope[sc]) {
      t.promptTemplateScope = mapScope[sc];
      changed++;
    }
    // 模型
    if (Array.isArray(t.promptTemplateModel)) {
      var newModels = [];
      var seenModel = {};
      t.promptTemplateModel.forEach(function(m) {
        var nv = mapModel.hasOwnProperty(m) ? mapModel[m] : m;
        if (nv && !seenModel[nv]) { seenModel[nv] = 1; newModels.push(nv); }
      });
      if (JSON.stringify(newModels) !== JSON.stringify(t.promptTemplateModel)) { t.promptTemplateModel = newModels; changed++; }
    }
  });

  var nextConfig = JSON.parse(JSON.stringify(config));
  KINDS.forEach(function(k) { nextConfig[k.listKey] = nextArrays[k.listKey]; });

  if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '保存中...'; }
  postJson('/api/prompt/config', nextConfig).then(function(res) {
    if (!res || !res.success) throw new Error((res && res.error) || '保存配置失败');
    // 配置文件已写入：即使后续模板库同步失败，界面也要与服务端保持一致
    config = nextConfig;
    if (changed > 0) {
      return postJson('/api/prompt/library', lib).then(function(res2) {
        if (!res2 || !res2.success) {
          throw new Error('配置已保存，但模板库同步失败：' + ((res2 && res2.error) || '未知错误'));
        }
        library = lib;
      });
    }
  }).then(function() {
    pendingDeleteInfo = null;
    loadRows();
    setDirty(false);
    render();
    if (delInfo) {
      showToastMsg('已删除' + delInfo.kindLabel + '「' + delInfo.name + '」' + (delInfo.count > 0 ? '；' + delInfo.count + ' 个模板已' + delInfo.action : '；没有模板受影响'), 4000);
    } else {
      showToastMsg(changed > 0 ? ('Library 配置已保存，已同步 ' + changed + ' 处模板引用') : 'Library 配置已保存', 3000);
    }
    notifyFrames();
    clientLog('info', 'Library 配置已保存', { changed: changed, deleted: delInfo ? delInfo.name : '' });
  }).catch(function(err) {
    var reason = (err && err.message) || String(err) || '未知错误';
    pendingDeleteInfo = null;
    showToastMsg('Library 配置保存失败：' + reason, 6000);
    try { clientLog('error', 'Library 配置保存失败', { error: reason }); } catch (e) {}
    // 回读服务端最新状态，避免界面与文件不一致（有未保存编辑时 reload 会自动跳过）
    reloadLibraryConfig();
  }).then(function() {
    if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '保存配置'; }
  });
}

function notifyFrames() {
  ['promptOptimizationFrame', 'promptLibraryFrame'].forEach(function(id) {
    var f = document.getElementById(id);
    if (!f || !f.contentWindow || !f.getAttribute('src')) return;
    try {
      f.contentWindow.postMessage({ type: id === 'promptLibraryFrame' ? 'RELOAD_CONFIG' : 'RELOAD_TEMPLATES' }, '*');
    } catch (e) {}
  });
}

export function reloadLibraryConfig() {
  if (!loaded) { initLibraryConfig(); return; }
  if (dirty) return; // 不覆盖用户尚未保存的编辑
  Promise.all([getJson('/api/prompt/config?_=' + Date.now()), getJson('/api/prompt/library?_=' + Date.now()), getJson('/api/library/sources?_=' + Date.now()).catch(function() { return {}; })])
    .then(function(res) { config = res[0]; library = res[1]; sourceMap = (res[2] && res[2].sources) || {}; loadRows(); render(); })
    .catch(function() {});
}

export function initLibraryConfig() {
  var root = document.getElementById('settingsLibraryConfig');
  if (!root) return;
  loaded = true;
  if (elNote() && !dirty) setDirty(false);
  Promise.all([getJson('/api/prompt/config?_=' + Date.now()), getJson('/api/prompt/library?_=' + Date.now()), getJson('/api/library/sources?_=' + Date.now()).catch(function() { return {}; })])
    .then(function(res) {
      config = res[0];
      library = res[1];
      sourceMap = (res[2] && res[2].sources) || {};
      loadRows();
      render();
    })
    .catch(function(err) {
      if (elList()) elList().innerHTML = '<div class="libcfg-empty">配置加载失败：' + esc(err.message) + '</div>';
    });
}

// 事件委托：document 捕获阶段统一处理（设置面板重绘/绑定时机变化都不会失效）
document.addEventListener('click', function(e) {
  var t = e.target;
  if (!t || !t.closest) return;
  if (dlgOverlay && dlgOverlay.classList.contains('show')) return; // 弹窗打开时忽略底层点击
  var sub = t.closest('#libCfgSubtabs .settings-subtab');
  if (sub) { activeKey = sub.getAttribute('data-kind'); render(); return; }
  if (t.closest('#libCfgAddBtn')) { addRow(); return; }
  if (t.closest('#libCfgSaveBtn')) { save(); return; }
  var btn = t.closest('#libCfgList button[data-act]');
  if (btn) { onListAct(btn); return; }
}, true);
document.addEventListener('input', onListInput, true);
