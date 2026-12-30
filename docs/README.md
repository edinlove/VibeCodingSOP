# VCSOP 文档导航

本页是 `docs/` 当前文档的分类导航，不改变各方案的实施状态，也不构成开发授权。项目根目录保留六份 Markdown：`AGENTS.md`、`README.md`、`README-EN.md`、`CHANGELOG.md`、`DESIGN.md`、`README-Config.md`。其中 `DESIGN.md` 与 `README-Config.md` 按用户 2026-12-30 的决定暂留根目录，技术内容未因本次整理而改写。

## 当前入口

- [维护与交接入口](MAINTENANCE.md)：当前状态、数据/版本边界、验证证据、待决策事项与暂缓路线。
- [架构说明](ARCHITECTURE.md)：当前代码与宿主架构。
- [数据契约](DATA-CONTRACTS.md)：用户数据结构、保存与恢复边界。
- [配置矩阵](CONFIG-MATRIX.md)：配置来源、路径规则与三端入口。
- [历史索引](HISTORY.md)：历史原文、迁移记录与恢复规则。
- [执行计划索引](superpowers/plans/2026-12-29-archive-cleanup-plan.md)：文档维护、归档与阶段验收主计划；当前任务方案见[根目录 Markdown 结构调整记录](superpowers/plans/2026-12-30-root-markdown-reorganization-proposal.md)。

## 架构与技术设计

| 文档 | 用途与状态提示 |
| --- | --- |
| [Builder 输出与 Deck 内容框架衔接设计方案 V3](architecture/VCSOP-Builder输出与Deck内容框架衔接设计方案-V3.md) | 设计提案；其与当前实现、已废止方案的关系按文档正文和维护入口核对。 |

## 参考资料

| 文档 | 用途与状态提示 |
| --- | --- |
| [MetadataLogic 元数据逻辑说明](reference/README-MetadataLogic.md) | 元数据业务逻辑参考；现行契约以数据契约文档和源码为准，历史原文见 `docs/history/`。 |
| [Deck 框架模板说明](reference/VCSOP-Deck框架模板说明.md) | 框架模板资产、格式及历史交付说明；其中旧路径和计划状态不自动代表当前实现。 |
| [框架与模板配置来源维护说明](VCSOP-框架与模板配置来源维护说明.md) | 当前框架、Library 模板及来源判定的权威说明。 |

## 示例

| 文档 | 用途与状态提示 |
| --- | --- |
| [C1 样例 v2](examples/VCSOP-C1样例-v2.md) | 内容样例；不等同于当前功能验收或用户数据。 |

## 实施记录

| 文档 | 用途与状态提示 |
| --- | --- |
| [DeckScript HTML 单文件产物方案与实施记录](implementation-records/VCSOP-DeckScript产物格式（HTML单文件）方案与实施记录.md) | 历史实施与交付记录；真实宿主验收状态以维护入口为准。 |
| [DeckScript 生成记录与模型选择方案](implementation-records/VCSOP-DeckScript生成记录与模型选择方案与实施记录.md) | 生成记录与模型选择的实施记录；模型扩展仍按维护入口中的待决策状态处理。 |
| [voice2md 三期方案与实施记录](implementation-records/VCSOP-voice2md三期方案与实施记录.md) | 分阶段实施记录，保留原有完成、取消及未完成区分。 |
| [大模型 API 重设计方案（原文件名含“待决策，未实施”）](implementation-records/VCSOP-大模型API重设计方案（待决策，未实施）.md) | 原名保留；正文记录的已实施部分与后续模型支持需分别判断，不因本次分类整体标为完成。 |

## 暂缓计划

以下文档归类不恢复开发；用户已要求其余开发计划暂缓/延期，执行时间待后续通知。具体优先级、顺序和状态以[维护与交接入口](MAINTENANCE.md#暂缓延期开发路线执行时间待用户后续通知)及各文档正文为准。

| 文档 | 用途与状态提示 |
| --- | --- |
| [DeckScript 面向对象内容脚本设计方案](plans/deferred/VCSOP-DeckScript面向对象内容脚本设计方案.md) | 原 P1→P4 方案；未自动立项。 |
| [Deck 阶段 C-Slide 演示交付设计方案](plans/deferred/VCSOP-Deck阶段C-Slide演示交付设计方案.md) | 区分已有实施记录、后续扩展与待实机验收，不能整体视为完成。 |
| [Deck 三阶段内容框架开发计划](plans/deferred/VCSOP-Deck三阶段内容框架开发计划.md) | 含已实施项、待核验/待决策项；按原文逐项判断。 |
| [数据迁移方案](plans/deferred/VCSOP-数据迁移方案.md) | 暂存的方案记录；任何真实数据迁移均须另行明确授权。 |

## 待决策与讨论稿

| 文档 | 用途与状态提示 |
| --- | --- |
| [Prompt 包与 Deck 规则栈重新设计方案](plans/decisions/VCSOP-Prompt包与Deck规则栈重新设计方案.md) | 讨论稿；未因进入索引而获准实施。 |
| [三项需求方案（待决策，未实施）](plans/decisions/VCSOP-三项需求方案（待决策，未实施）.md) | 混合包含已实施、待决策、已取消事项；按分项状态核对。 |
| [数据目录、框架页面与快捷键方案](plans/decisions/VCSOP-数据目录与框架页面与快捷键方案.md) | 保留原方案及状态；不据目录分类改变现行行为。 |
| [整合 plab 方案评估](plans/decisions/VCSOP-整合plab方案评估.md) | 评估记录；保持原决策边界。 |

## 历史与归档

- [`docs/history/`](history/README.md)：逐字历史副本、历史索引与哈希清单；除必要的现行入口索引更新外，不改写历史副本或 manifest。
- [`docs/archive/`](archive/README.md)：已按独立批次归档的文档与清单。历史路径引用用于追溯，不因本次整理批量重写。
- [`docs/superpowers/plans/`](superpowers/plans/)：本项目批次执行、维护与验收计划；不与 `docs/plans/` 中的产品/技术方案混为一类。

本次根目录整理于 2026-12-30 按用户授权迁移 16 份文档；路径、源/备份哈希、链接改写与验证记录见 `tmp/root-markdown-reorg-20261230/migration-link-evidence.json`。两份技术文档例外保留根目录，历史原文和归档清单未改写。