# VCSOP 思维导图页面加载速度：排查结果与优化建议（2026-12-26）

> 排查阶段（2026-12-26 19:38 之前）只做诊断、没有修改加载相关代码；**A1、A2、C 已于 2026-12-26 19:38 用户确认后实施，A（根节点首屏直出）+ B（小图标内联）已于 2026-12-27 03:40 作为第 8 轮批次 2 实施，实施记录与手动验收步骤见文末**。数据来自 Edge 无头浏览器（每次新用户目录 = 冷缓存）对正在运行的 14729 只读访问，以及同一份 dist 构建在 14792 独立端口（伪数据目录）的对比。没有写用户数据。

## 结论

页面变慢的主因是**请求数太多**，不是服务端慢，也不是文件大。

现在开发用的 14729 由 `node hosts/server.js` 直接提供 `src/` 源码，浏览器按原生 ES 模块逐个加载。主页面入口 `src/pages/main/index.js` 静态导入了 27 个模块，这些模块又各自导入 `src/core/*`，一共 46 个 JS 请求。`index.html` 里还有 66 个 `<img>`（53 个不同图标），没有懒加载，所以又多了 54 个图片请求。全部 118 个请求在 HTTP/1.1 下每个域名最多 6 个并发，要排 20 轮。排在后面的模块要等前面的请求完成，单个请求的“从发起到收到响应头”就变成 500–600ms。

同样一份代码用构建产物（dist）提供时，JS 请求从 46 个降到 10 个，页面“加载完成”从 3.16 秒降到 0.75 秒。

## 你截图里能看到什么

![Chrome Network 截图](chrome_console_NetWork.jpg)

截图是 192.168.0.37:14729，按 Time 排序。前十几行是 `init.js`、`modals.js`、`settings.js`、`voice2mdPanel.js`、`apiAccounts.js`、`plabPanel.js`、`slidePanel.js` 等，每个只有 1.4–9.7 KB，却都要 500–600ms；发起者是 `index.js` 的第 18–27 行，正好是 `src/pages/main/index.js` 末尾那串静态导入。文件小、时间却长，说明时间花在等待上，不是传输或处理上。

截图中的文件名带 hash（如 `shortcuts-XXXX.js`），说明这个页面来自 Vite 的构建产物或开发服务器。现在 14729 返回的 HTML 引用的是 `./src/pages/main/index.js`（源码模式），资源路径是 `/src/pages/main/*.js`。两种模式的共同点一样：每个模块单独一个请求。请确认截图时是用什么命令启动的服务（`node hosts/server.js`、`npm run dev` 还是插件里的 dist），这决定下面方案 A1 怎么落地。

## 实测数据

| 测量 | 源码模式 14729（127.0.0.1） | 构建产物 dist 14792（127.0.0.1） | 源码模式 14729（192.168.0.37） | dist 14792（192.168.0.37） |
|---|---|---|---|---|
| 请求总数 | 118 | 86 | 118 | 86 |
| JS 请求数 | 46 | 10 | 46 | 10 |
| CSS 请求数 | 5 | 2 | 5 | 2 |
| 图片请求数 | 54 | 62 | 54 | 62 |
| 首次内容绘制 FCP | 844 ms | 417 ms | 361 ms | 468 ms |
| DOMContentLoaded | 3160 ms | 754 ms | 1795 ms | 751 ms |
| load 事件 | 3236 ms | 1085 ms | 2391 ms | 990 ms |
| JS 响应头耗时（中位数 / 最大） | 648 / 1261 ms | 263 / 299 ms | 407 / 622 ms | 196 / 312 ms |
| API 请求响应头耗时（中位数） | 29 ms | 136 ms | 182 ms | 120 ms |

几个值得注意的点：

- 同一页面里的 `/api/*` 请求只要 29–180ms，而同一域名的 JS 请求要 400–1200ms。服务端能快速响应，慢的是排队。
- 用 Node 直接请求首页，192.168.0.37 和 127.0.0.1 都只要 14ms。网络本身没有 500ms 延迟。
- dist 模式的图片请求反而更多（62 个），因为构建后图标文件名变化、多了 modulepreload 的图标，但 JS 请求的大头去掉了。
- 两次测量之间有波动（源码模式 192.168.0.37 比 127.0.0.1 还快），但“源码 118 个请求 / dist 86 个请求、DCL 差 2–4 倍”的结论在两个地址上都成立。

### 修改后（A1 + A2 + C 已实施，2026-12-27 00:55 用户无痕 Chrome 实测 192.168.0.37）

