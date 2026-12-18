# AGENTS.md

## 项目概述

VibeCodingSOP（VCSOP-md2mind）是一个思维导图编辑器，支持 Markdown 导入导出、节点元数据管理、Prompt 模板库，可在三种模式下运行：独立 HTTP Server / VS Code 插件 / Obsidian 插件。

## 技术栈

- 前端：原生 HTML/CSS/JavaScript；**D1/D2（2026-12-18 起）主页面为 ES modules（`src/`），入口 `src/pages/main/index.js`**，index.html 不再有内联脚本；**D3（2026-12-18 起）其余 4 页也已拆成 ES modules**，入口分别为 `src/pages/table-viewer/index.js`、`prompt-library/index.js`、`prompt-optimization/index.js`、`prompt-historylog/index.js`
- 格式：vcsop schema 2（不兼容旧格式）；`js/parser.js` 为经典脚本 UMD，无 DOM/Node 外部依赖，C1 不迁移到 ESM，D1 才做模块化适配
- 依赖：marked.js（本地 `assets/marked.min.js`）；Vite 8.4.4 为开发依赖，当前五页构建产物 `dist/` 尚未接入插件发布（D4）
- 第三方：Tabulator 5.5.2（`assets/vendor/` 本地优先，缺失时回退 unpkg CDN；仅 Table 视图使用）
- 存储：localStorage（暂存）+ 文件系统（持久化）
- 离线优先（2026-12-18）：无外部字体（main.css 不再 @import Google Fonts，系统字体回退 Songti SC/STSong）、无外部脚本；favicon 本地（/assets/icon-logo.png，server.js 映射 /favicon.ico）；Tabulator 本地优先（assets/vendor 已含 5.5.2）
- 运行模式：独立 HTTP Server / VS Code 插件（Extension Host + iframe）/ Obsidian 插件（Electron + iframe，桌面端 only）

## 目录结构

```
/workspace/projects/
├── index.html                  # 主页面（思维导图 + Markdown面板 + 节点信息）
├── src/                        # 前端 ES modules（D1/D2）
│   ├── core/                   # 共享层：config、utils、toc、format（parser 适配）、store、logger、api/client、ui/toast、ui/confirm
│   ├── pages/table-viewer/     # D3：loader（Tabulator 本地优先/CDN 回退）、app、ui（表头悬停提示）、index
│   ├── pages/prompt-library/   # D3：state（含 filters）、utils、api、render（分组/计数/折叠/搜索筛选/组内拖拽排序）、modal（导入/编辑，名称+类型必填，标签/模型 3 列网格）、index
│   ├── pages/prompt-optimization/ # D3：state、utils、api、metadata（节点卡片）、workspace（文件树）、template（模板集成）、filters（筛选/结果/常用）、selected（已选）、builder（Builder-md/json）、index
│   ├── pages/prompt-historylog/ # D3：api（mode/q/types）、render（列表/新标记/常驻分页/Markdown/目录）、index（按高度算每页条数、RELOAD_HISTORYLOG 自动刷新）
│   └── pages/main/             # 主页面 20 个模块：state、storage、tree、history、layout、selection、panel、nodeops、md、files、table、logs、todolist、prompt、modals、settings、libraryConfig、init、index、shortcuts
├── table-viewer.html           # Table视图独立页面（Tabulator表格）
├── prompt-library.html         # Prompt Library独立页面（iframe嵌入Prompt面板第3个Tab）
├── prompt-optimization.html    # Prompt Optimization页面（iframe嵌入Prompt面板第2个Tab）
├── prompt-historylog.html      # Prompt History Log页面（iframe嵌入Prompt面板第4个Tab）
├── styles/
│   ├── main.css                # 主样式
│   ├── theme-enhanced.css      # 增强主题（设置开关控制）
│   ├── table-viewer.css        # Table视图样式
│   ├── prompt-library.css      # Prompt Library样式
│   ├── prompt-optimization.css # Prompt Optimization样式
│   └── prompt-historylog.css   # Prompt History Log样式
├── assets/                     # 图标资源（仅保留被引用的文件）
│   ├── marked.min.js           # Markdown渲染库（被 index.html / prompt-historylog.html 引用）
│   ├── icon-logo.png           # 插件图标 / 工具栏图标
│   ├── icon-open.png           # 打开文件夹按钮图标
│   ├── vendor/                 # 可选第三方本地文件（tabulator.min.js/.css，见 README.md）
│   └── ...                     # 各类功能图标（详见 assets/ 目录）
├── js/
│   ├── parser.js               # C1 v2 解析/校验/序列化/围栏扫描，浏览器与 CommonJS 共用
│   ├── config.js               # 全局配置参数（已内联到 index.html，保留参考）
│   ├── toc.js                  # 目录生成工具
│   └── utils.js                # 通用工具函数
├── server.js                   # HTTP 服务（支持独立运行 / 被 extension.js require）
├── extension.js                # VS Code 插件入口（WebviewProvider + Server 管理）
├── package.json                # VS Code Extension Manifest + npm 脚本
├── .vscodeignore               # 打包 .vsix 时排除的文件
├── config.json                 # 运行时配置（debugLog 等）
├── data/                       # 数据目录（运行时生成）
│   └── todo/                   # Markdown文件存储
│       └── .bak/               # 自动备份目录
├── prompt/                     # Prompt模板库
│   ├── promptTemplateConfig.json   # 模板类型/标签枚举配置
│   ├── promptTemplateLibrary.json  # 模板业务数据
│   └── template/               # 模板MD文件存储
├── obsidian/                   # Obsidian 插件源码
│   ├── manifest.json           # 插件元数据（id / version / isDesktopOnly）
│   ├── main.js                 # 插件入口（启动 Server / Ribbon Icon / 设置面板）
│   └── styles.css              # 插件样式（iframe 容器尺寸）
├── scripts/                    # 构建脚本
│   ├── build-obsidian.js       # Obsidian 插件打包脚本（复制前端资源到 obsidian-dist/）
│   ├── build-release.js / build-vscode.js  # 插件打包脚本
│   └── vcsop-data.js           # 数据迁移工具（export/verify/import/doctor/rollback，零依赖）
├── test/                       # 自动测试（parser.test.js、server.test.js、vcsop-data.test.js）
├── tmp/                        # 验证日志与临时产物（gitignore，可整体删除；不写系统 /tmp）
├── docs/                       # 文档
│   └── obsidian-plugin-assessment.md  # Obsidian 插件可行性评估报告
├── obsidian-dist/              # 构建输出（gitignore，Obsidian 插件安装包）
└── DESIGN.md                   # 设计规范
```

**已删除的遗留文件（不影响功能）：**
- `assets/node.css` / `assets/node.html` —— 旧版独立节点编辑器，功能已合并到 index.html 弹窗
- `assets/icon-F.jpg` / `assets/icon-P.jpg` / `assets/icon-R.jpg` —— 未被引用，项目中只使用 -mini.jpg 版本
- `js/event-bus.js` —— 未被任何文件引用

## 模块索引

### VS Code 插件模块（extension.js）

| 模块名 | 主要函数/类 | 职责 |
|--------|------------|------|
| Sidebar Provider | `VibeCodingSOPSidebarProvider` | Activity Bar 控制面板（启动/停止/打开设置） |
| Server 管理 | `ensureServer(context)` | 首次加载 server.js，复用模块；调用 `startServer(port, workDir)` 显式传递工作目录，不清理 require.cache |
| 工作目录 | `selectWorkDir()` / `ensurePromptDefaults()` | 文件夹选择器 + 首次运行时复制默认模板到工作目录 |
| Webview | `openEditorPanel()` | 创建 WebviewPanel，iframe 嵌入本地服务 |
| 命令注册 | `activate()` | 注册 open / selectWorkDir / stopServer 命令 |

