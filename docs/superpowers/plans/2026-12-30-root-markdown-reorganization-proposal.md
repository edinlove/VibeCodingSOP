# 项目根目录 Markdown 结构调整方案与执行记录

> **状态：按用户授权完成文档迁移、导航维护与本轮验证。** 用户明确表示 `DESIGN.md`、`README-Config.md` 可暂留根目录，并批准审阅稿其余内容执行。本次将 16 份文档迁入 `docs/` 分类目录；不改写两份保留文件的技术内容，不改变任何开发计划的实施状态。

## 用户决定与范围

用户原话锚点：“DESIGN.md、README-Config.md也可以暂时留着根目录”；“其他的《目根目录 Markdown 结构调整方案（审阅稿）》的内容，都同意。确收授权，按照这个执行。”据此沿用现有 `docs/`，不新建 `doc/`；保持迁移文件名，尽量只维护必要的相对链接和现行索引。

迁移后项目根目录保留六份 Markdown：`AGENTS.md`、`README.md`、`README-EN.md`、`CHANGELOG.md`、`DESIGN.md`、`README-Config.md`。前四份为项目现行入口；后两份是用户明确指定的例外，内容与本次整理前哈希一致。全程不升级版本、不改代码、不处理 `vcsop/` 用户数据、vault、真实 c/HTML、API Key、`release/` 或共享 `dist/`，不提交、不发布、不推送。

## 实际迁移映射

| 原根目录文件 | 当前路径 | 分类 |
| --- | --- | --- |
| `README-MetadataLogic.md` | `docs/reference/README-MetadataLogic.md` | 参考资料 |
| `VCSOP-Builder输出与Deck内容框架衔接设计方案-V3.md` | `docs/architecture/VCSOP-Builder输出与Deck内容框架衔接设计方案-V3.md` | 架构设计 |
| `VCSOP-C1样例-v2.md` | `docs/examples/VCSOP-C1样例-v2.md` | 示例 |
| `VCSOP-DeckScript产物格式（HTML单文件）方案与实施记录.md` | `docs/implementation-records/VCSOP-DeckScript产物格式（HTML单文件）方案与实施记录.md` | 实施记录 |
| `VCSOP-DeckScript面向对象内容脚本设计方案.md` | `docs/plans/deferred/VCSOP-DeckScript面向对象内容脚本设计方案.md` | 暂缓计划 |
| `VCSOP-DeckScript生成记录与模型选择方案与实施记录.md` | `docs/implementation-records/VCSOP-DeckScript生成记录与模型选择方案与实施记录.md` | 实施记录 |
| `VCSOP-Deck阶段C-Slide演示交付设计方案.md` | `docs/plans/deferred/VCSOP-Deck阶段C-Slide演示交付设计方案.md` | 暂缓计划/验收状态区分 |
| `VCSOP-Deck框架模板说明.md` | `docs/reference/VCSOP-Deck框架模板说明.md` | 参考资料 |
| `VCSOP-Deck三阶段内容框架开发计划.md` | `docs/plans/deferred/VCSOP-Deck三阶段内容框架开发计划.md` | 暂缓计划/分项状态区分 |
| `VCSOP-Prompt包与Deck规则栈重新设计方案.md` | `docs/plans/decisions/VCSOP-Prompt包与Deck规则栈重新设计方案.md` | 待决策方案 |
| `VCSOP-voice2md三期方案与实施记录.md` | `docs/implementation-records/VCSOP-voice2md三期方案与实施记录.md` | 实施记录 |
| `VCSOP-大模型API重设计方案（待决策，未实施）.md` | `docs/implementation-records/VCSOP-大模型API重设计方案（待决策，未实施）.md` | 混合状态实施记录；原名保留 |
| `VCSOP-三项需求方案（待决策，未实施）.md` | `docs/plans/decisions/VCSOP-三项需求方案（待决策，未实施）.md` | 待决策方案/按事项区分状态 |
| `VCSOP-数据目录与框架页面与快捷键方案.md` | `docs/plans/decisions/VCSOP-数据目录与框架页面与快捷键方案.md` | 待决策方案 |
| `VCSOP-数据迁移方案.md` | `docs/plans/deferred/VCSOP-数据迁移方案.md` | 暂缓方案 |
| `VCSOP-整合plab方案评估.md` | `docs/plans/decisions/VCSOP-整合plab方案评估.md` | 待决策评估 |

`docs/plans/` 仍用于产品/技术方案；`docs/superpowers/plans/` 仍用于批次执行、维护和验收。分类只改善查找，不代表开发恢复、方案批准或验收状态变化。历史原文、旧归档副本及 manifest 未改写。

