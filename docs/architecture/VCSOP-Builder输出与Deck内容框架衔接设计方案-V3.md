# VCSOP Builder / Deck 输出设计方案（V3：内容框架与 LLM 指令块）

日期：2026-12-19 01:30。状态：**设计提案（未实现代码）**。
V1、V2 见 [V1](../archive/2026-12-pre-1.0/original/VCSOP-Builder输出与Deck内容框架衔接设计方案.md)、[V2](../archive/2026-12-pre-1.0/original/VCSOP-Builder输出与Deck内容框架衔接设计方案-V2.md)；**V3 以本文为准**（V2 的 brief/narrative/readingMode/slideBudget/vcsop-deck 块方案被你否定，见第 3 节）。

> **2026-12-19 03:03 更新**：Q0=F1、Q1=1C、Q2=2C-3、Q3=3C-S+P1、Q4=W1、Q7=7W1、Q8=8B、C1/F1 已确认；**A1 框架实例化为思维导图、B1 模板用途、G2 未选节点禁止生成** 已确认。Q5/Q6 的最终设计、框架交互和三阶段实施范围以 [VCSOP-Deck三阶段内容框架开发计划](../plans/deferred/VCSOP-Deck三阶段内容框架开发计划.md) 为准；本文“Library 默认全选”“固定全局 LLM 指令块”和“框架作为 Deck 规则”的提案均已废止。

## 0. 你的回复整理与我的更正

| 项 | 你的回复 | 本文处理 |
|---|---|---|
| Q1 | 1C（混合：深度定章/页/点，Type 修正角色） | 第 5 节，按 1C 设计 |
| Q2 | 2C（Module 汇总页），可放附录或独立专题章 | 第 6 节，给出“附录 / 专题章 / 两者可选”三种细化，待你选 |
| Q3 | 3C，并要求补充“进度报告：当前不足、下一步计划、总结与复盘页” | 第 7 节，给出 3C 的“树序不动”安全解释和汇总页方案，待你选 |
| Q4 | 暂不选：brief、narrative、readingMode、slideBudget、vcsop-deck 块全部剥离 | 第 2、4 节：**当前 Deck 输出只做“中性内容框架”**；这些放到以后的 Deck Studio 配置面板 |
| Q5 | 暂不选：模板/框架是“整体结构的约束与要求”，不是章节，模板本身不含内容 | 第 9 节：把 Library 模板、框架模板做成 **规则层**（规则不是章节） |
| Q6 | 6D：注释块=Type/Mainline/Priority/Status/Module/EstDays；要我设计“LLM 指令块” | 第 8 节，给出具体指令块设计与示例，待你选 |
| Q7 | 暂不选：Library 模板是“生成完整文档的通用要求”，工作区是“知识库”，必须相关 | 第 9 节，规则层 + 知识层，待你选 |
| Q8 | 8B：一个 Deck 按钮 → md + json 一对 | 第 11 节 |
| Q0（新） | 你对“Level/LevelOrder 不存在”提出强烈质疑 | 第 1 节：**我的说法不准确，你是对的；旧 Builder 确实有排序 bug** |

## 1. Level / LevelOrder 更正（我先认错）

### 1.1 事实（代码为准）

| 位置 | 代码 | 说明 |
|---|---|---|
| 节点基础信息面板 | `src/pages/main/panel.js:413-414`：`biLevel = getLevel(S.data, node.id, 0)`；`biLevelOrder = isRootNode ? 0 : getLevelOrder(...)+1` | **面板确实显示 Level、LevelOrder**，不能手改，只随画布操作变化（你的理解正确） |
| 树计算 | `src/pages/main/tree.js:176-187` | `getLevel`：根=0，子节点逐层 +1；`getLevelOrder`：在父节点 `children` 数组中的下标（0 基；面板对非根显示 +1） |
| v2 JSON 存储 | `js/parser.js` 的 `META_KEYS`：`type, priority, status, module, estDays, mainline, created` | **没有持久化 Level/LevelOrder 字段**；它们是“派生值”，不是文件里存的字段 |
| 节点创建 | `tree.js:31-33`：`id` 直接用 UUID（`node.id = nodeUuid`） | 同级顺序 = 父节点 `children` 数组顺序 |

