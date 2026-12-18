# VCSOP D1+D2 主页面模块化验证清单

日期：2026-12-18。对应方案：F1A（ES modules + Vite，不用框架）+ F2A（全部页面统一模块化）。本清单只覆盖**批次 1：D1（core 共享层）+ D2（index.html 拆分）**；批次 2（D3 其余 4 页、D4 构建与三宿主、D5 全量回归）在批次 1 通过后再开始。

执行环境：Mac（`/Users/ed/Documents/edwin/Paucode/VibeCodingSOP`，Node v24.21.0、npm 11.19.0）。日志与临时产物只写项目根 `./tmp/`，不写系统 `/tmp`。测试前停止正在运行的插件服务，不要用真实 `todo/`、`prompt/` 当测试数据。

**状态声明：本批次代码在 Windows 侧生成，只做了静态检查（esprima 解析、导入导出解析、未声明名字、id 引用、加载期 TDZ 模拟），没有运行 `node --check`、`npm test` 和浏览器；下列用例全部为“待验证”，不标为通过。** 静态检查结果见第 6 节。

## 1. 为什么拆成两批

D 阶段一次整体开发，会把“主页面拆分”“其余 4 页拆分”“Vite 构建与三宿主打包”“全量回归”放在同一轮，约 25 个新文件同时改动。一旦页面白屏或功能失效，很难判断是模块拆分、构建还是打包脚本的问题，验证轮次反而增加。因此分两批：

| 批次 | 内容 | 改动面 | 用户验证轮次 |
|---|---|---|---|
| 批次 1（本清单） | D1 core 层 + D2 index.html 拆分（`src/` 19 个页面模块 + 9 个 core 文件） | 主页面 + 新增 src/ + 构建脚本一行 | 1 次（本清单） |
| 批次 2 | D3 其余 4 页拆分、D4 Vite 构建与三宿主接入、D5 全量回归 | 其余 4 页、构建配置、打包脚本 | 1 次 |

批间约定：批次 1 不改变数据格式、服务端行为、交互逻辑；批次 2 不重新拆主页面。

## 2. 批次 1 改了什么

| 文件/目录 | 变化 |
|---|---|
| `index.html` | 删除 `js/config.js`、`js/utils.js`、`js/toc.js` 三个 script 标签与整段内联脚本（原 749–7170 行）；改为 `<script src="js/parser.js"></script>` + `<script type="module" src="./src/pages/main/index.js"></script>`。删除父页面无用的 Tabulator CDN 的 CSS/JS 两行（父页面不使用 Tabulator，iframe 自己本地优先加载，删除后不依赖外网） |
| `src/core/` | `config.js`（CONFIG 常量）、`utils.js`（now/deepClone/generateUUID/escapeHtml）、`toc.js`（generateToc）、`format.js`（VCSOPParser 适配层，读取 `globalThis.VCSOPParser`）、`api/client.js`（fetchWithRetry）、`logger.js`（clientLog）、`ui/toast.js`（showToastMsg）、`ui/confirm.js`（showConfirm）、`store.js`（createStore，供批次 2 用） |
| `src/pages/main/` | 19 个模块：state、storage、tree、history、layout、selection、panel、nodeops、md、files、table、logs、todolist、prompt、modals、settings、init、index、shortcuts。按原内联脚本的行号顺序拆分，函数体保持原逻辑 |
| `scripts/build-obsidian.js` | `dirsToCopy` 增加 `{ src: 'src', dst: 'src' }`，Obsidian 发布包才会带前端模块 |
| `styles/main.css`、5 个 HTML、`server.js`、`test/server.test.js` | 离线化修复：删除 Google Fonts `@import`；本地 favicon；`/favicon.ico` 映射；新增 1 项测试 |
| `src/core/logger.js`、`src/core/api/client.js`、`src/pages/main/storage.js`、`src/pages/main/files.js` | 服务未运行降噪（2026-12-18 09:45）：fetch 网络层失败（`TypeError`）不再重试 3 次；保存失败提示“服务未运行或已停止，请重新启动 node server.js 后重试”；离线（`navigator.onLine === false`）或服务已停止时，`clientLog` 不再发 `/api/log`，成功请求后自动复位 |
| 未改 | `server.js`、`js/parser.js`、`test/*`、`extension.js`、`obsidian/main.js`、Vite 配置、数据格式 |

设计要点：

