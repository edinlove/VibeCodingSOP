# 框架模板：论著阅读拆解框架（专著 / 教材 / 学术著作）

用于拆解一本学术著作（专著、教材、经典论著）：书籍信息、作者背景、全书结构、核心概念与理论、分章拆解、论证评价、摘录与术语、应用与延伸。适合精读、读书报告、课程教学、理论框架提炼。

| 项目 | 值 |
|---|---|
| id | `book-reading` |
| 版本 | `vcsop-framework/1` |
| 叙事骨架 | instructional |
| 阅读模式 | text |
| 默认演示模板 | vcsop-dark |
| 节点数 | 53 |
| 最大层级（根=0） | 3 |

## 适用场景

- 精读一本专著
- 读书报告
- 课程教学备课
- 理论框架提炼
- 书评写作

## 变体（实例化时可选择，或手动删除不需要的章）

| 变体 | 包含章 |
|---|---|
| 精读一本（close） | c1, c2, c3, c4, c5, c6, c7, c8 |
| 快速拆解（quick） | c1, c3, c4, c6, c8 |
| 读书报告（report） | c1, c3, c4, c6, c8 |
| 课程/教学使用（teaching） | c1, c3, c5, c7 |
| 理论框架提炼（theory） | c1, c4, c5, c6, c8 |
## 如何修改

1. 复制本目录为 `<数据目录>/vcsop/frameworks/<新id>/`，修改 `framework.json` 中的 `id`、`name`、`skeleton`、`variants`。
2. 节点字段：`title`（必填，≤30 字）、`hint`（填写提示，≤220 字）、`type`（R/F/P）、`slideRole`（cover/contents/section/content/closing）、`layout`（版式建议，可选）、`rel`（关系原子，可选）、`required`（是否核心节点）、`example`（示例）、`key`（仅章节点，c1、c2…）。
3. 约束：根节点深度 0，最深 5（vcsop 最多 6 级标题）；不得出现 uuid/status/id 等运行时字段（实例化时生成）。
4. 校验：格式见 `framework.schema.json`；“从框架新建”时会在界面显示质量检查结果。

骨架预览见 `outline.md`（与本文件同目录，只读预览；页数、受众等由阶段 B 配置）。
