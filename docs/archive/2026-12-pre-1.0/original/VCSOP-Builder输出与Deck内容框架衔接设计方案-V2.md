# VCSOP Builder 输出与 Deck 内容框架衔接设计方案（V2 修订）

日期：2026-12-18 23:55。状态：**已被 V3 取代**（V3 见 [VCSOP-Builder输出与Deck内容框架衔接设计方案-V3](../../../../VCSOP-Builder输出与Deck内容框架衔接设计方案-V3.md)）。V1 见 [VCSOP-Builder输出与Deck内容框架衔接设计方案](./VCSOP-Builder输出与Deck内容框架衔接设计方案.md)（其 Q1～Q9 已被本文修订，1B 已确定；其余问题重新解释）。

## 0. 你这次回复的整理与我先核实的三个事实

| 项 | 你的回复 | 本文的处理 |
|---|---|---|
| Q1 | **1B**：保留原 Builder-md/json（Prompt 包），新增 Deck 按钮 | 旧 Builder 行为完全不动；新功能是独立的“Deck”输出 |
| Q2 | **2D**：层级 A + Module 合并章；但 Module 怎么用没想好 | 2D 作为待选；本文提出 Module 的 3 种具体用法，你再选 |
| Q3～Q7 | 暂时不选，需要解释 | 本文用第 1 节逐项解释，再给新选项（第 6 节） |
| Q8 | 命名改为 `-Deck.md`、`-MultiDeck.md`；md 是否够、要不要 json、按钮数量待定 | 命名按你选的；按钮/文件形态见 5.7 与 Q8 |
| Q9 | **先完成本功能，再做 D 阶段剩余工作** | 调整排期：Deck 输出先做，Mac 验证后再进 D4/D5（5.9） |

**核实事实（代码为准）**：

1. **vcsop v2 节点没有 `Level`、`LevelOrder` 这两个 meta 字段。** `js/parser.js` 的 `META_KEYS` 只有 `type, priority, status, module, estDays, mainline, created`。`Level`（深度）由 `getLevel()` 从树计算（根=0）；`LevelOrder`（同级序号）由 `getLevelOrder()` 从父节点的 `children` 数组顺序计算（0 基，信息栏显示 +1）。**层级与同级顺序都是“结构”本身，不是可编辑字段**；Builder 会原样保留，绝不按 Priority/Status 重新排序（除非你显式开启排序选项）。
2. **Prompt 模板库 ≠ Deck 模板**：`prompt/promptTemplateConfig.json` 的类型（需求分析、功能设计、架构设计、开发实施、缺陷修复、系统重构、代码评审、测试验证、安全加固、DevOps、文档编写、PromptStudio、格式化输出…）是 **AI 编码提示词模板的分组**，每个模板有 MD 内容（提示词规范）。它们**不是** PPT 的视觉模板。
3. **工作区 ≠ 内容**：Optimization 页面左下“工作目录”勾选文件/文件夹后，生成 `# 工作目录文件清单`（`workspaceIntegration` 文本框），旧 Builder 把它写进输出，目的是告诉 AI “可以访问哪些文件”；它对“生成 PPT 内容”没有直接帮助。

## 1. 概念对齐（先把词说清楚，再做选择）

### 1.1 层级（Level）与同级顺序（LevelOrder）

```
根节点（深度 0）                    ← 演示题目 / 封面
├─ 章 A（深度 1，同级序号 1）       ← 第一章
│  ├─ 页 A1（深度 2，同级序号 1）    ← 第 1 页
│  │  ├─ 要点 A1-1（深度 3）        ← 页上的第 1 条要点
│  │  └─ 要点 A1-2（深度 3）
│  └─ 页 A2（深度 2，同级序号 2）
└─ 章 B（深度 1，同级序号 2）
```

- **层级 = 父节点 → 子节点**：决定章、页、要点的层级。
- **同级顺序 = 同一父节点下 `children` 数组的顺序**：决定“第几章、第几页、第几条要点”；和画布上从上到下的排列、TodoList 顺序一致。
- **Builder 输出**会显式写 `depth`、`order`（同级第几个，1 基）、`path`（标题路径），并在 `sourcePack` 保留 `parentId`，这样 LLM/Deck 不会打乱。
- **是否按 Priority 排序**：默认 **否**（树顺序就是内容顺序）；只有你打开“按优先级排序”才按 Priority 排，且同优先级按原顺序；`Mainline` 不参与排序（只是标签）。

### 1.2 工作流元数据（type / mainline / priority / status / estDays / module）

你说的很对，这些是“项目管理”的字段，**不是内容字段**。逐项解释：

