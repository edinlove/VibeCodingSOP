# Deck 三阶段内容框架开发计划

> **状态：设计确认中，尚未开始功能代码。** 本文是当前 Deck 内容框架功能的实施依据。已有设计见 [VCSOP-Builder输出与Deck内容框架衔接设计方案-V3](./VCSOP-Builder输出与Deck内容框架衔接设计方案-V3.md)，但 V3 中关于规则默认全选和固定全局 LLM 指令块的部分已被本计划修订。

**目标：** 在不改变 todo v2、parser、旧 Builder-md/json 的前提下，先让 Optimization 的 Deck 按钮生成一对可交给任意大模型使用的“中性内容框架包”；后续再由 Deck Studio 将完整底稿转换为面向具体场合的汇报脚本，最后编译为 PPT 或网页等最终产物。

**架构：** 全流程严格分为三个阶段。阶段 A 只整理导图结构、节点事实、元数据、显式选择的规则和知识库清单；阶段 B 才引入受众、意图、叙事、阅读密度和页数；阶段 C 才引入具体视觉主题、版式和输出格式。每一阶段有自己的数据真源，后一步不得静默改写前一步的结构或事实。

**技术栈：** 原生 HTML/CSS/JavaScript、ES modules、Node 内置模块、`js/parser.js` UMD、local HistoryLog；不增加外部依赖，不调用 LLM API，不引入数据库。

**范围：** 本计划位于项目根目录，符合本项目“所有生成 Markdown 在根目录”的约定。当前不 commit、不发布；验证产物只写 `./tmp/`；B1 完成并经 Mac 验证后，才进入 D4/D5。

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
| Q5 | 用户修订 | Library 规则默认不选；框架规则默认不选；两者均允许多选，不能默认全选 |
| Q7 | 7W1 | 工作区输出文件清单与“请一并上传实际文件”的提示，不内嵌本地文件全文 |
| Q8 | 8B | 一个 Deck 按钮，同时生成 `-Deck.md` 与 `-Deck.json` 一对文件 |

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
  Optimization 的 Deck 按钮
  导图结构 + 节点正文/Journal + 元数据
  + 主 LLM 指令模板 + 补充规则模板 + 框架规则 + 工作区文件清单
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
| Library 规则、框架规则 | 显式选择并做快照 | 作为来源可回查 | 不改写 |

### 2.2 阶段 A 的名称与文件名

界面继续用简洁的 **Deck** 按钮，因为用户已确定命名；产物的真实定位是“Deck 内容框架包”，而不是 PPT 或演示稿。

- 单节点：`<文件基名>-<节点标题>-<YYYYMMDDHHMMSS>-Deck.md` 与 `.json`。
- 多选或未选：`<文件基名>-<YYYYMMDDHHMMSS>-MultiDeck.md` 与 `.json`。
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
| 规则层 | 主 LLM 指令模板、Library 补充规则、框架模板投影 | 约束大模型如何写完整底稿 | 不覆盖结构或事实 |
| 知识层 | 工作区文件清单 | 告诉用户应随 Deck 文件一并交给大模型的资料范围 | 不覆盖前四层 |

### 3.2 固定优先级

1. 结构层（不可变）。
2. 事实层（不可被模板改写）。
3. 元数据层（只用于解释、汇总、风险和角色）。
4. 主 LLM 指令模板。
5. Library 补充规则（按用户手动顺序）。
6. 框架规则（按用户手动顺序）。
7. 工作区知识层（可引用资料，不是规则）。

框架要求某章节而导图没有对应节点时，生成 `FRAMEWORK_GAP` 诊断和 `{{待补}}`，不自动新增节点、章节或事实。规则之间无法机械判断的语义冲突会保留来源并写入诊断；不让系统伪造“已解决”的结论。

### 3.3 选中范围（待最后确认）

推荐规则：