## 导航与链接维护

- 新建 [`docs/README.md`](../../README.md)，按架构、参考、示例、实施记录、暂缓计划、待决策与历史归档分类建立当前入口，并显式说明目录分类不改变状态。
- 更新根 `README.md` 的维护文档入口，加入文档导航。
- 更新 `docs/HISTORY.md` 中 MetadataLogic 当前路径，并记录 16 份文档的迁移边界。
- 自动迁移阶段对当前有效文档中的链接作了必要修正，共记录 51 处链接变更；历史原文、归档副本和 manifest 不在改写范围。
- 初次迁移证据中的 34 条缺失报告，是把已迁移文档仍按旧根目录解析造成的误报，已标记并更正。导航页与本执行记录完成后，复用 `scripts/check-docs.js` 解析器按当前路径复扫 55 份活动 Markdown，缺失本地链接 0；排除历史/归档、用户数据、临时目录及任意层级的构建/发布目录（含 vendored KaTeX 的 `dist/`），不更改其中第三方文档。

## 完整性证据与恢复位置

16 份源文档移动前均与基线 SHA256 一致；逐字副本保留在 `tmp/root-markdown-reorg-20261230/original/`。每个当前目标与对应原文哈希核对一致；每条链接修改、映射及审计更正记录在 [`迁移与链接证据`](../../../tmp/root-markdown-reorg-20261230/migration-link-evidence.json)。`DESIGN.md` 与 `README-Config.md` 在操作前后哈希一致。本轮只从根路径移出 16 项原文件，没有对这些文档作永久删除。

如需回滚，应先核对迁移证据和 `original/` 中的逐字副本 SHA256，再按映射恢复原路径，并依据链接变更明细人工反向修复当前入口。不得覆盖哈希不符的现有文件；若证据、目标或源状态不一致，先停止并人工核对。历史文档中的旧路径属于取证内容，不应批量反向改写。

## 最终验证

本轮实际验证（不引用其他批次的 T2 全量 `478/478` 结果）：

- `node --test test/docs-quality.test.js`：7 项、7 通过、0 失败，退出码 0。日志：`tmp/root-markdown-reorg-20261230/final-validation/docs-quality-test.log`。
- `node scripts/check-docs.js`：12 份当前文档、8 份历史逐字副本；PASS，阻断错误 0、警告 3，退出码 0。警告为源安装版本枚举、源设置标题和 `package-lock.json` 版本元数据；本轮均未改动。日志：`tmp/root-markdown-reorg-20261230/final-validation/docs-quality-gate.log`。
- 活动 Markdown 本地链接审计：55 份、0 条缺失；16/16 迁移目标哈希与逐字备份哈希匹配；根目录正好 6 份 Markdown；`DESIGN.md`、`README-Config.md` 的当前 SHA256 均与迁移前基线相同。报告：`tmp/root-markdown-reorg-20261230/final-validation/structure-link-audit.json`。
- `git diff --check` 全工作区退出码 2，仅报告用户原有未提交主计划 `docs/superpowers/plans/2026-12-29-archive-cleanup-plan.md` 的 EOF 空行；该用户修改未改动。排除该文件后退出码 0；日志与状态见 `tmp/root-markdown-reorg-20261230/final-validation/git-diff-check.json`。Git 同时给出 LF→CRLF 提示，不是空白错误。
- 初始迁移 JSON 证据末尾误附了两个可见字符（反斜杠和字母 n，并非实际换行），导致 JSON 解析失败；保留原字节副本 `migration-link-evidence.json.pre-json-fix.bak` 后，仅修复尾部格式，现证据 JSON 可解析。修复前 SHA256 `43CA9BD08F3DFE60E7167CB8D984F6F397E128CE9F00DCAEA3514B07DC76EFDC`，修复后 `AB5754411F6F0350E464E2C5C7363B15E665F6DF99FA73406C3F8ABC0B306462`。

未运行全量测试、构建、打包、产品功能测试或宿主实机验收；没有重写共享 `dist/`、版本字段、发布产物或用户数据。

## 未包含与后续边界

本次没有迁移 `DESIGN.md`、`README-Config.md`，也没有改写其技术内容；没有移动其余未列入 16 项映射的 Markdown；没有整理 `vcsop/`、真实用户数据、vault、历史原文、release 或构建产物。根目录进一步精简、方案状态清理、文件名与正文状态冲突的修订及历史文档清理均不在本次授权范围。原定开发计划继续暂缓/延期，执行时间待用户后续通知。
