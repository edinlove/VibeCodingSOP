# VCSOP-Deck 阶段 B（汇报脚本）整体方案

> 2026-12-24 19:00，应你的要求输出：先看方案，再决定阶段 B/C 是否放进 1.0、放进哪些子集。**本文只写方案，不实施代码。**
> 依据：《VCSOP-Deck三阶段内容框架开发计划》第 2 节（三阶段架构与边界）、第 25.7 节（P6 “Deck Studio P0” 记为另行立项）；《VCSOP-Deck分层集成方案》第 1.5、3.2a、3.3 节（outline、brief、readingMode、narrative 的来源）。

---

## 1. 阶段 B 是做什么的

阶段 A（已实现）把导图整理成**中性的内容框架包**（`-Deck.md/.json`），由你交给任意大模型，产出**完整底稿**（完整文档、完整研究报告、完整讲稿）。完整底稿对一次具体汇报来说太长、太散：它没有受众、没有时间限制、没有“这次汇报要说服谁做什么”。

阶段 B 的任务，就是**把“完整底稿 + 这次汇报的场景配置”变成一份面向一次汇报的中间脚本**。这份脚本按页（slide）组织：每页有标题、一句话主旨、要点、数据、备注，并且**每个事实都能追溯回导图节点**。它是阶段 C（网页 PPT / PPTX / PDF / 长页 / 卡片）唯一的输入。

阶段 B **不做**：选视觉主题、选版式、选配色、生成 HTML/PPTX（这些是阶段 C）；也**不改**导图结构、节点正文、元数据。

---

## 2. 与阶段 A、C 的边界（沿用第 2.1 节，补充实现细节）

| 对象 | 阶段 A（已实现） | 阶段 B（本方案） | 阶段 C（预研） |
|---|---|---|---|
| 导图树、正文、Journal | 真源，原样整理 | 只能引用（节点 id/path） | 只能引用 |
| Type/Status/Module/工期等 | 标签、汇总 | 组织成叙事顺序 | 只用于展示 |
| 完整底稿 | 不生成 | 输入（可缺省，直接从框架生成草稿） | 不读 |
| 受众、意图、期望结果、核心结论 | 不出现 | **配置项** | 只读 |
| 叙事模式、阅读模式、页数/时长 | 不出现 | **配置项** | 只读 |
| 视觉主题、字体、配色、版式 | 不出现 | 最多记录“风格约束”（如正式/轻松） | 选择与实现 |
| 产物 | `vcsop-content-framework/1` | `vcsop-deck-script/1` | 待定（如 `vcsop-deck-render/1`） |

三条硬规则：

1. **B 不新增事实。** 脚本里的每个要点必须带 `sourceRefs`（节点 id 或阶段 A 包内的条目路径）。没有来源的内容只能是“待补”占位（`{{todo:…}}`），不能写成断言。
2. **B 不改 A。** 阶段 A 包是归档，B 只记录 `framework.bundleId + sourceHash`；A 重新生成后，B 会提示“源已变化，请复核”，但不自动合并。
3. **B 不选视觉。** 页上只写“需要一张对比图”这类内容意图（`visualIntent`），不写 layout 名称、配色、字号。

---

## 3. 关键决策：阶段 B 由谁来“执行”（请先看这一节）

VCSOP 1.0 的原则之一是**工具本身不调用大模型**（阶段 A 也是这么设计的：生成包，交给任意大模型）。阶段 B 同样需要“理解完整底稿、重写成汇报脚本”，这本质上是一次 LLM 推理。因此有三条路线：

| 路线 | 做法 | 优点 | 代价 | 建议 |
|---|---|---|---|---|
| **B-LLM-外部（推荐 1.0 采用）** | VCSOP 生成“阶段 B 生成包”（`-Brief.md`），包含场景配置、阶段 A JSON 快照、B 输出规范和指令模板；你交给任意大模型；把输出的 `-Script.json` 导回 VCSOP 校验、预览、交付 | 与阶段 A 一致；模型任选；离线可用；实现可控 | 需要一次复制粘贴 | 1.0 子集 |
| B-LLM-内置 | 在 VCSOP 里配置 API Key / 模型，由插件直接调用 | 一键完成 | Key 管理、费用、网络、跨端配置（网页/VS Code/Obsidian 都要改）、失败重试 | 另立项，不进 1.0 |
| B-LLM-人工 | 完全不经过 LLM，纯人工在表格里写页 | 最稳 | 工作量大 | 不需要单独做：导入校验器同时支持手写 JSON |

