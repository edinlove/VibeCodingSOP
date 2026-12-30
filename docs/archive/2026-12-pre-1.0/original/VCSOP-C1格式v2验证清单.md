# VCSOP C1 数据格式 v2 集中验证清单

日期：2026-12-17。状态：**C1 自动测试已通过（第三轮 69/69），C1 UI 回归与构建验证待用户在 Mac 执行**。C1 编码在当前 Windows 工作区完成，该环境没有可用 Node/npm；自动测试由用户在 Mac 执行并反馈日志。未修改用户 todo/prompt 数据、未提交 Git。

**首轮实跑记录（2026-12-17，`./tmp/vcsop-c1-test.log`）：** 69 项，37 通过、32 失败（parser 29、server 21、vcsop-data 19）。主要根因是 `js/parser.js` 的 `normalizeNodeV2` → `serializeNodeV2` → `normalizeNodeV2` 无限递归（全部 parser 用例卡死/超时）；另外修复了 `root.parseError` 取值、6 级深度边界、未知元数据字段严格校验、`journal: null` 回退、围栏未闭合检测；测试断言改为按只读视图 `JSON.parse(r.meta)` 取值；`scripts/vcsop-data.js` 修复围栏内旧 `AITaskJournal::` 重写与 doctor 的 `../prompt` 规范化。C2 清理另修复了服务端 `/api/todo/archive` 注册两个 `data` 监听导致请求体重复拼接、归档必然失败的缺陷。修复后请从第 3 节重新执行。

**第二轮实跑记录（2026-12-17 15:00，日志 `./tmp/vcsop-c1-test.log`）：** 语法检查 `syntax exit: 0`；测试 69 项，66 通过、3 失败，全部在 `test/parser.test.js`：

| 失败项 | 原因 | 修复 |
|---|---|---|
| 标题级别跳变…并警告 | 跳变警告写进了 `parseDocument` 返回的 `warnings`，没有同步到根节点 `_parseWarnings`（只对子节点做了拼接） | `parser.js`：`parseDocument` 结束与根节点 parseError 早退分支都设置 `root._parseWarnings = warnings.slice()` |
| 节点运行时字段优先于旧 JSON 视图 | `normalizeMeta` 的 `pick()` 先读 `meta` JSON 旧视图，再读节点字段；画布改 Type 为 P 后保存又被旧视图改回 R（真实缺陷） | `parser.js`：`pick()` 与 tags 取值改为"节点运行时字段优先，meta JSON 只是派生视图" |
| 文件正文是唯一正文来源…（body 非字符串） | 解析器按设计把坏字段节点保留原文并记 `parseError`、不抛异常；测试却断言抛异常 | 测试改为断言 `parseError` 含"body 必须是字符串"、`validateNodeV2` 不通过、`serializeDocument` 抛"解析错误" |

**第三轮实跑记录（2026-12-17 16:05，用户 Mac，Node v24.21.0，日志 `./tmp/vcsop-c1-test.log`）：** 语法检查 `syntax exit: 0`；测试 **69 项，69 通过、0 失败**，`test exit: 0`（parser 29、server 21、vcsop-data 19）。日志中迁移 CLI 的“ENOENT 不存在 zip”“用法帮助”输出均为测试脚本预期内的负例。**C1 自动测试结论：通过。** 下一步请执行 [C2 到 C4 用户配合清单](./VCSOP-C2到C4用户配合清单.md) 的步骤 2 到 5（C2 后端、C2 UI、C1 UI 回归、C4 构建自查）；本清单第 4 节起的 UI、构建与迁移演练项仍需执行。

相关文档：[C1 执行计划](./VCSOP-C1格式v2执行计划.md)、[开发计划](./VCSOP-审查总览与整改清单.md)、[README（唯一构建/数据维护入口）](../../../../README.md)、[回归测试清单](./VCSOP-回归测试清单.md)。

