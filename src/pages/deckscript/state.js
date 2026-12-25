// 2026-12-25 阶段 B（DeckScript）：页面状态与通用工具。
// 生成器在服务端运行（js/deckscript-generate.js，零依赖 UMD），页面只负责收集输入、预览与保存。
export const S = {
  tab: 'editor',
  // 工作目录
  dirInfo: null,            // GET /api/config/deckscript-dir：{configured, root, defaultRoot, exists, isDefault}
  treeRoot: '',             // 当前文件树的绝对根（默认目录或临时打开的目录）
  dirMode: 'root',          // 'root' = 设置中的“面向对象脚本工作目录”；'temp' = 本次“打开”的目录（不写配置）
  treeData: [],
  treeStats: null,
  selected: new Map(),      // rel -> {type:'file'|'dir', name, path, size?}
  // 场景库
  scenarios: [],
  config: { groups: [], tags: [], sources: [], display: { showDisabled: false, perRow: 3 } },
  collapsed: new Set(),
  editing: null,            // 编辑弹窗 {mode:'edit'|'create'|'duplicate', id}
  // 脚本编辑
  scenarioId: '',           // '' = 自定义
  srcSel: new Map(),        // rel -> {on:boolean, mode:'auto'|'embed'|'reference'}
  policyOv: {},             // key -> string（仅勾选“覆盖”时存在）
  // 预览
  preview: null,            // 最近一次 dryRun 结果
  previewIdx: 0,
  lastOutDir: '',
  lastFiles: []
};
export const POLICY_FIELDS = [
  { key: 'questions', label: '关键问题', hint: 'c 必须能回答的问题（每行一项）' },
  { key: 'narrative', label: '主线骨架', hint: '按顺序的组织步骤（每行一步）' },
  { key: 'focus', label: '焦点议题', hint: '要展开、强化为亮点的内容' },
  { key: 'condense', label: '压缩为一句', hint: '仍要保留、但只需一句带过的内容' },
  { key: 'omit', label: '默认忽略', hint: '本次不需要出现的内容' },
  { key: 'keep', label: '必须保留的信息', hint: '即使被压缩/忽略也不能丢掉的事实、数字、来源' },
  { key: 'evidence', label: '证据偏好', hint: '引用 a 中哪些证据：数据、案例、文献……' },
  { key: 'highlight', label: '亮点手法', hint: '如何让亮点更突出：对比、案例、现场演示……' }
];
export const SOURCE_IDS = ['builtin', 'builtin-modified', 'custom', 'missing'];
export const DEFAULT_SOURCE_LABEL = { builtin: '内置', 'builtin-modified': '内置·已修改', custom: '自定义', missing: '文件缺失' };
export const EMBED_EXTS = ['.md', '.markdown', '.txt', '.html', '.htm'];

export function $(id) { return document.getElementById(id); }
export function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
let toastTimer = null;
export function toast(msg, ms) {
  const el = $('toastMsg');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2600);
}
export function setStatus(msg, isErr) {
  const el = $('dsStatus');
  if (!el) return;
  el.title = msg || '';
  el.classList.toggle('is-err', !!isErr);
  // 临时消息用独立的行，不覆盖统计
  let m = $('dsStatusMsg');
  if (!m) {
    m = document.createElement('span');
    m.id = 'dsStatusMsg';
    m.className = 'ds-status-msg';
    el.appendChild(m);
  }
  m.textContent = msg || '';
  m.classList.toggle('is-err', !!isErr);
}
const IN_FRAME = window.self !== window.top;
export function postToParent(msg) {
  if (!IN_FRAME) return false;
  try { window.parent.postMessage(msg, '*'); return true; } catch (_) { return false; }
}
export async function readJson(url, init) {
  const res = await fetch(url, Object.assign({ cache: 'no-store' }, init || {}));
  let data = null;
  try { data = await res.json(); } catch (_) { data = null; }
  if (!res.ok) throw new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
  return data;
}
export async function postJson(url, body, headers) {
  const res = await fetch(url, {
    method: 'POST', cache: 'no-store',
    headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}),
    body: JSON.stringify(body == null ? {} : body)
  });
  let data = null;
  try { data = await res.json(); } catch (_) { data = null; }
  if (!res.ok) { const e = new Error((data && (data.message || data.error)) || ('HTTP ' + res.status)); e.status = res.status; throw e; }
  return data;
}
export function splitList(text) { return String(text || '').split(/[,，、;；\n]+/).map(s => s.trim()).filter(Boolean); }
export function splitLines(text) { return String(text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean); }
export function fmtSize(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}
export function extOf(name) { const m = /\.([a-z0-9]+)$/i.exec(String(name || '')); return m ? '.' + m[1].toLowerCase() : ''; }
export function baseName(p) { return String(p || '').split(/[\\/]/).filter(Boolean).pop() || ''; }
export function joinRel(a, b) { return a ? a + '/' + b : b; }
export function sourceLabel(id) { const s = (S.config.sources || []).find(x => x.id === id); return (s && s.name) || DEFAULT_SOURCE_LABEL[id] || id; }
export function currentScenario() { return S.scenarios.find(s => s.id === S.scenarioId) || null; }
export function formatStampDate(name) {
  const m = /-(\d{8})-(\d{6})(?:-\d+)?\.md$/.exec(String(name || ''));
  return m ? (m[1].slice(0, 4) + '-' + m[1].slice(4, 6) + '-' + m[1].slice(6, 8) + ' ' + m[2].slice(0, 2) + ':' + m[2].slice(2, 4) + ':' + m[2].slice(4, 6)) : '';
}
export function copyText(text, okMsg) {
  const done = () => toast(okMsg || '已复制');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    return;
  }
  fallbackCopy(text, done);
}
function fallbackCopy(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); done(); } catch (_) { toast('复制失败，请手动复制'); }
  ta.remove();
}
