# VibeCodingSOP — Markdown 思维导图与 DeckScript

VCSOP 是本地思维导图、Prompt Library、DeckScript 内容提示词/脚本、Slide 编译、plab 知识库和 voice2md 音频转写工具。网页、VS Code、Obsidian 共用后端和 `<数据目录>/vcsop/` 数据根。

> 原 README 的 98861 B 全文已逐字保留在 [docs/history/README-original.md](docs/history/README-original.md)。以下为当前接手入口；历史命令、旧版本测试数和 Mac 结论不作为现行状态。

## 快速开始

需要 Node/npm 与本地依赖。本项目最近验证环境为 Node v26.15.1 / npm 11.21.3，未在 `engines` 声明最低 Node 版本，不虚构版本门槛。

```
npm ci
npm test
npm run serve:dist:watch
# 浏览器打开 http://localhost:14729/
```

已有匹配依赖可跳过 `npm ci`。`serve:dist:watch` 仅开发预览，多个 watch/构建禁止并发写共享 dist。14729 由用户管理，验收用 14797/14798 和 tmp 实际数据根。`npm test` 在部分本机终端会话会触发重启，改用 `scripts.test` 参数直接 `node --test`，日志写到 tmp，UTF-16LE BOM 必须正确解码。

性能与缓存说明见「性能与缓存」节末「经典脚本 `?v=` 版本号维护」。

## 常用命令

| 用途 | 命令 |
| --- | --- |
| 源码模式 | `node hosts\server.js`（macOS：`node hosts/server.js`；根目录没有 `server.js`） |
| 构建后单次预览 | `npm run serve:dist` |
| 开发监听预览 | `npm run serve:dist:watch` |
| 前端构建 | `npm run build`（只 Vite，不含全部资产自检） |
| 全量测试 | `npm test` |
| 文档质量 | `node scripts/check-docs.js` |
| 源码必需资产 | `npm run check:package-assets` |
| 已构建 Obsidian 目录 | `npm run check:obsidian-assets` |
| VS Code 打包 | `npm run build:vscode` |
| Obsidian 打包 | `npm run build:obsidian` |
| 双端正式包 | `npm run build:release` |
| 独立测试实例 | `node scripts\serve-dist.js 14797 --skip-build` |

发布前由用户维护 `package.json.version`。VS Code 包输出 `release/vibecodingsop-<version>.vsix`；Obsidian 输出完整目录 `release/vibecodingsop/`。不要用 `npm run package` 代替正式打包，它不会先构建前端。安装后完全退出/Reload Window 或重载插件，查看原生设置标题末尾的安装版本，不以包文件名代替实际包内清单。

## 数据与约束

全部用户库、框架、场景、导图、生成记录、真实 c/HTML、账户文件在 `<数据目录>/vcsop/`；vault 是用户另选的实际笔记目录，不自动加后缀。plab 持久化配置为 `<数据根>/plab/plab.json`。API Key 不进入 Git、日志、截图、提示词或包。

场景默认 + 本次覆盖决定单次提示词；场景编辑不静默改写其他字段。c 草稿与正式结果分开，截断/失败不可保存成正式 c。HistoryLog 与 DeckScript 生成记录分开。改经典 JS/引用 CSS 必须同步页面 `?v=`；改 hosts/voice2md 后端要重启，不能只刷新。

### 性能与缓存

构建 hash 资源由 Vite 改名，经典资源与引用 CSS 带 `?v=`，由服务端返回 1 年 immutable 缓存。修改下面左侧文件必须同步所有右侧引用页；新值格式为 `YYYYMMDD` + 两位序号（如 `2026122901`、`2026122902`），与 `package.json` 版本号无关。`npm test` 中的静态检查发现不了“文件改了、v 没变”，人工规则仍须遵守。

### 经典脚本 `?v=` 版本号维护（2026-12-27 起）

以下经典资源不经过 Vite hash 重命名；改变内容后，必须同步所有引用页面的 `?v=`，否则浏览器仍用旧文件。只改服务端文件不会通过刷新自动加载新代码。

| 经典资源 | 被哪些页面引用（改它就要改这些页面的 `?v=`） |
| --- | --- |
| `js/parser.js` | `index.html`、`prompt-optimization.html` |
| `js/framework-instantiate.js` | `index.html` |
| `js/deck-framework.js` | `prompt-library.html`、`prompt-optimization.html` |
| `assets/marked.min.js` | `index.html`、`deckscript.html`、`frameworks.html`、`prompt-historylog.html`、`prompt-optimization.html`、`voice2md.html`（`slide.html` 不引用） |
| `styles/*.css`（每个文件单独改） | 引用该 CSS 的所有 `*.html`（PowerShell：`Select-String -Path *.html -SimpleMatch 'styles/xxx.css?v='`） |

示例：`js/parser.js?v=2026122901`。Vite 打包的 `src/**` 文件重构建后自动换 hash，无需手工修改 `?v=`。新增经典资源/页面时同步引用页和 `test/p13.test.js`。页面未变先查 Network 的脚本 URL 与 `?v=`，强制刷新仅临时绕过。历史原文中的旧值只用于追溯；服务端 `hosts/` 与 `voice2md/` 改动仍需重启。

