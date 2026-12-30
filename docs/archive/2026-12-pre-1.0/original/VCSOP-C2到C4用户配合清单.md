# VCSOP C2 到 C4 用户配合清单

日期：2026-12-17。状态：**C1 自动测试已通过（69/69）；C2 后端、C2 UI、C1 UI 回归、C4 构建待 Mac 执行（步骤 2 到 5）**。本文是 Windows 工作区（`\\EDBOOK\VibeCodingSOP`）的编码记录与 Mac 复测步骤；Windows 上无 Node/npm，自动测试由用户在 Mac 执行，C2 UI 与 C4 构建尚未运行，不宣称 C2–C4 验证通过。

相关文档：[C1 验证清单](./VCSOP-C1格式v2验证清单.md)、[C1 执行计划](./VCSOP-C1格式v2执行计划.md)、[开发计划](./VCSOP-审查总览与整改清单.md)、[任务明细](./VCSOP-开发计划-任务明细.md)、[回归测试清单](./VCSOP-回归测试清单.md)、[README（唯一构建/数据维护入口）](../../../../README.md)。

## 1. C1 首轮自动测试失败分析（2026-12-17，`./tmp/vcsop-c1-test.log`）

| 现象 | 根因 | 修复 |
|---|---|---|
| parser 29 项全部失败/超时 | `normalizeNodeV2()` 末尾调用 `serializeNodeV2()`，后者又回调 `normalizeNodeV2()`，无限递归 | 新增 `metaFromNode/fileView/viewString`，`normalizeNodeV2` 只读视图，不再递归 |
| 有效根节点抛 TypeError | `root.parseError.length` 对非数组取值 | `array(root.parseError) && root.parseError.length` |
| 6 级深度用例不符 | 判断 `depth > 6`，根算第 1 级 | 改为 `depth > 5`，超过 6 级报错 |
| 未知元数据字段被静默忽略 | `normalizeMeta` 未严格校验 | `pick()`：type/priority/status/module/estDays/mainline/created 非字符串报错 |
| `journal: null` 未回退 | `journal ?? aiTaskJournal` 取值语义 | 按“字段存在且非 null”取，否则回退 |
| 未闭合围栏不报错 | 扫描器在块内新起始行处未报错 | 报 `vcsop 围栏未闭合` |
| 测试断言取错对象 | `r.meta` 是 JSON 字符串（只读视图） | 断言改为 `JSON.parse(r.meta).meta.type`；`doc()` 正文同时写入文件正文 |
| vcsop-data 4 项失败 | 围栏内旧 `AITaskJournal::` 未重写；doctor 对 `../prompt` 路径报 invalid-v2 | `rewriteTodoText/collectRefs` 扫围栏；doctor 先 `rewriteRef` 规范化再校验 |

首轮数量：**69 项，37 通过、32 失败**（此前文档写的“预计 64”已更正，见 README 与验证清单）。修复后需从 C1 验证清单第 3 节重新执行。

## 2. C2–C4 完成状态