| 字段 | 语义（你的说明） | 对 Deck 可能的帮助 | 风险 |
|---|---|---|---|
| `type` R/F/P | R=Requirement（需求/目标/任务/工作）；F=Feature（功能拆解）；P=Prompt（给 AI 的提示词） | R→章（目标）、F→页（功能）、P→要点/备注/附录；**可以表达“目标→功能→提示词”的分解链** | 树深度和 R/F/P 未必一致（例如 P 直接挂在 R 下），需要兜底规则 |
| `mainline` 🟢/🔴 | 是否主线；主线优先 | 主线=核心页；🔴=附录/可选/风险 | 不能自动重排 |
| `priority` 1️⃣–5️⃣ | 优先级 | 可作“同级排序”或标签 | 同优先级怎么排？默认原顺序 |
| `status` N/O/D/U/C | 新建/进行中/完成/更新/取消 | 进度报告：D=已做、O=进行中、N=计划、U=变更；C=排除 | 不能假设 Deck 一定是“报告”，可能只是内容展示 |
| `estDays` | 预计完成天数；超期关注 | 风险页/备注：预计 X 天、超期 Y 天 | 可能涉及日期，不适合所有主题 |
| `module` | 你的设计：**跨层级建立联系**（同 Module 的节点画连线/框选） | 主题/泳道标签；可把同 Module 跨层节点归为一组/附录页 | 跨层归组会打乱树顺序，需谨慎 |

**我的建议**：把工作流元数据当作 **“可选标签层”**，而不是主结构。**主结构仍是 Level/LevelOrder**（你说得对，乱了就全乱）；R/F/P/Mainline/Status/Priority/EstDays/Module 只做 **标签、补充页、备注、诊断**，是否参与排序/归组由你决定。这样 Deck 输出既保持逻辑顺序，又能表达项目状态。

### 1.3 Prompt 模板库、工作区、视觉模板：三者不是一回事

| 名词 | 它是什么（代码事实） | 对 Deck 有没有用 |
|---|---|---|
| **Prompt 模板库**（Library 选项卡） | 14 个“提示词模板”，类型=需求分析/功能设计/架构设计/开发实施/…；每个有 MD 内容；旧 Builder 会把选中模板的全文放进输出，供 AI 生成编码提示词 | **默认无用**（它们是“怎么让 AI 写代码”，不是“PPT 内容”）；**可选**作为“参考规范/附件”（例如“需求分析模板”指导怎么写需求章），需你决定是否带 |
| **工作区**（Optimization 左下） | 文件/文件夹勾选清单 + “Workspace & File Access Rules”文本；旧 Builder 用来告诉 AI 可以读写哪些文件 | **默认无用**（PPT 内容不依赖文件访问规则）；只有你让 AI 读源文件时才需要 |
| **视觉模板**（vcsop-dark、pku-red…） | Deck 页面的外观（黑底/白底/配色/字体/版式）；**不是 Library 模板** | 决定页面“长什么样”；Deck 编译时用 |
| **框架模板**（generic/academic-research…） | 内容骨架（章/页/提示），不是视觉 | 可作为“结构预设”，但不强制绑定 |

> 所以 **Q7 的“Prompt 模板库/工作区”**，问的是：**新的 Deck 脚本里要不要带它们**。我建议 **默认不带**，只留可选的“参考附件”。

### 1.4 brief、narrative、readingMode、slideBudget、vcsop-dark 是什么

| 名词 | 通俗解释 | 举例 |
|---|---|---|
| **brief（沟通简报）** | 写稿前先定“对谁、要什么、希望对方做什么”的一页纸；大模型据此决定语气、详略、页数 | 受众=答辩评委；意图=说明研究价值；结果=评委认可；核心结论=“方法 A 可行”；交付=15 分钟现场讲解 + 会后阅读；后续用途=论文/评审材料 |
| **narrative（叙事骨架）** | 讲故事的顺序 | `pyramid` 结论先行（先给答案再给理由）；`narrative` 情境→冲突→解决；`instructional` 概念/步骤讲解；`showcase` 展示；`briefing` 中性完整；`custom` 自定义 |
| **readingMode（阅读模式）** | 页面文字密度 | `text` 文字阅读版（字多、页少）；`balanced` 均衡；`presentation` 讲稿版（字少、讲者备注多） |
| **slideBudget（页数范围）** | 最少/最多页 | 10–20 页；LLM 超页数要提示 |
| **vcsop-dark** | Deck 的**视觉模板名**（本项目黑底高对比风格） | 以后可换 `pku-red` 等；与 Library 无关 |
| **vcsop-deck 块** | 节点 body 顶部的一段 JSON 注释块（不是 v2 meta），携带“这个节点在 Deck 里是什么角色、用什么布局、有什么提示”等信息 | `{"role":"section","layout":"bullets","rel":"order","required":true,"hint":"写现状，用事实"}`；parser 不改；Builder/Deck 读取后剥离；LLM 可读 |

### 1.5 旧 Builder 与新的 Deck 输出

