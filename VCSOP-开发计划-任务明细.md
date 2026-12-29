# VCSOP 开发计划任务明细（v2）

> 关联：[开发计划](./VCSOP-审查总览与整改清单.md)、[回归测试清单](./VCSOP-回归测试清单.md)。每个任务给出背景、改动文件、实现要点、完成标准、回归点。估算见开发计划第 6 节。
>
> 约定：行号基于 HEAD `7fa030a`，改代码后以函数名为准。所有改动在干净分支上进行，先在 Mac 上测试。风险 ID（D-xx、P-xx、A-xx、C-xx、S-xx）对应[风险登记（归档）](./docs/archive/2026-12-pre-1.0/original/VCSOP-风险登记（归档）.md)。
>
> 已确认：Q1 = 1B（固定端口 5501，localStorage，uuid 键）；Q2 = 2A；Q3 = 3A；Q4 = 4A；Q5 = 5C；Q6 = 6B（数据格式 v2，不兼容旧格式）；Q7 = 7A。F1 = A（ES modules + Vite，不用框架）；F2 = A（全部页面统一模块化）。Node 24.21、npm 11.19。

## 阶段 A：数据存储与准确性

### A1 模板读写路径统一（D-05）

**背景**：模板 POST 写入 `WORK_DIR/prompt/template`，GET 却从 `BASE_DIR` 读取。独立运行时两者相同，插件模式下不同，新导入的模板在 Builder 中读不到（返回 404，内容为空）。

**改动文件**：`server.js`（模板 GET 约 895 行、POST 约 873 行；`/api/files/tree` 约 1044 行，可选）。

**实现要点**

1. 定义 `PROMPT_TEMPLATE_DIR = path.join(WORK_DIR, 'prompt', 'template')`，读写都用它。
2. 请求中的文件名先 `decodeURIComponent`，再 `path.resolve(PROMPT_TEMPLATE_DIR, name)`；用 `path.relative(PROMPT_TEMPLATE_DIR, resolved)` 判断：结果为空、以 `..` 开头或为绝对路径时返回 400。替代 `startsWith` 前缀校验（C-01）。
3. 只允许 `.md`；目录不存在返回 404，不创建。
4. `files/tree` 改用 `WORK_DIR`，限深 8 层、2000 项。

**完成标准**：插件模式下导入模板后，Builder 读取内容非空，无 404；独立模式下行为不变。

**回归点**：R-TPL-04、R-MNT-01。

### A2 固定端口与 uuid 暂存键（D-01、D-02、D-13）

**背景**：插件模式用 `startServer(0)` 随机端口，页面 origin 每次不同，localStorage 里的暂存与样式读不到；暂存键用会话内节点 id（`n1`、`n2`），重新加载文件时 id 重排，暂存会写到别的节点，保存时污染文档。用户选择 1B：保留 localStorage，固定端口，不改服务端存储。

**改动文件**：`extension.js`（约 114 行 `startServer(0)`）；`obsidian/main.js`（约 213 行）；`server.js`（端口参数与错误处理）；`index.html`（暂存、节点 id、设置）；`prompt-historylog.html`（如有使用 localStorage）。

**实现要点**

1. **固定端口**：启动参数改为 5501；`server.on('error')` 处理 `EADDRINUSE`，向用户显示“端口 5501 已被占用，请关闭另一个 VibeCodingSOP 实例后重试”。不自动改端口（改端口会让 origin 变化，暂存丢失）。
2. **节点 id 即 uuid**：`parseMD`、`createNode` 中把 `node.id` 设为 uuid（读不到时生成），不再使用 `n1`、`n2` 等会话 id；`findNode`、`findParent` 等按 id 查找，不受影响。这是 D-02 的关键修复，改动比服务端暂存小。
3. **暂存键**：`vcsop.temp.<文件名>.<uuid>`；旧键（`tempSave_nodeInfo_*`）不迁移，测试项目无旧文件需要维护（Q6B），首次升级可清除旧键并提示“已清理旧版暂存”。
4. **设置**：不改存储位置，继续沿用现有键（如 `md_max_backups`、自动保存开关等）。端口固定后 origin 不变，设置随浏览器保留；`md_max_backups` 启动时同步给服务端（`POST /api/config/max-backups`），服务端内存默认值重启后由前端再次同步。原计划中的单个 `vcsop.settings` 键未实施（不影响需求）。
5. **MD 面板暂存**：`vscop.temp.md.<文件名>`，整段 Markdown，关闭/打开恢复。
6. 已知限制：两个实例同时启动时第二个端口占用失败；两个 Vault 无法同时使用同一端口，文档写明。
7. 测试：R-DOC-01、R-DOC-02、R-DOC-05。

