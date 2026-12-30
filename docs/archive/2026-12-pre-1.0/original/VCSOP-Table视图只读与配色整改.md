# VCSOP Table 视图只读与配色整改

日期：2026-12-18。Windows 侧已完成编码与 esprima 语法复检，**未运行 `node --check`/`npm test`，未在浏览器中目视验证，不宣称通过**；请按第 3 节在 Mac 验证。相关文档：[设置与日志整改验证](./VCSOP-设置与日志整改验证.md)、[用户配合清单](./VCSOP-C2到C4用户配合清单.md)、[README](../../../../README.md)、[审查总览](./VCSOP-审查总览与整改清单.md)。

## 1. 用户反馈与评估结论

| # | 反馈 | 排查结论 |
|---|---|---|
| 1 | 部分行灰白底 + 白字；ID 前列与 ID 后列底色不同 | Tabulator 默认 CSS 运行时追加，`.tabulator-row.tabulator-row-odd { background:#f7f7f7 }` 与页面样式同特异性且晚加载 → **奇数行为灰白底**；ID 及之后列有 `.readonly-cell{background:#262626 !important}` 覆盖，所以 ID 前后列颜色不同。页面样式给单元格设白字，奇数行因此白字白底 |
| 2 | Table 里改节点后，画布/节点数据不更新；建议改只读 | 评估结论：**同意只读**。父页面 `cellEdited` 只做 `node[field]=value` + 右侧面板刷新，**未经过 B6 的 `applyFieldToNode()`**（撤销栈、继承、`nodeInfo` 重生成、`fullRender()` 都缺失），Type/Status 变更也不会触发 TodoList/MD 面板同步；`tempSave` 走另一条路径才 `fullRender`。表格编辑还会与“节点字段唯一真源、元数据只读视图”的约束冲突，维护成本高、收益低 |
| 3 | Table 中点击行“似乎是选中操作”，没必要 | **同意去掉**。点击行会触发 `rowClick` → `nodeSelected`（父页面选中该节点并刷新右侧信息栏），同时 Tabulator `selectable: true` 给行加蓝底。删除这两处及 `highlightNode` 分支、选中样式；表格只展示，选中节点只在画布/右侧信息栏进行 |

方案：Table 视图只读展示；编辑统一在画布/右侧信息栏；面板打开时节点数据变化自动同步；配色统一为深色底 + 亮色文字，ID 前后列不再有色差（按用户意见“实现困难就统一黑底白字”，此处已能实现统一，直接统一）。

## 2. 修改内容

`table-viewer.html`

- 列定义去掉所有 `editor`/`editorParams`；删除 `cellEdited`、`modifiedData`、`convertDataForSave`、`boolToMainline`、`numToPriority`、工具栏“暂存”按钮及其 CSS；只保留刷新、导出 CSV。
- `renderRows()`：新建表格或刷新数据；刷新时保留表头筛选（`getHeaderFilters/setHeaderFilterValue`）与滚动位置；数据为空时销毁表格并显示空状态。
- 配色：所有行（奇/偶/悬停）统一 `#1e1e1e` 底、`#f2f2f2` 字，单元格背景透明，`!important` 覆盖 Tabulator 默认奇数行灰白底；ID 及之后列的 `.readonly-cell` 不再单独改底色。
- 表头维持深灰底白字、筛选框白底黑字（上一轮修正保留）。
- **点击行不选中（2026-12-18 00:25 追加）**：删除 `rowClick`（原发送 `nodeSelected`）、`selectable: true`、`highlightNode` 消息分支，以及 `.tabulator-row.tabulator-selected` 两条样式；表格不可选中，悬停轻微提亮保留。

`index.html`

- 删除 `cellEdited` 与 `tempSave` 消息分支（只读后不再存在这两种消息）。
- 新增 `scheduleTableUpdate()`：在 `fullRender()` 与 `refreshNodeViews()` 之后调用，**300ms 防抖**；仅当 Table 面板打开且 iframe 就绪时，向 `tableViewIframe` 推送 `updateData`（节点数据 + 文件名）。画布标题实时输入时也通过 `refreshNodeViews` 同步。
- `refreshData`（刷新按钮）仍调用 `initTableView()`。
- **点击行不选中**：删除 `nodeSelected` 消息分支（Table 不再通知父页面选中节点/切换右侧信息栏）。

未改 `server.js`、`js/parser.js`、`prompt/*.html`、测试文件；`npm test` 仍预期 74 项。

## 3. Mac 验证步骤

前置：停掉正在运行的服务；数据备份命令见[设置与日志整改验证](./VCSOP-设置与日志整改验证.md)步骤 0。

### 步骤 1：语法检查与自动测试

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
node --check server.js && node --check test/server.test.js
echo "syntax exit: $?"
set -o pipefail; npm test 2>&1 | tee ./tmp/vcsop-table-test.log; rc=$?; echo "test exit: $rc"; set +o pipefail
```

预期：语法退出码 0；**74 项**全部通过，`test exit: 0`（本轮未改测试与服务端，应与此前一致）。

### 步骤 2：配色

```bash
MD2MIND_WORK_DIR=./tmp/table-work node server.js
```

浏览器打开 `http://localhost:5501/index.html`，打开/新建一个测试文件，工具栏打开 Table 视图：

- TBL-00：所有行（含奇数行、悬停行）均为深色底 + 亮色文字，**不再有灰白底白字**；ID 列之前与之后的列底色一致；悬停行轻微提亮。
- 表头深灰底白字、加粗；筛选输入框白底黑字；表头文字被截断时鼠标悬停显示完整标题。

### 步骤 3：只读

- TBL-01：点击/双击 Title、Type、Status、Priority、Module 单元格，**不出现输入框或下拉**，数据不变；工具栏只有“刷新”“导出”两个按钮。
- TBL-02：Table 中点击任意行 → **行不变色（无选中蓝底/高亮）**，右侧信息栏不切换，画布不变化；连续点击多行同样无选中效果。
- TBL-03：导出 CSV 正常；表头筛选（如 Type 输入 R）可正常过滤。

### 步骤 4：自动同步

- TBL-04：Table 打开的情况下，在画布修改 Title / Type / Status / Priority / Module、新建/删除节点 → Table 对应行约 0.3 秒内更新；之前设置的筛选、滚动位置保持。
- TBL-05：画布标题实时输入（contentEditable）时，Table 同步更新；光标不跳、输入法正常（B6 回归）。
- TBL-06：切到另一个文件（Table 打开时）→ Table 刷新为新文件节点；无文件时提示“请先打开Markdown文件”。
- TBL-07：表格获得焦点后按 ↑/↓ 方向键 → 不出现选中行蓝底；滚动与表头筛选仍正常。

### 步骤 5：清理

```bash
rm -rf ./tmp/table-work
```

## 4. 回滚

本轮只改 `table-viewer.html` 与 `index.html`（两个文件各自在上一轮修改前无独立备份；如需回滚可从 git 恢复，或告知我补备份）。`logs/`、`tmp/` 不受影响。

## 5. 状态记录

| 日期 | 事项 | 状态 |
|---|---|---|
| 2026-12-18 00:11 | Table 视图只读 + 配色编码完成（Windows 侧 esprima 复检通过） | 待 Mac 验证（步骤 1～5） |
| 2026-12-18 | `npm test` 74 项、TBL-00～06 | 待 Mac 执行，未宣称通过 |
| 2026-12-18 00:26 | 去掉点击行选中（`table-viewer.html`/`index.html` 编码完成，esprima + CSS 括号检查通过） | 待 Mac 验证（TBL-00～07） |
