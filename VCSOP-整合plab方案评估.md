# VCSOP 整合 plab 方案评估 v2（待决策，未实施）

> 状态：2026-12-26 修订。本稿取代《VCSOP-整合qflab方案评估》（[历史提案已归档](./docs/archive/2026-12-pre-1.0/original/VCSOP-整合qflab方案评估.md)，不代表该方案已批准或实施）。
> 本轮只读调研，未修改任何项目文件，未提交、未发布。
> 依据：你对上一稿的 7 条补充和 Q1、Q5、Q6、Q8、Q9、Q11 的答复。
> 2026-12-26 10:58 修订：R6 选 A；R7 同意全部推荐；R2 开发期 vault 默认放项目内、正式使用前在 Obsidian / VS Code 设置中改；R8 术语已澄清（3.3 节）；其余按推荐。待确认项见第 11 节 R14、R15 与新的 R8。

## 0. 结论摘要

1. **改名可行，风险低。** “qflab / QFlab / QFLAB”只出现在 4 个 Python 脚本和 README 里（代码部分约 20 处）；“qf-vault”在代码文件里约 35 处，在 vault 文档里 28 处（只在 `05-站点维护` 的维护文档里，正文页面没有）。站内链接是 vault 绝对路径（如 `/02-学习资料/…`），与 vault 文件夹名无关，改 vault 文件夹名**不会产生任何死链**。
2. **Git 历史按你的答复不处理。** qflab 代码只做“复制当前文件”，历史留在 GitHub（`qflib`）上归档。
3. **文件系统与服务隔离可以做到。** 代码进 `plab/` 子目录；配置和缓存进 `<数据目录>/vcsop/plab/`；vault 路径可配置，开发期默认放在项目内已 Git 忽略的 `vcsop/` 下，正式使用时在 Obsidian / VS Code 设置中改为项目外的任意文件夹。VCSOP 升级只替换代码（`dist/`、`hosts/` 等），不会碰数据目录和 vault。
4. **需要改一处关键设计。** 原服务启动时会改写 `index.html`、写 `assets/*.json`；移植后改为“导航数据写缓存目录，`index.html` 在请求时注入”，代码目录始终只读。
5. **首页切换**可以在 Obsidian 和 VS Code 设置里各加一项（思维导图 / plab），服务根路径 `/` 按设置跳转；deep link（如 `/index.html`、`/plab/`）始终直接可用。
6. **入口**按你的答复：主工具栏第一个按钮，名称 `plab`，图标 `assets/icon-plab.png`（已存在），悬停 Toast “plab”。

## 1. 改名 qflab → plab：影响范围与可行性

### 1.1 改什么、不改什么

| 类别 | 旧 | 新 | 说明 |
|---|---|---|---|
| 项目目录（VCSOP 内） | `qflab/` | `plab/` | 子目录名 |
| vault 文件夹 | `qf-vault` | `plab-vault` | 物理文件夹名；位置由你指定，不在仓库内 |
| 站点标题 | Paulolab | Paulolab（不变） | `index.html` 的 `name` |
| 浏览器取内容的 URL 段 | `/qf-vault/` | 见 R1（建议 `/plab/plab-vault/`） | 由服务映射，与 vault 实际位置无关 |
| 配置文件名 | `scripts/qflab.config.json` | `<数据目录>/vcsop/plab/plab.json` | 见第 5 节 |
| 环境变量 | `QFLAB_VAULT` | 取消（服务内配置） | 移植后不再需要 |
| 站点页 URL | `:8000/` | `:14729/plab/` | 端口与前缀都变，旧书签失效（见 R11） |

### 1.2 代码中的出现位置（已逐文件统计）

| 文件 | qflab/QFlab/QFLAB | qf-vault | qf- 前缀 |
|---|---|---|---|
| `index.html` | — | 2（`basePath`、`search.basePath`） | 3 |
| `assets/breadcrumbs.js`、`sidebar-groups.js`、`course-nav.js` | — | 各 1–2（注释） | 少量 |
| `assets/search.js` | — | — | 55（`qf-search-*` 类名、`qf-search-wide`、`qf-search-recent-v1`、IndexedDB 名 `qf-search`） |
| `assets/style.css` | — | — | 84（`qf-search-*` 选择器） |
| `scripts/site_config.py` | 14 | 9 | — |
| `scripts/serve_http.py`、`preview_data.py`、`dir_index.py`、`make_collection.py` | 各 1–2 | 共 11 | — |
| `README.md` | 9 | 20 | — |
| vault 内 Markdown（708 个） | — | 28（全部在 `05-站点维护` 的维护文档里） | — |

结论：

| 项 | 风险 | 处理 |
|---|---|---|
| Python 脚本里的 qflab/QFLAB/qf-vault | 无（脚本删除，逻辑在 Node 重写时直接用 plab 命名） | 随移植一起改 |
| `index.html` 的 basePath / alias / search.basePath | 低 | 改 3 处；`search.paths`、`namespace` 本来就由服务生成 |
| vault 文件夹改名 | 无死链（链接是 vault 内绝对路径） | 物理移动文件夹 |
| vault 内 28 处 “qf-vault” 字样 | 无功能影响（维护文档里的文字） | 文档过时，见 R12 |
| `qf-search-*` CSS 类名与浏览器存储键 | 无功能风险，但改名要改 139 处选择器，容易漏 | 建议**不改**（R4）；只把搜索缓存命名空间改成 `plab-`，浏览器首次打开会重建搜索索引 |
| 旧书签 `:8000/#/…` | 失效（端口和前缀都变） | 建议不做兼容（R11） |

**可行性结论：高。** 改名不涉及内容文件，不影响 vault 结构，失败可整体回退（旧 qflab 仓库原样保留）。

## 2. 逐文件夹迁移对照表（请逐一确认）

> 规则：代码（plab/）只读；运行数据进数据目录；vault 进你指定的文件夹；生成物一律不迁移；qflab 旧仓库（含 293MB 历史）不合并，GitHub 上归档。

