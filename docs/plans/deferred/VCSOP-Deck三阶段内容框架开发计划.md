# Deck 三阶段内容框架开发计划

> **状态：决策已全部确认；B1、布局A/C整子树及Obsidian手动启动维护已实现。2026-12-22 Windows本机开发根为 `D:\github-code\vcsop\VibeCodingSOP`，Node26.15.1下真实十文件自动回归133/133、fail0、退出码0，Vite构建退出0；1.0.22 VSIX记录保留为历史。Mac当前源码V-01～V-05与R-A/H仍待验收，尚未宣称B1通过。** 历史路线与证据见 [当前状态与后续开发路线](../../archive/2026-12-pre-1.0/original/VCSOP-当前状态与后续开发路线.md)，当前状态以 AGENTS.md 与 docs/MAINTENANCE.md 为准；界面按 [VCSOP-Deck内容框架验证](../../archive/2026-12-pre-1.0/original/VCSOP-Deck内容框架验证.md)，全部通过后才进入D4/D5。A1将框架改为思维导图画布入口；B1为Library新增用途字段；G2要求未选节点禁止生成Deck。D/E/G3因A1自动取消。V3中关于规则默认全选、固定全局LLM指令块、框架作为Deck规则的部分均以本计划为准。C节点整子树排除已由用户确认并实施。
>
> **2026-12-23 规划变更（讨论稿，待确认）：** 项目为 1.0、无旧用户，运行数据与日志可整体重置，不再考虑历史兼容。新增本文件第 25 节“1.0 终极架构与开发顺序”，**代码结构整理（P1）前移为 Deck 修复之前**；单一 `library/` 按用途分 `llm-instructions/rules/general/snippets`（命名选项见诊断 10.3a）、宿主入口迁 `hosts/`、“归档/交付包分离”（`historylog/` → `exports/`）、`backups/` 归位，根 md、`tmp/`、`logs/` 原地不动。Module 专题片段化（P2b，含前端界面与模板 Demo）见第 25.4b 节与诊断 10.3a–10.5。依据见 [规则选择与交付产物诊断](../../archive/2026-12-pre-1.0/original/VCSOP-Deck规则选择与交付产物诊断.md) 第 8、9、10 节。确认前不实施、不清理数据。

**目标：** 在不改变 todo v2、parser、旧 Builder-md/json 的前提下，新增“从框架新建导图”，并让 Optimization 的 Deck 按钮生成一对可交给任意大模型使用的“中性内容框架包”；后续再由 Deck Studio 将完整底稿转换为面向具体场合的汇报脚本，最后编译为 PPT 或网页等最终产物。

**架构：** 全流程严格分为三个阶段。阶段 A 只整理导图结构、节点事实、元数据、显式选择的规则和知识库清单；阶段 B 才引入受众、意图、叙事、阅读密度和页数；阶段 C 才引入具体视觉主题、版式和输出格式。每一阶段有自己的数据真源，后一步不得静默改写前一步的结构或事实。

**技术栈：** 原生 HTML/CSS/JavaScript、ES modules、Node 内置模块、`js/parser.js` UMD、local HistoryLog；不增加外部依赖，不调用 LLM API，不引入数据库。

**范围：** 本计划位于项目根目录。B1 包含：框架实例化、Library 用途字段、Deck 规则来源、内容框架包、成对 HistoryLog 保存、测试与构建资产复制；这些属于 Deck 功能依赖，不等于提前做 D4。当前不 commit、不发布；验证产物只写 `./tmp/`；B1 完成并经 Mac 验证后，才进入 D4/D5。

---

## 1. 已确认的决策

| 编号 | 决策 | 实施含义 |
|---|---|---|
| 旧 Builder | 保留 1B | `Builder-md` / `Builder-json` 保持原有“Prompt 包”定位；Deck 是独立按钮和独立产物 |
| Q0 | F1 | 修复旧 `dfsSort` 的 UUID 排序 bug；旧 Builder 和新 Deck 都按 `children` 数组顺序遍历 |
| Q1 | 1C | 深度决定章/页/要点，R/F/P 修正角色；P 默认作为备注/附录语义；不一致写诊断 |
| Q2 | 2C-3 | Module 可作为附录汇总，也可作为专题章；默认附录，按需切换；不改变原树顺序 |
| Q3a | 3C-S | Priority/Mainline/Status/EstDays 用于标签、汇总、风险与阅读建议；不重排树 |
| Q3b | P1 | 生成“进度总览”和“总结与复盘”两类追加页 |
| Q4 | W1 | 严格执行本文定义的三阶段；brief 等汇报配置不进入当前 Deck 输出 |
| Q5 | 用户修订 | Library 规则默认不选，可多选、按顺序；不允许默认全选；框架不再作为 Deck 规则 |
| Q7 | 7W1 | 工作区输出文件清单与“请一并上传实际文件”的提示，不内嵌本地文件全文 |
| Q8 | 8B | 一个 Deck 按钮，同时生成 `-Deck.md` 与 `-Deck.json` 一对文件 |
| C1 | 已确认 | 新增一份可编辑的内置 Library 模板“内容框架→完整底稿”，用途=`llmInstruction`，不自动选中 |
| F1 | 已确认 | 新增 HistoryLog 成对保存接口：预检两个文件名与 bundleId，staging + 回滚，杜绝半对文件 |
| A | A1 已确认 | 框架改为思维导图画布框架：新建 todo 导图，节点=任务；Deck 输出不引用框架，D/E/G3 取消 |
| B | B1 已确认 | Library 顶层 `promptTemplateDeckRole`：general/llmInstruction/rule；旧模板缺省 general；每次 Deck 恰好 1 个主指令；规则可多选 |
| G | G2 已确认 | 未选中任何节点禁止生成 Deck；至少选 1 个节点，输出其完整子树，祖先仅作路径上下文 |
| UI | 已确认 | 界面C：文件面板“从框架新建”；类型C：根 R、其余继承；正文A：hint/example + 根质量检查；命名A：可编辑文件名、不覆盖、不自动加序号 |
| 管理 | M2 已确认 | 文件面板“框架管理”只读弹窗；不新增写盘/导入；外部编辑器修改源文件 |
| 打包 | 已确认 | VS Code 与 Obsidian 包都必须包含 Library 配置/库/模板文件与 frameworks 全部资产；B1 增加构建/打包验收 |

### 1.1 Level 与 LevelOrder 的强制结构契约

节点基础信息面板显示的 `Level` 和 `LevelOrder` 是真实且关键的派生信息：

- `Level`：根节点为 0，由 `getLevel(S.data, node.id, 0)` 从父子关系计算。
- `LevelOrder`：同一父节点的 `children` 数组顺序；根显示 0，其他节点在面板显示 1 基序号。
- 它们不写入 vcsop v2 的 `meta`，但**必须写入 Deck 内容框架输出**，以保障结构可以完整还原。
- Deck 结构遍历不得按 UUID、标题、Priority、Status 或 Mainline 重排。

已核对的旧 Builder 缺陷：`src/pages/prompt-optimization/metadata.js` 的 `dfsSort()` 对 UUID 执行 `parseInt()` 后排序，可能打乱同级节点。F1 修复为保留 `children` 原始顺序；旧输出格式不变，只修正顺序。

---

## 2. 三阶段总架构（W1，严格执行）

```text
阶段 A：内容框架（本轮先实现）
  「从框架新建导图」→ 新建 todo 任务框架 → 用户在画布完成
  Optimization 的 Deck 按钮
  导图结构 + 节点正文/Journal + 元数据
  + 主 LLM 指令模板 + 补充规则模板 + 工作区文件清单
      ↓
  -Deck.md + -Deck.json（中性内容框架包）
      ↓ 由用户交给任意大模型，并按需要附上工作区实际文件
  完整文档 / 完整研究底稿 / 完整脚本 / 完整报告

阶段 B：汇报中间脚本（Deck Studio，以后实现）
  完整底稿 + 场景配置
  （受众、意图、希望得到的结果、叙事顺序、阅读密度、时长/页数）
      ↓
  面向某一次汇报或阅读场景的中间脚本

阶段 C：最终产物编译（Deck Studio，以后实现）
  中间脚本 + 视觉/渲染选择
  （主题、版式能力、输出目标）
      ↓
  网页 PPT / PPTX / PDF / 长页 / 卡片等最终产物
```

### 2.1 三阶段的边界

| 对象 | 阶段 A | 阶段 B | 阶段 C |
|---|---|---|---|
| 思维导图树、Level、LevelOrder、正文、Journal | 真源；原样整理 | 只能引用 | 只能引用 |
| Type/Mainline/Priority/Status/Module/EstDays | 标签、诊断、汇总页 | 可组织成汇报叙事 | 只用于展示/筛选 |
| 完整研究底稿 | 不生成，只提供生成它的框架 | 输入 | 输入 |
| 受众、意图、核心结论、交付场景 | 不出现 | 配置项 | 只读使用 |
| narrative、readingMode、slideBudget | 不出现 | 配置项 | 只读使用 |
| 视觉模板、字体、配色、具体 layout | 不出现 | 可记录目标约束 | 选择与实现 |
| Library 规则 | 显式选择并做快照 | 作为来源可回查 | 不改写 |
| 框架资产 | 只在新建导图时使用，不进入 Deck | 不选择框架规则 | 不适用 |

### 2.2 阶段 A 的名称与文件名

界面继续用简洁的 **Deck** 按钮；产物的真实定位是“Deck 内容框架包”，而不是 PPT 或演示稿。

- 单节点：`<文件基名>-<节点标题>-<YYYYMMDDHHMMSS>-Deck.md` 与 `.json`。
- 多选：`<文件基名>-<YYYYMMDDHHMMSS>-MultiDeck.md` 与 `.json`。
- **未选中节点：按 G2 禁止生成**，不生成 `MultiDeck`，不默认整树。
- 建议 JSON schema：`vcsop-content-framework/1`，`kind: "vcsop-content-framework"`。它避免与阶段 B 的汇报脚本、阶段 C 的编译 Deck 混淆。
- 两个文件共享 `bundleId`、`createdAt`、`sourceHash`、对方文件名和相同输入快照。

---

## 3. 阶段 A 的输入、真源与冲突规则

### 3.1 五层输入

| 层 | 输入 | 作用 | 是否可改变其他层 |
|---|---|---|---|
| 结构层 | 根节点、父子关系、`children`、Level、LevelOrder、path | 固定最终文档的逻辑顺序 | 否 |
| 事实层 | 节点正文、Journal、被显式引用的知识文件 | 提供可写入内容的事实、数字、引用 | 否 |
| 元数据层 | Type、Mainline、Priority、Status、Module、EstDays、created | 提供角色、状态、专题、风险和汇总依据 | 不改变结构 |
| 规则层 | 主 LLM 指令模板、Library 补充规则 | 约束大模型如何写完整底稿 | 不覆盖结构或事实 |
| 知识层 | 工作区文件清单 | 告诉用户应随 Deck 文件一并交给大模型的资料范围 | 不覆盖前四层 |

### 3.2 固定优先级

1. 结构层（不可变）。
2. 事实层（不可被模板改写）。
3. 元数据层（只用于解释、汇总、风险和角色）。
4. 主 LLM 指令模板（每次恰好 1 个）。
5. Library 补充规则（0..N，按用户手动顺序）。
6. 工作区知识层（可引用资料，不是规则）。