**结论**：你说“节点基础信息里有 Level/LevelOrder”是对的；我说的“v2 节点没有这两个字段”只对“存储的 JSON 字段”成立，但**输出必须写出这两个值**（由树计算），我之前没有把它当成输出必填项，是我的错。

### 1.2 旧 Builder 的真实 Bug（已核对代码）

`src/pages/prompt-optimization/metadata.js:125-143` 的 `dfsSort`：

```js
var sortedChildren = node.children.slice().sort(function(a, b) {
  var aNum = parseInt((a.id || '').replace('n', ''), 10) || 0;
  var bNum = parseInt((b.id || '').replace('n', ''), 10) || 0;
  return aNum - bNum;   // “老兄弟排在前面”
});
```

- 这是为旧版 `n1, n2, n3` 数字 id 写的；**v2 起 id 是 UUID**（`tree.js:31`）。
- `parseInt('0352d514-7a5f-4e0d-...')` = `352`；不同 UUID 得到不同的“数字前缀”，同级节点**按 UUID 前缀数字排序**，**不是 `children` 数组顺序**。
- 旧 Builder 输出（`builder.js:93-108`）的 `nodes` 来自 `getRelevantNodesInOrder()` → `dfsSort`，是**扁平列表**，没有 `level/levelOrder/path/parentId`。
- 因此：**同级顺序可能错、层级关系无法从输出还原**。这不是设计取舍，是 bug。影响范围：Builder-md/json 的节点顺序；Optimization 卡片列表 `sortedNodes`（`metadata.js:339`）也走同一函数。

### 1.3 修复与保证

- **新 Deck 输出**：不使用 `dfsSort`；按 `children` 数组 DFS，写 `level`（0 基）、`levelOrder`（非根 1 基、根 0，与面板一致）、`parentId`、`path`（标题路径）。
- **旧 Builder 修复（需你选，Q0）**：`dfsSort` 去掉按 id 排序，直接 `children.forEach`（保持数组顺序）；这是正确性修复，不改变输出格式。
- 测试 R-DC-01：3 层树 + UUID 前缀故意打乱（如 `9...` 排在 `0...` 前），输出顺序必须与 `children` 数组一致；打乱后顺序也不变。
- 输出里写“结构契约”：LLM 必须按 `levelOrder` 顺序组织章节，**不得重排**（除非你选排序选项，见第 7 节）。

## 2. 你的工作流（我按你的意图重画）

你的描述，整理成三阶段：

```
阶段 A：Optimization →“Deck”按钮（本项目，现在做）
  思维导图（结构 + 元数据 + 正文）
  + 规则（Library 模板、框架模板）
  + 知识库（工作区文件）
        │  生成
        ▼
  Deck 内容框架（-Deck.md + -Deck.json）：给 LLM 的完整 prompt + 机器源包
        │  你交给任意大模型（带或不带工作区文件）
        ▼
  完整文档 / 脚本 / 报告（你的研究成果底稿，中性、不依赖受众）

阶段 B：Deck Studio 配置面板（以后，P0 阶段才做）
  底稿 + 配置（受众、意图、结果、叙事骨架、阅读模式、页数、视觉模板）
        │  生成
        ▼
  汇报用“中间脚本”（面向特定场合）

阶段 C：Deck Studio 编译
  中间脚本 → 校验 → 页面（PPT / 网页 PPT / 长页 / 卡片）
```

**关键修正（相对 V2）**：

| 内容 | V2（被你否定） | V3 |
|---|---|---|
| brief（受众/意图/结果） | 放进 Deck 输出 | **不在本阶段**；阶段 B 配置面板才需要 |
| narrative / readingMode / slideBudget | 放进 Deck 输出 | **不在本阶段**；阶段 B 才需要 |
| vcsop-deck 块（节点 body 写 JSON） | 节点 body 携带 | **不做**；不写节点 body，输出只在 historylog |
| Library 模板/工作区 | 默认不带 | **必须带**，作为“规则层/知识层”（第 9 节） |
| 产物定位 | 演示脚本 | **中性内容框架**，供 LLM 生成完整文档/脚本/报告 |

