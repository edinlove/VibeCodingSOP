# VCSOP 阶段 A 中残留的阶段 B/C 功能排查清单

> 2026-12-25 10:30，只读排查，不改代码、不改数据。判定口径取自《VCSOP-Deck 阶段 B（汇报脚本）整体方案》第 2 节（与阶段 A、C 的边界）、第 3.2/3.3 节（阶段 B/C 专属字段与拦截名）、第 3.4 节（框架层不进入阶段 A 包）。
> 排查范围：`src/`、`js/`、`hosts/`、`index.html` 与 4 个独立页面、`seeds/`（内置库与框架）、数据目录 `vcsop/`（当前 Library 与 4 个框架）。脚本 `tmp/scan-phase-b-leak.js`，原始结果 `tmp/phase-b-leak-scan.txt`。

## 0. 结论

| 区域 | 是否有阶段 B/C 配置 | 说明 |
|---|---|---|
| **Optimization 选项卡页**（元数据整合 / 工作目录 / Library 模板与 Deck 规则 / Deck 预览） | **没有 B/C 配置项**，只有 2 处措辞可能引起误解 | “Module 追加页”“N 页”是内容附录计数，不是幻灯片页；内置 LLM 指令模板允许写成“书面讲稿” |
| **Library 选项卡页**（模板库） | **没有 B/C 配置项** | 弹窗字段只有 名称/类型/Deck 用途/来源/片段类型/内置对照/标签/作用域/描述/模型/内容/ID/版本/时间/生效/收藏/排序/作者；卡片与筛选也没有受众、页数、时长、主题 |
| **框架层**（“框架”按钮的框架管理、“从框架新建”） | **有，且最多** | `framework.json` 仍带叙事、阅读模式、页数、受众/意图/期望结果、视觉主题、版式、页类型等字段；框架页的 Markdown 预览直接显示含这些字段的 `outline.md`；schema 仍把叙事/阅读模式设为必填 |
| **Deck 生成包**（阶段 A 产物） | **已拦截，无泄漏** | `js/deck-framework.js` 的 `PHASE_B_LEAK` / 阶段 C 字段表检查顶层、每个节点、每个 Module 追加页；测试覆盖 |
| 框架实例化（新建导图） | 无泄漏 | `js/framework-instantiate.js` 只写 title/type/hint/example，slideRole、layout 等不写入 todo |

---

## 1. 清单：Optimization 选项卡页

| # | 位置 | 发现 | 阶段 | 当前表现 | 严重度 | 建议（待你决定，本轮不实施） |
|---|---|---|---|---|---|---|
| O-1 | Library 模板与 Deck 规则 → Deck 规则栈 → “Module 追加页（1 个 Module；片段模板来自 Library → 片段模板）” | 术语“追加页”里的“页” | 命名 | 可点击、可用；这里“页”指写进底稿的一个附录小节，不是幻灯片页 | 低（易误解） | 可选：改名为“Module 附录”或“Module 追加章节”，三端与片段类型名（模块附录/模块专题章）一致 |
| O-2 | Deck 预览 → 检查项 “Module 追加页片段…：N 页” | 同上，“N 页” | 命名 | 只是计数 | 低 | 同 O-1，跟名称一起改 |
| O-3 | 阶段 A 说明行 “不含受众、叙事、页数或视觉模板” | 只是说明文字 | — | 正确表达边界 | 无 | 保留 |
| O-4 | Deck 规则栈 主指令/补充规则/Module 追加页 | 未发现 brief、受众、时长、页数、叙事、阅读模式、主题、版式输入框 | — | — | 无 | 无 |
| O-5 | 工作目录、元数据整合 | 只读导图数据（节点、Module、进度、复盘） | — | 进度/复盘是内容汇总，不是 B 的场景配置 | 无 | 无 |

## 2. 清单：Library 选项卡页

