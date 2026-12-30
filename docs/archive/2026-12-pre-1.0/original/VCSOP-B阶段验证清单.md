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

### 1.1 首次自动测试失败修复（2026-12-17）

首次结果为 **31 项通过、6 项失败**；已修复，尚未在 Mac 复测，不能按旧日志或“预期 37”当作已通过。完整根因、修改文件和复测命令见 [B 阶段自动测试修复记录](./VCSOP-B%E9%98%B6%E6%AE%B5%E8%87%AA%E5%8A%A8%E6%B5%8B%E8%AF%95%E4%BF%AE%E5%A4%8D%E8%AE%B0%E5%BD%95.md)。

| 失败位置 | 处理 |
| --- | --- |
| server.test.js:285，gzip/Vary | 测试错误地要求 Vary 含 gzip；标准值是 `Accept-Encoding`，改测试断言，服务器不改 |
| vcsop-data.test.js:268，空目标导入后 doctor | orphan-template 是正常 warn，doctor 的 ok 改为仅无 error |
| vcsop-data.test.js:293，merge 冲突路径 | 报告路径改为 `todo/A.md` 等相对工作目录路径，冲突集合同步 |
| vcsop-data.test.js:313，大小写改名后校验 | 校验使用原路径→改名后路径映射，manifest/sha256 不改 |
| vcsop-data.test.js:338，正常目录 doctor | 同 doctor 语义修复，warn/info 不失败 |
| vcsop-data.test.js:366，CLI doctor | 正常数据退出 0；有 error 退出 1；警告单独计数 |

本次只改 `scripts/vcsop-data.js` 与 `test/server.test.js` 一处断言，不改 B6.1 的 index.html/styles/main.css，也不改用户 todo/prompt。悬空 journal/模板引用仍为 error，R-MIG-08 的失效引用退出码 1 保持不变。

## 2. 迁移工具手工验证（R-MIG-01 到 R-MIG-10，约 15 分钟）

命令统一使用 `node scripts/vcsop-data.js`（零依赖，无需 npm 安装）。`$WORK` 指一个空的测试目标目录，例如 `./tmp/mig-work`。

