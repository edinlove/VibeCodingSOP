# B 阶段实现笔记（B1–B6，2026-12-17）

> 内部实现记录，供后续对话/开发者查阅。计划依据：[审查总览与整改清单](./VCSOP-审查总览与整改清单.md) 第 6 节 B、[任务明细](./VCSOP-开发计划-任务明细.md) B1-B5、[数据迁移方案](../../../../VCSOP-数据迁移方案.md)、[回归测试清单](./VCSOP-回归测试清单.md) 第 5、6 节。
> 本机（Windows，SMB 工作目录）无 Node，所有代码盲写，验证在 Mac 上由用户执行。

## 当前状态

- 阶段 A 用户反馈“基本测试通过”（2026-12-16），A1-A5 可标记已验证。
- B1–B5 已编码待验证；B6 节点同步与 TodoList 排序/筛选已编码待验证（2026-12-17，用户选 1A + 2A）。
- 用户要求：一次做完相关部分再统一验证；输出文档在项目根目录；日志/临时产物只写 `./tmp/`；部署/打包信息更新到 README.md；需新增依赖时给步骤由用户执行；需决策时弹窗。

## 关键设计

### B1/B2 scripts/vcsop-data.js（零依赖）

- zip store-only（不压缩）：本地文件头、数据、中央目录、EOCD；UTF-8 文件名标志 0x0800；crc32 用 `zlib.crc32`（Node 22+）否则查表。
- 包：`manifest.json`（最后写）+ `data/todo/*.md`、`data/prompt/promptTemplateConfig.json`、`data/prompt/promptTemplateLibrary.json`、`data/prompt/template/*.md`、`data/prompt/.historylog/*`（md/json）。默认排除 `.bak`、`.DS_Store`、`*.tmp`、`.git`；`--with-backups` 带备份。
- 命令：`export --work-dir <dir> --out <zip> [--with-backups]`；`verify <zip>`；`import <zip> --target <dir> [--merge] [--dry-run] [--no-links] [--report <path>]`；`doctor --work-dir <dir>`；`rollback --backup <dir> --target <dir>`。
- 包格式版本 `version:2`，`schema:'vcsop/2'`，`tool:{name:'vcsop-data',version:'1.0'}`，`appVersion` 读 package.json，`platform` 用 process.platform；files 项 `path,size,mtime,sha256`；counts：todo/templates/historylog。
- 导入步骤：verify → 目标检查（非空需 --merge）→ 备份 `.migrate-backup-<ts>/`（todo、prompt）→ 解压到内存 → NFC/净化文件名（非法字符→`-`，Windows 保留名加 `_`，>120 截断）→ 大小写冲突改名 `<name>-1.md` → 链接重写（journal 数组 / 旧版 `AITaskJournal::` 行 / 库 `file` 字段）→ 写 staging（`.migrate-staging-<ts>/`）→ 移动到目标 → 校验 → 报告 JSON。
- 报告默认写 `path.join(process.cwd(),'tmp','migrate-report-<ts>.json')`（项目根目录 tmp，不写系统临时目录）；测试用 `--report` 指定。
- 链接规则（幂等）：反斜杠→`/`；去 `../`、`./` 前缀；含 `/prompt/.historylog/`、`/prompt/template/` 的绝对路径截取 `prompt/` 起；URL 解码后重编码；NFC；库 file 统一为 `prompt/template/<名>.md`（无 `./`）。不改正文、URL。
- 旧数据格式（当前用户数据）：`# 标题` + ```` ``` ```` 块内 `requirementAITaskJournal::[[../prompt/.historylog/x.md]] | [打开文件](path)`；重写该行的 `[[...]]` 内路径和 `](...)` 路径，只改带 `prompt/.historylog/`、`prompt/template/` 的引用。
- doctor（v2 + 旧版兼容）：悬空库引用、孤儿模板、缺失 uuid（v2 `vcsop` 块或旧版 `UUID::`）、重复文件名（大小写/NFC）、非法字符、失效 journal 链接、v2 schema/JSON 无效、`.bak` 大小与份数。**有 error 退出码 1；orphan-template/missing-title 为 warn，warn/info 不使 ok=false；悬空 journal/模板引用为 error。**
- 回滚：`rollback --backup <dir> --target <dir>`：当前 todo/prompt 移到 `.migrate-failed-<ts>/`，备份内容移回。
- 导出模块：`module.exports = { crc32, buildZip, readZip, walkData, exportPackage, verifyPackage, importPackage, doctor, rewriteRef, normalizeRef, sanitizeEntryName, ... }`，CLI 用 `require.main === module`。
- 测试：新增 `test/vcsop-data.test.js`（node:test），npm test 改为 `node --test test/server.test.js test/vcsop-data.test.js`。预期 server 21（17 原有 + 4 新增 B3/B4）+ data 16 = 37 项。

### B3 server.js 索引缓存

- `/api/todo/files`：`filesIndex = {dirMtimeMs, files, at}`；目录 mtime 变或 dirty 或超过 1s TTL 才 readdir+stat；`writeAtomic` 置 `filesIndexDirty = true`（模块级 `let`，放 writeAtomic 前）；>5000 文件记录警告。
- historylog 列表/搜索：`Map<name,{mtimeMs,lowerText}>`；每次 readdir，只读 mtime 变化的文件；prune 已删除；分页在内存切片。

### B4 server.js 静态资源

- 静态服务（server.js 约 1404-1431）：stat → ETag `W/"mtimeMs-size"`，`Last-Modified`；`If-None-Match` 命中 304；`Cache-Control: no-cache`（移除 no-store）；gzip 文本类型（html/js/css/json/svg/md，>1KB，Accept-Encoding 含 gzip），缓存 Map<path+mtime, buffer>，加 `Content-Encoding: gzip`、`Vary: Accept-Encoding`。API 响应不变。

### B5 index.html iframe 懒加载 + Tabulator

- index.html：`#tableViewIframe`（src=table-viewer.html，约 323 行）、`#promptOptimizationFrame`/`#promptHistorylogFrame`/`#promptLibraryFrame`（337-339 行）改为无 src + `data-src`；首次打开面板/点 Tab 时设置 src（函数 `ensureIframeLoaded(id)`），已加载不重载。
- 现有 JS：Prompt 打开 `sendOptimizationNodeData`、Tab 切换处引用 `promptOptimizationFrame` 的 readyState，需改为 lazy 加载：设置 src 后 `onload` 回调里发送节点数据。
- table-viewer.html：读文件头，把 Tabulator CDN 改为本地优先（`assets/vendor/tabulator.min.js` / `.css`），本地不存在时回退 CDN；本机无法下载二进制/大文本到 SMB，**vendor 文件由用户在 Mac 上用 curl 下载**（README 给命令）。R-PERF-06 在 vendor 缺失时标“跳过”。
- 需新增 `assets/vendor/` 目录（含 README.md 说明）。

