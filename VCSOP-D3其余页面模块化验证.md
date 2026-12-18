# VCSOP-D3 其余页面模块化验证

日期：2026-12-18。对应方案：F2A（全部页面统一模块化），批次 2 第一项 D3。

本批次范围：`table-viewer.html`、`prompt-library.html`、`prompt-optimization.html`、`prompt-historylog.html` 四页的内联脚本拆成 ES modules（`src/pages/<页面>/`），复用 `src/core/`，HTML 改为 `<script type="module">` 入口。**不改交互、不改接口、不改数据格式。**

**Mac 验证结果：2026-12-18 22:31 用户确认全部通过（D3-01～D3-32 + R1～R5）。D3 阶段通过。**

状态说明：D3 代码已于 2026-12-18 完成；Windows 端静态检查通过（52 个模块解析、导入解析、导出名存在、无未用导入、HTML 入口存在、DOM id 存在、新旧函数/消息/接口覆盖对比无缺失）。2026-12-18 20:30 起本文件同时覆盖《VCSOP-Prompt库与HistoryLog整改方案》的实现（新增 D3-11～D3-23）；该轮 Windows 端静态检查（67 个 JS 括号/字符串/模板/注释/正则平衡、CSS 花括号、HTML 标签、getElementById 引用的 id）通过，但**本机无 Node，未执行 `node --check` 与 `npm test`**，**Mac 未验证前不标通过**。

2026-12-18 22:10 追加第二轮 Mac 反馈修复（新增 D3-28～D3-32）：HistoryLog 翻页条“回到首页/回到尾页”、HistoryLog 预览区紧凑边距、Library 配置删除（方案 A）、Library 模板拖拽排序（方案 A）、Optimization 节点同步加固。Windows 端已用 mock 服务 + 浏览器自测（删除弹窗、拖拽、首页/尾页、同步），**仍待 Mac 验证**，未宣称通过。

## 1. 静态检查（Windows 已做，Mac 可复跑）

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
grep -n 'type="module"' table-viewer.html prompt-library.html prompt-optimization.html prompt-historylog.html
grep -n '<script>' table-viewer.html prompt-library.html prompt-optimization.html prompt-historylog.html   # 预期：无内联脚本（marked.min.js / js/parser.js 为 classic，允许）
find src/pages -maxdepth 2 -type d
```

预期：四个页面各只有一个 `type="module"` 入口，指向 `./src/pages/<页面>/index.js`；`src/pages/` 下出现 `table-viewer/`、`prompt-library/`、`prompt-optimization/`、`prompt-historylog/` 四个目录；四页中不再有 `<script>`（无属性）内联脚本。

## 2. 页面加载（每页 3 分钟）

启动：`node server.js`（5501），打开 `http://localhost:5501/index.html`。

