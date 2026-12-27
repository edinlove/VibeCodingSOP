# VCSOP DeckScript 生成记录与模型选择方案（已决策；第 11 批已实施，第 12/13 批未实施）

> 2026-12-27 23:46 第 11 轮修订版。第 1 版（22:30）是问题核对与备选方案；本版按用户 23:44 的决策重写，作为后续实施的依据。
> 状态：2026-12-28 第 11 批（第 1、2、4 节 = 4C / 2A / 3A）已实施，实施记录见第 7 节；第 3 节（分区 + 生成记录）与第 13 批仍待实施。用户原话：“Q19选B，Q21选A。请更新方案文档并开始实施第11批。”
> 用户原话（更早）：“其余需要我决策的问题，全部按照推荐”，“重新更新解决方案与开发顺序”。

## 0. 用户决策（2026-12-27 23:44）

| 项 | 决策 |
|---|---|
| Q5（问题 4 方案） | **4C 删除“目标模型”**，只保留“文本模型”；Q6、Q7 随之作废 |
| Q10 | **否**：不回填已有 b 文件；不处理历史数据（1.0 无用户数据，只有测试数据，开发完后清理） |
| Q15（问题 5 归属） | Prompt 页 Optimization 的“Prompt 包”“Deck 规则栈”触发生成的文件 → **全部进 Prompt 页 HistoryLog 选项卡**；DeckScript 页“面向对象脚本配置”触发生成的文件（b 提示词、AI 生成的 c 内容）→ **全部进新增“生成记录”选项卡**，并在其中区分类型；**磁盘路径独立分开** |
| Q16 | **不加前缀**（理由见 4.5） |
| 其余 | 按推荐：2A 统一覆盖、3A 场景包、H-B 生成清单、Q2 是（16 张覆盖卡片）、Q3 是（覆盖留空 = 本次“无”）、Q4 切换/编辑场景时提示确认、Q11 页签名“生成记录”、Q13 记录“移到 backups/deckscript/”（两次确认）、Q14 c 保持手动保存；Q18 是（Slide 默认目录跟随 `<DeckScript 工作目录>/history/c`）、Q20 保留 exports 副本选项（默认不勾）、Q22 测试数据先列清单、确认后移到 `backups/`；Q19 选 B（不加“在 Slide 页编译”按钮，只显示 c 路径 + 打开文件夹）；Q21 选 A（删除 `src/core/modelHint.js`） |

## 1. 问题 4（决策 4C）：删除“目标模型”，只保留“文本模型”

### 1.1 现状（只读核对结论，作为删除依据）

- “目标模型”（`src/core/modelHint.js`，localStorage `vcsop.deck.modelHint`）是写死的预设文字（DeepSeek / GPT / Claude / Gemini / Qwen / Kimi / GLM / Doubao / 自定义），**与“设置 → 大模型API”里的账户无关，VCSOP 从不调用它**。
- 它只做三件事：写进 b 头部“生成信息”与文末“附录 D：指定模型”的要求；写进 `historylog/llm/*.md` 的“目标模型：…”行；Prompt 页 Deck 归档 `bundle.modelHint`。
- 真正参与调用的是“文本模型”（`#dsLlmAccount`，`/api/llm/status` 里 kind=`llm` 的账户），实际模型取自 API 返回值（`fillActualModel` 填进 c 的附录 D“实际模型”）。
- 结论：生成 b 不用大模型；“调用大模型生成 c”以“文本模型”为准；“目标模型”纯属文字标记，且位置相邻、名字相近，造成“最终调用哪个”的误解。

### 1.2 删除范围（实施清单）