### B6 index.html 同步链路与 TodoList

- 节点字段为唯一真源；新增 refreshNodeViews、applyFieldToNode、applyPanelField、applySelectorField、regenerateAllNodeInfo、resolveTextareaOwner、bindMetadataTextarea；旧 syncPanelToNode 改为 no-op。
- 三个元数据 textarea 各带 dataset.ownerId；聚焦中切换节点不改写聚焦 textarea；失焦按 ownerId 写回；删除节点后失焦解析丢弃。首行标题参与解析；失焦规整为 generateMetadata。
- 暂存只在打开文件时 applyAllTempSaves；保存/备份保存/自动保存成功 clearTempAfterSave（取消定时器 + 清键）。fullRender({skipTempSave:true}) 用于打开文件。
- TodoList 新增 activeTodolistTab、showTodolistControls、todolistSortMode、filterTodolistNodes、sortTodolistNodes、renderActiveTodolist；三 tab 渲染前 filter+sort；控件样式在 styles/main.css 的 #todolistControls。
- 搜索 tab 隐藏排序/筛选；排序下拉默认优先级，切超时 tab 显示逾期天数；用户手动选择后 dataset.userChanged='1' 保留。
- 旧 syncPanelFromNodeLegacy / syncPanelToNodeLegacy / setupPanelEventsLegacy 保留但无调用，B6 验证通过后 D 阶段删除。

## 待办清单（已完成，见文末状态）

