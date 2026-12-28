# VCSOP 维护与交接入口

> 文档维护阶段 P-DA 与 P-DB 覆盖原 P-D1～P-D6。这里是当前接手入口；历史批次原文见 [AGENTS 历史原文](history/agents-original.md)。归档移动、tmp 清理和真实数据处理仍属 T0～T5，尚未获准执行。

## 当前状态

<!-- BEGIN:CURRENT-BASELINE -->
采集与验证结果来自本轮实际日志/只读包核验；未运行项保留未执行，不沿用上次成功结果。

| 项目 | 实测值 | 边界/证据 |
| --- | --- | --- |
| 采集时间（Asia/Shanghai） | 2026/12/29 04:12:24 | 自动记录，不代表 Mac 实机 |
| Git HEAD | `b723529` | 执行前工作区；本维护轮不提交 |
| 用户源版本 / Obsidian manifest | 1.0.45 / 1.0.45 | 一致 |
| VS Code 源标题 / 安装版本枚举 | VibeCodingSOP 1.0.44 / 1.0.44 | 源滞后由打包暂存同步，不手改 |
| Node / npm | v26.15.1 / 11.21.3 | 最近验证环境，非最低要求 |
| 当前全量测试 | 452/452，失败 0，文件 41 | 执行退出码 0；日志 `tmp/pdab-full-test.log` |
| 当前 VSIX | 1.0.45，404 条目，14,248,248 B | SHA256 `CD3BDBE7DD3DAAF130BBF3ECE92B586C25C4FB898C5A0AE438A44B98008830F3` |
| VSIX 三宿主模块 | hosts/server.js=源码一致；hosts/extension.js=源码一致；hosts/deckscript-c-tasks.js=源码一致 | 本轮只读源/包字节比较 |
| Obsidian 安装目录 | 403 文件，19,768,008 B | 只读核验，未替换 |
| 隔离服务 | 9页与各模块入口HTTP200；7项状态GET200 | 独立端口 + tmp 数据根，不调用真实模型 |
| 文档检查 | 阻断 0，警告 3，历史副本 8 | PASS；历史原文哈希已核对 |
| 当前实现边界 | Mac 实机未取得；真实模型未调用；发布包未重建 | 冷启动证据 `tmp/docs-coldstart.json`；历史 `docs/HISTORY.md` |
<!-- END:CURRENT-BASELINE -->

当前代码由用户维护版本；本维护轮不升版本、不提交、不发布、不改真实库或 vault。Slide 新架构暂缓，长 c 多段合并待决策，Ollama 待开发。Windows 自动验收不代替 Mac 实机验收。

## 快速开始

1. 项目根执行 `npm ci` 安装锁定依赖；已有 `node_modules/` 且版本匹配时无需重复安装。本项目只验证过 Node v26.15.1 / npm 11.21.3，未在 `engines` 声明最低 Node 版本。
2. 执行 `npm test`；测试日志按需写到 `tmp/`。本机终端可能因 `npm test` 重启，可从 `package.json.scripts.test` 读取参数后用 `spawnSync(process.execPath,args,{encoding:'utf8'})` 运行并保存 UTF-8 日志；当前 `tmp/pdab-full-test.log` 即此方式。历史 d24 日志是 UTF-16LE BOM，需用 `TextDecoder('utf-16le')` 解码；两种都核对最后 `ℹ pass/fail/tests` 和退出码，不按编码乱码判定失败。
3. 前端预览执行 `npm run serve:dist:watch`，访问 `http://localhost:14729/`。只供开发，不进生产安装流程；共享 `dist/` 禁止多个 watch 或构建并发写。
4. 发布由用户确认版本后执行 `npm run build:release`；它在打包前构建前端并检查发布资产。只查宿主用 `npm run build:vscode` / `npm run build:obsidian`，它们不会先单独构建前端。

完整命令、三端安装与恢复见本文后半部分；架构见 [ARCHITECTURE.md](ARCHITECTURE.md)，数据契约见 [DATA-CONTRACTS.md](DATA-CONTRACTS.md)，配置与版本链见 [CONFIG-MATRIX.md](CONFIG-MATRIX.md)。

## 执行命令

在项目根执行。Windows PowerShell 用反斜杠；macOS zsh 将路径改为 `/` 并使用单引号。路径含空格或中文时使用参数化进程调用，不要用字符串拼接 shell 命令。

