# VCSOP 开发计划（v2，约 5 到 6 天）

> 本文由 2026-12-15 的《审查总览与整改清单》改造而来。完整风险登记（50 项）已归档为 [VCSOP-风险登记（归档）](./docs/archive/2026-12-pre-1.0/original/VCSOP-风险登记（归档）.md)，仅作背景参考，进度与范围以本文为准。
>
> 任务实现细节与回归测试点不在本文，见：[任务明细](./VCSOP-开发计划-任务明细.md)、[回归测试清单](./VCSOP-回归测试清单.md)。方案依据：[数据存储评估与数据库建议](./VCSOP-数据存储评估与数据库建议.md)、[数据迁移方案](./VCSOP-数据迁移方案.md)。
>
> 更新：2026-12-17。决策状态：Q1 到 Q7、F1、F2 均已确认（F1A、F2A）；B6 按 1A（现在修）+ 2A（TodoList 排序/筛选方案 A）执行。

## 1. 项目定位与原则

| 项目 | 内容 |
|---|---|
| 形态 | VS Code 插件、Obsidian 插件，本地 HTTP 服务（localhost），无服务端部署 |
| 用户 | 小团队内部个人，单机使用，非商业化 |
| 平台 | Mac 为主；Windows 保持可运行，不作为测试重点 |
| 数据量 | todo 12 个文件约 31 KB，模板 3 个，historylog 6 个，全部远小于 1 MB |
| 同步 | 不做数据同步，不考虑网络共享目录 |
| 时间 | 约 5 到 6 天（前 3 天数据、迁移、格式，后 2 到 3 天前端重构） |

本次做六件事：数据不丢、可恢复、可迁移、响应快、易维护、前端结构清晰。网络安全（认证、CSRF、XSS、路径穿越、远程访问加固）、多端并发、断电与磁盘满的深度加固不在范围。项目仍是插件形态，不是独立应用。

## 2. 结论摘要

1. **SQLite：暂缓，本次不做。** 数据量小、单用户、Markdown 是事实来源、插件要跨不同 Electron 与 Node 版本，引入数据库的维护成本大于收益（Q7 选 A）。
2. **存储（Q1 选 B）：** 固定端口 5501，localStorage 继续作为暂存与设置的存储，节点 uuid 作为暂存键（解决节点 id 重排串节点）；原子写；备份精确到毫秒、按文件保留、可在应用内恢复。
3. **迁移（Q2 选 A）：** 零依赖脚本 `scripts/vcsop-data.js`（export、import、verify、doctor、rollback），导出带 manifest 与 sha256，导入先备份、处理冲突、重写链接、生成校验报告。
4. **数据格式 v2（Q6 选 B）：** 不做旧格式兼容。每个节点为“标题 + `vcsop` JSON 元数据块 + 正文”，journal 引用只存在元数据中，不再写入正文；正文与结构化字段只有一份数据源。
5. **前端（Q5 选 C）：** 完整模块化重构，保持现有功能与交互逻辑不变；技术路线与范围已确认：F1A（ES modules + Vite，不用框架）、F2A（全部页面统一模块化）。

## 3. 范围与排除

| 类别 | 本次 | 说明 |
|---|---|---|
| 数据存储与准确性 | 做 | D-01、D-02、D-03、D-04、D-05、D-07、D-08、D-13、D-16 |
| 迁移 | 做 | 数据包、导出导入、链接重写、版本升级，Mac 同机场景优先；只处理 v2 格式 |
| 数据格式 v2 | 做 | 新格式与解析器，不兼容旧格式（Q6B） |
| 性能 | 做 | P-02（索引）、P-03、P-04、P-05（懒加载），D-12（备份清理移出保存路径） |
| 架构与维护 | 做 | A-01、A-02、A-05、A-06；A-04 仅最小冒烟脚本 |
| 前端重构 | 做（阶段 D） | 模块化，交互与功能保持不变；不引入新交互 |
| 网络安全 S-01 到 S-13 | 不做 | 单机个人使用，概率低。S-11（Tabulator 本地化）随性能一起做；S-12（打包白名单）属于发布卫生，随本次做 |
| 多端并发、数据同步、远程访问 | 不做 | 单机单用户 |
| 断电与磁盘满深度加固 | 只做低成本原子写 | 临时文件加 fsync 加 rename，约 0.75 小时；不做 WAL、双写校验 |
| SQLite 与其他数据库 | 暂缓 | 见存储评估 |
| 旧格式、旧暂存、旧设置的兼容与迁移 | 不做 | 测试项目，无旧文件需要维护（Q6B） |
| 全量异步 I/O（P-01） | 不做 | 单机本地盘、数据小于 1 MB，同步 I/O 阻塞很小；改动面大、收益小 |

## 4. 决策记录

已通过弹窗确认，Q1 到 Q7 与 F1、F2 均为最终选择。