**完成标准**：关闭插件再打开，暂存仍在；节点增删后暂存指向原节点；设置在重启后保持；端口冲突有明确提示。

**回归点**：R-DOC-01、R-DOC-02、R-DOC-05、R-DOC-10、R-BAK-05。

**风险**：uuid 作 id 会影响 `parseMD`、`selectNode`、`selectedIds`、批量选择等；先用测试数据锁定行为，再改。改动约 1.5 小时。

### A3 原子写（D-08）

**背景**：所有写入都是 `fs.writeFileSync` 直接截断，进程崩溃、磁盘满会留下半截文件。只做低成本加固，不做 WAL、双写校验。

**改动文件**：`server.js`（约 181、258、306、474、588、839、877、1148 行，共 8 处写入）。

**实现要点**

```javascript
function writeAtomic(file, data) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`);
  try {
    fs.writeFileSync(tmp, data);
    const fd = fs.openSync(tmp, 'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) {}
    throw e;
  }
}
```

1. 临时文件放同目录（保证 rename 同卷）。
2. 失败时删除临时文件并抛错，原文件不动。
3. Windows 上 rename 覆盖可能失败：降级为先写 `.bak` 副本，再删原文件后 rename；失败则保留 `.bak` 并报错。
4. 备份文件、模板库、模板、historylog 都用它。

**完成标准**：只读目录保存报错、原文件不变、无半截文件；正常保存行为不变。

**回归点**：R-DOC-06、R-BAK-01、R-MIG-09。

### A4 备份策略与恢复（D-07、D-12、P-07）

**背景**：备份时间戳只到分钟，同一分钟内多次保存覆盖同一备份；清理是全局 100 份，一个文件大量保存会挤掉其他文件备份；没有浏览与恢复入口；自动保存每 900 秒也生成备份；清理在保存请求内同步执行。

**改动文件**：`server.js`（备份、清理、新增 `/api/todo/backups`、`/api/todo/restore`）；`index.html` 设置面板。

**实现要点**

1. 命名：`<basename>.<yyyyMMdd-HHmmss-SSS>.bak`，精确到毫秒；旧分钟级命名仍可读取。
2. 内容去重：与最新备份比对 sha256，相同则跳过，自动保存不膨胀。
3. 按文件保留：按原文件名分组，每组保留 N 份（来自设置，默认 50）。清理用 `setTimeout(..., 0).unref()`，响应之后执行；只扫 `.bak`。
4. 定时器：保存句柄，`unref()`，`server.on('close')` 清理（P-07）。
5. 列表：`GET /api/todo/backups?file=` 返回 `[{ name, time, size }]`；恢复：`POST /api/todo/restore`，参数 `{ file, backup }`，先备份当前文件，再原子写回；校验 backup 属于该文件。
6. 界面：设置面板“备份”区，列出当前文件的备份（时间、大小）、恢复按钮、确认弹窗。

**完成标准**：同一分钟内多次保存产生多份；按文件保留；可从界面恢复；旧备份可读。

**回归点**：R-BAK-01 到 R-BAK-06、R-DOC-10、R-PERF-03。

### A5 保存、改名、模板编辑一致性（D-03、D-04、D-16）

**背景**：切换文件确认框的“保存并备份”调用 `/api/todo/save` 并传 `newFile`，服务端忽略它，也不返回 `renamed`，根标题改名不生效，toast 显示 `[object Object]`。编辑模板时按标题、版本、日期重算 `file` 路径写回库，但没有写模板文件，旧文件成为孤儿，库引用悬空。文件名净化不完整。

**改动文件**：`index.html`（`saveFileWithBackup` 约 2883 行、根标题改名约 2877、3151 行）；`prompt-library.html`（编辑约 504、515、528 行，保存约 525 到 552 行）；`server.js`（rename、新增模板重命名接口、净化函数）。

**实现要点**

1. D-03：`saveFileWithBackup` 改调 `/api/todo/rename`（已有），成功后再 `/api/todo/save`；toast 用返回字符串。
2. D-04：编辑时保留原 `file`；标题、版本、日期变化时调用 `/api/prompt/template/rename`，参数 `{ oldFile, newFile }`：备份旧文件，重命名，成功后更新库并保存；失败回滚内存与文件。
3. D-16：`sanitizeFileName(name)`：
   - 非法字符 `/\:*?"<>|` 替换为 `-`。
   - 去掉首尾点和空格。
   - Windows 保留名（CON、PRN、AUX、NUL、COM1 到 COM9、LPT1 到 LPT9）后加 `_`。
   - 超过 120 字符时截断并追加 8 位哈希。
   - 空名改为 `untitled-<yyyyMMdd>`。
   - 用于 todo 改名、新建、Builder 文件名、模板标题。
