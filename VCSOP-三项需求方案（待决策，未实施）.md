# VCSOP 三项需求方案（② ① 已实施于第 8 轮批次 1、③ 已实施于批次 3、④ 已实施于批次 4，2026-12-27；文件名保留）
> **2026-12-27 03:00 批次 1 已实施（用户“确认，开始做第 1 批”）**：② P4（DeckScript 预览 = Prompt/Optimization 生成 Deck 同款：`#dsTop` 框内滚动、预览在其下方、底部按钮 fixed、预览头 settings-close-btn 关闭 + 标题行折叠、Esc 只关预览）已实施；① R1（README「经典脚本 `?v=` 版本号维护（2026-12-27 起）」）已实施；C 请求日志异步化（`hosts/server.js` 内存队列 + `fs.promises` 批量写入，`readLogTail` / `/api/log` / exit 前同步 flush）已实施。全量 313/313、build / build:vscode / build:obsidian / check:package-assets 均 0，CDP tmp/b1-cdp.js 0 页面错误，详见 AGENTS.md 第 2 行。下一批：批次 2（A + B）。

> **2026-12-27 02:50 用户回复（决策已确认，尚未实施）**：需求②按“参考 Prompt 页 Optimization 生成 Deck 预览的交互与样式”重新设计（见 1.3，取代 P2）；Q2 R1；Q3 M2；Q4 附录 D 放在 c 的 JSON 附录之后；Q5 A（只在 b 里说明，不改代码解析）；Q6 是（VCSOP 自身提示词文件加生成信息）；Q7 现在排期，做到 B1+B2、B4 评估、B3 可选；Q8 按本文顺序、③ 与 ④ 分两轮。三项需求与加载方案 A/B/C/D 的综合开发顺序见第 7 节。
>
> 2026-12-27 01:50。范围：① README.md 增加经典脚本 `?v=` 维护规则；② DeckScript 页签①“面向对象内容提示词 b（预览）”应出现在“生成Deck（面向对象内容提示词）”按钮下方；③ Prompt / DeckScript 所有提示词生成处，要求大模型在输出物末尾标注“所用模型与工具版本号”；④《VCSOP-页面加载速度排查与优化建议》中“B 大模块懒加载”的具体实施计划；以及 ⑤ 实施顺序评估。
>
> 本轮**只读调研、未改任何代码、未提交、未发布、未动 14729**（14729 当前无监听，由用户自行停止）。本文所有“推荐”都需你确认后才实施。第 6 节是需要你决策的问题汇总。

## 0. 调研结论（一句话版）

| 需求 | 现状与根因 | 性质 | 推荐方案 | 预计工作量 |
|---|---|---|---|---|
| ② DeckScript 预览位置 | 预览块 `#dsPreview` 在 HTML 里排在底部按钮行 `#dsFooter` **之前**，生成后插在配置与按钮之间，把按钮往下挤，所以看起来“预览跑到按钮上面” | 小 Bug | **P2：把预览块移到按钮行之后**（备选 P1：改成与 Prompt 页一致的弹窗） | 0.5 小时 + 回归 |
| ① README `?v=` 规则 | 7 个页面引用 4 个经典脚本 + `marked.min.js`，全部 `?v=2026122701`；服务端对带 `v=` 的资源返回 1 年 immutable，忘记改 `?v=` 浏览器就继续用旧缓存；`test/p13.test.js` 只检查“有没有带 `?v=2026…`”，无法知道内容变了 | 文档 | **R1：README“性能与缓存”下新增小节 + “文件 → 引用页面”对照表**；可选 R2 加 `npm run check:versions` | 10–20 分钟（R2 另 +1 小时） |
| ③ 输出物末尾标注模型与工具版本 | VCSOP 不调用大模型，无法知道用户用的是哪个模型，**只能把“文末必须写生成信息”写进提示词**让模型自报；VCSOP 自己的提示词文件可以 100% 可靠地自动标注工具版本 | 有必要，分两层 | **M2：提示词要求 a、c 末尾追加“附录 D：生成信息”（模型自报 + 可选“目标模型”下拉）；VCSOP 提示词文件自动带“VCSOP 生成信息”** | 1.5 天左右 |
| ④ B 大模块懒加载 | 设置页内部模块（libraryConfig / frameworkConfig / scenarioConfig / plabMaintain ≈ 79 KB 源码）只服务设置页，却打进主 chunk，并在启动时就发 ~7 个 `/api` 请求；6 个浮层面板模块 + apiAccounts + frameworkManager 同样可延迟 | 性能 | **B1（设置页懒加载）→ B2（面板注册表懒加载）→ B3（悬停预取，可选）**；B4（TodoList）评估后再定 | B1 半天–1 天；B2 1 天；B3 半天 |

**顺序建议：② → ① → ③ → ④**（②③ 是同一类“输出物格式/界面”改动，风险低；③ 越早做，越早开始积累带模型标记的 a/c；④ 改的是加载架构，单独一轮做、单独回归）。

---

## 1. 需求 ②：DeckScript 生成预览出现在按钮上方

### 1.1 根因（已定位，代码依据）

`deckscript.html` 中页签①容器 `#dsPageEditor` 是纵向滚动容器（`styles/deckscript.css` 第 25 行 `.ds-page { flex: 1 1 auto; overflow-y: auto; display:flex; flex-direction:column; gap:3px }`），DOM 顺序是：

1. 工作目录段 `#dsWorkdirSection`
2. 配置段 `#dsConfigSection`
3. **预览块 `#dsPreview`（第 113–139 行，初始 `hidden`，`min-height: 300px`）**
4. 底部状态 + 按钮行 `#dsFooter`（第 158–171 行，含“取消”“生成Deck（面向对象内容提示词）”；第 152 行 `.opt-footer.ds-footer { position: static; … }`，即**不是**固定定位，而是普通文档流里的最后一块）

生成前页面内容短，按钮行正好落在屏幕底部；点“生成”后 `src/pages/deckscript/editor.js` 的 `renderPreview()`（第 285–305 行）把预览块 `hidden = false`，预览就插在“配置段”和“按钮行”之间，把按钮往下挤出视口，所以看起来是“生成的预览出现在按钮上面”。第 304 行 `box.scrollIntoView({ block: 'start' })` 还把预览滚到顶部，按钮更看不见。

### 1.2 方案

> **02:50 更新**：用户明确要“参考 Prompt 页 Optimization 选项卡点击‘生成Deck（全量内容提示词）’后预览区域的交互方式与样式”。下表 P1/P2/P3 为原方案，**采用 1.3 的 P4**。

