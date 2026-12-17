# VibeCodingSOP — Markdown 思维导图编辑器

> 本文是构建、打包、部署与数据存储的**唯一维护入口**。以后凡改动构建命令、端口、数据目录、备份策略，都请同步更新本文。英文版 [README-EN.md](./README-EN.md) 可能滞后，以本文为准。

一个面向Vibe Coding工作流的思维导图编辑器，支持 Markdown 导入导出、节点元数据管理、Prompt 模板库。同时支持三种运行模式：独立服务端、VS Code 插件、Obsidian 插件。

## 功能特性

### 思维导图核心
- **Markdown 双向转换**：支持从 Markdown 导入生成思维导图，也支持将思维导图导出为 Markdown
- **节点元数据**：每个节点支持 Status、Priority、Mainline、Module、AITaskJournal 等元数据字段
- **拖拽与布局**：支持节点拖拽、自动对齐布局、缩放平移
- **批量操作**：框选多节点、批量编辑
- **撤销/重做**：完整的历史记录栈
- **节点同步（B6）**：画布标题/配置、右侧节点配置、节点元数据、MD 面板与 TodoList 以节点字段为唯一数据源；元数据首行可改标题，编辑时光标不跳；Type 改变后元数据前缀同步
- **TodoList 排序/筛选（B6）**：主线/进行中默认按优先级 5→1，超时默认按逾期天数；顶部可切换排序（优先级、逾期、创建时间、到期日、标题）与筛选（状态、优先级、主线、Module）；节点修改后当前 tab 自动刷新

### Prompt 模板库
- **模板管理**：支持导入、编辑、禁用 Prompt 模板
- **分组展示**：按 PromptType 自动分组，支持常用（标签“常用”或已收藏）置顶
- **版本控制**：模板支持版本号管理，自动备份历史版本
- **Builder 功能**：一键将选中的节点信息生成为 Markdown/JSON，自动追加到节点元数据
- **History Log**：记录所有 Builder 生成的文件，支持追加到节点正文
- **模板选择（Optimization 页）**：顶部按“类型 / 标签 / 关键词 / 仅常用”筛选，筛选结果直接列出并带复选框，勾选即加入“已选模板”；“常用模板”包括标签含“常用”或已收藏的生效模板，换行展示，超过 2 行显示“展开/收起”。标签“常用”与收藏任一开启即计入；两者都关闭才移除。Library 与 Optimization 使用同一判断，保存标签或收藏后自动重新加载，见 [常用标签同步修复记录](./VCSOP-Prompt常用标签同步修复.md)

### Builder 输出文件

- Builder-md 生成 `prompt-<时间>-<节点UUID后8位>.md`（Markdown）。
- Builder-json 生成 `prompt-<时间>-<节点UUID后8位>.json`（原生 JSON，内容为 `markdownToJson()` 的结果）。
- 文件存放在 `WORK_DIR/prompt/.historylog/`，服务端会保留 `.md` 与 `.json` 扩展名（只对文件名基名做净化），不会出现 `.json.md`。
- 节点 journal 中记录的链接使用服务端返回的实际文件名，点击可直接打开。
- 若生成文件里出现 `{"error":"Invalid file name"}`，说明模板内容读取失败（模板库 `file` 字段带 `prompt/template/` 前缀，接口已兼容，2026-12-16 修复）。请重启 `node server.js`，删除旧的错误文件后重新 Builder；修复后模板读取失败时 Builder 会提示“模板内容加载失败”，不会再生成文件。

### 多平台支持
- **独立服务端**：`node server.js` 直接启动，浏览器访问
- **VS Code 插件**：Activity Bar 集成，Webview iframe 嵌入
- **Obsidian 插件**：Ribbon Icon 集成，WorkspaceLeaf iframe 嵌入，支持桌面端（Mac/Windows）

### 其他功能
- **Table 视图**：独立页面展示节点表格（Tabulator.js）
- **自动保存**：定时自动保存到文件
- **本地备份**：保存前自动备份到 `todo/.bak/`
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
6. 点击左侧 Ribbon 栏的 VibeCodingSOP 图标即可打开

**服务状态与控制**：进入左下角 `设置 → 社区插件选项 → VibeCodingSOP`，可查看运行/停止/启动失败状态、端口和工作目录，复制服务地址，以及打开、启动、停止、重启服务。加载插件和从 Ribbon 打开视图仍会自动启动服务；**关闭思维导图视图不会停止后台服务**。停止或重启会断开当前页面，请先保存/暂存；重启会重新加载 iframe，不能保证画布中尚未保存的内存修改仍在。

