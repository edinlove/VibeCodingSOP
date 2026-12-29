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
| M3 | M2 + Slide 配置/记录显示“来源模型”徽标 + HistoryLog 归档记录 `toolVersion/modelHint` | +半天 | **已实施（2026-12-27 18:45，用户 18:39“同意可以实施”），见第 12 节** |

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
- **Q3 需求③**：**M2**（L1 自动生成信息 + L2 附录 D + “目标模型”下拉）；M3 后来于 2026-12-27 18:39 由用户同意并实施（第 12 节）。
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
| Q-4 过时文档 | 完成 | README 顶部“当前进度（2026-12-27）”；README 第 69/70 行历史条目加“验收并入 Q-1”；[《VCSOP-当前状态与后续开发路线.md》历史原文](./docs/archive/2026-12-pre-1.0/original/VCSOP-当前状态与后续开发路线.md)顶部 4 行过时说明（原文保留） | — |

**取消（用户 2026-12-27 12:31 决策）**：C-1 PPTX 导出、C-2 多模板对比、C-3 字段修改写回 c、C-6 封面选图、C-7 Marp/Slidev 等渲染器；D-3 余额/用量/费用估算/日志脱敏；E-1 拆分 index.html。仍保留：C-4 按字段编辑、C-5 SlideLibrary 分组/标签、D-1/D-2/D-4、Q-1 三宿主 + Mac 总验收、Q-2 提交/发布、Q-3 根目录文档整理（等指令）。

## 9. 阶段 C 剩余两项（C-4 按字段编辑、C-5 SlideLibrary 分组/标签，2026-12-27 13:22 用户决策）

用户原话：“1、C-4 选 C；2、没理解你的问题，基于我给你提供的信息，补充具体细节，重新问。3、按照推荐。4、保留。5、C-5 选 B；6、按照推荐；7、可以。但是先把我决策的信息补充后，重新评估开发顺序与开发计划。”

| 问题 | 决策 | 说明 |
|---|---|---|
| C-4 方案 | **C 扩展版** | 服务端统一重建：按字段编辑写入交付物 `data/edits.json`（结构化 field op），服务端合并后重新渲染 deck（pku-red 与 html-ppt 两引擎同一路径）；允许增删要点，版式规则见 9.3 |
| C-4 Q2 | **A+B+C**（13:27 用户“选 A+B+C”） | 增删要点后版式的处理方式，见 9.3 |
| C-4 保存方式 | 推荐：覆盖 deck + 旧 deck 备份 | 交付物 id 不变；旧 `deck/` 与 `deck.zip` 先备份到 `backups/slides/<id>.deck.<时间戳>/` |
| C-4 查找替换 | 保留 | 面板页签切换“按字段 / 查找替换”；旧 `{find,replace}` 条目继续由 runtime 在浏览器端重放 |
| C-5 方案 | **B 侧栏分组树** | 参考框架管理页面：左栏分组树（含“未分组”、数量），点击过滤；可新建 / 重命名 / 删除分组 |
| C-5 Q6 | 一并做 | “① 配置”页签生成时可选分组 / 标签，默认沿用上次选择（localStorage `vcsop.slide.meta`，只记偏好，不是数据） |
| 顺序 | C-5 先、C-4 后 | 互不依赖；C-5 改动小可先单独验收 |

### 9.1 C-5 B：侧栏分组树（批次 6）

**入口与页面**：Slide 浮层“② SlideLibrary”页签。左栏新增“分组”侧栏（宽约 200 px，可折叠），节点为“全部（N）/ 未分组（N）/ <分组名>（N）”，支持“＋ 新建分组”“重命名”“删除分组（组内交付物变为未分组，不删交付物）”。右侧保留现有搜索 + 模板筛选 + 卡片列表，分组与搜索/模板为 AND 组合。卡片标题行显示分组小标签。

**数据（只落一处）**：
- 交付物自身：`<数据目录>/vcsop/slides/<id>/manifest.json` 新增 `group: string`（单值，≤40 字）与 `tags: string[]`（≤8 个，每个 ≤20 字）。旧 manifest 无此字段视为“未分组 / 无标签”，无需迁移。
- 分组定义（含空分组、重命名）：`<数据目录>/vcsop/slides/index.json`（`{schema:'vcsop-slide-index/1', groups:[{name, order, createdAt}], updatedAt}`）。不放进程序包，升级不覆盖；重命名时同步改该组交付物 manifest 的 `group`。
- 删除交付物时 manifest 一起移到 `backups/slides/`，与现有逻辑一致。

**API（hosts/server.js + js/slide-store.js）**：
- `GET /api/slide/groups` → `{groups:[{name,count}], ungrouped}`（汇总 manifest + index.json）。
- `POST /api/slide/groups` `{action:'create'|'rename'|'delete', name, newName}`；rename/delete 逐交付物改 manifest，改前备份 `backups/slides/<id>.manifest.<时间戳>.bak.json`。
- `POST /api/slide/meta` `{id, group, tags}`（单交付物改分组/标签，同样先备份 manifest）。
- `GET /api/slides` 返回值补充 `group`、`tags`。

**UI 文件**：`src/pages/slide/library.js`（侧栏渲染、过滤、卡片分组标签与编辑入口）、`slide.html`（侧栏结构）、`styles/slide.css`（侧栏样式，参考框架管理页分组树）；`src/pages/slide/config.js`（生成请求带 `group/tags`，`js/slide-store.js compile()` 写入 manifest，不入 deck options）。

**验收**：新建/重命名/删除分组；空分组显示；重命名后交付物跟随；删除分组不删交付物；与搜索/模板组合过滤；生成时预选分组；全量测试 + Slide CDP（tmp/ 脚本）+ 三构建。

**风险**：manifest 缓存按 mtime，批量重命名需清缓存（slide-store 已有 `cache.delete`）；分组名重复校验；`?v=` 规则需 bump slide.css / slide.js 的版本号。

**回滚**：仅 UI 与 manifest 附加字段，旧版本读取时忽略新字段，回滚不影响交付物。

### 9.2 C-4 C：按字段编辑扩展版（批次 7）

**入口**：SlideLibrary 卡片新增“字段编辑”按钮 → Slide 浮层内全屏抽屉（不新开标签页）：左侧页列表（第 N 页 · 版式 · 标题），右侧字段表单。字段来自交付物 `data/slide.json`（`vcsop-slide-json/1`）：`title / subtitle / keyMessage / bullets[] / data[]（label,value,delta）/ compare.left|right（title,points[]）/ timeline[]（when,title,body）/ steps[] / notes`。

**保存与重建**：
- 表单改动以 field op 写入 `data/edits.json`：`{type:'field', slideIndex, path:'bullets[2]' | 'timeline[1].body' | 'notes', value, ts}`；增删要点记为 `{type:'insert'|'remove', slideIndex, path, value?}`。旧 `{find,replace,slideIndex}` 条目保留兼容。
- `js/slide-store.js` 新增 `applyFieldOps(slide, ops)`（纯函数，Node 测试直接执行）与 `rebuild(input)`：合并 → `SlideJson.validateSlideJson` → 按 9.3 规则重算版式 → `SlideRenderer.renderDeck`（同模板、同 options）→ 旧 deck 备份 → 覆盖 `deck/`、`deck.zip`、`data/slide.json`（保留生成时内容，field op 只存 edits.json）→ manifest 更新 `updatedAt / editCount / fieldEdits / slideJsonSha256`。
- API：`GET /api/slide/fields?id`（返回 slide + ops）、`POST /api/slide/fields`（保存单页/全部 ops 并重建）、`POST /api/slide/fields/reset`（清空 field op 后重建）。
- 查找替换页签保留（runtime 内），field 抽屉内可“清空全部修改（含查找替换）”，清空后重建。
- 并发：manifest `updatedAt` 作为乐观锁，冲突提示“已在他处修改，请刷新”。

**测试**：`test/slide-fields.test.js`（applyFieldOps 纯函数：set/insert/remove、越界、校验失败；rebuild 备份、id 不变、两引擎）；全量 + CDP（pku-red 与一套 html-ppt 模板各改一页，重开预览生效；zip 含修改；14729 只读）。

**风险**：增删要点导致版式变化（9.3）；`decideLayout` 的“连续同版式最多 2 页”规则会改后续页；文字过长溢出需警告；vendor runtime 不动，减少与上游差异。

**回滚**：edits.json 中 field op 为新增类型，旧版忽略；点“清空全部修改”即回到生成时内容；deck 覆盖前均有备份。

**工作量**：约 2 天（服务端 0.75、抽屉 UI 0.75、测试与 CDP 0.5），按 9.3 决策另加最多 0.25 天。

### 9.3 C-4 Q2 增删要点后的版式（已决策：A+B+C）

现状：版式在编译时由 `js/slide-json.js decideLayout()` 根据条数决定（2 条 → two-column、3 条 → three-column、≥4 → cards、≥3 个带数字 KPI → kpi-grid、≥2 条时间线 → timeline……），并有“连续 3 页同版式时第 3 页自动换同族版式”。例：某页 3 条要点，字段编辑删掉 1 条 → 版式由 three-column 变为 two-column；在某页新增 2 条 → cards。

- A 自动重算（C 的字面意思，默认）
- B 每页“锁定版式”开关：锁定后只改文字、增删要点也保持版式，超出容量显示溢出警告
- C 每页“版式”下拉：手动从同族版式（cards / two-column / three-column / bullets、kpi-grid / stat-highlight、comparison / pros-cons、timeline / process-steps、big-quote）中选

建议：A 为默认，B/C 可选（推荐 A+B+C）。

**用户决策（2026-12-27 13:27）**：A+B+C。默认自动重算；每页可“锁定版式”（B）；每页可从同族版式手动选择（C）。字段抽屉里版式行：`自动（重算）/ 锁定当前` + 版式下拉（空 = 自动）。

### 9.4 重新评估后的开发顺序（批次 6 起）

