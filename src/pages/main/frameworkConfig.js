// 2026-12-24 D5-A：设置 → 配置 → 框架分组&标签（位于“Library分组&标签”上方，样式一致）。
// 四个子页签：框架分组（名称 + 标签关键字 + 框架 ID）、框架标签、框架来源（固定 4 个 id，只能改名/排序）、卡片显示。
// 保存写 vcsop/frameworks/framework-config.json（POST /api/frameworks/config，服务端规范化 + 自动备份）；
// 只影响“框架”页的分组/筛选/徽标名称/显示，不改任何 framework.json / meta.json。
// 分组匹配顺序：常用（收藏）→ 各分组按顺序（框架 ID 命中或标签含任一关键字）→ 其他。
import { showToastMsg } from '../../core/ui/toast.js';

const SOURCE_IDS = ['builtin', 'builtin-modified', 'custom', 'missing'];
const DEFAULT_SOURCE_NAME = { builtin: '内置', 'builtin-modified': '内置·已修改', custom: '自定义', missing: '文件缺失' };
function defaultConfig() {
  return {
    schema: 'vcsop-framework-config/1',
    groups: [
      { id: 'general', name: '通用与汇报', tags: ['通用', '汇报', '演示', '方案'], ids: ['generic'] },
      { id: 'research', name: '研究', tags: ['研究', '学术', '论文', '文献', '阅读', '科研'], ids: ['academic-research', 'paper-reading', 'book-reading'] }
    ],
    tags: ['通用', '汇报', '项目', '方案', '学术研究', '研究设计', '开题', '论文', '研究方法', '文献阅读', '论文拆解', '文献综述', '批判性阅读', '书籍拆解', '读书笔记', '理论框架', '读书报告'],
    sources: SOURCE_IDS.map(id => ({ id, name: DEFAULT_SOURCE_NAME[id] })),
    display: { showDisabled: false, perRow: 3, previewWidth: 40 }
  };
}
const NOTE = {
  group: '分组顺序即页面显示顺序；“常用”（收藏）固定在最前，“其他”固定兜底在最后。框架 ID 命中或标签包含任一关键字即归入该分组。',
  tag: '框架标签用于“编辑卡片信息”弹窗的标签下拉与框架页筛选；名称是唯一值，顺序即下拉顺序。',
  source: '框架来源自动推断：framework.json 与内置种子校验值一致 = 内置；有改动 = 内置·已修改；seed.json 中不存在 = 自定义。这里只能改名与排序。',
  display: '作用于工具栏“框架”页：是否默认显示已停用框架、每行列数、右侧预览区初始宽度。',
  dirty: '有未保存的修改，点击“保存配置”写入 vcsop/frameworks/framework-config.json（自动备份）。'
};

let cfg = null;
let active = 'group';
let dirty = false;
let loaded = false;
let counts = { group: {}, tag: {} };

const $ = id => document.getElementById(id);
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function splitList(t) { return String(t || '').split(/[,，、;；\n]+/).map(s => s.trim()).filter(Boolean); }
function setDirty(v) {
  dirty = v;
  const note = $('fwCfgNote');
  if (note) { note.textContent = dirty ? NOTE.dirty : NOTE[active]; note.classList.toggle('dirty', !!dirty); }
}
async function getJson(url) { const r = await fetch(url, { cache: 'no-store' }); return r.json().catch(() => ({})); }
async function postJson(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}

function render() {
  document.querySelectorAll('#fwCfgSubtabs .settings-subtab').forEach(b => b.classList.toggle('active', b.getAttribute('data-kind') === active));
  $('fwCfgList').style.display = active === 'display' ? 'none' : '';
  $('fwCfgDisplay').style.display = active === 'display' ? '' : 'none';
  $('fwCfgAddBtn').style.display = active === 'group' || active === 'tag' ? '' : 'none';
  if (!cfg) return;
  if (active === 'display') {
    $('fwCfgShowDisabled').checked = cfg.display.showDisabled === true;
    $('fwCfgPerRow').value = String(cfg.display.perRow || 3);
    $('fwCfgPreviewWidth').value = String(cfg.display.previewWidth || 40);
    $('fwCfgPreviewWidthText').textContent = (cfg.display.previewWidth || 40) + '%';
  } else renderList();
  if (!dirty) setDirty(false);
}

