# VCSOP Builder 输出与 Deck 内容框架衔接设计方案

日期：2026-12-18。状态：**设计提案（未实现代码）**。

> **2026-12-18 23:55 修订（V2）**：用户选择 1B（保留旧 Builder，新增 Deck 按钮）；其余问题已重新解释，见 [VCSOP-Builder输出与Deck内容框架衔接设计方案-V2](./VCSOP-Builder输出与Deck内容框架衔接设计方案-V2.md)。本文第 7 节 Q1～Q9 中除“1B”外已被 V2 取代。相关文档：[Deck 分层融合方案](../../../../VCSOP-Deck分层集成方案.md)、[Deck 框架模板说明](../../../../VCSOP-Deck框架模板说明.md)、[D3 验证（已 Mac 通过）](./VCSOP-D3其余页面模块化验证.md)。

> 2026-12-18 22:31 用户确认：D3 验证（D3-01～D3-32 + R1～R5）全部通过。用户同时提出：Builder-md / Builder-json 目前生成的内容，结构上无法直接用于 Deck Studio（内容框架 → 展示页面）与框架模板体系，需要先解决这个衔接问题，再做下一阶段开发。本文给出深度分析、详细方案与需要你确认的选项（第 7 节）。

---

## 0. 结论摘要

**Builder 不应再输出“给 AI 写代码的提示词包”，而应输出“Deck 可消费的内容框架包”。** 具体为：

1. **一个模型，两种产物**：Builder-md = 人读、可编辑、可回导的**框架文档**（outline.md 风格）；Builder-json = 机读的 **outline v1 + 来源包（source pack）**，直接作为 Deck Studio 的 L1 输入。
2. **保留树的层级**：当前输出是“扁平节点列表”，必须先恢复“根 → 章 → 页 → 要点”的父子关系；这是 Deck 无法消费现有输出的根本原因（第 4 节）。
3. **只放下一层需要的东西**：brief（受众/意图/结果/核心信息/交付场景/用途）、narrative、readingMode、slideBudget、style/templateId、framework 引用、slideRole/layout/rel/required、source（节点 uuid + 原文）、data 字段、notes、locked、diagnostics；**不再把 Prompt 模板库全文、Workspace 规则塞进内容框架**。
4. **不改 todo v2**：节点层面需要携带的少量呈现元数据（role/layout/rel/required/key/hint/example），用节点 body 顶部的 `vcsop-deck` 围栏块保存；parser 不改，Deck/Builder 读取并剥离。
5. **不杜撰、可溯源、可回导**：每个要点都带 `source.nodeId` 与原文；数字必须能在原文找到；Builder-md 与 framework 的 `outline.md`、Q7A 框架文档导入、P5 框架提炼器互相同构。

---

## 1. 背景：三层目标与现有缺口

你规划的目标链（来自 Deck 方案）是：

```
① 思维导图 / 框架模板（内容结构）
      │  L1 内容框架：brief + chapters → slides → points
      ▼
② outline.json（可编辑、可溯源）
      │  L2 编译：布局选择 / 降级 / 数字校验 / 诊断
      ▼
③ deck.json → 模板渲染 → HTML 展示页（16:9 / 卡片 / 长页 / A4）
```

**Builder 处在第 ① 层的位置**：它把“思维导图里选中的节点（含祖先/子孙）”变成可交给下游的内容。你现在的感受是“生成的 md/json 内容，结构与组成方式与最终要的框架差距很远”，这正是层与层之间的接口没有对齐：Builder 输出的是 **prompt 包**，Deck 期待的是 **outline 框架**。

## 2. 现状分析（以代码与真实产物为准）

### 2.1 当前实现（`src/pages/prompt-optimization/builder.js`）

| 产物 | 结构 | 问题 |
|---|---|---|
| Builder-json | `{schema:2, kind:"vcsop-builder", version:1, nodes:[v2 节点…], templates:[{id,title,version,content}], workspace:string}` | **扁平节点列表**；无父子关系、无深度；meta 是工作流字段；templates 是 Prompt Library 的“实现规范”；无 brief/narrative/readingMode/模板/页数/框架 |
| Builder-md | `# Builder` + ` ```vcsop ` JSON 块 + `# Common Implementation Specifications`（模板库全文）+ `# Core Task Instructions`（节点标题+正文直接拼接）+ `# Workspace & File Access Rules` | 面向“提示词构建”，不是内容框架；层级丢失；大文件很大 |

节点来源：`getRelevantNodesInOrder()` 把选中节点 + 祖先 + 子孙（含卡片勾选项）做 DFS，**输出一维数组**；`nodeDataV2()` 是 vcsop v2 节点（`id/title/meta/journal/body`）。meta 字段为 `type`（R=requirement/F=feature/P=prompt）、`priority`（1️⃣–5️⃣）、`status`（N 新建/O 进行中/D 完成/U 更新/C 取消）、`module`、`estDays`、`mainline`（🟢/🔴）、`created`（见 README-MetadataLogic.md）。