| 位置 | 改动 |
|---|---|
| `deckscript.html` | 删除 `#dsModelHint`、`#dsModelHintCustom` 及其“目标模型”字段 |
| `src/pages/deckscript/editor.js` | 删除 `import { getModelHint, bindModelHint }`、`initEditor` 中的 `bindModelHint(...)`、`buildRequest` 的 `body.modelHint`、`startLlmC` 传给 `runStages` 的 `modelHint` |
| `prompt-optimization.html` | `#deckOpsBar` 删除“目标模型”`#deckModelHint` + `#deckModelHintCustom` |
| `src/pages/prompt-optimization/deckOutput.js` | 删除 `getModelHint/bindModelHint/readModelHint/modelHintLabel` 的使用、生成请求的 `modelHint`、预览摘要“生成信息”行的“指定模型” |
| `js/deck-framework.js` | `buildContentFramework` 不再写入 `bundle.modelHint`；`renderContentFrameworkMd` 的“生成信息（VCSOP 自动附加）”去掉“指定模型”行；“附录 D”草案去掉“指定模型”，保留“实际模型 / 生成日期 / 提示词 / 由 VCSOP … 生成于 … / 上游”；`generationInfoDraft` 同步；旧归档缺该字段显示不变（只是不再显示“指定模型”） |
| `js/deckscript-generate.js` | “## 生成信息（必须附加）”与“## 输出要求：文末必须追加 附录 D”草案去掉“指定模型”；`buildPrompt` 不再接收/使用 `modelHint` |
| `hosts/server.js` | `/api/deckscript/generate` 不再读 `data.modelHint`；`/api/llm/chat` 不再接收 `modelHint` |
| `voice2md/llm-jobs.js` | 调用记录删除“目标模型：…”行（**保留“工具：VCSOP x”行**） |
| `js/slide-c.js` `parseGenerationInfo` | 保留解析能力（旧 c 仍有“指定模型”时照常读入，只是页面不再显示“指定”）；`slide-store.js normalizeGeneration` 字段保留以兼容旧 manifest |
| `src/pages/slide/config.js` | 来源模型显示改为“实际模型 · 生成日期 · VCSOP 版本”（有“指定模型”的旧 c 仍附注，新 c 不显示） |
| `src/core/modelHint.js` | 删除文件（仅被上面两处引用）；测试里相关断言同步删除 |
| 测试 | `test/m3-source.test.js`（7 项中涉及“目标模型”的）、`test/deck-llm.test.js`（附录 D 草案、记录行）、`test/optimization-layout.test.js`（`#deckModelHint` 存在性）、`test/deckscript*.test.js`（生成请求体）、`?v=` 断言（`prompt-optimization.css` / `deckscript.css` / `deck-framework.js` 引用处 → 新值） |

### 1.3 删除后的语义

- 提示词（a / b）里只有“**实际模型**”（由谁生成就由谁写；VCSOP 调用本机文本模型时自动填 API 返回的模型名），不再有“指定模型”。
- 磁盘上的 localStorage `vcsop.deck.modelHint` 不再被读取，无需清理（浏览器里留一条孤立键，无影响）。
- 选型对比能力的变化：以前可以在 c 的附录 D 看“指定 DeepSeek / 实际 Kimi”；删除后只看“实际模型”（`historylog/llm` 与 DeckScript 生成记录里都写“请求模型 → 实际模型”）。若以后需要对比，可在“生成记录”里手工备注，不在本次范围。

## 2. 问题 2（决策 2A）：统一为“场景默认 + 本次覆盖”

### 2.1 现状要点（详见第 1 版，此处保留结论）

- 生成时“页面覆盖 > 场景库”；但受众/目的/必须包含/必须排除选场景后被**预填**成场景值的副本 → 用户分不清“来自场景”与“已改”，清空会回落到场景。
- 同类字段在“场景配置”（直接编辑、空 = 按场景）与“内容策略”（勾选覆盖）两套机制。
- 在②场景库编辑当前场景 → `useScenario()` **静默清空**页面上的本次覆盖；覆盖只在内存，刷新即丢。
- 受众关注点、期望结果、自检清单没有本次覆盖入口；b 文件不记录本次覆盖了哪些字段。

### 2.2 实施