### 2.1 代码部分：`D:\github-code\qflab\` → `D:\github-code\vcsop\VibeCodingSOP\plab\`

| 原路径 | 迁移到 | 处理方式 | 说明 |
|---|---|---|---|
| `index.html` | `plab/index.html` | 复制并修改 | 作为模板，不再被启动流程改写；改 `basePath`、`alias`、`search.basePath`；`search.paths`、`namespace` 改为请求时注入 |
| `assets/style.css`、`katex-fonts.css` | `plab/assets/` | 复制 | 原样（`qf-search-*` 类名不改） |
| `assets/fonts/`（KaTeX woff2） | `plab/assets/fonts/` | 复制 | 原样 |
| `assets/vendor/`（docsify、KaTeX、Prism，约 3.3MB） | `plab/assets/vendor/` | 复制 | 原样；许可证文件保留 |
| `assets/breadcrumbs.js`、`toc.js`、`course-nav.js`、`search.js`、`sidebar-groups.js`、`sidebar-toggle.js`、`back-to-top.js` | `plab/assets/` | 复制并修改 | 改注释中的 `qf-vault`；`search.js` 的 `NAMESPACE` 前缀改为 `plab-`；`QUICK_LINKS` 不变 |
| `assets/_sidebar.md`、`navigation.json`、`course_index.json`、`sidebar.json`、`file_times.json` | 不迁移 | 生成物 | 运行时生成到 `<数据目录>/vcsop/plab/cache/`，由服务按 `/plab/.../assets/xxx` 路径返回 |
| `scripts/serve_http.py`、`preview_data.py`、`dir_index.py`、`site_config.py`、`stop_http.py`、`make_collection.py`、`audit_dir_pages.py` | 不迁移（Q5 删除） | — | 逻辑移植进 `hosts/plab/*.js`；旧代码在 GitHub 可查 |
| `scripts/qflab.config.json`（本地，不入库） | 不迁移 | — | 其中 `"vault": "qf-vault"` 这一值请你在 R2 确认新 vault 路径，我写入 `plab.json` |
| `scripts/qflab.config.example.json` | 不迁移 | — | 被设置页取代 |
| `serve.sh`、`stop.sh`（Mac） | 不迁移 | — | 启停由 VCSOP 宿主管理，不再需要 |
| `_redirects.yml` | 不迁移 | — | 只给 GitHub Pages 用，docsify 不读 |
| `.nojekyll` | 不迁移 | — | 同上 |
| `.gitignore` | 不迁移 | — | 生成物不再写进代码目录，不需要 |
| `README.md`（qflab 版） | `plab/README.md` | 改写 | 删掉 Python 启停、端口 8000、`scripts/` 清单；保留内容约定、目录列表指令、运行原理（改为 Node 版）；新写“plab 与 VCSOP 的关系、数据位置、设置项” |
| `.git/`（293MB） | 不迁移 | — | 留在 `D:\github-code\qflab` 与 GitHub `qflib` 归档 |
| `.obsidian/`（仓库根） | 不迁移（你的第 5 点） | — | — |
| `.analysis-tmp/`、`.manus/`、`__pycache__/` | 不迁移 | — | 运行残留 |

### 2.2 内容部分（vault）：`D:\github-code\qflab\qf-vault\` → 你指定的位置 `…/plab-vault/`

| 原路径 | 迁移到 | 处理方式 | 说明 |
|---|---|---|---|
| `qf-vault/01-知识地图/`、`02-学习资料/`、`03-行业动态/`、`04-交易系统/`、`README.md` | `<vault 新位置>/plab-vault/…` | 整目录复制，路径与文件名不变 | 正文、链接不动 |
| `qf-vault/05-站点维护/` | 同上 | 整目录复制 | 其中 `_侧栏设置.md` 是引擎读取的配置（见 3.2）；其余维护文档讲的还是 Python 服务，迁移后过时（R12） |
| `qf-vault/.obsidian/`（33 个插件） | 同上 | 整目录复制 | 你的 Obsidian 设置与插件 |
| `qf-vault/.obsidian/plugins/vibecodingsop/`（旧 VCSOP 1.0.17，5501） | 删除（Q9） | — | 复制到新位置后，在新 vault 中卸载 |
| 音频/视频/PDF 等附件（如 17.6MB 讲义 HTML） | 同上 | 复制 | 原样 |

复制规则：保留修改时间（robocopy 默认 `/DCOPY:DAT`），因为目录列表“按时间排序”在 vault 离开 Git 后改用本机修改时间（见 R3）。复制完成后，你在 Obsidian 中打开新 vault 检查，确认无误后再由你（或经你同意由我）删除旧 `qf-vault`。**旧文件夹在验收前不删除。**

### 2.3 新增部分：`<数据目录>/vcsop/plab/`（VCSOP 数据目录下，与代码分离）

| 新路径 | 内容 | 进 Git？ |
|---|---|---|
| `plab.json` | `{ "vaultDir": "…/plab-vault", "siteName": "Paulolab", "cacheTtlSeconds": 0 }` | 否（数据目录在仓库外） |
| `cache/` | `_sidebar.md`、`navigation.json`、`course_index.json`、`sidebar.json`、`file_times.json` | 否 |
| `logs/plab.log` | 站点访问与重建日志（替代 `.analysis-tmp/serve.log`） | 否 |
| `backups/` | 二期“生成合集目录”“整理重复行”写 vault 前的备份 | 否 |

## 3. 配置项清单与归属方案

### 3.1 现有配置项（qflab 全部）