### 2.2 真实产物规模（工作区 `prompt/.historylog/`）

| 文件 | 大小 |
|---|---|
| `A2-20261218214826-MultiBuilder.md` | 221,027 字节 |
| `A2-20261218214826-MultiBuilder.json` | 115,676 字节 |
| `A2-b2334-20261218214327-Builder.md` | 217,911 字节 |
| `A2-b23-20261218205917-Builder.md`（单节点） | 5,914 字节 |
| `A2-b23-20261218205901-Builder.json`（单节点） | 5,311 字节 |

小样例的 json：9 个节点、全部 `body` 长度为 0–6 字符；模板 `content` 为空；`workspace` 为空字符串；md 尾部 `# Core Task Instructions` 只是标题+正文的平铺。可见：**当前文件大，主要是模板库内容与“实现规范”，而真正的节点内容极少**——这对“内容框架”没有价值。

### 2.3 目标端契约（已确定，见 Deck 方案第 3 节）

- **outline v1**（`vcsop-outline/1`）：`brief{audience,intent,outcome,coreMessage,deliveryContext,afterlife}`、`narrative`、`readingMode`、`slideBudget`、`style{templateId}`、`framework{templateId}`、`chapters[] → slides[] → points[]`；`slide.type ∈ cover/contents/section/content/closing`；`points[].rel`（order/link/parent/membership/contrast/overlap/none）、`source{nodeId,text}`、可选 `data`（kpis/steps/compare/quote/stat）；`layout:"auto"` 由 L2 决定；`notes`、`locked`。
- **framework v1**（`vcsop-framework/1`，已交付 4 套）：`narrative/readingMode/slideBudget/defaultTemplate/briefHints/skeleton/variants`；骨架节点字段 `title/hint/type/slideRole/layout/rel/required/example/key/children`；**不含 uuid/status/id/body**；最大深度 3。
- **L2 编译**：布局选择（关系原子 → 拓扑 → layout）→ 降级链 → **数字溯源**（必须在 `source.text` 中找到）→ 节奏约束 → diagnostics；`kpi-grid` 至少 3 个真实数字，`stat-highlight` 全篇最多 1 次。
- **Q7A 框架文档导入**：Markdown 标题层级 + 缩进/编号列表 → outline v1；`8A` 实例化：框架模板 → 新 todo 树（hint 写 body）；`P5` 提炼器：框架文档 → framework.json。

## 3. 差距分析（为什么现在“差得很远”）

| # | 差距 | 影响 |
|---|---|---|
| 1 | **层级丢失**：扁平 nodes[] | 无法判断章/页/要点；无法生成章节页；无法布局（parent/order） |
| 2 | **没有 brief**（受众/意图/结果/核心信息/交付场景/用途） | L2 无法决定页数、密度、语气；页面不知道“对谁讲什么” |
| 3 | **没有 narrative / readingMode / slideBudget / style.templateId / framework** | 无法选模板/叙事骨架/页数；同一内容无法导出讲稿版/阅读版 |
| 4 | **没有 slideRole/type、layout、rel、required、key、hint、example** | 不能复用 4 套框架模板的骨架、角色、提示；实例化后无法回读 |
| 5 | **meta 是工作流语义**（R/F/P、priority、status、mainline、estDays） | 与 slideRole/layout 不同义；直接映射会误读 |
| 6 | **要点与原文无 source** | 数字无法溯源，L2 校验无法做；不能定位回节点 |
| 7 | **没有 data（kpis/steps/compare/quote/stat）** | L2 的布局选择缺字段；只能降级成 bullets |
| 8 | **没有 notes（讲稿）、locked** | 无法导出讲者备注；无法“手改页锁定、重生成不覆盖” |
| 9 | **模板库（Prompt）与 Deck 模板混在一起** | “Common Implementation Specifications”与内容框架无关；污染上下文与体积 |
| 10 | **体积大且无诊断**：MultiBuilder 221 KB；模板占位“加载中/无模板内容” | LLM 上下文贵、HistoryLog 难读；无 diagnostics 提示空正文/超页数 |
| 11 | **无 schema/校验/回导**：Builder 输出不能直接交给 Deck；md 不能被 Q7A 导入回 outline | 产物是“死路”，需要手工二次加工 |
| 12 | **Q7A 层级规则与 framework outline.md 不一致**（方案：`#`章 / `##`页；outline.md：#题目 / ##章 / ###页） | 需要统一“层级映射”，否则 md 回导会错位 |

## 4. 设计原则