| 编号 | 操作 | 预期 | 结果 |
| --- | --- | --- | --- |
| R-MIG-01 | `node scripts/vcsop-data.js export --work-dir . --out ./tmp/b-export.zip` | 生成 zip；输出 todo/模板/historylog 数量；包版本 2 | 导出完成：/Users/ed/Documents/edwin/Paucode/VibeCodingSOP/tmp/b-export.zip<br>文件数：38，大小：136692 字节，包版本：2   <br>todo：16，模板：5，historylog：15 |
| R-MIG-02 | `unzip -l ./tmp/b-export.zip \| grep -E '\.bak\|DS_Store'` | **无输出**（默认不带备份与 .DS_Store）；加 `--with-backups` 再导出才有 `.bak` |  |
| R-MIG-03 | `node scripts/vcsop-data.js verify ./tmp/b-export.zip`；再用 `node -e` 改一个字节后 verify | 正常包“校验通过”；篡改后“校验失败”且退出码 1 | 校验通过：38 个文件，包版本 2 |
| R-MIG-04 | `node scripts/vcsop-data.js import ./tmp/b-export.zip --target ./tmp/mig-work --dry-run`，再不带 `--dry-run` | dry-run 不写文件；正式导入“写入 N 个文件、校验通过”；`diff -r ./todo ./tmp/mig-work/todo` 无差异（链接重写后的文件除外） | (base) ed@edbook VibeCodingSOP % node scripts/vcsop-data.js import ./tmp/b-export.zip --target ./tmp/mig-work --dry-run<br>dry-run：将导入 38 个文件到 /Users/ed/Documents/edwin/Paucode/VibeCodingSOP/tmp/mig-work   <br>(base) ed@edbook VibeCodingSOP % node scripts/vcsop-data.js import ./tmp/b-export.zip --target ./tmp/mig-work   <br>导入完成：写入 38 个文件，用时 29 ms   <br>校验：通过   <br>重写链接的文件 2 个   <br>报告：/Users/ed/Documents/edwin/Paucode/VibeCodingSOP/tmp/migrate-report-20261217-105050.json |
| R-MIG-05 | 在非空目标（已有 `todo/A.md`）上 import 不带 `--merge`，再加 `--merge` | 第一次报错 `target is not empty`（退出码 2）；第二次生成 `.migrate-backup-<时间戳>/`，目标同名文件保留并在冲突中记录 |  |
| R-MIG-06 | 导入后 `grep -R "AITaskJournal::" ./tmp/mig-work/todo` 与 `grep -R '"file"' ./tmp/mig-work/prompt/promptTemplateLibrary.json` | journal 行为 `[[prompt/.historylog/x.md]]`（无 `../`）；库 file 为 `prompt/template/...md`（无 `./`）；正文中的 `[[../...]]` 不变 |  |
| R-MIG-07 | 重复执行一次 import（目标非空） | 链接重写幂等（再次导入不产生二次改写；无 `prompt/prompt/` 之类路径） |  |
| R-MIG-08 | `node scripts/vcsop-data.js doctor --work-dir ./tmp/mig-work` | 输出各检查项；正常数据“体检通过”（可带 orphan-template 警告）；在 `todo/` 手工造一个失效引用（指向不存在的 `.historylog` 文件）后，体检报 `dangling-link`，退出码 1 | prompt/template/test.md orphan-template 模板文件未被模板库引用<br>体检通过（1 条警告） |
| R-MIG-09 | 用报告里的 rollback 命令：`node scripts/vcsop-data.js rollback --backup ./tmp/mig-merge-target/.migrate-backup-<ts> --target ./tmp/mig-work` | 导入前的文件被还原；导入后的文件移到 `.migrate-failed-<ts>/`；无文件丢失 | 回滚：todo 回滚前的文件已移到：/Users/ed/Documents/edwin/Paucode/VibeCodingSOP/tmp/mig-work/.migrate-failed-20261217-111208 |
| R-MIG-10 | `MD2MIND_WORK_DIR=$PWD/tmp/mig-work node server.js` 后浏览器打开 `http://localhost:5501`，加载 A.md，打开 Prompt → Optimization，查看 journal 引用链接 | 文件可加载；journal 链接可点击打开（`prompt/.historylog/` 相对路径）；Builder 能读取模板（不再出现 `{"error":"Invalid file name"}`） |  |

补充说明：

- 报告默认写 `./tmp/migrate-report-<ts>.json`（`--report` 可指定），含总数、写入数、冲突、重命名、链接重写、悬空链接、耗时与 rollback 命令。

- `--no-links` 可关闭链接重写（仅用于排错对比）。

- 若 import 中途失败：staging 阶段失败不会替换目标；若进入替换阶段，用报告中的 rollback 命令恢复。

- 迁移工具不会迁移 `localStorage` 中的暂存与设置（1B 已确认），新机器上需重新设置。

## 3. 性能与缓存验证（R-PERF-01 到 R-PERF-06，约 15 分钟）

先 `node server.js`，浏览器打开 `http://localhost:5501`（不要用 127.0.0.1），DevTools → Network。

