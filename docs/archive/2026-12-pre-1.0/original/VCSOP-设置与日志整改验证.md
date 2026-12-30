# VCSOP 设置与日志整改验证（6C 后续 4 项）

日期：2026-12-17 23:45。范围：用户在 D 阶段前置检查（SM-01～SM-12 已确认全部通过）之后反馈的 4 项修正。**Windows 侧仅完成编码与 esprima 语法复检，未运行 `node --check`/`npm test`，未在浏览器中目视验证，不宣称通过**；请按下方步骤在 Mac 执行后把 `./tmp/` 日志与现象反馈，我再统一更新状态。

相关文档：[用户配合清单（SET/UI/LOG 用例）](./VCSOP-C2到C4用户配合清单.md)、[README（日志说明）](../../../../README.md)、[D 阶段前置检查清单](./VCSOP-D阶段前置检查清单.md)、[审查总览](./VCSOP-审查总览与整改清单.md)。

## 1. 修正内容与根因

| # | 用户反馈 | 根因 | 修改 |
|---|---|---|---|
| 1 | 亮色主题背景变白后文字、组件、边框、连接线看不清 | `index.html` 连接线颜色在 JS 中写死（`stroke` 属性 `#ffffff`/`#e02020`）；网格线是 `theme-enhanced.css` 的 `rgba(255,255,255,0.15) !important`；`main.css` 约 130 条硬编码深色规则（`#1e1e1e`、`#252525`、`#2d2d2d`、`#808080` 文字、白线提示）未被旧 `light-theme.css` 覆盖 | 重写 `styles/light-theme.css`：变量 + 按组件覆盖（工具栏、面板、输入框、MD/节点信息/元数据、文件选择器、弹窗、快捷键、TodoList、设置、节点、日志查看器）；连线改为 CSS `stroke`（普通线 `#4a4a4a`、主线 `#c02020`，`!important` 覆盖 SVG 属性）；网格在亮色下为 `rgba(0,0,0,0.16)`。深色主题不受影响 |
| 2 | 设置“新建节点默认 Type”选 R/P 仍默认 F | `createNode()` 原逻辑 `inheritType \|\| readSetting(...) \|\| 'R'`，`addChild/addSibling` 总把父节点 type 传给新节点，父节点为 F 时设置永远被绕过（Priority 同理） | 下拉新增“跟随父节点（默认）”（value `''`）；`createNode()` 改为 `readSetting(md_default_type) \|\| inheritType \|\| 'R'`（Priority 同理）；`SETTINGS_SELECTS` 默认值改 `''`；说明文字更新。旧存储值（如 `'R'`、`'2️⃣'`）仍按固定值生效 |
| 3 | Table 视图 ID 之前列表头白字浅灰底看不清 | Tabulator 默认 CSS 在运行时由 `addCss()` 追加（晚于页面内联样式），同特异性把表头/表头列背景覆盖成 `#fff`；页面规则只给标题 `color:#fff`，于是白字白底（ID 及之后列因 `readonly-cell` 深底才正常） | `table-viewer.html` 注入样式加 `!important`：表头、表头列、列内容区、筛选行背景 `#3a3a3a`，边框 `#505050`，标题白字加粗；筛选输入框保持白底黑字 |
| 4 | 调试日志开关后要看到存放路径，检查关键调试信息，整体设计日志 | 原先只有 `console.log`，没有落盘；前端错误不落盘 | 方案 A（用户选“双文件”）：`<WORK_DIR>/logs/server.log` + `client.log`，JSON Lines、5MB×5 轮转；`POST /api/log`、`GET /api/log/tail`；设置面板“诊断与日志”显示路径/复制/查看最近 200 行；debugLog 只控制 debug 级，info/warn/error 始终记录。设计与字段见 README「日志」章节 |

`logs/` 是运行时数据：`.gitignore`（已有 `logs/`）、`.vscodeignore`（`logs/**`）、`scripts/build-obsidian.js` 与 `vite.config.mjs` 的 SKIP 均已排除；迁移工具只导出 `todo/` 与 `prompt/`，不含日志。所有测试日志仍写项目根 `./tmp/`。

## 2. Mac 验证步骤

前置：停掉正在运行的 `node server.js` 或插件服务；建议先备份真实数据（步骤 0）。

### 步骤 0：备份真实数据（只读备份，不改数据）

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
mkdir -p ./tmp/fix4-backup
cp -R todo ./tmp/fix4-backup/todo 2>/dev/null; cp -R prompt ./tmp/fix4-backup/prompt 2>/dev/null
```

### 步骤 1：语法检查与自动测试（约 1 分钟）

```bash
node --check js/parser.js && node --check test/parser.test.js && node --check scripts/vcsop-data.js && node --check server.js && node --check extension.js && node --check obsidian/main.js && node --check test/server.test.js && node --check test/vcsop-data.test.js
echo "syntax exit: $?"
set -o pipefail; npm test 2>&1 | tee ./tmp/vcsop-fix4-test.log; rc=$?; echo "test exit: $rc"; set +o pipefail
```

预期：语法退出码 0；**74 项**全部通过（parser 30、server 25、vcsop-data 19）、`test exit: 0`。新增的 3 项是 `LOG：…` 开头（`/api/log` 与 tail、非法/超长 body 与访问日志、5MB 轮转）。失败时把 `./tmp/vcsop-fix4-test.log` 末尾贴给我。测试会在 `./tmp/` 下建临时目录并在结束时自动清理。

### 步骤 2：启动服务

```bash
node server.js
```

浏览器打开 `http://localhost:5501/index.html`（打开一次文件，便于产生日志）。

