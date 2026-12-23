export const DECK_ROLES = [
  { value: 'general', label: '一般模板' },
  { value: 'llmInstruction', label: 'LLM 指令模板' },
  { value: 'rule', label: '规则模板' }
];
export function normalizeDeckRole(templateOrValue) {
  const value = typeof templateOrValue === 'string' ? templateOrValue : (templateOrValue && templateOrValue.promptTemplateDeckRole);
  return ['general', 'llmInstruction', 'rule'].includes(value) ? value : 'general';
}
export function deckRoleLabel(value) { return DECK_ROLES.find(r => r.value === normalizeDeckRole(value)).label; }

// H3-A：Deck 用途 → library/ 下正文目录。JSON 角色值与界面标签不变；改名只改这里。
export const LIBRARY_ROLE_DIRS = { llmInstruction: 'llm-instructions', rule: 'rules', general: 'general', fragment: 'snippets' };
export function libraryDirForRole(role) { return LIBRARY_ROLE_DIRS[role] || LIBRARY_ROLE_DIRS[normalizeDeckRole(role)]; }
export function templateFilePath(role, fileName) { return './library/' + libraryDirForRole(role) + '/' + fileName; }
