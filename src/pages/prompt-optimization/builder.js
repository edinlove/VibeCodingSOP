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
    var now = new Date();
    var ts = now.getFullYear() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0') +
      String(now.getHours()).padStart(2, '0') +
      String(now.getMinutes()).padStart(2, '0') +
      String(now.getSeconds()).padStart(2, '0');
    var uuids = getSelectedNodeUuidsInOrder();
    var uuidSuffix = uuids.length > 0 ? '-' + uuids.join('-') : '';
    var fileName = 'prompt-' + ts + uuidSuffix + '.md';
    saveToHistoryLog(fileName, v2Content).then(function(res) {
      var saved = (res && res.file) || fileName;
      showToast('Builder-md 保存成功：' + saved);
      sendUpdateJournal(saved);
    }).catch(function(err) {
      showToast('Builder-md 保存失败：' + err.message);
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
    var now = new Date();
    var ts = now.getFullYear() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0') +
      String(now.getHours()).padStart(2, '0') +
      String(now.getMinutes()).padStart(2, '0') +
      String(now.getSeconds()).padStart(2, '0');
    var uuids = getSelectedNodeUuidsInOrder();
    var uuidSuffix = uuids.length > 0 ? '-' + uuids.join('-') : '';
    var fileName = 'prompt-' + ts + uuidSuffix + '.json';
    saveToHistoryLog(fileName, jsonStr).then(function(res) {
      var saved = (res && res.file) || fileName;
      showToast('Builder-json 保存成功：' + saved);
      sendUpdateJournal(saved);
    }).catch(function(err) {
      showToast('Builder-json 保存失败：' + err.message);
    });
  });
}

export function bindBuilderEvents() {
  document.getElementById('builderMdBtn').addEventListener('click', builderMd);

  document.getElementById('builderJsonBtn').addEventListener('click', builderJson);
}