规则要求的事实或证据在节点/知识库中缺失时，保留 `{{待补}}` 并记录来源；不自动新增节点、章节或事实。Library 规则之间无法机械判断的语义冲突会保留来源并写入诊断，不伪造“已解决”的结论。

### 3.3 选中范围（G2 已确认）

- **没有选中节点：禁止生成**，按钮给出 Toast 提示“请先在画布选中至少一个节点”，不落盘任何文件。
- 选中一个或多个节点：输出每个选中节点及其完整子树；保证路径连续所需的祖先只作为结构上下文，不把祖先的全部子孙一并带入。
- 多选分支按整棵树 DFS 的原顺序合并；重复祖先/重叠子树只出现一次，以最上层选中节点为准。
- 单节点输出使用 `-Deck`，多选输出使用 `-MultiDeck`；选中根节点时输出根节点整树（这属于“明确选中根”，不是未选中）。
- 旧 Builder 的范围与选择逻辑保持不变，Deck 使用独立范围逻辑。

这个规则替换旧 Builder 中“卡片勾选的祖先/子孙影响输出”的不透明逻辑。旧 Builder 不改；Deck 使用独立范围逻辑。

---

## 4. 阶段 A 的 Deck 内容框架包

### 4.1 `-Deck.json`：机器真源

JSON 是同一批输入的完整机器快照，后续 Deck Studio 默认读取它。核心结构如下：

```json
{
  "schema": "vcsop-content-framework/1",
  "kind": "vcsop-content-framework",
  "version": 1,
  "bundle": {
    "id": "deck-...",
    "createdAt": "...",
    "mdFile": "...-Deck.md",
    "jsonFile": "...-Deck.json",
    "sourceHash": "sha256-..."
  },
  "contract": {
    "structureImmutable": true,
    "factsImmutable": true,
    "treeOrder": "children",
    "priority": ["structure", "facts", "metadata", "instruction", "libraryRules", "knowledge"]
  },
  "structure": {
    "nodes": [
      {
        "id": "uuid",
        "title": "节点标题",
        "level": 2,
        "levelOrder": 1,
        "parentId": "uuid-parent",
        "path": ["根", "第一章", "本节点"],
        "role": "page",
        "meta": {"type":"F", "priority":"2️⃣", "status":"O", "module":"…", "estDays":"5", "mainline":"🟢", "created":"…"},
        "body": "节点正文",
        "journal": ["prompt/.historylog/..."]
      }
    ]
  },
  "instructions": { "primary": { "ref": {}, "content": "主 LLM 指令模板全文快照" } },
  "rules": { "library": [] },
  "knowledgeBase": { "mode": "file-list", "files": [] },
  "summaries": [],
  "diagnostics": []
}
```

### 4.2 `-Deck.md`：同一快照的人读 / LLM 投影

MD 不会另起一套内容真源。它由 JSON 的同一快照渲染，供用户复制到大模型：

1. 任务说明与机器结构契约。
2. 结构清单（Level、LevelOrder、path、parentId、角色）。
3. 节点正文、Journal、元数据和来源。
4. 唯一主 LLM 指令模板的来源信息和全文。
5. Library 补充规则的来源信息和全文（按选择顺序）。
6. 工作区文件清单与“请一并上传相应文件”的提示。
7. Module 专题、进度总览、总结与复盘。
8. 待补、规则冲突、空正文、逾期等诊断。

**阶段 A 边界：** 不出现框架字段、框架规则、brief、受众、意图、叙事、阅读密度、页数预算、视觉模板、slideRole/layout/rel，也不写 `vcsop-deck` 节点块。框架只在新建 todo 时使用。

如果以后允许编辑 MD，必须提供“导入为新的 JSON 快照”的显式动作。阶段 B 默认只读取 JSON，避免用户手改 MD 后和 JSON 脱节。

### 4.3 `md + json` 成对保存

用户选择 8B 后，两个文件是一个逻辑产物。现有单文件 `/api/prompt/historylog` 不足以保证成对成功，因此 B1 应新增小范围接口：

```text
POST /api/prompt/historylog/pair
```

接口行为：

1. 只接收恰好一个 `.md` 与一个 `.json`，两者必须拥有同一 `bundleId`。
2. 写入前验证名称、扩展名、内容大小、`bundleId`、两者均不存在。
3. 若任一同秒文件名冲突，整体返回 409；不写入任何一个文件，不自动 `+1`。
4. 使用 staging + 回滚写入；第二份失败时删除本请求已写入的第一份。发生不可回滚的文件系统错误时记录 server 日志并返回明确错误。
5. 成功后才向父页面发送一次 `UPDATE_JOURNAL`；journal 只写 MD 主文件，MD 内指向 JSON 同伴。**（2026-12-23 待确认修订：诊断 D3 推荐 A——保存成功后同时登记 md 与 json 两条相对路径，v2 journal 数组本身支持；详见诊断第 4 节③与 8.8。）**
6. 旧 Builder 继续走原单文件接口，行为完全不变。

---

## 5. Library 模板：主 LLM 指令与补充规则

### 5.1 B1：Deck 用途字段（已确认）

**已确认方案：** 每条模板新增顶层 `promptTemplateDeckRole`；旧模板缺字段视为 `general`；每次 Deck 恰好选 1 个 `llmInstruction`，`rule` 可 0..N 个、按手动顺序。不自动猜测，不批量迁移。

为什么需要新增 Deck 用途字段

当前 `promptTemplateType` 表示“需求分析、开发实施、格式化输出”等业务分组；标签、作用域、模型也只是检索/适用范围信息。它们不能可靠表达“这份模板在 Deck 内容框架里扮演什么角色”。

因此，每条模板新增可选顶层字段：

```json
"promptTemplateDeckRole": "general | llmInstruction | rule"
```

| 值 | 界面名称 | 阶段 A 用途 | 选择规则 |
|---|---|---|---|
| `general` | 一般模板 | 仅供现有 Library / Builder 使用 | 不进入 Deck |
| `llmInstruction` | LLM 指令模板 | 规定大模型要生成什么完整底稿、以何种格式生成 | 每次 Deck 必须且只能选 1 个 |
| `rule` | 规则模板 | 补充研究方法、写作规范、引用、质量和格式要求 | 可选 0 项或多项，按手动顺序 |

旧模板没有该字段时，按 `general` 处理；不自动猜测，不批量迁移。导入新模板默认也是 `general`。模板禁用、删除、角色变化或正文无法读取时，Deck 生成前校验并给出 Toast/诊断。Library 编辑弹窗保存时必须显式保留/写入此字段（当前 `modal.js` 保存时重建模板对象，不能只改 HTML）。

### 5.2 主 LLM 指令模板（Q6 的核心）

用户已明确：**“指令文件必须是 Library 模板库中的一个模板。”** 因此不再生成与模板竞争的固定全局 LLM 指令块。

系统只生成一段不可变的“结构/事实数据契约”（例如“不得重排、不得伪造来源”），它是机器约束，不是主任务提示词。主任务、角色、成品形态、写作要求、最终输出格式必须来自用户明确选择的一条 `llmInstruction` 模板。

推荐的指令模板正文应包含：

| 部分 | 由模板规定的内容 |
|---|---|
| 角色 | 研究、报告、论文、方案或其他写作角色 |
| 任务 | 用 Deck 内容框架生成什么完整底稿 |
| 输入使用规则 | 如何使用结构、正文、Journal、元数据、规则和知识库 |
| 成品结构 | 完整文档应如何组织标题、章节、附录、来源 |
| R/F/P 语义 | 如何把目标、功能、提示词写成完整文档 |
| Module / 进度规则 | 如何生成专题、进度、复盘、下一步计划 |
| 来源与事实 | 数字、引用、结论如何溯源；缺失内容如何标 `{{待补}}` |
| 质量检查 | 覆盖项、逻辑完整性、可追溯性、待补项 |
| 禁止事项 | 不重排、不杜撰、不把规则当作事实正文 |

模板正文可由用户在 Library 自己维护。系统将它的完整 MD 原文、ID、版本、类型、标签、路径和选择顺序做快照写入 md/json，保证历史 HistoryLog 可复现。

### 5.3 Library 规则模板（Q5 已确认）

以下规则替代旧的“框架规则可多选”方案；框架不再作为 Deck 规则。

- 默认不选。
- 不提供“默认全选”或“全部加入 Deck”。
- 用户可逐项选择多个 `rule` 模板并上移/下移，顺序即优先级。
- Library 规则不可覆盖主指令、结构或事实。
- 用户若逐项把全部规则都选中，系统允许；“不能默认全选”不应变成限制用户明确选择。

### 5.4 Library 管理交互

C1 已确认：新增一份可编辑的内置 Library 模板“内容框架→完整底稿”，用途为 `llmInstruction`，但不自动选中；用户可在 Library 修改其正文或另选模板。

在 Library 的导入/编辑弹窗中增加“Deck 用途”下拉：一般模板 / LLM 指令模板 / 规则模板。Library 卡片显示角色徽标，并支持按 Deck 用途筛选。该字段写入模板对象顶层，保留现有类型、标签、作用域、模型、排序等逻辑。

---

## 6. 框架模板：A1 已确认，实例化为思维导图（B1 新增）

### 6.1 定位与三阶段关系

`templates/frameworks/` 是可复用的**任务骨架**，不是 Library 规则，也不进入阶段 A 的 Deck 规则选择。框架的节点就是小任务，`hint` 是填写说明；用户在画布补充正文、状态和 journal，再交给 Deck 生成内容框架包。

| 时点 | 框架的作用 | 不做什么 |
|---|---|---|
| 创建导图（阶段 A 之前） | 新建 todo 任务框架，提供起点与填写提示 | 不覆盖已有 todo，不改动框架源文件 |
| Deck 生成（阶段 A） | 不使用框架规则；输出导图本身 | 不自动插章、不读 narrative/页数/视觉字段 |
| 阶段 B | 以后由 Deck Studio 使用完整底稿和汇报配置 | 不修改 A 的结构与事实 |
| 阶段 C | 以后编译最终产物 | 不反向改 todo |

### 6.2 B1 实例化规则