| # | 位置 | 发现 | 阶段 | 当前表现 | 严重度 | 建议 |
|---|---|---|---|---|---|---|
| L-1 | 编辑模板弹窗 | 无 B/C 字段；“模板支持模型”只是选用哪个大模型，任何阶段通用 | — | — | 无 | 无 |
| L-2 | 模板卡片 / 筛选项 | 无受众、页数、时长、主题、版式 | — | — | 无 | 无 |
| L-3 | 内置 LLM 指令“内容框架 → 完整底稿” | 允许把底稿写成“研究底稿、报告、论文初稿、方案文档或**书面讲稿**”；“书面讲稿”接近阶段 B 的汇报脚本 | 措辞 | 模板原文（`vcsop/library/llm-instructions/…`），同时禁止受众/视觉/页数决策 | 低 | 可选：改为“书面材料”，或在阶段 B 方案中明确“书面讲稿底稿 ≠ 阶段 B 页级脚本” |
| L-4 | 片段模板（模块附录 / 模块专题章） | 名称含“附录/专题章”，内容为 Module 汇总、结论、风险与下一步 | — | 内容结构，非页级 | 无 | 无 |
| L-5 | 普通模板（general）里的“tsta-1.0.0-20261218.md”等 | 内容在研究 ppt-master / PPT 生成，含 brief、narrative、readingMode、layout 等概念 | 用户数据 | 你在 Library 里自建的参考笔记，作为普通模板不会自动进入 Deck | 无（数据） | 保留即可；它们只在 Prompt 包中被手动勾选 |
| L-6 | 模板描述 “不包含受众、页数、视觉决策”（seeds/library 内置对照） | 只是说明文字 | — | 正确 | 无 | 无 |

## 3. 清单：框架层（框架管理 / 从框架新建）——主要残留

| # | 位置 | 发现 | 阶段 | 当前表现 | 严重度 | 建议 |
|---|---|---|---|---|---|---|
| F-1 | `framework.json` 顶层 `narrative`（pyramid / instructional …）、`readingMode`（text / balanced / presentation） | 叙事模式、阅读密度 | **B** | 4 个内置框架都有；`seeds/frameworks/framework.schema.json` 第 6–14 行把二者设为**必填**；`/api/frameworks/meta` 仍返回给页面（页面读取但不显示，`src/pages/frameworks/index.js:107-108`） | 中 | 从 schema 必填中移除；内置 framework.json 删除；API 不再返回；需同步数据目录副本（改前备份） |
| F-2 | 顶层 `slideBudget`（含变体里的 min/max，如“开题报告 12–20 页”“中期检查 10–16 页”） | 页数区间 | **B** | 你已定方案 A：框架卡片不再显示、新建不再写入；但字段仍留在 framework.json 里，`/api/frameworks/meta` 仍返回 | 中 | 删除字段；schema 去掉 |
| F-3 | 顶层 `briefHints`（audience / intent / outcome / coreMessage / deliveryContext / afterlife） | 就是阶段 B 的场景配置 brief | **B** | 4 个框架都有；代码不读取（只有 schema 与一条“不得进入 Deck md”的测试提到），属于“死字段” | 中 | 删除；schema 去掉 |
| F-4 | 顶层 `defaultTemplate: "vcsop-dark"` | 视觉主题 | **C** | 字段仍在；`outline.md` 头部显示“模板：vcsop-dark”，README 里写“默认演示模板 vcsop-dark” | 中 | 删除字段与 outline/README 中的这一行 |
| F-5 | 骨架节点 `slideRole`（section / content / cover…） | 页类型 | **B** | 大量节点有；实例化不写入 todo；但 `outline.md` 预览显示“〔section〕” | 中 | 删除字段；outline 预览去掉标注（outline.md 由框架管理只读展示） |
| F-6 | 骨架节点 `layout`（bullets / kpi-grid / comparison / table / prose）、`rel`（order / link …） | 版式名、页间关系 | **C（layout）/ B（rel）** | `outline.md` 显示“〔layout:bullets〕”“rel:order”；README 表格也有 layout 列 | 中 | 删除字段；outline/README 去掉版式与关系标注 |
| F-7 | 框架页 Markdown 预览 = 直接渲染 `outline.md` | 预览第一行“叙事：pyramid　阅读模式：balanced　模板：vcsop-dark”，以及页类型/版式标注 | B+C | 选中卡片即显示，用户在阶段 A 界面就会看到 B/C 概念 | **高（最直观的残留）** | 先做 F-1～F-6，再重新生成 4 个 outline.md |
| F-8 | 变体：开题报告 / 中期检查 / 学位论文·答辩 / 会议报告 / 读书报告 / 文献汇报（组会）/ 简报（一页结论） | 变体按“汇报场合”组织，相当于在阶段 A 新建时预先决定了阶段 B 的受众/场景与内容范围 | B（概念性，属框架层） | 第 3.4 节规定框架层不进阶段 A 包，所以**不违反硬规则** | 低～中（设计取向） | 你决定：① 保留（框架=起点，合理）；② 变体名改为内容范围（如“精简版”“完整版”） |
| F-9 | generic 框架：名称“通用**演示**骨架”、根标题“{{**演示**题目}}”、“问答与致谢”章、hint“**结束页**：不要只写谢谢…” | 幻灯片式措辞 | B（措辞） | 新建导图时会写入 hint | 低 | 改为“汇报题目 / 收尾 / 致谢与待决问题”等中性措辞 |
| F-10 | `framework.json` 顶层 `qualityChecks` | 检查清单 | 框架层（第 3.4 节允许） | — | 无 | 无 |
| F-11 | 框架编辑弹窗 | 只编辑名称/描述/标签/用例/变体/默认变体，无 narrative、页数输入 | — | 你已确认方案 A 后正确 | 无 | 无 |