| 编号 | 配置项 | 现在在哪 | 默认值 |
|---|---|---|---|
| C1 | vault 位置（`--vault` / `QFLAB_VAULT` / `qflab.config.json` 的 `vault` / 默认） | 命令行 / 环境变量 / `scripts/qflab.config.json` | `qf-vault` |
| C2 | 端口 | 命令行 `serve_http.py 8000`、`serve.sh` | 8000 |
| C3 | 站名 `name`、`nameLink` | `index.html` | Paulolab / `/` |
| C4 | 内容取用前缀 `basePath`、`search.basePath`、`alias` | `index.html` | `qf-vault/` |
| C5 | 搜索缓存命名空间 `search.namespace` | `index.html`（服务生成） | `qf-<哈希>` |
| C6 | 搜索路径 `search.paths` | `index.html`（服务生成） | 全部页面 |
| C7 | 侧栏层级 `subMaxLevel: 0`、`maxLevel: 10`、`collapsibleSidebarGroups`、`auto2top`、`loadSidebar` | `index.html` | 固定 |
| C8 | 前端文件版本号 `?v=` | `index.html` | 手改 |
| C9 | 侧栏默认展开层级（表格） | vault `05-站点维护/_侧栏设置.md` | 未写 = 折叠 |
| C10 | 目录列表指令参数（路径、深度、类型、排序、顺序、分组、标题、标题级别、简介、个数、时间、讲次、隐藏、空、展开子项） | 各页面内 `<!-- 目录列表 … -->` | 见 README 第 7 节 |
| C11 | 课程约定 `合集目录.md` | vault 课程文件夹 | — |
| C12 | 快速入口 `QUICK_LINKS` | `assets/search.js` 顶部 | 手改 |
| C13 | 隐藏规则（`_`、`.` 开头） | 代码常量 | 固定 |
| C14 | 列表时间来源（Git 提交时间，未提交/新文件取 mtime） | 代码 | 固定 |
| C15 | 响应头 `Cache-Control: no-cache` | 代码 | 固定 |
| C16 | 访问日志路径 `.analysis-tmp/serve.log` | 代码 | 固定 |
| C17 | 配色、深色模式 | `assets/style.css` | 手改 |

### 3.2 归属方案（请逐项确认，R7）

| 编号 | 迁移后放哪里 | 由谁改 | 理由 |
|---|---|---|---|
| C1 | **VCSOP 设置页 → “plab”页签**，值存 `<数据目录>/vcsop/plab/plab.json`；Obsidian、VS Code 设置里**各放一项“plab vault 目录”作为入口，读写同一文件**（推荐） | 你 | 数据只有一个位置；三端看到的是同一个值 |
| C2 | 取消（固定 14729，随 VCSOP 服务） | — | 一个服务一个端口 |
| C3 | VCSOP 设置页“plab”页签“站点名称”（默认 Paulolab，可改），存 `plab.json` | 你（很少改） | 可配置，不写死代码 |
| C4 | 代码常量（`/plab/` + vault URL 段，见 R1） | 开发者 | 结构常量 |
| C5 | 服务生成（请求时注入），前缀 `plab-` | 自动 | — |
| C6 | 服务生成（缓存目录） | 自动 | — |
| C7 | `plab/index.html` 模板 | 开发者 | 站内布局 |
| C8 | 构建时按内容哈希自动写入（`build-frontend.js` 可顺带处理，二期） | 自动 | 避免手改漏改 |
| C9 | 留在 vault `05-站点维护/_侧栏设置.md` | 你 | 内容侧配置，Obsidian 里改最方便；服务读取（R6：改后何时生效） |
| C10、C11 | 留在页面与课程文件夹 | 你 | 内容侧配置 |
| C12 | `plab/assets/search.js` | 你或开发者 | 很少改 |
| C13–C16 | 代码 | 开发者 | — |
| C17 | `plab/assets/style.css` | 开发者 | — |
| 新 C18 | 首页显示：思维导图 / plab（R9 已确认 H1） | Obsidian 设置、VS Code 设置、网页端 `config.json`（见第 6 节） | 宿主视图偏好 |
| 新 C19 | 导航重建（R6 已确认 A）：启动时自动 + 设置页“重建导航缓存”按钮或重启服务生效；不做文件变化自动重建 | 你 | — |

原则：**凡是“内容侧”的配置（C9–C12）留在 vault 或页面里；凡是“站点运行”的配置（C1、C3、C18）进设置页；凡是“结构常量”进代码。**

### 3.3 术语澄清：“vault 目录”指什么