1. **只为下一层输出**：Builder 的输出必须是 Deck Studio（L1）能直接消费的 `outline v1` 或可解析的 `builder v2`，不输出“给模型的散文”。
2. **单一模型、两种产物**：md/json 是同一模型的两个视图；json 是机器真源，md 是人读/可回导视图；两者共用 schema 版本。
3. **确定性、零 LLM**：Builder 不做“生成内容”，只做“结构化映射”；LLM 扩写留在 Deck Studio 的“仅扩写选中章节”（P2）。
4. **不杜撰**：只搬动已有内容；空正文就空正文（draft），不写“推测内容”；数字只从原文取；缺就缺。
5. **不改 todo v2 / parser**：需要携带的呈现元数据放节点 body 的围栏块；Deck 数据只读节点，通过 journal 引用。
6. **可回导、可复用**：Builder-md 与 framework `outline.md` 同构；同一棵导图可“导出为框架模板（P5 提炼器）”，也可“导入为 outline（Q7A）”。

## 5. 详细设计

### 5.1 三层数据流（目标形态）

```
vcsop v2 思维导图（todo 文件，节点树）
        │  Builder（确定性映射，无 LLM）
        ▼
Builder v2 包（vcsop-builder/2）
├── outline        : vcsop-outline/1（章/页/要点 + brief + 模板/框架引用 + source + data + notes）
└── sourcePack     : 被用到的节点（含 body/meta/journal/parentId/depth）、原始文件、选中范围
        │  可导出 md（与 outline.md 同构，可回导）
        │  可交给 Deck Studio：/api/deck/outline/import（P0 新增）
        ▼
Deck Studio：outline.json → L2 compile → deck.json → 渲染
        │
        └─ 框架模板（framework.json）→ 实例化 todo 树 → 用户补充 → Builder/Deck 映射
```

### 5.2 Builder-json v2：完整结构

**信封**：`schema:"vcsop-builder/2"`、`kind:"vcsop-builder"`、`version:2`。旧 `vcsop-builder/1` 文件保持可读，不再产生新 v1。

```json
{
  "schema": "vcsop-builder/2",
  "kind": "vcsop-builder",
  "version": 2,
  "createdAt": "2026-12-18T22:40:00+08:00",
  "generator": { "name": "VCSOP Builder", "appVersion": "1.0.19", "mode": "outline" },
  "source": {
    "type": "todo-file", "file": "A2.md",
    "selectedIds": ["<uuid-b23>"],
    "nodeIds": ["<uuid-b23>", "<uuid-现状>", "<uuid-要点1>"]
  },
  "outline": {
    "schema": "vcsop-outline/1",
    "id": "bldr-20261218-224000-a2",
    "title": "A2",
    "subtitle": "一句话核心结论",
    "durationMin": 20,
    "slideBudget": { "min": 10, "max": 20 },
    "brief": {
      "audience": "内部团队 / 答辩评委",
      "intent": "说明方案并推动决策",
      "outcome": "评委认可并同意下一步",
      "coreMessage": "一句话核心结论",
      "deliveryContext": "20 分钟现场讲解 + 会后阅读",
      "afterlife": "审批记录 / 交接依据"
    },
    "narrative": "pyramid",
    "readingMode": "balanced",
    "style": { "tone": "professional", "language": "zh", "templateId": "vcsop-dark" },
    "framework": { "templateId": "generic", "variantId": "proposal", "instantiatedAt": null },
    "chapters": [
      {
        "id": "c1", "key": "c2", "title": "背景与问题", "summary": "为什么现在做",
        "source": { "nodeIds": ["<uuid-b23>"] },
        "slides": [
          {
            "id": "s01", "type": "section", "title": "背景与问题",
            "layout": "section", "points": [], "notes": "", "locked": false,
            "source": { "nodeId": "<uuid-b23>" }
          },
          {
            "id": "s02", "type": "content", "title": "现状",
            "layout": "auto", "required": true, "locked": false, "notes": "",
            "source": { "nodeId": "<uuid-现状>" },
            "points": [
              {
                "id": "p1", "title": "响应慢", "body": "平均响应时间 8s，高于目标 3s。",
                "rel": "order",
                "source": { "nodeId": "<uuid-要点1>", "text": "平均响应时间 8s，高于目标 3s。" }
              }
            ]
          }
        ]
      }
    ]
  },
  "sourcePack": {
    "schema": "vcsop-source/1", "file": "A2.md",
    "nodes": [
      {
        "id": "<uuid-b23>", "parentId": null, "depth": 1, "title": "b23",
        "body": "……", "selected": true, "included": true,
        "meta": { "type": "R", "priority": "2️⃣", "status": "N", "module": "", "estDays": "0", "mainline": "🟢", "created": "2026-12-17 22:59" },
        "journal": ["prompt/.historylog/prompt-20261217235936-295d38cb.json"]
      }
    ],
    "templates": [], "workspace": null
  },
  "diagnostics": [
    { "level": "warn", "code": "EMPTY_BODY", "nodeId": "<uuid>", "message": "正文为空，已生成待填写页" }
  ]
}
```

