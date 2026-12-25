# 框架模板：文献阅读拆解框架（单篇论文）

用于精读/快速拆解一篇学术论文（期刊、会议、学位论文）：信息、定位、方法、结果、讨论、批判性评价与个人启发。可直接作为文献汇报或综述写作素材。

| 项目 | 值 |
|---|---|
| id | `paper-reading` |
| 版本 | `vcsop-framework/1` |
| 叙事骨架 | instructional |
| 阅读模式 | text |
| 默认演示模板 | vcsop-dark |
| 节点数 | 60 |
| 最大层级（根=0） | 3 |

## 适用场景

- 精读一篇论文
- 快速了解一篇论文
- 文献汇报/组会
- 写综述的素材
- 方法复现准备

## 变体（实例化时可选择，或手动删除不需要的章）

| 变体 | 包含章 |
|---|---|
| 快速阅读（quick） | c1, c2, c4, c5, c8 |
| 深度拆解（deep） | c1, c2, c3, c4, c5, c6, c7, c8 |
| 文献汇报（组会）（report） | c1, c2, c3, c4, c5, c6, c7 |
| 综述写作素材（review） | c1, c2, c3, c4, c6, c7 |
| 方法复现准备（replicate） | c1, c3, c4, c8 |
## 如何修改

1. 复制本目录为 `<数据目录>/vcsop/frameworks/<新id>/`，修改 `framework.json` 中的 `id`、`name`、`skeleton`、`variants`。
2. 节点字段：`title`（必填，≤30 字）、`hint`（填写提示，≤220 字）、`type`（R/F/P）、`slideRole`（cover/contents/section/content/closing）、`layout`（版式建议，可选）、`rel`（关系原子，可选）、`required`（是否核心节点）、`example`（示例）、`key`（仅章节点，c1、c2…）。
3. 约束：根节点深度 0，最深 5（vcsop 最多 6 级标题）；不得出现 uuid/status/id 等运行时字段（实例化时生成）。
4. 校验：格式见 `framework.schema.json`；“从框架新建”时会在界面显示质量检查结果。

骨架预览见 `outline.md`（与本文件同目录，只读预览；页数、受众等由阶段 B 配置）。
