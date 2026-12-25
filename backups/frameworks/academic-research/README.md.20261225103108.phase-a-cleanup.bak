# 框架模板：学术研究框架（选题 → 设计 → 执行 → 成果）

用于规划一项学术研究：从选题与文献综述，到研究设计、方法、数据分析、计划与预期成果。可作为开题、中期、答辩、投稿的底稿。

| 项目 | 值 |
|---|---|
| id | `academic-research` |
| 版本 | `vcsop-framework/1` |
| 叙事骨架 | pyramid |
| 阅读模式 | text |
| 默认演示模板 | vcsop-dark |
| 节点数 | 75 |
| 最大层级（根=0） | 3 |

## 适用场景

- 开题报告
- 中期检查
- 学位论文/答辩
- 期刊论文
- 科研项目申报

## 变体（实例化时可选择，或手动删除不需要的章）

| 变体 | 包含章 |
|---|---|
| 开题报告（proposal） | c1, c2, c3, c4, c6, c8 |
| 中期检查（midterm） | c1, c2, c3, c4, c5, c6 |
| 学位论文 / 答辩（thesis） | c1, c2, c3, c4, c5, c7 |
| 期刊论文（journal） | c1, c2, c3, c4, c5, c7 |
| 会议报告（conference） | c1, c2, c3, c4, c5, c7 |
| 论文写作大纲（writing） | c1, c2, c3, c4, c5, c7, c8, c9 |
## 如何修改

1. 复制本目录为 `<数据目录>/vcsop/frameworks/<新id>/`，修改 `framework.json` 中的 `id`、`name`、`skeleton`、`variants`。
2. 节点字段：`title`（必填，≤30 字）、`hint`（填写提示，≤220 字）、`type`（R/F/P）、`slideRole`（cover/contents/section/content/closing）、`layout`（版式建议，可选）、`rel`（关系原子，可选）、`required`（是否核心节点）、`example`（示例）、`key`（仅章节点，c1、c2…）。
3. 约束：根节点深度 0，最深 5（vcsop 最多 6 级标题）；不得出现 uuid/status/id 等运行时字段（实例化时生成）。
4. 校验：格式见 `framework.schema.json`；“从框架新建”时会在界面显示质量检查结果。

骨架预览见 `outline.md`（与本文件同目录，只读预览；页数、受众等由阶段 B 配置）。