| 编号 | 决策 | 用户选择 | 结论 | 日期 |
|---|---|---|---|---|
| Q1 | 暂存与设置存储位置 | **1B** | 固定端口 5501，localStorage，节点 uuid 作键；不做服务端暂存 | 2026-12-16 |
| Q2 | 迁移工具范围 | **2A** | 完整 v1（导出、导入、链接重写、校验、回滚） | 2026-12-16 |
| Q3 | 备份与恢复 | **3A** | 秒级时间戳、按文件保留、应用内恢复 | 2026-12-16 |
| Q4 | Coze 遗留清理 | **4A** | 删除 prod 接口与“网络生产环境”标签 | 2026-12-16 |
| Q5 | 前端范围 | **5C** | 完整模块化重构，保持功能与交互，时间可延长 | 2026-12-16 |
| Q6 | 数据格式 v2 | **6B** | 改格式，不兼容旧格式，满足逻辑与功能即可 | 2026-12-16 |
| Q7 | SQLite | **7A** | 暂缓，内存索引 | 2026-12-16 |
| F1 | 前端技术路线 | **F1A** | ES modules + Vite，不用框架；Node 24.21、npm 11.19 | 2026-12-16 |
| F2 | 重构范围 | **F2A** | 全部页面统一模块化，共享 core、api、ui | 2026-12-16 |
| B6 | 节点同步与 TodoList | **1A + 2A** | 现在修同步缺陷（单一数据源、ownerId、编辑不回写）；TodoList 排序+筛选方案 A | 2026-12-17 |

**1B 的已知限制（不追问，按此执行）：** 同一台电脑同时打开两个实例（两个 Vault 或 VSCode 与 Obsidian 同时启动）时，第二个会因端口 5501 被占用而启动失败，会给出明确提示。单机单实例使用没有影响。迁移时不携带暂存与设置（localStorage 不可导出），新机器上重新设置，符合“不做同步”的定位。

默认假设：平台以 Mac 为主，Windows 保持可运行；独立 HTTP 模式只做最小兼容，不作为测试重点。

## 5. 数据格式 v2（摘要）

完整定义见[任务明细](./VCSOP-开发计划-任务明细.md)的 C1。要点：

- 文件为 Markdown，每个节点由“标题 + `vcsop` 围栏 JSON 块 + 正文”组成；树结构由标题层级推导，同级按文档顺序。
- JSON 字段：`schema`（2）、`id`（uuid）、`title`、`meta`（type、priority、status、module、estDays、mainline、created、tags）、`journal`（相对文件路径数组）、`body`（结构化正文）；子节点由标题层级推导，不写 `children` id 顺序字段。Builder 另输出 vcsop-builder 数据包。
- `journal` 只存引用路径（相对工作目录，如 `prompt/.historylog/x.md`），不再写入正文；正文只放用户内容。
- 不兼容旧格式：解析器遇到旧格式给出明确错误，不做转换。
- 写回规则：确定性序列化（固定字段顺序、2 空格缩进），UTF-8、NFC、LF；解析错误时保留原文件并提示，不静默丢弃。

## 6. 计划

### 阶段 A：数据存储与准确性（第 1 天，约 6 小时）

| 任务 | 内容 | 对应风险 | 估算 | 产出 | 验收（简） |
|---|---|---|---|---|---|
| A1 | 模板读写路径统一到 WORK_DIR，`path.relative` 边界校验替代 `startsWith` | D-05、A-01（部分）、C-01（部分） | 0.25 小时 | server.js | 插件模式下新导入模板在 Builder 中可读取 |
| A2 | 固定端口 5501（端口被占用时明确报错，不随机）；暂存键改用节点 uuid；设置在 localStorage 统一，启动时同步给服务端 | D-01、D-02、D-13 | 1.5 小时 | server.js、extension.js、obsidian/main.js、index.html、prompt-historylog.html | 重启后暂存仍在；节点增删后不串；设置重启后保持 |
| A3 | 原子写：临时文件加 fsync 加 rename，失败降级并保留原文件 | D-08 | 0.75 小时 | server.js | 模拟写入失败不产生半截文件；原文件保留 |
| A4 | 备份策略：毫秒时间戳、内容不变不备份、按文件保留 N 份、清理移出保存路径、设置面板浏览与恢复 | D-07、D-12、P-07（定时器部分） | 2 小时 | server.js、index.html 设置面板 | 一分钟内多次保存不覆盖；一个文件多存不挤掉其他备份；可从备份恢复 |
| A5 | 保存、改名、模板编辑一致性；文件名统一净化 | D-03、D-04、D-16 | 1.5 小时 | server.js、prompt-library.html、index.html | 切换文件后文件名正确；模板编辑无孤儿与悬空引用；非法字符不丢文件 |

### 阶段 B：迁移与性能（第 2 天，约 8 小时）