4. 目标文件已存在时返回 409，前端提示改名或确认覆盖，默认不覆盖。
5. 服务端与前端各一份同名净化函数（前端在 `js/common.js`，服务端复制，注释“与前端保持一致”）。

**完成标准**：R-DOC-07 到 R-DOC-09、R-TPL-01 到 R-TPL-03 通过；改名后文件存在、旧文件不存在。

**回归点**：R-DOC-07 到 R-DOC-09、R-TPL-01 到 R-TPL-05。

## 阶段 B：迁移与性能

### B1 迁移工具 v1（scripts/vcsop-data.js）

**背景**：迁移需要可校验、可回滚，手工复制文件夹无法发现悬空链接、重复文件名和缺失元数据。用户选择 2A：完整 v1，只处理数据格式 v2。

**状态**：已编码（2026-12-16），待用户按 [B 阶段验证清单](./VCSOP-B阶段验证清单.md) 验证；包版本只支持 v2（Q6B），但 doctor 与链接重写兼容当前旧格式数据。

**改动文件**：新增 `scripts/vcsop-data.js`（约 400 到 600 行）；`package.json` 加 scripts（可选）；文档见 C3。

**实现要点**

1. 零依赖，只用 Node 内置模块：`fs`、`path`、`crypto`、`zlib`（`zlib.crc32` 需 Node 20 以上；更低版本自写 crc32 表）。
2. 手写 zip（store-only，不压缩）：写本地文件头、数据、中央目录、结束记录；UTF-8 文件名标志位；读取时解析中央目录。
3. 命令：
   ```
   node scripts/vcsop-data.js export  --work-dir . --out ./vcsop-2026.zip [--with-backups]
   node scripts/vcsop-data.js verify  ./vcsop-2026.zip
   node scripts/vcsop-data.js import  ./vcsop-2026.zip --target ./new-dir [--merge] [--dry-run]
   node scripts/vcsop-data.js doctor  --work-dir .
   node scripts/vcsop-data.js rollback --backup .migrate-backup-<ts> --target <dir>
   ```
4. 包结构：`manifest.json` 加 `data/todo/**`、`data/prompt/**`（含 `.historylog`）；不带暂存与设置（localStorage 不可导出）；默认不带 `todo/.bak`、`.DS_Store`、`*.tmp`、`.git`。
5. manifest：`package`、`version`（2）、`createdAt`、`appVersion`、`platform`、`files`（path、size、mtime、sha256）、`counts`、`tool`。
6. 导入 11 步：校验包、检查目标、备份 `.migrate-backup-<ts>`、解压到临时目录、NFC 与净化、大小写冲突、原子写入、链接重写（B2）、校验、整体替换、生成报告（JSON）。
7. 平台：Mac 为主；Windows 非法字符、保留名、长路径提示；见[迁移方案](./VCSOP-数据迁移方案.md)第 6 节。
8. 报告字段：文件总数、成功与失败数、重命名清单、冲突清单、悬空链接清单、耗时、回滚命令。
9. `doctor` 检查：悬空库引用、孤儿模板、缺失 uuid、重复文件名（大小写与 NFC）、非法字符、失效 journal 链接、v2 schema 字段缺失。