> 所以：本阶段的“Deck”不是“演示脚本生成器”，而是 **“把你的导图 + 规则 + 知识库，整理成一份能让 LLM 产出完整文档的框架文件”**。

## 3. “标签 / 备注 / 汇总页”到底是什么（我上次说得太含糊）

这些**都不是节点里的字段**，也不是新的节点类型，而是 **输出文档里的三种写法**：

| 名词 | 在输出里是什么 | 例子（md） | 在 json 里 |
|---|---|---|---|
| **标签** | 在条目/页标题旁的小标记，写元数据 | `### 现状分析 〔Status:O 进行中｜主线｜P2〕` | `node.tags: ["O","主线","P2"]` |
| **备注** | 条目下的“说明/风险/待补”，**不进入正文**，给 LLM 和人看 | `- 备注：预计 5 天；created=2026-12-10，已超期 4 天；来源 P1` | `node.notes: ["…"]` |
| **汇总页** | 由多个节点聚合出来的**新页面**，导图里不存在 | `### 进度总览：完成 3 / 进行中 4 / 待办 2；超期 2` | `summaryPages: [{type:"progress", sourceNodeIds:[...]}]` |

导图里没有“备注/汇总页”是正常的：**它们是输出层的东西**，由 Builder 计算生成，不改你的 todo 文件。

## 4. Deck 内容框架（本阶段产物）

### 4.1 定位与职责

- **md（`-Deck.md`）**：给人和 LLM 的完整指令与内容清单，可直接复制粘贴给大模型；可编辑（你可以在 md 里补“规则”或“说明”）。
- **json（`-Deck.json`）**：同一模型的机器包：结构树（含 Level/LevelOrder/parentId/path）、元数据、规则、知识库、汇总页、诊断；供 Deck Studio 读取/校验。
- **不生成内容、不杜撰**：Builder 只整理“要写什么 + 怎么写 + 证据在哪”，LLM 才填正文。
- 不包含：brief、narrative、readingMode、slideBudget、视觉模板（vcsop-dark 等）、`vcsop-deck` 块。

### 4.2 输入组成（顺序即优先级）

```
1. 结构层：树 + Level/LevelOrder/parentId/path（最高优先，不得重排）
2. 元数据层：type/mainline/priority/status/estDays/module/created（解释与标签、汇总）
3. 事实层：节点 body（正文）、journal（历史引用）
4. 规则层：Library 模板（生成要求）、框架模板（整体结构约束）
5. 知识层：工作区（文件清单/内容）
```

**冲突时**：结构 > 事实（源文） > 规则；规则与源文冲突 → 诊断，不让 LLM 改写源文。

### 4.3 md 的固定结构（章节编号，便于 LLM 引用）

| 节 | 内容 |
|---|---|
| 0 | 任务说明：用本框架 + 规则 + 知识库，生成一份完整文档/脚本/报告 |
| 1 | 输入与优先级（结构/元数据/事实/规则/知识库；冲突处理） |
| 2 | 结构契约：树清单（Level/LevelOrder/path）+ **元数据字典**（见 7.3） |
| 3 | 节点清单：按 `children` 顺序，每个节点写 `id/title/level/levelOrder/path/meta/body/journal` |
| 4 | 专题（Module）与汇总页：见第 6、7 节 |
| 5 | 输出格式：完整文档的章节约定、章节与节点对应、附录约定 |
| 6 | **LLM 指令块**：见第 8 节 |
| 7 | 规则：Library 模板 / 框架模板（全文或元数据，见第 9 节） |
| 8 | 知识库：工作区文件清单/内容（见第 9 节） |
| 9 | 禁止事项、质量检查、诊断（空正文、不一致、超期、超页数） |

### 4.4 json schema（vcsop-deck-framework/1，草案）

