// 2026-12-25 阶段 C（Slide）：页面状态与通用工具（编译在服务端 js/slide-store.js，页面只收集输入、展示诊断、生成与预览）。
export const S = {
  tab: 'config',
  dirInfo: null,            // GET /api/config/deckscript-dir：{configured, root, defaultRoot, exists, isDefault}（默认输入目录 = 阶段 B 输出目录）
  treeRoot: '',
  dirMode: 'root',          // 'root' = 设置中的“面向对象脚本工作目录”；'temp' = 本次“打开”的目录（不写配置）
  treeData: [],
  selected: null,           // {path, name, abs, size, type:'file'}
  templates: [],
  templateId: '',
  parse: null,              // 最近一次解析结果 {ok, diagnostics, slide, meta, stats, source}
  edited: null,             // 用户在“编辑 JSON”中修改后的 slide（生成时优先使用）
  jsonOpen: false,
  slideDir: '',
  cards: [],
  lastGeneratedId: '',
  // 2026-12-27 第 7 批（C-4 C）：字段抽屉保存 / 重置后刷新库列表（index.js 里赋值 loadLibrary）
  reloadLibrary: () => Promise.resolve(),
  fd: null                  // 字段编辑抽屉状态（fields.js）
};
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
  const el = $('slStatus');
  if (!el) return;
  el.title = msg || '';
  el.classList.toggle('is-err', !!isErr);
  let m = $('slStatusMsg');
  if (!m) {
    m = document.createElement('span');
    m.id = 'slStatusMsg';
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
export function fmtSize(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}
export function extOf(name) { const m = /\.([a-z0-9]+)$/i.exec(String(name || '')); return m ? '.' + m[1].toLowerCase() : ''; }
export function baseName(p) { return String(p || '').split(/[\\/]/).filter(Boolean).pop() || ''; }
export function joinRel(a, b) { return a ? a + '/' + b : b; }
export const MD_EXTS = ['.md', '.markdown', '.txt', '.mdown', '.mkd'];
export function isMd(name) { return MD_EXTS.includes(extOf(name)); }
export function fmtTime(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return String(iso || '');
  const p = n => (n < 10 ? '0' : '') + n;
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
export function templateName(id) { const t = S.templates.find(x => x.id === id); return (t && t.name) || id || '-'; }
// 2026-12-27（M3）：来源模型 = c 文末“附录 D：生成信息”（js/slide-c.js parseGenerationInfo → manifest.generation）。
// 配置页诊断与 SlideLibrary 卡片 chip 共用；完整说明用多行文本，Toast 样式在 slide.css 里改为 pre-line。
export function fmtShortTime(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return String(iso || '');
  const p = n => (n < 10 ? '0' : '') + n;
  return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
export function genLabel(g) {
  if (!g) return '未标注';
  if (g.actual) return g.actual;
  // 2026-12-28 第 11 批（4C）：VCSOP 不再有“目标模型”；旧 c 附录 D 里的“指定模型”只在没有实际模型时作旧记录附注
  if (g.specified) return g.specified + '（旧记录“指定模型”）';
  return '未填写';
}
export function genTip(g) {
  if (!g) return '来源模型：c 文末没有“附录 D：生成信息”（生成时未追溯模型；旧交付物也如此）';
  const L = ['来源模型（c 文末“附录 D：生成信息”）'];
  L.push('实际模型：' + (g.actual || '未填写'));
  if (g.specified) L.push('指定模型（旧版提示词残留，1.0.34 起不再写入）：' + g.specified);
  if (g.date) L.push('生成日期：' + g.date);
  if (g.toolVersion) L.push('提示词由 VCSOP ' + g.toolVersion + ' 生成于 ' + (g.generatedAt || '未知时间'));
  if (g.promptFile) L.push('提示词：' + g.promptFile);
  if (g.upstream && g.upstream !== '无') L.push('上游：' + g.upstream);
  return L.join('\n');
}
