// 2026-12-26 设置 → 配置 → “voice2md 语音转写”（非敏感项；密钥在“大模型API”页签）。
// 读写 <数据目录>/vcsop/voice2md/config.json（服务端 voice2md/store.js），三端共用。
import { showToastMsg } from '../../core/ui/toast.js';
const VH = 'x-vcsop-voice2md';
let last = null;
function $(id) { return document.getElementById(id); }
const toast = m => { try { showToastMsg(m); } catch (_) { /* 忽略 */ } };
function note(t, err) { const el = $('v2mCfgNote'); if (el) { el.textContent = t || ''; el.classList.toggle('is-err', !!err); } }
async function post(url, body, header) {
  const r = await fetch(url, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', [header || VH]: '1' }, body: JSON.stringify(body || {}) });
  let d = null; try { d = await r.json(); } catch (_) { d = null; }
  if (!r.ok) throw new Error((d && (d.message || d.error)) || ('HTTP ' + r.status));
  return d;
}
export async function loadVoice2mdSettings() {
  try {
    const st = await fetch('/api/voice2md/status', { cache: 'no-store' }).then(r => r.json());
    last = st;
    const c = st.config || {};
    $('v2mCfgMode').value = c.defaultMode || 'idle';
    document.querySelectorAll('#v2mCfgFormats input').forEach(i => { i.checked = (c.formats || ['md']).includes(i.value); });
    $('v2mCfgWorkers').value = String(c.workers || 3);
    $('v2mCfgTimeout').value = String(c.timeoutSeconds || 1800);
    $('v2mCfgFfmpeg').value = c.ffmpegPath || '';
    $('v2mCfgDir').value = c.workDir || '';
    $('v2mCfgTestDir').value = c.testDir || '';
    $('v2mCfgDirResolved').textContent = st.defaultDir;
    const ff = st.ffmpeg || {};
    $('v2mCfgFfmpegState').textContent = ff.available ? ('可用（' + ff.source + '）：' + ff.ffmpeg) : '不可用：aac/amr/spx 与 m4a 兜底转码会失败，mp3/wav/ogg 不受影响';
    $('v2mCfgFfmpegState').classList.toggle('is-err', !ff.available);
    let accText = '未配置（请到“大模型API”页签新增火山引擎语音识别账户）';
    try {
      const al = await fetch('/api/accounts', { cache: 'no-store' }).then(r => r.json());
      const asr = (al.accounts || []).filter(a => a.kind === 'asr');
      const def = asr.find(a => a.isDefault) || null;
      if (asr.length) {
        const cfgDef = c.defaultAccountId ? asr.find(a => a.id === c.defaultAccountId) : null;
        accText = (cfgDef || def || asr[0]).name + (asr.length > 1 ? '（共 ' + asr.length + ' 个语音识别账户）' : '');
      }
    } catch (_) { /* 忽略 */ }
    $('v2mCfgAccount').textContent = accText;
  } catch (e) { note('读取 voice2md 状态失败：' + e.message, true); }
}
async function save() {
  const formats = Array.from(document.querySelectorAll('#v2mCfgFormats input:checked')).map(i => i.value);
  if (!formats.length) { note('至少选择一种输出格式', true); return; }
  try {
    const r = await post('/api/voice2md/config', {
      defaultMode: $('v2mCfgMode').value, formats, workers: Number($('v2mCfgWorkers').value), timeoutSeconds: Number($('v2mCfgTimeout').value),
      ffmpegPath: $('v2mCfgFfmpeg').value.trim(), testDir: $('v2mCfgTestDir').value.trim(), workDir: $('v2mCfgDir').value.trim(),
    });
    await loadVoice2mdSettings();
    note('已保存到数据目录 vcsop/voice2md/config.json（' + r.config.defaultMode + ' · ' + r.config.formats.join(', ') + '）');
    toast('voice2md 配置已保存');
    try { if (window.parent !== window) window.parent.postMessage({ type: 'VOICE2MD_RELOAD' }, '*'); } catch (_) { /* 忽略 */ }
  } catch (e) { note('保存失败：' + e.message, true); }
}
function browse(id, field) {
  note('正在打开系统文件夹对话框（只在运行服务的电脑上弹出）…');
  fetch('/api/dialog/open-folder', { method: 'POST', headers: { 'x-vcsop-dialog': '1' } })
    .then(r => r.json())
    .then(j => {
      if (!j) return;
      if (j.cancelled) { note('已取消选择。'); return; }
      if (j.error || !j.path) { note('系统对话框不可用：' + (j.error || '未返回路径') + '。请在输入框中直接粘贴绝对路径。', true); return; }
      $(field).value = j.path;
      note('已选择：' + j.path + '。点“保存”生效。');
    })
    .catch(e => note('系统对话框不可用：' + e.message + '。请在输入框中直接粘贴绝对路径。', true));
}
// 2026-12-26 二期反馈：删除“导入旧配置…”（旧 Python ~/.voice2text/config.json 不再提供导入入口）
export function initVoice2mdSettings() {
  const saveBtn = $('v2mCfgSaveBtn'); if (!saveBtn) return;
  saveBtn.addEventListener('click', save);
  $('v2mCfgDirResetBtn').addEventListener('click', async () => { $('v2mCfgDir').value = ''; await post('/api/voice2md/config', { resetWorkDir: true }).then(() => loadVoice2mdSettings()); note('工作目录已恢复默认'); toast('已恢复默认工作目录'); });
  $('v2mCfgDirBrowseBtn').addEventListener('click', () => browse('dir', 'v2mCfgDir'));
  $('v2mCfgFfmpegBrowseBtn').addEventListener('click', () => browse('ff', 'v2mCfgFfmpeg'));
  $('v2mCfgManageBtn').addEventListener('click', () => { if (typeof window.__vcsopShowSettingsTab === 'function') window.__vcsopShowSettingsTab('api', {}); });
  loadVoice2mdSettings();
}
