# DeckScript 长 c 截断与保存恢复修复计划

> 用户 2026-12-28 报告真实长讲座任务合并失败、c 保存为空、HTML 缺失、保存入口消失；明确要求“这个地方也需要修正”。用户已提供本轮“按推荐”授权。排查记录 tmp/d19-investigation.md。保持 14729、真实账本、场景与正式 c 不动，不提交/发布；验收只写 tmp 测试数据。

## 目标与架构

模型输出截断必须成为可识别的失败，不能覆盖为完成的半截 c；任务保存请求只写明确提供的文本快照，不能用列表元数据冲空内存草稿；①始终可重新打开最近一次 c，③未保存草稿可预览但必须明确标识并跳到②保存。

## 任务

- [x] T1 捕获 finish_reason，记录实际输出上限；Deck c 默认请求 32768 输出 tokens，账户 settings.maxTokens 优先。length 返回错误，runStages 不完成当前段、不追加 results，保留 partial 供重试。修改 voice2md/providers/llm-openai.js、voice2md/llm-jobs.js、src/core/llmRun.js。
- [x] T2 任务账本白名单透传 finishReason/truncated/maxTokens；列表不返回 text；upsert 不冲空未提供 stage.text；①新增查看最近 c 按钮，live 选择同步 llm 结果，后台自动保存不阻塞显式保存；正式输出 POST 拒绝已标记 truncated 的任务。修改 hosts/deckscript-c-tasks.js、src/pages/deckscript/{editor.js,live.js,tasks.js,index.js}、deckscript.html、styles/deckscript.css 与?v=。
- [x] T3 ③ history/c 未保存任务返回 output.md 草稿 source=draft，前端显示明确草稿提示，按钮跳②保存；文件列表、Slide 列表、HTML 列表只展示正式产物。修改 hosts/server.js、src/pages/deckscript/history.js。
- [x] T4 增加模拟截断 SSE 回归（不调真实 API），真实长任务账本只读复制验收；全量测试、四项构建、14797隔离CDP往返/保存/空内容/截断拒绝；停止验收服务，更新 AGENTS/笔记。

## 验证重点

- finish_reason=length 且 completion 达上限：任务 error、partial保留、无 savedFile，重试从失败段继续。
- 列表空text/未加载stage：不能覆盖已加载长文本；关闭①后再打开必须恢复当前结果与保存按钮。
- 双击/后台保存中再点保存：串行，不重复写正式 c；真正空文本明确Toast，不显示0字。
- 未保存cTask在③显示草稿，无正式c文件；④不显示草稿；保存后同时出现正式md/html。
- 老任务没有finishReason字段保持兼容；本轮旧截断c不自动恢复、不改真实文件。

## 实施记录（2026-12-28 23:59）

**根因**：真实 DeepSeek-flash 账户未设 maxTokens，旧请求只发送上下文，服务端按默认约 8250 completion tokens 截断；adapter 丢弃 finish_reason，runStages 有文本就标 done，导致分段与合并均可能是半截，并非 HTML 文件合并函数失败。旧故障 run `20261228-223459-b167d9` 的 3 段 completion 为 8262/8250/8250。用户再次生成的 run `20261228-230408-a47772` 虽成功保存 md 12493 字、HTML 3124258 B，但记录 completion 8277/88/8265，正文停在“招聪明的，必须的”，没有“今天的时间和天气”，同样未完成。**文件写入成功不等于内容完整**，本批未自动追溯改写这两个真实任务或旧正式产物。

**实施**：adapter 从 SSE final / 非流式响应捕获 finish_reason，记录实际 maxTokens 与是否省略上限；Deck c 默认请求 32768，账户 settings.maxTokens 优先；length 保留 partial 并标 error，不完成当前段、不追加正式 results，重试从失败段继续。任务账本 JSON 不重复存全文，补全 output.md / stage-N.md 文本引用，创建/更新白名单含 finishReason、truncated、maxTokens，publicTask/list 不返回 text；前端 upsert 只在显式全文快照更新全文/分段，不把未提供的 stage.text 冲空。①新增固定“查看上一次 c / 实时生成”入口，关闭 b 预览后仍能重新打开结果；显式保存等 taskSaveChain，不因后台持久化静默返回，空内容有明确 Toast；③未保存任务返回 output.md 草稿 source=draft，明确“完整任务草稿，尚未保存”，按钮去②保存，正式文件列表排除草稿。服务端保存前验证任务 done、未截断、全文 UTF-8 字节与完整快照一致，不一致 409、截断/未完成 422，均发生在写正式 c/HTML 之前；HTML 失败只警告，不回滚已成功保存的 md。CSS 与 3 页同步为 `?v=2026122813`。

**CDP 再次发现并修 4 处**：①“保存 c.md + c.html”按钮没有绑定 click；②history renderMeta 覆盖当前 c 页签的草稿提示；③从③跳到②复用列表元信息对象时没有按需加载 output.md；④selectTask 读取 item 的 upsert 先用旧选中任务刷新按钮，切到完整草稿后仍沿用截断任务的禁用态。均已修并增加静态回归，没有为通过验收而放宽业务保存条件。

**验证**：全量 **436/436**（40 文件，tmp/d19-full-test.log；均更新原文件断言，新增截断 SSE、任务全文/元信息合并、草稿回退/截断拒绝、保存按钮事件与状态刷新）；build / build:vscode / build:obsidian / check:package-assets 均退出 0（tmp/d19-build.log）。dist/index.html 541469 B、index-DEnyNetO.js 323242 B、deckscript-mIW36tM9.js 144673 B（141.28 kB）、deckscript-CWhIVkhR.css 36332 B（35.48 kB）；VSIX 1.0.37 402 文件 13888.7 KB（14222029 B）；Obsidian 400 文件；package-assets 226。

隔离 14797 固定 tmp/d19-dist 快照代理 → 14798 原代码根后端 + 14790 mock，实际数据根为 **tmp/d19-work 本身**，不是 d19-work/vcsop；真实账户未调用。直接接口验收：截断 length 保存 422；提交少 1 字节 409，真实账本哈希 unchanged=true。CDP 七步全 PASS（tmp/d19-cdp.js、d19-cdp.out.json；0 JS 异常/0 console error/0 HTTP 4xx）：①真实已完成任务全文 12493 字重新打开，已保存按钮禁用；②关闭 b 预览后 `#dsLlmOpenC` 可见并恢复全文；③完整 mock HTML 任务 663 字保存 md+HTML 成功；④length 任务保留 1455 字半截草稿、诊断输出上限 32768、禁止正式保存；⑤③草稿 2005 字完整预览、source=draft 200，去②后全文加载且保存可用；⑥按文件只列正式 c/HTML、不列草稿/截断；⑦正式 HTML 预览 200 与真实已保存 c source=file/12493 字。截图 tmp/d19-real-restored.png、d19-reopen-saved.png、d19-save-complete.png、d19-length-blocked.png、d19-history-draft.png、d19-draft-live-save-ready.png、d19-history-formal-files.png、d19-history-html-preview.png。真实账本 SHA256 前后相同，14729 未动，14797/14798/14790 已停止，保留 tmp 日志。

**用户下一步**：重启或刷新 14729 以加载新 dist；旧半截 c 不能靠拼接/无模型补齐，应重新生成或重试。版本 1.0.37 为用户维护；未提交/未发布。
