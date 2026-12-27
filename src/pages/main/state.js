// 主页面共享状态（原 IIFE 闭包中的 var，统一挂到 S 对象）
import { CONFIG } from '../../core/config.js';
export const S = {};

S.NODE_W = CONFIG.NODE_W;
S.H_GAP = CONFIG.H_GAP;
S.V_GAP = CONFIG.V_GAP;
S.EST_H = CONFIG.EST_H;
S.nextId = 1;
S.data = null;
S.selectedId = null;
S.selectedIds = new Set();
S.undoStack = [];
S.redoStack = [];
S.fileName = 'mindmap.md';
S.seqCounter = 0;
S.panelSyncGuard = false;
S.lastInteractedSelector = null;
S.parentMap = {};
S.panX = 0;
S.panY = 0;
S.scale = 1;
S.isPanning = false;
S.startX = 0;
S.startY = 0;
S.canvas = document.getElementById('mindmapCanvas');
S.content = document.getElementById('canvasContent');
S.svg = document.getElementById('connectionsSvg');
S.zoomInd = document.getElementById('zoomIndicator');
S.TYPE_LABELS = { R: 'requirement', F: 'feature', P: 'prompt' };
S.TYPE_REVERSE = { requirement: 'R', feature: 'F', prompt: 'P' };
S.STATUS_LABELS = { N: 'new', O: 'ongoing', D: 'done', U: 'update', C: 'cancel' };
S.STATUS_REVERSE = { new: 'N', ongoing: 'O', done: 'D', update: 'U', cancel: 'C' };
S.DEFAULT_PRIORITY = '2️⃣';
S.autoTempSaveTimer = null;
S.saveStateTimer = null;
S.subtreeHCacheVer = 0;
// 2026-12-27 第 7 轮小优化②：映射直接存完整路径 'assets/…'，dist 构建时由 scripts/vite-plugin-asset-refs.mjs
// 改成带 hash 的 ?url 导入（可长缓存）；源码模式路径不变。
S.STATUS_MAP = {N:'assets/icon-N-mini.jpg',O:'assets/icon-O-mini.jpg',D:'assets/icon-D-mini.jpg',U:'assets/icon-U-mini.jpg',C:'assets/icon-C-mini.jpg'};
S.TYPE_MAP = {R:'assets/icon-R-mini.jpg',F:'assets/icon-F-mini.jpg',P:'assets/icon-P-mini.jpg'};
S.isDragging = false;
S.dragNodeId = null;
S.dragStartX = 0;
S.dragStartY = 0;
S.dragMoved = false;
S.dragStateSaved = false;
S.refreshMdTimer = null;
S.todolistRefreshTimer = null;
S.currentFileName = null;
S.localSelectedFile = null;
S.isUploading = false;
S.pendingOpenFile = null;
S.pendingAction = null;
S.lastSavedDataSnapshot = null;
// 2026-12-27 第 5 批 P1：启动默认树（未打开任何文件时的 Paulo）不算“打开的文件”。
// boot() 首次渲染后记下快照；快照未变前不写自动暂存、hasUnsavedChanges() 返回 false（刷新不弹离开确认）。
// loadTodoFile()（打开/新建文件）后置 false，恢复原有“暂存即未保存”判断。
S.bootDefaultTree = false;
S.bootDefaultSnapshot = null;
S.pendingArchiveFile = null;
S.isBoxSelecting = false;
S.boxSelectStart = null;
S.boxSelectEl = null;
S.dropTargetId = null;
S.tableViewOpen = false;
S.tableViewIframeReady = false;
S.tableUpdateTimer = null;
S.togglePanelBtn = document.getElementById('togglePanelBtn');
S.infoPanel = document.getElementById('infoPanel');
S.promptPanel = document.getElementById('promptPanel');
S.mdPanel = document.getElementById('mdPanel');
S.mdContent = document.getElementById('mdContent');
S.mdTextarea = document.getElementById('mdTextarea');
S.mdPanelOpen = false;
S.mdEditMode = false; // 2026-12-18：MD 面板只保留预览（编辑入口取消）
S.mdTextareaDirty = false;
S.mdSyncTimer = null;
S.mdSyncFromTextarea = false;
S.mdTocContent = document.getElementById('mdTocContent');
S.nodeTocHeadings = [];
S.mdLogContent = document.getElementById('settingsPageLog'); // 设置面板“日志”页（原 Markdown 面板日志 tab）
S.logPathValue = document.getElementById('logPathValue');
S.logList = document.getElementById('logList');
S.autoSaveIndicator = document.getElementById('autoSaveIndicator');
S.autoSaveIntervalSelect = document.getElementById('autoSaveIntervalSelect');
S.autoSaveToggleBtn = document.getElementById('autoSaveToggleBtn');
S.autoSaveInterval = null;
S.autoSaveIntervalTime = 900;
S.autoSavePaused = false;
S.autoSaveLogs = [];
S.maxLogs = 100;
S.maxBackups = parseInt(localStorage.getItem('md_max_backups')) || 50;
S.maxBackupsSelect = document.getElementById('maxBackupsSelect');
S.appConfig = { workDir: '' };
S.mdResizeHandle = document.getElementById('mdResizeHandle');
S.isMdResizing = false;
S.mdPreviewResizeHandle = document.querySelector('.md-preview-resize-handle');
S.isPreviewResizing = false;
S.previewContent = document.getElementById('mdContent');
S.previewToc = document.getElementById('mdTocContent');
S.previewContentRatio = 7;
S.previewTocRatio = 3;
S.todolistPanel = document.getElementById('todolistPanel');
S.todolistListArea = document.getElementById('todolistListArea');
S.todolistOpen = false;
S.activeTodolistTab = null;
S.TODOLIST_PRIORITY = { '5️⃣': 1, '4️⃣': 2, '3️⃣': 3, '2️⃣': 4, '1️⃣': 5 };
S.todolistFilterBtns = document.querySelectorAll('.icon-btn[data-tooltip="主线任务"], .icon-btn[data-tooltip="正在进行"], .icon-btn[data-tooltip="超时过期"], .icon-btn[data-tooltip="节点搜索"]');
S.mainlineGroupCollapsed = {};
S.ongoingGroupCollapsed = {};
S.delayedGroupCollapsed = {};
S.promptPanelOpen = false;
S.promptTabs = document.querySelectorAll('.prompt-tab');
S.optFrameEl = document.getElementById('promptOptimizationFrame');
S.nodeModalMode = 'preview';
S.nodeModalText = '';
S.mdTocHeadings = [];
S.mdTocWrapper = document.getElementById('mdTocWrapper');
S.mdTocToggleBtn = document.getElementById('mdTocToggleBtn');
S.STYLE_TOGGLES = [
    { id: 'stylePriorityBand', cls: 'style-priority-band' },
    { id: 'styleStatusBand',   cls: 'style-status-band' },
    { id: 'styleGridBg',       cls: 'style-grid-bg' }
  ];
