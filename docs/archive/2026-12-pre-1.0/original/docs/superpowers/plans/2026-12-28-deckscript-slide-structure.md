# DeckScript→Slide 结构契约、时间戳与阅读预览 实施计划

> 用户 2026-12-28 确认：日期天气不自动注入，其余全部按推荐实施；不改用户真实场景内容。项目无提交惯例，本轮不提交/不发布。保留临时文件，不清理。

**Goal:** b/c 场景结构优先于技术格式；学习笔记三部分与总结页完整进入 Slide；HTML 默认时间戳折叠、窄边距自适应；Slide 页面内缩略图预览+全屏。

**Architecture:** 场景新增可选 `output`（mode=notes/presentation、chapterLevel、pageLevel、tocLevel、parts、finalClosing）。缺省从4.1/主线推断，生成器渲染真实结构而非固定答辩章。Slide 解析统一去时间戳，总结保留为章节页，结尾只认显式结尾页。PKU适配器用真实章节目录。HTML渲染器后处理时间戳按钮，页面内预览复用已有 deck-stage iframe。

## Global Constraints
- 只改功能和内置种子；真实 vcsop/deckscript/scenarios/study-notes-plus2.json 不触碰。
- 无时间戳不生成按钮，不编造；md c保留时间戳，Slide出口去时间戳。
- 空值/旧c兼容；无标题/无页继续阻断；数据路径/API安全不变。
- 日期天气是测试项，不联网注入。
- CSS 引用 ?v= 必须同步三个页面与所有测试。
- 全量测试、四项构建、隔离14797浏览器验收后收尾停止；14729未运行、用户自行重启。

## Tasks
- [x] T1：新增场景output规范/推断/UI JSON字段；服务端白名单保留；生成器优先场景、必须包含自检，真实三部分标题与页标题；JSON章与正文一致；notes不自动结尾。实际合入 test/deckscript-slide-structure.test.js。
- [x] T2：slide-c时间戳去显示（含括号时间范围）；总结不再被提升closing；明确结尾角色才closing；无隐式谢谢。测试。
- [x] T3：PKU真实章目录1–12不再DEFAULT，章index顺序正确；总结用正文样式；无来源章节不错归默认章。测试。
- [x] T4：deck-html narrow全宽 fluid、timestamps=collapsed/open/hidden，内嵌18px expand/collapse图标、字高≤18px；UI选项+localStorage。测试CSS/HTML/DOM桩。
- [x] T5：Slide页面内预览弹窗左缩略图右当前页，全屏/还原，iframe同源，加载状态，关闭清理。CDP；另修复异步载入只改hash不跳页、模板原生工具条泄漏。
- [x] T6：全量430+新增，build x4，隔离验收真实旧c解析+新c mock+HTML，更新AGENTS与笔记。最终435/435、四项构建0、CDP5步PASS。

## Review Focus
- 旧c两章+总结仍不丢，真closing才谢谢。
- 新notes三部分不误当chapter page；无空页/默认答辩目录。
- 时间戳在标题/要点/source/compare不泄漏；非时间数字日期保留。
- 手机窄边距、A+/宽边距按钮不回归。
- 预览关闭不遗留iframe/定时器，重复打开不叠层。

## 实施记录（2026-12-28 已实施）

最终全量 **435/435**（40 个文件；新增 `test/deckscript-slide-structure.test.js` 5 项），build / build:vscode / build:obsidian / check:package-assets 均退出 0。dist/index.html 541469 B、index-DEnyNetO.js 323242 B、deckscript-ghppUHkN.js 136854 B、deckscript-CJoELN6P.css 35309 B；VSIX 1.0.37（402 文件，release/vibecodingsop-1.0.37.vsix 14219158 B）；Obsidian 400 文件（release/vibecodingsop）；package-assets 226。未提交/未发布，14729 未动，14797/14798/14790 验收后停止。

T1 的测试最终与 T2–T5 合入同一结构测试文件，不另建 structure-contract.test.js。真实用户场景文件未修改，仅 seed study-notes-plus2.json 新增 output；真实 c 只读复制，sha256 验收前后相同。真实旧 c 本来只有两部分，不编造第三部分；新三部分样本用本地 mock 验证。

CDP 5 步 PASS（tmp/d18-cdp.js，tmp/d18-cdp.out.json）：时间戳默认折叠/展开、320 px 无横向溢出、XSS 转义；HTML 默认选项与隐藏时间戳；实时生成预览关闭不取消任务；三部分 c 保存、6 个 H3、8 页、无自动谢谢页；真实 8 页预览 visited=[0..7]、全屏第 8 页与还原、Esc 释放 iframe、原生模板工具条隐藏。真实旧 c 解析为 2 章、15 个 H3、19 页，按真实章节呈现，而非默认答辩目录。

实现中发现并修：所有 renderer 隐式 closing；时间戳回填 unescape 的 XSS 风险；页内预览只改 hash 实际停留封面；预览暴露 PKU 原生 PDF/编辑/箭头/Reset 与 shadow DOM overlay/rail/ctxmenu。正式输出 HTML 不含预览专用隐藏样式，仅预览 iframe 注入；缩略图额外隐藏 chapter-nav/cover-footer。

截图 tmp/d18-html-timestamps.png、d18-html-timestamps-open.png、d18-html-mobile.png、d18-preview-thumbs.png、d18-preview-full.png、d18-saved-c.png。笔记 tmp/d18-notes.md、tmp/d18-progress.md。14729 需用户重启或刷新加载新 dist。