| 编号 | 操作 | 预期 | 结果 |
| --- | --- | --- | --- |
| R-PERF-01 | 首屏加载 Network 列表 | 不包含 `table-viewer.html`、`prompt-optimization.html`、`prompt-historylog.html`、`prompt-library.html`（懒加载）；打开 Table 视图 / Prompt 后才会加载对应页面，再次打开不重复请求 |  |
| R-PERF-02 | 打开 Prompt → Optimization → 切 HistoryLog → 切 Library → 切回 Optimization | 三个 iframe 各自首次加载；切回 Optimization 时模板库重新加载（RELOAD_TEMPLATES），在 Library 取消收藏后切回 Optimization，“常用模板”立即消失（消息链不变） |  |
| R-PERF-03 | 选中节点后点 Prompt（Optimization 为默认 Tab） | 节点数据发送正常；Builder-md / Builder-json 生成文件，journal 引用追加到节点（`SELECTED_NODES_DATA`、`REQUEST_NODES`、`UPDATE_JOURNAL` 均正常） |  |
| R-PERF-04 | 刷新页面，再点一次 Table 视图；看 `main.css`、`index.html` 响应头 | 响应带 `ETag`、`Last-Modified`；第二次请求 `304 Not Modified`（Size 显示 0 B）；`Cache-Control: no-cache` |  |
| R-PERF-05 | 终端执行 `curl -sI -H 'Accept-Encoding: gzip' http://localhost:5501/styles/main.css`（或浏览器 Network 看 Request Headers） | `Content-Encoding: gzip`、`Vary: Accept-Encoding`；`curl -s http://localhost:5501/api/todo/files` 不带 gzip（API 不变） |  |
| R-PERF-06 | 按第 4 节下载 Tabulator 到 `assets/vendor/` 后，断网（或 Network 显示无 unpkg 请求）打开 Table 视图 | 表格正常；**未下载 vendor 时此项标“跳过”**（自动回退 CDN，需要网络） |  |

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
| --- | --- | --- | --- |
| R-PLT-01 | 三种方式各打开一次：独立 `node server.js`；VS Code 插件（Activity Bar）；Obsidian 插件（Ribbon） | 页面正常、Table 视图与 Prompt 三页可打开、保存正常；Console 无本项目报错（Zotero 等扩展报错属噪音，可忽略） |  |
| R-PLT-02 | 先启动一个实例，再启动第二个（独立 `node server.js` 或另一 Vault） | 第二个提示“端口 5501 已被占用，请关闭另一个 VibeCodingSOP 实例”（1B 已确认的限制） |  |

## 6. B6 节点同步与 TodoList 验证（R-SYNC-01 到 R-SYNC-14，约 20 分钟）

方案与根因见[节点同步问题分析与修复方案](./VCSOP-%E8%8A%82%E7%82%B9%E5%90%8C%E6%AD%A5%E9%97%AE%E9%A2%98%E5%88%86%E6%9E%90%E4%B8%8E%E4%BF%AE%E5%A4%8D%E6%96%B9%E6%A1%88.md)。B6/B6.1 只改 index.html 与 styles/main.css；本次自动测试修复另改迁移脚本与测试文件一处断言，不改 server.js，详见 [测试修复记录](./VCSOP-B%E9%98%B6%E6%AE%B5%E8%87%AA%E5%8A%A8%E6%B5%8B%E8%AF%95%E4%BF%AE%E5%A4%8D%E8%AE%B0%E5%BD%95.md)。先重新执行第 1 节测试，再开始浏览器验证。

启动服务后，按以下顺序验证，把结果填写到最后一列：

| 编号 | 操作 | 预期 | 结果 |
| --- | --- | --- | --- |
| R-SYNC-01 | 元数据框第一行、代码块行、正文行分别连续输入 20 个字符 | 光标不跳行、无丢字；首行修改同步标题、画布、Title 输入框 |  |
| R-SYNC-02 | 画布双击改标题（中文/空格），点别处失焦 | 元数据、Title 输入框、MD 面板一致；回车只结束编辑，不加兄弟节点 |  |
| R-SYNC-03 | 画布 Type R→P→F | 元数据前缀随之 requirement→prompt→feature；右侧 Type 高亮一致；保存后重开一致 |  |
| R-SYNC-04 | 画布改 Priority/Status/Mainline | 右侧按钮立即高亮；节点底色/边框一致；TodoList 当前 tab 立即反映 |  |
| R-SYNC-05 | Module 输入框连续输入 10 个字符 | 不丢字；元数据 Module 行与输入框一致；子节点继承不变 |  |
| R-SYNC-06 | 元数据框改 Status/Priority/Module/首行标题 | 右侧按钮、画布、MD 面板同步；Type 变化后旧前缀行也不回退 |  |
| R-SYNC-07 | 连续切换 3 个节点，在 A 输入框编辑后直接点击 B（不先失焦） | B 不被 A 的旧文本覆盖；A 的编辑写回 A；ownerId 生效 |  |
| R-SYNC-08 | 编辑后刷新浏览器再打开文件；保存成功后重新打开 | 草稿在打开时合并；真实保存成功后暂存清理，不重复提示未保存，不被旧草稿覆盖 |  |
| R-SYNC-09 | TodoList 主线/进行中/超时；在画布改 Status/Priority/标题/Module | 当前 tab 自动刷新，无需来回切换 |  |
| R-SYNC-10 | 选择 5 种排序、状态/优先级/主线/Module 筛选；切 tab | 排序正确、空组消失、设置保留；搜索 tab 不显示排序/筛选；超时 tab 默认按逾期天数 |  |
| R-SYNC-11 | 保存后检查文件；Ctrl+Z / Ctrl+Y | 文件与画布一致；撤销/重做后面板、元数据、TodoList 一致 |  |
| R-SYNC-12 | MD 面板手动编辑 → 暂存 → 保存；节点信息弹窗/暂存按钮 | 不把旧文本回灌画布；元数据前缀与字段一致；Console 无本项目报错 |  |
| R-SYNC-13 | 画布双击节点标题，在标题末尾输入中文、英文并测试中文输入法；随后失焦、再双击修改 | 光标始终在输入位置，中文输入法可连续输入，不被移动到行首；右侧 Title、节点元数据第一行同步；回车只结束编辑 |  |
| R-SYNC-14 | 再做 R-SYNC-01、R-SYNC-06：在节点元数据第一行连续修改标题，连续切换节点后编辑 | 元数据第一行标题编辑仍然正常，光标不跳行、不串节点；画布标题同步，B6 功能不回退 |  |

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