```json
{
  "schema": "vcsop-deck-framework/1",
  "kind": "vcsop-deck-framework",
  "version": 1,
  "source": { "file": "A2.md", "nodeIds": ["..."], "createdAt": "2026-12-19T01:30:00+08:00" },
  "structure": {
    "order": "children",
    "nodes": [
      { "id": "uuid", "title": "现状分析", "level": 1, "levelOrder": 2, "parentId": "uuid-root",
        "path": ["A2", "背景与问题", "现状分析"],
        "meta": { "type": "R", "priority": "2️⃣", "status": "O", "module": "性能", "estDays": "5", "mainline": "🟢", "created": "2026-12-10" },
        "body": "…", "journal": ["prompt/.historylog/…"] }
    ]
  },
  "modules": [ { "name": "性能", "nodeIds": ["..."], "pageId": "m1" } ],
  "summaryPages": [ { "id": "sp1", "type": "progress", "title": "进度总览", "sourceNodeIds": ["..."] } ],
  "rules": {
    "library": [ { "id": "PT-01", "title": "需求分析", "type": "Requirement", "version": "1.0.0", "content": "…" } ],
    "frameworks": [ { "id": "academic-research", "title": "学术研究", "content": "…规则文本…" } ]
  },
  "knowledgeBase": { "files": [ { "path": "data/todo/A.md", "size": 1234 } ], "contents": [] },
  "instructions": { "id": "default-v1", "text": "…" },
  "diagnostics": [ { "code": "EMPTY_BODY", "nodeId": "…", "message": "正文为空" } ]
}
```

> 结构信息（`level/levelOrder/parentId/path`）是**输出必填**，不是可选注释。

## 5. 结构映射（Q1=1C）

**规则：深度定章/页/点；Type 修正角色；顺序 = `children` 数组顺序；不按 Priority/Status/Mainline 重排。**

| 深度 | 默认角色 | Type 修正 |
|---|---|---|
| 0（根） | 题目 / 封面 | 不适用 |
| 1 | 章（R 或 F） | R=章；F=功能章；P=备注/不进正文（诊断） |
| 2 | 页/节 | R/F=页；P=备注/附录（若 P 有正文，可作“提示词页/附录”） |
| 3+ | 要点 | R/F=要点/子点；P=要点（若它是“给 AI 的提示词”则备注，见诊断） |
| 任意 | — | `status=C` 的节点排除，诊断计数；空正文诊断，不虚构 |

**输出字段**：`role`（title/section/page/point/note/appendix）、`level`、`levelOrder`、`path`。

**混合模式（1C）的诊断**：例如“深度 1 却是 P”“F 直接挂在根下”“P 在章层”，写诊断（不静默改）。

## 6. Module（Q2=2C，跨层级专题）

**默认：附录汇总页**（不改变树章序）：

- 每个 `module` 非空且不同的值，生成 **1 页“Module 汇总”**（或每 Module 1 页，看 Q2 选项）；
- 汇总页内容（由 Builder 提供骨架，LLM 填）：节点列表（按树序）、数量、Status 分布、Mainline 分布、超期数量、关键结论占位；
- 源节点只引用 `nodeId`，不复制正文（避免膨胀）；LLM 可回查节点清单。

**你的补充（“专题章”）：** 同一 Module 可以是一个贯穿多阶段、跨多个层级的专题。可选：
- 放在树章之后、附录之前，生成“专题：性能”一章（顺序：按 Module 首次出现的树序）；
- 不改原树章/页顺序，只新增专题章；诊断提示“内容可能重复”，LLM 指令要求去重。

**不虚构**：Module 汇总页的“结论”留 `{{待用户补充}}`，LLM 只能从节点正文提炼，不得编数字。

**待选（Q2 细化）**：
- 2C-1：仅附录汇总页（最安全，默认）；
- 2C-2：仅专题章（树章之后）；
- 2C-3：可配置（默认附录，可选专题章）；推荐 2C-3，默认不改变树序。

## 7. 工作流元数据（Q3=3C + 进度报告补充）

### 7.1 3C 的安全解释（需要你确认）

3C 在 V2 是“全部参与结构（会重排）”。你说“层级与顺序非常关键”，所以我建议 **3C-S（推荐）**：