| | 旧 Builder（保留，1B） | 新的 Deck 输出 |
|---|---|---|
| 按钮 | Builder-md / Builder-json（不变） | **Deck（新按钮）** |
| 产物 | `-Builder.md/.json`：Prompt 包（模板库/工作区/节点） | `-Deck.md` / `-Deck.json`（是否同时生成 json，见 Q8）：**内容脚本包** |
| 用途 | 让 AI 写代码/提示词 | 让 AI **生成完整的 PPT 内容脚本**，再交给 Deck Studio 编译为页面 |
| 模板库/工作区 | 有 | **默认没有**（可选附件，Q7） |
| 数据来源 | 扁平节点列表 | 保留层级/顺序的树 + 框架 + 来源包 |

## 2. 核心目标：Deck 输出 = “给 AI 的完整内容脚本 + 机器可读的框架包”

你说得很关键：“**把节点注解块的信息，作为给大模型的提示词，帮助生成完整、完善的 PPT 内容前的完整脚本**”。这正是新的 Deck 输出的定位。

### 2.1 两阶段（不要混为一谈）

```
阶段 1：Builder（确定性，不用 LLM）
  导图节点（树 + 元数据 + body）
        │  结构映射 / 提示 / 来源 / 约束
        ▼
  Deck 脚本包（-Deck.md + -Deck.json）
        │  md = 给 LLM/人读的“内容脚本 + 生成指令”；json = 机器包（outline + sourcePack）
        ▼
阶段 2：LLM 填内容（你复制 md 给任意大模型，或 Deck Studio P2 的“只扩写选中章节”）
        │  返回 outline v1 JSON（或 md 约定格式）
        ▼
  内容框架（outline） → 校验（L2）→ 页面（L3/L4）
```

**Builder 不生成内容、不杜撰**；它生成的是 **“写内容所需的全部上下文 + 严格输出格式 + 质量约束”**。LLM 填的是 **points/notes/data**（每页的标题、要点、讲稿、数据），不是改变章节结构。

### 2.2 Deck 脚本包（md）包含什么（I～VIII）

| 节 | 内容 | 作用（对 LLM） |
|---|---|---|
| 0 | 任务说明、角色、输出格式契约（只输出 JSON、字段枚举、不新增页、不删页） | 让 LLM 明确“填内容”而非“重写方案” |
| I | 演示题目/副标题/核心结论 | 统一主题 |
| II | brief（受众/意图/结果/核心信息/交付/后续用途）；narrative/readingMode/slideBudget/视觉模板/结构预设 | 语气、密度、页数、风格 |
| III | **章节/页/要点清单**：每页 `role/layout/rel/required/hint/example/key` + **来源原文**（body） + 节点 id/depth/order/path | LLM 知道“每页讲什么、格式是什么、证据在哪” |
| IV | **输出格式**：outline v1（JSON）或固定 4 级 md 的逐字段说明、示例 | 结构化输出，能导入 Deck |
| V | **禁止事项**：数字/事实只能来自 source；不得虚构；未知标 `{{待补}}`；不改变章节数/顺序；不删源 | 防杜撰、防跑题 |
| VI | 每页质量检查（要点 3–5 条、标题 4–12 字、正文 30–60 字、讲稿 50–120 字、layout 数据不足就降级） | 可直接执行的校验标准 |
| VII | 可选：参考附件（Library 模板元数据/全文、工作区文件清单；默认关闭） | 参考规范，不是内容 |
| VIII | 待用户补充项/风险/诊断（空正文、超页数、缺来源、缺数据） | 提醒 LLM 不要“硬编” |

### 2.3 示例（简化）

**树**（保留层级/顺序）：

```
A2（根，R）
└─ 背景与问题（R，章）
   └─ 现状（R，页）
      └─ P1“响应慢”（P）：平均响应时间 8s，目标 3s
```

**Deck.md（节选）**：

```markdown
# 任务：为「A2」生成一份 10–20 页的演示内容脚本

## 1. 背景（brief）
受众：内部团队；意图：说明现状并推动决策；核心结论：{{待用户补充}}
叙事：结论先行；阅读模式：均衡；页数：10–20；视觉模板：vcsop-dark

## 2. 结构（请逐页填写，不要改章节/顺序）
### 章 1：背景与问题 〔role:section〕
<!-- src: uuid-c1; depth:1; order:1 -->
### 页 1.1：现状 〔role:content｜layout:bullets｜required〕
- 提示：用事实描述当前情况（hint）
- 来源原文（必须使用，不得改数字）：
  > 平均响应时间 8s，目标 3s  <!-- src: uuid-p1 -->
- 待填：要点 3–5 条；每条“标题：正文（30–60 字）”

## 3. 输出格式
只输出 JSON（outline v1）：chapters[] → slides[] → points[]；数字必须在来源原文中出现；缺数据留 `data:null`。

## 4. 禁止事项
不得虚构数字/事实；不得新增/删除章节；不改变页序；来源不足处标 `{{待补}}`。

## 5. 质量检查
每页要点 3–5 条；标题 4–12 字；讲稿 50–120 字；同 layout 不连续超过 2 页。
```

**Deck.json（节选）**：

