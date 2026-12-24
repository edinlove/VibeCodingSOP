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

### 5.2 第二轮反馈实施（2026-12-24 02:10，用户回复“全部按推荐，旧框架管理弹窗删掉”）

| 决策 | 实现 |
|---|---|
| D1-A 卡片编辑 | 框架卡片操作条新增“编辑”（icon-edit-node-info.png，最左）；frameworks.html#fwEditOverlay：只读区（框架 ID、来源徽标、目录、骨架统计“framework.json 只读，骨架请用外部编辑器修改”）+ 名称/描述/标签（下拉补全设置里的框架标签）/适用场景（逗号分隔）/默认变体；placeholder 显示 framework.json 原值；空 = 不覆盖。“恢复默认信息”= POST /api/frameworks/meta {reset:true}（保留收藏/停用）。覆盖后标题旁显示“·已编辑”。 |
| D2-A meta.json 覆盖 | 只写 vcsop/frameworks/<id>/meta.json（name/description/tags/useCases/defaultVariant），framework.json 不动、自动备份；来源徽标仍按 seed.json 哈希判定（内置·已修改 = framework.json 被改，不是卡片信息被改）。 |
| D3-A 运行时目录 | 删除手写 seeds/frameworks/index.json；buildFrameworkCatalog() 扫描 vcsop/frameworks/<dir>/framework.json（meta.json 覆盖、来源、nodeCount/maxDepth、变体列表、dirPath），/api/frameworks/index.json 即时生成（generated:true，兼容旧客户端）；src/core/frameworks.js 改读该接口。资产检查改为扫描目录并要求 framework.json 的 id = 目录名。 |
| D4-A Library 模板来源 | GET /api/library/sources：ID 在 seeds/library/promptTemplateLibrary.json 且标题/类型/Deck 用途/片段类型/启用、正文文件（seed.json 哈希）未改 = 内置；有改动 = 内置·已修改；种子库无 = 自定义。Library 筛选新增“全部模板来源”（内置/内置·已修改/自定义）；卡片 .card-deck-role.card-source 紧跟“一般模板”右侧同款样式（绿/黄/蓝）；编辑弹窗新增“模板来源（只读）”与说明；设置 Library 区在“模板标签”后新增“模板来源”子页签（固定 4 个 id，只改名/排序，显示使用数，新增/删除隐藏）。保存/恢复内置内容后自动重新推断。 |
| D5-A 设置“框架分组&标签” | 位于“Library分组&标签”上方，同款样式，四子页签：框架分组（名称 + 标签关键字 + 框架 ID，显示命中数）、框架标签、框架来源（固定 builtin/builtin-modified/custom/missing，只改名/排序）、卡片显示（默认显示已停用、每行 2/3/4 列、预览区宽度 25–60%）；保存写 vcsop/frameworks/framework-config.json（备份 + writeAtomic），框架页若已打开即时刷新；种子 seeds/frameworks/framework-config.json 默认 = 通用与汇报（通用/汇报/演示/方案/generic）、研究（研究/学术/论文/文献/阅读/科研/学术三框架）。新模块 src/pages/main/frameworkConfig.js。 |
| D6-A 分组规则 | 常用（收藏）→ 配置分组按顺序（框架 ID 命中或标签含任一关键字）→ 其他；分组名/来源名称全部来自配置。 |
| D7-B 停用/恢复图标 | 新增单色像素“隐藏（眼睛加斜线）/显示（眼睛）”图标 assets/icon-framework-disable.png、icon-framework-enable.png（200×200 白色透明底，与 icon-preview-node-info 同风格），替换文字/旧图标。 |
| 旧弹窗 | 删除 index.html#frameworkManageBtn 与 #frameworkManageOverlay，frameworkManager.js 删除 showFrameworkManager/管理详情代码与绑定；“打开”对话框仅保留“从框架新建”；/api/frameworks/meta 增加 defaultVariant，从框架新建自动预选“默认变体”；保存确认弹窗选“不保存”后继续打开新建弹窗（原来无反应）。 |
| 测试 | 	est/data-dir.test.js 新增“框架运行时目录/来源/覆盖/配置”与“/api/library/sources”；framework-instantiate/package-assets 改按目录扫描；frameworks-page.test.js 改为编辑/配置/设置/Library 来源共 8 项；p3-contracts 样式版本断言改为通用模式。 |
| 证据 | 全量 16 文件 **193/193、fail 0、退出码 0**（	mp/vcsop-full-test-0224e.log）；
pm run build 6 页面 + 8 静态文件通过；
pm run build:release 退出 0（1.0.27，VSIX 1094505 字节 / Obsidian 169 文件）；资产检查 34 个种子文件、框架 4。无头浏览器 	mp/verify-fw2.js（结果 	mp/verify-fw2-*/result.json，截图 01–11）：旧弹窗不存在；编辑保存写 meta.json、framework.json 字节不变、卡片显示“·已编辑”；恢复默认清除覆盖（收藏/停用保留）；默认变体预选“proposal | 开题报告”；停用/恢复新图标；设置改分组名/加标签/4 列/预览 50% 保存后框架页即时应用；Library 17 张卡片均显示“内置”来源徽标、按来源筛选、编辑弹窗只读来源；页面错误 0。 |
| 未做 | 不 commit、不发布；Mac 实机待验收。 |