| 测量 | 修改前（Edge 无头，源码） | 修改后（Chrome 无痕，dist，3 次） |
|---|---|---|
| 请求总数 | 118 | 79（Network）/ 55–56（performance resource） |
| 图片请求（performance img） | 54 | 30（其中约 23 个是 Vite 内联的 data:image，0 ms） |
| 传输量（冷加载） | 约 1.2 MB | 547 KB |
| DOMContentLoaded | 3160 / 1795 ms | 640 / 792 / 720 ms（Network 面板 907 ms） |
| load | 3236 / 2391 ms | 1339 / 1366 / 1428 ms |
| 普通 F5 | — | 79 请求、传输 55.2 KB、带 hash 资源全部 (disk cache)、DCL 596 ms、load 1.45 s |
| 打开挂载编辑 / TodoList / 节点全文弹窗 / plab 后 | — | img 30 → 52，请求 56 → 101（按需加载） |

注意：用户第一次截图（有扩展的普通 Chrome 窗口，Keep log 勾选）显示冷加载 47 秒、249 个请求，这是测量环境问题：页面里出现非本项目的脚本（frames_handler.js、onload_start.js 等扩展注入），记录又累计了多次刷新；服务端同一时刻用 Node 测 37 个资源 6 并发 0.31 秒、100 并发 0.32 秒。用无痕窗口（默认禁用扩展）+ 清空记录后恢复正常。

### C 验收中几个“意外出现/没有出现”的图标的解释（已逐一核实代码与构建产物）

- 出现 icon-preview-node-info：Markdown 面板“预览”页签（可见）与节点全文弹窗用的是同一个文件，浏览器只请求一次。
- 出现 icon-todo-mainlinetask / icon-todolist-delay / icon-search：TodoList 面板收起时按钮条仍在视口内（width:0 不裁剪），属于可见元素，懒加载会照常加载，无害。
- 没有出现 icon-todolist-ongoing / icon-list-add：Vite 会把小于 4 KB 的图片内联为 data:image/png;base64 写进 HTML（dist/index.html 共 41 处），不发网络请求，DevTools 中显示为 0 ms 的 data:image 记录。
- 没有出现 icon-temporary-save：它只在“节点信息全文”弹窗（#nodeModal）里，本次打开的是双击节点的正文弹窗（#bodyModal）。
- 没有出现 icon-contentsindex-unfold：它是 Markdown 目录按钮的隐藏状态图标（style="display:none"），设计上不加载。
- 打开挂载编辑、plab 后才出现的 icon-mindmap-close.png / icon-referencefile.png / icon-hyperlink.png / icon-inspection.png 等不带 hash 的请求来自 JavaScript 字符串引用（links.js 挂载图标列、md.js 元数据块）或 CSS 背景图，本来就要加载，见下方后续优化。

## 为什么“比以前慢”

每次新增一个功能模块（DeckScript、Slide、plab、voice2md、框架、大模型 API），主页面入口就多一行静态导入，还会多几个图标。源码模式下这些都是独立请求，而且不管用不用得到都会加载：打开思维导图时，设置页、plab、Slide 等模块的代码也一起加载。

| 时期 | 主页面模块 | 大致请求数（源码模式） |
|---|---|---|
| 早期（DeckScript 之前） | 约 20 个 | 约 60 |
| 现在 | 27 个 + 更深的 core 依赖 + 66 个 img | 118 |

`index.html` 也已经长到 17 KB（gzip 后），所有设置面板、大模型 API 卡片模板等都内联在里面。这一块解析耗时不大，但会随功能继续增长。

## 以后自己排查的方法

1. **Chrome DevTools → Network**：勾选 “Disable cache”，刷新。底部 Summary 看 Requests 总数。点一个慢请求 → Timing：Queueing / Stalled 占大头是排队（并发不够）；Waiting (TTFB) 占大头是服务端慢；Content Download 占大头是文件太大。
2. **看 URL 形式判断运行模式**：`/src/pages/...` 是源码模式（server.js 直接提供 src）；`/assets/*-HASH.js` 是 Vite 构建产物或开发服务器。
3. **Performance 面板**：录制一次刷新，看主线程 Scripting 是否有长任务（本项目目前没有明显长任务，问题在网络排队）。
4. **项目自带脚本**（只读，不写数据）：
   - `node tmp/p10-perf.js 127.0.0.1:14729`：Node 侧看首页 TTFB 与资源列表。
   - `node tmp/p10-cdp-perf.js http://127.0.0.1:14729/`：Edge 无头冷缓存测量全部请求的耗时。
   - 加环境变量 `P10_DIST=1` 时，会同时在 14792 起一个 dist 伪数据服务，可把两个地址一起对比。

