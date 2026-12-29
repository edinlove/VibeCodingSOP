# AGENTS.md — 现行工作规则

> 接手先读本文件与 [维护入口](docs/MAINTENANCE.md)。本轮之前的 AGENTS 已逐字复制到 [历史原文](docs/history/agents-original.md)，含 254859 B 原文及 SHA256，旧批次计划、临时结论、命令不再自动具有现行效力。历史索引见 [HISTORY.md](docs/HISTORY.md)。

## 权限边界

- 当前为 1.0 本地项目，用户维护版本；无指令不升版本、不改用户数据、不提交、不发布、不推送。
- 文档维护 P-D0、P-DA、P-DB 已完成；T0 只读冻结与 T1 文档归档已按 2026-12-29 授权完成。T1 仅迁移 `docs/archive/README.md` 索引列明的 11 份文档。用户于 2026-12-29 19:12 明确批准 T2 提议清单全部 202 个 `tmp/` 一级候选目录可恢复转移至 `D:\github-code\_backup\raw-evidence`；隔离全量回归于 19:54–19:56 执行失败，随后于 20:05 按 manifest 将 202/202 项恢复并复算树 SHA256 全部匹配（147,222 文件、8,509,354,868 B），永久删除 0。T2 未通过；完整回归需另行授权，未通过前不永久删除或宣称完成。用户已于 2026-12-29 批准 T3 六个指定路径的路径边界与只读元数据清点，该清点已完成；`vcsop/backups/testdata/` 位于受保护数据树、来源未验证，已停止深入检查并默认保留，其余五路径不存在。不得读正文、移动或删除，不得扩展到真实库、vault、用户内容或发布产物。T4/T5 仍需分别批准。WMI 命令行查询被拒、14 个 `Code.exe` 用途未知；遇锁定、reparse、元数据变化或校验失败时跳过并记录，不停止进程。
- Slide 新架构暂缓；长 c 多段合并待决策；Ollama 待开发灰卡。DeckScript 预览手风琴、拖拽比例、放大时大模型区 60% 三项已确认永久取消，不恢复。
- 14729 由用户管理，测试用独立端口和数据根；没有并发进程检查不要重写共享 dist，不用 Stop-Process 打断用户服务。


## 数据安全

- 用户数据根是 `<数据目录>/vcsop/`，三端一致。宿主显式 workDir 已是数据根，不追加 vcsop；测试 `MD2MIND_WORK_DIR` 写实际根，不写 `夹具/vcsop`。
- plab 唯一来源是 `<数据根>/plab/plab.json`；用户选择的文件夹就是 vault，原样使用，不追加 `vcsop/plab-vault`。跨系统路径拒绝且不覆盖有效配置。
- 场景默认 + 本次覆盖是唯一单次提示词改写入口；编辑只差分提交、服务端合并白名单，不静默拆标点/trim/截短/去重/覆盖未提交字段。种子原样，已有用户文件不覆盖。
- API Key 只在 `<数据根>/api/accounts.json`，不复制到 Git、日志、截图、提示词、文档或包；调试输出删 headers/token。
- 写入成功不等于生成完整。截断/失败 c 只能保留草稿、重试或导出草稿；不能保存正式 c/HTML，不能无模型拼接补齐。完整 done、未截断、UTF-8 字节全文一致才允许正式保存。
- 任务草稿 `deckscript/history/c-tasks/` 与正式 `history/c/<runId>/` 分开；HistoryLog 与 DeckScript 生成记录路径分开。停止/失败/中断保留草稿，不按目录名批量删。
- 真实数据只在明确授权后处理；恢复/迁移先备份数据根含 seed.json，并记录来源、哈希和恢复方式。Obsidian 原有数据目录输入、浏览、保存、恢复默认、启动控制保留。

## 版本与缓存

- `package.json.version` 是唯一用户维护源，Obsidian manifest 必须一致。T0 只读检查记录源码 `1.0.56`、Obsidian manifest `1.0.55` 不一致，未经授权未修复。VS Code 源原生标题/安装版本枚举可滞后，打包暂存由构建同步；不手改枚举、不以旧源标题判断当前安装包。
- P-DB 核验的 `release/vibecodingsop-1.0.45.vsix`（404 条目，14248248 B，SHA256 `CD3BDBE7DD3DAAF130BBF3ECE92B586C25C4FB898C5A0AE438A44B98008830F3`）是历史包证据，不冒称当前包。`release/vibecodingsop/` 是 Obsidian 完整目录；`release/vibecodingsop.zip` 是旧 Obsidian 形式，不是 VSIX。
- 改 `js/parser.js`、`js/deck-framework.js`、`js/framework-instantiate.js`、`assets/marked.min.js` 或页面引用的 `styles/*.css`，同步所有页面 `?v=` 与测试。`js/deck-html.js` 仅服务端 require，改后重启服务，不需要页面版本标记。
- `npm run build` 只前端构建；`build:vscode/obsidian` 只对应包；`build:release` 双端正式包。不要用 `npm run package` 代正式打包。`package-lock.json` 1.0.10 是元数据审计项，未经授权不升级依赖。
- Mac 选择目录原样且不追加后缀问题仍未获用户实机验收；Windows 自动测试不能写成 Mac 已通过。

## 验证与证据

