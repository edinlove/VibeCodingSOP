# VCSOP D 阶段前置检查清单

日期：2026-12-17 22:27。用途：D 阶段（F1A：ES modules + Vite；F2A：全部页面模块化）开始前的依赖核对与快速冒烟测试。**C5 以本清单代替**：全部通过后才开始 D1；未运行项不标为通过。D 阶段拆分过程中不改交互逻辑，D5 再做全量回归。

> 2026-12-17 23:31 用户确认本清单（SM-01～SM-12）全部通过。随后修正 4 项（亮色对比度、默认 Type、Table 表头、日志方案 A），见 [设置与日志整改验证](./VCSOP-设置与日志整改验证.md)；该修正须 Mac 复测后，D1 才可开始（`npm test` 预期 75 项）。Table 视图只读与配色、点击行不选中也须一并复测，见 [Table 视图只读与配色整改](./VCSOP-Table视图只读与配色整改.md) TBL-00～07。

> 2026-12-18 00:52 更新：用户确认 4 项修正与 Table 只读/点击行不选中全部通过后，D1+D2（批次 1）编码已完成，Mac 验证步骤与用例见 [VCSOP-D1D2主页面模块化验证](./VCSOP-D1D2主页面模块化验证.md)。批次 2（D3+D4+D5）在批次 1 通过后开始；本清单的 SM 用例继续作为 D5 回归基线。
执行环境：Mac（`/Users/ed/Documents/edwin/Paucode/VibeCodingSOP`，Node v24.21.0、npm 11.19.0）。日志一律写项目根 `./tmp/`，不写系统 `/tmp`。测试前停掉正在运行的插件服务；不要用真实 todo/prompt 当测试数据，需要时复制到 `./tmp/`。

## 1. D 阶段依赖的既有模块

D1～D5 只重构**前端结构与构建方式**，不改数据格式、不改服务端行为。下列既有模块是重构必须原样保留的契约，重构后 D5 逐项复测：

| # | 依赖模块（阶段） | D 中用在哪 | 必须保持的契约 | 冒烟用例 |
|---|---|---|---|---|
| 1 | `js/parser.js` 格式 v2（C1）：`parseDocument`/`serializeDocument`/`validateNodeV2`/`normalizeNodeV2`/`addJournal`/`scanMetadataBlocks` | D1 包成 `core/format`；D2 的解析/导出/MD 面板 | 文件格式不变；函数行为不变；`npm test` 75 项保持通过（D1 才把 UMD 经典脚本改为 ES module） | SM-01、SM-02 |
| 2 | 节点字段唯一真源与同步（B6）：`refreshNodeViews`、`applyFieldToNode`、`applyPanelField`、`resolveTextareaOwner` | D1 `state/`；D2 `render/`、`events/`、`panels/` | 画布标题编辑不回写文本节点（光标不跳行首、输入法不打断）；右侧 Title / 画布 / 元数据 JSON 同步；TodoList 由节点字段派生 | SM-03、SM-04 |
| 3 | 暂存（1B：固定端口 5501 + localStorage，uuid 作键）、撤销/重做、UI 整改 1～5（正文默认折叠、↶/↷ 按钮、Ctrl+ 组合键移除、meta 去 tags） | D1 `state/`（撤销栈）；D2 `events/`、`panels/`、`modals/` | 暂存关闭插件后仍在、节点增删不串；撤销/重做按钮可用；正文默认折叠；tags 不再写出 | SM-03、SM-04、SM-05、SM-08 |
| 4 | 备份与恢复（A3/A4）：`/api/todo/backups`、`/api/todo/restore`，`maxBackups` 按文件保留、内容未变不重复备份 | D1 `api/`；D2 设置面板“备份恢复” | 恢复前先自动备份；接口与返回格式不变 | SM-06、SM-07 |
| 5 | 服务端接口与缓存（A1～A5、B3、B4、C2）：`/api/todo/*`、`/api/prompt/*`、`/api/config`、`/api/config/debug`；索引缓存；ETag/304/gzip；无任何 prod 接口 | D1 `api/`；D4 静态资源缓存与 `dist/` 加载 | API 响应格式不变；静态资源仍带 ETag/`Cache-Control: no-cache`；prod 地址保持 404 | SM-07 |
| 6 | iframe 懒加载、Tabulator 本地优先（B5）；Prompt 消息链 `SELECTED_NODES_DATA`/`REQUEST_NODES`/`RELOAD_TEMPLATES`/`UPDATE_JOURNAL`/`TEMPLATE_LIBRARY_UPDATED` | D3 `api/messaging.js`；D4 构建入口 | 首次点击才加载 iframe；已加载不重载；消息类型与格式不变；Tabulator 本地失败回退 CDN | SM-08、SM-09 |
| 7 | 设置面板 6C（2026-12-17）：localStorage 键 `md_*`、`readSetting/writeSetting`、`window.vcsopLayout`、`styles/light-theme.css`、`body.vcsop-font-12/14`、`body.vcsop-light` | D1 `state/settings`；D2 面板；D4 Vite 复制 styles | 默认值不变（13px、深色、130/60/16、正文折叠、Ctrl 多选开）；设置只在 localStorage | SM-10 |
| 8 | 迁移工具（B1/B2）`scripts/vcsop-data.js` | 不在 D 改动范围；作为回归门槛（`npm test` 19 项） | export/verify/doctor 行为不变 | SM-01、SM-12 |
| 9 | Vite 环境（package.json、`vite.config.mjs`、package-lock） | D4 构建 | `npm run build` 现在能构建五页到 `dist/`（静态目录复制）；D4 改为按模块处理 | SM-11 |
| 10 | 三宿主加载：`extension.js`、`obsidian/main.js`、`server.js` 静态服务（`startServer(port, workDir)`） | D4 验证 | 插件仍能启动服务并嵌入 iframe；构建脚本仍能产出 vsix 与 obsidian-dist | SM-11 |

