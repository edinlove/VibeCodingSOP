// Prompt Library shared state; replaces the original IIFE closure variables.
export const S = {
  config: null,
  library: null,
  typeMap: {}, // typeValue -> typeName
  tagMap: {}, // tagValue -> tagName
  currentMdContent: '',
  editTemplateId: null, // null = import mode, string = edit mode
  isEditMode: false
};