## 维护文档

- [维护与交接入口](docs/MAINTENANCE.md)：工具链、命令、隔离、故障恢复、版本与下一步。

- [文档导航](docs/README.md)：按用途查找架构、参考资料、实施记录、示例与暂缓/待决策方案。

- [架构](docs/ARCHITECTURE.md)、[数据契约](docs/DATA-CONTRACTS.md)、[配置矩阵](docs/CONFIG-MATRIX.md)。

- [现行规则 AGENTS](AGENTS.md) 与 [历史索引](docs/HISTORY.md)；旧原文全部可逐字追溯。

- [英文入口](README-EN.md)、[配置入口](README-Config.md)、[设计入口](DESIGN.md)、[变更记录](CHANGELOG.md)。

## 故障排查日志

### 2026-12-29：VS Code Webview 内 Plab 页面空白

**状态：** 用户已确认 Plab 页面问题解决。本条记录保留当时的现象、定位依据和排查步骤；本次文档更新没有重新进行 Mac 实机验收。

**现象：** 普通浏览器打开 `http://localhost:14729/plab/` 可以显示页面。在 VS Code 内打开思维导图后，从工具栏进入 Plab，页面标题和关闭按钮出现，但内容区域空白。Network 面板中的 `/plab/` 请求可能显示 `200 OK`，Console 同时报告 `frame-ancestors` 违规。

**根因：** Plab 响应中的 CSP `frame-ancestors` 没有允许当前 VS Code Webview 的实际来源。浏览器采集到的祖先来源包含动态生成的 `vscode-webview://<authority>`，以及上层的 `vscode-file://vscode-app`。只允许 `'self'` 或只添加 `https://*.vscode-cdn.net`，不能替代当前 Webview 的实际来源。

`webview.cspSource` 是 VS Code 提供给 Webview CSP 使用的资源来源表达式，常见值包括 `'self'` 和 CDN 来源。它不等同于 Webview 文档的 `location.origin`，不能单凭它推断嵌入 Plab 的父页面来源。`'self'` 在 Plab 响应中指 `http://localhost:14729` 本身，也不会自动表示 VS Code Webview。

**排查步骤：**

1. 确认当前安装的版本和构建标识。重载 VS Code 并重新启动服务后，再检查 Network，避免读取旧安装包或旧响应头。

1. 在 VS Code Developer Tools 的 Console 中选择实际的 Webview 文档执行上下文，而不是主 Workbench 或 Plab iframe。运行：

   ```
   ({
     href: location.href,
     origin: location.origin,
     ancestorOrigins: Array.from(location.ancestorOrigins || [])
   })
   ```

   在 Webview 文档上下文，`location.origin` 应显示该实例的 `vscode-webview://<authority>`。若在 Plab iframe 上下文，`location.origin` 会是 `http://localhost:14729`；`ancestorOrigins` 可用于核对上层 Webview 和 Workbench 来源。若看到 `vscode-file://vscode-app`，确认当前执行上下文是否误选为主 Workbench。

1. 在 Network 中检查 `/plab/` 请求的 URL、状态、`Sec-Fetch-Dest` 和完整的 `Content-Security-Policy` 响应头。`Sec-Fetch-Dest: iframe` 可确认该请求来自 iframe 导航。

1. 分别核对两层策略：父 Webview 的 `frame-src` 是否允许 Plab 地址；Plab 响应的 `frame-ancestors` 是否允许当前运行时的 Webview 及实际存在的上层来源。只允许已核实且受控的来源，不用宽泛通配值替代来源核验。

**结果判读：** `200 OK` 只说明服务器返回了 HTTP 响应，不保证浏览器允许将页面嵌入 iframe。浏览器仍会根据响应 CSP 检查嵌入来源，因此 Network 中有响应与页面被 CSP 阻止可以同时发生。Console 中的 `frame-ancestors` 违规指向嵌入策略拦截；Chromium 关于 `document.write()` 的警告，以及旧路径的数据安全告警，属于不同问题，应按各自消息和触发场景分别排查。

## 开发约束

临时文件、测试日志和截图只放 `tmp/`；无授权不删 tmp/日志/备份，不移动根 VCSOP 历史文档。T0/T1 已完成；T2 获批的202项曾逐文件记录SHA256并可恢复转移。隔离全量回归于2026-12-29退出码1，随后按manifest恢复202/202项，恢复后树哈希全部匹配（147,222文件、8,509,354,868 B），永久删除0；失败原因尚未诊断，因此T2未通过，不能据此清理。14个 `Code.exe` 命令行无法检查，不停止进程。T3～T5仍需单独批准。不提交、不发布、不升级依赖、不改真实数据或14729。Slide新架构暂缓，长c多段合并待决策，Ollama待开发；Mac实机验收由用户完成。

## 许可

MIT，见 [LICENSE](LICENSE)。