## 2. 快速冒烟用例（约 15 分钟）

判定：每项“通过/失败”，失败请附截图、Console 报错与日志路径。时间紧可只做**最小集**：SM-01、SM-03、SM-07、SM-11。

### SM-01 基线自动测试（必做，约 2 分钟）

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
node --check js/parser.js && node --check test/parser.test.js && node --check server.js && node --check test/server.test.js && echo "syntax ok"
set -o pipefail; npm test 2>&1 | tee ./tmp/pre-d-test.log; rc=$?; echo "test exit: $rc"; set +o pipefail
```

预期：`syntax ok`；71 项全部通过（parser 30、server 22、vcsop-data 19）；`test exit: 0`。失败则 D 不开始。

### SM-02 格式 v2 往返（parser 契约）

新建文件 → 添加 2 个节点 → 保存 → 关闭再打开。用编辑器查看 `todo/<文件名>.md`：首行是 `# 标题`；后面是 ` ```vcsop ` JSON 块，含 `"schema": 2` 与 `uuid`；**没有 `tags`**；正文在 JSON 块之后。重新打开文件，节点树、Type/Priority/Status/正文正确。

### SM-03 节点同步（B6 契约）

a) 画布标题末尾输入中文（如“节点A测试”）：光标始终在末尾，不跳到行首，输入法不被打断；
b) 右侧 Title 改为“X”：画布标题与节点元数据 JSON 的 title 同步；
c) Type 由 R 改为 P：元数据文本前缀由 requirement 变为 prompt，JSON `meta.type` 同步；
d) 节点 Status 改为进行中：TodoList 切到“进行中”tab 立即出现，无需来回切换。

### SM-04 正文与只读元数据

正文模块默认折叠；展开后在右侧正文 textarea 输入多行，画布标题不变；保存后重新打开，正文仍在。节点元数据 textarea 只读（尝试输入无变化）。三个元数据 textarea 聚焦时切换节点，旧文本不会写到新节点。

### SM-05 暂存、撤销/重做

改一个节点 → 点暂存 → 刷新页面（仍访问 5501）→ 重新打开该文件，暂存内容恢复。画布右下角 ↶ 撤销、↷ 重做生效。按 Ctrl+S、Ctrl+O、Ctrl+Z、Ctrl+= 均不触发页面功能（浏览器默认行为保留）。

### SM-06 备份与恢复

打开文件，修改并保存 3 次（每次改不同字段）→ 设置 → 备份恢复：刷新后下拉有备份 → 选旧备份 → 恢复：先自动备份当前内容再覆盖，画布与 MD 面板刷新为新内容。

### SM-07 服务端 API 契约（约 2 分钟）

