# VCSOP 架构与模块入口

> 现行接手契约。旧 AGENTS 技术章节已逐字保存在 [agents-original.md](history/agents-original.md)，其中旧行号、目录树、命令和历史结论不作为当前实现依据。

## 运行链路

VCSOP 是本地 Node HTTP 服务加 Vite 多页面前端。网页、VS Code Webview 与 Obsidian 视图共用同一套页面和后端；宿主负责选择数据目录、启动/停止服务，不复制业务实现。

`package.json` 的 Vite 构建把九个页面入口打包到 `dist/`。开发源码模式直接提供项目根；dist 模式由 `scripts/serve-dist.js` 设置 `VCSOP_STATIC_DIR=dist`。安装包把 dist 的页面、`assets/js/styles` 等平铺到扩展根，把后端模块按白名单复制到包根，因此包内 `server.js` 在扩展根，不是项目根的 `server.js`。

[server.js](../hosts/server.js) 的资源根 `BASE_DIR` 是源码项目根、dist 目录或插件扩展根，由实际文件和 `VCSOP_STATIC_DIR` 决定。`DATA_BASE_DIR` 默认为项目根或 dist 的父目录；服务数据根 `WORK_DIR` 通常为 `<数据目录>/vcsop`，测试可显式覆盖。资源根与数据根不是同一概念。包内从资源根读取 `js/deck-framework.js`、`js/deckscript-generate.js`、`js/deck-html.js` 和 Slide 运行时，这些依赖必须随包完整发布。

## 页面入口

| 页面 | HTML / 前端入口 | 职责与后端 |
| --- | --- | --- |
| 思维导图/设置 | [index.html](../index.html) → `src/pages/main/index.js` | 画布、节点编辑、文件/挂载/导出、设置浮层；`/api/todo/*`、`/api/config/*`、日志等 |
| Table 只读 | [table-viewer.html](../table-viewer.html) → `src/pages/table-viewer/index.js` | 当前导图节点只读视图，不保存节点 |
| Prompt Library | [prompt-library.html](../prompt-library.html) → `src/pages/prompt-library/index.js` | Library 模板、正文和元信息；数据根 `library/`，种子 `seeds/library/` 只补缺失 |
| Optimization | [prompt-optimization.html](../prompt-optimization.html) → `src/pages/prompt-optimization/index.js` | 选择模板与导图生成 a 提示词；可导出 a.md，可选文本模型直接生成；不把目标模型当调用配置 |
| HistoryLog | [prompt-historylog.html](../prompt-historylog.html) → `src/pages/prompt-historylog/index.js` | Prompt/Builder/Deck/a/调用记录统一查看；来源筛选，草稿/正式 c 不混入 |
| Frameworks | [frameworks.html](../frameworks.html) → `src/pages/frameworks/index.js` | 独立框架管理、Markdown 预览和元信息；`framework.json` 原值与 `meta.json` 覆盖分离 |
| DeckScript | [deckscript.html](../deckscript.html) → `src/pages/deckscript/index.js` | 四个页签：编辑 → 实时生成 → 生成记录 → 场景库；场景默认与本次覆盖、run、草稿和正式 c |
| Slide | [slide.html](../slide.html) → `src/pages/slide/index.js` | 选 c、演示配置、结构编辑、确定性编译、已保存 SlideLibrary 与页内预览 |
| voice2md | [voice2md.html](../voice2md.html) → `src/pages/voice2md/index.js` | 音频转写任务、结果/报告、账户与文本模型调用；共享 `voice2md/` 后端 |

共享浏览器模块在 `src/core/`，包括生成、调用运行器、UI/保存工具等；页面模块不直接手写另一套后端规则。`js/parser.js`、`js/deck-framework.js`、`js/framework-instantiate.js` 是页面/服务端共用的经典脚本，改变后按维护入口的缓存规则处理。

## 模型契约

1. 阶段 A：导图 + Library 模板/框架/Deck 规则生成全量内容提示词 a。导出 a 不需要模型；只有显式选择账户并点击“调用大模型生成 a.md”才发请求。提示词中的“目标模型”是给外部 AI 的元信息，不是本机调用开关，也不能猜测账户。
2. 阶段 B：用户提供 a，场景库与本次覆盖决定面向对象内容提示词 b。b 由 `js/deckscript-generate.js` 纯组装，不调用模型。场景默认是基线，`S.policyOv` 键存在时本次覆盖优先；空覆盖表示本次“无”，不是空值回退。场景列表逐行保留，不插分号、顿号，不静默拆标点、去重或截短。
3. 阶段 C：外部 AI 按 b 输出 c，或用户显式选择文本模型在 DeckScript 调用。输出长度受模型 `max_tokens`/finish_reason 影响，分段/合并不等于自动修复不完整。`finish_reason=length`、未完成、截断或字节不一致的 c 不能写正式结果。长 c 多段拼接策略仍待决策。
4. Slide：解析 c 的结构附录和正文标题，生成 `vcsop-slide-json/1`，按所选模板确定性编译，不调用模型。场景可决定 H2/H3 目录层级、章序和结尾；总结/小结/速查是正文章节，不自动加“谢谢”章。Slide 全出口过滤时间戳，md 保留原文。Slide 新架构暂缓。

## 宿主边界

[VS Code extension.js](../hosts/extension.js) 使用 globalState 记录最后数据目录与 plab 选择，数据目录选择先持久化，再尽力清理可选旧作用域。原生 plab 选择传给后端时原样使用，不 join 或 append。没有工作区时清理旧 Workspace/Folder 可能报“未提供资源”，不能因此丢掉已经保存的选择。原生设置标题/安装版本由构建暂存同步。

[Obsidian main.js](../hosts/obsidian/main.js) 保留原生设置卡、数据目录相对 Vault 解析、浏览/保存/恢复默认、启动/停止/重启服务。只增加设置 h2 标题中的安装版本，不把 VS Code 的全局选择机制套到 Obsidian。Obsidian 包目录没有根 `package.json`，显示版本读 manifest。

[plab site-config.js](../hosts/plab/site-config.js) 是唯一目录解析来源：绝对本机目录原样，相对目录按数据目录解析一次；跨系统绝对路径拒绝；空配置使用默认 `<数据根>/plab-vault`。网页、Obsidian、VS Code 写同一个 `plab/plab.json`。保存前校验，不覆盖有效配置。

## 缓存与打包边界

页面引用经典资源用 `?v=<新值>`，改了对应文件要同步所有引用页与缓存断言；`styles/*.css` 与经典脚本不是构建 hash 资源。`assets/marked.min.js` 的缓存规则与构建 `assets/*-HASH.*` 不同。`js/deck-html.js` 只被服务端加载，不需要页面 `?v=`，改后重启服务。

`scripts/build-vscode.js` 使用 `scripts/host-runtime.js` 自动收集本地宿主依赖，先复制到 `tmp/vscode-package-staging`，再调用本地 vsce；`scripts/host-version.js` 只同步暂存的 VS Code 原生标题/安装版本枚举。源码、构建脚本、测试、tmp、docs 和历史证据不进入生产包。随包 seeds、vendor/pku-ppt、slide-assets、plab 模板不是可随手删除的临时数据。

## 待决策

Slide 新架构暂缓；长 c 多段合并待决策；Ollama 待开发。Mac 实机安装/选择本机目录仍由用户验证。历史设计与开发批次见 [HISTORY.md](HISTORY.md)，T0～T5 归档清理尚未执行。