**完成标准**：R-MIG-01 到 R-MIG-05、R-MIG-08 到 R-MIG-10 通过。

**回归点**：R-MIG-01 到 R-MIG-05、R-MIG-08 到 R-MIG-10。

### B2 链接重写（D-10 部分、C-02）

**背景**：数据格式 v2 后，journal 引用在元数据 `journal` 数组内，是相对工作目录的路径；迁移到不同目录后，带 `../`、反斜杠或绝对路径的旧写法需要统一。

**状态**：已编码（2026-12-16），待验证；实现时同时兼容旧版 `AITaskJournal::` 行（当前数据格式）。

**改动文件**：`scripts/vcsop-data.js`（导入时）。

**实现要点**

1. 只处理 `todo/*.md` 中 `vcsop` 块里的 `journal` 数组，以及 `prompt/promptTemplateLibrary.json` 的 `file` 字段。
2. 规则（幂等）：
   - 反斜杠转正斜杠。
   - 去掉 `../`、`../../`、`./` 前缀。
   - 绝对路径若包含 `/prompt/.historylog/` 或 `/prompt/template/`，截取从 `prompt/` 起的部分。
   - `%20` 等 URL 编码解码后按需重新编码。
   - NFC 归一。
3. 不改：正文、代码块、URL、外部链接。
4. 写回前备份；报告列出重写清单。

**完成标准**：导入后 journal 链接与库路径可打开；重复导入不改变内容。

**回归点**：R-MIG-06、R-MIG-07。

### B3 索引缓存（P-02、P-03）

**背景**：`/api/todo/files` 每次 readdir 加逐文件 stat；historylog 搜索每次完整读取所有文件并转小写，复杂度 O(N × S)，分页在内存排序后切片。

**状态**：已编码（2026-12-16），待验证；实现为 1s TTL + 目录 mtime + 写入后 dirty 失效，historylog 写入后清空缓存。

**改动文件**：`server.js`（文件列表、historylog 搜索）。

**实现要点**

1. 文件列表：`filesIndex = { dir, dirMtimeMs, entries }`；目录 mtime 变化才重新 readdir 加 stat。
2. historylog：`Map<name, { mtimeMs, lowerText }>`；搜索先 readdir 一次，只读 mtime 变化的文件，分页在内存切片。
3. 写文件后主动 `invalidate(dir)`。
4. 保持同步 fs（不做全量异步改造）。
5. 超过 5000 个文件时记录警告。

**完成标准**：数据量翻倍时列表与搜索耗时增长小于 1.5 倍；文件变更后结果刷新。

**回归点**：R-PERF-01 到 R-PERF-03。

### B4 静态资源缓存（P-04）

**背景**：所有静态资源 `no-store`，无压缩；首屏文本资源约 385 KB，每次打开都从磁盘读取。

**状态**：已编码（2026-12-16），待验证；gzip 缓存上限 64 项，API 响应不变。

**改动文件**：`server.js`（静态文件响应约 1206 到 1210 行）。

**实现要点**

1. `ETag: W/"<mtimeMs>-<size>"`；`If-None-Match` 命中返回 304；`Last-Modified`。
2. `Cache-Control: no-cache`（允许缓存，每次回源校验），移除 `no-store`。
3. gzip：`zlib.gzipSync`，内存缓存（键为路径加 mtime），只对文本类型（html、js、css、json、svg）且大于 1 KB；响应头加 `Content-Encoding: gzip` 与 `Vary: Accept-Encoding`。
4. API 响应不变。

**完成标准**：二次加载走 304；CSS/JS 走 gzip；页面无报错。

**回归点**：R-PERF-04、R-PLT-01、R-PLT-02。

### B5 iframe 懒加载与 Tabulator 本地化（P-05 部分、S-11）

**背景**：index.html 一次加载所有 iframe；Tabulator 5.5.2 从 unpkg CDN 加载，离线不可用。