### Obsidian 插件模块（obsidian/main.js）

| 模块名 | 主要函数/类 | 职责 |
|--------|------------|------|
| 插件主类 | `VibeCodingSOPPlugin` | 继承 Obsidian `Plugin`，管理生命周期 |
| Server 管理 | `startServer()` / `waitForListening()` / `stopServer()` / `restartServer()` / `forceStopServer()` | 状态为 stopped/starting/running/stopping/error；并发启动复用 Promise，停止等待 close 回调；超时先展示原因，强制停止需用户确认；只关闭自有实例；模块只 require 一次，通过 `server.js` 的 `startServer(port, workDir)` 显式切换目录，不使用 Obsidian 不支持的 require.resolve/require.cache |
| 状态同步 | `getStatus()` / `onStatusChange()` / `notifyStatus()` | 端口只在 listening 后展示；设置页/视图事件订阅，关闭时退订；Promise 清理后再次刷新按钮，无后台状态轮询 |
| 启动失败恢复 | `onload()` / `handleRuntimeError()` / `handleUnexpectedClose()` | 先注册视图/Ribbon/命令/设置，再尝试启动；失败仍可打开设置并重试；EADDRINUSE 不终止其他实例 |
| 工作目录 | `getWorkDir()` | Vault 根目录 + `settings.dataDir`（默认 `EdPau3`） |
| 视图容器 | `VibeCodingSOPView` | `ItemView` 子类，WorkspaceLeaf 中嵌入 iframe；启动/停止/失败显示状态覆盖层和重试按钮；关闭视图不停服务 |
| Ribbon 图标 | `addRibbonIcon()` | 左侧功能区按钮，点击打开视图 |
| 设置面板 | `VibeCodingSOPSettingTab` / `ConfirmServiceActionModal` | 原生设置页：状态、地址复制、打开/启动/停止/重启、失败重试、目录重启提示；停止/重启/强制停止需确认；`hide()` 退订状态 |
| 默认模板 | `ensurePromptDefaults()` | 每次启动/重启对当前目录补齐缺失的默认 Prompt 文件，不覆盖已有文件 |

2026-12-17 服务控制为 A 方案；后续 Obsidian 实机发现宿主 require 不支持 require.resolve/cache，因此补充 server.js 启动参数、extension.js 显式目录传递及对应测试，未改 index.html/存储格式。当前尚未运行 `node --check`、`npm test` 或 Obsidian UI 验证；见 [服务控制方案与实现记录](./VCSOP-Obsidian服务控制方案.md) 和 B 清单 R-PLT-03～09。

### 后端 API（server.js）

| 接口 | 方法 | 功能 |
|------|------|------|
| `/api/prompt/config` | GET | 读取 `prompt/promptTemplateConfig.json` |
| `/api/prompt/config` | POST | 2026-12-18 Q1：保存 Library 配置（类型/标签/作用域/模型，需为 JSON 对象），自动备份，`writeAtomic` 写入；客户端随后同步模板库 |
| `/api/prompt/library` | GET | 读取 `prompt/promptTemplateLibrary.json` |
| `/api/prompt/library` | POST | 保存模板库 JSON（自动备份到 `todo/.bak/`） |
| `/api/prompt/template` | POST | 保存模板 MD 文件（自动备份到 `todo/.bak/`） |
| `/api/prompt/template/:file` | GET | 读取单个模板 MD 文件内容；兼容 `prompt/template/<名>.md`、`./prompt/template/<名>.md` 与裸文件名（路径穿越拒绝） |
| `/api/config/debug` | POST | 6C：写 `config.json` 的 `debugLog`（保留其他键），重载日志级别；返回 `debugLog/logLevel` |
| `/api/todo/files` | GET | 列出 `todo/*.md`（name/size/modified）；目录 mtime 变化或 1s TTL 到期才重建（B3） |
| `/api/prompt/historylog` | GET | 分页列出 historylog（`page/limit`）；2026-12-18：`mode=name/title/recent5/day1/week7` + `q`（文件名 / 文件名+内容 JSON title / 最近5个 / 最近1天 / 最近1周），`types=md,json` 筛选；旧参数 `searchType=uuid`（文件名）/`keyword`（内容）仍兼容；内容搜索只读 mtime 变化的文件（B3） |
| `/api/prompt/historylog` | POST | 写 Builder 生成文件（保留 `.md/.json`，基名净化）；2026-12-18：同名已存在返回 **409 `{error:FILE_EXISTS, file}`**，不覆盖、不 +1；`overwrite:true` 仅供测试/维护 |
| 静态文件 | GET | `ETag`/`Last-Modified`、`If-None-Match` → 304；文本资源 >1KB 且接受 gzip 时压缩（B4）；API 响应不受影响 |
| 插件启动接口 | `startServer(port, workDir)` / `configureWorkDir()` | 启动前设置工作目录、todo/prompt/备份路径并重置索引；不依赖模块缓存。控制器复用模块，先完成旧实例 close 再重新 listen |

### 迁移工具（scripts/vcsop-data.js，B1/B2）

| 模块名 | 主要函数 | 职责 |
|--------|----------|------|
| zip 编解码 | `crc32()` / `buildZip()` / `readZip()` | store-only zip，UTF-8 文件名（0x0800），CRC 校验，不依赖第三方 |
| 文件名规则 | `sanitizeSegment()` / `sanitizeEntryName()` / `uniqueName()` | 非法字符、Windows 保留名、超长截断、NFC；大小写冲突改名 `<名>-1.<ext>` |
| 链接重写 | `rewriteRef()` / `rewriteTodoText()` / `rewriteLibrary()` | 幂等；只改 v2 `vcsop` 块 `journal`、旧版 `AITaskJournal::` 行的 `[[...]]`/`](...)`、模板库 `file`；正文与 URL 不改 |
| 导出/校验 | `exportPackage()` / `verifyPackage()` | `manifest.json`（package/version/schema/createdAt/appVersion/platform/files[sha256]/counts/tool，最后写）+ `data/**`；默认不带 `.bak`、`.DS_Store`、`*.tmp` |
| 导入 | `importPackage()` | 校验 → 目标非空需 `--merge` → 备份 `.migrate-backup-<ts>/` → 净化/NFC → 原子写 staging → 链接重写 → 替换 → 校验 → JSON 报告（`./tmp/migrate-report-<ts>.json`，`--report` 可指定） |
| 体检 | `doctor()` | 复用 `scanMetadataBlocks()` / `validateNodeV2()`：非法 meta/journal、UUID（大小写去重）、正文保留围栏、schema/JSON、悬空引用、文件名、孤儿模板与备份统计；仅 error 使 ok=false/退出码 1，warn/info 不失败；不转换旧格式 |
| 回滚 | `rollback()` | 当前 `todo/`、`prompt/` 移到 `.migrate-failed-<ts>/`，备份内容移回 |
| CLI | `main(argv)` | 子命令 export/verify/import/doctor/rollback；退出码 0 成功、1 校验失败、2 用法/目标非空 |

