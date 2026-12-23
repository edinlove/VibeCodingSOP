# VCSOP 第三轮方案：项目文件系统重构与框架页修订（待决策）

> 2026-12-24 00:27。记录你对第二轮问题的答复，回答“是否有必要重构当前项目文件系统”，并按“框架页一期完成、只做 Markdown 预览”修订框架页方案。

## 1. 你的答复（已记录）

| 编号 | 你的决定 |
|---|---|
| B | 三端必须统一，数据坚决不能落在两个地方 |
| R6 | 1.0 无其他用户，历史数据不搬走，只提示 |
| F1 | 框架页一期完成；**我确认之前保留“打开”页的“框架管理”**用于对照验证 |
| F2 | 框架/骨架只需要 Markdown 预览，不需要编辑；预览的布局、目录、功能与交互与工具栏“Markdown预览”一致 |
| F3 | 内置框架允许“停用”（隐藏、可恢复） |

## 2. 是否有必要重构当前项目的文件系统：有必要，建议现在做

### 2.1 为什么必须做

统一后，三端的数据位置公式是：

```text
实际数据目录 = <数据目录（可配置）> / vcsop
```

| 端 | 默认“数据目录” |
|---|---|
| 网页 / 独立模式 | 项目根目录（可在“设置 → 配置”改） |
| VS Code | 打开的工作区文件夹（可在侧边栏或 `md2mind.dataDir` 改） |
| Obsidian | `Vault/EdPau3`（可在设置页改；将新增“.”= Vault 根） |

把本项目同时作为工作区 / Vault 打开时，三端都落到 `<项目>/vcsop/`。如果现在不做重构，开发项目自己就是第一个“数据落在两个地方”的反例：网页端读项目根目录下的 `todos/`、`library/`，VS Code 插件读 `<项目>/vcsop/`，你对照验证时看到的就是两套数据。

### 2.2 一个冲突要先解决：`library/` 和 `frameworks/` 现在是 Git 跟踪的

当前根目录 `library/`（19 个文件）和 `frameworks/`（14 个文件）**进 Git、进插件包**，作为内置默认内容；而 `vcsop/` 是用户数据，不进 Git。两者不能放在同一个位置。解决办法是把“内置默认内容”和“用户数据”分成两个目录：

### 2.3 推荐结构

```text
VibeCodingSOP/
├── seeds/                 # 系统服务：内置默认内容（进 Git、进插件包，只读种子）
│   ├── library/           # ← 原根目录 library/ 移动过来
│   └── frameworks/        # ← 原根目录 frameworks/ 移动过来
├── vcsop/                 # 文件系统：用户数据（不进 Git、不进包，可整体迁移/备份）
│   ├── .gitignore         # 内容 "*"，自我忽略
│   ├── seed.json          # 已播种的种子版本 + 每文件 sha256（判断“内置·已修改/新版可用”）
│   ├── todos/  library/  frameworks/
│   └── historylog/  exports/  backups/  logs/
├── hosts/  src/  js/  styles/  assets/  scripts/  test/  docs/
└── tmp/  dist/  release/  node_modules/ ...
```

- **种子播种**：宿主每次启动把 `seeds/` 中缺失的模板 / 框架补进 `vcsop/library/`、`vcsop/frameworks/`，已有的不覆盖（沿用 `library-defaults.js` 规则）。
- **升级**：插件包只替换服务（代码 + `seeds/`），`vcsop/` 不删不改；新版本种子出现时只提示“内置新版可用”，你确认后才更新并先备份。
- **迁移 / 备份**：复制或打包 `vcsop/` 一个目录即可，含 Library 与框架。
- **框架读取**：框架从插件包移到数据目录后，改为经 `/api/frameworks/*` 读取（路径安全校验，拒绝 `..`），不再用静态 `/frameworks/`。

### 2.4 当前项目的搬迁步骤（由我执行，先备份，不 commit）

1. 把根目录 `todos/`、`library/`、`frameworks/`、`historylog/`、`exports/`、`backups/`、`logs/` 整体复制到 `tmp/reset-202612240030/` 留底（不删除）。
2. 新建 `vcsop/`，把用户数据 `todos/ historylog/ exports/ backups/ logs/` **移动**进去（移动而非复制，避免两份）。
3. 把 `library/`、`frameworks/` **移动**到 `seeds/`（Git 会显示为改名；`vcsop/library`、`vcsop/frameworks` 由首次启动从种子播种，内容与现在一致）。
4. `.gitignore`：删除 `todos/ historylog/ exports/ backups/` 等条目，改为一行 `vcsop/`；`seeds/` 正常跟踪。
5. 同步代码：`hosts/{server.js,extension.js,obsidian/main.js}`、`scripts/build-*.js`（打包复制 `seeds/`）、`scripts/check-package-assets.js`（资产清单改为 `seeds/`）、Vite（不再把 library/frameworks 复制进 `dist/`）、`scripts/vcsop-data.js`（导出整个 `vcsop/`）、测试夹具、README/AGENTS。