```
1. 自动测试：通过 __ / 失败 __（失败项：____，贴 ./tmp/vcsop-test.log 相关段落）
2. node --check：通过 / 报错（贴报错行）
3. R-MIG-01~10：__ 通过 / __ 失败（失败编号与命令输出）
4. R-PERF-01~06：__ 通过 / __ 失败 / R-PERF-06 跳过
5. R-PLT-01~02：通过 / 失败
6. Console 报错（仅本项目文件，Zotero 等扩展噪音可忽略）：
7. 其它发现（截图/描述）：
8. R-SYNC-01~14：__ 通过 / __ 失败（失败编号与操作、截图/Console 报错；13 为画布标题光标，14 为元数据标题回归）
```

## R-MIG-05 操作补充（直接复制执行）

本节补充第 2 节 R-MIG-05。这里使用独立的最小测试包，确保源包和目标都有 `A.md`，从而能稳定验证同名冲突。**不要将 `--target` 指向当前项目的 `todo/` 或 `prompt/`**；完整项目数据的迁移已在 R-MIG-04 验证，这一步只测合并冲突。

### 1. 建立测试源、非空目标和测试包

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
mkdir -p ./tmp

# 仅操作专用测试目录
rm -rf ./tmp/mig-merge-src ./tmp/mig-merge-target ./tmp/mig-merge-source.zip
mkdir -p ./tmp/mig-merge-src/todo ./tmp/mig-merge-target/todo

# 源包：两个文件
printf 'source-A\n' > ./tmp/mig-merge-src/todo/A.md
printf 'source-B\n' > ./tmp/mig-merge-src/todo/B.md

# 非空目标：已有 A.md，内容故意与源不同
printf 'target-A\n' > ./tmp/mig-merge-target/todo/A.md

node scripts/vcsop-data.js export \
  --work-dir ./tmp/mig-merge-src \
  --out ./tmp/mig-merge-source.zip
```

预期输出包含：文件数 2、todo 2、包版本 2。

### 2. 先测：非空目标、不带 --merge

```bash
node scripts/vcsop-data.js import \
  ./tmp/mig-merge-source.zip \
  --target ./tmp/mig-merge-target
echo "exit: $?"
```

预期输出包含：

```
错误：target is not empty: .../tmp/mig-merge-target (use --merge)
exit: 2
```

这一步应只报错，不写文件；目标 `A.md` 仍为 `target-A`，也不应生成导入备份。

### 3. 再测：同一目标、同一包，加 --merge

```bash
node scripts/vcsop-data.js import \
  ./tmp/mig-merge-source.zip \
  --target ./tmp/mig-merge-target \
  --merge \
  --report ./tmp/mig-merge-report.json
echo "exit: $?"
```

预期输出包含：`导入完成：写入 1 个文件`、`校验：通过`、`冲突（保留目标文件）1 个`、`exit: 0`。

### 4. 核对文件、备份和报告

```bash
printf 'A.md: '
cat ./tmp/mig-merge-target/todo/A.md
printf 'B.md: '
cat ./tmp/mig-merge-target/todo/B.md