| 用途 | 命令 | 检查点 |
| --- | --- | --- |
| 全量测试 | `npm test` | 以真实日志的最后汇总计数为准，包含 40 个既有测试文件和 `test/docs-quality.test.js` |
| 文档质量 | `node scripts/check-docs.js` | 阻断错误必须为 0；历史链接与版本边界作为警告 |
| 源码预检 | `npm run check:package-assets` | 必需种子、宿主模块、库正文齐全 |
| 前端构建 | `npm run build` | `vite build`，不包含全部资产检查 |
| 双端打包 | `npm run build:release` | 构建暂存后输出 VSIX 与 Obsidian 完整目录 |
| VSIX 单独打包 | `npm run build:vscode` | 产物在 `release/vibecodingsop-<version>.vsix` |
| Obsidian 单独打包 | `npm run build:obsidian` | 产物是 `release/vibecodingsop/`，不是 `release/obsidian/` |
| 检查已构建目录 | `npm run check:obsidian-assets` | 查实际安装目录，不是源码预检 |
| 开发预览 | `npm run serve:dist:watch` | 默认 14729，仅开发 |
| 单次 dist 服务 | `npm run serve:dist` | 构建后启动，不监听源码 |
| 源码服务 | `node hosts\server.js` | 根目录没有 `server.js` |

不要使用 `npm run package` 当正式打包命令：它只调用 `vsce package`，不会先构建前端。当前 Vite 配置加载器会打印 CommonJS/ESM 提示；这是工具配置警告，不改变发布白名单或安装流程。

## 三端安装与重载

**VS Code**：安装前核对包内 `extension/package.json.version`。安装后完全退出 VS Code 或执行 Developer: Reload Window，打开设置查看标题末尾版本号。不要手改 `installedVersion` 枚举来“修正”版本；正式包由构建暂存同步，源标题滞后见配置矩阵。

**Obsidian**：把 `release/vibecodingsop/` 的完整文件复制到 `<Vault>/.obsidian/plugins/vibecodingsop/`，重载插件或退出重启，在社区插件设置查看标题 `VibeCodingSOP <manifest.version>`。保留原有数据目录输入、浏览、保存、恢复默认和服务启动/停止/重启机制；不要用 VS Code 的最后选择机制强行替换它。

**网页**：先启动服务再打开页面；静态 HTML 与未带 hash 的经典资源为 `no-cache`，`assets/` 下构建 hash 文件使用长期 immutable 缓存。改 `js/parser.js`、`js/deck-framework.js`、`js/framework-instantiate.js`、`assets/marked.min.js` 或引用中的 `styles/*.css` 后，必须同步修改引用页面的 `?v=`。改了 `hosts/` 或 `voice2md/` 的服务端代码要重启服务，刷新不能加载新后端。

## 数据、隔离与恢复

数据目录是父目录，实际服务数据根是 `<数据目录>/vcsop/`。网页源码模式默认父目录为项目根；宿主显式传入的工作目录是数据根本身。`MD2MIND_WORK_DIR` 用于测试/独立实例，值是真实数据根，不能再机械追加 `vcsop`。VS Code 侧边栏最后选择的数据目录存入 globalState；Obsidian 的相对目录按 Vault 解析，`.` 为 Vault 根。

真实 plab vault 是用户在原生设置中选择的文件夹，原样使用，不追加 `vcsop/plab-vault`。`<数据根>/plab/plab.json` 是唯一持久化配置来源。VS Code 原生选择先写 globalState，再尽力写 Global 并清理旧 Workspace/Folder；没有工作区时可选作用域清理失败，不中断已经保存的选择。Obsidian 保留原生设置卡，不为统一体验改掉原功能。

隔离演练使用 `tmp/` 内的明确绝对目录，端口 14797/14798，不访问 14729。先确认端口没有监听，再按需要设置 `MD2MIND_WORK_DIR`、`MD2MIND_CONFIG_FILE`、`MD2MIND_SEEDS_DIR`，最后加载服务端模块。不要先 `require(server.js)` 再设环境变量，否则日志/数据根可能先初始化到真实目录。

