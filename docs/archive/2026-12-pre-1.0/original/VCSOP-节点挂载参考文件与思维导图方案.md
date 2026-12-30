# VCSOP 节点挂载参考文件与思维导图：方案（v2，2026-12-24）

> 状态：**已实施（2026-12-24）**。第 1 节为用户已确认的决策；第 11 节 Q1–Q7 已全部接受；实施结果与两处设计调整见第 12 节。Windows 自动测试 205/205、`npm run build` 通过；三宿主实机 UI 验收待做（含 Mac 系统文件对话框首次权限）。

## 1. 已确认的决策（2026-12-24）

| 编号 | 决策 |
|---|---|
| D1 | 参考文件允许直接指向数据目录外的路径 |
| D2 | 保留外链（http/https），只显示文字，不打开 |
| D3 | 挂载项在画布上表现为：从 A 节点引出连接线，末端是图标。参考文件用 `assets/icon-referencefile.png`，外链用 `assets/icon-hyperlink.png`；导图展开时用 `assets/icon-mindmap-open.png`，折叠时用 `assets/icon-mindmap-close.png`。点击参考/外链图标，在图标后显示地址（过长截断）；点击导图图标，把被挂导图的根节点作为该图标下的子节点加载，根节点默认折叠，逐级展开 |
| D4 | 一次做完，不分期 |
| D5 | 被挂导图、参考文件链接、超链接**全部**进入 Deck 结构快照（选项 C） |
| D6 | 画布上的投影只读，不允许编辑被挂载的导图；编辑须“打开为当前文件” |

四张图标已放入 `assets/`（200×200 PNG），打包检查脚本按源码引用自动收集资产，无需手工登记。
挂载入口图标 `assets/icon-attach.png` 已放入（200×200 PNG）。

## 1.1 挂载入口与交互（2026-12-24 第二轮：按你的方向重写，替代上一版入口方案）

上一版（画布节点按钮菜单、信息栏挂载区、拖放、三个小对话框）作废。本版按你提出的“挂载编辑”页面展开。

### 1.1.1 入口：节点配置信息标题行的“挂载”按钮

右侧信息栏“节点配置信息”这一行，按钮组的“折叠/展开”按钮（`toggleConfigBtn`，`icon-infobar-reduce.png`）**左侧**新增一个同样大小的图标按钮：`icon-attach.png`，结构与旁边的按钮完全一致（`<div class="icon-btn" data-tooltip="挂载"><img/><span class="toast">挂载</span></div>`），鼠标悬停显示“挂载”提示。

- 有挂载时按钮右上角显示数量小角标（如“3”），无挂载不显示角标；
- 多选多个节点或选中投影节点（只读）时，按钮置灰并提示“挂载编辑只针对单个节点”；
- 当前文件格式错误（`parseError`）时按钮置灰，防止编辑后无法保存。

### 1.1.2 “挂载编辑”页面

```
┌ 挂载编辑 — 节点：第 3 章 数据采集 ───────────────────────────── [×] ┐
│                                                                     │
│  思维导图 [打开]          参考文件 [打开]          超链接              │
│  ┌──────────────────┐   ┌──────────────────┐   [https://…      ][添加] │
│  │ 🗺 调研记录.md  [×]│   │ 📄 接口规范.pdf [×]│   ┌──────────────────┐ │
│  │ 🗺 需求清单.md  [×]│   │ 📄 D:\资料\…xlsx[×]│   │ 🔗 https://a.com [×] │
│  │                   │   │  D:\资料\旧数据.xlsx │   │ 🔗 https://b.org/x[×]│
│  └──────────────────┘   └──────────────────┘   └──────────────────┘ │
│  （空：未挂载思维导图）  （空：未挂载参考文件）    （空：未添加超链接）   │
│                                                                     │
├─────────────────────────────────────────────────────────────────────┤
│ 思维导图 2 · 参考文件 2 · 超链接 2 · 无缺失                     [取消] [保存] │
└─────────────────────────────────────────────────────────────────────┘
```