| 批次 | 内容 | 依赖 | 预计 | 验收 |
|---|---|---|---|---|
| **6（已完成 2026-12-27）** | C-5 B 侧栏分组树 + Q6 生成时预选分组/标签 + 卡片标签字段 | 无 | 约 1.5 天 | 见 9.5：340/340、frontend-build 3/3、三构建 + check 0、CDP 0 异常 |
| **7（已完成 2026-12-27）** | C-4 C 按字段编辑（抽屉 + field op + 服务端重建 + 版式规则按 9.3 = A+B+C） | 9.3 决策；C-5 完成后卡片布局已定 | 约 2–2.25 天 | 见 9.6：348/348、frontend-build 3/3、三构建 + check 0、CDP 两引擎 0 异常 |
| **7 之后性能修复（已完成 2026-12-27）** | 首帧网格 + 面板打开慢（悬停预取 iframe、空闲只预载 plab） | 见 9.7 | — | 356/356、三构建 + check 0、CDP 0 异常 |
| **8（已完成 2026-12-27）** | D-1 文本模型接入（DeepSeek / 千问 / 智谱 GLM / Kimi / OpenAI 兼容，流式 + 取消，远程档位）+ D-4 底层（分段、任务表、调用记录）；D-2 放第 9 批 | 第 10 节 10.1 / 10.7 决策 | 约 1.75 天 | 见 10.5.1：371/371、三构建 + check 0、CDP（mock，不花费用）0 异常 |
| **9（已完成 2026-12-27）** | D-2 各页面“直接生成” + 只导出提示词（10.6）；Q5 A、Q10 A | 第 8 批（D-1 + D-4） | 约 1.5 天 | 见 10.6.1：379/379、三构建 + check 0、CDP（mock，不花费用）0 异常 |
| 之后 | 仍保留：Q-1 三宿主 + Mac 总验收、Q-2 提交/发布、Q-3 根目录文档整理（等指令） | | | |

每批结束仍按惯例：全量测试、`build / build:vscode / build:obsidian / check:package-assets`、CDP 验收、AGENTS.md 记录；不提交、不发布；不 kill 14729（只读访问；临时服务另起端口，收尾停止）。

### 9.5 批次 6 实施记录（C-5 B + Q6，2026-12-27）
**数据**：交付物 `manifest.json` 新增 `group`（单值，≤40 字）与 `tags`（≤8 个、每个 ≤20 字，可用逗号/，/;/；分隔，去重）；分组定义单独放 `<数据目录>/vcsop/slides/index.json`（`vcsop-slide-index/1`，只记分组名与顺序，含空分组；不是合法交付物 id，不会被 `/slides/` 静态映射暴露）。旧 manifest 读取时补 `group:''/tags:[]`，不回写。所有写 manifest / index.json 前都备份到 `<数据目录>/vcsop/backups/slides/`（`index.<时间戳>.bak.json`、`<id>.manifest.<时间戳>.bak.json`）。Q6 的“沿用上次选择”记在浏览器 localStorage `vcsop-slide-config` 的 `group/tags` 字段，属于偏好而非数据。

**服务端**：`GET /api/slides` 附 `groups`；新增 `GET /api/slide/groups`、`POST /api/slide/groups`（create/rename/delete；保留名“全部/未分组”，重名 409、不存在 404；重命名同步改组内 manifest；删除分组不删交付物，组内变未分组）、`POST /api/slide/meta`（单交付物分组/标签，新分组名自动写入 index.json）；compile 透传 `group/tags` 写入 manifest。

**前端**：SlideLibrary 改为左 `aside#slGroups`（全部/未分组/各分组 + 数量，约 180 px）右卡片列表；新建/重命名用内联输入框（不用 prompt()，浮层 iframe 内会被拦），删除两次点击确认；分组与搜索、模板为 AND。卡片显示分组小标签与 #标签，新增“分组/标签”按钮弹出内联表单，可当场“＋ 新建分组…”。配置页签“演示配置”增加“分组”（datalist，随清单刷新）与“标签”输入。`slide.css?v=2026122703`。

**构建工具**：`vite.config.mjs` 支持 `VCSOP_VITE_CACHE_DIR`，`scripts/build-frontend.js` 给每次构建用独立临时 cacheDir，解决与 14729 `serve:dist:watch` 抢 `node_modules/.vite/lock` 报“Found another Vite build process”。

**验收**：全量测试 340/340（新增 test/slide-groups.test.js 6 项）；frontend-build 单跑 3/3；`build`（index.html 532.79 kB）、`build:vscode`（VSIX 1.0.33）、`build:obsidian`、`check:package-assets` 均 0；CDP（tmp/b6-cdp.js，14797 + tmp/b6-work 伪数据）分组树计数、过滤、新建/重命名/删除、卡片改分组标签、datalist、配置页记忆、布局全部正常，0 异常、0 console 错误；截图 tmp/b6-lib-*.png、tmp/b6-config-meta.png。未提交、未发布，14729 未动。

**观察（非本批引入）**：14729 的 serve:dist:watch 在源码无变化时仍约每 15 秒重建一次（疑似 fs.watch 幻影事件），与测试/构建里的 vite build 并发写 dist 时会互相清空，导致 build:obsidian 偶发缺文件。建议后续单独修复（事件后哈希比对或重建锁），不影响批次 7。

### 9.6 批次 7 实施记录（C-4 C 按字段编辑，2026-12-27）
**数据模型**：`data/slide.json` 是生成时的内容（base，不随编辑改变）；抽屉里的修改在保存时由 `diffSlide(base, draft)`（js/slide-fields.js）转成 field op，存入 `data/edits.json` 的 `fieldOps`，与预览页里的查找替换 `ops` 共存、互不覆盖。field op 类型：`set / insert / remove`（路径白名单，如 `bullets[2]`、`timeline[1].body`、`compare.left.points[0]`、`kpis[1].value`）与 `layout`（`auto / lock / manual`）。越界、未知路径、原型污染键、修改页面类型、增删页都会返回 400。

**版式（A+B+C）**：预览和重建时 `finalize(base, fieldOps)` 重放 op 得到有效 slide。auto（默认）按内容用 `decideLayout` 重算，c 里“已指定”且同族的版式保留；lock 保持锁定时的版式；manual 只能选同族版式，跨族返回 400。超出该版式容量（如三栏 >3 条）、缺少对比 / 数据 / 时间线素材、锁定“要点列表”但多于 1 条（PKU 红等模板的该版式只显示第 1 条）都会给出警告，不阻止保存。连续同族版式超过 2 页时仍按原规则换版式，锁定和手动的页不参与。

**重建（保存方式：覆盖 deck + 备份，id 不变）**：服务端 `rebuild` 合并有效 slide → 用交付物原来的模板和配置重新渲染 → 旧的 `deck/` 和 `deck.zip` 整体备份到 `backups/slides/<id>.deck.<时间戳>/` → 写入新 deck（不再出现的文件会删除）→ 重新打包 zip → 更新 manifest（updatedAt、fieldEditCount、layouts、slideJsonSha256）。用 manifest 的 updatedAt 做乐观锁，在别处改过就返回 409 并提示刷新。“清空字段修改”只清 fieldOps，“清空全部修改”连查找替换一起清，两者都会重建。

**接口**：`GET /api/slide/fields?id`（base、有效 slide、每页版式模式 / 同族选项 / 容量、警告）、`POST /api/slide/fields`（`{id, expectUpdatedAt, slide}`）、`POST /api/slide/fields/reset`（`{id, all, expectUpdatedAt}`）。

**界面**：SlideLibrary 卡片新增“字段编辑”按钮，打开页内全屏抽屉。左侧页列表显示页号、类型、版式和锁定标记；右侧表单可改标题、副标题、章节、核心结论、要点（增删）、数据、对比、时间线、流程、演讲备注，以及版式处理方式和同族版式。有未保存的修改时，关闭或 Esc 要再按一次才放弃；Esc 会先关抽屉，不退出 Slide 浮层。`slide.css?v=2026122704`。

**验收**：全量测试 348/348（新增 test/slide-fields.test.js 8 项，覆盖 pku-red 与通用渲染器两套引擎）。frontend-build 单跑第一次 2 项失败，原因是 14729 的 watch 空重建与测试构建同时写 dist，重试 1 次通过（见待办）。build / build:obsidian / check:package-assets 均为 0。build:vscode 先连续失败 18 次：实测（tmp/b7-distwatch.js）14729 的 watch 在源码不动时约每 3.9 秒空重建一次 dist，每个周期清空约 0.5 秒；vite 构建本身成功，但随后的产物检查总是碰上 dist 被清空或写进另一组哈希。经用户同意停止 14729 后 1 次通过（VSIX 1.0.33，12954.7 KB）。CDP（tmp/b7-cdp.js，14797 + tmp/b7-work 伪数据）完成编辑、锁定、手动同族、保存重建、两次确认关闭、Esc、清空，0 异常。截图 tmp/b7-fd-*.png。未提交、未发布。

**后续修复（已实施 2026-12-27 14:24–14:32，用户“开发顺序按照你的建议来”）**：serve:dist:watch 空重建及构建抢 dist 的问题已按计划修复。① `scripts/serve-dist.js` 收到文件事件后，先比较监听范围（递归）文件的“相对路径 + 大小 + 修改时间”摘要，与上次一致就不构建；② 新增 `scripts/build-lock.js` 跨进程构建锁 `node_modules/.vite/vcsop-build.lock`（记录 pid、主机、开始时间、token；持有进程已退出或锁超过 10 分钟视为过期；最多等 180 秒），`build-frontend.js` 的 vite 构建和产物检查都在锁内执行，watch、测试和三端打包自动排队；③ dist 临时目录切换未做（真实重建已经很少）。验证：新增 test/build-watch.test.js 4 项，全量 352/352；build / build:vscode / build:obsidian / check:package-assets 均为 0；两个 build-frontend 同时启动时一个等待另一个、都检查通过、无残留锁；watch 空闲 40 秒无重建，真实编辑后只重建一次，之后的幻影事件被跳过。14729 需要用户重新启动后生效。

### 9.7 首帧网格与面板打开性能修复（2026-12-27）
用户反馈：serve:dist:watch 下首次刷新时根节点先出来，画布的网格线大约晚 1 秒多；点击 Prompt / plab / Slide / DeckScript / voice2md 要等一两秒才能看到页面，plab 最慢（NetWork17：336 个请求、Finish 48 秒，每个请求约 500 毫秒）。