| 情况 | 先查 | 恢复方式 |
| --- | --- | --- |
| plab 提示目录不存在 | 状态页“配置原值、plab.json、数据根、实际目录” | 在原生命令重新选择本机实际文件夹；不要猜着删后缀或自动拼接 |
| 跨系统路径 | Windows `D:\...` 不能在 Mac 用；POSIX `/Users/...` 不能在 Windows 用 | 选择当前系统存在的文件夹；无效目录不会覆盖有效 plab.json |
| 页面显示旧样式/逻辑 | 页面 `?v=`、dist HTML 引用 hash、实际运行的代码根 | 修改版本标记，按正确命令重建，再重启/刷新 |
| 服务启动失败 | 端口占用、数据根可写、宿主完整模块 | 停止冲突进程；安装完整包，不只手抄单个 `main.js` |
| 生成 c 不完整 | finish_reason、maxTokens、任务状态、原文路径 | 截断/失败草稿只能重试或导出草稿；不能保存为正式 c，也不能无模型拼接补齐 |
| 原生目录修改后仍用旧值 | globalState/配置作用域旧值、实际 plab.json、数据根 | 先用命令面板重新选择本机文件夹，再查看运行信息；先备份再改真实 JSON |

迁移/卸载前备份整个数据根，包含 `seed.json`、Library、框架、场景、导图、任务账本、真实 c/HTML、`plab/plab.json` 和模型账户文件。API Key 只保留原文件，不复制到文档、日志、截图、提示词或 Git。恢复时使用版本匹配的完整宿主代码和数据根；删除或归档不是恢复的必要步骤。

回滚代码用已确认的上一版 VSIX 或完整 Obsidian 安装目录，不覆盖数据根。`release/vibecodingsop.zip` 是旧 Obsidian 打包形式，不是 VS Code 插件。当前 `release/vibecodingsop/` 是 Obsidian 安装目录，无 `package.json`，版本从 manifest 确认。

## 代码与数据入口

共享后端是 [server.js](../hosts/server.js)，VS Code 入口是 [extension.js](../hosts/extension.js)，Obsidian 入口是 [main.js](../hosts/obsidian/main.js)。九个页面入口列在架构文档。plab 路径解析唯一实现在 [site-config.js](../hosts/plab/site-config.js)。

## 配置与版本

版本唯一源是 `package.json.version`，由用户维护。Obsidian manifest 必须一致；打包暂存同步 VS Code 原生标题与安装版本枚举，不改用户源版本。`package-lock.json` 是依赖锁元数据，当前版本字段与源版本不同，不升级依赖、不手改锁掩盖差异。

根 [config.json](../config.json) 只保存开发配置；服务端读取 `MD2MIND_CONFIG_FILE` 或静态根 `config.json`，其 `dataDir` 决定网页默认父目录。日志级别 `MD2MIND_LOG_LEVEL` 优先于 `debugLog`。`<数据根>/api/accounts.json` 同时保存语音识别账户、文本账户与顶层 `llm` 配置，保存前备份到 `backups/api/`。

## 验证与恢复

当前快照见 [基线](history/baseline.md) 和 [冷启动记录](../tmp/docs-coldstart.json)。证据日志只证明日志实际记录的版本；历史 1.0.44 的 446/446 不等于当前源码成功。当前用户构建的 1.0.45 VSIX 本轮做包结构/模块/哈希与隔离服务核验；本轮未替用户重新安装到 Mac 或重建交付包。

不把写入成功当生成完整；不把 Windows 模拟当 Mac 实机通过；不把测试计划勾选当用户验收成功。本轮尚未实测的界面交互保留现有自动回归证据边界，不伪造浏览器截图。

## 历史与下一步

历史索引见 [HISTORY.md](HISTORY.md)。文档维护已按两阶段执行；尚未移动/删除任何 tmp、backups、根 VCSOP 历史文档、真实 vault 或用户库。T0 先冻结真实清单，T1～T5 每个阶段均需另行批准。

本轮证据：`tmp/pdab-*.log/json`、`tmp/docs-coldstart.json`、`tmp/docs-history-migration.json`。待用户决定项：Mac 实机安装验收；长 c 多段策略；Ollama 后续开发；依赖锁元数据审计。Slide 新架构与 DeckScript 预览手风琴/拖拽三项仍按已确认决定暂缓/取消，不自动恢复。
