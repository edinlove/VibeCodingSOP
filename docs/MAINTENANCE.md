# VCSOP 维护与交接入口

> 文档维护阶段 P-DA 与 P-DB 覆盖原 P-D1～P-D6。这里是当前接手入口；历史批次原文见 [AGENTS 历史原文](history/agents-original.md)。T0/T1 已按授权完成。T2 获批的 202 项已按 manifest 恢复且哈希匹配；隔离全量官方计数 462/427/35、退出码 1，确认问题已定向修复，但全量尚未重跑，T2 未通过。用户后来明确授权只永久删除 `vcsop/backups/testdata/`，已按精确路径完成；其他 T3 目标未触碰。用户明确要求继续 T4，已完成安全范围的忽略规则、资产检查器修复、隔离构建与现存发布物只读审查；未重打包、安装、发布或推送。T5 于 22:16 获授权并已完成归档工具与 KaTeX 许可文本范围；本轮未应用清理计划、未移动/删除真实对象，也未重跑 T2 全量。T3/T4 证据与 T5 执行记录见下文。WMI 命令行检查受限，14 个 Code 进程命令行未知。

## 当前状态

<!-- BEGIN:CURRENT-BASELINE -->

以下表格保留 2026-12-29 T1/T2 执行时的历史观测；其后的 T3/T4 当期结果见表后新增小节。P-DB 的历史基线见 `docs/HISTORY.md`，不作为本轮测试数据。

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
| T2失败审计与修复 | 35项按8类归因；修复3处产品缺陷及测试行尾/隔离问题；定向测试106/106与20/20均通过 | 全量41文件尚未重跑；失败发生时 detached worktree 未含三个 vendor 文件，当前 HEAD 已跟踪三项；KaTeX许可证文本仍待核。详见[审计报告](../tmp/t2-audit-report-20261229.md)、两组[定向摘要](../tmp/t2-fix-targeted-20261229.json)与[Slide补跑摘要](../tmp/t2-slide-followup-20261229.json) |
| 主工作区 `dist/` | 测试前后均341文件、15,996,689 B，目录指纹相同 | 指纹 `B0D88B3374BE3C777C920B4C5AD25B46232D4D43215F91907614ABFD5B520335`；前后报告 [`before`](../tmp/t2-regression-dist-before-20261229.json) / [`after`](../tmp/t2-regression-dist-after-20261229.json) |
| 构建/打包与数据范围 | 本行记录 T2 当时仅隔离测试构建；T3/T4 当期操作见下节 | T2 当时未触碰 `vcsop/`、vault、真实库、release 或主工作区 `dist/`；不覆盖本轮精确授权删除 |

<!-- END:CURRENT-BASELINE -->

### T3/T4 当期执行摘要（2026-12-29；按本轮授权）

