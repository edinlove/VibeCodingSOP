# C1 数据格式 v2 执行计划

日期：2026-12-17。状态：待验证（已编码）；B 阶段用户已确认完成，C1 尚未执行 Mac 自动测试、构建与 UI 验证。

> **实施方法：** 沿用用户已确认的直接执行方式，集中实现 C1，再交付 Mac 集中验证；不引入新依赖或新技术路线。

**目标：** 把节点标题、结构化字段、正文和 journal 分离，解析/保存/导出共用一套 v2 序列化逻辑，避免正文污染和数据丢失。

**架构：** 新增无浏览器依赖的 `js/parser.js`，C1 用经典脚本兼容的 UMD 形式（`window.VCSOPParser` + CommonJS 导出），供现有页面和 Node 测试共用。D1 再接 ES module 适配，不在 C1 引入半迁移的加载方式。

**技术栈：** 原生 JavaScript、Node 内置 `node:test`/`assert`；现有 Vite 8.4.4，不新增依赖。

**Spec：** [任务明细 C1](./VCSOP-开发计划-任务明细.md#c1-数据格式-v2d-10)；[开发计划](./VCSOP-审查总览与整改清单.md)；[回归清单 R-FMT](./VCSOP-回归测试清单.md#4-数据格式-v2g)。

## 全局约束

- F1A（ES modules + Vite，不用框架）、F2A（全部页面统一模块化）不变；C1 不开始 D1/D2。
- Q6B：不兼容旧格式、不迁移旧 journal/nodeInfo；测试项目无旧数据需要维护。
- 保持 B6 单一字段真源、画布标题光标、中文输入法、节点元数据首行改标题的交互不倒退。
- 所有输出、日志、测试临时目录只写项目根 `./tmp/`，不写系统 `/tmp`；本机未运行 Node/Mac/浏览器验证。
- 不替用户执行 Git 提交、依赖安装、插件发布；不修改用户 todo/prompt 数据。

## Review Focus

1. 正文代码围栏中的 `#`/```/~~~ 不能被当成节点；闭合围栏长度和缩进要一致。
2. 缺少 vcsop 元数据、坏 JSON、重复 uuid、标题不一致必须保留原文并可诊断，保存不得静默截断。
3. journal 追加只改元数据，不改正文；`***` 是正文，不再是分隔符。
4. 元数据框不得把旧节点文本写入新节点；暂存只按 uuid 合并，禁止用旧 v1 全文覆盖新字段。
5. 保存与导出必须是同一序列化逻辑，根标题改名/清理暂存/自动保存不能回退。

## 格式补充决定（相对旧 C1 摘要）

- 新增 `meta.type: "R" | "F" | "P"`，默认 R。旧摘要未列此字段，但现有 UI 必须保留 Type。
- `meta.priority` 沿用当前 emoji（默认 `2️⃣`），`status` 沿用 N/O/D/U/C；`mainline` 默认 🟢，`estDays` 为字符串，`created` 为 YYYY-MM-DD，`tags` 为字符串数组（2026-12-17 移除 tags，旧文件读取时忽略、保存不写出）。
- `title` 以 JSON 为准，正文 `body` 不再参与元数据代码块扫描；节点 `request` 只作运行时正文别名。
- 根标题渲染 `# Title`；子节点按树深度使用 `##` 到 `######`。深度超过 6 级拒绝保存并提示，不能截断层级。
- 缺 id 可生成并警告；重复 id 可重新生成并警告；坏 JSON/缺元数据保留 `parseError/raw`，禁止保存原样坏节点。
- 元数据 textarea 改为当前节点 v2 JSON 的只读视图；Title/Module/Created/EstDays、Priority/Status/Mainline/Type 仍是编辑入口。暂存按钮保留，保存的是字段快照/整篇 MD，不是 nodeInfo 文本。
- （2026-12-18 调整）正文可以包含裸 ATX 标题：只有“标题行后紧跟 `vcsop` 块”才是节点，正文标题原样保留；保留的 `vcsop` 围栏仍需放进代码围栏。表格、列表、引用块、`***` 不必加围栏。

## 文件与接口

| 文件 | 职责 |
|---|---|
| 新增 `js/parser.js` | 纯解析/校验/规范化/序列化；无 DOM/localStorage/fetch |
| 新增 `test/parser.test.js` | 格式、围栏、异常、journal、幂等、NFC/LF、中文/emoji/超长正文 |
| 修改 `index.html` | parseMD/exportMD/createNode/字段视图/journal/暂存/保存入口对接 parser；移除 nodeInfo 反向解析 |
| 修改 `prompt-optimization.html` | Builder 使用结构化字段，journal 追加接口改为 v2；iframe 消息类型不变 |
| 修改 `package.json` | `npm test` 增加 parser 测试，不新增依赖 |
| 修改 `README.md`、`AGENTS.md`、任务计划/回归记录 | 格式、只读 JSON 视图、命令和验证状态 |

精确接口：

- `VCSOPParser.parseDocument(text, options?) -> { root, warnings }`；`options.generateId()` 可注入测试 uuid；不写盘。
- `VCSOPParser.serializeDocument(root, options?) -> string`；无效/解析错误树抛带中文原因的 Error；缺 id 时可注入生成器。
- `VCSOPParser.serializeNodeV2(node) -> string`；供只读 JSON 视图。
- `VCSOPParser.normalizeNodeV2(input) -> { node, warnings }`；规范化字段，不保留 nodeInfo。
- `VCSOPParser.validateNodeV2(node) -> { ok, errors, warnings }`；保存前可诊断。
- `VCSOPParser.addJournal(node, ref) -> node`；幂等追加相对引用，不碰正文。
- `VCSOPParser.appendJournal(md, refs) -> string`；供迁移/Builder 的文本级追加，仅改 v2 块，正文不变。

## Task 1：先锁定 v2 格式与测试

- [x] 编写 `test/parser.test.js`：普通多级文档、缺 id、JSON title 优先、type/meta 规范化、坏 JSON、缺块、空正文、中文 emoji、超长正文、`***`、嵌套列表/表格原样、代码围栏中 #/标题、~ 围栏、未闭合围栏、级别跳变、重复 id、深度溢出、journal 去重、幂等、NFD→NFC、CRLF→LF、单尾换行。
- [x] 更新 `package.json` test 命令包含新文件；未执行前仅写“已编码待 Mac 验证”。
- [x] 实现纯 parser，保证代码围栏、元数据定位、节点 section 边界、错误原文保护。
- [x] 保存前无效树拒绝序列化；重复/缺失 id 用警告并修复，不静默丢正文。

## Task 2：现有页面接入

- [x] `createNode` 统一结构化字段，id=uuid，body/request 与 journal[]；nodeInfo 不再作为真源。
- [x] `parseMD` 改为 parser 结果 + DOM 临时字段（seq/collapsed/布局位置）装配；同文件 uuid 合并，标题以 v2 JSON 为准；重复 id 修复。
- [x] `exportMD` 直接调用 serializeDocument；保存/Builder/自动保存使用相同结果；整树错误阻止所有保存入口，MD 面板保留原文供修复。
- [x] 字段同步不再解析 nodeInfo；JSON textarea 只读刷新；复制元数据复制该 JSON；右侧独立正文 textarea 只写 body。
- [x] 暂存兼容：只合并严格合法的 v2 节点 id/body/meta/journal，按 uuid 归属，不把 stale nodeInfo/raw 写回；旧暂存按 Q6B 清理。
- [x] journal 追加/展示/点击路径处理只改 journal[]，不追加正文；不改 `***`；坏树拒绝追加。
- [x] Builder 不依赖 nodeInfo 拼接，保留选中顺序、模板筛选、markdown/json 输出、消息类型；输出为 vcsop-builder 数据包。

## Task 3：自动与 Mac 集中验证

- [ ] 更新 C1 验证记录、README/AGENTS、进度看板；记录实际未执行项。
- [ ] Mac 运行 parser 测试与全量 `npm test`；日志写 `./tmp/vcsop-c1-test.log`。
- [ ] `npm run build` 验证五页 Vite 构建，再运行 VS Code/Obsidian 打包（不自行提交/发布）。
- [ ] 按 R-FMT-01～08 与 R-SYNC-01～14 验证；重点 B6 光标、标题编辑、字段同步、TodoList 不回退。
- [ ] 若失败，反馈节点原文、期望/实际、完整 Console 和测试日志，再修复；不把未运行项写成通过。

## 当前实施记录（供下一次会话继续）

> 以下行号与完成状态为早期快照；最新实施状态见文末“实施续记”，以函数名定位，不能按早期行号判断已完成项。

已完成第一版 `js/parser.js`（UMD，无 DOM/Node 依赖）与 `test/parser.test.js`（20 个用例组），尚未运行测试。关键接入点已定位：

- `index.html` 的 `createNode()` 当前约 816 行，`generateMetadata()` 约 963 行，`refreshMetadata()` 约 1013 行；正文 `request` 由结构化字段派生。
- `parseMD()` 约 2536 行、`exportMD()` 约 2765 行；`saveFile()` 约 3447、`saveFileWithBackup()` 约 3190 均调用 exportMD。
- `refreshNodeViews()` 约 2029 行，统一刷新画布/字段/三个 textarea；保留 skipCanvasTitle 和聚焦不回写，不能再反向解析文本。
- `resolveTextareaOwner()` 约 2216、`bindMetadataTextarea()` 约 2254；C1 改为 JSON 只读视图，保留 ownerId，首行标题编辑入口迁到节点结构化视图（右侧标题保持可编辑）。
- `updateNodeJournal()` 约 2118 行仍写 journal 字符串 + aiTaskJournal 逗号串 + request 正文，必须替换为 `journal.push(relativePath)`；`formatJournalDisplay()` 约 2113 必须支持数组。
- 暂存写入 `doAutoTempSave()` 约 926、`tempSaveAllNodes()` 约 941 仍保存 nodeInfo 文本；`applyAllTempSaves()` 约 6899 反向解析旧文本，必须改为 v2 节点 JSON 快照并按 uuid 合并 body/meta/journal。
- `prompt-optimization.html` 的 `extractPromptContent(node.meta)` 把 node.meta 当 Markdown 文本；`sendUpdateJournal()` 约 1219 发送 `../prompt/.historylog/...`；父页面消息链约 6517，改为规范化相对工作目录路径 `prompt/.historylog/...`，不改变消息类型。
- `serializeTreeForOptimization()` 约 6476 将 nodeInfo 当 meta 文本，需改为真实 v2 JSON；保留现有节点字段和顺序。

规格与 UI 的收敛：JSON 核心字段顺序严格为 schema/id/title/meta/journal/body；Type R/F/P 额外存于 meta.type（现有 UI 无法丢 Type）。正文只在围栏外；围栏原样保留，不丢代码块。编辑中的首行改标题由结构化节点字段承载，不恢复旧 nodeInfo 文本解析。内部 runtime `meta` 使用 v2 JSON 字符串兼容 B6，外部 v2 JSON 使用 meta 对象。

当前环境只有 workflow 只读审阅服务（可 run），没有可写代码子代理；之前提到的并行审阅未实际启动。全部写入仅项目根，未运行 Node/npm/浏览器，不声称验证通过。

## 2026-12-17 13:54 实施续记

- `index.html` 已引入 `js/parser.js`，createNode/generateMetadata/parseMD/exportMD/新建文件模板全部使用 v2；node.meta/nodeInfo 是派生 JSON 只读视图，结构化节点字段为唯一真源。
- 三个元数据 textarea 及节点全文弹窗只读，失焦/聚焦只刷新，不解析回字段。为保持原正文编辑功能，右侧新增 `nodeBodyTextarea`，只写 `node.body/request`，输入不重绘画布、不跳光标；多选隐藏。
- 暂存已改为 `{schema:2,node:<v2 object>,time}`，恢复按 uuid 严格合并 body/meta/journal；不读取旧 text。journal 追加只改数组，引用 `prompt/.historylog/<file>`。
- Optimization 接收 v2 JSON 元数据；正文展示读 request/body，保留空行；Builder-md 在顶层 vcsop 围栏中附 `schema:2,kind:'vcsop-builder'` 数据包，Builder-json 输出该包（nodes/templates/workspace），已删除旧 markdownToJson 函数。该包不是可直接当作 todo 节点文档的单根树。
- Markdown 预览预处理改为围栏扫描，只折叠合法 schema2 vcsop，不误吃正文代码。
- `scripts/vcsop-data.js` 复用 parser.scanMetadataBlocks，doctor/rewriteTodoText/collectRefs 跳过正文内嵌套 vcsop；旧 AITaskJournal 引用仅兼容扫描围栏外行。
- 已静态修复：normalizeNodeV2 子节点包装对象未解包；stale meta JSON 覆盖结构化字段；原文错误保留完整 CRLF/BOM除外的原文；封闭式 ATX 标题；journal 追加严格校验。
- 当前 parser.test.js 共 27 个 test()（原先20组），另 server21/vcsop-data16；全量预计64项，必须以Mac日志为准，勿写成已验证。
- 本 Windows 无 Node/npm（Get-Command未返回），未执行任何自动测试/构建。下一步：文档同步、验证清单、自查；不得宣称通过。

### 最后一轮静态审查修正（2026-12-17 14:01）

严格校验覆盖运行时 meta/legacy aiTaskJournal、大小写重复 UUID、NFC 原文与 CRLF 保存；根节点及任意子节点坏格式均保留完整原始源（BOM 除外）。解析生成的 UUID 统一小写并检测碰撞，缺 id 由唯一生成器修复；序列化后再次严格校验，不写出重复 id。MD 面板原始全文只用于错误诊断和手动修复，坏树导出、保存、自动保存、窗口隐藏保存与 journal 追加全部阻止。B6 画布标题单行清洗保留，正文独立输入不重建画布，不改变光标。

### 2026-12-17 14:28 首轮 Mac 实跑与修复

Mac 首轮 `npm test` 实际为 69 项（37 通过、32 失败），不是此前“预计 64 项”。失败分布：parser 29（全部因 `normalizeNodeV2` 与 `serializeNodeV2` 相互递归而卡死）、vcsop-data 4（围栏内旧 `AITaskJournal::` 未重写、doctor 对 `../prompt` 路径报 invalid-v2）、parser 若干断言问题。修复内容：`metaFromNode/fileView/viewString` 打破递归；`root.parseError` 用数组判断；深度改为 `> 5`；`pick()` 对未知/非字符串字段严格报错；`journal` 为 `null` 时回退 `aiTaskJournal` 校验；围栏内出现新 `vcsop` 起始行报“未闭合”；测试按 `JSON.parse(r.meta).meta.type` 断言；vcsop-data 的 `rewriteTodoText/collectRefs/doctor` 同步修复。修复后尚未实跑，以 Mac 复测日志为准。

迁移 doctor 已接共享 `validateNodeV2`，非法 meta、journal、UUID 和正文结构记为 error；所有 vcsop 文本扫描复用围栏扫描器。README 已同步 v2、Builder 数据包、右侧正文入口、测试命令与真实待验证状态。最新验证步骤集中在 [C1 格式 v2 验证清单](./VCSOP-C1格式v2验证清单.md)。