“vault 目录”指 **Obsidian 知识库的根文件夹**，也就是现在 `D:\github-code\qflab\qf-vault\`，迁移后改名为 `plab-vault\`。判断方法：这一层里直接包含 `01-知识地图\`、`02-学习资料\`、`03-行业动态\`、`04-交易系统\`、`05-站点维护\`、`README.md` 和隐藏文件夹 `.obsidian\`。

| 不是 vault 目录 | 是什么 |
|---|---|
| `D:\github-code\qflab\` | 旧的代码仓库根目录 |
| `…\plab-vault\02-学习资料\` | vault 里的一个内容子文件夹 |
| `<数据目录>\vcsop\` | VCSOP 的数据目录（todos、library、plab 配置与缓存等） |
| `VibeCodingSOP\plab\` | 系统服务代码（docsify 前端与站点资源） |

三个位置的关系：**系统服务** = 代码（`VibeCodingSOP\plab\` 等，升级时被替换）；**数据目录** = 配置、缓存、日志（`<数据目录>\vcsop\plab\`，升级不动）；**vault** = 你的知识内容（只有一个真实副本，路径可配置）。

## 4. 现有命令清单与迁移后去向

| 命令 | 现在的作用 | 迁移后 |
|---|---|---|
| `serve_http.py [端口] [--vault]` | 启动服务（先扫描 vault 生成导航） | 取消；由 VCSOP 服务在 14729 内置 `/plab/` |
| `stop_http.py [端口]` / `stop.sh` | 按命令行识别并停止本服务 | 取消；由宿主“停止服务”管理 |
| `serve.sh [端口] [--vault]` | Mac 启动 | 取消 |
| `preview_data.py` | 只重新生成导航、侧栏、搜索路径（不启动服务） | VCSOP 设置页“重建导航缓存”按钮 → `POST /api/plab/rebuild`；服务启动时也自动执行 |
| `make_collection.py 文件夹… [--recursive] [--force] [--dry-run]` | 为课程文件夹生成 `合集目录.md`（批量，可递归） | 二期：plab 页面“生成合集目录”按钮（选择文件夹 → 预览 → 写入；写前备份到 `<数据目录>/vcsop/backups/plab/`）；一期不做（R10） |
| `audit_dir_pages.py [--strip --dry-run / --strip --apply]` | 找出手写列表与“目录列表”生成内容重复的行，可删除 | 二期：plab 页面“重复检查”（只读报告）；`--strip` 写入需二次确认并备份（R10） |
| `dir_index.py 页面…` | 自检目录列表渲染（调试） | 转为 Node 自动化测试（对照 Python 输出） |
| `site_config.add_vault_argument` | 各脚本共用的 `--vault` 参数 | 由 `plab.json` 取代 |

批量生成目录的命令（你特别问到的）是 `make_collection.py`，它是唯一会写 vault 的维护命令。迁移后如果要做成按钮，必须满足：只写 `合集目录.md`、写前备份、写后提示“合集目录已在 Obsidian 中可见”，并且只允许在 vault 内操作（realpath 校验）。

## 5. 文件系统与服务隔离（回答你的第 6 点）

### 5.1 你问的：“<数据目录>/vcsop/plab/”够不够？

**够，但要分三层，不能混在一起。** 原评估稿第 6 节只写了“配置 + 缓存”进数据目录，没有把三层写清楚。修订如下：

| 层 | 位置 | 升级 VCSOP 时会发生什么 |
|---|---|---|
| 系统服务（代码） | `VibeCodingSOP/`（`hosts/`、`plab/`、`src/`、`dist/`、`vendor/` 等） | 整体替换（重新打包、重新安装插件），**不会**访问下面两层 |
| 运行数据（配置、缓存、日志、备份） | `<数据目录>/vcsop/plab/` | 不动；升级后首次启动时如缺少文件则自动补齐，已有文件不覆盖 |
| 内容（vault） | **vault 目录**（见 3.3 节）：开发期默认 `D:\github-code\vcsop\VibeCodingSOP\vcsop\plab-vault\`（在已 Git 忽略的 `vcsop/` 下，不进 Git、不进安装包）；正式使用（Mac）前在 Obsidian / VS Code 设置中改为项目外的任意绝对路径 | 不动，服务只读 |

保护措施（一期实现）：

| 措施 | 内容 |
|---|---|
| 启动校验 | `vaultDir` 解析为绝对路径（realpath）。开发期默认在 `vcsop/` 下，显示“开发期默认位置”提示；如果落在仓库内但不在 `vcsop/` 下，设置页与日志给出**警告**（需加入 `.gitignore`，见 R15） |
| 代码目录只读 | 服务运行期间不写 `plab/`、`dist/`、`hosts/`；导航数据写缓存目录；`index.html` 请求时注入，不落盘 |
| vault 只读 | 除二期的“合集目录”按钮外，服务不写 vault |
| 升级保护 | 数据目录只在启动时“补齐缺失”，不覆盖已有；设置页显示数据目录实际路径 |
| 备份 | 写 vault 的操作前备份到 `<数据目录>/vcsop/backups/plab/` |

结论：**能解决你担心的问题。** 你以后升级系统服务（换版本、重装插件、重新打包）只会覆盖代码；历史内容在 vault，运行状态在数据目录，两者都不在升级范围内。

### 5.2 vault 搬迁建议

| 步骤 | 内容 |
|---|---|
| 1 | 开发期默认 vault 目录（待你确认，R15）：**A `D:\github-code\vcsop\VibeCodingSOP\vcsop\plab-vault\`（推荐）**；备选 B `D:\github-code\vcsop\VibeCodingSOP\plab-vault\`（需新增 `.gitignore` 规则 `/plab-vault/`）；备选 C `D:\github-code\vcsop\plab-vault\`（项目父目录、仓库外）。默认值第一次启动时以绝对路径写入 `plab.json`，之后改数据目录不会悄悄移动 vault |
| 2 | 整目录复制 `qf-vault\` → `<vault 目录>\plab-vault\`（保留时间戳），并统计文件数与字节数 |
| 3 | 文本文件（md/js/css/html/json）计算 SHA256 比对；大附件比对大小与修改时间 |
| 4 | 你在 Obsidian 中“打开文件夹作为库” → 选 `plab-vault`，检查插件与页面；卸载旧 `vibecodingsop` 插件 |
| 5 | VCSOP 设置页填写 vault 目录 → “重建导航缓存” → 打开 `/plab/` 对照旧站点（旧 Python 服务可同时开着 8000 做对照） |
| 6 | 全部一致后，由你删除旧 `qf-vault`（或确认后我删除） |

为什么 R2 的“安全地址”取 `vcsop\` 下：`vcsop\` 自 2026-12-24 起就是“文件系统与系统服务分离”的用户数据区，已在 `.gitignore`（规则 `vcsop/`）；系统服务升级（`git pull`、重新打包、重装插件）不会覆盖它。vault 放在这里不会进入 VCSOP 的 Git，也不会被打包。

注意：vault 离开 qflab 仓库后不再有 Git 记录，“排序 = 时间”将改用本机修改时间（复制保留时间戳，所以现有顺序不变；之后编辑过的文件会排到前面，与现在的行为一致）。如果你希望继续用 Git 时间，需要给 vault 单独建仓库（R3）。

## 6. 首页切换设置（回答你的第 7 点）

### 6.1 效果

| 设置值 | `http://localhost:14729/` | `/index.html` | `/plab/` |
|---|---|---|---|
| 思维导图（默认） | VCSOP 思维导图主页 | 思维导图主页 | plab 站点 |
| plab | 302 跳转到 `/plab/` | 思维导图主页（深链接不受影响） | plab 站点 |

