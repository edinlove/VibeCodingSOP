# VCSOP DeckScript 产物格式（HTML 单文件）方案（待决策，未实施）

> 日期：2026-12-28　状态：**只设计、未实施**。确认后按第 8 节拆成第 14、15 批。
> 用户原话：“1、调整后续开发顺序，给我列出后续开发计划的简要清单。2、DeckScript页面中，增加一个输出格式的下拉菜单的选项：‘HTML单文件’，要求输出的是通用HTML格式，该格式可以根据需要增加图表和丰富的动态样式，文字用思源宋体，字体小四好大小，因为要用手机打开也能正常阅读，而且最好生产的HTML没有边距或者窄边距，避免手机阅读时浪费阅读空间。此外，改输出格式是否只有‘AI大模型输出的内容’才必要，需要给你我提供建议。我这里的输出格式，不是指提示词的格式，而是我期望的最终产物的格式。先评估然后给我解决方案，先不用实施。”
> 当前基线：1.0.35；全量 409/409（36 文件）；第 11–13 批已完成；未提交、未发布；14729 开发服务运行中。

---

## 1. 后续开发计划简要清单（调整后顺序）

现状：代码层面的批次（第 1–13 批）已全部完成。剩余工作 = 本方案（第 14、15 批）+ 《VCSOP-剩余开发计划整理（2026-12-27）》里的验收、提交、归档 + 两个可选增强。

| 顺序 | 批次 / 事项 | 内容 | 前提 / 说明 |
|---|---|---|---|
| 1 | **第 14 批：HTML 单文件（基础版）** | c.md → 同名 `.html` 单文件：思源宋体（内嵌子集）、小四字号、窄边距、目录、深色模式、附录折叠、生成记录页签预览、`run.c.html` 记录；“产物格式”下拉 | 本文 Q1–Q7 确认 |
| 2 | **第 15 批：HTML 增强** | 图表（柱状 / 折线 / 环形 / 时间线 / 对比 / 流程 / 数字卡）、入场动画、阅读进度条、打印样式、受限 HTML 片段 | 第 14 批通过；可与第 14 批合并 |
| 3 | 验收问题修复 | 第 14/15 批 CDP 与网页端实测发现的问题，单独一轮全量测试 + 四构建 | 随时可插队 |
| 4 | V-2v | voice2md“复制 24 小时链接”真实签名验证（不产生费用） | 14729 重启后，约 10 分钟 |
| 5 | **Q-1a：网页端总验收** | Prompt（生成 / 导出 a）→ DeckScript（b / c / HTML / 生成记录）→ Slide（编译、字段编辑、SlideLibrary）→ plab → voice2md → 大模型API 四家 | 功能批次全部完成后 |
| 6 | **Q-2：提交 + 版本号 + CHANGELOG + tag** | 提交粒度、tag 格式、版本号（现 1.0.35，HTML 产物可考虑 1.0.36 或 1.1.0）待你定 | Q-1a 通过；可“先提交、暂不发布” |
| 7 | Q-1b / Q-1c：Obsidian、VS Code 实机验收 | 安装 release 包 → 启动服务 → 各页面、设置项 | 依赖第 6 步的可分发产物 |
| 8 | Q-1d：Mac 总验收 | 同步源码 → `npm ci` → `npm test` → 三构建 → 冒烟 | 依赖第 6 步 |
| 9 | 发布 | 渠道待定（只出本地包 / GitHub Release / 社区市场） | 第 7、8 步通过后 |
| 10 | Q-3：根目录 `.md` 归档 | 目标目录、保留清单、README 索引待你确认 | 验收之后 |
| 11 | 可选：D-ollama（待开发）、D-newtype（待需求） | Ollama 本地模型；图像 / 嵌入等新类型 | 你决定是否做、何时做 |

可调点：① 第 15 批可并入第 14 批一次做完；② 想尽快验收可以第 1 → 5 → 6，把第 2 批挪到发布之后；③ 提交越早越好，避免未提交范围继续扩大（当前第 8–13 批 + 本方案都在同一未提交范围里）。

---

## 2. 现状：三份产物与“格式”在哪里出现

当前 Deck 链路（阶段 A/B/C）：

| 产物 | 位置 | 性质 | 当前格式 |
|---|---|---|---|
| a（全量内容提示词） | `<数据目录>/vcsop/historylog/a/` | **提示词**，交给外部 AI 生成 c | md（固定） |
| b（面向对象内容提示词） | `vcsop/deckscript/history/b/<runId>/` | **提示词**，交给大模型生成 c | md（固定） |
| c（面向对象内容脚本） | `vcsop/deckscript/history/c/<runId>/` | **最终内容产物**（长文：章 / 页 / 要点 / 附录 A–D + JSON 附录） | md |
| Slide 交付物 | `<DeckScript 工作目录>/slides/<id>/` | **最终演示产物**（幻灯片） | 已编译为 HTML（模板渲染） |