### 5.3 第三轮反馈修复（2026-12-24 11:00）

| 反馈 | 实现 |
|---|---|
| 设置 → 配置 → 框架分组每行内容换行、图标掉到第二行 | .fwcfg-row 改 flex-wrap: nowrap；名称框 flex: 0 1 130px; min-width: 70px，两个输入框 min-width: 50px 可收缩；使用数列单行省略号。实测 1440/1100/900 宽均为 1 行（行高 28px）。 |
| 框架页右侧 Markdown 预览右上角“预览 / 下载 outline.md”两个按钮去掉 | frameworks.html 删除 .md-panel-tabs；frameworks/index.js 不再给 createMdPreviewPanel 传 downloadBtn/getFileName。卡片上的下载按钮保留。 |
| 新建弹窗“关闭”按钮样式 | #frameworkCreateClose 改用 prompt-close-btn（与框架页 ✕ 同款 18×18、灰底、悬停红色），头部通用按钮样式加覆盖规则；main.css 版本 2026122402。 |
| 新建弹窗关闭/取消后框架页消失 | frameworksPanel.js 收到 FRAMEWORK_CREATE 不再 hideFrameworksPage()；Esc 改为捕获阶段处理：新建/保存确认弹窗打开时只关子弹窗并 stopImmediatePropagation，否则关闭框架页。实测：取消、✕、Esc 后框架页均仍在；框架页 ✕ 正常关闭。 |
| 顺带修复 | 新建弹窗“共 0 个任务节点 / 当前节点：1 个”：count() 误读框架对象自身的 countNodes、efreshCreate 误传 chosen.skeleton；改为调用 VCSOPFrameworkInstantiate.countNodes 并传 chosen，现显示 46 个节点、10 章。 |
| 证据 | 全量 193/193、fail 0、退出码 0（	mp/vcsop-full-test-1224d.log）；
pm run build 通过；无头浏览器 	mp/verify-fw3.js（结果 	mp/verify-fw3-2026-12-24T03-00-16-262Z/result.json，截图 01–03）全部符合，errors=[]。 |
| 未做 | 未 commit、未发布、未重新打包 VSIX（需时在 hosts 下 
pm run build:release）。 |
### 5.4 文档化（2026-12-24 11:10，用户要求补充 README 与配置来源说明）