**打开文件修复记录（2026-12-17 17:10，仅改 \index.html\ 与 \	est/parser.test.js\，待 Mac 复测）：** 现象为打开旧版 v1 文件（首行无 \# 标题\）后，再打开/新建文件弹出“保存并备份”，点保存出现“保存失败: 首行必须是根节点标题（# 标题）；根节点 有解析错误…”。根因：解析器按设计拒绝旧格式，坏树带 \parseError\，\exportMD()\ 抛错；\openFileFromPicker\/新建按钮只判断 \hasUnsavedChanges()\，没有判断当前树是否可保存。修复：新增 \hasFormatErrors()\；格式错误时不弹保存确认，直接打开/新建并提示“已放弃未保存的修改”；\saveFile()\、\saveFileWithBackup()\ 入口拦截；坏文件加载提示改为“文件格式有误（常见原因：旧版 v1 文件，或首行不是 # 标题）”。新增 parser 回归用例“旧版 v1 文件（首行无 # 标题）拒绝解析…”，pm test\ 预期由 69 项变为 **70 项**。手工回归步骤见 [C2 到 C4 用户配合清单](./VCSOP-C2到C4用户配合清单.md) 步骤 4 的“打开文件修复回归”。

**UI 整改记录（2026-12-17 22:10，仅改 `index.html`、`styles/main.css`、`table-viewer.html`、`js/parser.js`、`prompt-optimization.html`、`test/parser.test.js`，待 Mac 复测）：** (1) 右侧“正文（Markdown）”模块默认折叠，标题栏新增展开/折叠按钮（复用节点配置信息的图标），展开后 textarea 填满模块、底部不再留空隙；(2) 节点 meta 移除 `tags`（旧文件读取忽略、保存不写出），模板库 `promptTemplateTags` 不受影响；(3) 右侧模块间距收紧（模块外边距 8→4px、内边距 3→2px、标题边距压缩）；(4) Table 视图白色输入框/下拉框改黑字，单元格与表头对比度提高，表头文字截断时悬停显示完整标题；(5) 去掉 Ctrl+ 快捷键（Ctrl+O/S/Z/Y/Shift+Z/=/−）与快捷键面板对应行，撤销/重做改为画布右下角 `↶`/`↷` 按钮，Ctrl+点击多选保留；(6) 设置面板扩展 6C 已实施，见下条。parser 测试因 META 去掉 tags 新增 1 项，预期 **70 项**（tags 相关断言改为“忽略”断言）。
**设置面板 6C 记录（2026-12-17 22:30，改 `index.html`、`server.js`、`styles/main.css`，新增 `styles/light-theme.css`，改 `test/server.test.js`，待 Mac 复测）：** 设置面板分七组（运行信息 / 保存与备份 / 备份恢复 / 显示 / 外观 / 行为 / 诊断）；MD 日志面板去掉自动保存间隔、备份数、备份恢复（迁入设置）；新增字体大小、亮色主题（试验）、节点宽度/水平/垂直间距、正文默认展开、新建节点默认 Type/Priority、Ctrl+点击多选开关、debugLog 诊断开关（写 config.json，环境变量优先）。默认值与原行为一致。server 测试新增 1 项 `readProjectConfig`，自动测试**预期基线 71 项**（parser 30、server 22、vcsop-data 19），待 Mac 复测。

## 1. 本次交付的范围

| 项目 | 已编码行为 |
|---|---|
| v2 parser | 新增 `js/parser.js` 与 `test/parser.test.js`；标题、meta、journal、body 分离；固定 JSON 字段顺序与 LF/NFC；浏览器经典脚本和 Node 共用 |
| 元数据视图 | 三个元数据 textarea 和节点全文弹窗只读；不再从 nodeInfo 文本反向解析。标题在画布/右侧 Title 编辑 |
| 正文编辑 | 右侧新增“正文（Markdown）”入口，直接更新 body/request；输入时不重建画布，保留 B6 标题光标规则 |
| journal | 只追加 `prompt/.historylog/<实际文件名>` 到 journal 数组，不改正文；坏树拒绝追加 |
| Builder | 输出 `schema:2,kind:"vcsop-builder"` 数据包；Builder-md 在顶部附结构化 vcsop，后面保留可读内容；Builder-json 保留 `.json` 后缀 |
| 原文保护 | 根或任意子节点坏 JSON/缺元数据/非法字段，保留完整原文；MD 面板只读预览（2026-12-18 编辑入口已移除），坏格式请在外部编辑器修复后重新打开；保存/自动保存/窗口隐藏保存均拒绝覆盖 |
| 暂存 | 保存 v2 节点对象快照；按 uuid 合并合法 body/meta/journal，不恢复旧 nodeInfo、坏快照 |
| 迁移 | doctor 复用严格 v2 校验；链接重写复用围栏扫描，正文代码块中的伪 vcsop 不参与改写 |
| 文档 | README/AGENTS/计划/看板/回归清单同步；本清单与根目录 v2 样例交付 |