| 任务 | 状态 | 已完成内容 |
|---|---|---|
| C2 后端 | 编码完成，待复测 | 删除 `isProd`、`COZE_PROJECT_ENV`、`/tmp` 数据根、`PROD_BAK_DIR`、`cleanupOldBackupsProd`、`files-prod/read-prod/save-prod/archive-prod`、上传 `env`、Coze `/download`（含 `child_process`）；上传改 `writeAtomic`，bodySize 累积限制；`/api/config` 仅 `workDir/localTodoDir/maxBackups`；`DATA_ROOT` 恒为 `WORK_DIR`；**顺带修复** `/api/todo/archive` 双 `data` 监听导致请求体重复拼接（归档必然失败）及文件不存在时误报成功 |
| C2 前端 | 编码完成，待复测 | 删除“网络生产环境”tab、`currentFileEnv/currentTab/prodSelectedFile/switchTab/updateTabDisplay/loadTodoFileWithEnv/pendingOpenEnv/pendingArchiveEnv`、`uploadFile(env)`、`saveFileWithBackup` 的 `save-prod` 分支、`appConfig.isProd`、`addLog` 的 prod 分支、设置面板 prod 字段；日志面板选择文件按钮改用 `showFilePicker()`（原引用不存在的 `filePickerList`） |
| C2 配置 | 完成 | `config.json` 仅保留 `debugLog`；`README-Config.md` 同步 |
| C3 文档 | 进行中 | README、README-Config、AGENTS、C1 计划/清单、审查总览、任务明细、回归清单已同步；全项目代码扫描无 `/workspace`、`.coze` 残留（用户数据 `promptTemplateConfig.json` 的排除模式除外，不改用户数据） |
| C4 打包 | 编码完成，待构建自查 | `build-obsidian.js` 与 `vite.config.mjs` 统一排除 `.DS_Store/.historylog/.bak/__pycache__/*.tmp/*.pyc/*.log/*.swp/node_modules/dist/release/obsidian-dist/tmp/coverage/.git`；`.vscodeignore` 增加 `tmp/`、`test/`、`.bak`、`.migrate-backup-*`、`__pycache__`、`*.pyc`；Vite 代理删除已删除的 `/download`；README 已记录规则 |
| C5/C6 | 未开始 | 依赖 C1–C4 复测通过 |

## 3. Windows 侧已做的辅助检查（不能替代 Mac 的 `node --check`/`npm test`）

- 全项目扫描：`files-prod/read-prod/save-prod/archive-prod/isProd/COZE_PROJECT_ENV/currentFileEnv/prodTodoDir/tabProd/switchTab/updateTabDisplay/loadTodoFileWithEnv/execSync//tmp/` 仅剩 `scripts/build-*.js` 的 `execSync`（构建脚本正常使用）。
- Python + esprima 语法解析：`server.js`、`extension.js`、`obsidian/main.js`、`js/*.js`、`scripts/*.js`、`test/*.js`、`vite.config.mjs`、`index.html` 内联脚本全部通过（脚本在 `tmp/syntax-check.py`，结果 `tmp/syntax-check-result.txt`）。esprima 为 ES2017，最终以 Mac 上 `node --check` 为准。

## 4. Mac 复测步骤（请依次执行，日志一律写项目根 `./tmp/`）

先停止正在运行的插件服务；不要把真实 todo/prompt 当测试数据，需要时可另复制到 `./tmp/`。

### 步骤 1：语法检查与自动测试

> 状态：**已通过（2026-12-17 16:05，用户 Mac）**：`syntax exit: 0`，69 项全部通过，`test exit: 0`。如后续改了 `js/parser.js`、`server.js`、`scripts/vcsop-data.js` 或测试文件，请重跑本步骤（2026-12-17 之后又改了 `server.js`、`test/parser.test.js`、`test/server.test.js`，**需重跑，预期 71 项**）。

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
mkdir -p ./tmp/c2-backup
cp -R todo ./tmp/c2-backup/todo 2>/dev/null; cp -R prompt ./tmp/c2-backup/prompt 2>/dev/null
node --check js/parser.js && node --check test/parser.test.js && node --check scripts/vcsop-data.js && node --check server.js && node --check extension.js && node --check obsidian/main.js && node --check test/server.test.js && node --check test/vcsop-data.test.js
echo "syntax exit: $?"
set -o pipefail; npm test 2>&1 | tee ./tmp/vcsop-c1-test.log; rc=$?; echo "test exit: $rc"; set +o pipefail
```

预期：语法退出码 0；测试全部通过、`test exit: 0`；**74 项**（parser 30、server 25、vcsop-data 19；首轮为 69 项；日志方案 A 新增 3 项 LOG 用例）。

> 结果（第三轮，UI 整改前）：69 项全部通过（parser 29、server 21、vcsop-data 19），0 失败。

### 步骤 2：C2 后端检查

```bash
node server.js 2>&1 | tee ./tmp/c2-server.log
# 另开终端：
for p in files-prod read-prod save-prod archive-prod; do printf "%s: " $p; curl -s -o /dev/null -w '%{http_code}\n' "http://localhost:5501/api/todo/$p"; done
printf "download: "; curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5501/download
curl -s http://localhost:5501/api/config; echo
curl -s -X POST -H 'Content-Type: application/json' -d '{"debugLog":false}' http://localhost:5501/api/config/debug; echo
```

预期：5 个地址均返回 `404`；`/api/config` 无 `isProd`、`prodTodoDir`，只有 `debugLog/workDir/localTodoDir/maxBackups/logLevel`；`/api/config/debug` 返回 `{"success":true,"debugLog":false,"logLevel":"info"}`。

### 步骤 3：C2 前端检查（浏览器打开 `http://localhost:5501`）