DeckScript 页面现有两处容易混淆的地方：

1. 配置区第 105 行已有“输出格式”下拉 `#dsToolFormat`（`generic` 通用格式 / `pku_ppt_try 类工具`）。它**不是**产物格式，而是写进 b 提示词第 6 节、约束 c 的 Markdown 结构“给哪个外部工具排版用”。建议**改名为“目标工具格式”**，腾出“输出格式”这个名字给新需求。
2. “② 生成记录”页签目前只预览 md（文件页签：part 1..N / 合并 / c），没有 HTML。

---

## 3. 问题二：改输出格式是否只有“AI 大模型输出的内容”才必要？

**结论：是，但建议做成“c 总是保存 md，按需同时生成 HTML”，而不是让大模型直接输出 HTML。**

理由：

- a、b 都是**提示词**，复制给外部 AI 用；它们不需要“阅读格式”，格式固定 md 才便于外部工具消费，加格式选择只会增加提示词复杂度。
- c 有两种产生方式：① “复制提示词”交给外部 AI 自己生成——产物格式由你在外部决定，VCSOP 不介入；② “调用大模型生成 c”（第 9 批）——**这是 VCSOP 唯一直接产生最终内容产物的地方**，格式选择只在这里有意义。
- Slide 编译产物已是 HTML，但那是“幻灯片版式”（一屏一页、放映用），与“手机长文阅读”是两回事；Slide 页“输入脚本 c”依赖 md 的页级结构，**不能**换成 HTML 输入。
- 所以：格式下拉只放在 b 预览区“调用大模型生成 c”按钮行；a/b 不动；Slide 不动。

---

## 4. 生成方式：三种方案对比

| | A：md 为源 + VCSOP 本地渲染 HTML（推荐） | B：大模型直接输出 HTML 单文件 | C：混合（大模型写 md，允许内嵌图表/HTML 块） |
|---|---|---|---|
| 做法 | 大模型仍按 b 输出 c.md（附录 A–D、JSON 附录不变）→ 服务端 `js/deck-html.js` 把 c.md 渲染成同名 `.html` | 改 b 第 6 节：大模型直接写完整 HTML（含 CSS / JS） | 同 A，但渲染器识别 ```chart / ```timeline / ```compare / ```flow / ```cards / ```html 代码块并转成图表或白名单 HTML |
| 分段 / 合并 | 零改动（现有“part 1..N + 合并”链路不变） | **多段时合并 HTML 片段极易破坏闭合结构**；“只合并不改写”对 HTML 不成立 | 零改动（块是 md 代码块，合并时原样保留） |
| 附录 D / JSON 附录 / Slide | 不变，Slide 可继续用 md | 需另定 HTML 里的附录形式，Slide 解析失效 | 不变 |
| 图表与动态样式 | 由渲染器统一提供（第 15 批加图表 DSL） | 大模型自由发挥，质量不可控 | 渲染器统一渲染，内容由大模型提供 |
| 手机适配 / 字体 / 字号 | 由我们保证 | 靠大模型遵守提示词，经常漏写 viewport / 字号 | 由我们保证 |
| 安全性 | 大模型无法注入脚本（脚本只来自固定模板） | 大模型可写入任意脚本 / 外链 | 块级白名单清洗 |
| 可测性 | 纯函数 + Node 测试 | 只能人工看 | 纯函数 + Node 测试 |
| 已有 c 能否转 HTML | 可以（一键转换） | 不行 | 可以 |

**推荐 A + 第 15 批的 C**：c 始终是 Markdown 源；HTML 是渲染产物。用户要的“图表和丰富的动态样式”由渲染器提供，大模型只需在 c 里写结构化数据块。

---

## 5. HTML 单文件规格

### 5.1 文档骨架

- `<!doctype html><html lang="zh-CN">`，`<meta charset="utf-8">`，`<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">`。
- 安全：`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:">`——禁止一切外链（防追踪像素 / 外链失效），图片只允许 data URI。
- 不引用任何外部资源，双击即可离线打开。

### 5.2 字体（思源宋体）

