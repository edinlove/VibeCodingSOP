/**
 * 本讲义导航（O-02 过渡期版 v5）：右侧“本页目录”上方显示当前课程。
 *
 * 规则（由文件系统驱动，不含具体路径）：
 *   - assets/course_index.json 列出所有含“合集目录.md”的文件夹（由 VCSOP 服务 hosts/plab/preview-data.js 生成到 <数据目录>/vcsop/plab/cache/）；
 *   - 打开某个页面时，从它所在文件夹逐级向上，找到最近的课程文件夹；
 *   - 读取该文件夹的“合集目录.md”：第一行 # 标题 = 课程名；正文中按顺序出现的 [文字](链接) = 讲次列表；
 *     链接支持 vault 绝对路径（/xx/yy.md）和相对合集目录.md 的路径，只接受 .md；
 *   - 当前页面在列表里 → 高亮并显示“第 n / N 讲”，上一讲/下一讲按钮随列表移动；
 *   - 不在列表里（如课程首页、合集目录本身）→ 显示“共 N 讲”，下一讲从第 1 讲开始；
 *   - 没有合集目录.md 的页面不显示“本讲义”。
 * 合集目录.md 只在页面切换时读取一次（按课程缓存，服务端 no-cache）。
 * 右侧“本页目录”由 docsify 按当前页面标题自动生成。
 */
