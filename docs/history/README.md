# 历史原文与迁移索引

> 这是本轮修改前的逐字原文副本。不是当前运行规则或最新版本证据。没有移动或删除原文件；后续 T1 归档仍需批准。

修改前备份：tmp/pdab-doc-backup/20261228T195426Z。原文哈希记录：tmp/docs-history-migration.json。

## 索引

| 修改前位置 | 逐字原文副本 | 字节 | SHA256 |
| --- | --- | ---: | --- |
| AGENTS.md | [agents-original.md](agents-original.md) | 254859 | 50EB79D45533F8E12B21EFFC0B3ED0F48ADEAD837BE614AAFB10A1099E53B0EA |
| README.md | [README-original.md](README-original.md) | 98861 | FB62B257CA6A0C807895BD120D01309CE52D21BC761CD738E2D21FBC238BB02D |
| README-EN.md | [README-EN-original.md](README-EN-original.md) | 12589 | F25568A6D2C7892042E0D71D57D617CF7C031C63BD0F572EA1A089D8C9E274B9 |
| README-Config.md | [README-Config-original.md](README-Config-original.md) | 5051 | 11C3DC33F2F2B6800FEC1860BD5725CFFDC4359CFE16E6070AD1FA18739EBC58 |
| README-MetadataLogic.md | [README-MetadataLogic-original.md](README-MetadataLogic-original.md) | 35011 | 3DB85687159F56A1E42CF7C1A1E3B23C0CAEAFE739EC3AB4E05575F10CC62615 |
| DESIGN.md | [DESIGN-original.md](DESIGN-original.md) | 1817 | 94ECEB241C045504B86F82BC992C9F85E436CDAF50A33C0266E3F20960C0E6A3 |
| CHANGELOG.md | [CHANGELOG-original.md](CHANGELOG-original.md) | 4274 | 82C7EDD0552694DB6C81F15B846FFCF545BF35AB8431C025A6B15DCE37B3F304 |
| docs/MAINTENANCE.md | 当前入口（修改前仅副本） | 9855 | 700CA256DFC182E0A431F2497476FDB9541EAF50BDC124A83F6768FB34BA2B14 |
| docs/superpowers/plans/2026-12-29-archive-cleanup-plan.md | [docs__superpowers__plans__2026-12-29-archive-cleanup-plan-original.md](docs__superpowers__plans__2026-12-29-archive-cleanup-plan-original.md) | 32709 | 5134965E5C95E1F955BAAF3CA21568E2C94227777EC1A28FC60D5869A56692C6 |

## 使用方式

当前规则看根 AGENTS.md，命令看 README.md，架构/数据/配置看 docs 对应文档。旧路径、旧测试数、旧 Mac 结论只在历史里查证；不得直接用旧原文覆盖当前文件。恢复原文前先备份当前文件并明确说明恢复目标。

## 原文校验

执行 `node tmp/pdab-verify-history.js` 可比较历史文件、迁移清单与备份哈希；返回 0 表示逐字保留。根入口会变化，不能把“原文哈希”与“当前文件哈希”混为一谈。
