# 2026-12-pre-1.0 文档归档

归档日期：2026-12-29。执行范围：用户授权的 T1 文档归档与入口收敛；不包含 T2～T5，不处理用户数据、vault、缓存、发布产物、版本或依赖。

`original/` 按原始相对路径保存下列 11 份历史文档。迁移使用 `git mv`；迁移前逐字备份并校验 SHA256。归档后只为仍有效的 Markdown 相对链接调整 URL，不改写正文为摘要。每项的原始路径、归档路径、迁移前后字节数与 SHA256 见 [`manifest.json`](manifest.json)；本地逐字备份位于 `tmp/t1-prearchive-20261229/`。

## 条目与归档理由

| 原始路径 | 归档路径 | 理由与状态边界 |
| --- | --- | --- |
| `VCSOP-阶段A中的阶段B功能排查清单.md` | [`original/VCSOP-阶段A中的阶段B功能排查清单.md`](original/VCSOP-阶段A中的阶段B功能排查清单.md) | 早期阶段排查记录；仅作过程追溯，不替代当前验收状态。 |
| `VCSOP-Builder输出与Deck内容框架衔接设计方案.md` | [`original/VCSOP-Builder输出与Deck内容框架衔接设计方案.md`](original/VCSOP-Builder输出与Deck内容框架衔接设计方案.md) | Builder 衔接设计 V1 已由 V2 修订、后续 V3 继续取代；保留提案与演进证据，不代表 V1 已实施。 |
| `VCSOP-Builder输出与Deck内容框架衔接设计方案-V2.md` | [`original/VCSOP-Builder输出与Deck内容框架衔接设计方案-V2.md`](original/VCSOP-Builder输出与Deck内容框架衔接设计方案-V2.md) | 已被仍在根目录的 V3 取代；保留历史设计，不代表 V2 单独验收通过。 |
| `VCSOP-整合qflab方案评估.md` | [`original/VCSOP-整合qflab方案评估.md`](original/VCSOP-整合qflab方案评估.md) | 仅为历史提案，未获批准或实施；后续 plab 方案仍是独立的待决策文档。归档不把 qflab 方案变为已选路线。 |
| `VCSOP-风险登记（归档）.md` | [`original/VCSOP-风险登记（归档）.md`](original/VCSOP-风险登记（归档）.md) | 2026-12-15 的历史风险登记；当前计划与状态入口另行维护。归档不表示旧风险已全部解决。 |
| `VCSOP-D3其余页面模块化验证.md` | [`original/VCSOP-D3其余页面模块化验证.md`](original/VCSOP-D3其余页面模块化验证.md) | 保存特定历史批次的验证记录；不构成本轮新的 Mac、浏览器或实机验收。 |
| `docs/superpowers/plans/2026-12-28-deckscript-live-generation.md` | [`original/docs/superpowers/plans/2026-12-28-deckscript-live-generation.md`](original/docs/superpowers/plans/2026-12-28-deckscript-live-generation.md) | T1 计划列为已实施的 D16 历史计划；保留计划与当时状态，不扩大为本轮功能验收。 |
| `docs/superpowers/plans/2026-12-28-deckscript-slide-structure.md` | [`original/docs/superpowers/plans/2026-12-28-deckscript-slide-structure.md`](original/docs/superpowers/plans/2026-12-28-deckscript-slide-structure.md) | D18 已有完整实施记录、435/435 测试、四项构建与隔离 CDP 证据；保留历史，不代表本轮新验收。 |
| `docs/superpowers/plans/2026-12-28-deckscript-truncation-save-recovery.md` | [`original/docs/superpowers/plans/2026-12-28-deckscript-truncation-save-recovery.md`](original/docs/superpowers/plans/2026-12-28-deckscript-truncation-save-recovery.md) | D19 已有完整实施记录、436/436 测试、四项构建与隔离 CDP 证据；保留历史，不表示真实旧任务/正式产物已追溯修复。 |
| `VCSOP-当前状态与后续开发路线.md` | [`original/VCSOP-当前状态与后续开发路线.md`](original/VCSOP-当前状态与后续开发路线.md) | 历史路线快照；当前规则与状态以根目录 `AGENTS.md` 和 `docs/MAINTENANCE.md` 为准。文中的旧待验收事项不因此视为通过。 |
| `VCSOP-剩余开发计划整理（2026-12-27）.md` | [`original/VCSOP-剩余开发计划整理（2026-12-27）.md`](original/VCSOP-剩余开发计划整理（2026-12-27）.md) | 旧路线与事项快照；如内容仍未完成，只能按当前入口核对状态，不把归档视为完成或取消。 |

## 明确保留在原位置的事项

包含 Mac 实机验收、用户操作、未决方案或当前决策的文档没有仅凭旧文件名/阶段勾选而归档。例如：`VCSOP-Deck内容框架验证.md`、`VCSOP-Deck三阶段内容框架开发计划.md`、`VCSOP-整合plab方案评估.md`、`VCSOP-开发计划-任务明细.md`、长 c 与 Slide 深入评估计划，以及其他仍待确认的需求入口。具体当前边界见 `AGENTS.md` 与 `docs/MAINTENANCE.md`。

## 恢复方式

单份恢复前确认原始位置不存在并检查 `manifest.json` 的 `archiveContentStatus`。若为 `byte-identical`，核对 `sourceSha256` 与 `archiveSha256` 一致后，可从 `original/` 执行 `git mv <archivePath> <sourcePath>`。若为 `necessary-relative-link-updates`，归档件包含必要的链接修复；恢复逐字原文时应使用 `tmp/t1-prearchive-20261229/<sourcePath>` 备份，并核对 `sourceSha256`。任何恢复均不得覆盖现存文件；是否保留或撤销归档副本需另行决定，不自动执行。一般保留策略见 [`docs/archive/README.md`](../README.md)。
