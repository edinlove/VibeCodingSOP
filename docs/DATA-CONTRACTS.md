# 数据契约与持久化

> 当前约定基于真实源码和种子清单，不读取真实账户内容。所有用户数据在 `<数据目录>/vcsop/`；目录名相同不等于同一数据根。

## 文件归属

| 位置（相对数据根） | 用途与来源 | 安全限制 |
| --- | --- | --- |
| `seed.json` | 内置文件台账，记录相对路径、首次复制哈希/版本/时间 | 随整库备份；不手工删除来“恢复默认” |
| `todos/` | 导图与节点元数据；保存前备份到 `backups/todos/` | 不按 `.bak` 或目录名批量清理用户导图 |
| `library/promptTemplateConfig.json` | Library 分组、标签、类型、范围、模型等配置 | 与正文分开；版本/排除模式不靠清空全部文件重建 |
| `library/promptTemplateLibrary.json` | Library 模板索引，引用 `general/rules/llm-instructions/snippets/*.md` 正文 | 模板差分保存；正文引用不拆标点、不裁剪 |
| `frameworks/framework-config.json` | 框架显示配置 | 来源 `seeds/frameworks/framework-config.json` |
| `frameworks/<id>/framework.json` | 框架原文/骨架，schema `vcsop-framework/1` | 不从显示元信息重建全文 |
| `frameworks/<id>/meta.json` | 用户显示元信息覆盖 | 与框架原值分离 |
| `frameworks/<id>/outline.md`、`README.md` | 框架大纲与说明 | 种子只补缺失，不覆盖已存在正文 |
| `deckscript/scenarios/*.json` | 场景卡片，schema `vcsop-audience-scenario/1` | 内容列表逐行保留；差分保存，未知字段保留 |
| `deckscript/scenario-config.json` | 场景分组/标签/来源显示，schema `vcsop-scenario-config/1` | 场景内容与显示配置分开 |
| `deckscript/history/runs/<runId>.json` | 一次 b 生成/关联 c 的元信息，含来源、场景、覆盖、选项、输出哈希和 c 状态 | run 不是输出正文本身；runId 不随意制造 |
| `deckscript/history/b/<runId>/` | b 单份/part/合并指令文件 | 可查看；作为源 a 再生成可复制到临时目录 |
| `deckscript/history/c/<runId>/` | 完整、允许保存的正式 c.md/HTML | 与实时任务草稿隔离；失败/截断不得写入 |
| `deckscript/history/llm/` | Deck c 的模型调用记录 | 不包含 API Key；不自动删除 |
| `deckscript/history/c-tasks/<id>.json` | 实时任务账本，schema `vcsop-deckscript-ctask/1` | queued/running/done/error/cancelled/interrupted；中断保留草稿 |
| `deckscript/history/c-tasks/<id>/output.md`、`stage-N.md` | 任务全文/已完成段草稿 | 只有完整 done 才可进入正式 c；缺一段不拼接成正式产物 |
| `historylog/` | Prompt/Builder/Deck 归档与 a；`llm/` 调用记录、`a/` 用户保存的 a、`voice2md/` 报告 | 与 DeckScript 生成记录分开，来源筛选不把 trial 当正式记录 |
| `exports/`、`exports/voice2md/` | Deck/voice2md 交付包，可重建 | 导出失败不替代真实数据；迁移时与库分开核对 |
| `slides/<id>/manifest.json`、`data/slide.json`、`data/edits.json` | 已编译 Slide，schema `vcsop-slide/1`、`vcsop-slide-edits/1`；`slides/index.json` 为 `vcsop-slide-index/1` | 编辑/重建/删除按存储函数备份到 `backups/slides/`；不能当 c 草稿清理 |
| `slides/<id>/deck/`、`deck.zip` | 模板生成的 HTML/CSS/资源与交付 zip | 预览只映射 deck 文件，不暴露 data/manifest |
| `plab/plab.json` | `vaultDir/siteName/cacheTtlSeconds`，唯一 plab 配置来源 | 显式所选目录原样使用，不追加 `vcsop/plab-vault` |
| `plab/cache/` | 可重建导航缓存 | 不代替 vault 原始笔记 |
| `voice2md/config.json` | 默认模式、格式、workers、超时、ffmpegPath、testDir、默认账户、ASR 选项 | 账户身份/Key 不在这个文件 |
| `voice2md/tasks.json`、`voice2md/results/`、`voice2md/reports/` | 任务账本、结果和报告 | 中断/失败任务与成功结果分开保留，不按目录名批量删 |
| `voice2md/testfiles/` | 用户选择的测试文件目录 | 种子样例在项目 `seeds/voice2md/testfiles/`，不复制替换用户目录 |
| `api/accounts.json` | 语音识别/文本账户与顶层 `llm` 调用配置，GET 只回掩码 Key | 写前备份 `backups/api/`；不进 Git、日志、截图、提示词、包 |
| `backups/{api,library,todos,frameworks,deckscript,plab,slides,voice2md}/` | 写入/恢复前备份 | 备份不是待删除垃圾；真实数据恢复需单独授权 |
| `logs/server.log`、`logs/client.log` | JSON Lines 日志，5 MB 轮转，保留 5 份 | 不公开含账户 URL token、headers 或 Key 的原始内容 |