| 编号 | 操作 | 预期 |
|---|---|---|
| D3-01 | 打开 Chrome DevTools → Network，刷新 index.html，查看四页对应的 `src/pages/<页面>/index.js` 与同目录模块请求 | 全部 200，无 404 |
| D3-02 | Console 面板 | 无本项目新增红色报错（zotero/content.js 等浏览器插件报错忽略） |
| D3-03 | 左侧工具栏“Table视图” | 打开后表格有数据；点“刷新”出现“正在刷新...”；点“导出”下载 `.csv`；修改画布后表格自动更新（300ms 防抖）；行不可选中、不可编辑 |
| D3-04 | 打开 Prompt → Library 选项卡 | 分组计数与卡片同源（分组计数 = 卡片数）；顶部汇总正确；空分组默认隐藏；勾选“显示空分组”可见；收藏切换后回到 Optimization 的常用模板区立即出现在组内最前（“置顶”即收藏/“常用”标签导致的组内置顶，没有独立置顶按钮） |
| D3-05 | Library：导入 MD → 填写元数据 → 保存 | 新模板出现在对应分组，顶部汇总 +1；点“编辑”可加载已有数据并保存 |
| D3-06 | Optimization 选项卡：类型/标签/搜索/仅常用筛选，勾选加入、上移/下移/删除、全部加入 | 结果与重构前一致；已选顺序即导出顺序 |
| D3-07 | Optimization：Builder-md | 生成 `.md`；节点 journal 引用显示服务端实际文件名；Builder-json 生成 `.json`（不是 `.json.md`）；文件名为 `<当前文件基名>-<节点标题>-<YYYYMMDDHHMMSS>-Builder.md/.json`（详见 D3-18） |
| D3-08 | Optimization：常用模板过多时 | 默认 2 行，显示“展开（N）/收起”；取消某模板“常用”标签或收藏后，切回 Optimization 不再出现 |
| D3-09 | Prompt History Log 选项卡 | 列表分页正确；搜索项与筛选项见 D3-21；点击条目预览 Markdown 正常（marked 渲染） |
| D3-10 | 关闭并重新打开 Prompt 面板；关闭浏览器标签页重开 | 上述功能仍正常，无 console 报错 |
| D3-11 | 设置 → 外观 → “Library分组&标签” | 页内直接显示 4 个子项（模板类型/模板标签/模板作用域/支持模型），点子项切换列表；每行有名称、↑、↓、删除；不出现二级弹窗 |
| D3-12 | 在 D3-11 中点“新增”填入名称 → ↑↓ 调整顺序 → “保存配置” | 保存成功 Toast；`prompt/promptTemplateConfig.json` 中出现该值且顺序一致；`prompt/promptTemplateConfig.json` 旧内容已备份到 `todo/.bak/`；Library 下拉、Optimization 筛选下拉立即出现新值（顺序一致） |
| D3-13 | 删除一个“正在被模板使用”的模板类型：点该行“×” | 弹出应用内确认弹窗（单层，无弹窗套弹窗），标题“删除模板类型「…」”，正文“当前有 N 个模板正在使用它”，并有“处理方式”下拉（归入“未分类”或改为另一个类型）；选好点“确认删除”→ 立即写入 config + 模板库（自动备份），Toast“已删除模板类型「…」；N 个模板已…”；相关模板归入所选类型/“未分类”；**不需要再点“保存配置”**；点“取消”或点遮罩不改动任何数据 |
| D3-14 | 删除一个正在使用的标签/模型/作用域（以及一个“未使用”的项） | 正在使用的：弹窗“处理方式”下拉——标签/模型可选“从相关模板中移除该标签/模型”或“替换为另一个标签/模型”，作用域可选另一个作用域或 Global；未使用的：弹窗不显示下拉，只显示“当前没有模板使用它”；点“取消”不变，点“确认删除”立即写入并 Toast“已删除…；N 个模板已…”或“已删除…；没有模板受影响”；编辑弹窗、Library 与 Optimization 的下拉中不再出现 |
| D3-15 | 直接手改 `prompt/promptTemplateConfig.json` 为坏 JSON 后打开设置 → 外观 | 页面不崩溃，列表显示“加载失败”提示；恢复文件后点“重新加载”正常（若实现） |
| D3-16 | Library：编辑/导入模板弹窗 | 三个版本输入框右边界对齐、无溢出、无 spinner 挤压；未填“模板名称”或“模板类型”时保存被阻止并提示；标签/支持模型为 3 列复选框网格，可滚动，已选置前；字段区域紧凑，无横向滚动 |
| D3-17 | Library 工具栏搜索框（名称/ID）+ 类型/标签/作用域/模型 4 个下拉 | 各条件 AND；任一条件变化列表与计数同步更新；点“清空”恢复全部；无匹配时显示空状态 |
| D3-18 | Library 组内拖拽排序（方案 A：手柄 + Pointer 事件） | 非常用、未筛选的卡片左侧出现“≡”拖拽手柄；按住手柄上下拖动出现蓝色插入线，松手后落到目标位置，序号自动重排为 1..N 并写回 `promptTemplateLibrary.json` 的 `promptTemplateTypeOrder`，Toast“组内排序已保存”；刷新页面后顺序保持；常用（收藏/“常用”标签）卡片无手柄、不可拖且置顶；不能拖到其他分组；搜索/筛选状态下拖拽被禁用；点卡片其它区域（编辑/收藏）不受影响；排序号不开放手工输入 |
| D3-19 | Builder 命名与冲突 | 打开 `测试A.md`，选中节点“节点1”点 Builder-md：生成 `测试A-节点1-<14位时间戳>-Builder.md`；Builder-json 生成同名 `.json`；多选或未选节点：`测试A-<14位时间戳>-MultiBuilder.md/.json`（不带节点标题）；节点标题为空用“未命名节点”，未保存文件用“未命名”；文件名中的 `/ \ : * ? " < > |` 被替换为 `-` |
| D3-20 | 同一秒内再次生成同名 Builder 文件 | 服务端返回 409，不覆盖、不自动加序号；Toast 显示“文件冲突：prompt/.historylog/<文件名> 已存在（同一秒内已生成同名文件），本次未保存，原文件未被覆盖。请等待 1 秒后重试…”，且节点 journal 不被追加；1 秒后重试成功 |
| D3-21 | HistoryLog 搜索 | 搜索项下拉：文件名（子串）、节点标题（文件名或内容中 JSON `title` 均命中）、最近5个、最近1天、最近1周；md / json 两个复选默认全选，取消任一即过滤；任一条件变化回到第 1 页；回车或点“搜索”执行 |
| D3-22 | HistoryLog 分页 | 列表行高固定、单行省略（悬停看全名）、列表区不出现滚动条；每页条数随窗口/iframe 高度自动变化（如 14/20 行）；翻页条常驻：“第 x 页 ｜ 共 y 页 ｜ 上一页 ｜ 下一页”，首页“上一页”禁用、尾页“下一页”禁用；调整窗口大小后页数重算且尽量保持当前首项 |
| D3-23 | HistoryLog 自动刷新 | 打开 Prompt 面板 → 切到 Optimization → 点 Builder-md/json → 切回 HistoryLog：列表立即出现新文件并带绿色“新”标记（60 秒后消失），Toast 显示“新增 N 个文件”，不自动跳页，当前页与已选中文件保持不变；已在 HistoryLog 页时 Builder 生成后也会自动刷新 |
| D3-24 | 选中节点并打开 Prompt → Optimization，保持该选项卡打开，在右侧修改该节点的 Title 或正文并保存 | Optimization 节点卡片上的 Title、提示词内容区在约 1 秒内自动更新，不需要切换选项卡；卡片上已勾选的祖宗/子孙复选框与展开状态保持不变；在画布上切换选中节点，卡片随之更新 |（排查步骤见 D3-32）
| D3-25 | 设置 → 外观 → Library分组&标签：新增一个“模板类型”、再删除一个已有值，点“保存配置” | 页面顶部 Toast 显示“Library 配置已保存”或“Library 配置已保存，已同步 N 处模板引用”；打开 `prompt/promptTemplateConfig.json` 可见新增值、已无删除值；Console 无红色报错；任何失败时 Toast 显示“Library 配置保存失败：原因” |
| D3-26 | 不刷新页面：切到 Library → 点任意模板“编辑” → 查看模板类型下拉；切到 Optimization → 查看“类型/标签”筛选下拉 | 新类型/新标签立即出现；删除的值不再出现。（Library 中新类型下暂无模板时，分组默认隐藏，勾选工具栏“显示空分组”可见） |
| D3-27 | 删除一个正在使用的模板类型后保存，打开 Library 与 Optimization | 受影响的模板归入“未分类”（Unknown）；Optimization 的“类型”筛选不再列出被删类型 |
| D3-28 | 打开 Prompt → HistoryLog，文件较多时查看列表底部翻页条 | 单行不换行，依次为“第 x 页 ｜ 共 y 页 ｜ 上一页 ｜ 下一页 ｜ 回到首页 ｜ 回到尾页”；第 1 页时“上一页/回到首页”灰显禁用，最后一页时“下一页/回到尾页”灰显禁用；点“回到首页”跳到第 1 页、点“回到尾页”跳到最后一页，列表与 Network 中的 `page` 参数一致；搜索/筛选条件变化后回到第 1 页 |
| D3-29 | HistoryLog 右侧预览区 | 预览内容与左/右/上/下边框的间距明显变小（约 2～8px），标题/段落/列表/表格/代码块/引用块的外边距收紧，首尾元素无多余空白；内容完整可读，长文件仍可滚动 |
| D3-30 | 删除流程补充（对应 D3-13/D3-14） | 页脚提示：“保存后写入 prompt/promptTemplateConfig.json（自动备份）；删除或改名会同步到模板库。”；有新增/改名/排序未保存时提示“有未保存的修改（新增/改名/排序），点击‘保存配置’写入文件；删除会立即写入。”；点“保存配置”成功 Toast 显示“Library 配置已保存…”；Console 无 `forEach` / `Cannot read` 类红色报错 |
| D3-31 | Library 拖拽补充（对应 D3-18） | 见 D3-18；另外验证：拖动中按 Esc 或松开在卡片外（取消）时顺序不变 |
| D3-32 | Optimization 实时同步排查（对应 D3-24） | 打开 Chrome DevTools → Console，过滤框输入 `Optimization-Sync`；选中节点 → 打开 Prompt → Optimization；右侧修改 Title（每次输入即触发，300ms 防抖）或正文（点保存）→ 约 1 秒内 Console 应出现 `[Optimization-Sync] sent SELECTED_NODES_DATA [...]`，iframe 内出现 `[Optimization] Received tree + selectedIds: [...]`，卡片 Title/提示词同步更新；若 Console 完全没有 `[Optimization-Sync]` 行：主页面仍在运行旧模块，请停止 `node server.js` → 重新启动 → Chrome `Cmd+Shift+R` 强刷；若只有 `sent` 没有 `Received`：把两行日志截图发我 |