function usageText(kind, row) {
  if (kind === 'group') { const n = counts.group[row.id] || 0; return n ? n + ' 个框架' : '无框架'; }
  if (kind === 'tag') { const n = counts.tag[row.name] || 0; return n ? n + ' 个框架' : '未使用'; }
  if (kind === 'source') { const n = counts.source[row.id] || 0; return n ? n + ' 个框架' : '未使用'; }
  return '';
}
function actBtns(i, canDel) {
  return '<button type="button" class="settings-btn libcfg-act" data-act="up" data-idx="' + i + '" title="上移">↑</button>' +
    '<button type="button" class="settings-btn libcfg-act" data-act="down" data-idx="' + i + '" title="下移">↓</button>' +
    (canDel ? '<button type="button" class="settings-btn libcfg-act libcfg-del" data-act="del" data-idx="' + i + '" title="删除">×</button>' : '');
}
function renderList() {
  const el = $('fwCfgList');
  let html = '';
  if (active === 'group') {
    if (!cfg.groups.length) html = '<div class="libcfg-empty">暂无分组；不配置时全部框架显示在“其他”。点“新增”添加。</div>';
    cfg.groups.forEach((g, i) => {
      html += '<div class="fwcfg-row fwcfg-row-group" data-idx="' + i + '">' +
        '<span class="libcfg-ord">' + (i + 1) + '</span>' +
        '<input type="text" class="libcfg-name fwcfg-name" data-field="name" data-idx="' + i + '" value="' + esc(g.name) + '" placeholder="分组名称" title="分组 ID：' + esc(g.id) + '（显示在框架页分组标题）">' +
        '<input type="text" class="fwcfg-input" data-field="tags" data-idx="' + i + '" value="' + esc(g.tags.join('，')) + '" placeholder="标签关键字，逗号分隔" title="标签包含任一关键字即归入本组">' +
        '<input type="text" class="fwcfg-input fwcfg-input-sm" data-field="ids" data-idx="' + i + '" value="' + esc(g.ids.join('，')) + '" placeholder="框架 ID，逗号分隔" title="框架 ID 命中即归入本组">' +
        '<span class="libcfg-usage' + (counts.group[g.id] ? ' has-use' : '') + '">' + esc(usageText('group', g)) + '</span>' + actBtns(i, true) + '</div>';
    });
  } else if (active === 'tag') {
    if (!cfg.tags.length) html = '<div class="libcfg-empty">暂无标签，点“新增”添加。</div>';
    cfg.tags.forEach((t, i) => {
      html += '<div class="libcfg-row" data-idx="' + i + '"><span class="libcfg-ord">' + (i + 1) + '</span>' +
        '<input type="text" class="libcfg-name fwcfg-name" data-field="name" data-idx="' + i + '" value="' + esc(t) + '" placeholder="新标签">' +
        '<span class="libcfg-usage' + (counts.tag[t] ? ' has-use' : '') + '">' + esc(usageText('tag', { name: t })) + '</span>' + actBtns(i, true) + '</div>';
    });
  } else if (active === 'source') {
    cfg.sources.forEach((s, i) => {
      html += '<div class="libcfg-row" data-idx="' + i + '"><span class="libcfg-ord">' + (i + 1) + '</span>' +
        '<input type="text" class="libcfg-name fwcfg-name" data-field="name" data-idx="' + i + '" value="' + esc(s.name) + '" placeholder="' + esc(DEFAULT_SOURCE_NAME[s.id]) + '">' +
        '<span class="libcfg-id">' + esc(s.id) + '</span>' +
        '<span class="libcfg-usage' + (counts.source[s.id] ? ' has-use' : '') + '">' + esc(usageText('source', s)) + '</span>' + actBtns(i, false) + '</div>';
    });
  }
  el.innerHTML = html;
}

