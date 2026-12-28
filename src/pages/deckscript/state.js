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
  // 2026-12-28 第 11 批（2A）：16 项统一覆盖；key -> string（仅勾选“覆盖”时存在；空字符串 = 本次“无”，不回退场景值）
  policyOv: {},
  policyCollapsed: new Set(), // 内容策略三组标题的折叠状态（只记在页面上，不落盘）
  // 预览
  preview: null,            // 最近一次 dryRun 结果
  previewIdx: 0,
  lastOutDir: '',
  lastFiles: []
};
// 2026-12-28 第 11 批（2A）：内容策略 16 项，三组（受众与目的 4 / 裁剪策略 6 / 要求与自检 6）。
// 场景库字段与页面覆盖一一对应：不勾“覆盖”= 场景默认；勾上 = 本次覆盖（留空 = 本次“无”）。type: text = 单行，list = 每行一项。
// 键与短标签须与 js/deckscript-generate.js 的 POLICY_KEYS / OV_LABELS 一致（test/deckscript-config.test.js 检查）。
export const OV_LABELS = { audience: '受众', concerns: '关注点', purpose: '目的', outcome: '期望结果', narrative: '主线骨架', focus: '焦点议题',
  condense: '压缩为一句', omit: '默认忽略', keep: '必须保留', addendum: '补充说明', mustInclude: '必须包含', mustExclude: '必须排除',
  questions: '关键问题', evidence: '证据', highlight: '亮点手法', checks: '自检清单' };
export const POLICY_GROUPS = [
  { id: 'aud', label: '受众与目的', hint: '写给谁 / 讲给谁、要达成什么', fields: [
    { key: 'audience', label: '受众', type: 'text', hint: '描述面向谁做这次内容' },
    { key: 'concerns', label: '关注点', type: 'list', hint: '受众最关心什么（每行一项）' },
    { key: 'purpose', label: '目的', type: 'text', hint: '这次内容要达到的目的' },
    { key: 'outcome', label: '期望结果', type: 'text', hint: '听完 / 看完后对方会怎样' }
  ] },
  { id: 'trim', label: '裁剪策略', hint: '保留什么、压缩什么、删掉什么', fields: [
    { key: 'narrative', label: '主线骨架', type: 'list', hint: '按顺序的组织步骤（每行一步）' },
    { key: 'focus', label: '焦点议题', type: 'list', hint: '要展开、强化为亮点的内容' },
    { key: 'condense', label: '压缩为一句', type: 'list', hint: '仍要保留、但只需一句带过的内容' },
    { key: 'omit', label: '默认忽略', type: 'list', hint: '本次不需要出现的内容' },
    { key: 'keep', label: '必须保留的信息', type: 'list', hint: '即使被压缩 / 忽略也不能丢的事实、数字、来源' },
    { key: 'addendum', label: '补充说明', type: 'text', hint: '这场要强调什么、补哪些案例或数据（场景库不含此项）' }
  ] },
  { id: 'req', label: '要求与自检', hint: '必须做到与不允许的内容', fields: [
    { key: 'mustInclude', label: '必须包含', type: 'list', hint: '章节名 / 议题 / 关键词（每行一项，不按逗号拆）' },
    { key: 'mustExclude', label: '必须排除', type: 'list', hint: '章节名 / 议题 / 关键词（每行一项）' },
    { key: 'questions', label: '关键问题', type: 'list', hint: 'c 必须能回答的问题' },
    { key: 'evidence', label: '证据', type: 'list', hint: '引用 a 中哪些证据：数据、案例、文献……' },
    { key: 'highlight', label: '亮点手法', type: 'list', hint: '如何让亮点更突出：对比、案例、现场演示……' },
    { key: 'checks', label: '自检清单', type: 'list', hint: '写进 b 第 7 节的自检条目' }
  ] }
];
export const POLICY_FIELDS = POLICY_GROUPS.flatMap(g => g.fields.map(f => Object.assign({ group: g.id, groupLabel: g.label }, f)));
// 场景库里的默认值：受众 / 关注点 / 目的 / 期望结果在嵌套对象里；补充说明不在场景库中（null = 无场景默认）
export function scenarioDefault(sc, key) {
  if (!sc) return null;
  if (key === 'audience') return sc.audience && sc.audience.roles || '';
  if (key === 'concerns') return (sc.audience && sc.audience.concerns) || [];
  if (key === 'purpose') return (sc.purpose && sc.purpose.goal) || '';
  if (key === 'outcome') return (sc.purpose && sc.purpose.outcome) || '';
  if (key === 'addendum') return null;
  const v = sc[key];
  return v == null ? '' : v;
}
export const POLICY_TEXT_KEYS = POLICY_FIELDS.filter(f => f.type === 'text').map(f => f.key);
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
// 第 17 批：列表内容按换行取原文，不裁剪空格、不改标点、不去重。
export function splitLines(text) { return String(text || '').replace(/\r\n?/g, '\n').split('\n').filter(Boolean); }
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
