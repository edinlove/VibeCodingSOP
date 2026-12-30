# VCSOP 框架与模板配置来源维护说明

> 适用版本：1.0（2026-12-24 文件系统/服务分离与第二轮框架管理之后）。本文是**框架（frameworks）与 Library 模板“每个值存在哪个文件、谁覆盖谁、来源徽标怎么判定”的唯一说明文档**。以后改动种子目录、meta.json、framework-config.json、promptTemplateConfig.json 等数据结构，请同步更新本文。
>
> 相关文档：[数据目录与框架管理方案（第三轮）](archive/2026-12-pre-1.0/original/VCSOP-数据目录与框架管理方案-第三轮.md)（设计决策与实施记录）；[Deck 框架模板说明](./reference/VCSOP-Deck框架模板说明.md)（框架内容介绍，**路径写法已过时**，以本文为准）；[README](../README.md)（构建、打包、部署）。

---

## 1. 两层数据：seeds（内置种子）与 vcsop（用户数据）

2026-12-24 起，**系统服务（代码）与文件系统（数据）分离**：

| 层 | 位置 | 是否进 Git / 插件包 | 谁写 | 作用 |
|---|---|---|---|---|
| 内置种子 | `seeds/`（项目根或插件包根） | **进**（Git 跟踪、随 VSIX/Obsidian 包发布） | 只有开发者（改代码时） | 出厂内置的 Library 模板、框架、默认分组/标签配置；升级时可被替换，不影响用户数据 |
| 用户数据 | `<数据目录>/vcsop/` | **不进**（`vcsop/.gitignore` 内容为 `*`，根 `.gitignore` 也忽略 `vcsop/`） | 运行时由服务端写入 | 用户的导图、模板库、框架、覆盖信息、备份、日志、交付包 |

原则：

1. **升级服务不会动用户数据**：换插件包只会替换 `seeds/`，`vcsop/` 原样保留。
2. **内置内容只补缺失、不覆盖已有文件**：启动时把 `seeds/library/`、`seeds/frameworks/` 中 `vcsop/` 里不存在的文件复制过去，已存在的文件一律不动（见第 5 节）。
3. **备份/迁移只需复制 `vcsop/` 整个目录**（包括其中的 `seed.json`，见第 7.6 节）。

### 1.1 数据目录（父目录）在三端如何确定

实际数据根 `WORK_DIR` 恒等于 **`<数据目录>/vcsop`**，三端统一：

