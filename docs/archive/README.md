# 文档归档入口

本目录只收录已完成、已被替代或明确作为历史记录保存的项目文档。当前状态、未决方案与待验收事项仍以根目录 `AGENTS.md`、[`docs/MAINTENANCE.md`](../MAINTENANCE.md) 和各自仍在维护的计划为准；归档不等于功能验收通过，也不代表其中所有旧风险、测试或待办均已解决。

## 归档批次

- [2026-12-pre-1.0 文档归档](2026-12-pre-1.0/README.md)：11 份历史记录，按原始相对路径保存在 `original/`。来源、归档路径、字节数与 SHA256 见该批次 [`manifest.json`](2026-12-pre-1.0/manifest.json)。
- [历史索引](../HISTORY.md)：2026-12-29 前已逐字保留的维护文档原文及迁移清单。

## 保留与恢复

归档文件在仓库内持续保留，不设置自动过期或删除时间。任何后续删除、外移或清理均须另有明确授权，不属于 T1。

恢复单份文件时，先查看批次 `manifest.json` 的 `archiveContentStatus`，确认原路径不存在。若状态为 `byte-identical`，核对来源与归档 SHA256 相同后，可用 `git mv` 从归档路径移回原路径。若状态为 `necessary-relative-link-updates`，归档件只包含必要链接修复；要恢复逐字原文，应从 `tmp/t1-prearchive-20261229/<sourcePath>` 备份恢复并核对 `sourceSha256`，不得覆盖已有文件。保留归档件或撤销归档是不同的仓库变更，须避免擅自删除。

例如，逐字一致的 D3 验证记录可这样移回：

```powershell
git -c safe.directory=D:/github-code/vcsop/VibeCodingSOP mv -- `
  docs/archive/2026-12-pre-1.0/original/VCSOP-D3其余页面模块化验证.md `
  VCSOP-D3其余页面模块化验证.md
```

移动前的逐字备份另保存在 `tmp/t1-prearchive-20261229/`，由本地移动清单引用；T1 不清理这些备份。任何备份恢复均须先比对 SHA256，且不能覆盖已有文件。