1. **共享状态 `S`**：原 IIFE 闭包中的 132 个顶层 `var` 统一挂到 `state.js` 导出的 `S` 对象，引用处改为 `S.xxx`（工具做了 977 处作用域感知重命名，局部同名参数 `data`、`fileName` 等保留原样）。这样避免拆模块时大量跨文件 `let` 导入，减少循环依赖的 TDZ 风险。
2. **模块间函数互相调用**：各模块顶层只有函数声明、`import` 和少量 `addEventListener` 注册，没有模块级可执行初始化；函数声明在模块实例化时即提升，循环导入（约 30 组）不会访问未初始化的绑定。
3. **state.js 是叶子模块**：修复了生成过程中的一个加载期循环——原写法 `state.js` 引用 `settings.js` 的 `applyFontSize/applyTheme/applyLayoutFromSettings`，而 `settings.js` 的依赖链（logs/md/files 等）在顶层读取 `S`，会形成“`state→settings→logs→state`”并读取尚未初始化的 `S`（TDZ 报错，页面白屏）。现在 `state.js` 不导入任何页面模块，`S.SETTINGS_SELECTS` 的 `apply` 先置 `null`，由 `settings.js` 在模块求值末尾挂接函数引用。模拟求值顺序检查通过（第 6 节）。
4. **script 加载顺序**：`js/parser.js` 是经典脚本，先执行；`marked.min.js` 是 `defer`，模块脚本默认也是 `defer`，按文档顺序先于模块执行；因此 `core/format.js` 读到 `globalThis.VCSOPParser` 时已挂载。
5. **原全局 id 变量**：`todolistSearchBar` 等 7 个元素在原代码里靠浏览器“id 即全局变量”访问，新代码在 `todolist.js` 顶部用 `document.getElementById` 取值。
6. **行为修正（2 处，需回归关注）**：
   - `closeModalWithConfirm` 原来调用不存在的 `showConfirm`，有节点弹窗存在未保存修改时可能 `ReferenceError`；现在由 `core/ui/confirm.js` 提供，使用浏览器原生 `confirm()`。
   - `escapeHtml` 统一用原 index.html 版本（只转义 `& < >`），不沿用 `js/utils.js` 的“还转义引号”版本，避免提示文本出现 `&quot;`。
7. **`js/config.js`、`js/utils.js`、`js/toc.js` 文件仍在**，但页面不再加载；`js/config.js` 仅作参数参考，后续批次统一清理。

## 3. Mac 验证步骤（请按顺序执行）

### 步骤 0：准备（约 2 分钟）

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
mkdir -p ./tmp/d2/work
cp -R todo prompt ./tmp/d2/work/ 2>/dev/null
cp index.html ./tmp/d2/index.html.bak
git status --short
```

确认 Obsidian / VS Code 插件服务已停止（或端口 5501 空闲：`lsof -i :5501` 无输出）。下面的浏览器测试使用 `./tmp/d2/work` 作为工作目录，**不会写入真实 `todo/`、`prompt/`**。

### 步骤 1：语法检查（约 2 分钟）

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
fail=0
for f in $(find src -name '*.js' -type f | sort); do
  node --input-type=module --check < "$f" 2> ./tmp/d2/syntax.err || { echo "FAIL $f"; cat ./tmp/d2/syntax.err; fail=1; }
done
node --check js/parser.js && node --check server.js && node --check scripts/build-obsidian.js && echo "syntax ok (parser/server/build-obsidian)"
echo "module syntax fail=$fail"
```

说明：项目 `package.json` 没有 `"type": "module"`，`node --check src/xxx.js` 会按 CommonJS 解析并报 `import` 语法错误，所以必须用 `--input-type=module --check < 文件`（从标准输入按 ESM 检查）。

预期：没有 `FAIL` 行，`module syntax fail=0`，`syntax ok (parser/server/build-obsidian)`。

### 步骤 2：自动测试（约 1 分钟）

```bash
set -o pipefail; npm test 2>&1 | tee ./tmp/d2/npm-test.log; rc=$?; echo "test exit: $rc"; set +o pipefail
```

预期：`pass 75`（parser 30、server 26、vcsop-data 19；含离线修复新增的 favicon/字体用例），`fail 0`，`test exit: 0`。本批次解析器未改；服务端只新增 `/favicon.ico` 映射；测试新增 1 项离线用例，其余结果应与 D 前置检查时一致。

### 步骤 3：启动服务并打开主页面（约 1 分钟）

```bash
MD2MIND_WORK_DIR=./tmp/d2/work node server.js
```

先确认服务确实在运行（服务停止时浏览器任何请求都会 `ERR_CONNECTION_REFUSED`，这不是代码缺陷）：

```bash
curl -s -o /dev/null -w "favicon: %{http_code}\n" http://localhost:5501/favicon.ico   # 预期 200
curl -s http://localhost:5501/api/config | head -c 200; echo                            # 预期返回 workDir/logDir
```

浏览器打开 `http://localhost:5501/index.html`，按 `Cmd+Shift+R` 硬刷新。打开开发者工具 Console 与 Network，确认：

