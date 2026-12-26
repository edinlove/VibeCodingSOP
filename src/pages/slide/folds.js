// 2026-12-27 第 8 轮（批次 2 之前，用户：“编辑 JSON 展开后三个模块标题栏都看不到了，也没法滚动、没法退出”）：
// Slide 页签① 三个模块改为手风琴，交互参考 Prompt → Optimization：同一时间只展开一个模块；
// 展开的模块占剩余高度、body 在框内滚动（CSS：styles/slide.css .sl-config-page 块），折叠的只留标题栏；
// 三个标题栏（含折叠/展开按钮、“编辑 JSON”）在任何状态下都可见、可点。折叠状态只在本次页面内存中。
import { $ } from './state.js';
import { createFold } from '../../core/ui/fold.js';

const DEFS = [
  { key: 'workdir', section: 'slWorkdirSection', header: 'slWorkdirHeader', toggle: 'slWorkdirToggle', body: 'slWorkdirBody', name: '输入脚本（c）' },
  { key: 'deck', section: 'slDeckSection', header: 'slDeckHeader', toggle: 'slDeckToggle', body: 'slDeckBody', name: '演示配置' },
  { key: 'structure', section: 'slStructureSection', header: 'slStructureHeader', toggle: 'slStructureToggle', body: 'slStructureBody', name: '幻灯片结构' }
];
let folds = null;
let map = null;

function collapseOthers(exceptKey) {
  for (const d of DEFS) if (d.key !== exceptKey && map[d.key].open) map[d.key].apply(false, true);
}

export function initFolds() {
  map = {};
  // 首次只展开“输入脚本（c）”（用户先选文件），其余折叠；同 Prompt → Optimization 首次只展开元数据。
  folds = DEFS.map(d => {
    const f = createFold({
      section: $(d.section), header: $(d.header), toggle: $(d.toggle), body: $(d.body), name: d.name,
      expanded: d.key === 'workdir',
      onChange(expanded) { if (expanded) collapseOthers(d.key); }
    });
    map[d.key] = f;
    return f;
  });
  return folds;
}

// 供其他模块调用（如“编辑 JSON”展开时确保“幻灯片结构”展开并折叠其他模块），silent：不触发滚动/回调。
export function expandSection(key) {
  const i = DEFS.findIndex(d => d.key === key);
  if (!folds || i < 0) return;
  if (!folds[i].open) folds[i].apply(true, true);
  collapseOthers(key);
}

export function sectionFolds() { return folds; }
