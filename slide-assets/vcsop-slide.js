/* 2026-12-25 VCSOP 阶段 C（Slide）：交付物显示配置（页脚作者/机构/日期、页码、演讲备注），在 runtime.js 之后执行。
 * 只读 window.__VCSOP_SLIDE.options；双击打开（无该全局变量）时保持模板原样。 */
(function () {
  'use strict';
  var cfg = window.__VCSOP_SLIDE;
  var o = cfg && cfg.options ? cfg.options : null;
  if (!o) return;
  var body = document.body;
  if (o.showPageNo === false) body.classList.add('vcsop-no-pageno');
  if (o.showFooter === false) body.classList.add('vcsop-no-footer');
  if (o.showNotes === false) body.classList.add('vcsop-no-notes');
  var who = [o.author, o.org, o.date].filter(Boolean).join(' · ');
  if (who) {
    var apply = function () {
      var nodes = document.querySelectorAll('.deck-footer span:first-child');
      for (var i = 0; i < nodes.length; i++) nodes[i].textContent = who;
    };
    apply();
    setTimeout(apply, 0);
    setTimeout(apply, 300);
  }
  if (o.title) document.title = o.title;
  /* SlideLibrary“编辑”：/slides/<id>/index.html?edit=1 → 自动打开 runtime 的“字段修改”面板（只改文字，保存到 edits.json） */
  if (/[?&]edit=1(&|$)/.test(location.search)) {
    var tryOpen = function (n) {
      var b = document.querySelector('.edit-panel-toggle-btn');
      if (b) { if (!document.body.classList.contains('has-edit-panel')) b.click(); return; }
      if (n > 0) setTimeout(function () { tryOpen(n - 1); }, 400);
    };
    setTimeout(function () { tryOpen(12); }, 300);
  }
})();