**字段规则**

- `outline` 与 Deck 方案的 outline v1 完全一致；Builder 只补充 `id/title/subtitle` 的来源，不改变下游字段。
- `sourcePack.nodes` 仅含“被使用”的节点（选中 + 祖先 + 子孙 + 勾选项），保留 `parentId/depth`，以便追溯；**body 保存原文（剥离 hint/deck 注释块后仍是原文，另存 `rawBody` 可选）**。
- `templates` 默认为空数组；**不包含 Prompt Library 模板内容**；如需保留旧行为，作为可选的 `attachments`（见 Q7）。
- `workspace` 默认为 `null`；内容框架不需要工作区规则。
- `diagnostics` 是数组，`level ∈ info/warn/error`；error 不阻止生成（可导出草稿），但界面黄标。
- 体积控制：不写入模板/工作区；`sourcePack` 与 outline 共用文本片段；输出 100 个节点约数十 KB；**超过 1 MB 时 `LARGE_OUTPUT` 警告，超过 4 MB 拒绝并提示拆分**（见 5.7）。

### 5.3 Builder-md v2：与 framework `outline.md` 同构

**固定 4 级结构**：`# 题目` → `## 章` → `### 页` → `- 要点`（更深节点为缩进子要点）。

```markdown
# A2
> 一句话核心结论
〔受众: 内部团队〕〔意图: 推动决策〕〔结果: 评委认可〕〔阅读模式: balanced〕〔叙事: pyramid〕〔页数: 10–20〕〔模板: vcsop-dark〕〔框架: generic/proposal〕

## 背景与问题 〔role:section〕
> 概要：为什么现在做
<!-- src: <uuid-b23> -->
### 背景与问题 〔role:section〕
> 提示：用事实说话（若有，可删）
### 现状 〔role:content｜layout:auto｜rel:order｜required〕
> 提示：当前情况，用数据或事实描述
- 响应慢：平均响应时间 8s，高于目标 3s。 <!-- src: <uuid-要点1> -->
- 痛点与影响：… <!-- src: <uuid-要点2> -->
> 讲稿：这一页讲 3 个事实，最后一句强调风险。（可选）
<!-- src: <uuid-现状> -->
### 痛点与影响 〔role:content｜layout:auto〕
- …
## 结论与下一步 〔role:section〕
…
### 结论 〔role:closing〕
- 结论：… 
```

**约定**

| 语法 | 含义 |
|---|---|
| `# 标题` | 演示题目（deck title） |
| `> 核心结论` | `brief.coreMessage`；`subtitle` 同值 |
| `〔受众: …〕…` | brief/readingMode/narrative/slideBudget/style/framework；缺省写默认值，用户可改 |
| `## 章 〔role:section〕` | chapter；`> 概要：…` 为 summary；`<!-- src: uuid -->` 为来源 |
| `### 页 〔role:content｜layout:auto｜rel:order｜required〕` | slide；角色/布局/关系/必填标记，均可省略（省略=auto/required=true） |
| `> 提示：…` | hint（框架提示，不是内容；Deck 映射时丢弃） |
| `- 要点标题：正文` | point；标题冒号前为 point.title，正文为 point.body；无冒号时整行为 title，body 空 |
| 缩进的 `- …` | 子要点（points.children 或 slide.subPoints） |
| `> 讲稿：…` | notes |
| `<!-- src: uuid -->` | source.nodeId（HTML 注释；导入器读取后保留 `source.text`） |
| ` ```deck-data ` 围栏 JSON | slide.data（kpis/steps/compare/quote/stat/columns），由用户/LLM 填写；导入器解析 |
| `{{占位}}` | 待填写；保留原文，不当内容 |

**Q7A 导入规则修正（必须）**：方案原写法是 `#`→章 / `##`→页；而 framework 的 `outline.md` 是 `#` 题目 / `##` 章 / `###` 页。为了一致性，本文建议 **固定 4 级**（Q7A 导入器实现时按此，支持“旧扁平规则”作为兼容模式；或提供“层级映射”下拉：4 级/3 级）。否则同一份框架文件在导入与导出时错位。

**回导闭环**：`outline.json → Builder-md → Q7A 导入 → outline.json` 应保持等价（忽略格式空白）；md 中 `〔…〕`、`deck-data`、`src` 注释均被导入器识别。`framework outline.md` 也能被同一导入器读取（无 body/要点时生成空骨架）。

### 5.4 节点树 → outline：映射规则（核心）

#### 5.4.1 层级（默认）