```json
{
  "schema": "vcsop-deck-script/1",
  "kind": "vcsop-deck-script",
  "version": 1,
  "source": { "type": "todo-file", "file": "A2.md", "nodeIds": ["uuid-c1", "uuid-p1"] },
  "brief": { "audience": "", "intent": "", "outcome": "", "coreMessage": "", "deliveryContext": "", "afterlife": "" },
  "narrative": "pyramid", "readingMode": "balanced",
  "slideBudget": { "min": 10, "max": 20 },
  "style": { "templateId": "vcsop-dark", "tone": "professional", "language": "zh" },
  "outline": {
    "schema": "vcsop-outline/1",
    "title": "A2",
    "chapters": [
      { "id": "c1", "title": "背景与问题", "source": { "nodeIds": ["uuid-c1"] }, "slides": [
        { "id": "s1", "type": "section", "title": "背景与问题", "layout": "section", "points": [] },
        { "id": "s2", "type": "content", "title": "现状", "layout": "auto", "required": true,
          "points": [ { "id": "p1", "title": "响应慢", "body": "平均响应时间 8s，目标 3s",
                        "source": { "nodeId": "uuid-p1", "text": "平均响应时间 8s，目标 3s" } } ] }
      ] }
    ]
  },
  "sourcePack": { "schema": "vcsop-source/1", "nodes": [ { "id": "uuid-p1", "depth": 3, "order": 1, "parentId": "uuid-s2", "title": "P1", "body": "平均响应时间 8s，目标 3s", "meta": { "type": "P", "priority": "2️⃣", "status": "N", "mainline": "🟢", "module": "", "estDays": "0" }, "journal": [] } ] },
  "diagnostics": []
}
```

> 注意：JSON 是机器真源；md 是人读/LLM 脚本，二者同模型。md 的 `deck-data` 块（数据卡）与 JSON 的 `data` 字段一一对应；`<!-- src: uuid -->` 对应 `source.nodeId`。

## 3. 节点树 → 章节/页面：映射规则（默认 + 选项）

### 3.1 结构顺序（必须保留）

- **章/页/要点的顺序 = 树 DFS 顺序**（父节点下 children 数组顺序）。
- **`depth/order/path` 显式写入**（sourcePack + outline 的 source）。
- **默认不按 Priority/Mainline/Status 排序**；只有你显式开启“按 Priority 排序”才排，且同优先级保持原顺序；Cancel 只是“排除内容”，不改顺序。

### 3.2 层级与 R/F/P 的两种模式（这是 Q3 的核心）

**模式 S（结构优先）**：完全按树的深度：根=封面；一级子节点=章；二级=页；三级+=要点；R/F/P 只做标签。
- 优点：顺序完全可控；缺点：你需要按“章/页/点”建树。

**模式 T（Type 优先，对应你的“Requirement → Feature → Prompt”）**：R=章（目标/需求）；F=页（功能）；P=要点/备注（提示词/说明）；缺失层级按深度兜底。
- 优点：符合你建树的习惯；缺点：树不规整时要做兜底（P 直接挂 R 下 → P 当页要点/页；R 挂 F 之外 → 诊断）。
- 示例：A2(R 根) → 背景与问题(R 章) → 现状(F 页) → P1/P2（要点）。P 节点若是“AI 提示词”则默认进 **备注/附录**，不进页面正文（可选）。

**模式 H（混合，建议）**：**深度定章/页/点；Type 修正 role**：
- 深度 1 的节点默认章（R=章；F 视为章但标“功能章”；P 视为备注章/不进入）；
- 深度 2 默认页（F/R=页；P=备注/附录）；
- 深度 3+ 默认要点；
- **P 若带正文，可作要点；P 的正文是“给 AI 的提示词”时进 `notes/attachments`**；
- 不一致时写诊断，不静默改。
- 这是“结构与语义都不丢”的方案，我推荐 **H**，但要你确认（Q3）。

### 3.3 Module 的具体用法（你问的：怎么发挥价值）

**你的设计初衷**：跨层级建立联系（同 Module 的节点画连线/框选）。**现在 UI 不做连线/框选**，但在 Deck 输出里 Module 可以这样用：

| 用法 | 具体做法 | 例子 | 风险/说明 |
|---|---|---|---|
| **A. 标签（泳道）** | 在 `sourcePack`/`outline` 每页、每要点带 `module` 字段；Deck 页面可显示“模块标签/颜色”，或按模块做泳道/图例；**不改树顺序** | 节点“背景/痛点/收益”都标 `module=性能`；页面显示“性能”标签 | 最安全；视觉分组由 Deck 模板决定；没有 UI 连线 |
| **B. 跨层合并章（2D）** | 选“Module 分组模式”：把同 Module 的节点**汇总为独立章/附录页**，与树的章并列；需要定义顺序（按首次出现顺序，或用户指定） | 同一 Module 的节点分散在多个章 → 生成“模块汇总”章 | 会改变“章序”，需你确认；不覆盖原树，只新增汇总 |
| **C. 附录汇总页** | 每个 Module 一页“模块汇总”（要点、状态、相关节点列表）；**不改变原章/页顺序** | “性能模块：3 页，2 项完成，1 项风险” | 安全；适合进度报告 |
| **D. A+B+C** | 标签 + 合并章 + 汇总页 | 你以后选择 | 内容可能重复，需去重 |