**排查**：服务端正常（index.html 520 KB 约 7 毫秒，assets 脚本约 5 毫秒，文件树约 38 毫秒，并发 6 路中位 50–79 毫秒），慢在浏览器一侧。对照实验：强制让 Chrome 走系统代理 127.0.0.1:7890 时 DCL 从 0.8 秒涨到 7.7–23.7 秒，和截图现象一致；但系统的代理绕过列表包含 192.168.*，正常访问 192.168.0.37 不走代理。代码侧有两个确定的问题：网格是 body.style-grid-bg 上的 CSS 背景，要等主模块执行后才加类，所以比根节点晚；面板浮层虽然 10–60 毫秒就显示，但里面的 iframe 是点击后才设置 src 开始加载（plab 的 docsify 站点有 26 个请求，load 约 1.1 秒）。

**修复**：① index.html 在 <body> 后立即按 localStorage 加网格、主线条等风格类、浅色主题和字号类，首帧就有网格（实测网格类 80–490 毫秒，早于占位根节点）；② 鼠标停在工具栏按钮上 100 毫秒后，除下载面板模块外，还预取对应面板的 iframe（prompt 按钮同样预取）；③ 首屏 load 后的空闲时间只预载 plab（DeckScript / Slide / voice2md 打开时会发配置类 API，留到悬停时再预取）。悬停 300 毫秒后点击，内容就绪时间：prompt 约 3、deck 约 100、slide 约 35–70、voice2md 约 30–46、plab 约 40 毫秒（真实 vault 下预载未完成时约 0.6 秒）。

**验收**：新增 test/boot-firstpaint.test.js 4 项，全量 356/356；build / build:vscode / build:obsidian / check:package-assets 均为 0。未提交、未发布，14729 未动。

**如果用户浏览器仍然慢**：先用无痕窗口或禁用扩展测试；在 Chrome 地址栏打开 chrome://net-export 录一段，看请求是否经过代理；VS Code、Manus 等占满 CPU 时，Chrome 处理 300 KB 脚本和 300 多个请求会明显变慢。

## 10. 阶段 D 立项方案（2026-12-27 15:40 决策完成；第 8 批 = D-1 + D-4 底层已实施 16:20，见 10.5.1；第 9 批 = D-2 已实施 17:15，见 10.6.1）

> 背景：阶段 C 方案 Q15 选 A“阶段 D 立项时重新出方案”；第 5 批保留的 D-1/D-2/D-4 即本方案的三项（D-3 余额/用量/费用估算已于 12:31 取消）。阶段 C 第 8 节“移交阶段 D 的大模型清单”是本方案的输入。

### 10.1 决策记录（2026-12-27 15:34 用户回复）

| # | 问题 | 用户决策 |
|---|---|---|
| Q1 | 第 8 批范围 | **B**：第 8 批 = D-1 + D-4 底层；D-2 放第 9 批，不放进第 8 批 |
| Q2 | 启用哪些文本类型 | **A**：DeepSeek + OpenAI 兼容，Ollama 继续灰卡；追加要求：千问、智谱 GLM、Kimi（见 10.2） |
| Q3 | 调用方式 | **A**：流式 SSE + 可取消 |
| Q4 | 远程访问 | 15:40 **A**（见 10.3 与 10.7）：本机总允许；局域网 / 虚拟局域网默认允许（设置可关）；公网默认拒绝（设置可开，红色警告） |
| Q5 | Prompt 生成的 a.md 落点 | **A**：DeckScript 工作目录 |
| Q6 | 默认参数 | 按推荐；15:40 Q7–Q10 全部 A（见 10.7）；追加要求：有时只需要“提示词 .md”拿去给本项目没配置的模型，不需要调用（见 10.4） |

### 10.2 四家国产大模型的接口形态（2026-12-27 查官方文档）

结论：**千问、智谱 GLM、Kimi 与 DeepSeek 一样，都提供 OpenAI 兼容的 `/v1/chat/completions`，不需要为每家写一套协议**；差异只在“预设值”和少量参数怪癖，所以做法是“一个通用 OpenAI 兼容调用器 + 4 个厂商预设”，数据上 `type` 仍记厂商（以后加厂商只加预设）。

| 厂商 | Base URL（OpenAI 兼容） | 当前主力模型（官方文档 2026-12） | 参数怪癖（预设里处理） |
|---|---|---|---|
| DeepSeek | `https://api.deepseek.com` | `deepseek-flash`（V4.1 Flash，最新）、`deepseek-v4-pro`；旧名 `deepseek-chat` / `deepseek-reasoner` 已于 2026-07-24 停用 | 默认开启思考（`thinking.type` enabled/disabled），思考模式下 `temperature` 不生效；`deepseek-flash` 可关思考 |
| 通义千问（阿里云百炼） | `https://dashscope.aliyuncs.com/compatible-mode/v1`（旧域名仍可用）；建议用业务空间专属域名 `https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1` | `qwen4-max`、`qwen3.8-max`、`qwen3.7-plus` 等（以“获取模型列表”为准） | Key 按地域绑定（北京/新加坡 Key 不通用）；`temperature` 范围 [0,2)，不建议 0 |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` | `GLM-5.4`、`GLM-5.3`、`GLM-5.3-Flash`、`GLM-4.7`、`GLM-4.7-Flash`（免费） | GLM-5.3/5.4/5.3-Flash **不能关闭思考**（传 `thinking.type=disabled` 会报错），只能调 `reasoning_effort` low/high/max；GLM-4.x 可关 |
| Kimi（月之暗面） | `https://api.moonshot.cn/v1`（国际站 `https://api.moonshot.ai/v1`） | `kimi-k3.1-pro`、`kimi-k3.1-pro-highspeed`、`kimi-k3`；`kimi-latest`、`moonshot-v1-*`、`kimi-k2*` 已下线 | `kimi-k3.x` 的 `temperature` **固定 1.0，显式传值会被拒绝**；流式末块带 usage |

账户卡片设计：服务类型下拉 = DeepSeek / 通义千问 / 智谱 GLM / Kimi / OpenAI 兼容（自定义）/ Ollama（灰）。选厂商后自动填 Base URL 与“常用模型”候选；**“获取模型列表”按钮**调 `GET {BaseUrl}/models` 下拉选（四家都支持），也可手填。高级项：temperature（**留空 = 不发送**，Kimi k3.x 靠这个避开报错）、max_tokens（留空 = 不发送）、思考模式（自动 / 关闭 / 开启 + 强度 low/high/max；自动 = 按预设：DeepSeek 关闭、GLM-5.x 开启 low、Kimi/千问 不传）。服务端遇到 400 且错误信息点名某个参数（thinking / temperature / max_tokens）时，**去掉该参数自动重试一次**，并在状态里注明“已自动省略参数 X”。

### 10.3 “远程访问”澄清（Q4 重新决策）

**含义**：VCSOP 服务监听 `0.0.0.0:14729`，同一局域网里任何设备都能访问。“远程访问”= 请求的 TCP 来源 IP 不是本机回环。按来源分五类：

| 场景 | 浏览器地址 | 服务端看到的来源 | 分类 |
|---|---|---|---|
| 本机浏览器，127.0.0.1 | `http://127.0.0.1:14729/` | 127.0.0.1 / ::1 | 本机回环 |
| **本机浏览器，用本机网卡 IP**（你平时就是 `http://192.168.0.37:14729/`） | `http://192.168.0.37:14729/` | **192.168.0.37（本机网卡，不是回环）** | 本机网卡 —— 若只认回环会被误伤 |
| Mac 访问 Windows 上的服务 | Mac 上 `http://192.168.0.37:14729/` | Mac 的 192.168.0.x | **局域网（这就是“远程访问”）** |
| Tailscale 等虚拟局域网 | `http://100.x.x.x:14729/` | 100.64.0.0/10 | 虚拟局域网 |
| 公网（路由器端口转发 / 公网 IP / 反向代理） | `http://<公网>:14729/` | 任意公网 IP | 公网 |

**现状**：语音识别的火山 Key 在服务端调用，目前**不限制远程**——你在 Mac 上已经能用转写。如果 D-1 默认“只允许本机”，Mac 上就不能用大模型功能，和 ASR 不一致。

**Q4 新选项（推荐 A）**：
- **A**：本机（回环 + 本机网卡）总是允许；局域网 / 虚拟局域网默认允许，设置 → 配置“大模型调用”卡片里可关闭（关闭后这些来源调用返回 403，提示“本机设置禁止局域网调用大模型”）；公网默认拒绝，可开启（红色警告“公网地址访问时请自行确保网络环境安全”）。
- B：只允许本机（回环 + 本机网卡）；Mac 上不能调用大模型，只能复制/导出提示词。
- C：不限制（与现在 ASR 一致）。

### 10.4 只导出提示词、不调用大模型（Q2/Q6 追加要求）

保留并强化现有“复制 / 生成提示词”流程：Prompt 页在**没有配置任何文本模型**时，也能把 Deck 全量内容提示词导出为 `.md`（第 9 批做，落点同 Q5 A：DeckScript 工作目录 `vcsop/deckscript/<导图名>-全量内容-<YYYYMMDD-HHmmss>.md`，同时在 HistoryLog 留引用），你拿去粘贴给本项目没配置的模型。现有“目标模型”下拉（DeepSeek / Qwen / Kimi / GLM / 自定义…）继续写进附录 D“指定模型”，与实际调用哪个账户无关。

### 10.5 第 8 批实施计划（D-1 + D-4 底层，约 1.75 天）