- **树序不动**：章节/页/要点的顺序 = `children` 数组顺序；
- Priority/Mainline/Status/EstDays 用于：
  - **标签**（每章/页带 P/主线/状态）；
  - **汇总页**（进度总览、总结与复盘、Module 专题）；
  - **阅读顺序建议**（“优先看这 3 项”，不改物理顺序）；
  - **诊断/风险**（超期、进行中过多、支线过多）；
- 如果你确实想“同层按 Priority 重排”，选 3C-R（需要每层排序规则：Priority 相同 → 原顺序；Mainline 是否参与？）。

### 7.2 进度报告补充页（你的新要求）

针对“当前研究不足、下一步计划、总结与复盘”，生成**追加页**（不改树序，放在附录之前）：

| 页面 | 内容（LLM 填，Builder 提供骨架） | 来源 |
|---|---|---|
| **进度总览** | 总数、完成/进行中/待办/取消、主线占比、超期数 | Status、Mainline、Priority、EstDays |
| **总结与复盘** | 当前进展（D 节点）、**当前不足/风险**（U/O 节点、超期、支线）、**下一步研究计划**（N 节点按 Priority 排序）、所需资源/问题 | Status + Priority + Mainline + EstDays + Module |
| **Module 专题汇总**（若启用） | 每个 Module 的跨层节点聚合 | Module |

**逾期计算**：`created + estDays`（天）→ 预期完成日；与当前日期比较，超期天数进备注。缺 `created` → 不计算，提示“无法判断超期”，不虚构。

**待选（Q3 补充页数量）**：
- P1（推荐）：2 页（进度总览、总结与复盘）；
- P2：4 页（进度总览、已完成、进行中/下一步、风险与超期）；
- P3：仅 1 页（下一步计划）；
- P4：不生成，只做标签/诊断。

### 7.3 元数据字典（写进 md/json，LLM 可读）

| 字段 | 值 | 含义 | 对输出的影响 |
|---|---|---|---|
| type | R / F / P | Requirement=需求/目标/任务；Feature=功能拆解；Prompt=给 AI 的提示词 | 角色修正；P 默认备注/附录 |
| mainline | 🟢 / 🔴 | 主线 / 支线 | 主线优先；🔴 可进附录/风险区 |
| priority | 1️⃣–5️⃣ | 优先级 | 标签；总结页“下一步”按它排序；不重排树 |
| status | N / O / D / U / C | 新建 / 进行中 / 完成 / 更新 / 取消 | 进度页；C 排除；U=变更 |
| estDays | 数字（天） | 预计完成天数 | 逾期计算；缺 created 不算 |
| module | 文本 | 跨层级主题 | 专题/附录汇总；不改树序 |
| created | 日期 | 创建日期 | 逾期计算的起点 |
| level / levelOrder | 数字 | 深度 / 同级序号 | 结构顺序（最高优先） |

## 8. LLM 指令块（Q6=6D，具体设计）

### 8.1 放哪里

- md 的 `## 6. 指令`（全局，**不是节点**）；
- json 的 `instructions`；
- 指令块是“规则”，LLM 不能把它当内容。

### 8.2 指令块包含的 10 部分

| 部分 | 内容 |
|---|---|
| 1 角色与任务 | 你是研究/报告写作助手；基于本框架生成一份完整文档/脚本/报告；不要改结构 |
| 2 输入与优先级 | 结构 > 事实 > 规则；规则冲突写诊断；不得用规则覆盖源文事实 |
| 3 结构契约 | 按 `levelOrder` 组织；根=题目；1=章；2=页；3+=要点；不得新增/删除章页（除非“待补”）；不重排 |
| 4 元数据字典 | 第 7.3 节（Type/Mainline/Priority/Status/EstDays/Module 的含义与用法） |
| 5 R/F/P 语义 | R=需求/目标；F=功能拆解；P=提示词/说明，默认备注；P 的“给 AI 的提示词”不进入正文 |
| 6 Module/汇总规则 | Module 附录/专题；状态汇总；C 排除；去重 |
| 7 输出格式 | 完整文档 Markdown：`# 题目 / ## 章 / ### 页 / #### 要点`；每个要点带来源 nodeId；附录；标题层级固定 |
| 8 禁止事项 | 不虚构数字/事实；数字只能来自 body/journal/知识库；未知写 `{{待补}}`；不改节点顺序；不删 C 节点以外内容；不把规则当内容 |
| 9 质量检查 | 每页 3–5 要点；标题 4–12 字；正文 30–60 字；要点必须能回查来源；空正文标“待补” |
| 10 诊断 | 缺来源、空正文、P 在章层、超期、超页数 → 在文末“待补/诊断”列出，不硬编 |