- **覆盖范围**：覆盖思维导图画布区域（顶部工具栏以下、右侧节点信息栏以左），右侧“节点配置信息”保持可见，因为入口在那里，取消后能直接看到节点；
- **布局**：标题行 + 三列等宽区域（`grid-template-columns: repeat(3, 1fr)`，列间用 1px 分隔线）+ 底部状态行；
- **字号**：正文 12px、标题 13px、行高 1.5，沿用设置页面的 CSS 变量（`--bg-module`、`--border-separator`、`--text-*`）与 `.icon-btn`、`.toast`、`.btn-primary`/`.btn-cancel`，不引入新风格；
- **图标**：“打开”用 `icon-open.png`；删除用 `icon_node_delete.png`；“添加”用 `icon-list-add.png`；条目图标：导图 `icon-mindmap-close.png`，参考文件 `icon-referencefile.png`，超链接 `icon-hyperlink.png`；关闭用现有 `×`；
- **遮罩**：用 `position:absolute` 覆盖画布容器（不用 `position:fixed` 全屏遮罩），保证右侧信息栏可操作；
- **键盘**：Esc = 取消（有改动时先确认），Ctrl+S 在挂载编辑打开时只作用于挂载编辑，不触发全局保存。

### 1.1.3 第一列：思维导图

- 点击“打开”复用现有“打开文件”弹窗（`filePickerOverlay`），进入**选择模式**：隐藏每行的下载、归档按钮，点击文件名即“选中并加入列表”，弹窗不关闭，可以连续选多个，点 `×` 关闭弹窗回到挂载编辑；
- 当前文件本身不可选（提示“不能挂载当前文件”）；
- 列表行：图标 + 文件名 + 修改时间（来自 `/api/todo/files`）+ 删除按钮；保存时一次调用 `/api/links/check` 取得根标题并写入 `title`，根标题作为第二行小字显示（读取失败不影响保存）。

### 1.1.4 第二列：参考文件

- 点击“打开”调用本机系统文件对话框（见 1.1.7），**只能选文件、不能选文件夹，不校验格式**；选中后文件名 + 绝对路径加入列表；
- 路径过长时中间截断（`D:\资料\…\旧数据.xlsx`），悬停显示完整路径；
- 重复选中同一路径时忽略并提示“已存在”；
- 对话框不可用时，第二列“打开”按钮旁出现“粘贴路径”小入口，输入绝对路径回车即可加入；
- 只保存链接，不读取、不复制、不打开文件。

### 1.1.5 第三列：超链接

- 输入框 + “添加”按钮；回车等同添加；
- 只接受 `http://`、`https://` 开头；未写协议时提示“请以 http:// 或 https:// 开头”（是否自动补 `https://` 见待确认 Q4）；
- 重复网址忽略并提示“已存在”；列表行：链接图标 + 网址（过长截断，悬停显示全文）+ 删除。

### 1.1.6 底部状态行与保存

| 元素 | 内容 |
|---|---|
| 左侧统计 | “思维导图 N · 参考文件 N · 超链接 N”，有缺失/无效时追加“· 缺失 N”“· 无效 N”（参考文件是否存在，保存前批量 `stat`） |
| 取消 | 丢弃本次修改，返回画布；有新增/删除时先确认 |
| 保存 | 一次性完成：写入节点 `links` → 立即重建该节点的挂载图标节点与连线 → 更新画布 → 更新右侧信息栏（挂载数量行）→ 标记“未保存修改”（沿用现有未保存检测）→ 关闭挂载编辑 → Toast“已保存挂载：导图 2 / 参考 2 / 链接 2” |

保存时按“路径/网址”做差量（新增分配 UUID，删除的移除，已有条目保持不变）；超过上限（50 条）时拒绝保存并提示。被挂导图的画布展开状态：新增的导图默认折叠；已展开的导图在保存后保持展开（若文件已删除则收起并标缺失）。

### 1.1.7 本机文件对话框（参考文件的关键技术点）

浏览器、VS Code 网页视图、Obsidian 嵌入页面都拿不到 `<input type="file">` 的绝对路径，所以由本地服务端弹出系统对话框：

| 宿主 | 实现 | 说明 |
|---|---|---|
| Windows（网页 / VS Code / Obsidian 桌面） | Node `child_process.spawn` 调用 `powershell -STA -NoProfile -Command`，使用 `System.Windows.Forms.OpenFileDialog`（`Multiselect=false`、`CheckFileExists=true`、标题“选择参考文件”，置顶显示） | 返回所选绝对路径；用户取消返回空 |
| macOS（同上三宿主） | `osascript -e 'POSIX path of (choose file with prompt "选择参考文件")'` | 首次调用系统可能询问“允许控制 Finder/系统事件”，允许一次即可；取消时退出码非 0，视为取消 |
| Linux（网页） | 有 `zenity` 则 `zenity --file-selection`，否则提示用“粘贴路径” | 可选支持 |

