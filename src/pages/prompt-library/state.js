// Prompt Library shared state; replaces the original IIFE closure variables.
export const S = {
  config: null,
  library: null,
  typeMap: {}, // typeValue -> typeName
  tagMap: {}, // tagValue -> tagName
  currentMdContent: '',
  editTemplateId: null, // null = import mode, string = edit mode
  isEditMode: false,
  // 2026-12-18 Q4.1：筛选条件（AND）
  filters: { q: '', type: '', tag: '', scope: '', model: '', deckRole: '', source: '' },
  // 2026-12-24 D4-A：模板来源（/api/library/sources 推断：模板 ID → builtin / builtin-modified / custom）
  sources: {},
  // 2026-12-24 P2b 10.7：内置新版提示（模板 ID → { state: same/outdated/modified, shippedVersion, recordedVersion }）
  updates: {}
};
