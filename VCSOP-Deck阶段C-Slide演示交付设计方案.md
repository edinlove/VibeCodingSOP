# c

> 2026-12-25 编写。依据：你提出的 4 项需求、`pkuppt`（pku_ppt_try，下载于 `D:\github-code\vcsop\pkuppt`）源码阅读结果、DeepSeek 官方 API 文档（2026-12-25 核对：当前模型为 `deepseek-v4-pro`、`deepseek-flash`；旧名 `deepseek-chat`/`deepseek-reasoner` 已于 2026-07-24 停用）。阶段 A、B 的剩余工作（P5 回归、三宿主实机验收等）全部推迟，不在本方案内。本方案只讨论设计，未移动任何文件、未改代码、未改用户数据。

## 1. 阶段 C 的流程

```
全量内容脚本 a  ──(AI，项目外)──►  面向对象内容提示词 b（本项目）──(AI，项目外)──►  面向对象内容脚本 c
                                                                                  │（md，页级结构 + 文末 JSON 附录）
                                                                                  ▼
                                        ┌──────────────── 本项目 Slide（阶段 C）────────────────┐
                                        │ 读 c → 生成幻灯片 JSON → 校验/调整节奏 → 套模板编译 HTML │
                                        │ → 保存到 vcsop/slides/<id>/ → SlideLibrary 预览/下载/删除  │
                                        └───────────────────────────────────────────────────────┘
                                                                                  │
                                                            DeepSeek（用户配置的 API Key）
```

与阶段 B 的区别：阶段 B 不调用大模型，只产出提示词；阶段 C 第一次在本项目里调用大模型，把 c 直接编译成交付物（HTML 幻灯片包，可浏览器打印为 PDF，后续可加 PPTX）。

## 2. pku_ppt_try 的机制（读源码结论）

| 部分 | 作用 | 文件 |
| --- | --- | --- |
| LLM 调用 | 把文稿（≤30000 字符）交给 DeepSeek，`response_format=json_object`，温度 0.4，关闭思考模式；返回一份“通用幻灯片 JSON”（generic slide_json） | `src/llm/deepseek.py`、`src/llm/mock.py` |
| 系统提示词 | 规定了 JSON 结构（cover/contents/section/content/closing）、10 种布局及其“使用前v置条件”（没有真实数据不许用 kpi-grid/stat-highlight 等）、标题/正文/备注字数、每份 16–28 页、禁止编造数字、同布局最多连续 2 页 | `deepseek.py` 里的 `SYSTEM_PROMPT` |
| 节奏调整 | 同一布局连续 3 页以上时自动换一个内容也合适的布局，不编造数据 | `src/renderer/diversify.py` |
| 渲染 | 每套模板一个 Python 渲染器，把 generic JSON 变成完整 `index.html`；没有专用渲染器的模板走通用渲染器 | `src/renderer/*.py`、`html_ppt_generic.py` |
| 模板 | 17 套 html-ppt 完整模板（课程、周报、技术分享、学术、演示者模式等），共享 `base.css`、`runtime.js`、动画、JSZip；另有 PKU 红答辩模板（`deck-stage.js`，读 `data/slides.json`） | `templates/html-ppt/`、`pku-red-defense-ppt/` |
| 运行时 | 键盘翻页、概览、演示者模式（S：讲稿+计时+下一页）、N 快捷备注、F 全屏、一键导出 PDF（浏览器打印，1280×720 一页一张）、导出 zip（JSZip 本地优先） | `templates/html-ppt/shared/assets/runtime.js` |
| 导出 | 复制模板共享资源 + 模板 `style.css` + 生成的 `index.html` | `src/exporter/__init__.py` |
| 许可证 | html-ppt-templates：MIT（保留 LICENSE 即可）；pku_ppt_try 本体：**未声明许可证**；PKU 红模板：无许可证且含校徽/校园照片 | — |

