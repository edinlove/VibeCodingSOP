#       

> 状态：2026-12-26 只读调研结论。未修改任何项目文件，未提交、未发布。实施前需你逐项确认第 11 节的问题。
> 范围：只评估“qflab 以什么方式进入 VCSOP 仓库、以几个服务几个端口运行、数据放哪里、入口放哪里、有什么风险”。不包含功能设计细节，那些放到确认方案之后。

## 0. 结论摘要

qflab 是一个用 Obsidian 编辑、Docsify 在浏览器中浏览的本地 Markdown 知识库站点（站名 Paulolab），运行时是一个 Python 3 标准库写的只读 HTTP 服务（默认 8000 端口）。它和 VCSOP 的核心差异有三处：运行时语言不同（Python 对 Node），数据位置不同（vault 是一棵独立的 Obsidian 库），服务会写文件到代码目录（启动时生成导航数据并改写 `index.html`）。

基于这三点，我推荐 **方案 B1：一个 Git、qflab 放进 `qflab/` 子目录、Python 逻辑移植成 Node、作为 VCSOP 唯一服务的 `/qflab/` 子路径运行，只用 14729 一个端口**。推荐理由如下：

| 你关心的点 | B1 的做法 | 结果 |
| --- | --- | --- |
| 三端统一 | 网页端、Obsidian、VS Code 打开的本来就是同一个 `hosts/server.js`，qflab 挂进这个服务后三端天然一致 | 不需要三端各写一套启动逻辑 |
| 数据不落两处 | vault 只有一个真实位置（建议继续用独立仓库 `qf-vault`），生成的导航缓存写到 `<数据目录>/vcsop/qflab/cache/`，不写代码目录、不写 vault | 配置里只记一个 vault 路径 |
| 单独维护服务 vs 统一维护 | 统一维护：一个进程、一个端口、一个设置页 | Obsidian 设置页不再需要“启动两个服务” |

子路径挂载的可行性已经核实：qflab 用的是 Docsify 的 **hash 路由**（站内链接都是 `#/02-学习资料/…`，见 `breadcrumbs.js`、`course-nav.js`），前端用相对路径 `fetch('assets/navigation.json')`。挂在 `/qflab/` 下后，页面地址是 `http://主机:14729/qflab/#/…`，hash 之后的链接不受前缀影响，相对 fetch 会自动解析到 `/qflab/assets/…`。需要改的只有三处：Docsify 的 `basePath`、`alias` 键、服务端改写 `search.paths` 时加上前缀。这一项风险比原先估计低。

另一个方案（方案 A）是“一个 Git、两个服务、两个端口”。它的优点是 qflab 现有 Python 代码一行不改；缺点是三端都要写“拉起第二个进程”的逻辑，Obsidian 端最明显，而且端口、进程退出、防火墙弹窗、Python 路径都是新问题。对于“三端必须统一”的要求，方案 A 的成本主要落在 Obsidian 和 VS Code 插件里，性价比不高。

## 1. 两个项目现状对照

| 维度 | VCSOP（当前项目） | qflab（待整合） |
| --- | --- | --- |
| 性质 | 思维导图编辑器 + Deck/Prompt 工具链 + Slide 编译器 | 本地 Markdown 知识库站点（Paulolab） |
| 前端 | 原生 JS + Vite 构建，8 个页面 | Docsify 4（vendor 本地化，无 npm 构建）+ 自有 JS/CSS |
| 服务端 | Node，`hosts/server.js`，单端口 14729，约 48 个 `/api/` 路由、36 处 POST | Python 3 标准库，`scripts/serve_http.py`，默认 8000，绑定 0.0.0.0 |
| 宿主 | 网页（独立运行）/ VS Code 插件 / Obsidian 插件，三端复用同一 server.js | 无插件；Windows 手动运行 `python serve_http.py`，Mac 用 `serve.sh` |
| 数据 | `<数据目录>/vcsop/`（todos、library、slides…），三端可配置为同一目录 | vault `qf-vault/`（约 90.5MB、1005 个文件、708 个 md），带独立 `.obsidian`（33 个社区插件） |
| 数据与代码关系 | 数据在代码目录外 | vault 在仓库内，同一 Git 管理 |
| 启动时写文件 | 不写代码目录 | `preview_data.py` 写 `assets/_sidebar.md`、`navigation.json`、`course_index.json`、`sidebar.json`，并改写 `index.html` 的 `search.paths/namespace` |
| 请求时逻辑 | 各 API 路由 | 拦截 vault 内 `.md`：目录列表指令现场渲染、缺失的文件夹生成虚拟目录页（`dir_index.py` 904 行，调用 git 取提交时间） |
| Git | `VibeCodingSOP` 仓库，`.git` 4.52MB | `qflib` 仓库，`.git` 293MB（历史含 55MB/26MB/23MB 大文件，已从工作区删除但仍在历史） |
| 同名冲突 | 根目录有 `index.html`、`assets/`、`scripts/` | 根目录同样有 `index.html`、`assets/`、`scripts/` |

