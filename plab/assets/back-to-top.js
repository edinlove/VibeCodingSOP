(function () {
  let button;
  let frame = 0;

  function updateVisibility() {
    if (!button) return;
    button.hidden = window.scrollY <= 320;
  }

  function scheduleUpdate() {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      updateVisibility();
    });
  }

  function backToTop() {
    const url = new URL(window.location.href);
    url.hash = url.hash.split('?id=')[0];
    window.history.replaceState(null, '', url);
    window.scrollTo({ top: 0, behavior: 'auto' });
    const heading = document.querySelector('article h1');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
    updateVisibility();
  }

  function setup() {
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'back-to-top';
      button.setAttribute('aria-label', '回到本页开头');
      button.setAttribute('title', '回到本页开头');
      button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h14"></path><path d="m18 13-6-6-6 6"></path><path d="M12 7v14"></path></svg>';
      button.addEventListener('click', backToTop);
      document.body.appendChild(button);
      window.addEventListener('scroll', scheduleUpdate, { passive: true });
      window.addEventListener('resize', scheduleUpdate);
    }
    updateVisibility();
  }

  function backToTopPlugin(hook) {
    hook.doneEach(setup);
  }

  window.$docsify = window.$docsify || {};
  window.$docsify.plugins = [].concat(window.$docsify.plugins || [], backToTopPlugin);
})();
