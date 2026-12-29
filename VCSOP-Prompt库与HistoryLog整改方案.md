# VCSOP-Prompt库与HistoryLog整改方案

> 日期：2026-12-18；范围：Library 选项卡、Optimization 的 Builder 输出、HistoryLog 选项卡。
> 状态：**代码已实施（2026-12-18 20:30），待 Mac 验证**；D3 的 Mac 验证仍未通过，本方案不改变 D4 的排期门槛。实施记录见文末“实施记录”。
> 约束：保持 B6（单一真源）、C1（元数据只读）不变；不修改 todo 业务数据；所有改动在项目根目录，日志与临时产物只放 `./tmp/`。

## 决策记录（2026-12-18 19:58 用户确认）

下表为用户已选定的方向，后续实现以本节为准；下方各 Q 的"方案 A/B/C"仅保留为背景说明。

| 编号 | 用户决定 | 备注 |
|---|---|---|
| Q1 | **最终：1A（页内嵌列表）**：放在主页面"设置 → 外观"选项卡，在现有"外观"模块下方新增模块"Library分组&标签"；配置项：模板类型（分组）、模板标签、模板作用域、模板支持模型；均支持增加、删除、↑↓排序；**不在弹窗中套弹窗** | 作用域、模型为新增字段 `promptTemplateScope`/`promptTemplateModel`；补充默认规则已接受 |
| Q2 | **最终：2A**：组内拖拽排序；排序号自动生成（拖拽后按 1..N 重排并持久化 `promptTemplateTypeOrder`），不手填；常用（收藏/常用标签）置顶且不可拖；不允许跨组拖动；搜索/筛选状态下禁用拖拽 | 已确认 |
| Q3 | 选 3A：纯 CSS 修正版本框等宽对齐并整体紧凑化 | 无待确认项 |
| Q4 | 选 4B：标签区改为 3 列复选框网格，可滚动；必填：名称 + 类型（3B） | 已确认 |
| Q4.1 | 选 4A：关键字框（名称/ID）+ 类型/标签/作用域/模型 4 个下拉，AND 组合 | 已确认 |
| Q5 | 选 5C：保持现状，不改代码，仅修正 D3-04 措辞（"置顶"即收藏/常用标签导致组内置顶） | 不改文案按钮 |
| Q6 | 选 6A+5C：自动刷新并高亮"新"；保持当前页与选中文件，仅 Toast 提示"新增 N 个文件"，不跳页 | 已确认 |
| Q7 | 用户自定义命名：`<文件名>-<节点标题>-<YYYYMMDDHHMMSS>-Builder.md/.json`；多节点：`<文件名>-<YYYYMMDDHHMMSS>-MutiBuilder.md/.json`；同秒同名**不覆盖、不 +1**，弹 Toast 报冲突 | "<文件名>"含义、拼写 Muti/Multi、冲突文案见待确认 6 |
| Q7.1 | 用户自定义：搜索项为 文件名、节点标题、最近5个、最近1天、最近1周；筛选项 md、json | 各项含义与组合方式见待确认 7 |
| Q7.2 | 用户自定义：每页条数由列表区可见高度决定；翻页条常驻："当前第几页 ｜ 共几页 ｜ 上一页 ｜ 下一页"，不需要页面滚动 | 最终：8A，固定行高 26px、单行省略 |

## 最终确认（2026-12-18 20:20 用户答复 8 项细节）