- Console 没有本项目相关的红色报错（`zotero.js`、`content.js`、React DevTools 等扩展报错忽略）；
- Network 中 `src/pages/main/*.js`、`src/core/*.js`、`js/parser.js`、`styles/*.css` 全部 200，没有 404；
- 页面能渲染出思维导图根节点（“Paulo”），左侧工具栏、右侧信息栏正常。

### 步骤 4：功能回归用例（约 20 到 30 分钟）

每项结果填“通过 / 失败”；失败请附截图、Console 报错，以及 `./tmp/d2/npm-test.log` 或浏览器 Console 中本项目报错的前 10 行。

| 编号 | 模块 | 操作 | 预期 |
|---|---|---|---|
| D2-00 | 加载 | 步骤 3，做两次：一次联网，一次**真离线**（关闭 Mac 的 Wi-Fi/以太网；**不要**勾开发者工具 Network 里的 Offline，它会连 localhost 一起拦截） | Console 无本项目报错，**没有** `fonts.gstatic.cn` / `fonts.googleapis` / `unpkg` 请求；`/favicon.ico` 返回 200 而非 404；无白屏；离线时首次加载应在约 2 秒内完成（不再转圈 10 秒以上） |
| D2-01 | 节点创建 | 新建文件 → 点击“添加子节点” | 新节点出现在画布，布局正常，右侧面板显示该节点 |
| D2-02 | B6 光标 | 双击画布节点标题，在末尾输入中文（如“节点A测试”） | 光标始终在末尾，不跳到行首，中文输入法不被打断；右侧 Title、元数据同步更新 |
| D2-03 | 回车 | 节点标题编辑中按 Enter | 结束编辑，**不新增兄弟节点** |
| D2-04 | 字段同步 | 右侧面板改 Title、Type（R→P）、Priority、Status、Module | 画布标题、三个元数据 textarea、TodoList 对应 tab 立即同步（元数据前缀 requirement→prompt） |
| D2-05 | 元数据只读 | 点击三个元数据 textarea 尝试输入；聚焦后切换节点 | 输入无变化；旧文本不会写到新节点 |
| D2-06 | 正文模块 | 打开页面：右侧“正文（Markdown）”应默认展开（设置→显示→正文默认展开为开）；输入框上方信息行显示当前节点 Title/Type/Status/Priority/Module；点击画布空白处取消选中；选中节点后输入多行 → 点标题栏保存图标 → 重新打开；点“节点元数据”标题栏最右侧的折叠图标 | 默认展开（若之前手动折叠过，以折叠按钮状态为准）；信息行为只读，Title 过长截断加 `…` 且悬停可看完整；未选中节点时信息行红色“未选中节点…”，textarea 只读、清空，点保存只提示不写文件；选中节点后 Title/字段变化，信息行同步；保存后 Toast 提示“已保存”，`.bak/` 新增备份，正文重开仍在，回车只换行；元数据折叠后只留标题栏、再点展开恢复，折叠按钮在复制/暂存/展开节点信息图标右侧 |
| D2-07 | 画布操作 | 拖拽节点、框选、滚轮缩放、平移、对齐布局、变宽布局 | 与原版一致，连线正常，节点不重叠、不丢失 |
| D2-08 | 撤销/重做 | 改节点后点右下角 ↶、↷ | 正确撤销/重做；按 Ctrl+S、Ctrl+O、Ctrl+Z、Ctrl+= 不触发页面功能 |
| D2-09 | 文件与暂存 | 打开 `tmp/d2/work/todo` 中文件 → 改一个节点 → 点“暂存” → 刷新页面 → 重新打开该文件 | 暂存内容恢复；节点增删后不串到别的节点 |
| D2-10 | 保存与备份 | 保存文件；查看 `./tmp/d2/work/todo/.bak/` | 文件保存成功；`.bak/` 新增一份备份；备份恢复列表可刷新 |
| D2-11 | MD 面板 | 打开 Markdown 面板：预览、目录、日志 tab；检查没有“编辑”tab | 预览与目录正确；日志列表可刷新；无编辑 tab、textarea 不显示；预览中每个节点下方显示其 body（见 D2-06f） |
| D2-12 | TodoList | 打开 TodoList：主线任务/正在进行/延迟任务/进行中 tab，排序、筛选、搜索、分组折叠 | 数据与节点一致；修改节点 Status 后对应 tab 立即刷新 |
| D2-13 | Table 视图 | 打开 Table 视图 | 只读，深色底亮色文字，无编辑框；点击行不选中；表头截断时悬停显示完整标题；节点数据变化自动同步（300ms 防抖），筛选/滚动/选中保留 |
| D2-14 | Prompt 集成 | 打开 Prompt 面板，切换 Optimization / Library / History Log | iframe 首次点击才加载；Optimization 的“常用模板”与 Library 标签同步；Builder-md / Builder-json 生成文件，journal 引用为实际文件名（`.json` 不变成 `.json.md`） |
| D2-15 | 设置面板 | 打开设置：字号、主题（亮色/深色）、节点宽度/间距、新建节点默认 Type/Priority、调试日志开关 | 字号/主题/布局立即生效；亮色主题文字、连线、边框对比度足够；默认 Type 新建节点时生效；日志开关后显示 `server.log`、`client.log` 路径 |
| D2-06b | 正文快捷键 | 设置→快捷键选 `Shift+Enter`（默认）→ 光标放进正文框，输入文字，按 `Shift+Enter`；再改为 `Cmd+Enter` 测一次；改为“关闭”再测；在输入法选字中按该组合 | 前两者保存并 Toast“已保存”、`.bak/` 新增备份；普通 `Enter` 只换行；选字中不触发；关闭后不触发；保存后正文与文件一致 |
| D2-06c | 画布快捷键 | 选中中间子节点：`Alt+↑` / `Alt+↓` 排序；`Alt+C` 折叠/展开；`Alt+←` 跳父节点；`Alt+→` 跳第一个子节点；`F2` 编辑标题（输入中文，回车结束）；`Alt+Shift+E/C` 全部展开/折叠；设置→快捷键 把“保存文件”改成 `Cmd+S` 开启后按 `Cmd+S`；在 Title/Module/正文框内按上述组合；设置面板打开时按 `F2` | 排序与相邻兄弟交换、uuid/字段/正文不变、连线正常、`Cmd+Z` 可撤销；折叠/展开与鼠标点击一致；跳转后右侧面板与 TodoList 同步；F2 全选标题、光标不跳行首、回车只结束编辑（B6 不回退）；`Cmd+S` 保存并 Toast，关闭时无反应；输入框内与设置面板打开时不触发；页面无报错。**Mac**：Option 即 Alt，`Option+↑/↓/←/→/C/Shift+E/Shift+C` 与上表一致生效（按物理键位匹配），设置与快捷键面板显示为 Option；`F2` 需 `Fn+F2` |
| D2-06d | 正文扩展编辑弹窗（2026-12-18 全屏改版） | 选中节点 → 正文标题栏点“扩展编辑”（位于保存按钮右侧）→ 输入多行含 `# 标题`、列表、`~~删除线~~`、`++下划线++`；点目录 tab；点目录条目；点保存；改内容后 `Esc`/点 × /点遮罩；未选中节点时点“扩展编辑” | 弹窗全屏（100vw×100vh），头部图标 tab：编辑/预览/目录/保存；点“编辑”隐藏编辑区（预览占满全宽）、再点恢复；点“预览”隐藏预览区（编辑占满）；两者不能同时隐藏（隐藏最后一个时自动恢复另一个）；打开弹窗时两者都可见；左侧编辑、右侧实时预览（150ms 内），`++下划线++` 渲染为下划线；目录 tab 切换显示/隐藏目录，点条目滚动；保存图标 Toast“已保存”、`.bak/` 新增备份；有未保存修改时三种关闭都确认；标题栏“扩展编辑信息 — 正文：节点标题”；未选中只提示不打开；页面无报错 |
| D2-06e | 扩展编辑按钮与弹窗 | 鼠标依次悬停 Title 右侧、Module 右侧、节点元数据标题栏、正文标题栏的扩展编辑图标；点 Title 的按钮；点 Module 的按钮；点节点元数据按钮 | 悬停提示“扩展编辑”（样式与保存按钮一致）；Title 弹窗“扩展编辑信息 — Title”显示该节点完整 Title（长文本换行，空时“（空）”），不再空白；Module 同理；节点元数据弹窗显示格式化 JSON（只读，无编辑/目录/暂存）；未选中节点时 Title/Module/正文提示先选中 |
| D2-06f | MD 预览 body 内嵌与链接 | 打开 Markdown 面板：构造节点 A（二级，body 含 `# 一级标题`、`## 二级标题`、`**粗**`、`++下划线++`、`<u>u</u>`、`<span style="color:red">红</span>`、`<!-- 注释 -->`、```` ``` ```` 代码块内的 `# x`）；点目录条目；在右侧正文框改 body 后等 0.5 秒；预览里放 `[链接](https://example.com)` | 每个节点下：可折叠 JSON 元数据 + body；A 的 body 一级标题渲染为三级、二级为四级（目录同步），代码块内 `# x` 不渲染也不入目录；粗体、删除线、`++`/`<u>` 下划线、红色 span、注释原样保留（注释不显示）；目录可点击跳转；改 body 后预览 300ms 内更新；点链接在新标签页打开，页面本身不跳转 |
| D2-06g | 快捷设置字段（2026-12-18，方案 A） | 选中节点：`Option+T` 三次（Type R→F→P→R）、`Option+M` 两次（Mainline）、`Option+P` 六次（Priority 5→4→3→2→1→5）、`Option+Shift+S` 六次（Status）；框选两个节点后分别按上述键；不选中节点按键；焦点在 Title/Module/正文框内按键；按画布右下角 ↶ 撤销一次 | 右侧面板按钮高亮与元数据 JSON 同步；每次按键只变对应字段；Priority 起点 5，空值时取列表第一个；多选时两个节点各自循环并 Toast 显示“N 个节点”；无选中时只提示“请先选中一个节点”；输入框内不响应；一次 ↶ 还原本次修改（批量只记一次撤销）；TodoList、MD 预览、Table 同步更新；设置→快捷键出现“快捷设置”四项，Mac 显示 Option，可改为关闭/其他组合；与 Alt+S 保存不冲突 |
| D2-16 | 日志 | 设置面板“查看最近 200 行”；查看 `./tmp/d2/work/logs/` | `server.log`、`client.log` 有内容；弹窗可刷新；无节点正文写入日志 |
| D2-17 | 导出/导入 | 导出 MD，重新导入到新文件 | 节点树、Type/Priority/Status/正文一致；格式为 schema 2（首行 `# 标题` + ` ```vcsop ` JSON 块，无 `tags`） |

### 步骤 5：Obsidian / VS Code 打包检查（约 5 分钟，可选但建议）

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
npm run build:obsidian 2>&1 | tee ./tmp/d2/build-obsidian.log
ls release/vibecodingsop/src/pages/main | wc -l          # 预期 18
find release/vibecodingsop/src -name '*.js' | wc -l       # 预期 28（pages/main 19 + core 9）
grep -n 'src/pages/main/index.js' release/vibecodingsop/index.html
```