## 优化方案（供评估现在做还是以后做）

| 方案 | 做法 | 效果 | 工作量 | 风险 | 建议 |
|---|---|---|---|---|---|
| A1 开发时用构建产物 | 新增 `npm run serve:dist`：先 `build`，再以 `VCSOP_STATIC_DIR=dist` 启动 14729；改前端后重新 build（可加 watch 脚本） | 实测 DOMContentLoaded 3.16 s → 0.75 s，load 3.24 s → 1.09 s，JS 请求 46 → 10 | 半天 | 低；代价是改前端后要重 build | 已实施（第 6 轮） |
| A2 构建产物长缓存 | `server.js` 静态服务：仅对带 hash 的 `/assets/<name>-<hash>.<ext>` 返回 `Cache-Control: public, max-age=31536000, immutable`；`index.html` 保持 `no-cache` | 普通刷新（F5）时带 hash 资源不再回源，只剩 HTML 与 API 请求 | 1 小时 | 低；文件名带 hash，内容变化必然换名 | 已实施（第 6 轮） |
| A2 补充：经典脚本 `?v=` 长缓存 | 页面中 `js/parser.js`、`js/deck-framework.js`、`assets/marked.min.js` 等经典脚本、样式、图标带 `?v=2026122701`；`server.js` 对带 `v=` 参数的 js/css/图片类静态文件同样返回 `immutable`（html 与其它文件不带） | F5 时这些文件也不再回源（304） | 1 小时 | 低；**改这些文件时必须同时改页面里的 `?v=`** | 已实施（第 7 轮） |
| 补充：JS 字符串图标走 hash | 新增 `scripts/vite-plugin-asset-refs.mjs`（构建时）：`src/**/*.js` 中 `'assets/x.png'` 字面量改成 `?url` 导入，由 Vite 生成带 hash 的文件名，享受 A2 长缓存；源码模式不变 | 普通 F5 时挂载、TodoList、状态/类型下拉等图标全部命中缓存 | 2 小时 | 低；单测覆盖代码/字符串内 HTML/模板串/注释四种写法 | 已实施（第 7 轮） |
| B 大模块懒加载 | plab、Slide、voice2md、DeckScript、框架、大模型 API、设置页内部模块改成点击按钮时才 `import()` 并初始化 | 源码模式首屏 JS 请求 46 → 约 15–20；以后新增功能不再拖慢首屏 | 1–2 天；每个模块要把“加载即绑定事件”拆成“点击时初始化”，三宿主都要回归 | 中（改动面大） | 已实施（第 8 轮批次 4：B1 设置页 → B2 面板注册表 → B3 悬停预取；B4 TodoList 评估不做），见文末“第 8 轮批次 4” |
| C 隐藏图标懒加载 | `index.html` 中设置面板、浮层等初始不可见的 `<img>` 加 `loading="lazy"`；工具栏可见图标保持不变 | 首屏图片请求 54 → 约 10 | 半天 + 回归测试 | 低 | 已实施（第 6 轮） |
| D HTTP/2 | 需要 HTTPS（浏览器在 http 下不用 h2c），要自签证书 | 取消每域名 6 并发限制 | 大 | 高 | 不建议 |
| E 拆分 index.html | 设置面板等 HTML 模板移到独立模板文件，打开设置页时再加载 | HTML 17 KB → 约 5 KB | 中 | 中 | 未做，后续，不急 |

建议：现在做 A1 + A2（约半天到一天，风险低，效果最大），C 可以顺带做。B 单独排一个版本，适合在 1.0.33 之后、下一次加新功能模块之前做，因为它能让以后的功能不再拖慢首屏。

## 开发环境顺带发现的问题（与本轮功能无关，未修改）

测试过程中发现 `voice2md/store.js` 的 `writeConfig` 在 Windows 上偶尔会出现：`fs.existsSync(config.json)` 为真，紧接着 `copyFileSync` 报 ENOENT。本轮已把这一处备份改成“备份失败跳过、不阻断保存”（第 5 轮修复），原因可能是杀毒软件或文件系统对刚替换文件的短暂锁定。

## 实施记录与手动验收（2026-12-26 第 6 轮）

已实施（全量测试 297/297，VS Code / Obsidian 打包 0，VSIX 395 条目 12.42 MB；未提交、未发布）：