**格式限制（2026-12-18 调整）：** 只有“ATX 标题行后紧跟 ```vcsop 元数据块”的才是节点；正文里其它 ATX 标题可自由使用，保存时原样保留为 body（不再要求放入代码围栏）。正文不能保留裸 ```vcsop 围栏名，请放入代码围栏。树最深 6 级（`#` 到 `######`）。格式不符保存会提示，不自动改写正文。

`body` JSON 字段是同一正文的结构化镜像，保存时与文件正文保持一致；手工修改造成不一致会显式警告，并以**文件围栏外正文**为准，避免重启时静默换正文。

## 2. Mac 准备与备份（必须）

在项目根执行。以下命令只在本项目根 `./tmp/` 写日志和备份，**不写系统 `/tmp`**。请先停止正在运行的插件服务，避免读取与替换源码冲突。

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
mkdir -p ./tmp/c1-backup
cp -R todo ./tmp/c1-backup/todo
cp -R prompt ./tmp/c1-backup/prompt
node --version
npm --version
git status --short
```

先使用临时工作目录/Vault 做 UI 测试，或另复制本项目数据到 `./tmp/c1-ui-work`，不要把当前实际使用的 todo/prompt 当作可丢弃测试数据。Q6B 要求不维护旧格式：旧格式文件打开会报格式错误，不允许保存覆盖。验证前请以新建 v2 文件或根目录样例为测试源。

项目依赖如已安装可跳过；未安装时按以下详细步骤执行，不用 pnpm：

```bash
# 先在 package.json/package-lock.json 所在目录
npm ci 2>&1 | tee ./tmp/c1-npm-ci.log
rc=$?
echo "npm ci exit: $rc"
```

若只有 `package.json` 而没有 `package-lock.json`，才改用 `npm install 2>&1 | tee ./tmp/c1-npm-install.log`；不要两个命令混用。依赖错误请附完整 `./tmp/c1-npm-ci.log`。Node 24.21.0、npm 11.19.0 已由你确认，满足 Vite 要求。

## 3. 语法检查与自动测试（先做）

```bash
cd /path/to/VibeCodingSOP
node --check js/parser.js &&
node --check test/parser.test.js &&
node --check server.js &&
node --check extension.js &&
node --check obsidian/main.js &&
node --check scripts/vcsop-data.js &&
node --check test/server.test.js &&
node --check test/vcsop-data.test.js
echo "syntax exit: $?"
mkdir -p ./tmp
set -o pipefail
npm test 2>&1 | tee ./tmp/vcsop-c1-test.log
rc=$?
echo "test exit: $rc"
set +o pipefail
```

`set -o pipefail` 在 bash/zsh 都可防止 `tee` 遮蔽失败退出码；不需要 `PIPESTATUS` 或 `pipestatus`。

**预期（修复后，仍不是已验证结果）：** 首轮实际为 69 项（parser 29、server 21、vcsop-data 19），修复后数量可能有小幅变化，预期 **全部通过、0 项失败、退出码 0**。以 `./tmp/vcsop-c1-test.log` 的最终 `ℹ tests / pass / fail` 和具体堆栈为准。任何语法错误、失败、超时都先停止 UI 验证，把完整日志与失败名称发给维护者，不把其他手工项标“通过”。

## 4. 五页构建与插件安装

**`npm run build` 不是插件打包，不会生成 vsix。** 当前 D4 尚未接入，插件发布仍使用源码目录，`build:vscode/build:obsidian/build:release` 不运行 Vite。请保留这个分工：

```bash
cd /path/to/VibeCodingSOP
set -o pipefail
npm run build 2>&1 | tee ./tmp/c1-vite-build.log
rc=$?
echo "vite build exit: $rc"
set +o pipefail

npm run build:vscode 2>&1 | tee ./tmp/c1-vscode-build.log
npm run build:obsidian 2>&1 | tee ./tmp/c1-obsidian-build.log
```

第一段是验证五页 Vite 前端构建；后两段才是插件打包。需要一键两个插件打包时，等自动测试和 Vite 构建通过后再运行：

```bash
npm run build:release 2>&1 | tee ./tmp/c1-release-build.log
rc=$?
echo "release build exit: $rc"
```

### VS Code 安装

打开 VS Code → 扩展 → 右上角 `...` → “从 VSIX 安装” → 选择项目根 `release/vibecodingsop-<版本>.vsix`。重载窗口，点 Activity Bar 的 VibeCodingSOP；侧边栏启动后确认服务地址是 `http://localhost:5501`。选择隔离的工作目录；数据必须位于 `WORK_DIR/todo/` 与 `WORK_DIR/prompt/`。

