# VCSOP 维护与交接入口

> **P-D0 已完成；P-D1–P-D6 待批准。** 当前为接手入口与基线，不是完整冷启动验收。文档维护共 7 个执行阶段（P-D0–P-D6），其后归档清理共 6 个阶段（T0–T5）；P-D7 只是排序/完成条件，不另算阶段。历史文件原文尚未迁移或删除。

## 接手前先看什么

先看 [当前基线](../tmp/docs-baseline.md) 和 [版本/配置审计](../tmp/docs-version-config-audit.md)，再看 [文档维护与归档计划](./superpowers/plans/2026-12-29-archive-cleanup-plan.md)。根 [README](../README.md) 的顶部常用命令仍可用，但下方有历史段落；本入口不复制大段命令。

## 当前状态

基线采集：2026/12/29 03:49:03（Asia/Shanghai），HEAD `405c9bd`。源码版本与 Obsidian manifest 均为 **1.0.45**，当前 VSIX 为 **1.0.45**；源 VS Code 原生标题暂为 VibeCodingSOP 1.0.44，构建暂存清单同步为 1.0.45，这不是又要求手改原生标题。

最近历史证据是 1.0.44 的全量 **446/446、0 失败**（40 个文件），plab/Obsidian 定向 **29/29**。P-D0 没有重跑构建、安装或真实模型调用；1.0.45 包的实际安装/冷启动验收待后续。

当前 VSIX：404 条目，14,248,248 B，SHA256 `CD3BDBE7DD3DAAF130BBF3ECE92B586C25C4FB898C5A0AE438A44B98008830F3`。Obsidian 安装目录 403 文件，19,768,008 B。Mac 实机结果未在本次审计中取得。

## 文档地图

| 文档 | 当前用途 |
| --- | --- |
| README.md | 常用命令入口；当前段与历史段仍需 P-D5 分离 |
| README-EN.md / README-Config.md | 英文说明/配置说明；旧命令和路径已入审计矩阵 |
| README-MetadataLogic.md | 元数据历史分析与现行实现对照材料 |
| AGENTS.md | 批次记录与规则；P-D3 将完整历史迁入历史入口 |
| CHANGELOG.md | 未发布段停在 1.0.31，待补录实际变更 |
| DESIGN.md / LICENSE | 基础设计背景/MIT 许可 |
| docs/VCSOP-框架与模板配置来源维护说明.md | Library/框架数据来源与种子补齐 |
| docs/superpowers/plans/ | 已实施批次计划与进行中的决策/归档计划 |
| 根目录 VCSOP-*.md | 59 份历史/现行混放；T1 仅归档已确认完成或被替代的文档 |

本次审计共有 77 份 Markdown，59 份根 VCSOP 文档；候选动作 update=12、archive=58、review=5、keep=2（针对 76 份文档，不代表本步移动）。逐份矩阵：[CSV](../tmp/docs-audit-matrix.csv)；全文件清单：[JSONL](../tmp/docs-inventory.jsonl)；引用关系：[JSON](../tmp/docs-references.json)。

## 代码与数据入口

9 个页面 HTML 均引用 `src/pages/<page>/index.js`，由 Vite 打包到 dist；根 hosts 共享服务。

| 功能 | 页面入口 | 后端/共享入口 |
| --- | --- | --- |
| 思维导图/节点/设置 | src/pages/main/index.js | hosts/server.js、js/parser.js；节点 body/meta/journal 分开 |
| Prompt/Library/Optimization | src/pages/prompt-*/index.js | seeds/library/ → 数据根 library/；HistoryLog 与 DeckScript 记录分开 |
| 框架 | src/pages/frameworks/index.js | 数据根 frameworks/；framework.json 原值与 meta.json 覆盖 |
| DeckScript | src/pages/deckscript/index.js | js/deckscript-generate.js、hosts/deckscript-c-tasks.js；a/b 提示词，c 草稿/正式产物分开 |
| Slide | src/pages/slide/index.js | js/slide-*.js、hosts/server.js；当前模板渲染与页内预览，不自动调用模型 |
| plab | 首页工具栏浮层/plab 站点 | hosts/plab/site-config.js、plab/；plab.json 唯一目录来源 |
| voice2md | src/pages/voice2md/index.js | voice2md/store.js、accounts.js、providers/；任务/结果/账户文件分开 |
| Table | src/pages/table-viewer/index.js | 当前导图只读视图 |
| VS Code/Obsidian 宿主 | hosts/extension.js / hosts/obsidian/main.js | 安装包根是 hosts 模块的发布布局，不是根目录 server.js |

完整模块依赖见 [引用清单](../tmp/docs-references.json) 和 [基线源码地图](../tmp/pd0-source-map.txt)。

## 执行命令（当前已核对，尚未执行验收）

在项目根 PowerShell 执行；Mac 使用同样的 npm 入口，把路径分隔符改为 `/`。

| 用途 | 命令 | 注意 |
| --- | --- | --- |
| 网页开发预览 | npm run serve:dist:watch | 共享 dist；不与另一构建并发写，14729 由用户管理 |
| 单次 dist | npm run serve:dist | 构建后启动；改前端后重建 |
| 源码模式 | node hosts\server.js | 项目根没有 server.js |
| 全量测试 | npm test | 参数来自 package.json scripts.test，40 文件；日志只写 tmp/ |
| 前端构建 | npm run build | 不包含全部产物自检 |
| 双端打包 | npm run build:release | 内含前端构建与资产检查，输出 release |
| VSIX 单独打包 | npm run build:vscode | 不是 build 前端 |
| Obsidian 目录 | npm run build:obsidian | 输出 release/vibecodingsop/，不含 package.json |
| 必需资产 | npm run check:package-assets | 检查种子/宿主补齐/发布依赖 |
| 已构建 Obsidian 资产 | npm run check:obsidian-assets | 检查已生成安装目录 |

网页访问固定端口 14729。VS Code 安装后完全退出重启或 Reload Window；Obsidian 更新完整安装目录后重新加载/退出重启。原生设置标题用于确认实际安装版本。开发预览 watch 不进入生产安装流程。

## 数据保护与恢复入口

用户数据统一在 `<数据目录>/vcsop/`：todos、library、frameworks、deckscript、voice2md、historylog、exports、slides、plab/plab.json、api/accounts.json、backups、logs。真实 vault 与 Obsidian Vault 根目录不是同一个概念，不能按目录名猜数据归属。

迁移或备份整个数据根时包含 seed.json；真实场景/框架/Library/Key/vault 只在用户授权后处理。API Key 不进 Git、日志、截图、提示词或发布包。删除、归档、依赖升级、提交、发布均需明确授权；归档和测试清理不混为一次操作。

发布回滚使用经确认的上一版本 VSIX 与完整 Obsidian 安装目录；当前 release/vibecodingsop.zip 是旧 Obsidian 打包形式，不是 VS Code 插件。本步不生成或删除发布包。恢复步骤在 P-D1 写成独立检查表，本入口先给数据根与包类型定位。

## 当前决策与下一步

Slide 新架构暂缓；长 c 多段拼接待决策；Ollama 待开发。Mac 实机验证仍需用户执行，未把 Windows 自动回归当实机通过。

本步只做 P-D0 审计和维护入口，根维护文档全面重写、历史迁移、链接修订与冷启动验收分别在 P-D1–P-D6 进行。待确认项见 [审计问题清单](../tmp/docs-open-questions.md)；默认推荐先做 P-D1，不提前移动归档文件。