ls -d ./tmp/mig-merge-target/.migrate-backup-*

BACKUP=$(ls -d ./tmp/mig-merge-target/.migrate-backup-* | head -1)
printf '备份里的 A.md: '
cat "$BACKUP/todo/A.md"

grep -n -A3 '"conflicts"' ./tmp/mig-merge-report.json
```

| 检查对象 | 正确结果 |
| --- | --- |
| `target/todo/A.md` | `target-A`：冲突保留目标，不覆盖 |
| `target/todo/B.md` | `source-B`：新文件正常导入 |
| `target/.migrate-backup-<时间戳>/todo/A.md` | `target-A`：导入前文件已备份 |
| 报告 `filesTotal` / `written` | `2` / `1`：源包两个文件，一个因冲突未写入 |
| 报告 `conflicts` | 包含 `"path": "todo/A.md"` 与 `"reason": "target file exists (kept target)"` |
| 报告 `verify.ok` | `true`；若为 `false`，把报告与终端日志一起反馈 |

R-MIG-05 到这里即可填写“通过”。本节只建立备份用于核对，不执行回滚；R-MIG-09 的回滚演练使用完整 `mig-work` 导入，按原命令另行执行。


## B 阶段补充回归：Prompt 常用标签（R-PROMPT-01～05）

本节为 2026-12-17 新增缺陷修复的回归项，不改变原有 B 阶段条目或已有验证结果。修复与备份命令详见 [常用标签同步修复记录](./VCSOP-Prompt常用标签同步修复.md)。

统一规则：常用模板 = 标签含“常用”**或**收藏开启；只统计生效模板。Library 的常用统计/置顶、Optimization 的常用区/“仅常用”筛选使用同一判断。不自动修改标签或收藏数据。

- [ ] **R-PROMPT-01 标签增加**：备份库；编辑一个原本不常用、收藏关闭的模板，增加“常用”标签并保存；切回 Optimization，应出现在常用区，常用计数 +1，Library 顶部/工具栏计数一致。
- [ ] **R-PROMPT-02 标签删除**：同一模板删除“常用”标签，确认收藏关闭，保存；切回后应消失，计数 -1，已选模板顺序不变。若收藏仍开启而保留，是“标签或收藏任一满足”的规则，不是失败。
- [ ] **R-PROMPT-03 收藏入口**：无“常用”标签的模板开启收藏，应出现在常用区；关闭收藏，应移除。标签与收藏字段不被自动互相改写。
- [ ] **R-PROMPT-04 筛选/已选/Builder**：勾选“仅常用”包含标签常用与收藏两类模板；类型/标签/搜索组合仍可用；常用区勾选不产生重复已选项，Builder-md/Builder-json 无回退。
- [ ] **R-PROMPT-05 重开/重启**：保存后关闭 Prompt 再打开，状态保持；停止并重启 `node server.js` 后再打开，规则仍保持；库 JSON 的 tags 已保存，favorite 未被本修复擅自修改。

代码是静态 HTML/JS，独立浏览器模式需强制刷新加载新文件，**不用重启服务才能修复**；插件模式需重新加载窗口/插件，安装的发行包需要重建安装。若失败，请反馈模板 ID、tags、favorite、操作前后截图及本项目 Console 错误；临时日志仍只写项目根目录 `./tmp/`。

```text
R-PROMPT-01～05：__ 通过 / __ 失败
失败编号、模板 ID、tags、favorite：
截图/Console：
平台、是否重新加载页面：
```

## 平台验证补充：Obsidian 服务控制（R-PLT-03～07，2026-12-17）

本次按用户确认的 A 方案实施：原生设置页（左下角设置 → 社区插件选项 → VibeCodingSOP）显示服务状态、端口、工作目录，提供打开/启动/停止/重启、地址复制和失败重试。关闭视图不停服务；停止/重启前需确认并先保存/暂存。无新增 npm 依赖。详细安装命令、风险与反馈模板见 [Obsidian 服务控制方案与实现记录](./VCSOP-Obsidian服务控制方案.md)。

**状态：代码已改，尚未 Mac 验证。** 此处不改原有 R-PLT-01/02 结果；这两项补充检查 Obsidian 设置状态正确，以及第二实例占用端口时仍可打开设置。原清单中的 Console/Table/Prompt/保存检查仍须执行。

### 加载新代码

先执行 `node --check obsidian/main.js`，再运行 `npm run build:obsidian`。安装到 Vault 的真实插件目录后，在 Obsidian 中重新加载插件；**重开 iframe 不足以加载新的 main.js**。安装前备份 Vault 数据，不要直接使用 `/path/to/...` 占位路径。重载瞬间可能出现短暂端口占用，等旧服务关闭后点重试，不能据此认定失败。

### 验证项

- [ ] **R-PLT-03 状态与停止**：服务运行中应显示端口 5501、真实工作目录和地址复制；点停止确认后进入“停止中”，关闭完成才显示“已停止”。等停止完成再执行 `curl -sS --max-time 2 http://localhost:5501/api/todo/files; echo "exit: $?"`，应连接拒绝（exit 非 0，通常 7）。正常停止不应超过 5 秒仍无反馈；若超时，页面会显示原因和二次确认的“强制停止”，记录实际耗时及是否触发。
- [ ] **R-PLT-04 启动/重启/关闭视图**：启动/重启后服务恢复，iframe 重新加载，Table/Prompt 页面仍可用；服务关闭时视图显示停止卡片而非无说明错误页。关闭视图后 curl 仍成功，说明后台服务未停；回设置可正常停止。
- [ ] **R-PLT-05 目录切换**：dataDir 保存后显示需重启提示；点重启后 `/api/config` 的 `workDir` 指向新目录，旧目录未删除，已有模板不被覆盖。**dataDir 相对 Vault，不是相对项目根**：如 Vault 与项目根不同，先确认可用测试路径，不要自行在真实数据目录切换或使用系统 `/tmp`；此情况该项暂标“待确认测试位置”。测试后恢复原 dataDir。
- [ ] **R-PLT-06 端口冲突与失败恢复**：第一个实例/VSCode 服务保持运行，再打开另一个 Obsidian 实例：第二个应显示“端口 5501 已被占用”且设置页仍可用；第一个服务不受影响。手动停止第一个占用者后，第二个点重试可启动。插件不得自动结束其他进程。
- [ ] **R-PLT-07 重载/卸载清理**：重复关闭/启用插件或重载 2～3 次；关闭设置页再打开，状态订阅应正确。无本项目未处理 Console 异常；正常应只有一个自有服务监听端口，关闭视图不留下重复启动。可选 `lsof -nP -iTCP:5501 -sTCP:LISTEN` 查看监听者，不自动 kill。

