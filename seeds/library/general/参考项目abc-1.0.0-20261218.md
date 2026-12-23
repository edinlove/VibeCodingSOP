# VCSOP 画布键盘快捷键方案（2026-12-18）

## 1. 背景与目标

用户反馈：写思维导图时希望尽量不离开键盘，减少鼠标切换打断思路。本次已实现“正文输入框内 `Shift+Enter` 保存”（可在 设置→快捷键 改为 `Cmd/Ctrl+Enter`、`Alt+Enter` 或关闭，见 README「节点同步与 TodoList（B6）」）。本文分析画布（思维导图）还有哪些操作值得键盘化，并给出可选方案，**等你选定后才实现**。

约束：

- 保持现有功能和交互不变，B6（画布标题光标不跳行首、字段/画布/TodoList 单一真源）与 C1（元数据只读、正文独立入口）约束不得回退。
- 单机、Mac 为主、Windows 保持可用；独立 HTTP 模式只做最小兼容。
- 所有快捷键都必须可在设置中**关闭**，常用项可改键；默认值尽量不与 VSCode、Obsidian、浏览器冲突。
- 只在主页面（iframe 内页面）监听；输入框、textarea、画布标题编辑中不响应画布快捷键。

## 2. 现状盘点

### 2.1 已有的快捷键（`src/pages/main/files.js` 的全局 `keydown`）

| 键 | 作用 | 条件 |
|---|---|---|
| `Tab` | 添加子节点，并自动进入标题编辑 | 未编辑（输入框/textarea/contentEditable 之外）、有选中节点 |
| `Enter` | 添加下方兄弟节点，并自动进入标题编辑 | 同上；画布标题编辑中 `Enter` 只结束编辑（B6.1，不是快捷键） |
| `Shift+Enter` | 添加上方兄弟节点 | 同上 |
| `Delete` / `Backspace` | 删除选中节点（弹出确认框） | 同上 |
| `Esc` | 取消多选 | 仅多选时 |
| `Shift+Enter` | **保存文件**（本次新增） | 仅光标在右侧“正文（Markdown）”输入框内；普通 `Enter` 换行 |
| `Enter` | 结束画布标题编辑 | 画布标题 contentEditable 编辑中 |

### 2.2 只有鼠标才能完成的操作（候选键盘化对象）

| 操作 | 现状入口 | 是否已有键盘替代 | 键盘化价值 |
|---|---|---|---|
| 编辑标题 | 双击画布节点标题 | 新增节点后自动进入；已有节点无 | **高** |
| 同级节点排序（上移/下移） | 拖拽节点 | 无 | **高** |
| 跳转父/首个子节点 | 滚轮/拖动找节点 | 无 | 高 |
| 折叠/展开当前节点子树 | 点击节点右侧 `+ / −` | 无 | 中高 |
| 全部展开/全部折叠 | 工具栏/画布按钮 | 无 | 中 |
| 保存文件 | 工具栏“保存” | 正文框内 `Shift+Enter`（仅正文） | 中高 |
| 保存并生成备份 | 工具栏“保存”已带备份；设置里“立即备份当前文件” | 无 | 中 |
| 打开/新建文件 | 工具栏按钮，文件选择器 | 无 | 中（宿主冲突高，默认关） |
| 导出 Markdown | 工具栏按钮 | 无 | 中 |
| 切换右侧面板（MD 预览 / 节点信息 / TodoList / Prompt / Table / 设置） | 工具栏按钮 | 无 | 低到中 |
| 画布缩放/居中 | 滚轮、缩放按钮、居中按钮 | 无 | 低 |
| 多选 | Ctrl+点击、框选 | 无 | 低（与宿主冲突高） |
| 缩进/提升层级（移动到兄弟的子节点/提升到父的兄弟） | 拖拽 | 无 | 中高（实现成本较高） |

## 3. 键位冲突分析

| 风险来源 | 影响的组合 | 结论 |
|---|---|---|
| 浏览器 | `Cmd/Ctrl+W`、`T`、`N`、`Q`、`Shift+P` 等 | 页面无法拦截，**不采用** |
| VSCode Webview | `Cmd/Ctrl+S`、`P`、`Shift+P`、`W`、`O` | 部分按键可能先被宿主处理，表现为“无反应”；`Cmd+S` 可尝试 `preventDefault`，不保证成功 |
| Obsidian | `Cmd+P`（命令面板）、`Cmd+O`（快速切换）、`Cmd+S`（保存当前编辑器，会抢焦点）、`Cmd+W` | 同上，避免 `Cmd+S` 作为**唯一**保存方式；正文保存已提供 `Shift+Enter` 备选 |
| 浏览器原生焦点导航 | `Tab`、`Shift+Tab` | 画布上 Tab 已占用（添加子节点）；输入框内保持原生 |
| macOS 输入法 | `Shift+Enter`、`Cmd+Enter` 在输入法选字中 | 用 `isComposing`/`keyCode 229` 过滤 |
| 输入框/textarea | 画布快捷键 | 仅在“未编辑”时响应；正文框内的保存键单独处理 |