预期：构建成功；发布目录含 `src/`；`index.html` 引用模块入口。若时间允许，把 `release/vibecodingsop/` 复制到测试 Vault 的插件目录，打开插件视图（D2-00～D2-04 抽测即可）。VS Code 用 `npm run build:vscode` 生成 `.vsix`，`src/` 默认会被打进去（`.vscodeignore` 未排除），可抽测 D2-00、D2-01。

### 步骤 6：清理

```bash
# 浏览器测试结束，在运行 server.js 的终端按 Ctrl+C
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
rm -rf ./tmp/d2
git status --short
```

`./tmp/d2/` 为测试专用，删除不影响真实数据。`git status --short` 中应有：`index.html` 修改、`src/` 新增、`scripts/build-obsidian.js` 修改、`VCSOP-D1D2主页面模块化验证.md` 新增、README/AGENTS 等文档修改（如由 Windows 侧同步）。不要提交 Git。

## 4. 通过判定

D2-00～D2-17 全部“通过”，步骤 1、2 无失败，Obsidian 构建检查通过（步骤 5），即判定批次 1 通过。任一项失败：附截图、Console 报错、`./tmp/d2/npm-test.log`，告知“哪一项、什么现象”；我会只修该项，不重做整个批次。

## 5. 已知差异与风险（请重点看）

