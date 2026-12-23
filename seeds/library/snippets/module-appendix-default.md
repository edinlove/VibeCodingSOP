## 模块：{{module.name}}{{#if module.title}}（{{module.title}}）{{/if}}

- 关联节点：{{module.count}}（状态 N {{module.status.N}} / O {{module.status.O}} / D {{module.status.D}} / U {{module.status.U}}）
- 主线节点：{{module.mainlineCount}}；超期：{{module.overdueCount}}

{{#each module.nodes}}
- {{path}}（{{type}} / {{status}} / {{priority}}）{{#if overdueText}} — {{overdueText}}{{/if}}
{{/each}}

- 结论：{{todo:本模块的结论、依据与下一步计划}}