**数据路径配置**：设置页可修改数据目录（默认 `EdPau3/`，相对于 Vault 根目录）。保存后点“启动服务”或“重启服务”生效，不再要求重载插件/Obsidian；不自动迁移、复制或删除旧目录。第二个实例占用端口 5501 时，本插件显示 `EADDRINUSE` 原因并保留设置页供重试，不会结束另一个实例的进程。

**更新已安装插件**：先停止服务并备份 Vault 数据，在项目根运行 `npm run build:obsidian`，再在 Obsidian 中重新加载插件。Obsidian 插件目录必须包含 `server.js`、`index.html`、`main.js`、`styles.css`、`manifest.json`，以及 `assets/`、`styles/`、`js/`、`prompt/` 等构建资源；**不能只复制 main.js 和 styles.css**。新安装或旧目录不完整时，复制完整构建内容（不要复制到已存在的插件目录里面再套一层）：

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
node server.js    # 启动本地服务，端口 5501
```

然后打开浏览器访问 `http://localhost:5501`（**不要用 127.0.0.1**：localStorage 按 origin 隔离，换主机名暂存会读不到）。

## 构建、打包与部署

命令分工（容易混淆，务必分清）：

| 命令 | 作用 | 产物 |
|---|---|---|
| `node server.js` | 启动独立 HTTP 服务（固定端口 5501） | 无 |
| `npm run dev` | Vite 开发服务器（127.0.0.1:5173，`/api` 代理到 5501，需另开终端运行 `node server.js`） | 无 |
| `npm run build` | **Vite 前端构建**（`vite build`） | `dist/`（5 个 HTML 与打包后的 CSS/JS） |
| `npm run preview` | 预览 `dist/`（127.0.0.1:4173，`/api` 同样代理到 5501） | 无 |
| `npm run build:vscode` | **插件打包**：生成 `.vsix`（不运行 Vite） | `release/vibecodingsop-{version}.vsix` |
| `npm run build:obsidian` | 插件打包：生成 Obsidian 插件目录（不运行 Vite） | `release/vibecodingsop/` |
| `npm run build:release` | 两个插件一起打包（不运行 Vite） | 同上 |
| `npm test` | `node --test test/server.test.js test/vcsop-data.test.js`，运行阶段 A/B 的单元、接口与迁移工具测试（Node 24 不支持只写目录名 `node --test test`） | 无 |

注意：

- `build:vscode` 与 `build` 不是一回事：前者是插件打包，后者是前端构建。首次验证 Vite 用 `npm run build`。
- 当前 `.vsix` 与 Obsidian 产物仍直接使用**源码目录**；Vite 产物（`dist/`）已可构建，但尚未接入插件打包（计划 D4）。在此之前插件打包不依赖 `npm run build`。
- Vite 版本固定为 `8.4.4`（`package.json` 精确版本，`package-lock.json` 锁定）；Node 要求 ≥ 22，已在 Node 24.21、npm 11.19 验证。
- 预览或开发模式连接的是项目根目录的 `server.js`，**保存会真实写盘**；测试请先复制一份 `todo/`，或测试后用 `git checkout -- todo prompt` 还原。
- 验证日志与临时产物（测试日志、构建日志、测试前的 `todo/` 与 `prompt/` 备份）统一写到**项目根目录下的 `tmp/`**，例如 `mkdir -p ./tmp && npm test 2>&1 | tee ./tmp/vcsop-test.log`。不要写系统 `/tmp`。`tmp/` 已在 `.gitignore` 中忽略，可随时整体删除。`npm test` 的临时工作目录同样放在 `tmp/` 下，测试结束自动删除。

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

## 目录结构

