// 模板内容缓存、模板配置整合导出与统一生成
import { S } from './state.js';
import { showToast } from './utils.js';
import { fetchTemplateText } from './api.js';

export function generateTemplateIntegrationContent() {
  if (!S.selectedTemplates || S.selectedTemplates.length === 0) return '';
  var lines = ['# Common Implementation Specifications'];
  S.selectedTemplates.forEach(function(t) {
    lines.push('');
    lines.push('## ' + (t.promptTemplateTitle || t.promptTemplateID));
    var cached = S.templateContentCache[t.promptTemplateID];
    if (cached !== undefined) {
      lines.push(cached);
    } else if (t.promptTemplateContent && t.promptTemplateContent.file) {
      lines.push('（模板内容加载中...）');
    } else {
      lines.push('（无模板内容）');
    }
  });
  return lines.join('\n');
}

export function loadTemplateContents() {
  // 异步加载所有选中模板的文件内容到缓存；返回失败模板名称数组（为空表示全部成功）
  var failed = [];
  var promises = S.selectedTemplates.map(function(t) {
    if (!t.promptTemplateContent || !t.promptTemplateContent.file) {
      S.templateContentCache[t.promptTemplateID] = '';
      return Promise.resolve();
    }
    if (S.templateContentCache[t.promptTemplateID] !== undefined) {
      return Promise.resolve();
    }
    var filePath = t.promptTemplateContent.file;
    // 库中 file 为 ./prompt/template/<名>.md，接口按 S.WORK_DIR/prompt/template/<名>.md 读取，只发送文件名
    var apiPath = String(filePath).replace(/\\/g, '/').replace(/^\.\//, '').replace(/^prompt\/template\//i, '');
    return fetchTemplateText(apiPath)
      .catch(function(err) {
        // 失败时不缓存错误内容，避免把 {"error":...} 写进 Builder 输出
        console.error('Load template content failed:', t.promptTemplateID, err);
        delete S.templateContentCache[t.promptTemplateID];
        failed.push(t.promptTemplateTitle || t.promptTemplateID);
      });
  });
  return Promise.all(promises).then(function() { return failed; });
}

export function exportTemplateIntegration() {
  if (!S.selectedTemplates || S.selectedTemplates.length === 0) {
    showToast('没有可导出的模板');
    return;
  }
  loadTemplateContents().then(function(failed) {
    if (failed.length) {
      showToast('模板内容加载失败：' + failed.join('、'));
      return;
    }
    var content = generateTemplateIntegrationContent();
    var now = new Date();
    var ts = now.getFullYear() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0') +
      String(now.getHours()).padStart(2, '0') +
      String(now.getMinutes()).padStart(2, '0') +
      String(now.getSeconds()).padStart(2, '0');
    var filename = 'prompt-' + ts + '.md';
    var blob = new Blob([content], { type: 'text/markdown' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast('模板配置整合内容已导出');
  });
}

export function updateStatTemplates(count) {
  document.getElementById('statTemplates').textContent = count;
}

export function bindTemplateEvents() {
  document.getElementById('exportTemplateBtn').addEventListener('click', exportTemplateIntegration);
}