- “场景配置”子页签保留：场景选择（3A 场景包）、源文件列表、运行选项（篇幅、讲稿备注、讲述时长、分段上限、输出格式、JSON 附录、“同时复制到 exports/deckscript/”）。删除受众、目的、必须包含、必须排除四个预填输入框（`#dsAudience/#dsPurpose/#dsMustInclude/#dsMustExclude`）；“加强与补充”`#dsAddendum` 移入覆盖卡片。
- “内容策略”子页签改名“**内容策略（场景默认 + 本次覆盖）**”，**16 张同款覆盖卡片**，三组可折叠：
  - 受众与目的（4）：受众、受众关注点、目的、期望结果。
  - 裁剪策略（6）：主线骨架、焦点议题、压缩为一句、默认忽略、必须保留的信息、加强与补充。
  - 要求与自检（6）：必须包含、必须排除、关键问题、证据偏好、亮点手法、自检清单。
  - 每张卡：标题 + 灰字“场景默认：…”（未选场景时“未选场景”）+ ☐ 覆盖 + 文本框（列表字段每行一项；受众/目的单行）。
- 规则：不勾选 = 用场景值；勾选且留空 = **本次“无”**（服务端 `buildPrompt` 对受众/目的改为“键存在即用，空字符串也算空”；列表字段已满足“键存在即用空数组”）。
- 覆盖记在 `S.policyOv`（结构改为 `{key: {on, value}}` 或保留“存在即覆盖”并允许空字符串）；页面顶部/场景区显示“本次覆盖 N 项：受众、主线骨架…”，可“清除全部覆盖”。
- 切换场景、在②场景库编辑当前场景、点卡片“使用”：有本次覆盖时**提示确认**“将清除/保留 N 项本次覆盖”，由用户选择；场景库编辑当前场景时默认**保留**覆盖（内容不相关的字段才清除）。
- b 头部引用行增加一行“> 本次覆盖：受众、主线骨架（或“无”）”，并在生成记录中保存覆盖摘要（可追溯）。

## 3. 问题 1 + 5（决策 H-B、Q15、Q10 否、Q13、Q14、Q16）：分区存放 + “③ 生成记录”

### 3.1 现状（只读核对）

- b：每次“生成Deck（面向对象内容提示词）”/“保存到工作目录”都直接写进 DeckScript 工作目录（`<数据目录>/vcsop/deckscript/` 默认），同名加 -2；无历史索引。实测工作目录 14 个 b，其中 3 组内容相同，3 个 `…-面向对象-custom-面向对象-custom-…` 嵌套命名（b 被当成下一次的源 a）。
- c：只有点“保存 c.md 到工作目录”才落盘；未保存时只在浏览器与 `historylog/llm/*.md` 的“响应全文”里。
- Prompt 页 a：走 `/api/deckscript/output` kind=a，写进 **DeckScript 工作目录**（与 b 混放）；Prompt 页 HistoryLog **不显示 `historylog/llm/` 子目录**；voice2md 运行报告写在 `historylog/` 根目录 → 会出现在 Prompt HistoryLog 里（跨功能混放）。
- 结论：生成物分散在“工作目录 / historylog 根 / historylog/llm”，没有一处能按类型、场景、模型筛选查看。

### 3.2 新路径划分（按 Q15“路径独立分开”）