### 8.3 示例（节选，完整版约 60 行，实现时放 `js/deck-instructions.js`）

```markdown
## 6. 指令（LLM 必须遵守）

### 6.1 角色与任务
你是研究/报告写作助手。请基于本框架的“结构清单 + 节点正文 + 规则 + 知识库”，
生成一份完整文档/脚本/报告。你不改变章节结构，只补充内容。

### 6.2 优先级
结构（Level/LevelOrder） > 节点正文（事实） > 规则（Library/框架模板）。
规则与源文冲突：保留源文，在“诊断”说明，不要改写事实。

### 6.3 结构契约
- 章节 = 深度 1；页/节 = 深度 2；要点 = 深度 3+；顺序严格按 levelOrder，不得重排。
- 根节点 = 题目/封面；P（提示词）默认放在“备注/附录”，不进入正文。
- 不得新增/删除章页；内容不足写“{{待补}}”，不要虚构。

### 6.4 元数据语义
- R=需求/目标/任务；F=功能拆解；P=给 AI 的提示词（备注/附录）。
- Mainline 🟢主线优先；🔴支线进附录/风险区。
- Priority 1–5 表示优先级；只用于“下一步”排序与阅读顺序建议，不改树序。
- Status：N新建、O进行中、D完成、U更新、C取消（C 不进入正文）。
- EstDays：预计天数；created+estDays < 今天 = 超期，写入备注。
- Module：跨层主题，用于专题/附录；不改树序。

### 6.5 输出格式
完整文档 Markdown：
# 题目
## 章（按节点顺序）
### 页（按节点顺序）
- 要点：标题：正文（30–60 字）〔来源：nodeId〕
## 附录（Module 汇总、进度总览、总结与复盘）
### 6.6 禁止事项
不虚构数字/事实；数字只能来自节点正文、journal、知识库；未知写 {{待补}}；
不改变章节数/顺序；不删除节点；不把“规则”当内容。
### 6.7 质量检查
每页 3–5 要点；标题 4–12 字；每条要点可回查来源；空正文标“待补”。
### 6.8 待补与诊断
缺来源、空正文、P 在章层、超期、超页数：在文末“待补/诊断”列出，不硬编。
```

### 8.4 待选（Q6）

- **6D1（推荐）**：单一全局指令块（上面 10 部分）；
- 6D2：全局指令块 + **每章前置“章摘要”**（章内节点数、状态分布、主线、Module、风险），更精确但更长；
- 6D3：指令块做成**可编辑模板**（项目内 `templates/llm-instructions.md`，首次生成时复制到输出；以后你改模板即可），灵活但多一个维护点；
- 6D4：6D2 + 6D3。

## 9. 规则层与知识层（Q5/Q7，你的“必须相关”）

### 9.1 三层不要混

| 层 | 内容 | 来源 | 进入输出 | 不是 |
|---|---|---|---|---|
| **规则层** | 生成要求/整体结构约束 | Library 模板（MD 全文）、框架模板（MD 全文） | `## 7. 规则` | **不是章节，不是内容** |
| **知识层** | 知识库文件 | 工作区（勾选文件/文件夹） | `## 8. 知识库` | **不是事实正文**；LLM 可引用，须标来源 |
| **事实层** | 节点正文、journal | 导图 | `## 3. 节点清单` | 不虚构 |

