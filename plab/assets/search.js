/*
 * Quant Finance 全站搜索（替代 Docsify 内置 search 插件）。
 *
 * 交互：
 * - 右上角（右侧本页目录上方）只有一个搜索按钮；点击后在右侧目录区域上展开搜索面板，
 *   面板与右侧目录同宽（可临时加宽），覆盖整个右侧目录区域，右上角为关闭按钮。
 * - 面板内：搜索框 → 选项卡（全部 / 标题 / 正文 / 目录）+“仅当前课程”快捷筛选 →
 *   最近浏览与快速入口（未输入时）或搜索结果 → 底部状态栏（匹配数量放在底部）。
 * - 每条结果三行：标题（单行截断）/ 面包屑路径（小字）/ 匹配片段（最多两行）。
 * - 点击结果：跳转到正文，包含关键词的那一行滚到显示区域第一行并高亮；
 *   左侧目录对应条目展开、高亮并滚动到可见位置；地址栏记录 ?id= 与 ?q=，刷新后仍能定位与高亮。
 *
 * 索引：读取 index.html 中 window.$docsify.search.paths（由 VCSOP 服务 hosts/plab/preview-data.js 在请求 /plab/ 时注入），
 * 逐页抓取 Markdown 并在浏览器内切分章节；结果缓存在 IndexedDB（命名空间即内容哈希），
 * IndexedDB 不可用时只保存在内存中。标题与面包屑取自 assets/navigation.json。
 */