- `font-family: "SHS", "Source Han Serif SC", "Noto Serif CJK SC", "Noto Serif SC", "Songti SC", "SimSun", serif;`
- **内嵌子集**：用本机 Python fonttools（已装 4.66.1）+ `C:\Windows\Fonts\SourceHanSerifCN-*.otf` 一次性生成“GB2312 一级字 + ASCII + 常用标点”共 3,902 字的 woff2，放到 `assets/fonts/`，运行时 base64 内嵌。**已实测**（`tmp/font-sub-test.py`，输出在 `tmp/`）：regular 774.3 KB、semibold 789.3 KB；base64 后约 1.06 MB / 1.08 MB。不需要新增 npm 依赖。
- 子集外生僻字自动回退系统宋体，不会显示成方块以外的问题。
- 可选“轻量”开关：不内嵌字体，只用系统栈（文件只几十 KB，但安卓上多半没有思源宋体）。

### 5.3 字号与边距（小四、窄边距）

- 小四 = 12pt = **16px**：正文 16px / 行高 1.8；标题 24px / 20px；脚注、来源行 14px（≥13px，手机不缩字）。`-webkit-text-size-adjust:100%` 防止 iOS 横竖屏自动放大。
- 边距：`html,body{margin:0}`；正文容器 `padding: 10px 10px calc(24px + env(safe-area-inset-bottom))`；桌面 `@media (min-width: 900px)` 时 `max-width: 820px; margin: 0 auto; padding: 24px 28px`。
- 右上角悬浮开关：**窄 / 宽**（窄 = 手机 6px、桌面无居中限制；宽 = 20px），选择存 localStorage；另有“字号 A- / A+”两档（16 / 17.5px）。

### 5.4 阅读体验与动态样式（全部内联、无第三方库）

- 顶部细进度条（滚动比例）；悬浮“目录”按钮 → 半屏抽屉，h2 章 / h3 页两级，滚动高亮当前章。
- 深色 / 浅色切换（默认跟随 `prefers-color-scheme`，手动选择存 localStorage）。
- 附录 A（裁剪说明）、附录 B（关键问题）、附录 C（JSON 附录）、附录 D（生成信息）默认折叠成 `<details>`，正文从第 1 章开始，减少阅读干扰。
- 每章标题吸顶（`position: sticky`），章节之间留白，长文可断点续读。
- 卡片化要点：每个 h3“页”渲染为圆角卡片（浅色 #fff、深色 #1e1e1e），要点首句加粗。
- `{{待补:…}}` 标记渲染为黄色高亮，方便手机上一眼看到待补点。
- 打印样式 `@media print`：隐藏悬浮按钮、展开全部附录、黑白友好。

### 5.5 图表（第 15 批）

| 块 | 用途 | 渲染 |
|---|---|---|
| ```chart `{type:"bar"\|"line"\|"donut", title, unit, series:[{label,value}]}` | 数据对比、趋势、占比 | 内联 SVG，带坐标轴、数值标签 |
| ```timeline `[{time,event,note}]` | 时间线 | 竖线 + 节点 |
| ```compare `{left:{title,items[]}, right:{title,items[]}}` | 对比 | 左右卡片 |
| ```flow `[{step,text}]` | 流程 | 步骤箭头 |
| ```cards `[{value,unit,label,note}]` | 大数字卡片 | 3 / 4 列网格（手机 2 列） |
| ```html（受限） | 复杂示意 | 白名单清洗：保留 table / div / span / ul / li / b / i / sup / sub / mark / details / summary / style（去 url() 外链），删除 script、iframe、on* 属性、javascript: |

渲染时机：内容进入视口时用 `IntersectionObserver` 触发入场动画（SVG 描边、柱子生长、卡片淡入）；`prefers-reduced-motion` 时不动画。JSON 解析失败 → 原样显示为代码块并在页首提示“第 N 个图表块格式错误”。

大模型怎么知道能写这些块：选择 HTML 产物时，在 c 阶段消息里追加一段“产物增强指令”（`llmRun.buildCStages` 增加 `appendNote`），列出 5 个块的语法与“每章 0–2 个图表，数字必须来自 a”；**b 提示词文件本身不改**，选 md 产物时不追加。

---

## 6. 数据与三端一致