**我的建议**：默认 **A（标签，零风险）**；需要报告时加 **C（附录汇总）**；**B 只在明确需要时开启**。这是 Q2 的选项。

### 3.4 Mainline / Status / Priority / EstDays 的用法（Q3 选项）

| 字段 | 默认（安全） | 可选的“报告模式” | 说明 |
|---|---|---|---|
| Mainline | 标签（主线/支线）；🔴 可选/附录 | 🔴 → 附录/风险区；主线优先讲 | **不自动重排** |
| Status | 标签（N 新增/O 进行中/D 完成/U 更新）；C 排除（诊断计数） | 按状态生成“已完成/进行中/下一步/变更”章节页 | 报告场景；内容场景不需要 |
| Priority | 标签；默认不排序 | 开启“同级按优先级排序”（同优先级原顺序） | 不默认，以免打乱顺序 |
| EstDays | 标签（预计 X 天） | 超期节点 → 风险页/备注（“预计 X 天，逾期 Y 天”） | 需要日期；不虚构 |
| Module | 标签（A） | 汇总页（C）/合并章（B） | 见 3.3 |

### 3.5 空内容/缺失

- 正文为空 → 页面标 `draft` + `EMPTY_BODY` 诊断；**LLM 脚本里写“待补充，请只使用来源，不虚构”**，不要生成假内容。
- 标题为空 → `TITLE_MISSING`；用占位 `{{未命名}}`。
- 数字/数据字段：只从 source 提取；不在源文 → error（禁止）。

## 4. 节点注解块（vcsop-deck）：对 LLM 生成内容到底有什么用

### 4.1 它是什么、为什么需要

