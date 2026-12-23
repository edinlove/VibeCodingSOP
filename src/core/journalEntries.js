// D3-A：Deck 成对保存后，主页面为每个选中节点追加 md + json 两条 journal。
// 消息格式：{ type:'UPDATE_JOURNAL', entries:[{fileName, filePath}], selectedNodeIds }；
// 兼容旧的单条 { fileName, filePath }。纯函数，便于 Node 测试。
export function journalEntriesFor(msg) {
  const out = [];
  const push = (fileName, filePath) => {
    if (!fileName || typeof fileName !== 'string') return;
    const p = (typeof filePath === 'string' && filePath) ? filePath.replace(/\\/g, '/') : 'historylog/' + fileName;
    if (!out.some(e => e.filePath === p)) out.push({ fileName, filePath: p });
  };
  if (!msg || typeof msg !== 'object') return out;
  if (Array.isArray(msg.entries)) msg.entries.forEach(e => e && push(e.fileName, e.filePath));
  else push(msg.fileName, msg.filePath);
  return out;
}