```
.
├── index.html                  # 主页面
├── table-viewer.html           # Table 视图
├── prompt-library.html         # Prompt 模板库
├── prompt-optimization.html    # Prompt Optimization
├── prompt-historylog.html      # Prompt History Log
├── server.js                   # HTTP 服务（三平台复用）
├── extension.js                # VS Code 插件入口
├── package.json                # VS Code 扩展配置 + 版本号唯一来源
├── config.json                 # 运行时配置
├── .vscodeignore               # VS Code 打包排除配置
├── styles/                     # 样式文件
├── assets/                     # 图标资源；assets/vendor/ 为可选第三方本地文件（Tabulator）
├── js/                         # 独立 JS 模块
├── prompt/                     # Prompt 模板库数据
│   ├── promptTemplateConfig.json
│   ├── promptTemplateLibrary.json
│   └── template/               # 模板 MD 文件
├── obsidian/                   # Obsidian 插件源码
│   ├── manifest.json
│   ├── main.js
│   └── styles.css
├── scripts/                    # 构建脚本
│   ├── build-release.js        # 统一构建脚本
│   ├── build-vscode.js         # VS Code 构建
│   ├── build-obsidian.js       # Obsidian 构建
│   └── vcsop-data.js           # 数据迁移工具（export/verify/import/doctor/rollback，零依赖）
├── test/                       # 自动测试（server.test.js、vcsop-data.test.js）
├── release/                    # 构建产物（自动生成，不入 git）
├── data/                       # 运行时数据（自动生成）
│   └── todo/
│       └── .bak/               # 自动备份
└── todo/                       # Markdown 文件存储
```

## 节点元数据字段说明

| 字段 | 说明 | 示例值 |
|------|------|--------|
| UUID | 唯一标识符 | `a1b2c3d4` |
| ID | 节点编号 | `n1`, `n1.1` |
| Status | 状态 | N=new, O=ongoing, D=done, U=update, C=cancel |
| Priority | 优先级 | 1️⃣~5️⃣，默认 2️⃣ |
| Mainline | 主线标记 | true/false |
| Module | 模块名 | 继承父节点 |
| AITaskJournal | 任务日志引用 | `[[../prompt/.historylog/xxx.md]]` |

## 三平台运行模式对比

| 特性 | 独立运行 | VS Code 插件 | Obsidian 插件 |
|------|---------|-------------|--------------|
| 启动方式 | `node server.js`（固定端口 5501） | 点击 Activity Bar 图标 | 点击 Ribbon Icon |
| 工作目录 | 当前目录 | 通过文件夹选择器配置 | Vault 根目录 + 配置项 |
| 数据存储 | `./todo/` / `./prompt/` | 工作目录下的 `todo/` / `prompt/` | `Vault/{dataDir}/todo/` / `prompt/` |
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
| `index.html` | 主页面，包含所有核心 JS 逻辑（约 6000+ 行） |
| `server.js` | HTTP 服务，支持独立运行或被 VS Code/Obsidian 插件 require；插件通过 `startServer(port, workDir)` 显式指定数据目录 |
| `extension.js` | VS Code 插件入口 |
| `obsidian/main.js` | Obsidian 插件入口 |
| `styles/main.css` | 主样式文件 |
| `js/config.js` | 全局配置参数参考 |

### 添加新功能
1. 在 `index.html` 对应模块区域添加函数
2. 如需 UI，在 HTML 对应区域添加元素
3. 如需样式，在 `styles/main.css` 对应区域添加规则
4. 更新 `AGENTS.md` 索引
5. 重新运行 `npm run build:release` 生成两个平台插件

## 打包配置

`.vscodeignore` 已配置排除以下文件（不会打包进 `.vsix`）：
- 版本控制文件（`.git/`, `.gitignore`）
- 开发文档（`AGENTS.md`, `DESIGN.md`, `docs/`）
- 包管理缓存（`node_modules/`, `pnpm-lock.yaml`）
- 运行时数据（`todo/`, `data/`, `prompt/.historylog/`）
- Obsidian 构建源码（`obsidian/`）
- 构建脚本（`scripts/`）
- 构建产物（`release/`、`dist/`、`.coze/`、`*.vsix`）
- 工具与文档（`vite.config.mjs`、`VCSOP-*.md`、`pnpm-workspace.yaml`、`package-lock.json`、`.vite/`）
- 备份与临时文件（`**/.historylog/**`、`**/.DS_Store`、`**/*.tmp`）

## 端口、数据目录与备份（2026-12-16 起）

**端口：固定 5501。** 独立运行、VS Code 插件、Obsidian 插件统一使用 5501，以保证页面 origin 稳定，localStorage 中的暂存与设置在重启后仍可读。同一台电脑同时打开两个实例（如两个 Vault，或 VS Code 插件与 Obsidian 插件）时，第二个会因端口占用启动失败，并提示“端口 5501 已被占用，请关闭另一个 VibeCodingSOP 实例”。不自动换端口（换端口会改变 origin）。