| 任务 | 内容 | 对应风险 | 估算 | 产出 | 验收（简） |
|---|---|---|---|---|---|
| B1 | 迁移工具 v1：export、import、verify、doctor、rollback（只处理 v2 格式） | C-02 相关、迁移方案 | 4 小时 | scripts/vcsop-data.js | 导出包导入到空目录后文件数、sha256、链接一致；可回滚 |
| B2 | 链接重写：journal 引用规范化（相对路径、正斜杠、去 `../`），模板库路径规范化 | D-10（部分）、C-02 | 1 小时 | 脚本内 | 迁移后 journal 链接与模板库路径可打开 |
| B3 | 索引缓存：文件列表（mtime 失效）、historylog 列表、搜索只读变更文件 | P-02、P-03 | 1.5 小时 | server.js | 列表与搜索不随文件数线性变慢；文件变更后能刷新 |
| B4 | 静态资源缓存：ETag、Last-Modified、gzip，移除 no-store | P-04 | 1 小时 | server.js | 二次加载走 304；文本资源压缩 |
| B5 | iframe 懒加载，Tabulator 本地化 | P-05（部分）、S-11 | 0.5 小时 | index.html、assets | 打开编辑器不加载表格页；离线可用（需先取得 vendor 文件） |
| B6 | 节点同步链路与 TodoList 排序/筛选（B1–B5 验证期间发现；前置 C1） | D-10 前端部分、同步缺陷 | 2 小时 | index.html、styles/main.css | 标题/字段/元数据/画布/TodoList 单一真源一致；光标不跳；当前 tab 自动刷新；排序筛选可用 |

### 阶段 C：数据格式 v2、清理与验证（第 3 天，约 11 小时，溢到第 4 天上午）

| 任务 | 内容 | 对应风险 | 估算 | 产出 | 验收（简） |
|---|---|---|---|---|---|
| C1 | 数据格式 v2：定义、解析器、序列化、单测；移除 `nodeInfo` 双数据源，journal 与正文分离 | D-10 | 5 小时 | index.html 解析部分、prompt-optimization.html、js/parser.js、测试 | 解析与导出往返一致；代码块与 `#` 行不干扰；journal 不进入正文 |
| C2 | Coze 遗留清理：prod 接口、`/tmp`、`isProd`、“网络生产环境”标签、`config.json` 绝对路径 | A-02 | 0.75 小时 | server.js、index.html、config.json | 相关路由与界面不存在；`/api/files/tree` 正常 |
| C3 | 文档重写：AGENTS.md 按函数名索引、README-CN、README-Config、评估文档更正“原子写”声明 | A-05 | 1.5 小时 | 文档 | 文档中路径、端口、目录与实际一致；无 AI 残留 |
| C4 | 打包白名单：排除 `release/**`、`.historylog`、`.DS_Store`、`test.md`；构建 Obsidian 时排除历史与缓存 | S-12（发布卫生） | 0.5 小时 | .vscodeignore、build 脚本 | vsix 不含 historylog 与 release |
| C5 | 回归测试（阶段 A、B、C），修复发现的问题 | 全部 | 2.5 小时 | 见回归测试清单 | 必测项全部通过 |
| C6 | 合并 git 分支、确认发布来源、产出 vsix 与 obsidian-dist | A-06 | 0.75 小时 | git、产物 | main 可构建；产物版本号一致 |

### 阶段 C 当前状态（2026-12-17 16:10）

| 任务 | 状态 | 说明 |
|---|---|---|
| C1 | 自动测试通过（69/69）；新增打开文件修复，预期 70 项待复测；UI 回归待用户执行 | 第三轮用户 Mac 实跑：`syntax exit: 0`，69 项 69 过 0 败，`test exit: 0`；修复根节点 `_parseWarnings` 同步与 `normalizeMeta` 运行时字段优先；17:10 修复打开旧版 v1 文件后弹“保存并备份”必然失败的问题（新增 `hasFormatErrors()`，坏树不弹确认、禁止保存）；C1 UI 回归见用户配合清单步骤 4 |
| C2 | 编码完成，待 Mac 复测 | prod 路由/前端分支/`isProd`/`/tmp`/`config.json` 已删；顺带修复 `/api/todo/archive` 重复 data 监听缺陷；全项目代码扫描仅剩构建脚本 `execSync` |
| C3 | 进行中 | README、README-Config、AGENTS、C1 计划/清单、审查总览已同步；全项目代码旧路径扫描无 `/workspace`、`.coze` 残留（`promptTemplateConfig.json` 用户排除模式除外）；用户配合清单见 [C2 到 C4 用户配合清单](./VCSOP-C2到C4用户配合清单.md) |
| C4 | 编码完成，待 Mac 构建自查 | `build-obsidian.js` 与 `vite.config.mjs` 统一排除 `.DS_Store/.historylog/.bak/__pycache__/*.tmp/*.pyc/*.log/*.swp/node_modules/dist/release/obsidian-dist/tmp/coverage/.git`；`.vscodeignore` 增加 `tmp/`、`test/`、`.bak`、`.migrate-backup-*`、`__pycache__`、`*.pyc`；Vite 代理删除已删除的 `/download` |
| C5/C6 | 未开始 | 等 C1–C4 复测通过后执行 |

### 阶段 D：前端模块化重构（第 4 到 6 天，约 18 小时，F1A、F2A 已确认）

> 当前状态（2026-12-17 22:27）：C 阶段功能验收已由用户确认基本完成；D 阶段开始前先执行前置冒烟用例 SM-01～SM-12，通过后从 D1 开始，详见 [D 阶段前置检查清单](./VCSOP-D阶段前置检查清单.md)。

> 2026-12-18 00:52 更新：D 阶段**分 2 批**，不整体开发（理由：index.html 单体拆分、其余 4 页拆分、构建、三宿主打包同时改动会让失败难以归因，验证轮次反而增加）。**批次 1（D1+D2）编码完成，待 Mac 验证**，清单见 [VCSOP-D1D2主页面模块化验证](./VCSOP-D1D2主页面模块化验证.md)；批次 2（D3+D4+D5）在批次 1 通过后开始。Windows 侧只做了静态检查，未运行 Node/浏览器，不宣称通过。

