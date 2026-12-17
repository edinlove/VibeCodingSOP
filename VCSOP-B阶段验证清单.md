# VCSOP B 阶段验证清单（B1–B6，一次集中验证）

> 适用：阶段 A 已基本验证通过（2026-12-16）。本清单覆盖 B1 迁移工具、B2 链接重写、B3 索引缓存、B4 静态资源缓存、B5 iframe 懒加载与 Tabulator 本地化。
> 所有验证在 Mac 上执行；日志与临时产物一律写到项目根目录 `./tmp/`（不写系统 `/tmp`）。请先 `cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP`。
> 说明：本机（Windows 工作目录）无 Node，以下代码未经 `node --check` 与运行时验证；如报错，请把完整日志贴给我。

## 0. 准备（约 2 分钟）

```bash
mkdir -p ./tmp
cp -R ./todo ./tmp/todo-backup-$(date +%H%M%S)
cp -R ./prompt ./tmp/prompt-backup-$(date +%H%M%S)
git status --short
```

- 迁移工具只在 `./tmp/` 下操作，不会改动你的 `todo/` 与 `prompt/`（除非你显式把 `--target` 指向它们）。
- 测试项目当前数据是**旧格式**（`UUID::`、`AITaskJournal::`）；迁移工具对旧格式宽容（doctor、链接重写均兼容），不要求先迁移到 v2。

## 1. 自动测试（约 1 分钟）

```bash
node --check server.js && node --check scripts/vcsop-data.js && node --check test/server.test.js && node --check test/vcsop-data.test.js
npm test 2>&1 | tee ./tmp/vcsop-test.log
echo "exit: ${PIPESTATUS[0]}"
```

预期：**37 项通过、0 项失败**（server 21 项：A1–A5 + B3 文件列表/historylog 缓存 + B4 ETag/gzip；vcsop-data 16 项：zip/CRC/UTF-8、导出→校验→导入、篡改检测、大小写冲突、NFC、链接重写幂等、doctor、rollback、CLI）。

通过项数不符或有失败：把 `./tmp/vcsop-test.log` 中 `✖` 的测试名与堆栈贴给我。

## 2. 迁移工具手工验证（R-MIG-01 到 R-MIG-10，约 15 分钟）

命令统一使用 `node scripts/vcsop-data.js`（零依赖，无需 npm 安装）。`$WORK` 指一个空的测试目标目录，例如 `./tmp/mig-work`。

| 编号 | 操作 | 预期 | 结果 |
|---|---|---|---|
| R-MIG-01 | `node scripts/vcsop-data.js export --work-dir . --out ./tmp/b-export.zip` | 生成 zip；输出 todo/模板/historylog 数量；包版本 2 | |
| R-MIG-02 | `unzip -l ./tmp/b-export.zip \| grep -E '\.bak\|DS_Store'` | **无输出**（默认不带备份与 .DS_Store）；加 `--with-backups` 再导出才有 `.bak` | |
| R-MIG-03 | `node scripts/vcsop-data.js verify ./tmp/b-export.zip`；再用 `node -e` 改一个字节后 verify | 正常包“校验通过”；篡改后“校验失败”且退出码 1 | |
| R-MIG-04 | `node scripts/vcsop-data.js import ./tmp/b-export.zip --target ./tmp/mig-work --dry-run`，再不带 `--dry-run` | dry-run 不写文件；正式导入“写入 N 个文件、校验通过”；`diff -r ./todo ./tmp/mig-work/todo` 无差异（链接重写后的文件除外） | |
| R-MIG-05 | 在非空目标（已有 `todo/A.md`）上 import 不带 `--merge`，再加 `--merge` | 第一次报错 `target is not empty`（退出码 2）；第二次生成 `.migrate-backup-<时间戳>/`，目标同名文件保留并在冲突中记录 | |
| R-MIG-06 | 导入后 `grep -R "AITaskJournal::" ./tmp/mig-work/todo` 与 `grep -R '"file"' ./tmp/mig-work/prompt/promptTemplateLibrary.json` | journal 行为 `[[prompt/.historylog/x.md]]`（无 `../`）；库 file 为 `prompt/template/...md`（无 `./`）；正文中的 `[[../...]]` 不变 | |
| R-MIG-07 | 重复执行一次 import（目标非空） | 链接重写幂等（再次导入不产生二次改写；无 `prompt/prompt/` 之类路径） | |
| R-MIG-08 | `node scripts/vcsop-data.js doctor --work-dir ./tmp/mig-work` | 输出各检查项；正常数据“体检通过”；在 `todo/` 手工造一个失效引用（指向不存在的 `.historylog` 文件）后，体检报 `dangling-link`，退出码 1 | |
| R-MIG-09 | 用报告里的 rollback 命令：`node scripts/vcsop-data.js rollback --backup ./tmp/mig-work/.migrate-backup-<ts> --target ./tmp/mig-work` | 导入前的文件被还原；导入后的文件移到 `.migrate-failed-<ts>/`；无文件丢失 | |
| R-MIG-10 | `MD2MIND_WORK_DIR=$PWD/tmp/mig-work node server.js` 后浏览器打开 `http://localhost:5501`，加载 A.md，打开 Prompt → Optimization，查看 journal 引用链接 | 文件可加载；journal 链接可点击打开（`prompt/.historylog/` 相对路径）；Builder 能读取模板（不再出现 `{"error":"Invalid file name"}`） | |