| 模块 | 改动 | 文件 |
|---|---|---|
| 预设与账户 | `LLM_TYPES` 启用 deepseek / qwen / zhipu / kimi / openai-compatible（ollama 仍灰）；`LLM_PRESETS`（baseUrl、常用模型、思考模式默认、是否发送 temperature）；`normalizeSettings('llm')`：baseUrl(https)、model ≤120、temperature 可空 [0,2]、maxTokens 可空、thinking {mode, effort} | `voice2md/accounts.js` |
| 通用调用器 | OpenAI 兼容 `/chat/completions`：流式 SSE 解析（`data:` 行、`[DONE]`、usage 末块、忽略 `reasoning_content` 只计数）、非流式、`GET /models`、超时（AbortController）、错误分类（401/403/404/429/5xx/网络）、参数 400 降级重试 | 新 `voice2md/providers/llm-openai.js` |
| 分段与任务 | `splitText(text, limit)`：按 `#`/`##` 标题切，单段超限再按段落；任务表（内存 + 最近 50 条落盘 `vcsop/historylog/llm/`）：状态 running/done/error/cancelled、已收字符数、usage、耗时；取消；超时；并发上限（默认 1） | 新 `voice2md/llm-jobs.js` |
| 来源判定 | `classifyClient(ip, localAddresses)` → loopback / local-ip / private / tailscale / public；按 Q4 档位放行 | 新 `voice2md/net.js`（纯函数，供测试） |
| 路由 | `GET /api/llm/status`（可用账户、档位、阈值）；`GET /api/llm/models?accountId`；`POST /api/llm/test`（max_tokens 16，“回复 OK”）；`POST /api/llm/chat`（SSE：`start` / `chunk` / `usage` / `done` / `error`；body `{accountId?, messages}`）；`POST /api/llm/cancel {jobId}`；`GET /api/llm/jobs`；全部经 `voice2md` 控制器挂载，远程判定在前 | `voice2md/index.js`、`hosts/server.js`（路由前缀已覆盖 `/api/llm/*` 需新增判断） |
| 前端 | 大模型API：文本处理分组可新增（厂商下拉）、卡片字段见 10.2、“获取模型列表”、测试连接、启用/默认/删除；折叠沿用 `.opt-section-toggle`；设置 → 配置新增“大模型调用”卡片：远程档位（Q4）、分段阈值（默认 60000 字符）、超时（默认 300 秒）、并发（默认 1） | `src/pages/main/apiAccounts.js`、`styles/settings-api*.css`（`?v=` 同步） |
| 安全 | Key 只存 `vcsop/api/accounts.json`（已有备份 `backups/api/`）；GET 掩码；日志只记账户名、字符数、耗时、HTTP 状态，**不记 Key、不记全文**；HistoryLog 调用记录不含 Key | 同上 |
| 测试 | `test/llm.test.js`：预设表、账户规范化、`classifyClient` 五类、SSE 解析、取消/超时、参数降级（Kimi 温度 400 → 去温度重试；GLM thinking disabled 400 → enabled low）、`splitText`、HTTP 路由 + 掩码 + 远程 403、本地 mock 端到端 | 新增；`package.json` scripts.test 加 `llm` |
| CDP 验收 | `tmp/llm-mock.js` 本地 mock OpenAI 兼容服务（14790，流式/错误注入），设置页新增 DeepSeek（指向 mock）→ 测试连接 → 流式调用 → 取消 → 远程档位切换后 403；**不花真实 API 费用**；另起 1479x 临时服务，14729 只读 | `tmp/d8-cdp.js` |

### 10.5.1 第 8 批实施记录（2026-12-27，D-1 + D-4 底层，已实施）

用户“开始第 8 批”；全部按 10.1 / 10.7 的推荐决策（Q1 B、Q2 A + 千问 / 智谱 GLM / Kimi、Q3 A、Q4 A、Q5 A、Q6 推荐、Q7 A、Q8 A、Q9 A、Q10 A）。千问、智谱 GLM、Kimi 都提供 OpenAI 兼容 `/chat/completions`，只做“预设”，不单独写协议。

**服务端（新模块）**：

- `voice2md/net.js`：`normalizeIp`、`classifyClient(ip, localAddresses)` → loopback / local-ip / private（含 100.64.0.0/10）/ public，`isAllowed(cfg, kind, ip)` 按档位 lan（默认）/ local / all 放行；`normalizeLlmConfig` 校验全局配置；IPv4-mapped IPv6 先归一。
- `voice2md/providers/llm-presets.js`：`LLM_PRESETS`（deepseek / qwen / zhipu / kimi / openai-compatible；ollama 灰）、`presetFor`、`thinkingFor`（自动：DeepSeek 关闭、GLM-5.x 开启 low、Kimi / 千问不传；返回 `{body, note}`）、`temperatureFor`（Kimi k3.x 固定 1.0 → 不发送并注明）。
- `voice2md/providers/llm-openai.js`：`chat`（流式 SSE 与非流式，解析 `data:` 行 / `[DONE]` / usage 末块，`reasoning_content` 只计数）、`listModels`（`GET /models`，解析上下文长度）、`testAccount`（max_tokens 16，“回复 OK”；**有响应即通过**——部分兼容服务不认 max_tokens 太小而返回 400）、`AbortController` 超时、错误分类（401/403/404/429/5xx/网络）、**参数 400 降级**：错误信息点名 thinking / temperature / max_tokens 时记入 `omittedKeys` 并重试一次。
- `voice2md/llm-split.js`：`splitText(text, limit)` 按标题 / 段落切分，段内超限再按句切（不丢字）。
- `voice2md/llm-jobs.js`：任务表（内存 + 每个完成 / 失败 / 取消的任务写一份 `vcsop/historylog/llm/` 记录，`GET /api/llm/jobs` 只回最近 50 条；记录文件**不自动删除**——项目规则：日志只在指令时删除；不含 Key）、状态 running / done / error / cancelled、已收字符数、usage、耗时、取消、超时（绝对计时）、并发 1（排队）。

**已改**：`voice2md/accounts.js`（llm 类型与 `normalizeSettings`：baseUrl、model ≤120、temperature 可空 [0,2)、maxTokens 可空 ≤131072、thinking `{mode: auto|off|on, effort: ''|low|high|max}`、contextTokens；publicView 掩码 `secretsMasked.apiKey`、`lastTestOk / lastTestMessage`）；`voice2md/providers/index.js`（llm 分派）；`voice2md/index.js`（`_llm` 路由：`GET /api/llm/status`、`GET/POST /api/llm/config`、`GET /api/llm/jobs`、`GET /api/llm/models?accountId`、`POST /api/llm/test`、`POST /api/llm/cancel`、`POST /api/llm/split`（分段预览，不调用）、`POST /api/llm/chat`（SSE）；写接口带 Origin + `x-vcsop-api: 1`；全局配置 `accounts.json` 顶层 `llm`：`remote` lan / local / all、`segmentChars` 60000 [5000–400000]、`timeoutSeconds` 300 [30–1800]、`concurrency` 1 [1–4]、`contextRatio` 0.1–0.9 默认 0.5，改前备份 `backups/api/`）；`hosts/server.js`（注入 `getClientIp` = 环境变量 `VCSOP_LLM_CLIENT_IP`（仅供测试 / CDP 模拟远程）或 `req.socket.remoteAddress`；`/api/llm/*` 交给 voice2md 控制器）。

SSE 事件：`remote`（来源分类与是否放行）→ `queued` → `start{job}` → `chunk{text,chars}` → `usage` → `done{job,text,model,usage,omitted,notes,durationMs,record}` / `error{job,message,status: error|timeout|cancelled}`。客户端断开（`res.on('close')`）即取消上游。

**前端**：

- `src/pages/main/llmClient.js`（新）：`sseParser()` 纯函数 + `streamChat()`（fetch + ReadableStream，回调 onEvent，返回 `{cancel()}`）。
- `apiAccounts.js`：“大模型API”页分为“语音识别（账户）”与“文本处理（文本模型）”两组；文本卡片（`#v2mApiCardTpl` 内 `llmBody`）：服务类型下拉（选预设自动填 Base URL 与首个常用模型）、名称、启用、设为默认、API Key（掩码显示，改 / 清除）、模型 + “获取模型列表”下拉（带上下文长度，选中后写 `contextTokens`，显示“分段阈值 ≈ …”）、temperature（留空不发送）、max_tokens（留空不发送）、思考模式 + 强度、测试连接（不付费）、试调用（流式、可取消、输出区逐字追加）、最近调用（`loadJobs`，chat 结束后 400ms 刷新）、删除 / 停用文案按类型；Ollama 灰卡“阶段 D 后续启用”。
- `index.html`：设置 → 配置新增“大模型调用（文本模型）”卡片 `#settingsLlm`（位于 Slide 目录之后、plab 之前）：远程访问下拉、分段阈值、单次超时、并发、保存、当前访问来源判定、公网警告（`.v2m-warn-text`）。
- `settings.js`：`initLlmConfig / loadLlmConfig`（`refreshConfigTab` 调用；读取后**不覆盖**状态行，默认说明在 `initLlmConfig` 里写一次，保存提示“已保存：… ”不会被重写）。
- `styles/main.css`（`.v2m-llm-out / .v2m-llm-jobs / .v2m-llm-job / .v2m-warn-text`）；`index.html` main.css `?v=` → 2026122801。

**踩坑**：

- 测试 mock：Node 16+ `req.on('close')` 在请求体读完时就触发，不能用来判断客户端断开；服务端用 `res.on('close')`，mock 里清定时器也要用 `res` 的事件。
- 参数降级最初每次重试都重新 `buildRequest`，省略的参数又“复活”了；改为在任务对象上保存 `omittedKeys` Set，重试时重新删除。
- 卡片模板里模型输入框同时有 `data-f="llmModels"` 与 `data-el="llmModelsSel"`，`fetchModels` 取 `card.f.llmModelsSel` 为 undefined（“Cannot set properties of undefined (setting 'innerHTML')”）；改为 `card.els.llmModelsSel || card.f.llmModels`。
- 设置卡保存后 `loadLlmConfig()` 把“已保存”覆盖回默认说明；默认说明只在 init 时写。
- 预设字段是 `models: [...]`（没有单值 `model`）。

**测试**：`test/llm.test.js` 15 项：① 预设类型与 Base URL（DeepSeek / 千问 / 智谱 / Kimi / OpenAI 兼容，Ollama 灰）；② 思考与温度策略（DeepSeek 关闭、GLM-5.x 强制 low、GLM-4.x 可关、Kimi k3.x 不传 temperature）；③ 参数降级（Kimi 温度 400、GLM thinking disabled 400 → 省略后重试成功）；④ 网络分类与三档远程策略（纯函数）；⑤ 分段逐字还原、阈值换算与 60000 兜底；⑥ 账户规范化（temperature 可空、maxTokens 可空、thinking、contextTokens、缺 Key 提示）；⑦ 前端 `llmClient.sseParser` 实际执行（分块、注释 ping、多行 data、末尾无空行）；⑧ HTTP status / config / jobs、GET 无明文 Key、写接口需 `x-vcsop-api`；⑨ 获取模型列表（带 context_length）与测试连接；⑩ 流式试调用（remote→queued→start→chunk→usage→done）且记录写 `historylog/llm` 不含 Key；⑪ 取消 → `error status=cancelled`，已结束再取消 404；⑫ 超时 504；⑬ 远程访问：`VCSOP_LLM_CLIENT_IP=203.0.113.9` 模拟公网 → 默认 lan 403，切 public 放行；⑭ `/api/llm/split` 分段预览；⑮ 前端静态装配。`test/voice2md.test.js` 一处文案断言同步（“阶段 D 启用” → “文本处理（文本模型）”）。`package.json` scripts.test 末尾加 `test/llm.test.js`。

