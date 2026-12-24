// Raw fetch semantics are intentional: unlike core/client.js, this page does not
// retry, rewrite network/HTTP errors, or set the server-down flag.
import { S } from './state.js';
import { escapeHtml } from './utils.js';

function requestJson(url, options) {
  return fetch(url, options).then(function(r) { return r.json(); });
}

// Callbacks run inside the original then/catch chain, preserving load/render order.
export function loadLibrary(initializeModalOptions, renderLibrary) {
  Promise.all([
    requestJson('/api/prompt/config?_=' + Date.now()),
    requestJson('/api/prompt/library?_=' + Date.now()),
    requestJson('/api/library/sources?_=' + Date.now()).catch(function() { return {}; })
  ]).then(function(results) {
    S.config = results[0];
    S.library = results[1];
    S.sources = (results[2] && results[2].sources) || {};
    S.updates = (results[2] && results[2].updates) || {};

    // Build type/tag maps
    S.typeMap = {};
    if (S.config && S.config.promptTemplateType && Array.isArray(S.config.promptTemplateType)) {
      S.config.promptTemplateType.forEach(function(t) {
        S.typeMap[t.id] = t.promptTemplateTypeName || t.id;
      });
    }
    S.tagMap = {};
    if (S.config && S.config.promptTemplateTags && Array.isArray(S.config.promptTemplateTags)) {
      S.config.promptTemplateTags.forEach(function(t) {
        S.tagMap[t.id] = t.promptTemplateTagName || t.id;
      });
    }

    initializeModalOptions();
    renderLibrary();
  }).catch(function(err) {
    console.error('Failed to load library:', err);
    document.getElementById('libraryContent').innerHTML = '<div class="empty-state">加载失败: ' + escapeHtml(err.message) + '</div>';
  });
}

// 2026-12-24：保存/恢复模板后重新推断来源与内置新版状态（只读，服务端按种子库比对）
export function loadSources() {
  return fetch('/api/library/sources?_=' + Date.now()).then(function(r) { return r.json(); })
    .then(function(j) { S.sources = (j && j.sources) || {}; S.updates = (j && j.updates) || {}; })
    .catch(function() { S.sources = S.sources || {}; S.updates = S.updates || {}; });
}

export function saveLibrary(library) {
  return requestJson('/api/prompt/library', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(library)
  });
}

export function saveTemplate(fileName, content, deckRole) {
  return requestJson('/api/prompt/template', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName: fileName, content: content, deckRole: deckRole || 'general' })
  });
}

export function renameTemplate(oldFile, newFile, deckRole) {
  return fetch('/api/prompt/template/rename', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ oldFile: oldFile, newFile: newFile, deckRole: deckRole || 'general' })
  }).then(function(r) {
    return r.json().then(function(j) { if (!r.ok && !j.error) throw new Error('HTTP ' + r.status); return j; });
  }).then(function(res) {
    if (res.error) throw new Error(res.error);
    return res;
  });
}

// P2b：只读读取模板原文（用于片段模板“查看原文”）；不加缓存，服务端 ETag/304 已够用。
export function fetchTemplateText(file) {
  var ref = String(file || '').replace(/\\/g, '/').replace(/^\.\//, '');
  return fetch('/api/prompt/template/' + encodeURIComponent(ref)).then(function(r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.text();
  });
}