| 编号 | 操作 | 预期 |
|---|---|---|
| C2-UI-01 | 打开“打开文件” | 只有本地 todo/ 列表，无“网络生产环境”tab；浏览器 Console 无 `null` 相关报错 |
| C2-UI-02 | 新建文件 → 编辑节点 → 保存 → 改名保存 | 文件写入 `todo/`；`.bak` 有新备份 |
| C2-UI-03 | 对某文件“归档备份” | 文件移入 `todo/.bak/`，列表刷新 |
| C2-UI-04 | 上传 MD 文件 | 进度条正常，文件出现在列表 |
| C2-UI-05 | 打开 MD 面板“日志”tab，点选择文件按钮 | 直接打开统一文件选择器，无报错 |
| C2-UI-06 | 设置面板 | 运行信息显示工作目录、Todo 目录、Prompt 目录；其余分组见步骤 7 |
| C2-UI-07 | 下载、备份恢复、自动保存、暂存 | 行为不变 |

### 步骤 4：C1 UI 回归（沿用 C1 验证清单）

重点是：画布标题编辑光标不跳行首、中文输入法不被打断；右侧 Title 编辑后元数据 JSON 同步；元数据 textarea 只读；右侧“正文”编辑不影响画布；坏格式文件禁止保存。

**新增：打开文件修复回归（2026-12-17，改 `index.html`）**

1. 用 v2 格式文件（首行 `# 标题`）打开一个文件 A，随便改一个节点，再点“打开”选文件 B：仍弹出“保存并备份”确认，点“保存并备份”后 A 已保存并打开 B（原有行为不变）。
2. 准备一个旧版 v1 文件（首行无 `#`，例如仓库里已有的 `todo/A.md`、`todo/5.md`）或把某文件首行 `# ` 删掉，打开它：Toast 显示“文件格式有误（常见原因：旧版 v1 文件，或首行不是 “# 标题”）…”，**原文件不被改动**。
3. 在此状态下再点“打开”选另一个文件、或点“新建”：**不再弹出“保存并备份”，也不再出现“保存失败”Toast**，而是提示“当前文件格式有误，无法保存，已放弃未保存的修改，直接打开/新建”，随后正常打开/新建。
4. 在此状态下按 Ctrl/Cmd+S 或点保存：提示“当前文件格式错误，已禁止保存”，不写文件。
5. 在 MD 面板 Edit 中给首行补上 `# 标题` 并保留/补全 vcsop 元数据块，500 ms 后自动重新解析，格式恢复后可以正常保存。

注：旧版 v1 文件不会自动转换（Q6B）。需要保留内容的旧文件，请在 MD 面板 Edit 中手工补全首行 `# 标题` 和 vcsop 块，或把正文内容复制到新建文件中。

### 步骤 5：C4 构建与打包自查

```bash
set -o pipefail
npm run build 2>&1 | tee ./tmp/c4-vite-build.log; echo "vite exit: $?"
npm run build:vscode 2>&1 | tee ./tmp/c4-vscode-build.log; echo "vscode exit: $?"
npm run build:obsidian 2>&1 | tee ./tmp/c4-obsidian-build.log; echo "obsidian exit: $?"
find release -name '.historylog' -o -name '.bak' -o -name '.DS_Store' -o -name '*.tmp' -o -name '__pycache__' -o -name '*.log'
unzip -l release/*.vsix | grep -E '\.historylog|\.bak|\.DS_Store|\.tmp|node_modules' || echo "vsix 干净"
```

预期：三条构建退出码 0；`find` 与 `unzip` 检查无输出；构建日志中有 `[SKIP] ... 跳过 N 项` 属正常。