**推荐：1.0 内只做“B-LLM-外部”路线**。它与阶段 A 的使用习惯相同（生成包 → 交给模型 → 回填），不引入密钥与网络依赖，也不会让三端行为分叉。

---

## 4. 场景配置（brief，阶段 B 输入）

在生成 B 包前填写，保存到 `historylog/` 的同名 `-Brief.json`（可复用上次配置）。所有字段都有默认值，可只填必填项。

| 字段 | 必填 | 默认 | 说明 |
|---|---|---|---|
| `audience` 受众 | 是 | — | 如“学院答辩评委”“部门负责人”“客户决策层” |
| `intent` 意图 | 是 | — | 如“说明研究进展”“争取预算”“评审方案” |
| `outcome` 期望结果 | 是 | — | 汇报后希望对方做什么（通过/批准/提问点） |
| `coreMessage` 核心结论 | 否 | 空 | 一句话主旨；空则由 LLM 从底稿提炼并标注“待确认” |
| `scenario` 交付场景 | 否 | `presentation` | `presentation` 现场讲 / `reading` 会后阅读 / `handout` 讲义 |
| `durationMin` 时长（分钟） | 否 | 15 | 现场讲时用于估算页数与每页时间 |
| `slideBudget` 页数区间 | 否 | 12–22 | `min/max` |
| `readingMode` 阅读模式 | 否 | `balanced` | `text` 密（阅读版）/ `balanced` / `presentation` 疏（讲稿版）；决定每页要点条数与备注 |
| `narrative` 叙事模式 | 否 | `pyramid` | `pyramid` 结论先行 / `narrative` 情境→冲突→解决 / `instructional` 讲解 / `showcase` 展示 / `briefing` 中性汇报 / `custom` |
| `language` 语言 | 否 | 中文 | — |
| `tone` 语气 | 否 | 正式 | 只作风格约束，不选视觉 |
| `mustInclude` / `mustExclude` | 否 | 空 | 必须出现的章节/Module；必须排除的节点或敏感内容 |
| `modulePolicy` Module 处理 | 否 | `appendix` | `chapter` 专题章插正文 / `appendix` 附录 / `none` 不展开（与阶段 A 的 Module 追加页一致） |
| `sourceText` 完整底稿 | 否 | 空 | 阶段 A 之后由 LLM 产出的完整底稿文本（粘贴或选择工作区文件）；为空时直接基于阶段 A 包生成“骨架脚本” |

框架资产（`frameworks/*/framework.json`）里的 `narrative / readingMode / slideBudget` 默认值，作为新建 Brief 时的**初始值**，用户可改；框架规则本身不进入 B 包。

---

## 5. 产物格式（`vcsop-deck-script/1`）

```json
{
  "schema": "vcsop-deck-script/1",
  "kind": "vcsop-deck-script",
  "bundle": { "id": "script-20261224-201530-7f3a", "createdAt": "…", "jsonFile": "…", "mdFile": "…" },
  "framework": { "bundleId": "deck-20261224-153012-ab12", "sourceHash": "…", "mdFile": "…", "jsonFile": "…" },
  "brief": { "audience": "…", "intent": "…", "outcome": "…", "coreMessage": "…", "scenario": "presentation",
             "durationMin": 15, "slideBudget": { "min": 12, "max": 22 }, "readingMode": "balanced",
             "narrative": "pyramid", "language": "中文", "tone": "正式", "modulePolicy": "appendix" },
  "sections": [
    { "id": "s1", "title": "研究背景", "slideRole": "section",
      "slides": [
        { "id": "p3", "slideRole": "content", "title": "研究缺口",
          "keyMessage": "现有研究未覆盖 X 场景",
          "bullets": [
            { "text": "…", "sourceRefs": ["<nodeId>", "<nodeId>/<路径>"] }
          ],
          "dataPoints": [ { "label": "样本量", "value": "120", "sourceRefs": ["<nodeId>"] } ],
          "visualIntent": "对比图：三类方法覆盖范围",
          "speakerNotes": "讲 1 分钟，强调…",
          "locked": false }
      ] }
  ],
  "diagnostics": [ { "severity": "error|warn|info", "code": "UNSOURCED_CLAIM", "slideId": "p3", "message": "…" } ]
}
```