## 3. 回归重点（约 6 分钟，建议在第 2 节之后做）

**先回答常见疑问**：第 2 节的 D3-01～D3-32 已经覆盖了大部分“用户能看到的功能”（包括 D3-23 的自动刷新）。本节检查的是**第 2 节很难顺带看出的内部机制**：iframe 何时加载、页面之间怎么传消息、两个旧式脚本的加载顺序。这些一旦出问题，表现往往是“某个页面打开后一片空白”或“某个功能时好时坏”，只在 D3 的其它用例里不一定暴露，所以**需要做**，但只需 6 分钟，不需要单独开测试计划。

约定：`F12` 打开 DevTools，切到 **Console（控制台）** 面板，下面以“Console：输入 xxx”表示把命令粘贴进去后按回车。每次改动后请用 `Cmd+Shift+R` 强刷页面，避免旧缓存干扰。

### R1 iframe 懒加载（约 2 分钟）

目的：确认 Table 视图、Prompt 三个子页只在第一次打开时加载，之后切换不重复请求。

1. 强刷 `index.html`，在画布上**选中任意一个节点**（Optimization 选项卡要求有选中节点，否则会提示“必须选择节点才能实施优化”）。
2. DevTools → **Network（网络）** 面板 → 勾选 `Disable cache` → 点“全部类型”保持默认 → 过滤框输入 `src/pages/`。
3. 刷新页面。预期：请求里只有 `src/pages/main/` 下的文件，**没有** `table-viewer/`、`prompt-library/`、`prompt-optimization/`、`prompt-historylog/` 下的文件。
4. Console 输入并回车：
   ```js
   ['tableViewIframe','promptOptimizationFrame','promptHistorylogFrame','promptLibraryFrame'].map(id=>id+': '+!!document.getElementById(id).getAttribute('src'))
   ```
   预期：四项都是 `false`。
