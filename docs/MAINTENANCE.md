# VCSOP 维护与交接入口

> 文档维护阶段 P-DA 与 P-DB 覆盖原 P-D1～P-D6。这里是当前接手入口；历史批次原文见 [AGENTS 历史原文](history/agents-original.md)。T0 与 T1 已按授权完成；T2获批的202项先转移并逐文件/逐树核验，隔离全量回归于2026-12-29官方计数462/427/35、退出码1，随后按manifest恢复202/202项，恢复后202/202树哈希匹配（147,222文件、8,509,354,868 B），永久删除0。已审计归因并修复部分缺陷，但完整回归尚未重跑，T2未通过；不得永久删除。WMI命令行检查受限，14个Code进程命令行未知。用户已批准 T3 的限定只读元数据清点；这不授权移动、删除或深入读取真实数据。T4/T5及其他真实数据处置仍未获准。

## 当前状态

<!-- BEGIN:CURRENT-BASELINE -->

以下为 2026-12-29 T1 审计修复与 T2 实际执行/恢复结果；P-DB 的历史基线见 `docs/HISTORY.md`，不作为本轮测试数据。

| 项目 | 实测值 | 边界/证据 |
| --- | --- | --- |
| 采集时间（Asia/Shanghai） | 全量回归于 19:54–19:56 退出 1；202/202 恢复与树哈希核验于约 20:05 完成 | 精确时间见回归与恢复 JSON；本轮未完成清理 |
| Git HEAD / 工作区 | `e2c05a5247d35a49b585e08ac846af77fc3eac17` | 用户提交 HEAD 保持不变；本轮文档修复与状态记录未提交 |
| package / Obsidian manifest / lock | 1.0.56 / 1.0.55 / 1.0.10 | 版本不一致；T1 未修改版本或依赖 |
| T1 归档 | 11 项；6 项逐字一致；5 项只修相对链接 | 来源/目标字节与 SHA256 见[批次 manifest](archive/2026-12-pre-1.0/manifest.json) |
| 文档质量检查 | errors 2；warnings 3；退出码 1 | 阻断：manifest 1.0.55 与源 1.0.56 不一致；VSIX 快照仍是旧版 1.0.45 |
| T1 审计修复 | README 单次预览改为 `npm run serve:dist`；监听预览单列 `npm run serve:dist:watch` | HEAD 原命令表混写；修复未提交，不改产品功能 |
| 文档质量定向测试 | 5/6 通过、1 失败；退出码 1 | 唯一失败由上述两项既有版本阻断触发；未获授权修版本/基线 |
| 归档完整性与链接审计 | 11 项哈希不匹配 0；归档 13 份 Markdown/40 个本地链接无缺失；已迁移目标入链 33 处无断链 | 汇总见 [`T1 最终验证`](../tmp/t1-final-validation-20261229.json)；入链范围为根 Markdown 与 `docs/`（排除 `docs/history/`） |
| `git diff --check` | 最终复核退出码 0 | 检查包含本轮 README、AGENTS、维护入口与计划修改；无空白错误 |
| T2 元数据盘点与候选提议 | 初始 `tmp/`：247,977 文件；70,281 目录；12,216,549,633 B；202 项提议 | 初始扫描只读元数据；原提议 JSON 保留其初始 `hold` 快照，见 [`T2 报告`](../tmp/t2-classification-20261229.md)、[元数据](../tmp/t2-inventory-20261229.json) 与[逐项提议](../tmp/t2-cleanup-proposal-20261229.json) |
| 预检、哈希与转移 | 历史转移阶段202/202树SHA256复核通过；147,222文件、8,509,354,868 B；0跳过、0回滚 | 预检 [`JSON`](../tmp/t2-transfer-preflight-20261229.json)；本地结果 [`final.json`](../tmp/t2-transfer-execution-20261229/final.json)；外部回滚manifest和逐文件哈希在 `D:\github-code\_backup\raw-evidence\t2-transfer-20261229-*` |
| 归档目标与进程检查 | 外部 `D:\github-code\_backup\raw-evidence\candidate-dirs` 已不含这202项；WMI命令行查询被拒；14个 `Code.exe` | 无法判断Code是否引用候选，不停止进程；恢复按原manifest完成 |
| 实际转移/恢复/永久删除 | 曾转移202/202；失败后恢复202/202；永久删除0 | 恢复后全量目录树SHA256匹配原manifest；见 [`恢复报告`](../tmp/t2-restore-after-regression-20261229.json) 与外部 `D:\github-code\_backup\raw-evidence\t2-restore-after-regression-20261229.json` |
| 全量回归 | 41个测试文件；Node官方汇总462 tests / 427 pass / 35 fail；退出码1 | 原始日志743–750行有 `ℹ` summary；旧后处理误报 summary 缺失。427/71是输出标记，不是用例总数。见[`原始日志`](../tmp/t2-regression-full-test-20261229.log)、[汇总纠正](../tmp/t2-regression-summary-correction-20261229.json)与[旧失败明细](../tmp/t2-regression-log-analysis-20261229.json) |
| T2失败审计与修复 | 35项按8类归因；修复3处产品缺陷及测试行尾/隔离问题；定向测试106/106与20/20均通过 | 全量41文件尚未重跑；三个Plab vendor文件仍未跟踪，KaTeX许可证文本待核；T2仍未通过。详见[审计报告](../tmp/t2-audit-report-20261229.md)、两组[定向摘要](../tmp/t2-fix-targeted-20261229.json)与[Slide补跑摘要](../tmp/t2-slide-followup-20261229.json) |
| 主工作区 `dist/` | 测试前后均341文件、15,996,689 B，目录指纹相同 | 指纹 `B0D88B3374BE3C777C920B4C5AD25B46232D4D43215F91907614ABFD5B520335`；前后报告 [`before`](../tmp/t2-regression-dist-before-20261229.json) / [`after`](../tmp/t2-regression-dist-after-20261229.json) |
| 构建/打包与数据范围 | 仅隔离测试触发前端构建；未运行打包，未生成包 | 未触碰 `vcsop/`、vault、真实库、release 或主工作区 `dist/`；T3～T5未获授权 |