| 方案 | 做法 | 效果 | 风险 | 工作量 |
|---|---|---|---|---|
| **P2（推荐）** | 把 `#dsPreview` 整块（第 113–139 行）移到 `#dsFooter` 之后（仍是 `#dsPageEditor` 的最后一个子元素）；`renderPreview()` 的滚动目标从预览改为 `#dsFooter`，`block: 'nearest'`，保证“按钮 + 预览头部”同屏；预览折叠 / 关闭 / 文件页签 / 复制全文 / 打开文件夹 / 保存到工作目录逻辑不变 | 顺序变成：配置 → 状态/按钮行 → 预览，**预览正好出现在按钮下面**，字面满足需求 | 低（HTML 调序 + 1 行滚动代码 + 必要时微调 `.ds-preview` 的 `flex` 基准） | 0.5 小时 |
| P1（备选） | 预览改成与 Prompt 页 Optimization 一致的**居中弹窗**（`prompt-optimization.html` 第 246–264 行的 `#deckPreviewOverlay` / `.framework-modal-overlay` 结构），按钮行不动 | 两个页面预览体验统一；但预览不是“在按钮下面” | 中（弹窗显示/折叠/Esc/焦点、样式迁移、`deckOutput.js` 同款逻辑复制） | 半天 |
| P3（不推荐） | 保持 DOM 顺序，生成后只滚动到预览，并让按钮行 sticky 悬浮在底部 | 按钮悬浮会遮挡预览底部的“复制全文/打开文件夹/保存到工作目录”操作条，与你之前“按钮不遮挡内容”的要求冲突 | 中 | 0.5 天 |

**P2 细节**：
- `#dsFooter` 移到预览之前后，它不再是“页面最后一行”，但 DeckScript 的按钮行本来就是静态的（Optimization 页才是 fixed），语义不变；若担心视觉上“浮在中间”，可在生成后把 `#dsFooter` 滚到视口顶部附近，预览自然在下方。
- Slide 页没有页内预览块（“生成 Slide”直接写 `vcsop/slides/`），不受影响。
- 测试：`test/deckscript.test.js` 若已有对 `#dsPreview` / `#dsGenerate` 的静态断言，需同步；新增断言“`#dsFooter` 在 `#dsPreview` 之前”。
- 验收：14793 `npm run serve:dist`，DeckScript 页签① 选 a 文件 + 场景 → 生成，截图确认预览在按钮下方；折叠/关闭/复制/保存照常。

### 1.3 P4（已选定，**已实施** 2026-12-27）：DeckScript 预览 = Prompt/Optimization 生成 Deck 预览同款

**Prompt 页现有交互（要复刻的样板）**：`prompt-optimization.html` 的 `#deckBtn` 在“Deck 规则栈”子页签操作条里；点击后 `#deckPreviewOverlay`（HTML 里叫 overlay，但 CSS `.deck-preview-block` 把 `position/inset` 归零，**是页面里的可折叠块，不是弹窗**）显示在双列内容（Library + 规则栈）之后：

- 头部 `#deckPreviewHeader`：标题“生成 Deck 内容框架包”+ 右侧折叠按钮（`opt-icon-btn opt-section-toggle`，icon-template-expand-up/down）+ 关闭 ×；头部本身也可点折叠（`layout.js` 绑定）。
- 展开 `.is-expanded`：`flex:1 1 0; max-height:60vh`，正文 `.framework-modal-body` 内部滚动；上方 Library/规则栈同时被压缩（各自滚动），**生成按钮仍可见**。折叠 `.is-collapsed`：只剩头部。
- 底部固定状态行 `.opt-footer`（`position:fixed; bottom:0`，页面预留同高 padding），按钮“生成Deck/取消”在子页签操作条里，不被预览挤走。
- 每次生成：默认展开、正文 `scrollTop=0`、`setDeckPreviewExpanded(true)`；关闭 = 隐藏 + 清空内容 + 重置状态；Esc 关闭。
- 预览内部：摘要（将生成的文件、执行说明、范围声明、主指令、规则、知识库、Module 附录）+ 诊断（检查通过/逐项）+ 机器快照 `<details>`。

**DeckScript 改造**（deckscript.html 页签①）：

1. 结构：`#dsPageEditor`（`.ds-page`）去掉整页滚动（`overflow:hidden`），子元素改为
   `#dsTop`（新包一层，含 `#dsWorkdirSection` + `#dsConfigSection`；`flex:1 1 0; min-height:120px; overflow-y:auto`）→ `#dsPreview`（原位置不变，紧跟在 `#dsTop` 之后）→ `#dsFooter`。
2. `#dsFooter` 改为 `position:fixed; left/right/bottom:0`（iframe 内），`.ds-page` 底部预留同高 padding；页签②（场景库）共用 footer，不受影响。
3. `#dsPreview` 样式对齐 `.deck-preview-block`：默认 `hidden`；展开 `flex:1 1 0; max-height:60vh`，`.ds-preview-main` 内部滚动（Markdown 内容 + 右侧目录）；折叠 `flex:0 0 auto` 只留头部；关闭按钮改 `settings-close-btn`（与设置页关闭一致）。
4. `editor.js renderPreview()`：去掉第 304 行 `box.scrollIntoView`；显示 → 展开 → 正文 `scrollTop=0`；关闭时清空内容并重置文件页签/消息（同 Prompt `closePreview`）。保存成功后按同一配置刷新预览的逻辑保留。
5. 生成后顶部区域被压缩但不自动折叠“工作目录/面向对象脚本配置”折叠块（尊重用户当前折叠状态）；预览折叠后顶部恢复。
6. Esc：iframe 内 Esc 且预览打开 → 只关闭预览并 `stopPropagation`，不触发关闭整个 DeckScript 浮层；预览未打开时 Esc 行为不变（父页面关浮层）。
7. 预览块底部操作条（复制全文 / 打开文件夹 / 保存到工作目录）保留在预览内部，相当于 Prompt 预览的 footer。
8. 测试：`test/deckscript.test.js` 静态断言（`#dsTop` 包裹、`#dsFooter` 为 fixed、`#dsPreview` 在 `#dsTop` 之后、renderPreview 无 scrollIntoView、Esc 逻辑）；CDP（14793 dist）：点“生成Deck（面向对象内容提示词）”→ 预览出现在按钮所在区域下方且生成按钮 `getBoundingClientRect().bottom ≤ 视口高`；折叠/展开图标切换；关闭清空；Esc 只关预览；保存后预览刷新；截图。

**工作量**：1.5–2 小时 + 回归。

---

## 2. 需求 ①：README.md 写入 `?v=` 维护规则

### 2.1 现状

- 带 `?v=` 的经典脚本（当前全部 `2026122701`）：

| 经典脚本 | 被哪些页面引用（改它就要改这些页面的 `?v=`） |
|---|---|
| `js/parser.js` | `index.html`、`prompt-optimization.html` |
| `js/framework-instantiate.js` | `index.html` |
| `js/deck-framework.js` | `prompt-library.html`、`prompt-optimization.html` |
| `assets/marked.min.js` | `index.html`、`deckscript.html`、`frameworks.html`、`prompt-historylog.html`、`prompt-optimization.html`、`voice2md.html` |
| `src/**`、`styles/**`（Vite 模块/样式） | **不用管**：构建后文件名带 hash，由 `hosts/server.js` 的 `isHashedAssetPath` 给 1 年 immutable 缓存 |

