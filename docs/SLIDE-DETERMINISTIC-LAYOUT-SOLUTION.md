# VCSOP 无 AI 的确定性 Slide 排版方案

**这套思路可以成立，但应把“先算字数”改成“先保留语义块，再测量真实几何，再分页”。** 在 VCSOP 内做 HTML Slide，不需要 PPTX、Pandoc、Marp 或大模型。最稳妥的做法是固定整页舞台，全文正文使用同一个字号，内容不够就增加页数；不缩单个文本框，不裁掉末尾。真正的边界是不可拆的代码行、单行宽表或超长无空格标识符，它们要独立诊断和处理，不能假装按句拆分万能。

本方案是待决策设计，未实施功能代码，未恢复“Slide 新架构暂缓”路线。审计快照为 2026-12-30 22:50（Asia/Shanghai），HEAD `2abca702c05f04f0b78dfa2ffc95e9989df85228`。用户原话：“内容量可变、版式固定……如何保证不挤压、不溢出、全篇字号一致？”以及“不要被当前的框架限制住了”“不要按观点数量选择初始布局、调整字号档位”。

## 先修正对现有 Slide 的判断

现有项目已经是规则解析、生成 JSON、模板渲染，不是用 AI 排 Slide。问题不是缺少 AI，而是内容页容量约束没有贯穿解析、JSON 和模板输出。现有流程大致为：

```text
c.md → slide-c.js 解析章节/页/结构化字段
    → slide-json.js 布局判断和样式轮换
    → slide-render/*.js 模板编译
    → slide-deck.js 装配和保存
    → HTML + data/slide.json + 资源文件
```

这里的分页是 c 中已有页，不是“按容量重新装箱”。[`js/slide-c.js`](../js/slide-c.js)把 `##` 当章节、`###` 当内容页；`parsePage()`主要识别“要点/素材/讲稿”等字段，不把任意 Markdown 正文变成完整 AST。[`js/slide-json.js`](../js/slide-json.js)的布局判断主要看观点数量、数字或对比素材。`tocLevel=3`改变目录的粒度，不改 Markdown 标题层级本身，也没有按实际文本高度分页。

现有模板并非完全没有适配能力。PKU 红 [`index.html`](../vendor/pku-ppt/pku-red/index.html)声明 `deck-stage width="1280" height="720"`；通用 [`base.css`](../vendor/pku-ppt/shared/assets/base.css)使用 `width:100vw; height:100vh`，`overflow:hidden`。`runtime.js`里的 `scale()`主要服务缩略图/演示者预览，不等于每个正文框自动适配。对普通模板，浏览器尺寸变化会改变每行字数；屏幕小不等于正文应按比例缩小到看不清。

还有三个具体边界：

- 通用渲染器会重新生成封面/目录，目录最多 6 个章节，正文卡片最多 6 项；知识架构模板正文最多 5 项。PKU 红的方法最多 4 步、指标最多 4 项，对比两侧各最多 6 项。这些上限不能用“显示正常”替代验收。
- [`slide-layouts.js`](../js/slide-layouts.js)中存在 `slice(0,14)` 的卡片标题、自动分栏等策略。新的排版出口应保留源文、块身份和续页关系，不能再凭字数猜标题边界。
- 通用模板的渲染是封面/目录/章节页/内容页重新规划，目录显示的是模板章节，不应把模板装饰文本当成 c 的正文。章节错误需分别检查输入结构、JSON 编辑后的结构、目标渲染器，不能只归因于模型。

本轮只读核对了这些源码，没有打开真实交付物做浏览器交互或截屏验收。现有渲染器没有统一的“内容量→分页→整页校验”契约；观察到的裁切/溢出可通过上述固定尺寸和硬上限定位，但具体旧产物仍应按其源 c、JSON 和 HTML 分别复现。

## 原方案哪些部分成立