| # | 问题 | 最终决定 |
|---|---|---|
| 1 | 4 组列表的编辑形态 | **1A**：设置 → 外观 页内直接内嵌 4 组紧凑列表（每行 名称 + ↑↓ + 删除，底部"新增"），子项切换；不用"管理按钮 + 宽弹窗"（弹窗套弹窗交互差）。补充默认规则全部接受：删类型 → 相关模板归"未分类"并提示数量；删标签/作用域/模型 → 从相关模板移除并提示数量；`config.json` 新增 `promptTemplateScope`（默认 Global/Project/Task）、`promptTemplateModel`（取库中已有值去重）；编辑弹窗"模板支持模型"由自由文本改为多选 pills |
| 2 | Q2 拖拽 | **2A**：常用置顶不可拖；其余 1..N 自动编号并持久化；不允许拖到其他分组；搜索/筛选状态下禁用拖拽 |
| 3 | Q4 必填项 | **3B**：模板名称 + 模板类型必填 |
| 4 | Q4.1 搜索布局 | **4A**：一个关键字框（名称与 ID）+ 4 个下拉（类型、标签、作用域、模型，含"全部"），AND 组合 |
| 5 | Q6 新文件行为 | **5C**：保持当前页与选中文件，仅 Toast"新增 N 个文件"，不跳页；自动刷新；新文件高亮"新" |
| 6 | Q7 命名与冲突 | **6A**：`<文件名>` = 当前打开的 todo 文件基名（如 `测试A.md` → `测试A`，未保存新文件用"未命名"）；拼写用 **Multi**Builder；单节点标题为空用"未命名节点"；非法字符由服务端替换为 `-`；冲突不覆盖、不 +1，服务端 409，Toast 文案见 Q7 节 |
| 7 | Q7.1 搜索细节 | **7A**：文件名按子串；节点标题在文件名与内容 JSON `title` 中匹配；范围下拉 全部/最近5个/最近1天/最近1周；类型复选 md、json（默认全选）；AND；变更回第 1 页 |
| 8 | Q7.2 分页与行高 | **8A**：行固定 26px、单行省略（悬停看全名）；每页条数 = floor(列表区高度 / 行高)；窗口/iframe 尺寸变化重算并尽量保持当前首项；翻页条常驻"第 x 页 ｜ 共 y 页 ｜ 上一页 ｜ 下一页"；搜索/筛选变化回第 1 页 |

## 0. 现状结论（代码核实）

| 编号 | 问题 | 核实结果 |
|---|---|---|
| Q1 | 分组、标签在哪里配置 | 在 `prompt/promptTemplateConfig.json`：`promptTemplateType[]`（id、order、名称）、`promptTemplateTags[]`（id、order、名称）。页面只读取，没有编辑界面，只能手动改 JSON |
| Q2 | 编辑弹窗里的"排序"有什么用 | 写入字段 `promptTemplateTypeOrder`，只在 Library 组内排序时使用（常用优先，其次按此号）。Optimization 的结果列表、已选列表都不使用；导入默认写 1，多个模板同号，所以"填了也没效果" |
| Q3 | 版本号第三个输入框超出边界 | CSS 中版本组 `.ver-field` 是 flex 子项但未设 `min-width:0`，数字输入框又带浏览器 spinner 与 50px 固定宽，右端溢出，可被 `.modal-body` 横向滚动看到 |
| Q4 | 标签很多时的布局、必填项 | 标签区 `.tag-selector` 已能换行，但没有高度上限，标签多时弹窗被撑长；当前只有"模板名称"必填，其余（类型、标签、作用域等）都无校验 |
| Q4.1 | Library 是否需要搜索 | 当前没有搜索框，只能逐组展开找卡片；Optimization 有搜索，但 Library 没有 |
| Q5 | D3-04 写的"置顶/取消置顶" | **没有独立的"置顶"按钮**。卡片上的心形按钮是"收藏"，收藏或加"常用"标签会让模板排到所在分组最前，这就是清单里说的"置顶"；清单措辞不准确，不是功能缺失 |
| Q6 | Builder 生成的文件没出现在 HistoryLog 列表 | 文件确实写到 `prompt/.historylog/`（POST 接口），但 HistoryLog 是 iframe 懒加载，**只在第一次打开时拉一次列表**；切到 HistoryLog 选项卡不会重新拉取，Builder 之后新建的文件就不会出现，需要重新搜索或重载页面 |
| Q7 | Builder 文件名不区分节点 | 现在是 `prompt-<yyyyMMddHHmmss>-<节点UUID后8位...>.md/.json`，多选节点时后缀很长；同名同秒重复生成会**直接覆盖**；超过 120 字符会被截断并追加哈希，不好辨认 |
| Q7.1 | HistoryLog 的搜索 | "关键字"搜索**文件内容**（含 UUID，因为内容里有节点 JSON）；"UUID"搜索**文件名**。改名后文件名不带 UUID，UUID 搜索就查不到，需要改成搜内容 |
| Q7.2 | 文件列表分页 | 服务端已有 `page`/`limit`（默认 30），前端已有底部页码条，超过 1 页才显示；你看到的多半是"已有分页但不好用/不明显"，不是没有分页 |

---

## Q1 分组（类型）与标签的配置入口

### 数据现状

```jsonc
// prompt/promptTemplateConfig.json
{
  "promptTemplateType": [ { "id": "FormattedOutput", "order": 1, "promptTemplateTypeName": "格式化输出" }, ... ],
  "promptTemplateTags": [ { "id": "常用", "order": 1, "promptTemplateTagName": "常用" }, ... ]
}
```