**验收**：全量 `npm test` 371/371；`build / build:vscode / build:obsidian / check:package-assets` 均 0（VSIX 1.0.33，12979.4 KB）。CDP（`tmp/llm-mock.js` 14790 + `node scripts/serve-dist.js 14797 --skip-build` + `tmp/d8-work` 伪数据；脚本 `tmp/d8-cdp.js`）：文本处理组“（尚未配置）”→ 新增 DeepSeek 卡（指向 mock）→ 默认启用文案 → 保存 → 测试通过（“已响应”）→ 分段预览 1 段逐字一致 → mock-fast 流式完成并写记录 `20261227-161946-Mock-文本模型-llm-*.md` → 获取模型列表下拉 3 个（mock-pro 128000 tokens / mock-fast 64000 / mock-mini），上下文“128000 tokens（分段阈值 ≈ 91428 字）” → mock-pro 流式取消（服务端 cancelled，最近调用“已取消”）→ 停用确认文案 → 设置卡位于 Slide 之后、remote lan / 60000 / 300、当前访问 127.0.0.1 允许 → 保存 70000 / 240 → “已保存：本机 + 局域网 / Tailscale（公网拒绝） · 分段 70000 字 · 超时 240 秒 · 并发 1。”→ 服务端日志“远程 lan · 分段 70000 字 · 超时 240 秒 · 并发 1”→ 公网警告显示。0 console 错误（另有 2 个与本批无关的 4xx：空伪数据下 `/plab/` 500 与 `/api/prompt/config` 404，批次 6/7 的 CDP 数据目录已播种过）。截图 `tmp/d8-llm-new-card.png`、`tmp/d8-llm-streaming.png`、`tmp/d8-settings-llm.png`。远程 403 由 test/llm.test.js 第 ⑬ 项在 HTTP 层覆盖（CDP 页面来源始终是本机）。未提交、未发布；14729 未动（收尾时 14729 无监听，用户已自行停止）；14797 与 14790 收尾已停止。

**未做（按决策）**：D-2 各页面“直接生成”（第 9 批，10.6）；D-3 已取消；Ollama 本地调用（灰卡）。

### 10.6 第 9 批实施计划（D-2 直接生成 + 只导出提示词，约 1.5–2 天）

| 页面 | 新增 | 说明 |
|---|---|---|
| Prompt / Optimization → Deck 全量内容提示词 | ①“导出提示词（a.md）”——无需任何模型；②“调用大模型生成 a.md”——流式预览（交互同 Optimization 生成预览：按钮下方展开预览区、模块标题始终可见），确认后才写入 DeckScript 工作目录 + HistoryLog；未配置模型时②禁用并提示“设置 → 大模型API 新增文本模型” | 实际模型名（API 返回 `model`）写进附录 D“实际模型” |
| DeckScript → c | 勾选 a 后“导出 b.md”（已有）+“调用大模型生成 c”：多份 a / b 超过阈值时分段生成，再“合并”调用（只合并不改写正文、文末只留一份附录 D）；结果用 Slide 解析器诊断（只提示）；确认后保存 c | 大模型没按格式返回时，给“原始文本”预览与“重新生成” |
| Slide | 不直接调模型；从工作目录选 c 编译即可 | — |
| 任务区 | 进度（段 2/5、已收 12,340 字）、取消、失败重试、最近调用记录（HistoryLog） | 复用第 8 批任务表 |

### 10.6.1 第 9 批实施记录（2026-12-27，D-2 直接生成 + 只导出提示词，已实施）

用户“已配置真实 DeepSeek，测试通过，可以开始第 9 批”。按 10.6 与 10.4 实施：每个生成提示词的页面都同时保留两条路——**“导出提示词（.md）”不调用任何模型**（没配模型也能用，拿去粘贴给本项目没配置过的模型），**“调用大模型生成”**走第 8 批的 /api/llm/chat（流式、可取消），确认后才写入文件。

**公共运行器** `src/core/llmRun.js`（新；纯函数与运行逻辑不依赖 DOM，Node 测试直接执行）：`pickLlmAccount`（记住的选择 → 默认 → 首个就绪）、`accountLabel`、`llmStateText`（未配置 / 远程不允许的提示文案）、`fetchLlmStatus`、`fillAccountSelect / bindAccountSelect`（记 localStorage `vcsop.llm.account`，两页共用，与“目标模型”`vcsop.deck.modelHint` 无关）；`buildAStages`（a 单段）、`buildCStages`（b 的各 part 按序号逐段调用，多于一份才追加“合并”阶段）、`assembleMessages`（合并指令 + 各段输出原文，代码围栏转义；要求“只按顺序合并、去重、统一编号，不改写正文；文末只保留一份附录 D”，Q10 A）、`runStages`（从第 startAt 段续跑、复用前段结果；中止时保留已完成段）、`cancelJob`；`fillActualModel`（把附录 D 里“实际模型：<占位>”换成 API 返回的 `model`，不靠大模型自报；已填 / 无附录原样返回）、`checkGenerationInfo`（逐项提示：没有附录 D / 仍是占位 / 为空 / 已用 API 模型名填入）。

**Prompt 页（Optimization → Deck 全量内容提示词预览页脚）**：新增“文本模型”下拉 + “导出提示词（a.md）”+“调用大模型生成 a.md”。导出：不调用模型，写 `<DeckScript 工作目录>/<导图名>-全量内容-<YYYYMMDD-HHmmss>.md`（不覆盖，重名加 -2、-3），同时向主页面发 `UPDATE_JOURNAL`（filePath 为相对数据目录的路径，主页面保存后进入 Journal / HistoryLog 引用）；没有文本模型时导出仍可用，生成按钮禁用并提示“设置 → 大模型API → 新增账户 → 文本处理”。生成：点按钮后在该模块下方展开大模型区（与 Optimization 生成预览一致，模块标题始终可见；重新生成 Deck 预览时自动收起），逐字流式显示、进度“生成中… 已收 N 字 · X 秒”，停止 → “已取消（已收 N 字，未保存）”并出现“重试”；完成 → “完成 · N 字 · X 秒（未保存）”，绿色“✔ 附录 D 已填写”，说明行“已用 API 返回的模型名填入”用灰字（不是警告）；“保存 a.md 到工作目录”确认后才落盘，状态行写明文件名、目录与“Journal 已追加（请在主页面保存）”。

**DeckScript 页（面向对象脚本编辑 → b 预览页脚）**：新增“文本模型”下拉 + “调用大模型生成 c”。每次点击都先按当前选择重新 dryRun 生成 b（不写文件），避免用了旧预览；b 有多份时逐段调用并显示“第 i / N 段 · 正在生成：…”，全部完成后用合并指令再调用一次，结果再做一次 Slide 解析诊断（`/api/slide/parse` 文本模式，只提示、不阻止保存：通过 → “Slide 解析通过：N 章 · M 页 · 标题（K 条提示）”，阻断项红色列出，附录 D 等说明行另计）；失败显示“失败：原因”，“重试”从失败段续跑（前段保留），“重新生成”从头开始；保存为 `<源 a 基名>-面向对象内容-<时间戳>.md` 并刷新文件树（保存后可在 Slide 页直接选择）。

**服务端**：`POST /api/deckscript/output`（8 MB；`{kind:'a'|'c', base, content, meta:{model, records[]}}`；默认名 `<base>-全量内容-<stamp>.md` / `<base>-面向对象内容-<stamp>.md`，base 清洗非法字符、空格转 -、防路径穿越；同名不覆盖；records 只接受 `historylog/llm/` 下真实存在的记录文件，并在这份记录末尾追加“本记录的输出已保存为：`<相对路径>`（全量内容脚本 a / 面向对象内容脚本 c）”，便于 HistoryLog 回溯）；`POST /api/slide/parse` 新增 `{text, name}` 文本模式（不落盘，`SlideStore.parseText`），原有文件模式不变。

**停止即取消（CDP 发现的真问题）**：浏览器“停止”只 abort fetch、断开 SSE，服务端大模型任务继续跑到结束，占着并发 1 → 重试要排队 39 秒。修法两层：① 前端 `runStages` 从 `queued/start` 事件记下 `job.id`，signal 中止时调 `cancelJob`（POST `/api/llm/cancel {jobId}`，同源 + `x-vcsop-api: 1`，失败不影响本地“已取消”）；② 服务端 `/api/llm/chat` 的 `res.on('close')` 里，任务仍处于 queued / running 就取消（关页、刷新同样释放并发位）。取消后 `/api/llm/jobs` 里该任务状态为 cancelled，已收字数停在中止时的值。

**踩坑**：

- 合并阶段的 `stageMessages` 原本直接返回字符串 → 请求 messages 为空，服务端 400“messages 不能为空”；改为 `[{role:'user', content}]`（测试已覆盖）。
- Prompt 页完成时的最后一次 rAF 刷新把“完成 · …”覆盖成“已收 N 字”，改为只有运行中才更新进度行；取消后也显示“重试”。
- DeckScript 预览页每次重新 dryRun 后要 `closeLlmBox()`，否则会看到上一轮的 c 与旧账户名。
- saveLlmC 文件名取“已选源 a”的基名（多选时第一个），而不是内部 dryRun 文件名。
- CDP 脚本用 `/__hits` 计数判断“导出不调用模型”时，计数请求本身也会被记入 → 改为只数 `/chat/completions`。
- CSS：`.ds-preview-actions .ds-muted{flex:1 1 200px}` 会把状态行撑开，大模型区状态单独设 `flex:0 1 auto`；`prompt-optimization.css / deckscript.css` 的 `?v=` → 2026122801（slide.html、voice2md.html 一并同步）。

