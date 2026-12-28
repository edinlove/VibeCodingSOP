// 2026-12-28 第 16 批：② 实时生成。只消费任务状态，不持有 AbortController。
// 生成中的 text 来自 editor 的内存任务；历史任务按需读 c-tasks/item。
import { $, esc, toast, readJson, postJson, copyText, baseName } from './state.js';
import { getTask, getTasks, getActiveTask, taskActive, upsertTask, onTasksChange, TASK_STATUS_LABELS, taskTime, taskText } from './tasks.js';
import { renderMarkdown, renderToc, stopLlmTask, retryLlmTask, saveLlmTask, exportLlmTaskDraft, taskCanSave, viewLlmTask } from './editor.js';

const H = { initialized: false, view: 'md', status: '', q: '', page: 1, limit: 12, total: 0, totalPages: 1,
  items: [], id: '', selected: null, dir: '', req: 0, loading: false, rawStage: '', raw: '', renderRaf: 0, searchTimer: 0, lastRenderedId: '', lastRenderedAt: 0 };
function timeText(t) {
  const d = new Date(taskTime(t)); if (isNaN(d.getTime())) return '—';
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
function chars(n) { n = Number(n) || 0; return n >= 10000 ? (n / 10000).toFixed(1) + ' 万字' : n.toLocaleString('zh-CN') + ' 字'; }
function statusBadge(t) { return '<span class="dsl-badge dsl-b-' + esc(t.status) + '">' + esc(TASK_STATUS_LABELS[t.status] || t.status) + '</span>'; }
function fmtLabel(t) { return t.format === 'html' ? 'md + HTML' : 'md'; }
function matches(t) {
  const st = H.status;
  if (st === 'active' ? !taskActive(t) : st && t.status !== st) return false;
  const q = H.q.trim().toLowerCase();
  if (!q) return true;
  return [t.id, t.scenarioName, t.scenarioId, t.sourceFirst, t.requestedModel, t.actualModel, t.account && t.account.name, (t.sources || []).map(s => s.name).join(' ')].join(' ').toLowerCase().includes(q);
}
function filtered() { return getTasks().filter(matches).sort((a, b) => taskTime(b) - taskTime(a)); }
function pageHeight() {
  const el = $('dslList'), body = document.querySelector('#dsPageLive .dsl-body');
  const h = el ? el.clientHeight : 0;
  if (h > 52) return Math.max(1, Math.floor((h - 8) / 48));
  return Math.max(1, Math.floor(((body ? body.clientHeight : 0) - 70 - 8) / 48) || H.limit);
}
function renderList() {
  const list = $('dslList'); if (!list) return;
  const all = filtered(), total = all.length;
  const Hlimit = pageHeight();
  H.totalPages = Math.max(1, Math.ceil(total / Hlimit));
  H.page = Math.min(H.totalPages, Math.max(1, H.page));
  H.limit = Hlimit; H.total = total;
  const start = (H.page - 1) * Hlimit;
  H.items = all.slice(start, start + Hlimit);
  $('dslCount').textContent = (H.status || H.q ? '匹配 ' + total + ' / ' + getTasks().length : total) + ' 条任务';
  list.innerHTML = H.items.length ? H.items.map(t => {
    const active = H.id === t.id;
    const source = t.sourceFirst || (t.sources && t.sources[0] && t.sources[0].name) || '未关联源脚本';
    return '<button type="button" role="option" class="dsl-row' + (active ? ' is-active' : '') + '" data-id="' + esc(t.id) + '" aria-selected="' + String(active) + '" title="' + esc(source + '\n' + t.id + '\n' + (t.error || '')) + '">' +
      '<span class="dsl-row-line1">' + statusBadge(t) + '<b>' + esc(t.scenarioName || '自定义场景') + '</b><span class="dsl-row-source">' + esc(baseName(source)) + '</span></span>' +
      '<span class="dsl-row-line2"><span>' + esc(timeText(t)) + '</span><span>' + esc(fmtLabel(t)) + '</span><span>' + esc(chars(t.chars)) + '</span>' + (t.savedFile ? '<span class="dsl-saved">已保存</span>' : '') + (t.parentTaskId ? '<span title="由旧任务重试/续跑">续跑</span>' : '') + '</span></button>';
  }).join('') : '<div class="opt-placeholder">' + (H.status || H.q ? '没有匹配的任务' : '还没有生成任务。调用大模型生成 c 后，所有尝试都会保留在这里。') + '</div>';
  const p = $('dslPager'); p.innerHTML = '';
  if (H.totalPages > 1) {
    const mk = (txt, page, disabled, title) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'dsl-page-btn' + (page === H.page ? ' is-current' : ''); b.textContent = txt; b.disabled = disabled; b.title = title; b.addEventListener('click', () => { H.page = page; renderList(); }); p.appendChild(b); };
    mk('上一页', H.page - 1, H.page <= 1, '上一页');
    mk(H.page + ' / ' + H.totalPages, H.page, false, '当前页');
    mk('下一页', H.page + 1, H.page >= H.totalPages, '下一页');
  }
}
async function loadTasks() {
  if (!H.initialized) return;
  const seq = ++H.req;
  H.loading = true;
  try {
    const r = await readJson('/api/deckscript/c-tasks?page=1&limit=200');
    if (seq !== H.req) return;
    (r.items || []).forEach(t => upsertTask(t));
    H.dir = r.dir || '';
    // 不把账本中已不存在的任务清空：本次运行中的任务内存仍在（服务故障也保留草稿）。
    if (!H.id) H.id = H.items[0] && H.items[0].id || getTasks()[0] && getTasks()[0].id || '';
    renderList();
    if (!H.id) renderEmpty();
    else await selectTask(H.id, false);
  } catch (e) {
    if (seq === H.req) { $('dslList').innerHTML = '<div class="opt-placeholder">读取任务记录失败：' + esc(e.message) + '<br>正在运行的内存草稿仍会保留。</div>'; $('dslProgress').textContent = '读取任务记录失败：' + e.message; }
  } finally { if (seq === H.req) H.loading = false; }
}
function renderEmpty() {
  H.selected = null;
  $('dslName').textContent = '';
  $('dslProgress').textContent = '暂无任务：在①中选择源脚本、预览 b，然后调用大模型生成 c。切换页签不会取消生成。';
  $('dslMeta').hidden = true; $('dslMeta').innerHTML = ''; $('dslDiag').hidden = true; $('dslDiag').innerHTML = '';
  $('dslContent').innerHTML = '<div class="opt-placeholder">所有成功、失败、取消、中断的生成尝试都会进入任务历史；未完成草稿不会写入正式 c 目录。</div>';
  $('dslToc').innerHTML = '<div class="opt-placeholder">暂无目录</div>'; $('dslRaw').textContent = ''; $('dslStages').innerHTML = '';
  $('dslPathRow').hidden = true; $('dslTruncated').textContent = '';
  updateControls();
}
async function selectTask(id, load, showEditor) {
  H.id = String(id || ''); H.rawStage = ''; H.lastRenderedId = '';
  let t = getTask(H.id);
  if (load !== false && (!t || (!taskActive(t) && !t._textLoaded))) {
    try { const r = await readJson('/api/deckscript/c-tasks/item?id=' + encodeURIComponent(H.id)); if (H.id === r.task.id) { r.task._textLoaded = true; t = upsertTask(r.task, true); } }
    catch (e) { toast('读取任务失败：' + e.message, 6000); }
  }
  if (!t) { H.selected = null; renderEmpty(); return; }
  H.selected = t;
  if (showEditor) viewLlmTask(t.id);
  const box = $('dslContent'); const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  renderMeta(t); renderPreview(t, nearBottom); renderList();
  // 读取 item 时的 upsert 先按旧选中任务刷新按钮；这里必须按新任务重新计算，
  // 否则从截断任务切到完整草稿后保存按钮仍禁用，直到下次任务更新才恢复。
  updateControls();
}
function renderMeta(t) {
  $('dslName').textContent = baseName(t.sourceFirst || '') || 'c 生成任务';
  $('dslProgress').textContent = progressText(t);
  const rows = [
    ['状态', TASK_STATUS_LABELS[t.status] || t.status], ['创建时间', timeText(t)],
    ['场景', t.scenarioName || '自定义'], ['产物格式', fmtLabel(t)],
    ['账户', t.account && t.account.name || '未记录'], ['请求模型', t.requestedModel || '—'], ['实际模型', t.actualModel || '—'],
    ['任务 ID', t.id], ['关联生成记录', t.runId || '—（不能续跑旧段）'], ['源脚本', (t.sources || []).map(s => s.name || s.rel).join('、') || t.sourceFirst || '未记录'],
    ['工具版本', t.toolVersion || '未记录'], ['已生成', chars(t.chars)], ['续跑自', t.parentTaskId || '—'], ['正式保存', t.savedFile || (t.status === 'done' ? '未保存（仅任务记录）' : '未保存')],
    ['已用时间', elapsedText(t)]
  ];
  if (t.finishReason || t.maxTokens) rows.push(['完成原因', (t.finishReason || '未提供') + ' · 输出上限 ' + (t.maxTokens || '服务端默认/未提供')]);
  if (t.error) rows.push(['原因', t.error]);
  if (t.savedHtml) rows.push(['HTML 单文件', t.savedHtml.name || t.savedHtml.file || '已保存']);
  const meta = $('dslMeta'); meta.hidden = false;
  meta.innerHTML = rows.map(([k, v]) => '<span class="dsl-meta-k">' + esc(k) + '</span><span class="dsl-meta-v" title="' + esc(v) + '">' + esc(v) + '</span>').join('');
  const diag = $('dslDiag'); let dh = '';
  if (t.truncated || t.finishReason === 'length') dh += '<div class="ds-diag err">模型输出达到上限，内容不完整：草稿保留，不能保存为正式 c。请提高输出上限或重新生成/重试。</div>';
  if (t.slide) {
    if (t.slide.error) dh += '<div class="ds-diag warn">Slide 解析不可用：' + esc(t.slide.error) + '（不影响草稿与保存）</div>';
    else {
      const st = t.slide.stats || {}, list = (t.slide.diagnostics || []).filter(d => d.level !== 'info');
      dh += '<div class="ds-diag ' + (t.slide.ok ? 'ok' : 'err') + '">' + (t.slide.ok ? 'Slide 解析通过' : 'Slide 解析未通过（只提示，不阻止保存）') + '：' + esc(String(st.chapters || 0)) + ' 章 · ' + esc(String(st.pages || 0)) + ' 页' + (t.slide.meta && t.slide.meta.title ? ' · ' + esc(t.slide.meta.title) : '') + '</div>';
      if (list.length) dh += '<ul class="ds-llm-diag-list">' + list.slice(0, 30).map(d => '<li class="' + esc(d.level) + '">[' + esc(d.level) + '] ' + esc(d.message) + '</li>').join('') + '</ul>';
    }
  }
  if (t.generationNotes && t.generationNotes.length) dh += '<div class="ds-muted">' + esc(t.generationNotes.join('；')) + '</div>';
  diag.innerHTML = dh; diag.hidden = !dh;
  const p = $('dslPathRow'); p.hidden = false; $('dslPath').textContent = '任务记录目录：' + (H.dir || 'deckscript/history/c-tasks/') + '（未完成草稿不进入正式 c）';
  $('dslTruncated').textContent = t.textTruncated ? '草稿超过 6 MB，显示已截取内容' : (t.truncated || t.finishReason === 'length' ? '输出不完整：已保留草稿，禁止正式保存' : '');
}
function elapsedText(t) {
  const a = Date.parse(t.startedAt || t.createdAt || ''); const b = t.finishedAt ? Date.parse(t.finishedAt) : Date.now();
  return a && b >= a ? Math.max(0, Math.round((b - a) / 1000)) + ' 秒' : '—';
}
function progressText(t) {
  const total = t.stageTotal || (t.stages || []).length;
  const idx = Math.min(Math.max(0, Number(t.stageIndex) || 0), Math.max(0, total - 1)) + 1;
  const sec = (t.status === 'running' || t.status === 'queued') ? elapsedText(t) : '';
  if (t.status === 'queued') return '排队中…' + (t.error || '');
  if (t.status === 'running') return (total > 1 ? '第 ' + idx + ' / ' + total + ' 段 · ' : '') + '正在接收内容 · 已收 ' + chars(t.chars) + ' · ' + sec + ' 秒 · 切换页签不会中断';
  if (t.status === 'done' && (t.truncated || t.finishReason === 'length')) return '输出不完整（达到上限）· ' + chars(t.chars) + ' · 草稿保留，不能正式保存';
  if (t.status === 'done') return '已完成 · ' + chars(t.chars) + ' · ' + elapsedText(t) + (t.savedFile ? ' · 已保存正式 c' : ' · 尚未保存为正式 c（草稿保留）');
  if (t.status === 'cancelled') return '已取消 · 部分内容已保留 · ' + chars(t.chars) + ' · 可续跑已完成段';
  if (t.status === 'interrupted') return '已中断（刷新 / 关闭连接 / 服务重启）· 草稿保留，可续跑';
  return '失败 · ' + (t.error || '未记录错误') + ' · 已收内容保留，可重试';
}
function rawText(t) {
  if (H.rawStage !== '') { const s = t.stages && t.stages[Number(H.rawStage)]; if (s && s.text != null) return s.text; }
  return taskText(t);
}
function renderPreview(t, nearBottom) {
  const text = t.text || '';
  const raw = rawText(t);
  H.raw = raw;
  $('dslRaw').hidden = H.view !== 'raw';
  $('dslStages').hidden = H.view !== 'stages';
  $('dslContent').hidden = H.view !== 'md';
  $('dslTocWrap').hidden = H.view !== 'md';
  ['md', 'raw', 'stages'].forEach(view => { const b = $('dslView' + view[0].toUpperCase() + view.slice(1)); if (b) { b.classList.toggle('is-active', view === H.view); b.setAttribute('aria-selected', String(view === H.view)); } });
  if (H.view === 'raw') { $('dslRaw').textContent = raw || '暂无已生成内容'; return; }
  if (H.view === 'stages') { renderStages(t); return; }
  const md = $('dslContent');
  if (!text.trim()) { md.innerHTML = '<div class="opt-placeholder">' + (taskActive(t) ? '正在等待模型输出…' : '该任务没有已生成的内容。失败 / 取消也可能发生在输出首个字之前。') + '</div>'; $('dslToc').innerHTML = '<div class="opt-placeholder">暂无标题</div>'; return; }
  const scroll = md.scrollTop;
  renderMarkdown(md, text);
  // 未闭合的 Markdown 围栏（例如正在生成 HTML 单文件）可能暂时无法渲染出可见正文 → 保留原文可读性。
  if (md.textContent.trim().length < 8 && text.trim()) md.innerHTML = '<pre class="meta-md-plain">' + esc(text) + '</pre>';
  renderToc(md, $('dslToc'));
  md.scrollTop = nearBottom || H.lastRenderedId !== t.id ? md.scrollHeight : scroll;
  H.lastRenderedId = t.id;
}
function renderStages(t) {
  const box = $('dslStages'); const st = t.stages || [];
  if (!st.length) { box.innerHTML = '<div class="opt-placeholder">任务尚未建立分段（正在排队 / 读取 b）。</div>'; return; }
  box.innerHTML = '<div class="dsl-stage-note">逐段保留：仅“已完成”的段可用于重试续跑；当前 / 失败段可查看已有内容。</div>' +
    '<div class="dsl-stage-tools"><select id="dslRawStage" title="选择查看全文或某一段">' + '<option value="">全部段汇总（' + esc(chars(t.text.length)) + '）</option>' + st.map(s => '<option value="' + esc(s.index) + '"' + (H.rawStage === String(s.index) ? ' selected' : '') + '>' + esc('第 ' + (s.index + 1) + ' 段 · ' + s.title) + '</option>').join('') + '</select><span class="ds-muted">' + (st.filter(s => s.status === 'done').length) + ' / ' + st.length + ' 段已完成</span></div>' +
    '<div class="dsl-stage-list">' + st.slice().sort((a, b) => a.index - b.index).map(s => '<div class="dsl-stage' + (H.rawStage === String(s.index) ? ' is-active' : '') + '"><button type="button" data-stage="' + esc(s.index) + '">' + statusBadge(s) + '<b>' + esc('第 ' + (s.index + 1) + ' 段') + '</b><span>' + esc(s.title) + '</span><span class="ds-muted">' + esc(chars(s.chars || (s.text || '').length)) + '</span>' + (s.reused ? '<span class="ds-muted">续跑复用</span>' : '') + '</button></div>').join('') + '</div>' +
    '<pre class="dsl-stage-text">' + esc(H.rawStage === '' ? taskText(t) : (st.find(s => String(s.index) === H.rawStage) || {}).text || '该段尚无内容') + '</pre>';
}
function updateControls() {
  const t = H.selected;
  const active = !!(t && taskActive(t));
  $('dslStop').disabled = !active;
  $('dslRetry').disabled = !t || active || !t.runId;
  $('dslRetry').title = !t ? '选择任务后可重试' : active ? '正在生成：请先停止或等待完成' : t.status === 'done' ? '按原 b 重新生成（新任务，不覆盖旧记录）' : '从已完成段续跑；没有完成段则从头重试（新任务）';
  $('dslRetry').textContent = t && t.status === 'done' ? '重新生成' : '重试';
  $('dslCopy').disabled = !t || !t.text;
  $('dslExport').disabled = !t || !t.text;
  $('dslSave').disabled = !taskCanSave(t) || !!t._userSaving;
  $('dslSave').textContent = t && t.savedFile ? '已保存' : t && t.format === 'html' ? '保存 c.md + c.html' : '保存 c.md 到生成记录';
  $('dslOpenFolder').disabled = !H.dir && !t;
  $('dslEditor').disabled = !t;
}
function refresh(skipPreview) {
  if (!H.initialized) return;
  const t = H.selected ? getTask(H.selected.id) : null;
  if (t) H.selected = t;
  if (!t && H.id) { renderList(); updateControls(); return; }
  renderList();
  if (t) {
    if (!skipPreview) renderMeta(t);
    if (!skipPreview) renderPreview(t, true);
    else { renderMeta(t); renderPreview(t, false); }
  }
  updateControls();
}
export async function openLive(detail) {
  if (!H.initialized) return;
  const id = detail && detail.id || getActiveTask() && getActiveTask().id;
  if (id) {
    H.status = ''; H.q = ''; H.page = 1; $('dslStatus').value = ''; $('dslSearch').value = '';
    renderList();
    if (!getTask(id)) { await selectTask(id, true); }
    else {
      const found = filtered().findIndex(t => t.id === id);
      if (found >= 0) H.page = Math.floor(found / H.limit) + 1;
      const existing = getTask(id);
      // 列表只带元信息；从③跳回②时已有对象也可能尚未读取 output.md，必须按需读全文再显示保存按钮。
      renderList(); await selectTask(id, !!existing && !taskActive(existing) && !existing._textLoaded);
    }
    requestAnimationFrame(() => { const row = document.querySelector('#dslList .dsl-row.is-active'); if (row) row.scrollIntoView({ block: 'nearest' }); });
  } else { await loadTasks(); }
}
export async function loadTasksPublic() { return loadTasks(); }
export function initLive() {
  if (!$('dsPageLive') || H.initialized) return;
  H.initialized = true;
  onTasksChange(t => {
    // 历史筛选条件下，运行中的任务仍需可见，避免用户以为它消失了。
    if (taskActive(t) && H.status && H.status !== 'active' && !matches(t)) return;
    const rowActive = document.querySelector('#dslList .dsl-row.is-active');
    const listTop = $('dslList').scrollTop;
    refresh();
    $('dslList').scrollTop = listTop;
    if (rowActive && rowActive.dataset.id === H.id) { const row = document.querySelector('#dslList .dsl-row.is-active'); if (row) row.scrollIntoView({ block: 'nearest' }); }
  });
  $('dslStatus').addEventListener('change', () => { H.status = $('dslStatus').value; H.page = 1; renderList(); });
  $('dslSearch').addEventListener('input', () => { clearTimeout(H.searchTimer); H.searchTimer = setTimeout(() => { H.q = $('dslSearch').value; H.page = 1; renderList(); }, 180); });
  $('dslClear').addEventListener('click', () => { H.status = ''; H.q = ''; H.page = 1; $('dslStatus').value = ''; $('dslSearch').value = ''; renderList(); });
  $('dslList').addEventListener('click', e => { const row = e.target.closest('.dsl-row'); if (row) selectTask(row.dataset.id, true, true).catch(err => toast('读取任务失败：' + err.message)); });
  document.querySelectorAll('#dsPageLive .dsl-view').forEach(b => b.addEventListener('click', () => { H.view = b.dataset.view || 'md'; H.lastRenderedId = ''; if (H.selected) renderPreview(H.selected, false); }));
  $('dslStages').addEventListener('change', e => { if (e.target.id === 'dslRawStage') { H.rawStage = e.target.value; if (H.selected) renderStages(H.selected); } });
  $('dslStages').addEventListener('click', e => { const b = e.target.closest('[data-stage]'); if (!b) return; H.rawStage = b.dataset.stage; if (H.selected) renderStages(H.selected); });
  $('dslStop').addEventListener('click', () => {
    const t = H.selected; if (!t || !taskActive(t)) return;
    if (!window.confirm('停止正在生成的 c 任务？\n已生成的内容会保留在“实时生成”，不会删除；不会保存为正式 c。\n继续停止？')) return;
    stopLlmTask(t.id);
    $('dslProgress').textContent = '正在停止…已生成内容保留';
    H.selected = getTask(t.id) || t; updateControls();
  });
  $('dslRetry').addEventListener('click', () => { if (H.selected) retryLlmTask(H.selected.id).catch(err => toast('重试失败：' + err.message, 7000)); });
  $('dslSave').addEventListener('click', () => { if (H.selected) saveLlmTask(H.selected.id).catch(err => toast('保存 c.md 失败：' + (err.message || err), 7000)); });
  $('dslCopy').addEventListener('click', () => { if (H.selected && H.selected.text) copyText(H.selected.text, '已复制任务全文：' + chars(H.selected.text.length) + '（' + (TASK_STATUS_LABELS[H.selected.status] || '') + '）'); else toast('该任务尚无已生成内容'); });
  $('dslExport').addEventListener('click', () => { if (H.selected) exportLlmTaskDraft(H.selected.id).catch(err => toast('导出失败：' + err.message)); });
  $('dslOpenFolder').addEventListener('click', async () => {
    const p = H.dir || ''; if (!p) return;
    try { const r = await postJson('/api/dialog/reveal', { path: p }); toast(r.message || ('已打开任务记录目录：' + p), 5000); }
    catch (e) { toast('打开目录失败：' + e.message, 6000); }
  });
  $('dslEditor').addEventListener('click', () => { if (H.selected) viewLlmTask(H.selected.id); window.dispatchEvent(new CustomEvent('ds:goto-editor')); });
  let resizeTimer = 0;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => renderList(), 180); });
  renderEmpty();
  loadTasks();
}
