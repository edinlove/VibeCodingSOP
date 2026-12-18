# VCSOP-D3 其余页面模块化验证

日期：2026-12-18。对应方案：F2A（全部页面统一模块化），批次 2 第一项 D3。

本批次范围：`table-viewer.html`、`prompt-library.html`、`prompt-optimization.html`、`prompt-historylog.html` 四页的内联脚本拆成 ES modules（`src/pages/<页面>/`），复用 `src/core/`，HTML 改为 `<script type="module">` 入口。**不改交互、不改接口、不改数据格式。**

状态说明：D3 代码已于 2026-12-18 完成；Windows 端静态检查通过（52 个模块解析、导入解析、导出名存在、无未用导入、HTML 入口存在、DOM id 存在、新旧函数/消息/接口覆盖对比无缺失）；**Mac 未验证前不标通过**。

## 1. 静态检查（Windows 已做，Mac 可复跑）

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
grep -n 'type="module"' table-viewer.html prompt-library.html prompt-optimization.html prompt-historylog.html
grep -n '<script>' table-viewer.html prompt-library.html prompt-optimization.html prompt-historylog.html   # 预期：无内联脚本（marked.min.js / js/parser.js 为 classic，允许）
find src/pages -maxdepth 2 -type d
```

预期：四个页面各只有一个 `type="module"` 入口，指向 `./src/pages/<页面>/index.js`；`src/pages/` 下出现 `table-viewer/`、`prompt-library/`、`prompt-optimization/`、`prompt-historylog/` 四个目录；四页中不再有 `<script>`（无属性）内联脚本。

## 2. 页面加载（每页 3 分钟）

启动：`node server.js`（5501），打开 `http://localhost:5501/index.html`。

| 编号 | 操作 | 预期 |
|---|---|---|
| D3-01 | 打开 Chrome DevTools → Network，刷新 index.html，查看四页对应的 `src/pages/<页面>/index.js` 与同目录模块请求 | 全部 200，无 404 |
| D3-02 | Console 面板 | 无本项目新增红色报错（zotero/content.js 等浏览器插件报错忽略） |
| D3-03 | 左侧工具栏“Table视图” | 打开后表格有数据；点“刷新”出现“正在刷新...”；点“导出”下载 `.csv`；修改画布后表格自动更新（300ms 防抖）；行不可选中、不可编辑 |
| D3-04 | 打开 Prompt → Library 选项卡 | 分组计数与卡片同源（分组计数 = 卡片数）；顶部汇总正确；空分组默认隐藏；勾选“显示空分组”可见；收藏切换后回到 Optimization 的常用模板区，置顶/取消置顶立即生效 |
| D3-05 | Library：导入 MD → 填写元数据 → 保存 | 新模板出现在对应分组，顶部汇总 +1；点“编辑”可加载已有数据并保存 |
| D3-06 | Optimization 选项卡：类型/标签/搜索/仅常用筛选，勾选加入、上移/下移/删除、全部加入 | 结果与重构前一致；已选顺序即导出顺序 |
| D3-07 | Optimization：Builder-md | 生成 `.md`；节点 journal 引用显示服务端实际文件名；Builder-json 生成 `.json`（不是 `.json.md`） |
| D3-08 | Optimization：常用模板过多时 | 默认 2 行，显示“展开（N）/收起”；取消某模板“常用”标签或收藏后，切回 Optimization 不再出现 |
| D3-09 | Prompt History Log 选项卡 | 列表分页正确；关键词搜索、按 uuid 搜索；点击条目预览 Markdown 正常（marked 渲染） |
| D3-10 | 关闭并重新打开 Prompt 面板；关闭浏览器标签页重开 | 上述功能仍正常，无 console 报错 |

## 3. 回归重点（重构后最容易出问题的地方）

| 风险点 | 检查 |
|---|---|
| iframe 懒加载 | 首次点 Table/Prompt 按钮才加载 iframe；已加载不重载 |
| postMessage 消息链 | SELECTED_NODES_DATA / REQUEST_NODES / RELOAD_TEMPLATES / UPDATE_JOURNAL / TEMPLATE_LIBRARY_UPDATED 与重构前一致（D3-04、D3-07、D3-08） |
| VCSOPParser | `js/parser.js` 仍是 classic script，加载于模块之前（prompt-optimization 依赖） |
| marked | prompt-historylog 的 `assets/marked.min.js` 仍为 classic defer，先于模块执行 |
| 构建 | 本阶段**不需要** `npm run build`；Vite 接入 dist 在 D4 做 |

## 4. 用户反馈格式

请按编号回复“通过 / 失败 + 现象 / Console 截图”，失败项我逐个修复。**全部通过后**进入 D4（Vite 构建与三宿主接入），D4 完成后再做 D5 全量回归（R-REF-07/08/09）。
