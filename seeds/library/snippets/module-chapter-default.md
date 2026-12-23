## 专题：{{module.name}}{{#if module.title}}（{{module.title}}）{{/if}}

> 本专题依据导图中 Module=「{{module.name}}」的 {{module.count}} 个节点，位于原树章之后、附录之前。

### 研究目标
{{todo:本专题的研究目标}}

### 已收集的事实与结论
{{#each module.nodes}}
- **{{title}}**（{{type}} / {{status}}）{{#if journalCount}}——已有 {{journalCount}} 条 HistoryLog 引用{{/if}}
{{/each}}

### 风险与下一步
- 超期节点：{{module.overdueCount}} 个
- {{todo:风险、证据缺口与下一步}}