| 项目 | 实测结果 | 边界与证据 |
| --- | --- | --- |
| T3 精确删除 | 用户授权后于 21:37 永久删除 `vcsop/backups/testdata/`；删除前 295 文件、116 个子目录（不含根目录）、6,261,971 B；目标复核不存在 | 未制作内容备份、未读取文件名或正文；reparse 跳过 0、枚举错误 0。见[删除报告](../tmp/t3-delete-testdata-20261229-2137.json)及[删除前元数据快照](../tmp/t3-metadata-inventory-20261229-2129.json) |
| T3 审计与余项 | 其余 `voice2md/results`、`voice2md/reports`、`deckscript/history`、`slides/`、`logs/` 清点时均不存在；旧 D13 移动计划保留作历史 | 已修正文档中“116个目录”的歧义；源码/测试未发现对该精确路径的运行时引用。详见[T3/T4执行证据](../tmp/t3-t4-execution-20261229.json) |
| T4 忽略规则与本地资产 | `.gitignore` 新增 `/.manus/mcp-results/`、`/.mcp-results/`；`git check-ignore` 核验通过 | 18 个 tracked `.manus` JSON（164,280 B）与 tracked 根 `.coze` 均保留；根 `.mcp-results/` 不存在；根 `.DS_Store` 为 6,148 B、已忽略、未删除 |
| T4 资产与构建 | 源码预检 230 项通过；现存 Obsidian 目录 225 项与 VSIX 225 项资产核验通过；隔离前端构建输出 58 文件、2,226,548 B | 修复 `--assets` 的 host 模块平铺映射和缺项报告覆盖错误；不重写共享 `dist/` 或 `release/`。报告：[Obsidian](../tmp/t4-obsidian-assets-postfix-20261229.json)、[VSIX](../tmp/t4-vsix-assets-postfix-20261229.json)；原失败报告保留[审计](../tmp/t4-obsidian-assets-20261229.json) |
| 当前现存发布物（只读；22:00 复核） | 工作区源码、Obsidian manifest 与当前 VSIX 均为 1.0.57；VSIX 406 ZIP 条目、14,216,887 B，SHA256 `35DC3ED1196ABAC6D9724521EB2444982F1A2D00A94E4CA1FB59948D81976C63`；Obsidian 目录 405 文件、19,778,272 B | VSIX 标题 `VibeCodingSOP 1.0.57 [B20261229T135253317Z]`，安装枚举 1.0.57。T4 初始 1.0.56 快照及哈希保留；最终 1.0.57 资产只读报告见[VSIX](../tmp/t4-final-vsix-assets-1.0.57-20261229.json)和[Obsidian](../tmp/t4-final-obsidian-assets-current-20261229.json)。不代表用户设备已安装/验收 |
| 质量门与定向测试 | 包资产测试 13/13、文档质量测试 7/7；更新快照后文档质量门 errors 0、warnings 3 | 三项警告为源设置标题、安装枚举滞后及 `package-lock` 元数据 1.0.10。更新前因版本基线仍为1.0.56曾出现1个 `vsix-version` 错误；旧1.0.56快照逐字备份及哈希见 [`historical-1.0.56`](../tmp/docs-baseline-historical-1.0.56-20261229.json)，1.0.45旧快照也保留。最终运行记录见[T4最终验证](../tmp/t4-final-validation-20261229.json) |

T4 时间点尚未处理 KaTeX vendor 许可证；本轮 T5 已按官方来源及本地字体元数据分别补齐 MIT/OFL，未删除旧 release、根 `.DS_Store`、`dist/` 或 `node_modules/`。前端构建只写 `tmp/t4-build-output-20261229/`；Vite 有经典 `<script>` 缺 `type=module` 的非阻断提示。未运行全量测试，所以 T2 仍未通过；Mac 实机、浏览器 UI/CDP、真实模型验收均未执行。

**最终只读复核补充（22:00）：** T4 执行证据形成时的 1.0.56 源码/包核验仍保留为当时快照。之后观察到工作区 `package.json` 与 Obsidian manifest 的版本字段变为未提交 1.0.57，并出现 1.0.57 VSIX、更新的 Obsidian 目录和 `vibecodingsop.zip`；来源无法从当前证据判定。本任务没有运行打包/发布命令，也没有修改这些 release 文件。只读核对当前 VSIX 内版本/标题/枚举及资产通过；刷新当前基线前，已将 1.0.56 快照逐字备份并核验 SHA256。该快照调整不是版本批准或安装验收。逐项结果见[T3/T4执行证据](../tmp/t3-t4-execution-20261229.json)与[最终验证](../tmp/t4-final-validation-20261229.json)。

当前代码由用户维护；本任务没有修改版本字段、未提交、未发布、未推送。最终复核看到 `package.json` 与 manifest 均为未提交 1.0.57，仅凭当前证据无法确定该变化来源；不擅自重置或进一步改包。T2 原始全量 462/427/35、退出码 1；已定向修复但完整全量未重跑，T2 仍不通过，完整重验需另行授权。T3 仅永久删除用户明确授权的精确路径，不能扩展到其它 `vcsop/` 数据。T4 已完成安全范围的忽略规则、资产检查器修复、隔离构建和当前发布物只读核验；本任务没有运行打包或发布命令，未安装或发布包，也未删除旧包。T5工具/许可范围已实施，真实归档计划未应用。WMI 命令行检查受限，14 个 Code 进程命令行未知。Slide 新架构暂缓，长 c 多段合并待决策，Ollama 待开发。Windows 自动验收不代替 Mac 实机验收。

## 2026-12-29 T5：归档工具与 KaTeX 许可证（验证通过；真实清理未执行）

用户原话：“1、KaTeX vendor 许可文本仍待核实是什么意思？可以给我处理么？2、审计上一阶段任务的执行过程中是否有错误与Bug，如果有，要修正。3、实施下一阶段。”用户授权处理许可证、审计并修复 T4 问题，以及实施 T5 工具工作；没有授权在本轮对真实归档计划执行移动或删除。

