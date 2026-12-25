# VCSOP-Deck 阶段 C（Slide 演示交付）设计方案 v2（已实施）

> **状态：已实施（2026-12-25）**。按本文 v2 与用户确认（“其余按推荐，开始实施吧”；Q1-B、Q4-A PKU 红一期且去校徽照片、大模型功能全部移交阶段 D）完成一期。验证：全量测试 248/248、`node scripts/build-frontend.js` 通过、Edge（CDP）实机检查 slide.html / 主页面浮层 / 技术分享与 PKU 红交付物页无控制台报错。实机中发现并修复：`slPkuSubtitleWrap` 元素 id 拼写不一致；PKU 红交付物被 html-ppt `shared/assets/runtime.js` 覆盖导致只显示 LOADING 骨架；PKU 的作者/机构/日期/箴言未写入 slides.json。已知限制：PPTX 与多模板对比留 C-2；三宿主（网页/Obsidian/VS Code）实机验收待做；未提交、未发布。实施笔记见 `tmp/slide-impl-notes.md`。

> 2026-12-25 17:30 修订（v2）。相对 v1 的变化：按你的确认，**大模型相关功能（DeepSeek API 设置页签、调用、Key 存储、用量、生成模式）全部移交阶段 D**；阶段 C 只做确定性编译：读 c（md，页级结构 + 文末 JSON 附录）→ 解析成幻灯片 JSON → 套模板编译 HTML → 交付物进 SlideLibrary。Slide 按钮位置按 Q1-B（Table 视图 → DeckScript → Slide → 保存）；PKU 红答辩模板一期做，去掉校徽与校园照片。阶段 A、B 的剩余工作全部推迟。本方案未移动文件、未改代码、未改数据。

## 1. 先回答你的几个问题

### 1.1 整合 pku_ppt_try 后要不要启动两个服务、两个端口？

**不需要。** pku_ppt_try 里有两个进程才能工作的东西，但阶段 C 一个都不用：

| pkuppt 的部分 | 它在原项目里的作用 | 在 VCSOP 里 |
|---|---|---|
| `server/app.py`（FastAPI，8787 端口） | 网页 demo 的后端：接收文稿 → 调 DeepSeek → 生成任务 | 不用。这部分属于“大模型”，移交阶段 D |
| `scripts/generate.py`（Python 命令行） | 文稿 → 调 DeepSeek → 生成 | 不用。调用逻辑改写进 VCSOP 现有的 `hosts/server.js` |
| 模板与运行时（HTML/CSS/JS） | 浏览器里渲染 deck | 直接搬进 `vendor/pku-ppt/`，由 VCSOP 编译时复制进交付物 |

VCSOP 始终只有 **一个服务、一个端口 14729**。交付物预览走同一个服务的 `/slides/` 路径；交付物本身是纯静态 HTML，双击 `index.html` 也能打开。不需要 Python、不需要 npm 新依赖、不需要第二个端口。

### 1.2 c 只能是 JSON 格式吗？

**不是。** c 是 Markdown，人读和大模型读都用它；文末的 JSON 附录是可选的机器辅助块。阶段 C 的解析规则：

1. 以 Markdown 正文为准：`#` 题目、`##` 章节、`###` 页，页内的“页类型 / 一句话主旨 / 要点 / 结构化素材 / 讲稿备注”按阶段 B 写入的格式解析。
2. 如果文末有 `vcsop-audience-script` JSON 附录，就与正文对照：附录字段优先，两者不一致时在诊断里提示。
3. 没有附录也能编译，只是布局判断会弱一些（例如“数据 3 个以上才用 KPI 卡”）。

### 1.3 pkuppt 里有没有类似 c 的文件？它的生成机制是什么？

有“c 的机器部分”的对应物，没有“c 的 Markdown 部分”的对应物：

| pkuppt 文件 | 对应 VCSOP 的什么 | 说明 |
|---|---|---|
| `D:\github-code\vcsop\pkuppt\previews\<模板id>\data\slide.json` | c 的 JSON 附录（“通用幻灯片 JSON”，generic slide_json） | 渲染器的直接输入。例：`D:\github-code\vcsop\pkuppt\previews\tech-sharing\data\slide.json` |
| `D:\github-code\vcsop\pkuppt\pku-red-defense-ppt\assets\template\data\slides.json`、`previews\pku-red\data\slides.json` | PKU 红模板专用的编译格式 | 由 generic slide_json 经 `compile_to_pku` 转换得到 |
| `examples\input.md`（README 提到，你下载的目录里没有） | 全量文稿 a（LLM 之前的输入） | 缺失不影响 |

pkuppt 的生成机制（读源码结论）：文稿 → DeepSeek → **generic slide_json** → 模板渲染器 → 输出目录（`index.html` + `style.css` + `assets/` + `data/slide.json`）。**渲染这一步本身不依赖大模型**：它的 `scripts/build_previews.py` 就是用固定的 slide.json 给 17 套模板各渲染一份预览。