- 接口：`POST /api/dialog/open-file`（仅本机监听 127.0.0.1，服务端只接受来自本页面源的请求；不读取文件内容，只返回路径字符串，并 `stat` 确认是文件）；
- 超时 120 秒，超时或失败时前端提示并展开“粘贴路径”入口；
- 三端统一走这个接口，保证行为一致（符合“三端必须统一”）。

### 1.1.8 日志（便于定位问题）

| 位置 | 事件 | 内容 |
|---|---|---|
| 前端 `clientLog` | `attach.open` | 节点 id、现有挂载数 |
| 前端 | `attach.pick.map` / `attach.pick.ref` / `attach.add.url` / `attach.add.dup` / `attach.add.invalid` | 路径或网址、结果 |
| 前端 | `attach.save` | 新增/删除/保留数量、耗时、节点 id |
| 前端 | `attach.render` | 图标节点数量、连线重绘耗时 |
| 前端 | `attach.load.map` / `attach.cycle` / `attach.missing` / `attach.parse-error` | 被挂导图路径、节点数、耗时、原因 |
| 服务端 `logs/` | `[attach] dialog.open` / `dialog.result` / `dialog.error` | 平台、耗时、退出码（不记录文件内容） |
| 服务端 | `[links] check` | 条目数、缺失数 |

日志跟随现有 `config.json` 的 `debugLog` 开关；VS Code 插件可在输出面板“VibeCodingSOP”查看服务端日志。

## 2. 核心原则

| 原则 | 内容 |
|---|---|
| 只存链接 | 节点上只记录路径/网址；被挂导图不复制进当前文件 |
| 投影只读 | 画布上展开的被挂导图子树是“投影”，只读；要编辑须“打开为当前文件”，切换画布后保存写回它自己的文件 |
| 失效不阻断 | 路径无效只标“文件缺失”，不阻止保存、不自动删链接 |
| 懒加载 | 导图子树的读取与解析只在首次展开时进行；有效性检测只在挂载时、展开时、打开信息栏时、体检/迁移时进行 |

## 3. 数据格式

节点 v2 顶层新增可选数组 `links`，位于 `journal` 与 `body` 之间；为空不输出，旧文件序列化结果逐字节不变。

```json
"links": [
  { "id": "6a2e…", "type": "map",  "path": "todos/调研记录.md", "title": "调研记录" },
  { "id": "b3d9…", "type": "file", "base": "workdir",  "path": "refs/接口规范.pdf" },
  { "id": "e8f2…", "type": "file", "base": "absolute", "path": "D:/资料/旧数据.xlsx" },
  { "id": "c7a1…", "type": "url",  "url": "https://example.com/doc", "title": "外部文档" }
]
```

| 字段 | 规则 |
|---|---|
| `id` | 链接 UUID（同一文件可挂多次，靠它区分） |
| `type` | `map` / `file` / `url` |
| `base` | 仅 `file`：`workdir`（相对 `WORK_DIR`，三端通用）或 `absolute`（本机绝对路径，Mac 与 Windows 不同，迁移体检标 warn） |
| `path` | NFC；`map` 必须在 `todos/` 下且为 `.md`；`workdir` 相对路径禁止 `..` 穿越；`absolute` 禁止 UNC 以外的非法字符 |
| `note` | 可选，≤ 200 字 |

解析宽容（非法条目警告并忽略）、保存严格（报错拒绝），与 `journal` 现有模式一致。每节点上限 50 条。

必须同步修改的位置：`js/parser.js`（`fileView`/`fileNode`/`normalizeNodeV2`/`validateNodeV2`/序列化顺序）；`src/pages/main/modals.js` 暂存恢复白名单加 `links`；节点信息栏；`scripts/vcsop-data.js` 体检。

## 4. 画布交互

### 4.1 图标节点