**状态**：已编码（2026-12-16），待验证；vendor 文件需用户在 Mac 上 curl 下载（见 README 与 assets/vendor/README.md），缺失时回退 CDN。

**改动文件**：`index.html`、`table-viewer.html`、`assets/vendor/`（新增）。

**实现要点**

1. iframe：添加 `loading="lazy"`；更有效的是首次点 tab 时才设置 `src`，已加载的不重载。
2. Tabulator：下载 5.5.2 的 `tabulator.min.js` 与对应 CSS 到 `assets/vendor/`，改引用；版本固定。若无法下载（离线），跳过，记 TODO。
3. 保留 CDN 作为回退（可选）。

**完成标准**：打开编辑器不加载表格页；离线可用（vendor 文件存在时）。

**回归点**：R-PERF-05、R-PERF-06、R-PLT-01、R-PLT-02。

### B6 节点同步与 TodoList 排序/筛选（D-10 前端部分；用户选 1A + 2A）

**背景**：A2 修复暂存与 uuid 后，画布标题、右侧节点配置、元数据 textarea 仍会互相覆盖：元数据框输入光标跳到第二行、画布改标题不同步、Type R→P 后元数据仍是 requirement 前缀、Priority/Status 修改后右侧按钮不高亮、Module 无法输入、TodoList 各 tab 不实时刷新。根因是节点字段、textarea、暂存快照三份可写状态，加上每次 input 全量重绘并反向解析。

**状态**：已编码（2026-12-17），待 Mac 验证；方案见[节点同步问题分析与修复方案](./VCSOP-节点同步问题分析与修复方案.md)，实现记录见 [B6 实现笔记](./VCSOP-B6实现笔记.md)。B6 未改 server.js、迁移工具、测试文件。

**改动文件**：index.html（同步链路、TodoList 排序/筛选）、styles/main.css（控件样式）。

**实现要点**

1. 节点字段为唯一真源；generateMetadata(node) 是 nodeInfo 唯一生成器。refreshNodeViews 刷新画布/Title/Module/Created/EstDays/三个 textarea/右侧按钮/基础信息，聚焦 textarea 不回写。
2. 移除编辑中的 restoreTempSave 回读；暂存只在打开文件时合并；保存/备份保存/自动保存成功清理暂存并取消待执行定时器。fullRender({skipTempSave:true}) 用于打开文件，避免产生无意义草稿。
3. syncPanelToNode 改为 no-op；新增 applyFieldToNode、applyPanelField、applySelectorField；面板输入不逐键 fullRender；画布标题/下拉即时同步；首行标题可编辑并同步。
4. 三个元数据 textarea 用 dataset.ownerId 归属节点；失焦按 ownerId 写回；聚焦中切换节点不改写旧 textarea；节点已删除则丢弃失焦解析；聚焦旧 textarea 后显示新节点内容。
5. syncCodeBlockFieldsToNode 按字段后缀识别 requirement/feature/prompt 任意前缀，写出仍按当前 Type 前缀；解析 Created/EstDays；失焦规整一次。
6. TodoList：activeTodolistTab + 150ms 防抖刷新；排序下拉（优先级/逾期/创建时间/到期日/标题）、筛选下拉（状态/优先级/主线）、Module 包含筛选；搜索 tab 隐藏控件；用户排序选择保留。
7. 旧函数 syncPanelFromNodeLegacy / syncPanelToNodeLegacy / setupPanelEventsLegacy 保留但不调用；B6 验证通过后可在 D 阶段删除。

**完成标准**：R-SYNC-01 到 R-SYNC-12 通过；npm test 仍 37 项通过；三种宿主打开无本项目 Console 报错。

**回归点**：R-SYNC-01 到 R-SYNC-12、R-PLT-01、R-PERF-03。

**估算**：约 2 小时（实现 1.5 小时、清单与文档 0.5 小时）。

## 阶段 C：数据格式 v2、清理与验证

### C1 数据格式 v2（D-10）

