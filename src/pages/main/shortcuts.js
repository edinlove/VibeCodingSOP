// 画布快捷键（2026-12-18，方案 A：编辑核心包）
// 约束：只在主页面监听；输入框 / textarea / select / 画布标题编辑中、弹窗或设置面板打开时不响应；
// 输入法选字（isComposing / keyCode 229）不触发；所有项可在 设置→快捷键 关闭或改键（md_keys_json）。
// 只调用已有函数（tree/layout/selection/panel/history/files），不新增数据字段，不改变 B6/C1 约束。
import { clientLog } from '../../core/logger.js';
import { showToastMsg } from '../../core/ui/toast.js';
import { saveFile } from './files.js';
import { saveState, saveStateNow } from './history.js';
import { collapseAllNodes, expandAllNodes, fullRender } from './layout.js';
import { getSelected, panToNode } from './panel.js';
import { selectNode } from './selection.js';
import { S } from './state.js';
import { findNode, findParent, generateMetadata, refreshSeq } from './tree.js';

const STORAGE_KEY = 'md_keys_json';

const ACTIONS = [
  { key: 'editTitle', label: '编辑选中节点标题', def: 'F2', options: [['F2', 'F2'], ['Alt+E', 'Alt+E'], ['Mod+Enter', 'Cmd+Enter（Windows：Ctrl+Enter）'], ['off', '关闭']] },
  { key: 'moveUp', label: '同级上移', def: 'Alt+Up', options: [['Alt+Up', 'Alt+↑'], ['Mod+Up', 'Cmd+↑（Windows：Ctrl+↑）'], ['Alt+K', 'Alt+K'], ['off', '关闭']] },
  { key: 'moveDown', label: '同级下移', def: 'Alt+Down', options: [['Alt+Down', 'Alt+↓'], ['Mod+Down', 'Cmd+↓（Windows：Ctrl+↓）'], ['Alt+J', 'Alt+J'], ['off', '关闭']] },
  { key: 'toggleCollapse', label: '折叠 / 展开当前节点', def: 'Alt+C', options: [['Alt+C', 'Alt+C'], ['Alt+X', 'Alt+X'], ['Mod+.', 'Cmd+.（Windows：Ctrl+.）'], ['off', '关闭']] },
  { key: 'jumpParent', label: '跳到父节点', def: 'Alt+Left', options: [['Alt+Left', 'Alt+←'], ['Mod+Left', 'Cmd+←（Windows：Ctrl+←）'], ['Alt+H', 'Alt+H'], ['off', '关闭']] },
  { key: 'jumpFirstChild', label: '跳到第一个子节点', def: 'Alt+Right', options: [['Alt+Right', 'Alt+→'], ['Mod+Right', 'Cmd+→（Windows：Ctrl+→）'], ['Alt+L', 'Alt+L'], ['off', '关闭']] },
  { key: 'focusBody', label: '聚焦正文输入框（选中节点后，自动打开信息栏与正文）', def: 'Alt+B', options: [['Alt+B', 'Alt+B'], ['Alt+Enter', 'Alt+Enter'], ['Alt+Shift+B', 'Alt+Shift+B'], ['off', '关闭']] },
  { key: 'expandAll', label: '全部展开', def: 'Alt+Shift+E', options: [['Alt+Shift+E', 'Alt+Shift+E'], ['Mod+Shift+E', 'Cmd+Shift+E（Windows：Ctrl+Shift+E）'], ['off', '关闭']] },
  { key: 'collapseAll', label: '全部折叠', def: 'Alt+Shift+C', options: [['Alt+Shift+C', 'Alt+Shift+C'], ['Mod+Shift+C', 'Cmd+Shift+C（Windows：Ctrl+Shift+C）'], ['off', '关闭']] },
  { key: 'cycleType', label: '快捷设置：循环 Type（R→F→P）', def: 'Alt+T', options: [['Alt+T', 'Alt+T'], ['Alt+Shift+T', 'Alt+Shift+T'], ['off', '关闭']] },
  { key: 'cycleMainline', label: '快捷设置：循环 Mainline（🟢→🔴）', def: 'Alt+M', options: [['Alt+M', 'Alt+M'], ['Alt+Shift+M', 'Alt+Shift+M'], ['off', '关闭']] },
  { key: 'cyclePriority', label: '快捷设置：循环 Priority（5→4→3→2→1）', def: 'Alt+P', options: [['Alt+P', 'Alt+P'], ['Alt+Shift+P', 'Alt+Shift+P'], ['off', '关闭']] },
  { key: 'cycleStatus', label: '快捷设置：循环 Status（N→O→D→U→C）', def: 'Alt+Shift+S', options: [['Alt+Shift+S', 'Alt+Shift+S'], ['Alt+Q', 'Alt+Q'], ['off', '关闭']] },
  // 2026-12-24：用户确认默认开启保存（宿主冲突由用户改宿主快捷键）；保留 Alt+S 等备选
  { key: 'save', label: '保存文件', def: 'Mod+S', options: [['Mod+S', 'Cmd+S（Windows：Ctrl+S）'], ['Alt+S', 'Alt+S'], ['Alt+Shift+S', 'Alt+Shift+S'], ['off', '关闭']] },
];