- 分组顺序由 `order` 决定（Library 与 Optimization 的下拉框都按它排）；`Unknown`（未分类）始终在最后。
- 组内卡片顺序：常用（收藏或"常用"标签）在最前，其次按 Q2 的排序号。
- 模板标签的顺序目前按模板自身 `promptTemplateTags` 数组显示，**不按配置顺序**，所以标签顺序在卡片上不一致。
- `id` 同时是模板上 `promptTemplateType` / `promptTemplateTags` 的存储值，改名 id 会导致已有模板失联，**改名只改显示名，不改 id**。

### 方案

| 选项 | 做法 | 优点 | 缺点/工作量 |
|---|---|---|---|
| **1A（推荐）** | Library 工具栏加"配置"按钮 → 弹窗"类型与标签配置"：类型、标签各一列；每行显示名称、使用数量、↑/↓（写回 order）、删除；底部"新增"；保存时 POST `/api/prompt/config`（新增接口，自动备份 config.json）。删除正在使用的类型：弹窗提示"有 N 个模板使用，删除后归入未分类"，确认后模板字段置为 `Unknown`，不删模板文件 | 排序、增删、改名都在 UI 完成，不必手改 JSON；分组与标签同一入口 | 约 2 小时；新增接口 + 配置弹窗 |
| 1B | 放到主页面"设置"新增"Prompt 库"选项卡，编辑类型/标签 | 与全局设置统一 | 要跨 iframe 通知，改动大（约 3~4 小时），不建议 |
| 1C | 只改 README 说明如何手改 JSON，不做界面 | 零开发 | 排序、增删仍靠手改，易出错 |

补充（选 1A 时一并做）：
1. 新增/改名时校验：名称非空、id 不能重复、id 不能是 `Unknown`。
2. 删除标签：仅从配置移除，并同时从所有模板的标签数组移除该值（弹窗确认"将影响 N 个模板"），否则 Optimization 的标签筛选会出现空值。
3. 标签排序：模板卡片、Library 筛选、Optimization 的标签下拉框统一按配置 `order` 显示。
4. 保存后 Library 重新渲染，并通知 Optimization `RELOAD_TEMPLATES`。

---

## Q2 编辑模板弹窗中的"排序"

### 现状

- 字段名 `promptTemplateTypeOrder`；写入：导入时默认 `1`，编辑时取该字段或 `1`。
- 读取：仅 `src/pages/prompt-library/render.js` 的组内排序使用：`常用优先 → 排序号小者在前`。
- Optimization 的 `renderTemplateResults()` 与已选列表、常用模板区都**不排序**，因此改了排序号后 Optimization 里看起来"无效"。
- 多个模板导入时都写 1，同号时按数组原顺序，肉眼很难分辨排序是否生效。

### 方案

| 选项 | 做法 | 优点 | 工作量 |
|---|---|---|---|
| **2A（推荐）** | 保留数字，改名为"组内排序号"并在标签旁加提示"数字小的排在前（常用模板始终在最前）"；导入默认取该组当前最大值 +1；Library 与 Optimization 结果列表、常用模板区都按此号排序；校验 ≥1 整数 | 改动小，已有数据不用迁移 | 约 1 小时 |
| 2B | 去掉数字输入，Library 分组内支持拖拽卡片排序，自动写回排序号（常用模板固定在最前，不可拖） | 最直观 | 约 2.5 小时；需处理拖拽在 iframe 内的滚动边界，回归风险较高 |
| 2C | 直接删除排序号，组内统一按"更新时间倒序 + 标题"排 | 最省事 | 0.5 小时；需要清理弹窗字段，`promptTemplateTypeOrder` 数据保留但不再使用 |

建议：选 2A；如以后需要拖拽，可在 2A 基础上再加，不冲突。

---

## Q3 编辑模板弹窗：版本号第三个输入框溢出、整体紧凑化

### 根因

1. `.form-row.id-ver-split .field-group.ver-field` 是 flex 子项，但没有 `min-width:0`，其最小内容宽度（80px 标签 + 3 个数字框 + 两个点）撑破容器，右端溢出。
2. 数字输入框使用浏览器默认 spinner（上下箭头），宽度难压缩。
3. 弹窗 `padding: 8px 12px`、行间距 4px，信息密度偏低。

### 方案

