# VCSOP 数据迁移方案（v3）

> 关联：[开发计划](../../archive/2026-12-pre-1.0/original/VCSOP-审查总览与整改清单.md)、[任务明细](../../archive/2026-12-pre-1.0/original/VCSOP-开发计划-任务明细.md)、[数据存储评估](../../archive/2026-12-pre-1.0/original/VCSOP-数据存储评估与数据库建议.md)。更新：2026-12-16。
>
> **范围：** VSCode 与 Obsidian 在同一台 Mac 之间迁移；换 Mac 或换工作目录；版本升级（schemaVersion）。**不含**网络共享目录、数据同步、独立服务端部署、多端并发（用户已明确不考虑）。v1 零依赖脚本 `scripts/vcsop-data.js` 实现导出、导入、校验、体检，实施为 B1、B2，约 5 小时。
>
> **只处理数据格式 v2。** 用户确认 Q6 选 B：测试项目，无旧文件需要维护，迁移工具不做旧格式兼容与转换。暂存与设置存在 localStorage，不导出、不迁移，新机器上重新设置（Q1 选 B 的已知限制）。

## 1. 迁移对象

| 类别 | 路径 | 必带 | 说明 |
|---|---|---|---|
| 文档 | `todo/*.md` | 是 | v2 格式：标题、`vcsop` JSON 块、正文 |
| 备份 | `todo/.bak/` | 否（`--with-backups`） | 默认不带，迁移后新备份 |
| 模板配置 | `prompt/promptTemplateConfig.json` | 是 | 类型与标签枚举 |
| 模板库 | `prompt/promptTemplateLibrary.json` | 是 | `file` 路径需重写 |
| 模板文件 | `prompt/template/*.md` | 是 | |
| historylog | `prompt/.historylog/*.md`、`*.json` | 是 | journal 链接目标 |
| 暂存与设置 | localStorage | 否 | 不导出、不迁移；新机器上重新设置 |
| 插件设置 | VSCode `globalState`（`md2mind.workDir`）、Obsidian `data.json`（`dataDir`） | 否 | 迁移时手工重新选择工作目录 |
| 代码与安装目录 | — | 否 | 不进包 |
| `release/`、`.coze/`、`.git/`、`.DS_Store`、`*.tmp` | — | 否 | 排除 |

## 2. 迁移前必须修复的前置问题

| 问题 | 影响 | 处理 | 任务 |
|---|---|---|---|
| 模板读写路径不一致（D-05） | 导入后 Builder 读不到 | 统一 `WORK_DIR` | A1 |
| 暂存键是会话 id（D-01、D-02） | 迁移丢失或串节点 | 固定端口，uuid 键 | A2 |
| 写入非原子（D-08） | 导入中途失败留半截文件 | 原子写 | A3 |
| 模板编辑产生悬空引用（D-04） | 迁移后库引用不可用 | 编辑保留原路径或重命名 | A5 |
| journal 链接写法混用（D-10） | 跨目录失效 | 数据格式 v2 后统一放在 `journal` 数组，迁移时重写 | C1、B2 |
| 文件名非法字符（D-16） | Mac 到 Windows 失败 | 净化 | A5 |
| Unicode 归一化 | 同名不同码点 | NFC 归一 | B1 |
| 大小写冲突 | 不区分大小写的磁盘上互相覆盖 | 冲突重命名 | B1 |

## 3. 数据包格式（vcsop-package v2）

```
manifest.json
data/
  todo/*.md
  prompt/promptTemplateConfig.json
  prompt/promptTemplateLibrary.json
  prompt/template/*.md
  prompt/.historylog/*
```

`manifest.json`：

```json
{
  "package": "vcsop-package",
  "version": 2,
  "schema": "vcsop/2",
  "createdAt": "2026-12-16T10:00:00Z",
  "appVersion": "1.0.9",
  "platform": "darwin",
  "files": [
    { "path": "data/todo/a.md", "size": 1234, "mtime": "2026-12-15T10:00:00Z", "sha256": "..." }
  ],
  "counts": { "todo": 12, "templates": 3, "historylog": 6 },
  "tool": { "name": "vcsop-data", "version": "1.0" }
}
```