S.ALWAYS_ON_STYLES = ['style-mainline-red', 'style-mainline-thick', 'style-conn-anim', 'style-node-glow'];
S.savedMaxBackups = parseInt(localStorage.getItem('md_max_backups'));
S.logViewerBuilt = false;
S.logViewerStream = 'server';
S.SETTINGS_SELECTS = [
    { id: 'settingsFontSize', key: 'md_font_size', def: '13', apply: null },
    { id: 'settingsTheme', key: 'md_theme', def: 'dark', apply: null },
    { id: 'settingsNodeWidth', key: 'md_node_width', def: '130', apply: null },
    { id: 'settingsHGap', key: 'md_h_gap', def: '60', apply: null },
    { id: 'settingsVGap', key: 'md_v_gap', def: '16', apply: null },
    { id: 'settingsDefaultType', key: 'md_default_type', def: '', apply: null },
    { id: 'settingsDefaultPriority', key: 'md_default_priority', def: '', apply: null },
    { id: 'settingsBodySaveKey', key: 'md_body_save_key', def: 'shift-enter', apply: null }
  ];
S.SETTINGS_CHECKS = [
    { id: 'settingsBodyOpen', key: 'md_body_open', defOn: true },
    { id: 'settingsCtrlMulti', key: 'md_ctrl_multi', defOn: true }
    ,{ id: 'settingsLineNumbers', key: 'md_line_numbers', defOn: true }
  ];