**许可证结论：**“许可文本待核”是指仓库 vendored KaTeX 代码与字体没有各自随附的许可文件，并非已发现侵权或可直接归为同一许可证。KaTeX 项目/JavaScript 代码随 MIT 许可；字体文件 nameID 13 独立声明 SIL OFL 1.1。现已加入 [KaTeX MIT 文本](../plab/assets/vendor/katex/LICENSE) 与 [字体 OFL 1.1 文本](../plab/assets/vendor/katex/dist/fonts/OFL.txt)。检查本地 20 个 WOFF2，nameID 1/13/14 得到 12 个字体家族/Reserved Font Names 和版权行：KaTeX_AMS、KaTeX_Caligraphic、KaTeX_Fraktur、KaTeX_Main、KaTeX_Math、KaTeX_SansSerif、KaTeX_Script、KaTeX_Size1、KaTeX_Size2、KaTeX_Size3、KaTeX_Size4、KaTeX_Typewriter；OFL 文件头保留这些名称及 Design Science 2009–2010、Khan Academy 2014–2018 版权。上游依据及 SRI 版本边界见[核对记录](../tmp/t5-katex-license-sources-20261229.md)，含 KaTeX MIT、KaTeX 字体许可讨论、SIL 官方 OFL 和字体元数据来源链接。本地 JS 的 SHA384 与 vendored README 的 0.16.22 示例 SRI 相同，但 CSS SHA384 不同，因此不声称整棵 vendored 树全部同版。

**工具与资产门：**审计原 `scripts/archive-project-files.js` 后修复了 journal 回滚保护白名单、报告覆盖/reparse、内容树哈希、apply HEAD、锁定项处理、移动后日志失败恢复与 journal complete/partial 状态；新哈希确定性纳入文件内容、空目录与路径。`delete-candidate` 只会进入 `.quarantine/`；工具不提供最终删除入口，隔离报告标出七天 `quarantineUntil`，到期也不会自动清除。仅本地 `tmp/` 测试夹具实际移动并验证可逆回滚，未执行真实归档计划。末审阅另修正旧 `sha256-tree-metadata-v1` 目录 journal：其哈希不含内容字节，当前拒绝自动回滚；旧 `sha256-bytes-v1` 文件 journal 仍可按字节哈希校验。报告与 journal 分别原子写入但不是跨文件事务；若进程/系统在移动与 journal 更新之间崩溃，须先人工核对源/目标与内容哈希，不能盲目重试或宣称自动恢复。资产检查器显式要求两份许可证；`.gitignore` 仅放行 `OFL.txt`，不放行其余 KaTeX dist 构建物；VS Code/Obsidian 构建脚本现有范围包含 Plab 目录，但本轮未构建或核验新包。

**最终验证：**T4 差异独立审计未发现其他明确缺陷；遗漏的许可证随包门禁已补。归档与包资产定向测试 **24/24**（10 项归档工具、14 项资产），文档定向测试 **7/7**；`node scripts/check-docs.js` 为 PASS、errors 0、warnings 3；`npm run check:package-assets` 的 232 项通过；`node --check` 与 `git diff --check` 退出码 0。日志：[定向测试](../tmp/t5-final-targeted-tests-20261229.log)、[文档测试](../tmp/t5-final-docs-test-20261229.log)、[文档质量门](../tmp/t5-final-check-docs-20261229.log)、[资产门](../tmp/t5-final-assets-20261229.log)；汇总[最终验证 JSON](../tmp/t5-final-validation-20261229.json)。OFL 在 `.gitignore` 中明确放行；MIT/OFL 文件正文均复核完整。测试/源代码修改前参考副本位于 `tmp/t5-before-20261229/`，本轮交接文档修改前副本与 SHA256 位于 `tmp/t5-docs-before-final-20261229/`。

**未执行与当前边界：**未运行 `npm test` 全量（T2 原 462/427/35 失败仍未重验，完整回归仍需另行授权），未构建/打包/安装/发布/推送，未触碰共享 `dist/`、`release/`、真实 `vcsop/`、vault、账户、正式 c/HTML 或用户数据；没有归档/隔离真实文件，也没有永久删除。工作区 `package.json.version` 与 Obsidian manifest 目前均读为 1.0.57，本轮未编辑版本字段；其出现来源仍无法由本轮证据判定。`scripts.test` 只追加了归档测试入口。真实清理须另有明确授权。

## T2 故障诊断与未完成项（排障检索入口）

