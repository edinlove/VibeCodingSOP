# VCSOP × pku_ppt_try 分层融合方案：Deck Studio

日期：2026-12-18。对象：`https://github.com/fxt-gw-pb/pku_ppt_try`（PKU 红 · 文稿生成 PPT）。

本文是**方案设计**，不包含代码改动。用户已于 2026-12-18 17:05 确认全部选型（`1A 2A 3A 4A 5A`），决策记录见第 9 节。**开工条件：D4/D5 全部通过后才开始 P0**；在此之前不改 Deck 代码。

---

## 0. 结论

把 pku_ppt_try 拆成 7 层，融入 VibeCodingSOP，形成一个新模块 **Deck Studio**：

1. **内容框架层（Outline）**：把「思维导图节点树 / Markdown 文稿 / 选中节点」变成可编辑、可溯源的 `outline.json`。
2. **编译校验层**：把 Outline 按目标模板编译成「每页布局 + 字段」的 `deck.json`，负责布局选择、降级、字数与数字校验。
3. **模板包层**：模板 = `manifest.json + 每页布局的渲染函数 + CSS/主题`，不写死在生成器里。
4. **渲染输出层**：HTML 幻灯片（翻页/缩放/打印）、zip、PDF；PPTX 作为后续阶段。
5. **LLM 适配层**：OpenAI 兼容接口（DeepSeek/OpenAI/Ollama/LM Studio/自建），Mock 模式可离线跑通。
6. **集成层**：`server.js` 新增 `/api/deck/*`；新页面 `deck-studio.html`（iframe 懒加载）；三宿主一致。
7. **数据层**：`deck/<id>/` 独立目录，**不修改 todo v2 格式**，只通过 journal 引用。

**已采用「JS 原生重写，借鉴架构与模板，不引入 Python」**：VibeCodingSOP 的 server.js 是零依赖 Node，插件只打包 Node；引入 FastAPI/Python 运行时会破坏 Obsidian/VS Code 插件「复制即用、离线可运行」的定位（见第 1.3 节）。

---

## 1. 对 pku_ppt_try 的分析

### 1.1 它的数据流（README 与源码核对）

```
文稿(≤30000字) ──► DeepSeek(OpenAI SDK, JSON 模式) ──► generic slide_json（LLM 直接输出）
                                                        │
                                          schema 校验（只校验形状）
                                                        ▼
                              renderer/*.py（按 template_id 分发）──► 模板 slides.json / index.html
                                                        ▼
                         exporter（物化模板 + 打 zip）──► outputs/<id>/ + <id>.zip
                                                        ▼
                 浏览器 deck-stage.js + runtime.js 渲染、翻页、打印 PDF
```

关键事实（已读源码确认）：

| 部分 | 内容 | 规模 |
|---|---|---|
| `src/llm/deepseek.py` | SYSTEM_PROMPT + `chat.completions`，`response_format=json_object`，`temperature=0.4`，key 只读环境变量 | 约 7.1 KB |
| `src/schema/__init__.py` | generic slide_json 校验：5 种 type（cover/contents/section/content/closing），约 26 种 layout，可选结构化字段 `stat/quote/compare/kpis/steps/columns` | 约 7 KB |
| `src/renderer/` | `dispatch.py` 按 template_id 分发；18 个模板专用渲染器（Python 拼 HTML）+ `html_ppt_generic.py` 通用渲染器 + `layouts.py`（PKU 14 种布局）+ `diversify.py`（防同布局连续） | 约 22 个文件，每个 5–20 KB |
| `src/exporter/` | 拷贝模板资产 + 写 slides.json + 打 zip | 约 3.8 KB |
| `server/app.py` | FastAPI：`/api/health`、`/api/jobs`、`/api/jobs/{id}`、`/download`、`/preview`、`/api/templates`；任务状态 JSON 存 `data/jobs/`；`MAX_INPUT_CHARS=30000` | — |
| `templates/html-ppt/<id>/` | 只有 `manifest.json` + `style.css`；公共资产在 `shared/assets/`（base.css、fonts.css、runtime.js、jszip.min.js、animations） | 每模板 2 个文件 |
| PKU 模板 | `index.html` + `deck-stage.js`（73 KB web component）+ `assets/runtime.js`（39 KB，读 slides.json 渲染 `<section>`）+ `base.css`/`theme-pku-red.css` | — |
| 依赖 | fastapi、uvicorn、python-dotenv、openai、pydantic | Python 3.10+ |

### 1.2 它的分层（可以原样借鉴的抽象）

| pku_ppt_try 层 | 职责 | 我们的对应层 |
|---|---|---|
| LLM provider | 文稿 → generic slide_json | L1 内容框架（生成） |
| schema 校验 | 校验 LLM 输出形状 | L2 编译校验 |
| renderer 分发 | template_id → 模板专用渲染器 | L3 模板包 + L4 渲染 |
| layouts/diversify | 布局字段构造、防连续同布局 | L2 编译（布局选择规则） |
| exporter | 物化模板 + zip | L4 输出 |
| deck-stage.js + runtime.js | 浏览器端读取 slides.json 渲染、翻页、打印 | L4 渲染运行时 |
| FastAPI jobs | 任务状态、预览、下载 | L6 集成层 |
| templates manifest | 模板元数据（id/engine/描述） | L3 模板包契约 |

