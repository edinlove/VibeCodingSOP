# 历史索引

> 根维护文档在 2026-12-29 两阶段交接维护中改为当前入口；修改前全文已逐字复制到本目录。T1 已按单独授权迁移 11 份历史计划/记录，范围和哈希见 [归档索引](archive/README.md)。原文哈希清单见 [manifest.json](history/manifest.json)；校验 `node scripts/check-docs.js`。

## 索引

| 修改前位置 | 逐字原文 | 当前入口 | 用途与边界 |
| --- | --- | --- | --- |
| AGENTS.md | [agents-original.md](history/agents-original.md) | [AGENTS.md](../AGENTS.md) | 2026-12-29 第 24 批补修及之前的批次、技术章节、旧行号/命令 |
| README.md | [README-original.md](history/README-original.md) | [README.md](../README.md) | 旧命令表、文件结构、进度/验收与性能章节 |
| README-EN.md | [README-EN-original.md](history/README-EN-original.md) | [README-EN.md](../README-EN.md) | 旧 pnpm/5000/根 server.js/`.vscodeignore` 英文说明 |
| README-Config.md | [README-Config-original.md](history/README-Config-original.md) | [README-Config.md](../README-Config.md) | 旧启动、配置优先级、`.vscodeignore` 说明 |
| README-MetadataLogic.md | [README-MetadataLogic-original.md](history/README-MetadataLogic-original.md) | [元数据逻辑说明](reference/README-MetadataLogic.md) | 元数据业务分析；当前契约看数据契约与源码 |
| DESIGN.md | [DESIGN-original.md](history/DESIGN-original.md) | [DESIGN.md](../DESIGN.md) | 旧单节点固定侧栏设计 |
| CHANGELOG.md | [CHANGELOG-original.md](history/CHANGELOG-original.md) | [CHANGELOG.md](../CHANGELOG.md) | 1.0.31 未发布段与 1.0.30 以前记录 |
| docs/MAINTENANCE.md | 仅修改前备份 | [MAINTENANCE.md](MAINTENANCE.md) | P-D0 初始入口；无此前版本，Git/本地备份可追溯 |
| 归档清理计划 | [archive-cleanup-plan-original.md](history/docs__superpowers__plans__2026-12-29-archive-cleanup-plan-original.md) | [归档清理计划](superpowers/plans/2026-12-29-archive-cleanup-plan.md) | 原 P-D1～P-D6 与历史 P-D0 基线；T0～T5 原文继续保留 |
| T1 选定的 11 份历史文档 | 保留在归档批次 | [2026-12-pre-1.0 归档索引](archive/2026-12-pre-1.0/README.md) | 来源/目标/哈希见批次 `manifest.json`；未纳入 T1 的待验收与待决策材料继续留在原位 |

2026-12-30 根目录 Markdown 结构整理按用户批准范围将 16 份文档迁入 `docs/` 分类目录；逐项当前路径、原始哈希与链接维护证据见 [文档导航](README.md) 与 `tmp/root-markdown-reorg-20261230/migration-link-evidence.json`。`DESIGN.md`、`README-Config.md` 按用户决定留在根目录，技术内容未改写；`docs/history/`、`docs/archive/` 的逐字原文、manifest 与旧路径引用保持原样。其余尚未列入该 16 项映射的文档和 `docs/PP Module old Requirements/` 不因本次整理而自动移动或清理。

## 批次记录格式

新批次按以下字段写入对应实施计划或现行文档，不能只留“已完成”。历史批次不再逐条重写结论，原文已保留。

| 字段 | 必须记录 |
| --- | --- |
| 用户要求 | 原话摘要、日期、用户确认的选项；不伪造未决策同意 |
| 范围与决策 | 只改什么、不改什么、接口/数据/宿主边界；根因与替代方案 |
| 文件入口 | 页面、共享模块、后端、测试、文档的当前相对路径 |
| 验证 | 版本、命令、退出码、通过/失败/跳过计数、日志、环境与限制 |
| 产物 | 包内清单版本、条目数、字节数、SHA256；没有构建就写未执行 |
| 未验证 | Mac/真实模型/人工浏览器/外部 API 等，不能以自动回归代替 |
| 下一步 | 用户需要做什么、批准哪个阶段、恢复/回滚入口 |

## 原文与恢复

`docs/history/manifest.json` 保存修改前路径、迁移副本路径、字节、SHA256 和 Git HEAD。历史原文里可能仍有当时真实账户占位/截图路径，不能当生产配置，也不能发布账户内容。恢复某一原文前先备份当前入口，明确是“历史复刻”还是“回滚”并告知用户；不直接用历史覆盖场景、Library、框架或 vault。

T0 只读清单冻结与 T1 文档归档已分别按用户授权完成；T1 使用 `git mv`，未删除 tmp/日志/备份、用户数据、vault 或发布产物。T2 tmp 清理、T3 真实测试数据审查、T4 依赖/发布、T5 归档工具审查/实施仍未执行，须另行授权。
