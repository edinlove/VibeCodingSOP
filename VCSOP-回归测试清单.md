# VCSOP 回归测试清单（v2，Mac 为主）

> 关联：[开发计划](./VCSOP-审查总览与整改清单.md)、[任务明细](./VCSOP-开发计划-任务明细.md)。本清单只覆盖本次范围（数据、格式、迁移、性能、重构、维护）。网络安全、并发、断电不在测试范围（见开发计划第 3 节）。
>
> 必测项标 G，失败即阻塞发布。非 G 项失败需记录并给出处理（修复或接受）。状态列填：未测、通过、失败、跳过。

## 0. 准备

| ID | 步骤 | 预期 | 结果 |
|---|---|---|---|
| R-PRE-01 | 开工前把工作目录的 `todo/`、`prompt/` 复制到工作目录之外，记录文件数与 sha256 | 可随时还原 | |
| R-PRE-02 | 准备测试数据：3 个 v2 格式 md（含代码块、表格、嵌套列表、journal 数组）、3 个模板、6 个 historylog | 数据齐全 | |
| R-PRE-03 | 安装测试包：VSCode 插件（vsix）与 Obsidian 插件（obsidian-dist），使用临时 Vault 与临时工作目录 | 两个宿主都能启动 | |
| R-PRE-04 | 记录环境：Mac 型号、macOS 版本、Node 版本、包版本 | 写入测试记录 | |

## 1. 文档与暂存（G）

| ID | 步骤 | 预期 | 结果 |
|---|---|---|---|
| R-DOC-01 | 打开文档、编辑、关闭插件后重新打开 | 暂存仍在，位置正确（A2，固定端口） | |
| R-DOC-02 | 添加子节点、删除节点、重新加载文件后再看暂存 | 暂存仍指向原节点，不串到其他节点（A2，uuid 键） | |
| R-DOC-03 | 旧版 localStorage 暂存升级 | 旧键被清理并提示，不做迁移（Q6B，测试项目无旧文件） | |
| R-DOC-04 | 两个实例（VSCode 与 Obsidian）同时启动 | 第二个提示端口 5501 被占用，不随机换端口（已知限制） | |
| R-DOC-05 | 修改最大备份数、样式设置，重启 | 设置保持（A2、A4） | |
| R-DOC-06 | 把 todo 目录或目标文件设为只读后保存 | 返回错误提示；原文件不变；无半截文件（A3） | |
| R-DOC-07 | 主保存按钮保存；切换文件时选择“保存并备份” | 改名真正生效；toast 不出现 `[object Object]`（A5） | |
| R-DOC-08 | 标题含 `/`、`\`、`:`、`..`、`CON`、超过 120 字符 | 文件名被净化或提示；原文件不丢（A5） | |
| R-DOC-09 | 新建、删除、归档、撤销、重做后保存 | 文件内容与导出的 MD 一致（A5） | |
| R-DOC-10 | 自动保存（900 秒）但内容未变 | 不写盘、不产生新备份（A4） | |
| R-DOC-11 | 切换文档并保存，再切回 | 切换前后两个文件都正确保存（A5） | |
| R-DOC-12 | 关闭自动保存开关 | 不再写盘（回归） | |

## 2. 模板（G）

| ID | 步骤 | 预期 | 结果 |
|---|---|---|---|
| R-TPL-01 | 导入 MD 模板，填写元数据 | 版本、日期、文件名为“标题-版本-日期.md”（A5） | |
| R-TPL-02 | 编辑模板标题或版本 | 库引用与文件一致；旧文件不残留；失败时库回滚（A5） | |
| R-TPL-03 | 模板标题含 `/`、`:`、`..` | 被净化或提示，不越界（A5） | |
| R-TPL-04 | 插件模式下导入模板，在 Builder 中读取 | 内容非空，无 404（A1） | |
| R-TPL-05 | 收藏置顶、禁用隐藏、分组折叠 | 行为不变（回归） | |
| R-TPL-06 | 模板库保存 | 生成 `.bak` 备份（D-06 做完后检查） | |

## 3. 备份与恢复（G）

| ID | 步骤 | 预期 | 结果 |
|---|---|---|---|
| R-BAK-01 | 同一分钟内连续保存 3 次 | 产生 3 份不同备份（A4） | |
| R-BAK-02 | 同一文件保存 10 次，查看其他文件备份 | 其他文件备份仍在（按文件保留）（A4） | |
| R-BAK-03 | 从备份列表恢复 | 恢复后内容与备份一致；恢复前当前文件被再次备份（A4） | |
| R-BAK-04 | 内容未变的保存 | 不新增备份（A4） | |
| R-BAK-05 | 调整备份保留数，重启 | 设置生效并保持（A4） | |
| R-BAK-06 | 旧分钟级命名的备份 | 仍可列出与恢复（A4） | |

## 4. 数据格式 v2（G）

| ID | 步骤 | 预期 | 结果 |
|---|---|---|---|
| R-FMT-01 | 解析普通 v2 文档（多级标题） | 树结构、字段正确；无警告（C1） | |
| R-FMT-02 | 正文含代码块，代码块里有 `#` 开头的行 | 不被当作标题；围栏状态正确（C1） | |
| R-FMT-03 | 正文含嵌套列表、表格、多行段落 | 原样保留（C1） | |
| R-FMT-04 | 标题级别跳变（`#` 到 `###`） | 接到最近合法父节点并警告，不新增占位节点；不丢内容（C1） | |
| R-FMT-05 | 根/任意子节点缺元数据块或 JSON 无效 | parseError，完整原文保留；保存、自动保存、journal 追加均阻止（C1） | |
| R-FMT-06 | 解析、序列化往返（含中文、emoji、超长正文、`***` 文本） | 幂等：往返后结果一致（C1） | |
| R-FMT-07 | 点击 Builder 追加多条 journal 引用 | `journal` 数组追加；正文不变（C1） | |
| R-FMT-08 | 导出 MD 与保存文件对比 | 同一序列化逻辑，内容一致（C1） | |
| R-FMT-09 | 三个元数据框及节点全文弹窗输入文字 | 全部只读，不跳光标、不反向修改节点；右侧 Title 可编辑且同步（C1、B6 回归） | |
| R-FMT-10 | 右侧“正文（Markdown）”编辑引用块、多行段落、`***` | 只更新 body/派生 JSON；画布标题与光标不动；保存往返一致（C1） | |
| R-FMT-11 | 正文写裸 `# 标题` 或裸 vcsop 围栏（2026-12-18 调整） | 裸标题可保存、原样为正文，不变成节点；裸 vcsop 围栏仍提示放入代码围栏 | |
| R-FMT-12 | Builder-md/json 查看 journal 与文件内容 | journal 数组增加且正文不变；json 为 vcsop-builder 包，不能当 todo 单根树导入（C1） | |
| R-FMT-13 | 暂存、关闭插件、重新打开同 uuid 文件 | 仅合并合法 v2 body/meta/journal，不串 uuid，不恢复旧 nodeInfo（C1） | |
| R-FMT-14 | 迁移 doctor 输入非法 meta/journal/大小写重复 uuid | 报告 error；正文围栏内伪 vcsop 不参与链接改写（C1） | |