**数据目录（WORK_DIR）：**

| 运行方式 | WORK_DIR | 数据位置 |
|---|---|---|
| 独立运行 | 项目根目录（或环境变量 `MD2MIND_WORK_DIR`） | `todo/`、`prompt/` |
| VS Code 插件 | 侧边栏中选择的工作目录 | `todo/`、`prompt/` |
| Obsidian 插件 | Vault 根目录 + `dataDir`（默认 `EdPau3`） | `todo/`、`prompt/` |

**插件后端启动接口（2026-12-17 修正）**：`server.js` 导出 `startServer(port, workDir)`，目录在启动前显式切换并重置文件索引，返回 HTTP Server。Obsidian 的宿主 `require` 不支持 `require.resolve` / `require.cache`，插件不得依赖它们；VS Code 与 Obsidian 均只加载代码一次，停止/重启/切换目录再次调用 `startServer`，工作目录通过第二参数传入。停止必须等待 close 回调完成后再重新监听同一端口。此接口只改变代码与数据目录的绑定方式，不改存储格式，不迁移或删除旧目录。独立运行 `node server.js` 仍使用默认目录或 `MD2MIND_WORK_DIR`。回归测试见 [B 阶段验证清单](./VCSOP-B阶段验证清单.md)。

**文件与格式：**

- 文档：`todo/*.md`；模板库：`prompt/promptTemplateLibrary.json`、`prompt/promptTemplateConfig.json`、`prompt/template/*.md`。
- 所有写入均为**原子写**（同目录临时文件 → fsync → rename），保存失败不会留下半截文件，原文件不动。
- 备份：`todo/.bak/`。每次保存前备份原文件，命名 `<原文件名>.<yyyyMMdd-HHmmss-SSS>.bak`（毫秒，同一分钟内多次保存不会互相覆盖）；内容与最新备份相同时跳过；**按文件各保留最近 N 份**（默认 50，日志面板“保存日志数”可调）；旧版分钟级命名仍可读取。
- 恢复：Markdown 面板 → 日志 Tab → “备份恢复”，选择备份后点击“恢复”；恢复前会自动备份当前文件，并清除该文件的节点暂存，避免下一次保存把旧暂存合并回来。
- 暂存（工具栏、节点信息栏、MD 面板的“暂存”按钮及 `Ctrl+S`）：把画布上所有节点的草稿和 MD 面板草稿写入**浏览器 localStorage**，用于编辑中途离开、刷新、关闭浏览器或重启服务后恢复草稿。它**不写 `todo/*.md`、不生成 `.bak`、不产生保存日志**，所以日志不会增加、磁盘文件不受影响；只有工具栏“保存”（或自动保存）才会落盘并备份。
  - 暂存键：节点暂存键 `vcsop.temp.node.<文件名>.<uuid>`，MD 面板暂存键 `vcsop.temp.md.<文件名>`；节点 id 即 uuid，节点增删或重新打开文件后暂存不会串到别的节点。旧版 `tempSave_*` 键启动时清除（不迁移）。暂存与设置**不随迁移带走**。
- 暂存不会覆盖画布上的修改：只有用户在 MD 编辑器里手动改过内容，点“暂存”才会把编辑器内容解析回画布；否则只保存画布当前状态（2026-12-16 修复，此前会用旧编辑器文本回退画布修改）。
  - 自 2026-12-17（B6）起，编辑过程中不再把暂存快照回灌节点；只有打开文件时合并草稿。**工具栏保存、备份保存、自动保存成功后清理该文件暂存**，避免旧草稿下次打开时覆盖新文件。打开文件本身不再生成新的暂存。
- 模板：读写统一使用 `WORK_DIR/prompt/template/`（插件模式下不再读插件代码目录）。读取接口（`GET /api/prompt/template/:file`）兼容库中 `file` 字段的写法（`./prompt/template/<名>.md`、`prompt/template/<名>.md`）与裸文件名，路径穿越一律拒绝。编辑模板时，若标题/版本/日期改变导致文件名变化，先重命名文件再写库，失败则不改库。
- 文件名：用户输入的标题/文件名先净化（非法字符 `/\:*?"<>|` 替换为 `-`，去首尾点和空格，Windows 保留名加 `_`，超长截断，空名给默认值）；改名为已存在文件时返回 409，默认不覆盖。

## 数据迁移工具（B1/B2，2026-12-16 起）

