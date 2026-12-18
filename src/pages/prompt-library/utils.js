// Local semantics differ from core: timestamps include seconds, escaping also
// handles quotes, and this page uses #toastMsg without shared-toast logging.
const toastEl = document.getElementById('toastMsg');
const COMMON_TEMPLATE_TAG = '常用';

export function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  setTimeout(function() { toastEl.classList.remove('show'); }, 2000);
}

// Keep the original null/value handling and quote escaping.
export function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function now() {
  var d = new Date();
  var pad = function(n) { return n < 10 ? '0' + n : n; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}

// Common templates: the "常用" tag or an explicit favorite; never change storage fields.
function hasCommonTag(template) {
  return !!(template && Array.isArray(template.promptTemplateTags) &&
    template.promptTemplateTags.indexOf(COMMON_TEMPLATE_TAG) !== -1);
}

export function isCommonTemplate(template) {
  return !!(template && (template.promptTemplateFavorite === true || hasCommonTag(template)));
}

export function notifyLibraryUpdated() {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'TEMPLATE_LIBRARY_UPDATED' }, '*');
    }
  } catch (e) {}
}