| 节点位置 | 映射 |
|---|---|
| 根节点 | 演示题目（deck title）→ `cover` 页；`subtitle` = coreMessage |
| 根的一级子节点 | **章（chapter）**，对应 `section` 页 + 章下页；`module` 非空时可用于合并/分组（可选） |
| 章的二级子节点 | **页（slide）**，`content` |
| 三級及以下 | 页的**要点（points）**；更深层级成为子要点（`subPoints`）或 tree 布局的数据 |
| 只有一个章 / 无子节点 | 仍生成“正文”章，避免空 deck |
| 章数 >1 | 自动生成 `contents` 页（章列表）；章数 =1 时省略 |
| 最后章含“结论/总结/致谢/参考” | `closing` 页；框架有则遵循框架 |

**为什么默认按“树深度”而不是按 Type**：Type R/F/P 的语义是 requirement/feature/prompt，不是 slide 角色；把它当章/页/点会误读。默认忽略，**可选映射表**见 Q3（第 7 节）。

#### 5.4.2 body 解析

- 先剥离 body 顶部围栏块：` ```vcsop-deck `（注解）、` ```vcsop-hint `（提示/示例）、` ```deck-data `（数据）；其余为内容。
- 含子节点的节点：body 第一段 → slide.summary（或 notes）；子节点 → points。
- 叶节点：body 按 Markdown 块拆：列表项 = point（`标题：正文` 规则见 5.3）；段落 = point（首句作 title，截 30 字，其余 body）；标题（`#`/`##`）作为子要点层级。
- 无 body：points 为空，`draft:true`，diagnostics `EMPTY_BODY`；**不伪造**。
- 正文中 `{{占位}}` 保留为占位；`> 提示：…` 块视为 hint，不进入 points。
- 每页要点数：默认 3–5；超过 6 条给 `TOO_MANY_POINTS`（warn）；不静默截断。

#### 5.4.3 角色/布局/关系

- `slide.type`：由位置 + 关键词（封面/目录/章节/结论/致谢/参考）+ `〔role:…〕` 注解决定。
- `layout`：默认 `"auto"`；注解 `〔layout:…〕` 或框架 skeleton 中的 layout 覆盖；L2 不支持的 layout 降级并写诊断。
- `rel`：默认按结构推断：子节点 = `membership`；兄弟同级 = `order`；父层级 = `parent`；两个对等分支 = `contrast`；注解可覆盖。关系原子由 L2 选择布局。
- `required`：框架中 required:false → `required:false`；否则 true。
- `key`：框架章节点 `c1…`；用于变体 include（见 5.5）。

#### 5.4.4 工作流 meta 映射（可选，默认不使用）

| 字段 | 默认 | 可选映射（需用户确认） |
|---|---|---|
| `type` R/F/P | 仅存 sourcePack | R→章 / F→页 / P→备注（不推荐，语义不同）；或自定义映射表 |
| `priority` 1️⃣–5️⃣ | 仅存 sourcePack | 同级排序（1️⃣在前）；编号相同保持原顺序 |
| `status` N/O/D/U/C | 仅存 sourcePack | **C 取消 = 排除**；D 完成 → `done:true`（不影响版式）；U 更新 → 标记 `updated:true` |
| `mainline` 🟢/🔴 | 仅存 sourcePack | 🔴 = `optional:true`（放附录/可选，不硬凑页） |
| `module` | 仅存 sourcePack | 非空时按 module 合并为章（Q2 选项 D） |
| `estDays/created` | 不进入 outline | 仅 sourcePack |

> 建议：**默认只用结构 + framework + 注解**，工作流 meta 不参与（避免误读）；需要时在 Builder 设置里开启“按元数据映射”。

### 5.5 框架模板衔接：注解块 `vcsop-deck`

**问题**：framework skeleton 的 `slideRole/layout/rel/required/key/hint/example` 无法写进 vcsop v2 meta（parser 严格禁止未知字段）；实例化后用户还要保留这些信息。

**方案**：节点 body 顶部可带一个围栏块（Markdown 中合法、parser 原样保留、不触发 v2 校验）：

````markdown
```vcsop-deck
{ "framework": "generic", "key": "c2", "slideRole": "section", "layout": "bullets",
  "rel": "order", "required": true, "hint": "当前情况：谁、什么、做到哪一步", "example": "例：8s→3s" }
```
当前的情况：…
````

规则：

- 读取：Builder / Deck 导入器扫描节点 body 顶部的 `vcsop-deck` 块（使用 C1 的围栏扫描规则，不匹配正文中的代码示例）；JSON 解析失败 → 诊断 `INVALID_ANNOTATION`，保留正文不丢。
- 剥离：内容映射时剥离该块；`hint/example` 不进入 points；`notes` 可在块中。
- 实例化（8A 修订）：框架模板 → 新 todo 树时，把 skeleton 的 `hint/example/slideRole/layout/rel/required/key` 写入节点 body 的 `vcsop-deck` 块（而不是直接写正文）；用户可编辑/删除；**不生成 uuid/status 等禁用字段**；不覆盖已有文件。
- 引用：Builder 可选择一个框架（`framework.templateId` + `variantId`），作为默认值来源；如果节点标题与 skeleton 的路径匹配，继承 role/layout/rel/required；不匹配 → `FRAMEWORK_MISMATCH`（warn），仍生成。
- **P5 提炼器**：从一份已完成（或半成品）导图 / Builder-md / Builder-json 提取框架模板：保留结构、role/layout/rel/required/example/hint（来自注解），**剥离正文与工作流字段**，写为 `vcsop-framework/1` 到 `templates/frameworks/<新id>/framework.json`；校验通过后可实例化。这是“以图→框架”的反向闭环。

