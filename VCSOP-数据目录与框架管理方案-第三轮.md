# VCSOP 第三轮方案：项目文件系统重构与框架页修订（已决策，第 1 节实施完成）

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

## 5. 实施记录（2026-12-24 00:40，用户确认 D1/D2/D3 后）

| 项目 | 结果 |
|---|---|
| 目录搬迁 | 7 个目录先复制到 `tmp/reset-202612240030/`（130 文件留底），再移动：`todos/historylog/exports/backups/logs` → `vcsop/`；`library/frameworks` → `seeds/`。`vcsop/.gitignore` 内容为 `*`；根 `.gitignore` 忽略 `vcsop/`，`seeds/` 照常进 Git。未 commit。 |
| 三端公式 | 实际数据根 = `<数据目录>/vcsop`。网页：数据目录默认 = 项目根（`config.json` 的 `dataDir` 可改，相对路径按项目根解析）；VS Code：`md2mind.dataDir` 设置 → 侧边栏“选择…”保存值 → 当前工作区 → （无工作区时）用户主目录/VibeCodingSOP；Obsidian：`<Vault>/<数据目录>/vcsop`，数据目录填 `.` 即 `<Vault>/vcsop`，默认仍是 `EdPau3`。 |
| server.js | `DATA_BASE_DIR`、`computeWorkDirFrom`、`computeDefaultWorkDir`；`startServer(port, workDir, options)` 启动前执行 `prepareDataRoot`：安全检测 → 可写探测（EACCES 给出可操作文案）→ 写 `vcsop/.gitignore` 为 `*` → 只补缺失的 `seeds/library`、`seeds/frameworks`（不覆盖已有文件，内置 LLM 指令按 ID 补齐，写 `vcsop/seed.json` 记录版本与 sha256）。测试传 `{ seed: false }`。新增只读接口 `GET /api/frameworks/<相对路径>`（拒绝穿越，no-store）；`/api/config` 新增 `dataDir/dataDirSetting/dataBaseDir/seedsDir/legacyDataDirs`。 |
| Git 防护（K3 重大 Bug 级） | 数据根已被 Git 跟踪（读 `.git/index` v2/v3）或位于插件安装目录内时，启动直接失败并列出原因；绝不修改已有文件夹。 |
| 旧数据（R6） | 数据目录下发现旧版 `todos/library/frameworks/…` 只写日志提示，不搬动、不删除；VS Code 旧键 `md2mind.workDir` 只弹一次提示。 |
| 前端 | `src/core/frameworks.js` 改读 `/api/frameworks/`；旧“框架管理”弹窗显示的源文件路径改为 `vcsop/frameworks/<id>/framework.json`（用户确认前保留该弹窗）。 |
| 打包 | Vite 只复制 `assets/styles/js`；VS Code 包 `files` 白名单为 `seeds/**`，打包脚本复制项目根 `seeds/`；Obsidian 包同样带 `seeds/`；资产检查扫描 `seeds/`，并禁止包内出现 `vcsop/`、根 `library/`、`frameworks/`。 |
| 证据 | 自动测试 15 个文件 **184/184、fail 0、退出码 0**（新增 `test/data-dir.test.js` 8 项：路径公式、种子只补缺失、.gitignore 防护、Git 跟踪拒绝、插件目录拒绝、index 解析、`/api/frameworks` 与 `/api/config`）；`build-frontend` 通过；`npm run build:release` 退出 0，VSIX 与 Obsidian 包内 34 个种子必需文件完整；无头浏览器实测：临时数据目录启动后自动生成 `frameworks/library/logs/seed.json/.gitignore`，旧“框架管理”列出 4 个框架并显示 `vcsop/frameworks/…`，无页面错误（截图 `tmp/verify-datadir-*/framework-manager.png`）。 |
| 未做 | 不 commit、不发布、不安装到 VS Code/Obsidian；Mac 实机（VS Code 数据目录选择、Obsidian 填“.”）待用户验证；迁移工具 `scripts/vcsop-data.js` 已把新目录纳入导出，完整重写在 P5；框架管理新页面为下一步。 |

### 5.1 框架管理页（一期，2026-12-24 00:55）