## 5. 迁移（G）

| ID | 步骤 | 预期 | 结果 |
|---|---|---|---|
| R-MIG-01 | `export` 导出 | 生成 zip；manifest（version 2）含文件清单、sha256、大小、mtime；不含 `.bak`（默认）、`.DS_Store`、`.tmp`、暂存与设置（B1） | |
| R-MIG-02 | `verify` 校验，手动篡改包内一个文件后再校验 | 第一次通过；第二次失败并报告文件（B1） | |
| R-MIG-03 | `import` 到空目录 | 文件数、内容 sha256 与导出清单一致（B1） | |
| R-MIG-04 | `import` 到非空目录 | 先备份到 `.migrate-backup-<ts>`；冲突按策略处理并记录（B1） | |
| R-MIG-05 | `doctor` 体检 | 能发现悬空引用、重复文件名、非法字符、缺失 uuid、失效链接、schema 字段缺失（B1） | |
| R-MIG-06 | 导入后打开 journal 链接 | 能打开；`../prompt/.historylog/`、反斜杠、绝对路径被重写（B2） | |
| R-MIG-07 | 导入后打开模板库 `file` 路径 | 路径可用（B2） | |
| R-MIG-08 | 导入后打开文档、Builder、historylog | 内容正确（B1、B2） | |
| R-MIG-09 | `--rollback` 回滚 | 恢复到导入前状态，文件数一致（B1） | |
| R-MIG-10 | 中文、空格、emoji 文件名往返导出导入 | 文件名一致（NFD/NFC 归一）（B1） | |

## 6. 性能（G 为 R-PERF-01、R-PERF-04）

| ID | 步骤 | 预期 | 结果 |
|---|---|---|---|
| R-PERF-01 | 文件列表：12、24、48 个文件 | 列表耗时增长小于 1.5 倍（B3） | |
| R-PERF-02 | historylog 搜索：6、24、96 个文件；改一个文件后再搜 | 耗时增长小于 1.5 倍；结果刷新（B3） | |
| R-PERF-03 | 保存后查看列表与搜索 | 立即刷新，缓存不返回旧数据（B3） | |
| R-PERF-04 | 二次加载 index.html | 304 响应；CSS/JS 走 gzip（B4） | |
| R-PERF-05 | 打开编辑器，看 Network 面板 | 未点开的 iframe 未加载（B5） | |
| R-PERF-06 | 断开网络后打开表格页 | Tabulator 可用（需 vendor 文件；不存在时标注跳过）（B5） | |