## 2. 核心矛盾：为什么不能“直接搬进来”

**2.1 目录同名。** 两个项目根目录都有 `index.html`、`assets/`、`scripts/`。如果平铺合并，必然互相覆盖；如果改名，qflab 的 Python 脚本、前端相对路径、README 都要改。放在子目录 `qflab/` 里最干净，代价是 qflab 所有 URL 前面多一层 `/qflab/`。

**2.2 “数据不能落在两个地方”要拆开看。** qflab 的“数据”其实是两部分。第一部分是 vault（你的知识内容），它本来就有自己的仓库 `qflib`；第二部分是服务生成的导航数据（`assets/` 下 4 个文件），它们是由 vault 推导出来的缓存，不应被视为独立数据。所以建议：vault 只保留一个真实位置；导航缓存只写到数据目录下，随时可删可重建；代码目录里不留任何运行时生成的文件。

**2.3 运行时语言。** VCSOP 的三个宿主打包时都不带 Python。网页端启动一个独立的 Python 服务意味着用户（你自己）要保证 Python 已安装、路径正确、端口空闲。Obsidian 端如果要“一键启动”，插件就得 spawn 一个 Python 子进程，还要负责退出时结束它、端口冲突时提示、崩溃后清理。这是方案 A 的主要成本。

**2.4 服务写代码目录。** `preview_data.py` 会把导航数据写进 `assets/`，并改写 `index.html` 的搜索配置。合并后如果照旧这样做，Git 会一直是脏的，Obsidian/VS Code 插件升级覆盖代码时也会覆盖这些文件。无论选哪个方案，这一点都要改成“写到数据目录”。

**2.5 同源安全。** qflab 页面和 VCSOP API 挂在同一个源下以后，vault 中 Markdown 允许的原始 HTML/脚本（Docsify 默认不净化 HTML）就能直接 `fetch('/api/todo/save', …)` 调用 36 个写接口，因为 VCSOP 目前除对话框接口外都没有 Origin 校验，主页面也没有 CSP。你写的内容大概率是安全的，但第三方粘贴来的 Markdown 是未知的。方案 B1 必须同时做 CSP 隔离（见第 7 节），不能只做挂载。

**2.6 Git 历史体积。** qflab 的 `.git` 有 293MB，VCSOP 只有 4.5MB。带着历史合并进 VCSOP 会让仓库体积涨 60 倍以上，推送到 GitHub 也会慢。必须选择合并方式（第 8 节）。

**2.7 端口与局域网。** qflab 绑定 0.0.0.0，你可以在局域网的其他设备上访问。VCSOP 14729 同样支持局域网。统一端口后，局域网访问地址变成 `http://<主机>:14729/qflab/`，少记一个端口，也少一个防火墙规则。

## 3. 方案 A：一个 Git，两个独立服务、两个端口

两个项目代码进同一个仓库，但仍然各起一个服务，各自一个端口（VCSOP 14729，qflab 8000 或另选）。

### A1 保留 Python 服务，由宿主负责拉起

