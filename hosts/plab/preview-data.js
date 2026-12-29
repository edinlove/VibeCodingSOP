// 2026-12-26 plab 一期 B：由 vault 文件夹结构生成前端导航数据（qflab scripts/preview_data.py 的 Node 移植）。
// 只读 vault；生成物写到 <数据目录>/vcsop/plab/cache/（R5），index.html 由服务在请求时注入，不落盘。
// 输出：_sidebar.md、navigation.json、course_index.json、sidebar.json、meta.json（含 namespace 与统计）。
// file_times.json 由 dir-index.js 的 GitTimes 写入同一目录。
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('./compat');
const D = require('./dir-index');

const HOME_TITLE = 'Paulolab 首页';
const HOME_HREF = '/plab/'; // qflab 原为 '/'；挂载到 /plab/ 后首页链接指回 plab 站点（R9：首页切换不影响站内“首页”）
const ROW_RE = /^\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/;
const SIDEBAR_RULES_REL = '05-站点维护/_侧栏设置.md';
const INJECT_RE = /(\/\* plab-inject:begin[^\r\n]*\*\/\r?\n)[\s\S]*?(\r?\n[ \t]*\/\* plab-inject:end \*\/)/;

function norm_folder(p) { return C.strip(C.stripChars(C.strip(p), '`')).replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''); }

function read_sidebar_rules(vault) {
  const rules = new Map();
  const bad = [];
  const file = path.join(vault, ...SIDEBAR_RULES_REL.split('/'));
  let text;
  try { text = D.universalNewlines(fs.readFileSync(file, 'utf8')); } catch (_) { return [rules, bad]; }
  let inCode = false;
  let no = 0;
  for (const line of C.splitlines(text)) {
    no++;
    const l = C.lstrip(line);
    if (l.startsWith('```') || l.startsWith('~~~')) { inCode = !inCode; continue; }
    if (inCode || l.startsWith('>')) continue;
    const m = ROW_RE.exec(line);
    if (!m) continue;
    const a = C.strip(m[1]), b = C.strip(m[2]);
    if (Array.from(a).every(ch => '-: '.includes(ch)) || b.includes('---') || b.includes('层级')) continue;
    const n = C.pyInt(b);
    if (n === null) bad.push(no); else rules.set(norm_folder(a), n);
  }
  return [rules, bad];
}

function scan(vault, rules) {
  const build = rel => {
    const d = rel ? path.join(vault, ...rel.split('/')) : vault;
    const node = { path: rel, page: rel ? rules.dir_page(rel) : 'README.md', children: [] };
    let names;
    try { names = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { names = []; }
    const dirs = names.filter(e => e.isDirectory() && rules.visible(e.name)).map(e => e.name).sort((a, b) => C.cmpLists(rules.sort_key(a), rules.sort_key(b)));
    for (const name of dirs) node.children.push(build(rel ? `${rel}/${name}` : name));
    return node;
  };
  return build('');
}
function node_href(node) {
  const p = node.path;
  if (node.page === 'README.md') return p + '/README';
  if (node.page) return `${p}/${node.page.slice(0, -3)}`;
  return p;
}
function sidebar_lines(node, depth, out, groups, rules) {
  for (const child of node.children) {
    const p = child.path;
    const label = rules.display_name(C.basename(p));
    const href = node_href(child);
    out.push(`${'  '.repeat(depth)}- [${label}](${href})`);
    if (rules.is_course(p)) continue; // 课程文件夹：讲次由课程首页/合集目录维护，不在左侧逐条展开
    if (child.children.length) groups.push({ path: p, href, depth: depth + 1 });
    sidebar_lines(child, depth + 1, out, groups, rules);
  }
}
function compute_collapsed(groups, ruleMap) {
  const by_path = new Map(groups.map(g => [g.path, g]));
  const collapsed = [];
  for (const g of groups) {
    let rule = null, hit = '';
    let p = g.path;
    for (;;) {
      if (ruleMap.has(p)) { rule = ruleMap.get(p); hit = p; break; }
      if (!p) break;
      p = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
    }
    let fold;
    if (rule === null) fold = true;
    else if (hit === g.path) fold = rule === 0;
    else fold = (g.depth - by_path.get(hit).depth) > rule;
    if (fold) collapsed.push(g.href);
  }
  const missing = [];
  for (const p of ruleMap.keys()) if (!by_path.has(p)) missing.push(p);
  return [collapsed, missing];
}
// Python os.walk（topdown）：先产出当前目录，再按 dirs 顺序递归；这里排除 '.' 开头的目录（与 preview_data.py 一致）
function walk_vault(vault, sortDirs) {
  const out = [];
  const rec = (abs, rel) => {
    let entries;
    try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch (_) { entries = []; }
    let dirs = entries.filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name);
    if (sortDirs) dirs = dirs.slice().sort(C.cmpCodePoints);
    const files = entries.filter(e => !e.isDirectory()).map(e => e.name);
    out.push({ rel, dirs, files });
    for (const d of dirs) rec(path.join(abs, d), rel ? `${rel}/${d}` : d);
  };
  rec(vault, '');
  return out;
}
function walk_files(node, vault, rules, out) {
  const d = node.path ? path.join(vault, ...node.path.split('/')) : vault;
  let names;
  try { names = fs.readdirSync(d).filter(n => rules.visible_file(n)); } catch (_) { names = []; }
  names.sort((a, b) => {
    const ka = [a !== node.page, rules.sort_key(a)], kb = [b !== node.page, rules.sort_key(b)];
    return C.cmpLists(ka, kb);
  });
  for (const x of names) out.push([node.path, x]);
  for (const c of node.children) walk_files(c, vault, rules, out);
}