每个挂载项在画布上是 A 的一个“链接节点”：22px 小方块显示对应图标，用与父子连线同款的线从 A 的右边引出到图标。**实施调整（2026-12-24）**：链接节点不作为 A 的虚拟子节点进入 `S.data.children`，而是在 A 右侧单独绘制“挂载层”（`.link-layer`，位于同一 `#canvasContent` 内）；投影子树也只存在于挂载层中，不改动布局遍历、序列化、Deck 节点范围与导出。视觉与交互与本节描述一致，区别只是挂载不占真实布局位置。

| 类型 | 默认图标 | 点击后 |
|---|---|---|
| `file` | `icon-referencefile.png` | 图标后展开一行地址（`workdir` 显示相对路径，`absolute` 显示原路径），过长省略号截断，悬停显示全文；再次点击收起 |
| `url` | `icon-hyperlink.png` | 同上，显示网址 |
| `map`（折叠） | `icon-mindmap-close.png` | 懒加载被挂导图，挂上根节点投影，图标切为 `icon-mindmap-open.png` |
| `map`（展开） | `icon-mindmap-open.png` | 收起投影（子节点保留在内存，再次展开不重复读取；文件 mtime 变化时重新读取） |

缺失状态：图标加红点角标 + 地址文字“文件缺失”，点击导图图标只提示不展开。

### 4.2 导图投影

- 首次展开：`GET /api/todo/read?file=`（现有接口）读取 → `VCSOPParser.parseDocument` → 根节点作为链接节点的唯一子节点，**根默认折叠**；
- 展开根节点只显示其直接子节点（均折叠），逐级展开，与普通节点一致；
- 投影节点在内存中标记 `_projected: true` 和来源路径，序列化时剥离，**不进入当前文件**；
- 只读：不能编辑标题/正文、不能拖入当前树、不能删除、不能新增子节点；节点信息栏只显示，并给一个“打开此导图为当前文件”按钮；
- 投影节点自身的挂载同样有效（递归），来源路径栈中已有当前路径时报“循环引用”，不加载；
- Deck 生成、Table 视图、全选/框选、导出 MD、Builder journal 一律跳过投影节点（它们不是当前文件的数据）。

### 4.3 “打开为当前文件”

点击信息栏“打开此导图为当前文件”：走现有未保存确认 → 按普通打开文件加载 → 顶部返回路径 `← 返回 原文件名 › A 节点`。编辑与保存都作用于被打开的这份文件本身，当前文件不受影响。

## 5. 四个问题的答复（更新）

| 问题 | 结论 |
|---|---|
| 1. 能挂多个 | 能，三类都可在“挂载编辑”中多次添加；上限 50 条/节点 |
| 2. 是否检测有效性 | 要检测，只提示：`ok` / `missing` / `cycle`；外部绝对路径额外标“本机外部” |
| 3. 被挂导图保存是否写进当前文件 | 不写进。画布上是只读投影；要编辑点“打开为当前文件”，保存写回原文件 |
| 4. 被挂导图节点能否继续挂载 | 能，递归生效；来源路径栈防循环，深度上限 20 级 |

## 6. 有效性检测

新增只读接口 `/api/links/check`（POST 传条目数组，批量）：返回 `exists/size/mtime/kind/title/rootId`。`absolute` 类型只做 `stat`，不读取内容。触发时机：挂载编辑保存前、展开导图图标时、打开 Deck 生成时、`vcsop-data doctor`；不做轮询。

## 7. Deck 结构快照（已定：选项 C，全部进入）

“生成 Deck（内容框架）”时，系统把**选中的节点及其整棵子树**转成一份只读的结构快照：每个节点记录 id、标题、层级与顺序、父节点、路径、角色、元数据、正文和 journal，再按原顺序填进所选 LLM 指令模板、规则模板与 Module 片段。现有契约是：结构不可重排、事实不可改写、不能扩大选中范围。

按 D5，每条挂载都进入快照，**无论画布上是否已展开**（生成时由服务端按需读取，不依赖界面状态）。在快照中挂载是“附属资料”，不改变选中范围的含义：

```json
"links": [
  { "kind": "mindmap", "path": "todos/调研记录.md", "title": "调研记录", "state": "ok",
    "nodes": [ { "id": "…", "title": "调研", "level": 0, "levelOrder": 0, "parentId": null, "path": ["调研"],
                 "body": "…", "meta": { "…": "…" }, "linked": true,
                 "links": [ { "kind": "file", "base": "workdir", "path": "refs/样本.xlsx", "state": "ok" } ] } ] },
  { "kind": "file", "base": "absolute", "path": "D:/资料/旧数据.xlsx", "state": "external" },
  { "kind": "url", "url": "https://example.com/doc", "title": "外部文档" }
]
```