- 服务端规则（第 7 轮实施）：URL 带 `v=` 且为 js/mjs/css/png/jpg/gif/svg/webp/woff2/ttf → `public, max-age=31536000, immutable`；不带 `v=` → `no-cache` + ETag。
- 后果：改了 `js/parser.js` 等文件却忘了改 `?v=`，浏览器**最长 1 年**继续用旧文件，表现为“改了没生效、强制刷新 Ctrl+F5 才正常”。
- 现有保护：`test/p13.test.js` 第 81 行起检查“每个页面的经典脚本都带 `?v=2026…`”——只能发现“漏写”，**发现不了“文件改了、v 没变”**。
- README.md 第 370 行有“## 性能与缓存（B3/B4/B5，2026-12-16 起）”，第 215 行有“### 版本号管理”，但都没有这条规则。

### 2.2 方案

| 方案 | 内容 | 工作量 |
|---|---|---|
| **R1（推荐）** | README.md 在“性能与缓存”节内新增小节“### 经典脚本 `?v=` 版本号维护（2026-12-27 起）”：规则 + 上面对照表 + “新增经典脚本/新页面时怎么做” + “忘记改的症状与临时办法”；在“版本号管理”节加一行“注意：改经典脚本时同步改 `?v=`，见上节”；顶部维护记录加一行 | 10–20 分钟 |
| R2（可选） | 在 R1 基础上加 `scripts/check-versions.js`（`npm run check:versions`）：扫描所有 `*.html`，列出每个经典脚本 → 引用页面 → `?v=` 值；同一文件在不同页面 `v` 不一致、或格式不是 `2026MMDDNN` 时退出码非 0；`npm test` 前可选调用 | +1 小时 |
| R3 | 构建时自动改写 `?v=`（例如按文件 mtime 注入） | 不建议：源码模式（14729 `node server.js`）直接读 HTML，需要运行时改写响应，复杂且与插件打包冲突 |

### 2.3 README 小节草案（R1，**已写入 README.md** 2026-12-27）