- **Library 模板**：14 个“AI 编码提示词模板”（需求分析/功能设计/架构设计/…/格式化输出）→ 作为“AI 生成完整文档的通用要求”，**不是章节**。可全选或选一部分，全文附在规则层；LLM 必须按规则写，但规则**不含具体内容**。
- **框架模板**（generic/academic-research/paper-reading/book-reading）→ 作为“整体结构的约束与要求”（如学术研究的“背景-方法-结果-结论”规则），**不是章节**；你的导图结构仍优先；冲突诊断。
- **工作区**：文件清单（路径、大小、勾选状态）+ 可选内容；是知识库。**注意：LLM 不能访问你的本地文件**，只给路径没有内容，AI 读不到；所以有“清单 / 清单+内容 / 清单+摘要”三种（Q7 选）。

### 9.2 规则块的写法（md）

```markdown
## 7. 规则（必须遵守，不是内容）

### 规则组 1：需求分析模板（Library id=PT-01，类型=Requirement，版本=1.0.0）
> 以下为“生成要求”，不是文档内容；按它写，但不得虚构事实。
（模板 MD 全文）

### 规则组 2：学术研究框架（框架 id=academic-research）
> 以下为“整体结构约束”，与节点树冲突时以节点树为准，并写诊断。
（框架 MD 全文）
```

### 9.3 json 中

`rules.library[]` / `rules.frameworks[]`：id、title、type、version、content；`knowledgeBase.files[]` / `contents[]`。

### 9.4 体积与安全

- 默认：Library 模板仅**选中**的（默认全选？见 Q5）；框架模板默认无，可选；
- 工作区：默认“清单”，内容为可选（上限：单文件 1 MB、总 8 MB，超出拒绝并提示只选必要文件；输出 >2 MB 警告）；
- 不写系统临时目录；不进 todo；输出只在 `prompt/.historylog/`（与 Builder 相同）。

### 9.5 待选（Q5/Q7；其中 Q7 已确认）

