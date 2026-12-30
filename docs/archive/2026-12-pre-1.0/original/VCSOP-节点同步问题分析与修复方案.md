# VCSOP 节点同步问题分析与修复方案（B6）

> 状态：**B6 已编码，待 Mac 验证**（2026-12-17）。用户选择：1A（现在修）+ 2A（TodoList 排序/筛选方案 A）。
> 范围：index.html、styles/main.css；不涉及 server.js、迁移工具、数据格式 v2。

## 1. 结论与根因

这些现象不是 Markdown 数据格式 v1 的问题，而是前端存在多份可写状态：节点字段、元数据 textarea、localStorage 暂存快照。每次编辑触发全量重绘与反向解析，旧快照/旧文本会覆盖新编辑。

| 编号 | 现象 | 根因 |
|---|---|---|
| S1 | 元数据框第一行输入时光标跳到第二行 | input 调用 syncPanelToNode → fullRender 重写 textarea，光标按旧偏移恢复；首行标题未解析 |
| S2 | 画布改标题，元数据框不同步 | updateSingleNode 只有无暂存才重生成 nodeInfo；syncPanelFromNode 优先旧暂存文本 |
| S3 | 画布 Type R→P 后元数据仍是 requirement... | 旧暂存文本覆盖字段；解析用新类型标签找旧 requirement 行，匹配不到 |
| S4 | 画布改 Priority/Status，右侧按钮不高亮 | 暂存文本解析回旧字段，视图再按旧值高亮 |
| S5 | Module 输入框无法输入 | syncPanelToNode 把旧 nodeTextarea 解析回节点，覆盖刚输入的 module |
| S6 | TodoList 各 tab 不实时刷新 | 只在按钮 click 渲染，节点变更没有刷新钩子 |
| S7 | 编辑体验不稳定 | 每次 input 全量重绘并重写 textarea/DOM/MD 编辑器，无编辑保护 |

## 2. B6 已实现的同步契约（单一数据源）

1. **节点字段是唯一真源**：textarea、右侧面板、画布、TodoList 都是派生视图；generateMetadata(node) 是 nodeInfo 的唯一生成器。
2. **暂存降级为崩溃恢复缓存**：编辑中不再读取 restoreTempSave 覆盖节点；只在打开文件时合并旧暂存。保存、备份保存、自动保存成功后会清理该文件暂存并取消待执行的暂存定时器，避免旧草稿下次打开时覆盖新文件。
3. **textarea 编辑**：解析首行标题、代码块字段、正文 request；解析期间不回写该 textarea，光标不跳。失焦时规整为 generateMetadata。
4. **ownerId 防串节点**：三个元数据 textarea（nodeTextarea、nodeInfoTextarea、mdNodeTextarea）各自带 dataset.ownerId。聚焦中切换节点时不改写聚焦 textarea；失焦按 ownerId 写回原节点；节点已删除则丢弃该次失焦解析；聚焦旧 textarea 后再输入新节点时，聚焦处理器显示新节点内容。
5. **面板输入**：Title/Module/Created/EstDays 直接写字段并增量刷新，不逐键 fullRender；Module 即时反映到 requirement/feature/prompt 的 Module 行。
6. **画布标题/下拉**：标题即时更新标题 span、Title 输入框、元数据；下拉统一走 applyFieldToNode（saveState、字段、继承、重生成 nodeInfo、fullRender）。Type 改变后元数据前缀按新类型重写。
7. **解析兼容任意类型前缀**：syncCodeBlockFieldsToNode 按 Status/Priority/Mainline/Module/UUID/Created/EstDays/AITaskJournal 后缀识别，Type 切换后即使旧文本是 requirement* 也能正确读取；写出统一使用当前类型前缀。
8. **TodoList**：activeTodolistTab + 150ms 防抖刷新；排序/筛选控件；用户选择排序后保留设置；搜索 tab 隐藏排序/筛选。
9. **旧接口保留但无调用**：syncPanelFromNodeLegacy、syncPanelToNodeLegacy、setupPanelEventsLegacy 仅为回滚保留；init 调用新 setupPanelEvents。B6 验证通过后可在 D 阶段删除。

## 3. TodoList 排序/筛选（方案 A）

| 项目 | 规则 |
|---|---|
| 默认排序 | 主线/进行中：优先级 5→1，同级按 Created 早→晚；超时：逾期最多的在前（Created + EstDays 最早） |
| 排序下拉 | 优先级、逾期天数、创建时间、预期到期日、标题（A→Z，中文按 localeCompare） |
| 筛选下拉 | 状态 N/O/D/U/C、优先级 1–5、主线红/绿；Module 为包含匹配，忽略大小写 |
| 分组 | 保持按父节点分组，组内按上述规则排序；空组不渲染；折叠状态保留；组标题仍按父节点优先级排序 |
| 刷新 | 节点字段变更、画布标题/下拉、面板输入、TodoList 下拉、撤销/重做、打开文件后，当前 tab 自动重绘 |
| 设置 | 排序选择后 dataset.userChanged='1'，切 tab 保留；未手动选择时，切到超时 tab 显示“逾期天数” |

## 4. 验证清单（R-SYNC，Mac 上执行）

先备份 todo/、prompt/ 到 ./tmp/，执行 node --check 与 npm test（B6 未改这些文件，预期仍 37 项）。启动 node server.js，访问 http://localhost:5501。