根目录下无法归位的 md、`tmp/`、`release/` 等保持原地不动。

### 2.5 风险

| 风险 | 处理 |
|---|---|
| 搬迁中丢失开发数据 | 先复制到 `tmp/reset-…/` 留底，移动失败可原样找回 |
| 开发时改了 `vcsop/library` 却想作为内置发布 | 内置内容只在 `seeds/` 修改；框架页“内置·已修改”会标出差异，便于手动同步回 `seeds/` |
| 项目作为 Vault 打开时 Obsidian 默认 `EdPau3/vcsop` 与网页不一致 | Obsidian 新增“.”选项；本轮三端对照验收时把 Obsidian 数据目录设为“.” |
| Git 改名检测 | 内容不变，`git log --follow` 仍可追溯；由你提交 |

### 2.6 工作量

| 工作 | 开发日 |
|---|---|
| 项目重构（2.4）+ 种子播种 + 框架 API | 1 |
| 数据目录配置（三端）+ 可写检查 + Git 防护 | 2 |
| 框架页（一期，仅预览） | 1 |
| 合计 | 约 4 |

## 3. 框架管理页面（修订：一期完成，仅 Markdown 预览）

### 3.1 功能（全部一期）

| 功能 | 说明 |
|---|---|
| 列表 | 分组卡片：通用与汇报 / 研究 / 自定义；组内计数、可折叠、空分组隐藏；来源徽标（内置 / 内置·已修改 / 自定义）、节点数、页数预算 |
| 筛选 | 搜索名称或 ID、标签、叙事、来源；清空 |
| **Markdown 预览** | 选中框架 → 预览其 `outline.md`；**与工具栏“Markdown预览”布局、目录、功能、交互一致**：标题栏 + 预览图标、右侧目录（折叠/展开按钮、同款图标）、目录项点击跳转、预览区可调宽、内容样式与行号一致 |
| 从框架新建 | 复用现有实例化流程：选变体 → 文件名 → 在 `todos/` 新建 v2 待办并打开导图 |
| 收藏 | 写入 `vcsop/frameworks/<id>/meta.json`，收藏置顶 |
| 停用 / 恢复 | 内置框架可停用（隐藏），可随时恢复；自定义不可停用 |
| 打开源文件 / 复制路径 | Obsidian `shell.openPath`；VS Code 扩展命令；网页显示路径 |
| 下载 | 与 Markdown 预览面板同款下载按钮（下载 `outline.md`） |

**不做**：框架/骨架的编辑、新建、导入、删除、树表格编辑器（按 F2）。需要自定义框架时，直接在 `vcsop/frameworks/` 下建目录并在外部编辑器编写（格式见 `seeds/frameworks/framework.schema.json`）。

### 3.2 实现方式

1. 抽出共享预览模块 `src/core/mdPreview.js`：Markdown 渲染、元数据折叠块、目录生成与点击、目录折叠按钮、行号、链接加固。工具栏 Markdown 预览、Optimization 节点预览、框架页三处共用同一模块和同一套 CSS，保证“交互一致”。
2. 新页面 `frameworks.html` + `src/pages/frameworks/`（列表、筛选、卡片、预览装配），样式复用 `prompt-library.css` 的卡片/分组样式。
3. 入口：工具栏“打开”下方新增“框架”按钮（图标 `assets/icon-frameworks.png`，悬停 Toast“框架”），打开新页面；**你确认之前，“打开”对话框里的“从框架新建 / 框架管理”按钮和旧弹窗保持不动**；确认后再删除旧弹窗并清理测试。

## 4. 需要你决策

1. **D1**：是否采用 2.3 的 `seeds/`（内置内容，进 Git）+ `vcsop/`（用户数据，不进 Git）结构，并现在就重构本项目？
2. **D2**：搬迁按 2.4 执行（先复制到 `tmp/reset-202612240030/` 留底，再移动，不 commit）？
3. **D3**：Obsidian 的“数据目录”允许填“.”（= Vault 根，实际落在 `<Vault>/vcsop`）？

三项确认后，按“项目重构 → 三端数据目录 → 框架页”的顺序实施，每步跑全量测试与构建；框架页验收前不删除旧弹窗。