| 原判断 | 评估 | 在 VCSOP 中应采用的做法 |
| --- | --- | --- |
| 先算内容量，再决定分页和分栏 | 成立，但容量必须按真实字体、栏宽和行距算 | Markdown 先分语义块，再测量；不能直接拿字符数乘固定容量 |
| 全局字号固定，禁用逐框自动缩小 | 正文层面成立 | 整份演示共用一个正文字号；标题、代码等可以各自固定一个字号类别，不能每页变一次 |
| 宁可多页，不缩字 | 主要取舍正确 | 默认 22pt；先拆块、分页，再考虑用户选择的整份降档。不为了减少页数而逐页缩字 |
| 按句末标点拆长段 | 对段落有效 | 保留完整句子和出处；英文句号、网址、小数、内联代码不能误拆 |
| 输出栏数、字号、占用率和 98% 告警 | 很有用 | 告警只表示接近边界；超过可用区才是阻断，不靠告警后肉眼兜底 |
| 中文 1em、西文 0.54em、空格 0.32em 足以估高 | 初筛够用，做正式分页不够 | 粗估留作服务器预检；正式高度用实际浏览器排版测量 |
| 动态规划或整数规划是核心 | 优先级应降低 | 普通文档的语义块只有几十到几百个，先做有前瞻的贪心，黄金样例证明不足后再优化 |

“段落很多”和“一个段落很长”确实是不同问题。前者是若干可独立流动的语义块装不进一页，后者是一个块需要按句继续。两者都用同一套“源块→分片→分页”状态机处理，但块的拆分边界不同：列表项不能拆在句中，表格不能拆在单元格，代码不能随句号断行。

## 推荐方案：固定舞台加块流，而不是固定八个槽位

### 1. 页面先固定，屏幕只缩放整页

沿用 PKU 模板已有的 **1280×720 逻辑画布**。画布内所有长度、边距、行距和字号使用固定 CSS 值；外层容器随浏览器宽度/高度等比缩放。手机阅读模式另做流式布局，不用把一个投影页硬挤进手机宽度。

以正文 22pt 为例，在浏览器 CSS 坐标中约为 29.33px，占全页 22/720 ≈ 3.1% 高度。每页标题占一行，页脚/章节导航和安全边距先扣除，剩下的才是内容可用区。不要设置固定 `height:400px` 的正文框，也不要把每张卡片放在预先写死的 `grid-row/column` 中。

“全篇字号一致”建议定义为**正文和同一内容类别的字号一致**。页标题、正文、页脚、代码各自有固定类别，类别比例不随页面拥挤改变；如果连标题和正文都强制同号，视觉层级会消失。需要的话可在配置中选择“严格单一正文样式”，而不是把它误当所有排版需求。

### 2. 原 c 页级契约保留，新增块级来源身份

现有 `vcsop-slide-json/1` 被配置页、渲染器、测试共同使用，不宜直接改名或改掉已有字段。新增块流采用增量字段：

```json
{
  "type": "content",
  "id": "page-3-2",
  "chapterIndex": 2,
  "title": "学习记忆卡片",
  "sourcePageId": "c-ch2-p3",
  "continuedFrom": "page-3-1",
  "blocks": [
    { "id": "q1", "kind": "paragraph", "sourceLine": 82, "text": "原段落一。" },
    { "id": "list1", "kind": "list", "sourceLine": 86,
      "items": [{ "id": "list1-i1", "text": "原要点。" }] },
    { "id": "code1", "kind": "code", "language": "js", "sourceLine": 90, "text": "const a = 1;" }
  ],
  "continuationLabel": "学习记忆卡片（续）"
}
```

块至少区分段落、列表、引用、标题、代码、表格、图片、提示卡。列表保留条目身份，引用保留出处；提示卡作为“标题+正文+标签”的不可拆组，除非它自身超过整页。HTML 注释、参考定义和原始 Markdown 可以先作为“未支持块”保留诊断，不直接丢到投影区。

新 Markdown 原文路线需要显式的章节/内容标题级别，例如 H3 章节、H4 小节；现有 c 页级路线仍按 H2/H3 或已编辑 JSON 使用。不要只把 `tocLevel` 从 2 改成 3 就以为解析器换层。解析阶段不调用 AI，不改原提示词、场景和 Library。

### 3. 先测量，再决定字号、栏数、分页

正式排版用浏览器隐藏测量容器，不写死字符容量。每次先等待实际字体加载完成，再在相同的画布宽度、字体、行距和 CSS 规则下渲染块：

```js
await document.fonts.load('22pt "VCSOP Body"', blockText);
const box = document.createElement('div');
box.className = 'flow-measure';
box.style.width = columnWidth + 'px';
box.textContent = blockText;
measureRoot.append(box);
const height = Math.ceil(box.getBoundingClientRect().height);
```