**Q5 规则范围（已由三阶段计划修订）**：
- Library 模板默认**不选**；框架模板默认**不选**；两者均可多选、可排序。
- 不提供默认全选或批量加入 Deck；用户仍可逐项明确选择多个规则。
- 主 LLM 指令必须来自 Library 中一份明确标记的模板；具体字段与交互见 [三阶段开发计划 §5](../plans/deferred/VCSOP-Deck三阶段内容框架开发计划.md#5-library-模板主-llm-指令与补充规则)。

**Q7 知识库（已确认 7W1）**：
- 7W1：**文件清单**（路径/大小）+ 提示“请把文件内容一并上传给 LLM”；不把本地文件内容写进输出（体积小、安全）；
- 7W2：清单 + **勾选文件全文**（体积大，限额，警告）；
- 7W3：清单 + **前 N 行摘要**（每文件前 50 行）；
- 7W4：仅清单。

## 10. 文件命名 / 按钮（Q8=8B）

- **1 个按钮“Deck”**（`#deckBtn`，放在旧 Builder-md/json 旁）；
- 单节点：`<文件基名>-<节点标题>-<YYYYMMDDHHMMSS>-Deck.md` / `.json`；
- 多选/未选：`<文件基名>-<YYYYMMDDHHMMSS>-MultiDeck.md` / `.json`；
- 服务端 409 冲突不覆盖、不 +1；md/json 同秒两条；Toast 冲突文案同 Builder；
- 不改 server / 构建 / parser / 旧 Builder（Q0 的 `dfsSort` 修复除外）。

## 11. 待选总表（请按编号回复）

| 编号 | 选项 | 推荐 |
|---|---|---|
| **Q0** Level 修复 | F1：修复旧 `dfsSort`（去掉 UUID 前缀排序，保持 children 顺序）+ 新 Deck 显式写 depth/order/path/parentId + 测试 | **已确认 F1** |
| Q1 映射 | 1C：深度定结构，Type 修正，P 备注/附录 | **已确认 1C** |
| **Q2** Module | 2C-3：可配置，默认附录，可选专题章 | **已确认 2C-3** |
| **Q3a** 3C 语义 | 3C-S：树序不动，Priority 只做建议/排序说明/汇总 | **已确认 3C-S** |
| **Q3b** 补充页 | P1：进度总览 + 总结与复盘 | **已确认 P1** |
| **Q4** 工作流 | W1：按三阶段；Deck 输出是中性内容框架，brief 等以后 Deck Studio | **已确认 W1** |
| **Q5** 规则层 | Library/框架默认无选择，均可多选；主指令来自 Library；其余字段待最终确认 | 见三阶段计划 §8 |
| **Q6** 指令块 | 主指令必须是 Library 模板；具体角色与优先级待最终确认 | 见三阶段计划 §5/§8 |
| **Q7** 知识库 | 7W1：清单+提示上传 | **已确认 7W1** |
| **Q8** 文件 | 8B：1 个 Deck 按钮 → md+json 一对 | **已确认 8B** |

**已确认组合**：`F1 1C 2C-3 3C-S+P1 W1 7W1 8B`；剩余实现前确认项见 [三阶段开发计划 §8](../plans/deferred/VCSOP-Deck三阶段内容框架开发计划.md#8-待最终确认的设计契约)。

## 12. 验证清单（实现后；Mac 验证前不宣称通过）

| 编号 | 检查 |
|---|---|
| R-DC-01 | 3 层树、UUID 前缀乱序：输出顺序 = children 顺序；level/levelOrder/path/parentId 正确 |
| R-DC-02 | 根/章/页/要点角色（1C）；P 进备注/附录；不一致诊断 |
| R-DC-03 | Module 汇总页（附录/专题）只引用源节点；无 Module 时不生成；不改树序 |
| R-DC-04 | Status N/O/D/U/C、Mainline、Priority、EstDays（created+estDays 逾期）正确；C 排除 |
| R-DC-05 | 进度总览、总结与复盘页的计数与节点一致；缺 created 不编造 |
| R-DC-06 | 指令块 10 部分齐全；无 brief/narrative/readingMode/slideBudget；无 vcsop-deck 块写入节点 |
| R-DC-07 | Library 模板全文/选择生效；框架模板可选；规则不成为章节 |
| R-DC-08 | 工作区清单/内容/摘要按 Q7；体积限制、警告、拒绝 |
| R-DC-09 | 命名 `-Deck.md/.json`、`-MultiDeck.md/.json`；同秒冲突 409 不覆盖；HistoryLog 可见 |
| R-DC-10 | 旧 Builder 输出不变（除 Q0 修复）；parser/todo 格式不变；`npm test` 通过 |
| R-DC-11 | 静态检查（JS/CSS/HTML）；无外部脚本/字体；不写系统临时目录 |

## 13. 实现方式与排期（未开始）

- 新增：`js/deck-framework.js`（UMD 纯逻辑：结构遍历、映射、规则块、指令块、md/json 生成、schema 校验）、`src/pages/prompt-optimization/deckOutput.js`（页面：读取树/选择/模板/工作区、保存 HistoryLog、Toast/409）、`test/deck-framework.test.js`（fixtures 在 `tmp/`）；HTML 加 Deck 按钮与设置；Q0 的 `dfsSort` 修复；`npm test` 加入。
- 顺序：**B1 Deck 输出 → Mac 验证 → D4 → D5 → Deck Studio P0**（你的要求：先完成本功能，再做 D 阶段剩余）。
- 估算：2–4 天（含测试/反馈轮次），不含 Deck Studio。
- 不 commit、不发布；未确认前不改代码。

## 14. 参考

- [VCSOP × pku_ppt_try 分层融合方案：Deck Studio](../archive/2026-12-pre-1.0/original/VCSOP-Deck分层集成方案.md)（L2/L3、P0–P5）。
- [VCSOP Deck 框架模板说明](../reference/VCSOP-Deck框架模板说明.md)（4 套框架；本阶段只作“规则层”，不作章节）。
- `src/pages/prompt-optimization/builder.js`、`metadata.js`（dfsSort）、`template.js`、`workspace.js`；`src/pages/main/tree.js`（getLevel/getLevelOrder）、`panel.js`（biLevel/biLevelOrder）。
- [VCSOP-D3其余页面模块化验证](../archive/2026-12-pre-1.0/original/VCSOP-D3其余页面模块化验证.md)（D3 已通过）。