1. **入口（界面C）：** 在工具栏“打开”的文件面板中加入“从框架新建”，不改变现有工具栏“新建/打开”和空白 `Paulo.md` 创建。点击后选择框架与变体；没有未保存修改时直接打开选择弹窗，有未保存修改时复用现有“保存并继续”确认。
2. **来源：** 先读 `templates/frameworks/index.json`，按精确 id 读对应 `framework.json`；路径必须位于 `templates/frameworks/`，拒绝路径穿越。读不到/JSON 坏/框架校验失败时 Toast，不创建文件。
3. **变体：** 下拉提供“完整骨架”和各 `variants`。变体按 `include` 中的章 `key` 保留章，根始终保留；只影响**新文件**，不修改框架资产，不把 slideBudget 等字段写入 todo。
4. **节点（类型C）：** 每个框架节点生成新的 UUID，`children` 原顺序；**根节点强制 R（总需求/总任务），其余节点继承模板 R/F/P**；`status=N`、`mainline=🟢`、`priority` 用现有默认、`estDays='0'`、`module=''`、`created` 当前时间、`journal=[]`。不写 slideRole/layout/rel/narrative/readingMode/slideBudget/defaultTemplate/briefHints 到 v2。
5. **正文：** 写入任务说明与示例（引用块），保留 `{{...}}` 占位；可选章提示“可选，没有内容可删除此节点”；根节点正文附框架来源、变体、hash 和质量检查（均为提示，完成后可删）。不写 `vcsop-deck` 围栏，不生成假数据。
6. **保存（命名A）：** 默认文件名为 `<框架名>-<变体名>.md`（完整骨架为 `<框架名>-完整骨架.md`），弹窗可改名；已存在时**不覆盖、不自动 +1、不自动加时间戳**，返回明确提示让用户改名。
7. **校验与构建：** 新文件必须能通过现有 v2 parser 校验；Obsidian 构建复制 `templates/frameworks/`，VS Code 打包验证资产存在；Vite 静态资源复制接入仍留到 D4。框架选择/实例化用到的共享纯逻辑放在 `js/framework-instantiate.js`（UMD/CommonJS 可测），主页面通过 `src/core` 适配器使用，不把 Node 依赖带入浏览器。

### 6.3 已确认的实例化界面

界面C：文件面板“从框架新建” → 选择框架/变体弹窗（节点数/章数/可选章预览 + 可编辑文件名）→ 创建并打开。类型C：根 R、其余继承；正文A：hint/example + 根质量检查；命名A：不覆盖、不自动加序号。只新建，不修改旧文件。集中管理采用第 19 节已确认的 M2：只读列表/预览/打开源文件/刷新，不提供应用内编辑。

## 7. Module、元数据与追加页

### 7.1 结构与角色映射（1C）

| 深度 | 默认角色 | Type 的修正 |
|---|---|---|
| 0 | 题目 / 根 | 不适用 |
| 1 | 章 | R 为目标章；F 为功能章；P 写为备注/附录诊断 |
| 2 | 页 / 节 | R/F 为页；P 默认备注/附录 |
| 3+ | 要点 | R/F 为要点；P 作为提示或注释，是否入正文由主指令模板解释 |

顺序始终来自 `children` 数组。出现“P 在章层”“空正文”“标题缺失”等情况只记录诊断，不静默重排。

### 7.2 Module（2C-3）

每个非空 Module 的节点按原树 DFS 顺序聚合。默认在附录生成 Module 汇总：关联节点、状态分布、主线分布、超期数、待补结论。用户可在 Deck 规则来源区改为“专题章”，此时该专题放在原树章之后、附录之前；原树结构不变，输出提示潜在重复。

### 7.3 进度总览与总结复盘（P1）

追加在原树结构之后、Module 附录之前：

| 页 | 依据 | 内容骨架 |
|---|---|---|
| 进度总览 | Status、Mainline、Priority、EstDays | 总数、N/O/D/U/C 分布、主线占比、超期数、优先事项 |
| 总结与复盘 | Status、Priority、Mainline、EstDays、Module | 当前进展、当前不足/风险、下一步研究计划、所需资源/待决问题 |

逾期按 `created + estDays` 计算；缺 `created` 或非法天数则写诊断，不生成虚假天数。取消（C）节点不进入正文，保留在统计/诊断中。

---

## 8. 已确认契约与实现默认（A1/B1/G2）

用户已确认的决策不再重复询问；界面C/类型C/正文A/命名A、M2 和打包要求均已锁定。D/E/G3 在 A1 下不适用。

| 编号 | 选项 | 推荐 |
|---|---|---|
| T1 | Deck 角色存储：顶层 `promptTemplateDeckRole` | **已确认 T1A（B1）** |
| T2 | 旧模板无 Deck 角色 | **已确认 T2A：视为 general** |
| T3 | 主 LLM 指令数量 | **已确认 T3A：每次恰好一个** |
| T4 | 首个主指令模板：T4A 新增一份可编辑的内置“内容框架→完整底稿”模板（不自动选择） | **已确认 T4A（C1）** |
| T5 | 规则优先级 | **不适用**（A1 无框架规则）；结构/事实 > 主指令 > Library 规则 > 知识层 |
| T6 | 框架写入 Deck | **不适用**（A1：框架不进入 Deck） |
| T7 | md/json 保存：T7A 新增成对保存接口（预检 + staging + 回滚） | **已确认 T7A（F1）** |
| T8 | 无选中节点范围 | **已确认 T8B（G2）：禁止生成并要求选节点** |
| T9 | 选择多个框架作为 Deck 规则 | **不适用**（A1：Deck 不选择框架） |
| T10 | 视觉模板时点：T10A 阶段 C 才选具体视觉模板；T10B 阶段 B 锁定视觉模板 | T10A |
| T11 | 规则/内容大小限制 | 实现默认：规则输入 256 KiB 警告、1 MiB 阻止；完整 Deck 1 MiB 警告、4 MiB 阻止（安全阈值，可在验证前调整） |

已确认：A1、B1、G2、C1（T4A）、F1（T7A）。D/E/G3 自动取消；T10 视觉模板仍在阶段 C，不提前实现。

---

## 9. B1 实施任务（已实施；待 Mac 验证）

### Task 0：框架实例化为新 todo（A1）

**文件：**
- 新建：`js/framework-instantiate.js`（纯逻辑：框架校验、变体筛选、skeleton→v2 树、命名/来源）
- 新建：`src/core/frameworks.js`（浏览器适配：读取 `/templates/frameworks/` 静态资产）
- 新建：`src/pages/main/frameworkManager.js`（M2 只读管理：列表、骨架/变体/质量检查预览、打开源文件、复制路径、刷新；不写盘）
- 修改：`src/pages/main/files.js`（新建框架文件入口，复用保存确认/打开流程）
- 修改：`index.html`、`styles/main.css`（文件面板“从框架新建”/“框架管理”及只读预览弹窗）
- 修改：`scripts/build-obsidian.js`（确保 prompt/ 与 templates/frameworks/ 都完整复制；不复制 .bak/.historylog）
- 修改：`.vscodeignore`（仅在必要时确认排除规则）
- 新建/修改：`test/framework-instantiate.test.js`、`package.json`

**接口：**
- `instantiateFramework(framework, variantId, options) -> { document, diagnostics }`
- `selectVariantSkeleton(framework, variantId) -> skeleton`（按 include 章 key，根保留）
- `buildFrameworkFileName(framework, variant, overrideName, existingNames) -> { fileName, conflict }`
- `validateFrameworkAsset(framework) -> diagnostics`

**验收：** M2 管理只读、不写 todo/框架/localStorage；四种框架均能生成可被 parser 校验的 v2 单根树；根类型 R、其余继承；变体筛选正确；children 顺序不变；UUID 全新建；不覆盖已有文件、不写框架视觉/页数字段、不生成假数据；旧“新建/打开/保存”行为不变。

### Task 1：修复树顺序并建立可测试的结构遍历

**文件：**
- 修改：`src/pages/prompt-optimization/metadata.js`
- 新建：`js/deck-framework.js`
- 新建：`test/deck-framework.test.js`
- 修改：`package.json`

**接口：**
- `collectTreeSnapshot(tree, selectedIds, options) -> { nodes, diagnostics }`
- 每个节点包含 `id/title/level/levelOrder/parentId/path/meta/body/journal/role`。

**验收：** UUID 前缀故意与 children 顺序相反时，旧 Builder 和 Deck 都保持 children 顺序；根=0，非根 LevelOrder=1 基。

### Task 2：建立 Module、进度、复盘和诊断纯逻辑

**文件：**
- 修改：`js/deck-framework.js`
- 修改：`test/deck-framework.test.js`

**接口：**
- `buildModuleSummaries(snapshot, mode) -> summaries`
- `buildProgressSummaries(snapshot, now) -> summaries`
- `collectDiagnostics(snapshot, rules) -> diagnostics`

**验收：** Module 默认附录/可选专题章；状态统计、逾期、取消节点、空正文、P 层级不一致均可追溯。

### Task 3：扩展 Library 的 Deck 用途

**文件：**
- 修改：`prompt-library.html`
- 修改：`src/pages/prompt-library/modal.js`
- 修改：`src/pages/prompt-library/render.js`
- 修改：`styles/prompt-library.css`
- 可能修改：`prompt/promptTemplateLibrary.json`（仅 T4A 的一份新增模板）

**接口：**
- `normalizeDeckRole(template) -> general|llmInstruction|rule`
- 保存时保留 `promptTemplateDeckRole`。

**验收：** 旧模板不丢字段；无角色默认为一般模板；主指令/规则/一般模板在 Library 中可见且可编辑；旧 Builder 选择行为不变。

### Task 4：实现独立 Deck 规则来源区（不含框架规则）

**文件：**
- 新建：`src/pages/prompt-optimization/deckRules.js`
- 修改：`src/pages/prompt-optimization/state.js`
- 修改：`src/pages/prompt-optimization/index.js`
- 修改：`prompt-optimization.html`
- 修改：`styles/prompt-optimization.css`

**接口：**
- `S.deckSelection = { instructionTemplateId, libraryRuleTemplateIds, moduleMode }`
- `loadDeckRuleSources() -> Promise<DeckSources>`
- `validateDeckSelection() -> diagnostics`

**验收：Deck 选择与旧 `S.selectedTemplates` 完全独立；默认均为空；无主指令不可生成；未选节点按 G2 阻止；只显示 llmInstruction/rule，不显示框架选择。

### Task 5：生成 md/json 内容框架包

**文件：**
- 修改：`js/deck-framework.js`
- 新建：`src/pages/prompt-optimization/deckOutput.js`
- 修改：`src/pages/prompt-optimization/index.js`
- 修改：`prompt-optimization.html`
- 修改：`test/deck-framework.test.js`

**接口：**
- `buildContentFramework(input) -> { json, md, diagnostics, bundle }`
- `renderContentFrameworkMd(json) -> string`
- `validateContentFramework(json) -> diagnostics`

**验收：** JSON 是机器真源；MD 是同一快照投影；包含主指令完整快照、Library 规则完整快照、工作区清单；不含框架字段、brief/narrative/readingMode/slideBudget/视觉模板/vcsop-deck node block。

### Task 6：成对 HistoryLog 保存与 journal 更新

**文件：**
- 修改：`server.js`
- 修改：`test/server.test.js`
- 修改：`src/pages/prompt-optimization/api.js`
- 修改：`src/pages/prompt-optimization/deckOutput.js`

**接口：**
- `POST /api/prompt/historylog/pair`
- `saveDeckPair({ mdFileName, mdContent, jsonFileName, jsonContent, bundleId }) -> Promise<PairResult>`

**验收：** 冲突、第二份写入失败、非法名、超量、成功保存、journal 更新、HistoryLog 刷新均覆盖；失败不留下正常可见半对文件。

### Task 8：Library/框架资产的构建与打包验收

**要求：** 插件安装后必须自带 Library 的 `prompt/promptTemplateConfig.json`、`prompt/promptTemplateLibrary.json`、全部被引用的 `prompt/template/*.md`，以及 `templates/frameworks/` 的 `index.json`、`framework.schema.json`、四套 `framework.json/outline.md/README.md`。否则 Library、框架新建、M2 管理和 Deck 的主指令模板读取都会缺文件。