5. 点左侧工具栏“Table视图”按钮 → 再执行一次第 4 步 → 预期 `tableViewIframe: true`，其余三项仍为 `false`。
6. 点“Prompt”按钮 → 依次点选项卡 **Library → Optimization → HistoryLog** 各一次 → 再执行第 4 步 → 预期四项全部 `true`。
7. 再按 Table → Prompt → Library → Optimization → HistoryLog 的顺序各点一遍（第二轮）。Network 面板里 `src/pages/prompt-library/index.js` 等四个入口文件的请求数**仍各为 1**（列表里只有一行）。
8. Console 中不应出现 `Uncaught TypeError`、`Failed to fetch module`、`Cannot read properties of null` 之类的红色报错。

失败时：截图 Network 面板（过滤 `src/pages/`）与 Console。

### R2 页面之间的消息链（约 2 分钟）

目的：确认父页面与三个 iframe 子页之间的“数据传递”仍然通畅（模块化拆分最容易破坏的就是这一层）。

1. **节点数据到达 Optimization**：选中节点 → 打开 Prompt（默认是 Optimization 选项卡）→ 右侧出现节点卡片（Title、Type、Priority 等）。关闭 Prompt 面板再打开，卡片再次出现。
2. **节点数据实时更新**：在右侧“正文”修改内容并保存，或在画布上改选中节点的 Title → 再打开 Prompt → 卡片显示的是最新值。
3. **模板库变化通知**：切到 Library，点某个模板的“收藏”图标 → 切回 Optimization → “常用模板”区里立即出现（或消失）该模板。
4. **Builder journal 回写**：在 Optimization 点 **Builder-md** → Toast 提示“Journal 已更新” → 点工具栏保存 → 打开该节点的“节点信息全文” → journal 数组里有这条 Builder 文件。
5. **设置保存配置后通知**：打开 设置 → 外观 → “Library分组&标签” → 在“模板标签”下点“新增”，输入“回归测试标签” → “保存配置” → 关闭设置 → 切到 Library → 点任意模板“编辑” → 弹窗里能看到“回归测试标签”；切到 Optimization → 顶部筛选“标签”下拉里也有。验证完请把该标签删掉再保存一次，或保留（不影响功能）。
6. **HistoryLog 自动刷新**：此项 D3-23 已覆盖，这里只需确认 D3-23 通过即可，不重复操作。