### Obsidian 安装（桌面端）

```bash
# 先停止 Obsidian 中本插件，并备份 Vault 的 EdPau3 等数据目录
VAULT='/path/to/YourVault'
PLUGIN_DIR="$VAULT/.obsidian/plugins/vibecodingsop"
test -f release/vibecodingsop/server.js || { echo "缺少 server.js，先检查构建"; exit 1; }
mkdir -p "$PLUGIN_DIR"
cp -R release/vibecodingsop/. "$PLUGIN_DIR/"
ls -l "$PLUGIN_DIR/server.js" "$PLUGIN_DIR/main.js" "$PLUGIN_DIR/js/parser.js"
```

确认 `js/parser.js` 在 Obsidian 插件目录。重启/重新加载 Obsidian，启用插件，打开原生设置页检查服务状态；工作目录为 Vault 根目录 + 设置的数据目录（默认 `EdPau3`）。停止或重启会断开当前 iframe，先暂存/保存。不要只复制 `main.js` 和 `styles.css`，也不要将完整目录复制进已有 `vibecodingsop/vibecodingsop` 子目录。

## 5. v2 样例与 UI 集中验证

### 5.1 准备隔离数据

新建 v2 文件（工具栏“新建”）后保存，并打开右侧正文编辑区。也可将根目录 `VCSOP-C1样例-v2.md` 复制到**隔离工作目录**的 `todo/`，文件内的 journal 为空，不会误引用其他数据：

```bash
# 仅在隔离工作目录，不是实际 Vault / 实际 todo 目录
WORK='/path/to/isolated/work'
mkdir -p "$WORK/todo"
cp './VCSOP-C1样例-v2.md' "$WORK/todo/C1样例.md"
```

打开 `C1样例.md`，Console 不应有本项目解析错误。代码围栏中 `# 标题` 与 `***` 保留正文；波浪围栏支持未闭合时吞掉后续伪标题（这是围栏规则）。

### 5.2 主清单