关键发现（决定移植方式）：

1. 运行时和模板都是纯静态 HTML/CSS/JS，不需要 Python；**只有“调用 LLM”和“生成 index.html”是 Python 代码**，两者都能用零依赖 Node 重写。

1. `fonts.css` 引用 Google Fonts（8 个 @import），交付物会联网加载字体，违反本项目离线优先原则，必须替换为系统字体栈。

1. JSZip 已经是“本地 `assets/jszip.min.js` 优先、CDN 兜底”，交付物离线可用。

1. pku_ppt_try 本体没有许可证，**不直接复制它的 .py 文件**；按“参考逻辑、用 JS 重写”的方式移植（提示词是文本规则，会改写成本项目自己的版本）。

## 3. 从 pkuppt 移动到本项目的文件清单

目标根目录：`vendor/pku-ppt/`（第三方只读资源，打包时复制到三宿主包内）。`vendor/` 不进 Vite 构建，由 `build-frontend.js` / 打包脚本原样复制。

### 3.1 必须移动（一期）

| 源（pkuppt） | 目标（本项目） | 大小 | 处理 |
| --- | --- | --- | --- |
| `templates/html-ppt/shared/assets/base.css` | `vendor/pku-ppt/shared/assets/base.css` | 21 KB | 原样 |
| `templates/html-ppt/shared/assets/runtime.js` | 同上 | 53 KB | 原样 |
| `templates/html-ppt/shared/assets/jszip.min.js` | 同上 | 98 KB | 原样 |
| `templates/html-ppt/shared/assets/animations/` | 同上 | 23 KB | 原样 |
| `templates/html-ppt/shared/assets/fonts.css` | 同上 | 0.9 KB | **改写**：系统字体栈（Inter→系统无衬线，Noto Serif SC→Songti SC/STSong/SimSun，JetBrains Mono→Consolas/Menlo），不留外链 |
| `templates/html-ppt/<17 个模板>/style.css + manifest.json` | `vendor/pku-ppt/templates/<id>/` | 约 120 KB | 原样 |
| `html-ppt-templates/LICENSE` | `vendor/pku-ppt/LICENSE-html-ppt.txt` | 1 KB | 保留版权声明 |
| `src/llm/deepseek.py` 的 `SYSTEM_PROMPT` | 改写为 `seeds/slide/prompts/deck-system.md`（内置提示词，可被用户覆盖到 `vcsop/slides/prompts/`） | 约 10 KB | 参考后重写，增补 c 的页类型映射与“数字必须来自 c” |

### 3.2 参考后在本项目重写（不复制文件）

| 源 | 目标（本项目代码） | 说明 |
| --- | --- | --- |
| `src/llm/deepseek.py` 调用逻辑 | `hosts/server.js` + `hosts/llm/deepseek.js` | Node `https` 零依赖；`POST {baseUrl}/chat/completions`，`response_format:{type:'json_object'}`，`thinking:{type:'disabled'}`，温度 0.4，超时 180 秒 |
| `src/schema/validate_slide_json` | `js/slide-json.js` | 字段校验、数字必须含数字、kpis/stat 不含数字时丢弃并降级为 cards |
| `src/renderer/diversify.py` | `js/slide-json.js`（同一模块） | 连续同布局最多 2 页 |
| `src/renderer/layouts.py + html_ppt_generic.py` | `js/slide-render.js` | 通用渲染器：按模板 id 输出 `body class="tpl-<id>"` 的完整 index.html |
| `src/renderer/<模板>.py`（17 个） | `js/slide-render/<id>.js` | 一期只做选定的 4–6 个专用渲染器，其余走通用渲染器 |
| `src/exporter/__init__.py` | `hosts/server.js`（编译与保存） | 复制共享资源 + style.css + index.html + `data/slide.json`；zip 用现有零依赖 `buildZip`（`scripts/vcsop-data.js` 已实现 store-only zip），不用 JSZip 生成 |
| `src/renderer/__init__.py + layouts.py`（PKU 红编译） | `js/slide-render/pku-red.js` | 二期，见 Q4 |
| `pku-red-defense-ppt/assets/template/`（10.2 MB，其中媒体 9.5 MB） | `vendor/pku-ppt/pku-red/` | 二期；建议只带 `pku-logo.png`，校园照片等示例媒体不带 |

