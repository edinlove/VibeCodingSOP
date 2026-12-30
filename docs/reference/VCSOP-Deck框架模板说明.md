# VCSOP Deck 框架模板说明（思维导图体系模板）

> **2026-12-24 过时提示**：本文为 2026-12-18/19 历史记录。文中 `templates/frameworks/`、根目录 `prompt/`、`todo/`、`frameworks/index.json` 作索引、“B1 读取 index.json，不扫目录”等路径与索引说明均已过时。现行位置为内置种子 `seeds/frameworks/`（只读）与用户数据 `vcsop/frameworks/`，目录扫描由 `buildFrameworkCatalog()` 完成，`/api/frameworks/index.json` 运行时生成不落盘；以 [框架与模板配置来源维护说明](../VCSOP-框架与模板配置来源维护说明.md) 和 README「文件系统与系统服务分离」为准。框架内容资产（outline.md 语义、变体、hint/example 规则）部分仍有效。

日期：2026-12-18 17:45；2026-12-19 更新。状态：**框架模板内容资产已生成并校验通过（Windows 静态校验，未在 Mac 运行）**。**A1 已确认：框架改为思维导图画布入口，B1 实现“从框架新建导图”，不再作为 Deck 规则**；B1 为用户已确认的 Deck 功能开发，实例化后经 Mac 验证，再进入 D4/D5。新建界面已确认：文件面板“从框架新建”、根 R/其余继承、hint/example+根质量检查、文件名可编辑且不覆盖/不自动加序号；集中管理已确认 M2 只读（列表/骨架/变体/质量检查/打开源文件/刷新），不提供应用内编辑/导入。VS Code 与 Obsidian 包都必须自带 Library 配置/库/模板和 frameworks 全部资产。三阶段计划见 [VCSOP-Deck三阶段内容框架开发计划](../plans/deferred/VCSOP-Deck三阶段内容框架开发计划.md)：阶段 A 只生成中性内容框架，阶段 B 才选择受众/意图/叙事/阅读密度/页数，阶段 C 才选择视觉与渲染；本文件旧 P0 时序和 `vcsop-deck` 节点注解提案以该计划为准。

## 1. 你的决定与本轮交付

| 项 | 决定 |
|---|---|
| 6A | 首批框架模板由我提供；你目前没有现成框架文档 |
| 7A | 外部框架文档导入：Markdown 标题层级 + 缩进/编号列表（纯 JS，零依赖） |
| 8A | 框架模板落地形式：实例化为**新的 todo 思维导图文件**，你在画布上补充后再映射为 Deck |
| 9A | 原计划的生成前一页式确认；**已迁移到三阶段流程的阶段 B（汇报中间脚本）**，不属于阶段 A 的 Deck 内容框架输出 |

**交付内容**：`templates/frameworks/` 下 4 套框架，节点带**填写提示**，比空白骨架更"有引导"，但都不是内容——提示只是提示，你按需替换或删除。

## 2. 4 套框架一览

| id | 名称 | 节点数 | 章数 | 适用 | 变体 |
|---|---|---|---|---|---|
| `generic` | 通用演示骨架（项目/方案汇报） | 46 | 9 | 项目进展、方案评审、产品发布、总结 | 项目进展汇报、方案评审、简报 |
| `academic-research` | 学术研究框架（选题→设计→执行→成果） | 75 | 9 | 开题、中期、答辩、期刊论文、科研申报 | 开题报告、中期检查、学位论文/答辩、期刊论文、会议报告、论文写作大纲 |
| `paper-reading` | 文献阅读拆解框架（单篇论文） | 60 | 8 | 精读/快速读、组会汇报、综述素材、方法复现 | 快速阅读、深度拆解、文献汇报、综述写作素材、方法复现准备 |
| `book-reading` | 论著阅读拆解框架（专著/教材/学术著作） | 53 | 8 | 精读一本、读书报告、课程教学、理论框架提炼 | 精读、快速拆解、读书报告、教学使用、理论提炼 |

全部节点：**最大层级 3（根=0，共 4 级标题）**，远低于 vcsop 的 6 级上限；校验脚本 0 错误。

### 2.1 通用演示骨架（generic）

叙事 pyramid（结论先行）。章：背景与问题 → 目标与范围 → 现状分析 → 解决方案 → 关键数据与证据 → 实施计划 → 风险与应对 → 预期收益 → 结论与下一步（+ 结束页）。适合"项目/方案汇报"的通用起点；"关键数据、风险、收益"章标记为可选，没有内容直接删，不硬凑。

### 2.2 学术研究框架（academic-research）

