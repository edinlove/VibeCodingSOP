# 文档实测基线

> 2026-12-29 两阶段文档维护轮；采集时间 2026-12-28T20:12:24.796Z。当前源版本 1.0.45，Git HEAD `b723529`。本次冷启动见 tmp/docs-coldstart.json；历史原文和旧计数只用于追溯，不能代替 Mac/真实模型验收。

| 项目 | 本次实测 | 边界 |
|---|---|---|
| 当前测试 | 452/452，失败 0，文件 41 | 当前源码；日志 tmp/pdab-full-test.log |
| 九页冷启动 | HTTP200，独立14797 | 七项状态GET200；不调用真实模型，未执行浏览器UI验收 |
| 数据根 | D:\github-code\vcsop\VibeCodingSOP\tmp\pdab-work | MD2MIND_WORK_DIR实际根，不追加vcsop |
| 用户VSIX | 1.0.45，404 ZIP条目，14248248B | SHA256 CD3BDBE7DD3DAAF130BBF3ECE92B586C25C4FB898C5A0AE438A44B98008830F3；402文件（404总条目含目录） |
| VSIX版本 | 原生标题 1.0.45；安装枚举 1.0.45 | 源标题/枚举 1.0.44由构建暂存同步，不手改 |
| 三宿主模块 | server.js / extension.js / hosts/deckscript-c-tasks.js | VSIX内字节与源码一致；没有重建或安装 |
| Obsidian目录 | 403文件，19768008B | 只读核验，未替换 |

## 历史审计附录（不覆盖旧字节）