### 3.3 不移动

`server/`、`web/`、`index.html`、`prompt.md`、`README.md`、`requirements.txt`、`scripts/`、`_ref/`、`previews/`（4 MB，是模板预览图，无功能）、`收款码/`、`react-vite-tailwind-template/`、`html-ppt-templates/docs|examples|references|templates|assets/themes`（单页布局库与主题切换，完整模板自带 style.css，一期不用）。pkuppt 原目录保持不动，作为对照参考。

## 4. 设置页新增“大模型API”选项卡

位置：设置选项卡放在“配置”之后（外观 → 配置 → **大模型API** → 备份 → …），样式与“配置”页签的区域卡片一致。

一期只做 DeepSeek，但数据模型按“多服务商”设计，以后加 OpenAI 兼容服务只加一条记录。

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| 启用 | 开 | 关闭后 Slide 的“大模型生成”不可用，只能用“直接编译” |
| 服务商 | DeepSeek | 下拉：DeepSeek（一期唯一）；以后：OpenAI 兼容 / 自定义 |
| Base URL | `https://api.deepseek.com` | 可改 |
| 模型 | `deepseek-v4-pro` | 下拉：`deepseek-v4-pro`（质量优先）、`deepseek-flash`（便宜、支持视觉）；可手填 |
| 思考模式 | 关闭 | 结构化输出更快更省；v4-pro 可选 low/high/max |
| 温度 | 0.4 | — |
| 最大输入字符 | 30000 | 超过时给出提示（分段生成二期） |
| 超时（秒） | 180 | — |
| 允许远程访问时调用 | 关 | 见下文“安全” |
| API Key | 空 | 密码框输入；保存后只显示掩码 `sk-****abcd`，可“替换 / 清除” |
| 按钮 | — | “测试连接”（最小请求，显示模型名、耗时）、“查看余额”（DeepSeek `/user/balance`） |
| 用量统计（只读） | — | 累计调用次数、输入/输出 tokens、按官方峰谷价估算的费用（标注“估算”） |

### 4.1 API Key 存放位置（重要）

| 方案 | 位置 | 优点 | 缺点 | 推荐 |
| --- | --- | --- | --- | --- |
| A | 数据目录 `vcsop/slides/llm-key.json` | 随文件系统迁移 | 备份、导出包、Git、网盘同步都会带走密钥，泄露面大 | 否 |
| B | 用户级目录：Windows `%APPDATA%\VibeCodingSOP\llm-key.json`；macOS `~/Library/Application Support/VibeCodingSOP/`；Linux `~/.config/VibeCodingSOP/` | 不进数据目录、不进导出/备份/迁移；三宿主同一台电脑共用 | 换电脑要重新填 | **推荐** |

非密钥配置（模型、温度、超时、开关）放在数据目录 `vcsop/slides/llm-config.json`，改前备份到 `backups/slides/`。

安全约束（全部落实）：

1. Key 只存在服务端，前端接口只返回 `hasKey` 与掩码，**永不返回明文**。

1. 日志脱敏：请求头 `Authorization` 不写日志；错误信息中的 key 片段打码。

1. 导出包（`vcsop-data.js` 的 `_internal` 等）排除 `llm-key.json`（本来也不在数据目录）。

1. 服务没有登录。**默认只允许本机（loopback）来源调用大模型接口**；你从 Mac 通过 `192.168.0.37:14729` 访问时，“大模型生成”按钮禁用并提示原因；确实需要时可打开“允许远程访问时调用”。

