// B1：静态框架资产读取；只读，不写盘，不访问 WORK_DIR。
const ROOT = '/templates/frameworks/';
function safePath(relative) {
  const p = String(relative || '').normalize('NFC');
  if (!p.startsWith('templates/frameworks/') || /(^|\/)\.\.(\/|$)/.test(p) || /[\\\x00-\x1f]/.test(p)) throw new Error('非法框架资产路径');
  const rel = p.slice('templates/frameworks/'.length);
  if (!rel || rel.split('/').some(s => !s || s === '.' || s === '..')) throw new Error('非法框架资产路径');
  return ROOT + rel.split('/').map(encodeURIComponent).join('/');
}
async function readJson(relative) {
  const res = await fetch(safePath(relative), { cache: 'no-store' });
  if (!res.ok) throw new Error('框架文件缺失或不可读（HTTP ' + res.status + '）：' + relative);
  const data = await res.json();
  return data;
}
export async function loadFrameworkIndex() {
  const index = await readJson('templates/frameworks/index.json');
  if (!index || index.schema !== 'vcsop-framework-index/1' || !Array.isArray(index.frameworks)) throw new Error('框架索引格式错误');
  const seen = new Set();
  const frameworks = index.frameworks.filter(f => {
    if (!f || !f.id || seen.has(f.id) || typeof f.path !== 'string') return false;
    seen.add(f.id);
    return f.kind === 'mindmap';
  }).map(f => ({ ...f, url: safePath(f.path) }));
  return { ...index, frameworks };
}
export async function loadFrameworkAsset(entry) {
  if (!entry || !entry.path) throw new Error('缺少框架资产路径');
  const data = await readJson(entry.path);
  if (!data || data.id !== entry.id) throw new Error('框架 id 与索引不一致');
  return data;
}
export function frameworkAssetUrl(entry) { return safePath(entry.path); }
export { safePath as frameworkStaticUrl };