- 产物位置：`<数据目录>/vcsop/deckscript/history/c/<runId>/<与 c.md 同名>.html`（不随“面向对象脚本工作目录”移动；同名不覆盖，加 `-2`）。
- `history/runs/<runId>.json` 的 `run.c` 增加：`html: { file, rel, bytes, rendererVersion, font: 'embedded-common' | 'system', createdAt }`。旧记录无此字段照常显示。
- 生成接口：`POST /api/deckscript/output` 增加 `format: 'html'`（md 照常保存 + 渲染 html）；新增 `GET /api/deckscript/history/html?rel=`（只读 `deckscript/history/` 下 `.html`，≤ 12 MB，越界 403）与 `POST /api/deckscript/history/render-html {runId}`（对已有 c.md 生成 HTML，Q7）。
- 渲染在**服务端**：网页 / Obsidian / VS Code 三个 iframe 请求同一个接口，产物、预览完全一致，不会出现两套渲染结果。
- “② 生成记录”页签：run 元信息加“HTML：已生成 1.2 MB / 未生成”；文件页签在“c”后加“c.html”；右列用 `<iframe sandbox="allow-scripts" srcdoc="…">`（不给 `allow-same-origin`，脚本无法访问父页面）预览，手机宽度模拟开关（390 / 820px）；“在新标签打开”直接打开 `/api/deckscript/history/html?rel=`。
- Slide 页、SlideLibrary 不受影响（仍只认 md）。
- 安全清洗（渲染器内）：marked 关闭原始 HTML 输出（`html()` 钩子），原始 `<...>` 一律转义；只放行第 5.5 节的受限块。

---

## 7. 文件名与示例

```
vcsop/deckscript/history/c/20261228-1210ab-x9k2qf/
  d9-a-面向对象内容-20261228-121530.md     ← c（Slide 继续用它）
  d9-a-面向对象内容-20261228-121530.html   ← 新：手机阅读版
```

---

## 8. 实施拆分

### 第 14 批（基础版，约 0.5–1 天）

1. `assets/fonts/source-han-serif-sc-common.woff2`（fonttools 一次性生成，附生成命令到 README）；打包白名单 / `check:package-assets` 同步。
2. 新文件 `js/deck-html.js`（纯函数，Node 测试直接执行）：`extractAppendices`、`renderDeckHtml({ md, title, meta, fontMode, margins })`、`RENDERER_VERSION`；marked 由 `require('../assets/marked.min.js')` 加载（已实测可在 Node 里 `parse`）。
3. 服务端：`/api/deckscript/output` 的 `format: 'html'`；`GET /api/deckscript/history/html`；`POST /api/deckscript/history/render-html`；`run.c.html`。
4. 前端：b 预览“调用大模型生成 c”行加“产物格式：Markdown（默认）/ Markdown + HTML 单文件（手机阅读）”（localStorage `vcsop.deck.cFormat`）；保存 Toast“已保存 c.md 与 c.html”；生成记录页签 c.html 页签与预览。
5. 配置区第 105 行“输出格式”改名“目标工具格式”。
6. 测试 `test/deck-html.test.js`：骨架 / viewport / CSP、字体 base64、字号 16px、边距 CSS、目录、附录折叠、XSS（`<script>`、`onclick`、`javascript:`、外链 img）、输出接口 html 保存 + `run.c.html`、html 接口越界 403、render-html 不覆盖；CDP：390×844 手机视口截图 + 深色 + 目录跳转。

### 第 15 批（增强，约 0.5 天）

图表 5 块 + 受限 ```html、入场动画、进度条、打印样式、c 阶段“产物增强指令”；测试加图表渲染、非法 JSON 降级、白名单清洗；CDP 截图。

---

## 9. 需要你决策

| # | 问题 | 选项（推荐加粗） |
|---|---|---|
| Q1 | 生成方式 | **A** md 为源 + 本地渲染（推荐）；B 大模型直出 HTML；C A + 第 15 批扩展块 |
| Q2 | 格式下拉位置 | **A** b 预览“调用大模型生成 c”行；B 配置区（与 JSON 附录并列）；C 两处同步 |
| Q3 | 字体打包 | **A** 内嵌常用 3,902 字 regular（约 1.06 MB，标题用合成粗体）；B regular + semibold（约 2.1 MB）；C 只用系统宋体栈（几十 KB，安卓可能不是宋体） |
| Q4 | 边距 | **A** 默认窄边距（手机 10px 内边距、0 外边距；桌面 820px 居中）+ 窄/宽开关；B 完全无边距；C 只有开关，默认宽 |
| Q5 | 第 15 批图表 | **A** 5 类 DSL + 受限 ```html；B 只做样式，不做图表；C 不做第 15 批 |
| Q6 | 附录折叠 | **A** 附录 A–D 默认折叠；B 全部展开 |
| Q7 | 历史 c 转 HTML | **A** 生成记录页签加“为此 c 生成 HTML”；B 不做 |

另需你确认：第 14、15 批合并做还是分开做（推荐分开：基础版先验收手机阅读效果，再决定图表需求）；Q-2 提交时版本号用 1.0.36 还是 1.1.0。