建议默认键策略：优先用 `F2`、`Alt+方向键`、`Alt+字母` 这类冲突少的组合；`Cmd/Ctrl+S` 作为**可选**项（默认关），正文保存保留 `Shift+Enter` 默认。

## 4. 候选快捷键清单（按优先级）

### P0：强烈建议

| 操作 | 默认键 | 实现要点 | 冲突 |
|---|---|---|---|
| 编辑选中节点标题 | `F2` | 取当前选中节点 DOM 的 `.node-name-area`，进入 contentEditable 编辑并全选标题文字；与 `addChild/addSibling` 的自动编辑一致（复用同一段逻辑，避免两套实现） | 低 |
| 同级上移/下移 | `Alt+Up` / `Alt+Down` | 新增 `moveSiblingOrder(nodeId, dir)`：在父节点 `children` 中与相邻兄弟交换位置（根节点不可）；`saveState()` → `fullRender()` → 选中保持 → `panToNode`；**不改变任何字段**（meta/uuid/正文不动） | 低 |
| 折叠/展开当前节点 | `Alt+C` | 取当前节点，`saveState()`，`node.collapsed = !node.collapsed`，`fullRender()`（与节点右侧 `+ / −` 点击逻辑一致） | 低 |

### P1：有价值，可选

| 操作 | 默认键 | 说明 |
|---|---|---|
| 跳父节点 / 第一个子节点 | `Alt+Left` / `Alt+Right` | `findParent` / `children[0]`，`selectNode(id)` + `panToNode`；无父/子时提示“已是根/无子节点” |
| 上下相邻兄弟跳转 | `Alt+.` / `Alt+,`（可选） | 与上移下移区分；价值中等，可不做 |
| 全部展开 / 全部折叠 | `Alt+Shift+E` / `Alt+Shift+C` | 调用已有 `expandAllNodes/collapseAllNodes`（根节点） |
| 保存文件 | `Cmd/Ctrl+S`（**默认关**，设置开启） | 复用 `saveFile()`；仅在画布（未编辑）时拦截；宿主占用时表现为无反应，提示“快捷键未生效，请用工具栏保存” |
| 保存并备份 | `Cmd/Ctrl+Shift+S`（默认关） | `saveFileWithBackup()` |
| 导出 MD | `Cmd/Ctrl+E`（默认关） | 复用 `exportMD`/下载逻辑 |
| 打开文件 / 新建文件 | 默认关，可开 | 宿主冲突高，`Cmd/Ctrl+O`、`Cmd/Ctrl+Alt+N` 仅作可选 |
| 缩进/提升层级 | `Cmd/Ctrl+]` / `Cmd/Ctrl+[`（默认关） | 成本最高：要处理“移入兄弟的子节点”“提升为父的兄弟”“根节点不动”“折叠状态”“uuid 不变”，约 2 到 3 小时，风险中高 |
| 居中画布 | `Alt+0` | `centerCanvas()`，低价值 |
| 面板切换 | `Alt+1..6` | 切换 MD 预览/节点信息/TodoList/Prompt/Table/设置，需确认不与画布操作冲突 |

### P2：不建议做

多选（框选、Ctrl+点击）键盘化、画布平移/缩放快捷键（浏览器/宿主冲突多、现有滚轮已够用）、字段下拉（Type/Status/Priority/Mainline）键盘化（画布节点上下拉是点击操作，改为快捷键需要额外 UI，价值低）。

## 5. 方案对比（请选择）

| 方案 | 内容 | 工时（估） | 风险 |
|---|---|---|---|
| **A（推荐）：编辑核心包** | P0（`F2` 编辑标题、`Alt+Up/Down` 同级排序、`Alt+C` 折叠）+ P1 的跳父/首子（`Alt+Left/Right`）、全部展开/折叠（`Alt+Shift+E/C`）、保存 `Cmd/Ctrl+S`（默认关）；设置→快捷键 中每项可开关，主要项可改键（预置组合下拉） | 4 到 6 小时 | 中低；排序/折叠改动 `fullRender`，需回归画布、B6、TodoList |
| B：最小包 | 仅 `F2` 编辑标题、`Alt+Up/Down` 排序、`Cmd/Ctrl+S` 保存（默认关） | 1.5 到 2 小时 | 低 |
| C：不改画布 | 仅保留本次“正文框 `Shift+Enter` 保存”（已完成） | 0 | 无 |

推荐理由：A 的每一项都对应你“少用鼠标”的目标，且不引入新的交互范式（都是已有鼠标操作的键盘版）；`F2`、`Alt+方向键` 与 VSCode/Obsidian/浏览器冲突最少。B 更稳，但连续录入时仍要频繁点击；C 维持现状。

## 6. 实现设计（选定后执行）

