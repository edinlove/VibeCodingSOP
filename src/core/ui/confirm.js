// 确认对话框。注意：原 index.html 的 closeModalWithConfirm() 调用了未定义的 showConfirm（潜在 ReferenceError），
// D2 拆分时改为原生 confirm，仅在用户确认后执行回调（修正记录见 D 阶段文档）。
export function showConfirm(msg, onOk) {
  if (window.confirm(String(msg || ''))) {
    if (typeof onOk === 'function') onOk();
  }
}