- **A1**：新增 `scripts/serve-dist.js`，命令 `npm run serve:dist`（先构建，再以 dist 启动 14729）和 `npm run serve:dist:watch`（改 src/styles/assets/js/*.html 后自动重建）。数据位置与源码模式完全一致：共用项目根 config.json，数据目录仍是 <项目根>\vcsop。端口被占用时可 `node scripts/serve-dist.js 14793`；已有构建可用 `--skip-build`。已知限制：自动重建时 Vite 先清空 dist，约 5–10 秒内刷新可能缺文件，再刷新一次即可。
- **A2**：`hosts/server.js` 只对 `/assets/<name>-<8 位 hash>.<ext>`（hash 含大写字母，即 Vite 产物）返回 `Cache-Control: public, max-age=31536000, immutable`；源码 assets（icon-plab.png、marked.min.js 等）、index.html、vendor、plab 模板仍 no-cache + ETag。已在真实 dist 上实测：`index.html` = no-cache，`/assets/index-Bw7yIIZd.js`、`icon-logo-DJ8B_6iw.png`、`icon-plab-DkOClD2x.png` = immutable，`/assets/marked.min.js`、`/assets/icon-plab.png` = no-cache，If-None-Match → 304 且仍带 immutable。VS Code / Obsidian 插件包走同一规则。
- **C**：`index.html` 中挂载编辑、节点全文/正文弹窗、plab 浮层页头、TodoList 收起态按钮、Markdown 目录隐藏图标共 19 个 `<img>` 加 `loading="lazy"`；可见工具栏、Markdown 面板、画布缩放、节点信息栏不加。

### 手动验收步骤

1. **启动**（14729 空闲时）：项目根 PowerShell 运行 `npm run serve:dist`，等出现“已以构建产物启动：http://localhost:14729/”。想改代码自动重建就用 `npm run serve:dist:watch`。恢复源码模式：Ctrl+C 后 `node hosts/server.js`。
2. **A2 缓存头**（复制到 PowerShell 运行，把输出发回）：
   ```powershell
   $b='http://127.0.0.1:14729'
   $h=(Invoke-WebRequest "$b/index.html" -UseBasicParsing).Content
   $js=[regex]::Match($h,'/assets/[^"'']+-[A-Za-z0-9_-]{8}\.js').Value
   "index.html : " + (Invoke-WebRequest "$b/index.html" -UseBasicParsing).Headers['Cache-Control']
   "$js : " + (Invoke-WebRequest ($b+$js) -UseBasicParsing).Headers['Cache-Control']
   "/assets/marked.min.js : " + (Invoke-WebRequest "$b/assets/marked.min.js" -UseBasicParsing).Headers['Cache-Control']
   ```
   预期：index.html = no-cache；index-xxx.js = public, max-age=31536000, immutable；marked.min.js = no-cache。
3. **A1 + C**（Chrome 打开 http://192.168.0.37:14729/，F12 → Network）：
   - 勾 Disable cache → Shift+Ctrl+R：看底部 Requests 数（修改前截图时 86）和 Load 时间（修改前 dist 实测 DCL 约 0.75 s / load 约 1 s），截图。
   - 取消 Disable cache → F5：`/assets/*-HASH.*` 的 Size 列应显示 (memory cache) 或 (disk cache)，Requests 数明显减少，截图。
   - 再勾 Disable cache → Shift+Ctrl+R，按 Img 过滤：不应看到 icon-mindmap-close、icon-referencefile、icon-hyperlink、icon-list-add、icon-temporary-save、icon-edit-node-info、icon-preview-node-info、icon-inspection、icon-editmenu、icon-opneinbrowser、icon-todo-*、icon-search（dist 下文件名后带 8 位 hash）；然后打开挂载编辑、TodoList、节点全文弹窗、plab 浮层，图标应正常显示，并在这时才出现请求。反馈 Img 请求数（修改前 54）与截图。
   - Console 有红色报错就截图发回。

## 两项小优化（第 7 轮已实施，2026-12-27）

### ① 经典脚本 `?v=` 长缓存（第 8 轮起同时 `defer`）

`index.html`、`prompt-library.html`、`prompt-optimization.html`、`prompt-historylog.html`、`frameworks.html`、`deckscript.html`、`slide.html`、`voice2md.html` 里所有经典脚本（marked.min.js、js/parser.js、js/framework-instantiate.js、js/deck-framework.js）的 `src` 都加了 `?v=2026122701`；`styles/*.css` 原本就带 `?v=`，同样享受长缓存。`hosts/server.js` 静态处理：URL 带 `v=` 参数且扩展名是 js/mjs/css/png/jpg/gif/svg/webp/woff/ttf 时返回 `public, max-age=31536000, immutable`（304 也带）；`index.html` 与其它文件仍 `no-cache`。Vite hash 产物规则（A2）不变。

**第 7 轮为什么没用 `defer`**：dist 中 Vite 把 module 入口放在 `<head>`，parser.js 在 `<body>` 末尾。不带 defer 的经典脚本在解析到它的那一刻同步执行，所以 parser.js 一定先于模块运行；`src/core/format.js` 第 3 行在模块求值时读取 `globalThis.VCSOPParser`，`src/pages/prompt-optimization/deckOutput.js` 同理读取 `globalThis.VCSOPDeck`。如果直接加 defer，它们会排在模块之后，捕获变成 `undefined`。

**第 8 轮起全部 `defer`**（首屏卡顿修复，见下节）：parser.js / framework-instantiate.js 不再阻塞 HTML 解析，与 marked、deck-framework 一样统一 `defer`。配套改动：`format.js` 的 `VCSOPParser` 改成 Proxy，用时才读取 `globalThis.VCSOPParser`（Node 里先设置全局对象再引用同样有效）；`init.js` 的 `S.data = createNode('Paulo')` 等初始化放进 `boot()`，parser 不在时等 `DOMContentLoaded`（defer 脚本先于此执行）。dist 中模块先于所有 defer 经典脚本执行，所以**任何新代码都不能在模块顶层读取 `globalThis.VCSOPParser` / `VCSOPDeck` / `VCSOPFrameworkInstantiate` / `marked`，必须在函数里读**。

**维护规则**：以后修改 `js/parser.js`、`js/framework-instantiate.js`、`js/deck-framework.js`、`assets/marked.min.js` 或任何带 `?v=` 的经典资源后，必须同时把页面里的 `?v=` 改成一个新值（例如 `?v=2026122801`），否则浏览器会用旧缓存。新增/修改经典脚本时保持 `defer`，并写在模块入口之前。`test/p13.test.js` 会检查每个页面的经典脚本都带 `?v=2026…` 且都有 `defer`、按文档顺序写在模块入口之前，以及 `format.js` 的惰性读取行为。

### ② JS 字符串里的图标走 hash

新增 Vite 构建插件 `scripts/vite-plugin-asset-refs.mjs`（`vite.config.mjs` 中 `vcsopAssetRefs(process.cwd())`，`apply: 'build'`、`enforce: 'pre'`）：构建时扫描 `src/**/*.js`，把引号里的 `assets/<名>.<png|jpg|jpeg|gif|svg|webp|ico>`（可带 `./`）改成变量引用，并在模块顶部加 `import 变量 from '<相对路径>?url'`。区分四种写法：代码里的字符串 → 变量；模板字符串里 `<img src="assets/x.png">` → `${变量}`；普通字符串里的 HTML 片段 → `'<img src="' + 变量 + '">'`（含 `\"` 转义写法）；注释不改；文件不存在的路径不改。`?url` / `?raw` 模块跳过。小于 `assetsInlineLimit` 的图标由 Vite 内联为 `data:image`（不发请求）。