| 项目 | 内容 |
| --- | --- |
| 做法 | qflab 代码原样放入 `qflab/`（或 `services/qflab/`）；Obsidian/VS Code 插件在“启动”时额外 spawn `python qflab/scripts/serve_http.py`，停止时结束；设置页增加“知识库服务”卡片（Python 路径、端口、vault 目录、启动/停止/重启）；网页端需要你手动启动两个进程，或者由 VCSOP server 在启动时也拉起子进程 |
| 优点 | qflab 代码零改动；Python 侧逻辑（目录列表指令、虚拟目录页、git 时间）保留原样；出问题时 qflab 可以单独回滚 |
| 缺点 | 三端都要实现进程管理（最重的是网页端也要管）；要新增 Python 路径配置，换机器就要重配；要处理 8000 端口冲突、防火墙弹窗、子进程孤儿（宿主崩溃后 Python 残留）；数据配置（vault 路径）存在两个地方（VCSOP 数据目录 + qflab 的 `qflab.config.json`），和“数据不能落两处”的精神冲突；Obsidian 设置页从“一个服务”变成“两个服务”的复杂度 |
| 风险 | 高：进程生命周期在三个宿主里的行为很难完全一致；插件升级后 Python 脚本路径失效；Windows 的 `stop_http.py` 按命令行识别进程，在 Node 拉起子进程时不一定能正确结束 |

### A2 移植成 Node，但仍跑两个端口

| 项目 | 内容 |
| --- | --- |
| 做法 | 把 Python 逻辑移植成 Node，起一个独立的小型 Node 服务（例如 `qflab/qflab-server.js`，8000 端口），三端宿主都负责拉起它 |
| 优点 | 不再依赖 Python；宿主打包只带 Node 运行时（宿主自带） |
| 缺点 | 仍然要实现三个宿主的进程管理；数据配置仍然分散（两个服务两份配置）；CORS/Origin 问题：VCSOP 页面 iframe 嵌入 `http://localhost:8000` 时，需要 qflab 页面内调用 VCSOP API（不需要），或者 VCSOP 前端打开新窗口（可行）；iframe 跨源时局域网访问要用访问者的主机名，Obsidian 里写死 `localhost` 就不适用 |
| 风险 | 中高：移植工作量和 B1 一样，但没换来“一个服务”的好处 |

### A 方案总体判断

方案 A 唯一实质性的好处是“qflab 代码不动”。如果你的首要目标是“少改动、qflab 可独立维护、独立回滚”，A1 可以考虑。但它和你提出的“三端统一、数据不落两处”冲突最多：两个进程、两个端口、两套数据配置，Obsidian 设置页的复杂度翻倍。不建议作为主方案。

## 4. 方案 B：一个 Git、一个目录、一个服务、一个端口

### B1 移植成 Node，挂到 VCSOP 的 `/qflab/` 子路径（推荐）

| 项目 | 内容 |
| --- | --- |
| 做法 | qflab 静态资源放在 `qflab/`（`index.html`、`assets/`、README）；vault 不放在代码里，路径来自配置；`hosts/server.js` 新增 `/qflab/*` 只读路由：`/qflab/` 返回 `qflab/index.html`，`/qflab/assets/*` 返回静态资源（导航数据 4 个文件改从数据目录缓存读取），`/qflab/qf-vault/*.md` 走“目录列表指令 / 虚拟目录页”逻辑（移植 `dir_index.py`），其它 vault 文件只读返回；启动或首次访问时在 Node 里执行一次“扫描 vault 生成导航数据”（移植 `preview_data.py`，结果写 `<数据目录>/vcsop/qflab/cache/`，并给 `index.html` 注入 `basePath/alias/search.paths/namespace`）；三端共用，无需额外进程 |
| 移植范围 | `serve_http.py`（约 200 行）、`preview_data.py`（约 280 行）、`dir_index.py`（约 900 行）、`site_config.py`（约 120 行），合计约 1500 行 Python，移植为 1200–1600 行 Node（git 提交时间继续用 `child_process` 调 git，或直接用 Node 读 `.git`，mtime 兜底保留） |
| 子路径改动 | `basePath` 由 `qf-vault/` 改为相对形式（页面在 `/qflab/`，相对路径自动解析为 `/qflab/qf-vault/`）；`alias` 的键前缀调整；`search.paths`、`namespace` 改写时带前缀；`?v=` 版本号逻辑不变；`_sidebar.md` 映射 `/qflab/qf-vault/_sidebar.md → 缓存里的 _sidebar.md`。因为 hash 路由，Markdown 内 `/02-学习资料/…` 这类链接会被 docsify 当路由处理，不需要批量改 vault 内容 |
| 优点 | 一个进程、一个端口，三端天然统一；数据目录、设置页都只有一个；局域网访问 `:14729/qflab/`；以后 Slide 交付物里可以直接链到知识库页面；CSP 可以在同一个服务里按路径加 |
| 缺点 | 需要一次性移植约 1500 行逻辑，并保证和 Python 版输出逐字一致；Python 版后续若改动，需要同步到 Node 版（建议退休 Python 版）；同源安全问题必须一并解决 |
| 风险 | 中：移植漏掉边界逻辑（如围栏代码块里的目录指令、路径穿越、git 时间、虚拟目录页的分页）；可通过“同一 vault 同时跑 Python 和 Node，对比全部页面输出”的对照测试把风险降到低 |