Obsidian 的“打开思维导图”命令、VS Code 的“打开思维导图”始终打开 `/index.html`，不受此设置影响。

### 6.2 设置放在哪里（两个方案，R9）

| 方案 | 做法 | 优点 | 缺点 |
|---|---|---|---|
| H1（推荐，你提的） | Obsidian 设置页新增“首页显示”下拉（思维导图 / Paulolab）；VS Code `settings.json` 新增 `md2mind.home`（枚举，默认 `vcsop`）；宿主启动服务时把这个值传给服务；网页端独立运行时读 `config.json` 的 `home` | 就是你提的“在 Obsidian 和 VS Code 的设置项中配置”；实现简单 | 两个宿主的设置可能不同（同一时间只会有一个宿主在跑，所以实际影响小） |
| H2 | 值只存一份：`<数据目录>/vcsop/plab/plab.json` 的 `homePage`，VCSOP 设置页“plab”页签里改；Obsidian、VS Code 设置里只放一个入口按钮，跳到 VCSOP 设置页 | 三端一定一致 | 多一步跳转，不够直接 |

推荐 H1：这是“宿主的视图偏好”，不是业务数据；默认值都是“思维导图”，不改变现有行为。

实现要点：`startServer(port, workDir, options)` 增加 `options.home`；Obsidian `startServer()` 传 `this.settings.home`；VS Code 启动时读 `getConfiguration('md2mind').get('home')`；VS Code 设置项描述注明“修改后需重启服务”。Obsidian 视图 iframe 的地址仍是 `http://localhost:14729/`，服务根路径跳转后，iframe 内显示 plab。

## 7. 子路径挂载要点（B1，沿用原评估）

| 事项 | 内容 |
|---|---|
| 挂载 | 服务内 `/plab/`：`/plab/` → `plab/index.html`（请求时注入 `search.paths`、`namespace`）；`/plab/assets/*` → `plab/assets/*`，其中 5 个生成文件从缓存目录返回；`/plab/<vault 段>/*` → vault 只读（目录列表指令、虚拟目录页、realpath 防穿越） |
| URL 前缀 | qflab 用 hash 路由，站内链接为 `#/02-学习资料/…`，与前缀无关；相对 `fetch('assets/…')` 自动解析到 `/plab/assets/…`。需要改的只有 `basePath`、`alias` 键、`search.basePath` 三处 |
| 安全 | `/plab/*` 响应加 CSP（`script-src` 放行自身脚本 + 注入脚本的 nonce）；写接口（重建、二期写 vault）校验 `Origin` 与 `x-vcsop-plab: 1` 头；vault 内 `.obsidian/` 等隐藏目录默认不返回 |
| 测试 | 同一 vault 下 Python 版（8000）与 Node 版（14729/plab）逐页对照：`_sidebar.md`、`navigation.json`、`course_index.json`、`sidebar.json` 内容一致；随机抽 30 个页面的目录列表/虚拟页输出一致 |

## 8. Git 处理（按你的答复）

| 项 | 结论 |
|---|---|
| qflab 代码历史 | 不合并、不迁移；只复制当前工作区文件；旧仓库与 GitHub `qflib` 原样归档 |
| vault | 移出仓库；是否单独建 Git 仓库见 R3 |
| VCSOP 提交 | 由你手动提交，我提交前列出改动清单 |

## 9. 入口（按你的答复）

| 编号 | 内容 | 状态 |
|---|---|---|
| E1 | 主工具栏**第一个**按钮：`id="plabBtn"`，图标 `assets/icon-plab.png`，Toast “plab”；点击打开覆盖层 iframe `plab/`（相对路径，局域网可用；复用 `deckscriptPanel.js` 模式） | 一期 |
| E2 | “打开”菜单 / 命令面板 | 不做 |
| E3 | Obsidian Ribbon / 命令 | 本稿未列入你的答复范围；Obsidian 通过 VCSOP 视图内的工具栏按钮进入即可；如需 Ribbon 入口可在 R13 追加 |
| E5 | VCSOP 设置页“plab”页签（见下） | 一期，内容见下表 |
| E6 | DeckScript 联动 | 不做 |

### 9.1 VCSOP 设置页“plab”页签（E5 完善）

位置：设置页“配置”选项卡下，排在“面向对象脚本工作目录”之后（或你指定）。

| 区块 | 内容 |
|---|---|
| 站点 | 地址 `http://localhost:14729/plab/`（只读）+“在新标签页打开”按钮；站点名称（默认 Paulolab，可改，存 `plab.json`） |
| vault | “vault 目录”输入框 + “浏览…”按钮（复用系统文件夹对话框/内置浏览）；状态：存在/可读/文件数/最后修改；若在 VCSOP 仓库内显示黄色警告 |
| 导航缓存 | 位置（只读）、生成时间、大小、页数；“重建导航缓存”按钮（对应原 `preview_data.py`） |
| 首页显示 | H1 下显示宿主设置当前值（只读，并提示“在 Obsidian / VS Code 设置中修改”） |
| 维护 | 链接到 vault 内 `05-站点维护/03-维护手册/维护手册.md`、`01-使用指南/使用指南.md`（新标签页打开） |
| 二期 | “生成合集目录”“重复检查”按钮放在 plab 页面内，不放在这里 |

Obsidian 设置页：在“数据目录”下方新增“plab 知识库”卡片：**“vault 目录”配置项**（文本输入 + “浏览…”按钮，对应 3.3 节定义）、首页显示下拉、站点地址与“在浏览器中打开”。按你的要求，vault 目录在这里有专门配置项；写入规则见 R8。

VS Code：`md2mind.plabVaultDir`（string，**vault 目录配置项**，留空 = 使用 `plab.json` 当前值）；`md2mind.home`（枚举 `vcsop` / `plab`）；两项都写 `plab.json`，规则见 R8。

## 10. 风险汇总