**背景**：现有格式用标题加元数据代码块，`parseMD` 把任意 `#` 开头行当标题，代码块会干扰解析；结构化字段与文本 `nodeInfo` 是双重数据源；`AITaskJournal` 是单行、逗号拼接；journal 链接被写进正文，污染用户内容。用户选择 6B：改格式，不兼容旧格式，测试项目无旧文件。

**目标**：正文与结构化字段只有一份数据源；journal 引用只存在元数据中；解析器可测试、可预测。

**改动文件**：`index.html`（`parseMD`、`exportMD`、`buildMarkdown`、`updateNodeJournal`、`syncPanelFromNode`、`syncPanelToNode` 等）；`prompt-optimization.html`（Builder、journal 追加）；新增 `js/parser.js`；新增 `test/parser.test.js`（`node:test`）。

**格式定义（vcsop/2）**

````
# 文档标题
```vcsop
{"schema":2,"id":"<uuid>","title":"文档标题","meta":{"priority":"P1","status":"todo","module":"","estDays":0,"mainline":"","created":"2026-12-16","tags":[]},"journal":["prompt/.historylog/2026-12-16-xxx.md"]}
```
正文段落，可以是多行，可以包含代码块、列表、表格。

## 子节点标题
```vcsop
{"schema":2,"id":"<uuid>","title":"子节点标题","meta":{"priority":"P2","status":"todo","module":"","estDays":0,"mainline":"","created":"2026-12-16","tags":[]},"journal":[]}
```
子节点正文。
````

**解析规则**

1. 逐行扫描，维护“代码围栏”状态（``` 或 ~~~，长度至少 3），围栏内的 `#` 不是标题。
2. 标题行匹配 `/^(#{1,6})\s+(.*)$/`（围栏外）；按级别建栈，级别跳变时（如 `#` 直接到 `###`）按缺失层级补齐并警告。
3. 标题后第一个非空行必须是 ```vcsop 围栏，JSON 到闭合围栏；缺失或 JSON 无效时，节点标记 `parseError`，原文保留在 `raw`，不丢弃。
4. 正文：元数据块之后到下一个标题（级别不大于当前级别，且不在围栏内）之前的所有行；去掉首尾空行。
5. `***` 不再作为分隔符，按普通文本处理（测试项目无旧文件）。
6. `id` 缺失时生成 uuid 并写回；`journal` 缺失时为 `[]`。
7. `title` 以 JSON 为准；标题与 JSON 不一致时以 JSON 为准并警告。

**序列化规则**

1. 字段顺序固定：`schema`、`id`、`title`、`meta`（priority、status、module、estDays、mainline、created；2026-12-17 起移除 tags，旧文件中的 tags 读取时忽略、保存不再写出）、`journal`。
2. 2 空格缩进，LF，UTF-8，NFC，文件末尾单个换行。
3. 标题层级由树深度决定；正文原样保留（去首尾空行）。
4. 解析与序列化往返幂等：`serialize(parse(serialize(parse(text)))) === serialize(parse(text))`。

**实现要点**

1. 先写测试（约 12 个用例）：普通文档、代码块中含 `#`、嵌套列表、多级标题跳变、缺元数据、坏 JSON、journal 数组、往返幂等、空正文、中文与 emoji、超长正文、`***` 文本。
2. `parseMD` 只做解析，不再夹带 `nodeInfo` 文本；右侧信息栏直接绑定结构化字段（`syncPanelFromNode`、`syncPanelToNode`）。
3. `updateNodeJournal`：把路径 push 到 `node.journal`，写回元数据；不写 `node.request`，不追加正文。
4. `exportMD` 与保存共用同一个 `serialize`，避免两套写出逻辑。
5. 删除 `generateMetadata`、`refreshMetadata` 中重复拼接 `nodeInfo` 的代码，保留字段生成。

**完成标准**：解析与导出往返一致；代码块与 `#` 行不干扰；journal 不写入正文；Builder 追加多条引用后正文不变。

**回归点**：R-FMT-01 到 R-FMT-08、R-DOC-09、R-MNT-05。

**估算**：定义 0.5 小时，解析器与序列化 3 小时，测试 1.5 小时，合计 5 小时。

### C2 Coze 遗留清理（A-02）

