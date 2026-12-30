# Prompt 面板交互整改方案

> 关联：[审查总览与整改清单](./VCSOP-审查总览与整改清单.md)、[A 阶段验证清单](./VCSOP-A阶段验证清单.md)。
>
> 本文针对 2026-12-16 用户反馈的 4 个问题：模板配置区筛选交互、常用模板溢出、Library 分组计数、Builder-json 文件后缀。前 3 项需要你选型（已用弹窗询问），第 4 项为明确缺陷，直接修复。

## 1. 模板配置区（Optimization 页）“筛选后看不到结果”

**现状**（prompt-optimization.html 与 styles/prompt-optimization.css）：

- 上方的列表（`selectedTemplates`）只显示“已经加入”的模板，初始为空。
- 底部的“类型、Type名、标签、Tag名”是两级联动下拉：先选类型，Type名里才出现该类型的模板；选标签同理。它们是**下拉框的内容**，不是列表，所以选完后页面上没有明显变化。
- 必须再点右侧的“添加”图标，模板才出现在上方列表。用户无法感知这一步，也不知道点完后会加到哪里。
- 同时存在两条并列的添加路径（Type名、Tag名），一次点击可能加入 2 个模板；没有搜索、没有“已加入”标识。

**方案**

| 方案 | 做法 | 优点 | 缺点 | 工作量 |
|---|---|---|---|---|
| 1A（推荐） | 把底部 4 个下拉改为“筛选栏”：类型下拉、标签下拉、搜索框。下方列表显示**全部匹配模板**（每行一个复选框），已在配置中的显示为已勾选；点击行或复选框即加入/移除。常用模板改为“收藏”筛选按钮。删除 Type名/Tag名 两段下拉和“添加”按钮，保留“全部加入筛选结果” | 选完立即看到结果，操作路径最短，和导出逻辑不变 | 列表区域高度有限，需要滚动 | 约 3 到 4 小时 |
| 1B | 保留下拉，选中类型/标签后，在下方新增“候选区”，列出匹配模板（带“添加”按钮） | 改动小 | 仍是两步操作，Type名/Tag名 与候选区重复 | 约 1.5 小时 |
| 1C | 改为“按类型分组的树 + 复选框”，一次选择多个模板，顺序按类型自动排序，去掉手动上移/下移 | 最直观，顺序不再依赖手工 | 改动最大，排序规则改变（现有 `promptTemplateTypeOrder` 语义要重新定义） | 约 6 小时 |

推荐 1A。保持 `selectedTemplates`、导出与 Builder 逻辑不变，只改选择入口。

**已选定：1A（筛选栏 + 结果列表 + 已选列表），已编码。**

## 2. “常用模板”过多时的展示

**现状**：`.opt-favorite-list` 是 `display:flex; overflow-x:auto; white-space:nowrap`，所有收藏模板排成**一行**，超出后要靠横向滚动，滚动条仅 3px 高，容易“看不见后面还有模板”。

**方案**

| 方案 | 做法 | 优点 | 缺点 | 工作量 |
|---|---|---|---|---|
| 2A（推荐） | 换行网格，默认最多显示 2 行，超出显示“展开（N）/收起”；标题过长省略，悬停显示全名 | 一眼看到大部分，占用高度可控 | 收藏很多时仍需展开 | 约 1 小时 |
| 2B | 改为固定高度（约 3 行）的**垂直可滚动列表**，带“全选/清空”和搜索 | 数量多时浏览最顺 | 占用纵向空间较多 | 约 1 小时 |
| 2C | 改为下拉多选（点击“常用模板”展开一个复选框清单） | 最省空间 | 要多点一次才看到 | 约 1.5 小时 |

推荐 2A；若你常选的收藏超过 10 个，选 2B 更合适。

**已选定：2A（换行网格，默认最多 2 行，超出显示“展开（N）/收起”），已编码。**

## 2.1 首轮 Bug：取消收藏后仍显示（刷新链修复，2026-12-17）

**首轮原因**：`prompt-optimization.html` 的 `loadTemplateData()` 只在 iframe 首次加载时执行一次；Library 页修改收藏/标签后只写服务器，Optimization 页不会重新读取，属于**刷新问题**而非数据丢失（服务器上的库已更新）。

**修复**：

1. `prompt-library.html` 在保存、收藏切换成功后 `postMessage({type:'TEMPLATE_LIBRARY_UPDATED'})` 给父页面。
2. `index.html` 收到后转发 `RELOAD_TEMPLATES` 给 Optimization iframe；切换到 Optimization Tab 时也发送一次。
3. Optimization 页收到消息后重新拉取库（带时间戳去缓存），保留已选顺序，剔除已禁用/删除的模板。

**2026-12-17 最新补充**：刷新链虽已正常，但常用区仍只判断 `promptTemplateFavorite`，所以新增/删除“常用”标签无反应，关闭 Prompt 或重启服务也无法修复。现已统一为 `isCommonTemplate()`：标签含“常用”**或** `promptTemplateFavorite === true`；只统计生效模板。Library 的常用统计、置顶和 Optimization 的“仅常用”筛选、星标、快捷区均使用该语义。标签与收藏任一开启即保留，两者都关闭才移除；不自动修改用户存储字段。详见 [常用标签同步修复记录](./VCSOP-Prompt常用标签同步修复.md)。

## 2.2 Console 报错判断

你贴的报错（`zotero.js`、`messaging_inject.js`、`inject.js`、`content.js`）全部来自浏览器扩展（Zotero 等），与本项目无关。唯一属于本项目的输出是 `prompt-optimization.html:166` 的 `[Optimization] Received tree + selectedIds`，是正常日志，不是错误。