**文件：**
- 修改：`scripts/build-obsidian.js`（`prompt` 已有；新增 `templates/frameworks` 复制；不复制用户数据/备份/日志）
- 修改：`package.json.files`（仅列运行时文件与目录，含 `prompt/template/*.md`、`templates/frameworks/**`；不混用 `.vscodeignore`）
- 修改：`scripts/build-vscode.js`（本地 vsce bin；运行时文件复制到 `tmp/vscode-package-staging` 再打包，避免先 glob 整个 tmp/用户数据）
- 新建：`scripts/check-package-assets.js`（零依赖 Node；校验 Library 引用的模板文件、框架索引/资产；检查 Obsidian 产物或 VS Code `vsce ls` 清单）
- 修改：`package.json`（增加 `check:package-assets` 等脚本；测试脚本加入新测试）
- 修改：`README.md`（构建产物资产清单、验证命令、缺文件时的恢复步骤）

**实施/验证：**
1. Obsidian 构建后扫描 `release/vibecodingsop/`，逐项确认 Library 配置、库 JSON、被引用模板、框架资产存在；不得只凭“复制了目录”判定成功。
2. VS Code 打包前检查源资产；使用工作区已安装 `@vscode/vsce` 的 bin（不新增依赖），核对实际ZIP的 `extension/prompt/...` 与 `extension/templates/frameworks/...`，输出清单到 `./tmp/package-assets-*.txt`。真实VSIX有根 `[Content_Types].xml/extension.vsixmanifest/_rels`，不能把合法根元数据判为非法路径；全部条目校验CRC、重复/NFC/穿越段。
3. 核对 Library JSON 中每个模板 `promptTemplateContent.file` 都指向存在的 MD；内置主指令模板的正文文件存在且可读取；框架 index 中每个 path 存在且位于 `templates/frameworks/`。发布必需文件还包含 `js/library-defaults.js`；当前应核对 **33 个必需文件**。实际 VSIX ZIP 检查用 `node scripts/check-package-assets.js --vsix=<新包路径> --report=tmp/package-assets-vscode.json`；报告接口只接受项目内相对路径。
4. Vite 构建的 `templates/` 静态复制仍在 D4 接入；B1 的验收范围是“源码/HTTP 服务 + VS Code/Obsidian 打包”，不把 Vite 接入提前完成。

**实现核对（2026-12-19）：** 源码 Library 15 条（14 general、1 llmInstruction、0 rule），全部引用15个MD，模板目录共16个文件；Obsidian构建复制全部模板及四套框架。Windows 便携 Node v24.21.0 最新八文件测试 **124/124、fail 0、退出码0、159304.2061ms**，日志 `tmp/vcsop-b1-fix-v124-test.log`；81个源码JS真实CJS/ESM语法81/81、退出码0，日志 `tmp/vcsop-b1-fix-v123-node-check.log`。**实际 VS Code VSIX构建/资产检查退出0**：806136字节、187条目、33项必需文件，日志见验证2.3；不是用ZIP夹具代替真实产物。Mac首轮120/106/14保留，后续修复见验证2.1；Vite/Obsidian实际构建与宿主UI未执行。pair同名检查先于坏JSON，SMB `linkSync` EINVAL用wx独占回退，日志追加不依赖O_APPEND；ZIP拒绝穿越段并验证中央目录CRC。根节点参与总览但不进入逾期/下一步行动项；历史实现初期C只排除自身正文；用户现已确认C整子树排除，见第21节与验证2.5。

5. **内置Library到用户WORK_DIR的升级**：宿主旧复制逻辑不整体替换用户Library。`js/library-defaults.js`在默认文件复制后只补缺失的llmInstruction（p-15），保留原顺序/普通模板/用户已改角色，不自动选中；写库前备份`todo/.bak/promptTemplateLibrary.*.default-merge.bak`，临时文件+rename，失败回滚原库。已有p-15时幂等，不重复备份；缺辅助模块或库损坏只告警，不阻断服务。VS Code与Obsidian均已接入，测试见`test/library-defaults.test.js`。这是“安装包包含资产”到“已有用户目录实际可用”的必需迁移，不改变todo v2。

### Task 7：回归、文档与 Mac 验证

**文件：**
- 新建：`VCSOP-Deck内容框架验证.md`
- 修改：`README.md`
- 修改：`AGENTS.md`
- 修改：`tmp/impl-progress.md`
- 必要时修订：`VCSOP-Deck分层集成方案.md`、`VCSOP-Deck框架模板说明.md`

**验收：** `node --check`、`npm test`、静态检查、独立服务测试；生成 Mac 验证清单。完成前不宣称 B1 通过，用户 Mac 验证后才继续 D4/D5。

---

## 10. 主要验收场景