function activeList() { return active === 'group' ? cfg.groups : active === 'tag' ? cfg.tags : cfg.sources; }
function onAct(btn) {
  const act = btn.getAttribute('data-act');
  const i = parseInt(btn.getAttribute('data-idx'), 10);
  const list = activeList();
  if (act === 'del') {
    const row = list[i];
    if (active === 'group' && window.confirm('删除分组「' + row.name + '」？该组框架将按后续分组规则归入其他分组。\n（只改 framework-config.json，不改框架文件；保存后生效）')) { list.splice(i, 1); setDirty(true); renderList(); }
    else if (active === 'tag' && window.confirm('删除标签「' + row + '」？\n（只改框架标签下拉，不改任何框架文件；已使用该标签的框架卡片不受影响，保存后生效）')) { list.splice(i, 1); setDirty(true); renderList(); }
    return;
  }
  if (act === 'up' || act === 'down') {
    const j = act === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return;
    const t = list[i]; list[i] = list[j]; list[j] = t;
    setDirty(true); renderList();
  }
}
function onInput(e) {
  const inp = e.target;
  if (!inp || !inp.getAttribute || !inp.getAttribute('data-field')) return;
  if (!$('fwCfgList').contains(inp)) return;
  const i = parseInt(inp.getAttribute('data-idx'), 10), f = inp.getAttribute('data-field');
  if (active === 'group') { const g = cfg.groups[i]; if (g) g[f] = f === 'name' ? inp.value : splitList(inp.value); }
  else if (active === 'tag') { if (cfg.tags[i] !== undefined) cfg.tags[i] = inp.value; }
  else if (active === 'source') { const s = cfg.sources[i]; if (s) s.name = inp.value; }
  setDirty(true);
}
function onDisplayChange() {
  cfg.display = { showDisabled: $('fwCfgShowDisabled').checked, perRow: Number($('fwCfgPerRow').value), previewWidth: Number($('fwCfgPreviewWidth').value) };
  $('fwCfgPreviewWidthText').textContent = cfg.display.previewWidth + '%';
  setDirty(true);
}
function addRow() {
  if (active === 'group') {
    let n = 1; const names = cfg.groups.map(g => g.name);
    while (names.includes('分组' + n)) n++;
    cfg.groups.push({ id: 'group-' + Date.now().toString(36), name: '分组' + n, tags: [], ids: [] });
  } else if (active === 'tag') {
    let n = 1;
    while (cfg.tags.includes('新标签' + n)) n++;
    cfg.tags.push('新标签' + n);
  } else return;
  setDirty(true); renderList();
  const inputs = $('fwCfgList').querySelectorAll('.fwcfg-name');
  if (inputs.length) { const last = inputs[inputs.length - 1]; last.focus(); last.select(); }
}