### 1.3 值得借鉴与不适合照搬

**值得借鉴（直接吸收）：**

- **「内容决定布局，不为用某个布局而虚构内容」**：它的 SYSTEM_PROMPT 有非常严格的反杜撰规则（kpi-grid 至少 3 个真实数字、stat-highlight 全篇至多 1 次且可省略、数字单位/量级/正负号不得改动、禁止凭空提炼 big-quote）。这正是 VCSOP「数据不丢、可溯源」理念的延伸。
- **结构化页面 schema**：5 种 type + 可选结构化字段（kpis/steps/compare/quote/stat），比「一段纯文本」更利于布局选择与校验。
- **模板 = manifest + 渲染器 + CSS**：新增模板只加文件、不改生成器。
- **HTML 渲染在浏览器端**：后端只输出数据，不需要 headless 浏览器/puppeteer；deck-stage.js 自带 `@media print`，一页一张。
- **Mock provider**：无 Key 也能端到端跑通，便于测试与离线开发。
- **服务端不持有任何 API Key 给前端**：前端只调用本机后端。

**不适合照搬：**

| 问题 | 原因 | 我们的做法 |
|---|---|---|
| Python/FastAPI 运行时 | 三宿主只分发 Node；插件用户没有 Python 环境；增加安装负担 | 全部用 JS（Node 内置模块 + 浏览器 ES modules）重写 |
| Python 拼 HTML 字符串（18 个渲染器） | 生成器与模板耦合，模板一改就要改 Python | 每模板一个 JS 渲染函数 + CSS，模板包自包含 |
| 依赖 openai SDK / python-dotenv / pydantic | 与零依赖 server.js 冲突 | Node `https`/`fetch` 直接调 OpenAI 兼容接口；JSON 校验手写 |
| 任务状态与输出写 `outputs/`、`data/jobs/` | 与 VCSOP「数据在 workDir、可迁移、可备份」的约定不同 | 统一到 workDir 下 `deck/` |
| CORS 只允许 GitHub Pages/本地端口 | 单机、iframe 同源，无需 CORS | 同源，不开放 CORS |
| 一次性生成整份 deck，无编辑/版本化 | 用户要的是「内容框架 → 展示页面」，中间需要可编辑 | Outline 可编辑、可局部重新生成、版本留档 |
| 没有源文件溯源 | LLM 可能编造数字 | 每页/每条要点带 `source`（节点 uuid / 原文片段），数字校验对源文 |
| 字体/校徽素材许可不明 | 仓库无 license（html-ppt 部分有 MIT） | 见第 7 节 |

### 1.4 许可

- `html-ppt-templates/LICENSE` 为 **MIT**（Copyright 2026 lewis），可复用 `shared/assets/`（base.css、runtime.js 等）与模板样式，保留版权声明即可。
- 仓库根目录与 `pku-red-defense-ppt/` **未声明 license**；PKU 校徽、字体按各自许可。建议：先内部单机自用；若要对外分发，换成自己的模板/主题或仅参考设计，不打包校徽等素材。
- 不引入其示例图片（`assets/media/` 数 MB、含校园照片与个人示例数据）。

---

## 2. 融合后的分层架构

