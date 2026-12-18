export const LOCAL_JS = 'assets/vendor/tabulator.min.js';
export const CDN_JS = 'https://unpkg.com/tabulator-tables@5.5.2/dist/js/tabulator.min.js';
export const LOCAL_CSS = 'assets/vendor/tabulator.min.css';
export const CDN_CSS = 'https://unpkg.com/tabulator-tables@5.5.2/dist/css/tabulator.min.css';

export function addCss(href, onerror) {
  var l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = href;
  if (onerror) l.onerror = onerror;
  document.head.appendChild(l);
}

// 与原脚本一致：在 HTML 底部执行时立即开始本地 CSS 加载。
addCss(LOCAL_CSS, function() { addCss(CDN_CSS); });

export function addScript(src, onload, onerror) {
  var s = document.createElement('script');
  s.src = src;
  s.onload = onload;
  s.onerror = onerror;
  document.head.appendChild(s);
}

export function startTableApp() {
  var started = false;
  function go() {
    if (started) return;
    started = true;
    if (window.__vcsopTableApp) window.__vcsopTableApp();
  }
  function fail() {
    console.error('Tabulator 加载失败：请把 tabulator.min.js 放到 assets/vendor/，或检查网络');
    var es = document.getElementById('emptyState');
    if (es) es.innerHTML = '<p>Tabulator 加载失败：请把 tabulator.min.js 放到 assets/vendor/，或检查网络</p>';
  }
  addScript(LOCAL_JS, go, function() { addScript(CDN_JS, go, fail); });
}

// 无别名导入接口：供页面入口区分 loader 与 app 的同名启动函数。
export const loadTabulator = startTableApp;
