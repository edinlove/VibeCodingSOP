(function () {
  // 左侧目录分组的默认折叠由 plab-vault/05-站点维护/_侧栏设置.md 决定：
  // VCSOP 服务启动时由 hosts/plab/preview-data.js 计算为 assets/sidebar.json 的 collapsed（分组链接路由）列表。
  // 用户手动展开/折叠只记在当前标签页（sessionStorage），关闭标签页后回到默认状态。
  const STORAGE_KEY = 'qf-sidebar-session-groups';
  let defaults = null; // Set(路由)
  let loading = false;

  function loadState() {
    try {
      return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}') || {};
    } catch {
      return {};
    }
  }
  function saveState(state) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }
  function routeOf(link) {
    let h = link.getAttribute('href') || '';
    h = h.replace(/^#\/?/, '').split('?')[0].replace(/\.md$/i, '').replace(/\/+$/, '');
    try {
      h = decodeURIComponent(h);
    } catch (e) {}
    return h;
  }
  function enhanceLinkedGroups() {
    if (!defaults) return;
    const state = loadState();
    document.querySelectorAll('.sidebar-nav li').forEach((item, index) => {
      const link = item.querySelector(':scope > a.page-link');
      const list = item.querySelector(':scope > ul');
      if (!link || !list) return;

      link.classList.add('sidebar-group-linked');
      if (!list.id) list.id = `sidebar-linked-group-${index + 1}`;
      const groupKey = routeOf(link);
      const saved = state[groupKey];
      const collapsed = typeof saved === 'boolean' ? saved : defaults.has(groupKey);
      item.classList.toggle('sidebar-group-collapsed', collapsed);

      let button = item.querySelector(':scope > .sidebar-group-toggle');
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'sidebar-group-toggle';
        button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>';
        item.insertBefore(button, list);
        button.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          item.classList.toggle('sidebar-group-collapsed');
          const current = loadState();
          current[groupKey] = item.classList.contains('sidebar-group-collapsed');
          saveState(current);
          update();
        });
      }

      function update() {
        const expanded = !item.classList.contains('sidebar-group-collapsed');
        const label = `${expanded ? '折叠' : '展开'}${link.textContent.trim()}子目录`;
        button.setAttribute('aria-expanded', String(expanded));
        button.setAttribute('aria-controls', list.id);
        button.setAttribute('aria-label', label);
        button.setAttribute('title', label);
        list.setAttribute('aria-hidden', String(!expanded));
      }

      update();
    });
  }

  function loadDefaults() {
    if (defaults || loading) return;
    loading = true;
    fetch('assets/sidebar.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : { collapsed: [] }))
      .then((d) => {
        defaults = new Set(Array.isArray(d.collapsed) ? d.collapsed : []);
        enhanceLinkedGroups();
      })
      .catch(() => {
        defaults = new Set();
        enhanceLinkedGroups();
      });
  }

  function linkedGroupPlugin(hook) {
    hook.doneEach(() => {
      enhanceLinkedGroups();
      loadDefaults();
    });
  }

  window.$docsify = window.$docsify || {};
  window.$docsify.plugins = [].concat(window.$docsify.plugins || [], linkedGroupPlugin);
})();