## 7. 维护（G）

| ID | 步骤 | 预期 | 结果 |
|---|---|---|---|
| R-MNT-01 | 访问旧 prod 路由，查看文件选择器 | 路由不存在；“网络生产环境”标签不存在；`/api/files/tree` 正常（C2） | |
| R-MNT-01b | `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5501/api/todo/files-prod`、`.../api/todo/read-prod`、`.../api/todo/save-prod`、`.../api/todo/archive-prod`、`.../download` | 均返回 404（C2） | |
| R-MNT-01c | `curl -s http://localhost:5501/api/config` | 只有 `debugLog/workDir/localTodoDir/maxBackups`，无 `isProd`、`prodTodoDir`（C2） | |
| R-MNT-01d | 打开文件选择器：打开、新建、保存、改名、下载、归档备份、上传 MD、备份恢复 | 全部正常；归档后文件进入 `todo/.bak/`（C2 顺带修复了 archive 重复读取请求体） | |
| R-MNT-01e | 项目根执行 `grep -rn -E "files-prod\|read-prod\|save-prod\|archive-prod\|isProd\|currentFileEnv\|COZE_PROJECT_ENV" --include=*.js --include=*.html --include=*.json --include=*.mjs . --exclude-dir=node_modules --exclude-dir=release --exclude-dir=dist --exclude-dir=tmp` | 无输出（构建脚本的 `execSync` 不算） | |
| R-MNT-02 | 打开所有页面，查看控制台 | 无报错（D 阶段后重跑） | |
| R-MNT-03 | 对照 AGENTS.md、README-CN、README-Config 的端口、目录、路径、函数索引 | 与实际一致；无 AI 残留（C3） | |
| R-MNT-04 | 解压 vsix，查看 obsidian-dist | 不含 `release/`、`.historylog`、`.DS_Store`、`test.md`（C4） | |
| R-MNT-04b | `find release -name '.historylog' -o -name '.bak' -o -name '.DS_Store' -o -name '*.tmp' -o -name '__pycache__' -o -name '*.log'` | 无输出（C4） | |
| R-MNT-05 | 在 main 上构建 | 成功；产物版本号一致（C6） | |

## 8. 重构回归（G，D 阶段）

目标：功能与交互不变，无新增控制台报错。

| ID | 步骤 | 预期 | 结果 |
|---|---|---|---|
| R-REF-01 | 节点：新增、删除、复制、重命名、展开、折叠 | 与重构前一致（D1、D2） | |
| R-REF-02 | 画布：滚轮缩放、空格平移、居中、重置缩放 | 与重构前一致（D2） | |
| R-REF-03 | 交互：点击、双击、右键菜单、拖拽节点、框选多个节点、批量选择面板 | 与重构前一致（D2） | |
| R-REF-04 | 布局：对齐布局、重新布局、变宽布局 | 与重构前一致（D1） | |
| R-REF-05 | 撤销与重做（含上限 50 步）、暂存恢复 | 与重构前一致（D1） | |
| R-REF-06 | 面板：MD 预览、目录、节点信息、日志、Builder | 与重构前一致（D2） | |
| R-REF-07 | iframe：prompt-library、prompt-optimization、prompt-historylog、table-viewer 加载与通信 | 与重构前一致（D3） | |
| R-REF-08 | 三种宿主：VSCode、Obsidian、独立 HTTP | 都能加载，无新增报错（D4） | |
| R-REF-09 | 性能基线：首屏、列表、搜索与重构前对比 | 不劣化超过 10%（D5） | |

## 9. 平台

| ID | 步骤 | 预期 | 结果 |
|---|---|---|---|
| R-PLT-01 | Mac VSCode：安装、启动、打开面板、关闭 | 正常（C6） | |
| R-PLT-02 | Mac Obsidian：Ribbon、视图、设置、关闭 | 正常（C6） | |
| R-PLT-03 | Windows（可选，冒烟） | 能打开文件与保存（C6） | |

## 10. 回滚演练（G）

| ID | 步骤 | 预期 | 结果 |
|---|---|---|---|
| R-ROLL-01 | 升级前备份工作目录并导出数据包；升级失败时用 `.migrate-backup-<ts>` 或 zip 还原 | 文件数与 sha256 一致；doctor 通过 | |

## 11. 通过标准

- 全部 G 项通过；非 G 项失败需记录并给出处理（修复或接受）。
- 测试记录包含：日期、环境（Mac 型号、macOS、Node 版本）、包版本、失败项与修复记录。
- 本次不测试：认证、CSRF、XSS、路径穿越、远程访问、多端并发、断电与磁盘满深度场景。
