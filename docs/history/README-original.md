# VibeCodingSOP — Markdown 思维导图编辑器

## 常用命令（日常最常用，放在最顶部；2026-12-27 整理）

> 在项目根 `D:\github-code\vcsop\VibeCodingSOP` 执行（Windows PowerShell；Mac 上把 `\` 换成 `/`）。版本号以 `package.json` 为准，下文 `{version}` 处按实际版本替换。

### 1. 启动网页端（端口固定 14729）

| 场景 | 命令 | 说明 |
|---|---|---|
| 日常开发（推荐） | `npm run serve:dist:watch` | 先构建 `dist/` 再启动；`src/`、`styles/`、`*.html` 改动自动重建，浏览器刷新即可（源码没变时的 fs.watch 幻影事件会自动跳过，不再空重建） |
| 启动一次 | `npm run serve:dist` | 构建后启动；之后改了前端要重新运行 |
| 源码模式（不构建） | `node hosts\server.js` | 直接提供项目根源码。**根目录没有 `server.js`，旧命令 `node server.js` 已失效** |
| Vite 开发服务器 | `npm run dev`（另开终端 `node hosts\server.js`） | 127.0.0.1:5173，`/api`、`/plab` 代理到 14729 |
| 另起实例做测试 | `node scripts\serve-dist.js 14797 --skip-build` | 换端口、用现有 dist；`MD2MIND_WORK_DIR`、`MD2MIND_CONFIG_FILE` 可指向 `tmp/` 里的伪数据 |

- 访问 **`http://localhost:14729`**（不要用 `127.0.0.1`：localStorage 按 origin 隔离）。
- 只改前端（`src/`、`styles/`、`*.html`）→ watch 已重建 dist，刷新页面即可；改了 `hosts/` 服务端代码 → 重启服务。
- 只改 `js/*.js`、`assets/marked.min.js` 或 `styles/*.css` 时，必须同步改引用页面的 `?v=`（见下文「经典脚本 `?v=` 版本号维护」）。`js/deck-html.js`（第 14+15 批，HTML 单文件渲染器）只被 `hosts/server.js` 用 `require` 加载、**页面不引用**，改了要重启服务；字体子集用 `python scripts\make-font-subset.py`（fonttools，读 `C:\Windows\Fonts\SourceHanSerifCN-Regular.otf`，输出 `assets/fonts/source-han-serif-sc-common.woff2`）。

### 2. 测试与检查

```powershell
npm test                                      # 全量自动测试（node --test，见 package.json scripts.test；临时文件在 tmp/，结束自动清理）
node --test test/frontend-build.test.js       # 单独跑前端构建自检（先 vite build 再检查 9 个页面与静态资源）
npm run check:package-assets                  # 源码预检：Library / 框架 / 宿主补齐等必需文件
npm run check:obsidian-assets                 # 检查已构建的 release\vibecodingsop\ 必需文件
```

### 3. VS Code 插件（打包 + 安装）

```powershell
npm run build:vscode
# → release\vibecodingsop-{version}.vsix（构建日志会写条目数与大小）
code --install-extension "release\vibecodingsop-{version}.vsix" --force
# PowerShell 找不到 code 时（本机路径：D:\Program Files\Microsoft VS Code\bin\code.cmd）：
& "D:\Program Files\Microsoft VS Code\bin\code.cmd" --install-extension "release\vibecodingsop-{version}.vsix" --force
```

安装后在 VS Code 活动栏点 VibeCodingSOP 图标；插件复用同一 `hosts/server.js` 与同一数据目录 `<数据目录>/vcsop/`。

### 4. Obsidian 插件（打包 + 安装）

```powershell
npm run build:obsidian
# → release\vibecodingsop\（整个目录平铺复制到插件目录）
$vault = "D:\path\to\YourVault"
New-Item -ItemType Directory -Force "$vault\.obsidian\plugins\vibecodingsop" | Out-Null
Copy-Item release\vibecodingsop\* "$vault\.obsidian\plugins\vibecodingsop\" -Recurse -Force
# 或一条命令构建并安装：node scripts\build-release.js --install="$vault\.obsidian\plugins\vibecodingsop"
```

然后在 Obsidian 中重载插件（命令面板 “Reload app” 或重启）→ 设置 → 社区插件选项 → VibeCodingSOP → 点“启动服务”。插件目录必须包含 `server.js`、`main.js`、`styles.css`、`manifest.json` 等完整内容，不要只复制 `main.js`。

### 5. 正式版本（release）

```powershell
# 1) 改 package.json 的 version（唯一来源；构建时自动同步 hosts/obsidian/manifest.json），在 CHANGELOG 记一笔
# 2) 两个插件依次打包（各自先构建前端）
npm run build:release
```

不要用 `npm run package`（= `vsce package`，不会先构建前端，产物不可用）。

### 6. 开发约定（最容易踩的坑）

- **临时文件、日志、测试输出只放 `./tmp/`**（已 gitignore），不要写系统临时目录；没有指令不要删除它们，也不要归档/移动根目录的 `VCSOP-*.md` 文档。
- **文档维护/归档清理待批准**：[文档维护交接与归档清理计划](./docs/superpowers/plans/2026-12-29-archive-cleanup-plan.md) 先做 P-D0～P-D6 文档审计与交接，再进入归档；尚未执行，默认保留 tmp、backups、用户数据和当前发布包，先列清单、哈希核对、隔离 7 天，再获独立批准清除。
- **用户数据只落在 `<数据目录>/vcsop/`**（网页 / Obsidian / VS Code 三端同一套结构，不进 Git）；改用户数据前备份到 `<数据目录>/vcsop/backups/<area>/`。
- 当前任务、批次记录与决策见 `AGENTS.md` 顶部、[VCSOP-三项需求方案](./VCSOP-三项需求方案（待决策，未实施）.md)、[VCSOP-剩余开发计划整理（2026-12-27）](./VCSOP-剩余开发计划整理（2026-12-27）.md)、[长 c 与 Slide 深入评估（Slide 已暂缓）](./docs/superpowers/plans/2026-12-29-deckscript-length-slide-fit-solution.md)。
> **2026-12-29 第 24 批补修当前进度（覆盖下方 1.0.36 历史段落）：** 版本 **1.0.44**（用户维护）；全量 **446/446**（40 个测试文件，`tmp/d24-fix-full-test.log`），plab + Obsidian 定向 29/29（`tmp/d24-fix-target-test.log`）。**VSCode 原生选择文件夹原样使用，不追加任何目录**；实际报错链路已定位：无工作区时清理 WorkspaceFolder 先抛错，导致最后选择未保存，下次启动又用旧值覆盖刚选中的正确目录。修复为先保存 globalState 最后选择，再尽力写 Global、按 inspect 值尽力清旧 Workspace/Folder，清理失败不再中断成功选择；VM 回归模拟两个清理目标均抛“未提供资源”仍成功并保存 exact picked。**Obsidian 原本可用的 vault 文本编辑、浏览…、保存、恢复默认与原启动方式完整恢复**，只保留原生设置页 h2 标题版本 `VibeCodingSOP <manifest.version>`。VSCode 标题 `VibeCodingSOP 1.0.44`，安装版本只读单值。最终 VSIX 1.0.44 14248135 B（SHA256 `DA91C1B62C319EC423266C4370C895C2263570B6C35AACA249319BAC1A1677D0`），Obsidian 目录 403 文件 19768008 B；必需资产 229（VSIX 224 含服务端模块），CRC、三个发布端模块、首页/DeckScript/plab状态/c-tasks HTTP 200、显式所选目录原样生效均通过，宿主源码与包内 server/extension 哈希一致（`tmp/d24-package-smoke.log`、`tmp/d24-fix-package-inspect.log`、`tmp/d24-package-check.json`、`tmp/d24-fix-notes.md`）。**Mac 实机尚未验证**，需安装最新 1.0.44、完全退出重载并重新选择实际文件夹；不能宣称已实机解决。交接文档维护计划 P-D0～P-D6 仍待批准；`package-lock.json` 版本仍为 1.0.10，列为审计项，不擅自升级依赖。Slide 新架构暂缓，长 c 多段拼接仍待决策；未提交、未发布，未移动或删除归档/临时文件。
> **2026-12-27 经典脚本 `?v=` 维护规则写入本文（第 8 轮批次 1，需求①）**：`js/parser.js`、`js/framework-instantiate.js`、`js/deck-framework.js`、`assets/marked.min.js` 以及 `styles/*.css?v=` 这类带 `v=` 的经典资源由服务端返回 1 年 immutable 缓存，**改了文件必须同步改所有引用页面的 `?v=`**。规则与“文件 → 引用页面”对照表见「性能与缓存」节末「经典脚本 `?v=` 版本号维护」。

> **2026-12-24 文件系统/系统服务分离（已实施，测试 193/193）**：代码在项目根（宿主入口 `hosts/`：server.js、extension.js、obsidian/）；**内置种子只读放在 `seeds/`**（`seeds/library/`、`seeds/frameworks/`，随 Git 与插件包发布）；**用户数据全部放在 `<数据目录>/vcsop/`**（`todos/ library/ frameworks/ historylog/ exports/ backups/ logs/ seed.json`，三端统一，不进 Git）。数据根布局、每个配置值存在哪个文件（seed.json / meta.json / framework.json / framework-config.json / promptTemplateConfig.json / promptTemplateLibrary.json）以及来源徽标判定，见 [框架与模板配置来源维护说明](./docs/VCSOP-框架与模板配置来源维护说明.md)。下文凡出现 `prompt/`、`todo/`、`templates/frameworks/`、根目录 `library/` 等旧路径，均为历史记录，现行为准以本文「文件系统与系统服务分离」节为准。

> 本文是构建、打包、部署与数据存储的**唯一维护入口**。以后凡改动构建命令、端口、数据目录、备份策略，都请同步更新本文（最常用的命令集中在顶部「常用命令」）。英文版 [README-EN.md](./README-EN.md) 可能滞后，以本文为准。
**当前进度（2026-12-28 第 16 批后）：** 版本 1.0.36（`package.json`，用户维护）；服务端口 14729；全量自动测试 **425 项 / 38 个文件通过**（`npm test` 含 `frontend-build`，425/425、退出 0，日志 `tmp/d16-full-test-utf8.log`；`dist/index.html` 541469 B、`dist/assets/index-DEnyNetO.js` 323242 B；VSIX 1.0.36 400 文件 13866.0 KB；Obsidian 398 文件）；`build` / `build:vscode` / `build:obsidian` / `check:package-assets`（226 个必需文件）均退出 0。已完成 plab（含二期维护工具“生成合集目录 / 重复检查”）、voice2md 整合、框架独立页、DeckScript / Slide 阶段 B/C 主体、文本模型接入与调用大模型生成、DeckScript 配置区、生成记录路径分区与 run 记录、HistoryLog 来源筛选、DeckScript HTML 单文件产物、性能优化及第 16 批实时生成。**DeckScript 四个页签顺序：① 面向对象脚本编辑 → ② 实时生成 → ③ 生成记录 → ④ 面向对象场景库**；实时任务账本固定为 `<数据目录>/vcsop/deckscript/history/c-tasks/`（任务 JSON、`output.md`、`stage-N.md`），覆盖排队、生成、完成、失败、取消和中断；切换页签/收起预览不取消，只有显式停止或确认关闭整个浮层才取消；未完成草稿不进入正式 `history/c/`，不进入 Slide 脚本列表。服务重启时未完成账本任务标记为“已中断”，保留草稿并可新建关联任务重试。剩余任务与取消项见 [VCSOP-剩余开发计划整理（2026-12-27）](./VCSOP-剩余开发计划整理（2026-12-27）.md)；生成记录与模型选择见 [VCSOP-DeckScript生成记录与模型选择方案](./VCSOP-DeckScript生成记录与模型选择方案（待决策，未实施）.md)；HTML 单文件产物见 [VCSOP-DeckScript产物格式（HTML单文件）方案](./VCSOP-DeckScript产物格式（HTML单文件）方案（待决策，未实施）.md)；第 16 批批准计划与实施记录见 [DeckScript 实时生成实施计划](./docs/superpowers/plans/2026-12-28-deckscript-live-generation.md)，批次记录见 [VCSOP-三项需求方案](./VCSOP-三项需求方案（待决策，未实施）.md) 与 `AGENTS.md`。三宿主（网页 / Obsidian / VS Code）与 Mac 的正式验收、Git 提交与发布仍未做（未提交、未发布）。[VCSOP 当前状态与后续开发路线](./VCSOP-当前状态与后续开发路线.md) 写于 2026-12-22，其中“Mac B1 门槛 / B1 → D4 → D5”路线已过时，仅作历史记录保留。


## 文件系统与系统服务分离（2026-12-24 起）

**系统服务**（代码：页面、`hosts/server.js`、`seeds/`）与**文件系统**（用户数据：导图、模板库、框架、覆盖信息、备份、日志）完全分开。升级插件只替换代码与 `seeds/`，不会改动 `vcsop/`；备份或迁移时复制整个 `vcsop/` 目录即可（**必须包含 `vcsop/seed.json`**，来源判定依赖它）。

数据根 `WORK_DIR` 恒为 **`<数据目录>/vcsop`**：

