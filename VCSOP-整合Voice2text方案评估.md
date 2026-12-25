# VCSOP 整合 Voice2text 方案评估（待决策，未实施）

> 状态：2026-12-26 只读调研结论。未修改任何项目文件，未提交、未发布。实施前需你确认第 10 节的问题。
> 范围：Voice2text 以什么方式进入 VCSOP 仓库、以几个服务几个端口运行、数据（配置、缓存、输出）放哪里、入口放哪里、有什么风险。不包含页面 UI 细节，那些放到确认方案之后。

## 0. 结论摘要

Voice2text 是一个 Python 命令行工具（包名 `shellus-voice2text`，版本 1.0.3），调用火山引擎“豆包录音文件识别”API，把课程录音转成带时间戳和说话人标签的逐字稿，并生成存疑清单和运行报告。它本质上不是“服务”，而是“一个会长时间运行的批处理任务”：标准版最长轮询 3 小时，闲时版要分“提交”和“查询”两步、最长 24 小时返回。

它和 VCSOP 的差异有四处：

| 差异 | Voice2text | VCSOP |
|---|---|---|
| 运行时 | Python 3，依赖 `requests`、`boto3`、`tqdm`，可选 `ffmpeg` | Node，零运行时依赖 |
| 运行形态 | 命令行，一跑到底或提交后退出 | 常驻 HTTP 服务，三个宿主复用 |
| 配置与缓存 | `~/.voice2text/`（用户主目录） | `<数据目录>/vcsop/` |
| 会写文件 | 逐字稿写回音频所在文件夹，运行报告写进 `WorkStation/`（在 Git 里） | 只写数据目录 |

还有一个关键点：它每次调用都要花钱，并且要把音频上传到火山引擎 TOS 对象存储（当前代码上传后不删除对象）。

基于这些，我推荐 **方案 B1：一个 Git、`voice2text/` 子目录、核心逻辑移植成 Node，作为 VCSOP 唯一服务（14729）里的“转写任务”，配一个 `voice2text.html` 页面**。推荐理由：

| 你关心的点 | B1 的做法 | 结果 |
|---|---|---|
| 三端统一 | 网页端、Obsidian、VS Code 打开的是同一个服务，转写任务和页面天然三端一致 | 不需要三端各写进程管理 |
| 数据不落两处 | 配置、任务缓存、临时文件都放 `<数据目录>/vcsop/voice2text/`；逐字稿只写回音频所在文件夹这一处 | 只记一个数据目录 |
| 一个服务一个端口 | 不做独立进程，任务在服务内异步执行 | 只用 14729 |
| 与你现有的内容流水线衔接 | 逐字稿可以直接作为 DeckScript 的输入 a（全量内容脚本） | 语音 → a → b → c → Slide 一条线 |

项目体积很小（`.git` 2.7MB，历史只有 3 次提交），带历史合并的代价很低，这一点和 qflab 不同。

## 1. 现状对照

