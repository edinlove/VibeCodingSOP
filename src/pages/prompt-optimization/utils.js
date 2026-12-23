// 保留本页原有的 DOM 转义与提示条，以及模板类型/标签/常用判定
import { S } from './state.js';
import { normalizeDeckRole, deckRoleLabel } from '../../core/deckRole.js';

// D1/D5：每行显示 Deck 用途徽标（与 Library 卡片同一语义）。
export function deckRoleBadge(template) {
  const role = normalizeDeckRole(template);
  const span = document.createElement('span');
  span.className = 'deck-role-badge role-' + role;
  span.textContent = deckRoleLabel(role);
  span.title = role === 'general' ? '一般模板：只用于 Prompt 包，不进入 Deck' : (role === 'llmInstruction' ? 'LLM 指令模板：Deck 主指令（单选 1 个）' : '规则模板：Deck 补充规则（有序勾选）');
  return span;
}

export function showToast(msg, duration = 2000) {
  var el = document.getElementById('metadataToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'metadataToast';
    el.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);background:#333;color:#fff;padding:6px 16px;border-radius:4px;font-size:12px;z-index:9999;opacity:0;transition:opacity 0.3s;pointer-events:none;white-space:nowrap;';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.opacity = '1';
  clearTimeout(el.__vcsopToastTimer);
  const ms = Number.isFinite(Number(duration)) && Number(duration) >= 1000 ? Number(duration) : 2000;
  el.__vcsopToastTimer = setTimeout(function() { el.style.opacity = '0'; }, ms);
}

export function escapeHtml(text) {
  var div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// “常用模板”的统一定义：标签含“常用”或已收藏；与 Library 页保持一致。
export const COMMON_TEMPLATE_TAG = '常用';
export function hasCommonTag(template) {
  return !!(template && Array.isArray(template.promptTemplateTags) &&
    template.promptTemplateTags.indexOf(COMMON_TEMPLATE_TAG) !== -1);
}
export function isCommonTemplate(template) {
  return !!(template && (template.promptTemplateFavorite === true || hasCommonTag(template)));
}

export function getTypeName(typeId) {
  if (!S.templateConfig || !S.templateConfig.promptTemplateType) return typeId || '';
  var found = S.templateConfig.promptTemplateType.find(function(t) {
    return t.id === typeId;
  });
  return found ? found.promptTemplateTypeName : (typeId || '');
}

export function getTagName(tagId) {
  if (!S.templateConfig || !S.templateConfig.promptTemplateTags) return tagId || '';
  var found = S.templateConfig.promptTemplateTags.find(function(t) {
    return t.id === tagId;
  });
  return found ? found.promptTemplateTagName : (tagId || '');
}