- 没有选中节点：输出整棵导图。
- 选中一个或多个节点：输出每个选中节点及其完整子树；对于保证路径连续所需的祖先，只写为结构上下文，并保留原顺序。
- 多选分支按整棵树 DFS 的原顺序合并；重复祖先只出现一次。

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
    "priority": ["structure", "facts", "metadata", "instruction", "libraryRules", "frameworkRules", "knowledge"]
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
  "rules": { "library": [], "frameworks": [] },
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
5. Library 补充规则的来源信息和全文。
6. 框架规则的有效投影。
7. 工作区文件清单与“请一并上传相应文件”的提示。
8. Module 专题、进度总览、总结与复盘。
9. 待补、规则冲突、空正文、逾期等诊断。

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
5. 成功后才向父页面发送一次 `UPDATE_JOURNAL`；journal 只写 MD 主文件，MD 内指向 JSON 同伴。
6. 旧 Builder 继续走原单文件接口，行为完全不变。

---

## 5. Library 模板：主 LLM 指令与补充规则

### 5.1 为什么需要新增 Deck 用途字段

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

旧模板没有该字段时，按 `general` 处理；不自动猜测，不批量迁移。导入新模板默认也是 `general`。模板禁用、删除、角色变化或正文无法读取时，Deck 生成前校验并给出 Toast/诊断。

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

- 默认不选。
- 不提供“默认全选”或“全部加入 Deck”。
- 用户可逐项选择多个 `rule` 模板并上移/下移，顺序即优先级。
- Library 规则不可覆盖主指令、结构或事实。
- 用户若逐项把全部规则都选中，系统允许；“不能默认全选”不应变成限制用户明确选择。

### 5.4 Library 管理交互

在 Library 的导入/编辑弹窗中增加“Deck 用途”下拉：一般模板 / LLM 指令模板 / 规则模板。Library 卡片显示角色徽标，并支持按 Deck 用途筛选。该字段写入模板对象顶层，保留现有类型、标签、作用域、模型、排序等逻辑。

---

## 6. 框架模板：定义、选择时点、交互与 Deck 文件关系

### 6.1 框架模板是什么

现有 `templates/frameworks/` 下的 `generic`、`academic-research`、`paper-reading`、`book-reading` 是**可复用的整体内容结构规则资产**。一个框架模板包含：

- 适用场景、标签、描述。
- 骨架标题与填写提示（`title`、`hint`、`type`、`required`）。
- 质量检查项。
- 目前还带有叙事、阅读模式、页数、默认视觉模板、slideRole/layout/rel 等过去为 Deck Studio 准备的字段。

在阶段 A，框架模板**不是本次导图的独立章节，也不直接生成 PPT**。它的作用是检查“当前导图是否覆盖了某项研究/阅读/报告应考虑的主题”，再把缺口列为 `FRAMEWORK_GAP`，供 LLM 在完整底稿中标记待补。

### 6.2 三阶段中的选择时点

| 选择 | 阶段 | 作用 | 不做什么 |
|---|---|---|---|
| 内容框架模板 | A，Optimization 的 Deck 规则来源区 | 作为覆盖检查、填写提示、质量要求 | 不改导图、不造章节、不选视觉模板 |
| 汇报场景配置 | B，Deck Studio 配置面板 | 受众、意图、结果、叙事、阅读密度、时长/页数 | 不改 A 的源结构和事实 |
| 视觉/渲染模板 | C，Deck Studio 编译区 | 主题、配色、字体、具体 layout、输出目标 | 不改 B 的中间脚本内容 |
| 新建自框架导图 | A 之前的独立创作入口（P0 后） | 用框架创建新的 todo 导图，再由用户补充 | 不等同于 Deck 按钮输出 |

### 6.3 阶段 A 的“有效规则投影”

框架的原始 JSON 不应把汇报和视觉字段偷带入中性内容框架。Deck 文件写入的是可追溯的有效规则投影：