<!-- END:CURRENT-BASELINE -->

当前代码由用户维护版本；本维护轮不升版本、不提交、不发布、不改真实库或vault。T1已完成并修复README命令表；T2原始全量为462/427/35、退出码1，后处理漏认Node `ℹ` summary已更正。已定位并修复确认的产品/测试问题，定向126项通过，但全量未重跑，T2仍不通过；获批202项按manifest恢复且树SHA256 202/202匹配，永久删除0。重新执行完整T2回归仍需另行授权，未通过前不得删除。T3已获批的六目录只读元数据清点现已完成；`vcsop/backups/testdata` 位于受保护数据树且来源未验证，整类保留待用户决策；不读正文、不移动或删除。T4/T5未获批准。进程命令行检查受限。Slide新架构暂缓，长c多段合并待决策，Ollama待开发。Windows自动验收不代替Mac实机验收。

## T2 故障诊断与未完成项（排障检索入口）

本节汇总 T2 隔离全量回归中可复用的故障线索。原始测试运行是 Node 官方 **462 tests / 427 pass / 35 fail，退出码 1**；旧后处理器漏认 `ℹ` 汇总行而误报“summary 缺失”。`✔`/`✖` 输出标记数不是测试用例数。排查时先看原始日志与真实退出码，再使用[汇总纠正记录](../tmp/t2-regression-summary-correction-20261229.json)，不要把旧分析 JSON 当作官方汇总。