| 选项 | 做法 | 优点 | 工作量 |
|---|---|---|---|
| **3A（推荐）** | 修 CSS：`.ver-field { min-width: 0 }`；版本输入框 `flex: 1; width: 0; min-width: 44px;`，隐藏 spinner（`appearance: textfield`）；三个框等宽，第三框右边线与上方输入框右边缘对齐；整体压缩：`modal-box` 宽 560px、行间距 3px、padding 6px 10px、标签宽 72px、ID 区改为与版本号 1:1 分列；版本号行统一放在 ID 下一行（或同一行两侧，以对齐为准） | 只改样式，不动保存逻辑与数据结构 | 约 40 分钟 |
| 3B | 版本号改为一个输入框 `1.0.0`，失焦时解析成 major/minor/patch，格式错误提示"版本号格式应为 x.y.z" | 更省空间 | 约 1 小时；要处理非法输入与旧数据回填，风险稍高 |

两方案都不会改变 `promptTemplateVersion` 存储结构（仍为 `{major, minor, patch}`）。

---

## Q4 标签很多时的布局 + 必填项

### 4.1 标签布局

| 选项 | 做法 | 优点 | 缺点 |
|---|---|---|---|
| **4A（推荐）** | 标签区固定最大高度（约 3 行 ≈ 90px），超出内部纵向滚动；已选标签自动排到最前并加"已选 N 个"计数；标签超过 12 个时显示一个小搜索框 | 弹窗高度稳定，常用标签一眼可见 | 约 40 分钟 |
| 4B | 改为 3 列复选框网格，每项一个 checkbox + 名称，区域可滚动 | 勾选更清楚，适合标签很多的情况 | 约占 50% 宽，与"名称/类型"等行视觉不统一 |
| 4C | 保持换行，只加最大高度 + 滚动 | 改动最小 | 已选标签不会前移，长列表找标签累 |

### 4.2 必填项与校验（不满足就提示并禁止保存）

| 选项 | 必填规则 | 说明 |
|---|---|---|
| **4-1A** | 仅"模板名称"（现状） | 最宽松；类型留空会导致"未分类"，作用域留空卡片显示为空 |
| 4-1B（推荐） | 模板名称 + 模板类型 | 类型是分组依据，缺失只能归"未分类"，建议必填；类型下拉默认选第一项，用户几乎不用改 |
| 4-1C | 模板名称 + 模板类型 + 至少一个标签 | 强制分类，但会让"无标签"模板无法保存，不适合你现在有大量无标签的测试数据 |

补充校验（三种方案都建议加）：
- 名称去空格后不能为空，最长 120 字符（与服务端文件名规则一致）。
- 版本号必须是非负整数；非法时提示"版本号只能填非负整数"。
- 导入模式下必须有已读取的 MD 内容（现在流程已隐含）。
- 保存失败时 Toast 显示具体原因，不清空表单。

---

## Q4.1 Library 是否需要模板搜索

现状：没有搜索；只能按分组展开找卡片。Optimization 已有"类型/标签/搜索/仅常用"。

| 选项 | 做法 | 优点 | 工作量 |
|---|---|---|---|
| **4.1A（推荐）** | 工具栏加搜索框（名称、描述、标签名、模板 ID 任一命中），输入即时过滤，自动展开命中的分组，标题区显示"匹配 N / M 个"，命中词高亮，清空按钮 | 与 Optimization 搜索行为一致 | 约 1 小时 |
| 4.1B | 搜索框 + 类型下拉 + 标签下拉 + "仅常用" | 能力最全，但与 Optimization 筛选栏重复，Library 顶部更拥挤 | 约 1.5 小时 |
| 4.1C | 不做搜索 | 零开发 | 模板增多后查找困难 |

建议 4.1A，与 Optimization 的搜索字段保持一致（`promptTemplateTitle`、`promptTemplateDescription`、标签、ID）。

---

## Q5 "置顶/取消置顶"是否存在

核实：代码里没有名为"置顶"的按钮或字段，`promptTemplateFavorite`（心形按钮 = 收藏）与"常用"标签二者任一为真时：
- Library：模板在该分组内排到最前；
- Optimization：出现在"常用模板"区。

D3-04 的"置顶/取消置顶"指的就是这一行为，是措辞问题，**不是功能缺失**。

| 选项 | 做法 | 说明 |
|---|---|---|
| **5A（推荐）** | 保留收藏功能；心形按钮提示文字改为"收藏（组内置顶）"，并同步修正 D3-04 的措辞为"收藏/取消收藏后，组内置顶与常用模板区立即更新" | 零功能改动，只改文案与清单 |
| 5B | 删除收藏按钮，只保留"常用"标签 | 会改变"常用模板"的来源语义，已有数据中的 `promptTemplateFavorite` 字段要清理，Optimization 常用区逻辑同步修改，风险高，不建议 |
| 5C | 保持现状，不改文案，只在清单里注明"置顶即收藏" | 最小改动 |

