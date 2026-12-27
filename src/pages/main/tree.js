// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { VCSOPParser } from '../../core/format.js';
import { showToastMsg } from '../../core/ui/toast.js';
import { generateUUID, now } from '../../core/utils.js';
import { readSetting } from './settings.js';
import { safeLocalStorageSet, tempNodeKey } from './storage.js';
import { S } from './state.js';

function buildParentMap(node, pid) {
    if (!node) return;
    if (pid != null) S.parentMap[node.id] = pid;
    else delete S.parentMap[node.id]; // root has no parent
    if (node.children) node.children.forEach(function(c){ buildParentMap(c, node.id); });
  }

function isAncestorOf(ancestorId, nodeId) {
    var cur = nodeId;
    while (cur != null && S.parentMap[cur] != null) {
      if (S.parentMap[cur] === ancestorId) return true;
      cur = S.parentMap[cur];
    }
    return false;
  }

function createNode(title, seq, inheritPriority, inheritModule, inheritType) {
    var s = (seq !== undefined) ? seq : ++S.seqCounter;
    // 6C 修正：设置中选了固定值（R/F/P、1-5）时优先于继承；选“跟随父节点”（空值）才继承
    var p = readSetting('md_default_priority') || inheritPriority || '2️⃣';
    var m = inheritModule || '';
    var t = readSetting('md_default_type') || inheritType || 'R';
    // A2：id 直接用 uuid，节点增删或重新打开文件后暂存键不会串到别的节点
    var nodeUuid = generateUUID();
    var node = { id: nodeUuid, uuid: nodeUuid, title: title||'新节点', seq: s, status:'N', type:t, priority:p, mainline:'🟢', module:m, created:now(), estDays:'0', request:'', description:'', nodeInfo:'', journal:[], aiTaskJournal:'', collapsed:false, children:[], _manualPos:false, _x:0, _y:0 };
    node = VCSOPParser.normalizeNodeV2(node).node;
    node.nodeInfo = generateMetadata(node, 0);
    return node;
  }

function syncCodeBlockFieldsToNode(node, text) {
    if (node && !(node.parseError && node.parseError.length)) generateMetadata(node);
  }

function scheduleAutoTempSave() {
    if (S.autoTempSaveTimer) clearTimeout(S.autoTempSaveTimer);
    S.autoTempSaveTimer = setTimeout(function() {
      doAutoTempSave();
    }, 300);
  }

function doAutoTempSave() {
    // 2026-12-27 第 5 批 P1：启动默认树未编辑前不自动暂存（否则每次刷新都留下临时节点 → 离开确认）
    if (S.bootDefaultTree && S.bootDefaultSnapshot !== null && S.data && JSON.stringify(S.data) === S.bootDefaultSnapshot) return;
    if (!S.currentFileName && S.data && S.data.title) {
      S.currentFileName = S.data.title + '.md';
    }
    if (!S.currentFileName || !S.data) return;
    (function walk(node) {
      if (!node) return;
      if (node.parseError && node.parseError.length) return;
      var currentText = node.nodeInfo || generateMetadata(node);
      var key = tempNodeKey(S.currentFileName, node.id);
      safeLocalStorageSet(key, JSON.stringify({ schema: 2, node: JSON.parse(currentText), time: Date.now() }));
      (node.children || []).forEach(walk);
    })(S.data);
  }

function tempSaveAllNodes() {
    if (!S.currentFileName && S.data && S.data.title) {
      S.currentFileName = S.data.title + '.md';
    }
    if (!S.currentFileName) {
      showToastMsg('请先打开文件');
      return 0;
    }
    if (!S.data) return 0;
    var count = 0;
    (function walk(node) {
      if (!node) return;
      if (node.parseError && node.parseError.length) return;
      var currentText = node.nodeInfo || generateMetadata(node);
      var key = tempNodeKey(S.currentFileName, node.id);
      var result = safeLocalStorageSet(key, JSON.stringify({ schema: 2, node: JSON.parse(currentText), time: Date.now() }));
      if (result.success) count++;
      (node.children || []).forEach(walk);
    })(S.data);
    return count;
  }