function readKeyMap() {
  var map = {};
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      var obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') map = obj;
    }
  } catch (e) { map = {}; }
  return map;
}

function writeKeyMap(map) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch (e) { /* 设置失败不影响快捷键默认值 */ }
}

function getKeyMap() {
  var stored = readKeyMap();
  var map = {};
  ACTIONS.forEach(function(a) { map[a.key] = (typeof stored[a.key] === 'string' && stored[a.key]) ? stored[a.key] : a.def; });
  return map;
}

function comboToMods(combo) {
  var parts = combo.split('+');
  var key = parts.pop();
  var m = { mod: false, ctrl: false, meta: false, alt: false, shift: false };
  parts.forEach(function(p) {
    p = p.toLowerCase();
    if (p === 'mod') m.mod = true;
    else if (p === 'ctrl') m.ctrl = true;
    else if (p === 'cmd' || p === 'meta') m.meta = true;
    else if (p === 'alt' || p === 'option') m.alt = true;
    else if (p === 'shift') m.shift = true;
  });
  return { m: m, key: key };
}

// Mac 的 Option 键就是 Alt 键；按住 Option 时 e.key 会变成特殊字符（Option+C → ç、Option+E 是重音符），
// 所以按物理键位 e.code（KeyC / ArrowUp / F2 …）匹配；e.code 缺失时才回退到 e.key。Windows 上 e.code 同样可用，Alt 行为不变。
var IS_MAC = (function() {
  try {
    var p = navigator.platform || '';
    return /Mac|iPhone|iPad|iPod/.test(p) || /Mac OS X|Macintosh/.test(navigator.userAgent || '');
  } catch (e) { return false; }
})();
var CODE_NAMES = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', enter: 'Enter', escape: 'Escape', tab: 'Tab', space: 'Space', backspace: 'Backspace', delete: 'Delete' };
var PUNCT_CODES = { '.': 'Period', ',': 'Comma', ';': 'Semicolon', "'": 'Quote', '/': 'Slash', '\\': 'Backslash', '-': 'Minus', '=': 'Equal', '[': 'BracketLeft', ']': 'BracketRight', '`': 'Backquote' };
function keyToCode(want) {
  if (!want) return '';
  if (want.length === 1) {
    if (/^[a-z]$/i.test(want)) return 'Key' + want.toUpperCase();
    if (/^[0-9]$/.test(want)) return 'Digit' + want;
    if (PUNCT_CODES[want]) return PUNCT_CODES[want];
    return '';
  }
  var lw = want.toLowerCase();
  if (CODE_NAMES[lw]) return CODE_NAMES[lw];
  if (/^f([1-9]|1[0-2])$/.test(lw)) return want.toUpperCase();
  return '';
}
function matchCombo(combo, e) {
  if (!combo || combo === 'off') return false;
  var p = comboToMods(combo);
  var m = p.m;
  if (m.mod) {
    if (!(e.metaKey || e.ctrlKey)) return false;
    if (m.ctrl && !e.ctrlKey) return false;
    if (m.meta && !e.metaKey) return false;
  } else {
    if (e.ctrlKey || e.metaKey) return false;
  }
  if (!!m.alt !== !!e.altKey) return false;
  if (!!m.shift !== !!e.shiftKey) return false;
  var want = p.key;
  var code = keyToCode(want);
  if (code && e.code) return e.code === code;
  // 回退：e.code 缺失（极少数合成事件）时按 e.key 匹配
  var got = e.key || '';
  if (want.length === 1) return got.length === 1 && got.toLowerCase() === want.toLowerCase();
  return got.toLowerCase() === want.toLowerCase();
}
// Mac 上把 Alt 显示为 Option（设置下拉、快捷键面板）
function macLabel(text) {
  return IS_MAC ? String(text || '').replace(/\bAlt\b/g, 'Option') : text;
}
function applyPlatformKeyLabels() {
  if (!IS_MAC) return;
  var kbds = document.querySelectorAll('#shortcutPanel kbd');
  for (var i = 0; i < kbds.length; i++) if (kbds[i].textContent === 'Alt') kbds[i].textContent = 'Option';
  var sel = document.getElementById('settingsBodySaveKey');
  if (sel) for (var j = 0; j < sel.options.length; j++) sel.options[j].textContent = macLabel(sel.options[j].textContent);
}

