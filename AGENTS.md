# AGENTS.md — 现行工作规则

> 接手先读本文件与 [维护入口](docs/MAINTENANCE.md)。本轮之前的 AGENTS 已逐字复制到 [历史原文](docs/history/agents-original.md)，含 254859 B 原文及 SHA256，旧批次计划、临时结论、命令不再自动具有现行效力。历史索引见 [HISTORY.md](docs/HISTORY.md)。

## 权限边界

- 当前为 1.0 本地项目，用户维护版本；无指令不升版本、不改用户数据、不提交、不发布、不推送。
- 文档维护 P-D0、P-DA、P-DB 与 T0/T1 按授权完成。**T2 于 2026-12-30 完成隔离全量重验：42 个测试文件 478/478 通过、退出码 0。**原 202 项候选逐项哈希匹配；按既有授权条件先同卷暂存、复核后永久删除全部 202 项（147,222 文件、8,509,354,868 B）。此前因 `EPERM` 保留的 `tmp/chrome-d14-1798436024258` 在用户 2026-12-30 明确追加授权后，仅尝试一次并成功处置；没有停止进程或扩大路径。首次尝试的 51 项均已回滚、永久删除 0。详细报告和全量证据见[维护入口](docs/MAINTENANCE.md#2026-12-30-当前结果t2-全量重验条件清理与-t5-边界)。
- T3 只按用户 2026-12-29 的精确授权永久删除 `vcsop/backups/testdata/`；T4 的忽略规则、资产检查修复和只读核验已完成。T5 工具/KaTeX MIT/OFL 许可验证完成；审计另修复归档白名单仅校验路径、不校验源对象类型的 Bug：计划校验及 apply 都要求普通文件，元数据比较纳入对象类型，并有目录/执行期间类型变化回归。定向测试 25/25、T2全量 478/478、资产 232 项通过。用户确认 T5 清理后，已将 36 份历史文档（823,228 B）从项目根可逆移动到 `docs/archive/2026-12-pre-1.0/original/`，并在 `D:\github-code\_backup\raw-evidence\t5-cleanup-20261230T0943\original\` 留存逐字外部备份；永久删除 0。T5 清单为 [`manifest.json`](docs/archive/2026-12-30-t5-cleanup/manifest.json)，过程和验证见[维护入口](docs/MAINTENANCE.md#2026-12-30-t5-授权清理与交接)。修复新归档副本内链20处、现行/延期文档入链27处，最终复核47处修复目标均存在；旧T1归档引用8处及 `docs/history/` 引用27处为保留原文未改。新归档副本另有6条指向缺失旧临时日志/截图的历史引用，没有猜测替代目标，详见最终完整性审计。T0冻结计划4,036项全 `keep` 仍未触碰，不用其候选代替本次精确范围。更新后的归档件不适合用移动journal旧哈希盲目自动回滚；恢复须逐项核对外部备份SHA256。旧v1目录journal拒绝自动回滚，报告/journal跨文件更新非事务性。
- 用户已要求其余所有原定开发计划暂缓/延期，执行时间待后续通知。路线、原顺序/优先级标注及对应计划链接统一见[维护入口“暂缓/延期开发路线”](docs/MAINTENANCE.md#暂缓延期开发路线执行时间待用户后续通知)；不因旧计划勾选自行启动。Slide 新架构暂缓；长 c 多段合并待决策；Ollama 为待开发灰卡。DeckScript 预览手风琴、拖拽比例、放大时大模型区 60% 三项已确认永久取消，不恢复。WMI 命令行查询被拒、14 个 `Code.exe` 用途未知；遇锁定、reparse、元数据变化或校验失败时跳过并记录，不停止进程，也不扩大数据路径。
- 14729 由用户管理，测试用独立端口和数据根；没有并发进程检查不要重写共享 dist，不用 Stop-Process 打断用户服务。
- 2026-12-31 用户明确要求“该文件列出来的问题，程度为高和中的，都处理，立即执行。”原始[归档审计](docs/ARCHIVE-CLEANUP-AUDIT.md) A-01～A-06 **全部处理完成**：现行状态收敛与互斥门禁、47份统一原件恢复索引、只读恢复预检、完整隔离源码/依赖检出、统一字节口径、运行日志完整身份。A-07/A-08低等级不扩大处理。当前状态以[维护入口本轮记录](docs/MAINTENANCE.md#2026-12-31-归档审计高等级与中等级修复)为准；定稿前最终 `scripts.test` 为 **44文件502/502、失败0、退出码0**，日志 SHA256 `FE9D34D57D9C811ACC99E56D6A41CEE0593733FCF719008F8436105EC772BFB3`；[最终运行身份与源码/恢复核验](tmp/archive-audit-final-validation-20261231.json)和完整[源码快照](tmp/archive-audit-final-full-source-20261231.json)留存，初始日志哈希不冒充最终日志。索引/恢复流程只读，不执行恢复或最终删除；T1原件在项目tmp，T5原件在外部备份；不以链接修复归档件或旧journal推断逐字原件，源路径存在时预检保持未就绪，不覆盖。


## 数据安全

- 用户数据根是 `<数据目录>/vcsop/`，三端一致。宿主显式 workDir 已是数据根，不追加 vcsop；测试 `MD2MIND_WORK_DIR` 写实际根，不写 `夹具/vcsop`。
- plab 唯一来源是 `<数据根>/plab/plab.json`；用户选择的文件夹就是 vault，原样使用，不追加 `vcsop/plab-vault`。跨系统路径拒绝且不覆盖有效配置。
- 场景默认 + 本次覆盖是唯一单次提示词改写入口；编辑只差分提交、服务端合并白名单，不静默拆标点/trim/截短/去重/覆盖未提交字段。种子原样，已有用户文件不覆盖。
- API Key 只在 `<数据根>/api/accounts.json`，不复制到 Git、日志、截图、提示词、文档或包；调试输出删 headers/token。
- 写入成功不等于生成完整。截断/失败 c 只能保留草稿、重试或导出草稿；不能保存正式 c/HTML，不能无模型拼接补齐。完整 done、未截断、UTF-8 字节全文一致才允许正式保存。
- 任务草稿 `deckscript/history/c-tasks/` 与正式 `history/c/<runId>/` 分开；HistoryLog 与 DeckScript 生成记录路径分开。停止/失败/中断保留草稿，不按目录名批量删。
- 真实数据只在明确授权后处理；恢复/迁移先备份数据根含 seed.json，并记录来源、哈希和恢复方式。Obsidian 原有数据目录输入、浏览、保存、恢复默认、启动控制保留。

## 版本与缓存

- `package.json.version` 是唯一用户维护源，Obsidian manifest 必须一致。T0 历史快照曾记录源码 `1.0.56`、manifest `1.0.55`；T4 21:49 左右只读核验源码与 manifest 均为 `1.0.56`。随后最终审计观察到工作区 `package.json` 与 manifest 均为未提交 `1.0.57`，来源无法由当前证据判定；本轮没有修改这两个版本字段。VS Code 源原生标题/安装版本枚举仍为 `1.0.44`，打包产物可能同步；不手改枚举、不以旧源标题判断当前安装包。
- 最终审计只读核验现存 `release/vibecodingsop-1.0.57.vsix` 内版本/安装枚举为 `1.0.57`、标题 `VibeCodingSOP 1.0.57 [B20261229T135253317Z]`，406 ZIP 条目、14,216,887 B，SHA256 `35DC3ED1196ABAC6D9724521EB2444982F1A2D00A94E4CA1FB59948D81976C63`；VSIX 与 Obsidian 目录资产检查均通过。仅只读核验，不安装或发布；来源无法判定，不把包的出现归因于本轮。T4 初始的 1.0.56 核验保留为时间点证据。P-DB 核验的 1.0.45 包是历史证据，不冒称当前包。`release/vibecodingsop/` 是 Obsidian 完整目录；`release/vibecodingsop.zip` 是旧 Obsidian 形式，不是 VSIX。
- 改 `js/parser.js`、`js/deck-framework.js`、`js/framework-instantiate.js`、`assets/marked.min.js` 或页面引用的 `styles/*.css`，同步所有页面 `?v=` 与测试。`js/deck-html.js` 仅服务端 require，改后重启服务，不需要页面版本标记。
- `npm run build` 只前端构建；`build:vscode/obsidian` 只对应包；`build:release` 双端正式包。不要用 `npm run package` 代正式打包。`package-lock.json` 1.0.10 是元数据审计项，未经授权不升级依赖。
- Mac 选择目录原样且不追加后缀问题仍未获用户实机验收；Windows 自动测试不能写成 Mac 已通过。
- 2026-12-31 当前只读核验：用户维护源码/manifest 为 `1.0.58`；既有 `release/vibecodingsop-1.0.58.vsix` 内版本/标题/安装枚举均为 `1.0.58`，标题 `VibeCodingSOP 1.0.58 [B20261230T091258585Z]`，408 ZIP 条目（406 extension 文件）、14,220,218 B，SHA256 `8B024F8C25ED49FB16D2731C6757E76F87472BC4F24684022D71A5157D85F62A`。该包不含本轮新增 PKU 红流式资产；没有重打包、安装或发布。刷新测试基线前，1.0.57 快照已逐字保存在 `tmp/docs-baseline-historical-1.0.57-20261231.json`。

## 验证与证据

- 全量测试用 `package.json.scripts.test` 参数；新增文档测试也加入该入口。日志写 tmp，不在系统临时目录制造项目证据。UTF-16LE BOM 用 `TextDecoder('utf-16le')` 解码；核对 `ℹ pass/fail` 和进程退出码，不按乱码判失败。
- 正式批次用 `node scripts/run-test-evidence.js` 以参数数组采集：退出并关闭日志后的实际 `logSha256/logBytes` 才是校验身份；`inputsBefore` 只表示运行前镜像，不能当作当前日志哈希。隔离完整检出须逐字保留全部工作区字节（历史CRLF不可用Git HEAD的LF归一检出代替），记录HEAD、源码覆盖指纹、依赖树身份和日志身份；Git把CRLF显示成M不代表产品文件漂移。A-01～A-06证据及本轮修复见[维护入口](docs/MAINTENANCE.md#2026-12-31-归档审计高等级与中等级修复)。
- 保留真实结果及版本边界。旧 1.0.44 全量 446/446、定向 29/29 是历史证据，不能冒充当前 1.0.45；P-D0 没重跑，P-DB 的当前实测写 `tmp/docs-coldstart.json` 与 `tmp/pdab-*`。
- 自动回归通过不等于真实模型、Mac 实机、浏览器全交互通过。生成 c 的验收必须使用 mock 或隔离账户，明确未调用真实模型、无真实费用，不修改真实场景。
- 无证据就写“未执行/待实机验证”，不用旧成功数字填充。历史缺链接记录缺口，不猜替代文件、不删历史原文。

### 2026-12-31 PKU红流式分页验收（执行记录）

用户要求只改造 PKU 红答辩，固定 1280×720、全篇统一字号、纯规则无 AI、内容溢出自动续页。新增 [`slide-flow.js`](js/slide-flow.js)、[`flow.js`](vendor/pku-ppt/pku-red/assets/flow.js)、[`flow.css`](vendor/pku-ppt/pku-red/assets/flow.css)，接入 [装配](js/slide-deck.js)、[存储](js/slide-store.js)与 [PKU runtime](vendor/pku-ppt/pku-red/assets/runtime.js)；非 PKU 模板和旧 PKU 固定交付物保留原路径。用户真实 c 实际位于 `vcsop/deckscript/history/c/20261229-000723-ad7a32/`（不是消息中缺少子目录的路径），50,330 B，SHA256 `538da48296b9c3f33565e8e99c0586a6157dd8f4eb711f1d6f3c93fee44c3283`。只读诊断复现 `flow.js:247 undefined.map`；根因是正文前导组及 H2 直接列表/段落组未保存 `blocks`。修复两处分组，并增加前导、H2 直接内容与 H3 子页混合回归，`scripts.test` 最新42文件 **488/488、失败0、退出码0**，日志 `tmp/flow-direct-full-test-20261231.log`；旧487两轮记录保留。真实 c 无头 Edge 重编译108页、99正文页，缺失块/纵向/横向溢出/全文不一致/字号违规均0，正文29.333333px、代码22px，最大占用率0.990575；报告 `tmp/pku-flow-browser-20261231T005523Z/report.json`，原始 c 前后哈希不变。扩展示例含 H2 直接章节103页、98正文，报告 `tmp/pku-flow-browser-20261231T005513Z/report.json`；旧100页合成报告仅作历史。关键截图在 `tmp/pku-flow-real-screenshots-20261231/`，为 tmp 副本指定页截图，不代表鼠标键盘全交互验收。原 `vcsop/slides/20261231-084010-pku-red` 未覆盖，修复后需重新生成 Slide；共享 dist 未重建，14729需用户以后构建、重启和刷新。未调用真实模型、未提交或发布；Mac/三宿主实机、鼠标键盘全交互未验收，流式交付物暂不开放逐页字段编辑。详细证据和回滚边界见[维护入口](docs/MAINTENANCE.md#2026-12-31-pku红流式分页验收)。

### 2026-12-29 两阶段文档交接实测（执行记录，不是功能验收）

用户原话：“后续阶段，可否合并成几个重要的阶段。比如两个阶段？评估合并执行是否有风险？如果没有风险就尽快执行。”已获准执行文档范围：原 P-D1/D2/D4→P-DA，原 P-D3/D5/D6→P-DB；执行阶段由13变为9（P-D0/DA/DB完成已批准文档工作，T0～T5仍待批准，P-D7不算独立阶段）。

当前源码1.0.45全量 **452/452**、失败0、41文件、退出0；日志 `tmp/pdab-full-test.log`，UTF-8编码由Node运行器保存，最后以实际汇总和退出码判断。文档质量门 **errors 0、warnings 3**（源原生标题、源安装枚举、依赖锁元数据），12当前文档、8历史副本全文哈希全部一致。当前HEAD仍 `b7235291015e01f67eb25dbd59a680a97b6283a8`，未提交。

用户VSIX只读核验：1.0.45、404 ZIP条目（402文件）、14248248 B、SHA256 `CD3BDBE7DD3DAAF130BBF3ECE92B586C25C4FB898C5A0AE438A44B98008830F3`；包内标题/安装枚举1.0.45，三宿主模块与源字节一致。隔离冷启动14797、实际根 `tmp/pdab-work`（不追加vcsop）、vault `tmp/pdab-vault`原样、九页及hash入口HTTP200、7状态GET200；未调用真实模型/账户。证据 `tmp/docs-coldstart.json`、`tmp/pdab-package-check.json`、最终 `tmp/pdab-verify.json/log`。**没有浏览器UI/CDP、双端重打包安装、Mac实机、真实模型验收；PD-B文档交接完成不关闭原D6实机验收，相关范围保持未勾选。** 本轮没有移动/删除历史、tmp、backups或用户数据；T0～T5不自动开始。14729需用户以后重启/刷新加载新dist。

### 2026-12-29 T1 复核与 T2 只读分类（执行记录）

用户原话：“审计一下上一轮的任务，如果有错误或Bug，必须修正。然后再继续执行T2”。复核发现 HEAD `e2c05a5247d35a49b585e08ac846af77fc3eac17` 中 README 命令表把单次预览与监听预览混写；本地修正为 `npm run serve:dist` 与 `npm run serve:dist:watch` 两行，尚未提交。重跑后 T1 manifest 11 项哈希不匹配 0，归档本地链接 40/40、入链 33/33 无缺失；`git diff --check` 退出码 0。文档质量门仍 errors 2/warnings 3、退出码 1；定向文档测试 5/6、退出码 1，唯一失败由既有 manifest 1.0.55 与源码 1.0.56 不一致、VSIX 基线 1.0.45 过期导致。未获版本修改授权，未改版本或基线。汇总与日志见 `tmp/t1-final-validation-20261229.json` 和 `tmp/t1-*-20261229.log`。

T2 初始只读扫描 `tmp/` 元数据：247,977 文件、70,281 目录、12,216,549,633 B，跳过 6 个 symlink/reparse 条目。用户批准的 202 个一级候选先转移至外部归档，逐文件 SHA256 清单含 147,222 个文件、8,509,354,868 B；202/202 归档树原始复核一致。隔离全量回归执行 `package.json.scripts.test` 的 41 个测试文件，退出码 1；原始日志正式汇总为 462 tests / 427 pass / 35 fail。旧后处理分析器漏认 `ℹ` 汇总行，错误记为 `summaryLines: []`；427 个 `✔`、71 个 `✖` 输出标记（共498条）不是测试用例总数。随后按 manifest 恢复 202/202 项，恢复后树 SHA256 202/202 匹配，文件数与字节总量不变，永久删除 0。证据：`tmp/t2-regression-full-test-20261229.log`、更正 `tmp/t2-regression-summary-correction-20261229.json`、`tmp/t2-restore-after-regression-20261229.json`、`D:\github-code\_backup\raw-evidence\t2-restore-after-regression-20261229.json`。隔离树根 `dist/` 仅由前端测试构建；主工作区 `dist/` 前后均为 341 文件、15,996,689 B、树指纹 `B0D88B3374BE3C777C920B4C5AD25B46232D4D43215F91907614ABFD5B520335`。

### 2026-12-29 T2 全量回归失败与恢复（执行记录）

用户原话：“全部 202 项”；“等全量回归的时候，如果没有问题就可以彻底删除。”在隔离 detached worktree（HEAD `e2c05a5247d35a49b585e08ac846af77fc3eac17`）运行全量参数；`VCSOP_BUILD_LOCK` 指向隔离工作树内的 `tmp/vcsop-build.lock`，测试日志写入主项目 `tmp/`。进程退出码 1；原始日志有 Node 正式汇总 462/427/35。旧后处理错误地报告 summary 缺失；标记数 427/71 不是测试总数。原失败后来按断言归为 Slide/Plab/场景产品问题、行尾测试假失败、测试隔离/模块解析、未跟踪 vendor 资产及级联、既有版本基线，明细见 `tmp/t2-audit-report-20261229.md`。该运行本身仍失败，不据此断言所有问题均为产品缺陷或仅是隔离问题。

按用户已给出的失败恢复授权，以原 transfer final manifest 将202项同卷 rename 回原 `tmp/<relativePath>`，随后复用原树哈希算法全量复算：202/202 匹配，147,222文件、8,509,354,868 B；归档候选目录均已移出 `candidate-dirs/`，永久删除0。主工作区 `dist/` 前后指纹一致；测试只构建隔离副本 `dist/`。恢复报告：`tmp/t2-restore-after-regression-20261229.json` 与外部 `D:\github-code\_backup\raw-evidence\t2-restore-after-regression-20261229.json`；测试日志及后处理输出计数见 `tmp/t2-regression-full-test-20261229.log`、`tmp/t2-regression-full-test-20261229.json`、`tmp/t2-regression-log-analysis-20261229.json`。截至原恢复记录形成时尚未重试测试、未删除候选、未修改应用源码或版本；后续审计与定向修复见下一节。
后处理原件 `tmp/t2-regression-log-analysis-20261229.json` 的“正式summary缺失”判断已由 `tmp/t2-regression-summary-correction-20261229.json` 更正。

### 2026-12-29 T2 失败审计与定向修复（执行记录）

用户原话：“如果是错误或者Bug，必须定位问题并修正”；并询问是否需要手动操作。已修复三处产品缺陷及相关测试隔离问题；35 个原失败归类数为 13 Slide CRLF、9 Plab CRLF、1 场景字节保真、4 源码断言行尾、1 框架隔离、1 VM require、4 vendor 缺失/构建级联、2 既有版本基线。定向测试 106/106 与补跑 20/20 均退出0；全量 41 文件尚未重跑，T2 未通过。失败时 detached worktree 未含三个未跟踪 vendor 文件；当前 HEAD 已跟踪这三项。KaTeX vendor 树仍缺许可证文本，未编造或添加。证据 `tmp/t2-fix-targeted-20261229.*`、`tmp/t2-slide-followup-20261229.*`；完整审计见 `tmp/t2-audit-report-20261229.md`。

### 2026-12-29 T3 指定删除与 T4 检查（执行记录）

用户原话：“`vcsop/backups/testdata/` 可以直接永久删除。”“然后继续执行 T4”。T3 删除仅覆盖该精确路径；原元数据快照为 295 文件、116 个子目录（不含根目录）、6,261,971 B，reparse 跳过 0、枚举错误 0。未制作内容备份、未读取文件名或正文；删除报告记录目标已永久移除，后续复核目标不存在。T3 其余五路径在清点时不存在。旧计划把 116 简写为“目录”的歧义已修正；源码/测试无该路径运行时引用，旧 D13 文档保留作历史。

T4 新增根级 `.gitignore` 规则 `/.manus/mcp-results/` 与 `/.mcp-results/`；已有 18 个 tracked `.manus` JSON（164,280 B）和根 `.coze` 均保留，根 `.mcp-results/` 不存在。现有 Obsidian 目录为 405 文件、19,778,036 B；VSIX 内部版本、标题、安装枚举均为 1.0.56。审计发现 `--assets` 原检查器将 host 模块源路径用于包目录并覆盖了真实 missing 列表，已修正并新增回归测试；另使质量门接受匹配版本的正式构建标识标题。源码资产检查 230 项通过，现存 Obsidian/VSIX 各 225 项资产检查通过；资产测试 13/13、文档质量测试 7/7；文档质量门 errors 0、warnings 3（源标题、安装枚举、lock 元数据）。前端构建只写 `tmp/t4-build-output-20261229/`（58 文件、2,226,548 B）；未重写共享 `dist/` 或 `release/`，未重打包、安装、发布或推送。KaTeX vendor 许可证文本仍待决策；根 `.DS_Store` 6,148 B 已忽略且保留。详细证据见 `tmp/t3-t4-execution-20261229.json`、`tmp/t3-delete-testdata-20261229-2137.json` 与 `tmp/t4-docs-quality-20261229.json`。

## 交付标准

- 每个批次写清：用户原话要求、改动范围、根因/决策、文件入口、测试与构建、包哈希、未验证项、用户下一步、遗留决策；计划勾选与实测成功分开，日期和版本不混淆。
- 新功能先设计接口/边界再实施；尊重现有结构，先复用状态/保存/渲染器，不为“统一体验”破坏已可用原生功能。复杂任务按可独立验收的检查点推进。
- 修改前备份并核对原文；迁移历史逐字保留，有 SHA256 清单；不批量编码转换、不重写用户列表。测试产物不进入 Git、release 或插件包。
- 每次交付提供真实入口链接、证据文件、未决策项与回滚位置，不用“应该可以”当验收结论。

## 当前已知风险

- Mac 上安装/重载、原生命令选择实际 vault、原生设置版本仍需用户实机确认；部分可选作用域清理失败只是尽力处理，不能阻断最后选择。
- 长 c 超出模型上限会截断；多段合并策略仍待决策。旧正式产物不会自动追溯修复，不凭猜测改写。
- Slide 新架构暂缓；现有模板内容区对极端多观点/长正文仍可能需要独立布局设计，不能把框架上的小修当新架构完成。
- T2 于2026-12-30为42文件478/478，原授权202/202项已按精确范围永久删除；真实c分组修复后42文件488/488只作该阶段历史证据。**归档审计修复后2026-12-31最新为44文件502/502、一次全量退出0**，不能沿用旧478/487/488作为当前计数。真实c验收仅重编译tmp副本，用户旧Slide尚未重新生成；真实c共6章、混合直接列表/H3页，不能假定所有c块都有子页。T5工具源对象类型Bug已修复，36份历史文档已按授权可逆归档、永久删除0；证据见本文件“权限边界”和[维护入口](docs/MAINTENANCE.md)。旧v1目录元数据journal不自动回滚，报告/journal跨文件写入崩溃后须人工核对。14个`Code.exe`命令行不可检查；T2失败时detached worktree缺少的三个vendor文件当前均已跟踪。Mac/三宿主实机与鼠标键盘全交互仍未验收，Windows自动502/502不代替。

## 历史索引

- [逐字历史原文与迁移清单](docs/HISTORY.md)：P-D0 前的 README/EN/Config/MetadataLogic/Design/Changelog/归档计划原文。
- [文档维护与归档计划](docs/superpowers/plans/2026-12-29-archive-cleanup-plan.md)：P-DA/P-DB、T0/T1、T3/T4按各自范围完成；T2 2026-12-30历史全量478/478、永久删除202/202项保留；T5工具/许可、源对象类型Bug及36份历史文档可逆归档完成。2026-12-31归档审计A-01～A-06修复，最新44文件502/502；其他开发路线全部暂缓，见[维护入口](docs/MAINTENANCE.md)。
- [剩余开发计划（历史归档）](docs/archive/2026-12-pre-1.0/original/VCSOP-剩余开发计划整理（2026-12-27）.md)、[当前状态路线（历史归档）](docs/archive/2026-12-pre-1.0/original/VCSOP-当前状态与后续开发路线.md) 与 [三项需求方案](./docs/plans/decisions/VCSOP-三项需求方案（待决策，未实施）.md)：旧路线只作追溯；待决策方案仍保留原处，不凭文件名或旧勾选推断实施状态。
- [长 c 与 Slide 深入评估](docs/superpowers/plans/2026-12-29-deckscript-length-slide-fit-solution.md)：长 c 策略、Slide 暂缓范围保留，未做自动注入日期天气。

## 待决策

待后续用户通知的开发/验收路线、原顺序及文档链接统一列于[维护入口](docs/MAINTENANCE.md#暂缓延期开发路线执行时间待用户后续通知)。仍待决策的具体事项包括：长 c 多段合并策略、Mac/三宿主手动验收、Ollama 与其他模型支持、`package-lock.json` 元数据、T4 旧 release。T2 原 202 项现已按明确授权处理完成；该授权不覆盖其他路径。T5 36份历史文档可逆归档已完成，但该授权不覆盖其他数据或候选。T3 永久删除授权仅覆盖 `vcsop/backups/testdata/`，不覆盖其他数据路径、正文读取、真实库、vault、真实 c/HTML、模型账本或发布产物。不得将待决策文件当作已批准任务，也不得自行扩大权限。