测量容器必须 `height:auto`、无最大高度、无裁切、无缩放 transform、无动画和未完成的懒加载。粗文本测量用 `document.createRange().getClientRects()` 可辅助检查实际行位置；富文本卡片测整个块外框。代码额外测 `scrollWidth > clientWidth`；表格测行高并检查单元格是否超宽。正式版不能只看第一行“看起来没出界”。

测量缓存键为“文本摘要、字体文件哈希、字号、行距、栏宽、渲染规则版本”。高度向上取整并留少量余量，建议 1–2px 防舍入误差；98% 可用率可能正好少一行，所以告警阈值不是数学证明。字体未就绪、加载失败、缓存过期就重新测量，不能拿系统回退字体的结果冒充最终字体。

浏览器 DOM 高度比字符估算准确，但仍受字体回退、字形组合、浏览器版本影响。目标是**同字体、同版本、同输入的分页结果稳定**，不是不同 Mac/Windows 浏览器像素完全一致。交接 manifest 要记录实际字体来源和哈希，以及排版引擎版本。

### 4. 语义边界优先于填满空间

列表不把子项编号、正文和下一项拆散；标题与首个说明块尽量同页；表头跟着每个分片；引用标记与引用正文一起移动；脚注/出处跟着对应句子。没有合适断点时，宁可把整组移到下一页，或明确报告“无法在不裁切的情况下放下”。

长段按完整句拆成子块，续页标题加“（续）”。只对显示标题加后缀，原始 c、JSON 源标题和来源块不变。续页不重复致谢、总结或非必要装饰；复制出的来源页标题要仍能追溯原页。段内全角句号、问号、感叹号可作候选边界；英文句号只在安全句子边界使用，不能拆 `3.14`、`example.com` 或标识符。引号闭合符跟着前句。

代码块只按完整代码行或显式语法分片，保留围栏、缩进、语言和末尾换行；不能把长 URL、标识符当普通中文段落自动断字。太长的一行可以给“整页专用代码视图”，或在用户允许的阅读模式横向滚动，但必须告警。表格只在行边界拆，重复表头；单行单元格超过全页宽时报告“需横向阅读/专用宽表”，不按句号切单元格内容。

两栏不是“列数越多越好”。优先用于成对比较或短并列卡片，保留可读的逐块顺序；长篇学习笔记默认单栏。三栏以上适合短标题卡片，不把长正文平均塞进三四列。栏宽减少后重新测量，不能只拿单栏高度除二。

### 5. 全局字号选择只做一次

先固定正文 22pt，逐个章节做分页。若某个章节有块不可拆且超过整页，先处理块类型：长段落按句拆分，表格按行拆分，代码按行拆分，而不是直接缩字。只有这些合法拆分仍无法容纳，才进入整份演示的全局字号候选搜索。

| 优先级 | 行为 | 用户体验 |
| --- | --- | --- |
| 1 | 22pt，语义块分页，必要时增加页数 | 正文一致，单页密度可变，最后几页可较疏 |
| 2 | 对长段、宽表、长代码做各自边界内的合法拆分 | 保留内容和来源，不靠视觉挤成两行 |
| 3 | 用户允许后，整份统一降到 20/18/16pt，再重新全部测量分页 | 只有全篇一个正文字号，不按单页调整 |
| 4 | 低于可读阈值、不可拆块仍太大 | 明确报告；建议更多页、更大画布或独立阅读模式，不裁切保存 |

候选字号搜索只看“全篇是否存在可行分页”，不是把 16pt 当所有输入的兜底。若 22pt 可行就不要为了少两页降到 18pt。字体选择搜索、语义分组分页可以分开做，避免每试一个字号就重跑不必要的 Markdown 解析。

“页数没有上限”也不意味着一份几百页文档自动成为适合投影的演示。学习笔记、长代码手册与答辩稿是不同展示目的；后两者可采用同样确定性引擎，但应让用户知道目标场景。原定“长 c 多段合并”仍待决策，这里不引入另一条截断/拼接策略。

### 6. 空白和 98% 的取舍

