// 自动拆分自 index.html（D1/D2），保持原逻辑；共享状态见 state.js
import { deepClone } from '../../core/utils.js';
import { fullRender } from './layout.js';
import { S } from './state.js';

function saveState() {
    if (S.saveStateTimer) {
      clearTimeout(S.saveStateTimer);
    }
    S.saveStateTimer = setTimeout(function() {
      S.saveStateTimer = null;
      S.undoStack.push({ data: deepClone(S.data), selectedId: S.selectedId, selectedIds: Array.from(S.selectedIds) });
      if (S.undoStack.length > 50) S.undoStack.shift();
      S.redoStack = [];
    }, 300);
  }

function saveStateNow() {
    if (S.saveStateTimer) {
      clearTimeout(S.saveStateTimer);
      S.saveStateTimer = null;
      // 先 flush 之前排队的状态，避免中间状态丢失
      S.undoStack.push({ data: deepClone(S.data), selectedId: S.selectedId, selectedIds: Array.from(S.selectedIds) });
      if (S.undoStack.length > 50) S.undoStack.shift();
    }
    S.undoStack.push({ data: deepClone(S.data), selectedId: S.selectedId, selectedIds: Array.from(S.selectedIds) });
    if (S.undoStack.length > 50) S.undoStack.shift();
    S.redoStack = [];
  }

function undo() {
    if (!S.undoStack.length) return;
    S.redoStack.push({ data: deepClone(S.data), selectedId: S.selectedId, selectedIds: Array.from(S.selectedIds) });
    var s = S.undoStack.pop();
    S.data = s.data; S.selectedId = s.selectedId;
    S.selectedIds = new Set(s.selectedIds || (s.selectedId ? [s.selectedId] : []));
    fullRender();
  }

function redo() {
    if (!S.redoStack.length) return;
    S.undoStack.push({ data: deepClone(S.data), selectedId: S.selectedId, selectedIds: Array.from(S.selectedIds) });
    var s = S.redoStack.pop();
    S.data = s.data; S.selectedId = s.selectedId;
    S.selectedIds = new Set(s.selectedIds || (s.selectedId ? [s.selectedId] : []));
    fullRender();
  }

export { redo, saveState, saveStateNow, undo };