```
┌──────────────────── L7 交互层（Deck Studio 页面，iframe 懒加载）────────────────────┐
│ 大纲树编辑器 │ 模板选择 │ 时长/页数 │ 生成/重编译 │ 单页重新生成 │ 实时预览 │ 导出 │ 来源追溯 │
└───────────────┬──────────────────────────────────────────────────────────────────────┘
                │ postMessage / fetch（同源）
┌───────────────▼────────────── L6 集成层（server.js：/api/deck/*，三宿主一致）──────────┐
│ 模板列表 │ 生成任务(异步) │ outline 读写 │ 编译 │ 预览静态服务 │ 导出 │ LLM 配置 │ 日志 │
└───────┬──────────────────────────────┬──────────────────────────────────────────────┘
        │                              │
┌───────▼─────────────┐        ┌───────▼──────────────┐
│ L5 LLM 适配层        │        │ L0 数据层             │
│ OpenAI 兼容/mock     │        │ deck/<id>/、config、   │
│ 校验重试/超时/脱敏   │        │ 模板包、journal 引用   │
└───────┬─────────────┘        └──────────────────────┘
        │
┌───────▼──────────────── L1 内容框架层（outline v1，纯数据）──────────────────────────┐
│ 来源：思维导图节点树 / Markdown 文稿 / 选中节点 / 手动编辑                            │
│ 结构：title → chapters[] → slides[] → points[]；每点可带 source、data                 │
└───────┬──────────────────────────────────────────────────────────────────────────────┘
        │
┌───────▼──────────────── L2 编译校验层（纯函数，可在 Node 与浏览器复用）──────────────┐
│ layout registry（每模板支持哪些 layout、必填字段、条目数、字数预算）                    │
│ 布局选择规则（内容类型→layout）→ 自动降级链 → 数字溯源校验 → 节奏约束 → 诊断报告     │
└───────┬──────────────────────────────────────────────────────────────────────────────┘
        │ deck.json（每页 layout + 字段）
┌───────▼──────────────── L3 模板包层（templates/deck/<id>/）────────────────────────────┐
│ manifest.json（id/名称/引擎/输出目标/画布/字体/主题变量/布局清单/资产清单）            │
│ layouts/<layout>.js（纯函数：slide → HTML 片段）＋ style.css ＋ assets/                │
└───────┬──────────────────────────────────────────────────────────────────────────────┘
        │
┌───────▼──────────────── L4 渲染输出层────────────────────────────────────────────────┐
│ HTML deck（index.html + slides.json + assets，runtime.js 翻页/缩放/打印/演讲备注）      │
│ 导出：HTML 目录 → zip（复用 scripts/vcsop-data.js 的 buildZip，零依赖）→ PDF(打印)     │
│ 后续：PPTX（PptxGenJS 本地 vendor，浏览器端生成）                                     │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

**关键原则（与 VCSOP 既有约定一致）：**

1. **单一真源**：Outline 是唯一可编辑数据；`deck.json` 是可重建的编译产物；HTML 是可重建的渲染产物。三者各自带 schema 版本。
2. **纯函数分层**：L1/L2/L3 的渲染与编译不依赖 DOM 与 Node API（只依赖 `globalThis` 能力），便于在浏览器、Node、测试里复用；L4 的浏览器运行时单独成文件。
3. **离线优先**：不引外部字体/CDN；LLM 为可选增强（Mock/手动模式可完全离线）。
4. **数据不丢**：每次生成/编译前自动备份 Outline；旧 deck 目录保留；不覆盖用户手改的内容（手改过的页标记 `locked: true`）。
5. **不改 todo v2**：Deck 只通过 journal 引用与节点关联。

---

## 3. 各层设计

### 3.1 L0 数据层：目录与格式

```
<workDir>/
├── deck/                          # 用户数据（运行时生成；gitignore；迁移工具纳入）
│   ├── <deckId>/                  # 例：2026-12-18-my-talk-a1b2
│   │   ├── outline.json           # 唯一可编辑数据（vcsop-outline/1）
│   │   ├── deck.json              # 编译产物（vcsop-deck/1，可重建）
│   │   ├── diagnostics.json       # 编译诊断（warning/error、数字溯源结果）
│   │   ├── job.json               # LLM 任务状态（pending/running/done/failed）
│   │   ├── render/                # 渲染输出（index.html、slides.json、assets/）
│   │   └── history/               # outline 历史版本（每次生成/手改前一份）
│   └── .bak/                      # 自动备份（与 todo/.bak 同规则）
├── templates/deck/                # 内置模板包（随项目分发，用户可复制出来改）
│   ├── vcsop-dark/                # 本项目深色主题
│   ├── pku-red/                   # PKU 红学术答辩（借鉴其布局与视觉守则）
│   ├── html-ppt-generic/          # 通用版式（MIT 的 shared/assets）
│   └── shared/                    # 公共 runtime、字体回退、zip 运行时
└── config.json                    # 仅非敏感配置（默认模板、页数、是否显示讲者备注）
```

**LLM 密钥**：不放 `config.json`（会进 git），放 `data/llm.json`（`data/` 已在 `.gitignore`），只存本机；设置页只显示「已配置/未配置」，不回传 key；日志脱敏。

### 3.2 L1 内容框架层：outline v1

```json
{
  "schema": "vcsop-outline/1",
  "id": "2026-12-18-my-talk-a1b2",
  "title": "演示主标题",
  "subtitle": "副标题",
  "audience": "内部团队 / 答辩评委",
  "durationMin": 20,
  "slideBudget": { "min": 12, "max": 22 },
  "style": { "tone": "academic", "language": "zh", "templateId": "pku-red" },
  "source": {
    "type": "todo-file",
    "file": "A.md",
    "nodeIds": ["a1b2c3d4-..."],
    "generatedBy": "llm|map|manual",
    "provider": "deepseek|mock|none"
  },
  "chapters": [
    {
      "id": "c1",
      "title": "背景与意义",
      "summary": "本章一句话概述",
      "slides": [
        {
          "id": "s01",
          "type": "section",
          "title": "背景与意义",
          "points": [{ "id": "p1", "title": "外部驱动", "body": "…", "source": { "nodeId": "…", "text": "…" } }],
          "layout": "auto",
          "notes": "口语化讲稿，50–120 字",
          "locked": false
        }
      ]
    }
  ]
}
```

**字段规则**

- `type ∈ {cover, contents, section, content, closing}`（与 pku_ppt_try 一致，便于复用其 prompt 经验）。
- `points[]`：`{title, body, source?, data?}`；`data` 是可选的**结构化字段**（`kpis/steps/compare/quote/stat/columns`），由 L2 校验；LLM 只有在原文确有对应数据时才允许填。
- `layout: "auto"` 表示让 L2 决定；用户手动指定的 layout 若字段不足，L2 降级并在 diagnostics 中提示，**不静默丢弃**。
- `locked: true` 的页在整份重新生成时保持不动。
- `source` 记录节点 uuid 与原文片段：这是**数据溯源**的关键，后面所有数字校验都基于它。

**三种来源（互相可组合）**

| 来源 | 做法 | 特点 |
|---|---|---|
| A. 思维导图映射（确定性，不用 LLM） | 节点树 → 章节（Type=M 或 Level 1 节点）→ 要点（Level 2 节点）；body 作为要点正文；优先级/状态映射成顺序与标记 | 可复现、零成本、离线；适合「已有导图，要讲出来」 |
| B. LLM 扩写 | 选中节点/整棵子树/粘贴文稿 → LLM（受约束的 SYSTEM_PROMPT）→ outline | 补全讲稿、备注、把要点写成「标题：正文」；必须做结构校验 |
| C. 手动编辑 | Deck Studio 左侧大纲树直接编辑 | 兜底，也是生成后的修正入口 |

推荐默认流程：**A 生成初稿 → 用户在树上删改 → B 只对选中章节扩写 → 用户确认**。不一次性把全文交给 LLM 生成 20 页再让用户改，避免「改不动、不可信」。

**LLM 约束（移植其 SYSTEM_PROMPT 的核心规则）**

- 只输出 JSON；`type`/`layout` 必须在 registry 内；每个 content 页必须带 layout 或 `auto`。
- **不得杜撰数据**：`kpis[*].value`、`stat.value` 中的数字必须能在 `source.text` 或原文中找到；单位/量级/正负号不得改动。
- **kpi-grid 至少 3 个真实数字；stat-highlight 全篇至多 1 次且可省略；big-quote 不得凭空提炼。**
- 每页 3–5 条要点；每条 `标题：正文`，标题 4–12 字、正文 30–60 字；notes 50–120 字。
- 同一种 layout 最多连续 2 页；内容不够时用 cards/bullets，不硬凑。
- 输出长度上限：提示词、输入文本、输出 JSON 都设上限（默认 30000 字符输入，与 pku 一致），超出明确报错。
- 校验失败时：把错误回传给 LLM 重试 1 次（只重试该段），仍失败则降级为「保留草稿 + diagnostics」。

### 3.3 L2 编译校验层

输入：`outline.json` + `templateId` → 输出：`deck.json` + `diagnostics.json`。

**A. 模板能力表（layout registry）**

每个模板在 manifest 中声明支持的 layout 及每种的字段约束，例如：

```json
{
  "layouts": {
    "cards":        { "fields": ["points"], "minItems": 2, "maxItems": 6, "budget": { "title": 16, "body": 80 } },
    "kpi-grid":     { "fields": ["kpis"],   "minItems": 3, "maxItems": 4, "requires": "numeric" },
    "timeline":     { "fields": ["steps"],  "minItems": 2, "maxItems": 6, "requires": "time" },
    "comparison":   { "fields": ["compare"], "requires": "two-sided" },
    "stat-highlight": { "fields": ["stat"], "maxPerDeck": 1, "requires": "numeric" },
    "big-quote":    { "fields": ["quote"],  "maxPerDeck": 1 },
    "bullets":      { "fields": ["points"], "minItems": 2, "maxItems": 7 }
  }
}
```

**B. 布局选择规则（`auto` 时）**

| 内容特征 | 首选 layout | 说明 |
|---|---|---|
| 封面/目录/章节扉页/致谢 | cover/contents/section-divider/closing | 由 type 直接决定 |
| 有 3+ 真实数字 | kpi-grid | 数字必须溯源 |
| 有对等两侧（现状 vs 改进） | comparison / pros-cons | 两侧各 2–4 条 |
| 有时间节点 | timeline | 不得虚构日期 |
| 有先后依赖的步骤 | process-steps | 4 步以内 |
| 纯论点、并列条目 | cards（3–6）或 bullets（5–7） | 默认 |

规则必须写在**一个可读的配置对象**里，不散落在渲染器。

**C. 降级链（不丢内容）**

```
kpi-grid ─(数字<3 或无数字)→ cards
stat-highlight ─(无数字/超次数)→ cards
timeline ─(无时间)→ process-steps → cards
comparison ─(只有一侧)→ bullets → cards
big-quote ─(无 quote/超次数)→ cards
任何 layout ─(条目数不足/字段缺失)→ cards/bullets
```

每次降级写一条 `diagnostics`（level: info/warn/error，slideId，原因，原文位置），Deck Studio 右侧显示「本页布局已降级：原因」。**不静默吞掉内容**。

**D. 数字溯源校验**

- 从 `source.text`（节点 body）与用户给定的原始文稿中提取数字（含百分比、倍数、区间、单位）；
- 检查 `kpis/stat` 里的数字是否**出现在源文**中；不在 → error（禁止生成该字段，降级）；
- 检查「单位/量级/正负号」是否与源文一致；不一致 → error。
- 允许用户显式覆盖：`data.allowUnverified: true`（只用于手动输入，界面黄标）。

**E. 节奏约束与多样性**

同 layout 连续 >2 页时，对第 3 页起寻找「可替换且同样合适」的布局；找不到就保留并在 diagnostics 提示。**优先于美观，不制造虚假数据。**

**F. 字数与溢出预检**

每页按 `budget` 估算（字数 × 字号 × 画布宽高）：超出 → warn（建议精简），不截断用户文字；用户可在编辑器里手动改短。真正的溢出由 L4 的预览可见（见 3.5）。

### 3.4 L3 模板包层

**目录结构**

```
templates/deck/<templateId>/
├── manifest.json          # id/名称/引擎/输出目标/画布/字体回退/主题变量/layouts/资产清单/许可
├── style.css              # 模板视觉（含变量 --bg/--fg/--accent/--font-*）
├── layouts/
│   ├── index.js           # export const layouts = { cover, contents, cards, ... }
│   ├── cards.js           # export function renderCards(slide, ctx) → HTML 字符串
│   └── ...
├── assets/                # 模板私有图片/字体（可选）
└── runtime.js             # 浏览器端渲染/翻页/缩放/打印（共用或覆盖）
```

**manifest 示例**

```json
{
  "id": "vcsop-dark",
  "schema": "vcsop-template/1",
  "name": "VCSOP 深色",
  "engine": "js-layout",
  "targets": ["slide-16x9"],
  "canvas": { "width": 1280, "height": 720 },
  "fonts": { "family": "system-ui, 'Noto Serif SC', 'Songti SC', serif", "sizeBase": 18 },
  "theme": { "bg": "#0b0b0b", "fg": "#f5f5f5", "muted": "#b0b0b0", "accent": "#4ec9b0", "radius": 8 },
  "layouts": { "cards": { "fields": ["points"], "minItems": 2, "maxItems": 6 } },
  "license": "MIT (本项目)",
  "assets": ["style.css", "runtime.js"]
}
```

**首个内置模板（建议 3 个）**

| 模板 | 来源 | 定位 |
|---|---|---|
| `vcsop-dark` | 本项目深色主题（沿用 DESIGN.md 的黑底/高对比/蓝绿强调） | 默认，与 VCSOP 外观一致 |
| `pku-red` | 借鉴 pku_ppt_try 的 PKU 模板：白底内容页、`#9A0000` 单一强调色、16:9/1280×720、红色只用于导航/序号/关键短语/章节扉页/封面 | 学术答辩/开题/汇报 |
| `html-ppt-generic` | MIT 的 `shared/assets`（base.css/runtime.js）+ 通用布局（cards/steps/quote/kpi 等） | 通用多主题，后续按需加风格 |