页面占用率建议以**正文可用区的高度**为分母：`max(各栏最后一块底边) - 正文顶边`，再加实际间距。文字覆盖率/面积密度可另报，但不能用整页空白面积直接判定“有问题”；章节结束、分组结束留下空白是正常的。

不要人为拉大行距、把列表摊开、增加装饰卡来填满短页。短页可以稀疏，长页需要优先保字号。对于同一长章节的尾页，可做“只调整语义组边界”的局部平衡，例如把最后一组从上一页移到尾页；不重排正文，不拆句，不挪跨章节的引用。

占用率达到 98% 给出非阻断告警，提醒可能离边界只差一行；真正溢出是阻断，要显示诊断或专用阅读模式。自动均衡要保留源文，不靠负边距、`line-height:1` 或裁切来通过检查。

## 算法选择：贪心够用，装箱规划不是第一步

按块顺序做有前瞻的 First-Fit：当前页装不下下一个块，就先结束该页，而不是跳过它、继续塞后面小块。为了减少尾页很空，可以在候选断点中比较“当前页占用”和“剩余页是否平衡”，但只有已存在的合法语义断点可移动。

平衡分页可以在语义组级别做动态规划：状态是“已排到哪个组”，转移是“这一组到哪组作为下一页”，代价是页数、溢出、断组和极端空白的加权和。只对几百个块做有界候选窗口，不改变跨章节顺序。列表拆项、长段续句、表格行切分先完成，再做页级 DP；不要用“把每个字当 item”的方式装箱。

整数规划和二分字号不需要一开始就引入。多栏连续高度/异构块的最优装箱开销高，收益通常不如提高断点质量。单栏的贪心加局部平衡能覆盖常见文档；当黄金样例证明尾页仍反复过空，再加有界 DP。所有启发式规则版本化，输出分页决定原因，方便复查，而不是只在浏览器里看效果。

## 什么情况下应放宽“字号绝对统一”

绝对统一的正文字号应当保留。需要放宽的是“所有内容样式都同号”：封面大标题、引文、代码、图注本来就有固定类别，可以为不同类别固定不同字号，不随页面自动变。

如果同一页既有正文又有不可拆的全宽表/图，投影时正文 22pt 与图中文字可能不能同时维持同样可读尺寸。可把图作为独立展示页，原始说明留在阅读版；若仍坚持所有正文严格同号，超出页面的部分需要更多页或横向阅读，而不是把正文缩到图能放下。低于用户确认的阅读阈值时，应明确提示“内容超出演示承载范围”，交给用户选择阅读模式，而不是用自动缩字掩盖。

## 可运行参考算法

下面只演示块级估高、句边界拆块、全局正文候选字号和分页；**不替代正式 DOM 测量，也不包含 Markdown AST、模板渲染、浏览器保存和字体加载**。输入是已解析的语义块，表格/代码保护与内联代码原子宽度已体现；不可拆内容失败会明确返回诊断。

完整可执行文件：[`slide-layout-reference.mjs`](../tmp/slide-layout-reference.mjs)。无依赖，Node v26 已验证：