| 端 | 数据目录 | 实际数据根示例 |
|---|---|---|
| 网页（`node hosts/server.js`） | 默认项目根；`config.json` 的 `dataDir` 可改（相对按项目根，绝对原样） | `D:\github-code\vcsop\VibeCodingSOP\vcsop\` |
| VS Code 插件 | 设置 `md2mind.dataDir`（相对按第一个工作区）或侧边栏“选择…”（绝对路径） | `<数据目录>/vcsop/` |
| Obsidian 插件 | 插件设置“数据目录”（默认 `EdPau3`，相对 Vault；`.` = Vault 根） | `Vault/EdPau3/vcsop/` |

```text
VibeCodingSOP/                       # 系统服务（代码，进 Git）
├── hosts/                           # server.js（HTTP 服务）、extension.js（VS Code）、obsidian/（Obsidian）
├── index.html, *.html, src/, styles/, assets/, js/
├── seeds/                           # 内置种子（只读，随包发布）
│   ├── library/                     # 内置 Library 模板：promptTemplateConfig.json、promptTemplateLibrary.json、正文 md
│   └── frameworks/                  # 内置框架：framework-config.json、framework.schema.json、<id>/framework.json 等
├── vcsop/                           # 用户数据（不进 Git；自我忽略，vcsop/.gitignore 内容为 "*"）
│   ├── seed.json                    # 内置文件台账（相对路径 → 首次复制时 sha256、版本、时间）
│   ├── todos/                       # 导图（schema 2）
│   ├── library/                     # 用户模板库（config、library、general/rules/llm-instructions/snippets/*.md）
│   ├── frameworks/                  # framework-config.json + <id>/{framework.json, meta.json, outline.md}
│   ├── historylog/                  # Builder / Deck 生成文件
│   ├── exports/                     # Deck 交付包（可重建）
│   ├── backups/{todos,library,historylog}/   # <原名>.<yyyyMMdd-HHmmss-SSS>.<原因>.bak
│   └── logs/                        # server.log、client.log
└── scripts/, test/, docs/           # 构建脚本、测试、文档（不进插件包）
```

启动时把 `seeds/library/`、`seeds/frameworks/` 中 `vcsop/` 缺失的文件复制过去并记入 `seed.json`，**已存在的文件绝不覆盖**；数据根若在插件安装目录内则拒绝启动；数据根在 Git 仓库内时自动写入 `vcsop/.gitignore`。发现旧位置数据（数据目录本身下的 `todos/`、`library/` 等）只提示、不搬迁。每个配置值存在哪个文件（seed.json / meta.json / framework.json / framework-config.json / promptTemplateConfig.json / promptTemplateLibrary.json）与来源徽标判定，详见 [框架与模板配置来源维护说明](./docs/VCSOP-框架与模板配置来源维护说明.md)。

## 功能特性

### 思维导图核心
- **Markdown 双向转换**：支持从 Markdown 导入生成思维导图，也支持将思维导图导出为 Markdown
- **节点元数据（C1）**：标题、结构化 meta、正文与 journal 分开存储；Type/Status/Priority/Mainline/Module/Created/EstDays 仍从原控件编辑，元数据 JSON 为只读视图
- **正文编辑**：右侧“正文（Markdown）”直接编辑 `body`，支持 Markdown（`#` 标题、列表、`~~删除线~~` 等）；**2026-12-18 起**只有“标题行后紧跟 `vcsop` 元数据块”的才是节点，正文中的 `# 标题` 不再被识别为子节点，也不再要求放入代码围栏
- **拖拽与布局**：支持节点拖拽、自动对齐布局、缩放平移
- **批量操作**：框选多节点、批量编辑
- **撤销/重做**：完整的历史记录栈
- **节点同步（B6）**：画布标题/配置、右侧节点配置、节点元数据、MD 面板与 TodoList 以节点字段为唯一数据源；元数据首行可改标题，编辑时光标不跳；Type 改变后元数据前缀同步
- **TodoList 排序/筛选（B6）**：主线/进行中默认按优先级 5→1，超时默认按逾期天数；顶部可切换排序（优先级、逾期、创建时间、到期日、标题）与筛选（状态、优先级、主线、Module）；节点修改后当前 tab 自动刷新
- **节点挂载（2026-12-24）**：节点可挂载其他思维导图（`todos/` 相对路径）、参考文件（数据目录相对路径或本机绝对路径）与超链接（http/https）。入口：右侧“节点配置信息”标题行折叠按钮左侧的“挂载”按钮 → 覆盖画布区的“挂载编辑”页面（三列：思维导图 / 参考文件 / 超链接，底部状态行“取消 / 保存”；导图复用“打开文件”弹窗的选择模式，参考文件调用本机系统文件对话框（macOS 未授权“自动化”、无 GUI 会话，或通过局域网从其他电脑访问本服务时，自动切换到内置“选择本机文件”窗口，按目录浏览服务器电脑上的文件夹），并可“粘贴路径”兜底，超链接输入后添加）。画布上挂载显示为节点右侧的图标列（导图展开/折叠、参考文件、超链接，实线连到节点）：点参考/外链图标只在图标后显示地址（过长截断），点导图图标懒加载被挂导图并以只读投影逐级展开（根默认折叠；投影节点与普通节点同一套样式，第二行状态/类型/优先级/主线只读、无下拉三角），投影不写入当前文件；窗口重新获得焦点时自动复查被挂导图是否有更新（按 mtime），重新打开当前文件会清空缓存、再展开即读取最新内容；挂载图标列自动放在子树右侧避免遮挡，图标与投影可拖动（仅本次会话），同一节点多块投影自动上下错开；Markdown 预览、TodoList、Table 视图只反映当前文件，不含投影节点；要编辑被挂导图用信息栏“打开此导图为当前文件”，顶部显示返回路径。重复条目忽略、每节点上限 50；超链接未写协议时提示改正，不自动补。挂载保存在节点 v2 块 `links` 字段（`journal` 与 `body` 之间，为空不输出）；被挂导图全文、参考文件路径、超链接全部进入 Deck 结构快照（检查清单“节点挂载”组，参考文件只带路径），`vcsop-data doctor` 体检悬空/循环/外部路径。设计与决策见 [节点挂载方案](./VCSOP-节点挂载参考文件与思维导图方案.md)

### Prompt 模板库
- **模板管理**：支持导入、编辑、禁用 Prompt 模板
- **分组展示**：按 PromptType 自动分组，支持常用（标签“常用”或已收藏）置顶
- **版本控制**：模板支持版本号管理，自动备份历史版本
- **Builder 功能（C1）**：按选中顺序输出真实 v2 节点与模板数据包，journal 追加到元数据数组，不写入正文
- **History Log**：记录 Builder 生成文件，路径为工作目录相对的 `prompt/.historylog/<文件名>`；切换选项卡或 Builder 生成后自动刷新（保持当前页与选中文件，仅 Toast“新增 N 个文件”，新文件带“新”标记）；搜索项：文件名 / 节点标题 / 最近5个 / 最近1天 / 最近1周，筛选项 md / json；每页条数按列表区可见高度自动计算，翻页条常驻“第 x 页 ｜ 共 y 页 ｜ 上一页 ｜ 下一页”
- **Library 配置（2026-12-18）**：设置 → 外观 → “Library分组&标签”，页内直接编辑模板类型（分组）、标签、作用域、支持模型，支持新增/删除/↑↓排序；保存写入 `<数据目录>/vcsop/library/promptTemplateConfig.json`（自动备份）。删除使用中的类型时相关模板归入“未分类”；删除标签/作用域/模型时从相关模板中移除。Library 工具栏提供搜索框（名称/ID）+ 类型/标签/作用域/模型 4 个下拉（AND）；模板名称与类型为必填；组内卡片可拖拽排序，常用（收藏/“常用”标签）置顶且不可拖，排序号 1..N 自动生成并持久化到 `promptTemplateTypeOrder`
- **模板选择（Optimization 页）**：顶部按“类型 / 标签 / 关键词 / 仅常用”筛选，筛选结果直接列出并带复选框，勾选即加入“已选模板”；“常用模板”包括标签含“常用”或已收藏的生效模板，换行展示，超过 2 行显示“展开/收起”。标签“常用”与收藏任一开启即计入；两者都关闭才移除。Library 与 Optimization 使用同一判断，保存标签或收藏后自动重新加载，见 [常用标签同步修复记录](./VCSOP-Prompt常用标签同步修复.md)

### Builder 输出文件

- 命名规则（2026-12-18）：单节点 `<当前文件基名>-<节点标题>-<YYYYMMDDHHMMSS>-Builder.md` / `.json`；多选或未选节点 `<当前文件基名>-<YYYYMMDDHHMMSS>-MultiBuilder.md` / `.json`（不带节点标题）。文件基名取当前打开的 todo 文件名（去掉 `.md`），未保存的新文件为“未命名”；节点标题为空时为“未命名节点”；非法字符替换为 `-`。
- Builder-json 内容为 `{schema:2,kind:"vcsop-builder",version:1,nodes,templates,workspace}`；Builder-md 顶部附同结构 vcsop 围栏，后面保留模板、元数据与工作目录的可读内容。该数据包不是 `todo/*.md` 单根树文档，不能直接作为 `parseDocument` 输入。
- **Deck 内容框架 B1（2026-12-19 实施完成；首轮 Mac 14 项失败已修复；布局A/C整子树已实施；Windows 九文件129/129、实际VSIX/33项通过，Mac 待复测；2026-12-27 说明：Mac 与三宿主验收统一并入总验收 Q-1，本节保留为历史记录）**：旧 Builder 保持为 Prompt 包；新增“从框架新建导图”和独立 `Deck（内容框架）` 按钮，保存 `-Deck.md` / `-Deck.json`（多选 `-MultiDeck.md/.json`）一对文件。框架是新建 todo 的任务骨架，不作为 Deck 规则；入口在“打开”文件面板，根 R/其余继承，hint/example 为正文提示，文件名可编辑且不覆盖。Deck 整理 children 原始顺序、Level/LevelOrder、父子关系、正文/Journal、元数据、1 个明确选择的 Library 主指令、0..N 个 Library 规则与工作区文件清单；未选节点禁止生成，规则默认不选。框架管理为 M2 只读弹窗。主 LLM 指令是 Library 顶层 `promptTemplateDeckRole=llmInstruction` 的模板，旧模板缺省 general；宿主启动只补缺失的内置主指令，不覆盖用户库，写库前备份到 `todo/.bak/`。md/json 走 `/api/prompt/historylog/pair`，冲突整体 409，预检/staging/回滚保证不留下正常可见半对文件；Windows SMB不支持硬链接时以wx独占创建回退，不覆盖已有文件。VS Code 与 Obsidian 包必须包含 Library 配置、库、全部引用模板、框架资产及宿主补齐模块。Mac首轮120项中106通过、14失败，修复根因/复测命令见 [B1 验证清单](./VCSOP-Deck内容框架验证.md) 2.1，设计与边界见 [三阶段开发计划](./VCSOP-Deck三阶段内容框架开发计划.md)。**Windows 本轮证据：便携 Node v24.21.0 九文件129/129、fail 0、退出码0；83个源码JS真实 CJS/ESM语法检查83/83；实际 `release/vibecodingsop-1.0.22.vsix` 为188条目，33项资产完整，CRC/无重复/NFC/无用户数据通过，包内关键布局/C整子树文件、README及package.json等于当前源码（实际字节数和SHA-256以构建日志及验证清单2.8为准）。** 本轮再按真实 npm 入口复测129/129（日志 `tmp/vcsop-exitcode-fix-full-test.log`），包内 package.json 已确认9文件；详见验证2.2～2.8（2.7为底栏占位与折叠贴紧修复）；框架弹窗过早访问动态input已修复，真实构建使用 tmp 暂存避免 vsce 扫描用户数据。Mac 仍须重跑 V-01～V-05（包括重新构建VSCode/Obsidian）、视觉与三宿主 R-A/H。日志与工具只在 `./tmp/`，不加入项目依赖。尚未宣称 Mac 通过；通过后才进入 D4/D5。
**Optimization 布局A与 C 整子树（2026-12-19 已实施，Mac 视觉待验证；2026-12-27 说明：Mac 视觉与三宿主验收并入总验收 Q-1，本节保留为历史记录）：** 页面正常滚动，四个区域默认展开可折叠；Deck 宽屏双列、窄屏单列，折叠状态仅本次会话。C 整子树不进入正文/Journal/汇总/行动项，保留结构用于定位。Deck 底栏改为正常流中的 sticky 占位，长页面按钮保持可见、不覆盖文本；四区折叠后底栏始终紧跟 Deck，无 `min-height:100vh` 大段空白。九文件129/129、83源码JS语法通过，日志 `tmp/vcsop-footer-full-test.log`、`tmp/vcsop-layout-a-node-check.log`；结构与静态检查、最新 VSIX 见验证2.7。选择依据与验收见 [布局方案](./VCSOP-Optimization布局优化方案.md)，详细操作见 [B1 验证清单](./VCSOP-Deck内容框架验证.md) 1.1/1.2、3/4节。