VCSOP 阶段 C 的对应关系：**c.md 取代“文稿 + slide_json”两样东西**。VCSOP 自己解析 c，得到 generic slide_json（本方案记为 `vcsop-slide-json/1`），再交给渲染器。generic slide_json 的结构示例（来自 pkuppt 的 tech-sharing 预览）：

```json
{
  "title": "……", "subtitle": "……",
  "slides": [
    { "type": "cover", "title": "……" },
    { "type": "contents", "title": "目录", "bullets": ["背景与意义", "……"] },
    { "type": "section", "title": "背景与意义", "bullets": ["宏观背景", "核心问题"] },
    { "type": "content", "title": "……", "section": "背景与意义", "layout": "three-column",
      "columns": [{ "title": "……", "body": "……" }],
      "notes": "讲稿备注" }
  ]
}
```

它和阶段 B 已经写进 b 的 c 规范（第 4.1 节：页类型、一句话主旨、要点“标题：正文”、数据/对比/时间线/流程素材、讲稿备注、JSON 附录字段 `role/keyMessage/bullets/data/compare/timeline/steps/speakerNotes`）基本一一对应，**不需要在 DeckScript 的“场景库”或“配置”里新加内容**；布局名仍然由阶段 C 决定（B 的边界不变）。

### 1.4 `vendor/` 是不是以后类似项目都放这里？

**是，建议作为固定约定**：

- 第三方项目一律放 `vendor/<项目名>/`（只读）；本项目自己的代码不放。
- 原样保留，必要修改（如字体改系统字体、编辑保存改走 VCSOP 服务）逐条写进 `vendor/<项目名>/README.md`（来源地址、下载日期、许可证、修改清单）。
- 保留上游 LICENSE；没有许可证的项目不搬代码，只参考后重写（如 pku_ppt_try 的 Python）。
- 打包脚本原样复制 `vendor/` 到三宿主包；不进 Vite 构建；`check:package-assets` 增加 `vendor/` 必需文件检查。

### 1.5 PKU 红模板的“字段修改”保存到哪里？

pkuppt 现在的做法（`templates/html-ppt/shared/assets/runtime.js` 第 169–240 行；PKU 模板的 `deck-stage.js` 同理）：

1. “字段修改”是“当前页的查找替换”，只能改文字，不能改版式；
2. 修改**存在浏览器 localStorage**（键 `fxt-ppt-deck-edits:<页面路径>`），刷新仍生效；
3. 它**不会写回 slide.json，也不会写回任何源文件**；面板提示写着“重新生成会丢失”；
4. 换浏览器、换电脑、清缓存就没了；“下载修改后的网页包”是把改过的页面重新打包下载。

所以按现状：**不会保存到 c，再次打开也不一定是你改过的内容**（只有同一浏览器里有）。VCSOP 建议改掉这一点，见决策 Q6。

## 2. 阶段 C 流程（确定性编译，不调用大模型）

```
面向对象内容脚本 c（md，页级结构 + 可选 JSON 附录）
        │  1. 解析：Markdown 章节/页 + 附录对照 → 诊断
        ▼
vcsop-slide-json/1（generic slide_json）
        │  2. 布局判定：按素材选布局；连续同布局最多 2 页；数字必须来自 c
        ▼
模板渲染器（通用 / 6 个专用 / PKU 红）
        │  3. 物化：index.html + style.css + assets/
        ▼
<数据目录>/vcsop/slides/<id>/  →  SlideLibrary 列表、预览、编辑、重新编译、zip、删除
```

## 3. 从 pkuppt 移动到 `vendor/pku-ppt/` 的文件（一期）

| 源（pkuppt） | 目标 | 处理 |
|---|---|---|
| `templates/html-ppt/shared/assets/{base.css, runtime.js, jszip.min.js, animations/}` | `vendor/pku-ppt/shared/assets/` | 原样；runtime.js 加“编辑保存到服务端”的最小补丁（见 Q6） |
| `templates/html-ppt/shared/assets/fonts.css` | 同上 | 改写为系统字体栈，去掉 8 个 Google Fonts 外链 |
| `templates/html-ppt/<17 个模板>/style.css + manifest.json` | `vendor/pku-ppt/templates/<id>/` | 原样 |
| `pku-red-defense-ppt/assets/template/` | `vendor/pku-ppt/pku-red/` | **去掉** `assets/media/` 里的校徽（`pku-logo.png`）与校园照片（北大校门、博雅塔、未名湖等）；`motto`（“爱国·进步·民主·科学”）默认留空，可在 Slide 配置里填写；其余保留 |
| `html-ppt-templates/LICENSE` | `vendor/pku-ppt/LICENSE-html-ppt.txt` | 保留 |
| `src/renderer/*.py`、`src/renderer/__init__.py`、`layouts.py` | 参考后重写为 `js/slide-render/*.js`、`js/slide-json.js` | 不复制 Python（pkuppt 无许可证） |
| `src/schema/`、`src/renderer/diversify.py` | `js/slide-json.js` | 校验与节奏调整 |