---

## Q6 Builder 文件为什么没出现在 HistoryLog 列表

### 根因（已核对代码）

1. `src/pages/main/prompt.js` 的 `ensureIframeLoaded()` 只在首次点击时设置 iframe 的 `src`；HistoryLog 页面的 `index.js` 只在加载时调用一次 `loadHistoryLog(1)`，**没有监听任何刷新消息**。
2. Builder 保存成功后只发送 `UPDATE_JOURNAL` 给主页面（更新节点 journal 链接），主页面**没有通知 HistoryLog iframe 重新拉列表**。
3. 所以：先打开过 HistoryLog，再点 Builder → 列表里没有新文件；重新打开整个页面或重新搜索才会出现。

### 方案

| 选项 | 做法 | 优点 | 工作量 |
|---|---|---|---|
| **6A（推荐）** | (a) 切换到 HistoryLog 选项卡时，父页面向 iframe 发 `{type:'RELOAD_HISTORYLOG'}`，HistoryLog 监听后重新拉当前页/当前搜索，保留选中文件与滚动位置；(b) 收到 `UPDATE_JOURNAL` 后 300ms 防抖同样通知（iframe 未加载则忽略）；(c) 新列表里文件名不在旧列表中的条目加"新"标记并高亮，Toast 提示"新增 N 个文件"；不自动选中，避免覆盖正在阅读的文件 | 用户切过去就能看到，且不打扰阅读 | 约 1 小时 |
| 6B | 每次切到 HistoryLog 选项卡都把 iframe 的 `src` 重新赋值（硬刷新） | 实现最简单 | 丢失滚动/选中/搜索状态，每次重新加载脚本，体验较差 |
| 6C | 只在 HistoryLog 工具栏加"刷新"按钮 | 最省事 | 仍需手动点，不能自动感知 |

选 6A/6B/6C 时都建议先确认服务端确实写入了文件（Mac 上执行）：
```bash
ls -lt prompt/.historylog | head -20
```
如果列表里没有 Builder 生成的文件，说明是服务端写入问题（另查 `./tmp/server.log`），与本方案无关。

---

## Q7 Builder 输出文件名：节点 Title + 时间戳

### 现状

`src/pages/prompt-optimization/builder.js`：

```
prompt-<yyyyMMddHHmmss>-<uuid8>-<uuid8>....md / .json
```

问题：
- 无法从文件名分辨是哪个节点/哪组节点；
- 多选节点时后缀很长，超过 120 字符被截断并追加哈希；
- 同秒重复生成同名文件会覆盖（`writeAtomic` 直接写目标文件）。

### 方案

命名规则（三种方案共用）：
- 时间戳 `yyyyMMddHHmmss`（本地时间，精确到秒）；
- 标题净化：复用服务端 `sanitizeName` 规则（非法字符替换为 `-`、去首尾点与空格、Windows 保留名加 `_`），**标题截断到 40 字符**，避免超长；
- 单节点：`<节点标题>-<ts>-builder-md.md`；
- 多节点：`<第一个选中节点标题>等N个-builder-md.md`；
- 无节点：`无节点-builder-md.md`；
- 同一秒内同名（md/json 扩展名不同，不冲突；同扩展名重复生成）：服务端追加 `-2`、`-3`，**不再覆盖**。

| 选项 | 做法 | 优点 | 缺点 |
|---|---|---|---|
| **7A（推荐）** | `<Title>-<YYYYMMDDHHMMSS>-builder-md.md` / `-builder-json.json` | 一眼看出节点与类型，便于排序/筛选 | 与旧文件命名风格不同（旧文件仍在，不影响读取） |
| 7B | 类型前缀：`Builder-md-<Title>-<ts>.md` / `Builder-json-<Title>-<ts>.json` | 按类型聚合排序更容易 | 时间戳不在开头，按时间排序不如 7A |
| 7C | 保留原格式，末尾追加标题：`prompt-<ts>-<Title>-<uuid8>.md` | 文件名仍含 UUID，Q7.1 的 UUID 搜索无需改动 | 文件名最长，多选节点时仍易超长 |

选 7A 时，UUID 不再出现在文件名里，需要配合 Q7.1（UUID 改为搜索文件内容）。

---

## Q7.1 HistoryLog 搜索

现状：
- "关键字"：服务端 `historyMatches()` 对**文件全文**做小写子串匹配（按 mtime 缓存，>2MB 不入缓存按需读取）。
- "UUID"：只匹配**文件名**（`f.name.indexOf(s)`）。