| 项 | 说明 | 回归用例 |
|---|---|---|
| `showConfirm` 改为原生 `confirm` | 原代码调用未定义函数，弹窗确认场景可能报错；现在为浏览器原生确认框（样式为系统默认，非页面弹窗） | D2-14 关闭 Prompt 面板、D2-09 打开有暂存文件时 |
| 正文保存按钮 | `#saveBodyBtn` 调用与工具栏相同的 `saveFile()`，保存前把输入框内容同步到当前节点；同步只作用于 `ownerId` 与当前选中节点一致的输入框 | D2-06、D2-09 |
| `escapeHtml` 只转义 `& < >` | 与主页面原实现一致；`js/utils.js` 的版本还转义引号，已不加载 | D2-11、D2-12 提示文本无 `&quot;` |
| 父页面删除 Tabulator CDN | 父页面不使用 Tabulator；iframe 内仍本地优先、回退 CDN。离线时 Table 视图的 iframe 依赖 `assets/vendor/tabulator.min.js` 是否存在 | D2-13；若 vendor 缺失，需联网或补文件（README 已说明） |
| 离线外网请求 | 主页面不再有外网请求；Table 视图本地优先；浏览器扩展的 `content.js`/`zotero.js` 外网请求忽略 | D2-00、D2-13 |
| 循环导入 | 约 30 组（函数级，加载期安全）；`state.js` 为叶子，`settings.js` 负责挂接设置项处理函数 | D2-00 |
| 画布快捷键 | `F2`、`Alt+方向键/字母`、`Mod+S` 等组合在 VSCode/Obsidian/浏览器可能被宿主占用（表现为无反应）；所有项可关闭/改键，`Mod+S` 默认关。`Alt+C` 与浏览器地址栏无冲突；`Alt+↑/↓` 在 Mac 上部分宿主可能滚动页面，实测后再定 | D2-06c |
| MD 面板编辑移除（2026-12-18） | 旧版验证清单中 C1-UI-12～14（在 MD 面板修复坏 JSON）已不适用；坏格式请在外部编辑器修复后重新打开。所有原先提示“请在 MD 面板修复格式”的 Toast 已改为“请在外部编辑器修复文件格式后重新打开” | C1-UI-12～14 |
| 链接新标签页 | `target=_blank` 在 VSCode/Obsidian 的 iframe 内是否生效取决于宿主（可能被拦截、打开系统浏览器或新窗口），Mac 实测为准；MD 面板内 `#` 锚点仍原地跳转 | D2-06f |
| body HTML 原样渲染 | `<u>`、`<span style>`、`<!-- -->` 不经转义，单机自用、无外部页面；不要把不可信 Markdown 文件放入 `todo/` | D2-06f |
| 正文弹窗 | 弹窗保存后若服务端返回错误（如服务未运行），Toast 显示失败，但弹窗的“未保存”标记会清除（保存请求为异步，弹窗只同步到“已提交”）；以 Toast 为准，修改仍保留在正文框 | D2-06d |
| 正文保存快捷键 | 组合键在宿主（VSCode / Obsidian / 浏览器）中可能被占用，表现为无反应；默认 `Shift+Enter`，可在设置→快捷键改为 `Cmd+Enter` 或关闭；画布（未编辑时）的 `Shift+Enter` 仍是“上方兄弟节点”，两个上下文互不影响 | D2-06b |
| 服务停止后的页面行为 | `node server.js` 停止后，已打开的页面仍会按自动保存/日志上报发请求（现在保存失败只提示一次“服务未运行或已停止”，不再重试 3 次；`client.log` 停止上报）。重启服务后刷新页面即可 | 步骤 3、D2-00 |
| 暂存/固定端口 5501 | 与其他实例冲突时服务启动失败并提示（1B 的既定代价）；测试时先停插件 | 步骤 0 |
| Vite 构建 | 本批次**不需要** `npm run build`；Vite 产物（dist）接入插件打包在 D4 做。若你顺手运行 `npm run build` 报错，记录即可，不判定本批次失败 | 无 |

