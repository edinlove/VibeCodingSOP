# VCSOP 1.0 文档维护交接与归档清理计划（P-D0 / P-DA / P-DB文档交接完成；T0～T5按授权范围完成；T5的36份可逆归档/永久删除0；2026-12-31归档审计A-01～A-06修复、44文件502/502）

> 2026-12-29 用户原话：“后续阶段，可否合并成几个重要的阶段。比如两个阶段？评估合并执行是否有风险？如果没有风险就尽快执行。”已将原 P-D1/P-D2/P-D4 合并为 **P-DA**，原 P-D3/P-D5/P-D6 合并为 **P-DB**。原句中的 1.0.45 是当时基线，不代表本轮源码状态。

> **历史说明（2026-12-29）：** 当次 T5 授权仅处理 KaTeX 双许可、工具缺陷与隔离测试；原文和历史记录见 [计划原文](../../history/docs__superpowers__plans__2026-12-29-archive-cleanup-plan-original.md) 与维护入口。实际归档于 2026-12-30 另行明确授权执行，不能把该历史时点状态当成本轮待办。

> **现行交接状态（2026-12-31）：** T2原202项已按历史授权永久删除，共147,222文件、8,509,354,868 B；T5于2026-12-30完成 **36份历史文档可逆归档、永久删除0**，原件在外部备份目录逐字保留。T0冻结计划4,036项全 `keep`、0操作仍有效，不能当T5未执行。T5源对象类型Bug已修复；恢复使用[统一索引](../../archive/archive-index.json)的逐字原件，不盲目使用旧journal。**原始审计A-01～A-06已全部处理，最新完整隔离全量44文件502/502、退出码0，详见[维护入口本轮记录](../../MAINTENANCE.md#2026-12-31-归档审计高等级与中等级修复)**；PKU真实c `.map`修复及浏览器验收保留为前一阶段历史。其他路线仍暂缓。

<!-- BEGIN:ARCHIVE-CURRENT-STATUS
{
  "schema": "vcsop-archive-current-status/1",
  "completedBatches": ["T1", "T2", "T3", "T4", "T5"],
  "pendingBatches": [],
  "t5Moves": 36,
  "t5PermanentDeletions": 0,
  "t0Operations": 0,
  "lastVerifiedDate": "2026-12-31"
}
END:ARCHIVE-CURRENT-STATUS -->

执行总数由 **13 个阶段**变为 **9 个阶段**：P-D0审计、P-DA交接与契约、P-DB规则/质量门/冷启动交接（文档工作完成；原D6实机验收仍未执行）；T0/T1/T2/T3/T4/T5按各自授权范围完成，T5实际执行36项可逆归档、永久删除0；P-D7是执行边界，不另算阶段。所有其他原定开发计划暂缓/延期，执行时间待后续通知，详见[维护入口路线表](../../MAINTENANCE.md#%E6%9A%82%E7%BC%93%E5%BB%B6%E6%9C%9F%E5%BC%80%E5%8F%91%E8%B7%AF%E7%BA%BF%E6%89%A7%E8%A1%8C%E6%97%B6%E9%97%B4%E5%BE%85%E7%94%A8%E6%88%B7%E5%90%8E%E7%BB%AD%E9%80%9A%E7%9F%A5)。

## 一、合并后范围与当前结果

2026-12-30 根目录 Markdown 结构调整按用户批准范围迁移 16 份文档、保留 `DESIGN.md` 与 `README-Config.md` 在根目录；分类导航、逐项映射、哈希、链接与本轮验证见[文档导航](../../README.md)及[结构整理执行记录](2026-12-30-root-markdown-reorganization-proposal.md)。这项文档整理不恢复任何暂缓开发计划。

| 合并阶段 | 原阶段 | 本轮结果 |
| --- | --- | --- |
| P-DA | P-D1 快速上手 / P-D2 架构数据契约 / P-D4 配置版本 | 完成；原七步范围逐项保留 |
| P-DB | P-D3 AGENTS 历史拆分 / P-D5 文档质量门 / P-D6 冷启动交接 | 文档交接主体完成；原 D6 安装、浏览器/mock 实机、截图与 Mac 验收未执行，相关勾选项恢复未完成 |
| T0～T5 | 归档清理六阶段 | T0/T1/T2/T3/T4/T5按授权完成；T2历史全量478/478后202项永久删除；T5完成36份文档可逆归档、永久删除0；T0冻结清单4,036项全keep、0操作不是T5未执行；2026-12-31审计修复后最新44文件502/502 |

**P-DB 批次风险判断（历史记录）：** 当时只改文档、新增质量门及修正文档核验工具，不触碰应用功能、场景内容、真实 vault、账户 Key、14729 或用户交付包；迁移使用逐字 SHA256 与回滚副本，冷启动使用独立数据根/端口。该历史判断不代表本轮 T0 的测试或交付。

**本轮 T0 范围：** 只生成元数据清单和只读计划、检查版本与路径并更新本计划；不读取受保护目录内容，不触碰真实 vault、账户 Key、14729、release 或 dist，不移动或删除文件。原计划实机验收仍未完成。

P-DB 历史实测（当时源码 1.0.45）：全量 **452/452**、失败 **0**、**41 文件**；文档门阻断 **0**、警告 **3**；隔离端口 **14797**，九页入口及七项状态 GET 均 HTTP200；VSIX SHA256 **CD3BDBE7DD3DAAF130BBF3ECE92B586C25C4FB898C5A0AE438A44B98008830F3**。这些是 P-DB 执行时的证据，不代表本轮 T0 的测试结果。未执行浏览器 UI/CDP、真实模型、发布包重打包安装或 Mac 实机验收。具体证据见 [维护入口](../../MAINTENANCE.md)、[历史索引](../../HISTORY.md)、tmp/docs-coldstart.json、tmp/pdab-full-test.log、tmp/pdab-package-check.json。

## 二、P-D0 审计（已完成）

#### P-D0：文档、引用、配置与版本基线审计（只读）

- [x] 建立 `docs/MAINTENANCE.md` 作为接手总入口：维护对象、文档地图、当前状态、待决策、执行命令、数据保护、发布与回滚。新建前先确认存放位置，不在根目录再放一套重复手册。

- [x] 逐份审计根目录维护文档：`README.md`、`README-EN.md`、`README-Config.md`、`README-MetadataLogic.md`、`AGENTS.md`、`CHANGELOG.md`、`DESIGN.md`、`LICENSE`；记录章节、最后更新时间、版本、验证状态、错误命令、失效链接、重复内容与推荐去向。

- [x] 审计 `config.json` 与平台实际配置的区别。仓库 `config.json` 当前仅含 `{"debugLog":true}`，不能把平台数据根下的 `config.json`、`plab/plab.json`、`voice2md/config.json`、`api/accounts.json` 当成同一文件，也不能公开 Key。

- [x] 审计版本源：源 `package.json.version` 为用户维护的单一来源；`hosts/obsidian/manifest.json.version` 必须一致；`md2mind.installedVersion` 和暂存 VSIX 清单由构建同步；`package-lock.json` 当前仍为 1.0.10，列“依赖锁/版本元数据一致性”问题。未经批准不执行依赖升级，不手改 lock 来掩盖问题。

- [x] 只读核对页面、hosts、scripts、seeds、data 路径和测试文件清单；逐项标出入口与依赖，不凭旧文档推断。输出 `tmp/docs-inventory.jsonl`、`tmp/docs-baseline.md`，包括路径、大小、SHA256、引用来源、状态、动作 `keep/update/split/archive/review`。

- [x] 盘点文档所引用的版本、测试数、端口、构建产物、数据根、plab 路径规则、命令；不能把历史批次数当当前结果。基线以最新 Git HEAD、实际测试日志、真实构建日志为准。

交付物：文档审计矩阵、版本/配置差异表、引用关系清单、待用户确认的问题清单。此步不改系统功能，不移动文件。

#### P-DA（P-D1 / P-D2 / P-D4）— 已完成

原维护手册、架构/数据契约、配置版本矩阵合并为一次当前入口交付；历史原文已完整留存。

**原 P-D1：**维护者快速上手与恢复手册

- [x] 写清工具链：Node/npm 版本及依赖安装方式、Windows PowerShell 与 macOS zsh 的差异、路径含空格与中文的处理、文件编码/CRLF 不擅自批量转换；当前项目没有把 Node 版本约束写进 `engines`，不要在文档里虚构最低版本。

- [x] 写清开发命令与验证命令：`npm test`、按 `package.json.scripts.test` 启动测试、`npm run build`、`npm run build:vscode`、`npm run build:obsidian`、`npm run check:package-assets`、独立端口启动服务与停止方式。`npm run serve:dist:watch` 是开发预览，不进入生产安装流程；说明共享 `dist` 重建冲突，禁止多个 watch/构建并发写同一目录。

- [x] 写清三端安装/重载：VS Code 安装 VSIX 后完全退出重启或 Developer: Reload Window；Obsidian 更新目录后重新加载/重启；网页刷新与前端 `?v=` 缓存规则分别说明。安装后先确认“安装版本”而不是看包文件名。

- [x] 写清数据位置：`<数据目录>/vcsop/` 是服务数据根，VS Code 宿主值不得覆盖 plab.json。给出用户选择数据目录与 plab vault 的原生命令；macOS 上 `D:\…` 不是本机绝对路径，不自动拼接或裁剪。

- [x] 写清备份与恢复：Library、场景、框架、voice2md 任务/结果、plab.json、API 账户分别备份什么；自动备份位置与保留策略；真实数据只在用户批准后迁移。说明“数据目录/vcsop”与 Obsidian Vault 本身不是同一个概念。

- [x] 写清安全边界：API Key 不进入 Git、日志、截图、提示词或文档；发布包不包含 `vcsop/api`；删除/归档/发布/提交必须授权，不把“测试数据清理”扩成真实用户数据处理。

交付物：可独立执行的 `docs/MAINTENANCE.md` 快速入口，以及数据恢复/卸载检查表。验收时让接手者在临时数据目录按文档执行，不操作真实库。

**原 P-D2：**架构、数据契约与模块入口说明

- [x] 画一张代码地图：Vite 页面入口 → `src/pages/` 页面模块 → 共享 `src/core/`；`hosts/server.js` 后端路由与静态资源；`hosts/extension.js` VS Code 宿主；`hosts/obsidian/main.js` Obsidian 宿主；`hosts/plab/site-config.js` 单一 plab 配置来源。

- [x] 分别列 Prompt、Optimization、HistoryLog、Frameworks、DeckScript、Slide、plab、voice2md、设置页的入口、输入、输出、持久化位置、依赖的种子与测试。文档指向源码入口，不复制一大段可能过时的实现。

- [x] 定义关键契约：a/b/c 与 Slide 的分工；场景覆盖与场景默认的优先级；场景编辑只差分保存，不裁剪/拆分用户列表；c 完整完成才写正式产物，失败/截断只保留草稿；HistoryLog 与 DeckScript 生成记录路径分开。

- [x] 列出数据 schema、文件命名、原子写、UTF-8 字节限制、重名冲突、并发保存顺序、任务状态与中断恢复；把“写入成功”和“生成完整”分开，不能用半截内容凑正式结果。

- [x] 说明 `config.json`、`library/index.json`、`framework.json`、`framework-config.json`、`meta.json`、`seed.json`、plab.json、voice2md/config.json、tasks.json 与模型账户文件的用途和归属；真实账户数据只标路径，不示例真实 Key。

- [x] 说明前端懒加载、缓存 `?v=`、静态资源哈希、种子只补缺失、运行时打包白名单、VSIX 与 Obsidian 目录布局；避免接手者把源码资源直接当生产包。

交付物：`docs/ARCHITECTURE.md`、`docs/DATA-CONTRACTS.md`，附准确源码链接与最小流程示例。README 只保留入口与最关键约束，详细说明按需链接。

**原 P-D4：**配置、版本与三端入口矩阵

- [x] 建立 `docs/CONFIG-MATRIX.md`：每个配置项的所属宿主、真实文件、默认值、相对/绝对路径规则、保存入口、生效时机、重置方式、安全限制。明确“页面配置”和“用户浏览器 localStorage”与持久化 JSON 的区别。

- [x] plab 专项写清：plab.json 是唯一目录来源；旧 VS Code md2mind.plabVaultDir 已停用、启动不覆盖；原生命令选择文件夹后原样保存、成功后清旧值；网页、Obsidian、VS Code 选择均写同一文件。macOS 重复路径未实机验收前保留风险说明，不宣称已根除。

- [x] 版本专项写清：源版本 → Obsidian manifest → 打包暂存 VSIX 清单 → 原生设置显示 → VSIX 内实际 package.json；`package-lock.json` 是依赖元数据审计项。不要以 zip 名称、旧 release、缓存页面或 installedVersion 用户手改推断安装版本。

- [x] 三端入口矩阵：VS Code 数据目录/原生 plab 选择/查看运行信息；Obsidian 数据目录/启动控制/plab 浏览/安装版本；网页服务 URL 与本地监听/远程访问边界。Windows/macOS 各列真实命令与故障诊断点。

- [x] 若原生长文本说明会无限撑开布局，采用固定入口/图标悬停信息；截断展示仅影响界面，不得截断真实数据或提示词。

交付物：配置矩阵、版本链图、宿主兼容性清单。README-Config 和 README-MetadataLogic 中的现行说明与此保持一致，历史表述迁入档案，不静默删除。

**实施与验收记录**

- 已交付：README.md / README-EN.md / README-Config.md 的当前入口、AGENTS.md 现行规则、docs/MAINTENANCE.md、docs/ARCHITECTURE.md、docs/DATA-CONTRACTS.md、docs/CONFIG-MATRIX.md。

- 原根文档 8 份全文已逐字迁入 docs/history，迁移前字节和 SHA256 见 docs/history/manifest.json；回滚副本 tmp/pdab-doc-backup/20261228T195426Z。README-MetadataLogic 保留历史全文，只加现行提示横幅。

- 源码入口和数据契约以只读源码审计与回归验证为依据；没有修改场景内容、用户库、Key、vault 或真实生成物。README 的经典脚本 ?v= 精确引用表和格式规则保留，并被既有 p13 测试验证。

- 快速上手、错误恢复、三端版本、数据路径、缓存、权限和备份边界均进入维护入口；数据恢复需要用户执行，未对真实数据演练。

#### P-DB（P-D3 / P-D5 / P-D6）— 文档交接完成；原 D6 实机项未执行

原现行规则/历史分离、质量门、冷启动交接合并为一次文档交付；下列原 D6 的范围原样保留，没有执行安装、浏览器/mock 实际交互、截图或 Mac 验收，未实施项不勾选。

**原 P-D3：**AGENTS 当前规则与历史批次分离（保留完整历史）

- [x] 将 `AGENTS.md` 收敛为“接手前必读 + 当前不可破坏的规则 + 最近验证状态 + 执行/交付标准 + 已知风险 + 文档索引”。已暂停/待决策项必须明确标注，不能伪装成现行任务。

- [x] 历史批次逐字迁入 `docs/history/development-batches.md` 或按批分的明确历史目录，附原始标题、日期、证据文件路径与索引；历史中的“推荐/待实施/临时命令”标记为历史，不作为当前规则。

- [x] 将现行规则拆成权限边界、数据安全、单一配置来源、版本与缓存、测试与证据、文档维护、发布与恢复七类；历史条目保留上下文，不直接删除。

- [x] 统一批次记录格式：原话要求、改动范围、根因/决策、文件入口、验证结果、构建与包哈希、未验证项、用户下一步、遗留决策；不能把计划勾选直接写成实机验收成功。

- [x] 在维护手册写明“改数据契约/场景/宿主配置/版本/缓存/打包时，要同时检查哪些测试与文档”；为新工程师提供一条可复制的自检流程。

交付物：精简现行 AGENTS + 完整历史入口 + 统一批次模板。迁移前后核对历史原文 SHA256，只在确认完整保留后切换链接。

**原 P-D5：**文档质量门与过期提醒（先自动检查，再全面重写）

- [x] 新增文档检查脚本（名称、接口与运行命令先列入本计划，获批后实施）：Markdown 相对链接存在、代码路径存在、必需章节齐全、版本源一致、禁用泄露密钥、失效命令/端口提示、归档链接可恢复。未知网络链接与历史引用不强行判错，标“需人工确认”。

- [x] 基线采用生成区块，例如 `<!-- BEGIN:CURRENT-BASELINE -->`，仅自动写日期/HEAD/版本/测试计数/构建结果；手写章节不自动覆盖。计数来自实际日志，失败时写“失败/未执行”，不能沿用上次成功结果。

- [x] 文档检查分 `errors` 与 `warnings`：缺必需文件、链接断裂、版本不一致、Key 泄露为阻断；历史计划/旧版本引用、待实机验证项、文档语言未翻译为警告，列出待办，不误删历史。

- [x] README 首屏只留快速开始、常用命令、三端入口、数据保护；完整历史改为可追溯链接。英文 README 的版本、入口、命令与中文保持一致，未完成翻译明确标识，不能只写“开发中”就省略安全提醒。

- [x] CHANGELOG 记录功能/接口/配置/数据/版本变化，AGENTS 记录不可破坏规则与验证证据，DESIGN 记录现行设计，历史文档保留原结论与替代关系；同一事实只指定一个权威来源，其他位置链接引用。

交付物：自动检查脚本、生成基线说明、文档质量标准、阻断与警告清单。检查必须不调用真实模型、不写用户数据。

**原 P-D6：**新工程师冷启动与交接验收

- [ ] 在临时数据根/独立端口完成演练：获取代码 → 安装依赖 → 全量测试 → 前端构建 → 隔离服务启动 → 打开各页面 → 构建双端包 → 安装/重载 → 确认原生版本和实际数据根。**本轮完成全量测试、隔离服务及九页/状态 HTTP 核验；双端包构建、安装/重载和原生实机显示未执行。既有 node_modules 未重新安装。**

- [ ] 用 mock/隔离账户验证 Prompt→Library→Optimization、DeckScript a/b/c 草稿与完整保存、HistoryLog、Slide、voice2md、plab，不调用真实账户、不生成真实模型费用。说明哪些测试必须人工操作浏览器、哪些可用自动测试。**本轮未执行浏览器/CDP 或实际 mock 交互演练；历史测试证据保留，不作为本轮界面验收。**

- [ ] 按“零上下文接手者”走一遍：只读维护手册和当前规则，能否找到模块入口、数据文件、配置来源、运行命令、测试命令、发布命令、恢复方式、尚未决策项；记录卡点并修正文档。**本轮已做文档入口、路径与契约审计及自动检查，未完成独立零上下文人工走查。**

- [ ] 演练数据故障：plab 路径不存在/跨系统路径/绝对路径不追加；API Key 未配置/测试失败；端口占用；版本不匹配；中断任务草稿与正式结果隔离。确认错误信息给原值、配置文件、数据根与恢复入口，不能仅显示一句“服务错误”。**本轮仅验证隔离根与原样 vault；未做上述全组实际故障演练，既有自动回归不能替代。**

- [ ] 验收记录保存 `tmp/docs-coldstart.json`、日志与关键截图；摘要与路径写入维护手册。没有 Mac 环境的部分明确标记“待用户实机验证”，不伪称通过。**JSON/日志及维护手册入口已保存；本轮未生成关键界面截图，Mac 实机仍待验证。**

- [ ] 交接清单最终包含：当前文档地图、快速开始、架构/数据契约、配置矩阵、现行规则、历史索引、构建发布命令、测试与证据、待决策、风险、回滚方式、真实数据/密钥保护边界。**文档清单已交付，但该原项含实机验收的最终交接条件未完成，须用户审核并完成保留项后关闭。**

交付物：可重复的冷启动验收记录、问题修正清单、交接包入口。用户审核后，才进入完整文档重写和归档移动。

**实施与验收记录**

- docs/MAINTENANCE.md 是当前唯一维护入口；AGENTS 原 254859 B 完整历史保留为 docs/history/agents-original.md。原计划全文也在 docs/history/docs__superpowers__plans__2026-12-29-archive-cleanup-plan-original.md，逐字校验不重写。

- 质量门：scripts/check-docs.js 检查 12 份当前文档、8 份历史逐字副本；scripts/update-docs-baseline.js 只替换标记区块。新增 test/docs-quality.test.js 6 项并加入 scripts.test，未放宽真实链接、历史哈希或必需章节。

- 修复包核验的宿主平铺映射：源码预检保留 hosts/，包清单使用 packageRequired；原 package-assets 回归补了平铺断言，未更改发布逻辑。

- **P-DB于2026-12-29时点实测（历史基线，源码1.0.45）：**全量452/452、失败0、41文件；最终文档检查errors 0、warnings 3（源标题、源安装枚举、依赖锁元数据）。冷启动使用实际数据根tmp/pdab-work、端口14797，九页及入口HTTP200，七项状态GET200；数据根不追加vcsop，绝对vault原样解析。最终交接核验另见tmp/pdab-verify.json/log；不代表当前源码或本轮T2结果。

- 用户 VSIX 1.0.45 只读核验 404 ZIP 条目（402 文件）、14248248 B，SHA256 CD3BDBE7DD3DAAF130BBF3ECE92B586C25C4FB898C5A0AE438A44B98008830F3；标题和默认安装枚举 1.0.45。三宿主模块 VSIX 内字节与当前源码一致。源标题/枚举 1.0.44 是既有打包暂存边界，不手改。

- **保留项**：浏览器 UI/CDP、实际 mock 故障演练本轮未执行；双端重打包/重装、真实账户模型与 Mac 实机启动验收未执行。PD-B 的文档交接主体完成，但不宣称原 D6 的交付实机验收完成。原 D6 的未实施范围恢复 [ ]，不由合并阶段或测试勾选代替。

## 三、P-D7：执行顺序、批准边界与完成条件

**2026-12-29当时的阶段顺序记录（历史状态）：**已获两阶段合并执行授权并完成P-DA/P-DB文档范围；T0与T1按授权完成。彼时T2全量汇总462/427/35、退出码1，202项恢复并哈希核验，失败已分类且完成定向修复，但全量尚未重跑。此后T2于2026-12-30完成478/478重验，原202项经既有及追加精确授权全部处置；T3/T4已完成各自范围。**2026-12-31现行状态：T5已完成36份文档可逆归档、永久删除0；PKU真实c `.map`修复保留为前一阶段历史，归档审计A-01～A-06修复后最新完整隔离全量44文件502/502。其他暂缓路线见[维护入口](../../MAINTENANCE.md)。**

文档维护完成条件已满足：当前入口存在、源码/种子路径存在、必需章节齐全、历史副本字节与 SHA256 一致、当前全量测试和隔离 HTTP 成功。交付实机验收仍保留：Mac 双端安装/重载、原生版本显示、真实目录选择、浏览器 UI/CDP 与真实模型未取得本轮证据。用户需要确认 Mac 或指出仍失败项，不能把文档“完成”写成安装“通过”。

## 四、归档与临时文件清理（T0～T5按范围完成；T2清理202/202；T5可逆归档36项、永久删除0）

### T0：冻结与清单（已完成；只读盘点，无数据移动或删除）

- [x] 记录 `git rev-parse HEAD`、`git status --short`、版本号、工作区数据根、plab 实际目录和 `plab.json` 路径。活动服务未运行，故不把工作区配置冒称为运行时数据根。

- [x] 生成带时间戳的 JSONL/CSV 清单，记录路径、大小、时间、类型、Git 跟踪、引用检查状态和候选动作。大型目录按类别汇总，不读取文件正文或哈希全部文件。

- [x] 生成带时间戳的归档计划，所有 4,036 条记录默认 `keep`，操作数为 0。原 `tmp/archive-cleanup-inventory.jsonl`、`.csv` 和 `tmp/archive-cleanup-plan.json` 已存在，因此保留旧文件，不覆盖。

- [x] 保护 `vcsop/`、用户 vault、`.git/`、seeds、备份、node_modules 和 `.quarantine`；仅核对已配置 vault 路径是否存在。14729 未监听，未停止或启动服务。

**T0 执行记录（2026-12-29 16:44，Asia/Shanghai）：** HEAD `d5949589d3ae1bdf6447dfd9b313999ad65e9afe`，采集时工作区干净。源码版本 1.0.56 与 Obsidian manifest 1.0.55 不一致；本轮只记录差异，没有修版本。`MD2MIND_WORK_DIR` 与 `MD2MIND_CONFIG_FILE` 均未设置，14729 未监听。工作区配置文件 `D:\github-code\vcsop\VibeCodingSOP\vcsop\plab\plab.json` 的 `vaultDir` 指向 `D:\github-code\vcsop\VibeCodingSOP\vcsop\plab-vault`，路径存在；没有递归读取 vault 或用户数据内容。

本轮清单共 4,036 条，受保护标记 7 条，扫描错误 0；全部候选动作为 `keep`，归档/删除操作为 0。未计算源文件哈希；仅对新生成的清单文件计算完整性哈希。旧 T0 清单生成于 2026-12-28，原样保留。

交付物：[JSONL 清单](../../../tmp/archive-cleanup-inventory-20261229T1629.jsonl)、[CSV 清单](../../../tmp/archive-cleanup-inventory-20261229T1629.csv)、[只读计划 JSON](../../../tmp/archive-cleanup-plan-20261229T1629.json)、[哈希与快照摘要](../../../tmp/archive-cleanup-t0-manifest-20261229T1644.json)。计划文件更新前备份见 `tmp/pre-t0-archive-plan-20261229-1629/backup-manifest.json`。没有 `--apply`，没有产生移动或删除。

**计划更新后的质量验证：** `node --test test/docs-quality.test.js` 共 6 项，5 项通过、1 项失败，进程退出码 1。失败测试报告 `manifest-version`（源码 1.0.56、manifest 1.0.55）及 `vsix-version`（`tmp/docs-baseline.json` 是 2026-12-28、源码/VSIX 1.0.45 的旧快照，与当前源码不同步）两项既有版本阻断。未修改 package、manifest、VSIX 或旧基线，也未运行全量测试。输出见[质量门日志](../../../tmp/docs-t0-quality-20261229.log)。

### T1：文档归档与入口收敛

- [x] 建立 `docs/archive/README.md`、批次索引与 `manifest.json`，记录版本边界、归档原因、原始路径、保留政策、逐项哈希和恢复方法。

- [x] 保留现行维护手册、待决策入口与待实机验收材料；从已完成/已替代文档中选择本轮获准的 11 项。

- [x] 将本批次明确的早期排查、验证、实现计划与旧开发路线共 11 份文档归档；原文保留，除必要 Markdown 相对链接外不以摘要替代。

- [x] Builder 衔接方案 V1/V2 归档；V3 留在根目录作为当前设计入口。

- [x] 归档 `VCSOP-整合qflab方案评估.md`；`VCSOP-整合plab方案评估.md` 仍留在原处。

- [x] 当前状态与旧开发路线原文归档；当前入口由 `AGENTS.md`、`docs/MAINTENANCE.md` 与本计划承接。

- [x] D16、D18、D19 计划归档并保留索引与既有验证边界；D29 长 c/Slide 评估继续保留在原处。

- [x] 将 HTML 单文件、生成记录/模型选择、voice2md 三期三份文件重命名为实施记录，并明确已实施项与已取消项；未伪称已运行服务重新验收。

- [x] 所有 11 项均使用 `git mv`；归档前哈希备份可在 `tmp/t1-prearchive-20261229/` 核验，6 项逐字一致、5 项仅改必要相对链接。

- [x] 更新归档文件和保留文档的相关 Markdown 相对链接；最终检查归档目录 13 份 Markdown 的 40 个本地链接，以及根 Markdown 与 `docs/`（排除 `docs/history/`）中指向已迁移目标的 33 个入链，均无缺失；`docs/history/` 逐字副本未修改。V3 Builder 与 Prompt/HistoryLog 的 5 处 V1/V2/D3 入链修复已记入批次 manifest。

- [x] 建立短版 `docs/archive/README.md` 作为唯一归档总入口；根目录未增加归档副本。

**T1 执行与验证记录（2026-12-29；用户原话：“请执行 T1 任务。”）**

- 归档 11 项：迁移前来源哈希与归档目标均逐项记录于 [`T1 manifest`](../../archive/2026-12-pre-1.0/manifest.json)；迁移日志与原文备份留在 `tmp/`，本轮不清理。

- 版本只读事实：`package.json` 1.0.56、Obsidian manifest 1.0.55、`package-lock.json` 1.0.10；未修改版本、依赖、发布包或缓存。归档工作树基于 HEAD `b3b7d55741126ef54d85f2b2d70e3d08f6a7a45e`，未提交。

- 后续审计在用户提交 HEAD `e2c05a5247d35a49b585e08ac846af77fc3eac17` 发现 README 常用命令表把 `npm run serve:dist` 与 `npm run serve:dist:watch` 混在单次预览一行；本地已修为“构建后单次预览”和“开发监听预览”两行，尚未提交。用户提交不重置、不覆盖。

- README 修复后于 2026-12-29 18:43 首次复跑；后续最终完整复核的准确时间以验证 JSON `recordedAt` 为准，汇总见 [`T1 最终验证 JSON`](../../../tmp/t1-final-validation-20261229.json)，日志为 `tmp/t1-check-docs-20261229.log`、`tmp/t1-docs-quality-test-20261229.log`、`tmp/t1-diff-check-20261229.log`。最终质量门 errors 2、warnings 3、退出码 1；两个既有阻断仍是 manifest 1.0.55 与源 1.0.56 不一致、`tmp/docs-baseline.json` 中 VSIX 1.0.45 快照过期；三个警告为源原生标题、安装枚举与 lock 元数据。定向测试 6 项中 5 通过、1 失败、退出码 1，唯一失败由同两项阻断触发。未获版本/基线修改授权，均未修改。最终 `git diff --check` 退出码 0。manifest 核验 11 项哈希不匹配 0；归档 13 份 Markdown/40 个本地链接、迁移目标 33 处入链均无缺失，未发现旧方案文件名残留。

- 未运行全量产品测试、构建、打包、安装或真实模型；它们不属于本批次。T1 期间一次临时全文搜索误读了 `vcsop/backups/testdata/` 下一份 Markdown，仅只读、未修改/移动/删除；后续搜索已限制在仓库文档范围。

- `scripts/archive-project-files.js` 当前确实存在，但未运行、未修改；其功能审查仍属于未批准的 T5。

- 恢复单份归档原文：先确认原路径不存在并检查 manifest 的 `archiveContentStatus`。`byte-identical` 项在 `sourceSha256` 与 `archiveSha256` 相同后可用 `git mv`；`necessary-relative-link-updates` 项若要恢复逐字原文，必须从 `tmp/t1-prearchive-20261229/<sourcePath>` 备份校验 `sourceSha256` 后恢复。撤回链接改动按当前 diff 逐项处理，不对工作区执行批量重置，也不自动删除归档副本。

建议只归档“明确完成或明确被替代”的文档。当前维护文档、决策入口、发布手册不打包归档。

### T2：临时产物分类与可恢复清理

**T2 只读盘点与提议记录（2026-12-29；用户已授权 T2）：** 首轮成功扫描范围仅 `tmp/`，扫描元数据、不读内容、不算源文件哈希、不跟随链接；报告统计 247,977 个文件、70,281 个目录、12,216,549,633 B，跳过 6 个 symlink/reparse 条目。提议列出 202 个一级候选目录：Chrome 150、Edge 34、`d*-work` 6、`d*-dist` 3、`pptr` 1、`npm-cache` 1、其他 profile/CDP 7；分类数字仅为路径启发式，不能视为已确认可删。扩展名启发式计数：`.log` 4,312、`.out.json` 16、`.png` 31,065，`output.md`/`c-task(s)` 路径匹配 521（不是已验证草稿数）。用户于 19:12 明确批准全部 202 项可恢复转移。14 个 `Code.exe` 命令行未能检查，无法判断其是否引用候选；14729、14797、14798 无 TCP 监听，不停止任何进程。初始提议 `hold` 快照保留不覆盖；清单及分类见 [`T2 inventory`](../../../tmp/t2-inventory-20261229.json)、[`T2 classification`](../../../tmp/t2-classification-20261229.md) 与 [`T2 cleanup proposal`](../../../tmp/t2-cleanup-proposal-20261229.json)。

**T2 可恢复转移执行记录（2026-12-29 19:38；阶段性历史状态）：** 只读预检202/202项存在且文件数、字节数、最新修改时间与原inventory一致，未发现链接或目标冲突。执行器逐项计算源文件SHA256并将文件树同卷rename到 `D:\github-code\_backup\raw-evidence\candidate-dirs\<relativePath>`，之后对每一归档树重新计算并核对；共202/202成功，0跳过、0回滚、0失败。源侧文件清单147,222条、8,509,354,868 B；294,444次file-hash是源扫描与归档复核各一次。外部核验材料为 `D:\github-code\_backup\raw-evidence\t2-transfer-20261229-manifest.json`、`t2-transfer-20261229-file-hashes.jsonl`、`t2-transfer-20261229-events.jsonl`、`t2-transfer-20261229-status-snapshots/` 与 `t2-transfer-20261229-final.json`；本地摘要为 [`T2 transfer final`](../../../tmp/t2-transfer-execution-20261229/final.json)。

**T2 隔离全量回归及失败恢复（2026-12-29 19:54–20:05，原执行记录）：** 在detached worktree（HEAD `e2c05a5247d35a49b585e08ac846af77fc3eac17`）按 `package.json.scripts.test` 对应的41个测试文件参数运行，`VCSOP_BUILD_LOCK` 指向副本 `tmp/vcsop-build.lock`；进程退出码1。原始日志正式汇总为462 tests / 427 pass / 35 fail；旧后处理漏认Node `ℹ` summary，错误记为缺失。427个 `✔`、71个 `✖` 是输出标记，不能当测试总数。该次运行当时未诊断失败；后续审计已逐项分类，见[`T2审计报告`](../../../tmp/t2-audit-report-20261229.md)。主工作区 `dist/` 测前后均341文件、15,996,689 B，指纹 `B0D88B3374BE3C777C920B4C5AD25B46232D4D43215F91907614ABFD5B520335` 一致；无release构建或打包。

按失败恢复授权，以原transfer final manifest将202项全部rename回原 `tmp/<relativePath>`；恢复后逐树重算SHA256，202/202匹配，147,222文件、8,509,354,868 B；外部归档候选路径均已移空，永久删除0。证据：[`回归日志`](../../../tmp/t2-regression-full-test-20261229.log)、[`汇总纠正`](../../../tmp/t2-regression-summary-correction-20261229.json)、[`恢复JSON`](../../../tmp/t2-restore-after-regression-20261229.json) 与外部 `D:\github-code\_backup\raw-evidence\t2-restore-after-regression-20261229.json`。**截至2026-12-29记录形成时，T2尚未通过，完整回归尚未重跑；此历史结论已由2026-12-30隔离重验（478/478通过）及原授权范围清理更新，当前结果见下方记录与[维护入口](../../MAINTENANCE.md#2026-12-30-%E5%BD%93%E5%89%8D%E7%BB%93%E6%9E%9Ct2-%E5%85%A8%E9%87%8F%E9%87%8D%E9%AA%8C%E6%9D%A1%E4%BB%B6%E6%B8%85%E7%90%86%E4%B8%8E-t5-%E8%BE%B9%E7%95%8C)。**

**旧清理建议（2026-12-29提议，非当前清单）：** 下列 `tmp/` 类别仅为当时待审核的候选方向；不得把它们视为仍存在、当前删除授权或新的执行目标。原202项的当前处置见2026-12-30记录：202项均已在既有及追加精确授权下永久删除；未授权范围不变。

- [ ] `tmp/edge-*` 浏览器 profile、缓存与旧 CDP profile：浏览器关闭且无调试进程后列入可重建候选。先登记；默认最后删除，不搬进文档归档。

- [ ] `tmp/d9-work`、`d18-work`、`d19-work`、`d22-work` 等夹具：核对是测试数据而不是真实用户数据；最终验收后清理。d19 的真实故障记录只读复制证据不能被误认成用户新任务。

- [ ] `tmp/d*-dist`、固定快照代理与 staging：确认没有运行服务引用后清理；构建/打包脚本可重新生成。

- [ ] `tmp/*.log`、`*.out.json`、`*.png`：先按任务前缀分组。对最终发布、Mac 三端启动、plab 路径、模型截断、保存恢复等关键证据，保留精选摘要、哈希与关键截图；不长期保留每个中间截图。

- [ ] 草稿/临时文件与正式数据分开：`output.md` 若仍在 c-task 草稿区，不能当正式 c 删除；正式 c 与任务账本需要用户单独批准。

- [ ] `tmp/cdp.js` 是隔离测试客户端，可保留；若后续继续复用，再移入明确的开发工具位置，不能进入生产插件包。

- [x] 按用户指定在外部 `D:\github-code\_backup\raw-evidence` 创建归档区；初始核验目录为空；截至2026-12-29转移后因全量回归失败，202项已按manifest全部恢复且当时未保留候选归档副本。2026-12-30处置结果见下方记录。

- [x] 对获批的全部202项逐项记录源/目标并计算SHA256；曾完成可恢复同卷转移202/202，失败后恢复202/202；恢复后树哈希202/202匹配、永久删除0。执行清单见外部 `raw-evidence` manifest/哈希清单，恢复报告见 `tmp/t2-restore-after-regression-20261229.json`。

- [x] **历史执行（2026-12-29）：**隔离全量回归退出码1；Node汇总462/427/35，旧后处理漏认 `ℹ` 行已更正，35项失败已分类；当时仅完成定向测试106/106与Slide补跑20/20。完整重验和当前处置见下方2026-12-30记录。

建议原始日志和中间图片放在项目外，而不是 `docs/` 下。它们不进 Git、不进 release，避免项目再次膨胀。

#### 2026-12-30 T2 全量重验与追加授权后的最终清理（执行完成，202/202）

**用户原话与授权范围：**“先授权 T2 全量重验，把这个处理完”；此前用户明确授权原提议的 202 项在全量回归通过后可永久删除。只处理原 202 项，不扩展路径；遇 `EPERM`/锁定、reparse、元数据变化或校验问题跳过并记录，不停止进程。

**2026-12-30 当前隔离回归（追加T5修复后）：**在 detached worktree，`core.autocrlf=false`；将主工作区字节覆写到 236 个 tracked 文件，并镜像 41 份文档检查证据，按当前 `package.json.scripts.test` 运行 42 个测试文件。Node 官方汇总 **478/478 通过、0 失败、退出码 0**。构建锁与测试数据根均在测试副本；未重写共享 `dist/`、未调用真实模型。证据：[当前官方结果 JSON](../../../tmp/t5-audit-full-recheck-20261230.json)、[完整日志](../../../tmp/t5-audit-full-recheck-20261230.log)。HEAD `d4b961ef6cf709b197cd21d19d111fef5e8ea6cc`；`package-lock.json` SHA256 `69ECFD0FAFCDE9562FDB3E93A1C2938D494AA66E0C77C4EB34CAC908B74D3F83`，本轮未编辑。

**处置前校验及最终清理结果：**原202项原清单树哈希 **202/202匹配**。首次暂存到第52项 `chrome-d14-1798436024258` 遇到 `EPERM`；此前暂存的51项全部回滚并复核，永久删除0，见[首次失败报告](../../../tmp/t2-final-cleanup-20261230.json)及[journal](../../../tmp/t2-final-cleanup-20261230.journal.jsonl)。随后按原授权完成其余201项删除。用户于2026-12-30追加明确授权原唯一暂留项后，以该项原聚合树哈希 `6e59c61eef366aff6a632c263b4d3971aecf5d5d46a20dd7c8d1223f51512012` 及外部逐文件清单1,464/1,464复核；仅一次同卷移动至外部暂存，移后及永久删除前再次验证均匹配，继而一次永久删除成功。现202/202项均已永久删除，合计147,222文件、8,509,354,868 B；外部 `candidate-dirs` 为空，没有停止进程或扩大范围。最后一项证据：[预检](../../../tmp/t2-remainder-authorized-20261230-preflight.json)、[暂存复核](../../../tmp/t2-remainder-authorized-20261230-stage.json)、[最终报告](../../../tmp/t2-remainder-authorized-20261230-final.json)、[journal](../../../tmp/t2-remainder-authorized-20261230.journal.jsonl)。本地/外部最终报告字节一致，SHA256 `F0DE387CFB7E98B8C66794B46B958AD0AE4B4983AAE9D90D1D0D97C1E0AAC845`；外部副本在 `D:\github-code\_backup\raw-evidence\`。

**worktree 与未验证项：**此前三个重验 worktree 的清理状态保持历史记录；本轮新增隔离 `tmp/t5-audit-full-recheck-20261230/`，为保留测试证据暂未清理，构建锁和数据仅在该副本。旧 `tmp/t2-regression-worktree-20261229` 未触碰。没有提交、发布、推送或包构建；Mac、浏览器 UI/CDP、真实模型和宿主手动验收不在本次通过结论内。

**2026-12-30记录时的T5历史边界（已由下段2026-12-31更正）：**当时T5工具/许可验证和源对象类型Bug修复已完成，但没有应用任何真实 T5 清理。T0冻结清单[`archive-cleanup-plan-20261229T1629.json`](../../../tmp/archive-cleanup-plan-20261229T1629.json)有4,036项、全部 `keep`、`operationCount=0`，没有现行精确白名单；未用旧 `tmp/archive-cleanup-plan.json` 候选替代授权。此前唯一 `EPERM` 项现已按追加授权处理，不再是待办。其余原定开发计划均按用户要求暂缓/延期，执行时间待通知，详见[维护入口路线表](../../MAINTENANCE.md#%E6%9A%82%E7%BC%93%E5%BB%B6%E6%9C%9F%E5%BC%80%E5%8F%91%E8%B7%AF%E7%BA%BF%E6%89%A7%E8%A1%8C%E6%97%B6%E9%97%B4%E5%BE%85%E7%94%A8%E6%88%B7%E5%90%8E%E7%BB%AD%E9%80%9A%E7%9F%A5)。

**现行更正（2026-12-31）：** 上段为2026-12-30记录时的历史边界。2026-12-30已明确授权并完成36份历史文档可逆归档、永久删除0；T0冻结4,036项全keep仍不改。现恢复依据见[统一归档索引](../../archive/archive-index.json)，原件备份与链接修复后归档哈希分列，不盲目执行旧journal回滚。2026-12-31原始审计A-01～A-06已全部修复，最新44文件502/502及预检身份见[维护入口](../../MAINTENANCE.md#2026-12-31-归档审计高等级与中等级修复)。

### T3：产品数据根与测试数据备份单独审查（指定路径处置完成）

- **授权状态：** 用户于2026-12-29先批准六个目标的限定只读元数据清点，之后明确授权“`vcsop/backups/testdata/` 可以直接永久删除”。只执行该精确路径的永久删除，不扩展至 `vcsop/` 其他数据；不读取文件名或正文、不制作内容备份、不处理 vault、真实 c/HTML、模型账本或发布产物。

- [x] 只读列出 `vcsop/backups/testdata/`、`voice2md/results`、`voice2md/reports`、`deckscript/history`、`slides/`、`logs/` 的路径边界、数量与时间；以元数据清单记录来源线索。结果见 `tmp/t3-metadata-inventory-20261229-2129.json`。

- [x] 按新增精确授权于2026-12-29 21:37永久删除 `vcsop/backups/testdata/`。删除前295个文件、116个子目录（不含根目录）、6,261,971 B；reparse跳过0、枚举错误0；删除后复核目标不存在。未读取文件名或正文，未制作内容备份。报告见 `tmp/t3-delete-testdata-20261229-2137.json`。

- **清点与处置结果：** 目标位于受保护 `vcsop/` 数据树且来源未验证；没有因扩展名推断内容或扩大检查。其他五个指定路径清点时均不存在、未触碰。原记录“116个目录”现明确为“116个子目录（不含根目录）”；源码/测试未发现对该精确路径的运行时引用，证据汇总见 `tmp/t3-t4-execution-20261229.json`。

- **T3 当时文档验证（历史时点）：** 清点阶段 `git diff --check` 退出码0；当时文档质量门 errors 1/warnings 3、退出码1，原阻断为 `tmp/docs-baseline.json` 的旧VSIX 1.0.45快照；质量测试5/6。随后T4已更新当前快照并修复标题识别逻辑。该时点“T2完整全量仍未重跑”已由2026-12-30全量重验更新；当前结果见上方记录与维护入口。

- [ ] 保留真实学习笔记、用户场景、Library、框架、plab vault 与真实 c/HTML；只处理确认属于测试任务、且可重新生成的输出。

- [ ] 模型调用记录与任务账本如确属测试且要清理，先归档一份脱敏记录：保留模型、时间、finish_reason、字数与任务 ID，移除全文、账户 Key、密钥、headers 和 URL token。

- [ ] 备份日志已有自动保留策略，本计划不重复实现另一套轮转；若改保留天数，单独配置并备份，不直接删除所有 backups。

- [ ] 数据操作必须包含计划清单、备份、原子写或移动、校验和、失败回滚记录。默认不动真实 `vcsop/` 数据。

### T4：依赖、构建与 Git 忽略规则

- [x] 检查缺失忽略项，并新增 `/.manus/mcp-results/` 与 `/.mcp-results/`；使用 `git check-ignore` 验证。保留根 `.DS_Store`（6,148 B，已忽略，未删除）；根 `.mcp-results/` 当时不存在。

- [x] 检查 `.coze/`、`.manus/` 与 MCP 结果用途：保留根 tracked `.coze` 和18个 tracked `.manus` JSON（164,280 B），只忽略结果子目录；未移动或归档这些项目配置资产。

- [x] 不删除当前 `node_modules`、共享 `dist`；将前端构建输出隔离到 `tmp/t4-build-output-20261229/`（58文件、2,226,548 B），没有重写共享 `dist/` 或 `release/`。Vite经典 `<script>` 缺 `type=module` 警告为非阻断提示。

- [x] 修复资产检查器的 Obsidian host 模块平铺路径映射及缺项报告覆盖问题，并补回归测试；源码资产预检230项、现存 Obsidian 目录225项、VSIX 225项均通过。另修复文档质量检查器对含有效构建标识的版本标题识别，并新增回归测试。定向测试与包只读核验结果见下文及 `tmp/t3-t4-execution-20261229.json`。

- [x] T4初始只读快照：当时源码、Obsidian manifest、VSIX版本均1.0.56；Obsidian目录405文件、19,778,036 B；VSIX 406 ZIP条目、14,216,818 B，SHA256 `41D1A949A53B4DB5C40A559699D79479498B11488BDA7A6C0CA8F2E767E7E2F8`。VSIX资产核验通过；这不是重打包、安装或实机验收，后续时间点见下一条。

- **后续只读复核（22:00）：** T4原始快照记录的是1.0.56；随后观察到 `package.json` 和 `hosts/obsidian/manifest.json` 存在未提交1.0.57版本字段变化，并出现1.0.57 VSIX及更新的Obsidian目录。来源无法从当前证据判定；本任务没有运行打包/发布命令、没有修改这些版本字段或release文件。现存1.0.57 VSIX内部版本/标题/安装枚举一致，406 ZIP条目、14,216,887 B，SHA256 `35DC3ED1196ABAC6D9724521EB2444982F1A2D00A94E4CA1FB59948D81976C63`；Obsidian目录405文件、19,778,272 B；两者资产检查225项通过。刷新质量门快照前，1.0.56快照已备份至 `tmp/docs-baseline-historical-1.0.56-20261229.json`（2,245 B，SHA256 `5ECCA64FDBB51FB9279B423E887B3D7EC2BD8B8F3E9ED6342866CACE18B82A44`）。文档质量测试7/7、质量门errors 0/warnings 3。

- **T4 时间点的未决/未授权记录：** 不删除旧 release、`dist/`、`node_modules/` 或根 `.DS_Store`；本任务未运行打包、安装、发布或推送命令。源码 VS Code 原生标题/安装枚举及 `package-lock.json` 元数据警告未改；当时 KaTeX vendor 树未发现许可证文本。其后 T5 已按官方来源/本地字体元数据补齐 MIT 与 OFL 并加入资产门禁。旧1.0.45 VSIX仅为历史快照；1.0.56与1.0.57各自核验事实按时间点留档。Mac实机、浏览器UI/CDP、真实模型均未验收。

### T5：归档实现工具与 KaTeX 许可补齐（2026-12-29历史记录；工具验证通过）

- [x] 按用户授权先审查既有 `scripts/archive-project-files.js`；修复 journal 回滚保护白名单、报告目标覆盖/reparse、内容树哈希、apply HEAD、锁定项跳过与日志失败恢复、journal complete/partial 状态。计划仍默认为 dry-run，apply 显式要求 HEAD。

- [x] 支持 `keep / archive / quarantine / delete-candidate`；不接受通配删除或项目外目标；保护真实 `vcsop/`、vault、源码、发布目录，归档只接受当前清单白名单，隔离只接受 `tmp/` 一级路径。

- [x] 路径 `..`、符号链接/reparse 与目标占用拒绝；哈希纳入每个文件内容和空目录；锁定项逐项跳过并记录，其他独立项可继续；移动后校验或报告写入失败会尝试恢复并记录结果。

- [x] `delete-candidate` 仅转入 `.quarantine/`，报告给出七天 `quarantineUntil`；无最终删除 CLI/函数，到期不自动删除，任何后续清理须另获用户授权。

- [x] 从本地 WOFF2 元数据汇总 20 个文件的 12 个 KaTeX 保留字体名；`plab/assets/vendor/katex/LICENSE` 随代码列 MIT，`plab/assets/vendor/katex/dist/fonts/OFL.txt` 随字体列 SIL OFL 1.1 与准确版权/RFN。资产检查器显式要求两文件；`.gitignore` 只放行 OFL 文本。

- [x] 增强 `test/archive-project-files.test.js`；11 项归档工具测试加入 `package.json.scripts.test`。保留工作区 `package.json` 与 manifest 当前可见的 1.0.57 字段，本轮未编辑版本字段。

- [x] T4 代码差异独立只读审计未发现其他明确缺陷；发现 T4 包资产门未强制 KaTeX 双许可证，已在 T5 补测并修复。最终归档/包资产定向测试 24/24（10+14），文档定向测试 7/7；文档质量门 errors 0、warnings 3；源码资产门 232 项通过；`node --check` 与 `git diff --check` 退出码 0。日志和汇总见 `tmp/t5-final-*-20261229.log`、`tmp/t5-final-validation-20261229.json`。

- **T5时点未执行边界（2026-12-29）：**只在 `tmp/` 隔离夹具演练工具；当时没有给真实归档计划传 `--apply`，没有真实文件移动或删除、全量 `npm test`、构建、打包、安装、发布或推送。T2当时的原始462/427/35、退出码1尚未复验；2026-12-30已另获授权完成全量重验，结果见本计划当前记录。报告与 journal 分别原子写入、不构成跨文件事务；移动与 journal 更新间崩溃时必须先人工核验源/目标与内容哈希。旧v1目录元数据journal因不能验证字节已拒绝自动回滚。最终证据：`tmp/t5-final-targeted-tests-20261229.log`、`tmp/t5-final-docs-test-20261229.log`、`tmp/t5-final-check-docs-20261229.log`、`tmp/t5-final-assets-20261229.log`、`tmp/t5-final-validation-20261229.json`；许可来源见 `tmp/t5-katex-license-sources-20261229.md`。`tmp/t5-before-20261229/` 保留源/测试修改前参考副本，`tmp/t5-docs-before-final-20261229/` 保留最终交接修订前文档及 SHA256。

**T5 用户授权与交付记录（2026-12-29 22:16 起）：** 用户原话：“1、KaTeX vendor 许可文本仍待核实是什么意思？可以给我处理么？2、审计上一阶段任务的执行过程中是否有错误与Bug，如果有，要修正。3、实施下一阶段。”仅实施许可材料、T4 差异审计及归档工具/测试；没有将授权扩大为对实际清理计划进行移动或删除。此句为当时边界；2026-12-30的T2结果与T5无精确目标、零操作的当前边界见本计划当前记录及[维护入口](../../MAINTENANCE.md#2026-12-30-%E5%BD%93%E5%89%8D%E7%BB%93%E6%9E%9Ct2-%E5%85%A8%E9%87%8F%E9%87%8D%E9%AA%8C%E6%9D%A1%E4%BB%B6%E6%B8%85%E7%90%86%E4%B8%8E-t5-%E8%BE%B9%E7%95%8C)。

**T5 用户授权与交付记录（2026-12-29 22:16 起）：** 用户原话：“1、KaTeX vendor 许可文本仍待核实是什么意思？可以给我处理么？2、审计上一阶段任务的执行过程中是否有错误与Bug，如果有，要修正。3、实施下一阶段。”该时点仅实施许可材料、T4差异审计及归档工具/测试，没有将授权扩大为真实文件移动或删除；这是2026-12-29的历史范围记录。用户于2026-12-30另行明确授权T5历史文档可逆归档，实际移动36项，详情见下方当前记录及[维护入口](../../MAINTENANCE.md#2026-12-30-t5-%E6%8E%88%E6%9D%83%E6%B8%85%E7%90%86%E4%B8%8E%E4%BA%A4%E6%8E%A5)。

许可由两条独立许可材料组成：KaTeX v0.16.22 上游 [MIT LICENSE](https://raw.githubusercontent.com/KaTeX/KaTeX/v0.16.22/LICENSE)；字体通过 KaTeX 上游 [#339 字体许可澄清](https://github.com/KaTeX/KaTeX/issues/339) 确认 SIL OFL 1.1，官方正文 [OFL.txt](https://openfontlicense.org/documents/OFL.txt)。本地 20 个 WOFF2 的 nameID 13/14 确认版权、12 个 RFN 与许可 URL。本地 JS SRI 与 README 中 v0.16.22 示例匹配，CSS SRI 不匹配，不据此宣称整棵树同一版本。详细可追溯记录为 `tmp/t5-katex-license-sources-20261229.md`。

归档工具仅在 `tmp/` 临时夹具执行可逆移动/回滚验证；内容哈希包含文件字节和空目录；报告路径受项目内 JSON 与 reparse 限制；apply 需要 expectedHead；部分 journal 可只回滚已移动项；捕获到日志写入失败时尝试哈希校验后恢复；成功状态为 complete，锁定项跳过并记录；隔离报告标记七天冷静期，不实现最终删除。跨文件写入的崩溃边界及旧 v1 目录 journal 限制已在上文记录。2026-12-29工具/资产测试24/24、文档测试7/7，质量门errors 0/warnings 3，资产232项通过；该日期T5执行未运行全量、打包或真实清理。2026-12-30审计新增发现并修复归档白名单仅约束路径、不约束源对象类型的Bug：计划校验与apply再检要求普通文件，`sameMeta()`比较对象类型；目录及apply期间类型替换均有回归。T2隔离全量42文件478/478、工具/资产定向测试25/25、资产232项通过。文中“真实清理未执行”仅为2026-12-29时点；2026-12-30授权归档执行见下方当前记录。

### 2026-12-30 T5 用户追加授权后的可逆文档归档

用户原话：“确认执行T5并清理。即使没有白名单等，只要记录好清理的日志，告诉我哪些文件移动到哪里了，就可以了。如果是删除操作，可以把这些文件先备份到我给你提供的文件夹‘D:\github-code_backup’。”

按冻结的36项清单，将36份普通历史文档（原始合计823,228 B）从项目根可逆移动至 `docs/archive/2026-12-pre-1.0/original/`；没有永久删除。36份逐字备份位于 `D:\github-code\_backup\raw-evidence\t5-cleanup-20261230T0943\original\`。逐项源/归档/外部备份映射、原始与修复后SHA256、字节数、链接变化和恢复步骤见[本批T5 manifest](../../archive/2026-12-30-t5-cleanup/manifest.json)。执行报告与journal、dry-run及更正后核验位于 `tmp/t5-cleanup-execution-20261230T0943.json`、`tmp/t5-cleanup-execution-20261230T0943-journal.json`、`tmp/t5-cleanup-dryrun-20261230T0943.json`、`tmp/t5-cleanup-corrected-verification-20261230T0943.json`。

链接维护仅修复新归档副本内20处和现行/延期文档入链27处；旧T1归档入链8处及 `docs/history/` 历史引用27处为保持历史哈希未改。首次核验的哈希口径错误报告已由更正核验取代；更正后36/36源内容哈希匹配、无内容错误。12份归档副本因必要链接更新而不再与原件字节相同；journal旧目标哈希不用于盲目自动回滚，逐字恢复须从外部备份核验 SHA256 后进行。具体链接日志为 `tmp/t5-link-repair-log-20261230.json`。

T5归档/文档定向测试 `node --test test/archive-project-files.test.js test/docs-quality.test.js` 为18/18通过、退出码0，日志 `tmp/t5-final-focused-tests-20261230.log`。文档质量门12份当前文档、8份历史副本，errors 0、warnings 3（源安装版本枚举、源设置标题、lock元数据），PASS，JSON为 `tmp/t5-final-doc-quality-20261230.json`；`git diff --check` 退出码0，三项命令退出码汇总见 `tmp/t5-final-validation-20261230.json`。该步骤未重跑全量 `npm test`、未构建或打包；T2全量42文件478/478为独立此前记录。范围外的T0冻结计划4,036项全 `keep` 未触碰；真实用户数据、vault、c/HTML、release、共享 `dist/` 和其他延期开发计划未清理或修改；没有改版本、提交、发布或推送。

## 五、处理清单与推荐动作

T1已按授权归档11份文档；本次T5再按最新授权可逆归档36份历史文档，完整清单见本节manifest。T2旧失败记录为2026-12-29的462/427/35、退出码1，后续定向测试126/126；2026-12-30最新隔离全量42文件478/478通过、退出0，并按既有及追加明确授权永久删除原202项全部目标。完整证据及范围见上方T2记录与[维护入口](../../MAINTENANCE.md#2026-12-30-%E5%BD%93%E5%89%8D%E7%BB%93%E6%9E%9Ct2-%E5%85%A8%E9%87%8F%E9%87%8D%E9%AA%8C%E6%9D%A1%E4%BB%B6%E6%B8%85%E7%90%86%E4%B8%8E-t5-%E8%BE%B9%E7%95%8C)。T3只删除已获明确授权的精确路径 `vcsop/backups/testdata/`；T4安全范围工作完成；T5工具/许可验证和归档源类型Bug修复完成，36项已按本轮授权移动且永久删除0；T0冻结清单4,036项全 `keep`、`operationCount=0`，不代表本轮36项归档未执行。其他开发与验收路线均按用户要求暂缓，见[维护入口路线表](../../MAINTENANCE.md#%E6%9A%82%E7%BC%93%E5%BB%B6%E6%9C%9F%E5%BC%80%E5%8F%91%E8%B7%AF%E7%BA%BF%E6%89%A7%E8%A1%8C%E6%97%B6%E9%97%B4%E5%BE%85%E7%94%A8%E6%88%B7%E5%90%8E%E7%BB%AD%E9%80%9A%E7%9F%A5)。

| 对象 | 推荐动作 | 限制 |
| --- | --- | --- |
| 当前 README / AGENTS / 设计 / 维护入口 | 保留 | 历史原文已经逐字留存；不重复归档当前入口 |
| 根历史 VCSOP-\*.md、已完成计划 | T1 归档11项；T5另按授权归档36项并留逐项manifest | 仅本轮明确列出的36项已移动；其他当前决策/Slide/长 c 文档不自动归档 |
| 原T2获批的202个 `tmp/` 一级候选 | 全量重验478/478通过后，原202项已按原授权及追加精确授权全部永久删除 | 处置范围仅原202项；其他 `tmp/` 内容不因旧分类表或候选建议自动获得处置授权 |
| `vcsop/backups/testdata/` | 已按用户对该精确路径的明确授权永久删除 | 未读取文件名/正文、未制作内容备份；不得扩展到 `vcsop/` 其他数据 |
| 旧 release/dist/node_modules、依赖锁 | 保留；T4只完成只读资产审查和隔离前端构建 | 未删旧包/目录、不改依赖锁；如需清理或重打包须另行决定/授权 |
| seeds/vendor/voice2md 测试音频、plab vault、真实数据根 | 保留 | 当前资产/用户数据不是垃圾 |

## 六、当前待用户确认与未执行项

- **T2当前结果：**最新隔离全量42个测试文件478/478通过、退出码0；原202项全部按授权永久删除。首次尝试暂存的51项已回滚、永久删除0。详细报告与边界见上方当前记录与[维护入口](../../MAINTENANCE.md#2026-12-30-%E5%BD%93%E5%89%8D%E7%BB%93%E6%9E%9Ct2-%E5%85%A8%E9%87%8F%E9%87%8D%E9%AA%8C%E6%9D%A1%E4%BB%B6%E6%B8%85%E7%90%86%E4%B8%8E-t5-%E8%BE%B9%E7%95%8C)。

- **T5当前边界：**36份历史文档可逆归档已完成，永久删除0；T0冻结清单4,036项仍全 `keep`、操作数0，不属于额外目标。不得扩大清理范围。归档白名单源对象类型Bug已修复；旧v1目录journal拒绝自动回滚，崩溃后报告/journal须人工核对；12份链接修复件恢复时应使用外部逐字备份，不以旧移动journal哈希自动回滚。[统一索引](../../archive/archive-index.json)固定原件/归档/备份字节口径和恢复优先级，恢复预检仅检查、不自动恢复。

- Mac/三宿主安装与交互、浏览器 UI/CDP、真实模型验收尚未执行；自动测试不代替实机证据。按用户要求，这些及其他原定开发路线全部暂缓/延期，执行时间待通知，索引与源计划见[维护入口](../../MAINTENANCE.md#%E6%9A%82%E7%BC%93%E5%BB%B6%E6%9C%9F%E5%BC%80%E5%8F%91%E8%B7%AF%E7%BA%BF%E6%89%A7%E8%A1%8C%E6%97%B6%E9%97%B4%E5%BE%85%E7%94%A8%E6%88%B7%E5%90%8E%E7%BB%AD%E9%80%9A%E7%9F%A5)。

- 长 c 多段合并与 Ollama 仍待决策/开发；Slide 新架构暂缓；预览手风琴、拖拽比例、放大时大模型区60%三项永久取消，不重开。

- 版本与依赖锁记录有时间边界：T0/T1时曾记录源码1.0.56与Obsidian manifest 1.0.55不一致；T4只读快照为二者1.0.56；2026-12-29最终审计观察到工作区二者均为未提交1.0.57，来源不明且本任务未修改。`package-lock.json` 1.0.10及用户未提交哈希保留，不升级、不覆盖。T5时点文档质量门为 errors 0、warnings 3；当前文档验证以本轮运行结果为准。

- 版本由用户维护；不自动提交、发布、重装、重启14729或改真实账户/vault。

## 七、历史基线（逐字保留）

以下旧批次计划与数字仅用于追溯，不作为当前版本验收。

### 历史基线（P-D0 审计前，保留）

以下为第 23 批计划原文，不再作为当前版本/验证状态使用。

当前 Git HEAD 为 `53153c9 收尾工作前的备份`，用户维护版本为 **1.0.42**，第 23 批全量测试 **446/446**（40 个测试文件，`tmp/d23-full-test.log`），原生 plab/版本定向测试 39/39（`tmp/d23-target-test.log`）。测试中途用户将源版本从 1.0.41 改为 1.0.42，一致性回归立即发现 Obsidian 清单尚未同步；按源版本重同步后通过，证明“源版本 → 原生清单”检查有效。Mac 上最后一次仍报完整 POSIX 路径重复；新包尚未经用户在 Mac 实机验证，不能把“已修复”当作已验收。统计数量只用于定位，不是删除或移动授权。

| 位置 | 规模 | 性质与处置方向 |
| --- | --- | --- |
| 根目录 `VCSOP-*.md` | 约 60 份 | 历史阶段文档与当前方案混放；先审状态，再归档历史，当前入口保留并修正链接 |
| 根维护文档 | `README.md` 98 KB；`AGENTS.md` 242 KB | 过长，部分旧批次结论与现行入口混放；拆分当前规则与历史，不删历史原文 |
| `tmp/` | 224780 个文件 / 约 10.6 GB | 忽略目录，含浏览器缓存、隔离夹具、验证截图、日志与构建暂存；分类清理 |
| `vcsop/` | 1713 个文件 / 约 122.5 MB | 产品数据根，可能含用户资料；只读分类，不按目录名批量删 |
| `docs/superpowers/plans/` | 5 份 | d16/d18/d19 已实施；d29 长 c 与归档计划保留，文档归档清理尚未执行 |
| 根 `backups/` | 约 0.1 MB | 早期阶段 A 备份；核对来源后归档，不能当垃圾直接删 |
| `release/` | 约 45.9 MB | 当前双端产物；Mac 验证前保留 |
| `dist/` | 约 15.3 MB | 可重建产物；不与 release 安装包混为一谈 |
| `node_modules/` | 约 97.6 MB | 开发依赖，不在清理范围；最终如重建依赖，先确认 npm 可用 |
| `plab/`、`seeds/`、`vendor/` | 约 10.3 / 3 / 0.5 MB | 当前代码与随包资产，保护，不归档 |

以上为粗略规模，实际候选清单必须按每个路径记录文件数、字节数、SHA256 与来源证据，不能把“估算”当删除批准。

旧第23批交付证据段（1.0.42）仅历史记录，不冒充当前1.0.45。

## 八、原文与历史

原计划逐字快照：[archive-cleanup-plan-original.md](../../history/docs__superpowers__plans__2026-12-29-archive-cleanup-plan-original.md)（SHA256 `5134965E5C95E1F955BAAF3CA21568E2C94227777EC1A28FC60D5869A56692C6`，32709 B）。当前原文及批次索引见 [HISTORY.md](../../HISTORY.md)；所有既有迁移条目和源文档字节保持不变。