**第二轮测试入口修复（2026-12-19）：** Mac 附件 `npm test` 为125/125、fail0，实际脚本仍只有8文件，遗漏 `optimization-layout.test.js`；唯一 `ENOENT x-not-exist.zip` 是CLI预期失败负例，不是测试失败。已把 `package.json.scripts.test` 改为9文件，负例输出捕获后断言ENOENT/usage和退出码，再恢复console，不新增测试项、不改正式CLI行为。Windows按真实npm入口执行参数复测 **129/129、fail0、退出0、142841.9572ms**，日志 `tmp/vcsop-exitcode-fix-full-test.log`。退出码查看方法与Mac重跑命令见验证2.0/2.8；V-01～V-05已改为tmp重定向+立刻`rc=$?`+`printf`+最后`test ... || exit 1`，终端提示符`%`和测试项数都不是进程退出码。Mac仍需同步两个修改文件并重跑本轮9文件测试及R-A/H。

- 文件存放在 `<数据目录>/vcsop/historylog/`（旧写法 `WORK_DIR/prompt/.historylog/`），服务端会保留 `.md` 与 `.json` 扩展名（只对文件名基名做净化），不会出现 `.json.md`。
- 同一秒内同名文件已存在时**不覆盖、不自动加序号**：服务端返回 409，页面 Toast 提示“文件冲突：prompt/.historylog/<文件名> 已存在（同一秒内已生成同名文件），本次未保存，原文件未被覆盖。请等待 1 秒后重试（单节点可修改节点标题）”。此时不追加节点 journal。
- 节点 journal 中记录的链接使用服务端返回的实际文件名，点击可直接打开。
- 若生成文件里出现 `{"error":"Invalid file name"}`，说明模板内容读取失败（模板库 `file` 字段带 `prompt/template/` 前缀，接口已兼容，2026-12-16 修复）。请重启服务（`node hosts\server.js`，或重启 `npm run serve:dist:watch`），删除旧的错误文件后重新 Builder；修复后模板读取失败时 Builder 会提示“模板内容加载失败”，不会再生成文件。

### 多平台支持
- **独立服务端**：`node hosts\server.js`（源码模式）或 `npm run serve:dist` / `serve:dist:watch`（构建后的 dist）启动，浏览器访问 `http://localhost:14729`
- **VS Code 插件**：Activity Bar 集成，Webview iframe 嵌入
- **Obsidian 插件**：Ribbon Icon 集成，WorkspaceLeaf iframe 嵌入，支持桌面端（Mac/Windows）

### 其他功能
- **Table 视图**：独立页面展示节点表格（Tabulator.js，**只读**：编辑统一在画布/右侧信息栏；面板打开时节点数据变化自动同步）
- **自动保存**：定时自动保存到文件
- **本地备份**：保存前自动备份到 `<数据目录>/vcsop/backups/{todos,library,historylog}/`
- **主题切换**：支持增强主题（通过设置开关控制）

## 安装与使用

### 方式一：Obsidian 插件（桌面端）

1. 克隆本仓库到本地
2. 构建插件：
   ```bash
   npm run build:obsidian
   ```
3. 将构建产物复制到 Vault 的插件目录：
   ```bash
   cp -r release/vibecodingsop /path/to/Vault/.obsidian/plugins/
   ```
4. 重启 Obsidian
5. 进入 `设置 → 社区插件 → 已安装插件`，启用 **VibeCodingSOP**
6. 进入 `设置 → 社区插件选项 → VibeCodingSOP`，手动点击“启动服务”
7. 服务运行后，点击左侧 Ribbon 栏的 VibeCodingSOP 图标打开导图

**服务状态与控制（2026-12-22 起手动启动）**：进入左下角 `设置 → 社区插件选项 → VibeCodingSOP`，可查看运行/停止/启动失败状态、端口和工作目录，复制服务地址，以及打开、启动、停止、重启服务。启动 Obsidian、加载/重载插件和点击 Ribbon 图标均**不会自动启动服务**；服务未运行时 Ribbon/打开命令只提示“服务尚未启动，请到设置页点击启动服务”，不创建导图视图、不自动重试。打开或失败状态视图内的“启动服务/重试启动”按钮是明确的手动启动入口。**关闭思维导图视图不会停止后台服务**。停止或重启会断开当前页面，请先保存/暂存；重启会重新加载 iframe，不能保证画布中尚未保存的内存修改仍在。

手动启动验收与“本机开发源码 + NAS 数据备份”迁移评估见 [VCSOP-Obsidian手动启动与本地开发评估](./VCSOP-Obsidian手动启动与本地开发评估.md)；本次未迁移源码或用户数据。

**数据路径配置**：设置页可修改数据目录（默认 `EdPau3/`，相对于 Vault 根目录；实际数据根为 `<数据目录>/vcsop/`）。保存后点“启动服务”或“重启服务”生效，不再要求重载插件/Obsidian；不自动迁移、复制或删除旧目录。第二个实例占用端口 14729 时，本插件显示 `EADDRINUSE` 原因并保留设置页供重试，不会结束另一个实例的进程。

**更新已安装插件**：先停止服务并备份 Vault 数据，在项目根运行 `npm run build:obsidian`，再在 Obsidian 中重新加载插件。Obsidian 插件目录必须包含 `server.js`、`index.html`、`main.js`、`styles.css`、`manifest.json`，以及 `assets/`、`styles/`、`js/`、`seeds/` 等构建资源（D4 起加载 Vite 产物，`src/` 不再发布；`seeds/library/`、`seeds/frameworks/` 为内置模板与框架种子，Obsidian 构建已复制）；**不能只复制 main.js 和 styles.css**。新安装或旧目录不完整时，复制完整构建内容（不要复制到已存在的插件目录里面再套一层）：

```bash
# 替换为真实 Vault 路径，先停止插件并备份数据
VAULT='/path/to/YourVault'
PLUGIN_DIR="$VAULT/.obsidian/plugins/vibecodingsop"
test -f release/vibecodingsop/server.js || { echo "构建产物缺少 server.js，请先检查构建"; exit 1; }
mkdir -p "$PLUGIN_DIR"
cp -R release/vibecodingsop/. "$PLUGIN_DIR/"
ls -l "$PLUGIN_DIR/server.js" "$PLUGIN_DIR/main.js"
```