| 症状/失败域 | 已确认原因与修复 | 后续排障/未完成项 |
| --- | --- | --- |
| Slide 在 CRLF 输入下丢页、字段或渲染/保存断言连锁失败（13项） | `js/slide-c.js` 的换行归一表达式因优先级问题返回原文；已先统一 CRLF/CR 为 LF 再做 NFC。 | 若再现，优先比对 LF/CRLF 等价用例与 `normLines()`；完整 41 文件回归未重跑。 |
| Windows CRLF 模板下 `/plab/` 首页注入、CSP、HEAD/gzip 或重启测试失败（9项） | `hosts/plab/preview-data.js` 注入规则只匹配 LF；已兼容 CRLF 并保留模板行尾。 | 检查真实模板行尾及注入后的响应，不以单项首页断言推断所有服务行为；全量待重验。 |
| 恢复场景默认后文件格式/字节改变（1项） | `hosts/server.js` 原先解析 seed 后 JSON stringify；现改为原子写回 seed 原始 UTF-8 文本。 | 用原始 seed 字节哈希验证恢复保真；不要把格式重排误当内容等价。 |
| DeckScript/P13 静态源码断言仅在特定行尾失败（4项） | 测试读取层假设 LF；已在读取/断言层统一行尾，未改产品文本。 | 若只在 Windows/CRLF 失败，先核对测试输入字节与标准化边界。 |
| framework catalog 在干净 worktree 缺省失败（1项）；Plab VM 找不到相对模块（1项） | catalog 测试曾依赖默认用户 catalog，VM 测试按测试文件目录解析模块；已改独立 `tmp/` 数据根/受跟踪 seeds 与 `createRequire(extPath)`。 | 检查环境变量是否在加载服务模块前设置、测试是否误用用户数据根，以及 require 的基准入口。 |
| 干净 checkout 资产检查/构建失败，继发静态服务失败（4项） | 三个当前可见但未跟踪的 Plab vendor 文件未进入 detached worktree；服务失败为资产缺失级联。 | 未完成：决定把 `plab/assets/vendor/docsify/dist/docsify.min.js`、`plab/assets/vendor/docsify/dist/plugins/search.min.js`、`plab/assets/vendor/katex/dist/katex.min.js` 纳入版本控制，或建立可复现获取流程；KaTeX vendor 树缺许可证文本，发布前核实来源。仅 `.gitignore` 放行不能解决干净 checkout 缺资产。 |
| 文档/版本质量门有两个阻断（2项） | `package.json` 为 1.0.56、Obsidian manifest 为 1.0.55，质量门 VSIX 快照为历史 1.0.45。 | 属于既有基线，不是 T2 修复；用户 manifest 与版本均未改。需用户决定并更新有效基线后再判断质量门，不把历史包说成当前包。 |

上述确认修复后的定向测试为 **106/106** 与 Slide 补跑 **20/20**，共126项通过；证据见[定向摘要](../tmp/t2-fix-targeted-20261229.json)和[Slide补跑摘要](../tmp/t2-slide-followup-20261229.json)。这不是全量验收：41个测试文件的全量回归、完整构建均未重跑，T2 仍未通过；用户已要求另行明确授权完整重验。202项已恢复且哈希匹配，永久删除0；任何清理须等完整回归通过并满足原授权条件，不能以定向测试替代。

详细分类、修改入口和边界见[T2审计报告](../tmp/t2-audit-report-20261229.md)。版本基线或 vendor 来源未决前，先保留失败证据；不得通过改版本、覆盖 manifest、编造许可证或忽略缺失资产来“消除”失败。

## 快速开始

1. 项目根执行 `npm ci` 安装锁定依赖；已有 `node_modules/` 且版本匹配时无需重复安装。本项目只验证过 Node v26.15.1 / npm 11.21.3，未在 `engines` 声明最低 Node 版本。

1. 执行 `npm test`；测试日志按需写到 `tmp/`。本机终端可能因 `npm test` 重启，可从 `package.json.scripts.test` 读取参数后用 `spawnSync(process.execPath,args,{encoding:'utf8'})` 运行并保存 UTF-8 日志；P-DB历史示例为 `tmp/pdab-full-test.log`。T2原始日志 `tmp/t2-regression-full-test-20261229.log` 退出码1且含Node官方汇总462/427/35；旧后处理漏认 `ℹ` 行，错误记summary缺失。427/71是输出标记，不能代替官方计数；更正见 `tmp/t2-regression-summary-correction-20261229.json`。历史 d24 日志是 UTF-16LE BOM，需用 `TextDecoder('utf-16le')` 解码；所有结论核对原始日志与进程退出码，不按编码乱码判定失败。

