# 文档归档入口

本目录只收录已完成、已被替代或明确作为历史记录保存的项目文档。当前状态、未决方案与待验收事项以根目录 `AGENTS.md`、[维护入口](../MAINTENANCE.md)及仍在维护的计划为准。归档不等于功能验收通过，也不代表旧风险、测试或待办已解决。

## 批次与统一恢复索引

- [T1 批次清单](2026-12-pre-1.0/manifest.json)：11 份历史文档，原件合计 198,810 B，当前归档 198,976 B；5 份为必要链接修复，5 处链接变化。
- [T5 可逆文档归档清单](2026-12-30-t5-cleanup/manifest.json)：36 份根目录历史文档，823,228 B；移动至 `2026-12-pre-1.0/original/`，**永久删除 0**。24 份逐字一致，12 份有 20 处必要链接修复。
- **恢复先读[统一索引](archive-index.json)，不要按批次 schema 或目录名自行推断。** 47 份原件合计 `originalBytes=1,022,038` B；原件备份 `backupBytes=1,022,038` B；当前归档 `archiveBytes=1,022,058` B；`linkChanges=25`。字节口径统一为 UTF-8 文件字节数（B），不是 UTF-16 字符数或移动 journal 的内容树哈希。
- 每条记录包含 `batch/sourcePath/archivePath/backupPath/backupLocation/originalBytes/archiveBytes/backupBytes/originalSha256/archiveSha256/backupSha256/linkChanges/restoreStrategy/restoreReady`。索引另保存两份来源清单的 SHA256；清单变化或源路径已恢复时，预检会失败，需人工核对并取得相应授权后才能刷新索引，不能静默覆盖。

索引由 [只读索引工具](../../scripts/archive-index.js) 生成，不重写来源清单、不重排归档文件、不移动或删除文件，也不提供恢复或最终删除入口。恢复的优先级固定为**已验证的原件备份**，不是当前归档件。T1 原件当前在 `tmp/t1-prearchive-20261229/<sourcePath>`，是项目内本地备份，**不是永久外部备份**；以后清理 tmp 前必须另行验证和保留恢复来源。T5 原件在 `D:\github-code\_backup\raw-evidence\t5-cleanup-20261230T0943\original\`，项目内 tmp 清理不会删除该外部目录。路径以索引中的实际记录为准，不追加后缀，不读取真实 vault、账户或业务正文。

## 只读预检

在项目根执行：

```powershell
node scripts\archive-index.js --preflight=docs/archive/archive-index.json
```

预检只校验来源清单身份、原件/归档/备份 SHA256、源路径缺失与两份现行状态文件。它**不恢复、不移动、不删除、不自动回滚**；失败报告只提示下一步人工核对。源路径已经存在时，即使现有文件与原件哈希相同，也保持 `restoreReady=false`，因为索引尚未确认恢复结果，不能再次覆盖。正常输出及本项目 47/47 核验证据见 [维护入口](../MAINTENANCE.md#2026-12-31-归档审计高等级与中等级修复)。

刷新索引仅在已批准的状态/清单变化并完成核对后进行，写 tmp 默认拒绝覆盖：

```powershell
node scripts\archive-index.js --build --write=tmp/archive-index.json
```

项目内维护副本需要刷新统一恢复索引时，经核对后才可使用 `--replace`；已交付的项目索引保留生成时 HEAD 和状态。不要为消除预检错误而改哈希、改原清单或跳过校验。

## 人工恢复边界

归档件在仓库内持续保留，不设自动过期或删除时间。恢复、外移、清理或永久删除须另有明确用户授权，不因索引 `restorePriority=0` 自动执行。

后续获得精确授权时，逐份人工核对：原始源路径不存在；索引与来源清单 SHA256 未变化；外部/本地原件逐字哈希与 `originalSha256` 匹配；备份 `backupBytes` 与 `originalBytes` 一致；目标不覆盖现有文件。需要恢复的只有逐字原件，不能把当前链接修复后的归档件移回后称为逐字恢复。恢复后按新的工作区状态人工核对并记录，现有索引的 `restoreReady=false` 是拒绝重复恢复的保护，不是恢复工具或自动回滚能力。

T1/T5 移动 journal 的旧目标哈希不是当前归档件哈希，尤其不能用于链接修复后的逐字恢复。旧 v1 目录元数据 journal 拒绝自动回滚；报告和 journal 分别原子写入，但不是跨文件事务。崩溃窗口须核对源、归档、原件备份及报告状态后人工处置，禁止盲目重放。索引预检通过只证明这些恢复来源与清单一致，不证明有删除/恢复授权。
