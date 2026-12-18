// 全局配置参数（D1：由原 js/config.js 改为 ES module；js/config.js 仅保留作参考，不再被页面加载）
export const CONFIG = Object.freeze({
  // 布局参数
  NODE_W: 130,      // 节点默认宽度
  H_GAP: 60,        // 水平间距：父子节点之间
  V_GAP: 16,        // 垂直间距：兄弟节点之间
  EST_H: 58,        // 节点估计高度
  // 自动保存间隔（毫秒）
  AUTO_SAVE_INTERVAL: 900000,
  // 面板宽度
  PANEL_WIDTH: '40%',
  // 工具栏宽度
  TOOLBAR_WIDTH: 36,
  // 边距
  LAYOUT_MARGIN: 5,
});