```
<数据目录>/vcsop/
  historylog/                          ← Prompt 页产物区（Prompt → HistoryLog 选项卡读取）
    <导图名>-<stamp>-Deck.md/.json     ← Deck 规则栈归档（现状，仍在根目录）
    <名>-<stamp>-Builder.md            ← Prompt 包 Builder-md/json（现状）
    a/<导图名>-全量内容-<stamp>.md     ← 新增：Optimization“导出提示词（a.md）/调用大模型生成 a.md”
    llm/<stamp>-<账户>-<job>.md        ← Prompt 调用记录（kind deck-a）
    trial/<stamp>-<账户>-<job>.md      ← 新增：设置 → 大模型API“测试连接/试调用”记录（不进 HistoryLog）
    voice2md/<stamp>-<批次>.md         ← 新增：voice2md 运行报告（从根目录移入，不进 HistoryLog）
  deckscript/
    scenario-config.json               ← 场景分组/标签（现状）
    scenarios/*.json                   ← 场景库（现状）
    history/                           ← DeckScript 页产物区（DeckScript → “生成记录”选项卡读取）
      runs/<stamp>-<rand>.json         ← 一次“生成 b”的记录（含 c 调用、保存状态）
      b/<stamp>-<rand>/*.md            ← b 提示词文件（part1ofN … / -assemble.md / 单份）
      c/<stamp>-<rand>/*.md            ← c 内容文件（AI 生成；用户点“保存 c.md”时写入）
      llm/<stamp>-<账户>-<job>.md      ← DeckScript 调用 c 的记录（kind deck-c，含“响应全文”）
```

- **DeckScript 工作目录**（设置 → 配置 → 面向对象脚本工作目录，可自定义）只放**源脚本 a**（输入）；b/c 不再写入工作目录 → 不会再被误选为源 a，工作目录树里只剩输入文件。
- 原 Q12 推荐 B（`<工作目录>/out/`）**作废**，改为上面的 C（数据目录 `vcsop/deckscript/history/`）：按 Q15，DeckScript 产物要与 Prompt 产物分开且便于定位；放在工作目录下会继续混在输入树里。
- Prompt 的 a.md 从“DeckScript 工作目录”迁到 `historylog/a/`：Prompt 产物归 Prompt（HistoryLog），Slide 不再从工作目录找 a。
- 1.0 无用户数据：旧文件不迁移、不回填（Q10 否）；开发完成后按你的指令清理测试数据。新代码只写新路径。

### 3.3 写路径改动

| 位置 | 改动 |
|---|---|
| `/api/deckscript/generate`（非 dryRun） | 每次生成创建 `history/b/<runId>/` 写 b 文件（不再 uniquePath 到工作目录）；写 `history/runs/<runId>.json`；`outDir` 返回该 run 文件夹；“同时复制到 exports/deckscript/”保留（副本，默认不勾） |
| `/api/deckscript/output` kind=c | 写 `history/c/<runId>/`（客户端带 runId；无 runId 时新建 `c/<stamp>-<rand>/`）；记录末尾追加“本记录的输出已保存为：`deckscript/history/c/…`” |
| `/api/deckscript/output` kind=a | 改名为“Prompt 产物保存”（可保留路由，kind=a 时写 `historylog/a/`）；引用追加 `historylog/a/…` |
| `voice2md/llm-jobs.js` `_writeRecord` | 记录目录按 kind 决定：`deck-a` → `historylog/llm`；`deck-c` → `deckscript/history/llm`；其它（trial 等）→ `historylog/trial`。控制器注入 `recordDirFor(kind)`；删除“目标模型”行，保留“工具”行 |
| voice2md `_writeReport`（V-2） | 写 `historylog/voice2md/`（不再是根目录） |
| `/api/config/slide-dir` 默认目录 | Slide “输入脚本 c”的“默认（跟随面向对象脚本工作目录）”改为跟随 `<DeckScript 工作目录>/history/c`，Slide 页无需改树逻辑即可选到 c |
| Prompt HistoryLog 列表接口 | `listHistoryFiles` 扩展：根目录 md/json（现有）+ `a/` 子目录 md + `llm/` 子目录 md，返回 `{name, path, type, time}`；排除 `voice2md/`、`trial/`；兼容过滤旧的根目录 `voice2md-report-*.md` |

### 3.4 “③ 生成记录”页签（DeckScript 页第三个页签）