| 维度 | 内容 |
|---|---|
| 入口 | 命令行 `voice2text <目录或文件>`；另有 `voice2text init` 初始化配置 |
| 模式 | WorkStation 模式（按一级子文件夹聚合，每个子文件夹 = 一节课，放多段录音和可选的 `course-context.json` 热词/摘要）；逐文件模式 |
| API 档位 | `standard`（默认，3 小时内返回，阻塞轮询，说话人分离准确）；`idle`（24 小时，`--submit-only` 提交后退出，`--check` 查询一次即退出；实测说话人分离不准） |
| 输出 | `<音频名>.txt/.srt/.json/.lrc`、`<音频名>-存疑清单.md`，写回音频同目录；`voice2text-report.md` 写到 WorkStation 根目录（逐文件模式写到当前目录） |
| 缓存 | `~/.voice2text/tasks.json`（文件 SHA256 → 任务状态）、`results/<request_id>.json`（API 原始结果）、`tmp/`（转码临时 mp3） |
| 配置 | `~/.voice2text/config.json`：`api_key`、`resource_id`、TOS 的 endpoint/bucket/access_key/secret_key/region、并发数；环境变量只做兜底 |
| 依赖 | `requests`（HTTP）、`boto3`（S3 兼容客户端，用于上传 TOS 并生成预签名 URL）、`tqdm`（进度条）；`ffmpeg`/`ffprobe`（m4a 被拒时转 mp3、其他格式强制转码、图片压缩） |
| 为什么需要 TOS | 火山引擎 API 的 `audio.url` 只接受公网可下载 URL，本地文件必须先上传对象存储 |
| 已知限制 | 闲时版说话人分离不准；图片上下文未启用；极速版未实现；存疑清单只有“确定/不确定”二值 |
| 代码量 | `volc_asr/cli.py` 28.9KB（约 660 行）、`core.py` 19.7KB（约 560 行）、`cache.py` 2KB，合计约 1300 行 |
| 仓库 | remote `https://github.com/edinlove/Voice2text.git`，main，3 次提交（2026-10-17 至 10-18）；工作区有未提交改动（README、`WorkStation/voice2text-report.md`）；`WorkStation/voice2text-report.md` 在 Git 里，每跑一次就脏 |
| 体积 | 工作区约 21MB，其中 `Voice2txtStorage/` 20.8MB 是测试音频（mp3 9MB×2、m4a 1.5MB 等），`docs/plans/` 是实施计划文档 |
| 本机状态 | 当前 Windows 上不存在 `~/.voice2text/`，说明你主要在 Mac 上运行它 |

## 2. 核心矛盾

**2.1 不是服务，是长任务。** 它没有常驻进程，一次运行可以持续几小时。合并时真正要设计的不是“启动哪个端口”，而是“VCSOP 服务里怎么托管异步任务”：提交、轮询、持久化状态、服务重启后恢复、页面显示进度。

**2.2 Python 依赖在三个宿主上都不存在。** VCSOP 的三个宿主打包时都不带 Python；VS Code 和 Obsidian 也不保证有可用的 `python`。如果要保留 Python 版，就得在每个宿主里配置解释器路径、`pip install` 依赖，Windows 上还会遇到 Microsoft Store 版 Python 的别名问题。

**2.3 配置和缓存放在用户主目录。** `~/.voice2text/` 与 VCSOP 的“数据目录”是两套位置，违背“数据坚决不能落在两个地方”。其中 `config.json` 含火山引擎 API Key 和 TOS 密钥，属于敏感数据，必须只存在一处、只由服务端读取。

**2.4 输出写进音频文件夹和 Git 目录。** 逐字稿写回音频文件夹这一点是合理的（一处生成、一处使用），但运行报告写进 `WorkStation/`，而 `WorkStation/` 在 Git 里，会造成仓库经常变脏。合并后报告应写到数据目录。

**2.5 花钱与密钥。** 每次转写都调用付费 API，TOS 上传对象当前不删除。VCSOP 服务对局域网开放（你的 Mac 会访问 `http://<主机>:14729`），任何能打开页面的人都能触发转写。页面和接口必须防止误触、防跨站调用，并显示任务状态和成本提示。

**2.6 大文件。** 单段录音可能几十 MB，超过 VCSOP 服务 20MB 的请求体上限。所以不能“浏览器上传音频再转写”，而应由用户在服务器电脑上选择文件夹，服务端直接读本地文件（沿用 VCSOP 现有“打开文件/浏览目录”对话框机制，远程访问时走内置浏览）。

**2.7 云 API 与“本项目不调用大模型”的边界。** 火山引擎 ASR 是语音识别 API，不是大模型；DeepSeek 等大模型仍属于阶段 D。但两者都涉及“本项目直接调用外部付费 API”，API Key 的存放方式、服务端调用、前端不暴露密钥这些规则应统一。

## 3. 方案 A：一个 Git，两个独立服务、两个端口

两个项目代码进同一个仓库，Voice2text 仍然独立运行。

### A1 把 Python CLI 包成一个常驻 HTTP 服务