async function save() {
  if (!cfg) return;
  const groups = cfg.groups.map(g => ({ id: g.id, name: String(g.name || '').trim(), tags: g.tags.slice(), ids: g.ids.slice() }));
  const tags = cfg.tags.map(t => String(t || '').trim());
  const sources = cfg.sources.map(s => ({ id: s.id, name: String(s.name || '').trim() || DEFAULT_SOURCE_NAME[s.id] }));
  if (groups.some(g => !g.name)) { showToastMsg('框架分组名称不能为空'); return; }
  if (new Set(groups.map(g => g.name)).size !== groups.length) { showToastMsg('框架分组名称重复'); return; }
  if (tags.some(t => !t)) { showToastMsg('框架标签不能为空'); return; }
  if (new Set(tags).size !== tags.length) { showToastMsg('框架标签重复'); return; }
  const btn = $('fwCfgSaveBtn'); btn.disabled = true; btn.textContent = '保存中...';
  try {
    const body = { schema: 'vcsop-framework-config/1', groups: groups.map(g => ({ id: g.id, name: g.name, tags: g.tags, ids: g.ids })), tags, sources, display: cfg.display };
    const res = await postJson('/api/frameworks/config', { config: body });
    cfg = res.config;
    setDirty(false); render();
    showToastMsg('框架分组&标签已保存：vcsop/frameworks/framework-config.json');
    const f = $('frameworksIframe');
    if (f && f.getAttribute('src') && f.contentWindow) { try { f.contentWindow.postMessage({ type: 'FRAMEWORK_CONFIG_UPDATED' }, '*'); } catch (_) { /* ignore */ } }
  } catch (e) { showToastMsg('框架配置保存失败：' + (e.message || e)); }
  finally { btn.disabled = false; btn.textContent = '保存配置'; }
}
async function resetDefault() {
  if (!window.confirm('恢复默认：框架分组、框架标签、来源名称与卡片显示全部重置为内置默认值（保存后写入 framework-config.json，自动备份；不改框架文件）？')) return;
  try {
    const res = await postJson('/api/frameworks/config', { config: defaultConfig() });
    cfg = res.config; setDirty(false); render(); showToastMsg('已恢复默认框架分组&标签');
  } catch (e) { showToastMsg('恢复失败：' + (e.message || e)); }
}

async function computeCounts() {
  counts = { group: {}, tag: {}, source: {} };
  try {
    const meta = await getJson('/api/frameworks/meta');
    (meta.frameworks || []).forEach(f => {
      counts.source[f.source] = (counts.source[f.source] || 0) + 1;
      (f.tags || []).forEach(t => { counts.tag[t] = (counts.tag[t] || 0) + 1; });
      let gid = '';
      for (const g of cfg.groups) { if ((g.ids || []).includes(f.id) || (g.tags || []).some(k => (f.tags || []).includes(k))) { gid = g.id; break; } }
      if (gid) counts.group[gid] = (counts.group[gid] || 0) + 1;
    });
  } catch (_) { /* 计数失败不影响配置编辑 */ }
}
export async function reloadFrameworkConfig() {
  if (!loaded) return initFrameworkConfig();
  if (dirty) return;
  await load();
}
async function load() {
  try {
    const res = await getJson('/api/frameworks/config?_=' + Date.now());
    cfg = res.config || defaultConfig();
    await computeCounts();
    setDirty(false); render();
  } catch (e) { if ($('fwCfgList')) $('fwCfgList').innerHTML = '<div class="libcfg-empty">配置加载失败：' + esc(e.message) + '</div>'; }
}
export function initFrameworkConfig() {
  const root = $('settingsFrameworkConfig');
  if (!root) return;
  loaded = true;
  if (!cfg) $('fwCfgList').innerHTML = '<div class="libcfg-empty">加载中...</div>';
  load();
}

// 事件委托：与 libraryConfig 一致，document 捕获阶段处理（设置面板重绘不影响）
document.addEventListener('click', e => {
  const t = e.target;
  if (!t || !t.closest) return;
  const sub = t.closest('#fwCfgSubtabs .settings-subtab');
  if (sub) { active = sub.getAttribute('data-kind'); render(); return; }
  if (t.closest('#fwCfgAddBtn')) { addRow(); return; }
  if (t.closest('#fwCfgSaveBtn')) { save(); return; }
  if (t.closest('#fwCfgResetBtn')) { resetDefault(); return; }
  const btn = t.closest('#fwCfgList button[data-act]');
  if (btn) { onAct(btn); return; }
}, true);
document.addEventListener('input', e => { const t = e.target; if (t && t.closest && t.closest('#fwCfgDisplay')) onDisplayChange(); else onInput(e); }, true);
document.addEventListener('change', e => { const t = e.target; if (t && t.closest && t.closest('#fwCfgDisplay')) onDisplayChange(); }, true);