- 位置：`① 面向对象脚本编辑 | ② 面向对象场景库 | ③ 生成记录`（Q11 推荐“生成记录”）。
- 布局同 Prompt → HistoryLog（`prompt-historylog.html/render.js`：筛选栏、左列表、右侧 Markdown 预览 + 目录、分页按可用高度计算）与 voice2md“②转写记录”。
- 左列“视图”：
  - **按生成**（默认）：一行 = 一次 b 生成；列：时间 | 场景 | 源文件（首项 + 共 N） | b 文件（单份 / part 1/2 + 合并） | 本次覆盖数 | c（“未生成 / 已生成未保存 / 已保存 c 文件名”）。新记录 60 秒“新”标记。
  - **按文件**：一行 = 一个文件，带**类型徽标**：“b 提示词”（每个 part、合并指令）、“c 内容（AI 生成）”；列含模型（c：账户 · 请求 → 实际）、字符数、时间。
  - **调用记录**：一行 = 一条 `deckscript/history/llm/*.md`（账户、请求 → 实际模型、状态、时长、字数），右侧预览整份记录。
- 筛选：类型（b 提示词 / c 内容 / 调用记录）、场景、源文件搜索、c 状态（未生成 / 未保存 / 已保存）、时间（全部 / 最近 5 / 1 天 / 1 周）、搜索框（文件名 / 场景 / 源文件 / 模型名）。
- 右侧预览：元信息行（场景、覆盖字段、运行选项、工具版本、sha256 前 8 位）+ 文件页签（part 1..N、合并）+ Markdown 渲染 + 目录（复用 editor.js `renderMarkdown`/目录逻辑）；c 未保存时从 `deckscript/history/llm` 对应记录的“## 响应全文”提取（服务端截取，**不复制文本**）；c 已保存时读文件。
- 操作：复制全文；“作为源 a 再生成”（切①，加入源选择）；“复用本次配置”（回填场景 + 覆盖 + 选项）；c 显示路径 + “打开所在文件夹”（Q19 B：不加“在 Slide 页编译”按钮）；“移到 backups/deckscript/”（Q13：记录 + 其 b/c 文件夹一起移到 `backups/deckscript/history/<stamp>/`，两次确认，**不直接删除**）；“保存 c.md”（c 未保存时）。
- 服务端：`GET /api/deckscript/history?view=&type=&scenario=&q=&cStatus=&range=&page=&limit=`；`GET /api/deckscript/history/run?id=`；`GET /api/deckscript/history/c?id=`（未保存 c 的文本）；`POST /api/deckscript/history/archive`（移到 backups，先备份 runs json）。generate 与 output 内部写/更新 run 记录。

### 3.5 run 记录字段（`history/runs/<runId>.json`）

`id`、`createdAt`、`toolVersion`、`scenario{id,name,file,updatedAt}`、`sources[{dir,rel,name,size,mode}]`、`extras`、`options`、`overrides`（本次生效的覆盖摘要）、`effectiveScenario`（生效后的场景快照，供“复用本次配置”）、`outputs[{name,rel,chars,part,assemble,exportPath,sha256}]`、`c`（调用后追加：`account{id,name}`、`requestedModel`、`actualModel`、`status`、`llmRecords[rel]`、`savedFile` 或 `null`）、`archived`。

### 3.6 Prompt HistoryLog 扩展

- 列表新增类型：Deck 归档（md/json）、Builder（md）、**全量内容脚本 a**（`a/`）、**调用记录**（`llm/`）。
- 筛选栏新增“类型”与“来源”（Builder / Prompt 包 / Deck 规则栈 / 生成 a / 调用记录），与现有“文件名 / 节点标题 / 最近 5 / 1 天 / 1 周”并存。
- 预览：a 与现有 md 一样渲染；调用记录渲染为 Markdown（“请求摘要 / 响应全文”）。
- 写路径：Prompt 页 a 导出/保存 → `historylog/a/`；Prompt 调用记录 → `historylog/llm/`。DeckScript 的 b/c 与 deck-c 调用记录**不会出现在 HistoryLog**。

