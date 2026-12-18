# 框架模板：通用演示骨架（项目 / 方案汇报）

适用于项目进展、方案汇报、需求评审、产品发布等通用演示；结论先行（pyramid），先给判断再给证据。

| 项目 | 值 |
|---|---|
| id | `generic` |
| 版本 | `vcsop-framework/1` |
| 叙事骨架 | pyramid |
| 阅读模式 | balanced |
| 默认演示模板 | vcsop-dark |
| 页数预算 | 10–20 |
| 节点数 | 46 |
| 最大层级（根=0） | 3 |

## 适用场景

- 项目进展汇报
- 方案评审
- 产品发布
- 季度/年度总结

## 变体（实例化时可选择，或手动删除不需要的章）

| 变体 | 包含章 | 页数 |
|---|---|---|
| 项目进展汇报（progress） | c2, c3, c4, c5, c7, c8, c10 | 8–14 |
| 方案评审（proposal） | c2, c3, c4, c5, c6, c7, c8, c9, c10 | 12–20 |
| 简报（一页结论）（brief） | c2, c5, c10 | 4–6 |

## 如何修改

1. 复制本目录为 `templates/frameworks/<新id>/`，修改 `framework.json` 中的 `id`、`name`、`skeleton`、`variants`。
2. 节点字段：`title`（必填，≤30 字）、`hint`（填写提示，≤220 字）、`type`（R/F/P）、`slideRole`（cover/contents/section/content/closing）、`layout`（版式建议，可选）、`rel`（关系原子，可选）、`required`（是否核心节点）、`example`（示例）、`key`（仅章节点，c1、c2…）。
3. 约束：根节点深度 0，最深 5（vcsop 最多 6 级标题）；不得出现 uuid/status/id 等运行时字段（实例化时生成）。
4. 校验：`python -X utf8 tmp/build_frameworks.py`（Windows）；Mac 用 `python3 -X utf8 tmp/build_frameworks.py`。

骨架预览见 `outline.md`（由脚本生成，勿手改）。
