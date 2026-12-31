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

已有匹配依赖可跳过 `npm ci`。`serve:dist:watch` 仅开发预览，多个 watch/构建禁止并发写共享 dist。14729 由用户管理，验收用 14797/14798 和 tmp 实际数据根。`npm test` 在部分本机终端会话会触发重启，建议按 `package.json.scripts.test` 参数直接 `node --test`，经 `scripts/run-test-evidence.js` 把日志与运行身份写入 tmp；UTF-16LE BOM 必须正确解码。最新完整隔离全量为 **44 个测试文件、502/502 通过、退出码 0**。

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
| 文档与工具专项回归 | `node --test test/docs-quality.test.js test/archive-index.test.js test/run-test-evidence.test.js` |
| 归档恢复身份只读预检 | `node scripts\archive-index.js --preflight=docs/archive/archive-index.json` |

发布前由用户维护 `package.json.version`。VS Code 包输出 `release/vibecodingsop-<version>.vsix`；Obsidian 输出完整目录 `release/vibecodingsop/`。不要用 `npm run package` 代替正式打包，它不会先构建前端。安装后完全退出/Reload Window 或重载插件，查看原生设置标题末尾的安装版本，不以包文件名代替实际包内清单。

## 当前验证状态

**2026-12-31 归档审计高、中等级问题 A-01～A-06 已全部处理，A-07/A-08 未扩大处理。** 最新完整隔离全量为 44 个测试文件 **502/502、失败 0、退出码 0**，日志 72,922 B，SHA256 `FE9D34D57D9C811ACC99E56D6A41CEE0593733FCF719008F8436105EC772BFB3`，见[全量日志](tmp/archive-audit-final-full-20261231.log)与[运行身份](tmp/archive-audit-final-full-20261231.json)。最终验收汇总、隔离源码范围、共享 dist 前后指纹及未验证项见[最终验收报告](tmp/archive-audit-final-validation-20261231.json)。

文档定稿后的专项回归为 **32/32、退出码 0**；文档质量门为 **errors 0、warnings 3**，三项警告仍是源 VS Code 原生标题、安装版本枚举和依赖锁元数据，不是产品测试失败。最终完整交付源码快照覆盖 **578 个文件、20,303,442 B**，覆盖指纹 `F86A649ED8192F1C3EC12433DD5F012B1024A20CBF2403B565B562D6F8C774BE`。README 与维护入口的本次状态更新不改变产品/工具字节，之后单独运行文档专项与质量门。

归档状态：T1/T2/T3/T4/T5 已按各自明确授权完成；T2 原 202 项已永久删除，T5 为 36 份历史文档可逆归档、永久删除 0；T0 冻结计划 4,036 项仍全 `keep`、0 操作。T1/T5 合计 47 份原件、归档和外部/本地备份由[统一恢复索引](docs/archive/archive-index.json)覆盖，只读预检 47/47 通过。**预检不等于执行恢复**：工具不恢复、不移动、不删除；真实恢复须另行明确授权、人工核对来源与哈希。tmp 中的 T1 原件不是永久外部备份，清理前必须先核验和保全。

当前源码与 Obsidian manifest 均为用户维护的 **1.0.58**。现存 1.0.58 VSIX 的只读观测为 406 extension 文件、14,220,218 B，SHA256 `8B024F8C25ED49FB16D2731C6757E76F87472BC4F24684022D71A5157D85F62A`，**不含本轮新增 PKU 红流式资产**；源 `package.json` 的原生标题/安装枚举仍为 1.0.44。未重打包、安装、提交、发布或推送，不手改枚举掩盖差异。PKU 红流式分页已修复，但原用户 Slide 需重新生成，共享 dist 未重建，14729 需用户以后构建、重启并刷新。

外部完整源码/文档备份、交付清单及原始证据在 `D:\github-code\_backup\raw-evidence\archive-audit-remediation-20261231T154749Z\`；最终清单为该目录 `final-delivery-v2\manifest-v2.json`，SHA256 `52D60CED07D73AD93C7558FBC1B9C92AB610CAEEF704603ABE9485725D454FDF`，项目内副本见[交付清单](tmp/archive-audit-final-delivery-manifest-v2-20261231.json)。以上是 Windows 自动回归，**不代替 Mac/三宿主实机、真实模型费用、安装重载及浏览器鼠标键盘全交互验收**。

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

临时文件、测试日志和截图只放 `tmp/`；无授权不删 tmp/日志/备份，不移动根 VCSOP 历史文档。2026-12-29 T2 的 462/427/35 与后来 478/478、488/488 日志均保留为历史证据，不能写成当前基线；当前全量身份以上方 502/502 记录为准。不得从归档工具或恢复预检自行扩展出真实恢复、删除、数据迁移权限。14 个 `Code.exe` 命令行无法检查，不停止用户进程。不提交、不发布、不推送、不升级依赖、不改真实数据、账户、vault、真实 c/HTML、release 或 14729；验收生成使用 mock/隔离账户，明确没有真实费用。Slide 新架构暂缓，长 c 多段合并待决策，Ollama 待开发；Mac 实机验收由用户完成。暂缓开发路线、待决策事项和回滚入口统一见[维护与交接入口](docs/MAINTENANCE.md)。

## 许可

MIT，见 [LICENSE](LICENSE)。
