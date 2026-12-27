// 本页保持原 fetch 行为（无重试），仅集中网络访问入口
import { S } from './state.js';

export function getPromptConfig() {
  return fetch('/api/prompt/config?_=' + Date.now()).then(function(r) { return r.json(); });
}

export function getPromptLibrary() {
  return fetch('/api/prompt/library?_=' + Date.now()).then(function(r) { return r.json(); });
}

export function saveToHistoryLog(fileName, content) {
  return fetch('/api/prompt/historylog', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName: fileName, content: content })
  }).then(function(r) {
    return r.json().catch(function() { return {}; }).then(function(j) {
      if (!r.ok) {
        var e = new Error(j.error === 'FILE_EXISTS' ? 'FILE_EXISTS' : (j.error || ('HTTP ' + r.status)));
        e.code = j.error || '';
        e.file = j.file || '';
        throw e;
      }
      return j;
    });
  });
}

export function fetchTemplateText(apiPath) {
  return fetch('/api/prompt/template/' + encodeURIComponent(apiPath))
    .then(function(r) {
      return r.text().then(function(text) {
        if (!r.ok) throw new Error(text || ('HTTP ' + r.status));
        return text;
      });
    });
}

export function saveDeckPair(payload) {
  return fetch('/api/prompt/historylog/pair', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  }).then(function(r) {
    return r.json().catch(function() { return {}; }).then(function(j) {
      if (!r.ok) {
        var e = new Error(j.message || j.error || ('HTTP ' + r.status));
        e.code = j.error || ''; e.file = j.file || ''; e.rollbackOk = j.rollbackOk;
        throw e;
      }
      return j;
    });
  });
}

export function loadWorkDirConfig() {
  fetch('/api/config')
    .then(function(r) { return r.json(); })
    .then(function(cfg) {
      if (cfg && cfg.workDir) {
        S.WORK_DIR = cfg.workDir;
      }
      // 2026-12-27 批次 3（③ M2）：Deck 全量内容提示词末尾“生成信息”写 VCSOP 版本
      if (cfg && cfg.version) S.version = String(cfg.version);
    })
    .catch(function() {});
}