| ID | 操作 | 预期 | 结果 |
|---|---|---|---|
| C1-UI-01 | 打开 v2 样例 | 两个节点，字段正确，正文代码/表格/引用/尾注完整 | |
| C1-UI-02 | 选中节点，聚焦三个元数据框与节点全文弹窗 | 全部只读；不跳光标；输入不改变字段 | |
| C1-UI-03 | 右侧 Title 改成中文 | 画布与 TodoList 同步；保存后 JSON title 与标题行一致 | |
| C1-UI-04 | 右侧“正文（Markdown）”输入多行文字，含空行和引用 `>` | 正文、JSON 派生视图、MD 预览同步；画布不重建、标题光标不回行首 | |
| C1-UI-05 | 正文写 `# 裸标题` 后保存（2026-12-18 调整） | 保存成功，正文原样保存，预览显示标题；不会被当成子节点；裸 ```vcsop 围栏仍提示放入代码围栏 | |
| C1-UI-06 | 双击画布标题，修改后用回车结束；在元数据框中改第一行？ | 画布光标留在行尾，回车不新增兄弟；元数据只读，标题改右侧 Title 不跳光标 | |
| C1-UI-07 | Type R→P、Status→D、Priority→5、Mainline→🔴、Module 改中文 | 控件高亮、JSON、TodoList 立即同步；保存后重开一致 | |
| C1-UI-08 | TodoList 主线/进行中/超时，切换排序与筛选 | 当前 tab 自动刷新；排序 5→1、超时、创建时间、到期、标题可用 | |
| C1-UI-09 | Builder-md / Builder-json | 生成真实扩展名；查看 journal 数组与节点正文；json 是 vcsop-builder 包；再点一次去重 | |
| C1-UI-10 | 暂存，关闭插件，重新打开同文件；再增删其他节点 | 暂存仍归原 uuid，不串节点；不恢复旧 nodeInfo；合法 v2 才合并 | |
| C1-UI-11 | 手动点击暂存，再保存；自动保存未变内容 | 暂存不写文件/不增备份；保存后才写盘与清理暂存；未变内容不增备份 | |
| C1-UI-12 | （已废止 2026-12-18）MD 面板编辑后重新解析 | MD 面板已移除编辑 tab；改在右侧字段/正文框/外部编辑器验证 | — |
| C1-UI-13 | 坏 JSON 测试：复制文件，改一个 `{` 或删逗号后打开 | MD 预览显示原文；明确禁止保存；手动保存、自动保存、窗口隐藏均不覆盖；修复需外部编辑器 | |
| C1-UI-14 | （已废止 2026-12-18）在 MD 面板修复坏 JSON | 改在外部编辑器修复后重新打开文件；错误消失后可以保存；修复前 journal 追加被拒绝 | — |
| C1-UI-15 | 缺 UUID/重复 UUID（隔离样例手动改 id） | 缺 id 生成且警告；重复 uuid 后一个重生成且警告；保存后 uuid 唯一 | |
| C1-UI-16 | 观察 Network：首屏、首次开 Table、首次开 Prompt | 未点 iframe 不加载；本地 vendor 存在时离线表格可用；304/gzip 回归不劣化 | |
| C1-UI-17 | Console/日志检查 | 无本项目未捕获异常；允许无关浏览器插件（Zotero 等）的报错并注明来源 | |

### 5.3 深度和非法字段（自动测试覆盖）

`test/parser.test.js` 含深度 >6 拒绝、meta.module 非字符串、tags 非数组元素、journal 字符串、大小写重复 UUID、正文裸标题（2026-12-18 起允许）/保留围栏、固定 id 生成器碰撞、根/子坏 JSON 原文 CRLF 与尾空行保护。不要在 UI 中构造超过 6 层的真实业务文件；若另行测试，失败应提示而不是截掉第 7 层。

### 5.4 迁移与隔离导入

先停止服务，导出/体检隔离工作目录；所有报告、zip、新目标都在 `./tmp/`：

```bash
node scripts/vcsop-data.js export --work-dir "$WORK" --out ./tmp/c1-export.zip
node scripts/vcsop-data.js verify ./tmp/c1-export.zip
node scripts/vcsop-data.js doctor --work-dir "$WORK"
echo "doctor exit: $?"
mkdir -p ./tmp/c1-import-target
node scripts/vcsop-data.js import ./tmp/c1-export.zip --target ./tmp/c1-import-target --dry-run
node scripts/vcsop-data.js import ./tmp/c1-export.zip --target ./tmp/c1-import-target
```

检查报告、文件数、sha256 一致；再从导入目录打开文件/Builder/historylog。doctor 只有 error 退出 1，孤儿模板/缺 title 的 warn/info 不失败。journal 路径相对于工作目录，不是 `../prompt`；不能使用绝对路径或 `..` 穿越。

## 6. 平台集中反馈

| 平台 | 验证点 |
|---|---|
| Mac VS Code | 安装 vsix、启动/停止、隔离工作目录、打开 v2 样例、保存/journal、Console 完整截图或日志 |
| Mac Obsidian | 原生设置页状态、启动/停止/重启、默认数据目录、Ribbon、iframe 通信、迁移后 journal 打开 |
| 独立 HTTP（最小兼容） | 根目录 `node server.js`，`http://localhost:5501`；不使用 127.0.0.1 换 origin，避免 localStorage 暂存丢失 |
| Windows（保持可运行） | 无需本次重点 UI；可在后续冒烟打开/保存 v2；不以 Windows 结果代替 Mac 主验证 |

一次集中反馈请给：`./tmp/vcsop-c1-test.log`、语法检查退出码、Vite/插件构建日志、C1-UI 失败项编号、节点原文片段、期望与实际、完整 Console 堆栈。不要把几十张互不关联的截图混在一起；按“日志/失败步骤/复现”三段反馈即可。

## 7. 判定与后续

自动测试、构建、所有 G 项（尤其 C1-UI-01～14、03～08 的 B6 回归）通过后，才把 C1 标“已验证”。本轮不自行提交 Git、发布插件或修改真实业务数据；构建产物可由用户按本清单安装验证。B 阶段用户已确认完成，D1/D2 模块化与 Vite 产物接入仍按 F1A/F2A 等待 C1 验证通过。
