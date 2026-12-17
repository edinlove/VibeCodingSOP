# B6 节点同步修复：实现进度（2026-12-17）

用户选择：1A（现在修 B6）+ 2A（TodoList 排序/筛选 A 方案）。
用户可见文档：[节点同步问题分析与修复方案](VCSOP-节点同步问题分析与修复方案.md)。

## 已完成（index.html 编辑，未经 Node 语法检查；本机无 Node）
1. fullRender：移除 restoreTempSave 读取；调用 syncPanelFromNode()；scheduleTodolistRefresh()。
2. updateSingleNode：总是 generateMetadata + refreshNodeViews；不再读暂存。
3. 画布标题 input：更新 node.title、titleInput、refreshNodeViews({replaceCanvas:false})；blur 走 updateSingleNode。
4. 画布 dropdown 点击：改走 applyFieldToNode(node, field, val)（saveState、cascade、regenerate、fullRender）。
5. 旧函数改名保留（不调用）：syncPanelFromNodeLegacy / syncPanelToNodeLegacy / setupPanelEventsLegacy；新增 setupPanelEvents()。
6. 新增辅助：setElValueIfIdle、setConfigButtonStates、refreshNodeViews（单一数据源派生视图，聚焦 textarea 不回写）、syncPanelFromNode（新）、syncPanelToNode（no-op）、regenerateAllNodeInfo、applyFieldToNode、applyPanelField、applySelectorField、onMetadataTextareaInput、normalizeMetadataTextarea、scheduleRefreshMdEditor、scheduleTodolistRefresh。
7. setupPanelEvents()：Title/Module/Created/EstDays/Batch Module/Batch EstDays/三类元数据 textarea 输入+blur/选择器 click 委托；不再调用 syncPanelToNode。
8. 移除 nodeInfoTextarea 与 mdNodeTextarea 的旧双向 input 监听（由新 setupPanelEvents 统一处理）。
9. syncCodeBlockFieldsToNode：新增标题解析 extractTitleFromNodeInfo；解析 Created/EstDays；nodeInfo=generateMetadata(node)（不再保存原始文本）。
10. updateNodeJournal：移除 Step1 旧输入解析；Step7 syncPanelFromNode()（不再 skip 暂存）。
11. loadTodoFileWithEnv：加载文件时 applyAllTempSaves() + regenerateAllNodeInfo()（暂存只在打开文件合并）。
12. TodoList：HTML 增加 todolistControls（排序/筛选/Module 输入）；新增 activeTodolistTab、showTodolistControls、todolistSortMode、filterTodolistNodes、sortTodolistNodes、renderActiveTodolist、控件监听；三个 tab 接入 filter/sort；分组渲染前重排；todolist dropdown 改 applyFieldToNode；nodeSearchBtn 隐藏控件。
13. syncNodeConfigToCanvas 改为旧接口包装（fullRender）；createTodolistDropdown 不再手工更新节点/样式。

## 待办（下一步）
- 给 syncCodeBlockFieldsToNode 的类型前缀匹配加归一化：按 Status/Priority/Mainline/Module/Created/EstDays/UUID/AITaskJournal 后缀匹配（兼容 requirement/feature/prompt 任意前缀）。
- 审查：全文件重复函数名/未定义引用（无 grep/Node，可 read 关键片段）；检查 refreshNodeViews 在 init 前调用（scheduleTodolistRefresh/renderActiveTodolist 的 var 提升）。
- 更新 B 阶段验证清单、审查总览、README（B6 条目）；新增 R-SYNC-01..12 验证清单（见分析方案第 4 节）。
- 回复用户：B6 编码完成，请 Mac 执行 node --check（index.html 内嵌脚本需用户浏览器验证，无独立 js 文件）、集中验证 R-SYNC-01..12 和排序/筛选；说明未运行测试。
- C1 数据格式 v2 在 B6 验证通过后再做。

## 关键风险
- `setupPanelEventsLegacy` 保留但未调用；如果 init 调用 setupPanelEvents 时被同名旧声明覆盖，会造成旧逻辑继续运行。请检查函数声明顺序/重复定义。
- `refreshNodeViews` 调用 `updateBasicInfo`、`formatJournalDisplay`、`createNodeEl`，均在 IIFE 内声明（函数提升），init 在脚本末尾执行，正常。
- `scheduleTodolistRefresh` 首次 fullRender（init）时 todolistOpen=false，不会触发 renderActiveTodolist。
- 节点 metadata textarea 第一行标题现在可编辑（同步 Title/画布）；失焦时规整为 generateMetadata；如用户希望第一行只读，可后续调整。
- 暂存恢复只在打开文件时合并；保存时仍 applyAllTempSaves（旧逻辑）可能再次回放旧暂存覆盖新编辑，需要后续把 saveFile/saveFileWithBackup/autoSave 中的 applyAllTempSaves 改为仅在显式恢复/打开文件使用（目前仍调用，可能再次引发旧快照覆盖）。这是剩余高风险项，优先修复。