1. 前端预览执行 `npm run serve:dist:watch`，访问 `http://localhost:14729/`。只供开发，不进生产安装流程；共享 `dist/` 禁止多个 watch 或构建并发写。

1. 发布由用户确认版本后执行 `npm run build:release`；它在打包前构建前端并检查发布资产。只查宿主用 `npm run build:vscode` / `npm run build:obsidian`，它们不会先单独构建前端。

完整命令、三端安装与恢复见本文后半部分；架构见 [ARCHITECTURE.md](ARCHITECTURE.md)，数据契约见 [DATA-CONTRACTS.md](DATA-CONTRACTS.md)，配置与版本链见 [CONFIG-MATRIX.md](CONFIG-MATRIX.md)。

## 执行命令

在项目根执行。Windows PowerShell 用反斜杠；macOS zsh 将路径改为 `/` 并使用单引号。路径含空格或中文时使用参数化进程调用，不要用字符串拼接 shell 命令。

| 用途 | 命令 | 检查点 |
| --- | --- | --- |
| 全量测试 | `npm test` | 以真实日志的最后汇总计数为准，包含 40 个既有测试文件和 `test/docs-quality.test.js` |
| 文档质量 | `node scripts/check-docs.js` | 阻断错误必须为 0；历史链接与版本边界作为警告 |
| 源码预检 | `npm run check:package-assets` | 必需种子、宿主模块、库正文齐全 |
| 前端构建 | `npm run build` | `vite build`，不包含全部资产检查 |
| 双端打包 | `npm run build:release` | 构建暂存后输出 VSIX 与 Obsidian 完整目录 |
| VSIX 单独打包 | `npm run build:vscode` | 产物在 `release/vibecodingsop-<version>.vsix` |
| Obsidian 单独打包 | `npm run build:obsidian` | 产物是 `release/vibecodingsop/`，不是 `release/obsidian/` |
| 检查已构建目录 | `npm run check:obsidian-assets` | 查实际安装目录，不是源码预检 |
| 开发预览 | `npm run serve:dist:watch` | 默认 14729，仅开发 |
| 单次 dist 服务 | `npm run serve:dist` | 构建后启动，不监听源码 |
| 源码服务 | `node hosts\server.js` | 根目录没有 `server.js` |

不要使用 `npm run package` 当正式打包命令：它只调用 `vsce package`，不会先构建前端。当前 Vite 配置加载器会打印 CommonJS/ESM 提示；这是工具配置警告，不改变发布白名单或安装流程。

## 三端安装与重载

**VS Code**：安装前核对包内 `extension/package.json.version`。安装后完全退出 VS Code 或执行 Developer: Reload Window，打开设置查看标题末尾版本号。不要手改 `installedVersion` 枚举来“修正”版本；正式包由构建暂存同步，源标题滞后见配置矩阵。

**Obsidian**：把 `release/vibecodingsop/` 的完整文件复制到 `<Vault>/.obsidian/plugins/vibecodingsop/`，重载插件或退出重启，在社区插件设置查看标题 `VibeCodingSOP <manifest.version>`。保留原有数据目录输入、浏览、保存、恢复默认和服务启动/停止/重启机制；不要用 VS Code 的最后选择机制强行替换它。

**网页**：先启动服务再打开页面；静态 HTML 与未带 hash 的经典资源为 `no-cache`，`assets/` 下构建 hash 文件使用长期 immutable 缓存。改 `js/parser.js`、`js/deck-framework.js`、`js/framework-instantiate.js`、`assets/marked.min.js` 或引用中的 `styles/*.css` 后，必须同步修改引用页面的 `?v=`。改了 `hosts/` 或 `voice2md/` 的服务端代码要重启服务，刷新不能加载新后端。