### 步骤 6：Vite 开发代理（可选）

```bash
npm run dev   # 另开终端：node server.js
```

打开 `http://127.0.0.1:5173/`，确认 `/api` 正常；`/download` 不再代理（已删除）。

### 步骤 7：设置面板 6C 回归（2026-12-17，改 index.html / server.js / main.css / light-theme.css / server.test.js）

先确认步骤 1 的 `node --check` 与 `npm test`（71 项）已通过；改完设置后可把下拉改回默认值，再进入下一步。

| 编号 | 操作 | 预期 |
|---|---|---|
| SET-01 | 打开左侧「设置」 | 七组：运行信息、保存与备份、备份恢复、显示、外观、行为、诊断；运行信息显示工作目录、Todo 目录、Prompt 目录；无“修改 config.json 需要重启”的过时说明 |
| SET-02 | MD 面板 → 日志 tab | 只有自动保存状态、同步暂停按钮、提示“已移入设置”和日志列表；无自动保存间隔/备份数/备份恢复控件 |
| SET-03 | 设置 → 自动保存间隔改 2 分钟；关闭再打开设置 | 状态行显示“已开启 (120s)”；重开设置下拉仍为 2 分钟（不跨刷新持久化，刷新后回 15 分钟，属原行为） |
| SET-04 | 设置 → 每个文件保留备份数改 10 | 保存一份文件后 `.bak` 最多保留 10 份；Console 无报错 |
| SET-05 | 打开文件 → 修改 → 设置「立即备份」 | 文件保存并生成新的 `.bak`；未打开文件时提示“请先打开文件” |
| SET-06 | 设置 → 备份恢复：刷新 → 选一份备份 → 恢复 | 先自动备份当前内容再覆盖；画布与 MD 面板刷新为新内容 |
| SET-07 | 设置 → 显示：切换三个色带/网格开关；勾选「正文默认展开」后刷新页面 | 前三项立即生效并刷新保留；刷新后右侧正文模块为展开，取消勾选再刷新为折叠 |
| SET-08 | 外观 → 字体大小 12 / 14 | 右侧信息栏与设置面板文字随之变化，刷新保留；改回 13 |
| SET-09 | 外观 → 节点宽度 150、水平间距 80、垂直间距 24 | 画布立即重新布局，节点变宽、间距变大；打开文件后仍按设置布局；改回 130 / 60 / 16 |
| SET-10 | 外观 → 主题选“亮色（试验）” | 主窗口画布与面板变浅色，文字、边框、输入框、工具栏、弹窗、快捷键面板均为深色文字/深灰边框，**连接线为深灰（主线深红）、网格为深色细线**，看得清；Table / Prompt 子页面仍深色（预期）；切回深色恢复原样 |
| SET-11 | 行为 → 新建节点默认 Type = F、Priority = 3️⃣；新建子节点 | 新节点一律为 F / 3️⃣（含父节点为 R/P 的情况）；改回“跟随父节点（默认）”后新节点继承父节点 |
| SET-12 | 行为 → 取消「Ctrl + 点击多选节点」；Ctrl+点击两个节点；重新勾选 | 取消后只单选；重新勾选后恢复多选 |
| SET-13 | 诊断与日志 → 勾选「调试日志」 | 提示显示 debugLog=true、服务端日志级别 debug；`cat config.json` 为 `{"debugLog": true}`；`logs/server.log` 在开启后出现 debug 级请求行；重启 `node server.js` 后保持；取消勾选恢复 false |
| LOG-01 | 打开文件 → 新建节点 → 保存；设置面板「诊断与日志」查看日志路径 | 显示 `…/logs/server.log`、`…/logs/client.log`；“复制日志目录”Toast 提示已复制；Finder 中打开该目录能看到文件 |
| LOG-02 | 设置 → 查看 server.log（最近 200 行） | 弹窗列出最近 200 行，POST 保存有 `POST /api/todo/save` info 行；刷新按钮更新；Esc 或点遮罩关闭 |
| LOG-03 | 构造一次保存失败（如关闭服务后点保存，或对坏格式文件点保存） | client.log 出现 error 级“保存失败…”行；只含文件名与摘要，无节点正文 |
| LOG-04 | 新建节点 → 子节点 Builder 生成 journal（或 Prompt 面板 Builder-md） | client.log 出现 `Builder journal 追加`；保存后的 todo 文件 journal 数组引用该文件名 |
| LOG-05 | 设置中修改字体/主题/默认 Type | client.log 出现 `设置变更：md_…` |
| LOG-06 | 触发一次前端未捕获异常（可在 Console 执行 `setTimeout(function(){ throw new Error('logtest') })`） | client.log 出现“未捕获异常：logtest”（Console 红色报错属浏览器行为，不视为本项目缺陷） |
| SET-14 | 回归：全部改回默认后，打开文件、编辑、保存、自动保存、备份恢复 | 与 UI 整改前行为一致：13px、深色、正文默认折叠、Ctrl 多选开、新建 R / 2️⃣ |