**背景**：prod 系列接口、`/tmp` 路径、`isProd`、“网络生产环境”标签在单机场景没有意义；Windows 上 `/tmp` 映射到当前盘根目录。

**改动文件**：`server.js`（约 375 到 493 行、677 到 750 行）；`index.html`（文件选择器）；`config.json`；删除 `.coze/`。

**实现要点**

1. 删除 `files-prod`、`read-prod`、`save-prod`、`archive-prod`、上传的 `env=prod` 分支、`DATA_ROOT`、`isProd`、`/tmp` 路径。
2. 删除文件选择器“网络生产环境 - tmp/todo/”标签与相关 JS；只保留工作目录。
3. `config.json` 改为 `{}`，不再含绝对路径；`debugLog` 由环境变量控制，文档写明（C3）。
4. 删除 `.coze/` 目录，`.gitignore` 加 `.coze/`。

**完成标准**：旧路由不存在；“网络生产环境”标签不存在；`/api/files/tree` 正常。

**实施记录（2026-12-17）**：server.js 已删 `isProd/COZE_PROJECT_ENV/DATA_ROOT=/tmp/PROD_BAK_DIR/cleanupOldBackupsProd/files-prod/read-prod/save-prod/archive-prod/upload env/Coze /download`；upload 改 `writeAtomic` 并累积 bodySize；`/api/config` 只返回 `workDir/localTodoDir/maxBackups`；顺带修复 `/api/todo/archive` 双 `data` 监听导致请求体重复拼接的缺陷。index.html 已删文件选择器 prod tab、`currentFileEnv` 等全部 prod 分支、设置面板 prod 字段，日志面板选择文件按钮改用 `showFilePicker()`。`config.json` 仅保留 `debugLog`。代码扫描（含 Python/esprima 语法解析）无残留；Python 语法检查只作辅助，以 Mac 上 `node --check` 为准。

**回归点**：R-MNT-01、R-DOC-01。

### C3 文档重写（A-05）

**背景**：文档与代码不一致：AGENTS.md 行号索引过期；README-CN 写端口 5001、`pnpm start`、`data/todo`；README-Config 末尾有 AI 残留；评估文档称有原子写入（A3 后才成立）。

**改动文件**：`AGENTS.md`、`README*.md`、`docs/obsidian-plugin-assessment.md`。

**实现要点**

1. AGENTS.md：行号索引改为函数名索引；目录表加 `js/parser.js`、`scripts/vcsop-data.js`、重构后的模块目录；端口 5501；目录是 `todo/` 而非 `data/todo`；测试清单更新。
2. README-CN 与 README：端口、命令、目录；删除 AI 残留。
3. README-Config：按实际实现写优先级（环境变量 > localStorage 设置 > 默认）。
4. 评估文档 5.5 节：改为“A3 完成后有原子写”，不夸大。

**完成标准**：文档中端口、目录、路径、函数索引与代码一致；无 AI 残留。

**回归点**：R-MNT-03。

### C4 打包白名单（S-12，发布卫生）

**背景**：vsix 中打包了 `release/vibecodingsop/**`（含 6 个用户 historylog、完整 Obsidian 副本）、`.coze`、README 系列、`test.md`；`build-obsidian.js` 复制 `prompt/` 时带上 `.historylog` 与 `.DS_Store`。

**改动文件**：`.vscodeignore`、`scripts/build-obsidian.js`。

**实现要点**

1. `.vscodeignore` 加：`release/**`、`**/.historylog/**`、`**/.DS_Store`、`test.md`、`todo/**`、`.coze/**`、`*.tmp`。
2. 保留 `prompt/template/**` 默认模板、`prompt/promptTemplateConfig.json`、`prompt/promptTemplateLibrary.json`、`scripts/vcsop-data.js`。
3. `build-obsidian.js` 复制 `prompt/` 时只复制配置、库、`template/**`，跳过 `.historylog`、`.bak`、`.DS_Store`。
4. 验证：`npx @vscode/vsce ls` 或解压 vsix 计数。

**完成标准**：vsix 不含 release、historylog、`.DS_Store`、`test.md`；obsidian-dist 同样。

**回归点**：R-MNT-04。