- `slideRole`：`cover` / `contents` / `section` / `content` / `closing`（沿用分层集成方案 3.2a）。
- `sourceRefs`：节点 UUID 或阶段 A JSON 内的路径（如 `modules[0].nodes[2]`、`knowledge[5]`），供追溯与阶段 C 取数。
- `locked`：用户在 Deck Studio 锁定的页，后续重生成不重排。
- MD 投影（`-Script.md`）：同一脚本的人读版，标题层级 = 章节 → 页 → 要点，末尾附诊断汇总与“待补”清单。JSON 是机器真源。

命名沿用阶段 A：`<阶段 A 基名>-Script.md/.json`，另有 `-Brief.json`（场景配置）与 `-ScriptPrompt.md`（交给 LLM 的生成包）。

---

## 6. VCSOP 内能离线做的部分（核心价值）

即使不调用 LLM，VCSOP 也能做很多确定性的工作，这些才是阶段 B 放进 1.0 的真正理由：

| 功能 | 说明 | 难度 |
|---|---|---|
| 生成 B 生成包 | Brief + 阶段 A JSON + 指令模板（Library 中 `llmInstruction` 用途的新内置模板，如“阶段 B：框架→汇报脚本”）→ `-ScriptPrompt.md`；可在 Library 查看/编辑原文 | 小 |
| 导入校验 | 读取 LLM 输出 JSON：schema、必需字段、`sourceRefs` 是否存在（对阶段 A JSON）、页数区间、每页要点数与 readingMode 匹配、标题长度、`{{todo:}}` 残留统计 | 中 |
| 数字溯源 | 抽出脚本中所有数字，逐个在阶段 A JSON 中查找；找不到 → `warn: UNSOURCED_NUMBER` | 中 |
| 诊断列表 | 与 Deck 诊断样式一致（阻断红色、提示黄色、信息绿色） | 小 |
| 预览与交付 | 预览 `-Script.md`（Markdown 渲染 + 目录）；“确认成对保存”写 `historylog/`；交付包写 `exports/`（复用阶段 A 的成对保存与交付机制） | 小 |
| 草稿骨架 | 不经过 LLM，直接把阶段 A 的树按页数预算映射为章节/页骨架（标题 + 来源节点，要点为空“待补”），供人工填写 | 中 |
| 单页编辑 | 在 Deck Studio 页内编辑标题/要点/备注，保存前备份 | 中 |
| 引用回填 | 与阶段 A 相同：保存后向选中节点追加 Journal 引用（B 脚本 md/json） | 小 |

---

## 7. 界面设计（建议）

**入口**：Prompt 面板新增第 5 个页签 **“Deck Studio”**（`deck-studio.html`，iframe 懒加载，与 Library/HistoryLog 同规则）。不放在 Optimization 页里，因为 B 是独立阶段、输入输出都更长，挤进现有四区域会破坏已确认的布局。

**布局**（参考 Library 分页卡）：

| 区域 | 内容 |
|---|---|
| 顶部工具条 | “从内容框架新建脚本”（选择 historylog 中的 `-Deck.json`）/“导入脚本 JSON”/刷新/关闭（复用 Library 样式） |
| 左栏：源 | 选中的阶段 A 包：基名、bundleId、节点数、生成时间、诊断状态；可展开查看章节树（只读） |
| 中栏：场景配置 | 第 4 节字段的表单；常用预设（“答辩 10 分钟”“周报 5 分钟”“评审 30 分钟”）可保存到配置 |
| 中栏：操作 | “生成 B 生成包”（复制/交付）→“导入 LLM 输出” → 诊断列表 → 预览 |
| 右栏：预览 | `-Script.md` Markdown 预览（目录在右侧、可折叠，与 Markdown 预览一致）+ “确认成对保存” |

**脚本管理**：脚本列表以 `historylog/*-Script.json` 为准（文件名即列表），新标记、搜索、分页规则与 HistoryLog 页一致；不做数据库。

---