function isEditableTarget() {
  var t = document.activeElement;
  if (!t) return false;
  var tag = t.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable === true;
}

function isBlockingUiOpen() {
  if (document.querySelector('.modal-overlay.active')) return true;
  var ids = ['saveConfirmOverlay', 'confirmOverlay', 'filePickerOverlay', 'attachOverlay', 'fileBrowserOverlay'];
  for (var i = 0; i < ids.length; i++) {
    var el = document.getElementById(ids[i]);
    if (el && el.style.display === 'flex') return true;
  }
  var sp = document.getElementById('settingsPanel');
  if (sp && sp.classList.contains('open')) return true;
  var lv = document.getElementById('logViewerOverlay');
  if (lv && lv.classList.contains('open')) return true;
  return false;
}

// ---------- 动作 ----------
function openInfoPanel() {
  if (!S.infoPanel || !S.infoPanel.classList.contains('collapsed')) return;
  S.infoPanel.classList.remove('collapsed');
  if (S.togglePanelBtn) {
    S.togglePanelBtn.dataset.tooltip = '关信息栏';
    var img = S.togglePanelBtn.querySelector('img');
    if (img) { img.src = 'assets/icon-fold.png'; img.alt = '关信息栏'; }
  }
  if (S.promptPanel) S.promptPanel.classList.remove('fullwidth');
}

function actFocusBody() {
  var node = getSelected();
  if (!node) { showToastMsg('请先选中一个节点'); return; }
  if (S.selectedIds && S.selectedIds.size > 1) { showToastMsg('多选时不能编辑正文，请先单选'); return; }
  openInfoPanel();
  var module = document.getElementById('nodeBodyModule');
  var btn = document.getElementById('toggleBodyBtn');
  if (module && module.classList.contains('collapsed')) {
    module.classList.remove('collapsed');
    if (btn) {
      btn.setAttribute('data-tooltip', '折叠正文');
      var im = btn.querySelector('img');
      if (im) { im.src = 'assets/icon-infobar-reduce.png'; im.alt = '折叠'; }
      var t = btn.querySelector('.toast');
      if (t) t.textContent = '折叠正文';
    }
  }
  var bodyEl = document.getElementById('nodeBodyTextarea');
  if (!bodyEl || bodyEl.readOnly) { showToastMsg('正文不可编辑（请先选中节点并修复格式错误）'); return; }
  bodyEl.focus();
  var len = bodyEl.value.length;
  try { bodyEl.setSelectionRange(len, len); } catch (e) { /* 非文本控件忽略 */ }
  bodyEl.scrollTop = bodyEl.scrollHeight;
}

