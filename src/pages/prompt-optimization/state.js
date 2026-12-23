// Prompt Optimization 页面共享状态（原内联 IIFE 闭包中的 var）
export const S = {
  currentTree: null,
  selectedNodeIds: [],
  selectedNodes: [],
  cardStates: {},
  integrationContent: '',
  templateConfig: null,
  templateLibrary: [],
  selectedTemplates: [],
  templateContentCache: {},
  fileTreeData: [],
  aiAutoSelectFiles: [],
  allTemplates: [],
  favCollapsed: true,
  // C 方案（2026-12-23 15:50）：Deck 规则栈的“常用规则”区独立折叠状态
  deckFavCollapsed: true,
  WORK_DIR: '',
  previousSelectedIds: [],
  // P2b：Module 追加页选择层（defaultMode + 默认片段 id + 顺序 + 逐 Module overrides）；只存 iframe 会话。
  deckSelection: { instructionTemplateId: '', libraryRuleTemplateIds: [], moduleSettings: { defaultMode: 'appendix', appendixFragmentId: '', chapterFragmentId: '', order: [], overrides: {} } },
  deckTemplateCache: {},
  currentFileName: null // Q7：Builder 文件名前缀（当前打开的 todo 文件基名）
};
