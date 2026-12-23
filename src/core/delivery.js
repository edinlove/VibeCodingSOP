// D9-A 交付包客户端（Optimization 预览与 HistoryLog 条目共用）。
// 服务端由归档 JSON 用当前渲染器重新生成 exports/<bundle>/Deck.md；本模块只请求与展示。
// jsonFile：归档 JSON 的实际文件名（与 bundleId 不同名）；缺省时服务端按 bundleId 扫描匹配。
export async function requestDelivery(bundleId, knowledge, jsonFile) {
  const res = await fetch('/api/prompt/export', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bundleId: bundleId, knowledge: knowledge || [], jsonFile: jsonFile || '' })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || ('HTTP ' + res.status));
    err.code = data.error || '';
    throw err;
  }
  return data;
}
export async function revealDeliveryDir(bundleId) {
  const res = await fetch('/api/prompt/export/reveal', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bundleId: bundleId })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || data.error || ('HTTP ' + res.status));
  return data.dir;
}
export async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) { /* 回退到 execCommand */ }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
  ta.remove();
  return ok;
}
// 渲染交付结果：路径 + 文件/知识统计 + 打开目录 / 复制 md。
export function renderDeliveryResult(container, result, notify) {
  if (!container || !result) return;
  const toast = typeof notify === 'function' ? notify : function() {};
  container.hidden = false;
  container.innerHTML = '';
  const title = document.createElement('div');
  title.className = 'deck-delivery-title';
  title.textContent = '交付包已生成（可重建，不修改归档）：';
  const dir = document.createElement('div');
  dir.className = 'deck-delivery-path';
  dir.textContent = result.dir || ('exports/' + result.bundleId);
  dir.title = result.dir || '';
  const meta = document.createElement('div');
  meta.className = 'deck-delivery-meta';
  meta.textContent = 'Deck.md + Deck.json + README.md + ' + (result.zipPath ? 'zip；' : '') +
    '知识文件 ' + ((result.knowledge && result.knowledge.count) || 0) + ' 个（' + ((result.knowledge && result.knowledge.bytes) || 0) + ' bytes）' +
    (result.knowledge && result.knowledge.excluded && result.knowledge.excluded.count ? '；导出时排除 ' + result.knowledge.excluded.count + ' 项（详见 README）' : '');
  const actions = document.createElement('div');
  actions.className = 'deck-delivery-actions';
  const open = document.createElement('button');
  open.type = 'button'; open.textContent = '打开导出目录';
  open.onclick = () => {
    revealDeliveryDir(result.bundleId)
      .then(() => toast('已请求打开：' + result.dir, 3000))
      .catch(e => toast('打开失败：' + e.message + '（路径已显示，可手动打开）', 5000));
  };
  const copy = document.createElement('button');
  copy.type = 'button'; copy.textContent = '复制 md 到剪贴板';
  copy.onclick = () => {
    copyText(result.mdText || '').then(ok => toast(ok ? 'Deck.md 已复制' : '复制失败：请打开 Deck.md 手动复制', 3000));
  };
  const copyDir = document.createElement('button');
  copyDir.type = 'button'; copyDir.textContent = '复制路径';
  copyDir.onclick = () => copyText(result.dir || '').then(ok => toast(ok ? '路径已复制' : '复制失败', 2500));
  actions.append(open, copy, copyDir);
  container.append(title, dir, meta, actions);
}