| 项目 | 内容 |
|---|---|
| 做法 | 新增一个 Python HTTP 服务（例如 `voice2text/serve.py`，端口 8000 之后的下一个可用端口），提供提交、查询、列表接口；三端宿主负责拉起和停止；VCSOP 页面用 iframe 嵌入 |
| 优点 | Python 逻辑不改；可以和 qflab 共用 Python 运行时 |
| 缺点 | 三端都要写进程管理（和 qflab 方案 A1 同样的问题）；新增 Python 服务代码；两套配置（VCSOP 数据目录 + `~/.voice2text`）；两个端口、两个防火墙规则 |
| 风险 | 高 |

### A2 保留 CLI，由 VCSOP 服务每次 spawn `python -m volc_asr`

| 项目 | 内容 |
|---|---|
| 做法 | `hosts/server.js` 新增 `/api/voice2text/*`，每次调用 `child_process.spawn('python', ['-m','volc_asr', ...])`，解析 stdout 或读取生成的报告文件 |
| 优点 | Python 代码不改；单端口；三端统一（服务端都一样） |
| 缺点 | 仍然依赖每台机器上的 Python 和 `boto3`；进度只能靠解析 stdout，脆弱；进程退出、超时、宿主崩溃时的子进程清理都要自己处理；Windows 上 `python` 可能指向 Store 占位程序；打包后的插件不带 Python |
| 风险 | 高：在你的 Mac 和 Windows 上都要保证 Python 环境一致 |

## 4. 方案 B：一个 Git、一个目录、一个服务、一个端口

### B1 移植成 Node，作为 VCSOP 服务内的转写任务（推荐）

| 项目 | 内容 |
|---|---|
| 做法 | 代码放 `voice2text/`（或 `js/voice2text/`）；`hosts/server.js` 新增 `/api/voice2text/*` 与页面 `voice2text.html`；任务在服务进程内用异步函数执行，状态持久化到数据目录；前端轮询任务状态 |
| 需要移植的部分 | HTTP 提交/查询（Node 内置 `fetch`，替代 `requests`）；TOS 上传与预签名 URL（用 `node:crypto` 实现 S3 SigV4，或引入 AWS SDK）；进度显示（改为任务状态推送，替代 `tqdm`）；转码（调用 `ffmpeg` 子进程，逻辑同 Python 版）；输出格式化（txt/srt/lrc/json、存疑清单、报告） |
| 规模 | 约 1000–1300 行 Node（核心逻辑）+ 服务端接口约 300 行 + 页面约 800–1200 行 + 测试约 300 行 |
| 优点 | 一个进程、一个端口；三端天然一致；配置、缓存、密钥都在数据目录；可以和 VCSOP 的文件对话框、Markdown 预览、HistoryLog、DeckScript 直接打通 |
| 缺点 | 需要一次性移植；TOS SigV4 需要对照 Python `boto3` 的输出做验证；`ffmpeg` 仍是可选外部依赖（只在转码时需要） |
| 风险 | 中：可通过“同一批音频，Python 版与 Node 版逐字段对比请求参数、输出文件、tasks.json”的对照测试降低风险 |

### B2 Node 服务 spawn Python CLI（不推荐）

本质是 A2 加一个页面，没有消除 Python 依赖。不推荐。

## 5. B1 的设计要点

### 5.1 数据布局（全部在数据目录，三端共用）

```
<数据目录>/vcsop/voice2text/
├── config.json        # api_key、resource_id、TOS 配置、并发、ffmpeg 路径；仅服务端读取，前端只回显掩码
├── tasks.json         # 文件 SHA256 → { request_id, status, mode, fmt, file, updated }
├── results/<rid>.json # API 原始结果
├── tmp/               # 转码临时 mp3（完成或失败后清理）
└── reports/           # voice2text-report.md 运行报告（不再写进 WorkStation）
```

逐字稿、存疑清单仍写回音频所在文件夹（生成物与音频在同一处，只有一个位置）。如果需要把逐字稿集中到 `exports/`，做成可选开关。