| 规则 | 内容 |
|---|---|
| 导图 | 读取并解析整棵被挂导图（展开与否无关），节点标 `linked:true` 作为附属资料；递归读取它自己的挂载，来源路径栈防循环，深度上限 20 级 |
| 参考文件 | 只记录路径、名称、状态（含 `external` 本机外部），**不读取内容**（尊重“只存链接、不打开”的设定） |
| 超链接 | 记录网址与标题文字 |
| 范围 | 挂载资料不改变“选中范围/Level/LevelOrder”的计数；它们在 JSON 与 Markdown 中单独成节“挂载资料” |
| 缺失 | 链接失效时写入 `state:missing` 并产生诊断 `LINK_MISSING`；是否阻断由现有诊断严重度规则决定（建议 warn，不阻断） |
| Markdown 输出（实施后） | 在节点小节后追加“挂载资料（N）：”列表（`- 导图：path（title） — 状态；N 个节点，见文末“挂载资料”`、`- 参考文件（仅链接，未读取内容）：[本机外部] path`、`- 超链接：url`）；被挂导图全文单独输出到文末“## 挂载资料（被挂导图全文，只读；属于对应节点的附属资料）”，每个节点带 `L=/LevelOrder=/parentId=` 定位行，便于 LLM 区分当前树与被挂资料 |

诊断新增：`LINK_MISSING`、`LINK_CYCLE`（已跳过）、`LINK_DEPTH`（超过 20 级已截断）、`LINK_PARSE_ERROR`（被挂导图格式错误，只带入错误标题），都会出现在“生成 Deck 内容框架包”的检查结果里。

## 8. 可行性

格式与 parser 沿用 `journal` 模式，工作量低；链接节点复用布局与连线，工作量低；投影子树复用 `parseDocument`，只读约束在事件绑定与操作入口上加判断，工作量中；一次做完预计改动约 12 个文件，全部在单仓库内，三端共用同一服务端，无宿主差异。

## 9. 风险

| 风险 | 等级 | 应对 |
|---|---|---|
| 外部绝对路径跨 Mac/Windows 失效 | 中 | 标“本机外部”；迁移体检列 warn；不自动改写 |
| 投影节点被误当真实数据（保存、Deck、导出、拖拽） | 高 | 统一 `_projected` 标记，在序列化、Deck 快照、导出、拖拽、删除入口统一过滤；加专项测试 |
| 链接字段被某个序列化入口丢弃 | 中 | 全量修改第 3 节入口；往返逐字节测试 |
| 循环与深层引用卡顿 | 中 | 来源栈检测 + 20 级上限 |
| 被挂导图格式错误 | 低 | 投影只显示错误节点，不影响当前文件 |
| 图标过大影响画布观感 | 低 | 显示尺寸 24px，`image-rendering` 默认 |
| macOS 首次弹系统对话框可能被询问“控制系统事件”权限；个别环境（无 GUI 会话、远程桌面）无法弹出 | 中 | 超时 120 秒 → 提示并展开“粘贴路径”兜底；日志记录平台与退出码；Mac 实机验收列入三宿主验收清单 |
| 本机对话框接口被外部网页调用（CSRF 类骚扰） | 低 | 服务端校验请求来源为当前页面；只返回路径，不读内容 |

## 10. 实施范围（一次做完）

1. parser：`links` 解析/校验/序列化/往返测试；暂存恢复白名单加 `links`；
2. “挂载编辑”页面（三列、状态行、选择模式打开文件弹窗、超链接输入）；
3. 参考文件本机对话框 `POST /api/dialog/open-file`（Windows/macOS/Linux）+ 粘贴路径兜底；
4. 画布：挂载图标节点、连线、四类图标、地址展开、投影懒加载与逐级展开、循环检测、投影只读过滤（序列化、Deck、Table、导出、选择、拖拽、删除）；
5. “打开此导图为当前文件” + 返回路径；
6. `/api/links/check`、`vcsop-data.js` 体检（悬空、循环、外部路径）；
7. Deck 结构快照纳入挂载（第 7 节，含导图内容与诊断）；
8. 挂载日志（1.1.8）；
9. 打包资产检查包含五张图标（referencefile / hyperlink / mindmap-open / mindmap-close / attach）；文档：README、维护说明。

