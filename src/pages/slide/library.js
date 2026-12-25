// 2026-12-25 阶段 C（Slide）：SlideLibrary（参照 Library 工具栏与框架管理卡片）。
// 预览：新标签页打开 /slides/<id>/index.html（纯静态，同一服务、同一端口）；编辑：?edit=1 打开“字段修改”（保存到 data/edits.json）。
import { S, $, esc, toast, readJson, postJson, fmtSize, fmtTime, templateName, setStatus } from './state.js';

let confirmDelete = false;
export function initLibrary() {
  $('slSearch').addEventListener('input', renderLibrary);
  $('slFilterTpl').addEventListener('change', renderLibrary);
  $('slClearFilter').addEventListener('click', () => { $('slSearch').value = ''; $('slFilterTpl').value = ''; renderLibrary(); });
  $('slRefreshLib').addEventListener('click', loadLibrary);
  $('slLibrary').addEventListener('click', onCardClick);
}
export async function loadLibrary() {
  const box = $('slLibrary');
  try {
    const r = await readJson('/api/slides');
    S.cards = Array.isArray(r.slides) ? r.slides : [];
    S.slideDir = r.dir || '';
    const root = $('slLibRoot');
    if (root) { root.textContent = '目录：' + (r.root || 'vcsop/slides/'); root.title = r.dir || ''; }
  } catch (e) {
    S.cards = [];
    box.innerHTML = '<div class="deck-error">' + esc('读取交付物清单失败：' + (e.message || e)) + '</div>';
    return;
  }
  renderLibrary();
}
function matches(c) {
  const q = $('slSearch').value.trim().toLowerCase();
  const tpl = $('slFilterTpl').value;
  if (tpl && (!c.template || c.template.id !== tpl)) return false;
  if (!q) return true;
  return [c.title, c.subtitle, c.source && c.source.name, c.template && c.template.name, c.id].filter(Boolean).join(' ').toLowerCase().includes(q);
}
export function renderLibrary() {
  const box = $('slLibrary');
  const list = S.cards.filter(matches);
  $('slFilterCount').textContent = list.length + ' / ' + S.cards.length + ' 个交付物';
  if (!S.cards.length) {
    box.innerHTML = '<div class="empty-state">还没有 Slide 交付物：在“① 配置”页签选择脚本 c 与模板后点“生成 Slide”，交付物会保存在 &lt;数据目录&gt;/vcsop/slides/</div>';
    return;
  }
  if (!list.length) { box.innerHTML = '<div class="empty-state">没有匹配的交付物</div>'; return; }
  box.innerHTML = list.map(cardHtml).join('');
}
function cardHtml(c) {
  const url = '/slides/' + encodeURIComponent(c.id) + '/index.html';
  const diag = c.diagnostics || {};
  const meta = [];
  meta.push('来源：' + esc((c.source && (c.source.rel || c.source.name)) || '（JSON 编辑生成）'));
  meta.push('模板：' + esc((c.template && c.template.name) || ''));
  meta.push('页数：' + (c.pages || 0));
  meta.push('修改：' + (c.editsCount || 0) + ' 次' + ((c.editCount || 0) ? '（当前 ' + c.editCount + ' 条）' : ''));
  meta.push('生成：' + esc(fmtTime(c.createdAt)));
  if (c.updatedAt && c.updatedAt !== c.createdAt) meta.push('最后修改：' + esc(fmtTime(c.updatedAt)));
  const flags = [];
  if (diag.hint) flags.push('<span class="sl-flag is-warn" title="解析时的提示">提示 ' + diag.hint + '</span>');
  if (c.source && c.source.sha256) flags.push('<span class="sl-flag" title="生成时的脚本 c 校验值：' + esc(c.source.sha256) + '">sha256 ' + esc(c.source.sha256.slice(0, 8)) + '</span>');
  if (c.zipBytes) flags.push('<span class="sl-flag" title="deck.zip（双击可解压分发）">zip ' + esc(fmtSize(c.zipBytes)) + '</span>');
  return '<div class="sl-card' + (c.id === S.lastGeneratedId ? ' is-new' : '') + '" data-id="' + esc(c.id) + '">'
    + '<div class="sl-card-head"><span class="sl-card-title" title="' + esc(c.title) + '">' + esc(c.title || c.id) + '</span><span class="fw-spacer"></span>'
    + '<span class="sl-card-tpl" title="' + esc(c.template && c.template.id) + '">' + esc((c.template && c.template.name) || '') + '</span></div>'
    + (c.subtitle ? '<div class="sl-card-sub" title="' + esc(c.subtitle) + '">' + esc(c.subtitle) + '</div>' : '')
    + '<div class="sl-card-meta">' + meta.map(x => '<span>' + x + '</span>').join('') + '</div>'
    + (flags.length ? '<div class="sl-card-flags">' + flags.join('') + '<span class="sl-flag" title="交付物目录">' + esc(c.id) + '</span></div>' : '')
    + '<div class="sl-card-actions">'
    + '<button type="button" class="fw-btn" data-act="preview" title="在新标签页打开交付物">预览</button>'
    + '<button type="button" class="fw-btn" data-act="edit" title="打开交付物并展开“字段修改”（只改文字；保存到 data/edits.json，任何浏览器打开都生效）">编辑</button>'
    + '<button type="button" class="fw-btn" data-act="zip" title="按 deck/ 现有文件重新打包 deck.zip">重新打包 zip</button>'
    + '<button type="button" class="fw-btn" data-act="folder" title="在运行服务的电脑上打开交付物目录">打开目录</button>'
    + '<button type="button" class="fw-btn' + (confirmDelete ? ' fw-btn-danger' : '') + '" data-act="delete" title="移到 backups/slides/（可恢复）">' + (confirmDelete ? '确认删除？' : '删除') + '</button>'
    + '</div></div>';
}
async function onCardClick(e) {
  const btn = e.target.closest && e.target.closest('button[data-act]');
  const card = e.target.closest && e.target.closest('.sl-card');
  if (!btn || !card) return;
  const id = card.dataset.id;
  const url = '/slides/' + encodeURIComponent(id) + '/index.html';
  const act = btn.dataset.act;
  if (act !== 'delete') { if (confirmDelete) { confirmDelete = false; renderLibrary(); } }
  if (act === 'preview') { window.open(url, '_blank', 'noopener'); return; }
  if (act === 'edit') { window.open(url + '?edit=1', '_blank', 'noopener'); return; }
  if (act === 'zip') {
    btn.disabled = true;
    try {
      const r = await postJson('/api/slide/export-zip', { id });
      toast('已重新打包：' + fmtSize(r.bytes));
      await loadLibrary();
    } catch (err) { toast('打包失败：' + (err.message || err)); btn.disabled = false; }
    return;
  }
  if (act === 'folder') {
    btn.disabled = true;
    try {
      const r = await postJson('/api/slide/reveal', { id });
      toast(r.remote ? (r.message || '已在运行服务的电脑上打开') : '已打开：' + r.path);
    } catch (err) { toast('打开失败：' + (err.message || err)); }
    finally { btn.disabled = false; }
    return;
  }
  if (act === 'delete') {
    if (!confirmDelete) {
      confirmDelete = true;
      renderLibrary();
      setTimeout(() => { if (confirmDelete) { confirmDelete = false; renderLibrary(); } }, 4000);
      return;
    }
    confirmDelete = false;
    try {
      const r = await postJson('/api/slide/delete', { id });
      setStatus('已删除（备份）：' + r.backup);
      toast('已移到备份：' + r.backup);
      await loadLibrary();
    } catch (err) { toast('删除失败：' + (err.message || err)); renderLibrary(); }
  }
}
export { templateName };
