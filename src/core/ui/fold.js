// 2026-12-26 三期：模块标题行折叠/展开。样式与图标复用 Prompt 页：.opt-icon-btn.opt-section-toggle + icon-template-expand-up/down.png；
// 展开时图标为“向上”（点击折叠），折叠时为“向下”（点击展开）；点标题栏空白处也可切换（按钮/输入框等控件除外）。状态只在本次页面内存中。
const UP = 'assets/icon-template-expand-up.png';
const DOWN = 'assets/icon-template-expand-down.png';
export function createFold(opts) {
  const { section, header, toggle, body, name, expanded: init, onChange } = opts;
  let expanded = init !== false;
  function apply(next, silent) {
    expanded = !!next;
    section.classList.toggle('is-collapsed', !expanded);
    section.classList.toggle('is-expanded', expanded);
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', (expanded ? '折叠' : '展开') + name);
    toggle.title = (expanded ? '折叠' : '展开') + name + '（标题栏可点击切换）';
    const img = toggle.querySelector('img');
    if (img) img.src = expanded ? UP : DOWN;
    body.hidden = !expanded;
    if (!silent && typeof onChange === 'function') onChange(expanded);
  }
  header.addEventListener('click', e => {
    const c = e.target && e.target.closest ? e.target.closest('button,input,select,textarea,a,label') : null;
    if (c) return;
    apply(!expanded);
  });
  toggle.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); apply(!expanded); });
  apply(expanded, true);
  return { apply, get open() { return expanded; } };
}