### 5.2 配置迁移

你 Mac 上已有的 `~/.voice2text/config.json` 不自动搬（VCSOP 规则：发现旧位置只提示）。设置页提供“从旧配置导入”：选择或粘贴文件内容，服务端解析后写入数据目录，前端不回显密钥原文。旧 `tasks.json`、`results/` 不迁移（已完成的结果已经写成逐字稿，缓存的唯一作用是不重复付费，可以重新提交或手动跳过）。

### 5.3 任务状态机与接口

| 状态 | 含义 |
|---|---|
| `queued` | 已加入队列 |
| `uploading` | 正在上传 TOS（大文件显示进度） |
| `transcoding` | ffmpeg 转码中 |
| `submitted` | 已提交，有 `request_id` |
| `polling` | 正在轮询结果 |
| `done` / `failed` / `timeout` / `canceled` | 终态 |

接口草案（写接口一律校验 `Origin` 和自定义头 `x-vcsop-api: 1`，防局域网跨站触发付费任务）：

| 接口 | 方法 | 功能 |
|---|---|---|
| `/api/voice2text/config` | GET/POST | 读（掩码）/ 保存配置 |
| `/api/voice2text/scan` | POST | 扫描 WorkStation 目录，返回子文件夹、音频、缓存状态、`course-context.json` 是否存在 |
| `/api/voice2text/submit` | POST | 提交选中的音频或子文件夹（mode、fmt、force） |
| `/api/voice2text/check` | POST | 查询一次 pending 任务（对应 `--check`） |
| `/api/voice2text/tasks` | GET | 任务列表（页面轮询，间隔 1–2 秒） |
| `/api/voice2text/cancel` | POST | 取消排队或轮询中的任务 |
| `/api/voice2text/tos-cleanup` | POST | 清理已完成任务在 TOS 上的对象 |

服务重启后从 `tasks.json` 恢复：`submitted`/`polling` 任务继续轮询，`uploading`/`transcoding` 标为中断需重新提交。

### 5.4 TOS 上传

两种做法：

| 做法 | 优点 | 缺点 |
|---|---|---|
| N1 自己实现 SigV4 预签名 PUT（约 150 行，`node:crypto`） | 零依赖，VSIX/Obsidian 包体积不变 | 需要对照 `boto3` 输出做 golden 测试 |
| N2 引入 `@aws-sdk/client-s3` | 现成可靠 | 依赖树较大（打包后约 10MB+），需要打包脚本处理 node_modules |

推荐 N1。另外建议默认“转写完成后删除 TOS 对象”（你的 README 也强调要尽快清理），避免存储费用和隐私问题。

### 5.5 与内容流水线的衔接

这是整合的主要收益。第一阶段只做“导出”，第二阶段再做“联动”：

| 阶段 | 内容 |
|---|---|
| 导出 | 转写页支持把逐字稿复制/另存到 DeckScript 工作目录或 `exports/voice2text/` |
| 联动（可选） | 在 DeckScript “面向对象脚本工作目录”里直接把逐字稿选为输入 a；存疑清单作为 Markdown 预览打开；运行报告进入 HistoryLog |

## 6. 安全与成本

| 措施 | 内容 |
|---|---|
| 密钥只存服务端 | 前端接口只返回“已配置/未配置”和掩码；日志不打印密钥；`config.json` 不进 Git（数据目录本身在仓库外） |
| 付费操作二次确认 | 页面提交按钮前显示“将转写 N 段音频，模式 standard，预计上传 X MB”；默认勾选完成后清理 TOS |
| 防跨站触发 | 所有写接口校验 `Origin`（不存在时拒绝）与 `x-vcsop-api: 1`；读接口可放宽 |
| 局域网 | 远程浏览器可以用，但对话框、文件浏览都在服务器电脑上（沿用现有机制）；页面显示“文件在服务器端读取”提示 |
| 并发上限 | 沿用 `max_concurrent_tasks` 默认 3，页面可调 |
| 路径校验 | 扫描和转写只允许配置目录下的音频文件，路径解析用 `realpath`，拒绝穿越 |

