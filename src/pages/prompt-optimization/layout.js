// 布局B（L 阶段，2026-12-23 14:27 手风琴）：元数据整合 → 工作目录 → Library 上下排列，各区间距一致、紧凑，不设断点。
// 打开 iframe 默认只展开“元数据整合”，其余折叠；任一区域展开时自动折叠其他区域，展开区占满剩余高度。
// 状态只在本次页面内存中，不持久化、不修改业务数据。
export const OPT_LAYOUT_SECTIONS = [
  { id: 'metadataSection', headerId: 'metadataHeader', bodyId: 'metadataBody', name: '元数据整合', defaultExpanded: true },
  { id: 'workspaceSection', headerId: 'workspaceHeader', bodyId: 'workspaceBody', name: '工作目录配置', defaultExpanded: false },
  // D2-A：模板配置与 Deck 规则来源合并为一个区域，内部两个子页签（各自独立状态）。
  { id: 'librarySection', headerId: 'libraryHeader', bodyId: 'libraryBody', name: 'Library 模板与 Deck 规则', defaultExpanded: false }
];
const sectionAppliers = new Map();
const expandListeners = [];
// 区域展开后通知（用于工作目录树默认展开到第二层级等；只在用户/代码切换到展开时触发）。
export function onSectionExpanded(fn) {
  if (typeof fn === 'function') expandListeners.push(fn);
}
export function expandSection(id) {
  const apply = sectionAppliers.get(id);
  if (!apply) return 0;
  apply(true);
  return 1;
}
// 子页签只切换显示，不修改 selectedTemplates / deckSelection；打开 iframe 默认 Prompt 包页签。
export function initLibraryTabs(doc = globalThis.document) {
  if (!doc || typeof doc.getElementById !== 'function') return 0;
  const promptBtn = doc.getElementById('optTabPromptBtn');
  const deckBtn = doc.getElementById('optTabDeckBtn');
  const promptPanel = doc.getElementById('templateBody');
  const deckPanel = doc.getElementById('deckBody');
  if (!promptBtn || !deckBtn || !promptPanel || !deckPanel) return 0;
  function show(which) {
    const isDeck = which === 'deck';
    for (const [btn, panel, active] of [[promptBtn, promptPanel, !isDeck], [deckBtn, deckPanel, isDeck]]) {
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
      panel.hidden = !active;
    }
  }
  promptBtn.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); show('prompt'); });
  deckBtn.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); show('deck'); });
  for (const btn of [promptBtn, deckBtn]) {
    btn.addEventListener('keydown', function(e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const next = e.key === 'ArrowRight' ? deckBtn : promptBtn;
      show(next === deckBtn ? 'deck' : 'prompt');
      next.focus && next.focus();
    });
  }
  show('prompt');
  return 1;
}

export function initOptimizationLayout(doc = globalThis.document) {
  if (!doc || typeof doc.getElementById !== 'function') return 0;
  let count = 0;
  for (const item of OPT_LAYOUT_SECTIONS) {
    const section = doc.getElementById(item.id);
    const header = doc.getElementById(item.headerId);
    const body = doc.getElementById(item.bodyId);
    const toggle = doc.getElementById(item.id + 'Toggle');
    if (!section || !header || !body || !toggle) continue;
    const defaultExpanded = item.defaultExpanded !== false;
    let expanded = defaultExpanded;
    function apply(next, silent) {
      expanded = !!next;
      section.classList.toggle('is-collapsed', !expanded);
      section.classList.toggle('is-expanded', expanded);
      const parent = section.parentNode;
      if (parent && parent.classList && parent.classList.contains('opt-bottom-row')) parent.classList.toggle('has-expanded', expanded);
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.setAttribute('aria-label', (expanded ? '折叠' : '展开') + item.name);
      toggle.title = (expanded ? '折叠' : '展开') + item.name + '（标题栏可点击切换）';
      const img = toggle.querySelector && toggle.querySelector('img');
      if (img) img.src = expanded ? './assets/icon-template-expand-up.png' : './assets/icon-template-expand-down.png';
      body.hidden = !expanded;
      if (expanded && !silent) {
        // 手风琴：展开一个区域时，其他区域自动折叠。
        sectionAppliers.forEach((other, id) => { if (id !== item.id) other(false, true); });
        for (const fn of expandListeners) { try { fn(item.id, section); } catch (_) {} }
      }
    }
    function headerClick(event) {
      const target = event.target;
      const control = target && target.closest ? target.closest('button:not(.opt-section-toggle),input,select,textarea,a,label') : null;
      if (control) return;
      apply(!expanded);
    }
    header.addEventListener('click', headerClick);
    toggle.addEventListener('click', function(event) {
      event.preventDefault();
      event.stopPropagation();
      apply(!expanded);
    });
    header.addEventListener('keydown', function(event) {
      if (event.target !== header || (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar')) return;
      event.preventDefault();
      apply(!expanded);
    });
    apply(defaultExpanded);
    section.classList.add('layout-ready');
    sectionAppliers.set(item.id, apply);
    count++;
  }
  return count;
}