| 编号 | 操作 | 预期 | 结果 |
|---|---|---|---|
| R-SYNC-01 | 元数据框第一行、代码块行、正文行分别连续输入 20 个字符 | 光标不跳行，无丢字；首行修改同步标题、画布、Title 输入框 | |
| R-SYNC-02 | 画布双击改标题（中文/空格），再点别处失焦 | 元数据、Title 输入框、MD 面板一致；不触发新节点 | |
| R-SYNC-03 | 画布 Type R→P→F | 元数据前缀随之 requirement→prompt→feature；右侧 Type 高亮一致；保存后重开一致 | |
| R-SYNC-04 | 画布改 Priority/Status/Mainline | 右侧对应按钮立即高亮；节点底色/边框一致；TodoList 当前 tab 立即反映 | |
| R-SYNC-05 | Module 输入框连续输入 10 个字符 | 不丢字；元数据 Module 行与输入框一致；有子节点时继承行为不变 | |
| R-SYNC-06 | 元数据框改 Status/Priority/Module/首行标题 | 右侧按钮、画布、MD 面板同步；Type 变化后再改旧前缀行也不回退 | |
| R-SYNC-07 | 连续切换 3 个节点，在 A 输入框编辑后直接点击 B（不先失焦） | B 不被 A 的旧文本覆盖；A 的编辑写回 A；ownerId 生效；暂存键按 uuid 独立 | |
| R-SYNC-08 | 编辑后刷新浏览器再打开文件；保存成功后重新打开 | 草稿在打开时合并；真实保存成功后暂存清理，不重复提示未保存，不被旧草稿覆盖 | |
| R-SYNC-09 | TodoList 打开主线/进行中/超时；在画布改 Status/Priority/标题/Module | 当前 tab 自动刷新，无需来回切换 | |
| R-SYNC-10 | 分别选择 5 种排序、状态/优先级/主线/Module 筛选；切 tab | 排序正确、空组消失、设置保留；搜索 tab 不显示排序/筛选 | |
| R-SYNC-11 | 保存后检查文件；Ctrl+Z / Ctrl+Y | 文件与画布一致；撤销/重做后面板、元数据、TodoList 一致 | |
| R-SYNC-12 | MD 面板手动编辑 → 暂存 → 保存；节点信息弹窗/暂存按钮 | 不把旧文本回灌画布；元数据前缀与字段一致；Console 无本项目报错 | |

## 5. 已知限制（B6 未扩展）

- MD 面板仍以画布导出为准：节点编辑刷新 MD 编辑器时会覆盖用户手动编辑的未保存 MD 文本（沿用原设计）。需要保留手动编辑时，先暂存/保存，或在 MD 面板完成编辑。
- Builder 追加 journal 时，如果用户正在编辑同一节点元数据 textarea，聚焦 textarea 不回写；下次失焦会以 textarea 内容覆盖本次 journal 追加。建议验证时先退出编辑再点 Builder。
- 根节点标题与文件名：打开文件仍以文件名作根标题（沿用 A5 规则），保存时按根标题改名；不新增自动迁移。
- 本机（Windows SMB）无 Node，B6 未做 JS 语法检查、未运行自动测试或浏览器验证；需要 Mac 上检查 Console 与上面清单。
- 安全与篡改类风险按已确认范围不做；Zotero 等浏览器扩展报错属噪音。

## 6. 下一步

B6 验证通过后，按计划进入 C1 数据格式 v2（标题 + vcsop JSON 块 + 正文，journal 只存元数据，不写正文，不做旧格式兼容）。B6 的单向同步与 ownerId 契约可直接复用。

## 7. B6.1 画布标题光标修复（2026-12-17）

**现象**：画布节点双击编辑标题后，光标始终在行首，输入内容只出现在最前面，中文输入法退化为英文输入。用户要求修复前评估是否会让 B6 已修好的“元数据第一行改标题”等功能回退。

**根因**：`bindSingleNodeEvents` 的画布标题 `input` 处理器调用 `refreshNodeViews(node, { replaceCanvas: false })`。其增量分支每次都用 `titleSpan.textContent = node.title` 回写正在 contentEditable 编辑的文本节点，导致选区被重置、输入法组合被打断。右侧 Title 输入框与三个元数据 textarea 的焦点保护逻辑本身没有问题。

**修复（只改一条编辑链路）**：

1. 画布标题输入调用 `refreshNodeViews(node, { replaceCanvas: false, skipCanvasTitle: true })`。
2. `refreshNodeViews` 的增量分支仅在未设置 `skipCanvasTitle` 时回写画布标题文本；失焦后的 `updateSingleNode` 仍做正常完整刷新。
3. 不修改 `applyPanelField`、`onMetadataTextareaInput`、`normalizeMetadataTextarea`、`resolveTextareaOwner`、暂存恢复/清理、TodoList 排序筛选，也不改变元数据 textarea 的 `replaceCanvas: true` 路径。因此元数据第一行改标题、画布标题同步、ownerId 防串节点保持原有行为。

**验证**：新增 R-SYNC-13（画布标题中文/英文/输入法光标，右侧 Title 与元数据同步）、R-SYNC-14（重新验证元数据第一行改标题及切换节点，确认 B6 不回退）。代码仍未做 Node/浏览器运行验证，请在 Mac 上执行。