### 3.7 Q16 不加前缀的理由

按 Q15 分区后，来源已经由**目录**决定：`historylog/`（Prompt）与 `deckscript/history/`（DeckScript），每个功能只读自己的目录。文件内已有“任务：llm-xxxx（deck-a / deck-c / trial）”标记；文件名时间戳在最前，加前缀不影响排序；加前缀只会让旧记录格式不一致、解析逻辑多一条分支。结论：不加前缀，靠目录 + 记录内 kind 区分。

## 4. 问题 3（决策 3A）：“场景包”式选择

### 4.1 交互（替换 `#dsScenarioSelect`，位于“场景配置”子页签顶部）

- 筛选栏：分组（全部 / 常用 / `scenario-config.json` 的分组“讲座与教学 / 汇报与沟通 / 学术研究与实证” / 未分组）、标签、搜索（名称 / ID / 标签 / 描述 / 受众 / 目的，与②库一致）、显示已停用、“匹配 N / M”。
- 场景列表（约 6 行高，可滚动，单选圆点）：名称 + 分组 + 标签 + “主线 N · 关键问题 N · 篇幅 X”；悬停 350 ms Toast 显示“描述 + 受众 + 目的”；常用置顶；首行或“移出”= 自定义（不套用场景）。
- “当前场景”区：名称 + 来源徽标 + 只读摘要（描述、受众与关注、目的与期望、主线、焦点 / 压缩、忽略 / 保留、篇幅 · 备注）+ “编辑场景”（跳②并打开编辑弹窗）+ “在库中查看” + **“本次覆盖 N 项：…（清除全部覆盖）”**（与 2A 联动）。
- 原“场景库”按钮保留；信息栏“场景：”统计不变；②卡片“使用”仍切①并选中。

### 4.2 联动 2A

切换/移出场景、在②编辑当前场景时的覆盖确认提示（见 2.2）；场景列表行显示覆盖数（如“覆盖 2”）。

## 5. 开发顺序（按新决策重排）