## 11. 待确认

| 编号 | 事项 | 建议 |
|---|---|---|
| Q1 | 参考文件用“本机系统文件对话框”（服务端调用，三端统一）+ “粘贴路径”兜底，是否接受 | 接受 |
| Q2 | 挂载编辑只覆盖画布区域，右侧节点配置信息保持可见 | 接受 |
| Q3 | 打开文件弹窗选导图：点击即加入、可连续选，还是复选框多选后一次加入 | 点击即加入 |
| Q4 | 超链接未写协议时：提示改正，还是自动补 `https://` | 提示改正 |
| Q5 | 重复挂载：同一路径/网址忽略并提示 | 接受 |
| Q6 | 上限：每节点 50 条 | 接受 |
| Q7 | 参考文件进入 Deck 快照：只带路径（推荐），还是 .md/.txt 读取正文 | 只带路径 |
> 说明：以上 Q1–Q7 已于 2026-12-24 全部接受，并按 D4“一次做完”实施。

## 12. 实施记录（2026-12-24）

### 12.1 改动文件

| 文件 | 内容 |
|---|---|
| `js/parser.js` | `links` 解析/归一化/校验/序列化（`journal` 与 `body` 之间，空不输出）、上限 50、重复合并、`setNodeLinks` 严格入口；`addJournal` 等派生 meta 不丢 links；`fileNode` 保留 links |
| `hosts/server.js` | `POST /api/links/check`（批量 stat，返回 `state: ok/missing/type-mismatch/invalid`、`external`、title/size/mtime/kind，限 200 条）；`POST /api/dialog/open-file`（校验 Origin 与 `x-vcsop-dialog: 1`；Windows PowerShell OpenFileDialog / macOS osascript / Linux zenity；120 秒；只返回路径） |
| `src/pages/main/links.js`（新建） | 挂载层渲染、图标点击、导图懒加载与只读投影、挂载编辑页面（三列/状态行/选择模式文件弹窗/系统对话框/粘贴路径/超链接）、保存差量、返回路径、Optimization 预载 `preloadLinkDocs` |
| `index.html` / `styles/main.css` | 标题行“挂载”按钮与数量角标、信息栏挂载行、挂载编辑 DOM、返回路径条、文件弹窗选择模式与关闭按钮；样式段“2026-12-24 节点挂载” |
| `src/pages/main/{index,files,layout,panel,modals,prompt,shortcuts}.js` | 加载 links.js；文件弹窗选择模式与 `vcsop:file-opened`；连线后绘制挂载层；信息栏刷新；暂存恢复合并 links；Optimization 序列化带 links 并预载；Esc/Ctrl+S 拦截 |
| `js/deck-framework.js` | 快照每节点 `links`（导图递归为扁平 `linked:true` 节点、参考文件只带路径、超链接带 url）；诊断 `LINK_*`（不阻断）；md 输出“挂载资料”与文末“## 挂载资料” |
| `src/pages/prompt-optimization/deckOutput.js` | 检查清单新增“节点挂载”组（统计导图/已带入节点数/参考文件/超链接） |
| `scripts/vcsop-data.js` | doctor：`bad-link`、`dangling-link`（error）、`link-cycle`（warn）、`link-missing`（warn）、`info link-external` |
| `scripts/build-frontend.js` / `package.json` | 必需静态资产加五张图标；测试入口加 `test/attach.test.js` |
| `test/attach.test.js`（新建）/ `test/optimization-layout.test.js` | 挂载专项 10 项；检查清单改为 8 组 |

### 12.2 与方案稿不同的两处（已实施）

1. **挂载层独立绘制**（替代 4.1 的“虚拟子节点参与布局”）：挂载图标与投影不进入 `S.data.children`，而是绘制在 `#canvasContent` 内的独立挂载层（`.link-layer`，SVG `path.link-path`）。因此布局、序列化、Deck 节点范围、导出、全选/框选、拖拽都不需要识别挂载；视觉仍是“A → 连线 → 图标 → 投影”。
2. **Markdown 输出格式**（替代第 7 节原“> 挂载：…”单行）：节点小节后输出“挂载资料（N）：”清单，被挂导图全文放到文末“## 挂载资料（被挂导图全文，只读；属于对应节点的附属资料）”，每个节点带 `L=/LevelOrder=/parentId=` 定位行；交付阶段重渲染使用已保存的 json，输出逐字一致（幂等测试）。