### C5 回归测试

按[回归测试清单](./VCSOP-回归测试清单.md)在 Mac 上执行 A、B、C 阶段，含缓冲；失败项修复后重跑对应项。

### C6 合并分支与发布（A-06）

**背景**：HEAD 在未合并分支 `修复元数据丢失与覆盖`（7fa030a），main 停在 04c2bec；最后一次提交是 `git rm -r --cached .`，索引内容需要重新核对；发布产物在仓库目录里。

**改动文件**：git 仓库、构建产物。

**实现要点**（本机无 git，需在 Mac 执行）

1. `git status`、`git log` 核对；确认 `.gitignore` 覆盖 `node_modules/`、`release/`、`todo/`。
2. 从 main 新建 `dev/storage-v2`，把当前工作区改动放入；或合并现有分支（由用户决定）。
3. `git add -A`，提交信息规范。
4. 构建 vsix 与 obsidian-dist，版本号一致，打 tag。
5. 旧分支保留 7 天后再删除。

**完成标准**：main 可构建；R-PLT-01、R-PLT-02、R-MNT-05 通过。

## 阶段 D：前端模块化重构（F1A、F2A 已确认）

**原则**：先补测试，再拆；每次拆一个模块，回归通过后再拆下一个；不顺手改交互逻辑；无法确定行为时保留原逻辑并记录。

### D1 抽共享层（约 4 小时）

- 新增 `js/core/`：树操作（find、remove、getLevel、levelOrder）、布局（layoutNode、variableWidth）、父映射；纯函数，可直接单测。
- 新增 `js/api/`：封装 fetch 调用（todo、prompt、config、state、backups），统一错误处理与超时。
- 新增 `js/state/`：树数据、选中集合、撤销栈（上限 50 步，D-11 可选）、订阅与通知。
- 新增 `js/utils/`：showToast、escapeHtml、formatDate、safeFileName、debounce。
- 原有函数暂保留，内部改调新模块；先保证不改变行为。

### D2 拆 index.html（约 6 小时）

- 拆出 `render/`（createNodeEl、renderNodes、renderConnections）、`events/`（节点事件、拖拽、框选）、`canvas/`（缩放、平移、居中）、`panels/`（MD 面板、节点信息面板）、`modals/`（弹窗、导入、批量选择）。
- 入口 `index.js` 只负责装配与启动。
- 模块通过 ES modules 引入；`index.html` 中仅保留 HTML 结构与一个 `script type="module"` 入口。
- 每种交互都对照原逻辑：节点点击、双击、右键、拖拽、框选、滚轮缩放、空格平移、快捷键。

### D3 拆其他页面（约 4 小时）

- `prompt-library.html`、`prompt-optimization.html`、`prompt-historylog.html`、`table-viewer.html` 共用 `api/`、`utils/`、`core/`。
- iframe 通信（postMessage）封装到 `api/messaging.js`，消息类型与格式保持不变。

### D4 构建与发布（约 2 小时）

- F1A：Vite 构建（多入口：index、prompt-library、prompt-optimization、prompt-historylog、table-viewer）；产物输出到 `dist/`（或 `dist/web/`），构建脚本复制到 `obsidian-dist/` 与 vsix。

- 三种宿主加载：VSCode webview iframe、Obsidian iframe、独立 HTTP；验证缓存与路径。
- 保留 sourcemap（开发模式），生产关闭或独立 `.map`。

### D5 重构后回归（约 2 小时）

- 全量 R-REF 与 R-DOC、R-TPL、R-BAK、R-MIG；性能基线对比（首屏、列表、搜索）。
- 通过标准：功能与交互不变；无新增控制台报错；三种宿主都能加载。

**估算**：D 阶段约 18 小时（F1A、F2A）。

## 任务依赖图

```
A1 ─┬─> A2 ─┬─> A4
    │       ├─> A5
A3 ─┴───────┘
A2 ────────> B1 ─> B2
C1（格式 v2）─> B1、C5、D1
B3、B4、B5 独立
C2、C3、C4 独立；C6 最后
D1 ─> D2 ─> D3 ─> D4 ─> D5
```