叙事 pyramid，阅读模式 `text`（偏文字阅读）。章：研究选题（题目/RQ/目标/假设）→ 文献综述（检索/概念/理论/现状/Gap/定位）→ 研究设计（范式/类型/样本/抽样/数据来源/伦理）→ 研究方法（定量/定性/混合/操作化/信效度/收集程序）→ 数据分析（清洗/方法/工具/稳健性/呈现）→ 研究计划（时间表/任务/预算/风险/分工）→ 预期成果（论文/贡献/局限/后续）→ 参考文献与附录 → **论文写作结构（可选）**。

"研究问题 → 目标 → 方法 → 分析 → 贡献"是全书主线，每个节点都有提示，用来强迫你想清楚"凭什么这么设计"。开题/中期/答辩等变体只保留相关章。

### 2.3 文献阅读拆解框架（paper-reading）

叙事 instructional（概念分解/逐步讲解），阅读模式 `text`。章：文献信息（作者/期刊/DOI/阅读目的/状态）→ 研究定位（RQ/动机/Gap/理论/假设）→ 研究方法（设计/样本/变量/分析/可复现）→ 主要结果（发现/图表/效应量/假设检验/对照）→ 讨论与结论（结论/贡献/局限/未来方向/适用边界）→ 批判性评价（优点/不足/效度威胁/可迁移性/证据强度评级）→ 对我的启发（方法/数据/量表/可引论点/待验证推论）→ 延伸与笔记（原文引用/术语/相关文献/评分）。

设计上刻意分开"作者说了什么"（c1–c5）、"我怎么评价"（c6）、"我能用在哪"（c7），避免读书笔记混成流水账。快速阅读变体只保留信息/定位/结果/讨论/评分。

### 2.4 论著阅读拆解框架（book-reading）

叙事 instructional，阅读模式 `text`。章：书籍信息（版本/出版/阅读范围/目的）→ 作者与背景 → 全书结构（目录脉络/核心论点/论证路径）→ 核心概念与理论（概念/框架/命题/与前人对话）→ 分章拆解（每章论点/论据类型/证据强度/章节关系/批注）→ 论证评价（优点/局限/内在一致性/可检验性/后续影响）→ 摘录与术语（段落/术语/概念图谱/疑难）→ 应用与延伸（可借鉴/对我的意义/延伸阅读/书评/分享要点）。

与论文框架的区别：书籍是长论证，所以多"全书结构 + 分章拆解 + 概念图谱"；论文是单次论证，所以多"研究设计 + 可复现性"。

## 3. 数据模型（`vcsop-framework/1`）

```text
templates/frameworks/
├── index.json                 # 索引（id/名称/叙事/阅读模式/节点数/层级/页数预算/路径）
├── framework.schema.json      # JSON Schema（P0 的 JS 校验器参照它实现）
├── generic/                   # framework.json + outline.md（渲染预览）+ README.md
├── academic-research/
├── paper-reading/
└── book-reading/
```

**节点字段**

| 字段 | 必填 | 说明 |
|---|---|---|
| `title` | 是 | ≤30 字；根节点可用 `{{题目}}` 占位 |
| `hint` | 是 | ≤220 字；填写提示（不是内容） |
| `type` | 是 | `R` 需求 / `F` 功能 / `P` 提示（与 vcsop 一致；`P` 用于"提醒/笔记"节点） |
| `slideRole` | 是 | `cover` / `contents` / `section` / `content` / `closing`（映射到演示页角色） |
| `layout` | 否 | 版式建议：cover/contents/section/bullets/cards/kpi-grid/timeline/process-steps/comparison/matrix/tree/cycle/flow/funnel/quote/stat/image/chart/table/closing/prose/org/venn |
| `rel` | 否 | 关系原子：order/link/parent/membership/contrast/overlap/none（L2 选布局用） |
| `required` | 否 | 默认 true；false 表示可选，可删除 |
| `example` | 否 | ≤140 字；示例值，引导写法 |
| `key` | 否 | 仅章节点：`c1`、`c2`…（变体引用） |
| `children` | 否 | 子节点数组 |

**框架级字段**：`schema`、`id`、`name`、`description`、`tags`、`useCases`、`narrative`（pyramid/narrative/instructional/showcase/briefing/custom）、`readingMode`（text/balanced/presentation）、`defaultTemplate`、`slideBudget`、`briefHints`（沟通契约提示）、`skeleton`、`variants`（include 章 key + slideBudget）、`qualityChecks`。

**硬约束（脚本与 P0 校验器都会检查）**：不得出现 `uuid/status/id/mainline/priority/module`（实例化时生成）；根深度 0，最深 5；标题/提示不得为空；类型/角色/版式/关系原子必须在枚举内。

## 4. 怎么用

**现在（无需代码）**：直接阅读每个目录下的 `outline.md`（由 `framework.json` 渲染的骨架预览），挑选你要的章和提示。