> 数据说明：`vcsop/frameworks/` 下 4 个目录与 `seeds/frameworks/` 内容一致（内置种子），清理时两处都要改；按你的规则，修改数据前先备份到 `backups/`。

## 4. 清单：Deck 生成包与实例化（已正确拦截）

| # | 位置 | 发现 | 结论 |
|---|---|---|---|
| D-1 | `js/deck-framework.js:14-23, 901+` | B 字段表（brief…visualIntent、rel）与 C 字段表（theme…specLock） | 生成时检查顶层、每个节点、每个 Module 追加页，命中即 `PHASE_B_LEAK` 阻断 |
| D-2 | `test/deck-framework.test.js:191, 248`、`test/p3-contracts.test.js:164, 170` | 测试断言 Deck md 不含 narrative/readingMode/slideBudget/briefHints，`brief` 注入后阻断 | 已覆盖 |
| D-3 | `js/framework-instantiate.js:106-135` | 只写 title/type/hint/example 与来源说明 | slideRole/layout 不进入 todo |
| D-4 | 节点挂载 links | map/file/url 只记录路径与文字 | 与 A/B/C 无关 |

## 5. 汇总与建议顺序

| 优先级 | 事项 | 涉及文件 |
|---|---|---|
| P1 | 框架 schema 去掉 narrative / readingMode / briefHints / slideBudget / defaultTemplate 必填或定义；4 个 framework.json 删除对应字段及节点 slideRole / layout / rel | `seeds/frameworks/framework.schema.json`、`seeds/frameworks/*/framework.json`、数据目录副本 |
| P1 | 重新生成 4 个 outline.md（去掉叙事/阅读模式/模板/页类型/版式标注），README 去掉“默认演示模板”“layout”列 | `seeds/frameworks/*/outline.md`、`README.md` |
| P2 | `/api/frameworks/meta` 与框架页停止返回/读取 narrative/readingMode/slideBudget/defaultTemplate | `hosts/server.js:636-654`、`src/pages/frameworks/index.js:93,107-110` |
| P3 | 措辞：Module 追加页 → Module 附录；generic 框架“演示/结束页”改中性；LLM 指令“书面讲稿”可选 | deckRules/deckOutput/HTML、framework.json、内置 LLM 指令（需备份） |
| 待你决策 | F-8：变体是否按“汇报场合”命名 | 框架层设计 |

以上只列清单。**2026-12-25 10:31 已按你的确认实施**：F-1～F-7、F-9 按建议清理（schema、4 个 framework.json、outline.md、README.md，种子与数据目录同步）；F-8 变体改为内容范围命名（学术：研究方案版/研究进展版/学位论文版/期刊论文版/会议论文版/论文大纲版；论著：精读版/速读版/书评版/教学版/理论提炼版；文献：速读版/精读版/论文笔记版/综述素材版/方法复现版；通用：进展版/方案版/精简版（核心结论），id 不变）；`/api/frameworks/meta` 与框架页不再返回/读取这些字段；“Module 追加页”统一改为“Module 附录”；内置 LLM 指令“书面讲稿”改为“书面材料”。修改前的数据备份在 `backups/frameworks/`、`backups/library/`（`<原名>.<时间戳>.phase-a-cleanup.bak`）。