function focusTitleForEdit(nodeId) {
  var el = S.content.querySelector('.mindmap-node[data-id="' + nodeId + '"] .node-name-area');
  if (!el) return false;
  el.contentEditable = 'true';
  el.focus();
  var titleSpan = el.querySelector('.node-title-text');
  if (titleSpan) {
    var range = document.createRange();
    range.selectNodeContents(titleSpan);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }
  return true;
}

function actEditTitle() {
  var node = getSelected();
  if (!node) { showToastMsg('请先选中一个节点'); return; }
  if (S.selectedIds.size > 1) { showToastMsg('多选时不能编辑标题，请先单选'); return; }
  if (!focusTitleForEdit(node.id)) showToastMsg('未找到节点，请重新选中后再试');
}

function actMove(dir) {
  var node = getSelected();
  if (!node) { showToastMsg('请先选中一个节点'); return; }
  if (S.selectedIds.size > 1) { showToastMsg('多选时不能移动，请先单选'); return; }
  var parent = findParent(S.data, node.id, null);
  if (!parent || !parent.children) { showToastMsg('根节点不能移动'); return; }
  if (parent.children.length < 2) { showToastMsg('没有可交换的同级节点'); return; }
  var i = parent.children.findIndex(function(c) { return c.id === node.id; });
  var j = i + dir;
  if (j < 0 || j >= parent.children.length) { showToastMsg(dir < 0 ? '已是第一个兄弟节点' : '已是最后一个兄弟节点'); return; }
  saveStateNow();
  var tmp = parent.children[i];
  parent.children[i] = parent.children[j];
  parent.children[j] = tmp;
  refreshSeq();
  fullRender();
  panToNode(node.id);
  showToastMsg(dir < 0 ? '已上移' : '已下移');
}

function actToggleCollapse() {
  var node = getSelected();
  if (!node) { showToastMsg('请先选中一个节点'); return; }
  if (!node.children || !node.children.length) { showToastMsg('该节点没有子节点'); return; }
  saveState();
  node.collapsed = !node.collapsed;
  fullRender();
  showToastMsg(node.collapsed ? '已折叠' : '已展开');
}

function actJumpParent() {
  var node = getSelected();
  if (!node) { showToastMsg('请先选中一个节点'); return; }
  var parent = findParent(S.data, node.id, null);
  if (!parent) { showToastMsg('已是根节点'); return; }
  selectNode(parent.id);
  panToNode(parent.id);
}

function actJumpFirstChild() {
  var node = getSelected();
  if (!node) { showToastMsg('请先选中一个节点'); return; }
  if (!node.children || !node.children.length) { showToastMsg('该节点没有子节点'); return; }
  if (node.collapsed) { saveState(); node.collapsed = false; fullRender(); }
  var child = node.children[0];
  selectNode(child.id);
  panToNode(child.id);
}

function actExpandAll() {
  if (!S.data) return;
  saveState();
  expandAllNodes(S.data);
  fullRender();
  showToastMsg('已全部展开');
}

function actCollapseAll() {
  if (!S.data) return;
  saveState();
  collapseAllNodes(S.data);
  fullRender();
  showToastMsg('已全部折叠');
}