## 数据、隔离与恢复

数据目录是父目录，实际服务数据根是 `<数据目录>/vcsop/`。网页源码模式默认父目录为项目根；宿主显式传入的工作目录是数据根本身。`MD2MIND_WORK_DIR` 用于测试/独立实例，值是真实数据根，不能再机械追加 `vcsop`。VS Code 侧边栏最后选择的数据目录存入 globalState；Obsidian 的相对目录按 Vault 解析，`.` 为 Vault 根。

真实 plab vault 是用户在原生设置中选择的文件夹，原样使用，不追加 `vcsop/plab-vault`。`<数据根>/plab/plab.json` 是唯一持久化配置来源。VS Code 原生选择先写 globalState，再尽力写 Global 并清理旧 Workspace/Folder；没有工作区时可选作用域清理失败，不中断已经保存的选择。Obsidian 保留原生设置卡，不为统一体验改掉原功能。

隔离演练使用 `tmp/` 内的明确绝对目录，端口 14797/14798，不访问 14729。先确认端口没有监听，再按需要设置 `MD2MIND_WORK_DIR`、`MD2MIND_CONFIG_FILE`、`MD2MIND_SEEDS_DIR`，最后加载服务端模块。不要先 `require(server.js)` 再设环境变量，否则日志/数据根可能先初始化到真实目录。

| 情况 | 先查 | 恢复方式 |
| --- | --- | --- |
| plab 提示目录不存在 | 状态页“配置原值、plab.json、数据根、实际目录” | 在原生命令重新选择本机实际文件夹；不要猜着删后缀或自动拼接 |
| 跨系统路径 | Windows `D:\...` 不能在 Mac 用；POSIX `/Users/...` 不能在 Windows 用 | 选择当前系统存在的文件夹；无效目录不会覆盖有效 plab.json |
| 页面显示旧样式/逻辑 | 页面 `?v=`、dist HTML 引用 hash、实际运行的代码根 | 修改版本标记，按正确命令重建，再重启/刷新 |
| 服务启动失败 | 端口占用、数据根可写、宿主完整模块 | 停止冲突进程；安装完整包，不只手抄单个 `main.js` |
| 生成 c 不完整 | finish_reason、maxTokens、任务状态、原文路径 | 截断/失败草稿只能重试或导出草稿；不能保存为正式 c，也不能无模型拼接补齐 |
| 原生目录修改后仍用旧值 | globalState/配置作用域旧值、实际 plab.json、数据根 | 先用命令面板重新选择本机文件夹，再查看运行信息；先备份再改真实 JSON |

迁移/卸载前备份整个数据根，包含 `seed.json`、Library、框架、场景、导图、任务账本、真实 c/HTML、`plab/plab.json` 和模型账户文件。API Key 只保留原文件，不复制到文档、日志、截图、提示词或 Git。恢复时使用版本匹配的完整宿主代码和数据根；删除或归档不是恢复的必要步骤。

回滚代码用已确认的上一版 VSIX 或完整 Obsidian 安装目录，不覆盖数据根。`release/vibecodingsop.zip` 是旧 Obsidian 打包形式，不是 VS Code 插件。当前 `release/vibecodingsop/` 是 Obsidian 安装目录，无 `package.json`，版本从 manifest 确认。

## 代码与数据入口

共享后端是 [server.js](../hosts/server.js)，VS Code 入口是 [extension.js](../hosts/extension.js)，Obsidian 入口是 [main.js](../hosts/obsidian/main.js)。九个页面入口列在架构文档。plab 路径解析唯一实现在 [site-config.js](../hosts/plab/site-config.js)。

## 配置与版本

版本唯一源是 `package.json.version`，由用户维护。Obsidian manifest 必须一致；打包暂存同步 VS Code 原生标题与安装版本枚举，不改用户源版本。`package-lock.json` 是依赖锁元数据，当前版本字段与源版本不同，不升级依赖、不手改锁掩盖差异。