目标：把 `index.html` 约 6,756 行的单体 JS 与其他页面拆成模块，提升可维护性；**功能与交互逻辑保持不变**，不新增功能。

| 任务 | 内容 | 估算（F1A、F2A） | 产出 | 验收（简） |
|---|---|---|---|---|
| D1 | 抽共享层：`core/`（树、布局）、`api/`（服务端调用）、`state/`（状态与撤销）、`utils/` | 4 小时 | 新增模块目录 | 纯函数与状态逻辑有单测；原页面仍可用 |
| D2 | 拆 index.html：render、events、canvas、panels、modals 等模块；入口只负责装配 | 6 小时 | index.html 瘦身、模块文件 | 节点增删、拖拽、框选、缩放、撤销重做、面板、弹窗行为不变 |
| D3 | 拆其他页面：prompt-library、prompt-optimization、prompt-historylog、table-viewer 共用 core 与 api | 4 小时 | 页面模块 | 各页面功能不变，iframe 通信不变 |
| D4 | 构建与发布：产物目录（dist 或直接静态模块），三种宿主打包脚本同步 | 2 小时 | 构建配置、打包脚本 | VSCode、Obsidian、独立 HTTP 三种方式都能加载 |
| D5 | 重构后回归：R-REF 全量，性能基线对比 | 2 小时 | 测试记录 | 交互与功能不变；无新增控制台报错 |

D 阶段总估算约 18 小时（F1A、F2A，均已确认）。

**总估算：** A 6 小时，B 8 小时，C 11 小时，D 约 18 小时，合计约 43 小时（约 5 到 6 天，每天 8 小时）。估算不是承诺。

## 7. 优先级与裁剪

1. A1 模板路径、A2 固定端口与 uuid、A3 原子写、A4 备份
2. A5 保存与模板一致性
3. B1、B2 迁移
4. C1 数据格式 v2（重构前必须完成，否则解析器要重写两次）
5. B3、B4、B5 性能
6. C2 到 C6 清理、文档、回归
7. D1 到 D5 前端重构

时间不足时的裁剪：D3（其他页面）可延后，D1 与 D2 不可压缩；C2 到 C4 可延后；B5 可延后；B1 简化版只在极端情况下使用（会牺牲链接重写）。不可裁剪：A1、A2、A3、A4、C1、D1、D2。

## 8. 进度看板

状态取值：未开始、进行中、完成、已验证。每完成一项更新此行，并在变更记录追加一行。

| 任务 | 估算 | 状态 | 开始 | 完成 | 备注 |
|---|---|---|---|---|---|
| A1 | 0.25 小时 | 已验证 | 2026-12-16 | 2026-12-16 | 模板读写统一；Builder `{"error"}` 回归已修复 |
| A2 | 1.5 小时 | 已验证 | 2026-12-16 | 2026-12-16 | 固定端口 5501，uuid 键；设置仍用原键；暂存回退画布修改的问题已修复 |
| A3 | 0.75 小时 | 已验证 | 2026-12-16 | 2026-12-16 | 原子写 |
| A4 | 2 小时 | 已验证 | 2026-12-16 | 2026-12-16 | 毫秒备份、去重、按文件保留、恢复面板 |
| A5 | 1.5 小时 | 已验证 | 2026-12-16 | 2026-12-16 | 改名一致性、模板改名、409、文件名净化 |
| B1 | 4 小时 | 已验证（用户确认） | 2026-12-16 | 2026-12-17 | 用户确认 B 阶段验证完成；迁移工具与测试交付，C1 继续补强 v2 校验 |
| B2 | 1 小时 | 已验证（用户确认） | 2026-12-16 | 2026-12-17 | 用户确认 B 阶段验证完成 |
| B3 | 1.5 小时 | 已验证（用户确认） | 2026-12-16 | 2026-12-17 | 文件列表与 historylog 索引缓存 |
| B4 | 1 小时 | 已验证（用户确认） | 2026-12-16 | 2026-12-17 | ETag/304、gzip，API 不变 |
| B5 | 0.5 小时 | 已验证（用户确认） | 2026-12-16 | 2026-12-17 | iframe 懒加载，Tabulator 本地优先/回退 |
| B6 | 2 小时 | 已验证（用户确认） | 2026-12-17 | 2026-12-17 | 单一真源、ownerId、TodoList 排序/筛选；用户确认 B 阶段完成 |
| C1 | 5 小时 | 进行中（自动测试已通过） | 2026-12-17 | | v2 parser、只读元数据、独立正文编辑、journal 分离、坏原文保护、Builder v2；Mac 自动测试 69/69 通过；C1 UI 回归待执行 |
| C2 | 0.75 小时 | 进行中（编码完成，待复测） | 2026-12-17 | | prod 路由/前端/配置已删；待 curl 与 UI 检查 |
| C3 | 1.5 小时 | 未开始 | | | |
| C4 | 0.5 小时 | 未开始 | | | |
| C5 | 2.5 小时 | 未开始 | | | |
| C6 | 0.75 小时 | 未开始 | | | |
| D1 | 4 小时 | 编码完成，待 Mac 验证（批次 1） | 2026-12-18 | | 新增 `src/core/`（config/utils/toc/format/api/logger/ui/store）；不要求运行 npm run build |
| D2 | 6 小时 | 编码完成，待 Mac 验证（批次 1） | 2026-12-18 | | index.html 改为模块入口，`src/pages/main/` 18 个模块；静态检查通过，未运行浏览器 |
| D3 | 4 小时 | 未开始（批次 2） | | | 批次 1 通过后开始 |
| D4 | 2 小时 | 未开始（批次 2） | | | Vite 多入口、三宿主接入 |
| D5 | 2 小时 | 未开始（批次 2） | | | 全量回归 |
| 可选：D-15 无工作区回退 | 0.1 小时 | 未开始 | | | 5 行 |
| 附带：Prompt 面板交互整改 | 约 3 小时 | 已验证 | 2026-12-16 | 2026-12-16 | 1A 筛选栏 + 结果列表 + 已选列表；2A 常用模板折叠；Library 计数与缓存；取消收藏刷新；Builder-json 后缀；Builder 模板内容 `{"error"}` 回归修复 |

