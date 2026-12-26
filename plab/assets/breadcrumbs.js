(function () {
  let navigationPromise;

  // vm.route.file 带 docsify basePath（如 plab-vault/README.md），navigation.json 的键相对 vault。
  function routeKey(file, base) {
    let decoded = file || '';
    try {
      decoded = decodeURIComponent(decoded);
    } catch {}
    let key = decoded.replace(/^\/+/, '').replace(/\.md$/, '');
    const prefix = String(base || '').replace(/^\/+|\/+$/g, '');
    if (prefix && key.indexOf(prefix + '/') === 0) key = key.slice(prefix.length + 1);
    return key === 'README' || key === '' ? '/' : key;
  }

  function render(data, vm) {
    const article = document.querySelector('main > .content > article.markdown-section');
    if (!article) return;
    article.querySelector('.breadcrumb-nav')?.remove();

    const record = data[routeKey(vm.route.file, vm.config && vm.config.basePath)];
    if (!record || !record.trail.length) return;

    const trail = record.trail.slice();
    const parent = record.parent;

    const nav = document.createElement('nav');
    nav.className = 'breadcrumb-nav';
    nav.setAttribute('aria-label', '当前位置');

    const list = document.createElement('ol');
    list.className = 'breadcrumb-list';
    trail.forEach((item) => {
      const itemElement = document.createElement('li');
      const link = document.createElement('a');
      link.href = `#${item.path}`;
      link.textContent = item.title;
      itemElement.appendChild(link);
      list.appendChild(itemElement);
    });
    const current = document.createElement('li');
    current.className = 'breadcrumb-current';
    current.setAttribute('aria-current', 'page');
    current.textContent = record.title;
    list.appendChild(current);
    nav.appendChild(list);

    if (parent) {
      const parentLink = document.createElement('a');
      parentLink.className = 'breadcrumb-parent';
      parentLink.href = `#${parent}`;
      parentLink.textContent = '← 上一级';
      parentLink.setAttribute('aria-label', '返回上一级目录');
      nav.appendChild(parentLink);
    }

    article.prepend(nav);
  }

  function breadcrumbPlugin(hook, vm) {
    hook.doneEach(function () {
      if (!navigationPromise) {
        navigationPromise = fetch('assets/navigation.json').then((response) => {
          if (!response.ok) throw new Error('Unable to load navigation.json');
          return response.json();
        });
      }
      navigationPromise.then((data) => render(data, vm));
    });
  }

  window.$docsify = window.$docsify || {};
  window.$docsify.plugins = [].concat(window.$docsify.plugins || [], breadcrumbPlugin);
})();