vcsop v2 meta 不能加未知字段（parser 严格校验）；但我们要让节点携带“在 Deck 里是什么角色、用什么版式、有什么提示”。**做法**：节点 body 顶部可放一个 ` ```vcsop-deck ` 围栏块（JSON）。parser 原样保留；Builder/Deck 读取并**剥离**；用户可在画布/正文里编辑；不迁移、不改格式。

### 4.2 字段与对 LLM 的帮助（对应你的问题）

| 字段 | 含义 | 对“LLM 生成完整内容脚本”的帮助 |
|---|---|---|
| `role` | 章/页/封面/目录/结尾 | 告诉 LLM 这一页是什么类型、写多少 |
| `layout` | 期望版式（bullets/cards/kpi-grid/timeline/comparison…） | LLM 按版式填字段（kpis 至少 3 个数字等）；L2 选择布局 |
| `rel` | 关系（order/link/parent/contrast/overlap…） | 决定是“顺序/流程/对比/层级”；布局从关系推导，不是关键词猜 |
| `required` | 是否必填页 | 模板页不能删；LLM 必须写；用户可改 |
| `key` | 框架章 key（c1…） | 变体（include）引用 |
| `hint` | “这页该写什么” | 提示词的一部分；**不进页面**，避免提示当内容 |
| `example` | 示例值/写法 | 风格参考（不得当事实） |
| `notes` | 讲稿提示 | 演讲备注；LLM 生成 notes 时参考 |
| `data` 占位（`deck-data` 块） | kpis/steps/compare/quote/stat | LLM 只填“源文确有”的字段；L2 校验数字 |
| `source`（uuid/body，自动生成） | 来源 | 防止虚构；可定位回节点 |

**结论**：注解块是“**给 LLM 的结构化提示** + **给 Deck 的编译提示**”，不是内容；它能把“当前节点是什么、怎么写、写成什么样”明确告诉大模型。

### 4.3 选项（Q6）

- **A 完整（推荐）**：role/layout/rel/required/key/hint/example/notes/data 占位；Builder 读取并剥离；Deck 使用；LLM 脚本包含。
- B 精简：role/hint/layout/rel；其他靠 LLM 推断。
- C 不要注解块：结构/元数据/框架默认值推断；LLM 脚本里也不放。
- D A + 专门的“LLM 指令块”（如 `{{LLM_RULES}}`：输出 JSON、数字溯源、字数）；**注意：这一块属于脚本，不属于节点**，我会把它放在 Deck 脚本模板里，不用节点注解。
- 还有：注解块是“框架实例化时写入”（8A 修订）——若你不希望节点 body 被写入任何东西，可选“仅 Builder 输出携带，节点不写”（C）。

## 5. 其他设计（名字、文件、按钮、排期）

### 5.1 输出命名（按你的选择）

| 场景 | 新 Deck 输出 | 旧 Builder（不变） |
|---|---|---|
| 单节点 | `<文件基名>-<节点标题>-<ts>-Deck.md` / `.json`（若生成 json） | `…-Builder.md/.json` |
| 多选/未选 | `<文件基名>-<ts>-MultiDeck.md` / `.json` | `…-MultiBuilder…` |

服务端 `saveToHistoryLog` 保留扩展名/净化/409 冲突不变；HistoryLog 列表会出现 Deck 文件。

### 5.2 md 与 json 的职责

| | md | json |
|---|---|---|
| 给谁 | 人 + LLM（可直接复制给大模型） | 机器（Deck Studio / 校验器） |
| 内容 | 任务说明 + brief + 结构清单 + 来源 + 输出格式 + 约束 + 质量检查（第 2.2 节） | outline v1 + sourcePack + brief/风格/诊断；`promptRef` 指向 md |
| 编辑 | 可编辑后回导（Q7A 固定 4 级） | 可编辑（高级；schema 校验） |
| 回导 | md → outline（解析） | json → outline（直接） |
| 体积 | 以节点/正文量计；100 节点约几十 KB（不再含模板库全文） | 同量级；无模板/工作区 |

### 5.3 结构预设与框架模板（通用，不绑定 PPT/4 套）

**通用思路**：把“框架”拆成 **可选的“结构预设”**，而不是固定 4 个：
- **预设来源 1**：Library 的**模板类型**（需求分析/功能设计/架构设计/开发实施/测试验证/文档编写…）——它们本来就是你的“项目分解”标签，可以作为章候选；Builder 选“预设类型列表”后，生成默认章骨架（节点可补充）。
- **预设来源 2**：`templates/frameworks/`（现有 4 套；未来可新增/由你提供文档提取，P5 提炼器）。
- **预设来源 3**：自定义列表（你输入章名，保存为 `templates/frameworks/local/` 新框架，后续可选）。
- **默认“无预设”**：完全按树/Type 映射，不限制。
- **预设只提供“默认值/提示”**，不覆盖用户树；冲突时诊断。
- **Deck 输出不写死 `framework.templateId`**，只记录 `structurePreset:{source:"library|framework|none", id, label, chapterLabels}`。

> 这样：未来可以有任何框架；Library 类型继续演进；不局限于 PPT；同一脚本可生成讲稿版/阅读版/卡片/长页（Deck 的模板/targets）。

### 5.4 Prompt 模板库/工作区（Q7）

见 1.3。默认 **不包含**；可选项：
- **仅元数据**（id/title/type/tags/scope/model/summary）作为“参考规范”小清单；
- **全文附件**（你选择哪些模板；每个模板的 MD 作为“参考”，不当作页面内容；体积大，默认关）；
- **工作区**：文件清单（若 LLM 要读源文件）；否则不带。

### 5.5 brief 的来源（Q4）

见 1.4。三种来源：
1. **Deck 设置面板**（受众/意图/结果/核心结论/交付/后续用途；叙事/阅读模式/页数/视觉模板/结构预设；可跳过默认）；
2. **根节点 `vcsop-deck` 块**（`{"brief":{...},"narrative":"pyramid",...}`）；
3. **默认 + md 可编辑**（不新增 UI；脚本里写 `{{待补}}`，你或 LLM 先补）。
我倾向 **3 + 2（可选块）**：先不新增 UI，避免 UI 工期；后续 Deck Studio P0 的一页式确认（9A）再做表单。你若要表单也可以。

### 5.6 安全与格式

- 不改 todo v2/parser；不迁移；Deck 数据独立。
- 输出 UTF-8、LF、2 空格 JSON；md 使用固定 4 级（`# 题目/## 章/### 页/- 要点`）。
- 大文件：>1 MB 警告，>4 MB 拒绝（提示只选章节）；默认不含模板全文，预计大幅变小。
- 无 LLM 依赖；LLM 只是可选消费者。

### 5.7 按钮/文件形态（Q8）

| 方案 | 点击“Deck”后 | 优点 | 缺点 |
|---|---|---|---|
| A：**1 个按钮 → 1 个 md** | 生成 `-Deck.md`（LLM 脚本/人读） | 最简单；历史列表干净；JSON 以后需要再生成 | 机器包（sourcePack）只有 md 里的注释/块；Deck Studio P0 需解析 md |
| B：**1 个按钮 → md + json 一对** | 生成 `-Deck.md` + `-Deck.json`（同秒）；HistoryLog 两条 | 人读/LLM 用 md；机器用 json；无歧义 | 两个文件；列表两条 |
| C：**2 个按钮 → Deck-md / Deck-json** | 分开点击 | 显式控制 | 多一次点击；与旧 Builder 一致但多按钮 |
| D：1 个按钮 → json only | 仅机器包；md 由脚本另存 | 机器最完整 | 人不方便读/LLM 不友好 |