不移动：`server/`、`web/`、`index.html`、`prompt.md`、`README.md`、`requirements.txt`、`scripts/`、`_ref/`、`previews/`、`收款码/`、`react-vite-tailwind-template/`、`html-ppt-templates/{docs,examples,references,templates,assets/themes}`，以及 `src/llm/`（移交阶段 D 参考）。pkuppt 原目录不动。

## 4. Slide 页面设计

入口：工具栏“保存”上方新增“Slide”按钮（`assets/icon-slide.png`），顺序 Table 视图 → DeckScript → **Slide** → 保存；悬停显示“Slide”；点击打开覆盖层 iframe `slide.html`，浮层、关闭、刷新、Toast 与 DeckScript 一致。

### 4.1 页签①“配置”（工作台）

| 区域 | 内容 |
|---|---|
| 一、输入脚本（c） | 默认目录 `vcsop/deckscript/`（阶段 B 输出），可“打开”其他文件夹；只选 md；右侧“已选文件”；选中后立即解析并在下方显示诊断：章节数、页数、缺附录、推断的页类型、数据来源缺失 |
| 二、演示配置 | 模板（内置 18 套：17 套 html-ppt + PKU 红，及自定义）；页脚（作者 / 机构 / 日期）；演讲备注显示（写进 deck 的备注，演示者模式 S 可看）；页码显示；PKU 红专用：副标题、箴言（默认空） |
| 三、幻灯片结构 | 解析得到的 `vcsop-slide-json/1`：默认只读预览（折叠），可展开编辑 JSON；按钮“重新编译”（不重新解析 c 时可复用编辑结果） |
| 底部状态行 | 工作目录、选中脚本、模板、诊断汇总（阻断/提示）；按钮：取消、**生成 Slide** |

阻断 vs 提示：没有 `#` 题目、没有 `###` 页 → 阻断；缺 JSON 附录、页没有“页类型”、数据字段缺来源 → 提示（不阻断）。

### 4.2 页签②“SlideLibrary”

参照 Library 工具栏（刷新、关闭、搜索），交付物卡片，最新在前：

| 卡片元素 | 说明 |
|---|---|
| 标题 / 副标题 | 来自幻灯片 JSON |
| 元信息 | 来源 c 文件名、模板名、页数、修改次数、生成/最后修改时间 |
| 按钮（一行右对齐） | 预览（新标签页 `/slides/<id>/index.html`）、编辑（进入预览并打开“字段修改”）、重新编译、下载 zip、打开目录、删除（移到 `backups/slides/`） |

### 4.3 交付物与修改的保存（见 Q6）

```
<数据目录>/vcsop/slides/
  <YYYYMMDD-HHmmss>-<模板id>/
    manifest.json      # 标题、来源 c（相对路径 + sha256）、模板、页数、edits 次数、时间
    data/slide.json    # 解析得到的 vcsop-slide-json/1（编辑后更新）
    data/edits.json    # 字段修改记录（若选 Q6-A）
    deck/              # 交付物：index.html、style.css、assets/
    deck.zip
backups/slides/
```

## 5. 服务端接口（新增，零依赖）

| 接口 | 方法 | 功能 |
|---|---|---|
| `/api/slide/parse` | POST | 解析 c（返回 slide_json + 诊断），供“配置”页签实时预览 |
| `/api/slide/compile` | POST | 编译并保存交付物（输入：c 路径或编辑后的 slide_json + 模板 + 配置）；同名不覆盖，自动生成新 id |
| `/api/slides` | GET | 交付物清单（读 manifest，mtime 缓存） |
| `/api/slide/edits` | POST | 保存字段修改（Q6 选 A 时），并立即重新渲染该交付物 |
| `/api/slide/delete` / `reveal` / `export-zip` | POST | 删除（备份）、打开目录、重新打包 |
| `/slides/<id>/<file>` | GET | 只读预览，路径穿越防护，CSP，禁止写 |

## 6. 阶段 C 的分期

你说的“（一期）”以后统一叫 **C-1**。后续两期及其内容如下，标“可并入 C-1”的是我建议提前的：