## 7. Git 合并方式

| 方式 | 体积 | 历史 | 风险 | 建议 |
|---|---|---|---|---|
| G1 带历史合并（subtree 或 `git read-tree`） | 新增约 2.7MB（含历史），工作区约 40KB（不含测试音频） | 保留 3 次提交 | 低 | 推荐 |
| G2 无历史拷贝 | 更小 | 不保留 | 低 | 可选 |

无论选哪种，以下内容不进 VCSOP 仓库：`Voice2txtStorage/`（20.8MB 测试音频，移到数据目录或 `test/fixtures/voice2text/` 只留小片段）、`.DS_Store`、`__pycache__/`、`shellus_voice2text.egg-info/`、`WorkStation/`（工作目录，含运行报告）、`大模型录音文件识别标准版API.md`（移到 `voice2text/docs/`）。合并前需要你先处理 Voice2text 工作区未提交的改动，或者我们按当前工作区文件复制。

目录名建议 `voice2text/`，URL 页面为 `/voice2text.html`。

## 8. 入口设置备选方案

页面只有一个，三端共用。所有入口指向 `http://localhost:14729/voice2text.html`（局域网用 `http://<主机>:14729/voice2text.html`）。

| 编号 | 位置 | 形式 | 优点 | 缺点 |
|---|---|---|---|---|
| E1（推荐） | VCSOP 主工具栏，放在“Table视图”与“DeckScript”之间 | 覆盖层 iframe，复用 `deckscriptPanel.js` 模式 | 与流水线顺序一致（语音 → a → b → c）；三端共用 | 工具栏继续变长 |
| E2 | “打开”菜单 / 命令面板 | 新标签页 | 不占工具栏 | 不好发现 |
| E3 | Obsidian Ribbon 图标、命令“VibeCodingSOP: 打开语音转写”、设置页卡片 | iframe 视图 | Obsidian 原生入口 | 只覆盖 Obsidian |
| E4 | VS Code 命令 | 新标签页或 Webview | 覆盖 VS Code | 与 E1 重复 |
| E5 | 浏览器书签 | 零开发 | 最简单 | 只在网页端 |
| E6 | DeckScript “面向对象脚本工作目录”里的“导入逐字稿”按钮 | 跳转到转写页或直接选文件 | 贴近使用场景 | 属于联动功能 |

推荐组合：E1 + E3（Obsidian 命令与设置卡）+ 设置页“语音转写”页签（配置用）+ E5 书签。E6 放二期。

页面建议两个页签（参照 DeckScript 页结构）：

| 页签 | 内容 |
|---|---|
| 语音转写 | 工作目录（默认 WorkStation，可“打开”其他文件夹）→ 子文件夹/音频列表（带缓存状态、上下文 JSON 标记）→ 参数（模式、格式、并发、强制重跑）→ 底部“开始转写”/“查询结果”；下方任务状态表 |
| 转写记录 | 已完成逐字稿列表（文件、时长、时间、存疑数），支持 Markdown 预览、复制、导出 |

设置页新增“语音转写”页签：API Key、resource_id、TOS 配置、并发、ffmpeg 路径、数据位置（只读显示）、导入旧配置、测试连接。

## 9. 风险汇总

| 风险 | A1 | A2 | B1 | 缓解 |
|---|---|---|---|---|
| 三端依赖 Python | 高 | 高 | 消除 | — |
| 进程管理复杂 | 高 | 中 | 低 | 服务内异步任务 |
| 数据分散 | 高（`~/.voice2text`） | 高 | 消除 | 数据目录 |
| 密钥泄露 | 中 | 中 | 低 | 只存服务端、掩码 |
| 跨站触发付费 | 中 | 中 | 中 | Origin + 自定义头 |
| 移植遗漏 | — | — | 中 | Python/Node 对照测试 |
| TOS SigV4 实现错误 | — | — | 中 | 对照 boto3 golden 测试 + 真实桶联调 |
| TOS 存储费用 | 中（不删除） | 中（不删除） | 低 | 默认完成后删除 |
| 服务重启丢任务 | 中 | 中 | 低 | tasks.json 持久化 |