- 全量测试用 `package.json.scripts.test` 参数；新增文档测试也加入该入口。日志写 tmp，不在系统临时目录制造项目证据。UTF-16LE BOM 用 `TextDecoder('utf-16le')` 解码；核对 `ℹ pass/fail` 和进程退出码，不按乱码判失败。
- 保留真实结果及版本边界。旧 1.0.44 全量 446/446、定向 29/29 是历史证据，不能冒充当前 1.0.45；P-D0 没重跑，P-DB 的当前实测写 `tmp/docs-coldstart.json` 与 `tmp/pdab-*`。
- 自动回归通过不等于真实模型、Mac 实机、浏览器全交互通过。生成 c 的验收必须使用 mock 或隔离账户，明确未调用真实模型、无真实费用，不修改真实场景。
- 无证据就写“未执行/待实机验证”，不用旧成功数字填充。历史缺链接记录缺口，不猜替代文件、不删历史原文。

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

用户原话：“如果是错误或者Bug，必须定位问题并修正”；并询问是否需要手动操作。已修复三处产品缺陷：`hosts/server.js` 场景恢复默认按原始 seed 文本写回；`js/slide-c.js` 先统一 CRLF/CR 再 NFC；`hosts/plab/preview-data.js` 支持 CRLF 注入并保留行尾。修正 DeckScript/P13 静态断言行尾、框架 catalog 测试隔离、Plab VM 相对模块解析；`.gitignore` 精确放行 Plab 构建所需三项 vendor 文件。35 个原失败归类数为 13 Slide CRLF、9 Plab CRLF、1 场景字节保真、4 源码断言行尾、1 框架隔离、1 VM require、4 vendor 缺失/构建级联、2 既有版本基线。定向测试 106/106 与补跑 20/20 均退出0；证据 `tmp/t2-fix-targeted-20261229.*`、`tmp/t2-slide-followup-20261229.*`。全量 41 文件尚未重跑，T2 未通过；不执行 build、删除、打包、提交或版本/manifest 修改。三个 vendor 文件仍未跟踪，KaTeX vendor 树缺许可证文本，待用户决定持久化来源。202 项已恢复，不需要用户手动恢复/检查；T3 与 T2 技术上不构成自动硬阻断，但仍需单独批准，不自动启动。完整审计见 `tmp/t2-audit-report-20261229.md`。

## 交付标准

- 每个批次写清：用户原话要求、改动范围、根因/决策、文件入口、测试与构建、包哈希、未验证项、用户下一步、遗留决策；计划勾选与实测成功分开，日期和版本不混淆。
- 新功能先设计接口/边界再实施；尊重现有结构，先复用状态/保存/渲染器，不为“统一体验”破坏已可用原生功能。复杂任务按可独立验收的检查点推进。
- 修改前备份并核对原文；迁移历史逐字保留，有 SHA256 清单；不批量编码转换、不重写用户列表。测试产物不进入 Git、release 或插件包。
- 每次交付提供真实入口链接、证据文件、未决策项与回滚位置，不用“应该可以”当验收结论。

## 当前已知风险

- Mac 上安装/重载、原生命令选择实际 vault、原生设置版本仍需用户实机确认；部分可选作用域清理失败只是尽力处理，不能阻断最后选择。
- 长 c 超出模型上限会截断；多段合并策略仍待决策。旧正式产物不会自动追溯修复，不凭猜测改写。
- Slide 新架构暂缓；现有模板内容区对极端多观点/长正文仍可能需要独立布局设计，不能把框架上的小修当新架构完成。
- T2 于 2026-12-29 元数据扫描到 `tmp/` 247,977 文件、70,281 目录、约 12.22 GB；获批202项曾全部转移，隔离全量回归官方计数为462/427/35、退出码1，后已按 manifest 全量恢复，恢复后202/202树哈希匹配（147,222文件、8,509,354,868 B），永久删除0。已修复确认的产品/测试缺陷并完成126个定向测试，但完整回归尚未重跑，T2仍未通过。14个 `Code.exe` 命令行无法检查，不能判断是否引用候选；未停止进程。三个vendor文件仍未跟踪，需决定纳入版本控制或可复现获取；通过前不得删除。T3已获批但仅限指定目录只读元数据清点；T4/T5仍需批准。

## 历史索引

- [逐字历史原文与迁移清单](docs/HISTORY.md)：P-D0 前的 README/EN/Config/MetadataLogic/Design/Changelog/归档计划原文。
- [文档维护与归档计划](docs/superpowers/plans/2026-12-29-archive-cleanup-plan.md)：P-DA/P-DB、T0 与 T1 已完成各自授权范围；T2原始全量462/427/35、退出码1，已审计并做定向修复但未重跑全量；202项按manifest恢复且树哈希全部匹配，永久删除0；T3已获准指定范围的只读元数据清点，T4/T5未授权。
- [剩余开发计划（历史归档）](docs/archive/2026-12-pre-1.0/original/VCSOP-剩余开发计划整理（2026-12-27）.md)、[当前状态路线（历史归档）](docs/archive/2026-12-pre-1.0/original/VCSOP-当前状态与后续开发路线.md) 与 [三项需求方案](VCSOP-三项需求方案（待决策，未实施）.md)：旧路线只作追溯；待决策方案仍保留原处，不凭文件名或旧勾选推断实施状态。
- [长 c 与 Slide 深入评估](docs/superpowers/plans/2026-12-29-deckscript-length-slide-fit-solution.md)：长 c 策略、Slide 暂缓范围保留，未做自动注入日期天气。

## 待决策

长 c 多段合并策略；Mac 实机验收；Ollama 后续计划；package-lock 版本元数据维护；T2 全量回归与回归通过后的条件性清理结果待实测；T4/T5 各阶段批准。T3 当前授权仅覆盖六个指定目录的路径边界与只读元数据清点，不覆盖正文读取、移动、删除或其他数据路径。T1 完成不构成其他归档或数据处理授权；T2 授权仅覆盖提议中的 202 项，不覆盖真实数据、vault 或发布产物。不得将“待决策”文件当已批准任务，也不能自行扩大权限。