### 步骤 8：UI 整改回归（2026-12-17，改 index.html / main.css / table-viewer.html / parser.js）

| 编号 | 操作 | 预期 |
|---|---|---|
| UI-01 | 打开页面，看右侧“正文（Markdown）”模块 | 默认折叠，只显示标题栏与展开按钮；点展开后 textarea 填满模块，底部与模块边框无空隙；再点折叠恢复 |
| UI-02 | 展开正文，在 textarea 输入多行，点画布其他节点再回来 | 正文仍同步，展开/折叠状态保持不变（按节点切换不会自动展开） |
| UI-03 | 节点元数据 textarea（只读 JSON 视图） | 不再出现 `tags` 字段；保存后 `todo/*.md` 的 meta 中也无 tags；旧文件（meta 含 tags:[]）打开正常，保存后 tags 消失 |
| UI-04 | 右侧模块布局 | 节点基础信息、节点配置信息、正文、节点元数据之间间距明显变小，无重叠 |
| UI-05 | Table 视图：点击单元格、表头筛选框输入 | **单元格不再可编辑**（只读）；所有行深色底、亮色文字（奇数行不再灰白底白字），ID 前后列底色一致；表头筛选框白底黑字；表头深灰底白字 |
| TBL-01 | 打开 Table 视图 → 在画布修改某节点 Title/Type/Status/Priority/Module | Table 中对应行 300ms 内自动更新；表头筛选、滚动位置保持 |
| TBL-02 | Table 中点击任意行（含连续点击多行、↑/↓ 方向键） | 行无选中蓝底/高亮；右侧信息栏不切换；画布数据不被修改；无“暂存”按钮 |
| TBL-03 | 在 Table 中尝试双击单元格或点击下拉 | 不出现编辑器/下拉，不会修改节点；刷新、导出 CSV 按钮正常 |
| TBL-04 | 新建/删除节点、打开另一个文件（Table 打开时） | Table 行数与内容随节点数据变化；无文件时提示“请先打开Markdown文件” |
| UI-06 | Table 视图：把窗口调窄使表头文字被截断，鼠标悬停 | 出现完整表头提示，移开立即消失；未截断的表头不弹提示 |
| UI-07 | 快捷键面板（画布右下角快捷键按钮） | 只列 Tab、Enter、Shift+Enter、Delete/Backspace、Esc，无 Ctrl+ 行 |
| UI-08 | 按 Ctrl+S / Ctrl+O / Ctrl+Z / Ctrl+Y / Ctrl+= / Ctrl+- | 不再触发页面功能（浏览器默认行为保留）；撤销/重做用画布右下角 ↶/↷ 按钮 |
| UI-09 | Ctrl+点击两个节点 | 仍可多选（有意保留） |

失败时请提供：`./tmp/vcsop-c1-test.log` 中 `✖` 的测试名与堆栈、`syntax exit`/`test exit`、C2/C4 日志、失败编号与 Console 截图（设置相关问题请附 `config.json` 内容）。不要把未运行项标为通过。

### 步骤 9：反馈

## 5. 阻塞关系

C5（回归测试）与 C6（合并、产出发行包）依赖 C1–C4 复测结果；在 C1 自动测试、C2 UI、C4 构建通过前不会执行，也不会宣称通过。