### 5.6 brief / 模板 / 阅读模式从哪里来

Builder 的输出必须带 brief，否则 L2 无法决定密度与页数。三种来源（可组合）：

| 来源 | 说明 | 优点 |
|---|---|---|
| Builder 面板“Deck 设置” | 受众/意图/结果/核心信息/交付场景/用途/叙事/阅读模式/页数/模板/框架；可跳过用默认 | 一次输入，立即生成；与 Deck Studio 一页式确认（9A）一致 |
| 根节点 body 的 `vcsop-deck` 块 | `{"brief":{…},"narrative":"pyramid",…}`；无需 UI 改动 | 数据在导图内，随文件迁移 |
| 默认值 | framework 模板的 defaults（narrative/readingMode/slideBudget/defaultTemplate）；否则 pyramid/balanced/10–20/vcsop-dark | 零配置可用 |

**建议**：先做“默认 + 根节点注解块”，再补“Deck 设置”面板（Q4 选项）。

### 5.7 规模、性能与 HistoryLog 影响

- 不再写模板库/工作区 → 单节点输出从 5.9 KB 降到约 1–3 KB；MultiBuilder 221 KB → 预计 < 30 KB（依节点数/正文量）。
- 阈值：>1 MB `LARGE_OUTPUT` 警告；>4 MB 拒绝（提示“只选章节 / 拆分文件”）。`MAX_BODY_SIZE` 现有服务端限制不变。
- 分块（可选，后做）：`outline.json` 单文件；`sourcePack` 超过阈值时改为 `sourcePackRef: {file:"<name>.source.json"}`，按章拆分；md 仍单文件。
- HistoryLog：列表/预览不变；md 是 outline 风格（更易读）；json 是 outline v1；旧 v1 文件保留可读。
- 性能：映射 O(n)；无 LLM；1000 节点 < 50 ms（纯 JS）；输出 JSON.stringify 2 空格。

### 5.8 校验、测试与诊断

**Schema**：`src/deck/schemas/outline.v1.json`（framework.schema.json 同风格，draft 2020-12，`additionalProperties:false`）；`src/deck/schemas/builder.v2.json` 引用 outline；**校验器纯 JS**（零依赖），浏览器与 Node 共用。

**纯逻辑模块**：`js/outline.js`（UMD，像 `js/parser.js` 一样无 DOM/Node 依赖；`globalThis.VCSOPOutline`）——包含 `mapTreeToOutline()`、`renderOutlineMd()`、`parseOutlineMd()`、`validateOutline()`、`buildBuilderPackage()`；Builder 页面只调用它。`test/builder-outline.test.js` 用 `require('../js/outline.js')`，`npm test` 加入。

**测试用例（fixtures 放 `tmp/`，不写系统临时目录）**：

| 用例 | 断言 |
|---|---|
| 3 层树 → outline | 章/页/要点数量、标题、body 原样（不丢字） |
| 深树（6 级） | 3 级后为 subPoints；不丢 |
| 空正文/空标题 | draft + diagnostics；不崩溃 |
| 多选 | 每个选中节点 = 章；sourcePack.selectedIds 正确 |
| 注解块 | role/layout/rel/required/key 读取；正文剥离；坏 JSON → 诊断 |
| 框架引用 | 默认值继承；缺失 → 诊断 |
| `deck-data` | 解析为 data；数字缺失 → 诊断 |
| cancelled/optional | C 排除；🔴 optional |
| md↔outline↔md | 幂等（idempotent）；json↔md 等价 |
| 规模 | 100/1000 节点时间与体积阈值 |
| 无模板/无 workspace | 输出不含这些字段 |
| schema | 合法/非法样例均按预期 |

**诊断码**：`EMPTY_BODY`、`NO_CHAPTERS`、`TOO_MANY_POINTS`、`TITLE_TOO_LONG`、`OVER_BUDGET`、`CANCELLED_EXCLUDED`、`DUPLICATE_TITLE`、`INVALID_ANNOTATION`、`DATA_UNVERIFIED`、`FRAMEWORK_MISMATCH`、`LARGE_OUTPUT`、`SOURCE_MISSING`。

### 5.9 兼容、迁移、命名与接口

