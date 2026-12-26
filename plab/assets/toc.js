(function () {
  let observer;
  let selectedHeading;

  function setActive(links, id) {
    links.forEach((link) => {
      const active = link.dataset.target === id;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  function renderToc() {
    const content = document.querySelector('main > .content');
    const article = content?.querySelector('article.markdown-section');
    if (!content || !article) return;

    const sidebar = document.querySelector('.sidebar');
    const appName = sidebar?.querySelector(':scope > .app-name');
    const search = sidebar?.querySelector(':scope > .search');
    if (sidebar && appName && search) sidebar.insertBefore(appName, search);

    document.querySelector('.sidebar-toggle')?.setAttribute('title', '展开或折叠导航');
    document.querySelector('.sidebar-toggle-button')?.setAttribute('aria-label', '展开或折叠导航');

    content.querySelector('.page-toc')?.remove();
    if (observer) observer.disconnect();
    selectedHeading = null;

    const headings = [...article.querySelectorAll('h2, h3')];
    if (!headings.length) return;

    const aside = document.createElement('aside');
    aside.className = 'page-toc';
    aside.setAttribute('aria-label', '本页目录');

    const title = document.createElement('p');
    title.className = 'page-toc-title';
    title.textContent = '本页目录';

    const nav = document.createElement('nav');
    const links = headings.map((heading, index) => {
      if (!heading.id) heading.id = `section-${index + 1}`;
      const anchor = heading.querySelector('a.anchor');
      const link = document.createElement('a');
      link.className = `page-toc-link ${heading.tagName === 'H3' ? 'level-3' : 'level-2'}`;
      link.dataset.target = heading.id;
      link.textContent = heading.textContent.trim();
      link.setAttribute('href', anchor?.getAttribute('href') || `#${heading.id}`);
      link.addEventListener('click', (event) => {
        event.preventDefault();
        selectedHeading = heading;
        setActive(links, heading.id);
        history.replaceState(null, '', link.getAttribute('href'));
        const top = heading.getBoundingClientRect().top + window.scrollY - 44;
        window.scrollTo({ top, behavior: 'auto' });
        heading.focus({ preventScroll: true });
      });
      nav.appendChild(link);
      return link;
    });

    aside.append(title, nav);
    content.appendChild(aside);
    setActive(links, headings[0].id);

    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        (entries) => {
          if (selectedHeading) {
            const rect = selectedHeading.getBoundingClientRect();
            if (rect.top < window.innerHeight && rect.bottom > 0) {
              setActive(links, selectedHeading.id);
              return;
            }
            selectedHeading = null;
          }
          const visible = entries
            .filter((entry) => entry.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          if (visible.length) setActive(links, visible[0].target.id);
        },
        { rootMargin: '-10% 0px -10% 0px', threshold: 0 },
      );
      headings.forEach((heading) => observer.observe(heading));
    }
  }

  function tocPlugin(hook) {
    hook.doneEach(renderToc);
  }

  window.$docsify = window.$docsify || {};
  window.$docsify.plugins = [].concat(window.$docsify.plugins || [], tocPlugin);
})();