本项只测试服务控制，不使用真实数据做迁移、不测试中断活动写入。停止/重启可能丢画布中未保存的内存修改，先保存/暂存；暂存与数据目录持久化仍按既有规则。所有命令日志、备份与临时产物写项目根 `./tmp/`，不写系统 `/tmp`。

```text
R-PLT-03 停止/状态：通过 / 失败
R-PLT-04 启动/重启/关闭视图：通过 / 失败
R-PLT-05 目录切换：通过 / 失败 / 待确认测试位置
R-PLT-06 端口冲突与失败重试：通过 / 失败
R-PLT-07 重载/卸载清理：通过 / 失败
R-PLT-08 安装完整性/错误状态：通过 / 失败
Obsidian 版本、平台、实际 Vault/插件路径：
失败步骤、Console、截图：
正常停止耗时；是否触发过强制停止：
```

## 启动异常补充：空对象清理与安装完整性（R-PLT-08，2026-12-17 实机反馈）

实机报错为 `Cannot read properties of null (reading 'removeListener')`，视图停在“正在启动服务”。已定位：服务实例未创建时，启动 catch 的两个 null 值满足相等条件，进入清理分支后调用 `instance.removeListener()`；该 TypeError 发生在状态设为 error 之前，Promise 清理后状态仍为 starting。源码已加实例非空保护，并补充缺失 `server.js` 的安装提示。

**状态：已修改，尚未 Mac 验证。** 最初触发启动错误的具体原因仍未知；不能仅凭此报错断言是安装缺文件。请先按实现记录 7.1 节重新构建、备份并复制完整插件目录，再重载插件；不要只复制 main.js/styles.css。先确认 `release/vibecodingsop/server.js` 与真实安装目录的 `server.js` 都存在。

