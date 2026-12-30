# 文档归档入口

本目录只收录已完成、已被替代或明确作为历史记录保存的项目文档。当前状态、未决方案与待验收事项仍以根目录 `AGENTS.md`、[`docs/MAINTENANCE.md`](../MAINTENANCE.md) 和各自仍在维护的计划为准；归档不等于功能验收通过，也不代表其中所有旧风险、测试或待办均已解决。

## 归档批次

- [2026-12-pre-1.0 文档归档](2026-12-pre-1.0/README.md)：T1 清单记录 11 份历史文档，按原始相对路径保存在 `original/`；T5 后续另有 36 份文档存于同一 `original/` 目录，逐项来源、哈希和链接修复见下方 T5 清单。T1 来源、归档路径、字节数与 SHA256 见该批次 [`manifest.json`](2026-12-pre-1.0/manifest.json)。
- [2026-12-30 T5 可逆文档归档清单](2026-12-30-t5-cleanup/manifest.json)：36 份根目录历史文档、823,228 B，移动至 `2026-12-pre-1.0/original/`；无永久删除。清单含原始/归档 SHA256、外部逐字备份路径、链接变更与恢复方式。
- [历史索引](../HISTORY.md)：2026-12-29 前已逐字保留的维护文档原文及迁移清单。

## 保留与恢复

归档文件在仓库内持续保留，不设置自动过期或删除时间。任何后续删除、外移或清理均须另有明确授权，不属于 T1。

恢复单份文件时，先查看批次 `manifest.json` 的 `archiveContentStatus`，确认原路径不存在。若状态为 `byte-identical`，核对来源与归档 SHA256 相同后，可用 `git mv` 从归档路径移回原路径。若状态为 `necessary-relative-link-updates`，归档件只包含必要链接修复；要恢复逐字原文，应从 `tmp/t1-prearchive-20261229/<sourcePath>` 备份恢复并核对 `sourceSha256`，不得覆盖已有文件。保留归档件或撤销归档是不同的仓库变更，须避免擅自删除。

T5 的逐字原件备份位于 `D:\github-code\_backup\raw-evidence\t5-cleanup-20261230T0943\original\`。恢复 T5 文件前先确认原路径不存在，并按 T5 manifest 核对 `sourceSha256`；12 份归档件已做必要链接修复，其移动 journal 哈希不再适合作为自动回滚依据。逐字恢复须用外部备份逐项校验后复制，不能覆盖现有源文件。

例如，逐字一致的 D3 验证记录可这样移回：

```powershell
git -c safe.directory=D:/github-code/vcsop/VibeCodingSOP mv -- `
  docs/archive/2026-12-pre-1.0/original/VCSOP-D3其余页面模块化验证.md `
  VCSOP-D3其余页面模块化验证.md
```

移动前的逐字备份另保存在 `tmp/t1-prearchive-20261229/`，由本地移动清单引用；T1 不清理这些备份。任何备份恢复均须先比对 SHA256，且不能覆盖已有文件。