| 编号 | 场景 | 预期 |
|---|---|---|
| R-A01 | UUID 前缀与 children 顺序相反 | 输出顺序仍严格等于 LevelOrder |
| R-A02 | 单节点、多节点、无选中节点 | 单/多选输出范围正确；无选中按 G2 阻止且不落盘；path 和祖先上下文正确 |
| R-A03 | P 在章层、空正文、取消节点 | 不伪造内容；输出诊断；C 不进正文 |
| R-A04 | Module 跨多个层级 | 原树不重排；附录/专题按设置产生 |
| R-A05 | 状态、主线、Priority、EstDays | 进度总览与总结复盘的计数、逾期、下一步排序正确 |
| R-A06 | 主指令缺失/模板不可读 | 阻止生成，Toast 和 JSON 诊断明确 |
| R-A07 | 多个 Library 规则 | 顺序、快照、来源、冲突诊断正确；不成为导图章节；不选择框架 |
| R-A08 | 工作区 7W1 | 只输出文件清单和上传提示，不读取本地文件全文 |
| R-A09 | 同秒文件冲突 | md/json 均不覆盖、均不新建、journal 不更新 |
| R-A10 | 第二文件写入失败 | 清理本次第一文件；返回恢复错误；不更新 journal |
| R-A11 | 旧 Builder-md/json | 内容语义不变，只修复同级 UUID 顺序 bug |
| R-A12 | 阶段边界 | 阶段 A 产物无框架字段/规则、brief、narrative、readingMode、slideBudget、视觉模板或节点注解块 |
| R-A13 | 从框架新建导图 | 四套框架/变体均能建新 todo；不覆盖已有文件；parser 校验通过；源框架不变 |
| R-A14 | 框架任务说明 | hint/example/占位保留为正文提示；视觉/页数/幻灯片角色字段不写入 v2 |
| R-A15 | M2 只读管理 | 列表/骨架/变体/质量检查可查看、可刷新；不写 todo/框架；无编辑/导入入口 |
| R-A16 | Obsidian 打包资产 | prompt 配置/库/全部引用模板 + frameworks 全部资产存在；不包含备份/日志/用户 todo |
| R-A17 | VS Code 打包资产 | `vsce ls` 含 extension/prompt/** 与 extension/templates/frameworks/**；Library 引用文件无缺失 |

---

## 11. 后续文档同步范围

确认第 8 节后，实施前先将以下已有文档对齐为本计划的三阶段定义：

- [VCSOP-Builder输出与Deck内容框架衔接设计方案-V3](../../architecture/VCSOP-Builder输出与Deck内容框架衔接设计方案-V3.md)：将默认全选和固定指令块标为废止。
- [VCSOP-Deck框架模板说明](../../reference/VCSOP-Deck框架模板说明.md)：将受众/页数/阅读模式/视觉模板移到阶段 B/C；删除“向节点正文写 `vcsop-deck` 围栏”的提案。
- [VCSOP × pku_ppt_try 分层融合方案：Deck Studio](../../archive/2026-12-pre-1.0/original/VCSOP-Deck分层集成方案.md)：将旧 `outline.json` 明确归为阶段 B；阶段 A 使用内容框架包；修正文档中的过期决策引用。
- [README](../../../README.md)：只记录已实现功能和当前开发状态；不提前宣称 Deck 已完成。

---

## 12. 不在本轮 B1 做的事

- 不调用任何 LLM API，不保存 API Key，不做模型选择。
- 不生成完整底稿；Deck 按钮只生成框架包。
- 不做 Deck Studio、页面预览、HTML 幻灯片、PPTX、PDF、长页、卡片、布局编译。
- 不写 `vcsop-deck` 注释块到节点 body，不改变 parser/todo v2/meta。
- 不做外部框架文档导入、不做自定义框架提取；框架实例化已由 A1 纳入 B1。
- 不提前做 D4/D5；框架资产复制、成对 HistoryLog 接口属于 B1 功能依赖，不等同于 Vite 三宿主打包接入。
- 不 commit、不发布。

## 13. A1：框架模板已确认的去向

| 资产 | 决定 |
|---|---|
| generic / academic-research / paper-reading / book-reading | 作为“从框架新建导图”的任务骨架；节点=小任务，hint=任务说明 |
| Library 模板 | 继续作为主指令/补充规则；不把框架塞入 Library |
| Deck 输出 | 读取完成的导图 + 明确选择的 Library 模板 + 知识清单；**不包含框架规则** |
| 原 framework.json 的叙事/阅读模式/页数/视觉/layout 字段 | 仅保留在框架资产中，不进入 todo，也不进入阶段 A 的 Deck |

## 14. B1：模板用途已确认

| 用途 | 含义 | Deck 行为 |
|---|---|---|
| general | 旧 Library/Builder 使用的模板，无 Deck 用途 | 默认不使用 |
| llmInstruction | 规定生成什么完整底稿、角色和成品格式 | 每次恰好选 1 个 |
| rule | 补充研究/写作/引用/质量规则 | 默认无，可多选并按顺序 |

旧模板缺字段一律 general；C1 新增内置“内容框架→完整底稿”主指令模板，不自动选中。

## 15. D/E/G3：因 A1 不适用

D（主指令/Library/框架规则谁优先）和 E（框架规则快照）不再需要选择；规则优先级简化为“结构/事实 > 主指令 > Library 规则 > 知识层”。G3（允许多个框架/只允许一个框架）也不再需要选择，因为 Deck 不选择框架。

## 16. G2：范围与限制已确认

- 未选中任何节点：禁止生成，Toast 要求先选中；不落盘、不追加 journal。
- 选中 1 个节点：该节点及其完整子树；选中多个：按原树 DFS 顺序合并完整子树，祖先只作上下文。
- 默认安全阈值：规则输入 256 KiB 警告 / 1 MiB 阻止；完整 Deck 1 MiB 警告 / 4 MiB 阻止。阈值属于实现默认，可调整。

## 17. 完整开发路线与下一阶段

| 顺序 | 工作 | 交付/门槛 |
|---|---|---|
| 0（完成） | 界面C/类型C/正文A/命名A、M2、Library+框架打包要求已确认 | 决策全部锁定 |
| 1（当前） | B1：框架实例化/M2 → 结构修复 → 汇总 → Library用途 → Deck规则 → md/json → 成对保存 → Library/框架打包/宿主补齐 → 回归文档 → 本机环境检查 | 代码已实现；2026-12-22 Windows本机十文件133/133、退出0，Vite构建与33项资产检查退出0。Mac当前源码执行V-01～V-05、布局视觉与R-A/H，证据见本文件23/24节与验证第3/4节 |
| 2 | 用户在 Mac 验证 B1 | 全部通过后才进入 D4；失败按 `./tmp/` 日志修复复测，不提前宣称通过 |
| 3 | D4：Vite 多入口构建与三宿主接入 | 独立 HTTP / VS Code / Obsidian 都能加载；`templates/` 静态资源纳入 Vite 产物并验证 |
| 4 | D5：全量回归 | 旧 Builder、保存/暂存/备份、Library、HistoryLog、消息链与三种宿主回归 |
| 5 | Deck Studio P0 及以后 | 阶段 B 才引入受众/意图/叙事/阅读密度/页数；阶段 C 才编译 PPT/网页等；不在本轮范围 |

**下一阶段你要做什么：** 先按 [历史状态与后续路线](../../archive/2026-12-pre-1.0/original/VCSOP-当前状态与后续开发路线.md) 中保留的检查步骤核对本机3.1测试树；当前决策和验收状态以 AGENTS.md 与 docs/MAINTENANCE.md 为准。Mac同步当前源码后按 [B1 验证清单](../../archive/2026-12-pre-1.0/original/VCSOP-Deck内容框架验证.md) 重跑V-01～V-05，重新构建并验证Obsidian、VS Code和独立服务；未完成的 Mac 验收仍待用户实机确认，不因路线文档归档而视为通过。

## 18. 已确认：框架新建界面

| 项 | 决定 |
|---|---|
| 入口 | 界面C：工具栏“打开”文件面板中的“从框架新建” |
| 节点类型 | 类型C：根 R，其余继承框架 R/F/P |
| 正文提示 | 正文A：hint/example 写为引用块；根节点附质量检查；保留 {{占位}}；不写 vcsop-deck 围栏 |
| 命名/冲突 | 命名A：默认“框架名-变体名.md”，可编辑；不覆盖、不自动 +1、不自动加时间戳；冲突提示改名 |

## 19. 已确认：框架集中管理（M2 只读）

### 19.1 为什么现在不建议完整编辑管理

当前框架资产位于 `templates/frameworks/<id>/framework.json`、`index.json`、`outline.md`、`README.md`。它们随插件分发，不是用户数据；B1 的目标是“能建图、能生成中性 Deck”，不是“在应用内编辑框架编辑器”。新增/删除/导入/编辑骨架需要额外的写入接口、备份、schema 校验、权限与三宿主路径处理，容易扩大本轮风险。

### 19.2 三种方案

| 方案 | 现在提供什么 | 优点 | 限制/代价 |
|---|---|---|---|
| **管理M2（推荐）** | 文件面板增加“框架管理”：左列框架列表，右侧只读预览（名称/说明/标签/节点数/章节+hint/变体/质量检查）；可打开源文件、复制路径、刷新 | 有集中查看入口，不新增写盘 API；B1 范围可控 | 新增、编辑、删除、导入仍用外部编辑器改文件；改完刷新 |
| 管理M3 | M2 + 新建/复制/编辑（名称/说明/标签/骨架/变体/质量检查）+ 导入 JSON/MD + 保存/备份/校验 | 全部在应用内管理，用户不必手改 JSON | 需新增 server 写入接口、custom/local 框架路径、权限/打包/迁移策略；B1 变大，建议单独作为后续阶段 |
| 管理M1 | 不加页面；只在文件面板提供“从框架新建”，用户看 README/outline.md | 改动最少 | 没有集中入口，不易发现/维护 |

**M2 预览不需要改写框架资产**；只读接口直接从静态 `/templates/frameworks/` 读取，不调用 LLM，不触碰 todo v2。用户已确认 M2；M3 的“内置框架可编辑吗？自定义框架放哪？改名/删除 id 后已有 todo 如何保持来源？”留待以后单独设计，不顺手加。

### 19.3 推荐落点

B1 用 **M2 只读管理 + 外部编辑源文件**：文件面板入口、左列框架列表、右侧骨架/hint/变体/质量检查只读预览，底部“打开 framework.json / 打开 outline.md / 复制路径 / 刷新 / 关闭”；不提供新增、删除、编辑、导入。未来 P0/P5 再评估 M3。Library 和 frameworks 都必须进入 VS Code/Obsidian 包，验收见 Task 8。

## 20. 2026-12-19 12:11：修复记录（历史轮，最新证据见21）

已修复用户提供的 V-05 报错与浏览器“从框架新建”一直加载。V-05 包含三层根因：报告绝对路径类型错误；真实 VSIX 根 `[Content_Types].xml/extension.vsixmanifest/extension.vsixsignature/_rels/.rels` 被误判非法导致解析提前结束；vsce 先 glob 全部 tmp 导致 EPERM。现已使用项目内相对报告路径、合法根元数据+全部 CRC/NFC/重复检查、运行时 `files` 白名单及 `tmp/vscode-package-staging` 隔离；删除根 `.vscodeignore`，避免与 `files` 混用。构建调用本地 vsce bin，不调用仅导出函数的 `out/main.js`。

框架弹窗根因：名称 input 只在 `selectFramework` 后动态创建，`showFrameworkCreate` 一开始就访问 `.value/.disabled`，抛错后停在“加载框架”。现已去除过早访问，重置框架状态，安全操作可选按钮；新增真实模块体 DOM 回归2项。

**Windows 非Mac证据：** 八文件124/124、fail0、Node退出0、159304.2061ms，`tmp/vcsop-b1-fix-v124-test.log`；81源码JS真实CJS/ESM语法81/81、退出0，`tmp/vcsop-b1-fix-v123-node-check.log`；实际 `release/vibecodingsop-1.0.21.vsix` 806136字节、187条目、33资产，独立检查退出0，`tmp/vcsop-b1-fix-v05-build-vscode.log`、`tmp/vcsop-b1-fix-v05-assets-vscode.log`、`tmp/package-assets-vscode.json`。外层 Python GBK Unicode 打印退出1不代表 Node 测试失败，不能据此声称全部命令退出0。NAS复制/打包约318.62秒，不新增项目依赖。

**Mac下一步（仍未通过；测试数量为历史12:11轮，当前以验证2.0/2.8、第21节为准）：** 同步当前源码（尤其本轮 package.json/test/vcsop-data.test.js）后，按验证2.1重跑目标测试与九文件 `npm test`（当前129项），V-03资产33项；V-04重新构建Obsidian并检查33项；V-05重跑 `npm run build:vscode` 与真实VSIX资产检查。每个命令块按验证2.0查看显式 `exit=` 和最后检查退出码，不能依赖tee或提示符%。再以独立服务强刷和实际VSIX/Obsidian安装验证2.4框架新建/管理，逐项完成R-A01～R-A18、H-01～H-07。R-A03按已确认C整子树验收；重跑V01～V05并验证布局A视觉/宿主。Vite和阶段B/C均不在本轮实施；不commit、不发布，B1全部Mac验证通过后才进入D4/D5。

## 21. 2026-12-19 12:45：布局确认与复测文档

**已确认并实施布局A+C整子树（2026-12-19）：** 正常流滚动、四区域默认展开可折叠、Deck双列/窄屏单列，折叠只保留会话状态。C及后代清空body/journal，保留结构定位；不进入汇总/行动项/逾期诊断。底栏正常流 sticky 占位后九文件129/129、源码83/83、重点22/22通过；实际1.0.22 VSIX本轮重建，188条目/33资产/源码一致性检查退出0（验证2.6）。Mac视觉/宿主待验证，不commit/发布/D4。[布局方案](../../archive/2026-12-pre-1.0/original/VCSOP-Optimization布局优化方案.md)。

[B1验证清单](../../archive/2026-12-pre-1.0/original/VCSOP-Deck内容框架验证.md)已补自动测试的运行/退出码/日志/失败输出解释、Deck预览机器快照及已保存JSON `structure.nodes` 查看方法，R-A01～A18/H01～H07均写准备、点击/输入、预期与证据。自动测试使用夹具，不是手工画布验收的替代；Mac仍须本轮重跑V-01～V-05及实际宿主。C整子树已确认并实现，R-A03按B验收；不commit、不发布、未进入D4/D5。

**实现落点（底栏修复后）：** 新增 `src/pages/prompt-optimization/layout.js` 和 `test/optimization-layout.test.js`；`prompt-optimization.html` 四标题可点击折叠、Deck主指令/Module/范围在左，规则/已选在右；底栏是 `.opt-container` 最后一个子元素、紧跟 Deck，正常流 `position:sticky;bottom:0;flex:0 0 auto;margin-top:3px` 占位，长页面滚动可见且不覆盖末项；容器移除 `min-height:100vh`，短内容不再被强制撑满视口产生大空白。CSS正常流滚动、宽屏（>860px）双列/`≤860px`单列，缓存 `v=2026121903`。`deck-framework.js` 保留C子树结构记录，后代 `cancelledBy` 指向C根，`excludedFromContent=true`；验证JSON写入正文或Journal会阻止。当前证据：`tmp/vcsop-footer-full-test.log`（九文件129/129、fail0、退出0、146714.5995ms）、`tmp/vcsop-footer-targeted-test.log`（22/22）、`tmp/vcsop-layout-a-node-check.log`（83/83）、`tmp/vcsop-layout-a-build-vscode.log`。Mac重构建/强制刷新/实际iframe待验证；所有日志在tmp。

**本轮实际VSIX（2026-12-19）：** `release/vibecodingsop-1.0.22.vsix`，**811128字节、188条目（186个extension文件+2个根元数据）、33项必需资产、退出码0**；SHA-256 `b6fc796ff15539ddcfe06543a311f75f4d594832869340d5d1adb31fb6650c0f`。独立ZIP CRC/无重复/NFC/无用户数据检查通过，包内 `layout.js`、优化HTML/CSS、Deck及规则模块逐字节等于当前源码。日志 `tmp/vcsop-exitcode-release-build-vscode.log`、`tmp/vcsop-exitcode-release-assets-vscode.log`；报告 `tmp/package-assets-vscode.json`、`tmp/package-exitcode-vsix-verify.json`。旧1.0.21记录仅作历史，不得复用为Mac安装包。

Windows NAS/UNC下`npm.cmd`/发布脚本的CMD子进程不支持当前目录，曾无法找到node/相对脚本；本轮最终直接运行绝对便携Node的`scripts/build-vscode.js`完成打包，版本已一致1.0.22。该工具环境问题不代表Mac npm构建失败；Mac仍按V-05运行原命令。

**底栏修复新增1项结构回归（2026-12-19）：** 无头 Edge/Chrome 均被本机策略禁止访问127.0.0.1（浏览器自身403），未生成截图，不声称Windows视觉通过。Mac需强刷 `v2026121903`，验证所有区域折叠后 Deck 底边与底栏顶边约3px，展开滚动到底时同样约3px、底栏下边等于视口底边，Deck末段正文/规则列表不被底栏覆盖；700宽底栏换行仍有占位。

## 22. 2026-12-19 13:56：测试入口遗漏与退出码可见性修复

Mac 第二轮附件 `npm test` 为125/125、fail0，但实际 `package.json.scripts.test` 仅8文件，遗漏 `optimization-layout.test.js` 的4项；唯一 `错误：ENOENT ... x-not-exist.zip` 是CLI故意测试缺失包的预期负例，不是失败。Windows此前直接指定9文件，因此未暴露真实npm入口遗漏。现已修正为9文件；`test/vcsop-data.test.js` 捕获负例stdout/stderr，断言ENOENT、usage和退出码1/2后恢复console，不增加测试数、不改正式CLI诊断；发布包不包含测试源码。

退出码为什么不显示：Node测试摘要不打印进程退出码；终端末尾 `%` 是提示符；`npm test 2>&1 | tee ...` 后没有立即取实际状态时，`$?` 可能是tee的0。验证文档2.0已给出Bash/zsh兼容写法：tmp重定向→立刻 `rc=$?`→`printf 'exit=%s'`→tail日志→`test "$rc" -eq 0 || exit 1`。V-01～V-05与重点测试命令已全部更新，最后显式显示退出码。Mac仍需同步修改后的文件并重跑，125/125不能当作129项B1通过。

**Windows非Mac证据（2026-12-19）：** 按真实package.json scripts.test参数执行九文件 **129/129、fail0、退出0、142841.9572ms**，`tmp/vcsop-exitcode-fix-full-test.log`；重点迁移/布局/Deck/框架弹窗 **38/38、退出0**，`tmp/vcsop-exitcode-fix-targeted.log`；全量日志无预期ENOENT污染。最新 `release/vibecodingsop-1.0.22.vsix` **811128字节、188条目、33项必需资产、构建/资产/独立核验退出0、272.1秒**，SHA-256 `b6fc796ff15539ddcfe06543a311f75f4d594832869340d5d1adb31fb6650c0f`。独立ZIP CRC/无重复/NFC/无用户数据通过，7个关键文件与当前源码逐字节一致，包内 `package.json.scripts.test` 已确认9文件且不包含test源码。构建日志 `tmp/vcsop-exitcode-release-build-vscode.log`、资产 `tmp/vcsop-exitcode-release-assets-vscode.log`、独立证据 `tmp/vcsop-exitcode-release-verify-vsix.log`、报告 `tmp/package-exitcode-vsix-verify.json`。此前包仅作历史，Mac本轮安装必须使用本节重构建包。Vite、Obsidian实际构建/Mac宿主、R-A/H仍未验收，不commit、不发布、不进入D4/D5。

## 23. 2026-12-22：Obsidian 手动启动维护（不影响 B1 验收顺序）

Obsidian 加载/重载不再启动服务、不自动创建视图；Ribbon 与打开命令在 stopped/error 时只提示用户到设置页点击“启动服务”，不重试。设置页启动按钮及状态卡按钮仍是显式手动入口。保留关闭视图不停服务、并发启动去重、停止确认、只关闭自有实例。VS Code 独立生命周期与 todo v2/parser/数据目录不变。


新增 `test/obsidian-lifecycle.test.js` 4项，真实 npm 入口纳入十文件；专项4/4、语法退出0。完整十文件结果、Mac验收步骤与本地开发环境/迁移方案见 [VCSOP-Obsidian手动启动与本地开发评估](../../archive/2026-12-pre-1.0/original/VCSOP-Obsidian手动启动与本地开发评估.md)。旧1.0.22包不包含此改动，Mac必须重构建。尚未Obsidian实机验收、未commit/发布、未迁移源码或真实数据、未进入D4/D5。

Windows 按真实 scripts.test 参数直接 Node 执行十文件 **133/133、fail0、退出0、101.4秒**，日志 `tmp/vcsop-obsidian-full-test.log`，入口检查 `tmp/vcsop-obsidian-entry-check.log` 退出0。Windows UNC npm CLI 的 CMD 不支持当前目录，此限制不代表项目测试失败；Mac 正常路径仍使用 npm test 复测。本轮证据不替代 Mac 宿主、视觉和 B1 R-A/H 验收。

## 24. 2026-12-22：Windows 本机开发环境就绪

用户已将开发副本迁至 `D:\github-code\vcsop\VibeCodingSOP`（所选父目录 `D:\github-code\vcsop`），并确认 Obsidian 手动启动实机验收通过。实际工具链为 Node26.15.1、npm11.21.3、Git2.56.1；npm ci退出0、195个开发依赖、npm ls退出0、Vite8.4.4/vsce2.32.0。按lockfile安装，项目根tmp仅用于日志及npm缓存。

初次全量为131/133：迁移源码CRLF与Node26 VM更严格解析共同导致framework-modal测试2项失败。只在测试加载器统一CRLF/LF后剥离import/export，生产模块未改；框架弹窗2项+生命周期4项复测6/6，完整真实 `npm test` **133/133、fail0、退出0、3.59秒**，Vite build退出0，源码33资产退出0。日志本机 `tmp/vcsop-local-env-full-test.log`、`tmp/vcsop-local-env-vite-build.log` 等，详见 [手动启动与本地开发评估](../../archive/2026-12-pre-1.0/original/VCSOP-Obsidian手动启动与本地开发评估.md)。

服务`/api/config`、localhost及局域网 `http://192.168.0.37:5501` 只读检查HTTP200，WORK_DIR为实际本机项目根；未启动第二个服务、未重启用户服务。Git中两项用户todo修改保留，仅新增测试兼容修复，未commit/发布/生成新的插件包。下一步B1清单3.1使用本机项目根todo下的唯一测试树；Mac B1、R-A/H和D4/D5门槛不变。

## 25. 2026-12-23 10:51：终极架构与开发顺序（1.0，无兼容包袱）

> 本节为讨论稿，用户确认后才进入实施。依据：[规则选择与交付产物诊断](../../archive/2026-12-pre-1.0/original/VCSOP-Deck规则选择与交付产物诊断.md) 第 8 节（8.1 统一选择、8.2 角色可见性、8.3 Module 来源、8.4 开发顺序、8.5 交付包、8.6 备份/日志、8.7 终极目录、8.8 决策清单）。第 17 节的“B1 → Mac → D4 → D5”顺序由本节取代；R-A/H 验收内容保留，执行时机调整到 P4/P5。

### 25.1 前提

- 项目为 1.0，**没有旧用户**：`todo/`、`prompt/`（Library + HistoryLog）、`logs/` 可整体清理重建；不做旧路径兼容、不做双目录、不写用户数据迁移工具。
- 清理前把当前数据整体移动到 `tmp/reset-<时间戳>/` 保留，确认新结构可用后再由用户删除（D10-B）。
- 运行数据与日志不再进 Git；`library/` 与 `frameworks/` 进 Git 与插件包。
- 根目录无法归位的 md、`tmp/`、`logs/`、构建产物一律原地不动，用户后期统一清理；本轮不删除任何文件。
- 本轮仅维护计划与诊断文档，不改代码、不动数据。

### 25.2 终极目录（R2，逐项映射见诊断第 9 节）

```text
VibeCodingSOP/
├── *.md  LICENSE  .gitignore  tmp.txt  .coze          # 原地不动
├── index.html  table-viewer.html  prompt-*.html (5)   # 入口 URL 不变
├── src/  styles/  assets/  js/                        # 原地
├── hosts/                                             # 原 server.js、extension.js、obsidian/
│   ├── server.js  extension.js
│   └── obsidian/ { main.js, manifest.json, styles.css }
├── library/                                           # 唯一 Library（原 prompt/ 的配置、库、正文）
│   ├── promptTemplateConfig.json  promptTemplateLibrary.json
│   └── llm-instructions/  rules/  general/  snippets/ # 按 Deck 用途分目录，保存时自动归位
├── frameworks/                                        # 原 templates/frameworks/，URL /frameworks/
├── todos/                                             # 原 todo/*.md
├── historylog/                                        # 原 prompt/.historylog/
├── exports/                                           # 新增交付包
├── backups/ { todos/, library/ }                      # 原 todo/.bak/，按目标分目录
├── logs/                                              # 原地（用户后期清理）
├── scripts/  test/  docs/                             # 原地，互为兄弟目录
├── tmp/  dist/  release/  obsidian-dist/  node_modules/  # 原地
└── package.json  package-lock.json  vite.config.mjs  config.json
```

与 12:00 前讨论稿的差异：取消 `resources/library` + `data/library` 双份 Library，改为单一 `library/`（开发模式即工作库，打包时作为默认库播种到宿主 WORK_DIR）；取消 `data/` 包装层，数据目录直接位于 WORK_DIR 下，与独立模式“项目根=WORK_DIR”一致；`logs/` 原地不动。每项的来源、原因、需同步代码见诊断第 9.3 节。

### 25.3 路径映射与配置

| 项 | 现在 | R2 |
|---|---|---|
| 用户数据根 WORK_DIR | 独立=项目根；VS Code=所选目录；Obsidian=Vault/EdPau3 | 不变；各子目录改名/拆分 |
| todo / 备份 | `todo/*.md`、`todo/.bak/` | `WORK_DIR/todos/*.md`、`WORK_DIR/backups/todos/`、`WORK_DIR/backups/library/` |
| Library | `prompt/promptTemplateConfig.json`、`promptTemplateLibrary.json`、`prompt/template/*.md` | `WORK_DIR/library/{promptTemplateConfig.json, promptTemplateLibrary.json, llm-instructions/, rules/, general/, snippets/}` |
| 默认库 | 直接复制项目内用户库 | 单一 `library/` 随包发布，宿主首次启动补齐到 `WORK_DIR/library`；`library-defaults.js` 只补缺失，不覆盖 |
| HistoryLog | `prompt/.historylog/` | `WORK_DIR/historylog/` |
| 交付包 | 无 | `WORK_DIR/exports/<bundle>/`（8.5 / 25.5） |
| 日志 | `<WORK_DIR>/logs/` | 不变（原地） |
| 框架 | `templates/frameworks/`、`/templates/frameworks/` | `frameworks/`、`/frameworks/` |
| 宿主入口 | 根 `server.js`、`extension.js`、`obsidian/` | `hosts/server.js`、`hosts/extension.js`、`hosts/obsidian/` |

同步范围：诊断第 9.3 表与 9.8 影响清单；`server.js` 路径常量（`:62-68`）与 `configureWorkDir`、`extension.js`/`hosts/obsidian/main.js` 默认复制、`scripts/build-*.js`、`package.json.main/files`、`scripts/check-package-assets.js`、测试夹具、`.gitignore`、README/AGENTS。`/api/*` URL 不变。`scripts/vcsop-data.js` 冻结，P5 再决定重写或退休。

### 25.4 统一选择（D2-A）与角色可见性（D1/D5）

- “模板配置”与“Deck 规则来源”合成一个区域，两个子页签：“Prompt 包（Builder-md/json、模板整合）”与“Deck 规则栈”；状态仍分别使用 `S.selectedTemplates` 与 `S.deckSelection`，不共用。
- 每行显示 Deck 用途徽标；Deck 页签分“主指令（单选）”“规则（有序勾选）”“一般模板（折叠，注明不进入 Deck）”。
- `canonicalTemplateRef()` 唯一引用对象；md/预览/JSON 同源；md 增加“执行说明”与 `### 主指令：名称（ID）`、`### 规则 n/N：名称（ID）`；预览诊断提示“模板配置已选但未进入 Deck 的 general：N 个”。
- journal：保存成功后 md+json 两条（D3-A），仍由主页面保存落盘。

### 25.4b Module 专题片段化（P2b，讨论稿见诊断第 10 节）

计算层留在 `js/deck-framework.js`（可测试），呈现层改为 Library 新用途 `fragment`（`library/snippets/`），选择层在 Deck 区逐 Module 配置模式/标题/顺序/片段，Library 内查看/编辑原文。变量契约、前端线框、模板 Demo、原文查看、来源记录与升级规则见诊断 10.3a–10.7。不引入阶段 B 字段，不执行脚本。

**2026-12-23 11:51 用户确认：M1=A（片段模板 + 逐 Module 列表）、M2=A（Library 用途 `fragment`，存放 `library/snippets/`）。M3（开发顺序）已于 11:58 确认 A：P2 之后立即做 P2b。**

### 25.5 交付包（D9-A）

1. 预览弹窗“生成交付包”；HistoryLog 条目“交付”。
2. 服务端由归档 JSON 用当前渲染器重新生成 md，写入 `WORK_DIR/exports/<bundle>/Deck.md`、`Deck.json`、`README.md`；可选 `knowledge/`（仅用户勾选文件，复制前确认数量/大小，排除 `.git/.env/node_modules`）与 `<bundle>.zip`（复用 `scripts/vcsop-data.js` store-only zip）。
3. 打开目录：Obsidian `shell.openPath`；VS Code 扩展命令“在资源管理器中显示”+复制路径；独立浏览器显示路径+复制；另加“复制 md 到剪贴板”。
4. `exports/` 不写 journal、不备份、可重建；归档 md 永不修改。

### 25.6 备份与日志

- `WORK_DIR/backups/todos|library|historylog/`：`<原名>.<YYYYMMDDHHMMSS>.<原因>.bak`，保留 `maxBackups`（默认 50）。
- `WORK_DIR/logs/server.log|client.log`：原地；5MB 轮转 ×5；设置页增加“打开日志目录 / 清空日志”。
- `todos/`、`historylog/`、`exports/`、`backups/` 运行数据 Git 忽略、打包排除；`library/` 与 `frameworks/` 进包。当前 `todo/`、`prompt/` 整体移到 `tmp/reset-<ts>/` 后新建空目录。

### 25.7 开发顺序与门槛

| 阶段 | 工作 | 主要文件 | 工作量（开发日） | 门槛 |
|---|---|---|---|---|
| P0 基线冻结 | 记录 Git 状态、Library 每条 ID/角色/文件、data 清单；数据移至 `tmp/reset-<ts>/` | — | 0.25 | 留档 `tmp/` |
| P1 代码结构整理 | 25.2/25.3 路径、Library 角色目录、框架目录、宿主入口、打包白名单、测试夹具；`.gitignore`；untrack 数据目录（需用户批准） | hosts/*、js/library-defaults.js、src/core/frameworks.js、src/pages/main/frameworkManager.js、scripts/*、package.json、test/* | 3–4 | 十文件测试全过；移走 todos/historylog 后首次启动补齐 Library；三宿主包资产检查退出 0 |
| P2 Deck 交付与选择 | D1/D2-A/D3/D4/D5/D9；真实 Library 字段夹具 | js/deck-framework.js、src/pages/prompt-optimization/{deckRules,deckOutput,layout,selected,index}.js、prompt-optimization.html、prompt.js/panel.js、server.js（export 接口） | 2–3 | 自动测试 + 用户手动生成/交付一轮 |
| P2b Module 片段化 | fragment 用途、片段模板、变量契约、逐 Module 配置、原文查看（诊断 10） | js/deck-framework.js、deckRules.js、deckOutput.js、prompt-library/{modal,render}.js、server.js | 2–3 | 10.9 验收草案 |
| P3 质量与范围契约 | 全树/分支范围声明、0 天/未知工期、asOf/时区、结构化诊断、带原因待补、知识清单统计范围 | js/deck-framework.js、deckOutput.js、验证文档 | 2–3 | v1 兼容增量；R-A 清单更新 |
| P4 D4 Vite 三宿主 | 5 入口 + 静态资源（frameworks/resources）纳入 Vite；VS Code/Obsidian 加载构建产物 | vite.config.mjs、build-*.js、extension.js、obsidian/main.js | 1–2 | 三宿主实机加载 |
| P5 D5 全量回归 | 旧 Builder、保存/暂存/备份、Library、HistoryLog、消息链、三宿主；R-A01～A18、H-01～H-07 | test/*、验证文档 | 1 | 全部通过 |
| P6 Deck Studio P0 | 阶段 B 受众/叙事/页数；阶段 C 编译 | 另行立项 | — | 另行计划 |

合计 P0–P5 约 11–16 个开发日（不含宿主安装时间与用户验收等待）。P1 与 P2 可连续实施，但 P1 门槛通过前不改 Deck 行为，避免“目录改名 + 行为变更”混在一个不可回滚的批次。

> **状态（2026-12-23）：** P0、P1 已完成（P0 数据保留在 `tmp/reset-20261223115908/`；P1 十文件测试 134/134、退出 0）。**P2 代码实施已完成（2026-12-23 12:43）：** D1 canonical 引用、D2-A 合并区域双子页签、D3-A md+json 两条 journal、D4-A 执行说明/任务定位、D5-A 阻断+非阻断提示、D9-A `exports/<bundle>/` 交付包（服务端由归档 JSON 重渲染 Deck.md，zip 可被 `readZip` 校验）。11 文件自动测试 **140/140、退出 0**（日志 `tmp/p2-full-test.log`），真实 Library 冒烟（p-15 + p-7/9/11）通过，Vite build 退出 0。**P2 门槛“用户手动生成/交付一轮”与 Mac 视觉验收仍待用户执行，未 commit、未发布。** 详见 `tmp/P2-实施记录.md`。
>
> **P2b Module 片段化代码实施已完成（2026-12-23 12:58）：** M1-A/M2-A/M3-A。`fragment` Library 角色（界面“片段模板”）+ `library/snippets/`；默认片段 snip-1 模块附录、snip-2 模块专题章（诊断 10.3a Demo）；Mustache 子集渲染（未知变量仅提示、语法错误/超大/片段缺失阻断）；计算层 `buildModuleData` 与旧 `buildModuleSummaries` 计数一致；Deck 页签 `<details id="deckModuleBox">` 逐 Module 方式/片段/自定义标题/排序与渲染结果折叠块；片段原文查看器；Library 编辑器片段类型、正文文件与原文；预览与 Deck.md 的“Module 追加页”首行记录片段名称/ID/版本/文件，export 重渲染一致。12 文件自动测试 **148/148、退出 0**（日志 `tmp/p2b-full-test.log`），真实 Library 冒烟（snip-1/2 + 逐 Module 覆盖）通过，Vite build 退出 0。**10.9 第 4 项“Library 编辑后生效”需浏览器手动验收；10.7“内置新版差异提示”未做。未 commit、未发布。** 详见 `tmp/P2b-实施记录.md`。
>
> **P3 质量与范围契约代码实施已完成（2026-12-23 13:31）：** 用户采用七项推荐值（P3-1～P3-7）。范围声明 `scope.mode`（选中根=全树/选中分支）写入 JSON 与 md；工期口径 0 天=当天明确、未填=未知（不再默认 0）、超期只按已知工期；`asOf` 记录本地时间 + UTC 偏移 + 时区；诊断 `severity` 分级，md 只留阻断/提示汇总、完整诊断在 JSON；`{{todo:说明}}` 不新增节点字段；`/api/files/tree` 返回 `{tree, stats}`，知识清单记录树统计与排除，交付 README 记录导出排除；内置片段对照（`same/modified/builtin`），Library 可查看内置原文、恢复内置内容（自动备份），不静默覆盖；schema 仍为 `vcsop-content-framework/1`。13 文件自动测试 **156/156、退出 0**（日志 `tmp/p3-full-test.log`），真实 Library 冒烟通过，Vite build 退出 0。**需浏览器手动验收；未 commit、未发布。** 详见 `tmp/P3-实施记录.md`。
>
> **Optimization 布局调整实施已完成（2026-12-23 13:45，P4 前小修；13:56、14:05、14:27 按用户修正调整）：** 页面五块依次为元数据整合 → 工作目录 → Library 模板与 Deck 规则（上下排列，整行宽）→ Deck 预览块 → 状态行；不设断点，Deck 区始终双列。**14:27 手风琴**：首次打开只展开元数据，任一区域展开时其他自动折叠，展开区占满剩余高度，区间距 3px；元数据文本框两倍高；取消按钮放入 Prompt 包与 Deck 规则两个子页签操作条，状态行只留状态信息、固定底部并预留空间避免遮挡预览；展开工作目录时文件树默认展开到第二层级（首次加载不展开）。预览块（标题、状态行、生成交付包/取消/确认成对保存）仍保持原位置。**设置新增“配置”页（外观之前）**：Optimization 工作目录文件树根目录 `config.json.optimizationTreeDir`（留空=服务工作目录，相对路径按工作目录解析，绝对路径原样；Mac/Windows 均可），`GET/POST /api/config/optimization-tree`，文件树与交付知识复制使用同一根；“Library分组&标签”移入配置页。布局测试 8/8、13 文件全量 **160/160、退出 0**（`tmp/L4-full-test.log`），Vite build 退出 0；CSS 版本 2026122320。需浏览器手动验收；未 commit、未发布。详见 `tmp/布局调整实施记录.md`。
>
> **15:18 追加（未 commit）：** 工作目录区左树 2/3 + 右“已选文件/文件夹”1/3（同左侧样式，2px 绿色分割线，勾选即同步）；元数据区左卡片 2/3 + 右“节点预览（只读）”1/3，祖宗/子孙节点旁“显示”按钮（眼睛图标）把标题+正文合并为一个 Markdown 预览（本地 `assets/marked.min.js`，目录、标题点击折叠、全部折叠/展开、目录折叠按钮；清洗脚本/事件属性），只读不改数据，节点被编辑后自动刷新；全局滚动条 `styles/scrollbars.css`（方案 A：4px 深灰、透明轨道，5 页引用）。13 文件全量 **164/164、退出 0**（`tmp/L6-full-test.log`），Vite build 退出 0；CSS 版本 2026122322。需浏览器手动验收，滚动条可选方案 B/C 待用户选择。 **15:34 用户修正：** 节点预览“目录”移到预览内容右侧、默认折叠；右侧“已选文件/文件夹”面板 `position:sticky; top:0` 吸顶（自身限高滚动），左侧文件树滚动时始终在区域顶部。13 文件全量 **164/164、退出 0**（`tmp/L6b-full-test.log`），CSS 版本 2026122323。

### 25.8 验收环境调整

开发副本已在 `D:\github-code\vcsop\VibeCodingSOP`，Obsidian 手动启动已在本机实机通过。建议 P4/P5 以当前 Windows 三宿主验收（独立 HTTP、VS Code、Obsidian）为主；Mac 宿主验收改为可选（D12-A）。第 10 节 R-A01～A18、H-01～H-07 内容不变，执行时机改到 P4/P5；其中 R-A16/A17 的资产清单按 `frameworks/`、`library/` 新路径重写，必需文件数量随默认库重建重新确定（不再沿用“33 项”）。

### 25.9 待确认与实施时同步的文档

- 已确认（2026-12-23 11:58）：25.10 的 K1–K16 全部采用推荐值，即 D2-A、D3-A、D4-A、D5-A、D6-A、D7-A、D9-A、D10-B、D11-A、D12-A、H1-A、H2-A、H3-A、H4-A、H5-A、M1-A、M2-A、M3-A。D1（canonical 引用修复）与 D8（v1 兼容增量）沿用 8.8 推荐 A/B。无待确认项。
- 实施时同步：README、AGENTS.md、验证文档、第 10 节路径、诊断第 7 节的路径清单；根目录开发文档批量归档到 `docs/`（P5 后）。
- 本轮不做：commit、发布；提交由用户决定。

### 25.10 下一阶段（P0 基线 → P1 代码结构整理）决策清单

> 2026-12-23 11:52 整理；11:58 用户确认 K1–K16 全部采用推荐值，开始 P0 → P1 实施。

| 编号 | 问题（通俗问法） | 选项 | 推荐 | 影响阶段 |
|---|---|---|---|---|
| K1 | 要不要按 R2 终极目录整体整理（server.js/extension.js/obsidian 进 `hosts/`，prompt/ 拆成 library/、todos/、historylog/、backups/，frameworks/ 到根）？ | A 按 R2 / B 只迁框架与 Library、宿主入口不动 / C 保持现状 | A（=D11-A + H1-A） | P1 |
| K2 | 框架目录放哪里？ | A 根目录 `frameworks/` / B `assets/frameworks/` | A（=H2-A） | P1 |
| K3 | 数据目录命名 | A `todos/ historylog/ exports/ backups/ logs/` / B 统一包一层 `data/` | A（=H4-A） | P1 |
| K4 | 后端接口地址要不要改？ | A `/api/*` 不变、只换内部路径 / B 改为 `/api/library/*`、`/api/todos/*` | A，B 留到 P4（=H5） | P1 |
| K5 | 当前 todo/Library/HistoryLog/logs 怎么重置？ | A 直接删除 / B 先移到 `tmp/reset-<时间戳>/` 保留，新结构可用后由你删 | B（=D10-B） | P0 |
| K6 | 运行数据是否退出 Git？现 Git 跟踪 todo/ 30 个、prompt/.historylog/ 35 个、prompt/template/ 等 53 个文件；`git rm --cached` 只取消跟踪，磁盘文件不动 | A 退出跟踪，数据不随代码提交 / B 继续跟踪 | A（11:58 已批准该 Git 操作） | P1 |
| K7 | `library/` 与 `frameworks/` 是否进 Git 和插件包？ | A 进（作为默认库随包发布） / B 不进 | A（25.6） | P1 |
| K8 | P0 基线要留哪些记录？ | A Git 状态 + Library 每条 ID/用途/文件 + 数据清单写到 `tmp/reset-<ts>/BASELINE.md` / B 不记录 | A | P0 |
| K9 | 备份文件命名与保留数 | A `<原名>.<时间戳>.<原因>.bak`、保留 50 / B 现状 | A（25.6，可改数） | P1 |
| K10 | 三宿主验收在哪台机器做？ | A 当前 Windows（独立 HTTP/VS Code/Obsidian） / B 仍要 Mac | A（=D12） | P4/P5 |
| K11 | “模板配置”和“Deck 规则来源”是否合并为一个区域、内部两个子页签，状态分开？ | A 合并、状态独立 / B 角色感知单一列表 / C 共用状态 | A（=D2） | P2 |
| K12 | Deck 交付后写几条 journal？ | A md+json 两条 / B 成对对象 / C 只 md | A（=D3） | P2 |
| K13 | 主指令任务定位 | A 输入框架→按主指令生成后续底稿，声明范围 / B 框架类主指令 / C 阶段 A 直接出成品 / D 自动全树 | A（=D4） | P2/P3 |
| K14 | 诊断强度 / 工期口径 / 知识清单 | D5-A 强校验+非阻断质量提示；D6-A 0 天明确、未知另状态、记 asOf/时区；D7-A md 全清单 | A/A/A | P2/P3 |
| K15 | 交付包形态 | A `exports/<bundle>/` 含 Deck.md/json、README、可选 knowledge/ 与 zip，可打开目录、复制 md / B 仅另存为 / C 现状 | A（=D9） | P2 |
| K16 | Module 片段化排在什么时候 | A 紧跟 P2 之后（P2b） / B 先做 P3 再回头做 | A（=M3，只定顺序） | P2b |


> **2026-12-23 12:10 实施状态：P0 基线冻结与 P1 代码结构整理已完成**（数据整体移到 tmp/reset-20261223115908/ 保留；十文件测试 134/134、退出 0；源码资产检查 32 文件通过；vite build 退出 0）。实施细节与证据见 tmp/P1-实施记录.md（gitignore，不发布）。三宿主安装验收仍留到 P4/P5。下一步 P2（D1/D2-A/D3/D4/D5/D9）。

实施时默认同步（不需单独决策）：README/AGENTS/验证文档按新路径更新；根目录 md、`tmp/`、`logs/` 原地不动、不删除；`scripts/vcsop-data.js` 冻结，P5 再决定重写或退休；不 commit、不发布，提交由你决定。
> **2026-12-23 15:50 注记（C 方案 + D3～D7 已实施）**：用户确认 Prompt 包子页签只使用一般模板（D1=C、D2 跟随：已选非 general 标黄 + 一键移出）；Deck 规则栈改为上下三段（主指令 / 补充规则 / Module 追加页，Module 默认折叠），段内结果 2/3 + 已选 1/3（D4/D5）；规则区新增搜索/标签/仅常用、“全部加入（筛选）”、常用规则区与“添加全部规则”（D6/D7），移除“从 Prompt 包加入规则”与误报诊断；D3 移除“Prompt 包一般模板未进入 Deck”提示。CSS 版本 2026122324。证据：optimization-layout 14/14；13 文件全量 166/166、退出 0（tmp/L7-full-test.log）；vite build 退出 0（tmp/L7-vite-build.log，仅既有无害动态导入提示）。未 commit、未发布，P4 暂缓。
> **2026-12-23 16:10 注记（P4/D4 Vite 三宿主接入已实施，代码层）**：用户确认滚动条维持方案 A；P4 范围按 25.7 执行——5 入口 Vite 构建；`scripts/build-frontend.js` 构建 + 自检（页面只引用 `assets/*.js`、不含 `src/`、12 项运行时静态文件齐全，报告 `tmp/frontend-build.json`）；`build-obsidian.js` / `build-vscode.js` 先调用前端构建，再把 `dist/` 平铺到包根，包布局与 `server.js` BASE_DIR 规则不变；`package.json.files` 移除 `src/**`；`server.js` 新增 `VCSOP_STATIC_DIR` 静态根覆盖（开发/测试直连 dist，插件包不受影响）。真实产物：`release/vibecodingsop/` 163 文件、34 项必需资产通过；`release/vibecodingsop-1.0.23.vsix` 165 条目、34 项通过（旧 1.0.22.vsix 按原脚本规则被替换）。包内冒烟：5 页 200、哈希脚本 200、经典脚本 200、无 `src/` 引用。14 文件自动测试 **169/169、退出 0**（`tmp/P4-full-test.log`）。**P4 门槛“三宿主实机加载”待用户在 VS Code / Obsidian / 独立 HTTP 中安装新包验收；未 commit、未发布。** 详见 `tmp/P4-实施记录.md`。

> **17:05 追加（未 commit）：** 用户选方案 A：展开区内容框高度 = 视口 − 内边距 − 其他块（标题行、折叠区、Deck 预览块、状态行）− 区间距，最小 160px；内容在框内滚动，三个区域标题行始终可见，右侧“已选文件/文件夹”随之在框内吸顶；ResizeObserver（观察其他块）+ window resize 重算，折叠时清除内联高度。Deck 诊断改为检查清单：7 组检查（结构/范围/主指令/补充规则/Module/工期/知识清单），全部通过显示绿色“✔ 检查通过：7 项检查未发现阻断或提示”并列出检查项与摘要；有问题时显示 ✖ 阻断/提示计数、逐项状态（阻断/提示/说明）与“发现的问题（逐条）”，info 单独列出，不再出现“无诊断。”。布局测试 19/19；14 文件全量 **174/174、退出 0**（`tmp/P4c-full-test.log`）；Vite build 退出 0；CSS 版本 2026122326。需浏览器手动验收；未 commit、未发布。

> **17:30 追加（未 commit）：** ① Module 追加页恢复标题行（与前两段同款蓝左色条，只去掉折叠按钮）；② 主指令/补充规则结果改为逐行列表；③ 17:05 方案 A 的 JS 计算改为 CSS flex：容器固定 100vh、状态行回到正常流紧贴内容，展开区 flex 占满剩余高度在框内滚动，消除 Library 与状态行之间的大间隙；④ Deck 预览块改为与 Library 平级的可折叠块（标题行折叠/展开按钮，展开时与 Library 按 2:1 分配高度），生成后不再把 Library 挤出视口。布局测试 20/20；14 文件全量 **175/175、退出 0**（`tmp/P4d-full-test.log`）；Vite build 退出 0；CSS 版本 2026122330。需浏览器手动验收；未 commit、未发布。

> **17:52 追加（未 commit）：** 17:30 的改动引入回归（状态行被顶出视口、Deck 生成按钮不可见），已用无头 Chromium 实测定位并修复三处根因：① 展开区 flex 被 ID 选择器覆盖 → 17:46 段同等优先级覆盖；② 手风琴折叠回调互相覆盖 has-expanded → syncRow() 按整行同步；③ 预览块内联 display:block 覆盖 flex → 改 display:flex。按用户要求状态行恢复固定视口底部（容器预留 27px）。实测 9 个场景状态行均在底部、无容器溢出、生成按钮可见、预览展开时 Library 仍可见。布局测试 20/20；14 文件全量 **175/175、退出 0**（`tmp/P4e-full-test.log`）；Vite build 退出 0；CSS 版本 2026122352。未 commit、未发布。

> **18:02 追加（未 commit）：** 三个区域全部折叠时，Deck 预览块去掉 60vh 上限、独占剩余高度，下边界紧贴状态行上沿（实测预览 96–836、状态行 837–860）；Library 同时展开时仍按 2:1 分配。布局测试 20/20；14 文件全量 **175/175、退出 0**（`tmp/P4f-full-test.log`）；Vite build 退出 0；CSS 版本 2026121803。未 commit、未发布。

**25.7 补充（2026-12-23 18:09）**：交付目录 ID 改为本地时间 `deck-YYYYMMDD-HHMMSS-xxxx`（`bundleIdFor`）；旧 exports 目录不改名。全量测试 176/176。

> **22:19 P4 三宿主代码路径验收：** 1.0.26 已重新打包（VSIX 1022.3 KB；Obsidian 包 163 文件、34 项资产）；全量 176/176；dist 与 Obsidian 包各 16 项 HTTP 冒烟 + 无头 Chromium 5 页 0 错误；已安装 VSIX 1.0.26，模拟宿主驱动 extension.js / 打包 main.js 全部通过（start/stop/默认库补齐）。真实 VS Code / Obsidian UI 手动验收仍待用户；发现默认库含测试模板、包内 debugLog=true，记入 P5。详见 tmp/P4-验收记录.md。未 commit、未发布。