**「展示页面」不止 PPT（你要的第二层可泛化）**：manifest 的 `targets` 支持：

- `slide-16x9`：幻灯片；
- `card-3x4`：单页/长图卡片（小红书图文、推文）；
- `longpage`：可滚动的网页版（同一 outline，不同模板，不做成 PPT）；
- `print-a4`：打印/PDF。

同一份 `outline.json` 可以渲染成多个目标，**内容框架只做一次，展示形式随意切换**。这一点比 pku_ppt_try 更通用，也更符合你的「层」的思路。

### 3.5 L4 渲染输出层

**运行时（浏览器端）**

- `runtime.js`：读取 `data/slides.json`，生成 `<section class="slide">`；负责缩放适配（容器 1280×720）、键盘翻页（→/←/空格/PgUp/PgDn）、全屏、演讲备注（按 `notes` 显示在讲者视图）、`@media print`（一页一张，1280×720）。
- 不使用外部 CDN；字体用系统回退（与 VCSOP 离线优先一致）。
- **溢出检测（仅开发/预览时）**：用 `ResizeObserver`/`scrollHeight > clientHeight` 检测每页内容溢出，给 diagnostics 与 Deck Studio 高亮提示「第 N 页内容溢出」。这是 pku 没有、但我们需要的能力（中文标题长度不可控）。
- 可选：单页重绘 API `window.__deck.applyDeck(deckJson)`（更新 slides.json 后不整页刷新，用于「改一页→实时预览」）。