另：挂载只统计在所选节点及其整棵子树上；未选中祖先作为上下文（contextOnly）时不输出其挂载。

### 12.3 日志事件

| 事件 | 位置 | 内容 |
|---|---|---|
| `attach.load.map / missing / parse-error`、`attach.preload / cycle / depth`、`attach.render` | `client.log` | 文件名、节点 id、节点数、状态；不记录正文 |
| `attach.save / open / cancel`、`attach.pick.map / pick.ref`、`attach.add.url / add.dup / add.invalid` | `client.log` | 保存差量统计、打开为当前文件、选择与添加结果 |
| `[links] check` | `server.log` | 校验条数与各状态计数 |
| `[attach] dialog.open / result / error` | `server.log` | 平台、是否取消、退出码、错误摘要 |

### 12.3.1 第二轮修复（2026-12-24 23:xx，用户实测反馈 7 项）

| # | 问题 | 修复 |
|---|---|---|
| 1 | 挂载编辑底部“保存”被画布缩放工具栏遮挡 | 覆盖层底部留出工具栏高度（`bottom: 34px`），不再覆盖缩放按钮 |
| 2 | 右侧“挂载”按钮只有边框、没有图标 | 入口按钮误用了底部按钮的 `.attach-btn` 类（height 26px/padding 0 14px），改为 `attach-entry-btn` |
| 3 | 参考文件“打开”失败（Mac Chrome 与 Windows 浏览器），错误信息被截断 | Windows：PowerShell 5.1 按 ANSI 读取无 BOM 的 UTF-8 `.ps1`，中文标题被误解析 → 写 UTF-8 BOM，错误另写 UTF-8 `.err` 文件；macOS：识别 -1743 权限错误；失败时自动切换到内置“选择本机文件”窗口（新接口 `GET /api/dialog/browse`，按目录浏览任意本机文件夹）；状态行改为可换行、完整显示 |
| 4 | 超链接输入框点不动、“添加”无反应 | 画布 `mousedown` 把挂载编辑当空白画布（清空选择 + 框选 + preventDefault）；对 `.attach-overlay`、`.link-layer`、`.link-breadcrumb`、`.file-browser-overlay` 提前返回，并在覆盖层内阻止 mousedown 冒泡 |
| 5 | 图标过小、图标间距过密、连线为虚线 | 图标 22→33px（×1.5），图标与父节点横向距离 16→24（×1.5），图标间距 6→12（×2）；连线改实线（灰色图标连线，白色投影连线） |
| 6 | 被挂导图投影是文本框，覆盖图标，样式/间距不一致 | 投影节点改用画布节点的同一套 DOM 与 CSS（`.mindmap-node`：名称区、状态/类型图标、优先级/主线、折叠按钮），不绑定编辑事件（只读）；布局复用 `computeSubtreeH/assignPositions`，节点宽度、横向间距、纵向间距与画布一致 |
| 7 | 展开导图报 `renderProjNode is not defined` | 补齐 `renderProjNode(layer, link, node)`，根节点与全部展开子节点统一渲染；补充源码断言测试 |

### 12.3.2 第三轮修复（2026-12-25 00:xx，Mac 远程访问 Windows 服务实测）