迁移只处理**数据目录**（`todo/` 与 `prompt/`），不含前端代码、插件安装目录、暂存与设置（localStorage 不导出）。工具零依赖，只用 Node 内置模块，不需要安装 npm 包。

```bash
# 导出（项目根目录下生成 zip；默认不带 todo/.bak，--with-backups 才带）
node scripts/vcsop-data.js export --work-dir . --out ./tmp/vcsop-export.zip

# 校验包（sha256 + CRC + manifest）
node scripts/vcsop-data.js verify ./tmp/vcsop-export.zip

# 体检当前数据目录（悬空库引用、孤儿模板、缺失/重复 uuid、非法文件名、失效 journal 链接、v2 块字段）
node scripts/vcsop-data.js doctor --work-dir .
echo "doctor exit: $?"   # 有 error 退出码 1；warn/info 不失败

# 导入（目标目录须为空，或加 --merge；先 --dry-run 看计划）
node scripts/vcsop-data.js import ./tmp/vcsop-export.zip --target ./tmp/new-work --dry-run
node scripts/vcsop-data.js import ./tmp/vcsop-export.zip --target ./tmp/new-work

# 回滚（导入报告里会打印完整命令）
node scripts/vcsop-data.js rollback --backup <目标目录>/.migrate-backup-<时间戳> --target <目标目录>
```

- 包格式：`manifest.json`（`package: vcsop-package`、`version: 2`、`schema: vcsop/2`、`createdAt`、`appVersion`、`platform`、`files[{path,size,mtime,sha256}]`、`counts`、`tool`，最后写入）+ `data/todo/**`、`data/prompt/**`。默认排除 `todo/.bak`、`.DS_Store`、`*.tmp`、`.git`、`node_modules`。store-only zip，UTF-8 文件名（macOS 归档实用工具可打开，但**请用本工具导入**，不要直接解压覆盖）。
- 导入 11 步：校验包 → 目标非空需 `--merge` → 备份 `.migrate-backup-<ts>/` → 解压到内存/临时目录 → NFC 与文件名净化 → 大小写冲突改名 `<名>-1.<ext>` → 原子写入 → 链接重写 → 校验（数量、sha256、悬空引用、重复 uuid、schema 字段）→ 整体替换 → JSON 报告（默认写 `./tmp/migrate-report-<ts>.json`，`--report` 可指定；含总数、成功/失败、重命名、冲突、悬空链接、耗时、回滚命令）。`--merge` 遇到目标同名文件**保留目标文件并记入冲突**，不覆盖。
- doctor 的 `ok` 仅取决于 **error**：悬空 journal/模板库引用、缺失/重复 uuid、非法文件名、schema/JSON 错误为 error；孤儿模板、缺 title 为 warn，备份统计为 info，warn/info 不使 doctor 或 CLI 失败。`--merge` 冲突路径按工作目录相对路径报告（如 `todo/A.md`）；大小写冲突改名后，导入报告校验实际新路径，包内 manifest 与 sha256 不改。详见 [B 阶段自动测试修复记录](./VCSOP-B阶段自动测试修复记录.md)。
- 链接重写（幂等，`--no-links` 可关闭）：只改 `todo/*.md` 的 vcsop 块 `journal` 数组与旧版 `AITaskJournal::` 行里的 `[[...]]`/`](...)`、以及模板库 `file` 字段；反斜杠转 `/`、去 `../` 与 `./`、绝对路径截取 `prompt/` 起、`%20` 解码、NFC。正文、代码块、URL 不改。
- 包版本只支持 2；不做旧格式转换（Q6B）。当前旧格式数据（`UUID::`/`AITaskJournal::`）doctor 与链接重写均兼容。
- 失败时导入会在 staging 阶段停止，不替换目标；如已进入替换阶段出错，用报告中的 rollback 命令恢复。

## 性能与缓存（B3/B4/B5，2026-12-16 起）