**输出**

| 格式 | 实现 | 阶段 |
|---|---|---|
| 在线预览 | iframe 指向 `/api/deck/:id/preview/index.html` | P0 |
| HTML 目录（可独立打开） | `render/`（index.html + slides.json + assets） | P0 |
| zip 下载 | 复用 `scripts/vcsop-data.js` 的 `buildZip`（store-only、零依赖、UTF-8）→ server.js 导出 | P1 |
| PDF | 浏览器打印（Print → Save as PDF） | P1 |
| PPTX | PptxGenJS（本地 vendor），浏览器端生成 `.pptx`；每 layout 写一个 PPTX 构造器 | P4 |
| 服务端 PDF | 不引入 Playwright/Chromium（体积大、跨平台重）；单机自用用浏览器打印 | 不做 |

### 3.6 L5 LLM 适配层

**接口形态：OpenAI 兼容 `/chat/completions`**（DeepSeek、OpenAI、Ollama、LM Studio、自建 vLLM 都兼容）。

配置（`data/llm.json`，只存本机）：

```json
{ "provider": "openai-compatible", "baseUrl": "https://api.deepseek.com", "model": "deepseek-chat",
  "apiKey": "***", "temperature": 0.4, "maxInputChars": 30000, "timeoutMs": 120000 }
```