补充说明：
- 报告默认写 `./tmp/migrate-report-<ts>.json`（`--report` 可指定），含总数、写入数、冲突、重命名、链接重写、悬空链接、耗时与 rollback 命令。
- `--no-links` 可关闭链接重写（仅用于排错对比）。
- 若 import 中途失败：staging 阶段失败不会替换目标；若进入替换阶段，用报告中的 rollback 命令恢复。
- 迁移工具不会迁移 `localStorage` 中的暂存与设置（1B 已确认），新机器上需重新设置。

## 3. 性能与缓存验证（R-PERF-01 到 R-PERF-06，约 15 分钟）

先 `node server.js`，浏览器打开 `http://localhost:5501`（不要用 127.0.0.1），DevTools → Network。

| 编号 | 操作 | 预期 | 结果 |
|---|---|---|---|
| R-PERF-01 | 首屏加载 Network 列表 | 不包含 `table-viewer.html`、`prompt-optimization.html`、`prompt-historylog.html`、`prompt-library.html`（懒加载）；打开 Table 视图 / Prompt 后才会加载对应页面，再次打开不重复请求 | |
| R-PERF-02 | 打开 Prompt → Optimization → 切 HistoryLog → 切 Library → 切回 Optimization | 三个 iframe 各自首次加载；切回 Optimization 时模板库重新加载（RELOAD_TEMPLATES），在 Library 取消收藏后切回 Optimization，“常用模板”立即消失（消息链不变） | |
| R-PERF-03 | 选中节点后点 Prompt（Optimization 为默认 Tab） | 节点数据发送正常；Builder-md / Builder-json 生成文件，journal 引用追加到节点（`SELECTED_NODES_DATA`、`REQUEST_NODES`、`UPDATE_JOURNAL` 均正常） | |
| R-PERF-04 | 刷新页面，再点一次 Table 视图；看 `main.css`、`index.html` 响应头 | 响应带 `ETag`、`Last-Modified`；第二次请求 `304 Not Modified`（Size 显示 0 B）；`Cache-Control: no-cache` | |
| R-PERF-05 | 终端执行 `curl -sI -H 'Accept-Encoding: gzip' http://localhost:5501/styles/main.css`（或浏览器 Network 看 Request Headers） | `Content-Encoding: gzip`、`Vary: Accept-Encoding`；`curl -s http://localhost:5501/api/todo/files` 不带 gzip（API 不变） | |
| R-PERF-06 | 按第 4 节下载 Tabulator 到 `assets/vendor/` 后，断网（或 Network 显示无 unpkg 请求）打开 Table 视图 | 表格正常；**未下载 vendor 时此项标“跳过”**（自动回退 CDN，需要网络） | |