同时把 `state.js` 的 `STATUS_MAP` / `TYPE_MAP`（状态 N/O/D/U/C、类型 R/F/P 的 mini 图标）和 TodoList 的同类映射改成完整路径 `'assets/icon-*-mini.jpg'`，`layout.js` / `todolist.js` 不再手工拼 `'/assets/' +`；`index.html` 中 8 个 `/assets/icon-*-mini.jpg` 改为相对路径，交给 Vite 改名。源码模式（`hosts` 下 `node server.js`）路径不变、行为不变。

### 第 7 轮验收（Edge 无头 CDP，14793 dist 模式 + tmp/p13-data 伪数据，27/27 通过、0 页面错误）

- 缓存头：`/assets/marked.min.js?v=2026122701`、`/js/parser.js?v=2026122701` = immutable；带 hash 图标（无 v）= immutable；`/assets/icon-plab.png`、`index.html` = no-cache；8 个页面的经典脚本都带 `?v=`。
- 二次访问：新开同 profile 页面（相当于 F5）时 marked.min.js、js/parser.js、icon-deck 的 `transferSize` 都为 0；主页面 16 个图片请求全部是带 hash 的名字（原先 8 个 mini 图标不带 hash）。

## 第 8 轮：首次打开“特别卡”的排查与修复（2026-12-27）