## 6. Windows 侧静态检查记录（未替代 Mac 运行验证）

执行时间 2026-12-18 00:53–00:56，环境为 Windows + Python 3（esprima 4.0.1，ES2017 语法），工具与日志在 `./tmp/`：

| 检查 | 方法 | 结果 |
|---|---|---|
| 模块解析 | `tmp/check_esm.py`：esprima.parseModule 解析 `src/core/**/*.js` 与 `src/pages/main/*.js` | 28 个模块解析通过 |
| 导出/导入 | 同上：每个 import 的名字都能在目标模块的 export 中找到；无重复导出 | 230 个导出名，全部匹配，无缺失 |
| 未声明名字 | 同上：作用域分析后无未解析的自由名；无未重命名的状态引用 | 通过 |
| 导入路径 | `tmp/d2_check2.py`：相对路径解析到文件；DFS 统计循环 | 全部存在；循环 32 组（信息项，均为函数级） |
| id 引用 | 同上：`getElementById('x')` 与 index.html 的 id 对照 | 仅 `logViewer*` 6 个“缺失”，经查为 `showLogViewer()` 运行时动态创建，非缺陷 |
| 加载期 TDZ | `tmp/d2_tdz2.py`：按 ES 模块后序 DFS 模拟求值，检查顶层读取的导入绑定是否已初始化 | 通过（修复 state→settings 循环后） |
| 构建脚本 | 读取 `scripts/build-obsidian.js` 确认 `src` 已加入 `dirsToCopy` | 已修改，待 Mac `node --check` 确认 |
| 运行验证 | `node --check`、`npm test`、浏览器、Obsidian/VSCode 实机 | **未运行（Windows 无 Node）**，见步骤 1～5 |

## 7. 首次 Mac 复测（2026-12-18 08:46）反馈分析与处理

反馈文件：`tmp.txt`（DevTools Console/Network 导出）、`tmp.png`、`tmp2.png`。逐类说明：