索引缓存（B3）补充观察（可选，不做自动化）：`/api/todo/files` 只在目录 mtime 变化或 1 秒 TTL 到期时重建；保存文件后列表立即刷新；historylog 搜索只读 mtime 变化的文件，写入后立即反映新内容（对应自动测试 B3 两项）。

## 4. Tabulator 本地化（B5，需用户手动下载，约 1 分钟）

本机（Windows 工作目录）无法下载二进制/大文本，需在 Mac 上执行：

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
mkdir -p assets/vendor
curl -L https://unpkg.com/tabulator-tables@5.5.2/dist/js/tabulator.min.js -o assets/vendor/tabulator.min.js
curl -L https://unpkg.com/tabulator-tables@5.5.2/dist/css/tabulator.min.css -o assets/vendor/tabulator.min.css
ls -l assets/vendor/
```

- 版本固定 **5.5.2**，与 `table-viewer.html` 的 CDN 回退一致，不要升级。
- 下载后 `npm run build:vscode` / `npm run build:obsidian` 会把 `assets/vendor/` 一起打包（已在 `.vscodeignore` 默认包含，无需额外配置）。
- 下载失败或不下载均可：页面回退到 CDN，功能可用（需网络）。

## 5. 平台验证（R-PLT-01、R-PLT-02）

| 编号 | 操作 | 预期 | 结果 |
|---|---|---|---|
| R-PLT-01 | 三种方式各打开一次：独立 `node server.js`；VS Code 插件（Activity Bar）；Obsidian 插件（Ribbon） | 页面正常、Table 视图与 Prompt 三页可打开、保存正常；Console 无本项目报错（Zotero 等扩展报错属噪音，可忽略） | |
| R-PLT-02 | 先启动一个实例，再启动第二个（独立 `node server.js` 或另一 Vault） | 第二个提示“端口 5501 已被占用，请关闭另一个 VibeCodingSOP 实例”（1B 已确认的限制） | |

## 6. B6 节点同步与 TodoList 验证（R-SYNC-01 到 R-SYNC-14，约 20 分钟）

方案与根因见[节点同步问题分析与修复方案](./VCSOP-节点同步问题分析与修复方案.md)。B6 只改 index.html 与 styles/main.css，不改 server.js、迁移工具、测试文件；npm test 仍预期 37 项。

启动服务后，按以下顺序验证，把结果填写到最后一列：

| 编号 | 操作 | 预期 | 结果 |
|---|---|---|---|
| R-SYNC-01 | 元数据框第一行、代码块行、正文行分别连续输入 20 个字符 | 光标不跳行、无丢字；首行修改同步标题、画布、Title 输入框 | |
| R-SYNC-02 | 画布双击改标题（中文/空格），点别处失焦 | 元数据、Title 输入框、MD 面板一致；回车只结束编辑，不加兄弟节点 | |
| R-SYNC-03 | 画布 Type R→P→F | 元数据前缀随之 requirement→prompt→feature；右侧 Type 高亮一致；保存后重开一致 | |
| R-SYNC-04 | 画布改 Priority/Status/Mainline | 右侧按钮立即高亮；节点底色/边框一致；TodoList 当前 tab 立即反映 | |
| R-SYNC-05 | Module 输入框连续输入 10 个字符 | 不丢字；元数据 Module 行与输入框一致；子节点继承不变 | |
| R-SYNC-06 | 元数据框改 Status/Priority/Module/首行标题 | 右侧按钮、画布、MD 面板同步；Type 变化后旧前缀行也不回退 | |
| R-SYNC-07 | 连续切换 3 个节点，在 A 输入框编辑后直接点击 B（不先失焦） | B 不被 A 的旧文本覆盖；A 的编辑写回 A；ownerId 生效 | |
| R-SYNC-08 | 编辑后刷新浏览器再打开文件；保存成功后重新打开 | 草稿在打开时合并；真实保存成功后暂存清理，不重复提示未保存，不被旧草稿覆盖 | |
| R-SYNC-09 | TodoList 主线/进行中/超时；在画布改 Status/Priority/标题/Module | 当前 tab 自动刷新，无需来回切换 | |
| R-SYNC-10 | 选择 5 种排序、状态/优先级/主线/Module 筛选；切 tab | 排序正确、空组消失、设置保留；搜索 tab 不显示排序/筛选；超时 tab 默认按逾期天数 | |
| R-SYNC-11 | 保存后检查文件；Ctrl+Z / Ctrl+Y | 文件与画布一致；撤销/重做后面板、元数据、TodoList 一致 | |
| R-SYNC-12 | MD 面板手动编辑 → 暂存 → 保存；节点信息弹窗/暂存按钮 | 不把旧文本回灌画布；元数据前缀与字段一致；Console 无本项目报错 | |
| R-SYNC-13 | 画布双击节点标题，在标题末尾输入中文、英文并测试中文输入法；随后失焦、再双击修改 | 光标始终在输入位置，中文输入法可连续输入，不被移动到行首；右侧 Title、节点元数据第一行同步；回车只结束编辑 | |
| R-SYNC-14 | 再做 R-SYNC-01、R-SYNC-06：在节点元数据第一行连续修改标题，连续切换节点后编辑 | 元数据第一行标题编辑仍然正常，光标不跳行、不串节点；画布标题同步，B6 功能不回退 | |

B6 排序默认规则：主线/进行中按优先级 5→1，同级按 Created 早→晚；超时按逾期天数从多到少。筛选栏在三个列表 tab 顶部；搜索 tab 不显示。

## 7. 已知限制

- **本机无 Node**：所有 B 阶段代码未在 Mac 上运行验证；自动测试结果以第 1 节为准。
- **迁移工具只支持 v2 包**（`vcsop-package` v2）：不做旧格式转换（Q6B）。当前数据是旧格式，但迁移工具把它当作“待迁移的 Markdown 文件”处理（doctor 与链接重写均兼容）。
- **localStorage 暂存与设置不随包导出**（1B 已确认）。
- 迁移工具采用 store-only zip（不压缩）；大文件包体积约等于数据体积，当前数据量远小于 1 MB。
- import 的 `--merge` 遇到同名文件**保留目标文件**并记录冲突，不覆盖；如需要目标以包为准，请导入到空目录再手动替换。
- Windows 文件名大小写不敏感，大小写冲突改名规则（`<名>-1.<ext>`）在 Mac 与 Windows 行为一致；NFC 规范化对含组合字符的中文/韩文文件名生效。
- B6 的 MD 面板仍以画布导出为准：节点编辑刷新 MD 编辑器时会覆盖用户手动编辑的未保存 MD 文本（沿用原设计）。需要保留手动编辑时，先暂存/保存，或在 MD 面板完成编辑。
- Builder 追加 journal 时，如果用户正在编辑同一节点元数据 textarea，聚焦 textarea 不回写；下次失焦会以 textarea 内容覆盖本次 journal 追加。验证时先退出编辑再点 Builder。
- 本机（Windows SMB）无 Node，B6 未做 JS 语法检查、未运行自动测试或浏览器验证。

## 8. 反馈模板（请复制填写）

```text
1. 自动测试：通过 __ / 失败 __（失败项：____，贴 ./tmp/vcsop-test.log 相关段落）
2. node --check：通过 / 报错（贴报错行）
3. R-MIG-01~10：__ 通过 / __ 失败（失败编号与命令输出）
4. R-PERF-01~06：__ 通过 / __ 失败 / R-PERF-06 跳过
5. R-PLT-01~02：通过 / 失败
6. Console 报错（仅本项目文件，Zotero 等扩展噪音可忽略）：
7. 其它发现（截图/描述）：
8. R-SYNC-01~14：__ 通过 / __ 失败（失败编号与操作、截图/Console 报错；13 为画布标题光标，14 为元数据标题回归）
```
