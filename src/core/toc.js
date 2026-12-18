// 目录生成（D1：由原 js/toc.js 改为 ES module；仍保留 window.mdTocHeadings 副作用以兼容旧代码）
export function generateToc(mdText) {
  const headings = [];
  const lines = (mdText || '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(#{1,6})\s+(.+)/);
    if (m) {
      headings.push({
        level: m[1].length,
        text: m[2].replace(/[*_`~]/g, '').trim(),
        id: 'toc-h-' + headings.length,
        lineIdx: i,
      });
    }
  }
  // 原 js/toc.js 会写入 window.mdTocHeadings，保持兼容
  if (typeof window !== 'undefined') window.mdTocHeadings = headings;
  if (!headings.length) return '<div style="color:#888;">暂无标题</div>';
  let html = '<ul>';
  for (let i = 0; i < headings.length; i++) {
    const h = headings[i];
    const indent = (h.level - 1) * 16;
    html += '<li style="padding-left:' + indent + 'px;"><a href="#" data-toc-idx="' + i + '">' + h.text + '</a></li>';
  }
  html += '</ul>';
  return html;
}
