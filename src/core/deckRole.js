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