> 你问“json 是不是不必要”：**如果你现在只把 Deck 输出给大模型（生成内容脚本），md 就够**；json 的价值在“Deck Studio 导入/校验/回导”时。我的推荐是 **B**（一个按钮，md+json 一对），因为未来要用机器包，且不增加按钮数量；如果你希望历史记录干净，可选 A，Deck Studio P0 再生成 json。请选 Q8。

### 5.8 实现方式（纯 JS，不改 server/构建）

- 新增 `js/deck-script.js`（UMD，像 `js/parser.js` 一样无 DOM/Node 依赖；浏览器/Node 测试共用）：`buildDeckScript({tree, selectedIds, options})`、`renderScriptMd()`、`parseScriptMd()`、`validateOutline()`、`extractOutline()`。
- 新增 `src/pages/prompt-optimization/deckOutput.js`（页面模块）：读取选择/勾选/树/文件基名/模板/工作区选项；调用纯模块；保存到 HistoryLog（旧 `saveToHistoryLog`，命名规则扩展 `Deck/MultiDeck`）；Toast/409 处理。
- 修改 `prompt-optimization.html`（新增 Deck 按钮/设置面板，取决于 Q4/Q7/Q8）；`builder.js`/旧 Builder 不改（1B）。
- 服务端：**不需要改动**（现有 historylog POST 已支持任意 md/json、409、扩展名）；如要 Deck Studio 读取，P0 再加只读接口。
- 测试：`test/deck-script.test.js`（fixtures 在 `tmp/`，不写系统临时目录）；`npm test` 加入；静态检查；Mac 步骤（见下）。
- 文档：README 开发状态/Builder 段落、AGENTS 索引、Deck 方案 Q7A/8A/9A、框架模板说明（注解块实例化）、D3/Deck 验证。
- 估算：约 2–3 天（含测试、Mac 反馈轮次另计）；不含 LLM、Deck Studio 页面。

### 5.9 排期（按你的决定：先做本功能，再做 D 阶段剩余）

```
B1 Deck 输出（本功能）  →  Mac 验证  →  D4（Vite 构建/三宿主）  →  D5（全量回归）  →  Deck P0（Deck Studio 只读预览）
```

- 当前阶段 B1 **只改 Optimization 页面 + 纯 JS + 测试/文档**；不碰 server/构建；D4/D5 后续不受影响。
- B1 的 Mac 验证清单（实现后提供）：`node --check`/`npm test`；选中节点→Deck→检查 md/json（层级/顺序/内容/来源/体积）；空正文/多选/409；HistoryLog 预览；可选：复制 md 给 LLM，检查是否按格式输出（不强制）。
- 不 commit、不发布；Mac 验证前不宣称通过。

## 6. 新选项（请按编号回复；我按你的选择实现）

### Q1 层级/角色映射（R/F/P）
- **1A**：**结构优先（S）**：深度决定章/页/点；R/F/P 仅标签。
- **1B**：**Type 优先（T）**：R=章、F=页、P=要点/备注；结构兜底。
- **1C（推荐）**：**混合（H）**：深度定章/页/点，Type 修正 role；P 的“给 AI 的提示词”默认进备注/附录；不一致诊断。
- 1D：自定义（请说明）。

### Q2 Module（跨层级联系）
- **2A（推荐）**：**仅标签（泳道）**：每页/要点带 `module`；Deck 显示标签/颜色；不改变章序；UI 不做连线。
- 2B：**跨层合并章**：同 Module 的节点汇总成“模块章”（新增，与树章并列；顺序按首次出现）；会改变章序，需确认。
- 2C：**附录汇总页**：每 Module 一页汇总；不改章序；安全。
- 2D：A+B+C 全部；2E：忽略。
- （你之前选 2D；如果你选 2D，请再告诉我 B 的顺序规则。）

### Q3 工作流元数据（Mainline/Status/Priority/EstDays）
- **3A**：**不参与**（仅 sourcePack；不排序、不标签）。
- **3B（推荐）**：**报告模式**：Status/Mainline 标签 + 可选“已完成/进行中/下一步/变更”页；🔴 附录/风险；Priority 默认只标签，排序开关（默认关）；EstDays 超期提示进备注/风险页；**不改树顺序**；C 排除。
- 3C：**全部参与结构**（Type + meta；按优先级排序；状态/主线/逾期驱动章页；会重排）。
- 3D：自定义。

### Q4 brief 来源
- **4A**：**Deck 设置面板**（受众/意图/结果/核心结论/交付/用途；叙事/阅读模式/页数/模板/预设；可跳过，默认）。
- 4B：**根节点 `vcsop-deck` 块**（JSON；不新增 UI）。
- **4C（推荐）**：**默认值 + md 可编辑**（`{{待补}}`；你或 LLM 补）；后续 Deck Studio 再做表单。
- 4D：4B+4C（默认 + 根块覆盖 + md 可编辑）。
- 说明：narrative/readingMode/slideBudget 是“叙事骨架/页面密度/页数范围”，默认 pyramid/balanced/10–20；vcsop-dark 是视觉模板名；都可改。