1. 新增 `src/pages/main/shortcuts.js`：统一注册画布快捷键（`keydown`，与 `files.js` 现有全局 keydown 合并，避免重复监听），提供 `resolveKey(combo, e)` 与 `isEditableTarget(e)`。
2. 默认表与设置：`md_keys_json`（localStorage），形如 `{"editTitle":"F2","moveUp":"Alt+Up","moveDown":"Alt+Down","toggleCollapse":"Alt+C","save":"Cmd+S","saveEnabled":false}`；设置面板“快捷键”分组增加每项的“启用/组合”下拉，并提供“恢复默认”。
3. 冲突检测：启动时检查表内重复组合，Toast + `clientLog('warn')` 提示；宿主冲突无法自动检测，设置页用说明文字提示（`Cmd+S` 可能被 VSCode/Obsidian 占用）。
4. 新函数（最小改动）：`moveSiblingOrder(nodeId, dir)`（`tree.js`）、`startEditNodeTitle(nodeId)`（`layout.js`/`selection.js`，复用 `addChild` 的编辑块）、`toggleNodeCollapse(nodeId)`（`selection.js`）；均不改变字段真源。
5. 测试：`node --input-type=module --check` 每个 `src/**.js`；`npm test`（75 项，服务端/解析器不受影响）；手工用例见第 7 节。
6. 文档：README（快捷键表、设置项）、AGENTS（模块说明）、本文追加“已实施”状态、进度笔记。

## 7. 回归与验证要点

| 编号 | 用例 | 预期 |
|---|---|---|
| K-01 | 选中节点按 `F2`，输入中文后 `Enter` | 进入编辑且全选标题；光标在行末/行首行为与双击一致（B6 光标不跳行首）；`Enter` 只结束编辑，不新建节点 |
| K-02 | 选中中间子节点，`Alt+Up` / `Alt+Down` | 与相邻兄弟交换位置；uuid、字段、正文、journal 不变；画布连线/选中保持；`Cmd+Z` 可撤销（`saveState` 已调用） |
| K-03 | 对折叠节点按 `Alt+C` | 折叠/展开切换；TodoList、Table 视图同步；折叠节点不应影响 `fullRender` 后的选中态 |
| K-04 | 光标在 Title/Module/正文框内按画布快捷键 | 不触发画布操作（输入框/textarea/contentEditable 内不响应） |
| K-05 | `Cmd+S`（若开启） | 保存文件并 Toast；在 VSCode/Obsidian 中若被宿主占用则无反应，不得报错/白屏 |
| K-06 | 设置中关闭某项/改键 | 立即生效，刷新后保留；重复键提示 |
| K-07 | 根节点按 `Alt+Up`/`Alt+Left` | 不报错，提示“已是根节点” |
| K-08 | 保存/排序/折叠后刷新页面 | 数据与刷新前一致；`.bak/` 正常 |

## 8. 需要你决策

请在弹窗中选择 **A、B 或 C**（回复 `A` / `B` / `C`）。选定后我再一次性实现、更新文档，并给出 Mac 验证步骤。如果只想要其中几项（例如只要 `F2` + 排序），也可以回复“B + F2”，我按选择裁剪范围。

## 9. 实施状态（2026-12-18 11:10，用户选 A）

**已实现**（`src/pages/main/shortcuts.js`，`index.js` 最后加载）：

| 操作 | 默认键 | 设置可选组合 |
|---|---|---|
| 编辑选中节点标题 | `F2` | F2 / Alt+E / Cmd+Enter / 关闭 |
| 同级上移 / 下移 | `Alt+Up` / `Alt+Down` | Alt+↑↓ / Cmd+↑↓ / Alt+K/J / 关闭 |
| 折叠 / 展开当前节点 | `Alt+C` | Alt+C / Alt+X / Cmd+. / 关闭 |
| 跳父节点 / 第一个子节点 | `Alt+Left` / `Alt+Right` | Alt+←→ / Cmd+←→ / Alt+H/L / 关闭 |
| 全部展开 / 全部折叠 | `Alt+Shift+E` / `Alt+Shift+C` | 默认 / Cmd+Shift+E/C / 关闭 |
| 保存文件 | **默认关闭**（可能被 VSCode/Obsidian 占用） | Cmd/Ctrl+S / Alt+S / 关闭 |

键表存于 localStorage `md_keys_json`（`{动作: 组合}`，`off` 为关闭）；设置→快捷键 中有每项下拉、恢复默认、重复组合 Toast 警告。画布上 `Tab/Enter/Shift+Enter/Delete/Esc` 保持原样（`files.js`）。

**未实现（A 范围外，待你后续决定）**：缩进/提升层级、打开/新建文件、导出 MD、居中画布、面板切换（Alt+1..6）、上下相邻兄弟跳转（Alt+. / Alt+,）。

**验证**：Windows 侧已通过 esprima 语法检查与 `tmp/check_esm.py`（把 `src/` 扁平复制到 `tmp/esm/` 后运行）：28 个模块解析通过、236 个导出名、导入全部解析、无未声明名字；**未在 Mac 运行**。用例见《VCSOP-D1D2主页面模块化验证》D2-06c。