根 [config.json](../config.json) 只保存开发配置；服务端读取 `MD2MIND_CONFIG_FILE` 或静态根 `config.json`，其 `dataDir` 决定网页默认父目录。日志级别 `MD2MIND_LOG_LEVEL` 优先于 `debugLog`。`<数据根>/api/accounts.json` 同时保存语音识别账户、文本账户与顶层 `llm` 配置，保存前备份到 `backups/api/`。

## 验证与恢复

P-DB 的 1.0.45 VSIX 结构/模块/哈希与隔离服务核验是历史记录，不代表当前包。本轮未构建、检查或安装 VSIX；文档质量门报告的 `tmp/docs-baseline.json` VSIX 1.0.45 快照已过期。T1 归档清单见 [manifest](archive/2026-12-pre-1.0/manifest.json)，T1/T2 实际验证见 [批次计划与执行记录](superpowers/plans/2026-12-29-archive-cleanup-plan.md)。
不把写入成功当生成完整；不把 Windows 模拟当 Mac 实机通过；不把测试计划勾选当用户验收成功。本轮尚未实测的界面交互保留现有自动回归证据边界，不伪造浏览器截图。

## 历史与下一步

历史索引见 [HISTORY.md](HISTORY.md)。P-DA/P-DB、T0与T1已在各自授权范围内完成；T1只归档索引列明的11份文档。T2全量官方汇总462/427/35、退出码1；失败已分类，确认问题已修复并完成126项定向测试，但尚未重跑全量，因此T2未通过。获批202项已按manifest恢复、树哈希202/202匹配，永久删除0。三项vendor资源仍未跟踪，待用户决定持久化来源；版本基线阻断保持原状。完整重验需另行授权。WMI命令行查询被拒，14个Code进程用途无法判断，不停止进程。T3获批范围内六个目标已完成路径边界与只读元数据清点：仅 `vcsop/backups/testdata/` 存在（295文件、116目录、6,261,971 B），其来源未验证且位于受保护数据树，应保留待决策；其余五项不存在。完整结果见[T3清点 JSON](../tmp/t3-metadata-inventory-20261229-2129.json)。T4/T5仍需分别批准。

本轮T1/T2证据：`docs/archive/2026-12-pre-1.0/manifest.json`、`tmp/t1-final-validation-20261229.json`、`tmp/t1-*-20261229.log`、[`T2分类报告`](../tmp/t2-classification-20261229.md)、[`T2元数据JSON`](../tmp/t2-inventory-20261229.json)、[`T2初始提议快照`](../tmp/t2-cleanup-proposal-20261229.json)、[`T2预检`](../tmp/t2-transfer-preflight-20261229.json)、[`T2转移最终状态`](../tmp/t2-transfer-execution-20261229/final.json)、[`T2回归日志`](../tmp/t2-regression-full-test-20261229.log)、[`T2汇总纠正`](../tmp/t2-regression-summary-correction-20261229.json)、[`T2审计报告`](../tmp/t2-audit-report-20261229.md)、[`T2定向测试摘要`](../tmp/t2-fix-targeted-20261229.json)、[`Slide补跑摘要`](../tmp/t2-slide-followup-20261229.json)、[`T2恢复报告`](../tmp/t2-restore-after-regression-20261229.json)。外部目录 `D:\github-code\_backup\raw-evidence` 保留原转移manifest/哈希/事件材料及恢复报告；202个候选均已恢复，不在 `candidate-dirs`。T2未完成永久清理；只有确认vendor来源、另行授权完整回归并全量通过且满足原授权条件，才可再次考虑清理。仍待决定/执行：Mac实机验收；长c多段策略；Ollama后续开发；依赖锁元数据审计。Slide新架构与DeckScript预览手风琴/拖拽三项仍按已确认决定暂缓/取消，不自动恢复。

