(function () {
  let observer;
  let nativeToggle;
  let controls;
  let collapseButton;
  let expandButton;

  const collapseIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M9 4v16"></path><path d="m16 9-3 3 3 3"></path></svg>';
  const expandIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M9 4v16"></path><path d="m13 9 3 3-3 3"></path></svg>';

  function createButton(className, label, icon) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `sidebar-state-control ${className}`;
    button.setAttribute('aria-label', label);
    button.setAttribute('title', label);
    button.innerHTML = icon;
    button.addEventListener('click', () => nativeToggle?.click());
    return button;
  }

  function enhanceSidebarToggle() {
    const sidebar = document.querySelector('.sidebar');
    nativeToggle = document.querySelector('.sidebar-toggle');
    if (!sidebar || !nativeToggle) return;

    if (!sidebar.id) sidebar.id = 'quant-sidebar';
    nativeToggle.setAttribute('aria-hidden', 'true');
    nativeToggle.setAttribute('tabindex', '-1');
    nativeToggle.querySelector('.sidebar-toggle-button')?.setAttribute('tabindex', '-1');

    if (!controls) {
      controls = document.createElement('div');
      controls.className = 'sidebar-state-controls';
      controls.setAttribute('role', 'group');
      controls.setAttribute('aria-label', '左侧目录区域开关');
      collapseButton = createButton('sidebar-collapse-control', '折叠整个左侧目录', collapseIcon);
      expandButton = createButton('sidebar-expand-control', '展开整个左侧目录', expandIcon);
      controls.append(collapseButton, expandButton);
      document.body.appendChild(controls);
    }

    function updateState() {
      const expanded = sidebar.classList.contains('show');
      collapseButton.hidden = !expanded;
      expandButton.hidden = expanded;
      collapseButton.setAttribute('aria-expanded', String(expanded));
      expandButton.setAttribute('aria-expanded', String(expanded));
      collapseButton.setAttribute('aria-controls', sidebar.id);
      expandButton.setAttribute('aria-controls', sidebar.id);
    }

    if (observer) observer.disconnect();
    observer = new MutationObserver(updateState);
    observer.observe(sidebar, { attributes: true, attributeFilter: ['class'] });
    updateState();
  }

  function sidebarTogglePlugin(hook) {
    hook.doneEach(enhanceSidebarToggle);
  }

  window.$docsify = window.$docsify || {};
  window.$docsify.plugins = [].concat(window.$docsify.plugins || [], sidebarTogglePlugin);
})();
