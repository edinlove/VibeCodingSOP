// 布局A：正常内容流滚动 + 默认展开的四个面板；不持久化、不修改业务数据。
export const OPT_LAYOUT_SECTIONS = [
  { id: 'metadataSection', headerId: 'metadataHeader', bodyId: 'metadataBody', name: '元数据整合' },
  { id: 'workspaceSection', headerId: 'workspaceHeader', bodyId: 'workspaceBody', name: '工作目录配置' },
  { id: 'templateSection', headerId: 'templateHeader', bodyId: 'templateBody', name: '模板配置' },
  { id: 'deckSection', headerId: 'deckHeader', bodyId: 'deckBody', name: 'Deck 规则来源' }
];

export function initOptimizationLayout(doc = globalThis.document) {
  if (!doc || typeof doc.getElementById !== 'function') return 0;
  let count = 0;
  for (const item of OPT_LAYOUT_SECTIONS) {
    const section = doc.getElementById(item.id);
    const header = doc.getElementById(item.headerId);
    const body = doc.getElementById(item.bodyId);
    const toggle = doc.getElementById(item.id + 'Toggle');
    if (!section || !header || !body || !toggle) continue;
    let expanded = true;
    function apply(next) {
      expanded = !!next;
      section.classList.toggle('is-collapsed', !expanded);
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.setAttribute('aria-label', (expanded ? '折叠' : '展开') + item.name);
      toggle.title = (expanded ? '折叠' : '展开') + item.name + '（标题栏可点击切换）';
      const img = toggle.querySelector && toggle.querySelector('img');
      if (img) img.src = expanded ? './assets/icon-template-expand-up.png' : './assets/icon-template-expand-down.png';
      body.hidden = !expanded;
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
    apply(true);
    section.classList.add('layout-ready');
    count++;
  }
  return count;
}