- [ ] **R-PLT-08 安装完整性/错误状态**：执行 `node --check obsidian/main.js`、`npm run build:obsidian`，检查构建与安装目录都含 `server.js`、HTML 页面、manifest、assets/styles/js/prompt；完整复制后重载插件。成功应进入运行中，打开页面可用。
- [ ] **R-PLT-08 失败恢复补充**：仅在可丢弃的测试插件目录中，先备份再临时让 server.js 不可用，重载应显示包含实际文件路径的明确原因与“重试启动”，不能出现 null.removeListener，也不能永久停在启动中；恢复文件后重载可启动。**不要对真实使用的插件目录做删除/改名测试**；未做此项时标“未执行”，不能当成通过。
- [ ] **R-PLT-08 重启后关闭标记**：完成一次正常停止 → 启动，再完成 R-PLT-04 的视图与请求验证；记录状态与 Console。正常停止不应残留上一轮状态；此实现重置新实例的终态标记，未进行故障注入时不能声称已模拟意外关闭。

验证失败时反馈：实际启动错误全文、插件路径、`ls -l "$PLUGIN_DIR/server.js"`、构建日志、状态截图与 Console。日志仍只写项目根 `./tmp/`；不写系统 `/tmp`，不改真实 Vault 数据，不新增依赖。原始 R-PLT-03～07 与反馈项保留，完成 Mac 复测后再更新结果。

## Obsidian require 兼容补充（R-PLT-09，2026-12-17 实机反馈）

用户在空对象保护修复后重试，实际错误为 `require.resolve is not a function`；构建日志与安装目录确认 server.js 存在，因此已排除“缺少 server.js”这一猜测。源码已改为 `startServer(port, workDir)` 显式指定目录，移除两个插件的 require.resolve/cache 操作；模块加载一次，停止/重启时复用，不靠清缓存读 WORK_DIR。新增路径切换单元测试。

**状态：代码已改，未运行 Node/Mac/Obsidian 验证。** 原 R-PLT-08 的完整目录安装项保留；它不能替代本项。运行 Node 语法检查、自动测试与插件 UI 后，请分别填写结果，不把未执行项标为通过。

### 命令与日志

```bash
mkdir -p ./tmp
node --check server.js && node --check extension.js && node --check obsidian/main.js && node --check ./test/server.test.js
npm test 2>&1 | tee ./tmp/vcsop-b-retest.log
echo "exit: ${PIPESTATUS[0]}"
```

此命令运行整个测试集，日志只写项目根 `./tmp/`。之前失败项仍需复测；此补充不声称测试已通过。

- [ ] **R-PLT-09 无缓存启动与重启**：构建、备份并复制完整插件目录，重载插件后应显示运行中，不再出现 require.resolve is not a function；停止 → 启动 → 重开视图应可用。关闭视图后后台服务仍在；停止完成后才能再启动。
- [ ] **R-PLT-09 目录切换**：在已确认可用的项目 `tmp/` 测试目录按 R-PLT-05 执行 dataDir 修改与重启；`/api/config` 的 `workDir` 指向新目录，旧目录未删除。若 Vault 与项目根不同，先确认测试位置，不直接修改真实目录。
- [ ] **R-PLT-09 VS Code 回归**：VS Code 插件启动/停止/重开及工作目录切换正常，服务使用所选工作目录；不改现有 UI 或交互。Obsidian 与 VS Code 同时运行仍只能一个监听 5501，第二个提示端口占用，不结束第一个进程。
- [ ] **R-PLT-09 自动测试**：记录语法检查、完整 `npm test` 的通过/失败数与实际失败用例；确认路径切换用例覆盖 `configureWorkDir` 的空路径拒绝及切换后 todo/prompt 路径更新。没有执行时标“未执行”。

```text
R-PLT-08 完整安装与真实错误：通过 / 失败
R-PLT-09 停止/启动/重载/无缓存：通过 / 失败
R-PLT-09 目录切换：通过 / 失败 / 待确认测试位置
R-PLT-09 VS Code 回归：通过 / 失败 / 未执行
自动测试：__ 通过 / __ 失败；语法检查：通过 / 失败
实际插件路径、WORK_DIR、构建日志、Console、截图：
```