```markdown
### 经典脚本 `?v=` 版本号维护（2026-12-27 起）

`js/parser.js`、`js/framework-instantiate.js`、`js/deck-framework.js`、`assets/marked.min.js` 是经典脚本（UMD，不经 Vite 打包，文件名没有 hash）。
服务端对带 `?v=` 的 js/css/图片返回 `public, max-age=31536000, immutable`（1 年），浏览器会一直用缓存里的旧文件。

**规则**：改了上面任一文件后，必须把**所有引用它的页面**里的 `?v=` 改成同一个新值，否则浏览器最长 1 年会继续用旧缓存。
- 新值格式：`YYYYMMDD` + 两位序号（当天第 N 次修改，如 `2026122701`、`2026122702`），与 package.json 版本号无关。
- 引用对照（改左侧 → 改右侧页面的 `?v=`）：parser.js → index.html、prompt-optimization.html；framework-instantiate.js → index.html；deck-framework.js → prompt-library.html、prompt-optimization.html；marked.min.js → index.html、deckscript.html、frameworks.html、prompt-historylog.html、prompt-optimization.html、voice2md.html。
- 新增经典脚本或新页面时：所有经典脚本 `src` 都带 `?v=`，并在 `test/p13.test.js` 里补断言。
- `src/**`、`styles/**` 不用管：Vite 构建后文件名带 hash，改代码重新 `npm run build` 即可。
- 症状：改了代码但页面没变 → 先看 Network 里脚本 URL 的 `?v=` 有没有变；`Ctrl+F5` 强制刷新可临时绕过。
- 自检：`npm test`（`test/p13.test.js` 检查每个页面的经典脚本都带 `?v=`）。注意它**发现不了“文件改了、v 没变”**，仍需人工遵守本规则。
```

---

## 3. 需求 ③：输出物末尾标注“AI 大模型版本 + 工具版本号”（M2 **已实施** 2026-12-27 批次 3）

### 3.1 先回答“是否有必要”

有必要，而且成本低、收益高（便于追溯模型生成物、横向比较不同模型产出）。但有一个前提要说清楚：**VCSOP 不调用大模型，无法知道你在哪里、用哪个模型跑的提示词**，所以只能“在提示词里要求模型自己在文末写生成信息”。模型自报的可靠性取决于模型本身（个别模型会写错或省略），这一点任何“外部提示词”方案都避免不了。为此建议拆成两层：

| 层 | 谁生成 | 内容 | 可靠性 | 做法 |
|---|---|---|---|---|
| **L1：VCSOP 生成信息** | VCSOP（自动） | 工具版本（`package.json` / Obsidian `manifest.json`，服务端已有 `readAppVersion()`，前端来自 `/api/config` 的 `version`）、生成时间、页面与按钮、场景模板 id/版本、源文件 SHA 前缀、提示词批次文件名 | 100% | 代码直接拼进 VCSOP 输出的 md 末尾（不改 AI 解析） |
| **L2：AI 生成信息（附录 D）** | 大模型（按提示词要求） | 指定模型（你选的）+ 实际模型（模型自报名称与版本）+ 生成日期 + 上游提示词标识 | 取决于模型 | 提示词新增“文末必须追加附录 D”，Slide 解析器已会跳过“附录”章节，不破坏阶段 C |

### 3.2 落点（已定位）

| 生成处 | 现在 | 改动 |
|---|---|---|
| Prompt 页“生成Deck（全量内容提示词）”（`prompt-optimization.html` 第 236 行 `#deckBtn`） | `src/pages/prompt-optimization/deckOutput.js` 第 27 行 `buildDeckPreview()` → `VCSOPDeck.buildContentFramework()`（`js/deck-framework.js` 第 697 行），提示词 md 由 `renderContentFrameworkMd(json)`（第 771 行）输出，末尾是“## 来源”（第 938–940 行），成对归档到 HistoryLog | ① `renderContentFrameworkMd(json, { toolVersion, generatedAt, modelHint })`：“## 来源”之后加“## 生成信息（VCSOP 自动附加）”（L1）+“## 输出要求：文末必须追加 附录 D”（L2）；② `buildContentFramework` 的 `json.bundle` 加 `toolVersion / modelHint`；③ `deckOutput.js` 传入版本（Prompt 页 `api.js` 第 56 行已 `fetch('/api/config')`，把 `cfg.version` 存进 `S`） |
| DeckScript“生成Deck（面向对象内容提示词）”（`deckscript.html` 第 169 行 `#dsGenerate`） | 前端 `POST /api/deckscript/generate` → 服务端 `hosts/server.js` 第 3173 行 `DeckScriptGen.buildPrompt({…})`（`js/deckscript-generate.js` 第 252 行）：b 文件头部已有“> 由 VCSOP DeckScript 生成于 …；场景：…”（第 330–333 行），第 0–7 节以“自检清单”结束（第 433–441 行）；超长拆分时另有“合并指令”（第 445–468 行） | ① 第 332 行头部追加“VCSOP 版本 x.y.z”；② 第 7 节之后新增“## 8. 文末生成信息（必须附加）”；③ 合并指令加一条“合并后的 c 保留附录 D，并列出各片段所用模型”；④ 服务端 `buildPrompt` 调用传 `options.toolVersion = readAppVersion()` |
| a.md（你拿 Prompt 页的提示词去让 AI 生成的“全量内容脚本”） | 由 AI 生成 | 提示词要求文末追加“## 附录 D”；VCSOP 读不到 a 的模型信息（除非另做解析，见 Q5） |
| c.md（你拿 b 去让 AI 生成的“面向对象内容脚本”） | 由 AI 生成，交给 Slide（阶段 C） | 同上；Slide 解析 c 时“附录 D”不影响页面（见 3.4） |
| Slide“生成 Slide”（`slide.html` 第 141 行 `#slGenerate`） | 不调用大模型，不需要 | 可选：解析 c 的附录 D，在 Slide 配置/记录里显示“来源模型”（Q3 的 M3） |

**为什么放在 VCSOP 提示词生成处，而不是模板里**：Deck 的全量提示词由“LLM 质量模板 + 规则模板 + 模块附录”渲染而成，这些模板用户可以编辑；把 L1/L2 统一加在 `renderContentFrameworkMd` / `buildPrompt` 的最后，**所有模板组合都会生效**，也不会和用户自定义模板冲突。

### 3.3 附录 D 草案（提示词中给大模型的原文）

```markdown
## 8. 文末生成信息（必须附加，不属于正文）

在输出脚本的最末尾（若启用了文末 JSON 附录，放在 JSON 代码块之后）追加：

## 附录 D：生成信息（VCSOP 追溯用）

- 指定模型：{{modelHint}}（若为空写“未指定”）
- 实际模型：<你所使用的模型名称与版本，按你所知如实填写；不确定写“未知”，不得编造>
- 生成日期：<YYYY-MM-DD>
- 提示词：{{b 文件名}}，由 VCSOP {{toolVersion}} 生成于 {{generatedAt}}
- 上游：<阶段 A 全量内容脚本 a 的附录 D 内容；没有写“无”>

要求：附录 D 只写生成信息，不复述正文；不得因为它删改正文内容。
```

对于 Prompt 页的全量提示词（a 的输出要求），同样一段，只是“上游”换成“无”或提示词来源 `historylog/<批次>.md`。

### 3.4 兼容性分析（阶段 C Slide）

- `js/slide-c.js` 第 241 行：遇到以“附录”开头的标题就跳过该章节（`doc.warnings` 记一条 `appendix-section`），**c 末尾的“附录 D”不会被当成页面**。
- JSON 附录抽取 `extractAppendix()`（第 61–77 行）只认 ```` ```json ```` 围栏里 `schema: vcsop-slide-json/1` 的块，附录 D 在它后面不影响。
- 仍建议在 `test/slide.test.js` 加一条：c 末尾带附录 D → 页数与不带时一致。
- 若你不希望 Slide 里出现“已跳过附录章节”的提示，可在解析时把 `附录 D：生成信息` 单独识别为 info，不进入 warnings（1 行正则）。

### 3.5 “目标模型”下拉（M2 的可选 UI）

- 位置：Prompt 页 Deck 子页签操作条（`#deckBtn` 左侧）；DeckScript 配置段（“场景”选择行）。
- 选项：`未指定 / DeepSeek（V3.x、R1…）/ GPT（5.x、o…）/ Claude（Opus、Sonnet…）/ Gemini / Qwen / Kimi / GLM / 自定义…`——版本号允许手填（模型更新快，内置列表必然过时）。
- 存储：`localStorage`（`vcsop.deck.modelHint`），**不写 config.json**（避免三端配置同步问题；如果以后要写进 config，三端会一起生效）。
- 作用：写进附录 D 的“指定模型”字段，模型需要写“实际模型”，两者不一致时一眼可见。

### 3.6 测试与验收

- `test/deck-framework.test.js`：`renderContentFrameworkMd` 输出含“## 生成信息（VCSOP 自动附加）”与“## 输出要求：文末必须追加 附录 D”，版本号来自传入参数。
- `test/deckscript.test.js`：`buildPrompt` 含第 8 节、头部含版本号、`modelHint` 替换、合并指令含“保留附录 D”。
- `test/slide.test.js`：c 带附录 D 时页数不变、不报错。
- `test/server.test.js`：`/api/deckscript/generate`（dryRun）返回的 md 含 `readAppVersion()` 的值。
- 手工验收：Prompt 页生成 → 预览末尾可见 L1+L2；DeckScript 生成 → b 预览末尾可见；用一份手写的“带附录 D 的 c”跑 Slide，确认页面正常。

### 3.7 方案选项

| 方案 | 内容 | 工作量 | 适合 |
|---|---|---|---|
| M1 最小 | 只做 L2（提示词要求附录 D）+ L1（VCSOP 输出自动带工具版本），无 UI | 0.5–1 天 | 只想先积累数据 |
| **M2（推荐）** | M1 + “目标模型”下拉（3.5） | +半天 | 便于“指定 vs 实际”对比、模型选型 |
| M3 | M2 + Slide 配置/记录显示“来源模型”徽标 + HistoryLog 归档记录 `toolVersion/modelHint` | +半天 | 以后做也来得及，建议下一轮 |

不建议：让 VCSOP 自己去调 API 问“这是什么模型”——阶段 D 才有大模型调用，且与本项目“只生成提示词”的定位冲突。

### 3.8 实施记录（2026-12-27 第 8 轮批次 3，M2）

与上文的差异（以本节为准）：

| 项 | 计划 | 实际 |
|---|---|---|
| Prompt 页 L1/L2 位置 | “## 来源”之后 | `renderContentFrameworkMd()` 的**最末**（“## 诊断与待补”之后）：所有模板组合都生效；诊断汇总保持原位置 |
| L1/L2 来源 | 运行时参数 | 写进 `json.bundle.toolVersion / modelHint`（`buildContentFramework` 入参），交付重渲染（`renderDeliveryReadme` 旁的 Deck.md）从归档 JSON 读，**不依赖运行时参数**；旧归档缺字段显示“未知 / 未指定”；`sourceHash` 不含这两项 |
| 共享 UI | Prompt、DeckScript 各写一份 | 新增 `src/core/modelHint.js`（`vcsop.deck.modelHint`，CR/LF/TAB 清理、≤80 字；预设：DeepSeek、GPT（OpenAI）、Claude（Anthropic）、Gemini（Google）、Qwen（通义千问）、Kimi（Moonshot）、GLM（智谱）、Doubao（豆包）、自定义），两页共用，`change`/`blur` 即存 |
| Prompt 页下拉 | `#deckBtn` 左侧 | `#deckOpsBar` 内 `#deckModelHint` + 自定义输入 `#deckModelHintCustom`；版本取自 `/api/config` 的 `version`（`api.js` 存入 `S.version`） |
| DeckScript 下拉 | 场景行 | “场景”下方整行“目标模型”（`#dsModelHint` + `#dsModelHintCustom`），请求体 `modelHint`，服务端截断 80 字后传给 `buildPrompt` |
| 多片段合并 | 保留附录 D | 合并指令加“文末只保留一份附录 D：合并时列出各片段实际使用的模型；各片段模型不同则逐条列出” |
| Slide 附录 D | 1 行正则改 info | 已实施：`js/slide-c.js` 识别“附录 D：生成信息”→ info“已读取附录 D：生成信息（VCSOP 追溯信息，不进入页面）”；Slide 诊断新增“说明（N）”组，不计入提示数与 `#slStatDiag` 的 `b / h` |
| `?v=` | bump index / prompt-library / prompt-optimization | `js/deck-framework.js?v=2026122703`（prompt-library、prompt-optimization）；`prompt-optimization.css`、`deckscript.css` 同样 bump；`test/optimization-layout.test.js`、`test/p13.test.js` 中的版本断言同步 |
| server.test | dryRun 断言版本 | 未改 server.test；CDP `tmp/b3-cdp.js` 直接调 dryRun 断言头部“VCSOP 版本：1.0.33”与第 8 节 |

测试：`deck-framework` / `deckscript` / `slide` 各 +1（顺序“诊断 → 生成信息 → 输出要求”且位于 md 最末、bundle 字段与控制字符清理、重渲染一致、旧归档“未知/未指定”；b 头部版本、第 8 节、自检项、合并规则、modelHint 归一化；c 附录 D 页数不变、记为 info 且不进页面）。

CDP（`tmp/b3-cdp.js`，14797 dist + `tmp/b3-work` 伪数据，0 页面错误）：DeckScript 自定义“DeepSeek V3.2-Exp”→ 预览含版本/指定模型/上游/自检，dryRun 原始 md 头部“> 由 VCSOP DeckScript 生成于 …；VCSOP 版本：1.0.33；场景：…”+“## 8. 文末生成信息”；Slide `c-lecture.md` → 无“说明”组、页 12、诊断 0/7，换 `c-lecture-d.md` → “说明（1）”+ info 文案，页 12、0/7 不变；主页面 → Prompt → Deck 子页签：下拉初值“自定义 + DeepSeek V3.2-Exp”（跨页 localStorage 生效），预览“生成信息（追加在 md 末尾）：VCSOP 1.0.33 · 指定模型 …”，确认成对保存后归档 md 末尾即两节；切预设“Claude（Anthropic）”→ 自定义框隐藏、存储更新；独立打开 `prompt-optimization.html` 下拉为 Claude。截图 `tmp/b3-ds-preview.png`、`tmp/b3-slide-appD.png`、`tmp/b3-prompt-deck.png`。

---

## 4. 需求 ④：“B 大模块懒加载”具体实施计划

### 4.1 现状数据（2026-12-27 00:55 后 dist 实测）

- 主 chunk `dist/assets/index-D7ptEgUt.js`：**317.63 kB（gzip 113.29 kB）**；其余页面的 chunk（deckscript 47.55、voice2md 60.03、slide 29.57、library 31.49、optimization 75.46、frameworks 26.84/14.42、historylog 11.89 kB）已经是各自页面才加载。
- 源码模式下主页面 46 个 JS 请求（`src/pages/main/index.js` 26 个静态 import + `src/core/*`；用户截图里 initiator 第 18–27 行即其后 10 个面板/设置类模块）。
- 主页面各模块源码体积：links 49.4K、files 37.5K、todolist 37.5K、modals 37.2K、settings 33.5K、panel 31.7K、**apiAccounts 28.7K**、**libraryConfig 25.9K**、**plabMaintain 24.5K**、layout 23.7K、selection 19.3K、shortcuts 18.1K、md 15.1K、**frameworkConfig 14.8K**、**scenarioConfig 13.6K**、logs 13.4K、**frameworkManager 12.8K**、prompt 11.1K、tree 7.5K、table 7.4K、state 6.3K、**voice2mdSettings 5.3K**、nodeops 5.2K、**voice2mdPanel 4.8K**、storage 4.7K、init 2.8K、**plabPanel 2.8K**、**frameworksPanel 2.7K**、**slidePanel 2.7K**、**deckscriptPanel 2.3K**、history 2K（加粗 = 可懒加载）。

依赖关系（只读排查结论）：

- `settings.js` 静态导入 `libraryConfig`、`frameworkConfig`、`scenarioConfig`、`plabPanel`（→ `plabMaintain`），并在 `init.js` 第 57–59 行 `DOMContentLoaded` 时 `initSettingsExtra()` → 第 534–541 行 `initLibraryConfig() / initFrameworkConfig() / initScenarioConfig()` → **启动即发约 7 个 `/api` 请求**（`/api/prompt/config`、`/api/prompt/library`、`/api/library/sources`、`/api/frameworks/config`、`/api/frameworks/meta`、`/api/deckscript/config`、`/api/deckscript/scenarios` 等），即使你从不打开设置。
- 浮层面板模块都是“加载即绑定”：`deckscriptPanel.js` 第 29/37/49 行在模块顶层 `document.addEventListener('click'/'keydown', …, true)` 和 `window.addEventListener('message')`（其余 5 个面板同构）；互相 hide：deckscriptPanel ← plabPanel / slidePanel / voice2mdPanel；slidePanel ← plabPanel / voice2mdPanel；plabPanel ← settings / voice2mdPanel；voice2mdPanel ← logs。`modals.js` 第 478 行 `closeAllPanels()` 负责面板互斥。
- `apiAccounts.js` 只被 `index.js` 引用，顶层只有 3 行（第 424–429 行）副作用，最简单。
- `frameworkManager.js`：`index.js` 静态导入 + `files.js` 动态 `import()`（构建警告 INEFFECTIVE_DYNAMIC_IMPORT）。

### 4.2 分阶段计划

#### B1：设置页内部懒加载（推荐先做；半天–1 天；低风险）

1. `src/pages/main/settings.js`：删除第 9–12 行 4 个静态 import；新增 `loaders = { config: () => Promise.all([import('./libraryConfig.js'), import('./frameworkConfig.js'), import('./scenarioConfig.js')]).then(([a, b, c]) => { a.initLibraryConfig(); b.initFrameworkConfig(); c.initScenarioConfig(); return [a, b, c]; }), api: () => import('./apiAccounts.js').then(m => m.init()) }`，每个 loader 缓存 Promise，只执行一次。
2. `initSettingsExtra()` 第 534–541 行：不再调用 `init*`；改为打开设置页时按默认页签加载（打开“配置”→ loader.config；打开“大模型API”→ loader.api）；用户切换页签时再加载对应组。
3. 第 449–451 行 `reloadLibraryConfig() / reloadFrameworkConfig() / reloadScenarioConfig()`：改为“已加载才 reload”（保存设置后刷新）。
4. 第 429 行“打开 plab 页”按钮：`import('./plabPanel.js').then(m => m.showPlabPage())`。
5. `index.js` 第 23 行去掉 `import './apiAccounts.js'`。
6. 收益：主 chunk 预计 −≈ 108 KB 源码（≈ −30–35 kB min）；**启动少约 7 个 API 请求**；设置页首次打开多一次本地模块加载（<100 ms，同一 chunk 内或独立小 chunk）。
7. 测试：`test/optimization-layout.test.js`、`test/frameworks-page.test.js`、`test/deckscript.test.js` 里若有 `import … libraryConfig` 静态断言需同步；新增断言“settings.js 无静态 import 这 4 个模块”。

#### B2：浮层面板注册表懒加载（1 天；中风险）

1. 新增 `src/pages/main/panelRegistry.js`：`registerPanel(name, { open, hide, isOpen })`、`getPanel(name)`、`closeLazyPanels()`、`loadPanel(name)`（按名映射到 `import('./deckscriptPanel.js')` 等，缓存 Promise）。
2. 6 个面板模块（frameworks / deckscript / slide / plab / voice2md）+ `apiAccounts`：把模块顶层的 `document.addEventListener('click'|'keydown', …, true)`、`window.addEventListener('message')` 搬进导出的 `init()`；`init()` 结尾 `registerPanel(…)`；模块只导出 `init()`、`open()/show()`、`hide()/close()`、`isOpen()`。
3. `index.js`：新增工具栏按钮委托（捕获阶段）：`#frameworksBtn / #deckScriptBtn / #slideBtn / #plabBtn / #voice2mdBtn` → `loadPanel(name)` → `init()` → `open()`；加载中按钮加 `is-busy`（可选，<50 ms 可忽略）。
4. 面板之间的 `hideXxxPage()` 调用改为 `closeLazyPanels()`；`modals.js` 第 478 行 `closeAllPanels()` 内调用 `closeLazyPanels()`；未加载时是空操作。
5. `logs.js` 对 `voice2mdPanel` 的引用改为注册表或动态 import。
6. `index.js` 第 13 行去掉 `import './frameworkManager.js'`（`files.js` 已动态 import；`frameworksPanel.js` 也是动态 import），顺带消除构建警告。
7. 收益：主 chunk 再 −≈ 40 KB 源码（面板 15 KB + plabMaintain 24.5 KB）。dist 下请求数不变（都在主 chunk 里），收益是**首屏解析/执行时间**。
8. 风险：Esc 关闭、面板互斥、iframe `postMessage`（`DECKSCRIPT_CLOSE`、`VOICE2MD_CLOSE`、`VOICE2MD_OPEN_SETTINGS_API` 等）——这些消息只来自已打开的 iframe，iframe 能打开就说明模块已加载，注册后即可收到，逻辑上安全。
9. 测试：新增 `test/panel-lazy.test.js`（index.js 无面板静态 import、每个面板导出 `init` 并调用 `registerPanel`、`panelRegistry` API、`closeAllPanels` 调用 `closeLazyPanels`）；CDP 冒烟：依次点 6 个按钮 → 浮层打开 → Esc 关闭 → 互斥；参考 `tmp/voice2md-cdp.js`。

#### B3：悬停预取（可选；半天）

工具栏按钮 `pointerenter` 100 ms 后 `loadPanel(name)`（只 import、不 init），点击时基本无等待。Obsidian / VS Code 插件内同样是 http 本地服务，效果一致。

#### B4：TodoList 懒加载（1–2 天；评估后再定）

`todolist.js` 37.5 KB，是右侧面板，但需先确认它是否参与首屏渲染（如节点主线条目标记、`/api/todo/files` 索引）。若只在打开 TodoList 时才需要，可按 B2 同样的注册表方式处理；否则不做。

#### 不做

- HTTP/2（本地单用户收益小、插件端不支持）、拆 `index.html`（E 方案，另一条线）、核心画布/节点/挂载/选择模块懒加载（首屏必需）。

### 4.4 实施记录（2026-12-27 第 8 轮批次 4，B1 + B2 + B3 已实施，B4 评估后不做）

用户“可以，开始第四批吧”，按 4.2 默认值执行。全量 **321 项（不含 frontend-build）319 通过、0 失败**（2 跳过为既有平台跳过；新增 `test/panel-lazy.test.js` 5 项），frontend-build 3/3 单跑；`build` / `build:vscode`（VSIX 388 文件 12.63 MB）/ `build:obsidian` / `check:package-assets` 均 0。未提交、未发布；14729 未动。

**与计划的差异（均按计划意图实现）**：

- B1 的 loader 落在新文件 `src/pages/main/settingsLazy.js`（叶子模块，只做动态 import），而不是写在 `settings.js` 里：settings.js 被 logs.js 等静态依赖，loader 单独放才能被测试在 Node 里直接执行。`apiAccounts` 不走 `init()`，而是在页签显示后加载模块再 dispatch `'vcsop-settings-api'`（原监听保留在模块内）。
- B1 首次打开“配置”页签：3 个配置模块加载后调用 `refreshConfigTab(true)`（light），跳过 `/api/config` 与 `reloadLibraryConfig / reloadFrameworkConfig / reloadScenarioConfig`，各接口只请求一次；此后每次打开设置（页签在“配置”）仍走原来的全量刷新。
- `initSettingsExtra()` 仍绑定工作目录 / DeckScript 目录 / Slide 目录 / plab 四个轻量卡的按钮，但不发请求；Slide 目录卡不再在启动时 `loadSlideDirInfo()`。
- B2 的工具栏按钮委托放在新文件 `src/pages/main/panelLazy.js`（捕获阶段 click 委托 + B3 悬停预取），`#frameworkNewBtn`“从框架新建”也改为首次点击才 `import('./frameworkManager.js')`。面板 `show()` 只调 `closeAllPanels()`（内部 `closeLazyPanels()`），不再互相静态 import。
- B3 已顺带实施：`pointerover` 100 ms 后 `loadPanel(name)`（只 import + init，不显示），`pointerout` / 页面隐藏时取消。

**B4 评估结论：不做。** `todolist.js`（37.5 KB 源码）被 `panel.js` 静态 import（`renderActiveTodolist`），`layout.js` / `panel.js` 每次选择节点、渲染时都 `scheduleTodolistRefresh()`，属于首屏右侧面板渲染热路径；改为懒加载后热路径里要动态 import（异步空闪、竞态），首屏收益有限 → 维持静态。

**结果**：

- 主 chunk `index-*.js` **417,271 B → 338,083 B（−79,188 B，约 −19%；gzip 115,778 B（zlib level 9））**。比 4.3 预测的“约 200 kB”少，原因：B2 的面板模块本身很小（框架 / DeckScript / Slide / voice2md 面板各 1–2 kB），plabPanel 16.96 kB（含 plabMaintain）；B1 的 4 个配置模块在 4.1 的 317.63 kB 基线里约 108 kB 源码、min 后约 70 kB，其余大头（links / files / modals / panel / layout / selection / shortcuts 等）属首屏必需。新懒加载 chunk：apiAccounts 19.69、libraryConfig 14.40、frameworkConfig 10.11、scenarioConfig 9.31、voice2mdSettings 3.77、frameworkManager 7.59、frameworksPanel 1.85、deckscriptPanel 1.16、slidePanel 1.17、plabPanel 16.96、voice2mdPanel 2.04 kB。
- 启动 API 请求减少：不再发 `/api/prompt/config`、`/api/prompt/library`、`/api/library/sources`、`/api/frameworks/config`、`/api/frameworks/meta`、`/api/deckscript/config`、`/api/deckscript/scenarios`、`/api/config/optimization-tree`、`/api/config/deckscript-dir`、`/api/config/slide-dir`、`/api/plab/status`、`/api/voice2md/status`、`/api/accounts`。
- CDP（`tmp/b4-cdp.js`，14797 dist + 临时数据目录，Chrome 无头）：首屏 DCL 865–905 ms / load 883–930 ms（14729 当前源码模式不具备对比条件，14797 稳定 dist 下复跑两次一致），首屏无任何懒加载 chunk、无上述 API；悬停 voice2md 按钮 900 ms 内 chunk 已加载且浮层未显示；5 个面板按钮逐个打开 / Esc 关闭 / DeckScript→Slide 互斥 / 点设置时 Slide 收起；设置默认“备份”页签不发配置请求，切“配置”一次加载（13 个请求，无重复），切“大模型API”才加载 apiAccounts；“打开 plab 页”“从框架新建”均正常；0 异常 / 0 console 错误。截图 `tmp/b4-*.png`。
- 手动验收：停掉 14797 后用户重新 `npm run serve:dist:watch`（14729）；Chrome 无痕冷加载 → 打开设置“配置” / “大模型API”、逐个点 5 个面板按钮 + Esc、互斥、悬停按钮、设置里“打开 plab 页”。
- 回滚：删除 `panelLazy.js` / `settingsLazy.js` / `panelRegistry.js` 的引入，恢复对应静态 import 即可。

### 4.3 预期收益与验收

- 预计：主 chunk 317.6 kB → **约 200 kB 左右**（B1+B2，±20 kB），gzip 113 kB → 约 75 kB；启动 API 请求 −7。本地 127.0.0.1 下 DCL 预计改善 100–200 ms；远程（Mac / Wi‑Fi）受益更大。
- 验收：`npm run serve:dist`（14793）+ `tmp/p10-cdp-perf.js` 前后对比 DCL / load / 请求数；构建产物里出现 `settings-config-*.js`、`deckscriptPanel-*.js` 等新 chunk；全量测试 + `build:vscode` / `build:obsidian` / `check:package-assets`；Chrome 手动：设置 4 个页签、6 个面板按钮、Esc、互斥、TodoList、保存后设置刷新。
- 回滚：每个阶段独立，回滚只需恢复对应文件的静态 import。

---

## 5. 实施顺序建议

| 顺序 | 需求 | 理由 | 预计 |
|---|---|---|---|
| 1 | ② DeckScript 预览位置（P2） | 小 Bug、独立、不影响其他改动 | 0.5 小时 + 回归 |
| 2 | ① README `?v=` 规则（R1，可选 R2） | 纯文档，顺手 | 10–20 分钟 |
| 3 | ③ 生成信息（M2） | 越早做，a/c 越早带模型标记；改动集中在提示词生成函数与 Slide 兼容测试；B 不改输出物格式，不影响它 | 1.5 天 |
| 4 | ④ B 懒加载（B1 → B2 → 可选 B3） | 改加载架构，回归面最大，**单独一轮**，不与 ③ 混在同一批 | 1.5–2 天 |

如果你希望先拿性能收益，也可以把 ④ 提到 ③ 前面；两者互不依赖，只是“分开两轮做”比“一轮混做”更好回归。

---

## 6. 决策记录（2026-12-27 02:50 用户确认）

- **Q1 需求②**：采用 **P4**（1.3，Prompt/Optimization 生成 Deck 预览同款布局），P2 作废。
- **Q2 需求①**：**R1**（README 小节 + 对照表；不做 R2 `check:versions`）。
- **Q3 需求③**：**M2**（L1 自动生成信息 + L2 附录 D + “目标模型”下拉；M3 留待以后）。
- **Q4 附录 D 的位置**：c 的 JSON 附录**之后**。
- **Q5 阶段 B 遇到 a 末尾的附录 D**：**A**（只在 b 里说明，不改代码解析）。
- **Q6 VCSOP 自身提示词文件**加“VCSOP 生成信息”：**是**。
- **Q7 需求④**：**现在排期**，做到 B1+B2；B4（TodoList）在 B1 实施时评估；B3（悬停预取）可选，默认顺带做。
- **Q8 顺序**：按“② → ① → ③ → ④，③ 与 ④ 分两轮”。实施顺序已并入第 7 节。
- **批次 1 完成（2026-12-27 03:00）**：② P4 + ① R1 + C 请求日志异步化已实施；313/313、三构建 + check:package-assets 均 0；CDP 0 页面错误；未提交、未发布，14729 未动。
- **批次 2 完成（2026-12-27 03:40）**：A 根节点首屏直出 + B 小图标内联（`assetsInlineLimit: 12000`）；313/313 + frontend-build 单跑、三构建 + check:package-assets 均 0；CDP FCP 中位约 −25%。
- **批次 4 完成（2026-12-27 11:55）**：④ B1 + B2 + B3 已实施，B4 评估不做（见 4.4）；321 项 + frontend-build 单跑、三构建 + check:package-assets 均 0；主 chunk −19%；CDP 0 异常；未提交、未发布，14729 未动。
- **批次 3 完成（2026-12-27 11:20）**：③ M2 已实施（见 3.8）；316/316、frontend-build 单跑、三构建 + check:package-assets 均 0；CDP 0 页面错误；未提交、未发布，14729 未动。下一步批次 4（④ B1 → B2，B3/B4 评估）待用户确认。

确认后我会把第 4 节复制进《VCSOP-页面加载速度排查与优化建议》的 B 项，并按 AGENTS.md 的格式记录本轮。

---

## 7. 综合开发顺序（三项需求 + 首屏加载 A/B/C/D，2026-12-27 02:50）

加载方案（见第 8 轮追加 2 排查）：

- **A 根节点首屏直出（已实施 2026-12-27：放在 `#mindmapCanvas` 下用 CSS 居中，等同 initCanvas 的画布中心；原计划左边缘 10 px 居中不采用）**：index.html 的 `#canvasContent` 前放一个静态占位节点（复用 `.mindmap-node` 样式，位置同真实根节点）；标题取上次打开文件的根节点标题（localStorage），取不到用“Paulo”；`init.js boot()` 首次 `renderNodes()` 前移除占位。收益：第一帧画面就有画布 + 根节点，“工具栏先出现、节点后闪现”消失。风险：占位与真实节点位置/文字不一致时有一次跳动 → 同样式、同位置，替换前可选 100 ms 淡出。约半天。
- **B 首屏小图标内联**：`vite.config.mjs` `build.assetsInlineLimit` 设为 12000；dist 中 109 张图全部 ≤12 KB，首屏 43 张非懒加载图标（合计 106 KB）不再发请求；lazy 图标变 data URI 后也不再请求。收益：首页请求数约 −43，排队时间大幅下降。代价：index.html / 主 chunk 增加约 140 KB（localhost 可忽略）。需适配：`check-package-assets`（只查源 `assets/`，一般不受影响）、`test/serve-dist.test.js` 的 lazy/hash 资源断言（内联后 `loading="lazy"` 的 img 不再有 `/assets/*-hash.png`，A2 immutable 规则不变）、`isHashedAssetPath` 不受影响。约半天。
- **C 请求日志异步化**：`hosts/server.js` `logDebug('request')` → `writeLogLine` 每请求 4 次同步 fs 调用（open/stat/rotate/write/close）；改为内存缓冲 + `setImmediate`/追加流，日志级别与文件格式不变。约 1 小时。
- **D 大模块懒加载**：= 需求④（第 4 节 B1 → B2 → B3/B4），单独一轮。

| 批次 | 内容 | 理由 | 预计 | 回归范围 |
|---|---|---|---|---|
| **1**（已完成 2026-12-27） | ② P4 + ① R1 + C | ② 是用户直接反馈的界面 Bug；① 纯文档；C 只动服务端日志一行区。三者互不依赖、改动小，合一轮 | 约半天 | deckscript 测试 + p13 + 全量；deckscript CDP |
| **2**（已完成 2026-12-27） | A + B（首屏加载） | 用户“高优先级解决”的加载问题；改 index.html 静态结构与构建配置，不改 JS 架构，与 D 分离 | 约 1 天 | CDP 节点出现时间（`tmp/p16-nodeappear.js`）前后对比、请求数 68 → 约 25、三构建 + check:package-assets |
| **3**（已完成 2026-12-27） | ③ M2 | 输出物格式；**越早做，a/c 越早带模型标记**；`js/deck-framework.js`、`prompt-optimization.css`、`deckscript.css` 按 ① 规则 bump `?v=` 到 2026122703（index 不引用 deck-framework，实际为 prompt-library / prompt-optimization）。实施记录见 3.8 | 实际约半天 | deck-framework / deckscript / slide 测试 + 全量 316/316 + CDP（tmp/b3-cdp.js） |
| **4**（已完成 2026-12-27） | ④ B1 + B2 + B3（B4 评估不做） | 改加载架构，回归面最大，单独一轮；以批次 2 后的数字为基线验收 | 实际约 1 天 | 新增 panel-lazy 测试 5 项 + 全量 321/319 + 5 面板 CDP 冒烟（tmp/b4-cdp.js） |

**依赖与冲突**：

- ② 改 `deckscript.html` 布局；③ 要在同一页“面向对象脚本配置”里加“目标模型”下拉 → ② 先于 ③。
- B（内联）与 ④ B1（启动少约 7 个 API）叠加，批次 4 的验收须以批次 2 后的 DCL/请求数为基线。
- A 的占位节点属于画布核心，④ 不懒加载画布/节点模块，无冲突。
- 批次 1 与批次 2 互不依赖，可互换；如想先看加载效果，可把 2 提到 1 前面。
- 每批结束：全量测试、`build` / `build:vscode` / `build:obsidian` / `check:package-assets`、CDP 验收、AGENTS.md 记录；**不提交、不发布**；14729 只读访问。

**待你确认的小默认值**（不回复即按推荐）：② 预览头关闭按钮改 `settings-close-btn`（推荐）；A 占位节点标题用上次文件根标题（推荐）；B `assetsInlineLimit=12000` 全局内联（推荐）；B3 悬停预取顺带做（推荐）。

## 8. 第 5 批（2026-12-27 12:31 用户决策）

用户原话：“1、第5批的P2 P3已经验证通过，可以继续执行P1。2、实施voice2md的工作 3、实施plab的L-3与L-5的工作。4、阶段C的C-1、C-2、C-3、C-6、C-7，这些全部取消。5、阶段D的D-3取消。“阶段 A/B”的E1取消。6、“跨功能的遗留事项”的Q-4可以实施。”

| 项 | 结果 | 实施要点 | 回归 |
|---|---|---|---|
| P1 默认树未编辑不算未保存 | 完成 | `S.bootDefaultTree / S.bootDefaultSnapshot`（state.js）；`init.js boot()` 在 `fullRender()` 后记快照；`tree.js doAutoTempSave()` 快照一致直接返回；`files.js hasUnsavedChanges()` 快照一致返回 false，`loadTodoFile()` 置 `bootDefaultTree=false`。首屏不再写 `Paulo.md` 暂存，刷新不弹离开确认；编辑后恢复原行为 | test/boot-pristine.test.js 5 项 + CDP（beforeunload 合成事件：未编辑 false / 编辑后 true / 新标签 false） |
| V-1 导出到 DeckScript 工作目录 | 完成 | server.js 注入 `getDeckScriptDir`（config.json `deckScriptDir`，默认 `<数据目录>/vcsop/deckscript`）；`/api/voice2md/export` 支持 `{to:"deckscript"}` → `<DeckScript 目录>/voice2md-转写稿/<课程>/<文件>`，保留课程层级、固定不覆盖；records.js 预览行“导出…”左侧新增“导出到 DeckScript”（右键 = 导出弹窗） | voice2md.test.js V-1 |
| V-2 运行报告进 HistoryLog | 完成 | `_writeReport` 同时写 `<数据目录>/vcsop/historylog/`；文件名 `voice2md-report-<stamp>-<批次id>.md` 防同秒覆盖；控制器向 Scheduler 注入 `getHistoryDir` | voice2md.test.js V-2 |
| V-3 跨服务重启 | 完成 | 批次元数据落盘 `tasks.json.batches`（最近 50 个，`reportWritten` 防重复）；任务带 `batch`；`_maybeFinishBatch` 统一收尾（`_settled` / `_queryOnce` 终态 / `_fail` / `check` / `cancel` / `_recover`）；标准版 submitted/polling 视为未结束，闲时版 submitted 为终点；轮询超时按 `submittedAt` 绝对计算；全部缓存命中的批次也写报告 | voice2md.test.js V-3（新实例加载即补写、只写一次） |
| L-5 vault 默认目录三端一致 | 完成 | `resolveVault` / `/api/plab/status` 增加 `defaultDir`；网页设置“开发期默认位置；恢复默认写回 …”；Obsidian 卡片新增“恢复默认”（浏览… / 保存 / 恢复默认）；VS Code `md2mind.plabVaultDir` 描述写清留空、`~`、`%环境变量%`、项目外；侧边栏提示同步 | plab.test.js 2 项 |
| L-3 旧 `D:\github-code\qflab` | 只读核对完成，未删除 | qf-vault 991 个文件与现 vault 逐文件 md5 一致（零缺失、零差异）；scripts/*.py 已由 hosts/plab/{audit,dir-index,collection,preview-data,site-config}.js 替代；assets → `plab/` 站点模板。**删除需用户明确确认**（含旧 .git 约 300 MB） | — |
| Q-4 过时文档 | 完成 | README 顶部“当前进度（2026-12-27）”；README 第 69/70 行历史条目加“验收并入 Q-1”；《VCSOP-当前状态与后续开发路线.md》顶部 4 行过时说明（原文保留） | — |

**取消（用户 2026-12-27 12:31 决策）**：C-1 PPTX 导出、C-2 多模板对比、C-3 字段修改写回 c、C-6 封面选图、C-7 Marp/Slidev 等渲染器；D-3 余额/用量/费用估算/日志脱敏；E-1 拆分 index.html。仍保留：C-4 按字段编辑、C-5 SlideLibrary 分组/标签、D-1/D-2/D-4、Q-1 三宿主 + Mac 总验收、Q-2 提交/发布、Q-3 根目录文档整理（等指令）。