## 10. 需要你决策的问题

| 编号 | 问题 | 选项 | 推荐 |
|---|---|---|---|
| Q1 | 总体方案 | A1 Python 常驻服务 / A2 每次 spawn CLI / B1 Node 移植内嵌 | B1 |
| Q2 | Git 合并方式 | G1 带历史 / G2 无历史 | G1（代价小） |
| Q3 | `Voice2txtStorage/` 测试音频（20.8MB） | 不入库，移到数据目录 / 只留小片段入库 | 不入库 |
| Q4 | 配置、缓存、报告位置 | `<数据目录>/vcsop/voice2text/` | 是 |
| Q5 | 逐字稿输出位置 | 写回音频所在子文件夹（沿用现状）/ 集中到 `exports/` | 写回源文件夹，可选再导出 |
| Q6 | TOS 上传实现 | N1 自写 SigV4（零依赖）/ N2 AWS SDK | N1 |
| Q7 | 转写完成后是否默认删除 TOS 对象 | 是 / 否 | 是 |
| Q8 | 入口组合与按钮名 | E1+E3+设置页+书签；“语音转写”或“Voice2text”；位置在 Table视图与 DeckScript 之间 | 你定 |
| Q9 | 闲时版（idle）是否保留 | 保留（省钱但说话人分离不准）/ 只保留标准版 | 保留，页面上标红提示 |
| Q10 | Python 原版去留 | 移植验证后删除 / 留作 `voice2text/legacy-python/` 参考 | 删除（GitHub 上有历史） |
| Q11 | 与 DeckScript 联动 | 一期只做导出 / 一期就做“直接选为输入 a” | 一期只做导出 |
| Q12 | 是否支持浏览器录音直接转写（新增功能） | 一期不做 / 做 | 不做，以后再说 |

## 11. 确认后的分期实施建议（仅供参考）

| 期 | 内容 | 验收 |
|---|---|---|
| 一期 | 复制代码（G1）、Node 移植提交/查询/轮询/输出/缓存/报告、TOS SigV4、配置页与“语音转写”页签、`/api/voice2text/*`、入口 E1+E3、安全措施（第 6 节）、`ffmpeg` 可选 | 同一批音频 Python 版与 Node 版：请求参数一致、txt/srt 输出逐字一致、缓存命中行为一致；三端打开正常；局域网访问正常 |
| 二期 | WorkStation 扫描页签完善、转写记录页签、导出到 DeckScript/exports、TOS 清理 | 页面实机检查 |
| 三期 | 与 DeckScript 联动（直接选为输入 a）、报告进 HistoryLog | 测试与实机验收 |

## 附：调研依据（只读核对）

- `D:\github-code\vcsop\Voice2text\README.md`、`pyproject.toml`、`.gitignore`、`volc_asr/cli.py`、`volc_asr/core.py`、`volc_asr/cache.py`、`docs/plans/*`（维护计划一、二）、`WorkStation/voice2text-report.md`。
- Voice2text Git：remote `https://github.com/edinlove/Voice2text.git`，3 次提交，`git count-objects` size 2.62MiB，工作区 2 个文件未提交。
- 本机：`%USERPROFILE%\.voice2text` 不存在。
- VCSOP：`package.json`（零运行时依赖、files 白名单）、`hosts/server.js`（`MAX_BODY_SIZE = 20MB`、对话框接口 Origin 校验）、`index.html`（工具栏按钮顺序：新建、打开、框架、Markdown预览、TodoList、Prompt、Table视图、DeckScript、Slide、保存、设置）、`hosts/obsidian/main.js`（Ribbon 图标、命令）、`vite.config.mjs`（8 个页面入口）、`src/pages/main/deckscriptPanel.js`（覆盖层 iframe 模式）。