规则：

- **Mock provider**（内置固定示例 outline）：无 Key 也能跑通全链路与自动测试。
- Node 端用内置 `https`/`fetch`（Node 18+ 自带 fetch；Node 24 已验证），**不新增 npm 依赖**。
- `response_format: {"type":"json_object"}`（若服务端不支持则退回「只取第一个 JSON 块」解析）。
- 请求前：截断/提示超长；请求中：超时与取消（AbortController）；请求后：`JSON.parse` → L2 校验 → 失败重试 1 次（附错误）。
- 日志：只记录 provider/model/耗时/字数/校验错误，**不记录 key、不记录完整 prompt**（debugLog 开启时记录脱敏后的摘要）。
- 隐私：默认只发用户选中的节点/文稿；界面提示「内容将发送到所选模型服务」，可关闭。设置页可切换 `local`（Ollama，地址 127.0.0.1）与 `remote`。
- Prompt 可编辑：内置 prompt（`deck.outline.v1`、`deck.expand.v1`）放 Prompt Library（`prompt/promptTemplateConfig.json` 的 `type: "Deck"`），用户可改、可收藏，**LLM 层只引用模板 ID**。

### 3.7 L6 集成层：server.js 接口

新增路由（沿用现有 `writeAtomic`、备份、索引、ETag/gzip 机制；API 响应不做 gzip）：

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/deck/templates` | 模板列表（id/name/targets/layouts/画布） |
| GET | `/api/deck/config` / POST | 读/写 `data/llm.json`（GET 不回传 key，只回 `hasKey`） |
| POST | `/api/deck/config/test` | 测试连接（返回模型名/耗时） |
| POST | `/api/deck/outline/map` | 确定性映射：`{file, nodeIds}` → outline（不调 LLM） |
| POST | `/api/deck/outline/generate` | LLM 生成：`{file?|text?, nodeIds?, promptTemplateId, durationMin, slideBudget}` → jobId |
| POST | `/api/deck/outline/expand` | 只扩写选中章节/单页 |
| GET | `/api/deck/jobs/:jobId` | 任务状态/进度/错误 |
| GET/POST | `/api/deck/:id` | 读/写 outline.json（写入前备份到 history/） |
| POST | `/api/deck/:id/compile` | outline + templateId → deck.json + diagnostics |
| POST | `/api/deck/:id/render` | 生成 render/（HTML） |
| GET | `/api/deck/:id/preview/*` | 预览静态服务（ETag/304/gzip） |
| POST | `/api/deck/:id/export` | `{format: zip|html}` → 下载 |
| POST | `/api/deck/:id/slide/:sid/regenerate` | 单页重新生成（只发该页上下文，控制 token） |

约定：

- **任务状态**：内存 Map + `job.json` 持久化；重启后 `running` 变 `failed`（避免假 running）；单机单用户不需要队列。
- 任务运行在 server 进程内（`async`），不阻塞静态服务；写盘用 `writeAtomic`；同一 deck 并发写加锁（`deckId` → Promise 链）。
- 错误码：400 参数错、404 不存在、409 任务运行中、413 超长、502 LLM 错误（带脱敏原因）。
- **与 journal 联动**：生成成功后，对 `source.nodeIds` 调 `addJournal`/`appendJournal` 追加 `deck/<id>/` 引用（复用 C1 的幂等规则），不改节点 body/meta。

### 3.8 L7 交互层：Deck Studio 页面

**入口**：工具栏新增「Deck」按钮（图标复用/新增），或 Prompt 面板第 5 个 Tab；**iframe 懒加载**（与 Table/Prompt 同机制：`data-src`，首次点击才加载）。

**布局（与 md 面板风格一致，紧凑、深色/亮色主题适配）**

```
┌───────────────────────────── 顶部工具条 ─────────────────────────────┐
│ [来源: 当前文件 A.md / 选中节点 3 个] [模板 ▾] [时长 ▾] [页数 ▾] [生成大纲] [重编译] [导出 ▾] │
├───────────────┬─────────────────────────────────────────────────────┤
│ 左：大纲树     │ 右：实时预览（iframe，渲染 render/index.html）         │
│ 章 → 页 → 要点 │ 工具条：缩略图栏、上一页/下一页、缩放、备注、打开全屏  │
│ 拖拽排序       │ 页脚：诊断条（布局降级/数字未溯源/内容溢出）           │
│ 点击页→来源节点│ 选中页可「重新生成本页」/「锁定」/「改 layout」        │
└───────────────┴─────────────────────────────────────────────────────┘
```

**交互规则**

- 编辑 outline 不写 todo 文件；点击「保存」才写 `deck/<id>/outline.json`（写前备份）；与 VCSOP「保存」语义一致。
- 点某页的 `source` → 画布选中/定位对应节点（`selectNodesByIds` / `centerCanvas` 复用）。
- 生成进行中显示进度（LLM 阶段/校验阶段），可取消；失败显示原因与「重试」。
- 多选节点 → 「仅用选中节点生成」；未选中 → 用整份文件（含提示）。
- 主题：Deck Studio 页面沿用当前亮/暗主题；模板自带主题变量，**预览按模板主题**（不随应用主题切换）。
- 快捷键（可选）：`Ctrl/Cmd+Enter` 重编译，`←/→` 翻页（焦点在预览时）。

---

## 4. 与 todo v2、备份、迁移的关系

- **不修改 vcsop schema v2**；不把 outline 塞进节点 meta/journal。原因：C1 的 parser 严格校验未知字段、meta 只读、单根树文档；塞进去要升 v3，风险大且无必要。
- Deck 数据只读节点（经 journal 引用 `deck/<id>/`），与 todo 相互独立；删 todo 文件不会删 deck（保留，引用变悬空由迁移工具 doctor 报告）。
- 备份：每次写入 `outline.json` 前复制到 `deck/<id>/history/<ts>.json`（保留最近 N 份）；`deck/.bak/` 与 todo 同规则。
- 迁移工具（`scripts/vcsop-data.js`）：export/import 的 `data/**` 规则扩展 `deck/`；链接重写把 `deck/<id>/` 引用视为相对路径；doctor 增加「deck 引用悬空、outline 校验失败、render 缺失」检查。
- 插件打包：`templates/deck/` 随项目复制（Obsidian `build-obsidian.js` 的 dirsToCopy 增加；VS Code 默认包含）；用户 `deck/` 数据不进包（`.vscodeignore` 加 `deck/**`）。

---

## 5. 技术栈与依赖（零新增 npm 依赖优先）

| 需求 | 方案 | 依赖 |
|---|---|---|
| 模板渲染/编译 | 浏览器与 Node 共用的纯 ES modules（`src/deck/`） | 无 |
| LLM 调用 | Node 内置 `fetch`/`https` | 无 |
| zip 导出 | 复用 `scripts/vcsop-data.js` 的 `buildZip`（已实现 CRC、UTF-8） | 无 |
| HTML 幻灯片运行时 | 借鉴 pku 的 deck-stage.js/runtime.js 思路，自己写精简版（翻页/缩放/打印/备注） | 无 |
| PDF | 浏览器打印 | 无 |
| PPTX（P4） | `PptxGenJS`（MIT）放 `assets/vendor/`，本地优先 | 本地文件 |
| 测试 | `node --test`，Mock provider；fixtures 在 `tmp/` | 无 |

**语言**：JS（ES modules）为主；渲染函数、校验、编译纯逻辑用 JS，避免 Python/Node 双语言。若之后需要 Python 做数据分析/画图，作为**可选插件**（`python-bridge`）另行评估，不进入核心。

---

## 6. 分阶段路线（建议）

> 排期原则：D3 通过后才动 Deck 代码；D4（构建接入）与 Deck Studio 互不影响，但**不要同时改 `server.js` 静态服务与打包脚本**。D5 全量回归前完成 Deck P0/P1 的回归项。

| 阶段 | 内容 | 依赖 | 估算 | 验收 |
|---|---|---|---|---|
| **P0 只读预览** | `templates/deck/vcsop-dark` 模板包；`outline v1` + `deck v1`；`map` 确定性映射（节点树→outline）；`compile`（layout 选择/降级/诊断）；`render`（HTML）；Deck Studio 左侧树 + 右侧 iframe；`/api/deck/templates|outline/map|compile|render|preview` | D3 | 0.5–1 天 | 选一个 todo 文件，生成 outline → 预览 16:9 页面；Console 无报错；不改 todo 文件 |
| **P1 编辑与导出** | outline 树编辑/排序/锁定/改 layout；保存/历史；zip 导出；PDF 打印；诊断条；来源节点定位 | P0 | 1–1.5 天 | 手改一页 → 预览立即更新 → 导出 zip 打开可翻页/打印 |
| **P2 LLM 生成** | `data/llm.json` 配置页；Mock/OpenAI 兼容 provider；`outline/generate|expand`；校验重试；prompt 入库（Prompt Library `Deck` 类型） | P1 | 1–1.5 天 | 无 Key 的 Mock 全链路；有 Key 生成 outline 通过 L2 校验；错误可读 |
| **P3 多模板** | `pku-red`（借鉴）、`html-ppt-generic`（MIT shared）；layout registry 按模板校验；单页重新生成 | P2 | 1–1.5 天 | 同一 outline 切换 3 个模板渲染成功；布局降级有诊断 |
| **P4 导出扩展** | PPTX（PptxGenJS）、card-3x4 / longpage 输出目标、演讲备注视图 | P3 | 1–2 天 | 导出的 pptx 可在 Keynote/PowerPoint 打开；卡片模板可导出 |
| **P5 质量** | 数字溯源报告面板、内容溢出高亮、性能（>100 页）与迁移工具扩展、文档 | P4 | 0.5–1 天 | doctor 覆盖 deck；回归测试通过 |

**总估算：约 5–7 个工作日（不含 Mac 验证与你的反馈轮次）。**

**最小可用（MVP）建议先做 P0+P1**：不接 LLM 也能把「思维导图 → 内容框架 → 展示页面」这条主链路跑通，LLM 是增强项。

---

## 7. 风险与取舍

| 风险 | 影响 | 对策 |
|---|---|---|
| 许可：仓库无 license、PKU 校徽/字体 | 对外分发有合规风险 | 内部单机自用；对外只保留 MIT 部分与自写模板；不打包校徽 |
| 模板渲染质量（中文长标题、数字溢出） | 页面难看 | 预算/溢出预检 + 预览高亮 + 用户手动改短 |
| LLM 输出不可控（结构/数字） | 内容错误 | L2 校验、数字溯源、降级不丢内容、单页重新生成 |
| 多模板维护成本 | 每加模板要写 JS 渲染 | 模板包契约 + registry + 通用布局；先从 3 个开始 |
| 密钥泄漏 | 安全 | 只存 `data/llm.json`；GET 不回传；日志脱敏；离线可完全不用 |
| 数据迁移 | 旧 todo 文件被误改 | Deck 独立目录；只读 todo；迁移工具扩展 |
| Python 依赖 | 三宿主不可用 | 全部 JS；不引 FastAPI |
| 与 D4 构建冲突 | 发布包缺文件 | `templates/deck/` 加入打包复制；`deck/` 用户数据排除 |

**取舍结论**

- 不引入 Python、不引入框架、不引入数据库：符合「单机、零依赖、可迁移、离线优先」。
- 不直接复制 18 个 Python 渲染器；只借鉴 schema、布局、LLM 约束、视觉守则，**模板与渲染用 JS 重写**。
- 不做多用户/计费/登录/任务队列（与 pku 一致）。
- 不一次性做 17 个 html-ppt 模板；先 3 个，按使用反馈扩展。

---

## 8. 验收基线（D 阶段完成后的回归补充）

- R-DECK-01：打开 Deck 页无新增 Console 报错；iframe 首次点击才加载。
- R-DECK-02：选中节点 → 生成 outline → 页面数量、章节数与预期一致；不修改 todo 文件（`git status` 干净）。
- R-DECK-03：编译输出 diagnostics 为空或只有 warning；每个数字要点都能在源文找到。
- R-DECK-04：导出 zip 解压后 `index.html` 双击可打开、可翻页、可打印为 PDF（一页一张）。
- R-DECK-05：LLM Mock 模式与真实模式结果通过同一套 L2 校验。
- R-DECK-06：三宿主（VSCode/Obsidian/独立 HTTP）加载 Deck 页与导出一致。

---

## 9. 已确认的决策（2026-12-18 17:05，用户回复 `1A 2A 3A 4A 5A`）

| 问题 | 决策 | 对后续的影响 |
|---|---|---|
| Q1 集成方式 | **A：JS 原生重写**，借鉴架构/模板/约束，不引入 Python | 渲染器、校验、编译全部 JS（`src/deck/`）；不复制 18 个 Python 渲染器，只借鉴布局与约束 |
| Q2 内容框架来源 | **A：思维导图映射 + LLM 只对选中章节扩写** | P0 先做确定性 `outline/map`；P2 的 `outline/expand` 只处理选中章节，不整份重写，便于溯源 |
| Q3 LLM 接入 | **A：OpenAI 兼容**（DeepSeek/OpenAI/Ollama/LM Studio/自建），Mock 可离线 | `data/llm.json` 存 baseUrl/model/key；GET 不回传 key；默认 Mock |
| Q4 Deck 数据位置 | **A：`deck/<id>/` 独立目录**，不改 todo v2，只 journal 引用 | 第 4 节的备份/迁移规则按此执行 |
| Q5 首个模板 | **A：`vcsop-dark`（默认）+ `pku-red`（学术）** | P0 做 `vcsop-dark`；`pku-red` 在 P3 随多模板引入（不打包 PKU 校徽） |

**排期：等 D4/D5 全部通过后再开始 P0**（用户选择）。在此之前不改 Deck 代码，只可做只读准备（调研笔记 `tmp/deck-research-notes.md`、本文档维护）。

开工顺序：D3 通过 → D4（Vite 构建与三宿主接入）→ D5（全量回归）→ P0（只读预览）→ P1 → P2（LLM）→ P3（pku-red）→ P4 → P5。P0 验收项沿用第 6 节与第 8 节 R-DECK-01～04；P2 起补 R-DECK-05；三宿主一致性 R-DECK-06 在 P1 后补测。