测试：`test/vcsop-data.test.js`（zip/CRC/UTF-8、导出→校验→导入、篡改检测、大小写冲突、NFC、链接重写幂等、doctor、rollback、CLI）；`npm test` 为 `node --test test/parser.test.js test/server.test.js test/vcsop-data.test.js`，临时目录在项目根 `tmp/` 下并自动清理。B 阶段已由用户确认完成；C1 首轮 Mac 实跑 69 项（37 通过、32 失败，parser 29/server 21/vcsop-data 19），已按日志修复 `js/parser.js` 无限递归、`parseError` 取值、深度/未知字段/`journal: null`/未闭合围栏校验、测试断言按 `JSON.parse(r.meta)` 取值，以及 `scripts/vcsop-data.js` 链接重写与 doctor；修复后待 Mac 复测，未宣称通过。日志为 `./tmp/vcsop-c1-test.log`，不写系统 `/tmp`。

### C2：Coze/prod 遗留清理（2026-12-17 起）

- `server.js`：删除 `isProd`、`COZE_PROJECT_ENV`、`/tmp` 数据根、`PROD_BAK_DIR`、`cleanupOldBackupsProd()`、`files-prod`/`read-prod`/`save-prod`/`archive-prod`、上传的 `env` 字段与 `targetEnv`、Coze `/download`（`git ls-files` + tar + `/tmp`，同时移除 `child_process`）；`DATA_ROOT` 恒为 `WORK_DIR`；上传改用 `writeAtomic`，`bodySize` 累积上限 `MAX_BODY_SIZE`；`/api/config` 只返回 `workDir/localTodoDir/maxBackups`；启动日志打印 `WORK_DIR/TODO_DIR/BAK_DIR/PROMPT_DIR`。
- `/api/todo/archive` 修复：原代码注册两个 `req.on('data')`，请求体被重复拼接导致 `JSON.parse` 失败；文件不存在返回 404。
- `index.html`：删除“网络生产环境”tab、`currentFileEnv/currentTab/prodSelectedFile/switchTab/updateTabDisplay`、`loadTodoFileWithEnv`、`pendingOpenEnv/pendingArchiveEnv`、`uploadFile(env)`、`saveFileWithBackup` 的 `save-prod` 分支、`appConfig.isProd`、`addLog` 的 prod 分支、设置面板“网络生产环境 todo 文件夹”；日志面板选择文件按钮改为 `showFilePicker()`（原代码引用不存在的 `filePickerList` 元素）；`/api/config` 初始化不再读 `isProd`，Prompt 路径固定 `workDir/prompt/`。
- `config.json` 只保留 `debugLog`；`config.js` 工作目录由 `startServer(port, workDir)` 或 `MD2MIND_WORK_DIR` 决定。

### 共享格式 parser（js/parser.js，C1）

| 模块名 | 主要函数 | 职责 |
|---|---|---|
| 解析 | `parseDocument()` | `# 标题` + ```vcsop JSON``` + 正文；标题层级推导树，围栏内标题不解析；**2026-12-18 起**只有“标题行后紧跟 vcsop 块”才是节点，正文裸 `#` 标题保留为 body（`nodeHeadings()`）；JSON title/id 优先，缺/重复 uuid 修复并警告；坏 JSON/字段/深度保留完整 raw（BOM 除外），parseError 禁止保存 |
| 序列化 | `serializeDocument()` / `serializeNodeV2()` | 固定 schema/id/title/meta/journal/body 顺序、meta 顺序、2 空格 JSON、NFC/LF；无效树抛 Error；缺 id 可生成，生成重复 id 二次校验拒绝 |
| 校验 | `validateNodeV2()` | 严格 UUID/Type/Status/meta 字段/journal/正文保留围栏/6 级深度/重复 id；运行时字段优先，meta/nodeInfo 只是派生 JSON |
| 编辑 | `addJournal()` / `appendJournal()` | 只改 journal[] 数组，不改正文；相对路径校验、去重、幂等，围栏内伪 vcsop 不参与改写 |
| 围栏扫描 | `scanMetadataBlocks()` | 共享扫描器，支持 ` 与 ~ 围栏及长度关闭规则；返回 JSON 行范围/未闭合错误，迁移工具只改真实元数据 |

### C1 页面接入与错误保护

`index.html` 已引入 parser；`createNode()`、`generateMetadata()`、`parseMD()`、`exportMD()`、`collectFormatErrors()`、`previewMD()`、新建文件统一使用 v2。三个元数据 textarea 与节点全文弹窗只读，右侧 `nodeBodyTextarea` 是正文编辑入口（`applyPanelBody()`），不重建画布、不跳光标。暂存快照为 `{schema:2,node:<v2 object>,time}`，恢复仅按 uuid 合并合法 body/meta/journal。坏根/子节点保护完整原文（MD 面板只读预览，修复用外部编辑器），但保存/自动保存/窗口隐藏保存/Builder journal 追加均被阻止。Builder 输出 `kind:'vcsop-builder'` 数据包，非 todo 单根树文档。正文可用裸 ATX 标题（2026-12-18 起；只有标题后紧跟 vcsop 块才算节点），保留的 vcsop 围栏需放代码围栏；不要恢复 nodeInfo 反向解析。详见 [C1 计划](./VCSOP-C1格式v2执行计划.md)、[C1 验证清单](./VCSOP-C1格式v2验证清单.md)。

### server.js 缓存与静态资源（B3/B4）

| 模块名 | 主要函数 | 职责 |
|--------|----------|------|
| 文件列表索引 | `listTodoFiles()` | `{dirMtimeMs,files,at}`；目录 mtime 不变且未过 1s TTL 直接返回；`writeAtomic` 置 dirty；>5000 文件警告 |
| historylog 索引 | `listHistoryFiles()` / `historyMatches()` | `Map<name,{mtimeMs,lowerText}>`，只读 mtime 变化的文件；>2MB 不入缓存；写入后清空 |
| 静态服务 | 静态分支（`fs.stat` → ETag） | `ETag: W/"<mtimeMs36>-<size36>"`、`Last-Modified`、`If-None-Match` → 304；`Cache-Control: no-cache`；`gzipSync` + 内存缓存（路径+mtime，最多 64 项）；API 响应不变 |

### index.html / table-viewer.html（B5）

| 模块名 | 主要函数 | 职责 |
|--------|----------|------|
| iframe 懒加载 | `ensureIframeLoaded(id)`、捕获阶段 `click` 监听 | Table 与 Prompt 三页 iframe 初始无 `src`（用 `data-src`），首次点按钮/Tab 才加载，已加载不重载；Optimization 消息链（SELECTED_NODES_DATA / REQUEST_NODES / RELOAD_TEMPLATES / UPDATE_JOURNAL / TEMPLATE_LIBRARY_UPDATED）不变 |
| Tabulator 本地化 | `window.__vcsopStartTableApp` / `window.__vcsopTableApp` | 本地 `assets/vendor/tabulator.min.js/.css` 优先，失败回退 CDN；加载完成才执行表格代码并发送 `iframeReady`（不再依赖 window load） |
| Table 视图只读（2026-12-18） | `COLUMNS`（无 editor）、`renderRows()`、`scheduleTableUpdate()` | 表格只读展示节点；父页面 `fullRender`/`refreshNodeViews` 后 300ms 防抖推送 `updateData`（面板打开且 iframe 就绪）；子页面 `renderRows` 保留表头筛选/滚动位置；点击行无选中/高亮（`selectable`、`rowClick`、`highlightNode` 已删除）；已删除 `cellEdited`/`tempSave`/暂存按钮与编辑器；所有行深色底亮色文字 |

### Prompt Library 模块（prompt-library.html）

| 模块名 | 主要函数 | 职责 |
|--------|----------|------|
| 数据获取 | `loadLibrary()` | 一次获取 config 与 library（带 `?_=时间戳`，服务端 `no-store`） |
| 类型容错 | `normalizeType(type)` | 类型大小写/空白容错，未知类型归 `Unknown`（显示“未分类”） |
| 分组渲染 | `renderLibrary(preserveState)` | 以“生效模板”为唯一数据源分组；空分组默认隐藏（`#showEmptyGroups` 显示空分组）；分组计数 `.group-count`、顶部汇总 `.library-summary` 与卡片同源；常用（标签“常用”或收藏）置顶 |
| 分组折叠 | `.group-header` 点击 | 展开/收起分组 |
| 导入流程 | `openImportModal()`, 文件选择 `fileInput` | 打开 MD → 填写元数据 → 保存入库 |
| 编辑流程 | `openEditModal(template)` | 加载现有模板数据到弹窗表单 |
| ID 生成 | `generateNextId()` | 从现有模板 ID 中累加生成新 ID |
| 文件名生成 | `sanitizeTitleForFile()` | `标题-版本-日期.md`（与 server.js `sanitizeName` 规则一致） |
| 刷新通知 | `notifyLibraryUpdated()` | 保存/收藏切换后向父页面发 `postMessage({type:'TEMPLATE_LIBRARY_UPDATED'})` |

