// Builder-md / Builder-json 生成、History Log 保存与父页面 journal 更新
import { S } from './state.js';
import { showToast } from './utils.js';
import { getRelevantNodesInOrder, nodeDataV2 } from './metadata.js';
import { generateTemplateIntegrationContent, loadTemplateContents } from './template.js';
import { saveToHistoryLog } from './api.js';

export function getSelectedNodeUuidsInOrder() {
  if (!S.currentTree || !S.selectedNodeIds || S.selectedNodeIds.length === 0) return [];
  var result = [];
  var idSet = new Set(S.selectedNodeIds);
  function dfs(node) {
    if (!node) return;
    if (idSet.has(node.id) && node.uuid) {
      result.push(node.uuid.slice(-8));
    }
    if (node.children) {
      node.children.forEach(dfs);
    }
  }
  dfs(S.currentTree);
  return result;
}

// 2026-12-18 Q7：<文件基名>-<节点标题>-<YYYYMMDDHHMMSS>-Builder.md/.json；
// 多选/未选节点：<文件基名>-<YYYYMMDDHHMMSS>-MultiBuilder.md/.json（不带节点标题）。
function findNodeById(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  var kids = node.children || [];
  for (var i = 0; i < kids.length; i++) {
    var r = findNodeById(kids[i], id);
    if (r) return r;
  }
  return null;
}

function sanitizeTitlePart(s) {
  var t = String(s || '').replace(/[\x00-\x1f\x7f\/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
  if (t.length > 60) t = t.slice(0, 60);
  return t;
}

function buildFileName(ext) {
  var base = sanitizeTitlePart(String(S.currentFileName || '').replace(/\.md$/i, '')) || '未命名';
  var now = new Date();
  var pad = function(n) { return String(n).padStart(2, '0'); };
  var ts = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
  var multi = !S.selectedNodeIds || S.selectedNodeIds.length !== 1;
  if (multi) return base + '-' + ts + '-MultiBuilder.' + ext;
  var node = S.currentTree ? findNodeById(S.currentTree, S.selectedNodeIds[0]) : null;
  var title = sanitizeTitlePart(node && node.title) || '未命名节点';
  return base + '-' + title + '-' + ts + '-Builder.' + ext;
}

// 同秒同名冲突的提示（服务端不覆盖、不 +1，返回 409）
function showBuilderSaveError(label, fileName, err) {
  if (err && err.code === 'FILE_EXISTS') {
    var single = S.selectedNodeIds && S.selectedNodeIds.length === 1;
    showToast(label + ' 文件冲突：prompt/.historylog/' + (err.file || fileName) +
      ' 已存在（同一秒内已生成同名文件），本次未保存，原文件未被覆盖。请等待 1 秒后重试' + (single ? '，或修改节点标题。' : '。'), 6000);
    return;
  }
  showToast(label + ' 保存失败：' + (err && err.message));
}

export function buildMdContent() {
  var parts = [];
  // 1. 模板配置整合内容
  var templateContent = generateTemplateIntegrationContent();
  if (templateContent) {
    parts.push(templateContent);
  }
  // 2. 元数据整合内容
  if (S.integrationContent) {
    parts.push('');
    parts.push(S.integrationContent);
  }
  // 3. 工作目录整合内容
  var wsContent = document.getElementById('workspaceIntegration').value;
  if (wsContent) {
    parts.push('# Workspace & File Access Rules');
    parts.push('');
    parts.push('## Read & Write Files Included');
    parts.push('');
    parts.push(wsContent);
  }
  return parts.join('\n');
}

// Builder artifact, not a todo/*.md mindmap document: schema 2 refers to
// the shared node metadata schema. nodes retain body/meta/journal separately.
export function buildBuilderV2Content() {
  return JSON.stringify({
    schema: 2,
    kind: 'vcsop-builder',
    version: 1,
    nodes: getRelevantNodesInOrder().map(nodeDataV2),
    templates: S.selectedTemplates.map(function(t) {
      return {
        id: t.promptTemplateID, title: t.promptTemplateTitle,
        version: t.promptTemplateVersion,
        content: S.templateContentCache[t.promptTemplateID] || ''
      };
    }),
    workspace: document.getElementById('workspaceIntegration').value
  }, null, 2);
}

export function sendUpdateJournal(fileName) {
  var relativePath = 'prompt/.historylog/' + fileName.split('/').pop();
  parent.postMessage({
    type: 'UPDATE_JOURNAL',
    fileName: fileName,
    filePath: relativePath,
    selectedNodeIds: S.selectedNodeIds
  }, '*');
}

export function builderMd() {
  loadTemplateContents().then(function(failed) {
    if (failed.length) {
      showToast('模板内容加载失败：' + failed.join('、') + '，未生成文件');
      return;
    }
    var content = buildMdContent();
    if (!content || !content.trim()) {
      showToast('没有可构建的内容');
      return;
    }
    var v2Content = '# Builder\n\n```vcsop\n' + buildBuilderV2Content() + '\n```\n\n' + content;
    var fileName = buildFileName('md');
    saveToHistoryLog(fileName, v2Content).then(function(res) {
      var saved = (res && res.file) || fileName;
      showToast('Builder-md 保存成功：' + saved);
      sendUpdateJournal(saved);
    }).catch(function(err) {
      showBuilderSaveError('Builder-md', fileName, err);
    });
  });
}

export function builderJson() {
  loadTemplateContents().then(function(failed) {
    if (failed.length) {
      showToast('模板内容加载失败：' + failed.join('、') + '，未生成文件');
      return;
    }
    var mdContent = buildMdContent();
    if (!mdContent || !mdContent.trim()) {
      showToast('没有可构建的内容');
      return;
    }
    var jsonStr = buildBuilderV2Content();
    var fileName = buildFileName('json');
    saveToHistoryLog(fileName, jsonStr).then(function(res) {
      var saved = (res && res.file) || fileName;
      showToast('Builder-json 保存成功：' + saved);
      sendUpdateJournal(saved);
    }).catch(function(err) {
      showBuilderSaveError('Builder-json', fileName, err);
    });
  });
}

export function bindBuilderEvents() {
  document.getElementById('builderMdBtn').addEventListener('click', builderMd);

  document.getElementById('builderJsonBtn').addEventListener('click', builderJson);
}