以下是 P-D0 只读审计旧快照，保留旧 HEAD 与历史计数；其 446/446 属于 1.0.44，不作当前1.0.45验收。当前原文另见 docs/history/*-original.md。

# VCSOP P-D0 只读审计基线

采集时间：2026/12/29 03:49:03（Asia/Shanghai）。Git HEAD：`405c9bd`。采集开始时 Git 工作区无源码改动；本步新增维护文档和 tmp 证据，不改功能代码、不调用真实模型。

## 当前版本与证据

| 检查对象 | 观察值 | 性质 |
| --- | --- | --- |
| 源码/原生 Obsidian manifest | 1.0.45 | 一致，用户维护 |
| VS Code 源原生标题/默认安装版本 | VibeCodingSOP 1.0.44 / 1.0.44 | 打包暂存同步，当前 VSIX 已同步到 1.0.45 |
| package-lock.json | 1.0.10 | 依赖锁审计项，未升级 |
| Node / npm | v26.15.1 / 11.21.3 | 仅记录本次环境 |
| 测试入口 | 40 个文件，全部存在 | 来自 package.json scripts.test |
| 最近全量测试证据 | 446/446，fail 0 | 1.0.44 历史日志；本步未重跑 |
| 最近 plab/Obsidian 定向测试 | 29/29 | 1.0.44 历史日志；本步未重跑 |
| 最新 VSIX | 404 条目，14,248,248 B | CD3BDBE7DD3DAAF130BBF3ECE92B586C25C4FB898C5A0AE438A44B98008830F3 |
| VSIX 原生标题 | VibeCodingSOP 1.0.45；默认安装 1.0.45 | 与源码版本一致；包内默认枚举单值 |
| VSIX 三宿主模块 | server.js=源码一致；extension.js=源码一致；deckscript-c-tasks.js=源码一致 | 只读字节比较 |
| Obsidian 安装目录 | 403 文件，19,768,008 B | 未修改 |
| dist 主入口 | dist/index.html 541,469 B；dist/assets/deckscript-CiMxujrA.js 141,878 B；dist/assets/deckscript-CMlXNwI7.css 36,145 B；dist/assets/index-CWlWHlZd.js 323,405 B；dist/assets/index-DF8PpwBK.css 100,910 B | 未重新构建 |

## 审计范围与动作矩阵

纳入 464 个源/文档/种子/资产文件。Markdown 文档 77 份，其中根目录 `VCSOP-*.md` 59 份；另有 9 个页面 HTML 作为代码入口保留。

动作分布（所有 archive/split 都是候选建议，不代表本步移动）：

| 动作 | 文件数 | 说明 |
| --- | ---: | --- |
| keep | 388 | 当前代码、随包资产、保护文档 |
| update | 12 | 当前入口需要更新 |
| review | 6 | 需状态确认或依赖审计 |
| archive | 58 | T1 经逐份确认后归档 |

每个条目在 `docs-inventory.jsonl` 有大小、SHA256、mtime、引用来源、依赖与动作；文档矩阵见 `docs-audit-matrix.csv`。自动动作是定位线索，不是删除授权。

### 当前维护入口逐份审计

| 文件 | 现行内容/状态 | 审计发现与下一步 |
| --- | --- | --- |
| README.md | 顶部常用命令较新，历史功能/进度仍混放 | 保留常用命令入口；将 1.0.36/425/226/37 文件历史移入历史段，现行版本/测试/入口按当前基线更新；含“37个文件/420项”命令表已过时 |
| README-EN.md | 头部已提示中文版唯一来源，但正文仍旧 | 全文仍写 pnpm start / 5000 / 根 server.js / todo、prompt；旧 GitHub 链接；P-D5 校正快速命令、数据路径与安全提示，历史路线另存 |
| README-Config.md | 命令与配置入口部分旧 | node server.js、DEPLOY_RUN_PORT、根 obsidian/、旧 prompt/、.vscodeignore、startServer(port,workDir) 说明需更新；保留配置项清单并校正实际文件 |
| README-MetadataLogic.md | 元数据业务分析文档 | 保留元数据块/保存逻辑作为历史分析，标注当前实现入口与旧 Mac file:// 链接；不把旧缺陷分析当现行契约 |
| AGENTS.md | 254,859 B，多批次顶部记录混放 | P-D3 拆当前规则与逐字历史，保留全部批次、证据路径、原话要求；本步不删不改历史 |
| CHANGELOG.md | “未发布（1.0.31 开发中）” | 未记录 1.0.32 起 DeckScript、plab、voice2md、Slide、修复及版本变化；按实际日期/证据补录，不虚构发布日期 |
| DESIGN.md | 单节点侧栏基础设计 | 与多页面/深色主题/宽屏布局现状不同；P-D5 扩为当前设计入口，旧单节点设计保留为背景 |
| LICENSE | MIT 许可证 | 保留，不改许可 |
| docs/VCSOP-框架与模板配置来源维护说明.md | 框架/Library 配置来源说明 | 路径、种子补缺失、来源徽标说明保留；仍写 startServer(port,workDir)，与最新显式 vault 选项不同；P-D2/D4 更新并链接单一配置来源 |

### 引用与失效链接

本地 Markdown 链接缺文件 6 条：

- `VCSOP-Deck内容框架验证.md` → `./tmp/vcsop-b1-fix-test-final.log`
- `VCSOP-Deck内容框架验证.md` → `./tmp/vcsop-b1-fix-v05-build-vscode.log`
- `VCSOP-Deck内容框架验证.md` → `./tmp/vcsop-b1-fix-v05-assets-vscode.log`
- `VCSOP-Deck内容框架验证.md` → `./tmp/package-assets-vscode.json`
- `VCSOP-Deck内容框架验证.md` → `./tmp/package-assets-vscode-2026-12-19T04-04-46-500Z.txt`
- `VCSOP-页面加载速度排查与优化建议.md` → `chrome_console_NetWork.jpg`

这些都属于历史证据：5 条早期 tmp 日志/清单（未在项目内找到），1 条 `chrome_console_NetWork.jpg`（实际截图已以 NetWork6/7 等名称保留）。不因缺证据删历史段落；T1 归档时注明缺失或提供正确可查路径。当前根维护文档没有缺文件的本地 Markdown 链接。

另有 2 条旧 Mac `file:///Users/ed/.../index.html#L...` 引用，只记录，不作为本地文件验证目标。代码示例、外链和历史原文均未误判为本地失效链接。

### 待确认与下一阶段

本步不直接重写根维护文档。下一阶段 P-D1 先补快速上手/恢复手册，P-D2 补架构与数据契约，P-D3 再迁移 AGENTS 历史；每步按计划批准边界执行。待确认项见 [P-D0 待确认清单](../tmp/docs-open-questions.md)，建议项已附默认处理方式。

完整证据：`tmp/pd0-audit.js`、`tmp/pd0-audit.log`、`tmp/docs-baseline.json`、`tmp/docs-inventory.jsonl`、`tmp/docs-audit-matrix.json/csv`、`tmp/docs-references.json`、`tmp/docs-version-config-audit.md`、`tmp/pd0-matrix-summary.txt`、`tmp/pd0-source-map.txt`。