### B2 Node 代理 / 子进程调 Python（不推荐）

做法是 VCSOP 在 `/qflab/` 上反向代理到本地 Python 服务，或者用 `child_process` 每次请求调 Python。前者本质是 A1 加一层代理，问题一样还多一层；后者性能不可接受（每次请求起 Python 进程），且复杂（目录列表、虚拟页、range 请求）。不推荐。

## 5. 推荐方案

推荐 **B1**，并配套以下约定：

1. 代码：`qflab/` 子目录；URL 前缀 `/qflab/`；站名继续用 Paulolab。

1. vault：继续是独立仓库 `qflib` 的 `qf-vault/`，默认仍在 `D:\github-code\qflab\qf-vault`，但 VCSOP 仓库不跟踪它，位置只写在数据目录的一份配置里（见第 6 节）。

1. 导航缓存：`<数据目录>/vcsop/qflab/cache/`，不进 Git，可随时删除重建。

1. Python 脚本：移植完成、对照测试通过后，`qflab/legacy-python/` 保留一份只作参考（README 注明已停用），或直接删除；二选一，见第 11 节 Q4。

1. 安全：qflab 子树加 CSP，写接口补自定义头校验（第 7 节），作为一期内容。

如果你更看重“qflab 完全不动、独立运行”，可以退回 A1；两者的区别可以用一张表概括：

| 对比项 | A1（Python 独立服务） | B1（Node 子路径） |
| --- | --- | --- |
| 端口数量 | 2 | 1 |
| 三端一致性 | 需要在三端各写进程管理 | 天然一致 |
| 数据配置 | 2 份（VCSOP 数据目录 + qflab.config.json） | 1 份 |
| 依赖 Python | 是 | 否 |
| 代码改动 | qflab 零改动，宿主改动大 | 移植约 1500 行，宿主改动小 |
| 局域网访问 | 两个地址 | 一个地址 |
| 与“三端统一、数据不落两处” | 冲突较多 | 一致 |

## 6. 数据与配置统一设计（B1）

**6.1 配置只放一处。** VCSOP 已经有“数据目录”这个三端共享的概念（`<数据目录>/vcsop/`）。建议知识库配置也放在这里：

```
<数据目录>/vcsop/qflab/
├── qflab.json        # { vaultDir, siteName, cacheTtl }，唯一配置，不进 Git
└── cache/            # _sidebar.md、navigation.json、course_index.json、sidebar.json
```

`vaultDir` 可以是绝对路径，也可以相对于数c据目录。三端读的是同一份文件，改一处三端生效。`qflab.config.json` 与环境变量 `QFLAB_VAULT` 只在 Python 遗留脚本中使用（如果保留）。

**6.2 vault 放哪里，三个选项。** 无论选哪个，vault 都只有一个真实副本，区别是它归谁管、如何备份：