| 批次 | 内容 | 关键文件 | 验收 |
|---|---|---|---|
| **第 11 批：配置区（已完成 2026-12-28，见第 7 节）** | 4C 删除“目标模型”（含附录 D / 生成信息 / 记录行 / Slide 显示 / 测试）+ 2A 统一覆盖（16 张卡片、留空=无、覆盖确认、b 头部覆盖行）+ 3A 场景包 | deckscript.html、editor.js、state.js、deckscript.css、prompt-optimization.html、deckOutput.js、deck-framework.js、js/deckscript-generate.js、server.js、llm-jobs.js、slide-c.js、slide config.js、测试 | 全量测试、四项构建、CDP（14797 + tmp 伪数据 + mock） |
| **第 12 批：分区 + 生成记录** | 3.2/3.3 路径划分（b/c→`deckscript/history/`，a→`historylog/a/`，调用记录按 kind 分目录，voice2md 报告→`historylog/voice2md/`，Slide 默认目录跟随 `history/c`）+ run 记录 + “③ 生成记录”（按生成 / 按文件 / 调用记录三视图、筛选、预览、复用、移到 backups） | server.js、voice2md/index.js、llm-jobs.js、deckscript.html、新 `src/pages/deckscript/history.js`、deckscript.css、slide-dir 配置、测试 | 同上；CDP 生成 b → 记录出现 → 调 mock 生成 c → 保存 → 按文件/调用记录视图、筛选、复用、移到 backups（备份存在） |
| **第 13 批：Prompt HistoryLog + Slide 适配** | HistoryLog 纳入 `a/`、`llm/`（类型 / 来源筛选）；Slide 页选 c（默认目录）、来源模型显示（无“指定”）；生成记录“在 Slide 页编译”；清理旧的测试数据（按你的指令执行） | prompt-historylog.html、src/pages/prompt-historylog/*、server.js listHistoryFiles、slide config.js、slidePanel.js、测试 | 同上；CDP：Prompt 导出 a → HistoryLog 出现（类型 a）；试调用 → 不出现在 HistoryLog；DeckScript c → 只在生成记录 |

顺序理由：11 批改的是同一块配置区（场景 + 内容策略 + 模型），一次改完；12 批是数据落点重构，必须先于“生成记录”与 HistoryLog 扩展；13 批依赖 12 批的新路径。第 12、13 批等用户指示后再开始。

## 6. 仍待你确认的小问题

- **Q18（已决策：是）**：Slide “输入脚本 c”默认目录：改为跟随 `<DeckScript 工作目录>/history/c`。
- **Q19（已决策：B 不做）**：不加“在 Slide 页编译”按钮；生成记录显示 c 路径 + “打开文件夹”。
- **Q20（决策：保留，默认不勾）**：“同时复制到 exports/deckscript/”选项：保留（默认不勾，推荐）/ 删除。
- **Q21（已决策：A 删除）**：删除 `src/core/modelHint.js`。
- **Q22**：开发完成后的测试数据清理：由你确认后，我再把 `vcsop/deckscript/`（14 个 b 等）、`vcsop/historylog/`（Builder/Deck 归档、llm、voice2md-report）、`vcsop/exports/` 下的旧测试数据列出清单，确认后移到 `backups/` 或删除（推荐移到 backups）。

## 7. 实施记录（第 11 批：4C + 2A + 3A，2026-12-28 00:18–00:40）

用户原话：“Q19选B，Q21选A。请更新方案文档并开始实施第11批。” 范围只含第 1（4C）、2（2A）、4（3A）节；第 3 节（路径分区 + “③ 生成记录”）与第 13 批未动。

### 7.1 4C 删除“目标模型”（Q21 A）

- 删除 `src/core/modelHint.js`，并去掉全部 `modelHint` 引用：`prompt-optimization.html`（`#deckModelHint / #deckModelHintCustom`）、`deckOutput.js`、`src/core/llmRun.js`（runStages 不再带 modelHint）、`deckscript/editor.js`（`buildRequest` 不再传 modelHint）、`hosts/server.js`（/api/deckscript/generate 透传）、`voice2md/index.js`、`voice2md/llm-jobs.js`（LLM 记录不再写“- 目标模型：…”行）、`src/pages/main/settings.js`（说明文字）。
- `js/deck-framework.js`（Prompt 页 Deck 全量提示词）与 `js/deckscript-generate.js` 的附录 D 草案删除“指定模型”行；上游改为引用 a 末尾附录 D 的“实际模型 / 生成日期”。
- Slide：`src/pages/slide/state.js` `genLabel` 在没有实际模型时显示“旧记录‘指定模型’”，`genTip` 注明“旧版提示词残留”；`config.js` 副行同步。
- CSS：删除 `.ds-model-custom`、`.opt-model-hint`。
- 语义：b 只用场景 + 本次覆盖组装（不调用模型）；c 用预览区的“文本模型”调用；实际模型由 API 返回值 / 附录 D 追溯。

### 7.2 2A 16 项统一覆盖（Q2 是、Q3 留空 = 本次“无”、Q4 切换/编辑提示）

- `state.js`：`OV_LABELS`、`POLICY_GROUPS`（aud 受众与目的 4 项 / trim 裁剪策略 6 项 / req 要求与自检 6 项）、`POLICY_FIELDS`、`POLICY_TEXT_KEYS`、`scenarioDefault`；`S.policyOv = {key: string}`（键存在即覆盖，空字符串 = 本次“无”）、`S.policyCollapsed`。
- `deckscript.html`：删除旧的 5 个预填输入框（受众/目的/必须包含/必须排除/补充说明）；子页签改名为“内容策略（场景默认 + 本次覆盖）”。
- `editor.js`：每项一张卡（勾“覆盖”才可编辑；上方灰字“场景默认：…”）；组头可折叠（icon-template-expand-up/down）；勾选时组头“覆盖 N”就地更新（`updateGroupBadge`，CDP 发现后修）；切换场景且有覆盖 → `window.confirm('切换为「…」将清除本次 N 项内容覆盖（…）。\n继续切换？（取消 = 保持当前场景与覆盖）')`，取消则回退单选；摘要行“本次覆盖 N 项：…”+“清除全部覆盖”；`useScenario(id, {keepOv})`；`clearOverrides()` 同时刷新选择列表（CDP 发现后修）。
- `buildRequest`：单行项传字符串，列表项传每行一项数组（必须包含 / 排除不再按逗号拆）；覆盖键存在才发送（空数组也发送 = 本次无）。
- `library.js`：编辑 / 重置当前场景 → `keepCurrentOverrides(sc, quiet)` 保留覆盖；提示合并为“已保存场景：…；本次 N 项覆盖已保留（未覆盖的项按新默认）”（CDP 发现提示被覆盖后修）。`index.js` reloadDir 同样保留。
- 服务端 `js/deckscript-generate.js`：导出 `POLICY_KEYS / OV_LABELS`；`hasOv(k)` 键存在即用；16 项统一；b 头部 `> 本次覆盖：A、B、C`（无覆盖 = “无（全部用场景默认）”）；合并指令加同一行；返回值 `overrides: ovKeys`（不再返回 modelHint）。
- 状态栏：“学术讲座（覆盖 3）”，悬停说明覆盖项。

### 7.3 3A 场景包选择（仿 Prompt 包）

- `#dsScenarioPicker`：分组 / 标签 / 搜索 / 常用 / 已停用筛选 + `#dsSpCount` + 单选列表 `#dsSpList`（首行“自定义（不套用场景）”，常用置顶，行显示分组、标签、主线/关键问题数、篇幅；当前行“覆盖 N”）；悬停 350 ms → Toast（5200 ms，多行摘要 292 字）。
- 当前场景摘要 `#dsScenarioDetail`：名称 / 来源 / id / 分组·篇幅·备注 / 覆盖摘要 / “清除全部覆盖” / “编辑场景”（dispatch `ds:edit-scenario` → library.js 打开编辑弹窗）。
- `deckscript.css`：`.ds-sp-*`、`.ds-pg-*` 样式；`#toastMsg{white-space:pre-line;max-width:min(720px,90vw);text-align:left}`（`.toast-msg` 默认 nowrap，多行 Toast 会变成超长一行被裁切——CDP 发现后修）；`deckscript.css ?v=2026122804`、`prompt-optimization.css ?v=2026122802`。

### 7.4 验证

- 全量测试 **397/397**（新增 `test/deckscript-config.test.js` 7 项：4C 无 modelHint、buildRequest 组装、切换确认 / 保留覆盖、服务端 16 项覆盖与“本次覆盖”行、场景包 HTML / 前端装配、?v=）；`deck-framework / deckscript / m3-source / deck-llm / deckscript-layout / p13` 断言同步。
- 构建：build（dist/index.html 540851 B）、build:vscode（VSIX 1.0.34，396 文件）、build:obsidian（394 文件）、check:package-assets（224）均 0。
- CDP `tmp/d11-cdp.js`（14797 --skip-build + tmp/d9-work 伪数据 + mock 14790，不调用大模型）：0 JS 异常；场景包筛选（3/9、1/9、3/9、空态、常用 0/9）；悬停 Toast；16 卡 3 组折叠；3 项覆盖 → 状态栏 / 摘要 / 列表徽标；切换确认取消保持、确认清除；编辑场景覆盖保留；生成 b 请求无 modelHint，b 头部“本次覆盖：受众、默认忽略、必须包含”，受众 = 覆盖值，默认忽略 = 2 行，“必须包含：无”；Prompt 页无“目标模型”。截图 tmp/d11-*.png，笔记 tmp/d11-notes.md。
- 未提交、未发布；14729 未动。