// 快捷设置：选中节点（含多选）循环切换 Type / Mainline / Priority / Status（与 applyFieldToNode 同样的字段真源，批量时只记一次撤销）
var FIELD_CYCLES = {
  cycleType: { field: 'type', label: 'Type', values: ['R', 'F', 'P'] },
  cycleMainline: { field: 'mainline', label: 'Mainline', values: ['🟢', '🔴'] },
  cyclePriority: { field: 'priority', label: 'Priority', values: ['5️⃣', '4️⃣', '3️⃣', '2️⃣', '1️⃣'] },
  cycleStatus: { field: 'status', label: 'Status', values: ['N', 'O', 'D', 'U', 'C'] }
};
function nextCycleValue(values, cur) {
  var i = values.indexOf(cur);
  return i < 0 ? values[0] : values[(i + 1) % values.length];
}
function actCycleField(key) {
  var spec = FIELD_CYCLES[key];
  if (!spec || !S.data) return;
  var ids = Array.from(S.selectedIds || []);
  var nodes = ids.map(function(id) { return findNode(S.data, id); }).filter(function(n) { return !!n; });
  if (!nodes.length) { showToastMsg('请先选中一个节点'); return; }
  saveState();
  var last = '';
  nodes.forEach(function(n) {
    n[spec.field] = nextCycleValue(spec.values, n[spec.field]);
    last = n[spec.field];
    generateMetadata(n);
  });
  fullRender();
  showToastMsg('已设置 ' + spec.label + '：' + last + (nodes.length > 1 ? '（' + nodes.length + ' 个节点）' : ''));
}
function runAction(key) {
  if (FIELD_CYCLES[key]) { actCycleField(key); return; }
  switch (key) {
    case 'editTitle': actEditTitle(); break;
    case 'moveUp': actMove(-1); break;
    case 'moveDown': actMove(1); break;
    case 'toggleCollapse': actToggleCollapse(); break;
    case 'jumpParent': actJumpParent(); break;
    case 'jumpFirstChild': actJumpFirstChild(); break;
    case 'expandAll': actExpandAll(); break;
    case 'collapseAll': actCollapseAll(); break;
    case 'focusBody': actFocusBody(); break;
    case 'save': saveFile(); break;
    default: break;
  }
}

function onKeydown(e) {
  if (e.isComposing || e.keyCode === 229) return;
  if (isEditableTarget() || isBlockingUiOpen()) return;
  var map = getKeyMap();
  for (var i = 0; i < ACTIONS.length; i++) {
    var a = ACTIONS[i];
    var combo = map[a.key];
    if (!matchCombo(combo, e)) continue;
    e.preventDefault();
    e.stopPropagation();
    try {
      runAction(a.key);
    } catch (err) {
      clientLog('error', '快捷键执行失败：' + a.key, { msg: String(err && err.message ? err.message : err) });
      showToastMsg('快捷键执行失败：' + (err && err.message ? err.message : err));
    }
    return;
  }
}

// ---------- 设置面板 ----------
function checkDuplicates(map) {
  var seen = {};
  var dup = [];
  ACTIONS.forEach(function(a) {
    var v = map[a.key];
    if (!v || v === 'off') return;
    if (seen[v]) dup.push(seen[v] + ' / ' + a.label); else seen[v] = a.label;
  });
  if (dup.length) showToastMsg('快捷键冲突：' + dup.join('；') + '，请修改');
}

function renderShortcutSettings() {
  var wrap = document.getElementById('shortcutSettingsList');
  if (!wrap) return;
  wrap.innerHTML = '';
  var map = getKeyMap();
  ACTIONS.forEach(function(a) {
    var row = document.createElement('div');
    row.className = 'settings-field';
    var lab = document.createElement('label');
    lab.textContent = a.label;
    row.appendChild(lab);
    var sel = document.createElement('select');
    sel.className = 'auto-save-interval';
    sel.id = 'shortcutSel_' + a.key;
    a.options.forEach(function(o) {
      var op = document.createElement('option');
      op.value = o[0];
      op.textContent = macLabel(o[1]);
      sel.appendChild(op);
    });
    sel.value = map[a.key];
    sel.addEventListener('change', function() {
      var m = readKeyMap();
      m[a.key] = this.value;
      writeKeyMap(m);
      clientLog('info', '快捷键变更：' + a.key, { value: this.value });
      checkDuplicates(getKeyMap());
    });
    row.appendChild(sel);
    wrap.appendChild(row);
  });
  var resetBtn = document.getElementById('shortcutResetBtn');
  if (resetBtn && !resetBtn.dataset.bound) {
    resetBtn.dataset.bound = '1';
    resetBtn.addEventListener('click', function() {
      writeKeyMap({});
      renderShortcutSettings();
      showToastMsg('快捷键已恢复默认');
    });
  }
  checkDuplicates(map);
}

document.addEventListener('keydown', onKeydown);
function initShortcutSettings() { renderShortcutSettings(); applyPlatformKeyLabels(); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initShortcutSettings);
else initShortcutSettings();

export { ACTIONS, IS_MAC, getKeyMap, matchCombo, readKeyMap, renderShortcutSettings };