**测试**：新增 `test/deck-llm.test.js` 8 项：① 账户选择与状态文案；② 分段（a 单段、c part 排序、多段才合并、合并消息带各段原文与“只合并不改写”、围栏转义）；③ 附录 D 实际模型替换与自检提示；④ runStages 端到端（mock OpenAI 兼容 + 真实 /api/llm/chat：a 流式、c 两段 + 合并、续跑只调剩余段、开始前已中止）；⑤ 停止即取消（慢速 mock 中止后服务端 cancelled 且未跑完、重试立即完成、cancelJob 的 URL / 方法 / header / body）；⑥ /api/deckscript/output（默认名、清洗、不覆盖 -2、未命名、记录末尾追加、非法记录忽略、400 / 413）；⑦ /api/slide/parse 文本与文件两种模式；⑧ 前端静态装配与 `?v=`。`package.json` scripts.test 末尾加 `test/deck-llm.test.js`。

**验收**：全量 `npm test` **379/379**；`build`（dist/index.html 540.76 kB，主 chunk index-BVLKo5tc.js 342,134 B）、`build:vscode`（VSIX 1.0.33，12975.7 KB）、`build:obsidian`（393 文件）、`check:package-assets` 均 0。CDP（`tmp/llm-mock.js` 14790 + 14797 `--skip-build` + `tmp/d9-work` 伪数据；脚本 `tmp/d9-cdp.js`）：DeckScript 单段（完成 572 字，Slide 解析 2 章 9 页，实际模型 mock-pro，保存 `d9-a-面向对象内容-*.md`）→ 长文按 20000 字上限分 2 段 + 合并（合并请求带各段输出，结果“合并后”，保存后 Slide 页可选）→ 慢速账户停止（“已取消…可重试”，服务端任务 cancelled、active 0，重试 38 秒 = 慢速 mock 本身速度，无排队）→ 关闭预览收起大模型区；Prompt 页导出提示词 a.md（4695 字，含生成信息与“文末必须追加 附录 D”，mock 调用数为 0）→ 慢速流式 → 停止（显示重试）→ 重试完成（附录 D 实际模型 mock-slow）→ 保存 `Paulo-全量内容-*.md` 并进入主页面 Journal → 关闭预览。调用记录 8 份，其中 5 份带“本记录的输出已保存为”。0 console 错误、0 个 4xx。截图 `tmp/d9-ds-c1.png`、`d9-ds-c-multi.png`、`d9-ds-c-retry.png`、`d9-prompt-preview.png`、`d9-prompt-stream.png`、`d9-prompt-done.png`。未提交、未发布；14729 未动（收尾时 14729 无监听，用户已自行停止）；14797 与 14790 收尾已停止。

**建议**：验收只用了模拟接口（不花费用）。正式使用前可在 Prompt 页用真实 DeepSeek 生成一次 a.md，并在 DeckScript 页用这份 a.md 生成 c.md，确认长文（> 20000 字）时的分段与合并效果、实际模型名与附录 D 的写入；临时文件都在数据目录的 `vcsop/deckscript/`，可在 Slide 页直接选 c 编译。

### 10.7 补充决策（2026-12-27 15:40 用户“全部按推荐”：Q4 A、Q7 A、Q8 A、Q9 A、Q10 A）

| # | 问题 | 选项 | 推荐 |
|---|---|---|---|
| Q4（重写） | 远程访问（见 10.3） | A 本机总允许 + 局域网默认允许（可关）+ 公网默认拒绝（可开）；B 只允许本机；C 不限制 | **A** |
| Q7 | 模型名怎么填 | A 卡片“获取模型列表”下拉 + 可手填（四家都支持 `/models`）；B 只手填 | **A** |
| Q8 | 调用记录存哪里 | A `<数据目录>/vcsop/historylog/llm/<时间戳>-<账户>-<id>.md`（请求摘要 + 响应全文 + usage + 错误；不含 Key），最近 50 条；B 只存内存，重启即丢 | **A** |
| Q9 | 分段阈值 | A 模型列表返回上下文长度时取 50%，否则 60000 字符兜底，设置可改；B 固定 60000 | **A** |
| Q10 | 第 9 批“合并调用” | A 合并时只允许合并/去重/排序，不改写正文，Slide 诊断照常提示；B 允许改写 | **A** |

### 10.8 之后（等指令）

Q-1 三宿主（网页 / Obsidian / VS Code）+ Mac 总验收（需要你在实机上操作，我出逐项清单与判定标准）；Q-2 提交 / 发布；Q-3 根目录 `.md` 整理。三项都等你明确指令。

**第 8 批（已实施 2026-12-27 16:20，见 10.5.1）**：D-1 + D-4 底层，按 10.5；厂商预设 DeepSeek / 通义千问 / 智谱 GLM / Kimi / OpenAI 兼容（Ollama 灰）；远程档位 A；模型列表下拉 + 手填；调用记录 `vcsop/historylog/llm/`（最近 50 条、不含 Key）；阈值 = 模型上下文 50% 或 60000 字符兜底；测试用 tmp/llm-mock.js 不花费用。第 9 批 = 10.6（D-2 + 只导出提示词；合并调用只合并不改写）。

**第 9 批（已实施 2026-12-27 17:15，见 10.6.1）**：Prompt 页“导出提示词（a.md）”+“调用大模型生成 a.md”，DeckScript 页“调用大模型生成 c”（分段 + 只合并不改写的合并调用，Slide 解析诊断只提示）；保存才落盘，落点 DeckScript 工作目录，HistoryLog 调用记录末尾追加引用；停止即取消服务端任务（前端 cancelJob + 服务端断开即取消）。

## 11. DeckScript「面向对象内容提示词 b（预览）」区布局改造（**已实施 2026-12-27 17:57**，A+C；用户 17:49“全部按推荐”+ Q11-7 放大按钮图标参考左侧“节点元数据”的“扩展编辑”；2026-12-27 17:42 用户提出）

**用户反馈**：“① 面向对象脚本编辑”点“生成Deck（面向对象内容提示词）”后，“面向对象内容提示词 b（预览）”内容很多但区域很窄；即使把“面向对象脚本工作目录”“面向对象脚本配置”都折叠，预览区也不扩大，高度固定，只能折叠收缩。参考 Prompt → Optimization 的“Library 模板与 Deck 规则 → Deck 规则栈”：①生成按钮在底部信息栏（“选中节点数：1 … Deck 规则：0”那一行）的**上一行**，不在同一行；②生成后出现新区域“生成 Deck 内容框架包”，框内滚动，其他区域折叠时空出的高度全给它；③信息栏始终在最底部。

### 11.1 现状（只读排查结论）

**DeckScript 现在的结构**（`deckscript.html` + `styles/deckscript.css`）：

| 层 | 类 / id | 布局 |
|---|---|---|
| 页面 | `.ds-container` | 高 100vh，纵向 flex，`padding-bottom:38px`（给固定信息栏留位） |
| 页签 ① | `#dsPageEditor.ds-page` | `flex:1 1 auto; min-height:0; overflow:hidden`，纵向 flex |
| 上半区 | `#dsTop` | **始终 `flex:2 1 0`**，框内滚动，装“工作目录”“配置”两个分区（各自可折叠、标题 sticky，两者可同时展开） |
| 预览 | `#dsPreview` | 隐藏时 0；`.is-expanded` 时 `flex:1 1 0`；`.is-collapsed` 只留标题行；`#dsPageEditor:has(> .ds-preview.is-expanded) > #dsTop { flex:2 1 0 }` |
| 信息栏 | `#dsFooter.opt-footer` | `position:fixed; bottom:0`，左边状态（工作目录 / 已选 / 源文件 / 场景 / 输出目录 / 生成结果），右边按钮 **取消 + 生成Deck（面向对象内容提示词）** |

**为什么折叠后预览不扩大**：预览展开时，编辑区高度按“上半区 2 : 预览 1”固定分配。`#dsTop` 是独立的 flex 块，里面两个分区折叠只是内容变少，`#dsTop` 自己仍是 2 份高度，多出来的地方是空白；预览只能拿固定的 1 份。以 905 px 高的窗口估算：工具栏约 44、信息栏 38，编辑区约 823 → 上半区约 549（两个分区全折叠时其中约 490 是空白）、预览约 274。另外“生成”按钮和信息栏在同一行，按用户要求要单独一行。

**Prompt 页为什么能做到**（`prompt-optimization.html` / `src/pages/prompt-optimization/layout.js` / `styles/prompt-optimization.css`）：① 三个分区（元数据整合 / 工作目录 / Library）是**手风琴**：展开一个自动折叠其他，展开区 `flex:1 1 0`，内容框内滚动；② 预览块 `#deckPreviewOverlay.deck-preview-block` 是 `.opt-container` 的**直接子块**，与 `.opt-bottom-row` 平级参与高度分配：预览展开时 `.opt-bottom-row.has-expanded{flex:2 1 0}`、预览 `flex:1 1 0`；**Library 折叠时 `.opt-bottom-row` 退回 `flex:0 0 auto`（只剩两个标题行），空出的高度全部给预览**；③ “生成 Deck（全量内容提示词）”按钮在 Library → Deck 规则栈子页签内容末尾的 `.opt-ops-bar`（sticky 贴在该区域底部），所以永远在信息栏上方一行；④ 信息栏 `.opt-footer` 固定底部、只有状态没有按钮。关键点只有一条：**上层容器会随内容收缩，预览用 `flex:1` 吃剩下的高度**；DeckScript 缺的正是这条。

### 11.2 方案选项（供选择）

| 方案 | 做法 | 效果 | 改动量 / 风险 |
|---|---|---|---|
| **A 最小改动：按钮上移 + 全折叠时预览占满** | ①“生成Deck（…）”+“取消”搬到编辑区底部新加的一行 `.ds-ops-bar`（信息栏只留状态，与 Prompt 一致）；②两个分区都折叠时，`#dsTop` 改 `flex:0 0 auto`（只剩两个标题行），预览 `flex:1` 占满；至少一个分区展开时仍是 2:1 | 折叠即放大（约 274 → 约 760 px，视口高度决定），按钮位置符合要求；两个分区仍可同时展开 | 小；`deckscript.html`、`deckscript.css`、`editor.js`（同步折叠类）、`test/deckscript.test.js` 静态断言 |
| **B 与 Prompt 完全同款：手风琴 + 预览参与分配** | A + 两个分区改手风琴（展开一个自动折叠另一个，复用 `layout.js` 的手风琴规则） | 操作习惯与 Optimization 完全一致；展开任一分区时预览分 2:1 | 中；失去“工作目录和配置同时可见”；手风琴规则目前写在 prompt-optimization 模块里，需要抽成公共或复制到 DeckScript |
| **C 放大 / 还原（预览可整页）** | 预览标题栏加“放大”按钮（图标按钮，aria-pressed）：放大时隐藏 `#dsTop`，预览占编辑区 100%；关闭预览自动还原 | 任何时候一键全屏阅读，不依赖用户去折叠分区 | 小；建议与 A 组合（A+C） |
| **D 可拖拽分隔条** | 上半区与预览之间加分隔条，拖动调比例，双击复位；比例可记 localStorage | 最灵活，不改两个分区的折叠方式 | 中；新增拖拽交互与持久化，测试与 CDP 都要新增；可等以后有需要再做 |