`config.json` 在静态资源根（开发时项目根、插件扩展根）或 `MD2MIND_CONFIG_FILE`，不是数据根库配置；数据根下同名文件不应当猜成服务配置。页面 `localStorage` 是 origin 级 UI 状态，不是可迁移数据文件。

## 完整性与保存顺序

JSON 写入使用临时文件后 rename 的原子写模式；成功返回只证明已保存，不证明外部模型生成完整。Deck c 保存接口还要核对 done、未截断、实际 UTF-8 字节数与任务全文一致：截断返回 422，字节不一致返回 409，不写正式 c/HTML。HTML 生成失败只警告，不删除已经成功的 md，也不伪造成功 HTML。

同名文件不覆盖用户旧产物，按 `-2`、`-3` 等规则选择名称；任务 ID、runId 和文本相对路径均受白名单/目录范围检查。任务全文 UTF-8 字节上限 6 MiB，截断只标记草稿不可保存；超限预览不是修改原始全文的理由。模型记录保留 finishReason、maxTokens、模型、时间、字数、usage、记录路径；原文单独落文件，不在列表返回全文。

实时任务保存请求必须严格 FIFO 排队，避免旧响应覆盖已完成终态。列表/元信息更新不能清空已加载全文或各段 text；完整任务快照才能更新全文。切页签、收起预览不取消，只有显式停止或关闭整个浮层确认才取消；刷新/服务重启遗留 running 标 interrupted 并保留草稿。

## 场景与框架边界

场景默认 + 本次覆盖是唯一改变单次提示词内容的入口。场景编辑差分提交实际变更字段，服务端合并白名单，保留未知字段和未提交内容；种子原样重置，不 trim、截短、拆标点、去重或合并列表。显示列表逐项换行，不把 `；`/`,` 插入用户原文。单次覆盖空字符串是本次“无”，不是空值回退到场景默认。

Library 模板编辑与框架元信息同样差分保存。框架名称/描述不自动 trim；框架 tags/useCases 仍可规范去重，不能因此改写骨架原文。JSON 解析失败要报错，不能自动写默认值覆盖用户卡片。

## 种子与恢复

`seeds/` 是只读系统资产，随包发布；启动时只补数据根缺失的内置文件，已有文件绝不覆盖，并记入 seed.json。恢复单个种子前先备份用户卡片，再确认来源；真实 custom 卡片不得按 ID 替换成内置原文。不存在用户的 1.0 当前库自动迁移；旧目录遗留提示而不搬移。

备份时整体复制数据根并包含 seed.json；API 账户文件只复制原文件，不打印 Key。删除、归档、依赖升级、提交/发布、真实数据迁移均需明确授权。T0 清单先冻结，T1～T5 分阶段批准；本维护轮没有移动或删除任何 tmp、backups、根 VCSOP 历史文档、真实 vault 或用户库。