| # | 问题 | 原因与修复 |
|---|---|---|
| 远程 | Mac 浏览器打开 `http://<Windows IP>:5501/`，点“打开”后对话框弹在 Windows 上、Mac 等待 120 秒超时，随后服务崩溃（`ERR_HTTP_HEADERS_SENT`），内置浏览显示“Failed to fetch” | ① 系统对话框只能出现在运行服务的电脑上：服务端检测来源 IP，非本机（127.0.0.1/::1）直接返回 `remote:true`，前端立刻打开内置“选择本机文件”浏览服务器电脑的文件；② `done` 加 `settled` 标记，超时/error/close 只响应一次，不再二次写响应导致服务退出 |
| 1 | 投影展开各层级后连线错位；点折叠按钮连线不消失 | 单独重绘挂载层（折叠/展开投影）时没有清掉旧的挂载连线，旧线叠加。`renderLinkLayer` 开头只移除 `path.link-path / path.link-proj-path`（不动真实节点连线）后重画 |
| 2 | 样式尽量复用 | 投影节点直接调用 layout.js 的 `createDropdown / createEmojiDropdown` 生成状态/类型/优先级/主线，与普通节点同一套 DOM 与 CSS |
| 3 | 被挂导图更新何时可见 | 画布使用缓存（按 mtime）。新增：窗口重新获得焦点时复查已展开导图，mtime 变化则重新读取并重绘（日志 `attach.reload.map`）；收起再展开图标、重新打开当前文件或刷新页面也会读取最新内容 |
| 4 | 第二行图标挤在一起、末尾有多余“▾” | 之前把四项合并成一个触发器；改为四个独立触发器（与普通节点一致的 2px 间距），只读去掉菜单与“▾”三角 |
| 5 | Markdown 预览 / TodoList / Table 视图不含被挂导图节点 | 设计如此：投影是“只读附属资料”，不属于当前文件。若纳入，会改变当前文件的节点计数/ID 集合，MD 导出会把别人的节点写进当前文件，TodoList/Table 统计失真，且被挂文件变化后当前文件视图跟着变。被挂导图全文已进入 Deck 输出（文末“挂载资料”），需要编辑用“打开此导图为当前文件” |

### 12.3.3 第四轮修复（2026-12-25 00:5x，遮挡/拖动/缓存/滚轮/Mac 本机文件）

| # | 问题 | 处理 |
|---|---|---|
| 1 | 两块投影展开时相互遮挡；希望可拖动 | 同一节点上多个已展开投影按纵向 lane 依次下移（间隔 16px）避开；挂载图标、投影节点均可拖动（图标拖动时投影跟随），连线实时重算（日志 `attach.drag`）。偏移只存于本次会话（`S.linkPos`），不写入文件；重新打开文件恢复默认位置 |
| 2 | B 导图更新后，重新打开 A 能否看到 | 可以。挂载缓存是内存缓存：打开/切换当前文件（`vcsop:file-opened`）时清空 `DOC_CACHE`、展开/拖动状态；再展开 B 图标会调用 `/api/links/check` 取最新 mtime 并重新读取。页面一直开着不切换时，窗口重新获得焦点会按 mtime 复查（第三轮）；不轮询、不实时读盘 |
| 3 | 远程访问时用 Mac 本机文件选择窗口 | 不可行：① 网页无法调用 Mac 的系统文件对话框并获得绝对路径（File System Access API 只返回文件句柄与名称，出于安全不暴露路径）；② 挂载路径由服务端（Windows）解析与校验，Mac 路径在 Windows 上无效，Deck/体检都会判为缺失，且违背三端一致。现改为在“选择本机文件”顶部明确提示“当前浏览的是服务器电脑的文件”。同时修复列表滚轮/触控板：画布 wheel 处理器不再拦截挂载编辑与文件选择窗口内的滚动 |
| 4 | 有子节点的节点，挂载图标与子节点/连线遮挡 | 挂载图标列改为放在“该节点整棵可见子树最右端 + 间距”之后，节点展开/折叠、拖动时随重绘更新；投影再从图标右侧开始，避免与子节点、子节点连线重叠 |

### 12.4 验证证据（Windows）


- 挂载专项 `node --test test/attach.test.js`：14/14（第二轮：目录浏览接口与修复项断言；第三轮：远程跳过、重复响应防护、连线清理、只读下拉复用、焦点复查；第四轮：拖动/避让/缓存重置/滚轮/remote 标记）；全量 17 文件 **209/209、fail 0、退出码 0**，日志 `tmp/vcsop-attach-full-test.log`。
- `npm run build`：退出码 0，`tmp/frontend-build.json` 6 个页面 ok、errors 空，日志 `tmp/vcsop-attach-build.log`、`tmp/vcsop-attach-r2-build.log`、`tmp/vcsop-attach-r3-build.log`。
- 未做：三宿主（网页 / Obsidian / VS Code）实机 UI 验收与 Mac 系统文件对话框验证；未 commit、未打包发布。