**推荐：A + C**。A 解决“折叠后不扩大 + 按钮位置”；C 解决“两个分区都要看时预览仍偏小”（不用强迫用户折叠或改手风琴）。B 的手风琴可随时再加（只需把 `#dsTop` 换成 `opt-bottom-row` 同款结构）；D 不建议现在做。

### 11.3 A + C 的具体设计

**结构**（`#dsPageEditor` 内，自上而下）：

```
#dsTop            flex:2 1 0（默认）/ flex:0 0 auto（.is-slim：两个分区都折叠）/ display:none（.is-max：预览放大）
#dsPreview        隐藏 / .is-expanded（flex:1 1 0）/ .is-collapsed（只留标题行）
.ds-ops-bar       新：flex:0 0 auto，编辑区最后一行 → 自然位于固定信息栏的上一行
```

**`.ds-ops-bar` 内容**：左侧生成提示（生成后“已生成 3 个 b 文件 · 28,276 字（未保存）”、保存后“已保存：… → 目录”等；这类提示现在写在预览底部操作行的 `#dsPreviewMsg`，预览折叠后就看不到了，移到这一行可一直可见）；右侧“生成Deck（面向对象内容提示词）”+“取消”。信息栏保留：工作目录 / 已选 / 源文件 a / 场景 / 输出目录 / 生成结果（`#dsStatResult`，保存后显示“N 个 → 目录”，现在只有保存后才出现，保持原样）。样式复用 `.opt-ops-bar` 的观感（右对齐、按钮样式一致）。

**折叠联动**（`editor.js`）：监听 `#dsWorkdirToggle`、`#dsConfigToggle`（或读 `aria-expanded`），两个都是折叠 → `#dsTop.classList.add('is-slim')`，否则去掉；预览隐藏时也可以保持 slim（上半区占满，行为不变）。CSS：

```css
#dsPageEditor:has(> #dsPreview.is-expanded:not([hidden])) > #dsTop { flex: 2 1 0; }        /* 现状，改为 1 1 0 见 Q4 */
#dsPageEditor:has(> #dsPreview.is-expanded:not([hidden])) > #dsTop.is-slim { flex: 0 0 auto; min-height: 0; }
#dsPageEditor.is-preview-max > #dsTop { display: none; }
```

`:has()` 已用于 Prompt 的同一机制，Chrome / Edge 105+、VS Code 与 Obsidian 内置 Chromium 都支持；三端同一份 dist，行为一致。

**放大 / 还原**：`#dsPreviewMax`（opt-icon-btn，放在预览标题栏“折叠”按钮左侧，title“放大（隐藏上方编辑区）/ 还原”），点一次加 `.is-preview-max` 并换图标与 aria-pressed，再点还原；`closePreview()` 时自动去掉；预览折叠时按钮禁用。新图标可从现有 `icon-template-expand-up/down` 派生，或你再给一个图标文件（`assets/`）。

**细节**：

- 预览高度变大后，内部本来就按“标题行 / 诊断 / 文件页签 / 内容（框内滚动）/ 目录侧栏”布局，无需改；第 9 批的大模型区 `.ds-llm-box{max-height:50%}` 会跟着变大（可考虑放大时 60%，见 Q6）。
- 生成后预览出现时，不自动折叠分区（见 Q5）；预览出现后给预览头加 `tabindex="-1"` 并 focus（Esc 仍按现有顺序关闭）。
- ② 面向对象场景库页签不受影响（信息栏仍只有状态，但那个页签本来就没有按钮）。
- `deckscript.css` 的 `?v=` → 2026122802；`test/deckscript.test.js` 与 `test/deck-llm.test.js` 中“`#dsGenerate` 在 `#dsFooter` 里”一类静态断言要同步改（改前 grep 确认）。

**验收计划**：全量测试 + 三构建 + `check:package-assets`；CDP（14797 `--skip-build` + 伪数据）四种状态截图与高度测量：①两个分区展开 + 预览展开；②折叠一个；③两个都折叠（预览应≈编辑区高度 − 两个标题行）；④放大（预览≈编辑区 100%），并确认信息栏始终在窗口最底部、y 坐标不变；关闭预览后还原。14729 只读不动。

### 11.4 需要你决策

| # | 问题 | 选项 | 推荐 |
|---|---|---|---|
| Q11-1 | 整体方案 | A / B / C 单用 / **A+C** / D | **A+C** |
| Q11-2 | 两个分区（工作目录、配置）是否改手风琴（展开一个自动折叠另一个） | A 保持独立折叠（可同时展开）；B 改手风琴（同 Optimization） | **A**（配合 Q11-1 的“全折叠占满”已够用） |
| Q11-3 | 生成按钮那一行放什么 | A “生成Deck（…）”+“取消”，信息栏只留状态（同 Prompt）；B 只放生成，取消留在信息栏 | **A** |
| Q11-4 | 预览展开且分区也展开时的比例 | A 保持 2:1（现状）；B 改 1:1 | **B**（阅读 b 为主；需要时用“放大”） |
| Q11-5 | 生成后是否自动折叠两个分区，把高度全给预览 | A 不自动（保留用户当前折叠状态）；B 自动折叠（首次生成后收起） | **A** |
| Q11-6 | 大模型生成 c 的大模型区（`.ds-llm-box`）高度 | A 保持 max-height 50%；B 放大时 60%、平时 50% | **A**（先不改） |
| Q11-7 | “放大/还原”按钮图标 | A 复用 `icon-template-expand-up/down` 派生；B 你提供一个新图标文件 | **A**；用户补充：参考左侧“节点元数据”的“扩展编辑”按钮（`assets/icon-expand-text.png`），确保样式一致 → 按此实施 |
| Q11-8 | 信息栏“生成结果”（保存后“N 个 → 目录”） | A 保留在信息栏；B 移到生成按钮那一行 | **A** |
| Q11-9 | 以后是否要 D（拖拽分隔条） | A 现在不做，以后需要再说；B 一起做 | **A** |

**预计**：A+C 约 0.5 天（含测试与 CDP），B 再加约 0.25 天，D 再加约 0.5 天。

### 11.5 实施记录（2026-12-27 17:52–17:58，A+C，未提交/未发布，14729 未动）

**用户决策**：全部按推荐——Q11-1 A+C；Q11-2 A 两分区保持独立折叠；Q11-3 A 生成 + 取消放信息栏上一行、信息栏只留状态；Q11-4 B 1:1；Q11-5 A 生成后不自动折叠；Q11-6 A 大模型区高度不改；Q11-7 放大按钮图标与样式同左侧“节点元数据”的“扩展编辑”；Q11-8 A 信息栏“生成结果”保留；Q11-9 A 不做拖拽。

**改动**：

| 文件 | 内容 |
|---|---|
| `deckscript.html` | 预览标题行 `fw-spacer` 后新增 `#dsPreviewMax`（`icon-btn expand-node-btn ds-preview-max`，`assets/icon-expand-text.png`，`aria-pressed="false"`）；两个页签之后、`#dsFooter` 之前新增 `.ds-ops-bar#dsOpsBar`（左 `#dsOpsMsg` 提示 + 右 `#dsGenerate` + `#dsCancel`），两个页签都能看到；`#dsFooter` 删除 `.ds-footer-actions` 只留状态；`deckscript.css?v=2026122802` |
| `styles/deckscript.css` | 预览展开时 `#dsTop` 由 `flex:2 1 0` 改 **`flex:1 1 0`（1:1）**；`#dsTop.is-slim{flex:0 0 auto;min-height:0}`（两分区都折叠时只占两个标题行）；`#dsPageEditor.is-preview-max > #dsTop{display:none!important}`；`.ds-ops-bar`（flex:0 0 auto、单行、`#2b2b2b` 背景、上边框 `#555`）、`.ds-ops-msg`（11px 灰字、单行省略、`:empty` 隐藏、`.is-err` 红字）；`.ds-preview-head .ds-preview-max` 18×18（img 10px，同预览头折叠/关闭按钮尺寸），hover 背景变亮，`[aria-pressed="true"]` 边框 `#6c9` 背景 `#2c3a4a`，`:disabled` 透明度 .35 |
| `src/pages/deckscript/index.js` | `initFolds()` 两个 `createFold` 加 `onChange: syncTopSlim`；`syncTopSlim()` = `folds.every(f => !f.open)` → `#dsTop` 加/去 `is-slim`；初始化后同步一次 |
| `src/pages/deckscript/editor.js` | `setPreviewMsg` 同时写 `#dsPreviewMsg` 与 `#dsOpsMsg`（预览折叠时提示仍可见）；新增 `updateMaxBtn/setPreviewMax/togglePreviewMax`（折叠或关闭预览时 disabled；放大时 `aria-pressed=true`、title“还原（显示上方编辑区）”，平时“放大（隐藏上方编辑区，专注阅读 b）”；img alt 同步）；`renderPreview` 生成后保持展开（Q11-5），`keepMsg` 为空时按钮行显示“已生成 N 个 b 文件 · 共 X 字（未保存；点“保存到工作目录”才写入）”或“未生成 b：有阻断问题…”，并聚焦预览标题行（`tabIndex=-1`）；`setPreviewExpanded(false)` / `closePreview()` 自动退出放大；`initEditor()` 绑定 `#dsPreviewMax` 点击 |
| `slide.html`、`voice2md.html` | 引用的 `deckscript.css?v=` 同步 2026122802（README ?v= 规则） |
| 测试 | `test/deckscript-layout.test.js`（新，4 项：DOM 顺序与按钮位置 / CSS 规则与图标同“扩展编辑” / JS 逻辑 / 实际执行 `fold.js` 验证 onChange）；`p13.test.js` 改 1:1 断言与 `?v=2026122802`；`deck-llm.test.js` 的 `deckscript.css?v=` → 2026122802（含 slide/voice2md）；`package.json` scripts.test 加 deckscript-layout |

