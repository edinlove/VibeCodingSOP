# DeckScript 实时生成实施计划

> 用户已批准执行，不再需要选择执行方式。按本计划逐项实施并勾选。

**Goal:** 为 DeckScript 新增“② 实时生成”页签，切换页签不取消任务，并持久化成功、失败、取消与中断的完整任务历史。

**Architecture:** 服务端在固定数据目录 `deckscript/history/c-tasks/` 保存任务 JSON 和部分/最终文本；前端任务状态独立于 DOM，生成记录页签只兼容展示任务状态并跳转。

**Tech Stack:** 原生 ES modules、Node HTTP 服务、Node test、Vite。

**Spec:** 本轮用户对实时生成布局、页签顺序及推荐的确认。

## Global Constraints

- 页签顺序：① 面向对象脚本编辑 → ② 实时生成 → ③ 生成记录 → ④ 面向对象场景库。
- 启动自动切换到实时生成；返回编辑不取消；只有停止、关闭整个浮层/刷新提示确认后才取消。
- 未完成的 c 草稿不写入正式 c 文件夹、不进入 Slide 脚本列表。
- 新记录只作用于新任务，不回填旧记录；不改版本号，不提交，不发布。
- 保持深色 UI 与现有生成记录布局；所有 CSS 静态引用同步 ?v=。

## Review Focus

- 页签/预览关闭不触发 abort；停止与排队任务取消保持有效。
- 成功、失败、取消均有完整任务行和可查看文本。
- 刷新或关闭浮层提示停止；重试不覆盖旧任务。
- 旧 run 记录继续可读；任务 API 拒绝路径穿越与异常 ID。
- 新页签高度固定，列表分页与流式文本不破坏底部信息栏。

## Task 1：任务持久化与任务控制器

**Files:** Create `hosts/deckscript-c-tasks.js`, `src/pages/deckscript/tasks.js`, `test/deckscript-live.test.js`; Modify `hosts/server.js`, `src/core/llmRun.js`, `src/pages/deckscript/editor.js`.

- [x] 写失败测试：任务增改查/分页/路径安全/排队中止/切换显示不取消。
- [x] 实现原子 JSON 和文本存储，状态 running/done/error/cancelled/interrupted，文本上限 6 MB。
- [x] runStages 增加 onJob；任务 ID 随 chat 透传，服务端断开时标记 cancelled，启动时把遗留 running 标为 interrupted。
- [x] 每次开始创建新任务，停止前确认；预览隐藏仅移除显示引用，不 abort。

## Task 2：第二页签实时预览

**Files:** Modify `deckscript.html`, `deckscript.css`, `src/pages/deckscript/index.js`, `editor.js`; Create `src/pages/deckscript/live.js`; test above.

- [x] DOM 页签顺延，新增 `#dsTabLive/#dsPageLive`；启动自动打开。
- [x] 左侧状态/搜索筛选、分页、选中任务；右侧元信息、操作、Markdown/原文/分段预览。
- [x] 停止、重试、复制、导出草稿、打开记录目录；任务行状态中文。
- [x] 关闭/刷新浮层时提示停止，返回编辑保持运行；CSS 版本号同步。

## Task 3：生成记录兼容与验证

**Files:** Modify `src/pages/deckscript/history.js`, tests, AGENTS.md.

- [x] 按生成 c 状态显示运行中/失败/已取消/中断，可跳转实时生成。
- [x] 状态中文，不改变旧记录；未完成任务不伪造成完整 c。
- [x] 全量测试、四项构建、包资源检查；使用模拟模型 CDP 验收页签切换、成功、失败、取消、重试及存档。

## 实施记录（2026-12-28 16:39）

全部实施项完成，仅使用隔离测试目录与模拟模型验收，未提交、未发布、未改版本号。

- **最终基线**：425/425（38 个文件），退出 0，日志 `tmp/d16-full-test-utf8.log`；实时生成测试 5 项。四项构建均退出 0，日志 `tmp/d16-build-final.log`：`dist/index.html` 541469 B、`index-DEnyNetO.js` 323242 B；VSIX 1.0.36 400 文件 13866.0 KB；Obsidian 398 文件；包资源 226 个必需文件。
- **浏览器验收**：`tmp/d16-cdp.js` 的 8 步全部 PASS，0 console 错误、0 HTTP 4xx。页签顺序及自动打开、切换页签不取消且字数继续增长、显式停止保留 76 字草稿、刷新后重试新建父任务关联、只保存完成任务的 573 字 c（1041 B）、生成记录筛选及跳转、失败任务保留且不可保存、多任务分页。最终证据 `tmp/d16-cdp.out.json`，截图 `tmp/d16-live-stream.png`、`d16-stopped.png`、`d16-done.png`、`d16-saved.png`、`d16-history-linked.png`、`d16-history-cancelled.png`、`d16-failed.png`、`d16-pagination.png`。
- **重启恢复**：隔离服务重启后，任务 `ct-20261228-163354-74d19809` 从 running 恢复为 interrupted，8 字草稿保留，可重试；正式 `history/c/` 没有未完成 c-tasks 草稿。
- **最终修复**：排除新建 queued 任务的自冲突；保留 `ds:open-live` 任务 ID；任务更新原地复用引用；持久化严格 FIFO，旧响应不覆盖终态；正式 c 保存使用服务端返回的完整相对路径；run.c 写 taskId，已保存 c 优先关联对应任务，后续失败尝试不覆盖 saved。历史测试同名防覆盖改为显式同名，不依赖时间戳跨秒。
- **安全与范围**：任务 ID 白名单、读账本范围限制、Origin 与 `x-vcsop-api: 1` 校验、文本 6 MB 上限；任务 JSON 不重复存分段全文，不含 API Key；不自动删除任务历史。14729 用户服务未动；14797/14790 验收服务收尾停止。