本节汇总 T2 隔离全量回归中可复用的故障线索。原始测试运行是 Node 官方 **462 tests / 427 pass / 35 fail，退出码 1**；旧后处理器漏认 `ℹ` 汇总行而误报“summary 缺失”。`✔`/`✖` 输出标记数不是测试用例数。排查时先看原始日志与真实退出码，再使用[汇总纠正记录](../tmp/t2-regression-summary-correction-20261229.json)，不要把旧分析 JSON 当作官方汇总。

| 症状/失败域 | 已确认原因与修复 | 后续排障/未完成项 |
| --- | --- | --- |
| Slide 在 CRLF 输入下丢页、字段或渲染/保存断言连锁失败（13项） | `js/slide-c.js` 的换行归一表达式因优先级问题返回原文；已先统一 CRLF/CR 为 LF 再做 NFC。 | 若再现，优先比对 LF/CRLF 等价用例与 `normLines()`；完整 41 文件回归未重跑。 |
| Windows CRLF 模板下 `/plab/` 首页注入、CSP、HEAD/gzip 或重启测试失败（9项） | `hosts/plab/preview-data.js` 注入规则只匹配 LF；已兼容 CRLF 并保留模板行尾。 | 检查真实模板行尾及注入后的响应，不以单项首页断言推断所有服务行为；全量待重验。 |
| 恢复场景默认后文件格式/字节改变（1项） | `hosts/server.js` 原先解析 seed 后 JSON stringify；现改为原子写回 seed 原始 UTF-8 文本。 | 用原始 seed 字节哈希验证恢复保真；不要把格式重排误当内容等价。 |
| DeckScript/P13 静态源码断言仅在特定行尾失败（4项） | 测试读取层假设 LF；已在读取/断言层统一行尾，未改产品文本。 | 若只在 Windows/CRLF 失败，先核对测试输入字节与标准化边界。 |
| framework catalog 在干净 worktree 缺省失败（1项）；Plab VM 找不到相对模块（1项） | catalog 测试曾依赖默认用户 catalog，VM 测试按测试文件目录解析模块；已改独立 `tmp/` 数据根/受跟踪 seeds 与 `createRequire(extPath)`。 | 检查环境变量是否在加载服务模块前设置、测试是否误用用户数据根，以及 require 的基准入口。 |
| 干净 checkout 资产检查/构建失败，继发静态服务失败（4项） | 失败时三个 Plab vendor 文件未跟踪，未进入 detached worktree；服务失败为资产缺失级联。当前 HEAD 已跟踪这三个文件。 | 这是 T2 失败审计时的历史状态；本轮 T5 已补齐 KaTeX MIT/OFL，并把两份许可证列为资产门禁必需项。若未来复制到新 worktree，先确认跟踪资产已包含。 |
| 文档/版本质量门有两个阻断（2项） | `package.json` 为 1.0.56、Obsidian manifest 为 1.0.55，质量门 VSIX 快照为历史 1.0.45。 | 属于既有基线，不是 T2 修复；用户 manifest 与版本均未改。需用户决定并更新有效基线后再判断质量门，不把历史包说成当前包。 |

上述确认修复后的定向测试为 **106/106** 与 Slide 补跑 **20/20**，共126项通过；证据见[定向摘要](../tmp/t2-fix-targeted-20261229.json)和[Slide补跑摘要](../tmp/t2-slide-followup-20261229.json)。这不是全量验收：41个测试文件的全量回归、完整构建均未重跑，T2 仍未通过；用户已要求另行明确授权完整重验。202项已恢复且哈希匹配，永久删除0；任何清理须等完整回归通过并满足原授权条件，不能以定向测试替代。

详细分类、修改入口和边界见[T2审计报告](../tmp/t2-audit-report-20261229.md)。版本基线仍待用户决策；KaTeX MIT/OFL 来源已由 T5 核实补齐。不得通过改版本、覆盖 manifest 或忽略缺失资产来“消除”失败。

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
| 全量测试 | `npm test` | 以真实日志的最后汇总计数为准，当前脚本包含 41 个既有测试文件并新增 `test/archive-project-files.test.js`（共 42 个测试文件；本轮未跑全量） |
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