| 原始字段 | 阶段 A 是否进入规则投影 | 用途 |
|---|---|---|
| id、name、description、tags、useCases | 是 | 来源与适用范围 |
| skeleton 的 title、hint、type、required | 是 | 覆盖检查、填写提示 |
| qualityChecks | 是 | 完整底稿质量检查 |
| narrative、readingMode、defaultTemplate、slideBudget、briefHints | 否 | 留到阶段 B |
| variants | 否 | 留到 P0/P5 的框架实例化 |
| slideRole、layout、rel | 否 | 留到阶段 C 的呈现/布局编译 |

Deck JSON 保存 `id`、原始路径、原始内容 hash、选择顺序和有效规则投影。这样以后改了内置框架，旧 HistoryLog 的含义仍保持不变。

### 6.4 Optimization 的交互建议

新增独立的 **“Deck 规则来源”** 区，不和旧 Builder 的“模板配置”选择状态混用：

1. **主 LLM 指令**：只显示 `llmInstruction` 的生效 Library 模板；单选；未选时 Deck 按钮禁用。
2. **Library 补充规则**：只显示 `rule` 的生效模板；复选、多选、↑↓排序；默认无。
3. **框架规则**：从 `templates/frameworks/index.json` 读精确 ID；复选、多选、↑↓排序；默认无。
4. **一般模板**：显示为不可加入 Deck 的灰色提示，引导用户到 Library 修改 Deck 用途。
5. **生成前预检摘要**：来源节点数、规则数、文件清单数、空正文数、结构/规则诊断数。它不是阶段 B 的受众/页数确认面板。
6. 页脚新增按钮文案：**`Deck（内容框架）`**，放在旧 Builder-md / Builder-json 旁边。

当前 Obsidian 构建脚本没有复制 `templates/`。B1 为使三宿主可用，需要把 `templates/frameworks/` 随 Obsidian 构建复制；VS Code 打包需显式验证未被 `.vscodeignore` 排除。Vite 发布接入仍留在 D4，不提前开展 D4。

---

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

## 8. 待最终确认的设计契约

以下条目是实现前仅剩的产品选择。用户已确认的决策不再重复询问。

| 编号 | 选项 | 推荐 |
|---|---|---|
| T1 | Deck 角色存储：T1A 顶层 `promptTemplateDeckRole`；T1B 放入 metadata；T1C 复用标签/类型 | T1A |
| T2 | 旧模板无 Deck 角色：T2A 视为 `general`，不进 Deck；T2B 视为 `rule` | T2A |
| T3 | 主 LLM 指令数量：T3A 每次恰好一个；T3B 一个主指令 + 补充指令；T3C 多个对等主指令 | T3A |
| T4 | 首个主指令模板：T4A 新增一份可编辑的内置“内容框架→完整底稿”模板（不自动选择）；T4B 不新增，由用户将现有或新建模板标为主指令 | T4A |
| T5 | 规则优先级：T5A 主指令 > Library 规则 > 框架规则，各组内手动排序；T5B Library/框架合成一个跨组总规则栈 | T5A |
| T6 | 框架写入 Deck：T6A 写“阶段 A 有效规则投影”，过滤汇报/视觉字段；T6B 写完整原始 framework.json 并标记无效字段 | T6A |
| T7 | md/json 保存：T7A 新增成对保存接口（预检 + staging + 回滚）；T7B 顺序保存，允许残留半对 | T7A |
| T8 | 无选中节点范围：T8A 输出整棵导图；T8B 禁止生成并要求选节点 | T8A |
| T9 | 选择多个框架：T9A 允许多选，分别做覆盖检查且记录潜在冲突；T9B 只允许一个 | T9A |
| T10 | 视觉模板时点：T10A 阶段 C 才选具体视觉模板；T10B 阶段 B 锁定视觉模板 | T10A |
| T11 | 规则/内容大小限制：T11A 规则输入 256 KiB 警告、1 MiB 阻止；完整 Deck 1 MiB 警告、4 MiB 阻止；T11B 只警告 | T11A |

推荐最终组合：`T1A T2A T3A T4A T5A T6A T7A T8A T9A T10A T11A`。

---

## 9. B1 实施任务（待第 8 节确认后开始）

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

### Task 4：加载框架资产并实现独立 Deck 规则来源区