### Prompt Optimization 模块（prompt-optimization.html）

| 模块名 | 主要函数 | 职责 |
|--------|----------|------|
| 模板数据 | `loadTemplateData()`, `allTemplates` | 加载 config 与 library（只含生效模板）；保留已选顺序并刷新收藏状态 |
| 筛选栏 | `matchesFilters()`, `getFilteredTemplates()`, `populateFilterSelects()` | 类型/标签/搜索/仅常用，`#tmplFilterType`、`#tmplFilterTag`、`#tmplFilterSearch`、`#tmplFilterFavorite` |
| 结果列表 | `renderTemplateResults()` | 直接列出匹配模板，勾选即加入（已选显示为勾选） |
| 已选列表 | `isSelected()`, `toggleSelected()`, `renderTemplateList()`, `moveTemplateUp/Down()`, `removeTemplate()` | 顺序即导出顺序，可上移/下移/删除 |
| 批量加入 | `addAllFiltered()` | 把当前筛选结果全部加入已选 |
| 常用模板 | `isCommonTemplate()`, `hasCommonTag()`, `renderFavoriteSection()`, `favCollapsed` | 标签含“常用”或 `promptTemplateFavorite === true` 的生效模板；换行网格，默认 2 行，超出显示展开/收起；与 Library 的统计和置顶使用同一语义，不改模板数据 |
| 总渲染 | `renderTemplateAll()` | 结果列表 + 已选列表 + 常用模板一起刷新 |
| 刷新监听 | `window` `message`（`RELOAD_TEMPLATES`、`TEMPLATE_LIBRARY_UPDATED`） | 父页面通知后重新加载，解决取消收藏后仍显示旧数据 |
| Builder | `builderMd()`, `builderJson()`, `sendUpdateJournal(fileName)` | Builder-md 生成 `.md`，Builder-json 生成 `.json`（服务端保留扩展名）；journal 引用用服务端返回的实际文件名 |

### JavaScript 模块（index.html 按行号范围；D1/D2 起这些行号仅作历史参考，实际代码在 src/pages/main/，见下表「D1/D2 主页面模块」）

| 模块名 | 行号范围 | 主要函数 | 职责 |
|--------|----------|----------|------|
| 全局变量 | 340-385 | - | 配置参数、全局状态 |
| 工具函数 | 386-440 | showToastMsg, now, deepClone, buildParentMap, isAncestorOf | 通用工具 |
| 节点创建 | 444-560 | createNode, generateMetadata, refreshMetadata, cascadeInherit | 创建节点、元数据生成 |
| 树操作 | 541-575 | findNode, findParent, removeChild, getLevel, getLevelOrder | 树结构操作 |
| 历史记录 | 577-600 | saveState, undo, redo | 撤销/重做 |
| 布局算法 | 602-652, 1954-2067 | layoutNode, layoutNodeVariableWidth, alignLayout, relayout | 节点布局计算 |
| 节点渲染 | 654-887 | createNodeEl, fullRender, renderNodes, renderConnections | DOM 渲染 |
| 拖拽/移动 | 889-925 | recordSubtreeStartPos, moveSubtree, updateSubtreeDOMPositions | 节点移动 |
| 节点事件 | 927-1105 | bindSingleNodeEvents, bindNodeEvents, selectNode | 事件绑定 |
| 批量选择 | 1107-1263 | selectNodesByIds, showBatchSelectPanel, syncBatchPanel | 多选操作 |
| 节点信息栏 | 1267-1490 | syncPanelFromNode, syncPanelToNode, setupPanelEvents | 右侧信息栏 |
| 节点操作 | 1492-1608 | addChild, addSibling, confirmDelete, doDelete | 添加/删除节点 |
| Markdown 解析 | 1610-1728 | parseMD, savePrevDesc, updateNodeInfo | MD 导入 |
| Markdown 导出 | 1730-1794 | syncMdPanelFromCanvas, exportMD | MD 导出 |
| 文件操作 | 1796-1935 | showFilePicker, loadTodoFile, openFile, saveFile | 文件管理 |
| 画布操作 | 1930-2273 | initCanvas, centerCanvas, expandAllNodes, zoomIn/Out | 画布控制 |
| 框选功能 | 2275-2371 | getDescendantIds, getNodesInRect | 拖拽框选 |
| Markdown 面板 | 2515-2860 | updateMdPreview, updateMdToc, updateLogPanel | MD 预览面板 |
| 日志功能 | 2744-2942 | updateLogPanel, renderLogList, addLog, autoSave | 日志与自动保存 |
| 节点信息面板 | 2989-3210 | updateNodeInfoPanelContent, updateNodeInfoPreview | 节点信息面板 |
| 弹窗功能 | 3212-3595 | openModal, closeModal, setNodeModalMode, generateToc | 弹窗管理 |
| 暂存功能 | 3486-3595 | restoreTempSave, clearTempSavesForFile, applyAllTempSaves | 暂存管理 |
| Builder 功能 | 1876-1920 | updateNodeJournal, sendUpdateJournal | 追加 History Log 引用到节点 |
| iframe 通信 | 5800-5880 | postMessage 监听（SELECTED_NODES_DATA / REQUEST_NODES / UPDATE_JOURNAL） | 与 prompt-optimization.html 通信 |

### D1/D2 主页面模块（src/，2026-12-18 起）

> 批次 1（D1+D2）已由用户在 Mac 验证通过（2026-12-18）；验证步骤与用例见 [VCSOP-D1D2主页面模块化验证](./VCSOP-D1D2主页面模块化验证.md)。批次 2（D3+D4+D5）进行中：D3 已在 Mac 验证全部通过（2026-12-18 22:31 用户确认，D3-01～D3-32 + R1～R5），见 [VCSOP-D3其余页面模块化验证](./VCSOP-D3其余页面模块化验证.md)；用户要求在 D4 前先完成 Deck 内容框架 B1。依据 [VCSOP-Deck三阶段内容框架开发计划](./VCSOP-Deck三阶段内容框架开发计划.md)：阶段 A 生成中性内容框架，阶段 B 生成汇报中间脚本，阶段 C 编译最终产物；F1/1C/2C-3/3C-S+P1/W1/7W1/8B 已确认，规则模板与主 LLM 指令的最终契约待选；未实现。

