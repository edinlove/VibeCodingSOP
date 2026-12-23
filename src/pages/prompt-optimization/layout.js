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
// 2026-12-23 17:30 用户反馈：17:05 的 JS 计算（视口 − 其他块）在“全部折叠”与展开两种状态下都留下与状态行的间隙。
// 改为固定高度容器 + CSS flex：容器 = 100vh，状态行回到正常流紧贴内容；展开区 flex:1 占满剩余高度、内容在框内滚动；
// Deck 预览块作为与 Library 平级的可折叠块参与分配（见 initDeckPreviewFold）。JS 只切换 hidden/类名，不再写内联高度。
// 保留 MIN_BODY_HEIGHT 供测试与文档引用（CSS 中展开区内容框 min-height:120px）。
export const MIN_BODY_HEIGHT = 160;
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
  const view = doc.defaultView || globalThis;
  for (const item of OPT_LAYOUT_SECTIONS) {
    const section = doc.getElementById(item.id);
    const header = doc.getElementById(item.headerId);
    const body = doc.getElementById(item.bodyId);
    const toggle = doc.getElementById(item.id + 'Toggle');
    if (!section || !header || !body || !toggle) continue;
    const defaultExpanded = item.defaultExpanded !== false;
    let expanded = defaultExpanded;
    // 17:46 修复：工作目录与 Library 同在一个 .opt-bottom-row；原实现每次 apply 都按当前区域写 has-expanded，
    // 手风琴先展开 A 再折叠 B 时，B 的 false 会把 A 写入的 true 覆盖掉，导致展开区高度为 0、内容溢出到状态行下方。
    // 改为折叠其他区域之后，按整行“是否有任一区域展开”统一同步一次。
    function rowOf() {
      const parent = section.parentNode;
      return parent && parent.classList && parent.classList.contains('opt-bottom-row') ? parent : null;
    }
    function syncRow() {
      const row = rowOf();
      if (!row) return;
      let any = false;
      const kids = row.children ? Array.from(row.children) : [];
      for (const ch of kids) if (ch && ch.classList && ch.classList.contains('is-expanded')) any = true;
      row.classList.toggle('has-expanded', any);
    }
    function apply(next, silent) {
      expanded = !!next;
      section.classList.toggle('is-collapsed', !expanded);
      section.classList.toggle('is-expanded', expanded);
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.setAttribute('aria-label', (expanded ? '折叠' : '展开') + item.name);
      toggle.title = (expanded ? '折叠' : '展开') + item.name + '（标题栏可点击切换）';
      const img = toggle.querySelector && toggle.querySelector('img');
      if (img) img.src = expanded ? './assets/icon-template-expand-up.png' : './assets/icon-template-expand-down.png';
      body.hidden = !expanded;
      // 17:30：展开区由 CSS flex 占满剩余高度，折叠时清除旧版本可能残留的内联高度。
      if (!expanded && body.style) body.style.height = '';
      if (expanded && !silent) {
        // 手风琴：展开一个区域时，其他区域自动折叠。
        sectionAppliers.forEach((other, id) => { if (id !== item.id) other(false, true); });
        for (const fn of expandListeners) { try { fn(item.id, section); } catch (_) {} }
      }
      syncRow();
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

// 2026-12-23 17:30：Deck 预览块折叠/展开。生成后默认展开；点标题栏或右上折叠按钮切换；× 仍为关闭（清空预览）。
const previewFolds = new Map();
export function setDeckPreviewExpanded(expanded, doc = globalThis.document) {
  const fold = previewFolds.get(doc);
  if (!fold) return 0;
  fold(!!expanded);
  return 1;
}
export function initDeckPreviewFold(doc = globalThis.document) {
  if (!doc || typeof doc.getElementById !== 'function') return 0;
  const block = doc.getElementById('deckPreviewOverlay');
  const header = doc.getElementById('deckPreviewHeader');
  const toggle = doc.getElementById('deckPreviewToggle');
  const panel = doc.getElementById('deckPreviewPanel');
  if (!block || !header || !toggle || !panel) return 0;
  let expanded = true;
  function apply(next) {
    expanded = !!next;
    block.classList.toggle('is-expanded', expanded);
    block.classList.toggle('is-collapsed', !expanded);
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', (expanded ? '折叠' : '展开') + '生成 Deck 内容框架包');
    toggle.title = (expanded ? '折叠' : '展开') + '生成 Deck 内容框架包（标题栏可点击切换）';
    const img = toggle.querySelector && toggle.querySelector('img');
    if (img) img.src = expanded ? './assets/icon-template-expand-up.png' : './assets/icon-template-expand-down.png';
  }
  header.addEventListener('click', function(event) {
    const control = event.target && event.target.closest ? event.target.closest('button,input,select,textarea,a,label') : null;
    if (control) return;
    apply(!expanded);
  });
  toggle.addEventListener('click', function(event) {
    event.preventDefault(); event.stopPropagation(); apply(!expanded);
  });
  apply(true);
  previewFolds.set(doc, apply);
  return 1;
}