| 现象 | 结论 | 处理 |
|---|---|---|
| `gator.volces.com/webid`、`/list` 预检请求 `ERR_INTERNET_DISCONNECTED`，调用栈 `content.js` | 浏览器扩展（字节系/火山翻译等）自身的外网请求，**不是项目代码** | 忽略；需要干净结果可在无痕窗口且禁用扩展测试 |
| `zotero.js`、React DevTools 提示 | 浏览器扩展 | 忽略 |
| `http://localhost:5501/favicon.ico` 404（请求时间 `Fri, 18 Dec 2026 00:46:17 GMT` = 北京时间 08:46） | 早于离线化修复（08:54 写入 `/favicon.ico` → `/assets/icon-logo.png`），复测用的是修复前文件 | 重启 `node server.js` 后硬刷新，按步骤 3 的 `curl` 确认 200 |
| `/api/todo/save`（fetch）、`/api/log`（ping）`ERR_CONNECTION_REFUSED` | `server.js` 已停止（终端 Ctrl+C 或关闭），页面里自动保存、日志上报仍在发请求；不是代码缺陷，但会产生 3 次重试和提示噪音 | 已降噪：网络层失败不再重试；提示“服务未运行或已停止，请重新启动 node server.js 后重试”；`client.log` 停止上报。重启服务后下一次成功请求自动恢复 |
| `index.html` 文档请求 `ERR_INTERNET_DISCONNECTED` / `(canceled)`，Initiator 为 `Other` | 在开发者工具 Network 面板勾选 **Offline** 后刷新页面：该模拟会拦截包括 localhost 在内的全部请求，页面本身无法加载 | 单机应用的真实离线测试应**关闭 Mac 的 Wi-Fi/以太网**，保持 `node server.js` 运行，localhost 不受影响 |