Builder 文件改名为"标题+时间戳"后，UUID 只在内容里（md 的 vscode JSON 元数据块、json 的 `nodes[].uuid`），文件名搜索必然失效。

| 选项 | 做法 | 优点 | 缺点/工作量 |
|---|---|---|---|
| **7.1A（推荐）** | 两种类型：**关键字**（同时匹配文件名与内容，便于按标题找）与 **UUID**（匹配内容中的 UUID，统一小写比较；同时支持文件名中含 UUID 的旧文件）；搜索输入防抖 300ms，结果旁显示"匹配 N 条"；类型切换时自动清空输入框 | 行为直观，兼容新旧文件 | 约 1 小时；服务端 `historyMatches` 增加 `type` 参数即可 |
| 7.1B | 三种类型：关键字（仅内容）/ 文件名 / UUID（内容） | 最精确 | 下拉多一项，用户要多选一次 |
| 7.1C | 单一搜索框，不分类型，文件名或内容任一命中 | 最简单 | UUID 与关键字混用，无法明确预期 |

说明：关键字搜索内容仍是小写子串匹配，中文正常；UUID 搜索建议只匹配 8~36 位的十六进制串（不区分大小写），避免误命中正文里的普通字符。

---

## Q7.2 文件列表分页

现状（已实现）：
- 服务端 `GET /api/prompt/historylog?page=1&limit=30` 返回 `files`（当前页）、`total`、`page`、`totalPages`，按 mtime 倒序。
- 前端 `renderPagination()` 在 `totalPages > 1` 时于列表底部渲染"上一页 / 页码（最多 10 个）/ 下一页"。

你看到的问题可能是：条数不多时看不到页码；页码条在底部不显眼；没有"每页条数"设置；一次渲染 30 条对 iframe 有一定开销。

| 选项 | 做法 | 优点 | 缺点/工作量 |
|---|---|---|---|
| **7.2A（推荐）** | 保留服务端分页，增强底部栏：显示"第 x / y 页 · 共 N 条"；每页条数可选 20/50/100（默认 20，存 localStorage）；上一页/下一页按钮常驻（不可用时置灰）；页码条固定在列表底部；搜索或刷新时回到第 1 页 | 改动小，数据不随文件数增长 | 约 1 小时 |
| 7.2B | 改为"加载更多"：首次 30 条，底部"加载更多"按钮每次追加 30 条，并显示"已显示 60 / 共 320" | 连续浏览体验好 | 需要服务端支持 `offset` 或继续用 page 递增并追加，约 1.5 小时 |
| 7.2C | 虚拟滚动（只渲染可视行） | 文件数千条时最流畅 | 约 3~4 小时，与现有 iframe/分页逻辑重写，不建议现在做 |

说明：你当前文件量（十几到几十条）用 7.2A 即可；超过 5000 条时服务端会打印警告（已有 B3 保护）。

---

## 实施记录（2026-12-18 20:30）

| 编号 | 实现位置 | 要点 |
|---|---|---|
| Q1 | `src/pages/main/libraryConfig.js`（新）、`index.html`（设置→外观）、`styles/main.css`（libcfg 样式）、`settings.js`（导入/初始化）、`server.js`（POST `/api/prompt/config`：备份 + `writeAtomic`）、`src/pages/prompt-library/{modal,render}.js`（模型改多选 pills） | 页内嵌列表，4 个子项；新增/删除（确认 + 影响数量）/↑↓；保存配置后再 POST 模板库；向已加载的 Library 发 `RELOAD_CONFIG`、Optimization 发 `RELOAD_TEMPLATES` |
| Q2 | `src/pages/prompt-library/render.js`（`bindDragSort`、`persistOrder`）、`modal.js`（组内排序号只读、新增模板取组内最大值+1） | 常用不可拖、禁跨组、筛选时禁用；1..N 持久化到 `promptTemplateTypeOrder` |
| Q3 | `styles/prompt-library.css` | 版本三框等宽对齐（`min-width:0`、去 spinner、固定宽）、弹窗紧凑 |
| Q4 | `prompt-library.html`、`styles/prompt-library.css`、`modal.js` | 标签/模型 3 列复选网格（可滚动、已选置前）；名称+类型必填 |
| Q4.1 | `prompt-library.html`、`state.js`（filters）、`render.js`（`matchesFilter`、`populateFilterSelects`）、`index.js` | 关键字（名称/ID）+ 4 下拉，AND，清空恢复 |
| Q5 | `VCSOP-D3其余页面模块化验证.md` | 只改 D3-04 措辞为“收藏/常用标签导致组内置顶” |
| Q6 | `src/pages/main/prompt.js`、`prompt-historylog/index.js`、`render.js` | 切到 HistoryLog / UPDATE_JOURNAL 后 300ms 发 `RELOAD_HISTORYLOG`；页面比较文件名集合，Toast“新增 N 个文件”，新文件“新”标记 60s；不跳页、保留选中 |
| Q7 | `src/pages/prompt-optimization/builder.js`、`api.js`、`state.js`、`metadata.js`、`prompt.js`；`server.js`（historylog POST 409） | 命名规则见上；冲突 Toast，不追加 journal |
| Q7.1 | `prompt-historylog.html`、`styles/prompt-historylog.css`、`index.js`、`api.js`、`render.js`；`server.js`（GET `mode/q/types`） | 5 个搜索项 + md/json 复选；`mode=title` 用 `historyTitleMatches()` 读缓存内容 |
| Q7.2 | `prompt-historylog.html/css`、`index.js`、`render.js` | 行高 26px；ResizeObserver 重算页大小；翻页条常驻 |
| 测试 | `test/server.test.js` | 新增：409 冲突/overwrite、搜索模式、POST config；B3 改写用 `overwrite:true` |