**文件：**
- 新建：`src/pages/prompt-optimization/deckRules.js`
- 修改：`src/pages/prompt-optimization/state.js`
- 修改：`src/pages/prompt-optimization/index.js`
- 修改：`prompt-optimization.html`
- 修改：`styles/prompt-optimization.css`
- 修改：`scripts/build-obsidian.js`
- 必要时修改：`server.js`（只读框架索引/内容接口）

**接口：**
- `S.deckSelection = { instructionTemplateId, libraryRuleTemplateIds, frameworkIds, moduleMode }`
- `loadDeckRuleSources() -> Promise<DeckSources>`
- `validateDeckSelection() -> diagnostics`

**验收：** Deck 选择与旧 `S.selectedTemplates` 完全独立；默认均为空；无主指令不可生成；框架按精确 id 读取并做 hash 快照；三宿主构建路径可访问。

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

**验收：** JSON 是机器真源；MD 是同一快照投影；包含主指令完整快照、规则完整快照、框架有效投影、工作区清单；不含 brief/narrative/readingMode/slideBudget/视觉模板/vcsop-deck node block。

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
| R-A02 | 单节点、多节点、无选中节点 | 范围符合 T8；path 和祖先上下文正确 |
| R-A03 | P 在章层、空正文、取消节点 | 不伪造内容；输出诊断；C 不进正文 |
| R-A04 | Module 跨多个层级 | 原树不重排；附录/专题按设置产生 |
| R-A05 | 状态、主线、Priority、EstDays | 进度总览与总结复盘的计数、逾期、下一步排序正确 |
| R-A06 | 主指令缺失/模板不可读 | 阻止生成，Toast 和 JSON 诊断明确 |
| R-A07 | 多个 Library 规则、多个框架 | 顺序、快照、来源、冲突诊断正确；不成为导图章节 |
| R-A08 | 工作区 7W1 | 只输出文件清单和上传提示，不读取本地文件全文 |
| R-A09 | 同秒文件冲突 | md/json 均不覆盖、均不新建、journal 不更新 |
| R-A10 | 第二文件写入失败 | 清理本次第一文件；返回恢复错误；不更新 journal |
| R-A11 | 旧 Builder-md/json | 内容语义不变，只修复同级 UUID 顺序 bug |
| R-A12 | 阶段边界 | 阶段 A 产物无 brief、narrative、readingMode、slideBudget、视觉模板或节点注解块 |

---

## 11. 后续文档同步范围

确认第 8 节后，实施前先将以下已有文档对齐为本计划的三阶段定义：

- [VCSOP-Builder输出与Deck内容框架衔接设计方案-V3](./VCSOP-Builder输出与Deck内容框架衔接设计方案-V3.md)：将默认全选和固定指令块标为废止。
- [VCSOP-Deck框架模板说明](./VCSOP-Deck框架模板说明.md)：将受众/页数/阅读模式/视觉模板移到阶段 B/C；删除“向节点正文写 `vcsop-deck` 围栏”的提案。
- [VCSOP × pku_ppt_try 分层融合方案：Deck Studio](./VCSOP-Deck分层集成方案.md)：将旧 `outline.json` 明确归为阶段 B；阶段 A 使用内容框架包；修正文档中的过期决策引用。
- [README](./README.md)：只记录已实现功能和当前开发状态；不提前宣称 Deck 已完成。

---

## 12. 不在本轮 B1 做的事

- 不调用任何 LLM API，不保存 API Key，不做模型选择。
- 不生成完整底稿；Deck 按钮只生成框架包。
- 不做 Deck Studio、页面预览、HTML 幻灯片、PPTX、PDF、长页、卡片、布局编译。
- 不写 `vcsop-deck` 注释块到节点 body，不改变 parser/todo v2/meta。
- 不实例化框架为新 todo、不导入外部框架文档、不做自定义框架提取。
- 不提前做 D4/D5；只有必要的框架资产复制支持属于 B1 功能依赖，不等同于 Vite 三宿主打包接入。
- 不 commit、不发布。
