// Toast 提示（D1：由 index.html 抽出；失败类提示同步写 client.log，只记摘要）
let toastTimer = null;
let logFn = function () {};
let fileNameFn = function () { return ''; };

export function configureToast(opts) {
  if (opts && typeof opts.log === 'function') logFn = opts.log;
  if (opts && typeof opts.file === 'function') fileNameFn = opts.file;
}

export function showToastMsg(msg, duration) {
  duration = duration || 2000;
  try {
    if (/^(保存失败|加载失败|备份|恢复失败|重命名失败|上传失败|删除失败)/.test(String(msg))) logFn('error', msg, { file: fileNameFn() || '' });
    else if (/失败/.test(String(msg))) logFn('warn', msg);
  } catch (e) { /* ignore */ }
  const toast = document.getElementById('globalToast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    toast.classList.remove('show');
  }, duration);
}