**用户截图（`chrome_console_NetWork15.jpg`）**：勾了 Keep log + Disable cache，187 个请求 / 1.5 MB / Finish 3:35 / DCL 30.29 s / Load 32.11 s；最慢的单个请求 Time 11.57 s，几批请求分别在 5.3 s、6.7 s、11.4 s 附近完成；parser.js、icon-todo-* 各出现两次 → 至少累计了两次刷新（每次约 90 个请求）。

**定位结论**：

1. **不是服务端慢**。Node 直连每个静态文件 6–15 ms，API ≤ 105 ms（`/api/files/tree` 206 KB 99 ms）。本机 Edge/Chrome 无头冷加载（14793 dist）：43 个请求，DCL 1.1 s（127.0.0.1）/1.9 s（192.168.0.37），无 long task。
2. **是“浏览器侧每个请求的等待时间 × 请求数”**。截图里一批请求要 5–11 秒才完成，等于每批 6 个并发连接每批要等 1.5–2 秒；本机模拟每请求 +300 ms → DCL 2.6 s，+800 ms → DCL 6.1 s，和“43 请求 ÷ 6 并发 × 单请求延迟”吻合。用户环境下 DCL 30 s，意味着每个请求平均要等 4 s 左右（新连接握手、防火墙/杀毒/代理逐个检查），再叠加 Keep log 里两次加载。
3. **放大因素**：源码模式 105 个请求（dist 约 40 个）；Node 默认 `keepAliveTimeout = 5 s`，空闲 5 秒连接就被服务端断开，暂停/重建后下一批请求要重新建连；parser.js、framework-instantiate.js 是不带 defer 的经典脚本，排在 60 多个图片后面，它下载完之前 `DOMContentLoaded` 不会触发 → 图片的排队时间直接计入 DCL（截图里 parser.js 11.43 s 完成，DCL 30 s）。
4. **Vite 警告**（`scripts/vite-plugin-asset-refs.js` ESM 写法被当 CommonJS 加载）只是将来 `configLoader: native` 的兼容性提示，和卡顿无关，但本轮顺手改成 `.mjs` 消除。

**本轮修复**：

| 改动 | 位置 | 作用 |
| --- | --- | --- |
| Keep-Alive 30 秒 | `hosts/server.js`（`server.keepAliveTimeout = 30000`、`headersTimeout = 35000`、TCP keepalive） | 6 个并发连接整页复用，不再每 5 秒空闲就重建连接 |
| 经典脚本统一 `defer` | `index.html`、`prompt-optimization.html`、`prompt-library.html`、`frameworks.html`、`deckscript.html`、`voice2md.html` | 不阻塞 HTML 解析（图片、CSS 照常并行下载） |
| parser 惰性读取 | `src/core/format.js`（Proxy + apply，`VCSOPParser('标题')` 仍可用） | defer 之后 dist 中模块先执行也不出错 |
| 初始化等 parser | `src/pages/main/init.js`（`boot()`） | `createNode('Paulo')` 不再在 parser 加载前运行 |
| 更多隐藏图标 lazy | `index.html`（Markdown 预览面板 2 个、打开文件弹窗 2 个） | 冷加载少发 4 个图片请求 |
| Vite 插件改名 | `scripts/vite-plugin-asset-refs.mjs` | 消除 ESM-in-CJS 警告 |

**验收**：全量测试 308/308（新增 p13 3 项：defer 规则、keep-alive、format.js 惰性）；`npm run build`（无 native 警告）、`build:vscode`（VSIX 404 条目 12.51 MB）、`build:obsidian`、`check:package-assets` 均 0。CDP（`tmp/p15-cdp-verify.js`，Chrome 无头，Disable cache）：dist 三页 0 异常 / 0 个 4xx；源码模式三页同样 0 异常；打开文件流程正常（弹出“保存现有文件”确认框）。

**如果你那边还是慢，请按这个顺序自查（本机 Chrome）**：

1. 打开 `http://192.168.0.37:14729/assets/icon-plab.png`，看 Network 里它的 Time 和 DevTools → Timing 的 Waiting (TTFB)、Queueing。单张小图 > 500 ms 说明是环境问题。
2. 换成 `http://localhost:14729/` 打开同一页对比。localhost 明显快 → 局域网 IP 这条路径被拦截/代理了。
3. Chrome 地址栏打开 `chrome://settings/system` 看“使用您计算机上的代理”；有 Clash/V2Ray/公司 VPN 之类，把 `192.168.0.37`、`*.local` 加进直连（绕过）列表。
4. 用无痕窗口（扩展全部禁用）再打开一次；还慢就关掉第三方杀毒的“HTTPS/网络流量扫描”再试。
5. 截图时只保留一次加载：先清空（Network 左上角 🚫），取消勾选 Keep log，只刷新一次再截图；需要的话同时开 Performance 录一段。

