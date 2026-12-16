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

### Prompt 模板库
- **模板管理**：支持导入、编辑、禁用 Prompt 模板
- **分组展示**：按 PromptType 自动分组，支持收藏置顶
- **版本控制**：模板支持版本号管理，自动备份历史版本
- **Builder 功能**：一键将选中的节点信息生成为 Markdown/JSON，自动追加到节点元数据
- **History Log**：记录所有 Builder 生成的文件，支持追加到节点正文
- **模板选择（Optimization 页）**：顶部按“类型 / 标签 / 关键词 / 仅收藏”筛选，筛选结果直接列出并带复选框，勾选即加入“已选模板”；“常用模板”为收藏模板的换行快捷区，超过 2 行显示“展开/收起”；在 Library 页修改收藏或模板后，Optimization 页自动重新加载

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

**数据路径配置**：进入 `设置 → 社区插件 → VibeCodingSOP`，可修改数据目录（默认 `EdPau3/`，相对于 Vault 根目录）。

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
| `npm test` | `node --test test/server.test.js`，运行阶段 A 的单元与接口测试（Node 24 不支持只写目录名 `node --test test`） | 无 |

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
├── assets/                     # 图标资源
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
│   └── build-obsidian.js       # Obsidian 构建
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
| `server.js` | HTTP 服务，支持独立运行或被 VS Code/Obsidian 插件 require |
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

**文件与格式：**

- 文档：`todo/*.md`；模板库：`prompt/promptTemplateLibrary.json`、`prompt/promptTemplateConfig.json`、`prompt/template/*.md`。
- 所有写入均为**原子写**（同目录临时文件 → fsync → rename），保存失败不会留下半截文件，原文件不动。
- 备份：`todo/.bak/`。每次保存前备份原文件，命名 `<原文件名>.<yyyyMMdd-HHmmss-SSS>.bak`（毫秒，同一分钟内多次保存不会互相覆盖）；内容与最新备份相同时跳过；**按文件各保留最近 N 份**（默认 50，日志面板“保存日志数”可调）；旧版分钟级命名仍可读取。
- 恢复：Markdown 面板 → 日志 Tab → “备份恢复”，选择备份后点击“恢复”；恢复前会自动备份当前文件，并清除该文件的节点暂存，避免下一次保存把旧暂存合并回来。
- 暂存（工具栏、节点信息栏、MD 面板的“暂存”按钮及 `Ctrl+S`）：把画布上所有节点的草稿和 MD 面板草稿写入**浏览器 localStorage**，用于编辑中途离开、刷新、关闭浏览器或重启服务后恢复草稿。它**不写 `todo/*.md`、不生成 `.bak`、不产生保存日志**，所以日志不会增加、磁盘文件不受影响；只有工具栏“保存”（或自动保存）才会落盘并备份。
  - 暂存键：节点暂存键 `vcsop.temp.node.<文件名>.<uuid>`，MD 面板暂存键 `vcsop.temp.md.<文件名>`；节点 id 即 uuid，节点增删或重新打开文件后暂存不会串到别的节点。旧版 `tempSave_*` 键启动时清除（不迁移）。暂存与设置**不随迁移带走**。
  - 暂存不会覆盖画布上的修改：只有用户在 MD 编辑器里手动改过内容，点“暂存”才会把编辑器内容解析回画布；否则只保存画布当前状态（2026-12-16 修复，此前会用旧编辑器文本回退画布修改）。
- 模板：读写统一使用 `WORK_DIR/prompt/template/`（插件模式下不再读插件代码目录）。读取接口（`GET /api/prompt/template/:file`）兼容库中 `file` 字段的写法（`./prompt/template/<名>.md`、`prompt/template/<名>.md`）与裸文件名，路径穿越一律拒绝。编辑模板时，若标题/版本/日期改变导致文件名变化，先重命名文件再写库，失败则不改库。
- 文件名：用户输入的标题/文件名先净化（非法字符 `/\:*?"<>|` 替换为 `-`，去首尾点和空格，Windows 保留名加 `_`，超长截断，空名给默认值）；改名为已存在文件时返回 409，默认不覆盖。

## 许可证

MIT