(function () {
  'use strict';

  var config = (window.$docsify && window.$docsify.search) || {};
  var PATHS = Array.isArray(config.paths) && config.paths.length ? config.paths : ['/'];
  var BASE = typeof config.basePath === 'string' ? config.basePath.replace(/\/?$/, '/') : '';
  var NAMESPACE = config.namespace || ('plab-' + PATHS.length);
  var PLACEHOLDER = config.placeholder || '搜索课程、工具、案例…';
  var NO_DATA = config.noData || '没有找到匹配内容；试试课程名、工具名或关键词';

  var INDEX_VERSION = 4; // 解析规则变化时递增，强制重建索引
  var MAX_RESULTS = 100; // 最多渲染的结果条数（匹配总数不受影响）
  var MAX_MARKS = 600; // 单页最多高亮的词数
  var CONCURRENCY = 8;
  var SNIPPET_RADIUS = 40;
  var SCROLL_OFFSET = 44; // 与右侧目录一致：避开固定在顶部的面包屑
  var WIDE_KEY = 'qf-search-wide';
  var RECENT_KEY = 'qf-search-recent-v1';
  var IDB_NAME = 'qf-search';
  var IDB_STORE = 'index';

  var TABS = [
    { id: 'all', label: '全部' },
    { id: 'title', label: '标题' },
    { id: 'body', label: '正文' },
    { id: 'path', label: '目录' },
  ];

  var QUICK_LINKS = [
    { r: '/', t: 'Paulolab 首页' },
    { r: '05-站点维护/01-内容目录', t: '全站内容目录' },
    { r: '01-知识地图/知识地图', t: '知识地图' },
    { r: '01-知识地图/01-核心框架/核心框架', t: '核心训练' },
    { r: '01-知识地图/02-专题研究/专题研究', t: '长期研究' },
    { r: '05-站点维护/02-使用指南/使用指南', t: '知识库使用指南' },
  ];

  var ICONS = {
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.5 4.5"></path></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>',
    wide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6 5 10l4 4M15 6l4 4-4 4"></path></svg>',
    narrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6-4 4 4 4M15 6l4 4-4 4"></path></svg>',
    empty: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.5 4.5M8.5 11h5"></path></svg>',
  };

  // ---------------------------------------------------------------------------
  // 状态
  var index = null; // 页面数组
  var indexPromise = null;
  var building = false;
  var buildDone = 0;
  var activeTab = 'all';
  var currentOnly = false;
  var lastTerms = [];
  var lastResults = [];
  var activeResult = -1;
  var pending = null; // 待定位：{ route, hIdx, h, terms }
  var initialLoad = true;
  var ui = null;

  // ---------------------------------------------------------------------------
  // 通用工具
  function escapeReg(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function safeDecode(text) {
    try {
      return decodeURIComponent(text);
    } catch (e) {
      return text;
    }
  }

  // 路由归一化：去掉首尾斜杠，并把目录首页 README 归到目录本身。
  function normRoute(route) {
    var r = String(route || '').replace(/^\/+/, '').replace(/\/+$/, '');
    r = r.replace(/\/README$/i, '');
    return r === '' || r === 'README' ? '/' : r;
  }

  // 跳转用的 hash 路由：目录首页使用目录路径（与左侧目录链接一致）。
  function hashRoute(route) {
    if (!route || route === '/') return '/';
    return route.replace(/\/README$/i, '') + (/\/(README)$/i.test(route) ? '/' : '');
  }

  function readHash() {
    var hash = location.hash.replace(/^#/, '');
    var query = {};
    var q = hash.indexOf('?');
    if (q >= 0) {
      new URLSearchParams(hash.slice(q + 1)).forEach(function (value, key) {
        query[key] = value;
      });
      hash = hash.slice(0, q);
    }
    return { route: normRoute(safeDecode(hash)), query: query };
  }

  function parseQuery(text) {
    return String(text || '')
      .toLowerCase()
      .split(/[\s\u3000]+/)
      .filter(Boolean)
      .slice(0, 6);
  }

  function allIn(hay, terms) {
    for (var i = 0; i < terms.length; i++) {
      if (hay.indexOf(terms[i]) < 0) return false;
    }
    return true;
  }

  function countOcc(hay, needle) {
    if (!needle) return 0;
    var count = 0;
    var pos = 0;
    while ((pos = hay.indexOf(needle, pos)) >= 0) {
      count++;
      pos += needle.length;
    }
    return count;
  }

  function readStore(key, fallback) {
    try {
      var value = localStorage.getItem(key);
      return value == null ? fallback : JSON.parse(value);
    } catch (e) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }

  // ---------------------------------------------------------------------------
  // Markdown 解析：切成章节（标题 + 正文纯文本）
  function stripInline(text) {
    return String(text)
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]*)\]\[[^\]]*\]/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\$\$([^$]+)\$\$/g, '$1')
      .replace(/\$([^$\n]+)\$/g, '$1')
      .replace(/(\*\*|__)(.*?)\1/g, '$2')
      .replace(/`+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stripLine(line) {
    var text = line
      .replace(/^\s*>+\s?/, '')
      .replace(/^\s*([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, '')
      .replace(/\|/g, ' ');
    return stripInline(text);
  }

  function parseMarkdown(md) {
    var lines = String(md || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    var start = 0;
    if (lines[0] === '---') {
      var end = lines.indexOf('---', 1);
      if (end > 0) start = end + 1;
    }
    var sections = [];
    var current = { h: '', l: 0, i: -1, buf: [] };
    var inFence = false;
    var headingIndex = 0;
    for (var n = start; n < lines.length; n++) {
      var line = lines[n];
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        current.buf.push(' ');
        continue;
      }
      if (inFence) {
        current.buf.push(line);
        continue;
      }
      var heading = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
      if (heading) {
        sections.push(current);
        current = { h: stripInline(heading[2]), l: heading[1].length, i: headingIndex++, buf: [] };
        continue;
      }
      current.buf.push(stripLine(line));
    }
    sections.push(current);

    var result = [];
    for (var k = 0; k < sections.length; k++) {
      var s = sections[k];
      var text = s.buf
        .join('\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n\s*\n+/g, '\n')
        .trim();
      if (s.h || text) result.push({ h: s.h, l: s.l, i: s.i, x: text });
    }
    return result;
  }

  function makePage(route, nav, md) {
    var record = route === '/' ? null : nav[route];
    var sections = parseMarkdown(md);
    var firstH1 = null;
    for (var i = 0; i < sections.length; i++) {
      if (sections[i].l === 1 && sections[i].h) {
        firstH1 = sections[i];
        break;
      }
    }
    var title =
      (record && record.title) ||
      (firstH1 && firstH1.h) ||
      (route === '/' ? 'Paulolab 首页' : route.split('/').pop());
    var trail =
      record && Array.isArray(record.trail)
        ? record.trail.map(function (item) { return item.title; }).filter(Boolean)
        : [];
    var trailPaths =
      record && Array.isArray(record.trail)
        ? record.trail.map(function (item) { return item.path; }).filter(Boolean)
        : [];
    return { r: route, t: title, bc: trail, bp: trailPaths, s: sections };
  }

  // 预计算小写文本，查询时直接 indexOf
  function preparePages(pages) {
    for (var i = 0; i < pages.length; i++) {
      var page = pages[i];
      if (!page || typeof page !== 'object' || !Array.isArray(page.s)) {
        pages[i] = null;
        continue;
      }
      if (!Array.isArray(page.bc)) page.bc = [];
      if (!Array.isArray(page.bp)) page.bp = [];
      page.t = String(page.t || page.r || '');
      page.r = String(page.r || '');
      page._t = page.t.toLowerCase();
      page._h = [];
      page._x = [];
      var all = [];
      for (var k = 0; k < page.s.length; k++) {
        var s = page.s[k] || {};
        page._h.push((s.h || '').toLowerCase());
        page._x.push((s.x || '').toLowerCase());
        all.push(s.h || '', s.x || '');
      }
      page._full = all.join('\n').toLowerCase();
      page._p = (page.bc.join(' / ') + ' ' + page.r).toLowerCase();
    }
    return pages.filter(Boolean);
  }

  // ---------------------------------------------------------------------------
  // 索引构建与缓存
  function openDb() {
    return new Promise(function (resolve) {
      if (!('indexedDB' in window)) return resolve(null);
      var request;
      try {
        request = indexedDB.open(IDB_NAME, 1);
      } catch (e) {
        return resolve(null);
      }
      request.onupgradeneeded = function () {
        try {
          request.result.createObjectStore(IDB_STORE);
        } catch (e) {}
      };
      request.onerror = function () { resolve(null); };
      request.onsuccess = function () { resolve(request.result); };
    });
  }

  function dbGet(key) {
    return openDb().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var get = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(key);
          get.onsuccess = function () {
            var value = get.result;
            db.close();
            resolve(value && value.v === INDEX_VERSION ? value.pages : null);
          };
          get.onerror = function () {
            db.close();
            resolve(null);
          };
        } catch (e) {
          resolve(null);
        }
      });
    });
  }

  function dbPut(key, pages) {
    openDb().then(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        var store = tx.objectStore(IDB_STORE);
        store.clear();
        store.put({ v: INDEX_VERSION, pages: pages }, key);
        tx.oncomplete = function () { db.close(); };
        tx.onerror = function () { db.close(); };
        tx.onabort = function () { db.close(); };
      } catch (e) {
        db.close();
      }
    });
  }

  function fetchText(url) {
    return fetch(encodeURI(url), { cache: 'no-cache' }).then(function (response) {
      return response.ok ? response.text() : '';
    }).catch(function () { return ''; });
  }

  function buildIndex() {
    return fetchText('assets/navigation.json')
      .then(function (navText) {
        var nav = {};
        try {
          nav = JSON.parse(navText || '{}');
        } catch (e) {}
        var pages = new Array(PATHS.length);
        var cursor = 0;
        var next = 0;

        function worker() {
          if (next >= PATHS.length) return Promise.resolve();
          var i = next++;
          var route = PATHS[i] === '/' ? '/' : PATHS[i].replace(/^\/+/, '');
          var file = BASE + (route === '/' ? 'README.md' : route + '.md');
          return fetchText(file).then(function (md) {
            pages[i] = makePage(route, nav, md);
            cursor++;
            if (cursor % 20 === 0 || cursor === PATHS.length) updateBuildStatus(cursor, PATHS.length);
            return worker();
          });
        }

        var workers = [];
        for (var w = 0; w < CONCURRENCY; w++) workers.push(worker());
        return Promise.all(workers).then(function () {
          var list = pages.filter(function (page) {
            if (!page || !Array.isArray(page.s) || !page.s.length) return false;
            return page.s.length > 1 || !!(page.s[0] && page.s[0].x);
          });
          return list;
        });
      });
  }

  function ensureIndex() {
    if (indexPromise) return indexPromise;
    building = true;
    updateBuildStatus(0, PATHS.length);
    indexPromise = dbGet(NAMESPACE)
      .then(function (cached) {
        if (cached && cached.length) return cached;
        return buildIndex().then(function (pages) {
          dbPut(NAMESPACE, pages);
          return pages;
        });
      })
      .then(function (pages) {
        index = preparePages(pages);
        building = false;
        renderCurrent();
        return index;
      })
      .catch(function (error) {
        building = false;
        var detail = error && error.message ? error.message : String(error);
        var stack = error && error.stack ? String(error.stack).split('\n').slice(0, 3).join(' ') : '';
        try {
          if (window.console && console.error) console.error('[qf-search] index build failed', error);
        } catch (e) {}
        if (ui) {
          ui.status.textContent = '搜索索引建立失败：' + detail;
          ui.status.title = stack;
        }
        indexPromise = null;
        return null;
      });
    return indexPromise;
  }

  // ---------------------------------------------------------------------------
  // 检索
  function currentScope() {
    var route = readHash().route;
    if (route === '/') return null;
    var parts = route.split('/');
    if (parts.length >= 4 && parts[0] === '课程、讲座与著作' && parts[1] === '课程') {
      return parts.slice(0, 3).join('/');
    }
    return parts[0];
  }

  function scopeLabel() {
    var scope = currentScope();
    if (!scope) return '仅当前板块';
    return scope.indexOf('课程、讲座与著作/课程/') === 0 ? '仅当前课程' : '仅当前板块';
  }

  function bestSectionFor(page, terms) {
    var best = null;
    for (var i = 0; i < page.s.length; i++) {
      var text = page._x[i];
      if (!text) continue;
      var total = 0;
      var pos = Infinity;
      var ok = true;
      for (var k = 0; k < terms.length; k++) {
        var term = terms[k];
        var count = text.indexOf(term) >= 0 ? countOcc(text, term) : 0;
        if (!count) {
          ok = false;
          break;
        }
        total += count;
        var at = text.indexOf(term);
        if (at < pos) pos = at;
      }
      if (ok && (!best || total > best.total || (total === best.total && pos < best.pos))) {
        best = { si: i, total: total, pos: pos };
      }
    }
    if (!best) {
      // 多个关键词分散在不同章节：按第一个关键词最密集的章节给出片段
      var probe = terms[0];
      for (var j = 0; j < page._x.length; j++) {
        var c = countOcc(page._x[j], probe);
        if (c && (!best || c > best.total)) best = { si: j, total: c, pos: page._x[j].indexOf(probe) };
      }
    }
    return best;
  }

  function search(terms, tab, scope) {
    var started = performance.now();
    var counts = { all: 0, title: 0, body: 0, path: 0 };
    var hits = [];
    for (var n = 0; n < index.length; n++) {
      var page = index[n];
      if (scope && !(page.r === scope || page.r.indexOf(scope + '/') === 0)) continue;

      var titleHit = allIn(page._t, terms);
      if (!titleHit) {
        for (var h = 0; h < page._h.length; h++) {
          if (page._h[h] && allIn(page._h[h], terms)) {
            titleHit = true;
            break;
          }
        }
      }
      var pathHit = allIn(page._p, terms);
      var bodyAny = allIn(page._full, terms);
      var best = bodyAny ? bestSectionFor(page, terms) : null;

      if (!titleHit && !pathHit && !bodyAny) continue;
      counts.all++;
      if (titleHit) counts.title++;
      if (bodyAny) counts.body++;
      if (pathHit) counts.path++;
      if (tab === 'title' && !titleHit) continue;
      if (tab === 'body' && !bodyAny) continue;
      if (tab === 'path' && !pathHit) continue;

      var score =
        (allIn(page._t, terms) ? 10000 : 0) +
        (titleHit ? 1000 : 0) +
        (pathHit ? 200 : 0) +
        (best ? 50 + Math.min(400, best.total * 10) : 0);
      hits.push({ page: page, score: score, best: best, titleHit: titleHit, pathHit: pathHit });
    }
    hits.sort(function (a, b) {
      return b.score - a.score || a.page.t.length - b.page.t.length || a.page.r.localeCompare(b.page.r);
    });
    var occurrences = 0;
    for (var i = 0; i < hits.length; i++) occurrences += hits[i].best ? hits[i].best.total : 0;
    return { hits: hits, counts: counts, occurrences: occurrences, ms: performance.now() - started };
  }

  function snippetFor(page, sectionIndex, terms) {
    var section = page.s[sectionIndex];
    if (!section || !section.x) return { heading: section ? section.h : '', text: '' };
    var text = section.x;
    var lower = page._x[sectionIndex];
    var pos = -1;
    var len = 0;
    for (var i = 0; i < terms.length; i++) {
      var at = lower.indexOf(terms[i]);
      if (at >= 0 && (pos < 0 || at < pos)) {
        pos = at;
        len = terms[i].length;
      }
    }
    if (pos < 0) return { heading: section.h, text: text.replace(/\s+/g, ' ').slice(0, SNIPPET_RADIUS * 2) };
    var start = Math.max(0, pos - SNIPPET_RADIUS);
    var end = Math.min(text.length, pos + len + SNIPPET_RADIUS);
    if (start > 0) {
      var space = text.indexOf(' ', start);
      if (space >= 0 && space < pos) start = space + 1;
    }
    if (end < text.length) {
      var lastSpace = text.lastIndexOf(' ', end);
      if (lastSpace > pos + len) end = lastSpace;
    }
    var body = text.slice(start, end).replace(/\s+/g, ' ').trim();
    return {
      heading: section.h,
      text: (start > 0 ? '…' : '') + body + (end < text.length ? '…' : ''),
    };
  }

  function markHtml(text, terms) {
    if (!terms.length) return escapeHtml(text);
    var source = terms.slice().sort(function (a, b) { return b.length - a.length; });
    var re = new RegExp('(' + source.map(function (t) { return escapeReg(escapeHtml(t)); }).join('|') + ')', 'giu');
    return escapeHtml(text).replace(re, '<mark>$1</mark>');
  }

  // ---------------------------------------------------------------------------
  // 界面
  function buildUi() {
    var button = el('button', 'qf-search-open');
    button.type = 'button';
    button.setAttribute('aria-label', '搜索知识库');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', 'qf-search-panel');
    button.setAttribute('title', '搜索（Ctrl+K）');
    button.innerHTML = ICONS.search;
    button.addEventListener('click', function () {
      if (ui.panel.hidden) openPanel(); else closePanel();
    });

    var panel = el('section', 'qf-search-panel');
    panel.id = 'qf-search-panel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', '知识库搜索');

    var head = el('div', 'qf-search-head');
    var field = el('div', 'qf-search-field');
    var icon = el('span', 'qf-search-icon');
    icon.innerHTML = ICONS.search;
    var input = el('input', 'qf-search-input');
    input.type = 'search';
    input.placeholder = PLACEHOLDER;
    input.setAttribute('aria-label', '搜索关键词');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    var close = el('button', 'qf-icon-btn qf-search-close');
    close.type = 'button';
    close.setAttribute('aria-label', '关闭搜索');
    close.setAttribute('title', '关闭搜索（Esc）');
    close.innerHTML = ICONS.close;
    close.addEventListener('click', function () { closePanel(); });
    field.append(icon, input);
    head.append(field, close);

    var tabs = el('div', 'qf-search-tabs');
    tabs.setAttribute('role', 'tablist');
    var tabButtons = {};
    TABS.forEach(function (tab) {
      var item = el('button', 'qf-search-tab');
      item.type = 'button';
      item.dataset.tab = tab.id;
      item.setAttribute('role', 'tab');
      item.append(el('span', 'qf-tab-label', tab.label), el('span', 'qf-tab-count', ''));
      item.addEventListener('click', function () {
        setTab(tab.id);
      });
      tabButtons[tab.id] = item;
      tabs.append(item);
    });
    var wide = el('button', 'qf-icon-btn qf-search-wide');
    wide.type = 'button';
    wide.setAttribute('aria-label', '加宽搜索面板');
    wide.setAttribute('title', '加宽 / 还原搜索面板');
    wide.innerHTML = ICONS.wide;
    wide.addEventListener('click', toggleWide);
    tabs.append(wide);

    var scope = el('label', 'qf-search-scope');
    var scopeBox = el('input');
    scopeBox.type = 'checkbox';
    scopeBox.className = 'qf-search-scope-box';
    var scopeText = el('span', 'qf-search-scope-text', '仅当前板块');
    scope.append(scopeBox, scopeText);
    scopeBox.addEventListener('change', function () {
      currentOnly = scopeBox.checked;
      renderCurrent();
    });

    var results = el('ol', 'qf-search-results');
    results.setAttribute('aria-label', '搜索结果');

    var quick = el('div', 'qf-quick');
    quick.hidden = true;

    var empty = el('div', 'qf-search-empty');
    empty.hidden = true;
    var emptyIcon = el('span', 'qf-empty-icon');
    emptyIcon.innerHTML = ICONS.empty;
    var emptyText = el('p', 'qf-empty-text', NO_DATA);
    empty.append(emptyIcon, emptyText);

    var status = el('div', 'qf-search-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    panel.append(head, tabs, scope, quick, results, empty, status);

    input.addEventListener('input', function () {
      scheduleRender();
    });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (!lastResults.length) return;
        event.preventDefault();
        var delta = event.key === 'ArrowDown' ? 1 : -1;
        setActiveResult((activeResult + delta + lastResults.length) % Math.min(lastResults.length, MAX_RESULTS));
      } else if (event.key === 'Enter') {
        var target = lastResults[activeResult >= 0 ? activeResult : 0];
        if (target) {
          event.preventDefault();
          openResult(target);
        }
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closePanel();
      }
    });
    results.addEventListener('click', function (event) {
      var anchor = event.target.closest && event.target.closest('a.qf-result');
      if (!anchor) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      var result = lastResults[Number(anchor.dataset.index)];
      if (result) openResult(result);
    });

    document.body.append(button, panel);

    ui = {
      button: button,
      panel: panel,
      input: input,
      tabs: tabButtons,
      wide: wide,
      scope: scope,
      scopeBox: scopeBox,
      scopeText: scopeText,
      results: results,
      quick: quick,
      empty: empty,
      emptyText: emptyText,
      status: status,
    };
    if (readStore(WIDE_KEY, false)) panel.classList.add('is-wide');
    syncWideIcon();
    setTab(activeTab, true);
  }

  function syncWideIcon() {
    var isWide = ui.panel.classList.contains('is-wide');
    ui.wide.innerHTML = isWide ? ICONS.narrow : ICONS.wide;
    ui.wide.setAttribute('aria-pressed', String(isWide));
  }

  function toggleWide() {
    var isWide = ui.panel.classList.toggle('is-wide');
    writeStore(WIDE_KEY, isWide);
    syncWideIcon();
  }

  function setTab(id, silent) {
    activeTab = id;
    Object.keys(ui.tabs).forEach(function (key) {
      var item = ui.tabs[key];
      var active = key === id;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-selected', String(active));
    });
    if (!silent) renderCurrent();
  }

  function openPanel() {
    ui.panel.hidden = false;
    ui.button.setAttribute('aria-expanded', 'true');
    document.documentElement.classList.add('qf-search-active');
    var scope = currentScope();
    ui.scope.hidden = !scope;
    ui.scopeText.textContent = scopeLabel();
    ensureIndex();
    renderCurrent();
    ui.input.focus();
    ui.input.select();
  }

  function closePanel(focusButton) {
    if (ui.panel.hidden) return;
    ui.panel.hidden = true;
    ui.button.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('qf-search-active');
    if (focusButton !== false) ui.button.focus({ preventScroll: true });
  }

  function updateBuildStatus(done, total) {
    if (!ui) return;
    buildDone = done;
    ui.status.textContent = '正在建立搜索索引 ' + done + ' / ' + total + '…';
  }

  var renderTimer = null;

  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(renderCurrent, 90);
  }

  function renderCurrent() {
    clearTimeout(renderTimer);
    if (!ui) return;
    var terms = parseQuery(ui.input.value);
    lastTerms = terms;
    if (!index) {
      ui.quick.hidden = true;
      ui.empty.hidden = true;
      ui.results.hidden = true;
      if (!building) ui.status.textContent = '搜索索引准备中…';
      else ui.status.textContent = '正在建立搜索索引 ' + buildDone + ' / ' + PATHS.length + '…';
      return;
    }
    if (!terms.length) {
      renderQuick();
      return;
    }
    renderSearch(terms);
  }

  function resultAnchor(route) {
    var anchor = el('a', 'qf-result');
    anchor.href = '#' + hashRoute(route);
    return anchor;
  }

  function renderQuick() {
    ui.results.hidden = true;
    ui.empty.hidden = true;
    ui.quick.hidden = false;
    ui.quick.textContent = '';
    var recent = readStore(RECENT_KEY, []);
    var byRoute = {};
    index.forEach(function (page) { byRoute[normRoute(page.r)] = page; });
    var recentList = [];
    recent.forEach(function (item) {
      var page = byRoute[normRoute(item.r)];
      if (page && !recentList.some(function (x) { return x.r === page.r; })) recentList.push(page);
    });
    if (recentList.length) {
      var heading = el('h3', null, '最近浏览');
      ui.quick.append(heading);
      recentList.slice(0, 6).forEach(function (page) {
        var link = resultAnchor(page.r);
        link.className = 'qf-quick-link';
        link.textContent = page.t;
        ui.quick.append(link);
      });
    }
    ui.quick.append(el('h3', null, '快速入口'));
    QUICK_LINKS.forEach(function (item) {
      var link = resultAnchor(item.r);
      link.className = 'qf-quick-link';
      link.textContent = item.t;
      ui.quick.append(link);
    });
    ui.status.textContent = '输入课程名、工具名、模型或作者等关键词';
  }

  function renderSearch(terms) {
    var scope = currentOnly ? currentScope() : null;
    var result = search(terms, activeTab, scope);
    lastResults = result.hits;
    activeResult = -1;
    TABS.forEach(function (tab) {
      ui.tabs[tab.id].querySelector('.qf-tab-count').textContent = result.counts[tab.id] ? String(result.counts[tab.id]) : '';
    });
    ui.quick.hidden = true;
    ui.results.textContent = '';
    var shown = result.hits.slice(0, MAX_RESULTS);
    if (!shown.length) {
      ui.results.hidden = true;
      ui.empty.hidden = false;
      ui.emptyText.textContent = NO_DATA;
      ui.status.textContent = '0 个页面匹配「' + terms.join(' ') + '」';
      return;
    }
    ui.empty.hidden = true;
    ui.results.hidden = false;
    var fragment = document.createDocumentFragment();
    shown.forEach(function (hit, i) {
      var page = hit.page;
      var anchor = resultAnchor(page.r);
      anchor.dataset.index = String(i);

      var titleRow = el('span', 'qf-result-title');
      titleRow.append(el('span', 'qf-result-name', page.t));
      anchor.append(titleRow);

      var parts = pathParts(page);
      var pathRow = el('span', 'qf-result-path');
      if (parts.length > 1) {
        pathRow.append(el('span', 'qf-path-prefix', parts.slice(0, -1).join(' / ') + ' / '));
        pathRow.append(el('span', 'qf-path-last', parts[parts.length - 1]));
      } else {
        pathRow.append(document.createTextNode(parts[0]));
      }
      pathRow.title = parts.join(' / ');
      anchor.append(pathRow);

      if (hit.best) {
        var snippet = snippetFor(page, hit.best.si, terms);
        if (snippet.heading) {
          var headingRow = el('span', 'qf-result-heading', '§ ' + snippet.heading);
          headingRow.title = snippet.heading;
          anchor.append(headingRow);
        }
        var textRow = el('span', 'qf-result-snippet');
        textRow.innerHTML = markHtml(snippet.text, terms);
        anchor.append(textRow);
      } else if (hit.pathHit) {
        anchor.append(el('span', 'qf-result-snippet qf-result-note', '目录路径包含关键词'));
      } else if (hit.titleHit) {
        anchor.append(el('span', 'qf-result-snippet qf-result-note', '标题包含关键词'));
      }

      var item = el('li', 'qf-search-item');
      item.append(anchor);
      fragment.append(item);
    });
    ui.results.append(fragment);
    ui.results.scrollTop = 0;

    var statusText = result.hits.length + ' 个页面 · ' + result.occurrences + ' 处匹配 · ' + Math.round(result.ms) + ' ms';
    if (result.hits.length > MAX_RESULTS) statusText += '，显示前 ' + MAX_RESULTS + ' 条';
    ui.status.textContent = statusText;
  }

  // 面包屑路径：去掉全站通用的前缀，最多保留最后三级（文件夹越深越重要）；
  // 面包屑过浅（少于两级）时改用文件所在的实际文件夹路径。
  function pathParts(page) {
    var items = page.bc.slice();
    while (items.length && (items[0] === 'Paulolab 首页' || items[0] === '全站内容目录')) items.shift();
    if (items.length < 2) {
      var dirs = page.r === '/' ? [] : page.r.split('/').slice(0, -1);
      if (dirs.length) return dirs.slice(-3);
      if (!items.length) items = page.bc.slice();
    }
    return items.length ? items.slice(-3) : [page.r === '/' ? '首页' : page.r];
  }

  function setActiveResult(i) {
    var items = ui.results.querySelectorAll('.qf-search-item');
    if (activeResult >= 0 && items[activeResult]) items[activeResult].classList.remove('is-active');
    activeResult = i;
    var item = items[i];
    if (!item) return;
    item.classList.add('is-active');
    item.scrollIntoView({ block: 'nearest' });
  }

  // ---------------------------------------------------------------------------
  // 跳转、定位与高亮
  function openResult(result) {
    var page = result.page;
    var target = {
      route: normRoute(page.r),
      hIdx: result.best && page.s[result.best.si] ? page.s[result.best.si].i : -1,
      terms: lastTerms.slice(),
      trail: page.bp || [],
    };
    if (window.matchMedia('(max-width: 1199px)').matches) closePanel(false);
    if (readHash().route === target.route) {
      applyTarget(target);
      return;
    }
    pending = target;
    location.hash = '#' + hashRoute(page.r);
  }

  function findArticle() {
    return (
      document.querySelector('main > .content > article.markdown-section') ||
      document.querySelector('.markdown-section')
    );
  }

  function buildPattern(terms) {
    if (!terms || !terms.length) return null;
    var sorted = terms.slice().sort(function (a, b) { return b.length - a.length; });
    try {
      return new RegExp('(' + sorted.map(escapeReg).join('|') + ')', 'giu');
    } catch (e) {
      return null;
    }
  }

  function highlight(article, terms) {
    var pattern = buildPattern(terms);
    var marks = [];
    if (!pattern) return marks;
    var walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        var value = node.nodeValue;
        if (!value || !value.trim()) return NodeFilter.FILTER_REJECT;
        var parent = node.parentElement;
        if (!parent || parent.closest('script, style, svg, textarea, .katex, .anchor, .breadcrumb-nav, .page-toc, mark')) {
          return NodeFilter.FILTER_REJECT;
        }
        pattern.lastIndex = 0;
        return pattern.test(value) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    var nodes = [];
    var node;
    while ((node = walker.nextNode())) nodes.push(node);

    for (var n = 0; n < nodes.length && marks.length < MAX_MARKS; n++) {
      var textNode = nodes[n];
      var text = textNode.nodeValue;
      var re = new RegExp(pattern.source, 'giu');
      var fragment = document.createDocumentFragment();
      var last = 0;
      var match;
      while ((match = re.exec(text)) && marks.length < MAX_MARKS) {
        if (!match[0]) {
          re.lastIndex++;
          continue;
        }
        if (match.index > last) fragment.append(document.createTextNode(text.slice(last, match.index)));
        var mark = document.createElement('mark');
        mark.className = 'qf-hit';
        mark.textContent = match[0];
        fragment.append(mark);
        marks.push(mark);
        last = match.index + match[0].length;
      }
      if (last < text.length) fragment.append(document.createTextNode(text.slice(last)));
      textNode.parentNode.replaceChild(fragment, textNode);
    }
    return marks;
  }

  function clearMarks(article) {
    var marks = article.querySelectorAll('mark.qf-hit, mark.qf-hit-first');
    for (var i = 0; i < marks.length; i++) {
      var mark = marks[i];
      mark.classList.remove('qf-hit-first');
      if (mark.parentNode) mark.parentNode.replaceChild(document.createTextNode(mark.textContent), mark);
    }
  }

  function scrollToY(top) {
    window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
  }

  function applyTarget(target) {
    var article = findArticle();
    if (!article) return;
    clearMarks(article);
    var headings = article.querySelectorAll('h1, h2, h3, h4, h5, h6');
    var heading = target.hIdx >= 0 ? headings[target.hIdx] : null;
    if (!heading && target.h) {
      for (var i = 0; i < headings.length; i++) {
        if (headings[i].textContent.trim() === target.h) {
          heading = headings[i];
          break;
        }
      }
    }
    var marks = highlight(article, target.terms);
    var first = null;
    if (marks.length) {
      if (heading) {
        for (var k = 0; k < marks.length; k++) {
          if (heading.compareDocumentPosition(marks[k]) & Node.DOCUMENT_POSITION_FOLLOWING) {
            first = marks[k];
            break;
          }
        }
      } else {
        first = marks[0];
      }
    }
    var anchor = first || heading || marks[0];
    var top = 0;
    if (anchor) {
      if (first) first.classList.add('qf-hit-first');
      top = anchor.getBoundingClientRect().top + window.scrollY - SCROLL_OFFSET;
      scrollToY(top);
    }
    // Docsify 的 auto2top 可能在 doneEach 之后把页面拉回顶部：如果仍停在顶部则再定位一次。
    if (top > 4) {
      setTimeout(function () {
        if (window.scrollY < 4 && anchor && document.contains(anchor)) scrollToY(top);
      }, 120);
    }
    if (heading && heading.id) {
      var query = ['id=' + encodeURIComponent(heading.id)];
      if (target.terms.length) query.push('q=' + encodeURIComponent(target.terms.join(' ')));
      var route = location.hash.replace(/^#/, '').split('?')[0];
      try {
        history.replaceState(null, '', location.pathname + location.search + '#' + route + '?' + query.join('&'));
      } catch (e) {}
    }
    revealSidebar(target.route, target.trail);
  }

  function sidebarLinkFor(route) {
    var links = document.querySelectorAll('.sidebar-nav a');
    // 左侧目录链接：页面为 #/路径，目录首页为 #/目录/ 或 #/目录/README；统一归一后比较。
    var base = route === '/' ? '' : route;
    var candidates = [normRoute(base), normRoute(base + '/')];
    for (var i = 0; i < links.length; i++) {
      var href = links[i].getAttribute('href') || '';
      if (href.charAt(0) !== '#') continue;
      var target = normRoute(safeDecode(href.slice(1).split('?')[0]));
      for (var k = 0; k < candidates.length; k++) {
        if (target === candidates[k]) return links[i];
      }
    }
    return null;
  }

  function revealSidebar(route, trail) {
    var sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;
    var link = sidebarLinkFor(route);
    // 左侧目录只列出主要入口：当前页面没有条目时，高亮最近一级存在的上级目录。
    if (!link && trail && trail.length) {
      for (var t = trail.length - 1; t >= 0 && !link; t--) {
        var trailRoute = String(trail[t] || '').split('?')[0];
        // 跳过首页与“全站内容目录”根节点，避免高亮到与当前章节无关的入口。
        if (!trailRoute || trailRoute === '/' || /05-站点维护\/01-内容目录\/?$/i.test(trailRoute)) continue;
        link = sidebarLinkFor(normRoute(trailRoute));
      }
    }
    if (!link) return;
    var previous = sidebar.querySelectorAll('li.active');
    for (var i = 0; i < previous.length; i++) previous[i].classList.remove('active');
    var item = link.closest('li');
    if (item) item.classList.add('active');
    link.setAttribute('aria-current', 'page');
    var parent = item ? item.parentElement ? item.parentElement.closest('li') : null : null;
    while (parent) {
      parent.classList.remove('sidebar-group-collapsed');
      parent.classList.remove('collapse');
      var toggle = parent.querySelector(':scope > .sidebar-group-toggle');
      if (toggle) toggle.setAttribute('aria-expanded', 'true');
      var sublist = parent.querySelector(':scope > ul');
      if (sublist && sublist.hasAttribute('aria-hidden')) sublist.setAttribute('aria-hidden', 'false');
      parent = parent.parentElement ? parent.parentElement.closest('li') : null;
    }
    link.scrollIntoView({ block: 'nearest' });
  }

  function recordRecent(route) {
    var list = readStore(RECENT_KEY, []);
    list = list.filter(function (item) { return normRoute(item.r) !== route; });
    list.unshift({ r: route });
    writeStore(RECENT_KEY, list.slice(0, 8));
  }

  function onRendered() {
    var route = readHash().route;
    recordRecent(route);
    if (pending && pending.route === route) {
      var target = pending;
      pending = null;
      setTimeout(function () { applyTarget(target); }, 0);
      return;
    }
    if (initialLoad) {
      initialLoad = false;
      var query = readHash().query;
      if (query.search) {
        openPanel();
        ui.input.value = safeDecode(query.search);
        renderCurrent();
        return;
      }
      if (query.q) {
        var terms = parseQuery(safeDecode(query.q));
        if (terms.length) setTimeout(function () { applyTarget({ route: route, hIdx: -1, terms: terms }); }, 0);
      }
    }
  }

  function searchPlugin(hook) {
    hook.doneEach(onRendered);
  }

  document.addEventListener('keydown', function (event) {
    if (!ui) return;
    if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 'k') {
      event.preventDefault();
      if (ui.panel.hidden) openPanel();
      else closePanel();
      return;
    }
    if (event.key === 'Escape' && !ui.panel.hidden && document.activeElement !== ui.input) {
      closePanel();
    }
  });

  function init() {
    buildUi();
    // 页面加载后在空闲时预热索引：已缓存（IndexedDB）时只是读取，未缓存时提前抓取，
    // 避免用户第一次打开搜索时等待。面板未打开时不更新界面。
    var warm = function () { setTimeout(function () { ensureIndex(); }, 1500); };
    if (document.readyState === 'complete') warm();
    else window.addEventListener('load', warm, { once: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.$docsify = window.$docsify || {};
  window.$docsify.plugins = [].concat(window.$docsify.plugins || [], searchPlugin);
})();