| 端 | “数据目录”来源 | 实际数据根 |
|---|---|---|
| 网页（独立 `node server.js`） | 默认 = 项目根；`config.json` 的 `dataDir` 可改（相对路径按项目根解析，绝对路径原样） | `D:\github-code\vcsop\VibeCodingSOP\vcsop\` |
| 网页预览/测试（`VCSOP_STATIC_DIR=dist`） | `dist/` 的上一级 | `<项目根>/vcsop/` |
| VS Code 插件 | 设置 `md2mind.dataDir`（相对路径按第一个工作区）或侧边栏“选择…”保存的目录（绝对路径） | `<数据目录>/vcsop/` |
| Obsidian 插件 | 插件设置“数据目录”（相对 Vault 根，默认 `EdPau3`；填 `.` 表示 Vault 根） | `Vault/EdPau3/vcsop/` 或 `Vault/vcsop/` |

启动保护：

- 数据根若位于插件安装目录内 → 拒绝启动（升级插件会删掉旧包目录）。
- 启动时写探测，目录不可写（EACCES 等）给出明确原因。
- 若数据根在 Git 仓库内，自动写入 `vcsop/.gitignore`（`*`），防止用户数据被提交。
- **旧位置**（数据目录本身下的 `todos/`、`historylog/`、`library/`、`frameworks/`、`exports/`）只提示、不搬迁、不删除；1.0 没有历史用户，可手动清理。
- 环境变量 `MD2MIND_WORK_DIR` 直接指定 `WORK_DIR`（仅供测试/特殊部署，日常不要用）。

---

## 2. `vcsop/` 目录结构（用户数据）

```text
<数据目录>/vcsop/
├── seed.json                    # 种子台账：每个内置文件首次复制时的 sha256 + 版本 + 时间（来源判定依赖它）
├── .gitignore                   # 内容为 "*"，自我忽略
├── todos/                       # 导图（schema 2 Markdown），TodoList/画布读写
├── library/                     # Library 模板库
│   ├── promptTemplateConfig.json   # 分组（类型）/标签/作用域/模型/模板来源 的配置
│   ├── promptTemplateLibrary.json  # 模板条目（元数据 + 正文文件引用）
│   └── general/ rules/ llm-instructions/ snippets/   # 模板正文 md（按 Deck 用途分目录）
├── frameworks/                  # 框架
│   ├── framework-config.json       # 框架分组/标签/来源名称/卡片显示（设置 → 配置 → 框架分组&标签）
│   ├── framework.schema.json       # 从 seeds 复制的格式说明（只读参考，可删）
│   └── <框架目录>/                  # 每个子目录一个框架，目录名 = framework.json 的 id
│       ├── framework.json          # 骨架、变体、原值名称/描述/标签/适用场景（**唯一来源**）
│       ├── meta.json               # 卡片信息覆盖值 + 收藏/停用（框架页“编辑”写这里）
│       └── outline.md              # Markdown 大纲（框架页右侧预览）
├── historylog/                  # Builder / Deck 生成的文件（.md / .json）
├── exports/                     # Deck 交付包目录 exports/<bundleId>/（可随时重建，服务端不备份）
├── backups/
│   ├── todos/                   # 导图与框架配置/覆盖的保存前备份
│   ├── library/                 # 模板库、模板正文、补齐内置指令前的备份
│   └── historylog/
└── logs/                        # server.log、client.log（.1~.5 轮转）
```

备份命名：`<原文件名去扩展>.<yyyyMMdd-HHmmss-SSS>.<原因>.bak`，例如 `abc-tst2.20261224-104529-967.save.bak`。原因：`save`（保存）、`template`（模板正文写入）、`rename`（模板改文件名的旧文件）。每个文件默认保留最近 50 份（设置可调）。

---

## 3. `seeds/` 目录结构（内置种子）

```text
seeds/
├── library/
│   ├── promptTemplateConfig.json   # 默认 Library 配置（用户库缺失时整份复制）
│   ├── promptTemplateLibrary.json  # 17 个内置模板（general 12、rules 3、llmInstruction 1、snippets 2）
│   └── general/ rules/ llm-instructions/ snippets/*.md
└── frameworks/
    ├── framework-config.json       # 默认框架分组（通用与汇报 / 研究）、17 个标签、4 个来源名、卡片显示
    ├── framework.schema.json       # framework.json 格式说明
    └── generic/ academic-research/ paper-reading/ book-reading/
        ├── framework.json
        ├── outline.md
        └── README.md
```

注意：

- **`seeds/frameworks/index.json` 已删除**（2026-12-24 D3-A）。框架列表不再读手写索引，改为服务端扫描 `vcsop/frameworks/<目录>/framework.json`。
- `vcsop/frameworks/index.json` 若存在，是旧版遗留，**服务端不再读取**，可手动删除。
- `/api/frameworks/index.json` 仍保留为**运行时接口**（兼容旧客户端），内容由扫描结果即时生成，**不落盘**。
- 新增/修改内置框架时，`framework.json` 的 `id` 必须等于目录名（`scripts/check-package-assets.js` 会检查）；种子文件数量与必需文件由该脚本校验。

---

## 4. 每个值存在哪个文件（速查表）

### 4.1 框架

| 内容 | 文件 | 谁能改 | 说明 |
|---|---|---|---|
| 框架 ID、骨架 skeleton（title/hint/type/required/example/key）、变体 variants（id/name/include） | `vcsop/frameworks/<id>/framework.json` | 外部编辑器（应用只读） | 编辑后来源徽标变为“内置·已修改”（内置框架）。2026-12-25 起阶段 B/C 字段（slideBudget、narrative、readingMode、defaultTemplate、briefHints、节点 slideRole/layout/rel）已删除；变体按内容范围命名 |
| 卡片显示名称、描述、标签、适用场景、默认变体 | `vcsop/frameworks/<id>/meta.json` 的 `name/description/tags/useCases/defaultVariant` | 框架页卡片“编辑”按钮 | **覆盖值**；某项缺失 = 沿用 framework.json 原值 |
| 收藏、停用 | `vcsop/frameworks/<id>/meta.json` 的 `favorite/disabled` | 卡片 ☆ 与停用/恢复按钮 | 与“编辑”无关，不改变来源 |
| 分组名称、分组规则（标签关键字 + 框架 ID）、标签下拉列表、来源显示名、默认显示停用/每行列数/预览宽度 | `vcsop/frameworks/framework-config.json` | 设置 → 配置 → 框架分组&标签 | 只影响“框架”页的显示，不改任何框架文件 |
| 来源徽标（内置 / 内置·已修改 / 自定义 / 文件缺失） | 计算得出 | 不能手填 | 见第 6.1 节 |
| 框架列表、节点数、章节数 | 计算得出 | — | 扫描 framework.json 的 skeleton |

### 4.2 Library 模板

| 内容 | 文件 | 谁能改 | 说明 |
|---|---|---|---|
| 模板条目：标题、版本、类型、Deck 用途、片段类型、标签、作用域、描述、模型、正文文件引用、启用、收藏、排序号 | `vcsop/library/promptTemplateLibrary.json` | Library 导入/编辑弹窗 | 正文在独立 md 文件里 |
| 模板正文 | `vcsop/library/<general\|rules\|llm-instructions\|snippets>/<标题-版本-日期>.md` | Library 编辑弹窗 / 外部编辑器 | 改文件名时旧文件备份到 `backups/library`（原因 `rename`） |
| 分组（类型）、标签、作用域、模型、来源显示名 | `vcsop/library/promptTemplateConfig.json` 的 `promptTemplateType/promptTemplateTags/promptTemplateScope/promptTemplateModel/promptTemplateSources` | 设置 → 配置 → Library分组&标签 | `promptTemplateSources` 只能改名/排序，固定 4 个 id |
| 来源徽标（内置 / 内置·已修改 / 自定义） | 计算得出（`/api/library/sources`） | 不能手填 | 见第 6.2 节 |

---

## 5. 启动时的种子补齐流程（`seedUserData`）

每次服务启动（网页 `node hosts/server.js`、VS Code 启动、Obsidian 点“启动服务/重启”）依次：

1. 安全检查、写探测、确保 `vcsop/.gitignore`、旧位置只提示。
2. 遍历 `seeds/library/`、`seeds/frameworks/`：目标文件不存在 → 复制，并把 sha256 记入 `vcsop/seed.json` 的 `files`；已存在 → **跳过，绝不覆盖**。
3. 调用 `js/library-defaults.js`：按模板 ID 补齐缺失的内置 LLM 指令模板（只增不改；写库前把原库备份到 `backups/library`）。
4. 更新 `seed.json` 的 `version`（当前 appVersion）与 `seededAt`。

由此推论：

- 新版插件新增了内置框架/模板 → 下次启动自动补进 `vcsop/`。
- 新版插件修改了某个内置框架的内容 → **不会**覆盖你 `vcsop/` 里已有的同名文件；需要新内容时手动处理（见 7.2）。
- 删掉 `vcsop/` 中某个内置文件 → 下次启动会重新补回（来源恢复为“内置”）。

---

## 6. 来源徽标：设计初衷与判定规则

### 6.1 框架来源

`source` 由服务端 `buildFrameworkCatalog()` 计算：

| 条件 | 来源 |
|---|---|
| `seed.json.files` 中有 `frameworks/<目录>/framework.json`，且当前文件 sha256 与之相同 | 内置 |
| 有记录但 sha256 不同 | 内置·已修改 |
| 无记录（种子中不存在） | 自定义 |

**为什么要“内置·已修改”？** 它表示“这个框架原本是随系统发布的，但骨架文件 `framework.json` 被你（或新版本种子）改过”。用途：

1. 升级时知道哪些框架已经偏离出厂版本，新版种子更新内容时不会误覆盖你的修改。
2. 排查问题时能区分“系统自带的问题”和“本地改出来的问题”。
3. 想恢复出厂：用 `seeds/frameworks/<id>/framework.json` 覆盖即可（见 7.2）。

**它只比较 framework.json。** 在框架页“编辑”里改名称/描述/标签/适用场景/默认变体只写 `meta.json`，所以来源仍是“内置”，标题旁显示“·已编辑”作为提示。“收藏/停用”同理。

“文件缺失”是为缺失来源预留的显示名（当前扫描只会返回前三种），可在设置里改名。

来源显示名在 `framework-config.json` 的 `sources`（固定 id：`builtin`、`builtin-modified`、`custom`、`missing`），只能改名与排序。

### 6.2 Library 模板来源

`GET /api/library/sources` 按 `promptTemplateID` 推断：

1. ID 不在 `seeds/library/promptTemplateLibrary.json` 中 → 自定义。
2. ID 在种子库中，比较以下全部字段：`promptTemplateTitle`、`promptTemplateType`、`promptTemplateDeckRole`、`promptTemplateFragmentKind`、`promptTemplateEnabled`。
3. 再比较正文：有正文文件时，文件引用名必须与种子一致，且 `seed.json` 记录的校验值与当前文件 sha256 相同；无正文文件（inline）时比较 inline 文本。
4. 全部一致 → 内置；任一项不同 → 内置·已修改。

说明：

- 标签、描述、模型、作用域、版本、排序、收藏**不在**比较范围（它们属于个人使用习惯，改了不算修改内置）。
- **恢复内置模板**：只有**片段模板（snippets）**的编辑弹窗提供“查看内置原文 / 恢复内置内容”按钮（用种子原文覆盖正文，旧文件先备份）。其他模板需手动恢复：用 `seeds/library/<目录>/<文件>.md` 覆盖 `vcsop/library/<目录>/` 下的正文文件，并在编辑弹窗把标题/类型/Deck 用途/片段类型/启用改回与种子库一致（参考 `seeds/library/promptTemplateLibrary.json` 中同 ID 条目）。恢复后重新推断为“内置”。
- Library 只有三种来源（无“文件缺失”）；正文文件被删时，模板正文读取失败并提示，来源仍按 ID 判定。
- 显示名在 `promptTemplateConfig.json` 的 `promptTemplateSources`（固定 id：`builtin`、`builtin-modified`、`custom`、`missing`，Library 页面用前三个）。

---

## 7. 常见维护操作

### 7.1 在框架页编辑卡片信息（4.1“编辑按钮”）

框架卡片“编辑”（铅笔图标）→ 修改名称/描述/标签/适用场景/默认变体 → 保存，只写 `vcsop/frameworks/<id>/meta.json`。清空某项 = 删除覆盖，恢复 framework.json 原值（输入框的灰色占位提示即原值）。“恢复默认信息”清除全部覆盖值，保留收藏/停用。骨架请用外部编辑器改 framework.json。

### 7.2 修改或恢复内置框架骨架

- 修改：用外部编辑器改 `vcsop/frameworks/<id>/framework.json`（保持 id = 目录名、schema、skeleton/variants 合法），刷新框架页，来源变为“内置·已修改”。
- 恢复出厂：先停止服务，用 `seeds/frameworks/<id>/framework.json`（与 outline.md）覆盖 `vcsop/` 下同名文件；`meta.json` 可保留（不影响来源）。也可直接删除 `vcsop/frameworks/<id>/` 后重启，让种子自动补回（会丢失该框架的 meta.json 覆盖与收藏/停用）。

### 7.3 新增自定义框架

在 `vcsop/frameworks/` 新建目录（名字即 id），放入 `framework.json`（格式见 `framework.schema.json`）和 `outline.md`，刷新框架页。来源 = 自定义；自定义框架不能“停用”，不需要时把目录移出 `vcsop/frameworks/` 即可（建议先备份）。

### 7.4 框架分组、标签与卡片显示（4.2 中“设置里的标签”）

设置 → 配置 → 框架分组&标签：

- **框架分组**：名称 + 标签关键字 + 框架 ID。命中规则：框架“生效标签”（meta.json 覆盖后的 tags）包含任一关键字，或框架 ID 在列表中，即归入该组；按顺序取第一个命中；“常用”（收藏）固定最前，“其他”兜底。
- **框架标签**：只作为“编辑卡片信息”的标签下拉候选，不自动写入任何框架。
- **框架来源**：只能改名/排序（见 6.1）。
- **卡片显示**：默认是否显示已停用、每行 2/3/4 列、预览区宽度 25–60%。

保存写 `vcsop/frameworks/framework-config.json`（旧文件先备份）；框架页已打开时即时刷新。

### 7.5 为什么框架卡片有“两套标签、两段介绍”（4.2）

- **原值**：`framework.json` 的 `tags/description`（出厂或作者写的）。
- **覆盖值**：`meta.json` 的 `tags/description`（你在框架页“编辑”里改的）。

卡片、筛选、分组都使用**生效值**（有覆盖用覆盖，否则用原值）。两套同时保留，是为了让“恢复默认信息”随时可用，也能看出本地改了什么。`framework.json` 只描述内容骨架与变体；叙事、受众、页数、视觉等汇报配置属于阶段 B/C，不在框架中设置。

### 7.6 Library 模板来源（4.3）与备份/迁移

- 查看：Library 筛选栏“全部模板来源”；卡片“一般模板”右侧徽标；编辑弹窗“模板来源（只读）”。
- 改名：设置 → 配置 → Library分组&标签 → 模板来源（写入 `promptTemplateConfig.json` 的 `promptTemplateSources`）。
- **迁移/备份必须包含 `vcsop/seed.json`**：它是“哪些文件是出厂内置、出厂内容是什么、补入时的内置版本（`versions`）”的台账。丢失后，所有内置框架会变成“自定义”，内置模板会变成“自定义”；重启会重建台账，但只对与当前种子逐字一致的文件补记校验值与版本（内置来源保持正确），被改过或旧版的文件不补记（来源保守显示“内置·已修改”）。
- **`scripts/vcsop-data.js` 已按 vcsop/ 布局重写（工具 v2 / 包 v3，2026-12-24）**：export/verify/import/doctor/rollback 都按 `todos/ library/ frameworks/ historylog/ exports/ seed.json`（+ 可选 `backups/ logs/`）处理；详见 README「数据迁移工具」。整目录复制 `vcsop/` 仍是最简单的备份方式，二者任选。

### 7.7 内置片段新版提示（P2b 10.7，2026-12-24）

Library 内置模板（种子库中有同 ID）在编辑弹窗显示“内置对照”：**一致**（与内置默认相同）/ **有新版可用**（本机副本仍是首次补入的旧版，内置已升级）/ **本地修改**（你改过；若基于旧版修改且内置已升级，同时提示“有新版可用”）。卡片上出现“有新版”徽标；只有片段模板（`library/snippets/` 中的 snip-1、snip-2）提供“查看内置原文 / 查看差异 / 恢复内置内容”，恢复前自动备份，**不会静默覆盖**。判断依据：`/api/library/sources` 返回的 `updates`（`seed.json.versions` 记录补入时版本，`seed.json.files` 记录补入时校验值，与当前 `seeds/` 对比）。

### 7.8 节点挂载（2026-12-24）

- 存储：每个节点的 v2 元数据块内 `links` 数组，位于 `journal` 与 `body` 之间，为空不输出（旧文件读取后不受影响，往返逐字节一致）。
- 条目：`{id, type:"map"|"file"|"url", base?, path?, url?, title?}`。`map`/`file` 用 `base`（`workdir` 或 `absolute`）+ `path`；`url` 只接受 http/https。同一节点按类型+路径/网址去重，上限 50 条。
- 不落盘的东西：画布上被挂导图的“投影”只是内存展示（`_projected`），不写进当前文件；参考文件只存路径，不复制、不读取内容。
- Deck：生成 Deck（内容框架）时，选中节点及其整棵子树的挂载全部进入结构快照（与画布是否展开无关）；被挂导图全文作为“附属资料”输出到 md 文末“## 挂载资料”，JSON 在 `structure.nodes[].links`；检查清单“节点挂载”组列出 `LINK_MISSING / LINK_CYCLE / LINK_DEPTH / LINK_PARSE_ERROR`（均不阻断）。
- 体检：`node scripts/vcsop-data.js doctor` 新增 `bad-link`（格式非法）、`dangling-link`（挂载导图不存在，error）、`link-cycle`（warn）、`link-missing`（数据目录内相对参考文件不存在，warn）、`info link-external`（绝对/UNC 路径，迁移后可能失效）。
- 备份/迁移：挂载就是节点元数据的一部分，随 `vcsop/todos/*.md` 一起备份与迁移；绝对路径在 Mac/Windows 之间不会自动改写，迁移后由 doctor 提示。
- 远程访问：浏览器无法提供 Mac 本机文件的绝对路径（File System Access API 只返回句柄），且挂载路径按服务器电脑解析，所以“打开”始终选择服务器电脑上的文件，窗口顶部会明确提示。通过局域网从 Mac 等电脑打开 Windows 上的服务时，系统对话框只会出现在 Windows 上，因此服务端对非本机来源直接返回 `remote:true`，页面改用内置“选择本机文件”（浏览的是运行服务那台电脑的磁盘）。挂载中的绝对路径按“服务器电脑的路径”解释。
- 被挂导图更新：展开中的投影在窗口重新获得焦点时按 mtime 自动复查并重绘；收起后再展开、刷新页面也会读取最新文件。
- 本机文件浏览接口：`GET /api/dialog/browse?path=<绝对路径>`（只列目录条目：名称、是否文件夹、大小；不返回文件内容），供内置“选择本机文件”窗口使用；系统对话框失败时自动打开。

---

## 8. 排查速查

| 现象 | 原因 | 处理 |
|---|---|---|
| 内置框架突然显示“内置·已修改” | `framework.json` 被外部编辑器改过；或换行符/编码变化 | 需要原版就按 7.2 覆盖；不需要则保留 |
| 所有框架都显示“自定义” | `seed.json` 丢失/损坏，或 `vcsop/` 被单独复制时漏了它 | 见 7.6 |
| 框架列表为空 | `vcsop/frameworks/<id>/framework.json` 不存在或 JSON 损坏 | 检查文件；重启补齐种子 |
| 框架页找不到手写 index.json 的修改 | D3-A 起不再读取 index.json | 把信息写进 framework.json 或 meta.json |
| Library 模板显示“内置·已修改” | 标题/类型/Deck 用途/片段类型/启用或正文被改 | 编辑弹窗“恢复内置内容”只恢复正文；字段需手动改回 |
| 启动提示“发现旧位置数据” | 数据目录本身下有旧版 `todos/library/...` | 只提示，不搬迁；手动确认后处理 |
| 挂载图标带红点 / “文件缺失” | 被挂导图被删除、改名或移动 | 重新打开“挂载编辑”改为新路径或删除该条；`doctor` 的 `dangling-link` 可列出 |
| 点导图图标提示“循环引用” | 被挂导图链回到了当前文件（或 A↔B 互挂） | 设计如此（来源路径栈防死循环），删除其中一条挂载 |
| 参考文件“打开”没有弹出系统对话框 | Windows 下 `.ps1` 中文标题按 ANSI 读取导致解析失败（2026-12-24 已改为 UTF-8 BOM）；macOS 未授权“自动化/控制其他应用”（-1743）；远程/无 GUI 会话；120 秒超时 | 2026-12-24 起会自动切换到内置“选择本机文件”窗口（可浏览任意本机文件夹），也可“粘贴路径”；macOS 可在“系统设置 → 隐私与安全性 → 自动化”允许宿主后重试系统对话框 |