**2026-12-18 21:20 修复（用户 Mac 首轮反馈）**：

| 问题 | 原因 | 修复 |
|---|---|---|
| 保存配置无响应；Console 报 `libraryConfig.js:240 Cannot read properties of undefined (reading 'forEach')`；新增/删除的值不生效 | `save()` 里 `nextArrays` 用 `kind.key`（type/tag/scope/model）作键，下方却按 `listKey`（promptTemplateType/…）读取 → 同步模板库时抛异常，请求根本没发出 | 改用 `nextArrays[kind.listKey]`；保存函数外包一层 try/catch，任何同步/网络失败都 Toast“Library 配置保存失败：原因”（6 秒）并写 client.log；成功 Toast“Library 配置已保存（已同步 N 处模板引用）”（3 秒）；配置已写入但模板库同步失败时回读服务端状态，避免界面与文件不一致 |
| Optimization 选项卡不同步节点 Title/正文修改，切走再切回才刷新 | 父页面只在打开面板/切换选项卡/iframe 请求时发送 SELECTED_NODES_DATA，右侧编辑后没有推送 | `panel.js` 在 `refreshNodeViews`、`syncPanelFromNode`、`applyPanelBody` 后调用 `window.__vcsopOptimizationSync()`（prompt.js 挂接，防抖 300ms；仅在 Prompt 面板打开、Optimization 选项卡激活、iframe 加载完成时发送）；Optimization 的 `handleSelectedNodesData` 在选中集合不变时保留卡片勾选/展开状态（`initMetadataSection(preserve)`） |
| 新增值在 Library / Optimization / 编辑弹窗中看不到 | 根因同上（保存崩溃）；另：Library 中空分组默认隐藏属既有设计 | 修复后，保存会向已加载的 Library 发 `RELOAD_CONFIG`、Optimization 发 `RELOAD_TEMPLATES`；空分组需勾选“显示空分组” |

**2026-12-18 22:00 修复（用户 Mac 第二轮反馈；决策：删除A + 拖拽A + Chrome）**：