## 9. 依赖与风险

- 开工前第 0 步（约 15 分钟）：手动把 `todo/` 与 `prompt/` 复制到工作目录之外；确认 git 分支（A-06），在干净分支上开发。测试项目无旧文件，不需要旧格式迁移。**状态：分支 `dev/frontend-vite` 已建；Vite 8.4.4 已固定；`npm run build` 已成功（424 ms，5 个页面）。预览时须先 `node server.js`，否则 `/api` 报 `ECONNREFUSED 5501`（见 Vite 报错处理文档第 8 节）。**
- 顺序依赖：A1 到 A5 依次做；C1（格式 v2）先于 D 阶段，否则解析器要重写两次；B1 依赖 A1 与 C1（数据格式 v2）；D1 到 D5 依赖 C1、C5 通过。
- 最容易超时的是 C1（格式 v2）、B1（迁移工具）与 D2（拆 index.html），预留缓冲。
- 1B 的限制：多实例端口冲突（第二个实例启动失败，提示明确）；迁移不带暂存与设置。已确认接受。
- C1 会改动 parseMD、exportMD、Builder、journal 追加等多处，必须先用测试数据锁定行为，再改。
- 重构原则：先补测试，再拆；每次拆一个模块，回归通过后再拆下一个；不顺手改交互逻辑；无法确定行为时先保留原逻辑并记录。
- 审查为静态审计，本机无 Node，未做运行时验证；回归必须在 Mac 上执行。
- 若 Mac 上无法安装 npm 依赖，需回退到原生 ES modules 不构建，D 阶段估算下调约 2 小时（当前 Node 24.21、npm 11.19 满足 Vite 要求，预计不需要回退）。

## 10. 整体验收标准

- 暂存：重启后保留，节点增删后不串，键为 uuid；旧暂存不迁移（测试项目）。
- 保存：任意保存失败不产生半截文件；原文件保留；备份可恢复。
- 模板：插件模式导入后 Builder 可读；编辑不产生孤儿文件；非法字符不丢数据。
- 数据格式：解析与导出往返一致；journal 不写入正文；代码块与 `#` 行不干扰。
- 迁移：导出到新目录并导入，文件数、sha256、链接、元数据一致；失败可回滚。
- 性能：二次加载静态资源走 304；数据量翻倍时列表与搜索耗时增长小于 1.5 倍。
- 重构：现有功能与交互不变；三种宿主都能加载；无新增控制台报错。
- 维护：文档与代码一致；vsix 不含 release 与 historylog；main 可构建。

## 11. 关联文件

- [阶段 A 验证清单](./VCSOP-A阶段验证清单.md)：A1 到 A5 的自动测试与手工检查（一次验证）。
- [B 阶段验证清单](./VCSOP-B阶段验证清单.md)：B1 到 B6 的集中验证（迁移工具、缓存、懒加载、Tabulator 本地化、节点同步与 TodoList）。
- [B 阶段实现笔记](./VCSOP-B阶段实现笔记.md)：实现要点与已知限制（内部记录）。
- [节点同步问题分析与修复方案](./VCSOP-节点同步问题分析与修复方案.md)：B6 根因、同步契约、TodoList 排序/筛选与 R-SYNC 验证清单。
- [B6 实现笔记](./VCSOP-B6实现笔记.md)：B6 编码进度与待观察风险（内部记录）。
- [B 阶段自动测试修复记录](./VCSOP-B阶段自动测试修复记录.md)：31/37 的 6 项失败、doctor 等级契约、导入路径映射与复测命令。
- [Prompt 面板交互整改方案](./VCSOP-Prompt面板交互整改方案.md)：模板筛选、常用模板溢出、Library 计数、Builder-json 后缀与取消收藏刷新问题的方案与选型记录。
- [任务明细](./VCSOP-开发计划-任务明细.md)：每个任务的背景、改动文件、实现要点、完成标准、回归点。
- [Vite 环境搭建步骤](./VCSOP-Vite环境搭建步骤.md)：Mac 上安装与验证 Vite 的逐步操作与回报清单。
- [Vite 首次构建报错处理](./VCSOP-Vite首次构建报错处理.md)：CSS 语法错误、pnpm 与 npm 差异、构建命令对照、需要执行的步骤；第 8 节为第二轮验证结果。
- [回归测试清单](./VCSOP-回归测试清单.md)：必测项、步骤、预期、回滚演练。
- [数据存储评估与数据库建议](./VCSOP-数据存储评估与数据库建议.md)：SQLite 可行性、替代方案、阈值。
- [数据迁移方案](./VCSOP-数据迁移方案.md)：迁移对象、数据包格式、导出导入、链接重写、平台规则、场景。
- [风险登记（归档）](./docs/archive/2026-12-pre-1.0/original/VCSOP-风险登记（归档）.md)：原始 50 项风险，仅作追溯。