**与 11.3 草案的差异**：① 草案 `.is-max` 类改为 `#dsPageEditor.is-preview-max`（状态放在编辑区上，CSS 选择器更直接）；② 放大按钮类改为 `icon-btn expand-node-btn ds-preview-max`（用户要求与“扩展编辑”一致；`index.html` 574 行同款结构）；③ 生成后提示实际显示的是“已保存：文件 → 目录”（DeckScript 的“生成”会同时保存到工作目录，`renderPreview(dry, true)` 保留保存提示），`#dsOpsMsg` 与 `#dsPreviewMsg` 始终同文；④ 两分区只折叠一个时，另一个分区在 `#dsTop` 内占满（预览不变），两个都折叠才 `is-slim`——与 Q11-2“独立折叠”一致。

**验证**：

- 全量测试 **383/383**（新增 4 项）；`build`（dist/index.html 540.76 kB）/ `build:vscode`（VSIX 1.0.33，395 文件，12979.2 KB）/ `build:obsidian` / `check:package-assets` 均退出码 0（14729 watch 运行中，构建锁未触发等待）。
- CDP（14797 `--skip-build` + `tmp/d9-work` 伪数据，1584×905，脚本 `tmp/q11-cdp.js`，结果 `tmp/q11-cdp-out.json`）：编辑区 y=30 高 799，生成按钮行 y=829 高 38，信息栏 y=873 高 32，**各状态均不变**；生成按钮底边 ≤ 信息栏顶边（不同一行）、信息栏按钮数 0。

| 状态 | `#dsTop` 高 | 预览高 | 结果 |
|---|---|---|---|
| ① 两分区展开 + 预览 | 394 | 396 | 1:1（0.99） |
| ② 折叠一个 | 394 | 396 | 另一个分区占满，预览不变 |
| ③ 两个都折叠 | 63（两标题行） | 727 | `is-slim=true`，预览比 ① 多 331 px |
| ④ 放大 | 0（display:none） | 793 | ≈ 编辑区 100%，按钮 pressed=true/title“还原” |
| ⑤ 放大中折叠预览 | 757 | 33（标题行） | 自动退出放大，放大按钮 disabled |
| ⑥ 还原往返 | 394 | 396 | 恢复 ① |
| ⑧ 页签② | — | — | 按钮行仍在 y=829，信息栏 y=873 |
| ⑨ 关闭预览 | 793 | 0 | 放大按钮 disabled |

  保存后 `#dsOpsMsg` 与 `#dsPreviewMsg` 同文（s7.same=true）；0 个 console 异常、0 个 4xx；截图 `tmp/q11-0-initial.png`、`q11-1-expanded.png`、`q11-2-one-collapsed.png`、`q11-3-all-collapsed.png`、`q11-4-max.png`、`q11-5-max-then-collapse.png`、`q11-6-library-tab.png`。14797 收尾已停止。

**后续需要**：14729 由用户自己重启（`npm run serve:dist` 或 `npm run serve:dist:watch`）以加载新 dist；~~B（手风琴）、D（拖拽分隔条）、Q11-6（放大时大模型区 60%）未做~~ → **2026-12-27 18:39 用户明确“这一条任务取消，以后也不用做”**（B = Q11-B、D = Q11-D、Q11-6 三项永久取消）。

## 12. 第 10 轮：M3 来源模型 + SlideLibrary 卡片图标化 + Ollama 推迟 + DeckScript 3 项取消（2026-12-27 18:39 用户提出，已实施）

**用户原话要点**：① 把“常用命令”单独放到 README.md 最顶部（平时经常用）；② 同意修 README 3 处过时，并要求检查 README 与 AGENTS.md 其它与当前不符处，都修正到最新；③ 同意实施 M3（Slide 和 HistoryLog 显示来源模型）；SlideLibrary 卡片底部标签太多太宽、超出卡片边界，从 `assets/` 找合适图标尽可能替换，鼠标悬停有对应 Toast；④ DeckScript 预览区 3 项后续（手风琴 / 拖拽调比例 / 放大时大模型区 60%）取消，以后也不做；⑤ Ollama 维持灰卡、推迟开发，“阶段 D 后续启用”改为“待开发”，具体时间待定；⑥ 详细说明 plab 二期维护工具是什么、哪些功能。

### 12.1 M3：来源模型

| 环节 | 实现 |
|---|---|
| 解析 | `js/slide-c.js`：`parseGenerationInfo(lines)`（`genVal()` 只清理 CR/LF/TAB、截断，**不用 `clean()`**——它会把“1.0.33”的“1.”当编号去掉）；识别“附录 D：生成信息”二级标题（内容到下一个一/二级标题为止），输出 `{specified, actual, date, toolVersion, promptFile, generatedAt, upstream}`；“提示词：<文件>，由 VCSOP x 生成于 <时间>”拆成三字段；尖括号占位视为空；“未指定”→ ''；全空 → null；同时记 info“已读取附录 D：生成信息”（不进“提示”计数） |
| 存储 | `js/slide-store.js`：`normalizeGeneration()`（白名单 7 字段、CR/LF/TAB 清理、≤160 字）写入交付物 `manifest.json` 的 `generation`；`list()`/`get()` 对旧 manifest 补 `null`（不回写）；按字段重建（rebuild）保留 |
| 接口 | `hosts/server.js`：`POST /api/slide/parse` 返回 `generation`；`POST /api/slide/compile` 接受 `data.generation`（前端用解析结果），缺省时 compile 自行从 c 解析 |
| 前端 | Slide 配置页诊断末尾“来源模型”块（`.sl-src-model`，图标 `icon-prompt.png`，显示 `genLabel()`：实际模型 / 指定（指定）/ 未填写 / 未标注；副行“指定 … · 生成日期 … · VCSOP …”），悬停 / 聚焦 350 ms 后 Toast `genTip()`（指定、实际、生成日期、提示词文件、生成时间、VCSOP 版本、上游，多行）；SlideLibrary 卡片“来源模型”chip，同上 Toast |
| HistoryLog | `voice2md/llm-jobs.js`：每次调用记录（`vcsop/historylog/llm/*.md`）在“模型：请求 → 实际”之外写“- 工具：VCSOP <版本>”与“- 目标模型：<页面“目标模型”下拉>（未指定）”；版本由 `opts.getAppVersion`（`hosts/server.js` 注入 `readAppVersion()`）；`src/core/llmRun.js` 的 `runStages` 每次请求带 `toolVersion`、`modelHint`；Prompt 页（`deckOutput.js`）与 DeckScript 页（`editor.js`）传入 |
| 说明 | “目标模型”= 生成提示词时下拉里选的模型（用户打算拿去别处用的模型）；“实际模型”= 调用 API 返回的 model（`fillActualModel` 填入附录 D）或大模型自报；二者都进记录，用于模型选型对比 |

### 12.2 SlideLibrary 卡片标签图标化

`src/pages/slide/library.js` 新增图标表 `IC`（group=icon-folder、template=icon-template-typegroup、tag=icon-annotation-up、source=icon-mdfileicon、pages=icon-slide、edits=icon-editmenu、created=icon-todolist-ongoing、updated=icon-mdsync-log、model=icon-prompt、hint=icon-preview-node-info、sha=icon-inspection、zip=icon-archivebak、id=icon-folder；按钮 preview=icon-opneinbrowser、fields=icon-edit-node-info、edit=icon-editmenu、meta=icon-annotation-up、repack=icon-archivebak、folder=icon-open、del=icon_node_delete.png）。元信息与标签改成 `.sl-chip`（图标 + 单行省略文本，标题文字不再单独显示），操作按钮改成 26 px 图标按钮（`.fw-btn.is-icon`，文字作 `aria-label`/title；删除确认态仍显示“确认删除？”）。悬停 / 键盘聚焦 350 ms → Toast 5.2 s，显示该标签或按钮的完整说明（`data-sl-tip`）。`styles/slide.css`：`.sl-card{overflow:hidden}`、`.sl-card-actions{flex-wrap:wrap}`、`.sl-chip-txt` 省略号（最大宽 240/140/160 px）、`#toastMsg{white-space:pre-line}`；`?v=` → `2026122705`。

### 12.3 其它三项

- DeckScript 3 项（Q11-B / Q11-D / Q11-6）：取消，代码不改。
- Ollama：`voice2md/providers/llm-presets.js` 灰卡说明 → “待开发”；`apiAccounts.js` 无 note 时默认“待开发”；仍不进“服务类型”启用列表。
- plab 二期维护工具：已于 2026-12-26 实施（“生成合集目录”`hosts/plab/collection.js` + “重复检查”`hosts/plab/audit.js`，入口在 plab 浮层页头，详见《VCSOP-整合plab方案评估.md》第 12 节）；本次只说明，未改代码。

### 12.4 验证

- 新测试 `test/m3-source.test.js` 7 项（附录 D 解析 / 占位与 null / manifest 写入与旧值兼容与 rebuild 保留 / HistoryLog 记录两路 toolVersion / 页面静态 chip + Toast + CSS + `?v=` + 配置页诊断区 Toast / 前端 runStages 传参 / Ollama 待开发文案）；全量 **390/390（33 个文件）**、退出 0。
- `build` / `build:vscode`（`release/vibecodingsop-1.0.34.vsix`，13028.6 KB）/ `build:obsidian` / `check:package-assets`（224 个必需文件）均 0。
- 顺带修复：`.fw-btn` 没有全局样式（浏览器默认白底），换成白色线框图标后看不见 → `slide.css` 加 `.sl-container .fw-btn{background:#2f2f2f;border:1px solid #555}`；slide.css `?v=` → `2026122706`。
- CDP（14797 --skip-build + `tmp/d9-work`，新增 `deckscript/m3-c.md` = 原 c + 附录 D）：SlideLibrary 卡片 0 溢出、chip 与按钮图标、悬停 Toast；配置页选 m3-c.md → “来源模型”徽标“deepseek-v4-pro-20261227（实际）”与多行 Toast；截图 `tmp/m3-lib-toast.png`、`tmp/m3-lib-card.png`、`tmp/m3-cfg-src.png`。