- zip 采用 store-only（不压缩），便于查看与实现；包内路径一律正斜杠；不含绝对路径。
- 默认排除 `todo/.bak`、`.DS_Store`、`*.tmp`、`.git`；`--with-backups` 才带备份。
- 包名：`vcsop-<yyyyMMdd-HHmmss>.zip`。
- 完整性：manifest 最后写入，sha256 覆盖每个文件；zip 自身的 CRC 也校验。
- 版本：`version` 不匹配时拒绝导入并提示（当前只有 v2，不做升级器）。

## 4. 导出、校验、导入流程

### 4.1 导出 export

1. 读取 `WORK_DIR`，可选先跑 `doctor`。
2. 枚举 `todo/*.md`、`prompt/**`（排除 `.bak`、`.DS_Store`、`*.tmp`、`.git`）。
3. 计算 sha256，写 manifest。
4. 写 zip。
5. 输出报告：文件数、大小、耗时。

```
node scripts/vcsop-data.js export --work-dir <dir> --out <zip> [--with-backups]
```

### 4.2 校验 verify

- 解压到系统临时目录，导入后删除。
- 逐文件 sha256 比对，校验 zip CRC；报告缺失、多余、损坏的文件。

### 4.3 导入 import（11 步）

1. 校验包（verify），失败即止。
2. 检查目标：空目录直接；非空需 `--merge`。
3. 备份目标：`.migrate-backup-<ts>/`，复制 `todo`、`prompt`。
4. 解压到临时目录。
5. 文件名归一（NFC）与净化；非法字符映射；Windows 保留名处理。
6. 大小写冲突检测：同目录 `foo.md` 与 `Foo.md` 时第二个改名为 `<name>-1.md`，记入报告。
7. 写入：临时文件加 rename（原子），逐文件校验。
8. 链接重写（见第 5 节），只改 `todo/*.md` 的 `vcsop` 块中的 `journal` 数组与模板库 JSON。
9. 校验：文件数、sha256（重写后重算并记录）、悬空引用、重复 uuid、schema 字段缺失。
10. 整体替换：先写 `.migrate-staging-<ts>/`，成功后整体 rename 到位（或逐文件 rename，已有备份）。
11. 生成导入报告（JSON）：文件总数、成功与失败数、重命名清单、冲突清单、悬空链接清单、耗时、回滚命令。

```
node scripts/vcsop-data.js import --package <zip> --target <dir> [--merge] [--dry-run] [--no-links]
```

`--dry-run` 只输出计划，不写盘。

冲突路径按工作目录相对路径报告（如 `todo/A.md`）。大小写冲突改名后，导入报告校验实际新路径；包内 manifest 与 sha256 不变，`verifyPackage()` 仍只校验原始包完整性。

### 4.4 体检 doctor

- 检查：悬空库引用、孤儿模板、缺失 uuid、重复文件名（大小写与 NFC）、非法字符、失效 journal 链接、`vcsop` 块 schema 字段缺失或 JSON 无效、备份目录大小。
- 输出 error/warn/info 列表与修复建议；**有 error 时退出码为 1**。悬空 journal/模板引用为 error；孤儿模板、缺 title 为 warn，备份统计为 info，warn/info 不使 doctor 失败。2026-12-17 首次自动测试后按此语义修复，详见 [自动测试修复记录](../../archive/2026-12-pre-1.0/original/VCSOP-B阶段自动测试修复记录.md)。

```
node scripts/vcsop-data.js doctor --work-dir <dir>
```

## 5. 链接重写规则

只处理 `todo/*.md` 中 `vcsop` 块的 `journal` 数组，以及 `prompt/promptTemplateLibrary.json` 的 `file` 字段。