## 3. Library 页“4 个模板、4 个生效、4 个收藏，但分组计数只显示一个 1”

**现状与原因**：

- 工具栏统计（4 / 4 / 4）直接数 `library.template` 全部条目，**与分组无关**。
- 分组计数按 `promptTemplateType` 归类。当前库数据：`参考项目`、`参考项目2`、`参考项目3` 都是 `Development`（开发实施），`参考项目a` 是 `FormattedOutput`（格式化输出），因此正确结果应为：格式化输出 (1)、开发实施 (3)，其余 11 个分组为 (0)。
- 代码上分组计数与工具栏统计来自同一数组，不应丢数据。观察到“只有 1”更可能是：空分组的 (0) 与只有 1 的分组先被看到，开发实施分组（3）被折叠或位置靠下没有注意；或浏览器缓存了旧的库 JSON（`/api/prompt/library` 没有设置 `Cache-Control`，浏览器可能复用缓存）。本机没有浏览器，无法直接复现，**需要你确认**：你看到的是“开发实施 (3)”还是“开发实施 (0)”，以及 F12 Console 是否有红色报错。无论哪种情况，下面都会修正。

**修复方案**（不需要选型，统一执行）：

1. 统一数据源：分组、计数、工具栏统计都从同一个“已过滤（生效）”数组计算；类型不在配置里的模板归入“未分类”分组，不再出现“计数为 0 但卡片存在”的情况。
2. 只显示有模板的分组（空分组默认隐藏），并加“显示空分组”开关；每个组标题右侧显示计数徽章，与展开后的卡片数一致。
3. `/api/prompt/library`、`/api/prompt/config` 的 GET 响应加 `Cache-Control: no-store`，前端请求加时间戳，避免旧数据。
4. 页面顶部加一行汇总：“共 4 个：格式化输出 1、开发实施 3、收藏 4”。
5. 在 Console 输出 `[Library] 分组统计`，便于你反馈时截图核对。

## 4. Builder-json 生成的文件后缀是 `.json.md`

**原因**（已定位，无需选型）：`prompt-optimization.html` 的 `builderJson()` 生成的文件名是 `prompt-<时间>-<uuid>.json`，前端调用 `POST /api/prompt/historylog`。`server.js` 中该接口对文件名调用 `toMdName()`，它会把 `.json` 当作扩展名去掉后**强行追加 `.md`**，于是落盘为 `prompt-....json.md`。

**修复**：

1. historylog 保存接口改为保留 `.json`（以及 `.md`），只对基名做净化，扩展名只接受 `.md`、`.json`。
2. 前端用服务端返回的实际文件名（`res.file`）做提示文案与节点 journal 引用，避免链接与实际文件不一致。
3. historylog 列表接口已支持列出 `.md` 和 `.json`，无需改动。
4. 顺带：README 的 Builder 说明补充“Builder-md 生成 .md，Builder-json 生成 .json”。

## 4.1 新问题：Builder 生成的文件里模板内容是 `{"error":"Invalid file name"}`

**现象**（2026-12-16 用户反馈）：Builder-md 生成的 `prompt/.historylog/prompt-20261216224340-b75577f6.md` 中，`## 参考项目a` 下面只有 `{"error":"Invalid file name"}`，所有模板都是这样。

**原因**（A1 回归）：模板库中 `promptTemplateContent.file` 的值是 `./prompt/template/<名>.md`。前端 `loadTemplateContents()` 去掉 `./` 后把整段 `prompt/template/<名>.md` 发给 `GET /api/prompt/template/:file`。A1 把该接口改为只接受单层 `.md` 文件名（`sanitizeFileName` 拒绝含 `/` 的名字），于是返回 400 `{"error":"Invalid file name"}`；前端没有检查状态码，把错误 JSON 当作模板内容缓存，Builder 就把它写进了生成文件。数据本身没有损坏，模板文件和库都正常。

**修复**：

1. 服务端：`GET /api/prompt/template/:file` 兼容 `prompt/template/<名>.md`、`./prompt/template/<名>.md` 和裸文件名，统一取文件名后读取 `WORK_DIR/prompt/template/`；路径穿越仍然拒绝。
2. 前端：只发送文件名；检查 `r.ok`，失败时不缓存、不写文件，提示“模板内容加载失败：<模板名>”；模板库变化时清空内容缓存，避免改名后读到旧内容。
3. 测试：新增“模板 GET 接受完整相对路径”的回归用例，`npm test` 预期 17 项通过。
4. 旧数据：此前生成的含 `{"error"}` 的 `prompt/.historylog/*.md` 不会被自动清理，请手工删除后重新 Builder；节点 `AITaskJournal` 中的旧引用指向这些文件，重新生成即可。

## 5. 实施顺序与验证

1. 先做 3、4（缺陷修复，约 1 小时），再做 1、2（交互改造，约 3 到 5 小时）。
2. 验证：Prompt 面板 Optimization 页选择类型/标签后立即出现模板并可勾选；收藏超过 6 个时能展开/收起；Library 页各分组计数之和等于工具栏“模板”数；Builder-json 生成的文件名以 `.json` 结尾且内容为合法 JSON（`node -e "JSON.parse(require('fs').readFileSync('文件','utf8'))"`）。
3. 结果统一记录到 [审查总览与整改清单](./VCSOP-审查总览与整改清单.md) 的变更记录。

**当前状态（2026-12-16）**：第 1 到第 4 项、2.1 与 4.1 的修复均已编码写入磁盘，`npm test` 新增 2 个用例（预期 17 项通过）。本机无 Node，未做运行时验证；请在 Mac 上按 [A 阶段验证清单](./VCSOP-A阶段验证清单.md) 第 3.8 节统一复验，并把结果贴到反馈模板第 9 项。