- **兼容**：旧 `vcsop-builder/1` 历史文件保留可读；新生成一律 v2；不迁移旧文件；不修改 todo v2 / parser / 迁移工具。
- **命名**：沿用现有规则（`<文件基名>-<节点标题>-<YYYYMMDDHHMMSS>-Builder.md/.json`；多选 `MultiBuilder`；409 冲突不覆盖）。**是否改名为 `-Deck`** 见 Q8。
- **服务端**：`POST /api/prompt/historylog` 不变（内容透明保存，保留 .md/.json）；新增只读接口 `GET /api/prompt/historylog/:file`（或复用 Deck 的 import 读文件）供 Deck Studio 读取 Builder 文件；路径穿越拒绝；gzip/ETag 沿用。Deck Studio P0 新增 `/api/deck/outline/import` 接收 `{builderFile}` 或 outline v1。
- **HistoryLog 预览**：md 显示 outline 风格；json 纯文本；“新”标记/分页不变。
- **文档**：README 开发状态更新；Deck 方案 Q7A 层级规则修正；框架模板说明 8A 规则更新（注解块写入）；AGENTS.md 索引新增 `js/outline.js`、`src/deck/schemas/`；本文件为设计入口。

### 5.10 实施阶段与工作量（建议）

| 阶段 | 内容 | 依赖 | 估算 |
|---|---|---|---|
| **B1 Builder v2（建议先做）** | `js/outline.js`（映射/md/json/schema）+ builder.js 改用；Builder 设置（框架/brief，默认值可跳过）；HistoryLog 预览不变；测试 | D3 通过（已） | 1–1.5 天 |
| **B2 Deck P0 接口** | `/api/deck/outline/import`（读 Builder v2/outline v1）；Q7A 导入器按固定 4 级；`8A` 注解块；`map` 可直接复用 `js/outline.js` | B1 + D4/D5（按你的排期） | 1–1.5 天 |
| **B3 P5 提炼器** | 导图/Builder → framework.json；校验；选择器 | B1/B2 | 1 天 |

> 排期建议见 Q9：B1 可以在 D4 之前独立完成（只改 Optimization 页 + 纯 JS，不改 server/构建），也可以放在 D4/D5 之后、P0 之前。**按你原来的规则，未 Mac 验证前不标通过。**

## 6. 风险与取舍

| 风险 | 影响 | 对策 |
|---|---|---|
| 改变 Builder 语义，旧用户工作流中断 | 既有“提示词包”不可用 | 保留 v1 读取；提供“Deck 模式 / Prompt 包模式”切换或附件（Q1/Q7） |
| meta 映射误读 | 内容错位 | 默认不用；映射规则可配置、可诊断 |
| 节点注解块被用户误删 | 框架信息丢失 | 有骨架注解即可；缺失回退到结构推断，不阻断 |
| 大导图生成过大 | HistoryLog/LLM 上下文压力 | 阈值 + 警告 + 分块选项（后做） |
| md↔json 漂移 | 回导不一致 | 单一模型；幂等测试；json 为真源，md 仅视图 |
| 框架实例化 hint 写正文 | 提示当内容进入页面 | `vcsop-hint`/`vcsop-deck` 围栏块，映射剥离；测试覆盖 |
| 改动 Q7A 层级规则 | 导入器与旧文档不一致 | 固定 4 级 + 兼容模式；文档明确 |
| LLM 扩写产生虚构数字 | 数据错误 | L2 数字溯源；`DATA_UNVERIFIED` error；Builder 不生成数据 |

## 7. 需要你确认的选项（请按编号回复，如 `1A 2A 3A …`）

**Q1 产物定位**
- **1A（推荐）**：Builder-md/json **直接升级为“Deck 内容框架包”**（md=人读框架，json=outline+sourcePack）；Prompt 模板库/工作区不再进入（v1 历史文件保留可读）。
- 1B：保留原 Prompt 包（v1 行为），新增“Deck 框架”按钮/下拉。
- 1C：两者都保留，按钮旁加下拉选择。

**Q2 层级映射（导图 → 章/页/要点）**
- **2A（推荐）**：根=封面，一级子节点=章，二级=页，三级+=要点。
- 2B：按 Type（R=章 / F=页 / P=备注）。
- 2C：按 `module` 分组为章。
- 2D：2A + 若 `module` 非空，按 module 合并章。

**Q3 工作流元数据**
- **3A（推荐）**：默认不参与（仅存 sourcePack）；可选开启映射：priority 排序、status C 排除、mainline 🔴 可选、module=章、type 不映射。
- 3B：使用 Type 映射（R/F/P → 章/页/备注）。
- 3C：全部使用（含 estDays/created）。