| 选项 | 做法 | 优点 | 缺点 |
| --- | --- | --- | --- |
| V1（推荐） | 保留独立仓库 `qf-vault`（推送到 `qflib`），路径写进 `qflab.json` | 内容历史完整；Obsidian 在 vault 里编辑，Git 插件或 Obsidian Git 插件负责提交；VCSOP 仓库不受大文件影响 | 两个仓库要各自提交 |
| V2 | vault 移到 `<数据目录>/vcsop/knowledge/`，不进任何 Git | 一个数据目录管全部 | 失去 Git 历史，要靠 webdav-sync/remotely-save 备份；Obsidian 的 vault 变成“数据目录的子文件夹”，vault 的 `.obsidian` 跟着迁移 |
| V3 | submodule | VCSOP 里能看到版本号 | submodule 要求 Obsidian 和 VS Code 用户都懂 Git 子模块，局域网/离线环境下容易出问题；不推荐 |

**6.3 三端设置。** 设置页新增“知识库”页签（网页端和 VS Code 共用同一页面代码；Obsidian 设置页新增同样的卡片），只放：vault 目录（浏览按钮）、站点名、打开知识库按钮、重建导航缓存按钮、缓存状态。qflab 设置不再出现在 qflab 自己的页面里，避免两处配置。

**6.4 旧插件清理。** `qf-vault/.obsidian/plugins/vibecodingsop` 是旧版 VCSOP 1.0.17（单体 `server.js`，端口 5501），vault 里没有任何 `vcsop` 数据块，也没有 `EdPau3/vcsop` 目录，基本从未使用。建议卸载，避免旧版 5501 服务和 14729 同时存在（这也是“Obsidian 里能启动两个服务”的一个来源）。新版 Obsidian 插件在 qf-vault 中启动时，数据目录会是 `qf-vault/EdPau3/vcsop/`，会和你的主数据目录分开。要么在插件设置里把 dataDir 指到 vault 外（需要插件支持绝对路径），要么不在 qf-vault 里用 VCSOP 编辑思维导图。这一点需要你确认 qf-vault 是否也作为 VCSOP 的工作 vault（Q3）。

## 7. 安全设计（B1 一期必做）

| 措施 | 内容 | 说明 |
| --- | --- | --- |
| S1 qflab 子树 CSP | 对 `/qflab/*` 响应加 `Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-<index.html 内联配置脚本哈希>'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' /qflab/; frame-ancestors 'self'` | Markdown 中粘贴的 `<script>` 无法执行；`connect-src /qflab/` 阻止 qflab 页面直接调用 VCSOP 写接口。`index.html` 的内联配置脚本用哈希放行；Docsify 的 `execScript`（插件脚本）需要确认与 CSP 兼容 |
| S2 写接口加固 | 所有 POST 接口校验 `Sec-Fetch-Site: same-origin` 或 `Origin` 等于本站，并要求自定义头 `x-vcsop-api: 1` | 防跨站提交（CSRF）；同源脚本仍可调用，所以 S2 是纵深防御，主要靠 S1 |
| S3 只读边界 | `/qflab/` 路由只读：不暴露任何写接口；vault 文件只返回允许的扩展名（md、图片、html、pdf 等），路径解析用 `realpath`，拒绝穿越；默认不返回 vault 内 `.obsidian/` | 避免泄露 Obsidian 配置或执行任意文件 |
| S4 导航缓存原子写 | 缓存写到数据目录，写入用原子写（同 VCSOP 现有 `writeAtomic`） | 避免半截 JSON |

## 8. Git 合并方式比较