**core（`src/core/`）**

| 文件 | 导出 | 职责 |
|---|---|---|
| `config.js` | `CONFIG` | 布局/保存等默认参数（原 js/config.js） |
| `utils.js` | `now`, `deepClone`, `generateUUID`, `escapeHtml`, `renderMarkdown`, `hardenLinks`, `ensureMarkedExtensions` | 通用工具；`escapeHtml` 只转义 `& < >`；`renderMarkdown` = marked + `++下划线++` 扩展；`hardenLinks` 让非锚点链接新标签页打开 |
| `toc.js` | `generateToc` | 目录生成（Markdown 标题 → 目录 HTML） |
| `format.js` | `VCSOPParser`, `requireParser()` | 读取 `globalThis.VCSOPParser`（`js/parser.js` 经典脚本，必须在模块前加载）；不改 parser 的 CommonJS |
| `api/client.js` | `fetchWithRetry` | 带重试的 fetch |
| `logger.js` | `clientLog` | 前端日志 → `POST /api/log` |
| `ui/toast.js` | `showToastMsg`, `configureToast` | Toast 提示 |
| `ui/confirm.js` | `showConfirm` | 浏览器原生 `confirm`（原 inline 代码调用未定义函数，属修正） |
| `store.js` | `createStore` | 轻量状态容器，供批次 2 用 |

**主页面（`src/pages/main/`，按原内联脚本行号顺序拆分）**

| 模块 | 职责（主要函数） |
|---|---|
| `state.js` | 共享状态 `S`（原 IIFE 闭包中 132 个全局变量）；**叶子模块，不导入其他页面模块**；`S.SETTINGS_SELECTS.apply` 由 settings.js 挂接 |
| `storage.js` | 暂存（localStorage，uuid 键）、cleanupLegacyTempSaves |
| `tree.js` | createNode、generateMetadata、refreshMetadata、树遍历/查找 |
| `history.js` | saveState/undo/redo |
| `layout.js` | 布局算法（layoutNode、变宽布局、alignLayout、relayout）、`window.vcsopLayout.set` |
| `selection.js` | 选中、多选、拖拽/框选、画布缩放平移 |
| `panel.js` | 右侧信息栏同步（refreshNodeViews、applyFieldToNode、applyPanelField 等，B6 契约） |
| `nodeops.js` | 添加/删除节点 |
| `md.js` | MD 解析/导出、MD 面板（2026-12-18 只读预览：buildPreviewMarkdown 节点 body 内嵌、标题层级偏移、++下划线++）、预览与目录 |
| `files.js` | 打开/保存/新建/上传/备份、文件选择器、键鼠事件 |
| `table.js` | Table 视图 iframe、updateData 推送（只读） |
| `logs.js` | 日志面板、自动保存、备份恢复（bindBackupRestore） |
| `todolist.js` | TodoList 排序/筛选/搜索、bindTodolistControls |
| `prompt.js` | Prompt 面板、iframe 懒加载、postMessage（SELECTED_NODES_DATA/REQUEST_NODES/UPDATE_JOURNAL）；SELECTED_NODES_DATA 带 `fileName`（Builder 文件名前缀）；切到 HistoryLog 或 UPDATE_JOURNAL 后 300ms 发 `RELOAD_HISTORYLOG`（Q6） |
| `modals.js` | 节点弹窗、目录、确认弹窗、closeModalWithConfirm；扩展编辑信息弹窗（bodyModal 全屏：左编辑右预览、可折叠目录、保存/关闭确认；Title/Module 只读纯文本；节点元数据只读 JSON） |
| `settings.js` | 设置面板（6C）、readSetting/writeSetting、日志查看器、SETTINGS_SELECTS 挂接 |
| `libraryConfig.js` | 2026-12-18 Q1：设置 → 外观 → "Library分组&标签"内嵌列表（类型/标签/作用域/模型：新增/删除确认/↑↓/保存）；删类型→相关模板归 `Unknown`；删或改名标签/作用域/模型→同步模板库；保存后向已加载的 Library 发 `RELOAD_CONFIG`、Optimization 发 `RELOAD_TEMPLATES`（不弹窗套弹窗） |
| `init.js` | 启动：configureToast、/api/config、根节点、fullRender、initCanvas、autoSave、全局 error/unhandledrejection |
| `index.js` | 入口：按顺序导入 state → storage → … → init |

约定：模块顶层只放 `import`、函数声明、少量 `addEventListener`；模块间循环导入是函数级调用，加载期安全；`node --check` 需用 `node --input-type=module --check < 文件`（package.json 无 `type: module`）。构建：Obsidian `build-obsidian.js` 已复制 `src/`，VS Code 默认包含；D4 再接入 Vite。

### CSS 模块（styles/main.css）

| 模块名 | 行号范围 | 职责 |
|--------|----------|------|
| 基础样式 | 1-40 | 重置、全局样式 |
| 工具栏 | 42-80 | 左侧工具栏 |
| 画布 | 82-126 | 思维导图画布 |
| 面板基础 | 127-200 | 面板容器、标题栏 |
| Markdown 面板 | 212-300 | MD 预览面板样式 |
| 节点信息面板 | 302-400 | 节点信息面板样式 |
| 弹窗 | 402-500 | 模态弹窗样式 |
| 节点样式 | 502-700 | 节点 DOM 样式 |
| 表单控件 | 702-900 | 输入框、下拉框等 |
| 目录样式 | 902-1000 | 目录显示样式 |
| 日志面板 | 1000-1100 | 日志/自动保存/备份配置/模板库路径 |

### CSS 模块（styles/prompt-library.css）

| 模块名 | 职责 |
|--------|------|
| 页面布局 | Library 容器、工具栏、分组、卡片网格 |
| 分组折叠 | 分组标题栏、展开/收起、箭头动画 |
| 模板卡片 | 3 列网格、信息行、标签、编辑按钮 |
| 导入弹窗 | 模态遮罩、表单字段、版本号 3 段输入 |
| Toast 提示 | 成功/失败消息提示 |

### HTML 结构（index.html）

| 区域 | 行号范围 | 内容 |
|------|----------|------|
| HEAD | 1-40 | meta、样式引入 |
| 工具栏 | 45-75 | 左侧工具栏按钮 |
| 画布 | 76-115 | SVG 画布 |
| Markdown 面板 | 116-175 | MD 预览面板 HTML |
| 节点信息面板 | 176-230 | 节点信息面板 HTML |
| 节点信息栏 | 231-340 | 右侧固定信息栏 |
| 弹窗 | 341-360 | 各类弹窗 |
| JavaScript | 361-6000+ | 所有 JS 代码 |

## 快速修改指南

### 常见修改场景

| 修改目标 | 文件 | 行号/位置 | 修改方式 |
|---------|------|----------|----------|
| 修改节点间距 | index.html | 340-344行 | 修改 NODE_W/H_GAP/V_GAP |
| 修改面板宽度 | styles/main.css | 搜索 `.md-panel` | 修改 width 属性 |
| 修改目录链接颜色 | styles/main.css | 搜索 `.md-toc-content a` | 修改 color 属性 |
| 修改自动保存间隔 | index.html | 搜索 `autoSaveIntervalTime` | 修改默认值 |
| 添加工具栏按钮 | index.html | 搜索 `class="toolbar"` | 添加 button 元素 |
| 修改节点选中样式 | styles/main.css | 搜索 `.node.selected` | 修改样式 |