P-DB 的 1.0.45 VSIX 结构/模块/哈希与隔离服务核验是历史记录，不代表当前包。T4 21:49左右曾只读核验 1.0.56 VSIX/Obsidian 目录；最终审计时当前现存 1.0.57 VSIX与Obsidian目录资产均通过只读检查。`tmp/docs-baseline.json` 已按最终核验更新为1.0.57，更新前1.0.56快照逐字保存在 `tmp/docs-baseline-historical-1.0.56-20261229.json`，1.0.45旧快照逐字保存在 `tmp/docs-baseline-historical-1.0.45-20261228.json`。本任务未运行打包、安装或发布命令。T1 归档清单见 [manifest](archive/2026-12-pre-1.0/manifest.json)，T1/T2/T3/T4 实际验证见 [批次计划与执行记录](superpowers/plans/2026-12-29-archive-cleanup-plan.md)。
不把写入成功当生成完整；不把 Windows 模拟当 Mac 实机通过；不把测试计划勾选当用户验收成功。本轮尚未实测的界面交互保留现有自动回归证据边界，不伪造浏览器截图。

## 历史与下一步

历史索引见 [HISTORY.md](HISTORY.md)。P-DA/P-DB、T0与T1已在各自授权范围内完成；T1只归档索引列明的11份文档。T2全量官方汇总462/427/35、退出码1；失败已分类，已完成126项定向测试，但完整全量尚未重跑，因此T2未通过。获批202项已按manifest恢复、树哈希202/202匹配，永久删除0；三个 vendor 文件当前均已跟踪，KaTeX MIT/OFL 来源已核实并随包补齐。完整重验需另行授权。WMI命令行查询被拒，14个Code进程用途无法判断，不停止进程。T3仅永久删除用户明确授权的 `vcsop/backups/testdata/`（295文件、116个子目录，不含根目录、6,261,971 B）；其他五个指定路径清点时不存在。T4已完成安全范围检查、修复和现存资产只读核验；最终复核观察到未提交1.0.57版本字段与相应发布物变化，来源未能判定，本任务未运行打包/安装/发布。T3/T4详情与证据见[本轮计划记录](superpowers/plans/2026-12-29-archive-cleanup-plan.md)、[T3/T4执行汇总](../tmp/t3-t4-execution-20261229.json)及[T4最终验证](../tmp/t4-final-validation-20261229.json)。T5工具/许可范围已实施，真实归档计划未应用。

本轮T1/T2证据：`docs/archive/2026-12-pre-1.0/manifest.json`、`tmp/t1-final-validation-20261229.json`、`tmp/t1-*-20261229.log`、[`T2分类报告`](../tmp/t2-classification-20261229.md)、[`T2元数据JSON`](../tmp/t2-inventory-20261229.json)、[`T2初始提议快照`](../tmp/t2-cleanup-proposal-20261229.json)、[`T2预检`](../tmp/t2-transfer-preflight-20261229.json)、[`T2转移最终状态`](../tmp/t2-transfer-execution-20261229/final.json)、[`T2回归日志`](../tmp/t2-regression-full-test-20261229.log)、[`T2汇总纠正`](../tmp/t2-regression-summary-correction-20261229.json)、[`T2审计报告`](../tmp/t2-audit-report-20261229.md)、[`T2定向测试摘要`](../tmp/t2-fix-targeted-20261229.json)、[`Slide补跑摘要`](../tmp/t2-slide-followup-20261229.json)、[`T2恢复报告`](../tmp/t2-restore-after-regression-20261229.json)。本轮T3/T4证据：[`执行汇总`](../tmp/t3-t4-execution-20261229.json)、[`T3删除报告`](../tmp/t3-delete-testdata-20261229-2137.json)、[`T3元数据快照`](../tmp/t3-metadata-inventory-20261229-2129.json)、[`T4文档质量报告`](../tmp/t4-docs-quality-20261229.json)、[`Obsidian资产报告`](../tmp/t4-obsidian-assets-postfix-20261229.json)、[`VSIX资产报告`](../tmp/t4-vsix-assets-postfix-20261229.json)。外部目录 `D:\github-code\_backup\raw-evidence` 保留原转移manifest/哈希/事件材料及恢复报告；202个候选均已恢复，不在 `candidate-dirs`。T2未完成永久清理；只有确认KaTeX vendor来源/许可、另行授权完整回归并全量通过且满足原授权条件，才可再次考虑清理。仍待决定/执行：Mac实机验收；长c多段策略；Ollama后续开发；依赖锁元数据审计。Slide新架构与DeckScript预览手风琴/拖拽三项仍按已确认决定暂缓/取消，不自动恢复。