| 方式 | 做法 | 体积 | 历史 | 风险 | 建议 |
| --- | --- | --- | --- | --- | --- |
| G1 无历史拷贝（推荐） | 只复制工作区文件到 `qflab/`（不含 `.git`、`qf-vault/`、`.analysis-tmp/`、`.manus/`、`qflab.config.json`），qflab 旧仓库在 GitHub（qflib）上冻结归档 | 新增约 11MB（`assets/` 10.9MB + `index.html` 等） | 不保留 | 低 | 推荐 |
| G2 filter-repo 保留历史 | 先用 `git filter-repo` 剔除 `qf-vault/`、PDF 等大文件，再以 subtree 或 `git read-tree` 合入 | 需先验证，预计可降到 10–30MB | 保留 | 中：重写历史需要先备份原仓库；Windows 上 filter-repo 需安装 Python 工具 | 只有在你需要“每一行代码的修改历史”时选 |
| G3 subtree 原样 | `git subtree add` 全量历史 | 新增 293MB | 保留 | 高：仓库变大 60 倍，推送慢，克隆慢 | 不推荐 |
| G4 submodule | `qflab` 作为子模块 | 小 | 保留 | 中：打包脚本、Obsidian 用户需要处理子模块 | 不推荐 |

注意：`qflab/assets/vendor/docsify/`（0.4MB）和 VCSOP 的 `vendor/` 约定不冲突，qflab 内部的 vendor 留在 `qflab/assets/vendor/` 即可，不动。

## 9. 入口设置备选方案

所有入口指向同一个地址：`http://localhost:14729/qflab/`（局域网用 `http://<主机>:14729/qflab/`）。

| 编号 | 入口位置 | 形式 | 优点 | 缺点 | 适合 |
| --- | --- | --- | --- | --- | --- |
| E1（推荐） | VCSOP 主工具栏，新增按钮（“知识库”，复用现有图标或新加 `icon-knowledge.png`），位置建议在 DeckScript 与 Slide 之间或“保存”上方 | 覆盖层 iframe，复用 `slidePanel.js` / `deckscriptPanel.js` 的模式，src 用相对路径 `qflab/` | 网页端、VS Code、Obsidian 三端一处代码；局域网可用；不跳出新窗口 | 工具栏按钮继续增加；docsify 在 iframe 内滚动、搜索快捷键需要实测 | 三端统一的主入口 |
| E2 | Obsidian 左侧 Ribbon 图标 + 独立 View（iframe 指向 `14729/qflab/`）+ 命令“打开知识库” | Obsidian 原生入口 | Obsidian 里全屏使用；与 VCSOP 视图并列 | 只覆盖 Obsidian；Ribbon 图标已较多 | Obsidian 常用入口 |
| E3 | VS Code 活动栏视图 / 命令面板命令“VCSOP: 打开知识库” | Webview 或外部浏览器 | 覆盖 VS Code | 活动栏拥挤；Webview 与 E1 重复 | 可选 |
| E4 | “打开”菜单 / 命令面板（Ctrl+Shift+P）加“打开知识库站点” | 新标签页打开 | 不占工具栏位置 | 不容易被发现 | 辅助 |
| E5 | Obsidian 设置页 / VCSOP 设置页新增“知识库”页签 | 设置页内的“打开知识库”按钮 + vault 目录配置 | 和配置放一起 | 不是快捷入口 | 必须做（配置用） |
| E6 | 浏览器书签 | 零开发 | 最简单 | 只在网页端 | 保底 |

推荐组合：E1 + E2 + E5 + E6（书签）。E3、E4 如果以后觉得需要再加。

按钮命名建议：“知识库”或“知识库（Paulolab）”；如果站名要改，配置里可改，按钮文字跟随配置。

## 10. 风险汇总

| 风险 | 方案 A1 | 方案 B1 | 缓解 |
| --- | --- | --- | --- |
| 三端行为不一致 | 高（进程管理各写一套） | 低 | B1 单服务 |
| 数据配置分散 | 高（2 份配置） | 低 | 配置进数据目录 |
| 服务写代码目录 | 中 | 消除 | 缓存写数据目录 |
| 同源越权 | 低（跨源 iframe，但跨源 iframe 也有反链/点击劫持风险） | 中 | CSP + 写接口加固 |
| 移植遗漏 | — | 中 | Python/Node 双跑对照全部页面 |
| Git 体积 | 中（取决于合并方式） | 中 | G1 无历史拷贝 |
| 依赖 Python | 高（每台机器都要装） | 消除 | — |
| 旧 5501 插件并存 | 中 | 中 | 卸载旧 vibecodingsop 插件 |

## 11. 需要你决策的问题