复测步骤（约 3 分钟）：

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
# 1. 确认旧服务已停止（Ctrl+C），重新启动
MD2MIND_WORK_DIR=./tmp/d2/work node server.js
# 2. 另开终端
curl -s -o /dev/null -w "favicon: %{http_code}\n" http://localhost:5501/favicon.ico   # 200
```

3. 浏览器硬刷新（Cmd+Shift+R），确认 Network 中没有本项目 404；扩展相关报错忽略。
4. 关闭 Mac Wi-Fi，硬刷新，确认页面约 2 秒内加载、无 `fonts.*`/`unpkg` 请求。
5. 在运行 `node server.js` 的终端按 Ctrl+C，回到页面点“保存”：预期只弹出一次“服务未运行或已停止，请重新启动 node server.js 后重试”，Network 中没有连续多次重试，`logs/client.log` 不再增长。
6. 重新启动 `node server.js`，刷新页面，继续 D2-01～D2-17。

状态：以上降噪改动只做了 Windows 侧 esprima 语法检查，**尚未在 Mac 运行**；D2-00～D2-17 仍为“待验证”。

### D2-06h 紧凑行号
1. 打开页面，右侧“正文”输入框左侧出现紧凑行号栏（1、2、3…），与文本行对齐；滚动时行号跟随。
2. 节点元数据 textarea、节点信息 textarea、MD 面板节点区、扩展编辑信息编辑器同样显示行号。
3. 输入/删除多行后行号数量随之变化；隐藏/切换 tab 后恢复显示不报错。
4. MD 面板预览、扩展编辑信息预览、节点信息预览每个块（标题/段落/列表/代码块）左侧显示起始行号（近似）。
预期：不改变节点数据、无 Console 报错、编辑器内文字不压到行号下。

### D2-06i 预览软换行（方案 A）
1. 正文框输入 `第一行
第二行`（回车后不补空格），保存；MD 面板预览、扩展编辑信息预览中显示为两行（`<br>`）。
2. 行尾补两个空格的换行仍正常；标题、列表、代码块、表格、删除线不受影响。
3. 保存后的 .md 文件正文内容不变（无自动补空格）。

### D2-06j 节点元数据折叠联动
1. 点击“节点元数据”标题栏折叠按钮：JSON 隐藏，右侧“正文”模块向下延伸占满剩余空间。
2. 再次点击展开：正文恢复原高度（170px），行号栏仍对齐。
3. 与正文自身折叠按钮组合使用不出现空白大块。

### D2-06k Table 视图标题
打开右侧 Table 视图：工具栏（表头上方）左侧显示“Table视图”（左对齐，按钮靠右），字体样式（字号/粗细/颜色）与“正文”模块标题一致，不遮挡刷新/导出按钮。

### D2-06l 显示行号开关
1. 设置 → 显示：出现“显示行号”，默认勾选；取消勾选后，右侧正文框、节点元数据、扩展编辑信息编辑器的行号栏及预览块行号立即隐藏，编辑区左侧无空白缩进。
2. 重新勾选立即恢复；关闭设置面板并刷新后保持上次选择。

### D2-06m 行号开关复开 + 右侧高对比度
1. 设置 → 显示：取消“显示行号”，再重新勾选：右侧正文框/节点元数据/节点信息左侧重新出现行号栏，文字不被行号遮挡；扩展编辑信息编辑器同样。
2. 右侧信息栏所有文字为纯白，模块、输入框、正文、节点元数据底纹为纯黑，对比度明显提高；禁用态/按钮仍可辨认。

### D2-06n 亮色主题工具栏
设置 → 外观 → 主题选“亮色（试验）”：左侧工具栏仍为深色（与深色主题一致），白色图标清晰；画布/面板为浅色。切回深色恢复。

### D2-06o 亮色主题底部图标栏
设置 → 外观 → 主题选“亮色（试验）”：思维导图底部一排图标（缩放、展开/折叠、对齐、重新布局、撤销/重做、快捷键）为黑色底纹、白色图标，悬停为深灰；缩略比例指示器同为黑底白字。切回深色无变化。

### D2-06p 亮色主题范围（面板与弹窗保持深色）
设置 → 外观 → 主题选“亮色（试验）”后：
1. 画布浅色（背景浅、节点白底黑字、连线深灰/深红）；
2. 左侧工具栏、底部图标栏、右下角“关/开信息栏”按钮为黑色底纹；
3. 点工具栏打开的 Markdown 预览、节点信息、TodoList、Table、Prompt、设置面板为深色底、白/浅色字，无浅色残留；
4. 所有弹窗（节点信息全文、Title/Module 扩展编辑、正文全屏、确认框、文件选择、日志查看器、快捷键面板）为深色；
5. 切回深色主题无变化。

### D2-06q 移除“节点信息”面板
1. 左侧工具栏不再有“节点信息”按钮，打开页面 Console 无报错。
2. Markdown 预览、TodoList、Prompt、Table、设置等按钮功能不变；选中节点后右侧节点元数据、正文、Title/Module 扩展编辑正常；保存/自动保存正常。

### D2-06r 页面正常渲染（删除“节点信息”后的回归）
1. 打开页面：左侧工具栏、思维导图画布、右侧信息栏（节点配置/正文/元数据）正常显示。
2. 设置面板可打开、可关闭，可查看 server.log/client.log。
3. Console 中无本项目文件的红色报错（浏览器扩展 content.js/inject.js 的报错可忽略）。

### D2-06s 日志时间本机时区

1. 设置 → 查看日志：显示时间与当前电脑时间一致（如 14:xx），不再是 UTC（06:xx）。

### D2-06t Markdown 面板下载

1. 打开一个文件，点击 Markdown 面板右上角“下载”（图标同原下载暂存），浏览器下载 `<当前文件名>`，内容与保存后文件一致。
2. 格式错误状态下点击：Toast 提示下载失败原因，不下载。
3. 面板内已无“暂存”按钮；工具栏/节点信息栏“暂存”仍可用。

### D2-06u 聚焦正文快捷键

1. 在画布选中一个节点，按 Option+B（Windows：Alt+B）：右侧信息栏若已关闭会自动打开，“正文”模块若折叠会自动展开，光标在正文末尾，可直接输入。
2. 未选中节点按：Toast“请先选中一个节点”；多选（Ctrl/Command+点击）按：Toast“多选时不能编辑正文，请先单选”。
3. 设置 → 快捷键 里出现“聚焦正文输入框”，可改为 Alt+Enter / Alt+Shift+B 或关闭，改后立即生效。
4. 画布标题编辑中、弹窗打开时不触发。

### D2-06v 设置面板“常规 / 日志”分页

1. 打开设置：顶部直接显示 4 个选项卡：备份 / 外观 / 快捷键 / 日志（无“设置”标题），关闭按钮在右侧且样式与 Prompt 面板一致；间距紧凑。快捷键页含行为组（默认 Type/Priority、Ctrl 多选），日志页含诊断与调试日志查看器。
2. 点击“日志”：当前文件、模板库、自动保存状态与“同步暂停”各占一行；无“选择文件”按钮（切文件请用工具栏“打开”）。关闭再打开设置保留上次所在选项卡。
3. 日志列表每行：时间在左；文件名按内容完整显示，只有超过约 60% 宽度才省略（悬停显示全名）；消息紧跟文件名、宽度最多约 18 字（超出省略，悬停看全文），消息颜色（灰/绿/红/黄）与文件名蓝色区分，右侧不留大片空白；修改画布后出现新记录；“同步暂停/开始”可用；关闭再打开设置保留上次分页。
4. Markdown 面板只剩“预览”“下载”两个按钮，无“日志”。
5. 亮色主题下设置面板仍为深色。

### D2-06w Markdown 面板标题 / 节点元数据扩展编辑页 / 扩展编辑按钮提示
1. Markdown 面板标题过长时单行省略，不换行。
2. 点击“节点元数据”的“扩展编辑”按钮：弹窗只有只读 JSON 预览内容，没有“预览”按钮。
3. 鼠标悬停 Title / Module / 正文 / 节点元数据四个“扩展编辑”按钮：提示“扩展编辑”完整可见（提示挂到 body，不被面板裁剪）。

D2-06t 补充：鼠标悬停在 Markdown 面板“预览”“下载”按钮上，提示框完整可见，不被面板边缘或下方正文遮挡（根因：`.md-tab` 的 opacity<1 形成层叠上下文，已改为图片透明度 + 头部 z-index）。