function generateMetadata(node, level) {
    if (!node) return '';
    // Never import a stale meta textarea/JSON view. Structured node fields
    // remain the sole truth source for canvas, panel and TodoList updates.
    node.id = node.uuid = node.uuid || node.id;
    var view = VCSOPParser.serializeNodeV2(node);
    node.meta = view;
    node.nodeInfo = view;
    node.aiTaskJournal = (node.journal || []).join('\n');
    node.body = node.request = node.description = node.body || node.request || '';
    return view;
  }

function refreshMetadata(nodeId) {
    var node = findNode(S.data, nodeId);
    if (!node) return;
    var level = 0;
    if (S.data && node.id !== S.data.id) {
      var foundLevel = getLevel(S.data, node.id, 0);
      if (foundLevel >= 0) level = foundLevel;
    }
    node.nodeInfo = generateMetadata(node, level);
  }

function cascadeInherit(parentNode) {
    if (!parentNode || !parentNode.children) return;
    for (var i = 0; i < parentNode.children.length; i++) {
      var child = parentNode.children[i];
      if (parentNode.priority && parentNode.priority !== '2️⃣') {
        child.priority = parentNode.priority;
      }
      if (parentNode.module) {
        child.module = parentNode.module;
      }
      var childLevel = 0;
      if (S.data && child.id !== S.data.id) {
        var foundLevel = getLevel(S.data, child.id, 0);
        if (foundLevel >= 0) childLevel = foundLevel;
      }
      child.nodeInfo = generateMetadata(child, childLevel);
      cascadeInherit(child);
    }
  }

function findParentNode(tree, nodeId) {
    // Use parentMap cache if available
    var pid = S.parentMap[nodeId];
    if (pid != null) return findNode(S.data, pid);
    // Fallback to tree traversal
    if (!tree || !tree.children) return null;
    for (var i = 0; i < tree.children.length; i++) {
      if (tree.children[i].id === nodeId) return tree;
      var found = findParentNode(tree.children[i], nodeId);
      if (found) return found;
    }
    return null;
  }

function reindexSeq(node, counter) {
    node.seq = counter.val++;
    for (var i = 0; i < node.children.length; i++) reindexSeq(node.children[i], counter);
  }

function refreshSeq() {
    var counter = { val: 1 };
    reindexSeq(S.data, counter);
    S.seqCounter = counter.val - 1;
  }

function findNode(node, id) {
    if (node.id === id) return node;
    for (var i=0; i<node.children.length; i++) { var r=findNode(node.children[i],id); if(r) return r; }
    return null;
  }

function findParent(node, id, parent) {
    if (node.id === id) return parent||null;
    for (var i=0; i<node.children.length; i++) { var r=findParent(node.children[i],id,node); if(r) return r; }
    return null;
  }

function removeChild(node, id) {
    for (var i=0; i<node.children.length; i++) {
      if (node.children[i].id===id) { node.children.splice(i,1); return true; }
      if (removeChild(node.children[i],id)) return true;
    }
    return false;
  }

function getLevel(node, id, lv) {
    if (node.id===id) return lv;
    for (var i=0; i<node.children.length; i++) { var r=getLevel(node.children[i],id,lv+1); if(r>=0) return r; }
    return -1;
  }

function getLevelOrder(node, id) {
    var p = findParent(S.data, id, null);
    if (!p) return 0;
    for (var i=0; i<p.children.length; i++) { if(p.children[i].id===id) return i; }
    return 0;
  }

function isRoot(id) { return S.data && S.data.id === id; }

export { buildParentMap, cascadeInherit, createNode, doAutoTempSave, findNode, findParent, findParentNode, generateMetadata, getLevel, getLevelOrder, isAncestorOf, isRoot, refreshMetadata, refreshSeq, reindexSeq, removeChild, scheduleAutoTempSave, syncCodeBlockFieldsToNode, tempSaveAllNodes };