| 风险 | 等级 | 缓解 |
|---|---|---|
| 改名遗漏（basePath/alias/注释） | 低 | 统计清单 + 对照测试 |
| vault 搬迁时 Obsidian 正在编辑 | 中 | 搬迁期间不在 Obsidian 中编辑；复制后 SHA256 比对；旧文件夹验收后才删 |
| vault 离开 Git 后“排序=时间”改用 mtime | 低 | 复制保留时间戳；或单独建 Git 仓库（R3） |
| 搜索索引重建、`qf-search-*` 存储键重置 | 低 | 首次打开慢几秒；最近搜索/宽面板记忆重置 |
| 旧书签失效（8000、/qf-vault） | 低 | 新地址写进 README 与设置页 |
| 维护文档过时（讲 Python 服务） | 低 | R12 |
| 请求时注入 `index.html` 与 CSP 冲突 | 中 | 注入内容用 nonce 放行；测试用例覆盖 |
| 二期写 vault（合集目录）误写 | 中 | 只写 `合集目录.md`、写前备份、二次确认 |
| Git 提交前 qflab 旧目录仍存在 | 低 | plab/ 为新增目录，不与旧目录冲突 |

## 11. 需要你决策的问题（重新规划）

| 编号 | 问题 | 选项 | 推荐 |
|---|---|---|---|
| 编号 | 问题 | 结论 / 选项 | 状态 |
|---|---|---|---|
| R1 | 浏览器取内容的 URL 段 | `/plab/plab-vault/…` | 已确认 |
| R2 | vault 新位置 | 开发期默认放项目内 `vcsop\` 下（安全地址）；正式使用（Mac）前在 Obsidian / VS Code 设置中改为新的绝对路径 | 已确认（默认地址见 R15） |
| R3 | vault 是否继续用 Git 管理 | 不用 Git，“排序 = 时间”改用本机修改时间 | 已确认 |
| R4 | `qf-search-*` 类名与存储键 | 不改 | 已确认 |
| R5 | 生成导航数据 | 缓存目录 + 请求时注入 `index.html` | 已确认 |
| R6 | `_侧栏设置.md` 改后何时生效 | A：点“重建导航缓存”或重启服务 | 已确认 |
| R7 | 3.2 节配置归属表 | 全部按推荐 | 已确认 |
| R8 | “vault 目录”是什么（已澄清，见 3.3 节）；配置项怎么放 | A `plab.json` 为唯一真实值，Obsidian、VS Code 设置项作为入口，修改即写入并提示“重建/重启后生效”（VS Code 的 `settings.json` 会保留填过的字符串，但不参与读取）/ B 宿主设置各自存储，宿主值优先并写回 `plab.json`（可能与网页端改的值冲突） | 待确认，推荐 A |
| R9 | 首页切换 | H1 宿主设置 | 已确认 |
| R10 | 写 vault 的维护工具 | 二期做 | 已确认 |
| R11 | 旧地址兼容 | 不做 | 已确认 |
| R12 | vault 内 `05-站点维护` 过时文档 | 保持原样 | 已确认 |
| R13 | Obsidian Ribbon 入口 | 不加 | 已确认 |
| R14 | 第 2 节迁移对照表 | 你逐行确认（有异议的行告诉我） | 待确认 |
| R15 | 开发期默认 vault 地址 | A `VibeCodingSOP\vcsop\plab-vault\`（已 Git 忽略，推荐）/ B `VibeCodingSOP\plab-vault\`（需新增 `.gitignore`）/ C `D:\github-code\vcsop\plab-vault\`（仓库外） | 待确认 |

## 12. 分期实施建议（重新规划）

| 阶段 | 内容 | 前置 | 验收 |
|---|---|---|---|
| 准备期 | 你确认第 2 节迁移表（R14）、R8、R15；复制 vault 到开发期默认地址（`vcsop\plab-vault`）并改名；SHA256 比对；你在 Obsidian 中打开新 vault、卸载旧插件；确认默认地址写入 `plab.json`。正式使用（Mac）前再在设置中改为项目外路径 | R8、R14、R15 确认 | 文件数/字节数一致；Obsidian 新 vault 正常；旧 vault 仍在 |
| 一期 A：代码落地 | `plab/` 目录复制；`index.html` 改 basePath/alias/search.basePath；注释改名；`README.md` 改写；`qf-search-*` 按 R4 | 准备期 | 文件清单核对 |
| 一期 B：Node 移植（只读站点） | `hosts/plab/*.js`：`site-config`（vault 路径解析与校验）、`preview-data`（导航/侧栏/课程索引/侧栏折叠 → 缓存）、`dir-index`（目录列表指令 15 参数、Git/mtime 时间、虚拟目录页）、路由挂载 `/plab/`、请求时注入 `index.html`、`GET /api/plab/status`、`POST /api/plab/rebuild` | A | Python 与 Node 对照：4 个生成文件逐字一致；30 个页面渲染一致；现有全量测试 + 新增 plab 测试全绿；build 通过 |
| 一期 C：入口与设置 | 工具栏第一个按钮 `plabBtn`（icon-plab.png，Toast “plab”）；覆盖层 iframe；设置页“plab”页签；Obsidian 设置卡片；VS Code `md2mind.home`；服务根路径按首页设置跳转；打包脚本（vite 入口 `plab/index.html`、VS Code/Obsidian 打包包含 `plab/`） | B | 三端（网页、Obsidian、VS Code）打开 plab 正常；局域网访问 `http://<主机>:14729/plab/` 正常；首页切换生效 |
| 一期 D：安全 | `/plab/*` CSP（nonce）；写接口 Origin + `x-vcsop-plab`；隐藏目录不返回；路径穿越测试 | C | XSS/CSRF/穿越用例通过 |
| 二期：维护工具 | plab 页面“生成合集目录”（预览 → 备份 → 写入）、“重复检查”（只读报告）；`?v=` 自动哈希（可选） | 一期 | 在 vault 副本上演练；备份存在 |
| 三期：验收与文档 | 三端实机验收（按你的规则：先网页与 Obsidian，再 VS Code）；更新 AGENTS.md、README、CHANGELOG；R12 文档 | 二期 | 你手动提交 |

一期完成后，qflab 旧目录可以保留作为对照，直到三期验收结束；验收后是否删除旧 `D:\github-code\qflab` 由你决定。

## 13. 二期：维护工具详细实施计划（待确认，未实施）

> 2026-12-26 12:24 整理。一期（站点挂载、首页链接、默认 vault 路径、设置页“浏览”初始位置）已实施；本节只写二期的两个维护工具：**生成合集目录**、**重复检查**。按“新功能先设计、确认后实施”的规则，本节确认后才动代码。

### 13.1 决策记录

| # | 问题 | 决策 |
|---|---|---|
| Q1 | “重复检查”入口 | **A**：独立图标按钮，图标 `assets/icon-inspection.png`（用户提供） |
| Q2 | 重复检查能否删除手写行 | **B**：报告 + 勾选后删除；删前把整个 `.md` 文件备份到 `<数据目录>/vcsop/backups/plab/audit/<时间戳>/` |
| Q3 | 生成合集目录面板形态 | A：覆盖 plab 浮层区域、三列（与“挂载编辑”一致） |
| Q4 | 选文件夹方式 | A：左列多选，中列显示当前项的预览 |
| Q5 | 选项 | **取消“递归子文件夹”**（只收第一层）；保留“覆盖已有”勾选，默认关（Q10 B） |
| Q6 | 写入后 | A：自动重建导航缓存 + 刷新已打开的 plab 页 + Toast |
| Q7 | 入口位置 | 2026-12-26 12:35 修订：**plab 浮层页头**（设置页头不加）；Obsidian / VS Code 原生设置页维持现状，不加 |
| Q8 | 重复检查图标 | 由 Q1 决定 |
| Q9 | 按钮顺序 | 重复检查、生成合集目录、在新标签页打开、关闭 |
| Q10 | 覆盖已有 合集目录.md | **B**：保留勾选，默认关；勾选后需二次确认，写前备份 |
| Q11 | icon-inspection.png | 已放入 ssets/（200×200） |
| Q12 | 重复检查结果展示 | 不截断，按 HistoryLog 样式分页显示（每页条数按高度自动计算），右列 Markdown 预览 + 重复行高亮 |

### 13.2 入口（plab 浮层页头）

- 位置：`index.html` `#plabOverlay .plab-page-head` 的 `.plab-page-actions` 内，从左到右：
  `[重复检查 icon-inspection] [生成合集目录 icon-editmenu] [在新标签页打开 icon-opneinbrowser] [✕ 关闭]`
- 前两个按钮复用一期 `.plab-icon-btn`（24×24 点击区、18×18 图标、悬停 Toast 显示在按钮下方）。
- 三个端（网页 / Obsidian / VS Code）打开的都是同一个 plab 浮层，所以入口一致；Obsidian / VS Code 原生设置页不加。
- “在新标签页打开”打开的是站点原页 `/plab/`（docsify），本来就没有浮层页头，不需要额外改动。
- 工具栏-设置页头**不加**这两个按钮。
- 维护面板覆盖 plab 浮层内的 iframe 区域（页头保留，仍可关闭），底部状态行与“挂载编辑”一样避开画布底部按钮。

### 13.3 生成合集目录（`make_collection.py` → Node）

| 列 | 内容 |
|---|---|
| 左（文件夹树） | 根 = vault（只列文件夹，隐藏 `.`/`_` 开头；默认展开两层）；顶部显示 vault 实际路径 + “刷新” |
| 中（预览） | 当前选中文件夹将写入的 `合集目录.md` 只读预览；勾选“覆盖已有 合集目录.md”（默认关，写入时二次确认） |
| 右（已选） | 已选文件夹列表，每项状态：`将新建`（绿）/`已存在·跳过`（灰）/`无讲义`（灰，跳过） |
| 底部状态行 | “将写入 N 个文件夹、M 个条目”；`取消` `写入` |

收录规则（只按第一层，与 `make_collection.py` 默认行为相同）：只收该文件夹第一层的 `.md`，按 `NN-` 数字前缀 → 文件名排序；排除 `README.md`、与文件夹同名（去 `NN-` 后同名也算）的 `.md`、`合集目录.md`、`_`/`.` 开头文件；条目文字 = 文件第一个 `# ` 标题，否则用去前缀文件名；链接 = vault 绝对路径（`/路径/文件.md`）；首行 `# 合集目录`；无讲义不写文件。

写入规则：只写 `合集目录.md`；`realpath` 必须在 vault 内；已存在的文件夹在未勾选“覆盖已有”时跳过；勾选覆盖时二次确认，并先把原文件备份到 `<数据目录>/vcsop/backups/plab/collections/<YYYYMMDD-HHmmss>/<vault 相对路径>.bak`，再临时文件 + rename；写后重建导航缓存并刷新 plab 页。

### 13.4 重复检查（`audit_dir_pages.py` → Node）

布局与样式参考 Prompt 页面 “HistoryLog” 选项卡：左侧列表 + 右侧预览，分页常驻底部。

| 区域 | 内容 |
|---|---|
| 顶部工具条 | 标题“重复检查”、副标题“手写列表与‘目录列表’指令生成内容重复的行”；`重新扫描` `删除所选（N 行）` `关闭` |
| 左列（报告列表，分页） | 每行一条重复记录：勾选框、文件名（显示 vault 相对路径，过长截断）、`第 N 行`、该行文本（截断）；同一文件的记录按文件分组显示文件名（组内不再重复显示）；每行左侧文件名下方一行灰色小字显示重复的生成链接 |
| 底部常驻分页 | `上一页` `第 x / y 页` `下一页`、`每页 N 条`（按左列可用高度自动计算，交互与 HistoryLog 一致）、`共 M 条 · K 个文件`；勾选状态跨页保留 |
| 右列（预览） | 点击左侧某行，右侧只读显示该文件 Markdown 预览（复用 Prompt HistoryLog 的 Markdown 预览组件），重复行高亮；未选中时显示占位文字 |

- 范围：vault 内所有含 `<!-- 目录列表 -->` 指令的 `.md`；代码块、引用块、指令块内的链接不算。
- 默认全不勾选；不截断结果，条数多就分页（Q12）。
- 删除前二次确认（“将修改 N 个文件、删除 M 行；原文件备份到 `<数据目录>/vcsop/backups/plab/audit/<时间戳>/`”）。
- 只删除“所有链接都在生成列表里”的手写行（与 `--strip --apply` 相同）；删除后自动重新扫描，勾选清空。
- 服务端按最新扫描结果复核勾选（防过期），再备份、写回；`items` 按 `{file, lines:[行号]}` 提交。

### 13.5 新增接口（hosts/plab/index.js）

| 接口 | 方法 | 说明 |
|---|---|---|
| `/api/plab/tree?path=<rel>` | GET | 列 vault 目录（只目录，隐藏 `.`/`_`）；空 = 根；越界 403 |
| `/api/plab/collection` | POST | `{folder, recursive, force, dryRun}` → `{ok, items, content, written, backupDir}` |
| `/api/plab/audit` | POST | `{mode:'report'}` → 报告；`{mode:'strip', items}` → `{ok, removed, backupDir}` |

写接口一律要求同源 Origin + `x-vcsop-plab: 1` 头。

### 13.6 代码改动清单

| 文件 | 改动 |
|---|---|
| `hosts/plab/collection.js`（新） | 收录规则（只第一层）、渲染、写入 + 备份 |
| `hosts/plab/audit.js`（新） | 扫描、复核、删除 + 备份 |
| `hosts/plab/index.js` | 3 个新路由 |
| `index.html` | plab 浮层页头 `.plab-page-actions` 增加“重复检查”“生成合集目录”两个图标按钮；两个面板 DOM |
| `styles/main.css` | 三列面板、重复检查分页列表与右列预览样式（参考 HistoryLog 的样式类） |
| `src/pages/main/plabMaintain.js`（新） | 两个面板的打开/关闭、树、预览、分页、提交；Markdown 预览复用 Prompt HistoryLog 的预览逻辑（同页 ES 模块复用，不 iframe 嵌入） |
| `src/pages/main/plabPanel.js` | 点击两个新按钮；关闭 plab 浮层时收起维护面板；Esc 先关面板再关浮层 |
| `scripts/build-frontend.js`、`scripts/check-package-assets.js` | 新图标（icon-inspection.png、icon-editmenu.png）检查 |
| `test/plab.test.js`（追加） | 见 13.7 |

### 13.7 测试与验收

- 对照：vault 副本上 Python `make_collection.py --dry-run` 与 Node 渲染逐字比对（≥5 个课程文件夹，含递归/空文件夹/已存在）；`audit_dir_pages.py` 报告行集合一致。
- 单元：tree 越界 403；collection 路径不在 vault 内拒绝；只写 `合集目录.md`；备份存在；覆盖关时不写；audit strip 只删重复行且备份完整；无 Origin/无头 403。
- 实机：设置页头两个按钮 → 面板 → 写入 → plab 页“本讲义”出现新条目；重复检查 → 勾选 → 删除 → 报告清零。
- 全量测试、build、VSIX/Obsidian 包内含新文件。

### 13.8 风险与限制

- 覆盖已有 `合集目录.md` 会丢失手动改过的条目（默认关，覆盖时黄色提示）。
- 重复检查只覆盖“目录列表”页面。
- 二期只写 `合集目录.md` 与“重复检查”确认删除的行，写前都备份到 `<数据目录>/vcsop/backups/plab/`。
- `assets/icon-inspection.png` 需用户放入；缺失时 `check-package-assets` 报错（开发期先用 `icon-editmenu.png` 占位，并在回复中说明）。

## 附：调研依据（只读核对）

- qflab：`README.md`（第 2–13 节）、`index.html`（`window.$docsify` 配置）、`scripts/serve_http.py`、`preview_data.py`、`dir_index.py`、`site_config.py`、`stop_http.py`、`make_collection.py`、`audit_dir_pages.py`、`scripts/qflab.config.example.json`、`scripts/qflab.config.json`（只有 `_说明`、`vault` 两个键）、`serve.sh`、`stop.sh`、`assets/search.js`（`NAMESPACE`、`WIDE_KEY`、`RECENT_KEY`、`IDB_NAME`）、`assets/style.css`。
- vault：`05-站点维护/_侧栏设置.md`、`_目录列表示例.md`、`02-开发计划/共识-20261221.md`（D3 内容与服务分离、D26 排序时间口径、D28 链接为 vault 绝对路径、D32 不做自动刷新、D33 最终形态为 Python 服务）、归档评估 v2/v3。
- 改名统计：对本项目代码文件（index.html、assets/*.js、*.css、scripts/*.py、serve.sh、stop.sh、README.md）逐文件统计 `qflab`、`QFlab`、`QFLAB`、`qf-vault`、`qf-`；对 vault 内 708 个 md 统计 `qf-vault`。
- VCSOP：`index.html`（工具栏 `newBtn` 为第一个按钮）、`assets/icon-plab.png`（存在）、`hosts/server.js`（`urlPath === '/' → '/index.html'`、`DATA_BASE_DIR`、`config.json` 读取）、`hosts/obsidian/main.js`（`settings = { dataDir: 'EdPau3' }`、`startServer(VCSOP_PORT, workDir)`、iframe `http://localhost:` + port）、`hosts/extension.js`（`md2mind.dataDir`、`startServer(VCSOP_PORT, workDir)`）、`package.json`（`contributes.configuration`）。