## 5. 服务端接口（新增，全部零依赖）

| 接口 | 方法 | 功能 |
| --- | --- | --- |
| `/api/llm/config` | GET | 返回服务商配置（key 掩码 + hasKey + 用量统计） |
| `/api/llm/config` | POST | 保存非密钥配置（备份后原子写） |
| `/api/llm/key` | POST / DELETE | 写入 / 清除用户级 key 文件（写前校验格式前缀与长度；写入后尽量设 0600） |
| `/api/llm/test` | POST | 测试连接：发一条极小请求，返回 ok/模型/耗时/错误原因 |
| `/api/llm/balance` | GET | DeepSeek 余额 |
| `/api/slide/generate` | POST | 创建生成任务 `{source:{dir,path}, mode:'llm' |
| `/api/slide/jobs/:id` | GET | 任务状态：queued / reading / calling-llm / validating / rendering / done / failed，含阶段说明、tokens、耗时、错误 |
| `/api/slide/jobs` | GET | 最近任务（SlideLibrary 含失败任务） |
| `/api/slide/recompile` | POST | 用已有 `slide.json`（可含用户编辑后的版本）重新编译，**不再调用 LLM** |
| `/api/slides` | GET | 交付物清单（读各 `manifest.json`，mtime 缓存） |
| `/slides/<id>/<file>` | GET | 只读预览：交付物目录（`index.html`、`style.css`、`assets/*`），带 CSP 与路径穿越防护；不允许 POST |
| `/api/slide/delete` | POST | 删除交付物：先整体移到 `backups/slides/<id>.deleted-<时间戳>/`，需确认 |
| `/api/slide/export-zip` | POST | 重新打包 zip（现有 `buildZip`） |
| `/api/slide/reveal` | POST | 在系统文件管理器中打开交付物目录 |

生成任务在服务进程内后台执行（单任务串行队列，避免并发扣费），任务状态写 `vcsop/slides/.jobs/<jobId>.json`，服务重启后可查看历史；运行中的任务重启后标记为“已中断”。

## 6. Slide 页面设计

### 6.1 入口

工具栏“保存”上方新增“Slide”按钮（`assets/icon-slide.png`，已存在），悬停显示“Slide”。建议顺序：Table 视图 → **Slide** → DeckScript → 保存（见 Q1）。点击后在画布上方打开覆盖层 iframe（`slide.html`），与 DeckScript 的浮层、关闭按钮、刷新按钮、Toast 完全一致。

### 6.2 页签①“配置”（工作台）

布局沿用 DeckScript“面向对象脚本编辑”：三个可折叠区域 + 固定底部状态行。

| 区域 | 内容 |
| --- | --- |
| 一、输入脚本（c） | 默认工作目录为 `vcsop/deckscript/`（阶段 B 的输出目录），有“打开”按钮可选其他文件夹（复用 `/api/dialog/open-folder` + 内置浏览兜底）；树 + 右侧“已选文件”；只接受 md/txt（html 去标签后转 Markdown）；pdf 选择时提示“阶段 C 需要文本，请导出 md” |
| 二、演示配置 | 模板卡片选择（内置 17 + 用户自定义）；生成方式：**大模型生成**（默认）/ **直接编译**（不调用 LLM，用 c 文末 JSON 附录直接出片）/ **直接编译 + 大模型润色**（二期）；页数范围（默认 16–28，仅大模型生成时生效）；演讲备注（开/关）；页脚文字（作者/机构/日期）；API 状态行（已配置 deepseek-v4-pro / 未配置 → 去设置） |
| 三、幻灯片 JSON | LLM 返回的 generic slide_json，只读预览（默认折叠），提供“复制 JSON / 展开编辑”；编辑后可点“重新编译” |
| 底部状态行 | 工作目录、选中脚本、模板、任务状态；按钮：取消、**生成 Slide** |

**c 与 slide_json 的映射（直接编译模式，不调用 LLM）**：c 的 JSON 附录 `chapters[].pages[]` → cover/contents/section/content/closing；`data[]` ≥3 → kpi-grid，`compare` → comparison，`timeline` → timeline，`steps` → process-steps，`bullets` → cards；`speakerNotes` → notes；`title` → title。没有附录时按 Markdown `#/##/###` 解析并提示“建议在阶段 B 开启 JSON 附录”。

**大模型生成模式的输入**：c 全文（≤30000 字符，超出提示）+ 本项目内置系统提示词（seeds/slide/prompts/deck-system.md）+ 模板说明（id、可用布局）+ 页数范围 + 页脚。不把 API Key 交给前端，不在 c 中追加任何隐私信息。

### 6.3 页签②“SlideLibrary”

参照 Library 工具栏风格（刷新、关闭、搜索），内容为交付物卡片列表（最新的在前）：

| 卡片元素 | 说明 |
| --- | --- |
| 标题 / 副标题 | 来自 slide.json |
| 元信息 | 来源 c 文件名、模板名、页数、生成方式（大模型 / 直接编译 / 润色）、模型、耗时、tokens（及估算费用）、生成时间 |
| 失败任务 | 红色状态、错误原因摘要、“查看日志”、“重试” |
| 按钮（右对齐一行） | **预览**（新标签页打开 `/slides/<id>/index.html`，键盘翻页、S 演示者模式、导出 PDF、导出 zip 都在该页面内）、重新编译、下载 zip、打开目录、删除（备份） |

一期不做分组/标签/来源筛选（交付物是结果清单，不是模板库），二期如需要再按 Library 的模式加。

### 6.4 数据目录布局（三宿主统一）

```
<数据目录>/vcsop/
  slides/
    llm-config.json            # 非密钥配置
    llm-usage.json             # 调用统计
    .jobs/<jobId>.json         # 任务记录
    <YYYYMMDD-HHmmss>-<模板id>/
      manifest.json            # id、标题、来源 c（相对路径+sha256）、模板、模式、模型、页数、tokens、耗时、createdAt、appVersion
      deck/
        index.html             # 交付物入口（预览/打印 PDF/导出 zip）
        style.css
        assets/（base.css、runtime.js、jszip.min.js、animations/、fonts.css 系统字体版）
      data/slide.json          # LLM 输出（可直接再编译）
      deck.zip
backups/slides/                # 删除、覆盖、配置修改前的备份
```

API Key 不在以上任何位置（用户级目录，见 4.1）。

## 7. 三宿主与离线

- 新页面 `slide.html` 与其他页面一样进 Vite 多入口，VS Code / Obsidian 包内平铺；`/slides/` 预览由 `hosts/server.js` 提供，三宿主都通过同一个服务地址访问，数据只有一个位置。

- 新标签页预览：网页端直接打开；VS Code / Obsidian 中用系统浏览器打开（iframe 内 `target=_blank` 在当前宿主中不可靠，改为“预览”按钮由父页面 `window.open`）。

- 离线：字体改系统字体后，交付物 `deck/` 不访问任何外部网络；只有“大模型生成”需要网络（DeepSeek API）。

- 新增 npm 依赖：无。运行时不需要 Python。

## 8. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| API Key 泄露（局域网无鉴权） | 他人消耗你的额度 | 默认禁止远程调用；key 存用户级目录；日志脱敏；掩码显示 |
| LLM 返回非法 JSON / 被截断 | 生成失败 | 校验 + 一次自动重试；失败保留原始响应到任务目录；可切“直接编译” |
| 编造数字 | 幻灯片出现 c 中不存在的数据 | 系统提示词强制“数字必须来自 c”；校验 kpis/stat 含数字；JSON 中记录来源页；可在“幻灯片 JSON”里人工核对 |
| c 超过 30000 字符 | 被截断、丢内容 | 一期提示并截断；二期按 `##` 章节分段生成再合并（阶段 B 已有拆分函数可复用） |
| 模板渲染效果不一致 | 部分模板用通用渲染器时较朴素 | 一期只对选定的 4–6 个模板做专用渲染器，其他模板标注“通用版式” |
| 许可证 | 合规 | html-ppt MIT 保留 LICENSE；pku_ppt_try 无许可证→只重写不复制；PKU 红模板媒体与校徽不随包分发 |
| 费用 | 每次生成有成本 | 显示 tokens 与估算费用；“直接编译 / 重新编译”不调用 LLM；生成前显示当前模型 |

## 9. 工作量估算

| 阶段 | 工作 | 开发日 |
| --- | --- | --- |
| C0 | vendor 资源迁入（3.1）、字体替换、`/slides/` 静态服务、Slide 按钮与空页面、设置页签壳、打包脚本白名单 | 0.5–1 |
| C1 | 大模型API 设置页签、key 存储、测试连接、余额、远程限制、用量统计 | 1 |
| C2 | slide_json 校验/节奏调整、通用渲染器、编译保存 zip、SlideLibrary 清单/预览/重编译/删除 | 1.5–2 |
| C3 | 生成任务队列、进度状态、错误处理、直接编译模式 | 1–1.5 |
| C4 | 选定模板专用渲染器 4–6 个、样式打磨 | 1–2 |
| C5 | 自动化测试（校验/渲染/接口/页面装配）+ Edge 无头 UI + 用户浏览器实测 | 1 |
| C6 | 三宿主实机验收（网页 + Obsidian 优先） | 0.5 |
| 合计 | 不含 pku-red、PPTX、分段生成 | 约 6.5–9 |

## 10. 需要你决策

| # | 问题 | 选项 | 推荐 |
| --- | --- | --- | --- |
| Q1 | Slide 按钮位置 | A 顺序：Table 视图 → Slide → DeckScript → 保存；B Slide 放在 DeckScript 和保存之间 | A |
| Q2 | 一期生成方式 | A 只做大模型生成；B 大模型生成（默认）+ 直接编译；“润色”二期 | B |
| Q3 | 一期做专用渲染器的模板 | A 6 个：tech-sharing、weekly-report、course-module、presenter-mode-reveal、editorial-monocle、knowledge-arch-blueprint；B 只做通用渲染器；C 全部 17 个 | A（其他模板一期用通用版式） |
| Q4 | PKU 红答辩模板 | A 一期做；B 二期；C 不做 | B（无许可证 +c） |
| Q5 | PPTX 输出 | A 二期（浏览器端 vendored pptxgenjs）；B 一期 | A；一期输出 HTML + 打印 PDF + zip |
| Q6 | API Key 位置 | A 用户级目录；B 数据目录 | A |
| Q7 | 远程访问时调用大模型 | A 默认禁止（可在设置打开）；B 允许 | A |
| Q8 | 默认模型 | A `deepseek-v4-pro`，关闭思考；B `deepseek-flash` | A（pku_ppt_try 同款） |
| Q9 | Slide 默认输入目录 | A `vcsop/deckscript/`；B 空（每次手动打开） | A |
| Q10 | 页数范围默认 | A 16–28（pku 经验值）；B 不限制 | A |
| Q11 | SlideLibrary 一期范围 | A 清单+预览+重编译+zip+删除+失败任务；B 再加分组/标签 | A |
| Q12 | c 没有 JSON 附录时 | A 大模型模式照常；直接编译按 Markdown 解析并提示；B 直接拒绝 | A |
| Q13 | 分段生成（>30000 字符） | A 一期做；B 二期 | B |
| Q14 | 大模型提示词是否允许用户修改 | A 内置 + 用户可在 `vcsop/slides/prompts/` 覆盖；B 只读 | A |