### 步骤 3：亮色主题对比度（对应 SET-10）

1. 左侧「设置」→ 外观 → 主题选“亮色（试验）”。
2. 目视检查：画布、左侧工具栏、MD 面板、右侧信息栏、节点信息面板、设置面板、TodoList、文件选择器（打开文件）、快捷键面板、确认弹窗、元数据框——背景为浅色，文字为深色，边框为深灰；**节点之间的连接线**为深灰细线，主线为深红色，在浅色背景上清晰可见；开启“网格背景”（显示 → 网格背景）后为深色细网格。
3. 选中节点、改 Type/Status/Priority 后看下拉与选中框、按钮高亮是否清晰。
4. 切回“深色”，确认与修改前完全一致（无浅色残留）。
5. Table / Prompt 子页面仍为深色（预期，不在本次范围）。

### 步骤 4：新建节点默认 Type/Priority（对应 SET-11）

1. 行为 → 新建节点默认 Type 下拉包含“跟随父节点（默认）/R/F/P”；Priority 下拉包含“跟随父节点（默认）/1-5”。
2. 选 Type = P、Priority = 3️⃣，新建一个**子节点**（父节点为 R 或 F）：新节点应为 P / 3️⃣（此前会继承 F）。
3. 改回“跟随父节点”：新节点继承父节点；新建根节点（无父节点）时为 R / 2️⃣。
4. 删除测试节点（不保存测试数据到真实 todo；如需保存请用 `./tmp/` 下的临时工作目录：`MD2MIND_WORK_DIR=./tmp/fix4-work node server.js`）。

### 步骤 5：Table 视图表头颜色

1. 工具栏打开 Table 视图（iframe），表头所有列（包括 ID 列之前的列）均为深灰底、白色加粗标题，悬停被截断标题仍有提示。
2. 表头筛选输入框为白底黑字，可正常输入。
3. 点击排序、刷新按钮，表头样式不变化。

### 步骤 6：日志路径、开关与内容（LOG-01～LOG-06）

| 用例 | 操作 | 预期 |
|---|---|---|
| LOG-01 | 设置 → 诊断与日志，看“日志存放路径” | 显示 `目录：…/logs`、`服务端：…/logs/server.log`、`前端：…/logs/client.log`；点“复制日志目录”出现 Toast；在 Finder 打开该目录能看到 `server.log`（`client.log` 在产生前端事件后出现） |
| LOG-02 | 点“查看 server.log（最近 200 行）” | 弹窗显示最近 200 行 JSON Lines；保存一次文件后点“刷新”出现 `POST /api/todo/save` info 行；Esc/点遮罩/关闭可关 |
| LOG-03 | 制造一次保存失败（如对坏格式文件点保存，或停掉 `node server.js` 后点保存） | 查看 client.log 出现 error 级“保存失败…”行；只含文件名/摘要，无节点正文 |
| LOG-04 | Builder（Prompt → Optimization → Builder-md/json）生成 journal | client.log 出现 `Builder journal 追加`；保存的 todo 文件 journal 数组引用生成的文件名 |
| LOG-05 | 设置中修改字体、主题、默认 Type | client.log 出现 `设置变更：md_…` |
| LOG-06 | Console 执行 `setTimeout(function(){ throw new Error('logtest') })` | client.log 出现“未捕获异常：logtest”；Console 红字属浏览器行为，不算本项目缺陷 |
| LOG-07 | 勾选“调试日志”后保存一次，再取消勾选保存一次 | 勾选时 server.log 有 debug 级请求行（如 `GET /api/todo/files`），取消后只有 info/warn/error；`cat config.json` 中 `debugLog` 正确；重启 `node server.js` 后保持 |
| LOG-08 | 终端执行 `tail -n 5 logs/server.log`、`tail -n 5 logs/client.log` | 每行是合法 JSON（可用 `node -e "require('fs').readFileSync('logs/server.log','utf8').trim().split('\n').forEach(l=>JSON.parse(l))"` 校验） |

### 步骤 7：清理测试产物（可选）

```bash
rm -rf ./tmp/fix4-work ./logs/*.log.*
```

（`logs/` 已 gitignore，可保留便于后续排查；真实数据备份在 `./tmp/fix4-backup/`，确认无误后可删。）

## 3. 回滚方式

改动文件：`index.html`、`server.js`、`styles/main.css`、`styles/light-theme.css`、`table-viewer.html`、`test/server.test.js`、`.vscodeignore`、`scripts/build-obsidian.js`、`vite.config.mjs`、README/README-Config/AGENTS/用户清单/审查总览。旧版 `light-theme.css`（6C 初版）已备份为 `tmp/light-theme.old.css`，可复制回 `styles/light-theme.css` 回滚亮色主题；`logs/` 为运行时目录，删除不影响功能。

## 4. 状态记录

| 日期 | 事项 | 状态 |
|---|---|---|
| 2026-12-17 23:31 | 用户确认 D 阶段前置检查（SM-01～SM-12）全部通过 | 已确认 |
| 2026-12-17 23:45 | 4 项修正编码完成（Windows 侧 esprima 复检） | 待 Mac 验证（步骤 1～7） |
| 2026-12-17 | `npm test` 74 项、目视与 LOG 用例 | 待 Mac 执行，未宣称通过 |