// 生成导航数据并写入 cacheDir；返回统计（供 /api/plab/rebuild 与日志）
function generate(vault, cacheDir) {
  const t0 = Date.now();
  const rules = D.createRules(vault);
  fs.mkdirSync(cacheDir, { recursive: true });
  const tree = scan(vault, rules);
  const pages = [];
  walk_files(tree, vault, rules, pages);
  const seen = new Set(pages.map(([f, n]) => f + '\u0000' + n));
  for (const { rel, files } of walk_vault(vault, true)) {
    for (const f of files.slice().sort(C.cmpCodePoints)) {
      if (rules.visible_file(f) && !seen.has(rel + '\u0000' + f)) pages.push([rel, f]);
    }
  }
  const chain_of = folder => {
    const parts = folder ? folder.split('/') : [];
    const res = [{ title: HOME_TITLE, path: '/' }];
    let cur = '';
    for (const p of parts) {
      cur = cur ? `${cur}/${p}` : p;
      const pg = rules.dir_page(cur);
      if (pg) res.push({ title: rules.title_of(path.join(vault, ...cur.split('/'), pg)), path: '/' + rules.page_route(cur, pg) });
    }
    return res;
  };
  const nearest_page = folder => {
    let d = folder;
    for (;;) {
      const pg = d ? rules.dir_page(d) : null;
      if (pg) return '/' + rules.page_route(d, pg);
      if (!d) return '/';
      d = d.includes('/') ? d.slice(0, d.lastIndexOf('/')) : '';
    }
  };
  const records = {};
  const order = ['/'];
  for (const [folder, fname] of pages) {
    const route = rules.page_route(folder, fname);
    if (route in records || !folder) continue;
    const p = path.join(vault, ...folder.split('/'), fname);
    let parent;
    if (rules.dir_page(folder) === fname) {
      const up = folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : '';
      parent = nearest_page(up);
    } else parent = nearest_page(folder);
    records[route] = { title: rules.title_of(p), parent, trail: chain_of(folder).slice(0, -1) };
    order.push('/' + route);
  }
  let virtual = 0;
  for (const { rel, dirs } of walk_vault(vault, true)) {
    for (const name of dirs) {
      const folder = rel ? `${rel}/${name}` : name;
      if (rules.dir_page(folder)) continue;
      const route = rules.virtual_route(folder);
      if (!route || route in records) continue;
      const up = rel;
      records[route] = { title: rules.display_name(name), parent: nearest_page(up), trail: chain_of(up).slice(0, -1) };
      order.push('/' + route);
      virtual++;
    }
  }
  fs.writeFileSync(path.join(cacheDir, 'navigation.json'), JSON.stringify(records, null, 2) + '\n', 'utf8');
  const index = {};
  for (const { rel, files } of walk_vault(vault, false)) {
    if (files.includes(D.COLLECTION)) index[rel] = rules.dir_page(rel) || '';
  }
  fs.writeFileSync(path.join(cacheDir, 'course_index.json'), JSON.stringify(C.sortKeysDeep(index), null, 2) + '\n', 'utf8');
  const lines = [`- [首页](${HOME_HREF})`];
  const groups = [];
  sidebar_lines(tree, 0, lines, groups, rules);
  fs.writeFileSync(path.join(cacheDir, '_sidebar.md'), lines.join('\n') + '\n', 'utf8');
  const [ruleMap, bad] = read_sidebar_rules(vault);
  const [collapsed, missing] = compute_collapsed(groups, ruleMap);
  fs.writeFileSync(path.join(cacheDir, 'sidebar.json'), JSON.stringify({ collapsed }, null, 2) + '\n', 'utf8');
  const ns = C.sha256hex(order.join('\n')).slice(0, 12);
  const meta = {
    builtAt: new Date().toISOString(),
    vault,
    namespace: 'plab-' + ns,
    pages: Object.keys(records).length,
    paths: order.length,
    order,
    virtual,
    courses: Object.keys(index).length,
    sidebarLines: lines.length,
    sidebarRules: ruleMap.size,
    collapsed: collapsed.length,
    ms: 0,
  };
  meta.ms = Date.now() - t0;
  fs.writeFileSync(path.join(cacheDir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');
  return { meta, warnings: { bad, missing } };
}

// 请求 /plab/ 时注入 search.namespace / search.paths 与站点名称（R5：不落盘）
function injectIndex(html, meta, siteName) {
  const name = siteName || 'Paulolab';
  let out = html;
  out = out.replace(/<title>[^<]*<\/title>/, `<title>${C.htmlEscape(name)}</title>`);
  const dj = out.indexOf('window.$docsify');
  if (dj >= 0) {
    const re = /(\n\s*name: )'[^']*'(,)/;
    const m = re.exec(out.slice(dj));
    if (m) {
      const at = dj + m.index;
      out = out.slice(0, at) + m[1] + "'" + String(name).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\n\r\u2028\u2029]/g, ' ') + "'" + m[2] + out.slice(at + m[0].length);
    }
  }
  const order = meta.order || ['/'];
  const match = INJECT_RE.exec(out);
  if (!match) throw new Error('plab/index.html 缺少 plab-inject 标记，无法注入 search.paths');
  const eol = match[1].endsWith('\r\n') ? '\r\n' : '\n';
  const injected = `namespace: '${meta.namespace}',${eol}          paths: [${eol}` +
    order.map(r => `            '${r}',`).join(eol) + eol + '          ],';
  out = out.replace(INJECT_RE, (all, a, b) => a + injected + b);
  return out;
}

module.exports = { generate, injectIndex, read_sidebar_rules, compute_collapsed, scan, sidebar_lines, walk_vault, norm_folder, HOME_TITLE, HOME_HREF, INJECT_RE };