用户已确认 F2（只用 Markdown 预览，不做编辑）、F3（内置框架可停用）与“确认前保留旧‘框架管理’弹窗”。已按第 3 节实现，旧弹窗仍在（“打开”对话框内），待用户对照确认后再删除。

| 部分 | 实现 |
|---|---|
| 入口 | 左侧工具栏“框架”按钮（`assets/icon-frameworks.png`，悬停提示“框架”）→ `#frameworksOverlay` 浮层内嵌 `frameworks.html`；浮层让出 36px 左侧工具栏，点击其他工具栏按钮、Esc 或页内“关闭”收起。 |
| 布局 | 与 Prompt Library 一致：顶部“框架管理 + 汇总（共 N 个：内置/已修改/自定义/已停用；目录 `vcsop/frameworks/`）”+ 刷新/关闭；筛选栏（搜索 名称/ID/标签/描述/适用、标签、来源、显示已停用、清空）；左侧卡片分组（常用 → 通用与汇报 → 研究 → 自定义 → 其他，可折叠，筛选时自动展开）；右侧 Markdown 预览。 |
| 卡片 | 名称、来源徽标（内置 / 内置·已修改 / 自定义 / 文件缺失 / 已停用）、收藏（❤）、ID 与标签、描述、统计（节点/深度/页数/变体）、适用场景、源目录 `vcsop/frameworks/<id>/`；操作：Markdown 预览、从框架新建、下载 outline.md、复制 framework.json 路径、停用/恢复（仅内置；自定义框架请移出目录）。 |
| Markdown 预览 | 新建共享模块 `src/core/mdPreview.js`（目录跳过代码围栏、vcsop 元数据折叠块、链接加固、行号、目录折叠/展开按钮、点击目录跳转、拖动分割线调宽 20%~80%、下载）；`styles/frameworks.css` 复制 main.css 同一套预览样式，后续工具栏预览可迁到该模块。默认占位“选择左侧框架，在此预览 outline.md”，目录默认展开（与工具栏预览一致）。 |
| 来源判定 | `GET /api/frameworks/meta`：对照 `vcsop/seed.json` 记录的内置文件 sha256，一致 = 内置，不一致 = 内置·已修改，无记录 = 自定义，文件不存在 = 文件缺失。 |
| 收藏/停用 | `POST /api/frameworks/meta {id,favorite?,disabled?}` 写 `vcsop/frameworks/<id>/meta.json`（writeAtomic；穿越路径条目拒绝；未知 id 404；无可保存字段 400）。停用的框架不出现在“从框架新建”列表与旧“框架管理”列表中，勾选“显示已停用”可恢复。 |
| 从框架新建 | 页内按钮发 `FRAMEWORK_CREATE` → 收起浮层 → 原有创建弹窗预选该框架（有未保存修改时先弹“保存现有文件”，与旧流程一致）；不修改框架源文件。 |
| 工程 | Vite/`build-frontend`/VS Code `files` 白名单加入 `frameworks.html`；`scripts/build-frontend.js` 被 require 时不再触发构建（避免测试并行争用 Vite 锁）；`test/frameworks-page.test.js` 5 项静态装配检查；`test/data-dir.test.js` 新增 meta 接口测试（4 种来源、收藏/停用写盘、404/400/穿越拒绝）；`test/frontend-build.test.js` 改为 6 页面并复制 `js/` 模拟包根；`optimization-layout.test.js` 滚动条引用页面加入 `frameworks.html`。 |
| 证据 | 全量 **190/190、fail 0、退出码 0**；`build-frontend` 6 页面 + 8 静态文件通过；`npm run build:release` 退出 0（1.0.27）；资产检查通过（34 个种子文件、框架 4）。无头浏览器 `tmp/verify-frameworks.js`：点击“框架”→ iframe 加载 → 4 张卡片（内置 4、分组“通用与汇报 / 研究”）→ 预览 outline.md（目录 49 项、折叠/展开、点击跳转滚动）→ 收藏写 `meta.json` 并置顶“常用” → 停用后隐藏、显示“已停用”、可恢复 → “从框架新建”收起浮层并在旧弹窗预选“通用演示骨架” → 重新打开保留收藏 → Esc 关闭；页面错误 0（截图 `tmp/verify-fw-*/01-03*.png`）。 |
| 待用户确认 | 旧“框架管理”弹窗是否删除（确认前保留）；Mac 实机验收。 |