```bash
node server.js 2>&1 | tee ./tmp/pre-d-server.log
# 另开终端：
curl -s -o /dev/null -w 'files: %{http_code}
' http://localhost:5501/api/todo/files
curl -s http://localhost:5501/api/config; echo
curl -sI http://localhost:5501/styles/main.css | grep -Ei 'ETag|Last-Modified|Cache-Control'
curl -sI -H 'Accept-Encoding: gzip' http://localhost:5501/styles/main.css | grep -Ei 'Content-Encoding|Vary'
curl -s 'http://localhost:5501/api/prompt/historylog?limit=5' | head -c 300; echo
curl -s -X POST -H 'Content-Type: application/json' -d '{"debugLog":false}' http://localhost:5501/api/config/debug; echo
for p in files-prod read-prod save-prod archive-prod; do printf "%s: " $p; curl -s -o /dev/null -w '%{http_code}
' "http://localhost:5501/api/todo/$p"; done
```

预期：files 200；`/api/config` 含 `workDir/localTodoDir/maxBackups/debugLog/logLevel`，无 `isProd/prodTodoDir`；静态文件有 `ETag`、`Last-Modified`、`Cache-Control: no-cache`，带 gzip 时 `Content-Encoding: gzip` 与 `Vary: Accept-Encoding`；historylog 返回 JSON；debug 返回 `{"success":true,...}`；4 个 prod 地址均 404。

### SM-08 Table 视图（B5 + UI 整改）

主页面首次点“Table”按钮才加载 `table-viewer.html`（Network 中此时才出现请求，再次点击不重复请求）。白底输入框/下拉框为黑色文字，单元格对比度清晰。窗口调窄使表头文字被截断，鼠标悬停出现完整标题，移开立即消失。

### SM-09 Prompt 页面（B5/D3 消息链）

Optimization：类型/标签/搜索筛选直接列出结果；Builder-md 生成 `.md`、Builder-json 生成 `.json`（不是 `.json.md`）；生成后节点元数据 journal 出现引用。Library：分组计数正确（格式化输出 1、开发实施 3）；给模板加“常用”标签后切回 Optimization，“常用模板”立即出现；去掉后消失（无需重启服务）。

### SM-10 设置面板 6C（D1/D2 要接管的配置面）

设置七组齐全；默认 13px、深色、130/60/16、正文折叠、Ctrl 多选开；改字体 14 + 节点宽度 150 → 立即生效，刷新保留 → 改回 13/130。Ctrl+点击两个节点多选，关闭开关后只单选，重新勾选恢复。诊断勾选后 `cat config.json` 为 `{"debugLog": true}`，取消恢复 false。

### SM-11 构建与打包（D4 依赖）

```bash
set -o pipefail
npm run build 2>&1 | tee ./tmp/pre-d-vite.log; echo "vite exit: $?"
ls dist | head
npm run build:vscode 2>&1 | tail -3
npm run build:obsidian 2>&1 | tail -3
unzip -l release/*.vsix | grep -c 'dist/' || echo "vsix 不含 dist（D4 前正常）"
```

预期：`vite exit: 0`；`dist` 含 index.html、prompt-library/optimization/historylog、table-viewer 与 assets/styles/js；两个插件构建退出码 0；vsix 目前不含 dist（D4 才接入）。

### SM-12 迁移工具冒烟（B1/B2）

```bash
mkdir -p ./tmp/pre-d-work
cp -R todo ./tmp/pre-d-work/todo; cp -R prompt ./tmp/pre-d-work/prompt
node scripts/vcsop-data.js export --work-dir ./tmp/pre-d-work --out ./tmp/pre-d-export.zip; echo "export exit: $?"
node scripts/vcsop-data.js verify ./tmp/pre-d-export.zip; echo "verify exit: $?"
node scripts/vcsop-data.js doctor --work-dir ./tmp/pre-d-work; echo "doctor exit: $?"
```

预期：export 0、verify 0；doctor 有 JSON 报告（ok 只取决于 error；若因测试项目里的旧版 v1 文件报 error，把报告贴给我，不算失败）。**不修改真实 todo/prompt。**

## 3. 反馈格式

```
SM-01：通过 / 失败（附 test exit 与失败测试名）
SM-02：...
...
另附：./tmp/pre-d-test.log、./tmp/pre-d-server.log、./tmp/pre-d-vite.log（如有）
```

## 4. 通过后 D 阶段的顺序

D1（core/api/state/utils，parser 改为 ES module）→ D2（index.html 拆分）→ D3（其他页面）→ D4（Vite 多入口构建 + 三宿主）→ D5（全量回归）。每个子阶段完成后请你按对应清单复测，再进入下一个；D 阶段不提交 Git、不发布，C6 由你自行执行。