1. 写 scripts/vcsop-data.js。
2. 写 test/vcsop-data.test.js；package.json test 脚本改为两文件。
3. server.js：B3 索引缓存、B4 静态缓存。
4. index.html：B5 iframe 懒加载（注意与 Tab 切换/iframe load 事件、message 通信兼容）。
5. table-viewer.html：本地优先 Tabulator 加载器；assets/vendor/README.md。
6. README.md 新增迁移/性能/B5 章节（用户要求唯一维护入口）；审查总览：A 标记已验证、进度看板 B 改“待验证（已编码）”、变更记录；AGENTS.md 模块索引（vcsop-data、server 新增函数、index.html 懒加载）；新增验证清单 `VCSOP-B阶段验证清单.md`；方案文档数据迁移方案 v3 更新“已编码”。
7. 回复用户：B 全部编码完成、需在 Mac 执行 npm test（预期 21+16=37）、B 验证清单；vendor 下载步骤；Tabulator 无法自动下载说明。

## 状态（2026-12-16 晚）

以上待办已全部编码完成（B1–B5）。B6 已于 2026-12-17 编码完成（同步链路 + TodoList 排序/筛选）；B6.1 已补画布标题 contentEditable 光标修复。见 [节点同步问题分析与修复方案](./VCSOP-节点同步问题分析与修复方案.md) 与 [B6 实现笔记](./VCSOP-B6实现笔记.md)。本机无 Node，未运行 `node --check`、测试或浏览器验证；用户在 Mac 上按 [B 阶段验证清单](./VCSOP-B阶段验证清单.md) 执行，含 R-SYNC-01..14（13 画布标题光标，14 元数据标题回归）。已知待办：Tabulator vendor 文件需用户在 Mac 上 curl 下载；C 阶段（C1 数据格式 v2 等）尚未开始，需 B6 验证通过后再做。

## 已知风险与待观察点（未能在本机验证）

1. **Table 视图懒加载**：`index.html` 中 `tableViewBtn` 的原有处理器与 `iframeReady` 处理位置未逐行核对（文件约 7000 行、本机无法 grep）；捕获阶段监听先设置 `src`，理论上 `table-viewer.html` 在 Tabulator 就绪后发 `iframeReady`，父页面再发 `initData`。若打开 Table 视图空白，请把 Console 报错与 Network 中 `table-viewer.html`/`tabulator` 请求反馈给我，优先检查父页面是否在按钮处理器里直接 `postMessage(initData)` 给尚未加载的 iframe。
2. **测试首次运行**：37 项为静态估算（server 21 + data 16），可能有个别断言（文件名大小写排序、NFC 在 APFS 上的行为）需按日志微调；日志写到 `./tmp/vcsop-test.log`。
3. **`sanitizeEntryName` 隐藏目录**：`.historylog`、`.bak` 特殊保留（否则导入后 journal 链接会悬空），已加测试断言；其他点号开头的文件仍按普通文件净化。
4. **store-only zip**：不压缩；macOS 归档实用工具可打开，但请用工具导入（自动备份、链接重写、校验）。
5. **B6 未验证的前端风险**：index.html 内联脚本无 Node 检查方式；ownerId/焦点切换、TodoList 排序筛选、legacy 函数是否被误调用，均需用户在浏览器 Console 验证；MD 面板仍以画布导出为准，会覆盖手动编辑的未保存 MD 文本；Builder 追加 journal 时若正聚焦同一节点 textarea，失焦会覆盖追加内容。

## B 阶段自动测试修复（2026-12-17 10:35）

- 用户首次自动测试为 **31/37**，6 项失败。详见 [自动测试修复记录](./VCSOP-B阶段自动测试修复记录.md)，修复后尚未运行，不能声称已通过。
- `test/server.test.js` 的 Vary 断言要求值包含 gzip，实际标准值为 `Accept-Encoding`；只修测试断言，server.js 不改。
- doctor 改为仅 error 使 ok=false/CLI 退出1；orphan-template/missing-title 保留 warn，悬空 journal/模板引用为 error。
- import 的 --merge 冲突路径统一为 `todo/...`/`prompt/...`；大小写冲突改名后的报告校验使用实际路径映射，manifest 与包内 sha256 不改。
- 本次没有改 index.html、styles/main.css、B6.1 逻辑或用户数据；自动测试需 Mac 重新执行，R-SYNC-01..14 仍需浏览器验证。
