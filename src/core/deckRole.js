export const DECK_ROLES = [
  { value: 'general', label: '一般模板' },
  { value: 'llmInstruction', label: 'LLM 指令模板' },
  { value: 'rule', label: '规则模板' },
  { value: 'fragment', label: '片段模板' }
];
// P2b：片段类型（只对 fragment 有意义）；与 js/deck-framework.js 的 FRAGMENT_KINDS 一致。
export const FRAGMENT_KINDS = [
  { value: 'moduleAppendix', label: '模块附录' },
  { value: 'moduleChapter', label: '模块专题章' }
];
export function normalizeFragmentKind(value) {
  const v = String(value == null ? '' : value).trim();
  return FRAGMENT_KINDS.some(k => k.value === v) ? v : 'moduleAppendix';
}
export function fragmentKindLabel(value) {
  const v = normalizeFragmentKind(value);
  return FRAGMENT_KINDS.find(k => k.value === v).label;
}
export function normalizeDeckRole(templateOrValue) {
  const value = typeof templateOrValue === 'string' ? templateOrValue : (templateOrValue && templateOrValue.promptTemplateDeckRole);
  return DECK_ROLES.some(r => r.value === value) ? value : 'general';
}
export function deckRoleLabel(value) { return DECK_ROLES.find(r => r.value === normalizeDeckRole(value)).label; }

// H3-A：Deck 用途 → library/ 下正文目录。JSON 角色值与界面标签不变；改名只改这里。
export const LIBRARY_ROLE_DIRS = { llmInstruction: 'llm-instructions', rule: 'rules', general: 'general', fragment: 'snippets' };
export function libraryDirForRole(role) { return LIBRARY_ROLE_DIRS[role] || LIBRARY_ROLE_DIRS[normalizeDeckRole(role)]; }
export function templateFilePath(role, fileName) { return './library/' + libraryDirForRole(role) + '/' + fileName; }