构建产物的目录结构与 [构建产物说明](#构建产物位于-releasedirectory下) 一致；复制完整目录不会迁移或删除 Vault 数据。仅更新已有完整安装的代码时，至少同步有变化的文件，并在重载前确认 `server.js` 未丢失。服务控制入口不新增依赖，不需要重新执行 `npm install`。启动失败时设置页显示真实原因；排错与验证见 [Obsidian 服务控制方案与实现记录](./VCSOP-Obsidian服务控制方案.md)。

### 方式二：VS Code 插件

1. 克隆本仓库到本地
2. 构建插件：
   ```bash
   npm run build:vscode
   ```
3. 在 VS Code 中安装生成的 `.vsix` 文件：
   - 打开 VS Code
   - 点击左侧活动栏最下方的扩展图标
   - 点击右上角的 `...` → `从 VSIX 安装`
   - 选择生成的 `release/vibecodingsop-{version}.vsix`
4. 安装完成后，左侧活动栏会出现 VibeCodingSOP 图标，点击即可启动

### 方式三：独立运行

```bash
npm ci            # 或 npm install；不要用 pnpm（pnpm 12 会因忽略构建脚本而报错）
npm run serve:dist:watch   # 推荐：构建 dist 后启动（端口 14729），改前端自动重建
# 或：npm run serve:dist（只构建一次）；源码模式：node hosts\server.js（根目录没有 server.js）
```

然后打开浏览器访问 `http://localhost:14729`（**不要用 127.0.0.1**：localStorage 按 origin 隔离，换主机名暂存会读不到）。

**单机离线测试与控制台噪音（2026-12-18）**：真实离线测试请关闭 Mac 的 Wi-Fi/以太网，**不要**勾开发者工具 Network 面板里的 `Offline`（它会连 localhost 一起拦截，页面无法加载）。浏览器扩展（`content.js`、`zotero.js` 等，如 `gator.volces.com` 请求）的报错与项目无关。服务停止后，已打开页面里的自动保存/日志上报会失败（`ERR_CONNECTION_REFUSED`）：现在保存失败只提示“服务未运行或已停止，请重新启动 node server.js 后重试”（提示文字沿用旧命令名，实际按「常用命令」重启即可），不再重试 3 次，`client.log` 也停止上报；重启服务后刷新页面即可。

## 构建、打包与部署

命令分工（容易混淆，务必分清）：

| 命令 | 作用 | 产物 |
|---|---|---|
| `node hosts\server.js` | 源码模式：启动独立 HTTP 服务（固定端口 14729） | 无 |
| `npm run serve:dist` / `npm run serve:dist:watch` | 构建 `dist/` 后启动（watch 自动重建）；内部调用 `scripts/build-frontend.js`（含产物自检） | `dist/` |
| `npm run dev` | Vite 开发服务器（127.0.0.1:5173，`/api`、`/plab` 代理到 14729，需另开终端运行 `node hosts\server.js`） | 无 |
| `npm run build` | 只跑 `vite build`（9 个页面 HTML 与打包后的 CSS/JS）；**不含**产物自检 | `dist/`；自检在 `npm run serve:dist*`、`build:vscode/obsidian` 与 `test/frontend-build.test.js` 中做，报告 `tmp/frontend-build.json` |
| `npm run preview` | 预览 `dist/`（127.0.0.1:4173，`/api` 同样代理到 14729） | 无 |
| `npm run build:vscode` | **插件打包**：先自动构建前端，再把 `dist/` 平铺进 `.vsix` | `release/vibecodingsop-{version}.vsix` |
| `npm run build:obsidian` | 插件打包：先自动构建前端，再生成 Obsidian 插件目录 | `release/vibecodingsop/` |
| `npm run build:release` | 两个插件依次打包（各自自动构建前端） | 同上 |
| `npm test` | Node test，**37 个文件**（parser、server、vcsop-data、deck-framework、framework-instantiate、attach、package-assets、library-defaults、framework-modal、optimization-layout、obsidian-lifecycle，以及之后各阶段新增的 slide*、deckscript*、plab、voice2md、llm、deck-llm、deckscript-layout、deckscript-config、deckscript-history、prompt-historylog-types、deck-html、panel-lazy、boot-*、slide-fields、slide-groups、m3-source 等，完整清单以 `package.json` 的 `scripts.test` 为准），最新 **420 项**（2026-12-28 第 14+15 批后）。历史：2026-12-22 为 133 项 / 10 个文件（当时本机 133/133、退出 0）；Node26/CRLF 兼容测试已修。不要只写目录名 `node --test test` | 无 |
| `npm run check:package-assets` | 逐项检查 Library 配置/库/引用模板、框架资产、宿主补齐模块 | 无；可指定 `--report=tmp/...json` |
| `npm run check:obsidian-assets` | 检查已构建 `release/vibecodingsop/` 的必需文件，不只看目录是否存在 | 报告 `tmp/package-assets-obsidian.json` |

注意：

- `build:vscode` 与 `build` 不是一回事：前者是插件打包，后者是前端构建。首次验证 Vite 用 `npm run build`。
- **P4/D4（2026-12-23 起）**：`.vsix` 与 Obsidian 产物改为**加载 Vite 构建产物**。`scripts/build-frontend.js` 先运行 `vite build`，再自检 **9 个页面**（index、table-viewer、prompt-library、prompt-optimization、prompt-historylog、frameworks、deckscript、slide、voice2md）只引用 `assets/*.js`、不引用 `src/`、运行时静态文件（`js/`、`assets/`、`styles/`、`seeds/`、`vendor/`、`slide-assets/`、`plab/`）齐全；`build-vscode.js` / `build-obsidian.js` 调用它后把 `dist/` 平铺到包根，宿主包布局与 `server.js` 的 `BASE_DIR` 规则不变，**不再发布 `src/`**。开发模式仍直接用源码（`npm run dev`，或 `node hosts\server.js` 后访问项目根）；`VCSOP_STATIC_DIR=<dist 路径>` 可让 `server.js` 直接提供构建产物（自动测试使用）。VS Code 在 `package.json.files` 声明运行时白名单，并先复制到 `tmp/vscode-package-staging` 打包，最后清理，避免 vsce 先扫描 tmp/用户数据；不使用 `.vscodeignore`（vsce 2.x 不允许混用）。**打包必须包含** `seeds/library/` 的配置、库与全部被引用模板，`seeds/frameworks/` 的索引、schema、各套 `framework.json/outline.md/README.md`，`vendor/pku-ppt/`（Slide 模板），`slide-assets/`、`plab/`；缺少这些文件时 Library、框架新建、Slide 编译、plab 站点都不可用。源码预检、Obsidian 产物检查与 VS Code 实际 VSIX ZIP 检查使用 `scripts/check-package-assets.js`，当前应有 **226 个必需文件**，报告在 `./tmp/`。VS Code 可额外用已安装的 `vsce ls` 输出包内清单；不得把用户数据（`vcsop/`、`.historylog`、`.bak`、日志）打进包。
- **D1/D2（2026-12-18 起）**：主页面已改为 ES modules（`src/`），`index.html` 只剩 HTML 与模块入口 `<script type="module" src="./src/pages/main/index.js">`，`js/parser.js` 仍是模块之前的经典脚本。Obsidian 构建已同步复制 `src/`（`scripts/build-obsidian.js`），VS Code `files` 白名单包含 `src/**`。D1/D2 不要求运行 `npm run build`；Vite 多入口构建与三宿主接入在 D4 完成。验证步骤见 [VCSOP-D1D2主页面模块化验证](./VCSOP-D1D2主页面模块化验证.md)。
- **D3（2026-12-18 起）**：其余 4 页（table-viewer、prompt-library、prompt-optimization、prompt-historylog）也已改为 ES modules，代码在 `src/pages/<页面>/`，对应 HTML 只剩 `<script type="module" src="./src/pages/<页面>/index.js">` 入口；`marked.min.js`、`js/parser.js` 仍是模块之前的经典脚本。Mac 验证步骤见 [VCSOP-D3其余页面模块化验证](./VCSOP-D3其余页面模块化验证.md)；**D3 已 Mac 验证通过（2026-12-18 22:31，用户确认）**，仍需先完成B1验收才进入D4。之后新增的 frameworks、deckscript、slide、voice2md 四页一开始就是 ES modules，现共 **9 个页面**，入口均为 `src/pages/<页面>/index.js`。
- Vite 版本固定为 `8.4.4`（`package.json` 精确版本，`package-lock.json` 锁定）；Node 要求 ≥ 22，已在 Node 24.21、npm 11.19 验证。**Windows本机开发环境（2026-12-22起）：`D:\github-code\vcsop\VibeCodingSOP`，系统 Node26.15.1/npm11.21.3，npm ci、133项测试、Vite构建退出0**；已修测试加载器CRLF/Node26兼容，详见 [本机开发环境检查](./VCSOP-Obsidian手动启动与本地开发评估.md)。
- Mac 测试服务地址（历史记录）：`http://192.168.0.212:14729`（当时 Mac 端用 `node server.js`，该命令已失效，现为 `npm run serve:dist:watch` 或 `node hosts/server.js`；局域网 IP 会随网段变化，以实际为准）。Windows本机局域网服务：`http://192.168.0.37:14729`（WLAN，地址可能随网络变化）。
- 预览或开发模式连接的是项目根目录的 `server.js`，**保存会真实写盘**；测试请先复制一份 `todo/`，或测试后用 `git checkout -- todo prompt` 还原。
- **离线运行（2026-12-18 起）**：单机离线使用不依赖外网。页面不再 `@import` Google Fonts（`styles/main.css`，离线时会阻塞渲染约 10 秒），改用系统字体回退（`Noto Serif SC → Source Han Serif SC → Songti SC/STSong → serif`）；9 个 HTML 均引用本地 `/assets/icon-logo.png` 作 favicon，`server.js` 也把 `/favicon.ico` 映射到该图标；Tabulator 本地优先（`assets/vendor/`，已含 5.5.2 的 js/css），缺失时才回退 CDN（仅 table-viewer 页用到）；`js/parser.js`、`marked.min.js` 均为本地文件；plab 站点的 docsify / katex 已在 `plab/assets/vendor/`，Slide 模板与运行时在 `vendor/pku-ppt/`、`slide-assets/`，均随包发布，不依赖 CDN。注意：浏览器扩展（如 `content.js`、`zotero.js`）自身的外网请求与本项目无关。
- 验证日志与临时产物（测试日志、构建日志、测试前的 `todo/` 与 `prompt/` 备份）统一写到**项目根目录下的 `tmp/`**。不要写系统 `/tmp`。`tmp/` 已在 `.gitignore` 中忽略，可随时整体删除。`npm test` 的临时工作目录同样放在 `tmp/` 下，测试结束自动删除。退出码必须显式打印，不能只依赖 `tee` 或终端提示符 `%`：
  ```bash
  npm test > ./tmp/vcsop-test.log 2>&1
  rc=$?
  printf 'npm test exit=%s\n' "$rc"
  tail -n 25 ./tmp/vcsop-test.log
  test "$rc" -eq 0
  ```
  Bash/zsh 均可使用，失败时最后 `test` 退出1。Mac 详细验证命令与第二轮 Error 分析见 [B1 验证清单](./VCSOP-Deck内容框架验证.md) 2.0/2.8。CLI 中故意测试不存在的迁移包会打印 `ENOENT`，只要断言和最终退出码通过，就不是测试失败；测试文件现已捕获该负例输出并断言，正式 CLI 仍保留诊断。

一键构建插件：

```bash
# 一键构建两个插件
npm run build:release

# 仅构建 VS Code 插件
npm run build:vscode

# 仅构建 Obsidian 插件
npm run build:obsidian
```

构建产物位于 `release/` 目录下：

```
release/
├── vibecodingsop-{version}.vsix   ← VS Code 插件
└── vibecodingsop/                  ← Obsidian 插件目录（直接复制到 Vault）
    ├── manifest.json
    ├── main.js
    ├── styles.css
    ├── server.js
    ├── index.html
    ├── ...
```

### 版本号管理

版本号以 `package.json` 中的 `version` 字段为唯一来源。运行构建脚本时，会自动同步到 `obsidian/manifest.json`。**只需修改 `package.json` 一处即可。**

> 注意：经典脚本（`js/*.js`、`assets/marked.min.js`）和带 `?v=` 的 CSS 是另一套缓存机制，改它们时要同步改页面里的 `?v=`，见「性能与缓存」节末「经典脚本 `?v=` 版本号维护」。

## 目录结构

```text
VibeCodingSOP/                    # 系统服务（代码）
├── index.html                    # 主页面（模块入口 src/pages/main/index.js）
├── table-viewer.html             # Table 视图
├── prompt-library.html           # Prompt 模板库（Library）
├── prompt-optimization.html      # Prompt Optimization
├── prompt-historylog.html        # Prompt History Log
├── frameworks.html               # 框架管理页（工具栏“框架”，iframe 嵌入）
├── deckscript.html               # DeckScript（工具栏“DeckScript”浮层）
├── slide.html                    # Slide（配置页 + SlideLibrary 两个页签）
├── voice2md.html                 # voice2md（语音转写，工具栏“voice2md”浮层）
├── src/                          # 前端 ES modules（core/ + pages/main、table-viewer、prompt-library、prompt-optimization、prompt-historylog、frameworks、deckscript、slide、voice2md）
├── styles/                       # 样式文件
├── assets/                       # 图标；assets/vendor/ 本地 Tabulator
├── js/                           # 经典脚本/CommonJS：parser.js、deck-framework.js、framework-instantiate.js、library-defaults.js、deckscript-generate.js，以及 Slide 编译链 slide-c / slide-json / slide-layouts / slide-renderer / slide-deck / slide-zip / slide-store / slide-fields / slide-render/*（服务端 require，不经 Vite）
├── vendor/pku-ppt/               # Slide 模板（pku-red、tech-sharing、shared 运行时），随包发布
├── slide-assets/                 # Slide 交付页桥接脚本与样式（vcsop-bridge.js、vcsop-slide.*）
├── plab/                         # plab 站点模板（docsify 站点、vendor），服务端挂载到 /plab/
├── voice2md/                     # voice2md 后端（Node，火山引擎闲时版/标准版、大模型API 账户、LLM 调用记录）
├── hosts/                        # 宿主入口
│   ├── server.js                 # HTTP 服务（三端复用；startServer(port, workDir)；根目录没有 server.js）
│   ├── plab/                     # plab 路由（/api/plab/*：status/rebuild/config/tree/collection/audit）
│   ├── extension.js              # VS Code 插件入口
│   └── obsidian/                 # Obsidian 插件源码（manifest.json、main.js、styles.css）
├── seeds/                        # 内置种子（只读，进 Git 与插件包）
│   ├── library/                  # promptTemplateConfig.json、promptTemplateLibrary.json、general/ rules/ llm-instructions/ snippets/
│   └── frameworks/               # framework-config.json、framework.schema.json、generic/ academic-research/ paper-reading/ book-reading/
├── scripts/                      # 构建脚本（build-frontend、build-lock 构建锁、build-vscode/obsidian/release、check-package-assets、serve-dist、vite-plugin-asset-refs、vcsop-data 迁移工具）
├── test/                         # node --test 自动测试
├── docs/                         # 文档（含《框架与模板配置来源维护说明》）
├── config.json                   # 运行时配置（debugLog、网页端 dataDir）
├── package.json                  # 版本号唯一来源；files 为 VS Code 运行时白名单
└── vcsop/                        # 用户数据（不进 Git，见「文件系统与系统服务分离」）
    ├── seed.json                 # 内置文件台账
    ├── todos/ library/ frameworks/ historylog/ exports/ backups/ logs/
```

构建产物：`dist/`（`npm run build`）、`release/`（`npm run build:release`：VSIX 与 Obsidian 插件目录，均为 Vite 产物平铺，包内含 `seeds/`、不含 `vcsop/` 与 `src/`）。
vcsop ` JSON 块与可选正文组成；子节点标题层级由 `#` 推导，根为 `#`，最深 6 级。JSON 核心字段固定为 `schema,id,title,meta,journal,body`，`body` 供 Builder 结构化读取；文件正文在围栏之外，journal 不会追加到正文。不兼容旧格式，不维护旧 `UUID::`、`AITaskJournal::` 或 `nodeInfo` 文件（Q6B）。迁移工具中的旧行识别只保留为引用检查兼容路径，不执行旧格式转换。

元数据文本框与“节点信息全文”弹窗只读，不反向解析文本；标题仍可在画布、右侧 Title 中编辑，正文通过右侧“正文（Markdown）”编辑。保存/导出共用 `js/parser.js`。标题须为单行且非空，首尾空格会清理；为避免 Markdown 封闭标题歧义，不允许以空格加 `#` 结尾。正文可用裸 ATX 标题（2026-12-18 起；节点标题必须后跟 `vcsop` 块）；正文中裸 `vcsop` 围栏名仍保留，需放进代码围栏；`***`、表格、嵌套列表保留为正文。JSON 缺失/无效、缺 uuid 不可修复、重复 uuid、深度溢出、非法字段或类型错误会阻止保存并保留原文，自动保存与 journal 追加也拒绝写坏文件。MD 面板显示原始全文，可修复 JSON 后重新解析。代码围栏内伪 vcsop 不参与扫描；vcsop 围栏名称在正文中保留。

`body` JSON 字段是文件正文的结构化镜像；手工修改造成双份不一致时会警告，并以文件围栏外正文为准。正常应用编辑和 Builder 读取保持一致。

## 三平台运行模式对比

| 特性 | 独立运行 | VS Code 插件 | Obsidian 插件 |
|------|---------|-------------|--------------|
| 启动方式 | `npm run serve:dist:watch`（或 `npm run serve:dist` / 源码模式 `node hosts\server.js`，固定端口 14729） | 点击 Activity Bar 图标 | Ribbon Icon；服务需在设置页手动“启动服务”（2026-12-22 起） |
| 数据目录 | 项目根（`config.json` 的 `dataDir` 可改） | 设置 `md2mind.dataDir` 或侧边栏“选择…” | 插件设置“数据目录”（默认 `EdPau3`） |
| 数据存储 | 项目根 `vcsop/` | `<数据目录>/vcsop/` | `Vault/<dataDir>/vcsop/` |
| 前端代码 | 完全相同 | 完全相同（iframe 嵌入） | 完全相同（iframe 嵌入） |
| 后端代码 | server.js | server.js（复用） | server.js（复用） |
| 服务控制 | 终端停止进程 | Activity Bar 状态/停止 | 原生设置页状态/启动/停止/重启；关闭视图不停服务 |
| 适用平台 | 所有支持 Node.js 的平台 | 桌面端（Mac/Windows/Linux） | 桌面端（Mac/Windows），iPad 暂不支持 |

## 开发指南

### 技术栈
- 前端：原生 HTML/CSS/JavaScript（无框架依赖），ES modules + Vite（开发依赖，构建产物 `dist/`）
- Markdown 渲染：[marked.js](https://marked.js.org/)
- 表格组件：[Tabulator](https://tabulator.info/)
- VS Code API：[Webview API](https://code.visualstudio.com/api/extension-guides/webview)
- Obsidian API：[Plugin API](https://docs.obsidian.md/Reference/TypeScript+API/Plugin)

### 关键文件
| 文件 | 说明 |
|------|------|
| `index.html` | 主页面 HTML 骨架 + 工具栏 + 浮层面板；逻辑已全部拆进 `src/pages/main/`（经典脚本 defer + 模块入口，2026-12-27 起首帧网格等由 `<body>` 后启动脚本先行加类） |
| `src/pages/main/index.js` | 主页面模块入口；各功能模块（tree、files、layout、panel、todolist、modals、settings、logs、shortcuts…）与 `state.js`（共享状态 `S`）在同目录；面板注册表 `panelRegistry.js`、`panelLazy.js` 负责懒加载与预取 |
| `src/pages/<页面>/` | 其余 8 页：table-viewer、prompt-library、prompt-optimization、prompt-historylog、frameworks、deckscript、slide、voice2md |
| `src/core/` | 共享层：配置、工具、目录、格式解析适配、日志、Toast/确认框、API 客户端、LLM 调用（`llmRun.js`）、模型提示（`modelHint.js`） |
| `hosts/server.js` | HTTP 服务（三端复用），支持独立运行或被 VS Code/Obsidian 插件 require；插件通过 `startServer(port, workDir)` 显式指定数据目录；**根目录没有 server.js** |
| `hosts/extension.js` | VS Code 插件入口 |
| `hosts/obsidian/main.js` | Obsidian 插件入口 |
| `styles/main.css` | 主样式文件 |
| `js/config.js` | 全局配置参数参考（已由 `src/core/config.js` 取代，页面不再加载） |

### 添加新功能
1. 在 `index.html` 对应模块区域添加函数
   - 主页面：在 `src/pages/main/` 对应模块添加函数（`export` 后由其他模块 `import`）；共享状态字段加在 `state.js` 的 `S` 对象
2. 如需 UI，在 HTML 对应区域添加元素
3. 如需样式，在 `styles/main.css` 对应区域添加规则
4. 更新 `AGENTS.md` 索引
5. 重新运行 `npm run build:release` 生成两个平台插件

### 前端模块化约定（D1/D2）

- 模块顶层只放 `import`、函数声明和少量 `addEventListener` 注册；不要放依赖其他模块状态的初始化语句。`state.js` 先求值且是叶子模块（不导入其他页面模块），`S` 对象承载原 IIFE 闭包中的全部全局变量。
- 页面模块之间可以循环导入，因为只有函数级调用；`settings.js` 负责把 `applyFontSize/applyTheme/applyLayoutFromSettings` 挂到 `S.SETTINGS_SELECTS`，避免 `state→settings→logs→state` 的加载期 TDZ。
- `js/parser.js` 仍是 UMD 经典脚本，带 `defer` 并写在模块脚本之前；页面通过 `src/core/format.js` 的 `VCSOPParser`/`requireParser()` 访问（2026-12-27 起改为惰性读取 `globalThis.VCSOPParser`），不改 parser 的 CommonJS 测试。所有经典脚本（parser.js、framework-instantiate.js、deck-framework.js、marked.min.js）都带 `defer`，并带 `?v=<版本>`；改了文件必须同时改各页面里的 `?v=`，否则浏览器继续用旧缓存（见《VCSOP-页面加载速度排查与优化建议.md》）。
- **不要在模块顶层读取全局对象**：dist 中 Vite 把模块入口放在 `<head>`，模块会先于所有 defer 经典脚本执行。`globalThis.VCSOPParser` / `VCSOPDeck` / `VCSOPFrameworkInstantiate` / `marked` 必须在函数里用的时候再读；依赖 parser 的初始化放进 `DOMContentLoaded` 之后（参考 `src/pages/main/init.js` 的 `boot()`）。
- 其余 4 个页面已在 D3 拆分（`src/pages/table-viewer/`、`prompt-library/`、`prompt-optimization/`、`prompt-historylog/`），共享 `src/core/`；各页 `index.js` 为入口，与主页面约定相同。

## 打包配置

VS Code 使用 `package.json.files` **白名单**，不再使用 `.vscodeignore`。暂存目录内容来自 Vite 产物：9 个页面HTML、`server.js`、`extension.js`、`config.json`、`README.md`、`assets/**`、`js/**`、`styles/**`、`seeds/**`、`vendor/**`、`slide-assets/**`、`plab/**`、`voice2md/**`；`package.json` 自动包含。源码 `src/**`、开发文档/脚本/测试、`vcsop/` 用户数据/logs、.coze/.manus/.mcp-results/tmp、historylog、备份、node_modules、release/dist 等不进入包。

`scripts/build-vscode.js` 先经 `scripts/build-frontend.js` 构建并自检 9 个页面与运行时静态文件（含 `js/deck-html.js` 与 `assets/fonts/source-han-serif-sc-common.woff2`；共用构建锁 `scripts/build-lock.js`，避免与 watch 抢 `dist/`），再由 `check-package-assets` 核对 **226 个必需文件**，复制运行时文件到 `tmp/vscode-package-staging` 调用本地 vsce bin，输出 `release/vibecodingsop-<version>.vsix`；最后验证实际ZIP并清理暂存。`files` 单独并不能阻止 vsce 2.x 先 glob 整个根目录，所以暂存隔离是必要步骤。无 shell/npx 调用，Mac/Windows 使用同一 Node 实现。**文件缺失、用户数据、重复条目、CRC 错误均使构建失败，旧包会被替换为本次新包；验证失败不能引用旧包。**

Obsidian 构建（`scripts/build-obsidian.js`）与 Vite 静态目录复制（`vite.config.mjs`）使用同一类排除规则：目录名 `.DS_Store`、`.historylog`、`.bak`、`__pycache__`、`node_modules`、`dist`、`release`、`obsidian-dist`、`tmp`、`coverage`、`.git`，以及后缀 `.tmp`、`.pyc`、`.log`、`.swp` 均不进入发布包。发布后可在 Mac 上自查：`find release -name '.historylog' -o -name '.bak' -o -name '.DS_Store' -o -name '*.tmp' -o -name '__pycache__'` 应无输出。

## 端口、数据目录与备份（2026-12-16 起）

**端口：固定 14729。** 独立运行、VS Code 插件、Obsidian 插件统一使用 14729，以保证页面 origin 稳定，localStorage 中的暂存与设置在重启后仍可读。同一台电脑同时打开两个实例（如两个 Vault，或 VS Code 插件与 Obsidian 插件）时，第二个会因端口占用启动失败，并提示“端口 14729 已被占用，请关闭另一个 VibeCodingSOP 实例”。不自动换端口（换端口会改变 origin）。

**数据目录（WORK_DIR）：**

| 运行方式 | WORK_DIR | 数据位置 |
|---|---|---|
| 独立运行 | 项目根目录（`config.json` 的 `dataDir` 可改） | `<数据目录>/vcsop/` |
| VS Code 插件 | 设置 `md2mind.dataDir` 或侧边栏选择的目录 | `<数据目录>/vcsop/` |
| Obsidian 插件 | Vault 根目录 + `dataDir`（默认 `EdPau3`） | `Vault/<dataDir>/vcsop/` |

**插件后端启动接口（2026-12-17 修正）**：`hosts/server.js` 导出 `startServer(port, workDir)`，目录在启动前显式切换并重置文件索引，返回 HTTP Server。Obsidian 的宿主 `require` 不支持 `require.resolve` / `require.cache`，插件不得依赖它们；VS Code 与 Obsidian 均只加载代码一次，停止/重启/切换目录再次调用 `startServer`，工作目录通过第二参数传入。停止必须等待 close 回调完成后再重新监听同一端口。此接口只改变代码与数据目录的绑定方式，不改存储格式，不迁移或删除旧目录。独立运行（`npm run serve:dist*` 或 `node hosts\server.js`）仍使用默认目录或 `MD2MIND_WORK_DIR`。回归测试见 [B 阶段验证清单](./VCSOP-B阶段验证清单.md)。

**文件与格式：**

- 2026-12-24 起实际路径（以下旧写法均已迁移到 `vcsop/`）：导图 `<数据目录>/vcsop/todos/*.md`；模板库 `vcsop/library/promptTemplateLibrary.json`、`vcsop/library/promptTemplateConfig.json`、`vcsop/library/<general|rules|llm-instructions|snippets>/*.md`；框架 `vcsop/frameworks/`；HistoryLog `vcsop/historylog/`；备份 `vcsop/backups/{todos,library,historylog}/`；日志 `vcsop/logs/`。接口名仍为 `/api/todo/*`、`/api/prompt/*`。
- 所有写入均为**原子写**（同目录临时文件 → fsync → rename），保存失败不会留下半截文件，原文件不动。
- 备份：`vcsop/backups/todos/`（旧写法 `todo/.bak/`）。每次保存前备份原文件，命名 `<原文件名>.<yyyyMMdd-HHmmss-SSS>.bak`（毫秒，同一分钟内多次保存不会互相覆盖）；内容与最新备份相同时跳过；**按文件各保留最近 N 份**（默认 50，日志面板“保存日志数”可调）；旧版分钟级命名仍可读取。
- 恢复：Markdown 面板 → 日志 Tab → “备份恢复”，选择备份后点击“恢复”；恢复前会自动备份当前文件，并清除该文件的节点暂存，避免下一次保存把旧暂存合并回来。
- 暂存（工具栏、节点信息栏的“暂存”按钮及 `Ctrl+S`；Markdown 面板的“暂存”按钮已移除）：节点草稿保存为 `{schema:2,node:<v2节点对象>,time}` 写入**浏览器 localStorage**，打开文件时只按 uuid 合并合法的 body/meta/journal 字段。暂存**不写 `vcsop/todos/*.md`、不生成备份、不产生保存日志**；只有“保存”或自动保存才落盘并备份。格式错误文件的原文保护和暂存是两回事，坏原文仍禁止保存。
  - 暂存键：节点暂存键 `vcsop.temp.node.<文件名>.<uuid>`，MD 面板旧暂存键 `vcsop.temp.md.*` 已停用，启动时清除；节点 id 即 uuid，节点增删或重新打开文件后暂存不会串到别的节点。旧版 `tempSave_*` 键启动时清除（不迁移）。暂存与设置**不随迁移带走**。
- 暂存不会覆盖画布上的修改：只有用户在 MD 编辑器里手动改过内容，点“暂存”才会把编辑器内容解析回画布；否则只保存画布当前状态（2026-12-16 修复，此前会用旧编辑器文本回退画布修改）。
  - 自 2026-12-17（B6）起，编辑过程中不再把暂存快照回灌节点；只有打开文件时合并草稿。**工具栏保存、备份保存、自动保存成功后清理该文件暂存**，避免旧草稿下次打开时覆盖新文件。打开文件本身不再生成新的暂存。
- 模板：读写统一使用 `<数据目录>/vcsop/library/<general|rules|llm-instructions|snippets>/`（按 Deck 用途分目录；插件模式下不读插件代码目录）。读取接口（`GET /api/prompt/template/:file`）兼容库中 `file` 字段的写法（`./library/general/<名>.md`，以及旧的 `./prompt/template/<名>.md`）与裸文件名，路径穿越一律拒绝。内置模板与框架只读存放在代码包 `seeds/`，首次启动补缺失文件、不覆盖，见 [维护说明](./docs/VCSOP-框架与模板配置来源维护说明.md)。编辑模板时，若标题/版本/日期改变导致文件名变化，先重命名文件再写库，失败则不改库。
- 文件名：用户输入的标题/文件名先净化（非法字符 `/\:*?"<>|` 替换为 `-`，去首尾点和空格，Windows 保留名加 `_`，超长截断，空名给默认值）；改名为已存在文件时返回 409，默认不覆盖。

## 数据迁移工具（B1/B2 起；2026-12-24 按 vcsop/ 布局重写为 v2）

迁移只处理**文件系统**（`<数据目录>/vcsop/`），不含前端代码、插件安装目录、暂存与设置（localStorage 不导出）。`--work-dir` / `--target` 请直接指向 `<数据目录>/vcsop`。工具零依赖，只用 Node 内置模块。包内 `data/` 下的路径就是 vcsop 数据根内的相对路径：`todos/ library/ frameworks/ historylog/ exports/ seed.json` 默认导出，`backups/` 需 `--with-backups`，`logs/` 需 `--with-logs`；Coze/prod 时期与 `AITaskJournal::` 旧格式处理已删除。

```bash
# 导出（--work-dir 指向 vcsop 数据根；可选 --with-backups / --with-logs）
node scripts/vcsop-data.js export --work-dir ./vcsop --out ./tmp/vcsop-export.zip

# 校验包（sha256 + CRC + manifest）
node scripts/vcsop-data.js verify ./tmp/vcsop-export.zip

# 体检当前数据目录（只读）
node scripts/vcsop-data.js doctor --work-dir ./vcsop
echo "doctor exit: $?"   # 有 error 退出码 1；warn/info 不失败

# 导入（目标目录须为空，或加 --merge；先 --dry-run 看计划）
node scripts/vcsop-data.js import ./tmp/vcsop-export.zip --target ./tmp/new-work --dry-run
node scripts/vcsop-data.js import ./tmp/vcsop-export.zip --target ./tmp/new-work

# 回滚（导入报告里会打印完整命令）
node scripts/vcsop-data.js rollback --backup <目标目录>/.migrate-backup-<时间戳> --target <目标目录>
```

- 包格式（v3）：`manifest.json`（`package: vcsop-package`、`version: 3`、`schema: vcsop/2`、`createdAt`、`appVersion`、`platform`、`files[{path,size,mtime,sha256}]`、`counts{todos,templates,frameworks,historylog}`、`tool`，最后写入）+ `data/<vcsop 内相对路径>`。默认排除 `.DS_Store`、`*.tmp`、`.git`、`node_modules`。store-only zip，UTF-8 文件名；**请用本工具导入**，不要直接解压覆盖。
- 导入步骤：校验包 → 目标非空需 `--merge` → 按顶层项（todos、library、frameworks、historylog、exports、seed.json，以及存在的 backups/logs）备份到 `.migrate-backup-<ts>/` → 解压 → NFC 与文件名净化 → 大小写冲突改名 `<名>-1.<ext>` → 原子写入 → 链接重写 → 校验 → 逐项替换 → JSON 报告（默认 `./tmp/migrate-report-<ts>.json`）。`--merge` 遇到目标同名文件**保留目标文件并记入冲突**，不覆盖。
- doctor 的 `ok` 仅取决于 **error**。error：悬空 journal 引用（同一文件内重复引用只报一次）、模板库悬空引用、缺失/重复 uuid、缺少 framework.json/skeleton、schema/JSON 错误、模板用途目录不匹配（warn）；warn：孤儿模板、`role-dir-mismatch`、缺少 title/name、没有框架目录；info：旧版 `frameworks/index.json`、`seed.json` 台账缺失、backups 统计。warn/info 不使 doctor 或 CLI 失败。
- 链接重写（幂等，`--no-links` 可关闭）：只改 `todos/*.md` 的 vcsop 块 `journal` 与模板库 `file` 字段；以 `vcsop/` 为锚截取相对路径，兼容旧 `prompt/template/` → `library/general/`、旧 `.historylog/` → `historylog/`；反斜杠转 `/`、去 `../` 与 `./`、`%20` 解码、NFC。正文、代码块、URL 不改。
- 包版本只支持 3；不做旧格式转换。
- 失败时导入会在 staging 阶段停止，不替换目标；如已进入替换阶段出错，用报告中的 rollback 命令恢复。

## 性能与缓存（B3/B4/B5，2026-12-16 起）

- **索引缓存（B3）**：`GET /api/todo/files` 仅在目录 mtime 变化（或 1 秒 TTL 到期）时重新 `readdir+stat`；服务端写入（原子写）后立即失效，外部新增/删除文件也会在下次请求刷新。文件数超过 5000 时日志打印警告。historylog 列表/搜索只对 mtime 变化的文件重新读取并缓存小写文本（>2MB 的文件不缓存，搜索时按需读取）；写入后清空缓存，搜索立即反映新内容；超过 5000 个文件打印警告。API 响应内容与格式不变。
- **静态资源（B4）**：HTML/CSS/JS/JSON/SVG/MD 带 `ETag`（`W/"<mtimeMs36>-<size36>"`）与 `Last-Modified`，浏览器下次请求带 `If-None-Match` 命中返回 `304`（无响应体）；`Cache-Control: no-cache`（允许缓存但每次校验，修改后立即生效；不再 `no-store`）。文本类型 >1KB 且客户端接受 gzip 时返回 gzip（内存缓存，键为路径+mtime，最多 64 项），带 `Content-Encoding: gzip` 与 `Vary: Accept-Encoding`。**API 响应不 gzip、不加缓存头**（保持原有语义）。
- **iframe 懒加载（B5）**：主页面 `index.html` 的 Table 视图、Prompt 的 Optimization/HistoryLog/Library 三个 iframe 初始不带 `src`，首次点击对应按钮/Tab 才加载；已加载的不重载。`prompt-optimization` 的消息链（`SELECTED_NODES_DATA`、`REQUEST_NODES`、`RELOAD_TEMPLATES`、`UPDATE_JOURNAL`、`TEMPLATE_LIBRARY_UPDATED`）保持不变。首屏不再请求 4 个 iframe 页面与 Tabulator。
- **Tabulator 本地化（B5）**：`table-viewer.html` 本地优先加载 `assets/vendor/tabulator.min.js`、`tabulator.min.css`（5.5.2），文件不存在时回退 unpkg CDN。**2026-12-18 起 Table 视图只读**：列定义无编辑器，所有行统一深色底（`#1e1e1e`）+ 亮色文字，ID 前后列不再有色差（Tabulator 默认奇数行灰白底、白字白底已用 `!important` 覆盖）；`index.html` 在 `fullRender()`/`refreshNodeViews()` 后 300ms 防抖推送 `updateData`（仅 Table 面板打开且 iframe 就绪时），子页面保留表头筛选/滚动位置；**点击行不选中**（不可选中、不高亮，不切换右侧信息栏，选中节点只在画布/右侧信息栏进行）。下载步骤见 [assets/vendor/README.md](./assets/vendor/README.md)（Mac 上用 curl，项目根目录执行）。未下载 vendor 时功能可用（需网络），R-PERF-06 在验证清单中标记“跳过”。

### 经典脚本 `?v=` 版本号维护（2026-12-27 起）

`js/parser.js`、`js/framework-instantiate.js`、`js/deck-framework.js`、`assets/marked.min.js` 是经典脚本（UMD，不经 Vite 打包，文件名没有 hash），各页面还引用了带 `?v=` 的 CSS（`styles/*.css?v=…`）。
服务端对带 `?v=` 的 js/css/图片返回 `public, max-age=31536000, immutable`（1 年，见 `hosts/server.js` 的 `staticVersioned`），浏览器会一直用缓存里的旧文件。

**规则**：改了上面任一文件（或任一 `styles/*.css`）后，必须把**所有引用它的页面**里的 `?v=` 改成同一个新值，否则浏览器最长 1 年会继续用旧缓存。

- 新值格式：`YYYYMMDD` + 两位序号（当天第 N 次修改，如 `2026122701`、`2026122702`），与 `package.json` 版本号无关。
- 引用对照（改左侧 → 改右侧页面的 `?v=`）：

| 经典资源 | 被哪些页面引用（改它就要改这些页面的 `?v=`） |
|---|---|
| `js/parser.js` | `index.html`、`prompt-optimization.html` |
| `js/framework-instantiate.js` | `index.html` |
| `js/deck-framework.js` | `prompt-library.html`、`prompt-optimization.html` |
| `assets/marked.min.js` | `index.html`、`deckscript.html`、`frameworks.html`、`prompt-historylog.html`、`prompt-optimization.html`、`voice2md.html`（`slide.html` 不引用） |
| `styles/*.css`（每个文件单独改） | 引用该 CSS 的所有 `*.html`（PowerShell：`Select-String -Path *.html -SimpleMatch 'styles/xxx.css?v='`） |

- `src/**`、Vite 打包的模块与样式**不用管**：构建后文件名带 hash，`hosts/server.js` 的 `isHashedAssetPath` 给它们 1 年 immutable 缓存，改代码重新 `npm run build` 即可。
- 新增经典脚本或新页面时：所有经典脚本 `src` 都带 `?v=`，并在 `test/p13.test.js` 里补断言。
- 症状：改了代码但页面没变 → 先看 Network 里脚本 URL 的 `?v=` 有没有变；`Ctrl+F5` 强制刷新可临时绕过。
- 自检：`npm test`（`test/p13.test.js` 检查每个页面的经典脚本都带 `?v=2026…`）。注意它**发现不了“文件改了、v 没变”**，仍需人工遵守本规则。

## 节点同步与 TodoList（B6，2026-12-17 起）

- 唯一数据源是节点字段；节点元数据、右侧配置、画布、MD 面板、TodoList 是派生视图。C1 起元数据框为只读 JSON，首行改标题请在右侧 Title/画布标题编辑；Type 改变后 JSON 的 `meta.type` 与文本前缀不再共用真源。
- 三个元数据 textarea 各自记录 `dataset.ownerId`：聚焦中切换节点不会把旧文本写到新节点；节点删除后的失焦解析丢弃。
- **正文区域默认展开与节点信息行（2026-12-18）**：正文模块默认展开（`node-body-module` 不再带 `collapsed`，`md_body_open` 默认开）；输入框上方新增只读信息行 `#bodyNodeInfo`，显示“Title：… · Type:… · Status:… · Priority:… · Module:…”，Title 超过 28 字符、Module 超过 16 字符截断并加 `…`（CSS 单行省略号兜底，悬停显示当前节点名与 uuid）；未选中节点时该行为红色“未选中节点：请先在画布中点击选中一个节点，正文不可编辑，也无法保存”，textarea 只读、清空并显示“请先选中一个节点”，保存按钮点击只提示不保存。信息行由 `panel.js` 的 `updateBodyNodeInfo(node)` 在 `refreshNodeViews`、`syncPanelFromNode`（无节点/多选）、`selection.js` 的 `clearPanel()` 中更新。
- **节点元数据折叠按钮（2026-12-18）**：`#nodeMetaModule` 标题栏新增 `#toggleMetaBtn`（`assets/icon-infobar-add.png`/`icon-infobar-reduce.png`，样式同正文折叠按钮），位于原有图标（复制、暂存、展开节点信息）右侧；点击切换 `.collapsed`，折叠时只保留标题栏，状态不持久化，默认展开。
- **正文可含 Markdown 标题（2026-12-18）**：`js/parser.js` 的 `parseDocument()` 改用 `nodeHeadings()`：只有“ATX 标题行 + 其后（跳过空行）紧跟 ```vcsop 元数据块”才被识别为节点；正文里的其它 `#` 标题原样保留为 body，`validateNodeV2()` 不再拒绝正文裸标题（保留 vcsop 围栏仍拒绝）。`test/parser.test.js` 已改写为“正文可含裸 ATX 标题（节点标题必须后跟 vcsop 块）；保留 vcsop 围栏仍拒绝”。
- **节点信息全文改为只读 JSON 预览（2026-12-18）**：`expandNodeInfoBtn` 打开的弹窗取消“编辑/目录/暂存”，只保留“预览”；JSON 按 2 空格缩进在 `<pre class="modal-json">` 中格式化显示（`modals.js` 的 `setNodeModalMode('preview')`，`S.nodeModalKind === 'json'`），不再经 Markdown 渲染压成一行。
- **Mac 的 Option = Alt（2026-12-18）**：`src/pages/main/shortcuts.js` 的 `matchCombo()` 改为按 `KeyboardEvent.code`（物理键位：`KeyC`、`ArrowUp`、`F2`…）匹配，不再依赖 `e.key`。Mac 上按住 Option 时 `e.key` 会变成特殊字符（Option+C → ç、Option+E 为重音符、Option+K → ˚ 等），这是之前“Alt+ 组合键都用不了”的原因；Windows 上 `e.code` 同样有效，Alt 行为不变。设置下拉和快捷键面板在 Mac 上显示为 Option（`macLabel()`/`applyPlatformKeyLabels()`）。Mac 上 `F2` 可能需要 `Fn+F2`，也可在设置里把“编辑标题”改为 `Option+E` 等选项。（`Option+E`、`Option+U`、`Option+N`、`Option+I`、``Option+` `` 在 Mac 上是重音“死键”，触发后若发现下次输入多出重音符号，请换用 `F2` 或其他选项。）按物理键位匹配，使用非 QWERTY 键盘布局（如 Dvorak）时以物理位置为准。
- **扩展编辑与正文弹窗（2026-12-18）**：正文、节点元数据、Title、Module 四个“扩展编辑”按钮（`expandBodyBtn`、`expandNodeInfoBtn`、`expandTitleBtn`、`expandModuleBtn`）统一提示“扩展编辑”；正文标题栏顺序为“保存 → 扩展编辑”。正文弹窗 `#bodyModal` 为**全屏 100vw×100vh**，头部用 Markdown 面板同款图标 tab（编辑/预览/目录/保存；**点击“编辑”切换编辑区显示/隐藏，点击“预览”切换预览区显示/隐藏，隐藏后另一区域占满，至少保留一个可见**），左侧编辑、右侧预览、右侧可折叠目录（`++下划线++` 由 marked 扩展渲染）。Title/Module 弹窗为只读纯文本 `#inputModal`（修复原实现把内容写进 nodeModal 元素导致空白）；节点元数据弹窗为只读 JSON（“扩展编辑信息 — 节点元数据”）。保存/关闭/`Esc` 行为与之前一致（`hasFormatErrors()` 阻止坏格式写盘）。
- **Markdown 面板只读预览 + body 内嵌（2026-12-18，方案 A）**：左侧“Markdown预览”**移除“编辑”tab**（避免反向解析与 B6 单一真源冲突），只保留预览、下载按钮（下载当前 md 文件到本机）；原“日志”tab 已移入设置面板“日志”分页。预览按节点树生成：每个节点“标题 → 可折叠 vcsop JSON 元数据 → body（Markdown）”；body 标题层级 = body 层级 + 节点层级（最多 6 级；如节点二级，body 一级变三级、二级变四级），代码围栏内不动；目录按调整后标题生成，可点击跳转；加粗/列表/表格/引用/删除线/代码/链接/层级保留；`<u>`、`<span style="color:red">`、`<!-- 注释 -->` 原样渲染（marked v15，单机自用），新增 `++下划线++` → `<u>`。实现：`md.js` 的 `buildPreviewMarkdown()`、`shiftBodyHeadings()`、`collectPreviewHeadings()`、`updateMdPreview()`；节点字段变化后 300ms 防抖刷新（`scheduleRefreshMdEditor`）。坏格式文件在预览中显示原文，修复请用外部编辑器（MD 面板无编辑入口）。
- **链接新标签页（2026-12-18）**：所有渲染出的非锚点链接（MD 预览、节点信息预览、正文弹窗、节点元数据/Title 弹窗、Prompt History Log）统一 `target="_blank" rel="noopener noreferrer"`；`href="#"` 锚点仍在页内跳转。实现：`core/utils.js` 的 `renderMarkdown()`/`hardenLinks()`，各 `marked.parse` 调用点已替换。**注意**：VSCode/Obsidian 的 iframe 内 `target=_blank` 受宿主控制，可能被拦截或改用系统浏览器，需 Mac 实测确认。
- **快捷设置字段（2026-12-18，方案 A）**：选中节点（支持多选，批量作用于所有选中节点）后：`Option/Alt+T` 循环 Type（R→F→P→R）、`Option/Alt+M` 循环 Mainline（🟢→🔴）、`Option/Alt+P` 循环 Priority（5→4→3→2→1→5）、`Option/Alt+Shift+S` 循环 Status（N→O→D→U→C），当前空值时取列表第一个。只修改节点字段（`type/mainline/priority/status`）并 `generateMetadata()`，一次 `saveState()`、一次 `fullRender()`，撤销/重做、右侧面板、TodoList、MD 预览、Table 同步；无选中时 Toast 提示，输入框/画布标题编辑/弹窗/设置打开时不响应，输入法选字不触发。全部在 设置→快捷键（新“快捷设置”组）可关闭或改键（`md_keys_json`）。与现有快捷键无冲突（`Alt+S` 保存选项默认关，Status 用 `Alt+Shift+S`）。实现：`shortcuts.js` 的 `FIELD_CYCLES`、`actCycleField()`。
- **画布快捷键（2026-12-18，方案 A）**：`src/pages/main/shortcuts.js`（`index.js` 最后加载）统一监听 `keydown`，只在“未编辑、无弹窗/设置面板”时响应，输入法选字不触发。默认：`F2` 编辑选中节点标题（复用 `addChild` 的全选编辑逻辑）；`Alt+↑/↓` 同级上移/下移（`saveStateNow` → 交换 `parent.children` → `refreshSeq()` → `fullRender()`，uuid/字段/正文不变）；`Alt+C` 折叠/展开当前节点；`Alt+←/→` 跳父节点/第一个子节点；`Alt+Shift+E/C` 全部展开/折叠；`Cmd/Ctrl+S` 保存（**默认关闭**，可能被 VSCode/Obsidian 占用）。设置→快捷键 中每项可选组合或关闭，`md_keys_json` 存储，`恢复默认` 一键还原，重复组合会 Toast 警告。方案文档：[VCSOP-画布键盘快捷键方案](./VCSOP-画布键盘快捷键方案.md)。画布上的 `Tab/Enter/Shift+Enter/Delete/Esc` 仍由 `files.js` 的全局 `keydown` 处理（未改动）。
- **正文保存快捷键（2026-12-18）**：光标在正文输入框内时，`Shift + Enter`（默认，可在 设置→快捷键 改为 `Cmd/Ctrl + Enter`、`Alt + Enter` 或关闭，键名 `md_body_save_key`）与标题栏保存按钮执行同一动作（`saveBodyNow()`，`src/pages/main/modals.js`）；`e.isComposing`/`keyCode 229` 时（输入法选字）不触发，`preventDefault` 后不换行。
- **正文保存按钮（2026-12-18）**：右侧“正文（Markdown）”标题栏新增保存图标（`#saveBodyBtn`，`assets/icon-save.png`，与“节点元数据”区域的图标按钮同位置、同样式，悬停提示“保存到文件（同工具栏保存）”）。点击时先把输入框内容同步到当前节点（只作用于 `dataset.ownerId` 与当前选中节点一致的输入框，防止切换节点后旧文本写到新节点），再调用与工具栏“保存”相同的 `saveFile()`：写文件并生成 `.bak` 备份、清理暂存。正文输入时本身已实时写入 `node.body`（`applyPanelBody`），并由自动保存定时器兜底，回车只换行；按钮用于“立即保存”。
- 排序默认值：主线/进行中按优先级 5→1，同级按 Created 早→晚；超时按逾期天数从多到少。排序手动选择后切 tab 保留；搜索 tab 不显示排序/筛选。
- 已知限制（2026-12-18 更新）：MD 面板**只读预览**，编辑入口已移除，不再存在“画布编辑覆盖手动 MD 文本”的问题；坏格式文件需用外部编辑器修复。C1 元数据 JSON 只读，正文使用独立入口，不再出现 journal 追加后失焦反向解析覆盖。
- 验证：B 阶段已由用户确认完成；C1 编码及首轮自动测试失败修复已完成，Mac 复测待执行；C2（prod 接口与前端 prod 分支删除）编码完成、待 Mac 复测，清单见 [C1 格式 v2 验证清单](./VCSOP-C1格式v2验证清单.md)。画布标题光标与元数据首行编辑两条 B6 历史行为说明保留在 [节点同步问题分析与修复方案](./VCSOP-节点同步问题分析与修复方案.md)，C1 改为只读视图后以右侧标题编辑为准。

## 自动测试

当前：`npm test`（`package.json` 的 `scripts.test` 显式列出 37 个测试文件，**420 项**，2026-12-28 第 14+15 批后全过）。PowerShell（本机）：

```powershell
npm test > tmp/full-test.log 2>&1; "exit=$LASTEXITCODE"   # exit=0 即通过
```

Bash（Mac）写法见下文 250 行附近的 `set -o pipefail` 示例（把日志名换成 `./tmp/vcsop-test.log` 即可）。以下是 2026-12-17 的历史验证脚本（当时只有 3 个文件，`server.js` 后来移到 `hosts/`，现已被 `npm test` 取代）：

```bash
node --check js/parser.js && node --check server.js && node --check scripts/vcsop-data.js && node --check test/parser.test.js && node --check test/vcsop-data.test.js
mkdir -p ./tmp
set -o pipefail
npm test > ./tmp/vcsop-c1-test.log 2>&1
rc=$?
printf 'npm test exit=%s\n' "$rc"
tail -n 25 ./tmp/vcsop-c1-test.log
test "$rc" -eq 0
```

- 不要只写目录名 `node --test test`（Node 不支持）；单独跑某个文件：`node --test test/frontend-build.test.js`（会先 `vite build`，与 14729 的 watch 共用构建锁，必要时排队）。
- 首次实跑（2026-12-17，`./tmp/vcsop-c1-test.log`）：69 项，37 通过、32 失败（parser 29、server 21、vcsop-data 19）。已按日志修复：`js/parser.js` 的 `normalizeNodeV2`/`serializeNodeV2` 无限递归、`parseError` 取值、6 级深度边界、未知元数据字段校验、`journal: null` 回退、未闭合围栏检测；测试断言改为按只读 JSON 视图 `JSON.parse(r.meta)` 取值；`scripts/vcsop-data.js` 链接重写与 doctor 校验。修复后数量仍以 Mac 复测的 `./tmp/vcsop-c1-test.log` 为准，尚未宣称通过。
- 第二轮实跑：69 项，66 通过、3 失败（均在 parser）。已修复：根节点 `_parseWarnings` 同步文档级警告；`normalizeMeta` 取值改为节点运行时字段优先（修复"画布改 Type 后保存被旧 JSON 视图改回"）；坏 `body` 类型测试改为按"保留原文 + parseError + 禁止保存"设计断言。
- 第三轮实跑（2026-12-17 16:05，用户 Mac，Node v24.21.0）：`syntax exit: 0`，**69 项全部通过、0 失败，`test exit: 0`**。当时基线为 69 项（parser 29、server 21、vcsop-data 19）。
- 2026-12-17 17:09 新增 1 项 parser 用例“旧版 v1 文件（首行无 # 标题）拒绝解析”；2026-12-17 22:20（6C）新增 1 项 server 用例“readProjectConfig：读取 debugLog，容忍注释与坏 JSON”；2026-12-17 23:45（日志方案 A）新增 3 项 server 用例（`/api/log` 写入与 tail 读取、非法/超长 body 与访问日志、5MB 轮转保留 5 份）。**预期基线 75 项**（parser 30、server 26、vcsop-data 19），待 Mac 复测确认。
- **打开文件修复（2026-12-17，仅改 `index.html`）**：打开旧版 v1 文件（首行无 `# 标题`，如 `todo/A.md`）会被解析器按设计拒绝（Q6B 不兼容旧格式），树带 `parseError` 时 `exportMD()` 必然抛错。原逻辑在该状态下再点“打开/新建”会弹“保存并备份”，点保存必然出现“保存失败: 首行必须是根节点标题…”。现新增 `hasFormatErrors()`：格式错误的树不再弹保存确认，直接打开/新建并提示“已放弃未保存的修改”；`saveFile()`、`saveFileWithBackup()` 入口也先拦截并提示“已禁止保存，请在外部编辑器修复文件格式后重新打开”（2026-12-18 MD 面板编辑已移除，原提示“请在 MD 面板修复格式”已改）。打开坏文件时的提示改为“文件格式有误（常见原因：旧版 v1 文件，或首行不是 # 标题）…”。旧版文件不会自动转换，需要人工用外部编辑器补全首行 `# 标题` 与 vcsop 元数据块。
- **UI 整改（2026-12-17，改 `index.html`、`styles/main.css`、`table-viewer.html`、`js/parser.js`、`prompt-optimization.html`、`test/parser.test.js`）**：(1) 右侧“正文（Markdown）”模块默认折叠，标题栏有展开/折叠按钮（复用节点配置信息的图标），展开后文本框填满模块，底部不再留空；(2) 节点 meta 去掉 `tags`（旧文件读取时忽略、保存不再写出；模板库 `promptTemplateTags` 不受影响）；(3) 右侧模块外边距 8→4px、内边距 3→2px，间距更紧凑；(4) Table 视图白底输入框/下拉框改黑字，单元格与表头对比度提高，表头文字被截断时鼠标悬停显示完整标题；(5) 去掉 Ctrl+ 快捷键（Ctrl+O/S/Z/Y/Shift+Z/=/−）及快捷键面板对应行，撤销/重做改为画布右下角 ↶/↷ 按钮，Ctrl+点击多选保留；(6) 设置面板扩展 6C 已实施，见下文「设置面板（6C）」。
- 节点挂载（2026-12-24）新增 `test/attach.test.js`（links 解析/往返/严格校验/上限、`/api/links/check`、对话框接口来源校验、Deck 快照与 md 输出、前端接线），当时 `scripts.test` 为 17 个文件、Windows 全量 205 项；**最新（2026-12-28 第 11 批后，新增 `test/deckscript-config.test.js`）为 34 个文件、全量 397 项 / 397 通过 / fail 0 / 退出码 0**（`npm test`，日志 `tmp/d11-full3.txt`）。**第 12 批（2026-12-28）新增 `test/deckscript-history.test.js`（6 项：路径分区 / run 记录 / 未保存 c / 移到 backups / 前端静态 / 前端行为回归）→ 36 个文件、全量 409 项 / 403 通过 / fail 0**（日志 `tmp/d12-test2.log`）。三宿主实机 UI 验收（含 Mac 系统对话框权限）待做。
- 临时目录全部在 `./tmp/` 下，测试结束自动清理；不会写系统 `/tmp`。运行时的应用日志写到工作目录 `logs/`（见下文「日志」），不属于测试临时产物。
- B6/B6.1 只改 `index.html` 与 `styles/main.css`；2026-12-17 自动测试修复另改 `scripts/vcsop-data.js` 与 `test/server.test.js` 的 Vary 断言，见 [B 阶段自动测试修复记录](./VCSOP-B阶段自动测试修复记录.md)。修复后需重新运行测试，前端 R-SYNC-01..14 仍需手工验证。

## 设置面板（6C，2026-12-17 起）

左侧工具栏「设置」按钮打开的面板分为七组：运行信息、保存与备份、备份恢复、显示、外观、行为、诊断。自动保存间隔、每个文件保留备份数与备份恢复已从 Markdown 面板的“日志”tab 迁入；日志 tab 只保留自动保存状态、同步暂停按钮与日志列表。所有设置只存在本机浏览器 localStorage（键见下表），**不写 `todo/`、`prompt/` 业务数据**；诊断开关写入项目根 `config.json` 的 `debugLog`。默认值与旧行为完全一致：13px、深色、节点 130/60/16、正文默认折叠、Ctrl+点击多选开、新建节点默认“跟随父节点”（`md_default_type` / `md_default_priority` 留空）。

| 分组 | 项 | 存储 / 接口 | 默认 | 说明 |
|---|---|---|---|---|
| 运行信息 | 工作目录、Todo 目录、Prompt 目录 | 只读 | — | 来自 `/api/config`，由插件工作目录决定，无需手工修改 |
| 保存与备份 | 自动保存间隔 | 不持久化 | 900 秒 | 30 秒 / 2 / 5 / 15 / 60 分钟；刷新页面回到 15 分钟 |
| 保存与备份 | 每个文件保留备份数 | `md_max_backups` + `/api/config/max-backups` | 50 | 10 / 50 / 200 / 500 |
| 保存与备份 | 立即备份当前文件 | — | — | 调用 `saveFileWithBackup()`（保存 + `.bak`） |
| 备份恢复 | 当前文件备份下拉、刷新、恢复 | `/api/todo/backups`、`/api/todo/restore` | — | 恢复前会先自动备份当前内容 |
| 显示 | 优先级色带、状态色带、网格背景 | `md_style_*` | 开 | 立即生效、刷新保留 |
| 显示 | 正文默认展开 | `md_body_open` | 开（2026-12-18 起，原为关） | 下次打开页面时生效；用户显式设置过则以设置为准 |
| 外观 | 字体大小 | `md_font_size` | 13 | 12 / 13 / 14 px（右侧信息栏与设置面板） |
| 外观 | 主题 | `md_theme` | dark | 亮色为试验：只作用于主窗口画布与面板，Table / Prompt 子页面仍为深色 |
| 外观 | 节点宽度、水平间距、垂直间距 | `md_node_width`、`md_h_gap`、`md_v_gap` | 130 / 60 / 16 | 修改后 `window.vcsopLayout.set()` 重新布局；不影响文件格式 |
| 行为 | 新建节点默认 Type / Priority | `md_default_type`、`md_default_priority` | 跟随父节点（空） | 留空=新建节点继承父节点（根节点回退 R / 2️⃣）；选 R/F/P、1-5 后所有新建节点（含根节点与子节点）都使用该固定值。2026-12-17 修正：原实现是“先继承父节点、父节点为空才用默认值”，导致父节点为 F 时选 R/P 不生效 |
| 行为 | Ctrl + 点击多选节点 | `md_ctrl_multi` | 开 | 关闭后 Ctrl+点击只单选 |
| 快捷键 | 正文输入框内保存 | `md_body_save_key` | `shift-enter` | 可选 `Shift+Enter` / `Cmd+Enter`（Windows 为 `Ctrl+Enter`）/ `Alt+Enter` / 关闭；只在右侧“正文（Markdown）”输入框内生效，保存动作与工具栏保存完全相同（写文件 + `.bak` 备份 + Toast 提示），普通 `Enter` 仍为换行，输入法选字中不触发。若宿主占用该组合（VSCode / Obsidian / 浏览器），换用 `Cmd+Enter` 或关闭。画布快捷键方案见 [VCSOP-画布键盘快捷键方案](./VCSOP-画布键盘快捷键方案.md) || 快捷键 | 画布快捷键（编辑标题/排序/折叠/跳转/展开全部/保存） | `md_keys_json` | 见上文 | 设置→快捷键 中逐项选择组合或“关闭”，支持“恢复默认”；`Cmd/Ctrl+S` 默认关闭。只在未编辑时生效，输入框/画布标题编辑中不响应；`md_keys_json` 格式 `{动作: 组合}`，组合为 `F2`、`Alt+Up`、`Alt+Shift+E`、`Mod+S`（Cmd/Ctrl）等，`off` 表示关闭 |
| 诊断与日志 | 调试日志（debug 级详细日志） | `config.json` 的 `debugLog`，`POST /api/config/debug` | false | 环境变量 `MD2MIND_LOG_LEVEL` 优先；写回时保留其他键。info/warn/error 始终写入 server.log，debug 级（每个请求等）只在开启时写 |
| 诊断与日志 | 日志存放路径 / 复制日志目录 | `/api/config` 的 `logDir/serverLog/clientLog` | — | `<workDir>/logs/server.log`、`<workDir>/logs/client.log` |
| 诊断与日志 | 查看 server.log / client.log（最近 200 行） | `GET /api/log/tail?stream=server\|client&lines=200` | — | 弹窗展示，支持刷新、Esc/点遮罩关闭 |

实现要点：`index.html` 的 `#settingsPanel` 位于主脚本之前；`readSetting()/writeSetting()` 读写 localStorage，`initSettingsExtra()` 在 `DOMContentLoaded` 绑定；`server.js` 的 `logLevel` 改为 `let` 并由 `applyDebugLogFromConfig()` 读取；亮色主题样式在 `styles/light-theme.css`（`body.vcsop-light`）。

## 日志（方案 A：server.log + client.log，2026-12-17 起）

目的：出问题时能按文件、按功能快速定位，同时不把节点正文写进日志。日志目录是**运行时数据**，位于工作目录下：独立运行/VS Code 为项目根 `vcsop/logs/`，Obsidian 为 `Vault/<dataDir>/vcsop/logs/`（默认 `EdPau3/vcsop/logs/`）；`.gitignore` 已含 `logs/`，VS Code `files` 白名单、`build-obsidian.js`、`vite.config.mjs` 均排除 `logs/`，迁移工具导出整个 `vcsop/`（含 `logs/`、`backups/` 仅在 `--with-backups` 时），不会碰到代码目录。

| 文件 | 写入方 | 记录内容 |
|---|---|---|
| `server.log` | `server.js` 的 `logInfo/logWarn/logError/logDebug` | 启动与工作目录（`Server config`）、非 GET 的 API 写操作与 4xx/5xx（`res.on('finish')`：POST 成功记 info，4xx 记 warn，5xx 记 error；GET 成功不记）、备份/清理、配置变更（debugLog）、调试级时每个请求 |
| `client.log` | 前端 `clientLog()` → `POST /api/log` | 解析失败、保存失败（`addLog('failed')` 与 `showToastMsg` 的“保存失败/加载失败/备份…”）、Builder journal 追加与被拒绝、设置变更（`md_*` 键）、调试开关切换、`window.onerror`、`unhandledrejection` |

- 格式：JSON Lines，每行 `{"t": ISO 时间, "level": debug|info|warn|error, "msg": 摘要, "data": 摘要对象或 null}`；msg ≤ 2000 字符、data ≤ 4000 字符；**不记录节点正文**，只记文件名/uuid/错误摘要。
- 轮转：每个文件达到 5MB（`LOG_MAX_BYTES`）时轮转为 `server.log.1`，旧档依次后移，保留 5 份（`LOG_KEEP`，`.1`~`.5`）。写入失败只忽略，不影响保存等主流程。
- **异步批量写入（2026-12-27 起，第 8 轮批次 1 C）**：`logInfo/logWarn/logError/logDebug` 只把行放进内存队列（时间戳取调用时刻），下一轮事件循环用 `fs.promises` 批量写入（同一文件一批只 open/write/close 一次），请求处理期间不再同步读写日志文件。`GET /api/log/tail` 读取前、`POST /api/log` 响应前、进程退出前会先把该文件队列同步落盘，读到的是完整内容；进程被强杀时最多丢失最后几毫秒内的日志。
- `POST /api/log`：前端上报，body 上限 64KB（超出 413），非法 JSON 400，未知 level 归为 info；`GET /api/log/tail?stream=server|client&lines=200`：返回 `{stream, file, lines[]}`（lines 为原始行字符串，最多 500 行）。
- 设置面板「诊断与日志」：显示日志路径、复制日志目录、查看最近 200 行（server/client）；调试日志开关只控制 debug 级，info/warn/error 始终记录。
- 前端 `clientLog()` 在浏览器离线（`navigator.onLine === false`）或最近一次请求确认服务已停止时跳过上报，避免控制台/网络面板刷屏；下一次成功请求后自动恢复。
- 节点挂载日志（2026-12-24）：前端 `attach.*`（load/render/preload/save/open/cancel/pick/dialog/add.*，含 `attach.dialog.fallback`、`attach.dialog.browse`），服务端 `[links] check`（批量校验条数与结果统计）、`[attach] dialog.open/result`（平台、退出码、是否取消；不记录文件内容）和 `[attach] dialog.browse`（浏览目录路径与条目数）。
- 验证用例 LOG-01..06 见 [设置与日志整改验证](./VCSOP-设置与日志整改验证.md)。

## 许可证

MIT

- **紧凑行号**（2026-12-18）：正文编辑框（右侧“正文”框、扩展编辑信息左侧编辑器）左侧显示行号栏，随滚动同步；节点元数据 / 节点信息全文（v2 JSON 只读文本框）**不显示行号**（2026-12-18）；Markdown 预览（MD 面板、扩展编辑信息预览、节点信息预览）每个块左侧显示其源文本起始行号（近似映射）。实现：`src/core/lineNumbers.js`，样式 `.ln-*` 在 `styles/main.css`。

- **软换行**（2026-12-18，方案 A）：预览渲染开启 GFM `breaks: true`，段落内单个回车即换行，不必补两个空格；只改预览，不改保存的 .md 文件。实现：`src/core/utils.js` 的 `ensureMarkedExtensions()`。

- **节点元数据折叠联动**（2026-12-18）：折叠“节点元数据”后，右侧“正文”模块伸展占满剩余高度（`.node-body-module.meta-collapsed`）；展开元数据后正文恢复 170px。

- **Table 视图标题**（2026-12-18）：表格工具栏左侧显示“Table视图”（左对齐，刷新/导出按钮在右），字体样式与“正文”模块标题一致。

- **显示行号开关**（2026-12-18）：设置 → 显示 → “显示行号”（默认开，localStorage 键 `md_line_numbers`，立即生效，刷新后保留）；关闭后编辑区行号栏与预览块行号均隐藏。

- **行号开关修复**（2026-12-18）：关闭“显示行号”后再打开，编辑区左侧重新留出 30px，行号不再压住文字（`src/core/lineNumbers.js` 每次同步都按开关状态设置 padding）。
- **右侧信息栏高对比度**（2026-12-18）：`#infoPanel` 文字纯白（`#fff`），模块/输入框/正文/元数据底纹纯黑（`#000`），边框 `#4a4a4a`。

- **亮色主题下的左侧工具栏**（2026-12-18）：亮色主题时左侧工具栏仍保持深色（`#252525`，悬停 `#505050`），与深色主题一致，白色图标可见。

- **亮色主题下的底部图标栏**（2026-12-18）：思维导图底部缩放/布局/撤销/快捷键图标在亮色主题下为黑色底纹（`#000`，悬停 `#505050`）、白色图标，对比度更高。

- **亮色主题范围重定义**（2026-12-18）：亮色（试验）只作用于画布（背景、节点、连线、网格）。左侧工具栏、底部图标栏、工具栏展开的面板（MD 预览、节点信息、TodoList、Table、Prompt、设置）、右侧信息栏、右下角“关/开信息栏”按钮、所有弹窗（节点弹窗、确认框、文件选择、日志查看器、快捷键面板）均保持深色：黑底、白/浅色文字。实现方式：`styles/light-theme.css` 对面板/弹窗容器重置深色 CSS 变量，不再维护逐条亮色覆盖（文件从 313 行精简为 99 行）。

- **移除左侧工具栏“节点信息”**（2026-12-18）：删除工具栏“节点信息”按钮及对应的左侧滑出面板（JSON 编辑/预览/目录/暂存）。右侧“节点元数据”区域的“节点信息全文/扩展编辑”不受影响；删除代码见 md.js（updateNodeInfoPanelContent/updateNodeInfoPreview/generateNodeInfoToc 及事件）、state.js 对应状态、panel.js/selection.js 调用。图标 assets/icon-nodeinfo.png 已不再被引用（可后续清理）。

- **修复页面空白（2026-12-18）**：MD 面板旧“节点”区（mdNodeContent/mdNodeTabEdit 等）元素已在早前改版删除，但 md.js 仍对其调用 `addEventListener`，模块加载时抛错导致整个页面不渲染（画布/右侧区/设置均异常）。已删除 md.js/state.js/panel.js/logs.js 中全部 md-node 残留代码（updateNodePanel/updateNodePreview/generateNodeToc 及相关监听），并在 `tmp/scan_ids.py` 中增加了“JS 引用的 id 必须在 index.html 中存在”的静态检查（动态创建的 logViewer* 除外）。

## 日志时间与 Markdown 面板下载（2026-12-18）

- 设置 → 查看日志：日志文件内时间戳为 UTC ISO 格式（`2026-12-18T06:33:12.345Z`），查看器统一转换为**本机时区**显示（`2026-12-18 14:33:12`）；备份列表时间同样按本机时区显示。
- Markdown 面板右上角“下载”按钮：把当前画布内容序列化为 v2 文档（与保存内容一致，格式错误时 Toast 提示且不下载），以当前文件名下载到本机（浏览器默认下载目录）。原“下载暂存”“暂存”按钮及其 localStorage 键已移除。

## 设置分页与聚焦正文快捷键（2026-12-18）

- 设置面板顶部直接是分类选项卡（不再有“设置”标题，关闭按钮在右侧；均保持深色主题，间距紧凑）。**2026-12-27 现行页签**：配置（工作目录（可读写）配置、Slide / DeckScript / plab 目录、voice2md、模型配置等，内容按需懒加载）/ 大模型API（语音识别账户、文本生成账户，各账户独立折叠）/ 备份（运行信息、保存与备份、备份恢复，单击本地模式）/ 外观（色带、网格、正文默认展开、行号、字号、主题、节点宽高间距）/ 快捷键（正文保存键、画布快捷键表、新建节点默认 Type/Priority、Ctrl 点击多选）/ 日志（当前文件、模板库、自动保存状态与同步暂停、调试开关、日志路径、server.log / client.log 查看器、同步日志列表）。日志页：当前文件、模板库、自动保存状态与“同步暂停”（单行紧凑显示，无“选择文件”按钮，切文件请用工具栏“打开”）、本次会话同步日志（时间 | 文件名按内容完整显示、超过 60% 宽才省略 | 消息紧跟文件名）。Markdown 面板不再有“日志”按钮。
- 快捷键新增 `focusBody`（默认 Option+B，Windows：Alt+B；设置→快捷键可改为 Alt+Enter / Alt+Shift+B 或关闭）：选中单个节点后，自动打开右侧信息栏、展开“正文”模块，并把光标放到正文末尾；未选中或多选时 Toast 提示。所有组合键仍按物理键位（e.code）匹配，输入法选字不触发。