- **索引缓存（B3）**：`GET /api/todo/files` 仅在目录 mtime 变化（或 1 秒 TTL 到期）时重新 `readdir+stat`；服务端写入（原子写）后立即失效，外部新增/删除文件也会在下次请求刷新。文件数超过 5000 时日志打印警告。historylog 列表/搜索只对 mtime 变化的文件重新读取并缓存小写文本（>2MB 的文件不缓存，搜索时按需读取）；写入后清空缓存，搜索立即反映新内容；超过 5000 个文件打印警告。API 响应内容与格式不变。
- **静态资源（B4）**：HTML/CSS/JS/JSON/SVG/MD 带 `ETag`（`W/"<mtimeMs36>-<size36>"`）与 `Last-Modified`，浏览器下次请求带 `If-None-Match` 命中返回 `304`（无响应体）；`Cache-Control: no-cache`（允许缓存但每次校验，修改后立即生效；不再 `no-store`）。文本类型 >1KB 且客户端接受 gzip 时返回 gzip（内存缓存，键为路径+mtime，最多 64 项），带 `Content-Encoding: gzip` 与 `Vary: Accept-Encoding`。**API 响应不 gzip、不加缓存头**（保持原有语义）。
- **iframe 懒加载（B5）**：主页面 `index.html` 的 Table 视图、Prompt 的 Optimization/HistoryLog/Library 三个 iframe 初始不带 `src`，首次点击对应按钮/Tab 才加载；已加载的不重载。`prompt-optimization` 的消息链（`SELECTED_NODES_DATA`、`REQUEST_NODES`、`RELOAD_TEMPLATES`、`UPDATE_JOURNAL`、`TEMPLATE_LIBRARY_UPDATED`）保持不变。首屏不再请求 4 个 iframe 页面与 Tabulator。
- **Tabulator 本地化（B5）**：`table-viewer.html` 本地优先加载 `assets/vendor/tabulator.min.js`、`tabulator.min.css`（5.5.2），文件不存在时回退 unpkg CDN。下载步骤见 [assets/vendor/README.md](./assets/vendor/README.md)（Mac 上用 curl，项目根目录执行）。未下载 vendor 时功能可用（需网络），R-PERF-06 在验证清单中标记“跳过”。

## 节点同步与 TodoList（B6，2026-12-17 起）

- 唯一数据源是节点字段；节点元数据、右侧配置、画布、MD 面板、TodoList 是派生视图。元数据首行编辑会同步标题；Type 改变后按 requirement/feature/prompt 当前前缀重写元数据；解析兼容任意前缀的旧行。
- 三个元数据 textarea 各自记录 `dataset.ownerId`：聚焦中切换节点不会把旧文本写到新节点；节点删除后的失焦解析丢弃。
- 排序默认值：主线/进行中按优先级 5→1，同级按 Created 早→晚；超时按逾期天数从多到少。排序手动选择后切 tab 保留；搜索 tab 不显示排序/筛选。
- 已知限制：MD 面板仍以画布导出为准，节点编辑会覆盖手动编辑的未保存 MD 文本；Builder 追加 journal 时若正聚焦同一节点 textarea，失焦会覆盖追加内容。需要保留时先退出编辑/先暂存。
- 验证：见 [B 阶段验证清单](./VCSOP-B阶段验证清单.md) 第 6 节 R-SYNC-01 到 R-SYNC-14；方案见 [节点同步问题分析与修复方案](./VCSOP-节点同步问题分析与修复方案.md)。B6.1 只加 `skipCanvasTitle`，解决画布标题 contentEditable 光标回行首；R-SYNC-13/14 为光标与元数据标题回归。本机无 Node，尚未运行语法检查或浏览器验证，需在 Mac 上验证。

## 自动测试

```bash
node --check server.js && node --check scripts/vcsop-data.js && node --check test/vcsop-data.test.js
mkdir -p ./tmp
npm test 2>&1 | tee ./tmp/vcsop-test.log
echo "exit: ${PIPESTATUS[0]}"
```

- 当前为 `node --test test/server.test.js test/vcsop-data.test.js`（Node 24 不支持只写目录名 `node --test test`）。
- 预期：server 21 项（A1–A5、B3、B4）+ vcsop-data 16 项，共 **37 项通过**（以 `./tmp/vcsop-test.log` 为准；有失败请连同失败名称与堆栈反馈）。
- 临时目录全部在 `./tmp/` 下，测试结束自动清理；不会写系统 `/tmp`。
- B6/B6.1 只改 `index.html` 与 `styles/main.css`；2026-12-17 自动测试修复另改 `scripts/vcsop-data.js` 与 `test/server.test.js` 的 Vary 断言，见 [B 阶段自动测试修复记录](./VCSOP-B阶段自动测试修复记录.md)。修复后需重新运行测试，前端 R-SYNC-01..14 仍需手工验证。

## 许可证

MIT