1. 反斜杠转正斜杠。
2. 去掉 `../`、`../../`、`./` 前缀。
3. 绝对路径若包含 `/prompt/.historylog/` 或 `/prompt/template/`，截取从 `prompt/` 起的部分。
4. `%20` 等 URL 编码解码后按需重新编码。
5. NFC 归一。
6. 库 `file` 字段：`./prompt/template/x.md` 统一为 `prompt/template/x.md`。

不改：正文、代码块、URL、外部链接、`http(s)://`。写回前备份，报告列出重写清单。规则幂等，多次运行结果不变。

## 6. 平台规则

| 项目 | Mac（主） | Windows（保持可运行） |
|---|---|---|
| 路径分隔 | `/` | 存储用 `/`，由 Node 转换 |
| Unicode | APFS 可能返回 NFD | NFC；统一按 NFC 写入 |
| 非法字符 | 仅 `/` 与 NUL | `<>:"\|?*` 及控制字符替换为 `-` |
| 保留名 | 无 | CON、PRN、AUX、NUL、COM1 到 COM9、LPT1 到 LPT9 |
| 长路径 | 约 255 字节 | 260 字符（长路径支持需开启） |
| 大小写 | APFS 默认不区分（可配置） | 不区分 |

结论：以 Mac 为准，Windows 仅冒烟；文件名统一净化并限制 120 字符。

## 7. 迁移场景 runbook

### A VSCode 迁移到 Obsidian（同一台 Mac）

1. 在 VSCode 插件中导出 zip（或先停服务后运行 export）。
2. 安装 Obsidian 插件，设置数据目录（新目录）。
3. 停止 VSCode 插件服务，避免两边同时写；注意固定端口 5501，同一时间只能运行一个实例。
4. 运行 `import` 到新目录；`doctor` 通过。
5. 打开文档、Builder、historylog 验证（R-MIG-06 到 R-MIG-08）。
6. 旧目录保留 7 天后再删除。

### B 换 Mac 或换工作目录

export、拷贝 zip、import、doctor、打开验证。新 Mac 上需重新安装插件并选择新目录；暂存与设置需要重新配置（localStorage 不迁移）。

### C 版本升级（schemaVersion 变化）

- 导出旧包，按升级器升级数据（当前只有 v2，预留 `upgrade` 命令），验证后保留旧包。
- 版本升级前必须备份工作目录（R-PRE-01）。

### D 失败回滚

- 用 `.migrate-backup-<ts>/` 或 zip 还原；运行 `doctor`；记录原因。

### E 独立 HTTP 模式（可选）

只做同一目录内的导出导入，不作为测试重点。

## 8. 验证清单

- 回归测试 R-MIG-01 到 R-MIG-10、R-ROLL-01（见[回归测试清单](../../archive/2026-12-pre-1.0/original/VCSOP-回归测试清单.md)）。
- 必须覆盖：文件数、sha256、链接、元数据、模板库路径、中文与 emoji 文件名、大小写冲突、schema 字段缺失。

## 9. 实施计划

| 任务 | 内容 | 估算 |
|---|---|---|
| B1 | 脚本骨架；export、verify、import、doctor、rollback；zip 读写；报告 | 4 小时 |
| B2 | 链接重写（`journal` 数组）、幂等、测试 | 1 小时 |
| C5 | 回归与迁移演练（含 1 小时缓冲） | 2.5 小时 |

时间不足时，按 Q2 的 B（简化版）先做导出、导入、预检备份，链接重写与 doctor 延后。

## 10. 风险与约束

- 手写 zip 需处理大文件（超过 2 GB 不支持，数据很小无影响）、UTF-8 文件名（使用 UTF-8 标志位）。
- VSCode 与 Obsidian 使用不同工作目录时，先确定目标目录，避免两边同时写（单机下概率低，但会造成覆盖）。
- 固定端口 5501 下，迁移期间不能同时启动旧、新实例；先停旧实例。
- 不做同步：迁移后旧目录冻结或删除，不要长期两边并行。
- 迁移脚本只处理数据文件，不处理插件安装目录与 `release/`。
- 脚本零依赖，只用 Node 内置模块；Node 版本需 18 以上（`zlib.crc32` 需 20 以上时自写 crc32 表）。