**Q4 brief（受众/意图/结果/核心信息/交付/用途）来源**
- **4A（推荐）**：Builder 增加“Deck 设置”一页（可跳过，默认值：pyramid/balanced/10–20/vcsop-dark）；可读取根节点 `vcsop-deck` 块覆盖。
- 4B：只用根节点 `vcsop-deck` 块，不做 UI。
- 4C：只用默认值，稍后在 Deck Studio 编辑。

**Q5 框架模板关联**
- **5A（推荐）**：Builder 可选 framework（generic/academic-research/paper-reading/book-reading，含变体），节点注解优先，缺省继承 skeleton；不匹配给诊断。
- 5B：不关联框架，只按结构映射。
- 5C：仅作为提示展示，不参与映射。

**Q6 节点注解块**
- **6A（推荐）**：body 顶部 ` ```vcsop-deck ` JSON 块（role/layout/rel/required/key/hint/example/notes）；实例化框架时写入；Builder/Deck 读取并剥离；parser 不变。
- 6B：用现有 `module/priority` 等字段映射。
- 6C：不改 todo 节点，元数据只存在 Builder 输出。

**Q7 Prompt 模板库/工作区**
- **7A（推荐）**：内容框架输出**不包含**；如需保留，作为 `attachments`（默认空，可在设置中开启）。
- 7B：保留在输出中（单独 `attachments` 段），默认开启。
- 7C：保留旧段（Common Implementation Specifications / Workspace）并标为 legacy。

**Q8 命名**
- **8A（推荐）**：沿用 `<文件基名>-<节点标题>-<ts>-Builder.md/.json`（v2 由 `schema/version` 区分）。
- 8B：改为 `-DeckFramework.md/.json`。
- 8C：保留 Builder + 新增 `-Deck.md/.json`。

**Q9 时序**
- **9A（推荐）**：先做 B1（Builder v2，纯 JS/页面，不改 server/构建），Mac 验证后再进入 D4。
- 9B：按原计划 D4 → D5 → B1 → Deck P0。
- 9C：B1 作为 P0 的一部分（D4/D5 之后）。

**建议回复格式**：`1A 2A 3A 4A 5A 6A 7A 8A 9A`（全部按推荐），或逐项修改。

## 8. 验收清单（实现后使用，Mac 未验证前不标通过）

| 编号 | 操作 | 预期 |
|---|---|---|
| R-BLD-01 | 选中单节点 → Builder-json | `schema=vcsop-builder/2`，`outline.schema=vcsop-outline/1`；无 `templates/workspace` 内容；含 brief/framework/style/readingMode；schema 校验通过 |
| R-BLD-02 | 3 层导图 → Builder-md | `# 题目 / ## 章 / ### 页 / - 要点`；标题/正文原样；`〔role/layout/rel/required〕` 正确；`<!-- src: uuid -->` 正确 |
| R-BLD-03 | md → Q7A 导入 → outline → md | 幂等；数量/文本/角色一致；占位不变成内容 |
| R-BLD-04 | 空正文节点 | `draft/EMPTY_BODY` 诊断；页面不崩溃；不伪造内容 |
| R-BLD-05 | 框架模板实例化（generic）→ 补充 → Builder | hint/example/role/layout/rel/key 来自注解；hint 不进入要点 |
| R-BLD-06 | 框架 variant（如 proposal） | 只保留 include 的章；页数预算与 slideBudget 校验 |
| R-BLD-07 | 数字/数据 | `deck-data` 数字在 source.text 中可找到；不在 → error；不杜撰 |
| R-BLD-08 | 多选节点 | 每选中节点为章；文件名 MultiBuilder；server 409 冲突不变 |
| R-BLD-09 | cancelled/optional | C 排除（诊断计数）；🔴 optional 进入附录/可选 |
| R-BLD-10 | 100/1000 节点 | 体积/耗时阈值；无模板内容；HistoryLog 预览/分页正常 |
| R-BLD-11 | 旧 v1 文件 | 仍可在 HistoryLog 预览；不迁移、不破坏 |
| R-BLD-12 | 打包/三宿主 | 不改 server/构建；`js/outline.js` 随项目复制（Obsidian/VS Code） |

## 9. 参考

- [VCSOP × pku_ppt_try 分层融合方案：Deck Studio](../../../../VCSOP-Deck分层集成方案.md)：L0–L7、outline v1、L2 编译、Q7A/8A/9A、P0–P5。
- [VCSOP Deck 框架模板说明](../../../../VCSOP-Deck框架模板说明.md)：4 套框架（generic/academic-research/paper-reading/book-reading）、`vcsop-framework/1`、骨架字段与实例化规则。
- [VCSOP-D3其余页面模块化验证](./VCSOP-D3其余页面模块化验证.md)：D3 已 Mac 通过（2026-12-18 22:31）。
- `README-MetadataLogic.md`：R/F/P、status、priority、mainline 的语义。
- 真实产物：`prompt/.historylog/A2-*-Builder.*`（见第 2.2 节）。