```js
const PX_PER_PT = 96 / 72;
const STAGE = { width: 1280, height: 720, paddingX: 96, paddingY: 72,
  header: 80, footer: 40, gap: 12, columnGap: 48 };
STAGE.contentHeight = STAGE.height - STAGE.paddingY * 2 - STAGE.header - STAGE.footer;

function wrap(text, width, fontPx) {
  let lines = 1, used = 0, overfull = false;
  for (const token of String(text).split(/(`[^`]*`|\s+)/u)) {
    if (!token) continue;
    if (/^\s+$/u.test(token)) {
      if (used > 0) used += token.length * 0.32 * fontPx;
      continue;
    }
    // 示例将内联代码视作原子；正式版用 Canvas 实际字体测量 token 宽度。
    const em = [...token.replace(/`/g, '')].reduce((n, ch) =>
      n + (/\s/u.test(ch) ? 0.32 : /[^\x00-\x7f]/u.test(ch) ? 1 : 0.54), 0);
    const w = em * fontPx;
    if (w > width) overfull = true;
    if (used > 0 && used + w > width) { lines++; used = 0; }
    used += w;
  }
  return { lines, overfull };
}

function estimateHeight(block, fontPt, columnWidth) {
  const px = fontPt * PX_PER_PT;
  if (block.kind === 'code') {
    const lines = block.text.replace(/\r\n?/g, '\n').split('\n');
    return { height: lines.length * px * 1.6 + 32,
      overfull: lines.some(line => line.length * 0.54 * px > columnWidth - 48) };
  }
  const measured = wrap(block.text, columnWidth - (block.kind === 'table' ? 32 : 0), px);
  return { height: Math.ceil(measured.lines * px * 1.6 + (block.kind === 'table' ? 32 : 0)),
    overfull: measured.overfull };
}

function splitSentences(block, width, fontPt) {
  if (estimateHeight(block, fontPt, width).height <= STAGE.contentHeight) return [block];
  const text = String(block.text);
  const pieces = text.match(/[^。！？!?；;\n]+(?:[。！？!?；;]+[”’」』）)]?|[.!?]+(?=\s|$)|$)[ \t]*/gu) || [text];
  return pieces.map((text, i) => ({ ...block, id: block.id + ':s' + (i + 1),
    text: text.replace(/^\s+|\s+$/gu, '') }));
}

function packAt(blocks, fontPt, columns = 1) {
  const width = (STAGE.width - STAGE.paddingX * 2 - STAGE.columnGap * (columns - 1)) / columns;
  const units = [];
  for (const block of blocks) {
    if (block.kind === 'code' || block.kind === 'table') {
      if (estimateHeight(block, fontPt, width).height > STAGE.contentHeight)
        return { error: '不可按句子拆分：' + block.id };
      units.push(block);
    } else units.push(...splitSentences(block, width, fontPt));
  }
  const pages = [], heights = [];
  let current = [], used = 0;
  for (const unit of units) {
    const add = (current.length ? STAGE.gap : 0) + estimateHeight(unit, fontPt, width).height;
    if (current.length && used + add > STAGE.contentHeight) { pages.push(current); heights.push(used); current = []; used = 0; }
    current.push(unit); used += add;
  }
  if (current.length) { pages.push(current); heights.push(used); }
  return { fontPt, columns, pages, occupancy: heights.map(h => h / STAGE.contentHeight) };
}

function chooseBodyFont(blocks, preferred = 22, candidates = [22, 20, 18, 16]) {
  let error = '没有可用字号';
  for (const fontPt of candidates.filter(n => n <= preferred)) {
    const single = packAt(blocks, fontPt, 1);
    if (single.error) { error = single.error; continue; }
    // 正式版：短并列组才考虑两栏；长文保持单栏。这里演示可重复的同字号布局。
    const two = packAt(blocks, fontPt, 2);
    return !two.error && two.pages.length < single.pages.length ? two : single;
  }
  return { error: error + '；保留源文并报告需更大画布/阅读模式' };
}

console.log(JSON.stringify(chooseBodyFont([
  { id: 'intro', kind: 'paragraph', text: '正文一。' },
  { id: 'long', kind: 'paragraph', text: '正文二。'.repeat(600) },
  ...Array.from({ length: 8 }, (_, i) => ({ id: 'p' + (i + 1), kind: 'paragraph', text: '要点。'.repeat(10) }))
]), null, 2));
```

本仓库实际参考文件的样例输出为两页、正文 22pt、单栏，占用率约 87.9% 和 38.8%，所有块按序保留；这是演示输入的结果，不是对真实 c 或全部 18 套模板的验收。尾页 38.8% 不应被自动拉伸成 98%。

参考回归文件：[`slide-layout-reference.test.mjs`](../tmp/slide-layout-reference.test.mjs)。2026-12-30 22:51 运行 `node --test tmp/slide-layout-reference.test.mjs`，退出码 0；验证同输入重复分页相同、原文片段重组一致、80 行长代码返回不可拆诊断、超长内联标识符告警、CRLF 输入一致。未调用真实模型，未写业务数据。完整文件 SHA256 为 `F4A5CF240B3935AB6C07F2422DE5622238F3CF4A0DAF445D3D4B9E8BF582DE54`；算法样例的高度估算不是生产浏览器结果。

生产版把 `estimateHeight()`替换为“解析块→字体就绪→测量块→缓存高度”，把 `chooseBodyFont()`分成“块拆分、字号可行性、页级平衡”三步。拆分出来的块要继续带 `sourceBlockId`、顺序号、续页关系；渲染时只给续页标题加“（续）”，正文原字符串不裁剪。

## 与 VCSOP 各模板的接入方式

推荐先做“现有 JSON→新块流渲染器”的适配，不把 18 套模板同时重写。复用现有 c 选择、解析诊断、JSON 编辑、SlideStore、manifest、交付资源检查和预览入口；主题只提供颜色、字体、标题装饰，不能再截断块列表或自行改变正文大小。

PKU 红继续使用已声明的 1280×720 `deck-stage`，重做的是 `renderContent()`的容量分页和块装配。通用 html-ppt 模板先统一页头和页脚占位，再由新块流渲染内容；模板 CSS 改为样式层，不改用户原 c。知识架构蓝图卡片最多 5 项/通用最多 6 项的上限必须移除为合法分页，而不是“去掉上限后塞更多”。

学习笔记类可选择章节层级 H3、小节 H4，答辩稿继续当前 H2/H3；这是导入配置，不是新 AI 推断。封面/目录仍从真实章节生成，不补造固定五章或致谢页。原编辑器里修改 JSON 后，分页引擎收到的是同一源块集合，不悄悄丢弃未提交字段。

投影模式与阅读模式共享源文，分开输出：投影按逻辑舞台整页缩放，正文字号固定；手机阅读页无横向溢出、窄边距、可正常选文和复制，字号由用户浏览器缩放，不冒充“同一字号自动适配每个页框”。不要让浏览器端 CSS 的 `fitText` 或 `overflow:hidden`成为正式保存的兜底。

## 验收应证明什么

下面是为下一轮实现准备的验收清单，不是已执行任务；所有开发仍在用户暂缓通知范围内。

| 用例 | 必须得到的结果 |
| --- | --- |
| 同一内容 2/5/8/12 个子观点 | 不按槽位裁掉第 5/6 项以后；必要时分页，源块 ID 全保留 |
| 一个超长段落与多个短段混排 | 长段只在完整句边界续页，短段不因跟随槽位而挪乱 |
| 中英混排、粗体、内联代码、URL、数字 | 按真实字体测宽；不拆网址/小数/标识符；行宽不足告警 |
| 表格跨页 | 只在行边界拆，重复表头，表头/行高/总高度都不溢出 |
| 代码围栏与过长单行 | 不按句号拆代码；长行告警或专用页；不裁末尾字符 |
| CRLF/LF、空行、缩进和富文本 | 语义输出和分页在等价输入下稳定，源文可追溯 |
| 字体加载失败/字体回退 | 重新测量或阻断正式输出，不能拿错误高度通过 |
| 同样输入重复生成 | 分页、字号、栏数、块顺序和诊断报告一致；不同版本需有意更新 golden |
| 页面占用率、续页标题 | 报告有字号/栏数/占用率/块清单；98% 非阻断，真实溢出阻断 |
| 手机阅读/浏览器缩略图/全屏 | 投影整页缩放；阅读版流式无横向裁切；缩略图与主舞台一致，不各自重排 |

自动测试通过不等于字体/浏览器实机验收通过。用隔离 c、mock 模型和独立输出根跑黄金样例，明确无真实模型调用和费用。PKU/通用渲染器改动必须同步当前测试、资源清单与页面版本标记；`js/deck-html.js`等服务端模块改后重启，不修改共享 dist 的并发服务。

## 实施顺序与边界

1. 先由用户确认正文默认字号、标题层级、阅读模式入口和不缩字的处理策略。没有这一轮确认，不恢复原 Slide 开发路线。
2. 先做块流测量/分页纯模块和语义解析测试，再接一套模板做可独立验收的输出。保持原 `vcsop-slide-json/1` 字段兼容，旧产物不追溯改写。
3. 加入浏览器真实测量、续页标题、质量报告和黄金样例；再扩展到 PKU 红与其他主题。模板主题不拥有裁掉内容的权力。
4. 最后做手机阅读模式和人工缩放/全屏交互验收；与长 c 多段合并、Ollama、DeckScript 已取消交互分开，不借本方案重开暂缓路线。

本文件只提供评估、设计、可运行参考算法和测试边界；没有改生产解析器/渲染器/模板/CSS，没有改用户场景、Library、Key、vault、真实 c/HTML、依赖、版本或发布包，没有提交、推送或发布。