**B1 起开发（用户确认 A1；先经 Mac 验证，再做 D4/D5）**：

1. B1：主页面「打开」文件面板 → 「从框架新建」→ 选择框架与变体 → 预览骨架 → **实例化为新的 todo 文件**。默认文件名为“框架名-变体名.md”，可编辑；重名提示改名，不覆盖、不自动加序号/时间戳。这是阶段 A 之前的创作入口，不等同于 Optimization 的 Deck 输出。
2. 实例化规则（已确认类型C/正文A）：**根节点 `type=R`，其余继承模板 R/F/P**；`status=N`（新），`mainline=🟢`（v2 主线标记），`priority` 默认，深度≤6；`hint`/`example` 写为正文引用块，根节点附质量检查；`{{...}}` 保留为占位，用户可删除任务说明；不生成假内容，不写 slideRole/layout/rel 等框架字段。
3. **已废止**：不向节点 body 写 `vcsop-deck` 围栏块。框架的填写提示只写进新建 todo 的节点正文作为任务说明，完成时可删；**框架不进入 Deck 规则，也不作为规则快照输出**。
4. 在画布上补充、删改、调结构；Optimization 的 Deck 按钮先生成中性内容框架并由 LLM 生成完整底稿。以后在 Deck Studio 阶段 B 才选择汇报场景配置，阶段 C 再预览/编译页面。
5. 外部框架文档导入（Markdown）走同一套 outline v1，可与框架模板混用（先导入、再套用某框架的结构整理）。

**修改与扩展**：

1. 复制 `templates/frameworks/<id>/` 为新目录，改 `id`、`name`、`skeleton`、`variants`。
2. 校验：Windows `python -X utf8 tmp/build_frameworks.py`；Mac `python3 -X utf8 tmp/build_frameworks.py`。脚本会重新生成 outline.md、README.md、index.json，并检查上述约束。
3. 新增框架后，把 `index.json` 纳入“从框架新建导图”的选择列表（B1 读取它，不扫目录）。
4. 你的框架文档到位后（Q6A 的"你提供 1 份"），把它放到项目根目录或 `tmp/` 并告诉我文件名，我会用同一格式提取为框架模板（P5 的提取器也会做这件事）。

## 5. 与现有格式、打包、迁移的关系

- **不改 vcsop v2**：框架模板只是数据资产；实例化生成**新** todo 文件，走现有 parser/校验（vcsop schema 2），不修改任何既有文件。
- **打包（B1 必须验收）**：`templates/frameworks/` 加入 Obsidian `build-obsidian.js` 的复制列表；VS Code 默认包含（`.vscodeignore` 不排除 `templates/`，B1 验证包内存在）。Library 的 `prompt/promptTemplateConfig.json`、`prompt/promptTemplateLibrary.json`、全部引用模板也必须进入两个宿主包；新增资产检查脚本扫描 Obsidian 产物与 VS Code `vsce ls` 清单，不复制用户数据/备份/日志。Vite 的 `templates/` 静态复制留到 D4。
- **迁移**：`templates/` 是项目自带资产，不进 `deck/` 用户数据；用户复制出的自定义框架在 `templates/frameworks/local/` 或用户目录（P0 再定），迁移工具 export 的 `data/**` 规则届时同步（见方案第 4 节）。
- **备份**：框架模板是源文件，用户修改即改；建议先复制再改，避免覆盖内置。

## 6. 验证结果（Windows 静态）

| 检查 | 结果 |
|---|---|
| JSON 可解析、字段必填、枚举 | 4 套全部通过 |
| 节点数 / 最大层级（根=0） | generic 46/3；academic 75/3；paper 60/3；book 53/3 |
| 变体引用的章 key 存在 | 通过（19 个变体） |
| 禁止字段（uuid/status 等） | 无 |
| 标题/提示长度上限 | 无超限 |
| 未在 Mac 运行 `npm test`/浏览器/`node --check` | **未运行**；这些是纯数据文件，不影响现有测试 |

脚本：`tmp/build_frameworks.py`（生成 + 校验）；摘要：`tmp/framework-build-summary.json`。

## 7. 已知限制与后续

1. `hint/example` 是我按常见学术/研究实践编写的**提示与示例**，不是事实；引用、数字、结论必须由你按原文/数据填写。
2. "论文写作结构"章是写作大纲参考，不参与演示页映射（slideRole=content），可按需删除。
3. 框架模板的选择与实例化 UI 已纳入 B1（A1），但当前尚未实现；框架文档导入与你的框架文档提取仍属于后续 P0/P5，不在 B1。
4. 对外分发前请检查提示/示例中引用的概念与来源，避免使用未授权的第三方内容（目前无引用外部受版权保护的文本）。