(function () {
  const RAIL_CLASS = 'qf-right-rail';
  const NAV_CLASS = 'course-nav';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const COLLECTION = '合集目录';
  const BASE = String((window.$docsify && window.$docsify.basePath) || '').replace(/^\/+/, '');
  let indexPromise = null;
  const collectionCache = {};

  function loadIndex() {
    if (!indexPromise) {
      indexPromise = fetch('assets/course_index.json', { cache: 'no-cache' })
        .then((response) => (response.ok ? response.json() : {}))
        .catch((error) => {
          indexPromise = null;
          if (window.console) console.warn('[qf-course-nav] course_index.json 加载失败：', error);
          return null;
        });
    }
    return indexPromise;
  }

  function vaultUrl(path) {
    return BASE + path.split('/').map(encodeURIComponent).join('/');
  }

  function loadCollection(root) {
    if (!collectionCache[root]) {
      collectionCache[root] = fetch(vaultUrl(root + '/' + COLLECTION + '.md'), { cache: 'no-cache' })
        .then((response) => (response.ok ? response.text() : null))
        .catch(() => null);
    }
    return collectionCache[root];
  }

  function currentKey() {
    let file = location.hash.replace(/^#/, '').split('?')[0];
    try { file = decodeURIComponent(file); } catch (e) {}
    file = file.replace(/^\/+/, '').replace(/\.md$/i, '');
    if (!file) return 'README';
    return /\/$/.test(file) ? file + 'README' : file;
  }

  function dirName(dir) {
    return dir ? dir.slice(dir.lastIndexOf('/') + 1) : '';
  }

  // 页面所在文件夹（README 等目录页也取所在文件夹）
  function parentDir(key) {
    const i = key.lastIndexOf('/');
    return i === -1 ? '' : key.slice(0, i);
  }

  function findRoot(index, key) {
    let d = parentDir(key);
    for (;;) {
      if (Object.prototype.hasOwnProperty.call(index, d)) return d;
      if (!d) return null;
      d = d.lastIndexOf('/') === -1 ? '' : d.slice(0, d.lastIndexOf('/'));
    }
  }

  // 合集目录中的链接 → 路由键（不带 .md，不带前导 /）；非 .md 或外部链接返回 null
  function resolveLink(url, root) {
    let u = String(url || '').trim();
    if (!u || /^(https?:|mailto:|#|data:|file:)/i.test(u)) return null;
    u = u.replace(/[?#].*$/, '');
    try { u = decodeURIComponent(u); } catch (e) {}
    if (!/\.md$/i.test(u)) return null;
    u = u.replace(/\.md$/i, '');
    const parts = (u.charAt(0) === '/' ? u : root + '/' + u).split('/');
    const out = [];
    parts.forEach((p) => {
      if (!p || p === '.') return;
      if (p === '..') out.pop();
      else out.push(p);
    });
    return out.join('/');
  }

  function cleanTitle(title, fallback) {
    const name = String(title || '').replace(/[：:].*$/, '').trim();
    return name || fallback;
  }

  function parseCollection(text, root) {
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    const items = [];
    const seen = {};
    let title = '';
    let fence = false;
    lines.forEach((line) => {
      if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return; }
      if (fence) return;
      if (!title) {
        const h = line.match(/^#\s+(.+?)\s*$/);
        if (h) title = h[1];
      }
      if (/^\s*>/.test(line)) return; // 引用块（所属讲义说明）不算讲次
      const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
      let m;
      while ((m = re.exec(line))) {
        const key = resolveLink(m[2], root);
        if (!key || seen[key]) continue;
        seen[key] = true;
        items.push({ key: key, title: m[1].trim() });
      }
    });
    return { title: cleanTitle(title, dirName(root)), items: items };
  }

  function hashOf(key) { return '#/' + key; }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function chevron(direction) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', direction === 'prev' ? 'M10 3.5 5.5 8 10 12.5' : 'M6 3.5 10.5 8 6 12.5');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  function headRow(posText, steps) {
    const head = el('p', 'course-nav-head');
    head.appendChild(el('span', 'course-nav-label', '本讲义'));
    head.appendChild(el('span', 'course-nav-pos', posText));
    head.appendChild(steps);
    return head;
  }

  function stepsBox() {
    const steps = el('span', 'course-nav-steps');
    steps.setAttribute('role', 'group');
    steps.setAttribute('aria-label', '讲次切换');
    return steps;
  }

  function stepNode(cls, label, target, titles) {
    let node;
    if (!target) {
      node = el('span', 'course-nav-step ' + cls + ' is-disabled');
      node.setAttribute('aria-disabled', 'true');
      node.title = label + '：无';
    } else {
      node = el('a', 'course-nav-step ' + cls);
      node.href = hashOf(target);
      node.title = label + '：' + (titles[target] || target);
    }
    node.setAttribute('aria-label', label);
    node.appendChild(chevron(cls === 'is-prev' ? 'prev' : 'next'));
    return node;
  }

  function placeholder(root) {
    const aside = el('aside', NAV_CLASS + ' is-loading');
    aside.setAttribute('aria-label', '本讲义导航');
    const steps = stepsBox();
    steps.appendChild(stepNode('is-prev', '上一讲', null, {}));
    steps.appendChild(stepNode('is-next', '下一讲', null, {}));
    aside.appendChild(headRow('加载中', steps));
    aside.appendChild(el('span', 'course-nav-course is-placeholder', dirName(root)));
    aside.appendChild(el('p', 'course-nav-placeholder', '正在读取合集目录…'));
    return aside;
  }

  function homeKey(root, index) {
    const page = index[root];
    return page ? root + '/' + page.replace(/\.md$/i, '') : root;
  }

  function build(text, key, root, index) {
    const col = parseCollection(text, root);
    const items = col.items.filter((it) => it.key !== root + '/' + COLLECTION);
    if (!items.length) return null;
    const titles = {};
    items.forEach((it) => { titles[it.key] = it.title; });

    const index_ = items.findIndex((it) => it.key === key);
    const aside = el('aside', NAV_CLASS);
    aside.setAttribute('aria-label', '本讲义导航');

    const steps = stepsBox();
    const prevIdx = index_ === -1 ? -1 : index_ - 1;
    const nextIdx = index_ === -1 ? 0 : index_ + 1;
    steps.appendChild(stepNode('is-prev', '上一讲', prevIdx >= 0 ? items[prevIdx].key : null, titles));
    steps.appendChild(stepNode('is-next', '下一讲', nextIdx < items.length ? items[nextIdx].key : null, titles));
    aside.appendChild(headRow(index_ === -1 ? '共 ' + items.length + ' 讲' : index_ + 1 + ' / ' + items.length, steps));

    const home = el('a', 'course-nav-course', col.title);
    home.href = hashOf(homeKey(root, index));
    home.title = col.title + '（课程首页）';
    aside.appendChild(home);

    const details = el('details', 'course-nav-details');
    details.open = true;
    const summary = el('summary', 'course-nav-summary');
    summary.appendChild(el('span', null, '讲次列表'));
    summary.appendChild(el('span', 'course-nav-count', '(' + items.length + ')'));
    details.appendChild(summary);

    const list = el('ul', 'course-nav-list');
    let active = null;
    items.forEach((it) => {
      const li = el('li', 'course-nav-item');
      const link = el('a', 'course-nav-link', it.title);
      link.href = hashOf(it.key);
      link.title = it.title;
      li.appendChild(link);
      if (it.key === key) {
        li.classList.add('is-active');
        link.setAttribute('aria-current', 'page');
        active = li;
      }
      list.appendChild(li);
    });
    details.appendChild(list);
    aside.appendChild(details);
    return { aside: aside, active: active };
  }

  function unmountRail() {
    const rail = document.querySelector('.' + RAIL_CLASS);
    if (!rail) return;
    const content = document.querySelector('main > .content');
    const toc = rail.querySelector('.page-toc');
    if (toc && content) content.appendChild(toc);
    rail.remove();
  }

  function attach(aside) {
    const content = document.querySelector('main > .content');
    if (!content) return null;
    let rail = content.querySelector(':scope > .' + RAIL_CLASS);
    if (!rail) {
      rail = el('div', RAIL_CLASS);
      rail.appendChild(aside);
      const toc = content.querySelector(':scope > .page-toc');
      if (toc) rail.appendChild(toc);
      content.appendChild(rail);
      return rail;
    }
    const old = rail.querySelector(':scope > .' + NAV_CLASS);
    if (old) rail.replaceChild(aside, old);
    else rail.insertBefore(aside, rail.firstChild);
    const toc = content.querySelector(':scope > .page-toc');
    if (toc) rail.appendChild(toc);
    return rail;
  }

  function revealActive(aside, item) {
    setTimeout(() => {
      const box = aside.getBoundingClientRect();
      const rect = item.getBoundingClientRect();
      if (rect.top < box.top || rect.bottom > box.bottom) aside.scrollTop += rect.top - box.top - 8;
    }, 80);
  }

  function courseNavPlugin(hook) {
    hook.doneEach(function () {
      unmountRail();
      const key = currentKey();
      loadIndex().then(function (index) {
        if (!index || key !== currentKey()) return;
        const root = findRoot(index, key);
        if (root === null) return;
        // 课程首页、合集目录本身不建占位（可能无讲次），其余课程内页面先建占位
        const isHome = key === root + '/' + COLLECTION || key === homeKey(root, index);
        if (!isHome) attach(placeholder(root));
        loadCollection(root).then(function (text) {
          if (key !== currentKey()) return;
          const built = text ? build(text, key, root, index) : null;
          if (!built) {
            unmountRail();
            return;
          }
          attach(built.aside);
          if (built.active) revealActive(built.aside, built.active);
        });
      });
    });
  }

  window.$docsify = window.$docsify || {};
  window.$docsify.plugins = [].concat(window.$docsify.plugins || [], courseNavPlugin);
})();