## 第 8 轮追加 3：C 请求日志异步化（第 8 轮批次 1 已实施，2026-12-27）
服务端每个请求的 `logDebug('request')` 原来每次同步 open/stat/rotate/write/close 日志文件（Node 单线程，请求一多就串行排队）。现已改为：`hosts/server.js writeLogLine` 只格式化文本、时间戳取调用时刻，按流（server / client）入内存队列，`setImmediate` 后由 `flushLogQueue` 用 `fs.promises` 一批 open + write + close（超过 5 MB 先异步轮转）。保证可读性：`readLogTail`（日志查看接口）前、`/api/log` 响应前、进程 `exit` 时都会先同步 `flushLogsSync`；日志级别、文件路径、行格式不变。测试：test/server.test.js 新增“批次1 C：日志队列”。注意：`process.exit()` 以外的强杀（任务管理器结束进程）最多丢最后几毫秒日志。

## 仍可后续做的小优化

1. ~~A 根节点首屏直出 + B 小图标内联~~：第 8 轮批次 2 已实施（见文末“第 8 轮批次 2”）。
2. ~~B 大模块懒加载~~：第 8 轮批次 4 已实施（B1 + B2 + B3；B4 TodoList 评估后不做，见文末“第 8 轮批次 4”与《VCSOP-三项需求方案（待决策，未实施）.md》4.4）。
3. **E 拆分 index.html**：不急。
4. 上面两项（`?v=`、JS 字符串图标）已在第 7 轮做完，不影响功能。

## 第 8 轮批次 2：A 根节点首屏直出 + B 小图标内联（已实施，2026-12-27）

用户反馈“无痕浏览器 Shift+Ctrl+R 时思维导图画布和根节点有延迟，页面像卡了一下闪现出来”（Network 截图 chrome_console_NetWork16.jpg：小图标单个 1.2 秒）。排查结论：首页首个画面只等得到工具栏，画布网格与根节点要等 JS（index-*.js → boot() → renderNodes()）执行后才出现，中间约 0.6–1.0 秒是空画布；小图标虽然已 lazy，但可见的工具栏/Markdown 面板/缩放按钮共 40 余个仍是独立请求。


**A 根节点首屏直出**：`index.html` 在 `#mindmapCanvas` 下、`#canvasContent` 之前放一个静态占位 `#bootRootNode.mindmap-node.boot-root`（结构同 `createNodeEl()` 的根节点：`.node-name-area` + `.node-options-area` 四个下拉触发器），紧随一段内联脚本读取 localStorage：标题 `vcsop.boot.rootTitle`（`init.js` 在 `beforeunload` 时写入当前根节点标题）、类型 `md_default_type`、优先级 `md_default_priority`、宽度 `md_node_width`，填好后才 `visibility:visible`。位置用 CSS（`left:0;right:0;top:50%;margin:0 auto;transform:translateY(-50%)`）居中，等同 `initCanvas()` 的 `panX/panY = 画布宽高一半`——**不能用 JS 在解析期读画布宽**：右侧“节点基础信息”面板在 HTML 里位于画布之后，解析到占位时还没出现，画布暂时宽约 200px，占位会偏右约 100px（CDP 实测：占位 811 vs 真实 646）。`layout.js renderNodes()` 首次渲染真实节点时 `remove()` 占位；`.boot-root { pointer-events:none }`，不挡点击；不带 `data-id`，不进 S.data。


**B 小图标内联**：`vite.config.mjs build.assetsInlineLimit = 12000`，≤12 KB 的图片在 dist 中内联为 `data:image/...;base64`，不再发请求；源文件 >12 KB（icon-logo.png 14 KB、参考文件/导图/链接等大图）仍为带 hash 文件走 A2 长缓存。favicon（`<link rel="icon">`）Vite 不内联，浏览器自行请求，不阻塞页面。dist/index.html 532,962 B、68 个 data:image、带 hash 引用 11 个；dist/assets 仍保留全部源图副本（copyStaticDirs，供 JS 动态引用的图标路径）。Obsidian/VS Code 插件包内 dist 已平铺，同样生效。


**前后对比**（`tmp/p16b-nodeappear.js`：Chrome 无头、每次新 profile + Disable cache、5 次，14797 = `serve-dist --skip-build` + tmp/b2-work 伪数据）：


