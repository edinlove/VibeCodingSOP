# VCSOP 思维导图页面加载速度：排查结果与优化建议（2026-12-26）

> 排查阶段（2026-12-26 19:38 之前）只做诊断、没有修改加载相关代码；**A1、A2、C 已于 2026-12-26 19:38 用户确认后实施，实施记录与手动验收步骤见文末**。数据来自 Edge 无头浏览器（每次新用户目录 = 冷缓存）对正在运行的 14729 只读访问，以及同一份 dist 构建在 14792 独立端口（伪数据目录）的对比。没有写用户数据。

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
| B 大模块懒加载 | plab、Slide、voice2md、DeckScript、框架、大模型 API、设置页内部模块改成点击按钮时才 `import()` 并初始化 | 源码模式首屏 JS 请求 46 → 约 15–20；以后新增功能不再拖慢首屏 | 1–2 天；每个模块要把“加载即绑定事件”拆成“点击时初始化”，三宿主都要回归 | 中（改动面大） | 未做，后续版本 |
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

## 后续可做的小优化（已发现，未做，待决定）

1. **阻塞解析的经典脚本**：`index.html` 的 `<script src="assets/marked.min.js">`、`<script src="js/parser.js">`、`<script src="js/framework-instantiate.js">` 不带 hash、会阻塞 HTML 解析。两种改法：加 `defer`（按规范，defer 经典脚本与 module 脚本都在 DOMContentLoaded 前按文档顺序执行，执行顺序不变）；或加版本号 `?v=` 并让服务端对带 `v=` 的文件长缓存。预计 DCL 再缩短 100–300 ms，工作量 1–2 小时。
2. **JavaScript 字符串里的图标路径**：源码 JS 中写死的 `assets/icon-*-mini.jpg`（8 个）、`icon-infoBar-reduce.png`、`icon-contentsindex-fold.png`、`icon-todolist.png`、挂载图标、`icon-annotation-down.png` 等不会被 Vite 改名，每次 F5 都要回源 304（每个 80–540 ms，排队后叠加）。改成 `new URL('../assets/x.png', import.meta.url).href` 让 Vite 生成带 hash 的文件名，之后享受 A2 长缓存。工作量约半天，风险低，需要回归三宿主。
3. 上面两项都不影响功能，可以和 B（大模块懒加载）一起做，也可以单独排期。