| 项 | 内容 |
|---|---|
| README.md | 顶部说明改为 2026-12-24 分离版；新增「文件系统与系统服务分离」节（三端数据根表、seeds/vcsop 目录树、种子补齐与保护规则）；「目录结构」代码块替换为当前结构；三平台对比、WORK_DIR 表、文件与格式、模板路径、日志路径、迁移工具（注明 doctor/链接重写尚未适配新目录）、打包 files 白名单改为 seeds/** |
| 新文档 | docs/VCSOP-框架与模板配置来源维护说明.md：seeds/vcsop 两层数据、三端数据目录解析、vcsop 与 seeds 目录、每个值在 seed.json / meta.json / framework.json / framework-config.json / promptTemplateConfig.json / promptTemplateLibrary.json 中的位置（框架 4.1、Library 4.3）、种子补齐流程、来源徽标判定与设计初衷（框架 4.1“内置·已修改”、两套标签两段介绍 4.2、Library 模板来源 4.3）、维护操作 7.1–7.6、排查速查 |
| 文案 | 设置 → Library 配置提示改为 vcsop/library/promptTemplateConfig.json；设置 → 备份提示改为 vcsop/backups/todos/；libraryConfig.js 头部注释同步 |
| 旧文档 | VCSOP-Deck框架模板说明.md 顶部加过时提示（templates/frameworks/、index.json 索引等已过时） |
| 发现（未改代码） | scripts/vcsop-data.js 的 export 已含新目录与 seed.json，但 doctor 与链接重写仍按旧 todo/、prompt/ 路径判断；文档中已标注，待迁移工具重写时修复 |
| 证据 | 全量 193/193、fail 0、退出码 0（tmp/vcsop-full-test-1224e.log）；npm run build 退出 0（tmp/vcsop-build-1224e.log） |
| 未做 | 未 commit、未发布 |

### 5.5 修复：打开框架新建导图告警“body JSON 与文件正文不一致”（2026-12-24 14:00）

| 项 | 内容 |
|---|---|
| 现象 | 框架新建的 2.md / 3.md 在创建或重新打开时 parseMD 告警“第 N 行：body JSON 与文件正文不一致，以文件正文为准” |
| 根因 | hosts/server.js 多处用 `body += chunk` 读取 POST 请求体：Buffer 逐块隐式 toString("utf8")，约 64KB 网络块边界落在 3 字节汉字中间时，该字变成 U+FFFD 乱码并原样落盘；大文件多次保存会累积。对照实验：旧写法读 30000 个“判”出现 2 个 U+FFFD |
| 修复 | 20 处 `let body = ''` 请求体读取加 `req.setEncoding("utf8")`（StringDecoder 跨块保留半个字符）；multipart 上传本就用 Buffer 拼接，未改；客户端 fetch 无此问题 |
| 回归测试 | test/server.test.js 新增：约 120KB 中文导图 save→读回逐字一致、无 U+FFFD、parseDocument 无告警；中文模板 POST→GET 逐字一致 |
| 用户文件修复 | 2.md、3.md 的 14 处乱码按 seeds/framework.json、js/framework-instantiate.js 原文上下文唯一匹配恢复（判、删、。、容、明、方、假、级）；原文件备份为 vcsop/backups/todos/<名>.<时间戳>.repair.bak；修复后两文件 0 告警、0 乱码 |
| 生效条件 | 5501 上正在运行的旧服务需重启（VS Code 重新加载窗口 / Obsidian 停止→启动）才加载新 server.js |
| 证据 | 全量 194/194、fail 0、退出码 0（tmp/vcsop-full-test-1224f.log）；npm run build 退出 0（tmp/vcsop-build-1224f.log） |
| 未做 | 未 commit、未发布 |

### 5.6 用户逐条决策后的收尾（2026-12-24 19:00）

| 项 | 内容 |
|---|---|
| 用户决定 | 默认库剔除测试模板=立即；vcsop-data.js 按 vcsop/ 重写，旧目录直接清理；文档归档无指令不做；LICENSE=MIT、补 CHANGELOG；P2b 10.7 内置新版差异提示=现在做；滚动条方案 B/C 取消；Mac 验收、三宿主 UI 验收推迟（验收顺序：网页 → Obsidian → VS Code）；阶段 B 先出整体方案；迁移工具问题重新整理后再问 |
| 默认库剔除 | seeds/library 删除 p-1～p-14 及正文 md（tmp/prune-seed-lib.js），只保留 p-15（LLM 主指令）、snip-1、snip-2；运行库 vcsop/library 未动（其中 p-1～p-14 副本显示为“自定义”） |
| 迁移工具 v2 | scripts/vcsop-data.js 重写：包 v3，data/ 映射 vcsop 数据根；DATA_DIRS=todos/library/frameworks/historylog/exports/seed.json，可选 backups/logs（--with-backups/--with-logs）；删除 rewriteLegacyRefs 与 AITaskJournal 旧格式处理；链接重写以 vcsop/ 为锚；doctor 重写（todos v2、library 库/config/孤儿/role-dir-mismatch、frameworks framework.json/meta/旧 index.json、seed.json 台账、backups 统计）；导入按顶层项备份与替换；doctor 悬空引用按文件去重、框架 title 兼容 name |
| 内置新版提示 | /api/library/sources 增加 updates（same/outdated/modified + shippedVersion/recordedVersion）；seed.json 新增 versions 台账（recordSeedVersions，仅内容与当前种子一致时刷新）；Library 卡片“有新版”徽标（仅片段），编辑弹窗“有新版可用”、查看内置原文 / 查看差异（逐行 LCS）/ 恢复内置内容；不静默覆盖 |
| LICENSE/CHANGELOG | LICENSE（MIT，2024-2026 EdPau）已存在；新增 CHANGELOG.md（1.0.4 起） |
| 测试 | 全量 194/194、fail 0（tmp/full-1224.log）；vcsop-data 16/16（tmp/vcsop-data-test-1224.log）；npm run build 退出 0（tmp/build-1224.log）；真实 vcsop 目录 doctor：4 条真实悬空引用（用户 总研究.md，未改动）+ info |
| 证据/冒烟 | tmp/smoke-sources.js：新数据目录补入后 sources 全为 builtin，versions 记录 1.0.0 |
| 未做 | 未 commit、未发布；阶段 B 方案见 VCSOP-Deck阶段B汇报脚本方案.md |

### 5.7 用户决策：迁移工具（2026-12-24 19:08）

| 项 | 内容 |
|---|---|
| 问题（重新整理后） | scripts/vcsop-data.js 是项目根目录下用 node 运行的命令行工具，三端界面无入口；用途为换机/换 Vault 位置时打包带走 vcsop/，以及体检数据目录。现状已按 vcsop/ 布局重写（工具 v2 / 包 v3），16/16 测试通过 |
| 选项 | A 保留 CLI 按现状维护；B 简化为整目录打包/解包；C 1.0 内做成界面功能；D 停用 |
| 用户选择 | **A：保留命令行工具，按现状维护** |
| 后续 | 不做界面入口；README「数据迁移工具」章节与维护说明 §7.6 保持现状；后续改数据目录布局时必须同步 doctor/链接重写/导入的顶层项（test/vcsop-data.test.js 夹具同步） |
| 未做 | 未 commit、未发布 |
