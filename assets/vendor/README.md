# assets/vendor（第三方前端依赖，本地化）

`table-viewer.html` 按“本地优先、CDN 回退”加载 Tabulator 5.5.2：优先读取本目录的 `tabulator.min.js` 与 `tabulator.min.css`；文件不存在时自动回退到 unpkg CDN（需要网络）。本目录文件缺失不影响功能，仅无法离线使用。

本目录不提交到仓库时可保留本文件（保留目录即可）。需要在 Mac 上手动下载（在项目根目录执行）：

```bash
mkdir -p assets/vendor
curl -L https://unpkg.com/tabulator-tables@5.5.2/dist/js/tabulator.min.js -o assets/vendor/tabulator.min.js
curl -L https://unpkg.com/tabulator-tables@5.5.2/dist/css/tabulator.min.css -o assets/vendor/tabulator.min.css
ls -l assets/vendor/
```

验证：浏览器打开 `http://localhost:14729/table-viewer.html`，Console 无 404（本地存在时）或 CDN 加载报错；打开思维导图的 Table 视图，表格正常显示、可编辑。

注意：
- 版本固定 5.5.2，与 `table-viewer.html` 中 CDN 回退地址一致，不要随意升级（API 与列配置兼容性需回归）。
- 不引入任何构建步骤；文件直接随 `assets/` 一起打包（VS Code/Obsidian 打包白名单见 README.md）。
- 本目录文件版权归 Tabulator 作者（MIT）。