## 12. 变更记录

| 日期 | 变更 |
|---|---|
| 2026-12-15 | 初版审查总览与整改清单（50 项风险，四阶段计划） |
| 2026-12-16 | 改造为 2 到 3 天开发计划；网络安全类降级为归档；SQLite 暂缓；暂存改服务端；新增任务明细与回归测试清单 |
| 2026-12-16 | 用户确认 1B、2A、3A、4A、5C、6B、7A；暂存改为固定端口 5501 加 localStorage 加 uuid 键；新增数据格式 v2 与前端重构阶段 D；总周期调整为约 5 到 6 天 |

| 2026-12-16 | 首次 Vite 构建报错分析：修复 main.css 多余右括号；更新 .gitignore、.vscodeignore；新增 Vite 首次构建报错处理文档；Vite 固定 8.4.4 |
| 2026-12-16 | 第二轮验证：`npm run build` 成功（424 ms，5 个页面）；修复 main.css 中 `@import` 位置警告；`ECONNREFUSED 5501` 确认为预览前未启动 `server.js`；Vite 构建链验证完成，下一步 A1（D1 仍在 C1、C5 之后） |
| 2026-12-16 | 阶段 A 编码完成（A1 到 A5）：原子写、毫秒备份与恢复、固定端口 5501、节点 id=uuid、暂存键改为 `vcsop.temp.*`、模板改名与 409、文件名净化；新增 `test/server.test.js` 与 `npm test`；README.md 补构建/打包/端口/数据说明；待用户在 Mac 验证 |
| 2026-12-16 | 修正 `npm test` 为 `node --test test/server.test.js`（Node 24 不接受目录名参数）；验证清单测试命令改为 zsh 的 `${pipestatus[1]}` 与日志路径 |
| 2026-12-16 | 按用户要求，验证日志与临时产物一律写到项目根目录 `tmp/`（不写系统 `/tmp`），`tmp/` 加入 `.gitignore`；同步更新 A 阶段验证清单、Vite 首次构建报错处理、README |
| 2026-12-16 | 修复 `npm test` 两项失败：`resolveInside` 拒绝绝对路径；`/api/prompt/historylog` POST 响应引用了未定义的 `fileName`，导致请求挂起 300 秒（改为 `path.basename(filePath)`，并把回调包进 try/catch）；测试临时目录改到项目根目录 `tmp/` 并自动清理；预期改为 15 项通过、0 项失败 |
| 2026-12-16 | 修复 index.html 开头混入的 320 字符脚本日志残留（浏览器直接显示 `replace x1 : …` 文本）；已剥离并校验，残留文本备份在 `tmp/index.html.corrupt-prefix-backup.txt`；扫描其余页面与源码无同类问题 |
| 2026-12-16 | A2 验证发现：画布上通过节点下拉改状态/优先级、或双击标题就地改名时，MD 编辑器文本框不刷新；点“暂存”会把旧文本框解析回画布，导致刚做的修改被回退（内存中，未写盘）。修复：新增 `mdTextareaDirty` 标记与 `refreshMdEditorFromCanvas()`（画布 → 编辑器单向同步）；暂存/Ctrl+S 只在用户手动改过 MD 编辑器时才反向解析；节点下拉、标题就地编辑、fullRender 后同步编辑器；暂存后提示“浏览器草稿，未覆盖文件”。README 与验证清单已同步说明“暂存不写文件、不备份、不记日志” |
| 2026-12-16 | 节点标题就地编辑时按 Enter 会新建兄弟节点：nameArea 的 keydown 只 `preventDefault()`，事件冒泡到 document 全局快捷键（`addSibling(false)`）；已加 `e.stopPropagation()`（Tab 行为不变） |
| 2026-12-16 | A5 改名“似乎未生效”根因排查：改名判断基于根节点标题（`data.title`），只有根节点与文件名不同才触发 rename，子节点改名不改文件名（设计如此）。发现两处缺陷：(1) 在 MD 编辑器里改首行标题，500 ms 同步时被 `data.title = 文件名` 覆盖，导致改名不触发；(2) 未打开文件时保存用未净化的 `data.title + '.md'`，含非法字符会被服务端拒绝。修复：MD 编辑器保留首行标题（仅当首行像正文时回退为文件名）；新增 `computeRenamePlan()` 供 `saveFile` 与 `saveFileWithBackup` 共用；无文件时文件名也走净化。待用户复验 |
| 2026-12-16 | Prompt 面板整改（方案文档见 VCSOP-Prompt面板交互整改方案.md；选型 1A、2A）：(1) Optimization 页模板配置改为“筛选栏 + 结果列表（勾选即加入）+ 已选列表”，去掉两段式 Type名/Tag名 与添加按钮；(2) 常用模板改为换行网格，默认 2 行，超出显示展开/收起；(3) Library 页分组计数与卡片同源、空分组默认隐藏并加“显示空分组”、顶部汇总、接口 no-store 去缓存；(4) 修复取消收藏后 Optimization 页仍显示旧收藏（Library → 父页面 → Optimization 的 postMessage 刷新链）；(5) Builder-json 生成 `.json`（服务端 historylog 保留扩展名，journal 引用用服务端实际文件名）；新增测试用例，`npm test` 预期 16 项 |
| 2026-12-16 | 修复 Builder 生成文件含 `{"error":"Invalid file name"}`（A1 回归）：模板库 `promptTemplateContent.file` 为 `./prompt/template/<名>.md`，前端把整段相对路径发给 `GET /api/prompt/template/:file`，A1 后该接口只接受单层文件名，返回 400；前端未检查状态码，把错误 JSON 当作模板内容缓存并写进了 Builder 输出。修复：服务端兼容 `prompt/template/<名>.md`、`./prompt/template/<名>.md`（仍拒绝路径穿越）；前端只发送文件名，检查 `r.ok`，失败不缓存、不写文件，提示“模板内容加载失败”；模板库变化时清空内容缓存。新增测试用例，`npm test` 预期 17 项。此前生成的含 `{"error"}` 的 `prompt/.historylog/*.md` 需手工删除后重新生成 |
| 2026-12-16 | 用户反馈“阶段 A 基本上测试通过，可以开展下一阶段”；A1 到 A5 与 Prompt 面板整改标记“已验证” |
| 2026-12-16 | 阶段 B 编码完成（B1 到 B5，一次交付）：新增 `scripts/vcsop-data.js`（零依赖 zip/manifest/sha256/导出导入/链接重写/doctor/rollback）与 `test/vcsop-data.test.js`；server.js 增加文件列表与 historylog 索引缓存（B3）、静态资源 ETag/304 与 gzip（B4）；index.html 的 Table 与 Prompt 三页 iframe 改为懒加载（B5）；table-viewer.html 改为 Tabulator 本地优先、CDN 回退；新增 assets/vendor/README.md（下载步骤，由用户在 Mac 执行）；`npm test` 改为两文件、预期 37 项；新增 B 阶段验证清单与实现笔记；README 增加迁移、缓存、测试章节。待用户在 Mac 验证 |
| 2026-12-17 | B6 编码完成（用户选 1A + 2A）：节点字段成为唯一真源；移除编辑中的暂存回读；新增 ownerId 防串节点；元数据首行标题可编辑且光标不跳；Type 任意前缀解析；Module/标题即时同步；TodoList 排序/筛选下拉与当前 tab 自动刷新；保存成功清理暂存；新增 R-SYNC-01..12 验证清单。B6 未改 server.js、迁移工具、测试文件，`npm test` 仍预期 37 项；本机无 Node，待用户 Mac 验证 |
| 2026-12-17 | B6.1 修复画布标题光标回行首（新增 skipCanvasTitle，不重写正在编辑的文本节点）；新增 R-SYNC-13/14，B6 验证范围扩为 01..14；修复迁移工具 Vary 断言、doctor warn 契约、merge 路径与改名报告路径；用户后续确认 B 阶段验证完成，B1–B6 标记已验证（用户确认） |
| 2026-12-17 | C1 编码完成、待 Mac 验证：schema 2 共享 parser，标题/meta/journal/body 分离，元数据 JSON 与节点全文只读，右侧正文独立编辑；整树坏格式原文保护并阻止所有保存、自动保存、journal 写入；Builder 改为结构化 vcsop-builder 数据包；迁移工具复用围栏扫描与严格校验；README/AGENTS/计划同步，新增 C1 验证清单；本机无 Node，未声称自动测试或构建通过 |
| 2026-12-17 | C1 自动测试通过：用户 Mac 第三轮实跑 69 项 69 过 0 败，`syntax exit: 0`、`test exit: 0`。第二轮 3 项失败修复：根节点 `_parseWarnings` 同步文档级警告；`normalizeMeta` 取值改为节点运行时字段优先（真实缺陷：画布改 Type 后保存被旧 meta JSON 改回）；坏 body 类型测试改为按设计断言。C3 顺带修复 README-EN 指向已删除 README-CN 的链接。下一步：用户配合清单步骤 2 到 5（C2 后端、C2 UI、C1 UI 回归、C4 构建自查） |
| 2026-12-17 | 打开文件缺陷修复（用户反馈：打开旧版 v1 文件后再打开/新建，点“保存并备份”报“保存失败: 首行必须是根节点标题…”）：`index.html` 新增 `hasFormatErrors()`，`openFileFromPicker`/新建按钮遇到格式错误树不再弹保存确认，直接打开/新建并提示已放弃修改；`saveFile`/`saveFileWithBackup` 入口拦截；坏文件提示补充“旧版 v1 文件或首行缺 # 标题”说明。新增 parser 用例，`npm test` 预期 70 项。旧版 v1 文件不自动转换（Q6B），需在 MD 面板手工补全首行 |
| 2026-12-17 | UI 整改（用户第 4 轮反馈）：正文模块默认折叠；meta 去掉 tags；右侧模块紧凑化；Table 视图对比度与表头悬停提示；移除 Ctrl+ 快捷键（撤销/重做改按钮）；设置面板扩展 6C（用户选 C：扩展配置） |
| 2026-12-17 | 设置面板 6C 编码完成（用户选 6C）：七组设置；日志面板减负；`server.js` 的 debugLog 真正生效并新增 `POST /api/config/debug`；亮色主题试验（`styles/light-theme.css`）；节点宽度/间距可调并重新布局；默认值与旧行为一致。新增 server 用例 1 项，自动测试预期 71 项，待 Mac 复测 |
| 2026-12-17 | 6C 后续 4 项修正（用户反馈，前置 SM 检查已通过）：(1) 亮色主题对比度：重写 `styles/light-theme.css`（约 130 条硬编码深色规则覆盖、深灰边框/深色文字、连线深灰/主线深红、网格深色线）；(2) 新建节点默认 Type/Priority 修正：新增“跟随父节点（默认）”选项，固定值优先于继承（根因：原实现 `inheritType || 设置 || R`，父节点为 F 时设置被绕过）；(3) Table 视图表头：Tabulator 运行时默认 CSS 后加载导致 ID 前列白字白底，注入 `!important` 深灰底白字表头；(4) 日志方案 A（用户选 A：双文件）：`<WORK_DIR>/logs/server.log` + `client.log`，JSON Lines、5MB×5 轮转、`POST /api/log`、`GET /api/log/tail`、设置面板“诊断与日志”（路径/复制/查看最近 200 行）；`logs/` 加入 `.gitignore`（已有）、`.vscodeignore`、build/vite SKIP。新增 server 用例 3 项，自动测试预期 74 项，待 Mac 复测 |
| 2026-12-18 | Table 视图只读与配色（用户反馈：奇数行灰白底白字看不清、ID 前后列底色不同；Table 编辑节点后画布不更新）：评估后同意只读——父页面 `cellEdited` 仅改节点字段，未经过 B6 `applyFieldToNode`（撤销/继承/nodeInfo 重生成/重绘缺失），易埋数据不一致。实施：`table-viewer.html` 去掉所有 `editor`、`cellEdited`、`tempSave`、暂存按钮，统一深色底亮色文字（`!important` 覆盖 Tabulator 奇数行 `#f7f7f7`）；`index.html` 删除 `cellEdited`/`tempSave` 消息分支，新增 `scheduleTableUpdate()`（`fullRender`/`refreshNodeViews` 后 300ms 防抖推送 `updateData`）；子页面 `renderRows` 保留筛选/滚动位置。不改 server/测试，`npm test` 仍预期 74 项。**2026-12-18 00:25 追加**：用户反馈 Table 点击行像选中、没必要 → 去掉行选中（删除 `rowClick`→`nodeSelected`、`selectable`、`highlightNode`、选中样式；`index.html` 删除 `nodeSelected` 分支），表格仅展示，悬停提亮保留 |
| 2026-12-18 | D1+D2 编码完成（批次 1，用户确认 4 项修正后授权开始 D；D 分 2 批）：index.html 的 6,400 余行内联 IIFE 拆为 `src/pages/main/` 18 个 ES modules + `src/core/` 10 个文件；共享状态集中在 `state.js` 的 `S`（977 处作用域感知重命名）；修复 `closeModalWithConfirm` 调用未定义 `showConfirm`；`escapeHtml` 统一为只转义 `& < >`；删除父页面无用的 Tabulator CDN；`build-obsidian.js` 复制 `src/`。修复生成过程中的 `state→settings→logs→state` 加载期 TDZ（state.js 改为叶子模块，settings.js 挂接 SETTINGS_SELECTS.apply）。Windows 侧静态检查：27 模块解析、230 导出名、导入路径、id 引用、TDZ 模拟通过；**未运行 node --check/npm test/浏览器**，待 Mac 验证，`npm test` 预期 75 项（离线修复新增 1 项）。批次 2 待批次 1 通过后开始 |
| 2026-12-18 | 离线化修复（用户反馈：断网时首次加载转圈 10+ 秒、Network 有 `fonts.gstatic.cn` 报错、`/favicon.ico` 404）：(1) `styles/main.css` 删除 render-blocking 的 Google Fonts `@import`，所有 styles 的衬线字体补 `Songti SC/STSong` 本地回退；(2) 5 个 HTML 增加本地 favicon，`server.js` 将 `/favicon.ico` 映射到 `assets/icon-logo.png`；(3) 新增 server 用例 1 项（favicon 200、main.css 无外部字体），基线 75 项。`gator.volces.com`、`content.js`、`zotero.js` 为浏览器扩展请求，与本项目无关。Windows 侧未运行 Node/浏览器，待 Mac 复测 |