### Q5 结构预设/框架
- **5A（推荐）**：**无预设**（纯树/Type 映射；最简单，先跑通）。
- 5B：**Library 模板类型作为章候选**（多选+排序；默认章骨架，节点补充；类型来自你的 Library 配置，可扩展）。
- 5C：**框架模板（可选，任意，未来可增）**（4 套现在可用，后续导入你的框架；默认无）。
- 5D：5B + 5C（可选组合；默认无）。
- 说明：不是“固定绑定 PPT”；预设只是默认值/提示，不覆盖树；结构仍以节点为准。

### Q6 节点注解块
- **6A（推荐）**：**完整**（role/layout/rel/required/key/hint/example/notes/data 占位）；实例化框架时写入；Builder/Deck 读取并剥离；LLM 脚本包含。
- 6B：精简（role/hint/layout/rel）。
- 6C：不要注解块（仅 Builder 输出携带，节点 body 不写）。
- 6D：A + LLM 指令块（脚本模板内，不放节点）。

### Q7 Prompt 模板库/工作区
- **7A（推荐）**：**不包含**（Deck 脚本不带；旧 Builder 不变）。
- 7B：仅元数据（id/title/type/tags；参考清单；体积小）。
- 7C：全文附件（可选模板；默认关）。
- 7D：7B+7C 可配置（默认 B）。
- 说明：它们是 AI 编码提示词模板/文件清单，不是 Deck 内容；只在需要“参考规范”时才带。

### Q8 按钮/文件
- 8A：**1 个“Deck”按钮 → 只生成 md**（`-Deck.md`；json 以后需要再生成）。
- **8B（推荐）**：**1 个“Deck”按钮 → md + json 一对**（`-Deck.md` + `-Deck.json`；`-MultiDeck.md/.json`；同秒两条）。
- 8C：**2 个按钮**：Deck-md / Deck-json。
- 8D：1 个按钮 → json only（不推荐）。

### Q9 时序
你已决定：**先完成本功能，再做 D4/D5**（本文 5.9 照此）。无需再选。

### 回复示例

`1C 2A 3B 4D 5B 6A 7A 8B`（全部按我的推荐），或逐项修改；也可只选部分，我再解释。

## 7. 验证与验收（实现后；Mac 未验证前不标通过）

| 编号 | 操作 | 预期 |
|---|---|---|
| R-DS-01 | 选中节点 → Deck（单按钮） | 生成 `-Deck.md`（+ json，视 Q8）；`-MultiDeck` 多选；旧 Builder 不变 |
| R-DS-02 | 3 层树 → Deck | 章/页/点数量与树一致；**顺序/层级不改**；标题/正文原样 |
| R-DS-03 | 空正文/缺标题 | `draft/TITLE_MISSING/EMPTY_BODY` 诊断；不伪造内容 |
| R-DS-04 | 单/多选、C 状态、🔴、Module | 按 Q2/Q3 选择的结果；诊断计数；不静默重排 |
| R-DS-05 | md/json | 同模型：标题/要点/source/role 一致；md 无模板库全文（除非 Q7 选择）；json 无 workspace（默认） |
| R-DS-06 | 回导 | `md → outline → md` 幂等；`json → outline` 等价；固定 4 级 |
| R-DS-07 | LLM 脚本 | 复制 md 给任意 LLM，能按格式输出 outline（人工检查；不强制） |
| R-DS-08 | 体积 | 100 节点 < 1 MB；无模板内容时 < 30 KB 量级（示例以实际为准） |
| R-DS-09 | HistoryLog | 预览/分页/“新”标记/409 不变；旧 Builder 文件仍可读 |
| R-DS-10 | 三宿主/打包 | 不改 server/构建；`js/deck-script.js` 随项目复制；Mac `node --check`/`npm test` 通过 |
| R-DS-11 | 源数据安全 | 不改 todo v2/parser；不迁移；输出只在 historylog |

## 8. 参考

- [VCSOP × pku_ppt_try 分层融合方案：Deck Studio](../../../../VCSOP-Deck分层集成方案.md)（outline v1、L2 编译、Q7A/8A/9A、P0–P5）。
- [VCSOP Deck 框架模板说明](../../../../VCSOP-Deck框架模板说明.md)（4 套框架、`vcsop-framework/1`）。
- [VCSOP-D3其余页面模块化验证](./VCSOP-D3其余页面模块化验证.md)（D3 已通过）。
- `README-MetadataLogic.md`（R/F/P、status、priority、mainline 语义）。
- 代码核实：`js/parser.js`（META_KEYS）、`src/pages/main/tree.js`（getLevel/getLevelOrder）、`src/pages/prompt-optimization/workspace.js`、`prompt/promptTemplateConfig.json`。
- 真实产物：`prompt/.historylog/A2-*-Builder.*`（第 2.2 节大小数据）。