| 编号 | 问题 | 选项 | 推荐 |
| --- | --- | --- | --- |
| Q1 | 总体方案 | A1 保留 Python 独立服务 / A2 移植后仍两端口 / B1 移植 Node 挂子路径 | B1 |
| Q2 | Git 合并方式 | G1 无历史拷贝（旧仓库归档）/ G2 filter-repo 保留历史 | G1 |
| Q3 | vault 位置 | V1 保留 `qf-vault` 独立仓库、路径可配 / V2 移入数据目录 | V1 |
| Q4 | qf-vault 是否也作为 VCSOP 的工作 vault（思维导图、Slide 输出） | 是（需要把 dataDir 指到 vault 外的绝对路径，需扩展插件设置）/ 否（只在 Obsidian 里编辑知识库，VCSOP 另开工作 vault） | 否，数据只有一个位置 |
| Q5 | Python 脚本去留 | 移植后删除 / 保留为 `qflab/legacy-python/` 参考 | 删除（GitHub 上有历史可查） |
| Q6 | 入口组合 | E1+E2+E5+E6 / 其它组合 | E1+E2+E5+E6 |
| Q7 | 入口按钮位置与名称 | 工具栏新增“知识库”按钮，位置在 DeckScript 与 Slide 之间（或“保存”上方） | 你定 |
| Q8 | 是否一期做 CSP 与写接口加固 | 一期做 / 二期做 | 一期 |
| Q9 | 旧 vibecodingsop 1.0.17 插件 | 卸载 / 保留 | 卸载 |
| Q10 | URL 前缀 | `/qflab/` / 其它（如 `/kb/`、`/paulolab/`） | `/qflab/` |
| Q11 | 站名 | 继续 Paulolab / 改 | 继续 Paulolab |

## 12. 确认后的分期实施建议（仅供参考）

| 期 | 内容 | 验收 |
| --- | --- | --- |
| 一期 | 复制 qflab 代码到 `qflab/`（G1）、`basePath/alias/search.paths` 子路径化、Node 移植 `serve_http.py` 的静态与 md 服务、vault 路径配置、导航缓存到数据目录、`/qflab/` 路由、入口 E1+E2+E5、第 7 节 S1–S4 安全措施 | 同一 vault 下 Python 版与 Node 版首页、侧边栏、搜索结果、若干 md 页面输出一致；三端打开正常；局域网访问正常；安全测试用例（XSS、CSRF、路径穿越）通过；旧 5501 插件卸载 |
| 二期 | 移植 `dir_index.py`：目录列表指令、虚拟目录页、git 时间、分页 | 对所有“目录列表”页面做对照测试 |
| 三期 | `/api/qflab/rebuild` 手动重建缓存、补充测试 | 测试与三端实机验收 |

注：S1–S4 并入一期，因为 qflab 一挂进来就暴露同源风险。

## 附：调研依据（只读核对）

- `D:\github-code\qflab\README.md`（第 12、13 节）、`index.html`（`window.$docsify` 配置：name、basePath、alias、search namespace、loadSidebar）、`scripts/serve_http.py`、`scripts/preview_data.py`、`scripts/dir_index.py`、`scripts/site_config.py`、`scripts/stop_http.py`、`.gitignore`、`assets/breadcrumbs.js`、`assets/search.js`、`assets/course-nav.js`、`assets/vendor/docsify/dist/docsify.min.js`（hash 路由 `normalize()`、`getFile()` 拼接 basePath）。

- qflab Git：remote `https://github.com/edinlove/qflib.git`，`git count-objects -v` size-pack 263MiB。

- VCSOP：`hosts/server.js`（路由、Origin 校验、`/slides/` CSP）、`hosts/obsidian/main.js`（14729、dataDir、手动启动）、`hosts/extension.js`、`src/pages/main/slidePanel.js` / `deckscriptPanel.js`、`vite.config.mjs`、`scripts/build-frontend.js`、`scripts/build-vscode.js`。

- qf-vault：````grep "```vcsop"```` 无结果；无 `EdPau3/vcsop` 目录；`.obsidian/plugins/vibecodingsop` 为 1.0.17。