### 布局参数调整

```javascript
// index.html 第340-344行
var NODE_W = 130;   // 节点宽度
var H_GAP = 60;     // 水平间距（父子节点）
var V_GAP = 16;     // 垂直间距（兄弟节点）
var EST_H = 58;     // 估计高度
```

### 事件绑定位置

| 事件 | 绑定位置 | 处理函数 |
|------|---------|----------|
| 节点点击 | createNodeEl() | selectNode() |
| 节点拖拽 | bindSingleNodeEvents() | handleDrag |
| 画布框选 | canvas.addEventListener('mousedown') | 框选逻辑 |
| 面板切换 | mdPreviewBtn/nodeInfoBtn | 面板滑出逻辑 |

## 关键函数快速定位

### 布局相关
- `alignLayout()`: 第1954行 - 对齐布局
- `relayout()`: 第2000行 - 重新布局
- `layoutNodeVariableWidth()`: 第2095行 - 变宽布局算法
- `computeSubtreeH()`: 第2103行 - 计算子树高度
- `assignPositions()`: 第2119行 - 分配节点位置

### 渲染相关
- `fullRender()`: 第787行 - 完整渲染
- `renderNodes()`: 第838行 - 渲染节点
- `renderConnections()`: 第851行 - 渲染连线
- `createNodeEl()`: 第654行 - 创建节点DOM

### 节点操作
- `selectNode()`: 第1064行 - 选中节点
- `addChild()`: 第1492行 - 添加子节点
- `doDelete()`: 第1573行 - 删除节点

### 面板操作
- `updateMdPreview()`: 第2515行 - 更新MD预览
- `updateNodeInfoPanelContent()`: 第2989行 - 更新节点信息面板
- `openModal()`: 第3338行 - 打开弹窗

### 文件操作
- `loadTodoFile()`: 第1844行 - 加载文件
- `saveFile()`: 第1901行 - 保存文件
- `autoSave()`: 第2907行 - 自动保存

### Builder 相关
- `updateNodeJournal()`: 第1876行 - 接收 UPDATE_JOURNAL，追加 History Log 引用
- `sendUpdateJournal()`: prompt-optimization.html - 发送 postMessage 到父页面

### B6 节点同步与 TodoList（2026-12-17 起；行号随修改变化，按函数名定位）

- 唯一真源是节点字段；`refreshNodeViews(node, opts)` 刷新画布/右侧面板/三个元数据 textarea，聚焦 textarea 不回写；`syncPanelFromNode()` 只调用它，`syncPanelToNode()` 为 no-op。
- 画布标题 contentEditable 输入调用 `refreshNodeViews(node, { replaceCanvas: false, skipCanvasTitle: true })`：跳过画布标题文本节点回写，避免光标跳行/打断中文输入法；右侧 Title、元数据 textarea、MD 面板照常同步，失焦后 updateSingleNode 正常刷新。
- 画布快捷键（2026-12-18，方案 A）：`src/pages/main/shortcuts.js`（index.js 最后导入）；F2 编辑标题；快捷设置字段：Alt/Option+T/M/P 循环 Type/Mainline/Priority、Alt+Shift+S 循环 Status（多选批量，saveState 一次 + fullRender，FIELD_CYCLES/actCycleField）；Alt+↑/↓ 同级排序（saveStateNow→交换 children→refreshSeq→fullRender）、Alt+C 折叠、Alt+←/→ 跳父/首子、Alt+Shift+E/C 全部展开/折叠、Mod+S 保存（默认 off）；只在未编辑、无弹窗/设置面板时响应，输入法选字不触发；设置→快捷键 渲染自 `renderShortcutSettings()`，键表 `md_keys_json`，重复组合 Toast 警告。
- 正文保存快捷键（2026-12-18）：`modals.js` 中 `saveBodyNow()` 为标题栏按钮与正文框 `keydown` 共用；正文框 `Shift+Enter`（默认，设置键 `md_body_save_key`）保存，输入法选字不触发；设置项在 settings.js 的 `S.SETTINGS_SELECTS`（`settingsBodySaveKey`）。
- 正文保存按钮（2026-12-18）：`#saveBodyBtn` 在“正文（Markdown）”标题栏，图标 `assets/icon-save.png`，绑定在 `src/pages/main/modals.js`；点击先 `applyPanelBody()` 同步输入框到当前节点，再调用 `files.js` 的 `saveFile()`（与工具栏保存相同）。
- `applyFieldToNode(node, field, value)`：画布/TodoList 下拉统一入口（saveState、继承、重生成 nodeInfo、fullRender）；`applyPanelField(field, value)`、`applySelectorField(field, value)`：右侧输入/按钮。
- `resolveTextareaOwner(el)` + `bindMetadataTextarea(el)`：textarea 的 dataset.ownerId 防止切换节点后旧文本写入新节点；`onMetadataTextareaInput` / `normalizeMetadataTextarea` 解析首行标题、代码块字段、正文；`syncCodeBlockFieldsToNode` 兼容 requirement/feature/prompt 任意前缀。
- 暂存只在打开文件时 `applyAllTempSaves()`；保存成功 `clearTempAfterSave()`；`fullRender({skipTempSave:true})` 用于打开文件。旧 `syncPanelFromNodeLegacy` / `syncPanelToNodeLegacy` / `setupPanelEventsLegacy` 保留但无调用，B6 验证通过后删除。
- TodoList：`activeTodolistTab`、`showTodolistControls`、`todolistSortMode`、`filterTodolistNodes`、`sortTodolistNodes`、`renderActiveTodolist`；`#todolistControls` 排序/筛选控件；样式在 styles/main.css。
- 验证：见 [VCSOP-B阶段验证清单.md](./VCSOP-B阶段验证清单.md) 第 6 节 R-SYNC-01 到 R-SYNC-14（13 画布标题光标、14 元数据标题回归）；方案见 [VCSOP-节点同步问题分析与修复方案.md](./VCSOP-节点同步问题分析与修复方案.md)。

### UI 整改（2026-12-17 起）