## 8. 阶段 C 预研（只为说明边界，不实施）

阶段 C 的输入是 `vcsop-deck-script/1` + 视觉选择（主题 token：配色/字号/间距；版式能力：标题页/章节页/要点页/对比页/表格页/引用页；输出目标）。输出目标按投入排序：

1. **HTML 幻灯片**（网页 PPT）：单 HTML 文件，方向键翻页，`@media print` 输出 PDF；零第三方依赖，三端都能打开 → 最适合作为 C 的第一目标。
2. **PDF**：由上面 HTML 打印得到，不单独做。
3. **PPTX**：需要生成 OOXML 或引入第三方库（如 PptxGenJS），体积与许可要评估，列为后续。
4. **长页/卡片**：复用同一脚本的不同渲染器，后续。

阶段 C 有“呈现锁定”概念（`deck.spec.json`：模板 id、色板、字号、页序），重新编译时未改动的页输出不变，便于回归比对。

---

## 9. 风险与对策

| 风险 | 对策 |
|---|---|
| LLM 输出不是合法 JSON / 字段缺失 | 生成包内附 JSON 模板与严格约束；校验失败显示具体错误，可“复制错误重试” |
| 数字/结论无来源（幻觉） | `sourceRefs` 必填；数字溯源；无来源只能写“待补” |
| 阶段 A 包被重新生成，B 脚本过期 | 记录 `sourceHash`；不一致时提示“源已变化”，不自动覆盖 |
| 页数/时长失控 | 页数预算校验；超预算阻断，接近上限提示 |
| 脚本内容过长导致 LLM 截断 | 生成包记录分段建议（按章节），允许分章导入合并 |
| 敏感内容出现在脚本里 | `mustExclude` 过滤 + 交付前预览确认 |

---

## 10. 工作量与 1.0 子集建议

| 子集 | 范围 | 估算 | 1.0 建议 |
|---|---|---|---|
| **B-1 最小闭环** | 场景配置 + B 生成包（内置指令模板）+ 导入校验（schema/sourceRefs/页数/要点数）+ 预览 + 成对保存 + Journal 回填 + 交付 | 2–3 开发日 | **建议 1.0 做** |
| **B-2 质量增强** | 数字溯源、草稿骨架（不经 LLM）、单页编辑与锁定、诊断样式、预设 | 2–3 开发日 | 可选，1.0 后或 1.0 内如时间允许 |
| **B-3 应用内 LLM** | API Key、模型选择、调用、重试、费用提示、三端配置 | 5+ 开发日 | 不进 1.0 |
| **C-1 HTML 幻灯片编译** | 主题 token + 6 种版式 + 打印 PDF + 呈现锁定 | 5–8 开发日 | 1.0 后再定 |

**门槛**：B-1 完成后，自动测试（deck-script 校验、生成包、导入、交付、引用回填）+ 三宿主实机一轮“生成包 → 粘贴给 LLM → 导回 → 交付”。按你之前确定的验收顺序，实机先验网页与 Obsidian，再验 VS Code。

---

## 11. 需要你决策

| # | 问题 | 选项（推荐加粗） |
|---|---|---|
| D1 | 阶段 B 是否放进 1.0 | **只放 B-1** / B-1+B-2 / 全部 / 都不放（1.0 后立项） |
| D2 | B 的执行路线 | **B-LLM-外部（生成包交给任意大模型）** / 内置调用（另立项）/ 只做人工骨架 |
| D3 | 入口位置 | **Prompt 面板新增“Deck Studio”页签** / Optimization 页新增区域 / 暂不做界面，仅 CLI 脚本 |
| D4 | 完整底稿如何提供 | **粘贴文本或选工作区文件（可选）** / 必须提供 / 不提供，只做骨架 |
| D5 | 输出格式 `vcsop-deck-script/1` 的字段 | **按第 5 节** / 需要增删字段（请指出） |
| D6 | 是否同时做“草稿骨架”（不经 LLM） | 做 / **不做（B-1 只做生成包与校验）** |
| D7 | 阶段 C 是否同时出详细方案 | **1.0 后** / 现在出（仍不实施） |

你回复后，我会把结论写进《开发计划》第 25.7 节（P6 拆成 B-1/B-2/…），并按结论实施或等待。