## 2026-12-17 00:31 更新

- 已完成 ownerId：refreshNodeViews/updateNodeInfoPanelContent/updateNodePanel 仅在非聚焦 textarea 写 ownerId；onMetadataTextareaInput/normalize 使用 resolveTextareaOwner（ownerId 节点不存在则返回 null，不写到新选中节点）；bindMetadataTextarea 增加 focus 处理器。
- 已删除保存/自动保存/visibilitychange 的 applyAllTempSaves 回读（仅 loadTodoFileWithEnv 保留）；保存成功 clearTempAfterSave（取消 autoTempSaveTimer + 清 localStorage 键），避免旧草稿重开覆盖。
- fullRender(opts) 支持 skipTempSave；打开文件调用 fullRender({skipTempSave:true})；refreshNodeViews 不再自动暂存；面板输入/画布标题/updateSingleNode/applyFieldToNode 等显式触发。
- syncCodeBlockFieldsToNode 支持任意 requirement/feature/prompt 前缀；TodoList 默认排序显示同步（showTodolistControls 设置 select.value）、逾期排序在任意 tab 一致、Created 日期支持空格转 T；#todolistControls CSS 已加。
- 节点信息弹窗/NodeInfo 暂存按钮改用 regenerateAllNodeInfo + refreshNodeViews，移除未定义 render() 调用。
- 已更新文档：节点同步问题分析与修复方案（B6 已编码待验证）、B 阶段验证清单（第 6 节 R-SYNC-01..12、反馈第 8 项）、审查总览（B6 行/决策/看板/变更记录/关联文件）、任务明细（B6 节）、B 阶段实现笔记、README（功能/暂存/节点同步与 TodoList/测试）。AGENTS.md 尚未加 B6 索引。
- 所有编辑未经 Node 语法检查/运行；需 Mac 用户 node --check + npm test（37 项）+ http://localhost:5501 按 R-SYNC 验证。index.html 内联脚本无法 node --check，需浏览器 Console。
- 剩余：AGENTS.md 追加 B6 索引（可选）；复查 docs 与代码一致性；最终回复用户（文件链接、验证命令、已知限制、统一反馈）。B6 验证通过后才开始 C1（数据格式 v2）。

## 收尾复查补充（2026-12-17 00:35）

复查时发现并修正两处：一是工具栏“保存”及“保存并备份”改名成功后只清理新文件名的暂存，旧文件名的暂存键会遗留，重新打开旧文件时可能被旧草稿覆盖；现已同时清理旧名与新名，并统一调用 clearTempAfterSave 取消待触发的自动暂存定时器。二是节点信息弹窗/面板的“暂存”按钮原先按当前选中节点解析 textarea，切换节点后可能写错节点；现改为 resolveTextareaOwner。另补齐 styles/main.css 中 #todolistControls 的样式。代码仍未做 Node/浏览器运行验证，仍按 VCSOP-B阶段验证清单.md 第 6 节在 Mac 上集中验证。

## B6.1 画布标题光标修复（2026-12-17 10:23）

用户报告画布标题编辑时光标始终在行首、中文输入法只能输入英文字符。根因是画布标题 input 处理器每键调用 refreshNodeViews({replaceCanvas:false})，该分支用 textContent 回写正在 contentEditable 编辑的文本节点，重置选区并打断输入法。修复为新增 skipCanvasTitle 选项，画布标题输入时跳过该文本节点回写；右侧 Title、元数据 textarea、MD 面板照常同步，失焦后 updateSingleNode 正常完整刷新。未改 B6 的 applyPanelField、textarea ownerId/解析/暂存/TodoList 逻辑。新增 R-SYNC-13/14 验证（画布标题光标 + 元数据标题回归），代码未经运行验证，请按 B 阶段验证清单在 Mac 上集中反馈。

## B 阶段自动测试修复（2026-12-17 10:35）

首次自动测试为 31/37，6 项失败（gzip/Vary、doctor 正常孤儿模板、merge 冲突路径、大小写改名后报告校验、doctor 正常数据、CLI doctor）。已修 `scripts/vcsop-data.js` 的 doctor 等级/退出码、冲突路径前缀、改名路径映射，以及 `test/server.test.js` 的 Vary 断言；未改 B6.1 的 index.html、styles/main.css，也未改用户数据。完整记录见 [B 阶段自动测试修复记录](./VCSOP-B阶段自动测试修复记录.md)。需 Mac 重新执行 npm test（预期 37 项，以新日志为准），再继续 R-SYNC-01..14；C1 未开始。