- 右侧信息栏“正文（Markdown）”模块（`#nodeBodyModule`）默认展开（2026-12-18 起；`md_body_open` 默认开，用户显式关闭过则按设置折叠），标题栏 `#toggleBodyBtn` 展开/折叠；输入框上方只读信息行 `#bodyNodeInfo`（未选中节点时红色提示、textarea 只读且保存按钮不保存；选中节点显示 Title/Type/Status/Priority/Module，超长截断）；标题栏还有 `#saveBodyBtn`（调用 `saveFile()`）；“节点元数据”标题栏新增 `#toggleMetaBtn` 折叠/展开（位于复制、暂存、展开节点信息三个图标右侧）；多选时仍用 `style.display='none'` 隐藏。
- `hasFormatErrors()`：当前树有 `parseError` 或 `validateNodeV2` 不通过时返回 true；`openFileFromPicker`/新建按钮遇到它不弹“保存并备份”直接打开/新建，`saveFile`/`saveFileWithBackup` 入口拦截。
- 节点 meta 去掉 `tags`（parser.js `META_KEYS` 不再含它；旧文件中的 tags 读取时忽略、保存不写出）。模板库的 `promptTemplateTags` 是另一套概念，不受影响。
- Ctrl+ 组合键（Ctrl+O/S/Z/Y/Shift+Z/=/−）已移除，快捷键面板只列单键与 Shift+Enter；撤销/重做改用画布右下角 `#undoBtn`/`#redoBtn`。Ctrl+点击多选保留。
- Table 视图（table-viewer.html）：表头筛选框白底黑字，表头深灰底白字；表头文字被截断时鼠标悬停显示完整标题（`.vcsop-header-tip`），移开即隐藏。**2026-12-18 起只读**：所有行统一深色底（`#1e1e1e`）+ 亮色文字，ID 前后列无色差；无单元格编辑器、无“暂存”按钮；节点数据变化自动推送 `updateData`（300ms 防抖，保留筛选/滚动位置）；点击行不选中、不切换右侧信息栏。
- 设置面板（6C，2026-12-17）：`#settingsPanel` 移到主脚本之前，分七组（运行信息 / 保存与备份 / 备份恢复 / 显示 / 外观 / 行为 / 诊断）。自动保存间隔、备份数、备份恢复从 MD 日志面板迁入（保留原元素 id，`refreshBackupList()`、`bindBackupRestore()` 等 JS 不变）；日志面板只留状态、`#autoSaveToggleBtn` 同步暂停、日志列表。
- 新 localStorage 键：`md_font_size`、`md_theme`、`md_node_width`、`md_h_gap`、`md_v_gap`、`md_body_open`、`md_default_type`、`md_default_priority`、`md_body_save_key`（正文框保存快捷键：shift-enter / mod-enter / alt-enter / off）、`md_keys_json`（画布快捷键表：F2/Alt+Up/Alt+Down/Alt+C/Alt+Left/Alt+Right/Alt+Shift+E/Alt+Shift+C/Mod+S，off 关闭）、`md_ctrl_multi`；辅助函数 `readSetting()/writeSetting()`、`applyFontSize()`、`applyTheme()`、`applyBodyDefault()`、`applyLayoutFromSettings()`、`syncSettingsExtraUI()`、`initSettingsExtra()`（DOMContentLoaded 绑定）。默认值与旧行为一致，不写 todo/prompt 数据。
- 节点宽度/间距：`NODE_W/H_GAP/V_GAP` 仍是闭包 `var`，`window.vcsopLayout.set({nodeW,hGap,vGap})` 修改后 `fullRender()` 重新布局；`js/config.js` 的 CONFIG 只是默认值参考，不随设置变化。
- 字体大小：`body.vcsop-font-12` / `vcsop-font-14` 覆盖右侧信息栏与设置面板字号（main.css 末尾）；亮色主题：`styles/light-theme.css` 的 `body.vcsop-light`（试验，iframe 子页面仍深色）。
- `server.js`：`logLevel` 改为 `let`，启动时 `applyDebugLogFromConfig()` 读 `config.json` 的 `debugLog`（环境变量优先）；新增 `POST /api/config/debug`（只接受布尔 `debugLog`，`writeAtomic` 写回 `config.json` 并保留其他键）；`/api/config` 返回 `debugLog`（布尔）与 `logLevel`。详见 README「设置面板（6C）」。

## 全局变量说明

```javascript
// 布局参数（index.html 第340-344行，或 js/config.js）
var NODE_W = 130;    // 节点默认宽度
var H_GAP = 60;      // 水平间距
var V_GAP = 16;      // 垂直间距
var EST_H = 58;      // 估计高度

// 画布状态
var scale = 1;       // 缩放比例
var panX = 0;        // 水平平移
var panY = 0;        // 垂直平移

// 节点状态
var data = null;     // 树形数据
var selectedId = null;      // 单选节点ID
var selectedIds = new Set(); // 多选节点ID集合

// 文件状态
var currentFileName = null; // 当前文件名
var autoSaveInterval = null; // 自动保存定时器
```

## 配置文件说明

`js/config.js` 包含所有可配置参数的定义，可作为配置参考。
当前配置值已内联到 index.html 中，修改时请注意两边同步。

`config.json` 是运行时配置文件：
- `debugLog`: 调试日志开关（boolean）；环境变量 `MD2MIND_LOG_LEVEL` 优先；设置面板「诊断」可切换（`POST /api/config/debug`）

## 开发指南

### 添加新功能
1. 在对应模块区域添加函数
   - D1/D2 起主页面：在 `src/pages/main/` 对应模块添加函数并 `export`；共享状态字段加在 `state.js` 的 `S` 对象；`index.html` 不再放脚本
- D3 起其余 4 页同理：代码在 `src/pages/<页面>/`，HTML 只放模块入口；页面内状态放该页 `state.js`（或 `index.js` 的 `state`），跨页共享的放 `src/core/`
2. 如需 UI，在 HTML 对应区域添加元素
3. 如需样式，在 CSS 对应区域添加规则
4. 更新本文件索引

### 修改布局参数
修改 `state.js` 中的 `S.NODE_W / S.H_GAP / S.V_GAP`（默认值同时在 `src/core/config.js`；D1/D2 前为 index.html 第 340-344 行的全局变量）：
```javascript
var NODE_W = 130;  // 节点宽度
var H_GAP = 60;    // 水平间距
var V_GAP = 16;    // 垂直间距
```

### VS Code 插件相关
- **修改模板存储路径**：`server.js` 中 `PROMPT_DIR` 和 `PROMPT_TEMPLATE_DIR`
- **修改备份保留数量**：`server.js` 中 `maxBackups`（默认50，与MD备份共用）
- **修改日志位置/轮转**：`server.js` 中 `LOG_DIR`（`<WORK_DIR>/logs`，随 `configureWorkDir` 重置）、`LOG_MAX_BYTES`（5MB）、`LOG_KEEP`（5）；日志函数 `logInfo/logWarn/logError/logDebug` 与 `writeLogLine/readLogTail/rotateLogIfNeeded`；前端 `clientLog()` 在 `index.html` 6C 设置段
- **修改配置/库文件名**：`server.js` 中 `PROMPT_CONFIG_FILE` / `PROMPT_LIBRARY_FILE`
- **修改模板卡片样式**：`styles/prompt-library.css` 中 `.template-card`
- **修改弹窗表单字段**：`prompt-library.html` 中 `#importModal` 表单
- **修改 Activity Bar 图标**：`package.json` 中 `viewsContainers`
- **修改默认模板释放逻辑**：`extension.js` 中 `ensurePromptDefaults()`

### Obsidian 插件相关
- **修改数据目录默认值**：`obsidian/main.js` 中 `loadSettings()` 的默认 `dataDir`
- **修改 Ribbon 图标**：`obsidian/main.js` 中 `addRibbonIcon()` 第一个参数
- **修改视图类型 ID**：`obsidian/main.js` 中 `VIEW_TYPE` 常量
- **修改 manifest**：`obsidian/manifest.json` 中 `id` / `name` / `version`
- **修改 iframe 样式**：`obsidian/styles.css` 中 `.vibecodingsop-view iframe`
- **修改默认模板释放逻辑**：`obsidian/main.js` 中 `ensurePromptDefaults()`
- **构建插件**：`node scripts/build-obsidian.js`
- **构建并安装**：`node scripts/build-obsidian.js --install=/path/to/Vault/.obsidian/plugins/vibecodingsop`

### 修改面板宽度
修改 CSS 第127-200行的面板样式：
```css
.md-panel { width: 40%; }
.node-info-panel { width: 40%; }
```

## 测试清单

