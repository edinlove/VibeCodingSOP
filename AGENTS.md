# AGENTS.md
> **2026-12-27 第 10 轮（M3 来源模型 + SlideLibrary 卡片图标化 + README/AGENTS 全量校正；Ollama“待开发”；DeckScript 3 项永久取消；用户原话：“把‘常用命令’这部分信息，单独存一份到README.md中，放在最顶部…同意开始实施…M3…卡片底部的标签，由于数量太多、又太宽了，导致一行显示不下，已经超出了卡片的边界。请你从assets/中寻找合适的图标，尽可能用图标替换，并且鼠标悬停是有对于的Toast弹窗…DeckScript 预览区的 3 项后续…取消，以后也不用做…Ollama…推迟开发…改为‘待开发’…plab 二期维护工具，给我详细说说”；全量 **390/390**（新增 test/m3-source.test.js 7 项）、build / build:vscode（VSIX 1.0.34，13028.6 KB）/ build:obsidian / check:package-assets（224）均 0；CDP tmp/m3-cdp.js（14797 --skip-build + tmp/d9-work，新增 deckscript/m3-c.md）+ mock 14790 验证记录；未提交/未发布；14729 未动（watch 自动重建 dist）；14797/14790 收尾已停止）**：① **M3 Slide 来源模型**：`js/slide-c.js` `parseGenerationInfo`（**genVal 不用 clean()**——clean 会把“1.0.33”的“1.”当编号去掉；提示词行拆 promptFile/toolVersion/generatedAt；尖括号占位=空；“未指定”=空；全空 null）→ `parseSlideScript().generation` + info“已读取附录 D”；**附录 D 必须写在 ```json 附录之前**（extractJsonAppendix 截断其后的内容）；`slide-store.js normalizeGeneration`（白名单 specified/actual/date/toolVersion/promptFile/generatedAt/upstream，≤160）→ manifest.generation，list/get 旧值补 null，rebuild 保留；`hosts/server.js` parse 返回 generation、compile 透传 data.generation；`config.js` 诊断末尾“来源模型”`.sl-src-model`（genLabel/genTip，悬停/聚焦 350 ms Toast，`#slDiagnostics` 上 pointerover/focusin 委托）+ generate body.generation；library.js 卡片 model chip。② **HistoryLog**：`voice2md/llm-jobs.js` 记录加“- 工具：VCSOP x”（opts.getAppVersion，hosts/server.js 注入 readAppVersion）“- 目标模型：y”（/api/llm/chat data.modelHint）；`src/core/llmRun.js runStages` 每次请求带 toolVersion/modelHint；deckOutput.js / deckscript/editor.js 传入（目标模型=下拉选的，实际模型=API 返回/附录 D，用于选型对比）。实测记录：`- 工具：VCSOP 1.0.34` / `- 目标模型：Claude Opus 4.5（M3 验证）（生成提示词时的“目标模型”下拉；与上面“实际模型”对比）`。③ **SlideLibrary 卡片**：library.js `IC` 图标表（全部 assets 字符串字面量，dist 由 vite-plugin-asset-refs 内联）+ `slChip(icon,text,tip,extra)` + `actBtn(act,icon,label,tip)`（7 个 26 px 图标按钮，文字作 aria-label/title；删除确认态仍显示“确认删除？”），pointerover 350 ms → `toast(tip, 5200)`（focusin 立即）；**`.fw-btn` 没有任何全局样式（浏览器默认白底），白色线框图标看不见 → slide.css `.sl-container .fw-btn{background:#2f2f2f…}`**；`.sl-card{overflow:hidden}`、actions wrap、`.sl-chip-txt` 省略号、`#toastMsg{white-space:pre-line}`；slide.css ?v= → 2026122706。④ **Ollama**：llm-presets.js note“待开发”、apiAccounts.js 无 note 默认“待开发”，不进服务类型启用列表。⑤ **DeckScript Q11-B（手风琴）/ Q11-D（拖拽比例）/ Q11-6（放大时大模型区 60%）永久取消**。⑥ **plab 二期（已于 2026-12-26 实施，本轮只说明）**：plab 浮层页头左起“重复检查”（icon-inspection）/“生成合集目录”（icon-editmenu）/“在新标签页打开”（icon-opneinbrowser，/plab/ 无页头）/关闭；后端 `hosts/plab/collection.js`（只第一层、不递归、跳过 README.md/合集目录.md、≤50 文件夹、覆盖默认关+二次确认、写前备份 backups/plab/collections/<stamp>/、原子写）、`hosts/plab/audit.js`（`<!-- 目录列表 -->` 页手写列表与生成内容重复行；代码块/引用/注释不算；只读报告 + strip 二次确认，整份备份 backups/plab/audit/<stamp>/，服务端按最新扫描复核）；接口 GET /api/plab/tree、POST /api/plab/collection|audit（写接口 `x-vcsop-plab: 1`）；前端 `src/pages/main/plabMaintain.js`（合集：文件夹树 / 合集目录.md 预览 / 已选列表“将新建·将覆盖·已存在·跳过·无讲义”，dryRun；重复检查：HistoryLog 式分页，右列行级预览、重复行高亮）。⑦ **README**：顶部新增“常用命令”6 小节（启动/测试/VS Code/Obsidian/release/开发约定）；第 7 行进度、`node server.js`→`hosts\server.js`、npm test 行；另外修正 9 个页面（不是 5 个）、关键文件表、`npm run build` 只跑 vite 无自检、打包白名单含 vendor/slide-assets/plab/voice2md、check:package-assets 224 文件、设置页签（配置/大模型API/备份/外观/快捷键/日志）、自动测试节、Mac 旧地址注明历史。**AGENTS.md 非历史段同步**：技术栈（9 页、hosts/server.js、本地第三方）、当前基线 390/390、统一入口改为剩余开发计划整理+三项需求方案、目录结构旧树标历史并新增现行树、后端 API 路径 `vcsop/`、开发指南（hosts/、seeds/ 取代 ensurePromptDefaults、src/pages/prompt-library/modal.js、build-release --obsidian-only / --install）。⑧ CDP：2 张卡片 overflow=0（maxCard 0）、chip 全部带图标、model chip Toast 多行 204 字说明、分组/字段编辑按钮 Toast 正确；配置页选 m3-c.md → “已读取附录 D”说明 + 来源模型“deepseek-v4-pro-20261227 指定 DeepSeek V3.2-Exp · 生成日期 2026-12-27 · VCSOP 1.0.34”+ 多行 Toast；截图 tmp/m3-lib-toast.png、m3-lib-card.png、m3-cfg-src.png；笔记 tmp/m3-notes.md、tmp/m3-notes-2.md。**经验**：Slide 树选脚本是勾 checkbox（`.opt-file-tree-checkbox`）不是点行；分区折叠状态记 localStorage，CDP 悬停前先展开 `#slStructureToggle`；Node 脚本调写接口要带 `Origin` + `x-vcsop-api: 1`。文档：《VCSOP-剩余开发计划整理（2026-12-27）.md》（决策记录、Q-3b/M3 完成、Q11-B/D/6 取消、Ollama 待定、plab-2 已完成）；《VCSOP-三项需求方案（待决策，未实施）.md》M3 行、第 11 节“后续需要”划掉、新增第 12 节。**待用户确认**：`package.json` version 1.0.33→1.0.34 是否用户所改；14729 需用户重启/刷新以加载新 dist。
> **2026-12-27 第 9 批后 DeckScript b 预览区布局（方案文档第 11 节，用户“全部按推荐。其中 Q11-7 提到的放大按钮图标，可以参考左侧‘节点元数据’这一行的‘扩展编辑’按钮，确保样式一致。”；A+C；全量 **383/383**（新增 test/deckscript-layout.test.js 4 项）、build（dist/index.html 540.76 kB）/ build:vscode（VSIX 1.0.33，395 文件 12979.2 KB）/ build:obsidian / check:package-assets 均 0（14729 watch 运行中，构建锁未等待）；CDP tmp/q11-cdp.js（14797 --skip-build + tmp/d9-work 伪数据）0 console 异常 / 0 个 4xx；未提交/未发布；14729 未动（用户自己启动）；14797 收尾已停止）**：① **生成按钮行（Q11-3）**：`deckscript.html` 两个页签之后、`#dsFooter` 之前新增 `.ds-ops-bar#dsOpsBar`（左 `#dsOpsMsg` 提示 + `fw-spacer` + `#dsGenerate`“生成Deck（面向对象内容提示词）” + `#dsCancel`“取消”），两个页签都可见；`#dsFooter` 删除 `.ds-footer-actions` 只留状态（“生成结果”仍在信息栏 = Q11-8）。`.ds-ops-bar{flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:5px 8px;background:#2b2b2b;border-top:1px solid #555}`，`.ds-ops-msg` 11px 灰字单行省略、`:empty` 隐藏、`.is-err` 红字；按钮行是 `.ds-container` 最后一个 flex 子项，容器 `padding-bottom:38px` 给固定 footer 留位 → 按钮行自然在信息栏上一行，所有状态下 y 不变（CDP：按钮行 y=829、信息栏 y=873）。② **1:1 与全折叠占满（Q11-4 / Q11-1 A / Q11-2）**：`#dsPageEditor:has(> .ds-preview.is-expanded:not([hidden])) > #dsTop{flex:1 1 0}`（原 2 1 0）；`index.js initFolds` 两个 createFold 加 `onChange: syncTopSlim`，`folds.every(f => !f.open)` → `#dsTop.is-slim`，CSS `#dsTop.is-slim{flex:0 0 auto;min-height:0}`（两个分区都折叠时只占两个标题行，预览吃满空出高度；只折叠一个时另一个在 #dsTop 内占满，预览不变）；两分区仍独立折叠，不是手风琴。③ **放大/还原（Q11-1 C / Q11-7）**：预览头 `fw-spacer` 后 `#dsPreviewMax`（`icon-btn expand-node-btn ds-preview-max` + `assets/icon-expand-text.png`，与 index.html 574 行“节点元数据 → 扩展编辑”同款；deckscript.html 不引 main.css，故在 deckscript.css 里定义 `.ds-preview-head .ds-preview-max` 18×18、img 10px，hover 变亮、`[aria-pressed="true"]` 边框 #6c9 背景 #2c3a4a、`:disabled` .35）；`editor.js updateMaxBtn/setPreviewMax/togglePreviewMax`，放大 = `#dsPageEditor.is-preview-max`（CSS `#dsTop{display:none!important}`），title 放大“放大（隐藏上方编辑区，专注阅读 b）”/ 还原“还原（显示上方编辑区）”；`setPreviewExpanded(false)`、`closePreview()` 自动退出放大；折叠或关闭时 disabled。④ **提示与焦点（Q11-3 / Q11-5）**：`setPreviewMsg` 同时写 `#dsPreviewMsg` 与 `#dsOpsMsg`（预览折叠时也可见；DeckScript 的“生成”会先保存，所以实际显示“已保存：文件 → 目录”）；`renderPreview` 生成后保持展开、聚焦预览标题行（tabIndex=-1），`keepMsg` 为空时按钮行显示“已生成 N 个 b 文件 · 共 X 字（未保存；点“保存到工作目录”才写入）”/“未生成 b：有阻断问题…”。⑤ **?v= 与测试**：`deckscript.css` ?v= → 2026122802（deckscript.html / slide.html / voice2md.html）；`test/deckscript-layout.test.js` 4 项（DOM 顺序、CSS 规则、editor.js 逻辑、new Function 执行 fold.js 验证 onChange）；p13 的 2:1 断言改 1:1、?v= 2026122802；deck-llm 的 deckscript.css ?v= 2026122802；scripts.test 加 deckscript-layout。⑥ **CDP**（1584×905）：编辑区 y=30 高 799；两分区展开 + 预览 394/396（0.99）→ 折叠一个 394/396（另一分区占满）→ 都折叠 slim 63/727（+331）→ 放大 top display:none 预览 793 → 放大中折叠预览 自动还原 757/33 按钮 disabled → 往返恢复 394/396 → 页签② 按钮行仍在；保存后 `#dsOpsMsg` 与 `#dsPreviewMsg` 同文。截图 tmp/q11-0-initial.png、q11-1-expanded.png、q11-2-one-collapsed.png、q11-3-all-collapsed.png、q11-4-max.png、q11-5-max-then-collapse.png、q11-6-library-tab.png；笔记 tmp/q11-notes.md。**经验**：源文件行尾混用 CRLF/LF 时 V4A 多行 hunk 会匹配失败，用单行唯一上下文逐处改；DeckScript 页不引 main.css，`icon-btn / expand-node-btn` 的尺寸要在 deckscript.css 里自己写。文档：方案文档第 11 节标已实施、新增 11.5 实施记录。14729 需用户重启加载新 dist；B（手风琴）/ D（拖拽）/ Q11-6 未做。
> **2026-12-27 第 9 批（D-2 各页面“直接生成” + 只导出提示词，用户“已配置真实 DeepSeek，测试通过，可以开始第 9 批”；按 10.6 / 10.4，Q5 A、Q10 A；全量 **379/379**（新增 test/deck-llm.test.js 8 项）、build（dist/index.html 540.76 kB，主 chunk index-BVLKo5tc.js 342,134 B）/ build:vscode（VSIX 1.0.33，12975.7 KB）/ build:obsidian（393 文件）/ check:package-assets 均 0；CDP tmp/d9-cdp.js（14797 --skip-build + tmp/d9-work 伪数据 + tmp/llm-mock.js 14790）0 console 错误 / 0 个 4xx，不花真实 API 费用；未提交/未发布；14729 收尾时无监听（用户已停），未动；14797 / 14790 收尾已停止）**：① **公共运行器 `src/core/llmRun.js`（新，不依赖 DOM，Node 测试直接执行）**：`pickLlmAccount`（记住的选择 → 默认 → 首个就绪）/ `accountLabel` / `llmStateText` / `fetchLlmStatus` / `fillAccountSelect` / `bindAccountSelect`（localStorage `vcsop.llm.account`，两页共用，与“目标模型”`vcsop.deck.modelHint` 无关）；`buildAStages`（a 单段）；`buildCStages`（b 各 part 按序号逐段，多于一份才追加“合并”阶段）；`assembleMessages`（合并指令 + 各段输出原文、围栏转义，要求“只按顺序合并、去重、统一编号，**不改写正文**；文末只保留一份附录 D”= Q10 A）；`stageMessages`（**合并阶段必须包成 `[{role:'user',content}]`**，原来返回字符串 → 服务端 400“messages 不能为空”）；`runStages`（startAt 续跑复用前段、中止保留已完成段）；`cancelJob`；`fillActualModel`（附录 D“实际模型：<占位>”换成 API 返回的 model，不靠大模型自报）；`checkGenerationInfo`。② **Prompt 页（Optimization → Deck 全量内容提示词预览页脚）**：“文本模型”下拉 + “导出提示词（a.md）”（**不调用模型**，没配模型也能用）+ “调用大模型生成 a.md”（按钮下方展开大模型区，模块标题始终可见；重新生成 Deck 预览时自动收起 = `renderPreview` 开头 `closeLlmBox()`）；导出/保存都走 `/api/deckscript/output`，写 `<DeckScript 工作目录>/<导图名>-全量内容-<stamp>.md`，并发 `UPDATE_JOURNAL`（filePath 相对数据目录，主页面保存后进 Journal / HistoryLog）；保存后状态“a.md 已保存：… → …；Journal 已追加（请在主页面保存）”。③ **DeckScript 页（b 预览页脚）**：“文本模型” + “调用大模型生成 c”；`startLlmC` **每次都先 `previewGenerate()` 重新 dryRun**（避免用旧 b）；进度“第 i / N 段 · 正在生成：…”→“完成 · N 段 · … 字”；停止 →“已取消（…；已完成的段保留，可‘重试’）”，“重试”从失败段续跑、“重新生成”从头；结果用 `POST /api/slide/parse {text,name}`（文本模式，不落盘）做 Slide 诊断（只提示不阻止：通过“N 章 · M 页 · 标题（K 条提示）”，阻断项红色列出，附录 D 等 info 另计）；保存名取**已选源 a 的基名** → `<基名>-面向对象内容-<stamp>.md`，保存后 `loadTree()`。④ **服务端**：`POST /api/deckscript/output`（8 MB；kind a/c；默认名 `-全量内容-` / `-面向对象内容-`；base 清洗（`..\..\evil:na?me` → `evilname`，空格 → `-`）；同名不覆盖 → -2/-3；records 只认 `historylog/llm/` 下真实存在的文件，并在这份记录末尾追加“本记录的输出已保存为：`<rel>`（全量内容脚本 a / 面向对象内容脚本 c）”，多段合并时每段记录都追加同一文件）；`POST /api/slide/parse` 新增 `{text,name}`。⑤ **停止即取消（CDP 发现的真问题）**：浏览器“停止”只 abort fetch，服务端任务继续跑到结束占并发 1 → 重试排队 39 秒。修法两层：前端 `runStages` 从 `queued/start` 事件记 `job.id`，signal 中止时 `cancelJob`（POST `/api/llm/cancel {jobId}`，同源 + `x-vcsop-api: 1`，失败不影响本地“已取消”）；服务端 `/api/llm/chat` 的 `res.on('close')` 里任务仍 queued/running 就 `llmJobs.cancel`（关页 / 刷新同样释放；`res.end()` 后 close 时任务已 done，不受影响）。⑥ **踩坑**：Prompt 页完成时最后一次 rAF 把“完成 · …”覆盖成“已收 N 字” → 只在 `llm.running` 时更新进度行；取消后也显示“重试”；Prompt 的说明类提示“已用 API 返回的模型名填入”用 `.ds-muted` 灰字，不用 ⚠；`.ds-preview-actions .ds-muted{flex:1 1 200px}` 会撑开状态行 → `.ds-preview-actions .ds-llm-state{flex:0 1 auto}`；`prompt-optimization.css / deckscript.css` ?v= → 2026122801（slide.html、voice2md.html 同步；p13.test.js / optimization-layout.test.js 断言同步；L10 正则允许 `<!--注释--> + #deckLlmBox` 插入）；CDP 用 `/__hits` 计数判断“导出不调用模型”时计数请求本身也被记入 → 只数 `/chat/completions`；tree 的 rel 相对数据根（`deckscript/d9-a.md`）；14797 必须重启才能加载 voice2md/index.js 的服务端改动。⑦ **CDP**：DeckScript 单段（572 字、Slide 2 章 9 页、实际模型 mock-pro、保存 `d9-a-面向对象内容-*.md`）→ 长文 28276 字按 20000 上限 2 段 + 合并（合并请求带各段输出）→ 慢速账户停止（服务端 cancelled、active 0；重试 38 秒 = mock-slow 本身速度）→ 关闭预览收起；Prompt 导出 a.md（4695 字，含生成信息与“文末必须追加 附录 D”，mock chat 调用 0）→ 慢速流式 → 停止（显示重试）→ 重试完成 → 保存并进主页面 Journal → 关闭预览；记录 8 份，5 份带“已保存为”。截图 tmp/d9-ds-c1.png、d9-ds-c-multi.png、d9-ds-c-retry.png、d9-prompt-preview.png、d9-prompt-stream.png、d9-prompt-done.png；笔记 tmp/d9-notes.md。⑧ 测试：deck-llm 8 项（账户选择；分段与合并消息；附录 D；runStages 端到端 a 单段 / c 两段 + 合并 / 续跑 / 已中止；**停止即取消**：慢速 mock 中止后 `/api/llm/jobs` 为 cancelled 且未跑完、重试立即完成、cancelJob 的 URL / 方法 / header / body；/api/deckscript/output；/api/slide/parse；前端静态装配与 ?v=）；package.json scripts.test 加 deck-llm。文档：《VCSOP-三项需求方案（待决策，未实施）.md》9.4 批次表第 9 批标已完成、新增 10.6.1 实施记录。建议：验收只用了模拟接口，正式用前可在 Prompt 页用真实 DeepSeek 生成一次 a.md、再在 DeckScript 页生成 c.md。
> **2026-12-27 第 8 批（D-1 文本模型接入 + D-4 长文分段与任务底层，用户“开始第 8 批”；决策全按 10.1/10.7 推荐：Q1 B、Q2 A + 千问 / 智谱 GLM / Kimi、Q3 A、Q4 A、Q5 A、Q6 推荐、Q7 A、Q8 A、Q9 A、Q10 A；D-2 放第 9 批；全量 **371/371**（新增 test/llm.test.js 15 项）、build / build:vscode（VSIX 1.0.33，12979.4 KB）/ build:obsidian / check:package-assets 均 0；CDP tmp/d8-cdp.js（14797 --skip-build + tmp/d8-work 伪数据 + tmp/llm-mock.js 14790）0 console 错误，不花真实 API 费用；未提交/未发布；14729 收尾时无监听（用户已停），未动；14797 / 14790 收尾已停止）**：① **服务端（新）**：`voice2md/net.js`（normalizeIp、classifyClient → loopback/local-ip/private（含 100.64.0.0/10）/public、isAllowed 按 remote 档位 lan（默认）/local/all、normalizeLlmConfig）；`voice2md/providers/llm-presets.js`（LLM_PRESETS deepseek / qwen / zhipu / kimi / openai-compatible，ollama 灰；thinkingFor 自动：DeepSeek 关、GLM-5.x 开 low、Kimi/千问 不传；temperatureFor：Kimi k3.x 固定 1.0 → 不发送并注明）；`voice2md/providers/llm-openai.js`（chat 流式 SSE/非流式、listModels（context_length）、testAccount max_tokens 16“回复 OK”**有响应即通过**、AbortController 超时、错误分类、**参数 400 降级**：错误点名 thinking/temperature/max_tokens → 记 omittedKeys 重试一次）；`voice2md/llm-split.js`（splitText 按标题/段落/句子，不丢字）；`voice2md/llm-jobs.js`（任务表：running/done/error/cancelled、chunk 累计字数、usage、取消、绝对超时、并发 1 排队；每个终态任务写 `vcsop/historylog/llm/`，GET /api/llm/jobs 只回最近 50，**记录文件不自动删**，不含 Key）。② **已改**：accounts.js（llm 类型 normalizeSettings：baseUrl、model ≤120、temperature 可空 [0,2)、maxTokens 可空 ≤131072、thinking{mode,effort}、contextTokens；secretsMasked.apiKey、lastTestOk/lastTestMessage）；providers/index.js 分派；voice2md/index.js `_llm`：GET /api/llm/status、GET/POST /api/llm/config（accounts.json 顶层 `llm`：remote、segmentChars 60000[5000–400000]、timeoutSeconds 300[30–1800]、concurrency 1[1–4]、contextRatio 0.1–0.9 默认 0.5，改前备份 backups/api）、GET /api/llm/jobs、GET /api/llm/models?accountId、POST /api/llm/test、/cancel、/split（分段预览不调用）、/chat（SSE remote→queued→start→chunk{text,chars}→usage→done{job,text,model,usage,omitted,notes,durationMs,record} / error{job,message,status:error|timeout|cancelled}；写接口 Origin + x-vcsop-api: 1）；hosts/server.js 注入 getClientIp（env `VCSOP_LLM_CLIENT_IP` 仅供测试/CDP 模拟远程，否则 req.socket.remoteAddress）。③ **前端**：`src/pages/main/llmClient.js`（新，sseParser 纯函数 + streamChat fetch+ReadableStream，返回 {cancel()}）；apiAccounts.js“大模型API”分“语音识别（账户）/ 文本处理（文本模型）”两组，文本卡片：服务类型下拉选预设自动填 Base URL 与 `models[0]`（预设字段是 `models: [...]`，没有单值 model）、名称、启用、设为默认、Key（掩码 改/清除）、模型 + “获取模型列表”下拉（带上下文，选中写 contextTokens，显示“分段阈值 ≈ …”）、temperature/max_tokens（留空不发送）、思考模式 + 强度、测试连接、试调用（流式、可取消）、最近调用（loadJobs，chat 结束后 400ms 刷新）、删除/停用文案按 kind、Ollama 灰卡；index.html 设置→配置新增 `#settingsLlm`“大模型调用（文本模型）”（Slide 目录之后、plab 之前：远程访问下拉、分段阈值、单次超时、并发、保存、当前访问来源、公网红色警告）；settings.js initLlmConfig/loadLlmConfig（refreshConfigTab 调用；**load 不覆盖状态行**，默认说明在 init 写一次，否则“已保存”被冲掉）；main.css `.v2m-llm-out/.v2m-llm-jobs/.v2m-llm-job/.v2m-warn-text`，index.html main.css ?v= → 2026122801。④ **踩坑**：mock 里 Node 16+ `req.on('close')` 在请求读完就触发 → 服务端/测试都用 `res.on('close')` 判断断开、清定时器；参数降级最初每次重试 buildRequest 重建导致省略参数复活 → 任务对象保存 omittedKeys Set 重试时重删；卡片模板模型框同时有 data-f="llmModels" 与 data-el="llmModelsSel"，fetchModels 要取 `card.els.llmModelsSel || card.f.llmModels`；voice2md.test.js 文案断言“阶段 D 启用”→“文本处理（文本模型）”。⑤ **CDP**：文本处理“（尚未配置）”→ 新增 DeepSeek 卡指向 mock → 保存/测试通过/分段 1 段逐字一致 → mock-fast 流式完成写记录 → 模型列表 3 个（mock-pro 128000 tokens → 阈值 ≈ 91428 字）→ mock-pro 取消（服务端 cancelled）→ 停用确认 → 设置卡位置、remote lan、60000/300、当前 127.0.0.1 允许 → 保存 70000/240“已保存：本机 + 局域网 / Tailscale（公网拒绝）…”服务端日志一致 → 公网警告。远程 403 由 test 第 ⑬ 项（env 模拟公网 203.0.113.9）覆盖。截图 tmp/d8-llm-new-card.png、d8-llm-streaming.png、d8-settings-llm.png；笔记 tmp/d8-notes.md（外部接口资料与 URL）。⑥ 测试：test/llm.test.js 15 项；package.json scripts.test 加 test/llm.test.js。文档：《VCSOP-三项需求方案（待决策，未实施）.md》9.4 批次表加第 8 批已完成、新增 10.5.1 实施记录。下一步：第 9 批 = 10.6（D-2 直接生成 + 只导出提示词 a.md 落 DeckScript 工作目录；合并调用只合并不改写）。
> **2026-12-27 第 7 批后性能修复（首帧网格 + 面板打开慢，用户：“根节点先出来，网格线大概延迟 1 秒多才加载出来；点击 Prompt/plab/Slide/DeckScript/voice2md 要等一两秒，尤其 plab”，NetWork17：336 请求 / Finish 48 s / DCL 47.7 s，每请求约 500 ms；用户“不需要决策就直接修复”；全量 **356/356**（新增 test/boot-firstpaint.test.js 4 项）、build / build:vscode（VSIX 1.0.33，12956.1 KB）/ build:obsidian / check:package-assets 均 0（14729 watch 运行中，构建锁未触发等待）；未提交/未发布；14729 未动（watch 自己按新源码重建，dist 已含新代码））**：① **只读排查结论**：服务端不慢（tmp/perf-http.js Node keep-alive：index.html 520 KB 7 ms、assets/index js 5 ms、/api/files/tree 38 ms、/api/config 3 ms；并发 6 路 p50 50–79 ms；PowerShell Invoke-WebRequest 的 400–700 ms 是 cmdlet 开销）。慢在 Chrome 侧（与第 8 轮追加 2 一致）；用 `--proxy-server=127.0.0.1:7890 --proxy-bypass-list=<-loopback>` 强制走代理时 DCL 7.7→23.7 s、5 标签递增（系统代理 ProxyOverride 含 192.168.*，用户正常路径不经代理，仅作对照）。② **首帧网格**：网格是 `body.style-grid-bg` 上的 CSS 背景，原来要等 index 模块执行 init.js `applyStyleToggles()` 才加类 → 慢机器上比占位根节点晚约 1 s。`index.html` `<body>` 后第一个 `<script>` 按 localStorage 加 `style-priority-band / style-status-band / style-grid-bg`（`md_style_<id>`，默认开）、常驻类（`style-mainline-red / thick / conn-anim / node-glow`）、`vcsop-light`（md_theme=light）、`vcsop-font-12/14`；键名与 state.js STYLE_TOGGLES / ALWAYS_ON_STYLES、modals.js、settings.js 一致，后续 JS 仍会覆盖（开关照常生效）。实测 tmp/perf-grid.js（14798 / 14729）：网格类 80–490 ms，早于占位根节点（233–686 ms）、约等于 FCP。③ **面板打开**：面板浮层本身 10–60 ms 就显示，慢的是里面懒加载 iframe（data-src，show() 时才设 src）：deck/slide/voice2md iframe DCL 50–260 ms，plab（docsify）load 1.1 s、26 个请求（两套思源宋体 woff2、docsify、prism、katex、自定义脚本、_sidebar.md、course_index.json；字体已有 font-display:swap）。`panelRegistry.js` 新增 `PANEL_FRAMES`（5 面板 + prompt→promptOptimizationFrame）、`panelFrameId(name)`、`prefetchPanelFrame(name)`（data-src→src，已设过不动）；`panelLazy.js` 悬停 100 ms 后 `loadPanel(name).then(() => prefetchPanelFrame(name))`（原来只下模块），Prompt 按钮悬停 100 ms 也预取 promptOptimizationFrame；首屏 `load` 后 `requestIdleCallback({timeout:2500})` 空闲预载 **只 plab**（`IDLE_PRELOAD=[「plab」]`，导出 `idlePreload/isIdlePreloaded`，`window.__vcsopNoIdlePreload` 可关）——deck/slide/voice2md 打开时会发配置类 API，刻意不预载（批次 4 B1 原则），留给悬停。实测 tmp/perf-hover.js（悬停 300 ms 后点击）：iframe 均已 srcSet，点击→内容就绪 prompt 3–4、deck 92–106、slide 34–69、voice2md 28–46、plab 36 ms（14798）/610 ms（14729 真实 vault，预载未完成时点击）；plab 点击 1–3 ms（tmp/perf-grid.js plabLoadAt 0.66–1.2 s）。④ 测试：test/boot-firstpaint.test.js 4 项（启动脚本位置在 body 后、globalToast 前；vm 执行启动脚本默认网格 / 关网格 / 浅色 / 字号；键名与 state.js / modals / settings 一致；PANEL_FRAMES 与 index.html iframe 的 id+data-src；prefetchPanelFrame 只设一次 src（假 document）；panelLazy 悬停→预取、Prompt 预取、IDLE_PRELOAD 只 plab、requestIdleCallback timeout、__vcsopNoIdlePreload）；package.json scripts.test 加 boot-firstpaint。经验：量 Chrome 侧性能要单标签 + 顺序点击（5 标签并发点击会把 CPU 争抢当成页面慢）；iframe 内容就绪判断用 `iframe.contentDocument` + getBoundingClientRect（跨文档 getComputedStyle 不可靠）；headless 新 Chrome 的 `/json/new` 必须 PUT（GET 返回 “Using unsafe HTTP verb”）；CDP `/json/close` 响应不是 JSON。工具：tmp/perf-http.js、perf-conc.js、perf-panels.js、perf-grid.js、perf-hover.js、perf-dbg.js。
> **2026-12-27 第 7 批（C-4 C 按字段编辑，用户“开始实施批次 7”；用户决策 C-4 选 C、Q2 A+B+C、保存方式“覆盖 deck + 备份，id 不变”、保留查找替换；全量 348/348（新增 test/slide-fields.test.js 8 项）、frontend-build 单跑 3/3（首次 2 项失败：14729 watch 空重建与测试构建同时写 dist → CHECK 缺文件；重试 1 次即过）、build / build:vscode（VSIX 1.0.33，12954.7 KB）/ build:obsidian / check:package-assets 均 0（build:vscode 先因 dist 竞争连续 18 次失败，用户停止 14729 后 1 次通过；14729 随后未监听）；CDP tmp/b7-cdp.js（14797 --skip-build + tmp/b7-work 伪数据）0 异常 / 0 console 错误；未提交/未发布；14797 收尾已停止）**：① **数据**：`data/slide.json` 保持生成时内容（base 不可变）；用户在抽屉里的修改由 `diffSlide(base, draft)` 得到 field op，与查找替换 ops 共存于 `data/edits.json`（`fieldOps:[…]`，`fieldCount`）；`saveEdits`（预览页 bridge 保存查找替换）改为保留 fieldOps，二者互不覆盖。② **js/slide-fields.js（新，纯函数）**：op 类型 `set / insert / remove`（path 白名单：title/subtitle/keyMessage/section/notes/bullets/points/kpis/timeline/steps/compare.left|right.title|points；拒绝 `__proto__/constructor/prototype`）与 `layout`（mode auto|lock|manual）；`applyFieldOps`（不修改入参、越界/非法路径 400）；`diffSlide`（数组按公共前缀/后缀对齐 → remove 倒序 + insert；compare 分 side；draft.slide.layoutMode 非 auto 时生成 layout op）；`finalize(base, ops)` → 有效 slide：resolveLayouts（**A** auto 按内容 decideLayout 重算，c 中“已指定”且同族的保留；**B** lock 保持 op 给的版式；**C** manual 校验同族，跨族 400“与内容素材不同族（应为：…）”；溢出（CAPACITY：three-column 3、cards 6、two-column 6、bullets 8、kpi-grid 4、timeline 6…）、素材缺失（对比 / 数据 / 时间线 <2 / 大引言）、bullets 锁定且 >1（**部分模板如 PKU 红“要点列表”= section-text 只显示第 1 条**）只警告不阻断）→ diversify（连续同族 >2 换版式；lock/manual 页不换且打断计数）→ stats。③ **slide-store.js**：`fieldState`（manifest/base/effective/layouts/warnings/fieldOps/ops/updatedAt）、`rebuild`（expectUpdatedAt 乐观锁 409；旧 `deck/` + `deck.zip` 整体备份 `backups/slides/<id>.deck.<stamp>/`，edits.json 非空先备份 `.edits.<stamp>.bak.json`；写新 deck 后 `pruneDeck` 删除不再出现的文件；重打包 zip；manifest 更新 updatedAt/fieldEditCount/editCount/layouts/slideJsonSha256，**id 不变**）、`resetFields`（all=false 只清 fieldOps，all=true 连 ops 一起清，均重建一次）；bridge 注入的 edits 仍是查找替换 ops。④ **server.js**：`GET /api/slide/fields?id`、`POST /api/slide/fields`（{id, expectUpdatedAt, slide}）、`POST /api/slide/fields/reset`（{id, all, expectUpdatedAt}）。⑤ **前端**：library.js 卡片新增“字段编辑”（`data-act="fields"`）→ `fields.js openFields`；slide.html 新增 `#slFieldDrawer`（页头：标题/元信息/⚠ 提示/重新读取/清空字段修改/清空全部修改（两次确认）/预览/保存并重建/settings-close-btn）；左 `#slFdPages` 页列表（第 N 页 · 类型 · 版式 · 锁定🔒），右 `#slFdForm`（版式行：自动重算 / 锁定当前 / 手动选择 + 同族下拉 + 当前版式与容量；按类型显示标题、副标题、章节、keyMessage、要点增删、数据行、对比两侧（增删要点、移除对比）、时间线 / 流程、备注、只读 id/视觉意图/来源）；输入即写 draft（“● 未保存修改”判断准确）；有未保存修改时关闭 / Esc 第一次只提示，第二次放弃；Esc 顺序：浏览器弹窗 → 字段抽屉 → 退出浮层；保存 / 重置后 `S.reloadLibrary()` 刷新卡片（meta 显示“查找替换 N 条，字段重建 N 次”）；`slide.css?v=2026122704`，`.sl-fd-overlay{position:fixed}`、`body.sl-fd-open .ds-footer{visibility:hidden}`。⑥ CDP：打开抽屉（12 页，footer 隐藏）→ 第 4 页改标题 + 加要点 + 锁定（下拉禁用、页列表 🔒）→ 手动模式选项只有同族 cards/two-column/three-column/bullets → Esc 有未保存只提示 → 保存（3 条 op：set title / insert bullets / layout lock；服务端 base 未变；卡片“字段重建”）→ deck 中标题已更新 → 有未保存关闭需两次 → 无修改 Esc 直接关抽屉 → 清空字段修改回到生成时内容；tech-sharing（通用渲染器）抽屉截图。截图 tmp/b7-fd-open.png、b7-fd-edited.png、b7-fd-saved.png、b7-fd-tech.png。⑦ 测试：slide-fields 8 项（parsePath 白名单、apply、diff 往返、版式 A/B/C、rebuild 两引擎/备份/edits 保留/乐观锁、reset、静态装配、HTTP GET/POST/409/跨族 400/reset）；package.json scripts.test 加 slide-fields；p13 / slide-groups 的 slide.css ?v= → 2026122704。⑧ **watch 空重建实测（tmp/b7-distwatch.js）**：源码不动时 14729 的 serve:dist:watch 约每 3.9 s 就空重建一次（比第 6 批的约 15 s 更频繁），dist 每周期被 emptyOutDir 清空约 0.5 s；build:vscode 的 vite 构建本身成功，但随后的 checkDist 总是碰到 dist 被清空 / 被写进另一组哈希（historylog/frameworks/deckscript chunk、copy-static 产物 icon-logo 等“缺失”），连续 18 次失败；`npm run build`、build:obsidian 早先通过只是碰巧。经验：14729 开着 watch 时不要以单次结果判断构建好坏；产物检查失败先看是否“Vite 成功但 CHECK 缺文件”。⑨ **watch 空重建 / 构建抢 dist 已修（14:23 用户“开发顺序按照你的建议来”，14729 已停）**：**①** `scripts/serve-dist.js` 新增 `collectEntries(targets)` / `targetsDigest(targets)`（crypto sha1，条目 = 相对路径|大小|Math.round(mtimeMs)，递归，忽略 `.` 开头 / `~` / `.swp` 临时文件；导出供测试），`startWatch()` 在 `run()` 里先取摘要，与 `lastDigest` 相同 → 不构建，打一行“收到文件事件，但源码没有变化…跳过重建（累计跳过 N 次）”（首 1 次和每 20 次打一次）；不同才 `lastDigest = digest` 后 runBuild；真实编辑仍即时重建，编辑器 / 同步工具 / fs.watch 幻影事件不再清空 dist。**②** 新增 `scripts/build-lock.js`：`withBuildLock(fn, {onWait, timeoutMs=180s, staleMs=10min, pollMs=500})`、`acquireLock`、`release(token)`、`isStale`、`isPidAlive`、`LOCK_PATH`（默认 `node_modules/.vite/vcsop-build.lock`，可用 `VCSOP_BUILD_LOCK` 覆盖给测试）；`fs.openSync 的 wx 独占模式` 原子创建，内容 `{pid, host, startedAt, token}`；同主机 pid 已退出（process.kill(pid,0) ESRCH）/ 超过 staleMs → 删掉重试；等待超时抛错；释放只删 token 相同的锁。`build-frontend.js` 的 `build()` 改为 async：`withBuildLock(() => { runVite(); checkLocked(); })`（**产物检查在锁内**，等待时打 `[LOCK] 另一个前端构建正在进行（pid …），等待…`）；导出 `build`。serve-dist / 测试 / build / build:vscode / build:obsidian 都经 build-frontend，自动共用这把锁；dist 临时目录切换（③）未做——真实重建变少，0.5 s 空窗可接受。**验证**：test/build-watch.test.js 4 项（摘要只在 mtime / 新增 / 删除时变、临时文件不影响；startWatch 先比摘要再构建、build-frontend 锁内 vite + 检查；过期锁接管、错误 token 不删锁；子进程持锁时排队、超时抛错、onWait 报 pid）；scripts.test 加 build-watch；全量 **352/352**；build / build:vscode / build:obsidian / check:package-assets 均 0（14729 已停，一次通过）；并发实测 tmp/b7b-lockrun.js 两个 build-frontend 同时启动 → B 等 A（7.0 s vs 3.9 s），两者 CHECK 都通过、无残留锁；watch 实测（tmp/b7b-e2e.ps1）空闲 40 s 0 重建，真实编辑 → 1 次重建 + 还原 → 1 次重建，之后幻影事件“跳过重建 1 次”，modelHint.js 已按字节还原（git 无改动）。经验：14729 开着 watch 时不要以单次构建结果判断好坏；fs.watch 幻影事件可用“事件后摘要比对”解决，不必找事件源。14729 需用户重启（建议 `npm run serve:dist` 或 `serve:dist:watch`，新代码已生效）。经验：`/slides/<id>/<file>` 只映射到 `deck/`，pku-red 正文在 `/slides/<id>/data/slides.json`（CDP 断言不要写 `/deck/...`）；`settings-close-btn` 样式只在特定容器下生效，抽屉里要单独定义；PowerShell 5.1 执行含非 ASCII 的 .ps1 会按 ANSI 读坏（脚本纯 ASCII，中文只放 Node/write 文件）。文档：《VCSOP-三项需求方案（待决策，未实施）.md》9.4 批次 7 标已完成、新增 9.6 实施记录。未提交、未发布。
> **2026-12-27 第 6 批（C-5 B SlideLibrary 分组树 + Q6 生成时预选分组/标签，用户“1、选 A+B+C。2、开始实施批次 6。qflab 删除，14729 已重启”；全量 340/340（新增 test/slide-groups.test.js 6 项）、frontend-build 单跑 3/3、build（index.html 532.79 kB）/ build:vscode（VSIX 1.0.33，12940.1 KB）/ build:obsidian（6 次重试后过）/ check:package-assets 均 0；CDP tmp/b6-cdp.js（14797 --skip-build + tmp/b6-work 伪数据）0 异常；未提交/未发布；14729 用户运行中未动（pid 13892），14797 收尾已停止；D:\github-code\vcsop\qflab 已由用户删除）**：① **数据（只落一处）**：交付物 manifest.json 新增 `group`（单值 ≤40）与 `tags`（≤8 个 × ≤20 字，逗号/，;； 分隔去重）；分组定义 `vcsop/slides/index.json`（`vcsop-slide-index/1`，`groups:[{name,order}]`，保留空分组、重命名顺序）；`list()` 对旧 manifest 输出补 `group:''/tags:[]`（不回写）。② **js/slide-store.js**：`normalizeGroup/normalizeTags/listGroups`（total/ungrouped/groups[{name,count}]，清单里出现但未定义的分组追加在后）、`groupAction`（create/rename/delete；保留名“全部/未分组”；重名 409、不存在 404；rename/delete 逐个改 manifest，改前备份 `backups/slides/<id>.manifest.<stamp>.bak.json`；index.json 覆盖前备份 `backups/slides/index.<stamp>.bak.json`；删除分组不删交付物，组内变未分组）、`setMeta`（单交付物 group/tags，新分组名自动写入 index.json）；compile 入参 `group/tags` 写入 manifest。③ **server.js**：compile 透传；`GET /api/slides` 附 `groups`；`GET/POST /api/slide/groups`；`POST /api/slide/meta`。④ **前端**：slide.html 库页 `.sl-lib-layout`（左 `aside#slGroups`：分组树 `#slGroupTree` + “＋ 新建”`#slGroupNew`，右 `.sl-lib-main`）；配置页演示配置加“分组”`#slGroup`（datalist `#slGroupList`）与“标签”`#slTags`；`slide.css?v=2026122703`。library.js：`S.groupSel`（''/`__none__`/名），树行“全部/未分组/各分组+数量”，悬停显示 ✎ 重命名 / ✕ 删除（两次点击确认），新建/重命名用内联输入框（**不用 prompt()**，iframe 内会被拦），Enter 提交、Esc 取消、focusout 延后提交；分组与搜索、模板 AND；卡片 `.sl-card-group` / `.sl-tag`、“分组/标签”按钮 → 内联表单 `.sl-meta-form`（分组下拉含“＋ 新建分组…”→ `#slMetaGroupNew`；保存走 `/api/slide/meta`；Enter 保存 / Esc 取消；toast 标签去重）。**踩坑**：表单是卡片兄弟节点（不在 `.sl-card` 内），`onCardClick` 需先处理 `.sl-meta-form` 再找 `.sl-card`，否则保存无效（已修 + 测试断言顺序）。CSS：`#slPageLibrary.ds-library-page` 改 flex column + overflow hidden；列表区滚动 + `align-content:start; grid-auto-rows:min-content`（否则卡片被拉伸占满高度）。config.js：`vcsop-slide-config` 增加 `group/tags` 记忆；generate 请求带 `group/tags`；`refreshGroupOptions()` 随清单刷新 datalist。⑤ **Vite 命令锁**：`vite.config.mjs` 增加 `cacheDir: process.env.VCSOP_VITE_CACHE_DIR || undefined`；`scripts/build-frontend.js` 调用 vite build 时传独立 `os.tmpdir()/vcsop-vite-cache-<pid>-<ts>` 并在构建后删除 → 14729 跑 `serve:dist:watch` 时全量测试里的 frontend-build 不再报 “Found another Vite build process”。⑥ CDP：侧栏 全部3/未分组1/汇报1/论文答辩1；选“论文答辩”1/3；新建“课程讲义”0；重命名 汇报→项目汇报（manifest 同步）；删除空分组；卡片新建分组“未测分组”+标签去重（讲座/第3讲）；datalist 刷新；配置页分组/标签刷新后保留；侧栏 180 px / 列表 1392 px。截图 tmp/b6-lib-sidebar.png、b6-lib-group-filter.png、b6-lib-meta-form.png、b6-lib-after-meta.png、b6-config-meta.png；笔记 tmp/b6-notes.md。⑦ 测试：test/slide-groups.test.js 6 项；package.json scripts.test 加 slide-groups；p13 手风琴测试 slide.css ?v= → 2026122703。观察（非本批引入）：14729 的 serve:dist:watch 在源码 3 分钟无变化时仍约每 15 s 重建一次（fs.watch 幻影事件？），与构建并发时 dist 被互相清空导致 CHECK 偶发缺文件 → 建议后续给 watch 加事件哈希比对。文档：《VCSOP-三项需求方案（待决策，未实施）.md》第 9 节（用户 13:22 决策：C-4 选 C、Q2 A+B+C、Q3 推荐、Q4 保留查找替换、C-5 选 B、Q6 一并做、C-5 先 C-4 后）。下一步：批次 7（C-4 C 按字段编辑：服务端重建 + 抽屉 UI + 版式 A 自动重算/B 锁定/C 手动下拉）。
> **2026-12-27 第 5 批（P1 + voice2md V-1/V-2/V-3 + plab L-5 + Q-4；L-3 只核对未删除；用户“第5批的P2 P3已经验证通过，可以继续执行P1 / 实施voice2md的工作 / 实施plab的L-3与L-5 / C-1、C-2、C-3、C-6、C-7 全部取消 / D-3 取消、E-1 取消 / Q-4 可以实施”；全量 334/334、frontend-build 3/3 单跑、build（332 文件 14.18 MB、index.html 532,792 B）/ build:vscode（VSIX 1.0.33）/ build:obsidian / check:package-assets 均 0；CDP tmp/b5-cdp.js（14798 dist + tmp/b5-work）0 异常 / 0 个 4xx；未提交/未发布；14729 用户运行中未动，14798 收尾已停止）**：① **P1 默认树未编辑不算未保存**：state.js 加 `S.bootDefaultTree=false; S.bootDefaultSnapshot=null`；init.js boot() 在 `fullRender()` 后同步记 `JSON.stringify(S.data)`（早于 300 ms 自动暂存）；tree.js `doAutoTempSave()` 顶部快照一致直接 return（不再写 `vcsop.temp.node.Paulo.md.*`）；files.js `hasUnsavedChanges()` 在快照比较后 `bootDefaultTree && 快照非空 && getDataSnapshot()===快照 → false`，`loadTodoFile()` 里 `S.currentFileName=fname` 前一行置 `bootDefaultTree=false`。效果：新数据目录首屏刷新不弹 beforeunload（批次 4 观察的问题），编辑后仍弹；改回原样也算无改动。test/boot-pristine.test.js 5 项（静态 + vm 执行 hasUnsavedChanges）；CDP 合成 beforeunload：pristine prevented=false、编辑 prevented=true、恢复后 false、新标签 false。② **voice2md V-1**：server.js getVoice2md 注入 `getDeckScriptDir: () => deckscriptRoot().root`、`getHistoryDir: () => HISTORY_DIR`；控制器把 getHistoryDir 传给 Scheduler；`/api/voice2md/export` 支持 `{to:'deckscript'}` → `<DeckScript 工作目录>/voice2md-转写稿/<课程>/<文件>`（DECK_EXPORT_SUBDIR，保留课程层级，固定不覆盖，返回 `to/targetDir`）；records.js 预览行“导出…”左侧新增 `#v2mPrevToDeck`“导出到 DeckScript”（右键打开导出弹窗）。③ **V-2**：`_writeReport` 同时写 `<数据目录>/vcsop/historylog/`（Prompt → HistoryLog 可预览 md），文件名 `voice2md-report-<stamp>-<批次id>.md` 防同秒覆盖；批次元数据写 `tasks.json.batches`（最近 50）。④ **V-3**：任务带 `batch`；`_persistBatch/_batchOf/_maybeFinishBatch`（内存 + 落盘统一收尾，reportWritten 防重复；标准版 submitted/polling 视为未结束，闲时版 submitted 为终点；全部缓存命中的批次也写报告），`_settled`/`_queryOnce` 终态/`_fail`/`check`/`cancel`/`_recover` 都触发；轮询超时按 `t.submittedAt` 绝对计算（重启不重新计时）。voice2md.test.js +3（V-1 导出/不覆盖/越界 403/UI；V-2 reports↔historylog 同内容 + batches 落盘；V-3 新实例加载即补写、只写一次）。⑤ **plab L-5**：`resolveVault`/status 加 `defaultDir`；网页设置默认时显示“…；恢复默认写回 …”；Obsidian 卡片“浏览… / 保存 / 恢复默认”；package.json `md2mind.plabVaultDir` 描述（留空不改 plab.json、`~`、`%环境变量%`、相对按数据目录、项目外）；extension.js 侧边栏提示同步；plab.test.js +2。⑥ **L-3 只读核对**：`D:\github-code\qflab`（另 `vcsop\qflab` 不存在）qf-vault 991 文件与现 vault 逐文件 md5 一致（零缺失/零差异），scripts/*.py → hosts/plab/*.js，assets → plab/；**未删除，待用户明确确认**（含旧 .git 约 300 MB、.manus、.analysis-tmp）。⑦ **Q-4**：README 第 7 行改为“当前进度（2026-12-27）1.0.33 / 14729 / 全量测试 / 验收未做”，并标注《VCSOP-当前状态与后续开发路线》过时；该文档顶部加 4 行“已过时（Q-4）”说明（Mac B1 门槛 / B1→D4→D5 不适用，验收归 Q-1）；README 第 69/70 行历史条目加“验收并入 Q-1”。⑧ 取消记录：C-1/C-2/C-3/C-6/C-7、D-3、E-1（写入三项需求方案第 8 节）。经验：controller→Scheduler 注入的 opts 要显式转发（getHistoryDir 最初漏传）；缓存全命中批次 keys 为空，收尾判断不能用 `!keys.length` 提前返回；测试正则不能写 `[^>]*`（title 里含 `<课程>` 的 `>`）。
> **2026-12-27 第 8 轮批次 4（D/④ B 大模块懒加载，用户“可以，开始第四批吧”；B1 + B2 + B3 已实施，B4 评估不做；全量 321 项（不含 frontend-build）319 通过、0 失败（新增 test/panel-lazy.test.js 5 项；p13/deckscript/frameworks-page/slide/optimization-layout 同步静态断言）、frontend-build 3/3 单跑（先删 node_modules/.vite/lock 中 PID 已死的过期锁）、build（332 文件 14.18 MB、index.html 532,792 B）/ build:vscode（VSIX 1.0.33，388 文件 12.63 MB）/ build:obsidian（386 文件）/ check:package-assets 均 0；CDP tmp/b4-cdp.js（14797 --skip-build + tmp/b4-work 伪数据，Chrome 无头）0 异常 / 0 console 错误；未提交/未发布；14729 无监听（用户已停），未 kill/重启；14797 收尾已停止）**：① **B1 设置页内部懒加载**：新增 `src/pages/main/settingsLazy.js`（叶子模块，只动态 import，供 Node 测试直接执行）：`lazyOnce(key, factory)`（缓存 Promise、失败删除可重试）、`isLazyLoaded`、`setSettingsConfigRefresher(fn)`、`settingsConfigModules()/settingsVoice2mdModule()`、`isSettingsConfigLoaded()/isSettingsVoice2mdLoaded()`、`loadSettingsConfig()`（import libraryConfig/frameworkConfig/scenarioConfig → init* → `runConfigRefresher(true)`）、`loadSettingsVoice2md()`、`loadSettingsApi()`、`onSettingsTabShown(page, detail)`（config → 两段加载；api → 加载 apiAccounts 后 dispatch `vcsop-settings-api`，原监听留在模块内）。`settings.js` 删 4 个静态 import，改 import settingsLazy 4 个函数 + `openPanel`；`initSettingsExtra()` 只绑定工作目录/DeckScript 目录/Slide 目录/plab 四个轻量卡按钮（`initSlideDirConfig()` 末尾不再 `loadSlideDirInfo()`）；新增 `currentSettingsPage()`（读 `#settingsTabs .settings-tab.active` 的 data-page）与 `refreshConfigTab(light)`（light 跳过 reload* 与 voice2md reload，总是刷 4 个轻量卡；导出）；`syncSettingsExtraUI()` 只在当前为 config 页签时 `refreshConfigTab()`（全量）；`setSettingsConfigRefresher(refreshConfigTab)`；“打开 plab 页” → `closeSettingsPanel(); openPanel('plab').catch(()=>{})`。`logs.js` `showSettingsTab`：`if (page === 'config' || page === 'api') onSettingsTabShown(page, detail)`。启动不再发 13 个设置类 API（prompt/config、prompt/library、library/sources、frameworks/config、frameworks/meta、deckscript/config、deckscript/scenarios、config/optimization-tree、config/deckscript-dir、config/slide-dir、plab/status、voice2md/status、accounts）。② **B2 浮层面板注册表懒加载**：新增 `panelRegistry.js`（`PANELS` 名字→按钮 id；`registerPanel/getPanel/isPanelRegistered/isPanelLoading/panelNames/panelButtonId/panelNameForTarget`、`closeLazyPanels(except)`（isOpen 抛错也收起）、`loadPanel(name)`（缓存、调 init、失败删缓存）、`openPanel(name)`）+ `panelLazy.js`（index.js 静态 import：捕获阶段 click 委托 5 个工具栏按钮 → openPanel；`#frameworkNewBtn` 首次点击才 `import('./frameworkManager.js')` → `beginFrameworkCreate()`，已加载跳过；B3 `pointerover` 100 ms 预取 loadPanel、`pointerout`/`visibilitychange` 取消）。5 个面板模块（frameworksPanel/deckscriptPanel/slidePanel/plabPanel/voice2mdPanel）顶层监听全部搬进幂等 `init()`（`let inited`）+ `registerPanel('<name>', { show, hide, isOpen })` + 文件末尾 `init();`，删除面板间互相静态 import（`show()` 只 `closeAllPanels()`，互斥由 `modals.js closeAllPanels` 末尾 `closeLazyPanels()` 统一）。`index.js` 删除 frameworkManager、5 面板、apiAccounts 静态 import，加 `import './panelLazy.js';`（modals 前）。`apiAccounts.js openRecordsTab` → `loadPanel('voice2md').then(() => dispatch 'vcsop-voice2md-open-records')`。③ **B4 评估不做**：`todolist.js`（37.5 KB）被 `panel.js` 静态 import（`renderActiveTodolist`），`layout.js`/`panel.js` 每次选择/渲染都 `scheduleTodolistRefresh()`，属首屏右侧面板热路径，懒加载收益有限且易空闪。④ 体积：主 chunk `index-*.js` 417,271 B → **338,083 B（−79,188 B，−19%；gzip 115,778 B（zlib level 9））**；新懒加载 chunk：apiAccounts 19.69、libraryConfig 14.40、frameworkConfig 10.11、scenarioConfig 9.31、voice2mdSettings 3.77、frameworkManager 7.59、frameworksPanel 1.85、deckscriptPanel 1.16、slidePanel 1.17、plabPanel 16.96（含 plabMaintain）、voice2mdPanel 2.04 kB。⑤ CDP：首屏 DCL 865–905 ms / load 883–930 ms，无懒加载 chunk、无设置类 API；悬停 voice2mdBtn 900 ms 内 chunk 已加载且浮层未显示；5 个面板按钮逐个打开 → Esc 关闭 → DeckScript→Slide 互斥 → 点设置时 Slide 收起；设置默认“备份”页签不发配置请求，切“配置”一次加载 13 个请求（无重复），关闭重开（仍在配置）走全量 reload*；切“大模型API”才加载 apiAccounts；“打开 plab 页”关设置开 plab；首次“从框架新建”懒加载 frameworkManager（tmp 数据下启动即判定有临时保存 → 弹 saveConfirmOverlay，属既有逻辑）。截图 tmp/b4-main.png、b4-panel-*.png、b4-settings-config.png、b4-settings-api.png、b4-framework-new.png；笔记 tmp/b4-notes.md。⑥ 测试：新增 test/panel-lazy.test.js 5 项（index.js 无懒加载模块静态 import；panelRegistry 纯函数在 Node 实际执行；5 面板 init 幂等 + registerPanel + 无互 import；panelLazy 委托/悬停/从框架新建；modals closeLazyPanels；settingsLazy lazyOnce 缓存/失败重试/其他页签不加载 + settings.js 无 4 个静态 import、refreshConfigTab(light)、`if (mods && !light)`、logs.js 钩子、apiAccounts loadPanel('voice2md')）；package.json scripts.test 末尾加 panel-lazy；deckscript/frameworks-page/slide 旧断言（index.js 不再 import 面板模块、scenarioConfig / initFrameworkConfig 改查 settingsLazy、hideDeckScriptPage 改 closeAllPanels + registerPanel）。文档：《VCSOP-三项需求方案（待决策，未实施）.md》第 4 节新增 4.4 实施记录（差异、B4 结论、回滚）、第 6 节决策记录、第 7 节批次表 4 标已完成；《VCSOP-页面加载速度排查与优化建议.md》B 行标已实施 + 文末“第 8 轮批次 4”。观察（非本批引入）：新数据目录首屏（启动默认树 Paulo 自动临时保存）时 `hasUnsavedChanges()` 为 true → 刷新弹 beforeunload 确认框（tmp/b4-bu.js 实测），本批未改 state/files/tree/init。经验：Vite 8 命令锁偶发误报 “Found another Vite build process (PID xxxx)”（每次 PID 不同、事后进程不存在，疑为 configLoader 子进程竞态），重跑即过；PowerShell here-string + `Set-Content -Encoding Ascii` 会破坏中文且单引号嵌套出错，UTF-8 脚本/中文正文一律用 write 工具写文件再由 Node 读写。
> **2026-12-27 第 8 轮批次 3（③ M2 输出物生成信息，用户“可以，开始第三批吧”；全量 316/316（deck-framework / deckscript / slide 各 +1）、frontend-build 单跑过、build / build:vscode（VSIX 1.0.33，377 文件 12.62 MB）/ build:obsidian / check:package-assets 均 0；CDP tmp/b3-cdp.js（14797 dist + tmp/b3-work 伪数据）0 页面错误；未提交/未发布；14729 无监听（用户已停止 serve:dist:watch），未 kill/重启，14797 收尾已停止）**：L1（VCSOP 自动写生成信息）+ L2（提示词要求大模型在 a/c 文末追加“附录 D：生成信息”）+“目标模型”下拉。① **共享下拉** `src/core/modelHint.js`：localStorage `vcsop.deck.modelHint`（不写 config.json）、预设 DeepSeek / GPT（OpenAI）/ Claude（Anthropic）/ Gemini（Google）/ Qwen（通义千问）/ Kimi（Moonshot）/ GLM（智谱）/ Doubao（豆包）/ 自定义（手填，≤80 字，CR/LF/TAB 清理）、`bindModelHint(select, input)` change/blur 即存。② **Prompt 页**：`prompt-optimization.html` `#deckOpsBar` 加“目标模型”`#deckModelHint` + `#deckModelHintCustom`（prompt-optimization.css、deck-framework.js 的 ?v= → 2026122703，prompt-library.html 的 deck-framework ?v= 同步）；`api.js` 存 `S.version`；`deckOutput.js` 生成时传 `toolVersion: S.version || ''`、`modelHint: getModelHint()`，预览摘要加“生成信息（追加在 md 末尾）”行。③ **deck-framework.js**：`buildContentFramework` 把 `toolVersion`(≤40) / `modelHint`(≤80) 写进 `json.bundle`（sourceHash 不含；旧归档缺 → 显示“未知/未指定”；交付重渲染一致）；`renderContentFrameworkMd()` 末尾（“## 诊断与待补”之后，**不是**“## 来源”之后——计划稿写的是来源，实施改为 md 最末）加“## 生成信息（VCSOP 自动附加）”（工具/生成时间/指定模型/归档）+“## 输出要求：文末必须追加 附录 D”（代码块草案：指定模型 / 实际模型占位 / 生成日期 / 提示词=<mdFile>，由 VCSOP <tv> 生成于 <asOfText> / 上游：无）；导出 `generationInfoDraft(o)`；交付包 README 不加。④ **DeckScript**：`deckscript.html` 场景下方整行“目标模型”（`#dsModelHint` / `#dsModelHintCustom`，deckscript.css ?v= → 2026122703）；`editor.js` 请求体 `modelHint`；`server.js` `/api/deckscript/generate` 传 `toolVersion: readAppVersion()`、`modelHint` 截 80；`js/deckscript-generate.js` 头部“> 由 VCSOP DeckScript 生成于 …；VCSOP 版本：x；场景：…”；新增“## 8. 文末生成信息（必须附加，不属于正文）”（附录 D 草案；“上游”= a 末尾附录 D 的指定模型/实际模型/生成日期三行，没有写“无”；Q5 A 只在“上游”引用不改写正文）；自检加“文末附录 D 已追加（在 JSON 附录之后），且没有因此删改正文”；合并指令加“文末只保留一份附录 D：合并时列出各片段实际使用的模型”。⑤ **Slide**：`js/slide-c.js` 识别“附录 D：生成信息”→ `doc.infos`（level info，不进 warnings / appendix-section 计数）；`src/pages/slide/config.js renderDiagnostics` 单列“说明（N）”组，`#slStatDiag` 的 h 不计 info。`test/optimization-layout.test.js`、`test/p13.test.js` 的 ?v= 断言同步；未改 server.test（CDP 直接调 dryRun 断言版本）。CDP：DeckScript 自定义 DeepSeek V3.2-Exp → 预览含版本/指定模型/上游/自检，dryRun 原始 md 头部“VCSOP 版本：1.0.33”与“## 8.”；Slide `c-lecture.md` → 页 12、诊断 0/7、无“说明”，换带附录 D 的同文 → “说明（1）· 已读取附录 D：生成信息（VCSOP 追溯信息，不进入页面）”、页 12、0/7 不变；主页面 → Prompt → Deck 子页签：下拉初值跨页“自定义 + DeepSeek V3.2-Exp”，预览“生成信息（追加在 md 末尾）：VCSOP 1.0.33 · 指定模型 DeepSeek V3.2-Exp”，确认成对保存后归档 md 末尾即两节（tmp/b3-work/vcsop/historylog），切 Claude（Anthropic）预设 → 自定义框隐藏、存储更新，独立打开 prompt-optimization.html 为 Claude；截图 tmp/b3-ds-preview.png、tmp/b3-slide-appD.png、tmp/b3-prompt-deck.png。经验：DeckScript 预览把 md 渲染成 HTML（textContent 没有“## ”“> ”前缀），断言用无前缀文本或直接调 dryRun 拿原始 md；CDP eval 字符串里不能放模板字面量的 `\n`（会被展开成真换行 → 正则语法错误），用 `String.fromCharCode(10)`。文档：《VCSOP-三项需求方案（待决策，未实施）.md》第 3 节标已实施并新增 3.8 实施记录、第 6 节决策记录加批次 2/3 完成、第 7 节批次表 3 标已完成。下一步：批次 4（④ B1 大模块懒加载 → B2，B3/B4 评估）待用户确认。
> **2026-12-27 页面加载速度 第 8 轮批次 2（A 根节点首屏直出 + B 小图标内联，用户确认“没问题，按计划做第二批吧”；全量 313/313（去掉 frontend-build）+ frontend-build 3/3 单跑（整批跑时 deck-delivery 曾因 14729 serve:dist:watch 重建与测试 vite build 抢锁 500 一次，单独/复跑均过）、build / build:vscode / build:obsidian / check:package-assets 均 0；dist 320 文件 14.16 MB、index.html 532,962 B；未提交/未发布；14729 未 kill/重启（03:40 检查时 14729 已无监听与 node 进程，用户自行停止；dist 已重建为新版，用户重新 `npm run serve:dist:watch` 即可看到））**：用户反馈无痕浏览器 Shift+Ctrl+R 时画布与根节点“卡一下闪现”（NetWork16：小图标单个 1.2 s）。① **A**：`index.html` 在 `#mindmapCanvas` 下、`#canvasContent` 前放静态占位 `#bootRootNode.mindmap-node.boot-root`（aria-hidden、visibility:hidden、不带 data-id，结构同 createNodeEl 根节点：node-name-area `1. `+#bootRootTitle “Paulo” + node-options-area 4 个下拉触发器 N/R 图标、2️⃣、🟢），紧随内联脚本读 localStorage `vcsop.boot.rootTitle` / `md_default_type`(R/F/P) / `md_default_priority`(1️⃣–5️⃣) / `md_node_width` 后才 visible；**位置用 CSS** `left:0;right:0;top:50%;margin:0 auto;transform:translateY(-50%)`（画布内居中 = initCanvas panX/panY），不能在解析期 JS 读画布宽（右侧面板在 HTML 后面，画布暂时宽约 200px → 占位偏右 ~100px，CDP 实测 811 vs 646）；`layout.js renderNodes()` 首次渲染后 `remove()` 占位；`init.js` beforeunload 写 `vcsop.boot.rootTitle`=S.data.title（仅 localStorage）；`styles/main.css` `.mindmap-node.boot-root{pointer-events:none}`。② **B**：`vite.config.mjs` `build.assetsInlineLimit: 12000` → ≤12 KB 图片内联 data:image（index.html 68 个），>12 KB（icon-logo.png 等）与 favicon 仍为文件（favicon Vite 不内联）；dist/assets 仍保留源图副本（copyStaticDirs）。③ 实测（tmp/p16b-nodeappear.js，新 profile+Disable cache ×5，14797）：FCP 900–1240→584–784 ms；真实节点 1366–1658（中位 1541）→1135–1626（中位 1413），其中 578–750 ms 已显示占位；DCL 1186–1602→1070–1253；首屏请求 46→26–28。tmp/b2-check.js：占位 523–593 ms 出现、真实 906–1058 出现后移除、box 一致（646,428,130×48 vs 646,428,130×49）、0 错误，点击选中/双击弹窗正常；tmp/b2-warm.js 预置标题后新标签页占位显示“记忆中的标题”；tmp/b2-defaults.js F/5️⃣/180px 生效；首帧截图 tmp/b2-firstpaint-600.png。测试 test/serve-dist.test.js 新增 2 项（批次 2 A 静态断言、批次 2 B dist data:image≥30 且引用小图标都已内联，favicon 排除）。文档：《VCSOP-页面加载速度排查与优化建议.md》末尾“第 8 轮批次 2”节（含前后对比与手动验收）；《VCSOP-三项需求方案（待决策，未实施）.md》第 7 节批次表 2 标已完成、A 条目注明位置改为画布居中。经验：CDP `Page.addScriptToEvaluateOnNewDocument` 在首次导航时 origin 为 about:blank，localStorage 会抛 SecurityError；同浏览器 `Page.reload`/二次 `Page.navigate` 后 Runtime.evaluate 易超时 → 预置 localStorage 后开同浏览器新标签页验证。
> **2026-12-27 Slide 页签① 手风琴修复（批次 2 之前，用户：“编辑 JSON 展开后，输入脚本c、演示配置、幻灯片结构的标题栏都看不到了，没法滚动，也无法退出”）；全量 314/314（frontend-build 3 项单独跑——14729 的 serve:dist:watch 重建与测试里的 vite build 抢同一把 Vite 项目锁 “Found another Vite build process”，单跑全过）、build / build:vscode（VSIX 1.0.33）/ build:obsidian / check:package-assets 均 0；CDP tmp/slide-cdp.js（14793 dist + tmp/s1-work，slideScriptDir=tmp/s1-src/c-lecture.md）0 页面错误；未提交/未发布；14729 未动，14793 验收后已停止**：根因 `.ds-page{overflow:hidden}` + `.ds-section{flex:0 0 auto}`，JSON 编辑器 textarea 最小高 240–560px 展开后三模块总高超出页面被裁掉、无滚动。改法与 Prompt → Optimization 一致：新增 `src/pages/slide/folds.js`（DEFS 三模块 + createFold，onChange 里 `collapseOthers`；首次只展开“输入脚本（c）”；导出 `expandSection(key)`、`sectionFolds()`），`index.js` 改用 initFolds；`config.js toggleJsonEdit` 展开时 `expandSection('structure')` + `fillJson` + `focus({preventScroll:true})`，去掉 scrollIntoView（收起时也不滚）。`styles/slide.css` 末尾：`.sl-config-page > .ds-section` flex:0 0 auto；`.is-expanded` flex:1 1 0、flex column，header flex:0 0 auto，`#slWorkdirBody/.ds-config-body/.sl-structure-body` flex:1 1 0 + overflow-y:auto；`#slStructureSection.is-expanded > .sl-structure-body{overflow:hidden}`，诊断 flex 0 0 auto、摘要 flex 0 1 auto + 框内滚动，JSON 编辑器 flex 1 1 0、textarea flex 1 1 0 min-height:100px resize:none；JSON 展开时 `:has(.sl-json-edit:not([hidden]))` 诊断 `max-height:min(200px,22vh)`、摘要 `max-height:24%`。`slide.html` `styles/slide.css?v=2026122702`（deckscript.css 已由批次 1 改为 2026122702，未再动）。测试 p13：Bug 2/3 断言改查 folds.js、Bug 4 改为 expandSection + 无 `.scrollIntoView(` 调用，新增 1 项手风琴静态断言。CDP（vh 909）：初始仅输入脚本展开；点“编辑 JSON”→ 结构展开、其他折叠，三标题栏 + 折叠按钮 + “编辑 JSON/收起 JSON”均可见且命中测试通过，textarea 521–833（底栏 873）可滚（scroll 4058）并聚焦；点“演示配置”标题栏 → 手风琴切换、JSON 内容保留（再次展开结构 len 5058）；收起 JSON、全部折叠、再展开输入脚本均正常；600px 矮窗口 textarea 379–524、底栏 564，标题栏仍全可见；主页面 iframe（14793 的 index.html → slideBtn → slide.html）三标题栏 33/70/105–136 全可见、textarea 521–833。截图 tmp/s1-json-open.png、tmp/s1-json-closed.png、tmp/s1-deck-open.png、tmp/s1-json-short.png、tmp/s1-iframe-json-open.png。
> **2026-12-27 第 8 轮批次 1（②+①+C，用户“确认，开始做第 1 批”；全量 313/313（p13 +4、server.test +1）、build / build:vscode（VSIX 405 条目 12.52 MB）/ build:obsidian / check:package-assets 均 0；CDP tmp/b1-cdp.js（14793 dist + tmp/b1-ds-work 数据 + tmp/b1-ds-src 工作目录）0 页面错误；未提交/未发布；14729 未动，14793 收尾已停止）**：① **② DeckScript 预览改为 Prompt/Optimization“生成 Deck”同款布局**（方案文档 1.3 P4）：`deckscript.html` 页签① 工作目录 + 配置包进 `#dsTop`（框内滚动，标题行吸顶），预览 `#dsPreview` 在其下方；`#dsFooter` 改 `position:fixed; bottom:0`（容器 padding-bottom:38px，实测 footer 高 36）；`.ds-preview.is-expanded{flex:1 1 0}`、`#dsPageEditor:has(> .ds-preview.is-expanded:not([hidden])) > #dsTop{flex:2 1 0}`、折叠只留标题行；预览头关闭按钮改 `settings-close-btn`（18×18 / #3a3a3a / #4a4a4a，与设置页一致），标题行空白处可点折叠。`editor.js` 新增 `setPreviewExpanded/isPreviewOpen`，`renderPreview` 去掉 `scrollIntoView`、默认展开，`closePreview` 隐藏 + 清空（诊断/文件页签/正文/目录/文件数/消息 + 禁用复制/保存）；`index.js` Esc 预览打开（含折叠）只关预览不退出浮层。`styles/deckscript.css` `?v=2026122702`。CDP：初始 footer 固定贴底（909/909）；生成后 top 553 / 预览 279（589–868，在 top 下方、footer 上方）/ footer 873–909 / 生成按钮 878–905 可见；折叠预览 33px 只留标题、上半区 799；标题行点击展开；关闭后 hidden + 内容清空；iframe 内 Esc 后浮层仍 flex、预览关闭；截图 tmp/b1-ds-preview-{expanded,collapsed}.png、tmp/b1-ds-iframe-after-esc.png。小现象：dist 中 expand 图标（<4 KB）被 Vite 内联为 data URI，`setToggleIcon` 运行时改用 `./assets/icon-template-expand-*.png` 原文件（200，正常），CDP 断言不能按 src 含 expand-up 判断。② **① README `?v=` 规则（R1）**：新增「经典脚本 `?v=` 版本号维护（2026-12-27 起）」（规则、YYYYMMDD+两位序号、文件→页面对照表、新增时怎么做、症状、自检局限“发现不了文件改了 v 没变”），「版本号管理」加提示行，顶部加维护记录；对照表核对：slide.html 不引用 marked。③ **C 请求日志异步化**：`hosts/server.js` `writeLogLine` 只格式化并入内存队列（时间戳取调用时刻）+ `setImmediate` → `flushLogQueue` 用 `fs.promises` 批量 open/stat/write/close（每批一次；轮转 `rotateLogIfNeededAsync`）；`readLogTail` 前 `flushLogsSync(stream)`、`/api/log` 响应前 flush client、`process.on('exit')` flush 两者；`_internal` 导出 `flushLogsSync/flushLogQueue/logQueues/writeLogLine`。README 日志节加说明（强杀最多丢最后几毫秒）。下一步：批次 2（A 根节点首屏直出 + B 小图标内联，`assetsInlineLimit=12000`——注意 dist 已有 <4 KB 图标被内联的先例）。
> **2026-12-27 加载“图标要 1.2 秒”只读排查（第 8 轮追加 2，用户“核心问题是不是在这里？有没有解决方案呢？”；**只诊断未改产品代码**；未提交/未发布；14729 用户自己 `npm run serve:dist:watch` 运行中只读 GET 未动；自起 14797（serve-dist --watch --skip-build，pid 6040）收尾已停止）**：用户截图 `chrome_console_NetWork16.jpg`（本机无痕 Chrome、Disable cache、Shift+Ctrl+R；71 请求 / 535 KB / Finish 1.99 s / DCL 1.48 s / Load 1.55 s；每个 JS/CSS Time 671–790 ms、图标 213–340 ms、/api/config 与 /api/accounts 219–231 ms），反馈画布和根节点有延迟、“卡一下闪现”。**结论：不是某个图标慢，是所有请求在 Chrome 侧都慢**。服务端实测（curl.exe / .NET TcpClient / Node）：14797 与 14729 静态 5–15 ms/请求（index.html 265 KB 10 ms、index.js 317 KB 8.8 ms）、API 2–75 ms（/api/files/tree 206 KB 74 ms），Node 直连首次 2.3 s 是客户端进程冷启动，空闲后首个 curl 0.8–1.6 s 是 curl.exe 冷启动，均与服务端无关。本机 4 逻辑核、CPU ~50%（VS Code + Manus 占满多核）。Chrome 无头 CDP（tmp/p16-nodeappear.js）节点 `.mindmap-node` 出现 1.3–1.4 s（FCP 1.2 s / DCL 1.3–1.4 s），同浏览器连续新开页首页响应 0.8 → 3.4 → 6.4 s 递增，个别连接 connect 3.1 s（SYN 重传特征）；有界面 8.7 s、有界面+DevTools 10.4 s（tmp/p16-timing2.js，QUIET/HEADED/DEVTOOLS 环境变量）→ DevTools 打开 + Disable cache 会把 FCP/DCL 放大 2–3 倍，截图数字偏悲观。静态证据：dist 首屏 24 个 JS chunk（689 KB）、9 个 CSS、index.html 66 个 img 中 43 个非 lazy（合计仅 106 KB、最大 9.8 KB）；109 个 dist 图片全部 ≤12 KB（96 个 ≤8 KB）。系统代理 127.0.0.1:7890（Clash 类，bypass 含 localhost/127.*/192.168.*），无证据是主因；服务端 listen 仅 IPv4，`localhost` 会先试 ::1 再回落。待用户决策的方案：① 根节点首屏直出（index.html 静态占位 .mindmap-node，JS 启动后替换；消除“工具栏先出现、节点后闪现”）；② 小图标内联（vite assetsInlineLimit ≈ 12 KB，首屏少 43 个请求，HTML +约 140 KB；lazy 图标变内联后不再发请求；需检查 check-package-assets / 测试对 dist 路径依赖）；③ 请求日志 debug 级异步化（server.js logDebug → writeLogLine 每请求 4 次同步 fs 调用）；④ 大模块懒加载（文档 B 方案，1–2 天）。tmp 工具：p16-tcp.js（TCP 连接时间）、p16-nodeappear.js（节点出现时间，EXTRA_ARGS/BASE 环境变量）、p16-timing2.js（逐请求 TTFB/conn，HEADED/DEVTOOLS）。经验：PowerShell Get-Content -Raw + WriteAllText 会按 ANSI 读坏 UTF-8 中文（cdp.js 被破坏后已用英文/中文重写修复），改 UTF-8 源文件一律用 Node 或 read/write 工具。
> **2026-12-27 首屏“特别卡”排查与修复（第 8 轮追加，用户“要把这个问题排查并定位出来，高优先级解决”；全量 308/308（p13 +3 项：defer 规则、keep-alive、format.js 惰性）、build（无 native 警告）/ build:vscode（VSIX 404 条目 12.51 MB）/ build:obsidian / check:package-assets 均 0；CDP tmp/p15-cdp-verify.js Chrome 无头 dist + 源码两模式 3 页 0 异常 / 0 个 4xx；tmp/p15-open.js 打开文件流程正常；未提交/未发布；14729 无监听未动，自起的 14793（3328）/14794（4084）收尾时已停止）**：用户截图 `chrome_console_NetWork15.jpg`（Keep log + Disable cache，187 请求 / 1.5 MB / DCL 30.29 s / Load 32.11 s；Time 11.57 s 一批、parser.js 11.43 s；parser.js / icon-todo-* 各两次 ≈ 两次加载，每次约 90 请求）+ PowerShell 的 Vite `configLoader: native` 警告（scripts/vite-plugin-asset-refs.js ESM-in-CJS）。**定位**：不是服务端（Node 直连静态 6–15 ms，API ≤ 105 ms，真实数据同样快；本机 127.0.0.1 与 192.168.0.37 冷加载 DCL 1.1–1.9 s，无 long task）；是“浏览器侧每个请求等待时间 × 请求数”，截图一批 6 个连接要 1.5–5 s 才完成一批 → 每请求约 1.5–4 s（建连/防火墙/代理等环境因素）；CDP emulateNetworkConditions 模拟 +300 ms → DCL 2.6 s、+800 ms → DCL 6.1 s（≈ 43 请求 ÷ 6 × 延迟）。放大因素：源码模式 105 请求（dist ≈ 40）；Node 默认 keepAliveTimeout 5 s（响应头 Keep-Alive: timeout=5）空闲即断、反复建连；parser.js / framework-instantiate.js 无 defer 排在 60 多个图片之后，下载完之前 DCL 不触发。**修复**：① `hosts/server.js` createServer 后 `keepAliveTimeout=30000`、`headersTimeout=35000`、`server.on(connection, socket.setKeepAlive(true, 10000))`；② 全部经典脚本加 defer（index：parser、framework-instantiate；prompt-optimization：parser、deck-framework、marked；prompt-library：deck-framework；frameworks / deckscript / voice2md：marked；prompt-historylog 原已 defer）；`src/core/format.js` 改 Proxy（get 绑 this、set/has/deleteProperty/ownKeys/getOwnPropertyDescriptor、apply/construct；dist 中 `createNode(Paulo)` 顶层调 `t.normalizeNodeV2`，旧写法在 parser 未到时是 TypeError），首次访问才读 globalThis.VCSOPParser；`src/pages/main/init.js` 第 30 行起的 `S.data=createNode(Paulo)` 等初始化移入 `boot()`：有 VCSOPParser 立即执行（源码模式），否则 DOMContentLoaded（dist 模块在 head 先于 defer 脚本；DOMContentLoaded 监听留在 boot 外，否则 initSettingsExtra 不执行）；③ index.html 再给 Markdown 预览面板 2 个、打开文件弹窗 2 个图标加 loading=lazy（共 23 个）；④ `scripts/vite-plugin-asset-refs.js` → `.mjs`（vite.config.mjs、test/p13.test.js、state.js/todolist.js 注释、加载速度文档同步）；⑤ 静态 gzip 已存在（server.js GZIP_TYPES 第 112 行、第 3400–3414 行，>1 KB、按 mtime+size 缓存），本轮未改。测试 test/p13.test.js：原“js/ 不得 defer”改为“所有页面经典脚本必须 defer 且写在模块入口前、module 不得手写 defer”，新增 keep-alive（30000/35000）、format.js Proxy（未加载抛“js/parser.js 未加载”、设置后 get 属性/方法绑定 this/解构调用/in）；serve-dist.test.js lazyIds 增加 4 个。文档：加载速度文档新增“第 8 轮”节（根因、修复表、验收、用户自查 5 步：单张小图 Time/Timing、localhost vs 192.168.0.37、chrome://settings/system 代理、无痕/杀毒 HTTPS 扫描、清空 Keep log 只截一次加载），① 节改写为“第 8 轮起同时 defer + 模块顶层禁止读全局对象”；README 前端模块化约定同步。排查经验：PowerShell Out-File/Add-Content 写 config 带 BOM → 服务端 JSON.parse 失败返回 500（夹具问题，非产品）；full test 与手工 npm run build 并发时 frontend-build 报 Found another Vite build process（重跑即过）；full test 前清掉会话里的 MD2MIND_WORK_DIR 等临时环境变量（否则 data-dir 测试失败）；AGENTS.md 首行 LF、后文 CRLF 混用，插入用 Node 按首个换行处理。待办：用户在真实 Chrome 按自查 5 步反馈；tmp/p15-*.js/.log、p15-src-data 保留。Q1–Q8（三项需求方案）仍待用户决策。
> **2026-12-27 两项加载小优化 + 5 个 Bug 修复（第 7 轮，用户“把那两个小点也优化了吧”+ Bug 1–5；全量 306/306（新增 test/p13.test.js 9 项）、build / build:vscode（VSIX 404 条目 12.51 MB）/ build:obsidian / check:package-assets 均 0；CDP tmp/p13-verify.js（14793 dist + tmp/p13-data 伪数据，Edge 无头）27/27、0 页面错误；未提交/未发布；14729 01:12 探测时已无监听（用户已自行停止源码模式服务），本轮未 kill/重启 14729；14793 测试服务已停止）**：① **小优化①：经典脚本 `?v=` 长缓存**。`hosts/server.js` 静态处理新增 `staticVersioned`（URL 带 `v=` 参数且扩展名 js/mjs/css/png/jpg/gif/svg/webp/woff2/ttf）→ `staticImmutable = isHashedAssetPath(...) || staticVersioned`；7 个页面（index、prompt-library、prompt-optimization、prompt-historylog、frameworks、deckscript、voice2md）的 marked.min.js / js/parser.js / js/framework-instantiate.js / js/deck-framework.js 全部加 `?v=2026122701`。**没有用 defer**：dist 中 module 入口在 `<head>`、parser.js 在 body 末尾，`src/core/format.js` 第 3 行在模块求值时捕获 `globalThis.VCSOPParser`、`deckOutput.js` 捕获 `globalThis.VCSOPDeck`，defer 会让它们晚于模块执行 → 值变成 undefined。**维护规则：改这些 js 文件（或任何带 `?v=` 的资源）必须同步改页面里的 `?v=`。** ② **小优化②：JS 字符串图标走 hash**。新增 `scripts/vite-plugin-asset-refs.js`（`vcsopAssetRefs(root)`，apply build / enforce pre；REF_RE 捕获组 (q, dot, name, close)，结束引号可带 `\`）；`scanContexts` 词法区分代码/单引号/双引号/模板文本/注释（字符串内转义字符按字符串上下文计），代码字符串→变量、模板内→`${变量}`、普通字符串内 HTML→`'…"' + 变量 + '"…'`（转义引号写法 `\"` 前半段 `""`、后半段 `"\"`）、注释与不存在的文件不改、`?url/?raw` 跳过；`vite.config.mjs` `plugins: [vcsopAssetRefs(process.cwd()), copyStaticDirs()]`。同时 `state.js` STATUS_MAP/TYPE_MAP、`todolist.js` 图标映射改完整路径 `'assets/icon-*-mini.jpg'`（layout.js / todolist.js 去掉 `'/assets/' +` 拼接），`index.html` 8 个 `/assets/icon-*-mini.jpg` 改相对路径交 Vite 改名；源码模式行为不变。CDP：新开同 profile 页面（≈F5）marked.min.js / js/parser.js / icon-deck `transferSize=0`，主页面 16 个图片请求全部带 hash。③ **Bug 1 Slide 默认目录**：`server.js` `slideScriptRoot()/slideScriptInfo()`（config.json `slideScriptDir`，留空 = 跟随 `deckScriptDir`/`vcsop/deckscript/`；返回 configured/root/defaultRoot/exists/isDefault/followsDeckScript）、`GET/POST /api/config/slide-dir`（空 = 恢复默认；目录不存在 400 TREE_DIR_NOT_FOUND）、`/api/files/tree?root=slide`；`_internal` 导出。index.html 设置 → 配置：DeckScript 卡片加“选择目录… #settingsDeckScriptDirBrowseBtn”，其后新增“Slide 输入脚本目录 #settingsSlideDir”卡（#settingsSlideDirInput/BrowseBtn/SaveBtn/ResetBtn/Resolved/Note）；settings.js `browseInto/renderSlideDirInfo/loadSlideDirInfo/saveSlideDirPath/initSlideDirConfig`。slide.html 工作目录标题加“设为默认 #slSetDefault”；slide/tree.js 改读 `/api/config/slide-dir` + `root=slide`，`setAsDefault()` 写回并 postMessage `SLIDE_DIR_UPDATED`，slidePanel.js 转发 `RELOAD_SLIDE_DIR`。④ **Bug 2/3 折叠**：deckscript.html `#dsWorkdirHeader/#dsWorkdirToggle/#dsWorkdirBody`、`#dsConfigHeader/#dsConfigToggle/#dsConfigBody`；slide.html 三个模块 `#slWorkdir*`、`#slDeck*`、`#slStructure*`（header/toggle/body）；index.js（两页）`initFolds()` 用 `createFold`（core/ui/fold.js），`window.__vcsopSlide.folds()/__vcsopDeckScript.folds()`；deckscript.css 加 `[hidden]{display:none!important}`。⑤ **Bug 4 编辑 JSON“点击无效”根因：功能正常，但生成后页面按设计切到 ② SlideLibrary，回到配置页签时编辑器在结构摘要下方、超出视口**（CDP 实测 hidden→false、文本“收起 JSON”、len=883、top=956 > vh 909）。config.js `toggleJsonEdit` 展开后 `fillJson` + `scrollIntoView({block:'start',behavior:'smooth'})` + textarea `focus({preventScroll:true})`、收起滚回 `#slStructureHeader`、加 `aria-expanded`；无脚本时提示“可以先在上方选择脚本 c，或直接粘贴 vcsop-slide-json/1 后点‘校验 JSON’”；slide.css `.sl-json-edit{scroll-margin-top:44px}`。⑥ **Bug 5 题目/标题**：slide.html 演示配置新增 `#slTitle`（留空 = 用 c 中 # 后的题目），config.js restorePrefs/savePrefs（localStorage `vcsop-slide-config`）/demoOptions 带 title；`js/slide-store.js` manifest.title 改为 `options.title || slide.title`（与 slide-deck.js 渲染一致，SlideLibrary 列表也显示自定义题目）。⑦ 测试 test/p13.test.js 9 项（?v= 头与 304、全部页面经典脚本带 v、插件四种上下文并实际执行改写结果、slide-dir 默认/单独/恢复/400、设置卡与“设为默认”静态断言、折叠、编辑 JSON、题目偏好与 manifest），optimization-layout 第 447 行适配 `marked.min.js?v=`；package.json scripts.test 加入 p13。文档《VCSOP-页面加载速度排查与优化建议.md》新增“两项小优化（第 7 轮已实施）”与维护规则。经验：CDP eval 带 userGesture 时 reload 会弹 beforeunload（需 Page.handleJavaScriptDialog）；诊断脚本 tmp/p13-diag*.js 偶发写入未落盘，可改用 PowerShell 写文件。
> **2026-12-27 00:55 A1/A2/C 用户手动验收（无痕 Chrome，192.168.0.37，截图 D:\github-code\vcsop\chrome_console_NetWork6–14）**：PowerShell 缓存头 index.html=no-cache / /assets/index-Bw7yIIZd.js=public, max-age=31536000, immutable / marked.min.js=no-cache ✓；冷加载 3 次 DCL 640/792/720 ms、load 1339/1366/1428 ms、Network 79 请求 547 KB（修改前源码 118 请求 DCL 3.16 s / load 3.24 s）；F5 79 请求、传输 55.2 KB、带 hash 资源全部 (disk cache)，parser.js/marked.min.js/framework-instantiate.js 与 JS 字符串引用的图标仍 304；打开挂载编辑/TodoList/节点全文/plab 后 img 30→52、resource 56→101（按需加载）✓。意外图标解释：icon-preview-node-info 与 Markdown 面板可见“预览”页签同一文件（一次请求）；icon-todo-mainlinetask/todolist-delay/search 为 TodoList 收起态仍在视口内的可见按钮（lazy 无害）；icon-todolist-ongoing/list-add 等 <4 KB 图标被 Vite 内联为 data:image（dist/index.html 共 41 处，0 ms）；icon-temporary-save 在未打开的 #nodeModal；icon-contentsindex-unfold 为 display:none 隐藏图标。之前 47 s 冷加载为普通窗口扩展（frames_handler.js/onload_start.js 等）+ Keep log 累计所致；服务端 Node 37 资源 6 并发 0.31 s、100 并发 0.32 s（tmp/p12-conc.js）。后续待决定（已写入诊断文档“后续可做的小优化”）：① marked.min.js/parser.js/framework-instantiate.js 加 defer 或 ?v= 长缓存；② JS 字符串里的 assets 图标改 new URL(..., import.meta.url) 走哈希。仍**未提交/未发布**，14729 由用户以 serve:dist 运行（本轮只读访问）。
> **2026-12-27 第 5 批（P1 + voice2md V-1/V-2/V-3 + plab L-5 + Q-4；L-3 只核对未删除；用户“第5批的P2 P3已经验证通过，可以继续执行P1 / 实施voice2md的工作 / 实施plab的L-3与L-5 / C-1、C-2、C-3、C-6、C-7 全部取消 / D-3 取消、E-1 取消 / Q-4 可以实施”；全量 334/334、frontend-build 3/3 单跑、build（332 文件 14.18 MB、index.html 532,792 B）/ build:vscode（VSIX 1.0.33）/ build:obsidian / check:package-assets 均 0；CDP tmp/b5-cdp.js（14798 dist + tmp/b5-work）0 异常 / 0 个 4xx；未提交/未发布；14729 用户运行中未动，14798 收尾已停止）**：① **P1 默认树未编辑不算未保存**：state.js 加 `S.bootDefaultTree=false; S.bootDefaultSnapshot=null`；init.js boot() 在 `fullRender()` 后同步记 `JSON.stringify(S.data)`（早于 300 ms 自动暂存）；tree.js `doAutoTempSave()` 顶部快照一致直接 return（不再写 `vcsop.temp.node.Paulo.md.*`）；files.js `hasUnsavedChanges()` 在快照比较后 `bootDefaultTree && 快照非空 && getDataSnapshot()===快照 → false`，`loadTodoFile()` 里 `S.currentFileName=fname` 前一行置 `bootDefaultTree=false`。效果：新数据目录首屏刷新不弹 beforeunload（批次 4 观察的问题），编辑后仍弹；改回原样也算无改动。test/boot-pristine.test.js 5 项（静态 + vm 执行 hasUnsavedChanges）；CDP 合成 beforeunload：pristine prevented=false、编辑 prevented=true、恢复后 false、新标签 false。② **voice2md V-1**：server.js getVoice2md 注入 `getDeckScriptDir: () => deckscriptRoot().root`、`getHistoryDir: () => HISTORY_DIR`；控制器把 getHistoryDir 传给 Scheduler；`/api/voice2md/export` 支持 `{to:'deckscript'}` → `<DeckScript 工作目录>/voice2md-转写稿/<课程>/<文件>`（DECK_EXPORT_SUBDIR，保留课程层级，固定不覆盖，返回 `to/targetDir`）；records.js 预览行“导出…”左侧新增 `#v2mPrevToDeck`“导出到 DeckScript”（右键打开导出弹窗）。③ **V-2**：`_writeReport` 同时写 `<数据目录>/vcsop/historylog/`（Prompt → HistoryLog 可预览 md），文件名 `voice2md-report-<stamp>-<批次id>.md` 防同秒覆盖；批次元数据写 `tasks.json.batches`（最近 50）。④ **V-3**：任务带 `batch`；`_persistBatch/_batchOf/_maybeFinishBatch`（内存 + 落盘统一收尾，reportWritten 防重复；标准版 submitted/polling 视为未结束，闲时版 submitted 为终点；全部缓存命中的批次也写报告），`_settled`/`_queryOnce` 终态/`_fail`/`check`/`cancel`/`_recover` 都触发；轮询超时按 `t.submittedAt` 绝对计算（重启不重新计时）。voice2md.test.js +3（V-1 导出/不覆盖/越界 403/UI；V-2 reports↔historylog 同内容 + batches 落盘；V-3 新实例加载即补写、只写一次）。⑤ **plab L-5**：`resolveVault`/status 加 `defaultDir`；网页设置默认时显示“…；恢复默认写回 …”；Obsidian 卡片“浏览… / 保存 / 恢复默认”；package.json `md2mind.plabVaultDir` 描述（留空不改 plab.json、`~`、`%环境变量%`、相对按数据目录、项目外）；extension.js 侧边栏提示同步；plab.test.js +2。⑥ **L-3 只读核对**：`D:\github-code\qflab`（另 `vcsop\qflab` 不存在）qf-vault 991 文件与现 vault 逐文件 md5 一致（零缺失/零差异），scripts/*.py → hosts/plab/*.js，assets → plab/；**未删除，待用户明确确认**（含旧 .git 约 300 MB、.manus、.analysis-tmp）。⑦ **Q-4**：README 第 7 行改为“当前进度（2026-12-27）1.0.33 / 14729 / 全量测试 / 验收未做”，并标注《VCSOP-当前状态与后续开发路线》过时；该文档顶部加 4 行“已过时（Q-4）”说明（Mac B1 门槛 / B1→D4→D5 不适用，验收归 Q-1）；README 第 69/70 行历史条目加“验收并入 Q-1”。⑧ 取消记录：C-1/C-2/C-3/C-6/C-7、D-3、E-1（写入三项需求方案第 8 节）。经验：controller→Scheduler 注入的 opts 要显式转发（getHistoryDir 最初漏传）；缓存全命中批次 keys 为空，收尾判断不能用 `!keys.length` 提前返回；测试正则不能写 `[^>]*`（title 里含 `<课程>` 的 `>`）。
> **2026-12-26 页面加载速度 A1/A2/C（第 6 轮，用户确认“方案A1和A2，还有C，现在做吧”；全量 297/297（新增 test/serve-dist.test.js 5 项）、build:vscode / build:obsidian 均 0、VSIX 395 条目 12.42 MB 含新 server.js 与 19 个 lazy；A2 已用真实 dist 在 14793 实测（index.html no-cache、/assets/index-Bw7yIIZd.js 与带 hash 图标 `public, max-age=31536000, immutable`、marked.min.js/icon-plab.png no-cache、If-None-Match 304 仍带 immutable）；浏览器端 A1/C 自动验收脚本 tmp/p11-cdp-verify.js 卡在 Edge CDP（send 无单步超时）已终止，改为用户 Chrome 手动验收；**未提交/未发布**；14729 当时已无监听（用户自行停止源码模式服务），本轮只临时起过 14793 并已停止，未 kill/重启 14729）**：用户截图时的页面是 dist 构建产物（/assets/init-HASH.js 等小 chunk，initiator 为 index.js 第 18–27 行 27 个静态 import）。① **A1 开发用构建产物**：新增 `scripts/serve-dist.js`（`npm run serve:dist`；`npm run serve:dist:watch` 监听 src/styles/assets/js/*.html，500ms 防抖后重建，忽略 .swp/~ 临时文件）；流程＝先跑 `scripts/build-frontend.js`（含产物自检）→ 设 `VCSOP_STATIC_DIR=dist`、未设置时 `MD2MIND_CONFIG_FILE=<项目根>/config.json`（与源码模式共用 debugLog/dataDir/home，数据目录仍 `<项目根>/vcsop`，不出现两份数据）→ `startServer(port)`；参数 `[端口]`（默认 DEPLOY_RUN_PORT 或 14729，端口占用时提示“先停止源码模式服务或改用 14793”）、`--watch`、`--skip-build`、`--no-watch`、`-h`；导出 `parseArgs/watchTargets/ROOT/DIST`。② **A2 构建产物长缓存**：`hosts/server.js` 新增 `isHashedAssetPath(relUrl)`（`_internal` 导出）：只认 `assets/` 目录下文件名以 `-<8 位 [A-Za-z0-9_-]>.<ext>` 结尾且 hash 含大写字母（Vite base64url hash）的文件 → `Cache-Control: public, max-age=31536000, immutable`；其余（源码 assets/icon-plab.png、marked.min.js、index.html、vendor、plab 模板等）仍 `no-cache` + ETag/304。纯小写/纯数字后缀（如 icon-copy-metadata.png、data-12345678.js）按人工命名处理保持 no-cache，漏判只是回到 no-cache。测试覆盖：真实 dist/index.html 引用的全部 hash 资源命中、项目根 assets/ 全部不命中、304 保留 immutable。③ **C 隐藏面板图标懒加载**：`index.html` 19 个 `<img>` 加 `loading="lazy"`：挂载编辑 #attachOverlay（5）、节点全文/正文弹窗 #nodeModal/#bodyModal（5）、plab 浮层页头（3）、TodoList 收起态按钮（4，width:0 时 IntersectionObserver 不相交）、Markdown 目录隐藏图标（1）；可见工具栏 13 个图标、Markdown 面板、画布缩放、节点信息栏不加；`<template id="v2mApiCardTpl">` 内 img 本就不加载，不加。测试 test/serve-dist.test.js 5 项（纯函数、HTTP 头与 304、真实 dist 交叉检查、serve-dist 参数、index.html lazy 断言）。文档：`VCSOP-页面加载速度排查与优化建议.md` 第“优化方案”节标记 A1/A2/C 已实施，附手动验收步骤。已知限制：watch 重建期间 Vite 先清空 dist，约 5–10 秒内刷新可能缺文件（再刷新一次即可）；serve:dist 不用于 VS Code/Obsidian 插件（插件包内已平铺 dist，走同一 A2 规则）。诊断脚本 tmp/p11-cdp-verify.js 待加单步超时后再用。
> **2026-12-26 识别选项可配置 + 页面加载速度排查（第 5 轮；全量 292/292（voice2md 26 项）、build / build:vscode / build:obsidian 均 0；CDP tmp/v2m-cdp5.js（14791 + tmp/v2m-cdp5-data）0 页面错误；性能只诊断未改代码；未提交/未发布；14729 由用户自行重启（本轮只读访问，未 kill/重启））**：① 用户确认“识别选项可以做成可配置”。`voice2md/store.js` 新增 `ASR_DEFAULTS {itn,punc,ddc,ssd:'300'}`、`normalizeAsrOptions / isDefaultAsrOptions / asrKey / asrLabel`，`DEFAULTS.asrOptions`，`config.json` 持久化；**缓存键默认参数与旧版逐字一致**（非默认追加 `|o:nodd+ssd200` 等），已有结果继续命中，改选项后与默认结果分开缓存、重新识别（照常计费）。`providers/volcengine.js` `buildPayload(url,fmt,hotwords,summary,asr)` / `submitTask(...,asr)` 读取 ddc / ssd（m4a 兜底重试用同一组参数）；`tasks.js` scan（`o.asrOptions`，缺省 config）按识别选项算缓存徽标、submit 记录 `t.asrOptions`、`_processOne` job 带 asrOptions、试识别用 config 默认、tasksView 返回 `asrLabel/asrDefault`；`voice2md/index.js` config patch 支持 `asrOptions`、scan 透传、retry 沿用原任务 asrOptions。前端 `state.js S.cfg.asrOptions`；`voice2md.html` 转写配置“高级”下新增“识别选项”行（`#v2mOptDdc` 顺滑口语、`#v2mOptSsd` 3.0/2.0、“ITN 与标点：固定开启”、`#v2mOptNote`）；`transfer.js` `normAsr/asrIsDefault/asrLabel`、change 即写 `/api/voice2md/config`（`persistAsrOptions`，Toast“识别选项已保存…（三端共用；与默认参数分开缓存）”）、重新 scan、摘要/状态行/确认框/任务表“服务·档位”副行显示非默认。修复：`store.writeConfig` 备份 `copyFileSync` 在 Windows 上偶发 ENOENT（existsSync 与 copyFileSync 之间文件不可见）→ 备份失败跳过、不阻断保存。测试 test/voice2md.test.js 新增 1 项（默认键逐字一致、config 归一化、非默认请求 `enable_ddc=false / ssd_version=200`、独立缓存与 `01-3.md` 不覆盖、UI 静态断言）。CDP：默认 → 关 DDC → SSD 2.0 → 恢复默认，config.json 落盘、摘要/橙色提示/Toast 正确，截图 `tmp/voice2md5-asr-options-{default,custom}.png`。② 用户反馈“思维导图页面加载没有之前快”，要求排查定位并评估现在做还是以后做（**只诊断、未改加载相关代码**）。用户截图 `D:\github-code\vcsop\chrome_console_NetWork.jpg`：`/assets/*-HASH.js` 1.4–9.7 KB 小文件每个 500–600 ms，initiator 为 index.js 第 18–27 行 = `src/pages/main/index.js` 末尾 27 个静态 import。实测（`tmp/p10-cdp-perf.js` Edge 无头冷缓存；`tmp/p10-perf.js` Node）：14729 现为源码模式（index.html 引用 `./src/pages/main/index.js`），源码 118 请求（js 46 / css 5 / img 54 / api 12）DCL 3160（127.0.0.1）/1795 ms（192.168.0.37）、load 3236/2391；dist（14792 独立端口 + `VCSOP_STATIC_DIR=dist` + `tmp/perf-data` 伪数据）86 请求、js 10、DCL 754/751、load 1085/990；JS 响应头中位 648/407 → 263/196 ms；同页 API 仅 29–182 ms、Node 直连首页 14 ms → 瓶颈是“请求数 × HTTP/1.1 每域名 6 并发排队”，不是服务端。根因：27 个静态 import + core 依赖 = 46 JS 请求；index.html 66 个 `<img>`（53 唯一、无 lazy）= 54 图片请求；server.js 静态 `Cache-Control: no-cache`（第 3309 行）。方案文档《VCSOP-页面加载速度排查与优化建议.md》（根目录新建）：A1 开发改用 dist（半天、低风险、建议现在做）、A2 带 hash 的 `/assets/*` 长缓存 immutable（1 小时）、B 大模块懒加载（1–2 天，后续版本）、C 隐藏图标 lazy（半天）、D HTTP/2 不建议、E 拆 index.html 后续；附自查方法（DevTools Timing：Queueing/TTFB/Download）。14729 用户已自行重启（源码模式），新后端接口已生效。
> **2026-12-26 大模型API 重设计 + voice2md 第 4 轮（Q1–Q10 全 A + 3 项追加；全量 291/291（voice2md 25 项）、build / build:vscode（VSIX 395 条目 12.41 MB）/ build:obsidian 均 0，VSIX 与 Obsidian 含 assets/fold-*.js、settings-api 卡片样式、voice2md.html 4 个 settings-close-btn；CDP tmp/v2m-cdp4.js 源码 + dist 两种模式（14791 + tmp/v2m-cdp4-data 伪数据）0 页面错误；未提交/未发布；14729 18:12 起不可达，本轮未 kill/重启，新后端接口要重启后才生效）**：① 设置 → 大模型API 重设计（方案文档《VCSOP-大模型API重设计方案（待决策，未实施）.md》已改为已实施，文件名保留）：`index.html #settingsPageApi` 重写为“左列窄账户导航（按类型分组：语音识别 / 文本处理（阶段 D 启用）灰组；行内 状态点 + 名称 + 默认/未保存 徽标）+ 右列卡片栈 + `<template id="v2mApiCardTpl">`（字段 `data-f`、元素 `data-el`，避免多卡重复 id）”；卡头 状态点/名称（最多 60%，副行收缩）/类型/默认/未保存 徽标 + 折叠按钮（复用 `src/core/ui/fold.js`，由 voice2md 挪入共享层，.opt-icon-btn.opt-section-toggle + icon-template-expand-up/down.png）；`#v2mApiNewBtn`“新增账户 ▾”下拉（语音识别 火山引擎可用；DeepSeek/OpenAI 兼容/Ollama 禁用“阶段 D 启用”）；空状态 `#v2mApiEmpty`、状态行 `#v2mApiMsg`。`src/pages/main/apiAccounts.js` 全量重写：卡片 Map、手风琴（同一时间只展开一张，切换/折叠不丢输入）、localStorage `vcsop.api.openId` 记住最后展开、草稿卡（橙色虚线 + 提示条“正在新增账户：保存前不会写入 accounts.json，也不会改动已有账户。”+ 取消新增，确认放弃；已有草稿时再点新增只提示并滚动）、已有卡未保存修改显示“未保存”徽标（卡头/左列/卡底）+ beforeunload、保存成功后移除草稿卡再重建；卡底按钮顺序 删除账户 | 未保存 | 保存(primary) | 停用/启用（三期“停用在保存之后”不变）。样式 `styles/main.css` 末尾 `.settings-api-page .v2m-acc-*` 深色块（主页面不加载 voice2md.css），main.css 版本号 `?v=2026122601`。修复：buildCard 误用 `els.type` → `f.type`；保存后草稿卡残留 → dropCard。② 第 4 轮需求 1：② 转写记录单文件/存疑清单任意路径可预览、可打开文件夹：`voice2md/index.js` `_anyPath`（必须绝对路径，否则 403；不存在/不是文件 404）；`GET /api/voice2md/file?any=1` 跳过数据目录/工作目录范围检查（仍限 md/txt/srt/lrc/json、≤5 MB），`POST /api/voice2md/reveal {any:true}` 同样；前端 `src/pages/voice2md/{index,records}.js` 预览带 `&any=1`、`{index,transfer}.js` reveal 带 `any:true`。风险：远程访问者可经接口只读服务电脑上任意文本文件（需在说明中告知）。③ 需求 2：voice2md.html 预览弹窗关闭按钮 `#v2mCtxClose/#v2mFileClose/#v2mExpClose/#v2mbClose` class 由 `prompt-close-btn` 改 `settings-close-btn`，voice2md.css 末尾追加 `.v2m-dialog-head .settings-close-btn, .fb-header .settings-close-btn`（18×18、#3a3a3a 底、#4a4a4a 边框、#999 字、悬停 #e04040 白字，与设置页一致；CDP 实测两边 18×18 / rgb(58,58,58) / rgb(74,74,74)）。④ 需求 3 只解释不改码：存疑 = 本项目本地质检 `voice2md/format.js getSuspicious`（火山返回 utterances 中 `definite===false` 的分句），md 逐字稿行尾 ⚠，同时另写 `<名>-存疑清单.md`（`formatSuspiciousReport`，同一份识别结果，无存疑写“无存疑内容。”），不是 AI 返回多个文件；火山接口无“版本/多文件”选择，`providers/volcengine.js` 第 41–42 行固定 `enable_itn/punc/ddc/speaker_info/show_utterances=true, ssd_version="300"`（文档：itn/punc 默认 true、ddc 默认 false；可选 `volc.bigasr.auc`/`volc.seedasr.auc`）。测试 `test/voice2md.test.js` 新增 2 项（any=1 预览数据目录外文件 200 / 不带 any 403 / 相对路径 403 / reveal 不存在 404 / mp3 any 400 / 前端调用含 any；第 4 轮 UI 静态断言：4 个 settings-close-btn、卡片模板 data-f/data-el/opt-section-toggle/取消新增、区块 id 不重复、apiAccounts.js 关键逻辑、fold.js 在 core/ui、main.css 样式），三期/二期旧断言适配 data-el 与 core/ui/fold.js。CDP：any noAny=FORBIDDEN / any=200；左列导航【语音识别】*主(默认) 备用【文本处理（阶段 D 启用）】DeepSeek/OpenAI 兼容/Ollama；手风琴“折,开”→全折；新增菜单 1 可用 3 禁用；草稿（提示条、名称自动“火山引擎 SeedASR（3）”、删除禁用、导航“新账户”）；二次新增被拦；取消确认“新账户“火山引擎 SeedASR（3）”尚未保存，放弃？”→ 服务端仍 2 个；保存演示3 → 3 个；未保存徽标；② 记录预览无“允许范围”错误。截图 tmp/voice2md4-settings-api-{cards,menu,new,saved,dirty}.png、tmp/voice2md4-preview-close-btn.png。
> **2026-12-26 Voice2text 整合三期（用户第 3 轮 UI 反馈 9 项；第 1–6 项已实施，第 7/8 项见下方三期二期记录、第 9 项已取消；全量 287/287、build / build:vscode（VSIX 394 条目 12.40 MB）/ build:obsidian / check:package-assets 均 0；CDP 源码 + dist 两种模式（tmp/v2m-cdp3.js，14791 + tmp/v2m-cdp3-data 伪数据）0 页面错误；真实 14729 只读验收 tmp/v2m-real-cdp3.js 0 页面错误；未提交/未发布；14729 未重启，新后端接口要重启后才生效）**：① voice2md.html 删除 #v2mNewTab（及 index.js 显示逻辑），刷新右侧直接是页内 ✕。② ① 页深色：styles/voice2md.css 末尾三期块（.v2m-select/option #262626、.v2m-mode-card #262626 / .is-on #1f3552+4a9eff、checkbox accent-color #4a9eff、number 输入、树/已选/footer/guide 深色）。③ “已配置却显示 缺 启用”根因：第 64 行 `.v2m-guide{display:flex}` 覆盖 `hidden`（提示框一直显示旧文案）；全局 `[hidden]{display:none!important}`；transfer.js 文案按实际原因（缺哪几项 / 已停用 / 已启用）且可用账户时清空；大模型API“保存”右侧 #v2mAccToggleBtn 启用/停用（apiAccounts.js updateToggle/toggleEnabled，停用前确认，说明不出现在下拉、默认标记与凭据保留），后端 accounts.setEnabled（只改 enabled，备份 `.enable/.disable.bak`），路由 POST /api/accounts/enable；notifyReload 在主页面内 dispatch `vcsop-voice2md-reload`，voice2mdPanel.js 监听后给 iframe postMessage RELOAD（原来只处理 iframe 内设置页）。④ 试识别“预览结果”改 md：tasks.js `_ensureTrialMd`（trial done 时生成 results/<rid>.md，旧任务 trials() 惰性补生成，store.trialMdPath，格式同 ① md 输出），trials() 返回 resultMd/createdAt；records.js 预览结果→md、另列“原始 JSON”。⑤ 试识别每行“删除”（运行中不可删，二次确认，tasks.removeTrial 删 tasks.json 条目 + results json/md + clipFile，路由 /api/voice2md/trial-delete）；转写配置/任务状态表/试识别任务标题行改 Prompt 页同款图标折叠（新增 src/pages/voice2md/fold.js createFold，复用 .opt-icon-btn.opt-section-toggle 与 icon-template-expand-up/down.png，按钮与标题栏都可点；transfer.js setCfgOpen(open, fromFold)，records.js trialsFold）。⑥ 模块间距 gap/padding 3px（.v2m-container .ds-page、.v2m-rec-split），转写配置紧凑化，任务表折叠时让出高度；试识别表 7 列宽 15/13/7/10/36/12/7%，结果链接 margin-left 12px，TOS 标题行 nowrap。测试 test/voice2md.test.js 21 项（二期 UI 断言改 v2mNewTab 已删；新增账户启停 403/405/停用后下拉 1→0/默认与凭据保留/备份/恢复/404、试识别删除 removed/skipped 与文件删除、trial md 内容、三期 UI 静态断言）。第 7–9 项方案见根目录《VCSOP-voice2md三期方案（待决策，未实施）.md》（③ TOS 对象页签 A 左右两列含试听 / B 单列表 / C A+导出清单；任务表 A 去操作列+9 列、状态列内联取消/查询/重试、B 批量按钮、C 行详情；定时开始：火山闲时版 1.2 元/小时、标准版 2.3 元/小时，夜间不更快不更便宜，闲时版保证 24h 内返回；A 本服务内 scheduled+notBefore、错过 12h 内启动补跑、闲时版提交后可关机；B A+开机自启说明；C 系统计划任务唤醒不推荐；Q1–Q8 推荐 A/A/只留灰字/A/B/立即/12h/时长+预估费用）。> **2026-12-26 Voice2text 整合二期（用户第 2 轮 UI 反馈，已实施；全量 284/284、build / build:vscode / build:obsidian 均 0、VSIX 394 条目 12.39 MB；CDP 源码 + dist 两种模式 0 页面错误；真实账户付费试识别 1 次成功（标准版 15 秒，4 句 / 1 说话人）；未提交/未发布；14729 开发服务未动）**：① 浮层左侧竖条页头（#voice2mdOverlay .plab-page-head，只有标题/新标签页/关闭）删除，iframe 占满；“在新标签页打开”移到 voice2md.html 工具栏 #v2mRefresh 右侧（#v2mNewTab，icon-opneinbrowser.png，只在 iframe 内显示，独立打开时 hidden）；关闭用页内 ✕（VOICE2MD_CLOSE）。② ② 转写记录全深色（styles/voice2md.css 末尾二期块：#252525/#1f1f1f 底、#2a2a2a 条栏、#333/#1f3552 行、深色按钮/徽标/表格、弹窗 .v2m-dialog/.v2m-confirm-box 深色）。③ 设置 → 配置：只对 #settingsPageConfig 加强模块标题（14px 加粗白字、左侧 3px #4a9eff 色条、浅蓝底标题栏），7 个标题字号统一 14px；“voice2md 语音转写”卡片删除“导入旧配置…”“火山引擎费用页”“对象存储控制台”（HTML + voice2mdSettings.js importLegacy/绑定）。④ 试识别“点击无反应”根因：#v2mConfirmOverlay class 误写 v2m-confirm-overlay（无定位/遮罩，且层级低于设置面板 1000）；改回 .v2m-overlay，main.css 新增 #v2mConfirmOverlay（fixed、z-index 6000）及主页面确认框内容样式（.v2m-confirm-box 等，voice2md.css 不加载于主页面，原样式缺失导致窄条溢出）；去掉“截取前 15 秒”；按钮改 primary + 旁边说明“点击后先弹确认框；标准版约 1–5 分钟出结果，结果自动显示在本页下方状态行，也可在 voice2md → ② 转写记录 → 试识别任务 查看”；trial() 提交后按钮“试识别中…”禁用、状态行显示排队/上传/识别中与已等待秒数，成功/失败给出“去 ② 转写记录 查看”按钮（#v2mAccTrialGo，主页面 document 事件 vcsop-voice2md-open-records → voice2mdPanel.openRecordsTab：关设置面板 → 打开 voice2md 浮层 → iframe 消息 VOICE2MD_SHOW_TAB records → switchTab；设置页本身在主页面内，不是 iframe，不能靠 parent.postMessage）；② 转写记录“试识别任务”完成行加“预览结果”链接（results/<request_id>.json）。⑤ server.js 静态 403 增加“静态根下 vcsop/ 始终拦截”（真实账户配置后仓库 vcsop/api/accounts.json 存在，原测试靠 404 假通过）。测试 test/voice2md.test.js 新增 1 项（18 项）。CDP tmp/voice2md-cdp.js 新增二期检查（浮层无页头、新标签页按钮位置、记录页背景色、确认框命中测试、配置页标题字号）；真实数据验收 tmp/v2m-real-cdp.js（访问正在运行的 14729，不重启）：试识别任务“中英混合.m4a · 标准版 · 完成 · 4 句 · 1 个说话人 · 存疑 4”、预览结果、Esc、去记录跳转 overlay=flex/settings 关闭/records，0 页面错误；真实提交脚本 tmp/v2m-real-trial.js（trial-acc-cce1f82e1c4b-my454hhb，request_id 220c5fee，结果 vcsop/voice2md/results/220c5fee-….json）。
> **2026-12-26 Voice2text 整合三期二期（用户第 3 轮反馈第 7、8 项，已实施；第 9 项取消；全量 289/289（voice2md 23 项）、build / build:vscode（VSIX 394 条目 12.41 MB）/ build:obsidian（release/vibecodingsop 含 voice2md.html 与 20 个 voice2md 文件）/ check:package-assets 均 0；CDP tmp/v2m-cdp3.js 源码 + dist 两种模式（14791 + tmp/v2m-cdp3-data，storage 伪数据 3 个对象）0 页面错误；真实 14729 只读 tmp/v2m-real-cdp3.js（删除确认全部取消，数据未变）0 页面错误；未提交/未发布；14729 未重启，新后端接口要重启后才生效）**：用户决策 Q1 A（③ TOS 对象页签，左列表右详情）、Q2 不做播放器（只“复制 24 小时链接”）、Q3 ② 中 TOS 区彻底搬走（不留提示）、Q4 A（任务表 9 列，操作并入状态列）、第 9 项闲时版定时开始取消（Q5–Q8 作废）。① 页签栏 `① 语音转写 ② 转写记录 ③ TOS 对象`（voice2md.html `#v2mTabTos`、`#v2mPageTos`；② 中 `#v2mTos` 整块删除；① 中 `#v2mTosNote` 文案改指 ③，点击 `v2m-goto-tab` detail 'tos'）。新模块 `src/pages/voice2md/tos.js`（initTos/loadTos/refreshTosTab/computeTosLimit；S.tosPage/tosLimit/tosQ/tosFilter/tosKey/tosLink；筛选 全部/可删除/不可删除/已删除、搜索 300ms 防抖、分页 floor(h/46) 最少 6、勾选跨页保留 S.tosSel、全选可删除；行高 46px 两行：key 截断 + 徽标（可删除 / 可删除 · 注意 / 不可删除 / 已删除），课程 / 音频 · 大小 · 上传时间 · 原因/警告；详情：Key、桶、大小、上传时间、关联音频、关联任务（账户 · 档位 · 状态 · request_id 前 8）、完成时间（句数 · 说话人 · 存疑）、24 小时链接（复制链接、有效至、截断 URL、勿外传说明）、预览结果（md）、删除此对象；已删除对象无链接与按钮；兼容旧后端缺 state/resultMd（stateOf 按 deletedAt/deletable），tos-link 返回 `Not Found` 时显示“当前运行的服务是旧版本，重启服务后可用”；删除确认沿用二期第 18 节，服务端删前复核）。服务端 voice2md/tasks.js：tasksView 加 formats/utterances/speakers/createdAt；tos() 加 state/resultMd（普通任务取输出 md 逐字稿、试识别取 store.trialMdPath）/requestId/taskStatus/finishedAt/utterances/speakers/suspicious；新 tosLink(workDir,key)（非 voice2md/ 前缀 403、不存在/已删除/账户已删除 404、凭据不全 400，tos.presignGet 86400s 纯本地签名，返回 key/bucket/url/expiresIn/expiresAt）；voice2md/index.js `GET /api/voice2md/tos-link?key=`（非 GET 405）。records.js 删除全部 TOS 绑定与 loadTos/renderTos/deleteTos，refreshRecordsTab/deleteTrial 不再 loadTos，试识别删除文案改“可在“③ TOS 对象”中核对后清理”；index.js switchTab 支持 trans/records/tos + refreshTab，RELOAD/v2m-tasks-settled/VOICE2MD_SHOW_TAB 支持 tos。② 任务表 renderTasks 改 9 列 table-layout fixed（课程/音频 20%、状态 13%+取消/停止跟踪/查询结果/重试小链接、提交时间 11%、完成时间 11%、用时 8%（上传进度条/request_id/轮询次数）/服务·档位 11%/输出格式 8%（+N 个文件）/结果 10%（句·人·存疑或错误摘要）/说明 8%），去掉操作列与 data-prev 预览、打开文件夹链接；表头统计“共 N · 完成 X · 失败/中断 Y · 运行 Z”。styles/voice2md.css 末尾三期二期块（.v2m-tos-split/.v2m-tos-left 42% min 340px/.v2m-tos-row 46px/.v2m-tos-foot/.v2m-tos-right 深色 #252525/#1f1f1f、.v2m-task-table 列宽与 ellipsis、.v2m-note-link）。CDP：prepare 加 storage 伪数据与 results/req-demo-0001abcd.json；检查 ③ 两列 570×828+785×828、行高 46px、筛选/搜索/清空、详情 6 项、`X-Amz-Expires=86400`+`X-Amz-Signature`、md 预览、删除所选/删除此对象确认均取消（数据 3 个对象不变）、已删除无链接、全选可删除 2、note 切 ③、② 无 TOS 元素、任务表 9 列。经验：CDP `Input.dispatchKeyEvent` Esc 发到主页面会被“Esc 关闭浮层”处理，脚本改点 iframe 内关闭按钮。真实 14729：3 个对象（可删除 1 / 已删除 1 / 试识别可删除 · 注意 1），旧后端链接提示重启，确认全部取消；设置 → 大模型API 只读。方案文档《VCSOP-voice2md三期方案（待决策，未实施）.md》已改为“已实施（第 7、8 项；第 9 项已取消）”（文件名保留）。待办：三宿主实机验收与 Mac 验收；重启 14729 后真实复制一次链接（不产生费用）。
> **2026-12-26 Voice2text 整合一期（voice2md，已实施；全量 283/283、build 0（9 页 / 52 个运行时静态文件）、VSIX 394 文件 12.39 MB 与 Obsidian 均含 voice2md.html、voice2md/ 后端 9 个 js、styles/voice2md.css、icon-voice2md.png、seeds/voice2md/testfiles；Edge CDP 截图 tmp/voice2md-*.png；未提交/未发布，14729 开发服务未动）**：按《VCSOP-整合Voice2text方案评估.md》第 12（12.1–12.5 决策）、13、16、17、18、20、21 节实施。原 Python `D:\github-code\vcsop\Voice2text` 不复制代码，只按需移植为 Node `voice2md/`（根目录，同 plab 约定；**不拼 vcsop**：服务端 `WORK_DIR` 本身就是数据根 `<数据目录>/vcsop`，`store.paths()`/`accounts.paths()` 直接 `path.resolve(workDir)`）。模块：`format.js`（txt/srt/lrc/json 与 Python `volc_asr/core.py` 逐字一致，golden 夹具 `test/fixtures/voice2md/golden.json` 由 `tmp/voice2md-parity/make_golden.py` 生成；md 为新增 Q13 A 格式：`# 标题`、`> 来源：… · 服务 · 档位 · 说话人分离是/否 · 转写时间 · request_id`、按说话人 `## 说话人N` 分段，无说话人句归入 `## 未标注说话人`，存疑句行尾 ⚠；parseContext 同 Python：summary ≤500 字、热词去空去重 ≤5000 个、保留原文）、`audio.js`（classify、resolveFfmpeg、ffprobe 时长、m4a 兜底转码）、`tos.js`（SigV4 预签名 GET 86400s，virtual-host 风格 `https://<bucket>.<endpoint host>/voice2md/<sha>.<ext>`，与 boto3 逐字一致；put/delete/head）、`accounts.js`（`<WORK_DIR>/api/accounts.json`，密钥掩码 `已配置 · fa…00`，备份 `backups/api/`）、`store.js`（`<WORK_DIR>/voice2md/{config.json,tasks.json,results/,tmp/,reports/,WorkStation/,testfiles/}`；备份 `backups/voice2md/`、导出 `exports/voice2md/`）、`tasks.js`（队列+并发、缓存键 sha256(服务类型|资源ID|档位|音频SHA|上下文SHA) 不含账户 ID、非默认账户输出 `01.<简称>.md` 不覆盖、存疑清单、报告、重启恢复、取消/重试/闲时查询）、`providers/volcengine.js`（标准版 submit/query + 闲时版 idle/submit·idle/query，headers X-Api-Key/X-Api-Resource-Id/X-Api-Request-Id，payload 同 Python）、`index.js`（控制器）。接口 `/api/voice2md/{status,config,scan,context,submit,tasks,check,cancel,retry,records,file,export,tos,tos-delete,reveal}` 与 `/api/accounts{,/save,/delete,/test,/default,/types}`，写接口须同源 Origin + `x-vcsop-voice2md: 1`（accounts 为 `x-vcsop-api: 1`），GET 405，路径越界 403/404（兜底按 err.statusCode）；`hosts/server.js` 静态服务对 `WORK_DIR`（`api/accounts.json` 含密钥）与 `.git` 返回 403（静态目录本身在数据目录内时不拦截，测试夹具需要）；`_internal` 导出 `Voice2md,getVoice2md,voice2mdPaths,accountsPaths`。前端：主工具栏 Table视图 与 DeckScript 之间 `#voice2mdBtn`（icon-voice2md.png，…→Table视图→**voice2md**→DeckScript→Slide→保存）→ 浮层 `#voice2mdOverlay`（页头“voice2md 语音转写”+ 新标签页图标 + 设置同款关闭，`src/pages/main/voice2mdPanel.js`，与 DeckScript/Slide/plab 互斥，收 `VOICE2MD_CLOSE`、`VOICE2MD_OPEN_SETTINGS_API`（Q27 A，新标签页模式兜底 Toast 提示））；`voice2md.html`（Vite 第 9 页；`src/pages/voice2md/{state,browser,transfer,records,index}.js`）：① 语音转写＝录音工作目录（打开/设为默认/刷新、课程树三态勾选、缓存徽标、已选列表 2/3 : 1/3）/ 转写配置（账户下拉只列凭据完整且启用、档位卡片含闲时版红字、格式多选、强制重新识别、并发/超时、ffmpeg/TOS 提示）/ 任务表（1.5s 轮询仅运行中）/ 底部状态行，提交前二次确认（闲时版文案 Q15 A）；② 转写记录＝HistoryLog 式分页（按高度 `floor(h/46)`，最少 6 条）、md 预览（marked）与同任务输出文件标签、复制/打开文件夹/导出（复制到 `exports/voice2md/`，Q11 只做导出）、TOS 区（只列 voice2md/ 前缀，只选有本地结果的可删除项，第 18 节确认文案，服务端删前复核本地结果，Q18 A）、试识别列表（不写回）。设置页新增“大模型API”页签（配置与外观之间，`settingsPageApi`，`src/pages/main/apiAccounts.js`：左列表右编辑、掩码修改/清除、测试连接与付费试识别（默认标准版可改闲时）、设默认、新增；DeepSeek/OpenAI 兼容/Ollama 灰卡“阶段 D 启用”）；配置页 plab 卡片下新增“voice2md 语音转写”（`src/pages/main/voice2mdSettings.js`，`v2mCfg*`：默认识别服务、默认档位（Q26 A 默认闲时版可改标准）、格式、并发/超时、ffmpeg 路径、默认录音工作目录、测试音频文件夹、导入旧配置、费用页/控制台链接）；样式 `styles/voice2md.css`。构建：`vite.config.mjs` input、`package.json` files（`voice2md.html`、`voice2md/**`）与 scripts.test、`scripts/build-frontend.js`（PAGES/REQUIRED_STATIC）、`build-vscode.js`（staging 复制 `voice2md/`）、`build-obsidian.js`（copyDir）、`check-package-assets.js`（voice2md 必需文件与 walkFiles）。种子：`seeds/voice2md/testfiles/{中文模糊.mp3 121.73s,中英混合.m4a 47.47s}`（用户原 `v2m-testfiles`，Q25 B 必须含付费试识别）、`voice2md/docs/`（原 README 与标准版 API 文档）。测试 `test/voice2md.test.js` 17 项（Mock 火山 + Mock S3，零费用：golden 逐字、md 格式与“未标注说话人”、parseContext、缓存键、md 来源行、标准版轮询写回、二次缓存命中、非默认服务命名不覆盖、闲时版不自动轮询 + check、records 筛选分页、TOS 删除前校验、试识别不写回、写接口 403/GET 405、静态 `/vcsop/api/accounts.json` 403、voice2md.html 200）；`test/frontend-build.test.js` 改为 9 页并在模拟包根复制 `voice2md/`。CDP 验收（`tmp/voice2md-cdp.js`，独立端口 14791 + `tmp/v2m-cdp-data` 伪造数据）：浮层两页签、文件标签切换、Esc 关闭、大模型API、配置卡片、新标签页直开，0 页面错误；据截图修了已选列表/任务表横向溢出（`table-layout: fixed` + 列宽 17/7/12/14/29/21%）、默认选中优先主逐字稿、文件标签高亮按 realpath 或文件名。偏离：md 无说话人句组名“未标注说话人”（方案未写，避免“说话人null”）；静态 403 拦截在静态目录位于数据目录内时不生效；`frontend-build` 测试夹具。待办：三宿主（网页 / Obsidian / VS Code）实机验收与 Mac 验收；经用户确认后删除旧目录 `D:\github-code\vcsop\Voice2text`（有备份与 Git 历史）。
> **2026-12-26 qflab→plab 整合二期（维护工具，已实施；全量 266/266、build 0、VSIX/Obsidian 包含二期文件；未提交/未发布）**：plab 浮层页头（`index.html #plabOverlay .plab-page-head`，仅网页浮层，设置页与 Obsidian/VS Code 原生设置不加）从左到右为 `[重复检查 #plabAuditBtn icon-inspection.png] [生成合集目录 #plabCollectionBtn icon-editmenu.png] [在新标签页打开 #plabNewTabLink icon-opneinbrowser.png] [✕ #plabCloseBtn]`，全部 `.plab-icon-btn` + 悬停 Toast。**生成合集目录**（`#plabCollectionPanel`）：三列＝文件夹树（只列文件夹，隐藏 `.`/`_` 开头，默认展开两层，顶部 vault 路径 + 刷新）/ 选中文件夹将生成的 `合集目录.md` 预览（marked，复用 HistoryLog `.hl-md-content` 样式并限定在 `.plab-md-preview`）/ 已选列表（将新建·将覆盖·已存在·跳过·无讲义·路径错误），勾选“覆盖已有”默认关、覆盖前二次确认；底部“将写入 N 个文件夹、M 个条目”，**一次最多 50 个文件夹**（超出标红禁用写入）。只写第一层（不递归，用户决策），规则逐字等同 qflab `scripts/make_collection.py`（`# {去 NN- 前缀文件夹名}：讲次目录`、`> 所属讲义：…`、`N. [标题](/vault相对路径.md)`；排除 README.md、合集目录.md、同名/去前缀同名 md、`_`/`.` 开头）。写前复核 realpath 在 vault 内，覆盖先备份到 `<数据目录>/vcsop/backups/plab/collections/<YYYYMMDD-HHmmss>/<rel>.bak`，临时文件 + rename 原子写入，写后重建导航缓存并刷新 plab 页、Toast。**重复检查**（`#plabAuditPanel`）：顶部“重新扫描 / 删除所选（N 行）/ 关闭”，左列 HistoryLog 式分页（每页条数按可用高度计算；每行两行：勾选框、vault 相对路径分组、第 N 行、截断行文本；第二行灰字为重复的生成链接），勾选跨页保留；右列按行渲染的 Markdown 预览（`marked.parseInline`），重复行高亮、当前行框选并滚到可视区；规则等同 `audit_dir_pages.py`（只处理含 `<!-- 目录列表 -->` 的 .md；代码块/引用/注释块不算；一行内所有链接都在生成集合里才算重复；相对链接按页面所在文件夹归一）。删除前二次确认，整份备份到 `<数据目录>/vcsop/backups/plab/audit/<ts>/<rel>.bak`，服务端按最新扫描复核，删后自动重新扫描。已知限制（与 Python 相同）：生成列表中的 html/pdf 条目写成 `<a href>`，审计不识别这类手写行。Esc 先关面板再关浮层；关闭浮层或再点“plab”收起面板。后端 `hosts/plab/collection.js`、`hosts/plab/audit.js`；接口 `GET /api/plab/tree?path=&depth=`（越界/隐藏段 403、不存在 404）、`POST /api/plab/collection`（`{folders,force,dryRun}`）、`POST /api/plab/audit`（`{mode:'report'}` / `{mode:'strip',items:[{file,lines}]}`），写接口同 Origin + `x-vcsop-plab: 1`，GET 405。前端 `src/pages/main/plabMaintain.js`（`plabPanel.js` 接入），样式 `styles/main.css` 末尾 `.plab-maint-*`。对照 `tmp/plab-parity/phase2_{dump.py,compare.js}`（78 个合集目录、2 页 15 行重复，0 差异；strip 副本 15 行全删后剩 0）；`test/plab.test.js` 新增 5 项（共 18 项）；CDP 截图 `tmp/plab-maint-{collection,audit}.png`。
> **2026-12-26 qflab→plab 整合一期（B1，已实施；全量 261/261、build 0、VSIX/Obsidian 包含 plab；未提交/未发布）**：原 qflab 项目改名为 plab，作为本仓库 `plab/` 子目录（docsify 站点模板 109 个文件，进 Git；不进 Vite 模块图，由复制插件整目录复制到 `dist/plab/`），挂在 VCSOP 同一服务 14729 的 `/plab/`（不再单独起端口）。Python 逻辑移植为 Node `hosts/plab/{index,compat,dir-index,preview-data,site-config}.js`：`/plab/` 只读 vault 文件、生成 `_sidebar.md`/`navigation.json`/`course_index.json`/`sidebar.json`（配置 `<数据目录>/vcsop/plab/plab.json`，缓存 `<数据目录>/vcsop/plab/cache/`，备份 `<数据目录>/vcsop/backups/plab/`）、注入 docsify 搜索标记块与 CSP nonce（`default-src 'self'`、`frame-ancestors 'self'`），目录列表站内绝对路径 `/plab/<路由>(.md)`，隐藏段/`..`/`\` 403，非 GET 405，ETag 304、HEAD、gzip。vault 默认 `<数据目录>/plab-vault`（开发期在仓库 `vcsop/plab-vault`，`.gitignore` 的 `vcsop/` 已覆盖；正式使用在 Obsidian/VS Code 设置里改成项目外绝对路径）。**唯一真实值**：`plab.json`（`vaultDir`/`siteName`/`cacheTtlSeconds`），写入前备份；`config.json.home`（vcsop/plab）决定 `http://localhost:14729/` 首页显示哪个，宿主启动参数 `startServer(port, workDir, {home})` 可覆盖；页面“保存”写 config.json 的 home。写接口（config/rebuild/vault）要求同源 Origin（无 Origin 时须带 `x-vcsop-plab: 1` 头，供非浏览器客户端）。前端：主工具栏第一个 `#plabBtn`（icon-plab.png）→ 覆盖层 iframe（`src/pages/main/plabPanel.js`，顶部条“在新标签页打开/关闭”，与 Deck/Slide 互斥）；设置→配置→“面向对象脚本工作目录”之后新增“plab 知识库”（站点地址、vault 目录浏览/保存/恢复默认、站点名称、首页显示、重建导航缓存、维护手册/使用指南）。Obsidian `hosts/obsidian/main.js` 设置卡“plab 知识库”（vault 目录、首页显示、站点地址），VS Code `md2mind.plabVaultDir`/`md2mind.home` + 侧边栏区块。对照测试 `tmp/plab-parity/compare.js` 与 Python 原实现：4 个生成文件一致、699/699 页面、34/34 虚拟页、0 差异；单元 `test/plab.test.js` 13 项。偏离：plab 不进 Vite；覆盖层加顶部条（站点本身无关闭按钮）。
> **2026-12-25 阶段 C（Slide 演示交付）已实施（全量 248/248、build 0、Edge CDP 实机检查通过；三宿主实机验收待做，未提交/未发布）**：确定性编译器，本项目不调用大模型（DeepSeek 等属阶段 D）。输入为外部 AI 生成的“面向对象内容脚本 c”（md，`#` 题目 / `##` 章节 / `###` 页，页内“页类型/一句话主旨/要点/结构化素材/视觉意图/讲稿备注/来源”，文末可选 JSON 附录 `vcsop-audience-script/1`，字段优先、不一致只提示）→ 解析为 `vcsop-slide-json/1` → 用 html-ppt 17 套模板（6 个专用渲染器 + 通用）+ PKU 红答辩模板（去掉校徽与校园照片）编译纯静态 HTML 交付物 → 存 `<数据目录>/vcsop/slides/<id>/`（manifest.json、data/slide.json、data/edits.json、deck/、deck.zip），SlideLibrary 页签列出/预览/编辑（字段修改存 edits.json，任何浏览器打开都恢复）/重新打包 zip/打开目录/删除（二次确认，移到 backups/slides/）。
> 代码：编译核心 `js/slide-{layouts,c,json,renderer,deck,zip,store}.js` + `js/slide-render/{7 个专用 + generic}.js`（由 pkuppt Python 渲染逻辑重写，index.html 与上游 previews 逐字一致，基准 `test/fixtures/slide/golden.json`）；模板与运行时 `vendor/pku-ppt/`（来源、许可证、修改清单见 `vendor/pku-ppt/README.md`；根目录 `vendor/` 是 `vendor/<项目>/` 约定的第三方代码，`.gitignore` 已取消对 `/vendor` 的忽略，必须随仓库分发）；交付物内注入 `slide-assets/{vcsop-bridge.js,vcsop-slide.js,vcsop-slide.css}`（localStorage 编辑键拦截→服务端 edits.json；页脚/页码/备注开关）。PKU 红交付物只用 `pku-red/assets/{base.css,runtime.js,jszip.min.js}`（PKU runtime 从 data/slides.json 渲染，与 html-ppt shared runtime.js 不通用）；作者→presenter、机构→school、封面副标题优先于 c。
> 服务端 `hosts/server.js`：`/api/slide/{templates,parse,compile,edits,delete,export-zip,reveal}`、`/api/slides`、`/slides/<id>/<文件>` 只读（CSP `default-src 'self'`、ETag 304、HEAD、目录 302、非 GET 405、路径穿越 403；只映射到 `<id>/deck/`）。页面 `slide.html` + `src/pages/slide/{state,tree,config,browser,library,index}.js` + `styles/slide.css`；“① 配置”（输入 c：默认 `vcsop/deckscript/`，可“打开”其他文件夹；“演示配置”：模板、作者/机构/日期、PKU 副标题与箴言默认空、页脚/页码/备注默认开；“幻灯片结构”：只读摘要 + 编辑 JSON + 校验）与“② SlideLibrary”两页签。入口为主工具栏“保存”上方 `#slideBtn`（icon-slide.png，Table视图→DeckScript→Slide→保存）→ 覆盖层 iframe（`src/pages/main/slidePanel.js`，与 DeckScript 互斥、Esc/SLIDE_CLOSE 收起、设置页改工作目录时转发 RELOAD_DECKSCRIPT_DIR）。测试 `test/slide.test.js` 21 项（含“脚本引用的元素 id 都存在”“PKU/通用资源来源”“PKU meta 映射”“vendor 不被 git 忽略”），全量 248/248。已知限制：PPTX 导出与多模板对比留 C-2；交付物无二次编译依赖，双击 index.html 可看（html-ppt），PKU 红需经服务或本地静态服务器打开（fetch data/slides.json）。
> **2026-12-25 端口改为 14729（已实施，全量 227/227）**：三宿主统一固定端口 14729（原 5501）：`hosts/server.js`（`DEPLOY_RUN_PORT` 默认 14729）、`hosts/extension.js`、`hosts/obsidian/main.js` 的 `VCSOP_PORT`、`vite.config.mjs` 代理、README/README-EN/README-Config/assets/vendor/README 同步；根目录历史 VCSOP-*.md 为历史记录不改。端口变化即 origin 变化，旧 5501 下 localStorage 暂存与设置（快捷键、debugLog 开关等）不会自动带到新地址。已安装的 VS Code/Obsidian 插件包仍用 5501，需重新打包安装或改用独立服务。
> **2026-12-25 DeckScript 阶段 B（已实施，全量 227/227、build 0；三宿主实机验收待做，未提交/未发布）**：按《VCSOP-DeckScript面向对象内容脚本设计方案》v2（Q1–Q13 全部推荐）实现。输入为外部 AI 生成的全量内容脚本 a（md/txt/html/pdf 等），本项目不调用 LLM，只输出面向对象的“阶段 B 提示词” b；c 由用户交给 AI 生成，作为阶段 C 输入。数据全部在 `<数据目录>/vcsop/deckscript/`：`scenarios/<id>.json` 场景（内置种子 `seeds/deckscript/scenarios/`，9 个：讲座与教学 L1–L3、汇报与沟通 R1–R3、学术研究与实证 S1–S3）、`scenario-config.json`（分组/标签/来源/显示）、输出 `deckscript/<a基名>-面向对象-<场景id>-<YYYYMMDD-HHmmss>.md`（不覆盖；可选复制到 `exports/deckscript/`）。代码：生成器 `js/deckscript-generate.js`（纯函数：html→Markdown、>3 万字符按 #/## 拆分 part+assemble、buildPrompt、页级 Markdown + 文末 JSON 附录 `vcsop-audience-script/1`、toolFormat `pku` 可选）；服务端 `hosts/server.js` `/api/config/deckscript-dir`、`/api/dialog/open-folder`、`files/tree?root=deckScript`、`/api/deckscript/{scenarios,config,read,generate}`；页面 `deckscript.html` + `src/pages/deckscript/{state,tree,browser,editor,library,index}.js`（“面向对象脚本编辑”/“面向对象场景库”两页签）；入口为主工具栏“保存”上方 `#deckScriptBtn`（icon-deck.png）→ 覆盖层 iframe（`src/pages/main/deckscriptPanel.js`）；设置页新增“面向对象脚本工作目录”（工作目录配置下）与“场景分组&标签”（Library 分组&标签下，`src/pages/main/scenarioConfig.js`）。页数/时长移出阶段 B，篇幅用“裁剪深度”，时长只写备注；场景修改前备份到 `backups/deckscript/`。测试 `test/deckscript.test.js`，入口 18 文件，全量 227/227。
> **2026-12-25 阶段 A 清理（已实施）**：按《VCSOP-Deck 阶段 B 汇报脚本方案》第 2/3.2/3.3 节排查，清单见《VCSOP-阶段A中的阶段B功能排查清单》。框架层删除阶段 B/C 字段：`seeds/frameworks/framework.schema.json` 与数据目录副本去掉 narrative/readingMode/briefHints/slideBudget/defaultTemplate、节点 slideRole/layout/rel（narrative/readingMode/slideRole 不再必填）；4 个 framework.json、outline.md、README.md（种子与 `vcsop/frameworks/` 同步）删除同样字段，变体按内容范围命名（id 不变）；`/api/frameworks/meta` 与框架页不再返回/读取；Optimization/Library 页面 UI 显示“Module 追加页”统一为“Module 附录”（字段/mode 值不变），内置 LLM 指令“书面讲稿”改为“书面材料”。用户数据改前备份在 `backups/frameworks/`、`backups/library/`（`.phase-a-cleanup.bak`）。Optimization 与 Library 选项卡页未发现阶段 B/C 配置项。
> **2026-12-24 节点挂载（已实施，全量 210/210、build 0；三宿主实机验收待做）**（第四轮：图标列置于子树右侧、多投影纵向错开、图标/投影可拖动且偏移仅会话内、切换文件清空挂载缓存、远程浏览提示、挂载/浏览器窗口滚轮不被画布拦截；见方案第 12.3.3 节）：节点 v2 块新增 `links`（journal 与 body 之间，空不输出；map/file/url，每节点 ≤50）；入口为右侧“节点配置信息”标题行“挂载”按钮 → 覆盖画布的“挂载编辑”（`src/pages/main/links.js`，三列 + 状态行）；画布挂载层独立于 `S.data.children`（`.link-layer`），导图只读投影不落盘；`POST /api/links/check`、`POST /api/dialog/open-file`（Origin + `x-vcsop-dialog: 1`）；挂载全部进入 Deck 快照（LINK_* 不阻断，md 文末“挂载资料”）；doctor 新增 bad/dangling/cycle/missing-link。详见《VCSOP-节点挂载参考文件与思维导图方案》第 12 节。 第二轮修复（遮挡/入口按钮/对话框 BOM 与内置浏览兜底/输入框 mousedown/实线与间距/投影复用节点样式/renderProjNode）见第 12.3.1 节；`GET /api/dialog/browse` 只列目录。 第三轮修复见第 12.3.2 节：远程访问（非 loopback 来源）跳过系统对话框改内置浏览；dialog `done` 加 settled 防二次响应崩溃；投影重绘前清理旧连线；投影第二行复用 createDropdown/createEmojiDropdown（只读无三角）；窗口 focus 时按 mtime 复查被挂导图（attach.reload.map）。Markdown 预览/TodoList/Table 不含投影节点（设计如此）。
> **2026-12-23 P1 结构迁移（已实施，测试 134/134）**：宿主入口在 `hosts/`（server.js、extension.js、obsidian/）；Library 在 `library/`（promptTemplateConfig.json、promptTemplateLibrary.json，正文按 Deck 用途分 `llm-instructions/ rules/ general/ snippets/`）；待办 `todos/`；HistoryLog `historylog/`；备份 `backups/{todos,library}/`（文件名 `<原名>.<时间戳>.<原因>.bak`）；交付包 `exports/`（P2 使用）；框架 `frameworks/`（URL /frameworks/）。下文旧路径（server.js 根目录、prompt/、todo/、templates/frameworks/）仅作历史参考，以《VCSOP-Deck三阶段内容框架开发计划》第 25 节为准。

> **2026-12-25 Prompt 包布局（已实施）**：Optimization → Library 模板与 Deck 规则 → Prompt 包子页签，Builder-md 行与状态行之间不再留间隙：#templateBody 为纵向 flex，结果列表 : 已选模板 = 3 : 1 分配多余高度（已选占 1/4），#libraryBody.opt-template-body 底部内边距 0；无头 Edge 实测间隙 1px。测试 optimization-layout 新增 1 项。

## 项目概述

VibeCodingSOP（VCSOP-md2mind）是一个思维导图编辑器，支持 Markdown 导入导出、节点元数据管理、Prompt 模板库，可在三种模式下运行：独立 HTTP Server / VS Code 插件 / Obsidian 插件。

## 技术栈

- 前端：原生 HTML/CSS/JavaScript；**D1/D2（2026-12-18 起）主页面为 ES modules（`src/`），入口 `src/pages/main/index.js`**，index.html 不再有内联脚本（2026-12-27 起 `<body>` 后仅有一个加网格/主题类的启动脚本）；**D3（2026-12-18 起）其余 4 页也已拆成 ES modules**，之后新增 frameworks、deckscript、slide、voice2md 四页同样为 ES modules，**共 9 个页面**（`src/pages/<页面>/index.js`）
- 格式：vcsop schema 2（不兼容旧格式）；`js/parser.js` 为经典脚本 UMD，无 DOM/Node 外部依赖，C1 不迁移到 ESM，D1 才做模块化适配
- 依赖：marked.js（本地 `assets/marked.min.js`）；Vite 8.4.4 为开发依赖；**P4/D4（2026-12-23）起插件产物加载 Vite 构建结果**：`scripts/build-frontend.js` 构建并自检 `dist/`（9 页 + 运行时静态文件，含构建锁 `scripts/build-lock.js`），VS Code/Obsidian 打包脚本先调用它再把 `dist/` 平铺到包根，包内不再含 `src/`；`hosts/server.js` 支持 `VCSOP_STATIC_DIR` 指向 `dist/`
- 第三方（本地、随包发布）：Tabulator 5.5.2（`assets/vendor/`，仅 Table 视图）；plab 的 docsify / katex（`plab/assets/vendor/`）；Slide 的 pku-ppt 模板与运行时（`vendor/pku-ppt/`、`slide-assets/`）
- 第三方：Tabulator 5.5.2（`assets/vendor/` 本地优先，缺失时回退 unpkg CDN；仅 Table 视图使用）
- 存储：localStorage（暂存）+ 文件系统（持久化）
- 离线优先（2026-12-18）：无外部字体（main.css 不再 @import Google Fonts，系统字体回退 Songti SC/STSong）、无外部脚本；favicon 本地（/assets/icon-logo.png，hosts/server.js 映射 /favicon.ico）；Tabulator 本地优先（assets/vendor 已含 5.5.2）
- 运行模式：独立 HTTP Server / VS Code 插件（Extension Host + iframe）/ Obsidian 插件（Electron + iframe，桌面端 only）
- **Windows开发根（2026-12-22起）：`D:\github-code\vcsop\VibeCodingSOP`**；系统 Node 26.15.1 / npm 11.21.3 / Git 2.56.1，vsce 2.32.0 已就绪。**最新（2026-12-27 晚）真实 `npm test` 390/390、33 个文件、退出 0**（日志 `tmp/full-test-m3.log`）；`build` / `build:vscode` / `build:obsidian` / `check:package-assets`（224 个必需文件）均通过。`framework-modal.test.js` 先统一 CRLF/LF 再剥离 import/export 以兼容 Node26 VM，生产模块未改。禁止顺手 reset 用户改动；**未 commit、未发布**。三宿主与 Mac 正式验收并入 Q-1，详见 [剩余开发计划整理](./VCSOP-剩余开发计划整理（2026-12-27）.md)。
- **当前统一入口：** [VCSOP-剩余开发计划整理（2026-12-27）](./VCSOP-剩余开发计划整理（2026-12-27）.md)（剩余任务、取消项、批次顺序）与 [VCSOP-三项需求方案（待决策，未实施）](./VCSOP-三项需求方案（待决策，未实施）.md)（各项方案、决策记录、实施记录）。**日常命令以 README.md 顶部「常用命令」为准**。文档批量归档在正式验收后执行；35个HistoryLog当前已在Git跟踪，不能因`.gitignore`存在而误删或整体覆盖。

## 目录结构

> **现行目录（2026-12-27 起；2026-12-24“文件系统与系统服务分离”后的布局，详见 README.md「文件系统与系统服务分离」）。** 下方旧树（`data/todo/`、`prompt/`、根目录 `server.js`、`obsidian-dist/` 等）为 2026-12-22 前的历史记录，已失效。

```
D:\github-code\vcsop\VibeCodingSOP\      # 系统服务（代码，进 Git）
├── index.html, table-viewer.html, prompt-library.html, prompt-optimization.html,
│   prompt-historylog.html, frameworks.html, deckscript.html, slide.html, voice2md.html   # 9 个页面
├── vite.config.mjs             # 9 个入口；cacheDir 可由 VCSOP_VITE_CACHE_DIR 覆盖
├── src/                        # 前端 ES modules
│   ├── core/                   # config、utils、toc、format、store、logger、api、ui、lineNumbers、llmRun、modelHint
│   ├── pages/main/             # state、tree、layout、selection、panel、files、md、table、logs、todolist、prompt、modals、settings(+settingsLazy)、libraryConfig、frameworkManager、frameworksPanel、deckscriptPanel、slidePanel、fields、plabPanel、plabMaintain、voice2mdPanel、apiAccounts、panelRegistry、panelLazy、init、index、shortcuts…
│   └── pages/<页面>/           # table-viewer、prompt-library、prompt-optimization、prompt-historylog、frameworks、deckscript、slide、voice2md
├── styles/                     # main.css、slide.css、voice2md.css、deckscript.css、light-theme.css 等
├── assets/                     # 图标；marked.min.js；vendor/tabulator（仅 Table 视图）
├── js/                         # 经典脚本/CommonJS：parser、deck-framework、framework-instantiate、library-defaults、deckscript-generate、slide-c/-store/-json/-layouts/-renderer/-deck/-zip/-fields、slide-render/*、config/toc/utils（历史参考）
├── seeds/                      # 内置种子（只读，随包）：library/、frameworks/、voice2md/
├── vendor/pku-ppt/             # Slide 模板（pku-red、tech-sharing、shared）
├── slide-assets/               # Slide 交付页桥接（vcsop-bridge.js、vcsop-slide.*）
├── plab/                       # plab 站点模板（docsify、vendor）
├── voice2md/                   # voice2md 后端（providers/、accounts、llm-jobs、index…）
├── hosts/                      # server.js、extension.js（VS Code）、obsidian/（manifest.json、main.js、styles.css）、plab/
├── scripts/                    # build-frontend.js、build-lock.js、build-vscode.js、build-obsidian.js、build-release.js、check-package-assets.js、serve-dist.js、vite-plugin-asset-refs.mjs、vcsop-data.js
├── test/                       # 33 个测试文件（node --test，清单见 package.json scripts.test）
├── tmp/                        # 临时/日志（gitignore；没有指令不删除）
├── docs/                       # 维护说明
├── package.json                # version 唯一来源；files 白名单
└── vcsop/                      # 用户数据（不进 Git；todos/ library/ frameworks/ historylog/ exports/ backups/ logs/ seed.json）
```

**已删除的遗留文件（不影响功能）：**
- `assets/node.css` / `assets/node.html` —— 旧版独立节点编辑器，功能已合并到 index.html 弹窗
- `assets/icon-F.jpg` / `assets/icon-P.jpg` / `assets/icon-R.jpg` —— 未被引用，项目中只使用 -mini.jpg 版本
- `js/event-bus.js` —— 未被任何文件引用

## 模块索引

### VS Code 插件模块（extension.js）

| 模块名 | 主要函数/类 | 职责 |
|--------|------------|------|
| Sidebar Provider | `VibeCodingSOPSidebarProvider` | Activity Bar 控制面板（启动/停止/打开设置） |
| Server 管理 | `ensureServer(context)` | 首次加载 server.js，复用模块；调用 `startServer(port, workDir)` 显式传递工作目录，不清理 require.cache |
| 工作目录 | `selectWorkDir()` / `ensurePromptDefaults()` | 文件夹选择器 + 首次运行时复制默认模板到工作目录 |
| Webview | `openEditorPanel()` | 创建 WebviewPanel，iframe 嵌入本地服务 |
| 命令注册 | `activate()` | 注册 open / selectWorkDir / stopServer 命令 |

### Obsidian 插件模块（obsidian/main.js）

| 模块名 | 主要函数/类 | 职责 |
|--------|------------|------|
| 插件主类 | `VibeCodingSOPPlugin` | 继承 Obsidian `Plugin`，管理生命周期 |
| Server 管理 | `startServer()` / `waitForListening()` / `stopServer()` / `restartServer()` / `forceStopServer()` | 状态为 stopped/starting/running/stopping/error；并发启动复用 Promise，停止等待 close 回调；超时先展示原因，强制停止需用户确认；只关闭自有实例；模块只 require 一次，通过 `server.js` 的 `startServer(port, workDir)` 显式切换目录，不使用 Obsidian 不支持的 require.resolve/require.cache |
| 状态同步 | `getStatus()` / `onStatusChange()` / `notifyStatus()` | 端口只在 listening 后展示；设置页/视图事件订阅，关闭时退订；Promise 清理后再次刷新按钮，无后台状态轮询 |
| 手动启动生命周期（2026-12-22） | `onload()` / `openView()` / `SERVICE_NOT_STARTED` | 加载只注册视图/Ribbon/命令/设置，不启动服务、不创建视图、不复制默认文件；stopped/error 点击 Ribbon/命令只 Notice 到设置页手动启动，不自动重试；running 才打开导图；已有状态视图仅 reveal |
| 启动失败恢复 | `handleRuntimeError()` / `handleUnexpectedClose()` | 显式启动失败显示原因并保留设置页/状态卡的手动重试；EADDRINUSE 不终止其他实例 |
| 工作目录 | `getWorkDir()` | Vault 根目录 + `settings.dataDir`（默认 `EdPau3`） |
| 视图容器 | `VibeCodingSOPView` | `ItemView` 子类，WorkspaceLeaf 中嵌入 iframe；`onOpen()` 只订阅状态，不自动启动；停止/失败状态卡提示手动启动，按钮才调用 `startServer()`；关闭视图不停服务 |
| Ribbon 图标 | `addRibbonIcon()` | 左侧功能区按钮，点击打开视图 |
| 设置面板 | `VibeCodingSOPSettingTab` / `ConfirmServiceActionModal` | 原生设置页：状态、地址复制、打开/启动/停止/重启、失败重试、目录重启提示；停止/重启/强制停止需确认；`hide()` 退订状态 |
| 默认模板 | `ensurePromptDefaults()` | 每次显式启动/重启对当前目录补齐缺失的默认 Prompt 文件，不覆盖已有文件；Obsidian 加载不再触发 |

2026-12-17 服务控制为 A 方案；后续 Obsidian 实机发现宿主 require 不支持 require.resolve/cache，因此补充 server.js 启动参数、extension.js 显式目录传递及对应测试，未改 index.html/存储格式。**2026-12-22 手动启动维护：** `obsidian/main.js` 与测试 `node --check` 退出0，4项生命周期专项4/4、退出0；按 package.json scripts.test 的10文件入口直接 Node 测试（Windows UNC npm CLI 的 CMD 不支持当前目录），全套 **133/133、fail0、退出0、101.4秒**，入口检查与完整日志见 [手动启动与本地开发评估](./VCSOP-Obsidian手动启动与本地开发评估.md)。旧VSIX不包含本轮宿主改动，Mac需从当前源码重构建；Obsidian UI/宿主验收仍未完成，不宣称通过。见 [服务控制方案与实现记录](./VCSOP-Obsidian服务控制方案.md) 和 B 清单 R-PLT-03～09。

### 后端 API（hosts/server.js；2026-12-24 起路径为 `<数据目录>/vcsop/`，下表 `todo/`、`prompt/` 为旧写法）

| 接口 | 方法 | 功能 |
|------|------|------|
| `/api/prompt/config` | GET | 读取 `vcsop/library/promptTemplateConfig.json` |
| `/api/prompt/config` | POST | 2026-12-18 Q1：保存 Library 配置（类型/标签/作用域/模型，需为 JSON 对象），自动备份，`writeAtomic` 写入；客户端随后同步模板库 |
| `/api/prompt/library` | GET | 读取 `vcsop/library/promptTemplateLibrary.json` |
| `/api/prompt/library` | POST | 保存模板库 JSON（自动备份到 `vcsop/backups/library/`） |
| `/api/prompt/template` | POST | 保存模板 MD 文件（自动备份到 `vcsop/backups/library/`） |
| `/api/prompt/template/:file` | GET | 读取单个模板 MD 文件内容（`vcsop/library/<general|rules|llm-instructions|snippets>/<名>.md`）；兼容旧 `prompt/template/<名>.md` 写法与裸文件名（路径穿越拒绝） |
| `/api/config/debug` | POST | 6C：写 `config.json` 的 `debugLog`（保留其他键），重载日志级别；返回 `debugLog/logLevel` |
| `/api/todo/files` | GET | 列出 `vcsop/todos/*.md`（name/size/modified）；目录 mtime 变化或 1s TTL 到期才重建（B3） |
| `/api/prompt/historylog` | GET | 分页列出 historylog（`page/limit`）；2026-12-18：`mode=name/title/recent5/day1/week7` + `q`（文件名 / 文件名+内容 JSON title / 最近5个 / 最近1天 / 最近1周），`types=md,json` 筛选；旧参数 `searchType=uuid`（文件名）/`keyword`（内容）仍兼容；内容搜索只读 mtime 变化的文件（B3） |
| `/api/prompt/historylog` | POST | 写 Builder 生成文件（保留 `.md/.json`，基名净化）；2026-12-18：同名已存在返回 **409 `{error:FILE_EXISTS, file}`**，不覆盖、不 +1；`overwrite:true` 仅供测试/维护 |
| 静态文件 | GET | `ETag`/`Last-Modified`、`If-None-Match` → 304；文本资源 >1KB 且接受 gzip 时压缩（B4）；API 响应不受影响 |
| 插件启动接口 | `startServer(port, workDir)` / `configureWorkDir()` | 启动前设置工作目录（数据根 `<workDir>/vcsop`）并重置索引；不依赖模块缓存。控制器复用模块，先完成旧实例 close 再重新 listen。另有 `/api/slide/*`（parse/compile/list/get/fields/groups/meta…）、`/api/deckscript/*`、`/api/voice2md/*`、`/api/llm/*`、`/api/plab/*`（写接口需 `x-vcsop-plab` 头）、`/api/accounts` 等，见各模块源码 |

### 迁移工具（scripts/vcsop-data.js，B1/B2）

| 模块名 | 主要函数 | 职责 |
|--------|----------|------|
| zip 编解码 | `crc32()` / `buildZip()` / `readZip()` | store-only zip，UTF-8 文件名（0x0800），CRC 校验，不依赖第三方 |
| 文件名规则 | `sanitizeSegment()` / `sanitizeEntryName()` / `uniqueName()` | 非法字符、Windows 保留名、超长截断、NFC；大小写冲突改名 `<名>-1.<ext>` |
| 链接重写 | `rewriteRef()` / `rewriteTodoText()` / `rewriteLibrary()` | 幂等；只改 v2 `vcsop` 块 `journal`、旧版 `AITaskJournal::` 行的 `[[...]]`/`](...)`、模板库 `file`；正文与 URL 不改 |
| 导出/校验 | `exportPackage()` / `verifyPackage()` | `manifest.json`（package/version/schema/createdAt/appVersion/platform/files[sha256]/counts/tool，最后写）+ `data/**`；默认不带 `.bak`、`.DS_Store`、`*.tmp` |
| 导入 | `importPackage()` | 校验 → 目标非空需 `--merge` → 备份 `.migrate-backup-<ts>/` → 净化/NFC → 原子写 staging → 链接重写 → 替换 → 校验 → JSON 报告（`./tmp/migrate-report-<ts>.json`，`--report` 可指定） |
| 体检 | `doctor()` | 复用 `scanMetadataBlocks()` / `validateNodeV2()`：非法 meta/journal、UUID（大小写去重）、正文保留围栏、schema/JSON、悬空引用、文件名、孤儿模板与备份统计；仅 error 使 ok=false/退出码 1，warn/info 不失败；不转换旧格式 |
| 回滚 | `rollback()` | 当前 `todo/`、`prompt/` 移到 `.migrate-failed-<ts>/`，备份内容移回 |
| CLI | `main(argv)` | 子命令 export/verify/import/doctor/rollback；退出码 0 成功、1 校验失败、2 用法/目标非空 |

测试：`test/vcsop-data.test.js`（zip/CRC/UTF-8、导出→校验→导入、篡改检测、大小写冲突、NFC、链接重写幂等、doctor、rollback、CLI）。**现行**：`npm test` = `package.json` `scripts.test` 中显式的 33 个文件（2026-12-27 晚 390/390、退出 0），临时目录在项目根 `tmp/` 下并自动清理。以下为历史：C1 首轮 Mac 实跑 69 项（37 通过、32 失败），已按日志修复 `js/parser.js` 无限递归、`parseError` 取值、深度/未知字段/`journal: null`/未闭合围栏校验、测试断言按 `JSON.parse(r.meta)` 取值，以及 `scripts/vcsop-data.js` 链接重写与 doctor。

### C2：Coze/prod 遗留清理（2026-12-17 起）

- `server.js`：删除 `isProd`、`COZE_PROJECT_ENV`、`/tmp` 数据根、`PROD_BAK_DIR`、`cleanupOldBackupsProd()`、`files-prod`/`read-prod`/`save-prod`/`archive-prod`、上传的 `env` 字段与 `targetEnv`、Coze `/download`（`git ls-files` + tar + `/tmp`，同时移除 `child_process`）；`DATA_ROOT` 恒为 `WORK_DIR`；上传改用 `writeAtomic`，`bodySize` 累积上限 `MAX_BODY_SIZE`；`/api/config` 只返回 `workDir/localTodoDir/maxBackups`；启动日志打印 `WORK_DIR/TODO_DIR/BAK_DIR/PROMPT_DIR`。
- `/api/todo/archive` 修复：原代码注册两个 `req.on('data')`，请求体被重复拼接导致 `JSON.parse` 失败；文件不存在返回 404。
- `index.html`：删除“网络生产环境”tab、`currentFileEnv/currentTab/prodSelectedFile/switchTab/updateTabDisplay`、`loadTodoFileWithEnv`、`pendingOpenEnv/pendingArchiveEnv`、`uploadFile(env)`、`saveFileWithBackup` 的 `save-prod` 分支、`appConfig.isProd`、`addLog` 的 prod 分支、设置面板“网络生产环境 todo 文件夹”；日志面板选择文件按钮改为 `showFilePicker()`（原代码引用不存在的 `filePickerList` 元素）；`/api/config` 初始化不再读 `isProd`，Prompt 路径固定 `workDir/prompt/`。
- `config.json` 只保留 `debugLog`；`config.js` 工作目录由 `startServer(port, workDir)` 或 `MD2MIND_WORK_DIR` 决定。

### 共享格式 parser（js/parser.js，C1）

| 模块名 | 主要函数 | 职责 |
|---|---|---|
| 解析 | `parseDocument()` | `# 标题` + ```vcsop JSON``` + 正文；标题层级推导树，围栏内标题不解析；**2026-12-18 起**只有“标题行后紧跟 vcsop 块”才是节点，正文裸 `#` 标题保留为 body（`nodeHeadings()`）；JSON title/id 优先，缺/重复 uuid 修复并警告；坏 JSON/字段/深度保留完整 raw（BOM 除外），parseError 禁止保存 |
| 序列化 | `serializeDocument()` / `serializeNodeV2()` | 固定 schema/id/title/meta/journal/body 顺序、meta 顺序、2 空格 JSON、NFC/LF；无效树抛 Error；缺 id 可生成，生成重复 id 二次校验拒绝 |
| 校验 | `validateNodeV2()` | 严格 UUID/Type/Status/meta 字段/journal/正文保留围栏/6 级深度/重复 id；运行时字段优先，meta/nodeInfo 只是派生 JSON |
| 编辑 | `addJournal()` / `appendJournal()` | 只改 journal[] 数组，不改正文；相对路径校验、去重、幂等，围栏内伪 vcsop 不参与改写 |
| 围栏扫描 | `scanMetadataBlocks()` | 共享扫描器，支持 ` 与 ~ 围栏及长度关闭规则；返回 JSON 行范围/未闭合错误，迁移工具只改真实元数据 |

### C1 页面接入与错误保护

`index.html` 已引入 parser；`createNode()`、`generateMetadata()`、`parseMD()`、`exportMD()`、`collectFormatErrors()`、`previewMD()`、新建文件统一使用 v2。三个元数据 textarea 与节点全文弹窗只读，右侧 `nodeBodyTextarea` 是正文编辑入口（`applyPanelBody()`），不重建画布、不跳光标。暂存快照为 `{schema:2,node:<v2 object>,time}`，恢复仅按 uuid 合并合法 body/meta/journal。坏根/子节点保护完整原文（MD 面板只读预览，修复用外部编辑器），但保存/自动保存/窗口隐藏保存/Builder journal 追加均被阻止。Builder 输出 `kind:'vcsop-builder'` 数据包，非 todo 单根树文档。正文可用裸 ATX 标题（2026-12-18 起；只有标题后紧跟 vcsop 块才算节点），保留的 vcsop 围栏需放代码围栏；不要恢复 nodeInfo 反向解析。详见 [C1 计划](./VCSOP-C1格式v2执行计划.md)、[C1 验证清单](./VCSOP-C1格式v2验证清单.md)。

### server.js 缓存与静态资源（B3/B4）

| 模块名 | 主要函数 | 职责 |
|--------|----------|------|
| 文件列表索引 | `listTodoFiles()` | `{dirMtimeMs,files,at}`；目录 mtime 不变且未过 1s TTL 直接返回；`writeAtomic` 置 dirty；>5000 文件警告 |
| historylog 索引 | `listHistoryFiles()` / `historyMatches()` | `Map<name,{mtimeMs,lowerText}>`，只读 mtime 变化的文件；>2MB 不入缓存；写入后清空 |
| 静态服务 | 静态分支（`fs.stat` → ETag） | `ETag: W/"<mtimeMs36>-<size36>"`、`Last-Modified`、`If-None-Match` → 304；`Cache-Control: no-cache`；`gzipSync` + 内存缓存（路径+mtime，最多 64 项）；API 响应不变 |

### index.html / table-viewer.html（B5）

| 模块名 | 主要函数 | 职责 |
|--------|----------|------|
| iframe 懒加载 | `ensureIframeLoaded(id)`、捕获阶段 `click` 监听 | Table 与 Prompt 三页 iframe 初始无 `src`（用 `data-src`），首次点按钮/Tab 才加载，已加载不重载；Optimization 消息链（SELECTED_NODES_DATA / REQUEST_NODES / RELOAD_TEMPLATES / UPDATE_JOURNAL / TEMPLATE_LIBRARY_UPDATED）不变 |
| Tabulator 本地化 | `window.__vcsopStartTableApp` / `window.__vcsopTableApp` | 本地 `assets/vendor/tabulator.min.js/.css` 优先，失败回退 CDN；加载完成才执行表格代码并发送 `iframeReady`（不再依赖 window load） |
| Table 视图只读（2026-12-18） | `COLUMNS`（无 editor）、`renderRows()`、`scheduleTableUpdate()` | 表格只读展示节点；父页面 `fullRender`/`refreshNodeViews` 后 300ms 防抖推送 `updateData`（面板打开且 iframe 就绪）；子页面 `renderRows` 保留表头筛选/滚动位置；点击行无选中/高亮（`selectable`、`rowClick`、`highlightNode` 已删除）；已删除 `cellEdited`/`tempSave`/暂存按钮与编辑器；所有行深色底亮色文字 |

### Prompt Library 模块（prompt-library.html）

| 模块名 | 主要函数 | 职责 |
|--------|----------|------|
| 数据获取 | `loadLibrary()` | 一次获取 config 与 library（带 `?_=时间戳`，服务端 `no-store`） |
| 类型容错 | `normalizeType(type)` | 类型大小写/空白容错，未知类型归 `Unknown`（显示“未分类”） |
| 分组渲染 | `renderLibrary(preserveState)` | 以“生效模板”为唯一数据源分组；空分组默认隐藏（`#showEmptyGroups` 显示空分组）；分组计数 `.group-count`、顶部汇总 `.library-summary` 与卡片同源；常用（标签“常用”或收藏）置顶 |
| 分组折叠 | `.group-header` 点击 | 展开/收起分组 |
| 导入流程 | `openImportModal()`, 文件选择 `fileInput` | 打开 MD → 填写元数据 → 保存入库 |
| 编辑流程 | `openEditModal(template)` | 加载现有模板数据到弹窗表单 |
| ID 生成 | `generateNextId()` | 从现有模板 ID 中累加生成新 ID |
| 文件名生成 | `sanitizeTitleForFile()` | `标题-版本-日期.md`（与 server.js `sanitizeName` 规则一致） |
| 刷新通知 | `notifyLibraryUpdated()` | 保存/收藏切换后向父页面发 `postMessage({type:'TEMPLATE_LIBRARY_UPDATED'})` |

### Prompt Optimization 模块（prompt-optimization.html）

| 模块名 | 主要函数 | 职责 |
|--------|----------|------|
| 模板数据 | `loadTemplateData()`, `allTemplates` | 加载 config 与 library（只含生效模板）；保留已选顺序并刷新收藏状态 |
| 筛选栏 | `matchesFilters()`, `getFilteredTemplates()`, `populateFilterSelects()` | 类型/标签/搜索/仅常用，`#tmplFilterType`、`#tmplFilterTag`、`#tmplFilterSearch`、`#tmplFilterFavorite` |
| 结果列表 | `renderTemplateResults()` | 直接列出匹配模板，勾选即加入（已选显示为勾选） |
| 已选列表 | `isSelected()`, `toggleSelected()`, `renderTemplateList()`, `moveTemplateUp/Down()`, `removeTemplate()` | 顺序即导出顺序，可上移/下移/删除 |
| 批量加入 | `addAllFiltered()` | 把当前筛选结果全部加入已选 |
| 常用模板 | `isCommonTemplate()`, `hasCommonTag()`, `renderFavoriteSection()`, `favCollapsed` | 标签含“常用”或 `promptTemplateFavorite === true` 的生效模板；换行网格，默认 2 行，超出显示展开/收起；与 Library 的统计和置顶使用同一语义，不改模板数据 |
| 总渲染 | `renderTemplateAll()` | 结果列表 + 已选列表 + 常用模板一起刷新 |
| 刷新监听 | `window` `message`（`RELOAD_TEMPLATES`、`TEMPLATE_LIBRARY_UPDATED`） | 父页面通知后重新加载，解决取消收藏后仍显示旧数据 |
| Builder | `builderMd()`, `builderJson()`, `sendUpdateJournal(fileName)` | Builder-md 生成 `.md`，Builder-json 生成 `.json`（服务端保留扩展名）；journal 引用用服务端返回的实际文件名 |

### JavaScript 模块（index.html 按行号范围；D1/D2 起这些行号仅作历史参考，实际代码在 src/pages/main/，见下表「D1/D2 主页面模块」）

| 模块名 | 行号范围 | 主要函数 | 职责 |
|--------|----------|----------|------|
| 全局变量 | 340-385 | - | 配置参数、全局状态 |
| 工具函数 | 386-440 | showToastMsg, now, deepClone, buildParentMap, isAncestorOf | 通用工具 |
| 节点创建 | 444-560 | createNode, generateMetadata, refreshMetadata, cascadeInherit | 创建节点、元数据生成 |
| 树操作 | 541-575 | findNode, findParent, removeChild, getLevel, getLevelOrder | 树结构操作 |
| 历史记录 | 577-600 | saveState, undo, redo | 撤销/重做 |
| 布局算法 | 602-652, 1954-2067 | layoutNode, layoutNodeVariableWidth, alignLayout, relayout | 节点布局计算 |
| 节点渲染 | 654-887 | createNodeEl, fullRender, renderNodes, renderConnections | DOM 渲染 |
| 拖拽/移动 | 889-925 | recordSubtreeStartPos, moveSubtree, updateSubtreeDOMPositions | 节点移动 |
| 节点事件 | 927-1105 | bindSingleNodeEvents, bindNodeEvents, selectNode | 事件绑定 |
| 批量选择 | 1107-1263 | selectNodesByIds, showBatchSelectPanel, syncBatchPanel | 多选操作 |
| 节点信息栏 | 1267-1490 | syncPanelFromNode, syncPanelToNode, setupPanelEvents | 右侧信息栏 |
| 节点操作 | 1492-1608 | addChild, addSibling, confirmDelete, doDelete | 添加/删除节点 |
| Markdown 解析 | 1610-1728 | parseMD, savePrevDesc, updateNodeInfo | MD 导入 |
| Markdown 导出 | 1730-1794 | syncMdPanelFromCanvas, exportMD | MD 导出 |
| 文件操作 | 1796-1935 | showFilePicker, loadTodoFile, openFile, saveFile | 文件管理 |
| 画布操作 | 1930-2273 | initCanvas, centerCanvas, expandAllNodes, zoomIn/Out | 画布控制 |
| 框选功能 | 2275-2371 | getDescendantIds, getNodesInRect | 拖拽框选 |
| Markdown 面板 | 2515-2860 | updateMdPreview, updateMdToc, updateLogPanel | MD 预览面板 |
| 日志功能 | 2744-2942 | updateLogPanel, renderLogList, addLog, autoSave | 日志与自动保存 |
| 节点信息面板 | 2989-3210 | updateNodeInfoPanelContent, updateNodeInfoPreview | 节点信息面板 |
| 弹窗功能 | 3212-3595 | openModal, closeModal, setNodeModalMode, generateToc | 弹窗管理 |
| 暂存功能 | 3486-3595 | restoreTempSave, clearTempSavesForFile, applyAllTempSaves | 暂存管理 |
| Builder 功能 | 1876-1920 | updateNodeJournal, sendUpdateJournal | 追加 History Log 引用到节点 |
| iframe 通信 | 5800-5880 | postMessage 监听（SELECTED_NODES_DATA / REQUEST_NODES / UPDATE_JOURNAL） | 与 prompt-optimization.html 通信 |

### D1/D2 主页面模块（src/，2026-12-18 起）

> 批次 1（D1+D2）已于 2026-12-18 由用户 Mac 验证通过；批次 2（D3+D4+D5）进行中，D3 已于 2026-12-18 22:31 Mac 全部通过。用户要求在 D4 前先完成 Deck 内容框架 B1。**B1 已实现（2026-12-19），待 Mac 验证，尚未宣称通过。** 验证见 [VCSOP-Deck内容框架验证](./VCSOP-Deck内容框架验证.md)，三阶段依据见 [开发计划](./VCSOP-Deck三阶段内容框架开发计划.md)：A 生成中性内容框架，B 生成汇报脚本，C 编译最终产物；不在 B1 做 LLM 调用或 PPT/网页编译。**Windows 便携 Node v24.21.0 最新九文件自动测试：129/129、fail 0、退出码 0（底栏正常流/sticky占位修复后）**，日志 `tmp/vcsop-footer-full-test.log`；83源码JS真实CJS/ESM语法83/83（`tmp/vcsop-layout-a-node-check.log`）；已真实生成 `release/vibecodingsop-1.0.22.vsix`（811128字节、188条目），33项资产/CRC/NFC/无重复/无用户数据检查退出0，包内布局/C整子树文件及package.json等于当前源码；SHA-256 `b6fc796ff15539ddcfe06543a311f75f4d594832869340d5d1adb31fb6650c0f`，真实npm入口全量复测129/129（`tmp/vcsop-exitcode-fix-full-test.log`），包内九文件入口与test源码不发布检查通过；日志 `tmp/vcsop-exitcode-release-build-vscode.log` 和 `tmp/vcsop-exitcode-release-assets-vscode.log`，证据JSON `tmp/package-exitcode-vsix-verify.json`。未执行 Vite、Obsidian实际构建或Mac宿主安装。须按验证文档在 Mac 执行 V-01～V-05 与 R-A/H。

| B1 新增/修改模块 | 职责 |
|---|---|
| `js/deck-framework.js`（新建，经典脚本/CommonJS） | 结构快照（children 原始顺序、Level/LevelOrder/path）、1C 角色、G2 子树范围、Module 汇总/专题、进度/复盘、诊断、内容框架 md/json 与校验 |
| `js/framework-instantiate.js`（新建，经典脚本/CommonJS） | 校验框架/变体，生成 v2 新 todo；根 R、其余继承；hint/example 提示；不写视觉字段；文件名冲突不覆盖 |
| `js/library-defaults.js`（新建，CommonJS，仅宿主用） | 启动只补缺失内置 llmInstruction；保留用户库/角色/普通模板；原库 BOM/字节备份，staging+回滚，幂等 |
| `src/core/frameworks.js`（新建） | `/templates/frameworks/` 静态资产读取与路径安全适配 |
| `src/pages/main/frameworkManager.js`（新建） | 文件面板“从框架新建”/“框架管理”（M2 只读预览、变体、质量检查、打开源文件/复制路径/刷新）；不应用内编辑框架 |
| `src/core/deckRole.js`（新建） | Library 顶层 `promptTemplateDeckRole`（general/llmInstruction/rule）归一化、编辑/显示 |
| `src/pages/prompt-optimization/deckRules.js`（新建） | 独立主指令单选、Library 规则多选排序、Module 模式、工作区清单；与旧 Builder 选择独立 |
| `src/pages/prompt-optimization/deckOutput.js`（新建） | 一个 Deck 按钮 → 一页式预览确认 → md/json 成对保存，成功后 Journal/HistoryLog 刷新 |
| `server.js` / `src/pages/prompt-optimization/api.js`（修改） | `POST /api/prompt/historylog/pair`：预检、staging、no-clobber、失败整体回滚、409 不覆盖；旧 Builder 单文件接口不变 |
| `src/pages/prompt-optimization/metadata.js`（修改） | F1：移除旧 `dfsSort` 按 UUID 前缀排序，保留 children 顺序，旧 Builder 输出格式不变 |
| `scripts/check-package-assets.js` / `scripts/build-vscode.js` / `scripts/build-obsidian.js` / `package.json`（修改） | 33项必需资产、Obsidian复制frameworks、VS Code实际ZIP检查；vsce根元数据白名单/CRC/NFC/无重复；`files`运行时白名单+tmp暂存隔离；9个测试文件/129项；`.vscodeignore`已删除 |
| `src/pages/main/frameworkManager.js` / `test/framework-modal.test.js`（修复/新建） | 框架新建不再在名称input动态创建前访问value；安全disableCreate，API缺失不抛异常；真实模块体+DOM桩2项回归 |
| `extension.js` / `obsidian/main.js`（修改） | 默认模板复制后补齐缺失内置主指令；失败只告警，不覆盖库、不阻断服务 |

**Optimization 布局A/C整子树已实施：** 用户确认布局A及C整子树；新增 `src/pages/prompt-optimization/layout.js`，四区域默认展开，Deck双列，正常流滚动，状态只保留iframe会话。C及后代 body/journal 清空，JSON结构保留 `cancelledBy/excludedFromContent`，不进入汇总/行动项/逾期诊断；仅选取消后代也不泄露正文。底栏为容器末尾正常流 sticky 占位，不与 Deck 夹无关节点、不覆盖末项；DOM/Deck重点22/22，全量九文件129/129、源码语法83/83。Mac视觉/宿主仍待验证，不commit/发布/D4。[布局方案](./VCSOP-Optimization布局优化方案.md)、[验证清单](./VCSOP-Deck内容框架验证.md)。

配置约定：A1 框架只在新建 todo 使用，不作为 Deck 规则；B1 旧模板缺省 general、每次恰好 1 个有效 llmInstruction，规则默认无/可多选排序；G2 无选中节点禁止生成。UI 确认：文件面板“从框架新建”，根 R/其余继承，hint/example+根质量检查，可编辑名且不覆盖/不自动加序号；M2 只读管理。Stage A 的 JSON 为 `vcsop-content-framework/1` / `kind=vcsop-content-framework`；md 是同一快照投影，知识层仅文件清单。VS Code/Obsidian 包必须包含 Library 配置/库/全部引用 MD、四套 frameworks 资产及 `js/library-defaults.js`，不能将用户 todo/.bak/.historylog/日志打包。下一阶段：Mac B1 → D4 Vite 三宿主接入 → D5 全量回归 → Deck Studio。

**首轮 Mac V-02 回归（2026-12-19）：** 120 项中 106 通过、14 失败，旧 parser/vcsop-data/server 功能通过。已修 `deck-framework.js` 的多选 DFS 顺序、知识字段、基名重复连字符；发布检查已有原始错误时不重复空清单计数；pair/Library/框架命名测试补齐夹具，深度角色断言按 1C 深度修正并新增三级覆盖。Windows 使用 `tmp/node-portable` 临时 Node 复测，不新增项目依赖，具体结果见验证文档 2.1。Mac 必须重跑目标测试、完整 `npm test`、V-03～V-05 和 R-A/H；本状态不代表 B1 已通过。根节点只作总览、不进入逾期/下一步行动项；历史记录：本轮初期 C 只排除自身，现已由用户确认改为整子树排除（见计划21/验证2.5）；**以下为历史修复轮证据；底栏修复后Windows最终结果为九文件129/129（验证2.7），前一轮128/128、83源码JS语法83/83、实际1.0.22包33项资产通过（见验证2.5/2.6，AGENTS开头及主页面模块段已更新）。** 外层Python日志捕获在GBK控制台打印勾选符号曾退出1，Node测试本身退出0，不能混为测试失败。补充修复：silent只静音控制台，info/warn/error始终写文件；日志不依赖SMB O_APPEND；pair同名先于坏JSON返回409；ZIP验证中央目录CRC并拒绝穿越段。并发createOnly仅幂等断言偶发ECONNRESET重试一次，不重试普通POST。**本轮V05修复：报告相对路径、真实VSIX根元数据/CRC/NFC/重复条目检查、运行时files白名单与tmp暂存（vsce先glob再ignore）、本地vsce bin非out/main.js。框架弹窗修复：名称input动态创建前访问.value导致“加载框架”卡死，增加2项DOM回归。** Vite、Obsidian实际构建安装与Mac宿主验收未执行，状态仍为B1待Mac验收，不commit、不发布。C歧义不称为已修复。

**Mac 第二轮测试日志与退出码修复（2026-12-19）：** 用户附件125/125、fail0、退出码0，**不是129项**；唯一 `错误：ENOENT ... x-not-exist.zip` 是CLI故意传入不存在包的负例，测试要求verify退出1，原console诊断混入总日志。核查发现实际 `package.json.scripts.test` 仍是8文件，遗漏 `optimization-layout.test.js` 的4项；Windows此前直接显式传9文件，没有覆盖真实npm入口。已修正为9文件，`test/vcsop-data.test.js` 的CLI负例暂时捕获stdout/stderr，断言ENOENT/usage与退出码1/2后恢复console，不新增测试数，正式CLI诊断行为不变。Windows按真实package.json scripts.test以临时Node参数执行 **129/129、fail0、退出0、142841.9572ms**，日志 `tmp/vcsop-exitcode-fix-full-test.log`；重点迁移/布局/Deck/框架弹窗 **38/38、退出0**，`tmp/vcsop-exitcode-fix-targeted.log`，总日志无预期ENOENT打印。验证文档新增2.0/2.8，V-01～V-05命令均用tmp重定向→立刻rc→printf exit→tail→`test ... || exit 1`，Bash/zsh兼容，不再依赖tee或提示符%；125项只证明8文件无失败，Mac必须同步package.json/test文件后重跑129项。Windows重建VSIX证据补充见验证2.7，仍不替代Mac宿主验收。

**core（`src/core/`）**

| 文件 | 导出 | 职责 |
|---|---|---|
| `config.js` | `CONFIG` | 布局/保存等默认参数（原 js/config.js） |
| `utils.js` | `now`, `deepClone`, `generateUUID`, `escapeHtml`, `renderMarkdown`, `hardenLinks`, `ensureMarkedExtensions` | 通用工具；`escapeHtml` 只转义 `& < >`；`renderMarkdown` = marked + `++下划线++` 扩展；`hardenLinks` 让非锚点链接新标签页打开 |
| `toc.js` | `generateToc` | 目录生成（Markdown 标题 → 目录 HTML） |
| `format.js` | `VCSOPParser`, `requireParser()` | 读取 `globalThis.VCSOPParser`（`js/parser.js` 经典脚本，必须在模块前加载）；不改 parser 的 CommonJS |
| `api/client.js` | `fetchWithRetry` | 带重试的 fetch |
| `logger.js` | `clientLog` | 前端日志 → `POST /api/log` |
| `ui/toast.js` | `showToastMsg`, `configureToast` | Toast 提示 |
| `ui/confirm.js` | `showConfirm` | 浏览器原生 `confirm`（原 inline 代码调用未定义函数，属修正） |
| `store.js` | `createStore` | 轻量状态容器，供批次 2 用 |

**主页面（`src/pages/main/`，按原内联脚本行号顺序拆分）**

| 模块 | 职责（主要函数） |
|---|---|
| `state.js` | 共享状态 `S`（原 IIFE 闭包中 132 个全局变量）；**叶子模块，不导入其他页面模块**；`S.SETTINGS_SELECTS.apply` 由 settings.js 挂接 |
| `storage.js` | 暂存（localStorage，uuid 键）、cleanupLegacyTempSaves |
| `tree.js` | createNode、generateMetadata、refreshMetadata、树遍历/查找 |
| `history.js` | saveState/undo/redo |
| `layout.js` | 布局算法（layoutNode、变宽布局、alignLayout、relayout）、`window.vcsopLayout.set` |
| `selection.js` | 选中、多选、拖拽/框选、画布缩放平移 |
| `panel.js` | 右侧信息栏同步（refreshNodeViews、applyFieldToNode、applyPanelField 等，B6 契约） |
| `nodeops.js` | 添加/删除节点 |
| `md.js` | MD 解析/导出、MD 面板（2026-12-18 只读预览：buildPreviewMarkdown 节点 body 内嵌、标题层级偏移、++下划线++）、预览与目录 |
| `files.js` | 打开/保存/新建/上传/备份、文件选择器、键鼠事件 |
| `table.js` | Table 视图 iframe、updateData 推送（只读） |
| `logs.js` | 日志面板、自动保存、备份恢复（bindBackupRestore） |
| `todolist.js` | TodoList 排序/筛选/搜索、bindTodolistControls |
| `prompt.js` | Prompt 面板、iframe 懒加载、postMessage（SELECTED_NODES_DATA/REQUEST_NODES/UPDATE_JOURNAL）；SELECTED_NODES_DATA 带 `fileName`（Builder 文件名前缀）；切到 HistoryLog 或 UPDATE_JOURNAL 后 300ms 发 `RELOAD_HISTORYLOG`（Q6） |
| `modals.js` | 节点弹窗、目录、确认弹窗、closeModalWithConfirm；扩展编辑信息弹窗（bodyModal 全屏：左编辑右预览、可折叠目录、保存/关闭确认；Title/Module 只读纯文本；节点元数据只读 JSON） |
| `settings.js` | 设置面板（6C）、readSetting/writeSetting、日志查看器、SETTINGS_SELECTS 挂接 |
| `libraryConfig.js` | 2026-12-18 Q1：设置 → 外观 → "Library分组&标签"内嵌列表（类型/标签/作用域/模型：新增/删除确认/↑↓/保存）；删类型→相关模板归 `Unknown`；删或改名标签/作用域/模型→同步模板库；保存后向已加载的 Library 发 `RELOAD_CONFIG`、Optimization 发 `RELOAD_TEMPLATES`（不弹窗套弹窗） |
| `init.js` | 启动：configureToast、/api/config、根节点、fullRender、initCanvas、autoSave、全局 error/unhandledrejection |
| `index.js` | 入口：按顺序导入 state → storage → … → init |

约定：模块顶层只放 `import`、函数声明、少量 `addEventListener`；模块间循环导入是函数级调用，加载期安全；`node --check` 需用 `node --input-type=module --check < 文件`（package.json 无 `type: module`）。构建（P4 起）：`build-frontend.js` → `dist/`；`build-obsidian.js` / `build-vscode.js` 先构建前端，再从 `dist/` 复制页面与静态资源，不复制 `src/`。

### CSS 模块（styles/main.css）

| 模块名 | 行号范围 | 职责 |
|--------|----------|------|
| 基础样式 | 1-40 | 重置、全局样式 |
| 工具栏 | 42-80 | 左侧工具栏 |
| 画布 | 82-126 | 思维导图画布 |
| 面板基础 | 127-200 | 面板容器、标题栏 |
| Markdown 面板 | 212-300 | MD 预览面板样式 |
| 节点信息面板 | 302-400 | 节点信息面板样式 |
| 弹窗 | 402-500 | 模态弹窗样式 |
| 节点样式 | 502-700 | 节点 DOM 样式 |
| 表单控件 | 702-900 | 输入框、下拉框等 |
| 目录样式 | 902-1000 | 目录显示样式 |
| 日志面板 | 1000-1100 | 日志/自动保存/备份配置/模板库路径 |

### CSS 模块（styles/prompt-library.css）

| 模块名 | 职责 |
|--------|------|
| 页面布局 | Library 容器、工具栏、分组、卡片网格 |
| 分组折叠 | 分组标题栏、展开/收起、箭头动画 |
| 模板卡片 | 3 列网格、信息行、标签、编辑按钮 |
| 导入弹窗 | 模态遮罩、表单字段、版本号 3 段输入 |
| Toast 提示 | 成功/失败消息提示 |

### HTML 结构（index.html）

| 区域 | 行号范围 | 内容 |
|------|----------|------|
| HEAD | 1-40 | meta、样式引入 |
| 工具栏 | 45-75 | 左侧工具栏按钮 |
| 画布 | 76-115 | SVG 画布 |
| Markdown 面板 | 116-175 | MD 预览面板 HTML |
| 节点信息面板 | 176-230 | 节点信息面板 HTML |
| 节点信息栏 | 231-340 | 右侧固定信息栏 |
| 弹窗 | 341-360 | 各类弹窗 |
| JavaScript | 361-6000+ | 所有 JS 代码 |

## 快速修改指南

### 常见修改场景

| 修改目标 | 文件 | 行号/位置 | 修改方式 |
|---------|------|----------|----------|
| 修改节点间距 | index.html | 340-344行 | 修改 NODE_W/H_GAP/V_GAP |
| 修改面板宽度 | styles/main.css | 搜索 `.md-panel` | 修改 width 属性 |
| 修改目录链接颜色 | styles/main.css | 搜索 `.md-toc-content a` | 修改 color 属性 |
| 修改自动保存间隔 | index.html | 搜索 `autoSaveIntervalTime` | 修改默认值 |
| 添加工具栏按钮 | index.html | 搜索 `class="toolbar"` | 添加 button 元素 |
| 修改节点选中样式 | styles/main.css | 搜索 `.node.selected` | 修改样式 |

### 布局参数调整

```javascript
// index.html 第340-344行
var NODE_W = 130;   // 节点宽度
var H_GAP = 60;     // 水平间距（父子节点）
var V_GAP = 16;     // 垂直间距（兄弟节点）
var EST_H = 58;     // 估计高度
```

### 事件绑定位置

| 事件 | 绑定位置 | 处理函数 |
|------|---------|----------|
| 节点点击 | createNodeEl() | selectNode() |
| 节点拖拽 | bindSingleNodeEvents() | handleDrag |
| 画布框选 | canvas.addEventListener('mousedown') | 框选逻辑 |
| 面板切换 | mdPreviewBtn/nodeInfoBtn | 面板滑出逻辑 |

## 关键函数快速定位

### 布局相关
- `alignLayout()`: 第1954行 - 对齐布局
- `relayout()`: 第2000行 - 重新布局
- `layoutNodeVariableWidth()`: 第2095行 - 变宽布局算法
- `computeSubtreeH()`: 第2103行 - 计算子树高度
- `assignPositions()`: 第2119行 - 分配节点位置

### 渲染相关
- `fullRender()`: 第787行 - 完整渲染
- `renderNodes()`: 第838行 - 渲染节点
- `renderConnections()`: 第851行 - 渲染连线
- `createNodeEl()`: 第654行 - 创建节点DOM

### 节点操作
- `selectNode()`: 第1064行 - 选中节点
- `addChild()`: 第1492行 - 添加子节点
- `doDelete()`: 第1573行 - 删除节点

### 面板操作
- `updateMdPreview()`: 第2515行 - 更新MD预览
- `updateNodeInfoPanelContent()`: 第2989行 - 更新节点信息面板
- `openModal()`: 第3338行 - 打开弹窗

### 文件操作
- `loadTodoFile()`: 第1844行 - 加载文件
- `saveFile()`: 第1901行 - 保存文件
- `autoSave()`: 第2907行 - 自动保存

### Builder 相关
- `updateNodeJournal()`: 第1876行 - 接收 UPDATE_JOURNAL，追加 History Log 引用
- `sendUpdateJournal()`: prompt-optimization.html - 发送 postMessage 到父页面

### B6 节点同步与 TodoList（2026-12-17 起；行号随修改变化，按函数名定位）

- 唯一真源是节点字段；`refreshNodeViews(node, opts)` 刷新画布/右侧面板/三个元数据 textarea，聚焦 textarea 不回写；`syncPanelFromNode()` 只调用它，`syncPanelToNode()` 为 no-op。
- 画布标题 contentEditable 输入调用 `refreshNodeViews(node, { replaceCanvas: false, skipCanvasTitle: true })`：跳过画布标题文本节点回写，避免光标跳行/打断中文输入法；右侧 Title、元数据 textarea、MD 面板照常同步，失焦后 updateSingleNode 正常刷新。
- 画布快捷键（2026-12-18，方案 A）：`src/pages/main/shortcuts.js`（index.js 最后导入）；F2 编辑标题；快捷设置字段：Alt/Option+T/M/P 循环 Type/Mainline/Priority、Alt+Shift+S 循环 Status（多选批量，saveState 一次 + fullRender，FIELD_CYCLES/actCycleField）；Alt+↑/↓ 同级排序（saveStateNow→交换 children→refreshSeq→fullRender）、Alt+C 折叠、Alt+←/→ 跳父/首子、Alt+Shift+E/C 全部展开/折叠、Mod+S 保存（默认 off）；只在未编辑、无弹窗/设置面板时响应，输入法选字不触发；设置→快捷键 渲染自 `renderShortcutSettings()`，键表 `md_keys_json`，重复组合 Toast 警告。
- 正文保存快捷键（2026-12-18）：`modals.js` 中 `saveBodyNow()` 为标题栏按钮与正文框 `keydown` 共用；正文框 `Shift+Enter`（默认，设置键 `md_body_save_key`）保存，输入法选字不触发；设置项在 settings.js 的 `S.SETTINGS_SELECTS`（`settingsBodySaveKey`）。
- 正文保存按钮（2026-12-18）：`#saveBodyBtn` 在“正文（Markdown）”标题栏，图标 `assets/icon-save.png`，绑定在 `src/pages/main/modals.js`；点击先 `applyPanelBody()` 同步输入框到当前节点，再调用 `files.js` 的 `saveFile()`（与工具栏保存相同）。
- `applyFieldToNode(node, field, value)`：画布/TodoList 下拉统一入口（saveState、继承、重生成 nodeInfo、fullRender）；`applyPanelField(field, value)`、`applySelectorField(field, value)`：右侧输入/按钮。
- `resolveTextareaOwner(el)` + `bindMetadataTextarea(el)`：textarea 的 dataset.ownerId 防止切换节点后旧文本写入新节点；`onMetadataTextareaInput` / `normalizeMetadataTextarea` 解析首行标题、代码块字段、正文；`syncCodeBlockFieldsToNode` 兼容 requirement/feature/prompt 任意前缀。
- 暂存只在打开文件时 `applyAllTempSaves()`；保存成功 `clearTempAfterSave()`；`fullRender({skipTempSave:true})` 用于打开文件。旧 `syncPanelFromNodeLegacy` / `syncPanelToNodeLegacy` / `setupPanelEventsLegacy` 保留但无调用，B6 验证通过后删除。
- TodoList：`activeTodolistTab`、`showTodolistControls`、`todolistSortMode`、`filterTodolistNodes`、`sortTodolistNodes`、`renderActiveTodolist`；`#todolistControls` 排序/筛选控件；样式在 styles/main.css。
- 验证：见 [VCSOP-B阶段验证清单.md](./VCSOP-B阶段验证清单.md) 第 6 节 R-SYNC-01 到 R-SYNC-14（13 画布标题光标、14 元数据标题回归）；方案见 [VCSOP-节点同步问题分析与修复方案.md](./VCSOP-节点同步问题分析与修复方案.md)。

### UI 整改（2026-12-17 起）

- 右侧信息栏“正文（Markdown）”模块（`#nodeBodyModule`）默认展开（2026-12-18 起；`md_body_open` 默认开，用户显式关闭过则按设置折叠），标题栏 `#toggleBodyBtn` 展开/折叠；输入框上方只读信息行 `#bodyNodeInfo`（未选中节点时红色提示、textarea 只读且保存按钮不保存；选中节点显示 Title/Type/Status/Priority/Module，超长截断）；标题栏还有 `#saveBodyBtn`（调用 `saveFile()`）；“节点元数据”标题栏新增 `#toggleMetaBtn` 折叠/展开（位于复制、暂存、展开节点信息三个图标右侧）；多选时仍用 `style.display='none'` 隐藏。
- `hasFormatErrors()`：当前树有 `parseError` 或 `validateNodeV2` 不通过时返回 true；`openFileFromPicker`/新建按钮遇到它不弹“保存并备份”直接打开/新建，`saveFile`/`saveFileWithBackup` 入口拦截。
- 节点 meta 去掉 `tags`（parser.js `META_KEYS` 不再含它；旧文件中的 tags 读取时忽略、保存不写出）。模板库的 `promptTemplateTags` 是另一套概念，不受影响。
- Ctrl+ 组合键（Ctrl+O/S/Z/Y/Shift+Z/=/−）已移除，快捷键面板只列单键与 Shift+Enter；撤销/重做改用画布右下角 `#undoBtn`/`#redoBtn`。Ctrl+点击多选保留。
- Table 视图（table-viewer.html）：表头筛选框白底黑字，表头深灰底白字；表头文字被截断时鼠标悬停显示完整标题（`.vcsop-header-tip`），移开即隐藏。**2026-12-18 起只读**：所有行统一深色底（`#1e1e1e`）+ 亮色文字，ID 前后列无色差；无单元格编辑器、无“暂存”按钮；节点数据变化自动推送 `updateData`（300ms 防抖，保留筛选/滚动位置）；点击行不选中、不切换右侧信息栏。
- 设置面板（6C，2026-12-17）：`#settingsPanel` 移到主脚本之前，分七组（运行信息 / 保存与备份 / 备份恢复 / 显示 / 外观 / 行为 / 诊断）。自动保存间隔、备份数、备份恢复从 MD 日志面板迁入（保留原元素 id，`refreshBackupList()`、`bindBackupRestore()` 等 JS 不变）；日志面板只留状态、`#autoSaveToggleBtn` 同步暂停、日志列表。
- 新 localStorage 键：`md_font_size`、`md_theme`、`md_node_width`、`md_h_gap`、`md_v_gap`、`md_body_open`、`md_default_type`、`md_default_priority`、`md_body_save_key`（正文框保存快捷键：shift-enter / mod-enter / alt-enter / off）、`md_keys_json`（画布快捷键表：F2/Alt+Up/Alt+Down/Alt+C/Alt+Left/Alt+Right/Alt+Shift+E/Alt+Shift+C/Mod+S，off 关闭）、`md_ctrl_multi`；辅助函数 `readSetting()/writeSetting()`、`applyFontSize()`、`applyTheme()`、`applyBodyDefault()`、`applyLayoutFromSettings()`、`syncSettingsExtraUI()`、`initSettingsExtra()`（DOMContentLoaded 绑定）。默认值与旧行为一致，不写 todo/prompt 数据。
- 节点宽度/间距：`NODE_W/H_GAP/V_GAP` 仍是闭包 `var`，`window.vcsopLayout.set({nodeW,hGap,vGap})` 修改后 `fullRender()` 重新布局；`js/config.js` 的 CONFIG 只是默认值参考，不随设置变化。
- 字体大小：`body.vcsop-font-12` / `vcsop-font-14` 覆盖右侧信息栏与设置面板字号（main.css 末尾）；亮色主题：`styles/light-theme.css` 的 `body.vcsop-light`（试验，iframe 子页面仍深色）。
- `server.js`：`logLevel` 改为 `let`，启动时 `applyDebugLogFromConfig()` 读 `config.json` 的 `debugLog`（环境变量优先）；新增 `POST /api/config/debug`（只接受布尔 `debugLog`，`writeAtomic` 写回 `config.json` 并保留其他键）；`/api/config` 返回 `debugLog`（布尔）与 `logLevel`。详见 README「设置面板（6C）」。

## 全局变量说明

```javascript
// 布局参数（index.html 第340-344行，或 js/config.js）
var NODE_W = 130;    // 节点默认宽度
var H_GAP = 60;      // 水平间距
var V_GAP = 16;      // 垂直间距
var EST_H = 58;      // 估计高度

// 画布状态
var scale = 1;       // 缩放比例
var panX = 0;        // 水平平移
var panY = 0;        // 垂直平移

// 节点状态
var data = null;     // 树形数据
var selectedId = null;      // 单选节点ID
var selectedIds = new Set(); // 多选节点ID集合

// 文件状态
var currentFileName = null; // 当前文件名
var autoSaveInterval = null; // 自动保存定时器
```

## 配置文件说明

`js/config.js` 包含所有可配置参数的定义，可作为配置参考。
当前配置值已内联到 index.html 中，修改时请注意两边同步。

`config.json` 是运行时配置文件：
- `debugLog`: 调试日志开关（boolean）；环境变量 `MD2MIND_LOG_LEVEL` 优先；设置面板「诊断」可切换（`POST /api/config/debug`）

## 开发指南

### 添加新功能
1. 在对应模块区域添加函数
   - D1/D2 起主页面：在 `src/pages/main/` 对应模块添加函数并 `export`；共享状态字段加在 `state.js` 的 `S` 对象；`index.html` 不再放脚本
- D3 起其余 4 页同理：代码在 `src/pages/<页面>/`，HTML 只放模块入口；页面内状态放该页 `state.js`（或 `index.js` 的 `state`），跨页共享的放 `src/core/`
2. 如需 UI，在 HTML 对应区域添加元素
3. 如需样式，在 CSS 对应区域添加规则
4. 更新本文件索引

### 修改布局参数
修改 `state.js` 中的 `S.NODE_W / S.H_GAP / S.V_GAP`（默认值同时在 `src/core/config.js`；D1/D2 前为 index.html 第 340-344 行的全局变量）：
```javascript
var NODE_W = 130;  // 节点宽度
var H_GAP = 60;    // 水平间距
var V_GAP = 16;    // 垂直间距
```

### VS Code 插件相关
- **修改模板存储路径**：`hosts/server.js` 中 `PROMPT_DIR`（= `<数据根>/library`；`PROMPT_TEMPLATE_DIR` 已不存在，模板按 general/rules/llm-instructions/snippets 子目录存放）
- **修改备份保留数量**：`hosts/server.js` 中 `maxBackups`（默认 50，与 MD 备份共用）
- **修改日志位置/轮转**：`hosts/server.js` 中 `LOG_DIR`（`<数据根>/logs`，随 `configureWorkDir` 重置）、`LOG_MAX_BYTES`（5MB）、`LOG_KEEP`（5）；日志函数 `logInfo/logWarn/logError/logDebug`（2026-12-27 起异步批量写）与 `readLogTail/rotateLogIfNeeded`；前端 `clientLog()` 在 `src/core/logger.js`
- **修改配置/库文件名**：`hosts/server.js` 中 `PROMPT_CONFIG_PATH` / `PROMPT_LIBRARY_PATH`
- **修改模板卡片样式**：`styles/prompt-library.css` 中 `.template-card`
- **修改弹窗表单字段**：`src/pages/prompt-library/modal.js`（`#importModal`）
- **修改 Activity Bar 图标**：`package.json` 中 `viewsContainers`
- **修改默认模板释放逻辑**：`seeds/`（只读种子）→ 启动时 `hosts/server.js` 补齐缺失文件并记入 `vcsop/seed.json`，不覆盖已有文件（旧 `ensurePromptDefaults()` 已移除）

### Obsidian 插件相关
- **修改数据目录默认值**：`hosts/obsidian/main.js` 中 `loadSettings()` 的默认 `dataDir`（网页端 plab vault 默认见 L-5：`md2mind.plabVaultDir`，留空不改 `plab.json`）
- **修改 Ribbon 图标**：`hosts/obsidian/main.js` 中 `addRibbonIcon()` 第一个参数
- **修改视图类型 ID**：`hosts/obsidian/main.js` 中 `VIEW_TYPE` 常量
- **修改 manifest**：`hosts/obsidian/manifest.json` 中 `id` / `name`（`version` 由 `package.json` 构建时同步）
- **修改 iframe 样式**：`hosts/obsidian/styles.css` 中 `.vibecodingsop-view iframe`
- **默认模板**：同 VS Code，由 `seeds/` 补齐（2026-12-24 起）
- **构建插件**：`npm run build:obsidian`（= `node scripts/build-release.js --obsidian-only`，先构建前端）
- **构建并安装**：`node scripts/build-release.js --install=<Vault>\.obsidian\plugins\vibecodingsop`（Windows PowerShell 见 README「常用命令」）

### 修改面板宽度
修改 CSS 第127-200行的面板样式：
```css
.md-panel { width: 40%; }
.node-info-panel { width: 40%; }
```

## 测试清单

### 核心功能
- [ ] 思维导图：添加/删除/拖拽节点
- [ ] 思维导图：展开/折叠
- [ ] 思维导图：框选多节点
- [ ] 布局：对齐布局/重新布局
- [ ] 节点信息栏：编辑/暂存
- [ ] Markdown 面板：预览/目录/保存（编辑入口已移除，2026-12-18）
- [ ] 节点信息面板：编辑/预览/暂存
- [ ] 文件：打开/保存/自动保存
- [ ] 撤销/重做

### VS Code 插件
- [ ] 插件安装后 Activity Bar 出现图标
- [ ] 点击图标启动 HTTP Server
- [ ] 首次启动自动复制默认 Prompt 模板到工作目录
- [ ] 工作目录切换功能正常
- [ ] iframe 正确加载本地服务

### Obsidian 插件
- [ ] 插件安装后 Ribbon 出现图标（git-branch 图标）
- [ ] 点击图标启动 HTTP Server，WorkspaceLeaf 中嵌入 iframe
- [ ] 首次启动自动复制默认 Prompt 模板到 Vault/EdPau3/
- [ ] 设置面板可修改数据目录（默认 `EdPau3`）
- [ ] 数据目录修改后重启插件生效
- [ ] iframe 中 postMessage 通信正常（prompt-optimization ↔ index.html）
- [ ] manifest.json 中 `isDesktopOnly: true` 阻止移动端加载

### Prompt Library
- [ ] Library Tab：iframe 正确加载 prompt-library.html
- [ ] 分组展示：按 PromptType 分组，默认折叠
- [ ] 收藏置顶：收藏模板在分组内优先显示
- [ ] 禁用隐藏：Enabled=false 的模板不显示
- [ ] 导入流程：打开 MD 文件 → 填写元数据 → 保存入库
- [ ] 编辑流程：点击编辑按钮 → 修改元数据 → 保存
- [ ] 自动备份：保存前自动备份到 `<数据目录>/vcsop/backups/library/`
- [ ] ID 生成：新模板 ID 正确累加
- [ ] 文件名：格式为 `标题-版本-日期.md`

### Builder 功能
- [ ] Builder-md / Builder-json 点击后生成文件
- 生成的文件引用自动追加到节点 journal 数组（C1：不再写入正文）
- [ ] 多次点击 Builder 正确追加多条引用
- [ ] 节点正文不会被覆盖

### 面板交互
- [ ] 工具栏按钮：所有按钮可点击
- [ ] 面板滑出：思维导图右移
- [ ] 面板关闭：思维导图恢复

## 核心函数依赖关系图

```
用户操作
    │
    ├─► addChild() ─► saveState() + createNode() + generateMetadata() + fullRender()
    │
    ├─► doDelete() ─► saveState() + removeChild() + fullRender() + syncPanelFromNode()
    │
    ├─► fullRender() ─► renderNodes() + renderConnections() + updateTransform()
    │       │
    │       └─► renderNodes() ─► layoutNodeVariableWidth() + createNodeEl()
    │
    ├─► parseMD() ─► buildParentMap() + createNode() + fullRender()
    │
    ├─► exportMD() ─► buildMarkdown()
    │
    ├─► selectNode() ─► syncPanelFromNode() + updateBasicInfo()
    │
    └─► updateNodeJournal() ─► update node.aiTaskJournal + node.request ─► syncPanelFromNode(true)
```

## 全局变量说明

| 变量名 | 类型 | 用途 | 读写 |
|--------|------|------|------|
| `data` | Object | 树形数据根节点 | 读写 |
| `selectedId` | String | 当前选中节点ID | 读写 |
| `selectedIds` | Set | 多选节点ID集合 | 读写 |
| `panX, panY` | Number | 画布平移量 | 读写 |
| `scale` | Number | 画布缩放比例 | 读写 |
| `history` | Array | 撤销历史栈 | 读写 |
| `currentFileName` | String | 当前文件名 | 读写 |
| `currentServer` | Object | VS Code 模式下运行的 HTTP Server 实例 | 只读（extension.js） |
| `currentWorkDir` | String | VS Code 模式下当前工作目录 | 只读（extension.js） |
| `window.__vcsopLogPaths` | Object | 设置面板从 `/api/config` 读到的 `{dir,server,client}` 日志路径 | 只读（index.html） |

## 日志（方案 A：双文件，2026-12-17 起）

| 模块 | 函数 | 职责 |
|---|---|---|
| server.js 日志核心 | `writeLogLine(stream, level, msg, data)` / `rotateLogIfNeeded(file)` / `readLogTail(stream, lines)` / `logPath(stream)` | JSON Lines 写入 `<WORK_DIR>/logs/server.log|client.log`；5MB 轮转保留 5 份；写失败忽略；`LOG_DIR` 在 `configureWorkDir()` 中重置 |
| server.js 日志级别 | `logDebug/logInfo/logWarn/logError` | 控制台 + 文件；debug 仅 `logLevel==='debug'`；info/warn/error 始终写文件；`res.on('finish')` 记录非 GET API 与 4xx/5xx |
| 日志接口 | `POST /api/log`（≤64KB，204/400/413）、`GET /api/log/tail?stream=server|client&lines=200`（≤500 行） | 前端上报与查看 |
| 前端上报 | `clientLog(level,msg,data)`（sendBeacon/fetch keepalive）、`showLogViewer(stream)`、`copyTextToClipboard(text)` | 解析/保存/API/Builder/设置变更/未捕获异常只记摘要，不记正文 |
| 设置面板 | `loadSettings()` 写 `#settingsLogDir`；按钮 `settingsCopyLogDirBtn`/`settingsViewServerLogBtn`/`settingsViewClientLogBtn` | 显示路径、复制、查看最近 200 行 |

- 忽略名单：`.gitignore`（已有 `logs/`）、VS Code `package.json.files` 运行时白名单、`scripts/build-obsidian.js` 与 `vite.config.mjs` 的 `SKIP` 含 `logs`；不再使用 `.vscodeignore`。
- 行为设置修正：`md_default_type`/`md_default_priority` 留空=跟随父节点；`createNode()` 顺序为“设置固定值 → 继承父节点 → R/2️⃣”。
- 自动测试：`test/server.test.js` 新增 LOG 3 项、离线用例 1 项（favicon 200、main.css 无外部字体），预期基线 75 项。

- 2026-12-18：左侧工具栏“节点信息”按钮及对应左侧滑出面板（nodeInfoPanel/JSON 编辑/预览/目录/暂存）已删除；md.js 中 updateNodeInfoPanelContent/updateNodeInfoPreview/generateNodeInfoToc 一并移除。右侧“节点元数据”区域的“节点信息全文/扩展编辑”保留。

### Markdown 面板（2026-12-18）
- 只读：预览 / 日志 / 下载（当前 md 文件到本机）；已移除编辑 tab、下载暂存、暂存按钮及 `vcsop.temp.md.*` 键（节点暂存仍保留）。
- 设置 → 查看日志显示本机时区时间（日志文件为 UTC ISO）。

### 设置面板分页与快捷键（2026-12-18）
- 设置面板顶部“常规 / 日志”分页；日志页含当前文件/选择文件、Prompt 路径、自动保存状态与同步暂停、同步日志列表（`logs.js` showSettingsTab）；Markdown 面板“日志”tab 已移除。
- 快捷键表 `ACTIONS` 新增 `focusBody`（默认 Alt+B，`shortcuts.js` actFocusBody：打开信息栏、展开正文、聚焦并置光标末尾）。