| 指标 | 修改前 | 修改后 |
|---|---|---|
| 首次内容绘制 FCP | 900–1240 ms | 584–784 ms |
| 根节点出现在画布 | 1366–1658 ms（中位 1541） | 1135–1626 ms（中位 1413），其中 578–750 ms 已显示占位节点 |
| DOMContentLoaded | 1186–1602 ms | 1070–1253 ms |
| 首屏资源请求数 | 46 | 26–28 |

`tmp/b2-check.js`（新浏览器 ×3）：占位 523–593 ms 出现（FCP 516–580），真实节点 906–1058 ms 出现后占位被移除，占位与真实节点 box 一致（646,428,130×48 vs 646,428,130×49，高差 1px 为字体/图标加载）；功能冒烟：点击选中、双击弹窗正常，0 页面错误。标题记忆 `tmp/b2-warm.js`：预置 `vcsop.boot.rootTitle`=“记忆中的标题”后新标签页首帧占位显示“记忆中的标题”；默认值 `tmp/b2-defaults.js`：`md_default_type=F`、`md_default_priority=5️⃣`、`md_node_width=180` → 占位显示 F 图标 / 5️⃣ / 180px。首帧截图 tmp/b2-firstpaint-600.png。


**手动验收**：dist 已重建为新版。14729 现无监听（03:40 检查时用户未运行/已停止 serve:dist:watch，本轮未动它），请先 `npm run serve:dist:watch` 再打开 `http://localhost:14729/`；Chrome 无痕窗口 Shift+Ctrl+R，第一帧就应看到画布 + 居中的根节点（标题为上次文件的根节点标题）；点击/双击节点正常；Network 里 Img 首屏请求应只剩大图与 favicon（约 1 个）。测试：test/serve-dist.test.js 新增“批次 2 A”“批次 2 B”2 项。

## 第 8 轮批次 4：D / B 大模块懒加载（B1 + B2 + B3 已实施，B4 不做，2026-12-27）

用户“可以，开始第四批吧”。按《VCSOP-三项需求方案（待决策，未实施）.md》第 4 节执行，详细实施记录见该文档 4.4。要点：

| 项 | 做法 | 结果 |
|---|---|---|
| B1 设置页内部懒加载 | 新增 `src/pages/main/settingsLazy.js`：打开设置“配置”页签才动态 import libraryConfig / frameworkConfig / scenarioConfig / voice2mdSettings；切“大模型API”才加载 apiAccounts。首次加载走轻量刷新（light），避免同一接口请求两次 | 启动不再发 13 个设置类 API（prompt/library/frameworks/deckscript config、optimization-tree、deckscript-dir、slide-dir、plab/status、voice2md/status、accounts 等） |
| B2 浮层面板注册表懒加载 | 新增 `panelRegistry.js`（registerPanel / loadPanel / openPanel / closeLazyPanels）+ `panelLazy.js`（捕获阶段点击委托 5 个工具栏按钮，“从框架新建”首次点击才加载 frameworkManager）；5 个面板模块的顶层事件监听搬进幂等 `init()`，面板互斥由 `closeAllPanels() → closeLazyPanels()` 统一处理 | 面板模块与 plabMaintain 移出主 chunk |
| B3 悬停预取 | 按钮 `pointerover` 100 ms 后只加载模块（不显示），`pointerout` 取消 | 点击时基本无等待 |
| B4 TodoList | 评估：`todolist.js` 被 `panel.js` 静态 import，且每次选择/渲染都刷新，属首屏右侧面板热路径 | 不做 |

主 chunk `index-*.js` 417,271 B → **338,083 B（−19%，gzip 116.80 kB）**；新增懒加载 chunk 11 个（apiAccounts 19.69、plabPanel 16.96、libraryConfig 14.40、frameworkConfig 10.11、scenarioConfig 9.31、frameworkManager 7.59 kB 等）。14797 dist + 临时数据 CDP（`tmp/b4-cdp.js`）：首屏无懒加载 chunk、无设置类 API，DCL 865–905 ms；5 个面板开关 / Esc / 互斥 / 设置页签懒加载 / “打开 plab 页” / “从框架新建”均正常，0 错误。

**手动验收**：14729 现无监听（用户已自行停止），请先 `npm run serve:dist:watch` 再打开 `http://localhost:14729/`；无痕冷加载后在 Network 里确认首屏没有 `apiAccounts-*`、`libraryConfig-*`、`plabPanel-*` 等 chunk，也没有 `/api/prompt/config`、`/api/accounts`；打开设置 → “配置”页签时这些卡片才出现；“大模型API”页签才加载账户卡；逐个点 5 个面板按钮 + Esc、DeckScript→Slide 互斥；悬停按钮再点开应很快。