| 问题 | 决策 / 方案 | 实现位置与要点 |
|---|---|---|
| Library 分组&标签：使用中的配置点“×”后“确认删除/取消”都没反应，保存后也不生效 | 用户选 **删除A**：点“×”弹出**单层应用内确认弹窗**（无弹窗套弹窗），显示“当前有 N 个模板正在使用它”，并选处理方式：类型→归入“未分类”或改为另一个类型；标签/模型→从相关模板移除或替换为另一个值；作用域→改为另一个作用域或 Global；没有使用时隐藏下拉 | `src/pages/main/libraryConfig.js` 重写：`openDeleteDialog` / `ensureDialog`（id `libCfgDeleteOverlay` 等）、`pendingReplace`、`pendingDeleteInfo`、`setDirty`；事件改为 `document` 捕获阶段委托（`onListAct`，按钮带 `data-act` / `data-idx`，不再依赖旧闭包）；确认后立即写入 config + 模板库（自动备份，`POST /api/prompt/config` → `POST /api/prompt/library`），Toast“已删除模板类型「…」；N 个模板已…”或“；没有模板受影响”；未使用项弹窗无下拉；点“取消”/遮罩/`Esc` 不改动。`styles/main.css` 新增 `.libcfg-dialog*`、`.settings-note.dirty` |
| Library 卡片无法拖拽排序，排序号又不能手填 | 用户选 **拖拽A**：卡片左侧“≡”拖拽手柄，Pointer 事件（按下手柄→拖动→蓝色插入线→松手插入→`persistOrder` 重排 1..N 并保存）；不用 HTML5 拖拽（iframe/Electron 下不稳定）；排序号只自动生成，不开放手工输入 | `src/pages/prompt-library/render.js`：卡片 `data-sortable="1"` + `.card-drag-handle`；`bindDragSort` 重写为 Pointer 事件（含 `pointercancel`、`Esc` 取消）；常用（收藏/常用标签）置顶无手柄；不跨组；筛选时禁用；`persistOrder` 失败时回滚并显示提示；`styles/prompt-library.css` 新增手柄/拖动/插入线样式 |
| HistoryLog 翻页条：翻页功能之后增加“回到首页/回到尾页” | 用户原话 | `src/pages/prompt-historylog/render.js` `renderPagination`：“第 x 页 ｜ 共 y 页 ｜ 上一页 ｜ 下一页 ｜ 回到首页 ｜ 回到尾页”；首页/尾页对应按钮禁用灰显；单行不换行（`styles/prompt-historylog.css`，`hl-page-edge` 蓝色） |
| HistoryLog 预览区内容与左/右/上/下边框间距过大，要紧凑 | 用户原话 | `styles/prompt-historylog.css`：`.hl-preview-header`（3px 6px）、`.hl-placeholder`（8px）、`.hl-preview-content`（2px 4px）、`.hl-md-content`（2px 4px 4px 4px）；标题/段落/列表/表格/代码块/引用外边距收紧，首尾元素外边距归零 |
| Optimization 同步（D3-24 仍失败：只有切 Library 再切回才更新） | 保持方案不变，改为**看面板实际是否打开**并加排查日志 | `src/pages/main/prompt.js`：`scheduleOptimizationSync` 以 `#promptPanel.prompt-panel-open` 或 `S.promptPanelOpen` 判断打开，去掉 `document.readyState === 'complete'` 拦截；`console.debug('[Optimization-Sync] sent SELECTED_NODES_DATA', …)` / `skip: active tab = …`；`sendOptimizationNodeData` 加日志。`panel.js` 已在 `refreshNodeViews` 末、`syncPanelFromNode` 开头、`applyPanelBody` 末调用钩子。**Windows mock 端已端到端验证**：改 Title 与正文后，Optimization 卡片 Title/提示词同步更新，无需切选项卡 |

**Windows 端 mock 自测（2026-12-18 22:05～22:10，非 Mac 验证）**：
- 删除：使用中类型（7 个模板）→ 弹窗显示数量、选“改为需求分析”后 config/library 正确、Toast 正确；使用中标签（9 个模板）→ 移除成功；未使用类型（缺陷修复）→ 弹窗无下拉、取消不变、确认后删除并 Toast“已删除模板类型「缺陷修复」；没有模板受影响”、config 已持久化。
- 拖拽：Requirement 组 8 张卡片中 6 张有手柄（2 张常用无手柄），拖动第 3 位卡片到末位，持久化顺序 1..8 正确，Toast 出现。
- HistoryLog：分页条含“回到首页/回到尾页”，点击跳第 2 页/回第 1 页，请求 `page=2/1` 正确，每页条数按高度计算（22 条）。“新”标记未单独复测。
- Optimization：选中节点→打开 Prompt→Optimization→右侧改 Title 与正文，卡片同步更新（见上表）。

**状态：待 Mac 验证，未宣称通过。** Mac 端请先：停止 `node server.js` → 重新启动 → Chrome `Cmd+Shift+R` 强刷（旧模块缓存会导致新代码不生效）；Obsidian 插件需重新 `npm run build:obsidian --install=…` 后重载插件；VSCode 插件需重新打包 vsix。验证项见 [VCSOP-D3其余页面模块化验证](docs/archive/2026-12-pre-1.0/original/VCSOP-D3其余页面模块化验证.md) 第 2 节 D3-13/14/18/24/28～32。

## Mac 验证

见 [VCSOP-D3其余页面模块化验证](docs/archive/2026-12-pre-1.0/original/VCSOP-D3其余页面模块化验证.md) 第 2 节 **D3-11～D3-32**（本方案全部条目），并请先运行：

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
node --check server.js && node --check test/server.test.js
npm test 2>&1 | tee ./tmp/prompt-ux-test.log
```

> 未在 Windows 端执行 `node --check`（本机无 Node）；实施后请按 D3 的 Mac 步骤执行 `npm test` 与浏览器验证。