### 核心功能
- [ ] 思维导图：添加/删除/拖拽节点
- [ ] 思维导图：展开/折叠
- [ ] 思维导图：框选多节点
- [ ] 布局：对齐布局/重新布局
- [ ] 节点信息栏：编辑/暂存
- [ ] Markdown 面板：预览/目录/保存（编辑入口已移除，2026-12-18）
- [ ] 节点信息面板：编辑/预览/暂存
- [ ] 文件：打开/保存/自动保存
- [ ] 撤销/重做

### VS Code 插件
- [ ] 插件安装后 Activity Bar 出现图标
- [ ] 点击图标启动 HTTP Server
- [ ] 首次启动自动复制默认 Prompt 模板到工作目录
- [ ] 工作目录切换功能正常
- [ ] iframe 正确加载本地服务

### Obsidian 插件
- [ ] 插件安装后 Ribbon 出现图标（git-branch 图标）
- [ ] 点击图标启动 HTTP Server，WorkspaceLeaf 中嵌入 iframe
- [ ] 首次启动自动复制默认 Prompt 模板到 Vault/EdPau3/
- [ ] 设置面板可修改数据目录（默认 `EdPau3`）
- [ ] 数据目录修改后重启插件生效
- [ ] iframe 中 postMessage 通信正常（prompt-optimization ↔ index.html）
- [ ] manifest.json 中 `isDesktopOnly: true` 阻止移动端加载

### Prompt Library
- [ ] Library Tab：iframe 正确加载 prompt-library.html
- [ ] 分组展示：按 PromptType 分组，默认折叠
- [ ] 收藏置顶：收藏模板在分组内优先显示
- [ ] 禁用隐藏：Enabled=false 的模板不显示
- [ ] 导入流程：打开 MD 文件 → 填写元数据 → 保存入库
- [ ] 编辑流程：点击编辑按钮 → 修改元数据 → 保存
- [ ] 自动备份：保存前自动备份到 todo/.bak/
- [ ] ID 生成：新模板 ID 正确累加
- [ ] 文件名：格式为 `标题-版本-日期.md`

### Builder 功能
- [ ] Builder-md / Builder-json 点击后生成文件
- 生成的文件引用自动追加到节点 journal 数组（C1：不再写入正文）
- [ ] 多次点击 Builder 正确追加多条引用
- [ ] 节点正文不会被覆盖

### 面板交互
- [ ] 工具栏按钮：所有按钮可点击
- [ ] 面板滑出：思维导图右移
- [ ] 面板关闭：思维导图恢复

## 核心函数依赖关系图

```
用户操作
    │
    ├─► addChild() ─► saveState() + createNode() + generateMetadata() + fullRender()
    │
    ├─► doDelete() ─► saveState() + removeChild() + fullRender() + syncPanelFromNode()
    │
    ├─► fullRender() ─► renderNodes() + renderConnections() + updateTransform()
    │       │
    │       └─► renderNodes() ─► layoutNodeVariableWidth() + createNodeEl()
    │
    ├─► parseMD() ─► buildParentMap() + createNode() + fullRender()
    │
    ├─► exportMD() ─► buildMarkdown()
    │
    ├─► selectNode() ─► syncPanelFromNode() + updateBasicInfo()
    │
    └─► updateNodeJournal() ─► update node.aiTaskJournal + node.request ─► syncPanelFromNode(true)
```

## 全局变量说明

| 变量名 | 类型 | 用途 | 读写 |
|--------|------|------|------|
| `data` | Object | 树形数据根节点 | 读写 |
| `selectedId` | String | 当前选中节点ID | 读写 |
| `selectedIds` | Set | 多选节点ID集合 | 读写 |
| `panX, panY` | Number | 画布平移量 | 读写 |
| `scale` | Number | 画布缩放比例 | 读写 |
| `history` | Array | 撤销历史栈 | 读写 |
| `currentFileName` | String | 当前文件名 | 读写 |
| `currentServer` | Object | VS Code 模式下运行的 HTTP Server 实例 | 只读（extension.js） |
| `currentWorkDir` | String | VS Code 模式下当前工作目录 | 只读（extension.js） |
| `window.__vcsopLogPaths` | Object | 设置面板从 `/api/config` 读到的 `{dir,server,client}` 日志路径 | 只读（index.html） |

## 日志（方案 A：双文件，2026-12-17 起）

| 模块 | 函数 | 职责 |
|---|---|---|
| server.js 日志核心 | `writeLogLine(stream, level, msg, data)` / `rotateLogIfNeeded(file)` / `readLogTail(stream, lines)` / `logPath(stream)` | JSON Lines 写入 `<WORK_DIR>/logs/server.log|client.log`；5MB 轮转保留 5 份；写失败忽略；`LOG_DIR` 在 `configureWorkDir()` 中重置 |
| server.js 日志级别 | `logDebug/logInfo/logWarn/logError` | 控制台 + 文件；debug 仅 `logLevel==='debug'`；info/warn/error 始终写文件；`res.on('finish')` 记录非 GET API 与 4xx/5xx |
| 日志接口 | `POST /api/log`（≤64KB，204/400/413）、`GET /api/log/tail?stream=server|client&lines=200`（≤500 行） | 前端上报与查看 |
| 前端上报 | `clientLog(level,msg,data)`（sendBeacon/fetch keepalive）、`showLogViewer(stream)`、`copyTextToClipboard(text)` | 解析/保存/API/Builder/设置变更/未捕获异常只记摘要，不记正文 |
| 设置面板 | `loadSettings()` 写 `#settingsLogDir`；按钮 `settingsCopyLogDirBtn`/`settingsViewServerLogBtn`/`settingsViewClientLogBtn` | 显示路径、复制、查看最近 200 行 |

- 忽略名单：`.gitignore`（已有 `logs/`）、`.vscodeignore`（`logs/**`）、`scripts/build-obsidian.js` 与 `vite.config.mjs` 的 `SKIP` 含 `logs`。
- 行为设置修正：`md_default_type`/`md_default_priority` 留空=跟随父节点；`createNode()` 顺序为“设置固定值 → 继承父节点 → R/2️⃣”。
- 自动测试：`test/server.test.js` 新增 LOG 3 项、离线用例 1 项（favicon 200、main.css 无外部字体），预期基线 75 项。

- 2026-12-18：左侧工具栏“节点信息”按钮及对应左侧滑出面板（nodeInfoPanel/JSON 编辑/预览/目录/暂存）已删除；md.js 中 updateNodeInfoPanelContent/updateNodeInfoPreview/generateNodeInfoToc 一并移除。右侧“节点元数据”区域的“节点信息全文/扩展编辑”保留。

### Markdown 面板（2026-12-18）
- 只读：预览 / 日志 / 下载（当前 md 文件到本机）；已移除编辑 tab、下载暂存、暂存按钮及 `vcsop.temp.md.*` 键（节点暂存仍保留）。
- 设置 → 查看日志显示本机时区时间（日志文件为 UTC ISO）。

### 设置面板分页与快捷键（2026-12-18）
- 设置面板顶部“常规 / 日志”分页；日志页含当前文件/选择文件、Prompt 路径、自动保存状态与同步暂停、同步日志列表（`logs.js` showSettingsTab）；Markdown 面板“日志”tab 已移除。
- 快捷键表 `ACTIONS` 新增 `focusBody`（默认 Alt+B，`shortcuts.js` actFocusBody：打开信息栏、展开正文、聚焦并置光标末尾）。