失败时：写明哪一步（1～5），并截图 Console（红色报错）和该页面。

### R3 旧式脚本 parser.js 的加载顺序（约 1 分钟）

目的：`js/parser.js` 是普通 `<script>`（不是模块），必须比 Optimization 的模块先执行；顺序错了 Optimization 会白屏。

1. 打开 Prompt → 切到 Optimization（确保有选中节点）。
2. Console 输入：
   ```js
   typeof VCSOPParser + ' / ' + typeof (VCSOPParser && VCSOPParser.parseDocument)
   ```
   预期：`object / function`（不是 `undefined`）。
3. 点 **Builder-md**，确认生成成功且无“VCSOPParser is not defined”类报错。

失败时：截图 Console 第 2 步的输出。

### R4 marked 渲染库的加载顺序（约 1 分钟）

目的：HistoryLog 的 `assets/marked.min.js` 是 `defer` 的普通脚本，模块启动前就要加载好；顺序错了预览区会是空白。

1. 打开 Prompt → HistoryLog → 点击一个 `.md` 文件 → 右侧预览出现标题、加粗、列表等格式。
2. Console 输入 `typeof marked` → 预期不是 `undefined`（通常是 `object`）。
3. 再点一个 `.json` 文件 → 预览为纯文本，Console 无报错。

失败时：截图预览区和 Console。

### R5 构建（无需操作）

本阶段**不需要**执行 `npm run build` / `npm run build:obsidian`，Vite 接入在 D4 做。只需确认你没有误执行构建命令即可，无需填写结果。

### 本节通过标准

R1～R4 全部符合预期，且 Console 无本项目红色报错。任何一项不符：记录“编号（R1/R2/R3/R4）+ 第几步 + 实际现象 + Console/Network 截图”，我会逐项修复。

## 4. 用户反馈格式

请按编号回复“通过 / 失败 + 现象 / Console 截图”，失败项我逐个修复。**全部通过后**进入 D4（Vite 构建与三宿主接入），D4 完成后再做 D5 全量回归（R-REF-07/08/09）。

建议的回复顺序（一次发给我即可）：

```
D3-01 通过
D3-02 通过
...
D3-23 通过
D3-24 通过
D3-25 通过
D3-26 通过
D3-27 通过
D3-28 通过
D3-29 通过
D3-30 通过
D3-31 通过
D3-32 通过
R1 通过
R2 通过
R3 通过
R4 通过
```