| 期 | 内容 | 开发日 | 可否并入 C-1 |
|---|---|---|---|
| C-1（本期） | vendor 迁入（含 PKU 红去校徽）、字体替换；c 解析器与诊断；slide_json 校验与布局判定；6 个专用渲染器 + 通用渲染器 + PKU 红渲染器；编译、交付物、zip；Slide 页面两页签；预览服务；字段修改保存（按 Q6）；自动测试 + Edge 无头 + 网页实测 | 约 7–9 | — |
| C-2（增强） | PPTX 输出（浏览器端 vendored pptxgenjs）；同一份 c 一键生成多套模板对比；封面对应 c 的“视觉意图”从本地选图；字段修改写回 c（备份后更新附录与正文） | 约 3–4 | PPTX、多模板对比（+1.5–2 日） |
| C-3（扩展） | 导出 Marp / Slidev 等格式；更多模板专用渲染器；主题/配色微调面板 | 约 2–3 | 不建议（与目标关联弱） |

## 7. 风险

| 风险 | 对策 |
|---|---|
| c 格式与大模型实际写法不一致（标题层级、页类型写法） | 解析器容错 + 诊断逐条列出；以 JSON 附录优先 |
| 专用渲染器移植时样式走样 | 以 pkuppt 的 `previews/<模板>/index.html` 为对照基准，移植后逐模板截图比对 |
| PKU 红模板无许可证、含校徽 | 去校徽与照片；仅个人使用，vendor README 注明来源 |
| 交付物 HTML 含脚本 | 只在 `/slides/` 预览，CSP 限制为仅同目录资源；不允许访问 VCSOP API |
| 字段修改与源 c 不一致 | 交付物保留 edits.json 与来源 sha256；可选写回 c（C-2） |

## 8. 移交阶段 D 的大模型清单（不在阶段 C 实施）

设置页“大模型API”选项卡（DeepSeek 先跑通，以后 OpenAI 兼容）；API Key 存用户级目录、掩码显示、日志脱敏；测试连接、余额、用量与估算费用；`/api/llm/*`；系统提示词 `seeds/slide/llm/`；“大模型生成 / 润色”模式；远程访问默认禁止调用；>30000 字符分段生成。这些在阶段 D 立项时重新出方案。

## 9. 需要你决策

| # | 问题 | 选项 | 推荐 |
|---|---|---|---|
| Q1 | Slide 按钮位置 | A Table 视图 → Slide → DeckScript → 保存；B Table 视图 → DeckScript → Slide → 保存 | **B（已确认）** |
| Q2 | PKU 红答辩模板 | A 一期做，去掉校徽照片；B 二期；C 不做 | **A（已确认）** |
| Q3 | PKU 红模板的箴言“爱国·进步·民主·科学” | A 默认留空，配置里可填；B 保留原文；C 换成自定义默认句 | A |
| Q4 | c 的输入方式 | A Markdown 为主，JSON 附录可选、有则优先；B 必须带附录；C 只用附录 | A |
| Q5 | 一期做专用渲染器的模板（其余走通用渲染器） | A 6 个：tech-sharing、weekly-report、course-module、presenter-mode-reveal、editorial-monocle、knowledge-arch-blueprint；B 全部 17 个（+2–3 日）；C 只做通用 | A |
| Q6 | “字段修改”保存到哪里（影响“再次打开是否是我改过的”） | A 存到交付物目录 `edits.json`，同一台电脑任何浏览器、Obsidian/VS Code 里预览都生效（改 vendor runtime.js 一处）；B 保持 pkuppt 原样（只存浏览器 localStorage）；C A + “写回 c”（备份后同步更新 c 的附录与正文，阶段 B 的 b 下次可参考） | A（C 放 C-2） |
| Q7 | 编辑方式 | A 沿用“字段修改”查找替换（只能改文字）；B 增加按字段编辑（标题/要点/备注分别改）；C A + 在“配置”页签直接编辑幻灯片 JSON | A + C |
| Q8 | SlideLibrary 一期范围 | A 清单 + 预览 + 编辑 + 重新编译 + zip + 删除备份；B 再加分组/标签 | A |
| Q9 | 默认输入目录 | A `vcsop/deckscript/`；B 每次手动打开 | A |
| Q10 | PPTX 输出 | A 留在 C-2；B 并入 C-1（+1–1.5 日） | A |
| Q11 | 同一份 c 多模板对比 | A 留在 C-2；B 并入 C-1（+0.5 日，配置页“生成到多个模板”多选） | A |
| Q12 | 页脚、页码、备注显示默认 | A 全部显示，页脚作者留空；B 只显示页码 | A |
| Q13 | 预览方式 | A 新标签页（SlideLibrary 预览）；B 在 Slide 页面内嵌 iframe 预览；C A + 配置页签小窗预览 | A + C |
| Q14 | vendor 约定 | A 固定 `vendor/<项目>/` 并写入 README/AGENTS；B 每来一个项目再定 | A |
| Q15 | 阶段 D 立项时间 | A 阶段 C 验收后再立项；B 与 C 并行设计 | A |
