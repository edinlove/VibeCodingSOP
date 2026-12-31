# VCSOP 维护与交接入口

> **最新接手状态（2026-12-31 定稿）**：文档维护 P-DA/P-DB 已覆盖原 P-D1～P-D6；T0～T5 按各自明确授权完成。归档审计高、中等级 A-01～A-06 已全部处理，A-07/A-08 未扩大处理。T2 原 202 项已永久删除（147,222 文件、8,509,354,868 B）；T5 完成 36 份历史文档可逆归档、永久删除 0；T0 冻结计划 4,036 项仍全 `keep`、0 操作。T1/T5 合计 47 份原件/归档/备份统一索引只读预检通过，不自动恢复。最终完整隔离全量为 **44 个测试文件 502/502、退出码 0**，日志 SHA256 `FE9D34D57D9C811ACC99E56D6A41CEE0593733FCF719008F8436105EC772BFB3`；最终文档专项 32/32、文档门 errors 0/warnings 3，详见下方[最新定稿与交接状态](#2026-12-31-最新定稿与交接状态)。版本为 1.0.58，未提交、重打包、安装或发布；其他开发路线暂缓，执行时间等用户通知，不停止用户进程或扩大数据路径。历史原文见 [AGENTS 历史原文](history/agents-original.md)。

## 当前状态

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

<!-- BEGIN:CURRENT-BASELINE -->

以下表格保留 2026-12-29 T1/T2 执行时的历史观测；最新 T2 重验及条件清理见下方 **2026-12-30 当前结果**。P-DB 的历史基线见 `docs/HISTORY.md`，不作为当前测试数据。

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

### 2026-12-31 最新定稿与交接状态

本节是现行交接基线；此前的“定稿前”记录、T2 失败/恢复、478/478、488/488 日志均为真实历史证据，不覆盖或删除。最新产品/工具测试与归档审计结果来自完整隔离检出，README 和维护入口最后的状态文字更新不改变被测产品/工具字节。

| 项目 | 最终实测身份 | 入口/边界 |
| --- | --- | --- |
| 完整全量 | **44 个测试文件、502/502 通过、失败 0、退出码 0**；`runId=20261231T154749663Z-6984416c`；日志 72,922 B，SHA256 `FE9D34D57D9C811ACC99E56D6A41CEE0593733FCF719008F8436105EC772BFB3` | [原始日志](../tmp/archive-audit-final-full-20261231.log)、[运行身份](../tmp/archive-audit-final-full-20261231.json)、[最终验收报告](../tmp/archive-audit-final-validation-20261231.json)；日志哈希以退出并关闭文件后实际字节为准 |
| 最终交付源码 | **573 tracked + 5 untracked = 578 文件、20,303,442 B**；覆盖指纹 `F86A649ED8192F1C3EC12433DD5F012B1024A20CBF2403B565B562D6F8C774BE`；base HEAD `88cab1d226ba96dab501aa936b5b261e9fe6e21f` | [完整源码快照 v2](../tmp/archive-audit-final-delivery-source-v2-20261231.json)、[交付清单](../tmp/archive-audit-final-delivery-manifest-v2-20261231.json)；573+5 当前工作区字节与隔离测试根逐字一致，保留 CRLF；完整源码外部备份不靠 tmp 保留 |
| 外部交付备份 | 完整源码目录 `D:\github-code\_backup\raw-evidence\archive-audit-remediation-20261231T154749Z\final-delivery-v2\source-working\`，578 文件逐字核对；`manifest-v2.json` 147,930 B，SHA256 `52D60CED07D73AD93C7558FBC1B9C92AB610CAEEF704603ABE9485725D454FDF` | 清单链接到原基础证据清单 `../manifest.json` 和文档证据清单 `../docs-final-ok/manifest.json`；恢复/删除 0；初次快照诊断中间件保留，不冒称最终身份 |
| 最终文档专项 | **32/32、失败 0、退出码 0**；`runId=20261231T155251351Z-93ace877`；日志 3,265 B，SHA256 `636F8B9EF348B354B4B8A459F5854A5735C0B0C3279E049C413ABC168C4E5A23` | [定稿专项日志](../tmp/archive-audit-final-docs-ok-20261231.log)、[质量报告](../tmp/archive-audit-final-docs-ok-quality-20261231.json)；12 当前文档、8 历史逐字副本，errors 0/warnings 3 |
| 文档质量门 | errors **0**、warnings **3**（源原生标题、安装版本枚举、lock 元数据）；没有用改版本或手改枚举掩盖 | [质量工具](../scripts/check-docs.js)；本次 README/维护入口更新后再运行专项与质量门，不能沿用“当时文档门”声称最新文字已测 |
| 归档恢复身份 | T1 11 + T5 36 = **47**；原件 1,022,038 B、备份 1,022,038 B、归档 1,022,058 B；链接调整 25 处；47/47 预检通过 | [统一索引](archive/archive-index.json)、[预检报告](../tmp/archive-audit-final-preflight-20261231.json)、[恢复入口](archive/README.md)；原件与修复后归档字节/哈希不要求相同，不得由归档反推逐字原件 |
| 共享 dist 与版本 | 隔离全量前后共享 dist 均为 **346 文件、16,047,223 B**，树身份 `E2EAE04EC80EB470935D6924800937453E67DD33EA5E32BDAF6E3DF9B0951D1`；源码/manifest 用户维护 1.0.58 | [before](../tmp/archive-audit-shared-dist-before-20261231.json)/[after](../tmp/archive-audit-shared-dist-after-20261231.json)；未重建共享 dist；14729 需用户以后构建、重启和刷新 |

运行带身份的全量命令时，把 `package.json.scripts.test` 的全部参数按数组传入：`node scripts/run-test-evidence.js --log=tmp\full.log --metadata=tmp\full.json --input=tmp\full-source-snapshot.json -- node --test <完整 test 参数>`。工具拒绝覆盖旧日志/报告，隔离运行使用隔离根、独立依赖和构建锁，不写共享 dist。文档修改后先 `node --test test/docs-quality.test.js`，再 `node scripts/check-docs.js`；归档只读预检为 `node scripts\archive-index.js --preflight=docs/archive/archive-index.json`。三个工具都不提供最终删除入口，归档预检也不提供恢复入口。

**未验证与回滚边界**：Windows 自动回归不等于 Mac/三宿主实机、真实模型费用、安装重载或浏览器鼠标键盘全交互验收；PKU 红流式原用户 Slide 尚未重新生成，流式交付物暂不开放逐页字段编辑。用户维护版本 1.0.58；现存 VSIX 仍是旧只读包，不含新增 PKU 流式资产。没有提交、发布、推送、升版本、升级依赖、改真实账户/vault/c/HTML/release，未停止用户进程；tmp 历史与归档均保留。文档回滚优先使用 `tmp/readme-maintenance-current-20261231T235930Z/backup/` 的逐字备份及同目录 `backup-manifest.json`，核对原始 SHA256 后再恢复，不能覆盖用户此后修改。

### 2026-12-31 归档审计高等级与中等级修复

用户原话：“该文件列出来的问题，程度为高和中的，都处理，立即执行。”原始审计与时间边界保留在 [ARCHIVE-CLEANUP-AUDIT](ARCHIVE-CLEANUP-AUDIT.md)，本节仅追加本轮处理结果，不把 2026-12-30 的报告当作当前运行日志。A-07/A-08 低等级未纳入本轮，不伪装已修复；归档正文、原清单、历史副本、用户数据、版本、release 和共享 dist 均未改写。

| 编号 | 本轮处理与入口 | 验证/边界 |
| --- | --- | --- |
| A-01 高 | 维护入口、主计划当前状态统一为 T1～T5 已完成、T5 36 份可逆归档/永久删除 0、T0 4,036 项全 keep/0 操作；重复旧更新横幅移除，带日期历史段保留。新增两份文件一致的 `ARCHIVE-CURRENT-STATUS` 标记 | [维护入口状态](#当前状态)、[计划状态](superpowers/plans/2026-12-29-archive-cleanup-plan.md)；已完成/待执行批次互斥、计数、状态一致性由 [文档质量门](../scripts/check-docs.js) 和归档索引阻断 |
| A-02 高 | 新增 [统一恢复索引](archive/archive-index.json)：47 份，原件/归档/备份逐项 SHA256、固定字节字段、链接变化、原件恢复优先级与来源清单身份 | [索引工具](../scripts/archive-index.js) 仅只读生成/预检；T1 原件 11 份在项目 tmp，不是永久外部备份；T5 原件 36 份在外部记录目录；当前 47/47 源路径不存在、47/47 归档与 47/47 原件备份匹配 |
| A-03 中 | 新增只读恢复预检：来源清单变化、缺件/哈希变化、源路径存在、状态不一致均报告失败；不恢复、不移动、不删除，不自动 journal 回滚 | 缺失备份、目录替换、来源清单改变、目标冲突/拒绝覆盖等专项回归通过；源路径存在时保持 `restoreReady=false`，恢复须另行明确授权、人工核对并更新索引，见 [归档恢复流程](archive/README.md) |
| A-04 中 | 独立 Git worktree `tmp/archive-audit-full-20261231`，复制完整 node_modules，以当前工作区全部 **573 tracked + 5 untracked** 文件逐字覆盖；不以 HEAD 文本归一检出冒充历史 CRLF 原文恢复 | 定稿前快照 [source-final](../tmp/archive-audit-final-full-source-20261231.json)，base HEAD `88cab1d226ba96dab501aa936b5b261e9fe6e21f`；114,015 B，SHA256 `043BF8AE3AAB134B9477C31DEC653F950E3A7184BDD8047086C3D337F698E87A`，源码覆盖指纹 `9D0FD15CEE2FCB7E3840E6905F8F57190930CC22BBECA2F0A3F0AAC7232F552A`；578文件合计20,299,970 B，依赖9,531文件/1,086目录/102,368,593 B/0 symlink，树身份 `E3B748CA05B5E6C7EF9996D0612723C5037F2F98A011BA21644666C94DC5C3E8`。隔离 Git status 的 M 是 CRLF 字节对 LF Git 索引的显示，不复原工作区字节；复现依据完整逐字快照，不声称 Git status 干净。初次source-v2保留为历史；不同快照fingerprint算法不直接等同比较 |
| A-05 中 | 统一字节字段 `originalBytes/archiveBytes/backupBytes/linkChanges`，两份原清单保留；不从链接修复件推断原件 | **47 份**：原件 **1,022,038 B**、备份 **1,022,038 B**、归档 **1,022,058 B**、链接变化 **25**；T1 11 份原件198,810/归档198,976/备份198,810/链接5，T5 36 份原件823,228/归档823,082/备份823,228/链接20。索引首次47,887 B，SHA256 `17B4556DF21AD8E4A2BC987873C2E3B88C4261569E1E7D5D024AAF358D629986`；工具 [构建摘要](../tmp/archive-index-build-20261231.json) |
| A-06 中 | 新增 [运行身份工具](../scripts/run-test-evidence.js)，以参数数组 spawn 命令，退出并关闭日志后读取实际 `logSha256/logBytes`，记录完整命令、退出码、HEAD、运行前后 Git status、运行前输入镜像、依赖锁和数据根上下文 | 新增文件输入无法读取时停止，不启动测试；启动/失败/正常结束均保留身份。`inputsBefore` 仅运行前镜像，不能拿旧输入哈希冒充当前日志校验；[运行校验报告](../tmp/archive-audit-run-verification-20261231.json) 在主工作区与隔离副本校验一致；最终全量与最终文档日志身份见上方最新定稿状态 |

定稿前最终全量于 `2026-12-31T15:47:49.667Z–15:48:54.934Z`（北京23:47:49–23:48:54）运行，`runId=20261231T154749663Z-6984416c`，44个测试文件 **502/502、失败0、退出码0**；[最终原始日志](../tmp/archive-audit-final-full-20261231.log) **72,922 B**，SHA256 **`FE9D34D57D9C811ACC99E56D6A41CEE0593733FCF719008F8436105EC772BFB3`**，[完整运行身份](../tmp/archive-audit-final-full-20261231.json)记录完整参数及输入运行前镜像。日志/身份主工作区与隔离副本相同字节，独立校验通过；未追加后报告。此前[首轮日志](../tmp/archive-audit-full-20261231.log) 72,996 B、SHA256 `85BFC26BA11910388B0942CF8F44E2418132AA9D24E703FF50E64C07583DC1FD` 保留为历史，不冒充最终日志。项目版本仍为用户维护的 `1.0.58`，`package-lock.json` 未改。共享dist隔离测试前后均为 **346文件、16,047,223 B**，树身份 `E2EAE04EC80EB470935D6924800937453E67DD33EA5E32BDAF6E3DF9B0951D1`，[before](../tmp/archive-audit-shared-dist-before-20261231.json)/[after](../tmp/archive-audit-shared-dist-after-20261231.json)一致。定稿前专项 **32/32、退出0**，日志 `tmp/archive-audit-final-focused-20261231.log`，SHA256 `A47B37822912FA5816DF110B5BA27A364804745F23D921C967259D679A8CE32C`；恢复预检 [47/47报告](../tmp/archive-audit-final-preflight-20261231.json)，原件/归档/备份逐项只读身份通过。最终汇总/校验/未验证项见[定稿前验证报告](../tmp/archive-audit-final-validation-20261231.json)；37份证据（954,675 B）逐字外部副本在 `D:\github-code\_backup\raw-evidence\archive-audit-remediation-20261231T154749Z\`，清单SHA256 `CE66266D33BFEB90B5063DC07351452D764C07B65B131B95D3C411FE88F412D8`。以上是 Windows 自动回归，不是 Mac/三宿主实机、真实模型或鼠标键盘全交互验收；未构建安装包、未提交/发布/推送、未清理 tmp 或归档。本段追加记录不改变被测产品/工具；当时文档门和报告身份保持原记录。其后 README/维护入口更新只作交接文档维护，最新核验见上方“2026-12-31 最新定稿与交接状态”。

### 2026-12-31 PKU红流式分页验收

用户要求仅改造“PKU 红答辩（pku-red）”：纯规则、无 AI、固定 1280×720；全篇正文统一字号，溢出自动跨页，不缩字、不截断、不错位。新交付物使用 [语义解析](../js/slide-flow.js)、[真实 DOM 测量与分页](../vendor/pku-ppt/pku-red/assets/flow.js)、[固定字号样式](../vendor/pku-ppt/pku-red/assets/flow.css)。[装配入口](../js/slide-deck.js)只在 `engine === 'pku-red'` 时注入，其他模板保留原渲染；[存储入口](../js/slide-store.js)保存 `data/flow.json` 与分页统计，字段编辑时保留原交付物并返回 409。旧 PKU 交付物没有流式文档，继续固定版式。

| 项目 | 实测结果 | 边界与证据 |
| --- | --- | --- |
| 全量回归 | 真实 c 分组修复后最新 `scripts.test` 42 文件 **488/488 通过、失败 0、退出码 0**（一次全量） | [`最终全量日志`](../tmp/flow-direct-full-test-20261231.log)。此前487/487两轮通过证据保留：`tmp/flow-full-test-20261231.log`、`tmp/flow-full-test-20261231-final-first-pass.log`，不能冒充当前488项。新增混合结构用例在 `test/slide-flow.test.js`，已在统一测试入口。 |
| 真实 c 报错与修复 | 用户原话：“本机上测试结果，页面显示：……Cannot read properties of undefined (reading 'map')……这个文件。”实际文件在 `vcsop/deckscript/history/c/20261229-000723-ad7a32/` 子目录；50,330 B，SHA256 `538da48296b9c3f33565e8e99c0586a6157dd8f4eb711f1d6f3c93fee44c3283`，与manifest源哈希一致 | 只读复现为 `flow.js:247 undefined.map`；正文前导组与H2直接列表/段落组未保存 `blocks`。修复 [`分组生成`](../vendor/pku-ppt/pku-red/assets/flow.js) 两处，增加H3前导、H2直接内容、H3子页与子页后直接段落回归。诊断证据 `tmp/real-flow-diagnostic-report.json`、`tmp/real-flow-diagnostic-dump.html`；原用户 `vcsop/slides/20261231-084010-pku-red` 未覆盖。 |
| 真实 c 浏览器验收 | Windows 无头 Edge 重编译108页、99正文页；缺失块0、纵向/横向溢出0、全文不一致0、字号违规0；正文29.333333px、代码22px；最大占用率0.9905748997995992；原c前后SHA256一致 | [`最终报告`](../tmp/pku-flow-browser-20261231T005523Z/report.json)、[`浏览器DOM`](../tmp/pku-flow-browser-20261231T005523Z/browser-dump.html)；截图 [`目录直接列表`](../tmp/pku-flow-real-screenshots-20261231/p11.png)、[`表格`](../tmp/pku-flow-real-screenshots-20261231/p83.png)、[`代码首页`](../tmp/pku-flow-real-screenshots-20261231/p96.png)、[`末续页`](../tmp/pku-flow-real-screenshots-20261231/p108.png)。仅tmp副本指定页截图，不是鼠标键盘全交互验收。 |
| 扩展合成压力验收 | H2直接章节追加后103页、98正文页；7,003字符长表格单元格完整跨页；正文29.333333px、代码22px；缺失块/溢出/全文不一致/字号违规/横向裁切均为0，最大占用率0.93075；样本SHA256 `0e5d1e52d6d45d9c6af369ea7943f306ca0f678fc5008f98511b15bb468d237b` | 合成长压力样本 [`flow-layout-stress.md`](../test/fixtures/slide/flow-layout-stress.md)；[`最终报告`](../tmp/pku-flow-browser-20261231T005513Z/report.json)。验收脚本兼容真实c，不把合成长表b46当成所有输入必需块；运行时仍逐块比较全文，缺输入文件先失败，不用假报告冒充验收。旧100页报告及四张长表/代码截图为历史证据，保留不删。 |
| 回归审计修复 | 隔离测试副本没有前端 `assets/` 时，Marked 改为编译时加载；keep-alive 用例修正客户端 Agent 复用竞态，并用只读连接计数等待服务器登记在途请求 | [客户端复用竞态说明](../test/server.test.js)；服务端测试 20 次连续 **43/43、退出码 0**，[`稳定性汇总`](../tmp/flow-server-stability-20261231.json)。产品只新增 `getServerConnectionStats()` 诊断，未改空闲回收策略。 |
| 当前版本与既有包 | 用户维护源码/manifest 为 1.0.58；只读核验既有 VSIX 内部版本、标题和安装枚举均为 1.0.58，408 ZIP 条目（406 extension 文件）、14,220,218 B，SHA256 `8B024F8C25ED49FB16D2731C6757E76F87472BC4F24684022D71A5157D85F62A` | [`只读包报告`](../tmp/flow-vsix-readonly-20261231.json)；旧包不含新增 `flow.js/flow.css`，版本快照刷新前已逐字保存 [`1.0.57 历史快照`](../tmp/docs-baseline-historical-1.0.57-20261231.json)，旧 SHA256 `B5DA9FC8FADE592A017241F47FC19E25A0C6472267720782A86BF22F642D7558`。未重新打包、安装或发布；`release/vibecodingsop/` 的旧 Obsidian 观测没有刷新。 |

消息中缺少 `20261229-000723-ad7a32` 子目录的路径确实不存在；通过用户最新Slide manifest找到实际c并已只读处理，不能用合成样本替代真实修复结论。源码修复已完成，但原 `vcsop/slides/20261231-084010-pku-red` 仍是报错版本，需用户重新生成；未获授权不覆盖现有交付物。共享前端 `dist/` 本轮未重建，14729 仍需用户以后构建、重启和刷新加载新代码。没有调用 AI/真实模型，没有修改用户数据或提交、发布、推送；tmp 排障和日志保留。Mac、三宿主实机及浏览器鼠标/键盘全交互验收未执行。流式交付物当前不开放逐页字段编辑；需要修改 c 后重新生成。

最终文档更新后定向门禁32/32、退出码0，日志 `tmp/flow-real-docs-assets-20261231.log`；文档质量门errors0/warnings3（源原生标题、安装版本枚举、lock元数据），日志 `tmp/flow-real-docs-quality-20261231.log`；源码资产234项通过，日志 `tmp/flow-real-source-assets-20261231.log`；`git diff --check`退出码0。

### 2026-12-30 当前结果：T2 全量重验、条件清理与 T5 边界

| 项目 | 当前实测 | 边界、证据与后续 |
| --- | --- | --- |
| T2 全量回归 | HEAD `d4b961ef6cf709b197cd21d19d111fef5e8ea6cc`；隔离 detached worktree；`core.autocrlf=false`，覆写 236 个 tracked 文件为当前工作区字节并镜像 41 份文档检查证据；Node 官方汇总 **478/478、0 失败、42 文件、退出码 0** | 日志 [`本轮T5审计全量日志`](../tmp/t5-audit-full-recheck-20261230.log)，官方 JSON [`全量汇总`](../tmp/t5-audit-full-recheck-20261230.json)。构建锁和数据根在隔离副本；未重写共享 `dist/`、未调用真实模型或执行 Mac/浏览器 UI 实机验收。 |
| 原 202 项核验与处置 | 原清单预检及本轮重算树哈希均匹配；逐项同卷暂存并复核后，最终 **202/202 永久删除**：147,222 文件、8,509,354,868 B；源及外部 `candidate-dirs` 均为空 | 原 [`候选预检`](../tmp/t2-current-candidate-preflight-20261229.json)；已删 201 项报告见 [`阶段报告`](../tmp/t2-final-cleanup-skip-locked-20261230.json)。最后一项本轮 [`新预检`](../tmp/t2-remainder-authorized-20261230-preflight.json)、[`暂存复核`](../tmp/t2-remainder-authorized-20261230-stage.json)、[`最终报告`](../tmp/t2-remainder-authorized-20261230-final.json)、[`journal`](../tmp/t2-remainder-authorized-20261230.journal.jsonl)。最后报告外部副本位于 `D:\github-code\_backup\raw-evidence\`，本地/外部一致，SHA256 `F0DE387CFB7E98B8C66794B46B958AD0AE4B4983AAE9D90D1D0D97C1E0AAC845`。 |
| 原唯一 `EPERM` 项 | `tmp/chrome-d14-1798436024258` 此前因 `fs.renameSync` 返回 `EPERM` 暂留；用户于 2026-12-30 明确授权后单次重验及处置成功。移前、移后及删除前树哈希均为 `6e59c61eef366aff6a632c263b4d3971aecf5d5d46a20dd7c8d1223f51512012`，逐文件清单 1,464/1,464 匹配 | 1,464 文件、92,661,788 B；最终源/暂存路径均不存在，外部候选目录为空。只执行一次暂存和一次删除，没有重试、停止进程或扩大路径；本地/外部证据副本一致。首次失败尝试 51 项回滚、永久删除0，见 [`首次停止报告`](../tmp/t2-final-cleanup-20261230.json)。 |
| `package-lock.json` | SHA256 `69ECFD0FAFCDE9562FDB3E93A1C2938D494AA66E0C77C4EB34CAC908B74D3F83` | 本轮未编辑或覆盖，不升级依赖。 |
| T5 可逆归档（该时点表其余观测保留） | **已执行：36 份普通历史文档、823,228 B 原件、永久删除 0** | [T5 清单](archive/2026-12-30-t5-cleanup/manifest.json)、[统一恢复索引](archive/archive-index.json)；原件在外部备份目录逐字保留，归档必要链接修复不改变原件恢复哈希。冻结 T0 计划 4,036 条全 `keep`、0 操作，不等于 T5 未执行。执行详情见下方 2026-12-30 T5 历史执行段。 |
| T5 归档源类型 Bug | 归档白名单原先只按路径约束；目录若替代白名单文件，曾可能被接受并递归移入归档。现计划预检及 apply 均要求 `lstat` 普通文件，执行元数据比较也包括类型 | 新增原目录与 apply 期间类型变化测试；定向测试 25/25，全量 478/478。`node --check` 与 `git diff --check` 通过；本轮未对真实归档目标 apply。 |
| 测试 worktree | 原三个重验 worktree 的清理状态保持历史记录；本轮新增隔离 `tmp/t5-audit-full-recheck-20261230/`，目前保留，构建锁/数据根仅在副本内 | 未停止进程或删除工作树；共享主 `node_modules` 保持存在。没有提交、打包、发布或推送。 |

### T3/T4 当期执行摘要（2026-12-29；按本轮授权）

| 项目 | 实测结果 | 边界与证据 |
| --- | --- | --- |
| T3 精确删除 | 用户授权后于 21:37 永久删除 `vcsop/backups/testdata/`；删除前 295 文件、116 个子目录（不含根目录）、6,261,971 B；目标复核不存在 | 未制作内容备份、未读取文件名或正文；reparse 跳过 0、枚举错误 0。见[删除报告](../tmp/t3-delete-testdata-20261229-2137.json)及[删除前元数据快照](../tmp/t3-metadata-inventory-20261229-2129.json) |
| T3 审计与余项 | 其余 `voice2md/results`、`voice2md/reports`、`deckscript/history`、`slides/`、`logs/` 清点时均不存在；旧 D13 移动计划保留作历史 | 已修正文档中“116个目录”的歧义；源码/测试未发现对该精确路径的运行时引用。详见[T3/T4执行证据](../tmp/t3-t4-execution-20261229.json) |
| T4 忽略规则与本地资产 | `.gitignore` 新增 `/.manus/mcp-results/`、`/.mcp-results/`；`git check-ignore` 核验通过 | 18 个 tracked `.manus` JSON（164,280 B）与 tracked 根 `.coze` 均保留；根 `.mcp-results/` 不存在；根 `.DS_Store` 为 6,148 B、已忽略、未删除 |
| T4 资产与构建 | 源码预检 230 项通过；现存 Obsidian 目录 225 项与 VSIX 225 项资产核验通过；隔离前端构建输出 58 文件、2,226,548 B | 修复 `--assets` 的 host 模块平铺映射和缺项报告覆盖错误；不重写共享 `dist/` 或 `release/`。报告：[Obsidian](../tmp/t4-obsidian-assets-postfix-20261229.json)、[VSIX](../tmp/t4-vsix-assets-postfix-20261229.json)；原失败报告保留[审计](../tmp/t4-obsidian-assets-20261229.json) |
| 当前现存发布物（只读；22:00 复核） | 工作区源码、Obsidian manifest 与当前 VSIX 均为 1.0.57；VSIX 406 ZIP 条目、14,216,887 B，SHA256 `35DC3ED1196ABAC6D9724521EB2444982F1A2D00A94E4CA1FB59948D81976C63`；Obsidian 目录 405 文件、19,778,272 B | VSIX 标题 `VibeCodingSOP 1.0.57 [B20261229T135253317Z]`，安装枚举 1.0.57。T4 初始 1.0.56 快照及哈希保留；最终 1.0.57 资产只读报告见[VSIX](../tmp/t4-final-vsix-assets-1.0.57-20261229.json)和[Obsidian](../tmp/t4-final-obsidian-assets-current-20261229.json)。不代表用户设备已安装/验收 |
| 质量门与定向测试 | 包资产测试 13/13、文档质量测试 7/7；更新快照后文档质量门 errors 0、warnings 3 | 三项警告为源设置标题、安装枚举滞后及 `package-lock` 元数据 1.0.10。更新前因版本基线仍为1.0.56曾出现1个 `vsix-version` 错误；旧1.0.56快照逐字备份及哈希见 [`historical-1.0.56`](../tmp/docs-baseline-historical-1.0.56-20261229.json)，1.0.45旧快照也保留。最终运行记录见[T4最终验证](../tmp/t4-final-validation-20261229.json) |

**2026-12-29 T4/T5 时点记录（历史状态）：**T4 时间点尚未处理 KaTeX vendor 许可证；其后 T5 已按官方来源及本地字体元数据分别补齐 MIT/OFL，未删除旧 release、根 `.DS_Store`、`dist/` 或 `node_modules/`。前端构建只写 `tmp/t4-build-output-20261229/`；Vite 有经典 `<script>` 缺 `type=module` 的非阻断提示。当时未运行全量测试；此后 2026-12-30 T2 最新全量重验为42文件、478/478通过，条件清理结果见上方当前结果表。Mac 实机、浏览器 UI/CDP、真实模型验收仍未执行。

**最终只读复核补充（22:00）：** T4 执行证据形成时的 1.0.56 源码/包核验仍保留为当时快照。之后观察到工作区 `package.json` 与 Obsidian manifest 的版本字段变为未提交 1.0.57，并出现 1.0.57 VSIX、更新的 Obsidian 目录和 `vibecodingsop.zip`；来源无法从当前证据判定。本任务没有运行打包/发布命令，也没有修改这些 release 文件。只读核对当前 VSIX 内版本/标题/枚举及资产通过；刷新当前基线前，已将 1.0.56 快照逐字备份并核验 SHA256。该快照调整不是版本批准或安装验收。逐项结果见[T3/T4执行证据](../tmp/t3-t4-execution-20261229.json)与[最终验证](../tmp/t4-final-validation-20261229.json)。

**2026-12-29 当时状态（已由 2026-12-30 执行记录更新）：**本任务没有修改版本字段、未提交、未发布、未推送。最终复核看到 `package.json` 与 manifest 均为未提交 1.0.57，仅凭当时证据无法确定该变化来源；不擅自重置或进一步改包。T2 当时全量462/427/35失败，定向修复后尚未重跑；完整状态现见上方“2026-12-30 当前结果”。T3 仅永久删除用户明确授权的精确路径，不能扩展到其它 `vcsop/` 数据。T4 已完成安全范围的忽略规则、资产检查器修复、隔离构建和当前发布物只读核验；本任务没有运行打包或发布命令，未安装或发布包，也未删除旧包。T5工具/许可范围已实施，真实归档计划未应用。WMI 命令行检查受限，14个 Code 进程命令行未知。Slide 新架构暂缓，长 c 多段合并待决策，Ollama 待开发。Windows 自动验收不代替 Mac 实机验收。

## 2026-12-29 T5：归档工具与 KaTeX 许可证（历史；已于2026-12-30执行真实清理）

用户原话：“1、KaTeX vendor 许可文本仍待核实是什么意思？可以给我处理么？2、审计上一阶段任务的执行过程中是否有错误与Bug，如果有，要修正。3、实施下一阶段。”用户授权处理许可证、审计并修复 T4 问题，以及实施 T5 工具工作；没有授权在本轮对真实归档计划执行移动或删除。

**许可证结论：**“许可文本待核”是指仓库 vendored KaTeX 代码与字体没有各自随附的许可文件，并非已发现侵权或可直接归为同一许可证。KaTeX 项目/JavaScript 代码随 MIT 许可；字体文件 nameID 13 独立声明 SIL OFL 1.1。现已加入 [KaTeX MIT 文本](../plab/assets/vendor/katex/LICENSE) 与 [字体 OFL 1.1 文本](../plab/assets/vendor/katex/dist/fonts/OFL.txt)。检查本地 20 个 WOFF2，nameID 1/13/14 得到 12 个字体家族/Reserved Font Names 和版权行：KaTeX_AMS、KaTeX_Caligraphic、KaTeX_Fraktur、KaTeX_Main、KaTeX_Math、KaTeX_SansSerif、KaTeX_Script、KaTeX_Size1、KaTeX_Size2、KaTeX_Size3、KaTeX_Size4、KaTeX_Typewriter；OFL 文件头保留这些名称及 Design Science 2009–2010、Khan Academy 2014–2018 版权。上游依据及 SRI 版本边界见[核对记录](../tmp/t5-katex-license-sources-20261229.md)，含 KaTeX MIT、KaTeX 字体许可讨论、SIL 官方 OFL 和字体元数据来源链接。本地 JS 的 SHA384 与 vendored README 的 0.16.22 示例 SRI 相同，但 CSS SHA384 不同，因此不声称整棵 vendored 树全部同版。

**工具与资产门：**审计原 `scripts/archive-project-files.js` 后修复了 journal 回滚保护白名单、报告覆盖/reparse、内容树哈希、apply HEAD、锁定项处理、移动后日志失败恢复与 journal complete/partial 状态；新哈希确定性纳入文件内容、空目录与路径。2026-12-30 复审另发现明确 Bug：`archive` 白名单仅验证源路径，未约束对象类型，若同一路径被目录替换，可能越界归档其子树。现计划校验时要求 `lstat` 为普通文件，apply 时重查对象类型并拒绝变化，`sameMeta()` 也比较类型；新增原始目录及 apply 前目录替换回归。`delete-candidate` 只会进入 `.quarantine/`；工具不提供最终删除入口，隔离报告标出七天 `quarantineUntil`，到期也不会自动清除。只在本地 `tmp/` 测试夹具实际移动并验证可逆回滚，未执行真实 T5 归档计划。末审阅另修正旧 `sha256-tree-metadata-v1` 目录 journal：其哈希不含内容字节，当前拒绝自动回滚；旧 `sha256-bytes-v1` 文件 journal 仍可按字节哈希校验。报告与 journal 分别原子写入但不是跨文件事务；若进程/系统在移动与 journal 更新之间崩溃，须先人工核对源/目标与内容哈希，不能盲目重试或宣称自动恢复。资产检查器显式要求两份许可证；`.gitignore` 仅放行 `OFL.txt`，不放行其余 KaTeX dist 构建物；VS Code/Obsidian 构建脚本现有范围包含 Plab 目录，但本轮未构建或核验新包。

**2026-12-29 历史验证：**T4 差异独立审计当时未发现其他明确缺陷；遗漏的许可证随包门禁已补。归档与包资产定向测试24/24（10项归档工具、14项资产），文档定向测试7/7；文档质量门errors 0、warnings 3；资产232项通过。完整历史日志与汇总见 `tmp/t5-final-*-20261229.log` 和 `tmp/t5-final-validation-20261229.json`。OFL 在 `.gitignore` 中明确放行；MIT/OFL 文件正文均复核完整。

**2026-12-29 时点未执行与边界：**当时未运行 `npm test` 全量、未构建/打包/安装/发布/推送；没有应用真实 T5 归档计划。版本字段 1.0.57 的来源仍无法由当时证据判定，T5 未编辑版本字段。`scripts.test` 只追加了归档测试入口。以下为本轮补充结果。


**2026-12-30 本轮补充：**用户原话：“授权T2没有永久删除的，可以执行。”“实施T5，完成之后做审计，把审计出来的问题能够处理的都处理好。如果是Bug，就修复。”T2 在当前 HEAD `d4b961ef6cf709b197cd21d19d111fef5e8ea6cc` 的隔离全量回归为42文件、478/478通过、退出码0；唯一此前 `EPERM` 对象经再次明确授权后，单次复核、同卷暂存、移后和删除前逐文件/树哈希复核，永久删除成功。现原202项已全部永久删除，共147,222文件、8,509,354,868 B；删除报告本地/外部副本一致。证据见下方 T2 记录及维护入口。

**T5工具审计结论：**归档白名单源对象类型 Bug 已修复：计划校验与 apply 再检均要求普通文件，类型变化归入 `ESTALE` 并安全 `skipped`，元数据一致性比较纳入类型；原始目录及 apply 期间类型替换有回归。工具/资产定向测试25/25、T2隔离全量42文件478/478、资产232项通过。历史上的 T0 冻结计划4,036项全 `keep` 是另一组候选的状态；本次按用户最新明确授权另以36项历史文档清单执行，没有扩大到该计划中的其他对象。

### 2026-12-30 T5 授权清理与交接

用户原话：“确认执行T5并清理。即使没有白名单等，只要记录好清理的日志，告诉我哪些文件移动到哪里了，就可以了。如果是删除操作，可以把这些文件先备份到我给你提供的文件夹‘D:\github-code\_backup’。”

按冻结的36项归档范围，将36份普通历史文档从项目根可逆移动至 `docs/archive/2026-12-pre-1.0/original/`，原始合计823,228 B；**永久删除0项**。已在 `D:\github-code\_backup\raw-evidence\t5-cleanup-20261230T0943\original\` 保存逐字备份，外部备份清单为36/36、823,228 B。36项源/目标/备份映射、原始与当前归档 SHA256、逐项大小、链接改动和恢复步骤见[2026-12-30 T5 manifest](archive/2026-12-30-t5-cleanup/manifest.json)。执行报告、journal、冻结计划、dry-run和更正后核验分别为 `../tmp/t5-cleanup-execution-20261230T0943.json`、`../tmp/t5-cleanup-execution-20261230T0943-journal.json`、`../tmp/t5-cleanup-plan-20261230T0943.json`、`../tmp/t5-cleanup-dryrun-20261230T0943.json`、`../tmp/t5-cleanup-corrected-verification-20261230T0943.json`。

必要链接维护仅限于本次归档：新归档副本内部修复20处 Markdown 链接，现行/延期文档入链修复27处；对应的逐文件变更见 `../tmp/t5-link-repair-log-20261230.json`。旧T1归档文档中的8处入链与 `docs/history/` 中27处历史引用均未改写，以保持原始哈希；部分历史链接可能仍指向迁移前路径。初次内容核验曾误将 `sha256-content-tree-v2` 与逐文件字节 SHA256 比较，产生口径错误的报告；没有内容不一致，权威结论以更正后核验与本批 manifest 为准。12份归档副本已做必要链接修改，移动 journal 的旧目标哈希不宜用于自动回滚；逐字恢复应先核对外部备份 SHA256、确认原路径不存在，再从外部备份恢复。

最终完整性审计见 `../tmp/t5-final-integrity-audit-20261230.json`：源路径不存在36/36，归档与外部逐字备份SHA256各36/36匹配，旧T1归档11/11及 `docs/history/` 哈希8/8匹配；本轮47处链接修复目标均存在。另有6条指向已不存在的旧临时测试日志/截图链接，未猜测替代，保留并逐项列入审计。归档与文档定向测试 `node --test test/archive-project-files.test.js test/docs-quality.test.js` 为18/18通过、退出码0，日志 `tmp/t5-final-focused-tests-20261230.log`。文档质量门12份当前文档、8份历史副本，errors 0、warnings 3（源安装版本枚举、源设置标题、lock元数据），PASS；JSON证据 `tmp/t5-final-doc-quality-20261230.json`。`git diff --check` 退出码0；三项最终验证与退出码汇总见 `../tmp/t5-final-validation-20261230.json`。未触碰受保护用户数据、vault、真实 c/HTML、release、共享 `dist/` 或其余延期开发计划；未永久删除、改版本、提交、发布或推送。本轮未重跑全量 `npm test`、未构建或打包；T2全量478/478为单独的既有实测记录。

## T2 故障诊断与回归记录（历史排障线索）

本节保留 2026-12-29 T2 隔离回归失败时的可复用故障线索，不表示当前回归未完成。该次 Node 官方汇总为 **462 tests / 427 pass / 35 fail，退出码 1**；旧后处理器漏认 `ℹ` 汇总行而误报“summary 缺失”。`✔`/`✖` 输出标记数不是测试用例数。2026-12-30 当前重验已 42 文件、478/478 通过；排查历史失败先看原始日志与真实退出码，再使用[汇总纠正记录](../tmp/t2-regression-summary-correction-20261229.json)，不要把旧分析 JSON 当作官方汇总。

| 症状/失败域 | 已确认原因与修复 | 后续排障/未完成项 |
| --- | --- | --- |
| Slide 在 CRLF 输入下丢页、字段或渲染/保存断言连锁失败（13项） | `js/slide-c.js` 的换行归一表达式因优先级问题返回原文；已先统一 CRLF/CR 为 LF 再做 NFC。 | 2026-12-30 当前全量42文件、478/478通过。若再现，优先比对 LF/CRLF 等价用例与 `normLines()`。 |
| Windows CRLF 模板下 `/plab/` 首页注入、CSP、HEAD/gzip 或重启测试失败（9项） | `hosts/plab/preview-data.js` 注入规则只匹配 LF；已兼容 CRLF 并保留模板行尾。 | 当前全量42文件、478/478通过。若再现，检查真实模板行尾及注入后的响应，不以单项首页断言推断所有服务行为。 |
| 恢复场景默认后文件格式/字节改变（1项） | `hosts/server.js` 原先解析 seed 后 JSON stringify；现改为原子写回 seed 原始 UTF-8 文本。 | 用原始 seed 字节哈希验证恢复保真；不要把格式重排误当内容等价。 |
| DeckScript/P13 静态源码断言仅在特定行尾失败（4项） | 测试读取层假设 LF；已在读取/断言层统一行尾，未改产品文本。 | 若只在 Windows/CRLF 失败，先核对测试输入字节与标准化边界。 |
| framework catalog 在干净 worktree 缺省失败（1项）；Plab VM 找不到相对模块（1项） | catalog 测试曾依赖默认用户 catalog，VM 测试按测试文件目录解析模块；已改独立 `tmp/` 数据根/受跟踪 seeds 与 `createRequire(extPath)`。 | 检查环境变量是否在加载服务模块前设置、测试是否误用用户数据根，以及 require 的基准入口。 |
| 干净 checkout 资产检查/构建失败，继发静态服务失败（4项） | 失败时三个 Plab vendor 文件未跟踪，未进入 detached worktree；服务失败为资产缺失级联。当前 HEAD 已跟踪这三个文件。 | 这是 T2 失败审计时的历史状态；本轮 T5 已补齐 KaTeX MIT/OFL，并把两份许可证列为资产门禁必需项。若未来复制到新 worktree，先确认跟踪资产已包含。 |
| 文档/版本质量门有两个阻断（2项） | T2失败时观测到 `package.json` 1.0.56、Obsidian manifest 1.0.55，质量门 VSIX 快照为历史 1.0.45。 | 属于 T2 原失败时的历史基线，不是 T2 修复；T4 后刷新快照并修复构建标识标题识别。本轮文档质量门实测 errors 0、warnings 3，不把历史包说成当前包。 |

上述确认修复后的定向测试为 **106/106** 与 Slide 补跑 **20/20**，共126项通过；证据见[定向摘要](../tmp/t2-fix-targeted-20261229.json)和[Slide补跑摘要](../tmp/t2-slide-followup-20261229.json)。这是 2026-12-29 时点的历史记录。2026-12-30 已另在隔离 worktree 完成 42 文件、478/478 全量重验，并经用户追加授权处理此前唯一暂留项；原202项现全部永久删除。当前结果与证据见上方 T2 当前结果表，不能再把历史 462/427/35 写成当前全量结果。

详细分类、修改入口和边界见[T2审计报告](../tmp/t2-audit-report-20261229.md)。KaTeX MIT/OFL 来源已由 T5 核实补齐。不得通过改版本、覆盖 manifest 或忽略缺失资产来“消除”失败。

## 暂缓/延期开发路线（执行时间待用户后续通知）

用户要求：“其他所有原定的开发计划，全部暂缓执行或推迟执行。具体执行时间等消息。”下表是计划索引，不是本轮开发授权；恢复任何事项前先由用户通知并确认范围。保留原文的 `#`、阶段数字和 `P1→P4` 顺序；源文未标 P0/P1 等优先级等级时明确写“原文未标”，不补造等级。状态冲突、待核验与跨路线重复处注明在表内；已完成/永久取消项不作为待办重新开放。

### A. 历史验收与交付顺序（按原 # 顺序）

| 原顺序 | 暂缓事项 | 当前状态与边界 | 对应计划 |
| --- | --- | --- | --- |
| #4 | V-2v 真实签名链接验收 | 待验收/未证实；原文未标优先级等级。 | [剩余开发计划](archive/2026-12-pre-1.0/original/VCSOP-剩余开发计划整理（2026-12-27）.md)；[DeckScript HTML 单文件方案/实施记录](./implementation-records/VCSOP-DeckScript产物格式（HTML单文件）方案与实施记录.md) |
| #5 | Q-1a Windows 网页端总验收 | 历史计划待验收；原文未标等级；不得用本轮自动回归替代。 | [剩余开发计划](archive/2026-12-pre-1.0/original/VCSOP-剩余开发计划整理（2026-12-27）.md)、[当前状态与后续路线](archive/2026-12-pre-1.0/original/VCSOP-当前状态与后续开发路线.md) |
| #6 | Q-2 提交/版本/CHANGELOG/tag 准备 | 暂缓；原文未标等级。当前无提交、改版本或 tag 授权。 | [剩余开发计划](archive/2026-12-pre-1.0/original/VCSOP-剩余开发计划整理（2026-12-27）.md)、[审查总览与整改清单](archive/2026-12-pre-1.0/original/VCSOP-审查总览与整改清单.md) |
| #7 | Q-1b Obsidian、Q-1c VS Code 实机验收 | 待实机证据；保持 Q-2 之后，且先 Obsidian 再 VS Code；原文未标等级。 | [剩余开发计划](archive/2026-12-pre-1.0/original/VCSOP-剩余开发计划整理（2026-12-27）.md) |
| #8 | Q-1d Mac 总验收 | 待用户实机验证；Windows 自动测试不代表 Mac 通过；原文未标等级。 | [剩余开发计划](archive/2026-12-pre-1.0/original/VCSOP-剩余开发计划整理（2026-12-27）.md)、[当前状态与后续路线](archive/2026-12-pre-1.0/original/VCSOP-当前状态与后续开发路线.md) |
| #9 | 发布 | 暂缓；渠道待定且无发布/推送授权；原文未标等级。 | [剩余开发计划](archive/2026-12-pre-1.0/original/VCSOP-剩余开发计划整理（2026-12-27）.md) |
| #10 | Q-3 根 Markdown 整理 | 暂缓；与已完成的 P-D0/P-DA/P-DB 文档维护是否重叠待核，避免重复整理；原文未标等级。 | [剩余开发计划](archive/2026-12-pre-1.0/original/VCSOP-剩余开发计划整理（2026-12-27）.md)、[当前状态与后续路线](archive/2026-12-pre-1.0/original/VCSOP-当前状态与后续开发路线.md) |
| #11（可选） | D-Ollama、本地模型与新增 model type | Ollama 仍是 `available:false` 灰卡、功能待开发；可选、无日期；原文未标等级。类型登记不等于支持实现。 | [API 重设计方案](./implementation-records/VCSOP-大模型API重设计方案（待决策，未实施）.md)、[生成记录与模型选择方案](./implementation-records/VCSOP-DeckScript生成记录与模型选择方案与实施记录.md) |

以上 `#4–#11` 是历史执行顺序，不代表新的优先级评估。三宿主/网页及 Mac 手动验收具体缺口见对应 Q 项与下方 D6；不重复计数。

### B. Deck Studio 阶段 B/C

| 原阶段/顺序 | 暂缓事项 | 当前状态与前置条件 | 对应计划 |
| --- | --- | --- | --- |
| B-1 | 方案纳入 1.0 的范围映射与采纳决定 | 待核：较晚路线宽泛称 A/B 剩余工作已完成，未逐项映射；先核对，不重复实施。历史建议纳入 1.0 不是当前批准。 | [三阶段内容框架计划](./plans/deferred/VCSOP-Deck三阶段内容框架开发计划.md)、[当前状态与后续路线](archive/2026-12-pre-1.0/original/VCSOP-当前状态与后续开发路线.md) |
| B-2（可选） | B 阶段可选项 | B-1 范围确认后再决定；原建议为 1.0 后/若时间允许，原文未标优先级等级。 | [三阶段内容框架计划](./plans/deferred/VCSOP-Deck三阶段内容框架开发计划.md) |
| B-3 | 应用内 LLM | 原文明确不纳入 1.0；后续另行立项，原文未标等级。 | [阶段 B 汇报脚本方案](archive/2026-12-pre-1.0/original/VCSOP-Deck阶段B汇报脚本方案.md) |
| B→C | schema / file contract 对齐 | 已发现契约不一致，待对齐；先于依赖该契约的 C 阶段交付，不扩展为本轮代码任务。 | [三阶段内容框架计划](./plans/deferred/VCSOP-Deck三阶段内容框架开发计划.md)、[阶段 C-Slide 交付设计](./plans/deferred/VCSOP-Deck阶段C-Slide演示交付设计方案.md) |
| C-1 | 代码功能跨网页、Obsidian、VS Code 实机验收 | 代码有实施记录；三宿主实机验收状态不明，不将代码实施等同验收通过。 | [阶段 C-Slide 交付设计](./plans/deferred/VCSOP-Deck阶段C-Slide演示交付设计方案.md) |
| C-2（后续） | PPTX、多模板、封面选图、字段写回 c | C-1 验收及契约边界确认后再评估；原文未标等级。 | [阶段 C-Slide 交付设计](./plans/deferred/VCSOP-Deck阶段C-Slide演示交付设计方案.md) |
| C-3（后续） | Marp/Slidev 等渲染扩展 | 另行决策技术路线与范围；原文未标等级。 | [阶段 C-Slide 交付设计](./plans/deferred/VCSOP-Deck阶段C-Slide演示交付设计方案.md) |

### C. 长 c 与 Slide（保留原数字顺序）

| 原顺序 | 暂缓事项 | 当前状态与边界 | 对应计划 |
| --- | --- | --- | --- |
| 1 | 长 c：章节级本地合并策略 | 待用户决策后再排期；未实施；数字为原顺序，不是 P 级。不得以无模型拼接补齐截断内容。 | [长 c 与 Slide 深入评估](superpowers/plans/2026-12-29-deckscript-length-slide-fit-solution.md) |
| 2 | 长 c：动态预算、续写与超时处理 | 原顺序在 1 之后；待用户决策后再排期。 | [长 c 与 Slide 深入评估](superpowers/plans/2026-12-29-deckscript-length-slide-fit-solution.md) |
| 3 | Slide 新架构：语义模型 | 用户明确暂缓，不实施；当前固定 16:9 功能保留。 | [长 c 与 Slide 深入评估](superpowers/plans/2026-12-29-deckscript-length-slide-fit-solution.md) |
| 4 | Slide 新架构：AI 视觉编排与本地布局 | 用户明确暂缓；不能把现有模板小修写成新架构完成。 | [长 c 与 Slide 深入评估](superpowers/plans/2026-12-29-deckscript-length-slide-fit-solution.md) |
| 5 | Slide 新架构：阅读模式与演示模式 | 用户明确暂缓；固定 16:9 功能保留。 | [长 c 与 Slide 深入评估](superpowers/plans/2026-12-29-deckscript-length-slide-fit-solution.md) |
| 6 | Slide 新架构：模板迁移、单页调整与导出 | 用户明确暂缓；须待用户解除暂缓并另行授权。 | [长 c 与 Slide 深入评估](superpowers/plans/2026-12-29-deckscript-length-slide-fit-solution.md) |

### D. 旧技术计划与交接验收（先核状态，避免重复）

| 原优先级/顺序 | 暂缓事项 | 当前状态与依赖 | 对应计划 |
| --- | --- | --- | --- |
| #4 | C1 数据格式 v2 UI 回归验收 | 历史待核；仅核对特定 UI 回归范围，与 Q 总验收映射后避免重复。 | [C1 执行计划](archive/2026-12-pre-1.0/original/VCSOP-C1格式v2执行计划.md)、[C1 验证清单](archive/2026-12-pre-1.0/original/VCSOP-C1格式v2验证清单.md)、[任务明细](archive/2026-12-pre-1.0/original/VCSOP-开发计划-任务明细.md) |
| #6 | C6 合并/发布准备 | 历史待核；旧计划依赖 C1–C4 复测通过。当前禁止未授权提交、发布、推送。 | [任务明细](archive/2026-12-pre-1.0/original/VCSOP-开发计划-任务明细.md)、[审查总览与整改清单](archive/2026-12-pre-1.0/original/VCSOP-审查总览与整改清单.md)、[C2–C4 用户配合清单](archive/2026-12-pre-1.0/original/VCSOP-C2到C4用户配合清单.md) |
| #7，批次 1：D1→D2 | 运行/浏览器功能验收 | 历史待验收；核实已有证据和范围后再执行；与 Q 总验收不重复计数。 | [D1/D2 模块化验证](archive/2026-12-pre-1.0/original/VCSOP-D1D2主页面模块化验证.md) |
| #7，批次 2：D3→D4→D5 | 第二批模块化路线 | 仅在批次 1 通过后；旧状态待核。 | [任务明细](archive/2026-12-pre-1.0/original/VCSOP-开发计划-任务明细.md)、[审查总览与整改清单](archive/2026-12-pre-1.0/original/VCSOP-审查总览与整改清单.md) |
| P1→P4 | DeckScript 面向对象内容脚本方案 | 原方案推荐顺序保留；方案未实施的旧记录需先核需求是否仍有效，不自动立项。 | [面向对象内容脚本设计方案](./plans/deferred/VCSOP-DeckScript面向对象内容脚本设计方案.md) |
| 原 P-DB / D6 | 冷启动最终交接与实机/交互验收 | 文档交接主体完成不关闭 D6；浏览器 UI/CDP、真实 mock 交互、双端安装/重载、Mac 实机仍无本轮通过证据。 | [D6 交接验收计划](superpowers/plans/2026-12-29-archive-cleanup-plan.md)、[维护入口](MAINTENANCE.md) |

### E. 决策与维护待办

| 事项 | 当前状态 | 对应计划/入口 |
| --- | --- | --- |
| 其他模型类型支持 | 无原优先级/日期；仅在出现实际需求后决策，不与 Ollama 灰卡重复立项。 | [API 重设计方案](./implementation-records/VCSOP-大模型API重设计方案（待决策，未实施）.md)、[生成记录与模型选择方案](./implementation-records/VCSOP-DeckScript生成记录与模型选择方案与实施记录.md) |
| `package-lock.json` 版本元数据 | 待用户决策；未经授权不升级依赖、不改锁文件掩盖差异。 | [维护入口配置与版本](MAINTENANCE.md) |
| Mac 与三宿主真实手动验收 | 按历史 Q 顺序处理；本轮自动测试、只读包核验、文档交接均不能替代实际安装、交互和用户数据根验收。 | [剩余开发计划](archive/2026-12-pre-1.0/original/VCSOP-剩余开发计划整理（2026-12-27）.md)、[D6 交接验收计划](superpowers/plans/2026-12-29-archive-cleanup-plan.md) |

**不重新列为待办：**Legacy roadmap 第 14/15 批、Deck Studio 阶段 A、API 页面 Q1–Q10 与账户灰卡 UI、三项需求中的 P4/README `?v=`/M2/M3、大模块懒加载 B1/B2/B3 均有完成记录；大模块懒加载 B1/B2/B3 不等于 Deck Studio 阶段 B。B4 TodoList、打印样式、明确取消的 C 系列/D-3，以及预览手风琴 Q11-B、拖拽比例 Q11-D、放大时大模型区 60% Q11-6 均不恢复、不列待办。对应历史方案见[三项需求方案](./plans/decisions/VCSOP-三项需求方案（待决策，未实施）.md)。

## 快速开始

1. 项目根执行 `npm ci` 安装锁定依赖；已有 `node_modules/` 且版本匹配时无需重复安装。本项目只验证过 Node v26.15.1 / npm 11.21.3，未在 `engines` 声明最低 Node 版本。

1. 执行 `npm test`；正式批次建议经 `scripts/run-test-evidence.js` 采集日志、实际日志 SHA256 与退出码，完整参数从 `package.json.scripts.test` 读取后用参数数组传递。P-DB历史示例为 `tmp/pdab-full-test.log`。T2原始日志 `tmp/t2-regression-full-test-20261229.log` 退出码1且含Node官方汇总462/427/35；旧后处理漏认 `ℹ` 行，错误记summary缺失。427/71是输出标记，不能代替官方计数；更正见 `tmp/t2-regression-summary-correction-20261229.json`。历史 d24 日志是 UTF-16LE BOM，需用 `TextDecoder('utf-16le')` 解码；所有结论核对原始日志与进程退出码，不按编码乱码判定失败。当前最新44文件502/502身份见上方归档审计修复记录。

1. 前端预览执行 `npm run serve:dist:watch`，访问 `http://localhost:14729/`。只供开发，不进生产安装流程；共享 `dist/` 禁止多个 watch 或构建并发写。

1. 发布由用户确认版本后执行 `npm run build:release`；它在打包前构建前端并检查发布资产。只查宿主用 `npm run build:vscode` / `npm run build:obsidian`，它们不会先单独构建前端。

完整命令、三端安装与恢复见本文后半部分；架构见 [ARCHITECTURE.md](ARCHITECTURE.md)，数据契约见 [DATA-CONTRACTS.md](DATA-CONTRACTS.md)，配置与版本链见 [CONFIG-MATRIX.md](CONFIG-MATRIX.md)。

## 执行命令

在项目根执行。Windows PowerShell 用反斜杠；macOS zsh 将路径改为 `/` 并使用单引号。路径含空格或中文时使用参数化进程调用，不要用字符串拼接 shell 命令。

| 用途 | 命令 | 检查点 |
| --- | --- | --- |
| 全量测试 | `npm test`；批次回归按 `package.json.scripts.test` 参数直接 `node --test`，经 `scripts/run-test-evidence.js` 采集 | 以真实日志最后汇总计数为准；最终44文件502/502、退出码0，日志SHA256 `FE9D34D57D9C811ACC99E56D6A41CEE0593733FCF719008F8436105EC772BFB3`；本次 README/维护入口更新后另行运行文档专项，旧488/478只作追溯 |
| 文档质量 | `node scripts/check-docs.js` | 阻断错误必须为 0；历史链接与版本边界作为警告 |
| 归档恢复身份预检 | `node scripts\archive-index.js --preflight=docs/archive/archive-index.json` | 只读；47份清单/原件/归档/备份身份及现行状态须匹配；不恢复、不移动、不删除、不自动回滚 |
| 带运行身份的全量回归 | `node scripts\run-test-evidence.js --log=tmp\batch.log --metadata=tmp\batch.json --input=tmp\full-source-snapshot.json -- node --test <完整test参数>` | 实际退出并关闭日志后才有最终SHA256；只读身份输入需在运行根存在，不覆盖旧日志/报告；隔离根的依赖、证据、构建锁单独准备 |
| 只读生成统一索引 | `node scripts\archive-index.js --build --write=tmp\archive-index.json` | 已交付索引保持原处；默认拒绝覆盖，`--replace`仅经核对后刷新副本 |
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

P-DB 的 1.0.45 VSIX 核验是历史记录。2026-12-31 当前源码/manifest为1.0.58，现存1.0.58 VSIX只读核验为406 extension文件/14,220,218 B，SHA256 `8B024F8C25ED49FB16D2731C6757E76F87472BC4F24684022D71A5157D85F62A`；该包不含PKU新增流式资产，不能声称本轮打包验收；源原生标题/枚举仍1.0.44，未手改。版本快照见 `tmp/docs-baseline.json`，历史1.0.57逐字快照在 `tmp/docs-baseline-historical-1.0.57-20261231.json`。本轮未运行打包、安装或发布命令，未改版本。T1/T5 归档清单与[统一恢复索引](archive/archive-index.json)已交叉核验，恢复策略见[归档入口](archive/README.md)；2026-12-31 全量502/502、文档定稿32/32及归档审计A-01～A-06结果见上方最新定稿状态。完整交付源码与外部备份不依赖 tmp 日志长期保留；文档回滚备份见该节，不自动恢复或删除归档。
不把写入成功当生成完整；不把 Windows 模拟当 Mac 实机通过；不把测试计划勾选当用户验收成功。本轮尚未实测的界面交互保留现有自动回归证据边界，不伪造浏览器截图。

## 历史与下一步

当前文档分类导航见[文档导航](README.md)；2026-12-30 根目录 Markdown 结构整理的 16 项迁移映射、链接维护与验证结果见[结构整理执行记录](superpowers/plans/2026-12-30-root-markdown-reorganization-proposal.md)。此分类不改变开发计划状态。README 与维护入口本次已同步至最终502项和定稿证据，旧批次段落保留原时间和版本边界。

历史索引见 [HISTORY.md](HISTORY.md)。P-DA/P-DB、T0～T5均按各自授权完成；**2026-12-31最终全量502/502、44文件、退出码0**，2026-12-30 T2全量478/478及原202项删除保留为历史证据（147,222文件、8,509,354,868 B）。T5已于2026-12-30按另行明确授权完成36份历史文档可逆归档、永久删除0，外部原件和统一恢复索引已核验；T0冻结计划全keep/0操作并不与T5执行冲突。其余所有原定开发计划均暂缓/延期，路线、原顺序、优先级边界及计划链接见上方“暂缓/延期开发路线”。T2/T3/T4证据见[本轮计划记录](superpowers/plans/2026-12-29-archive-cleanup-plan.md)、[T2末项最终报告](../tmp/t2-remainder-authorized-20261230-final.json)、[T3/T4执行汇总](../tmp/t3-t4-execution-20261229.json)及[T4最终验证](../tmp/t4-final-validation-20261229.json)。最新全量、文档定稿与恢复身份见[最终验收报告](../tmp/archive-audit-final-validation-20261231.json)、[47/47统一预检](../tmp/archive-audit-final-preflight-20261231.json)、[最终交付清单](../tmp/archive-audit-final-delivery-manifest-v2-20261231.json)。

本轮T1/T2证据：`docs/archive/2026-12-pre-1.0/manifest.json`、`tmp/t1-final-validation-20261229.json`、`tmp/t1-*-20261229.log`、[`T2分类报告`](../tmp/t2-classification-20261229.md)、[`T2元数据JSON`](../tmp/t2-inventory-20261229.json)、[`T2初始提议快照`](../tmp/t2-cleanup-proposal-20261229.json)、[`T2只读候选预检`](../tmp/t2-current-candidate-preflight-20261229.json)、[`T2最新全量日志`](../tmp/t5-audit-full-recheck-20261230.log)、[`T2最新全量汇总`](../tmp/t5-audit-full-recheck-20261230.json)、[`T2首次停止/回滚报告`](../tmp/t2-final-cleanup-20261230.json)、[`T2此前201项处置报告`](../tmp/t2-final-cleanup-skip-locked-20261230.json)、[`T2末项最终预检`](../tmp/t2-remainder-authorized-20261230-preflight.json)、[`T2末项暂存复核`](../tmp/t2-remainder-authorized-20261230-stage.json)、[`T2末项最终报告`](../tmp/t2-remainder-authorized-20261230-final.json)、[`T2末项事件 journal`](../tmp/t2-remainder-authorized-20261230.journal.jsonl)、[`T2原始失败恢复报告`](../tmp/t2-restore-after-regression-20261229.json)。T2失败审计与旧回归证据仍见前述旧链接；T3/T4证据：[`执行汇总`](../tmp/t3-t4-execution-20261229.json)、[`T3删除报告`](../tmp/t3-delete-testdata-20261229-2137.json)、[`T3元数据快照`](../tmp/t3-metadata-inventory-20261229-2129.json)、[`T4文档质量报告`](../tmp/t4-docs-quality-20261229.json)、[`Obsidian资产报告`](../tmp/t4-obsidian-assets-postfix-20261229.json)、[`VSIX资产报告`](../tmp/t4-vsix-assets-postfix-20261229.json)。外部 `D:\github-code\_backup\raw-evidence` 保留原转移清单、哈希、事件、恢复报告、T2重验汇总与最终清理报告/journal；候选归档子目录为空，原 `tmp/chrome-d14-1798436024258` 已不存在。T5真实计划已于2026-12-30按明确授权应用（36可逆归档、永久删除0），T0冻结计划未应用；其他延期事项不自动启动。
