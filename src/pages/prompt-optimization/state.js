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
  WORK_DIR: '',
  previousSelectedIds: [],
  deckSelection: { instructionTemplateId: '', libraryRuleTemplateIds: [], moduleMode: 'appendix' },
  deckTemplateCache: {},
  currentFileName: null // Q7：Builder 文件名前缀（当前打开的 todo 文件基名）
};
