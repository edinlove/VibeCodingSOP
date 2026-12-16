# 阶段 A 验证清单（A1 到 A5 一次验证）

> 关联：[开发计划](./VCSOP-审查总览与整改清单.md)、[任务明细](./VCSOP-开发计划-任务明细.md)、[回归测试清单](./VCSOP-回归测试清单.md)。
>
> 本文件把 A1 到 A5 合成一次验证：先跑自动测试（约 1 分钟），再做约 20 分钟的手工检查，把结果统一贴给开发方。改动已在工作目录完成，**本机无 Node，代码尚未在运行时验证**，请你按本文执行。

## 0. 范围与风险说明

| 任务 | 内容 | 状态 |
|---|---|---|
| A1 | 模板读写统一用 `WORK_DIR/prompt/template`；`files/tree` 改用 `WORK_DIR` | 已编码 |
| A2 | 固定端口 5501；节点 id = uuid；暂存键 `vcsop.temp.node.<文件>.<uuid>`；旧键启动清除 | 已编码 |
| A3 | 原子写（save、rename、backup、模板库、模板、historylog、恢复） | 已编码 |
| A4 | 毫秒级备份名、去重、按文件保留 N 份（默认 50）、备份列表与恢复接口、日志面板“备份恢复” | 已编码 |
| A5 | 保存/改名一致性（先 rename 再保存）、模板改名接口、文件名净化、目标已存在返回 409 | 已编码 |

已知的未做项（不在本次范围）：数据格式 v2（C1）、迁移工具（B1）、Coze 清理（C2）、前端模块化（D）。**预览/开发模式下保存会真实写盘**，请先备份 `todo/`、`prompt/`。

## 1. 准备工作（2 分钟）

```bash
cd "/Users/ed/Documents/edwin/Paucode/VibeCodingSOP"
git status --short
git stash list | head
mkdir -p ./tmp/vcsop-a-backup
cp -R todo ./tmp/vcsop-a-backup/todo
cp -R prompt ./tmp/vcsop-a-backup/prompt
```

先确认没有正在运行的 `node server.js`（避免端口冲突）：`lsof -i :5501`。

文件完整性预检（此前 index.html 开头混入过脚本日志残留，已修复）：`head -c 15 index.html` 应输出 `<!doctype html>`，`head -1 prompt-library.html` 应输出 `<!DOCTYPE html>`。

## 2. 自动测试（约 1 分钟）

```bash
node --check server.js && node --check extension.js && node --check obsidian/main.js && node --check ./test/server.test.js
npm test 2>&1 | tee ./tmp/vcsop-test.log
echo "exit: ${pipestatus[1]}"     # zsh；bash 用 ${PIPESTATUS[0]}
```

说明：`npm test` 的实际命令已修正为 `node --test test/server.test.js`（Node 24 不接受只写目录名 `node --test test`，会报 `Cannot find module .../test`）。`node --check` 无输出即通过。日志写到项目根目录下的 `./tmp/`（第 1 节已执行 `mkdir -p ./tmp/vcsop-a-backup` 创建该目录，只写项目目录，不写系统 `/tmp`；`tmp/` 已在 `.gitignore` 中忽略）。测试的临时工作目录也在 `tmp/` 下（不写系统临时目录），测试结束自动删除。


预期：`# pass` 为 17，`# fail` 为 0，退出码 0（2026-12-16 新增 historylog 保留 .json 用例，以及“模板 GET 接受库中完整相对路径”的回归用例）。若出现失败，请把 `./tmp/vcsop-test.log` 全文发给我。

覆盖范围：文件名净化（非法字符、Windows 保留名、超长、空名）、路径解析、原子写（不留临时文件）、备份命名解析（新旧两种）、备份去重与按文件保留、HTTP 保存两次产生多份备份、恢复、409 冲突、模板读写与路径穿越、模板 GET 接受完整相对路径、模板改名、historylog 文件名净化。

## 3. 手工检查（约 20 分钟）

3.0 页面加载：`node server.js` 后浏览器打开 `http://localhost:5501/index.html`，应正常渲染思维导图界面（不是纯文本），控制台无红色报错。

以下全部用 `node server.js` + 浏览器（`http://localhost:5501`），不依赖插件。插件模式的手工验证放在第 4 节，可留到 A2 验证。

### 3.1 启动与端口（A2）

1. 终端运行 `node server.js`，应打印 `Server running at http://0.0.0.0:5501/`。
2. **另开一个终端**再运行 `node server.js`，应打印“端口 5501 已被占用…”并退出（退出码 1），不会打印堆栈。
3. 关闭第二个终端，回到第一个终端，按 `Ctrl + C` 停止。

### 3.2 备份与恢复（A3、A4）

1. 启动服务，打开 `http://localhost:5501/index.html`，选择一个 todo 文件（建议先复制一份测试文件，如 `A-test.md`）。
2. 连续保存 3 次（每次先改一点内容），间隔不超过 1 分钟。
3. 打开 Markdown 面板 → 日志 Tab → “备份恢复”，点击“刷新”。预期：出现至少 2 条备份，时间戳精确到毫秒（终端 `ls todo/.bak` 中形如 `A-test.20261216-101112-123.bak`），按时间倒序。
4. 选最早的一条，点“恢复”，确认弹窗后页面应提示“已恢复到 …”，文件内容回到该备份；`.bak` 中应多出 1 份“恢复前”的备份。
5. 同一分钟内再保存 1 次，`.bak` 中备份数量应增加（旧版分钟级命名会互相覆盖，本次已修）。
6. 不改变内容，连续点“保存”3 次，备份数量**不增加**（内容去重）。
7. 打开终端 `ls todo/.bak | wc -l`，单个文件的备份不超过 50 份（默认；可在日志面板“保存日志数”调整后重试）。

### 3.3 暂存键与节点 id（A2）

说明：暂存只写浏览器 localStorage，**不写文件、不生成 `.bak`、不记日志**；日志 Tab 的“备份”记录只在保存/自动保存时出现。点暂存后日志没有新行、`.bak` 没有新文件，都是正常的。

1. 打开一个文件，选中一个节点，编辑节点信息，按工具栏“暂存”按钮。提示“已暂存 N 个节点（浏览器草稿，未覆盖文件）”。
2. 浏览器 DevTools → Application → Local Storage → `http://localhost:5501`。预期键名：`vcsop.temp.node.<文件名>.<uuid>`，值含 `text`、`time`；`uuid` 为 36 位带连字符，不再是 `n1`、`n2`。
3. **不回退检查（本次修复）**：打开 MD 面板（Markdown 预览按钮），在画布上改节点状态/优先级（节点上的下拉）或双击标题修改，再点 MD 面板右上角的“暂存”。预期：画布修改**保留**，不会被回退；MD 编辑器内容与画布一致。
4. 在 MD 编辑器里手动改一行文字（如改一个节点标题），等待约 1 秒（画布自动同步），再点“暂存”，画布保留编辑器里的内容。
5. 暂停自动保存后点“暂存”：只出现“已暂存 N 个节点”提示，日志与 `.bak` 不变（符合设计）。
6. 在画布中新增/删除节点后，**不要保存**，刷新页面并重新打开同一文件，节点暂存仍对应原节点（不串到别的节点）。
7. 刷新页面，暂存仍在；关闭服务再启动，暂存仍在。
8. Console 中不应出现 `tempSave_` 相关错误；启动时应打印“已清理 N 个旧版暂存键”（仅在存在旧键时）。

### 3.4 保存/改名一致性（A5）

1. **先打开一个已有文件**（不要新建后直接改），在右侧信息栏选中**根节点**（画布第一个节点），把标题改为含 `:`、`?`、`/` 等字符（如 `测试: A/B?`），点击左侧工具栏“保存”。预期：文件名中这些字符变为 `-`（`测试- A-B-.md` 或类似），旧文件不存在，提示“已保存，已备份到 .bak/…”。若标题是在 MD 编辑器里改的，需等 1 秒让画布同步后再保存。
2. 把根节点标题改为已存在的另一个文件名（如已有 `B.md`，标题改为 `B`），保存。预期：提示“保存失败: Target file already exists: B.md”，`B.md` 内容不变，当前文件仍在。
3. 在 Markdown 面板修改内容后，使用切换文件时的“保存并备份”按钮（或直接保存），标题与文件名不一致时，`currentFileName` 与面板标题同步更新为新文件名。
4. **MD 编辑器路径（2026-12-16 修复）**：打开文件后，在 MD 编辑器的**第一行**（根标题）改成 `测试: A/B?`，等约 1 秒让画布同步，点击工具栏“保存”。预期与第 1 步相同。修复前该路径会把标题改回文件名，导致改名不触发。
5. **未打开文件**：刷新页面，不打开任何文件，新建节点并把根标题改为 `测试: A/B?`，点击“保存”。预期：生成 `测试- A-B-.md`（而不是报“保存失败: Invalid file name”）。
6. **说明**：改名只由根节点标题触发；子节点改名只保存内容，不改文件名。

### 3.5 模板读写路径（A1）

1. 打开 Prompt 面板 → Library → 导入一个模板（选一个本地 MD 文件，填标题/版本/日期后保存）。
2. 在 Prompt 面板的 Builder 中，选中该模板，点击 Builder-md / Builder-json。预期：文件正常生成，节点 `AITaskJournal` 追加引用，正文末尾追加引用（R-BAK-05、R-TPL-04）。Builder-md 生成 `.md`，Builder-json 生成 `.json`（不再是 `.json.md`），节点里 journal 引用的文件名与 `prompt/.historylog/` 中的实际文件一致。生成文件里 `## 模板名` 下面应是模板正文，**不能**是 `{"error":"Invalid file name"}`。
3. 编辑该模板的标题/版本/日期后保存。预期：`prompt/template/` 中出现新文件名，旧文件不存在；模板库中 `promptTemplateContent.file` 指向新文件；Builder 仍能读到内容（不再出现空内容、404 或 `{"error":"Invalid file name"}`）。
4. 把新模板标题改成与已有模板相同的文件名，保存。预期：提示“保存失败: Target file already exists: …”，模板库与文件都不变。
5. 打开文件选择器（/api/files/tree），确认列出的目录是工作目录，不再是插件代码目录。

### 3.6 原子写（A3）

1. 在终端对 `todo/` 执行 `chmod -R a-w todo`（仅 macOS），再在页面保存一次。预期：提示保存失败；原文件不变；`todo/` 中没有 `.tmp` 文件。
2. `chmod -R u+w todo` 恢复权限。

### 3.7 节点标题编辑交互（2026-12-16 修复）

1. 新建或选中一个节点，双击节点标题进入编辑，把“新节点”改成“A”，按 **Enter**。预期：只结束编辑、标题变为 A，**不会**新增兄弟节点；画布节点数量不变。
2. 按 **Tab** 结束编辑。预期：结束编辑，并按原设计新增子节点。
3. 在右侧信息栏的标题输入框里改标题后按 Enter。预期：不会新增节点（输入框内的 Enter 不会触发全局快捷键）。

### 3.8 Prompt 面板（2026-12-16 整改）

先强制刷新页面（Mac 上 **Cmd + Shift + R**），并重启 `node server.js`，确保浏览器没有用旧缓存。

1. **Library 计数**：打开 Prompt 面板 → Library。预期：顶部汇总显示“共 4 个模板：开发实施 3、格式化输出 1；收藏 4 个”，只有“开发实施 (3)”和“格式化输出 (1)”两个分组可见，其他 11 个空分组默认隐藏；勾选工具栏“显示空分组”后全部出现。Console 中有一行 `[Library] 分组统计 开发实施=3, 格式化输出=1, 合计 4`。
2. **取消收藏后立即生效**：在 Library 中点模板卡片上的 ♥ 取消收藏（再打开模板的编辑弹窗，去掉“常用”标签并保存，也可一并测试）。切回 Prompt 面板的 Optimization 选项卡。预期：该模板**立即**从“常用模板”区域消失，计数减少；不需要刷新页面，也不需要重开面板。
3. **筛选交互**：Optimization → 模板配置区。在筛选栏选“类型 = 开发实施”，下方结果列表立即显示 3 个模板（不点任何“添加”按钮）；勾选其中 2 个，它们立即出现在“已选模板”列表。选标签、输入名称搜索、勾选“仅收藏”都能立即过滤。点“全部加入”加入当前筛选结果。
4. **常用模板过多**：临时在 Library 里多收藏几个模板（超过约 8 个），回到 Optimization。预期：常用模板以换行网格显示，最多 2 行，下方出现“展开（N）”按钮；点击后展开全部，再点“收起”。不需要横向滑动。
5. **Builder 内容（模板读取，2026-12-16 修复）**：选中一个节点，先 Builder-md 再 Builder-json。预期：生成文件里每个 `## 模板名` 下面都是模板正文；不再出现 `{"error":"Invalid file name"}`。修复前，模板库里的 `file` 字段是 `./prompt/template/<名>.md`，前端把整段相对路径发给接口，接口只接受单层文件名，返回 400，前端未检查状态码，把错误 JSON 当成模板内容缓存并写进了生成文件。修复后：服务端兼容 `prompt/template/<名>.md` 和 `./prompt/template/<名>.md`；前端只发送文件名，且接口失败时不再写文件，会提示“模板内容加载失败：<模板名>”。**测试前请先删除此前生成的、含 `{"error"}` 的旧 `prompt/.historylog/*.md`**，否则日志页里仍能看到旧文件。如果仍提示加载失败，请把终端日志和 `prompt/template/` 下的文件列表发给我。
6. **Builder-json**：选中一个节点，Builder-json。预期：`prompt/.historylog/` 下生成 `prompt-<时间>-<uuid>.json`，文件内容是 JSON（用编辑器打开应是合法 JSON）；终端 `ls prompt/.historylog` 中不再出现 `.json.md`；节点 `AITaskJournal` 中引用的文件名与生成的文件一致。如果点击该引用打不开，请单独记为不通过（本次未改链接打开逻辑，只保证文件名一致）。
7. **Console**：只关心 `prompt-library.html`、`prompt-optimization.html`、`index.html`、`server.js` 相关的红色报错。`zotero.js`、`messaging_inject.js`、`inject.js`、`content.js`、`react-devtools` 等来自浏览器扩展（Zotero、其他注入脚本），与项目无关，可忽略。

## 4. 插件模式（VS Code、Obsidian，各约 3 分钟）

需先按 README 打包并安装（`npm run build:vscode` / `build:obsidian`）。

- VS Code：Activity Bar 图标 → 启动服务 → 打开面板，确认 iframe 地址为 `http://localhost:5501`；关闭插件后重新打开，节点暂存仍在。
- Obsidian：Ribbon 图标 → 打开视图，确认 iframe 地址为 `http://localhost:5501`。
- 两个实例同时打开：第二个应提示“端口 5501 已被占用，请关闭另一个 VibeCodingSOP 实例后重试”，且不会自动换端口。

## 5. 反馈格式（复制以下模板）

```text
环境：macOS xx，Node 24.21.0，npm 11.19.0
1. npm test：pass=  fail=  exit=
   失败用例（如有）：粘贴 ./tmp/vcsop-test.log 相关段落
2. 3.1 端口占用提示：通过/不通过，现象：
3. 3.2 备份与恢复：通过/不通过，现象：
4. 3.3 暂存键与节点 id：通过/不通过，现象（贴 2 到 3 个键名）：
5. 3.4 保存/改名：通过/不通过，现象：
6. 3.5 模板读写：通过/不通过，现象：
7. 3.6 原子写：通过/不通过，现象：
8. 3.7 节点标题编辑交互：通过/不通过，现象：
9. 3.8 Prompt 面板（计数、取消收藏刷新、筛选、常用模板展开、Builder 内容无 {"error"}、Builder-json 后缀）：通过/不通过，现象：
10. 插件模式：未测 / 通过 / 不通过，现象：
11. 其他异常（Console 红色报错、终端日志）：
```

## 6. 回滚

```bash
git status --short
git diff --stat
git checkout -- server.js extension.js obsidian/main.js index.html prompt-library.html README.md package.json test
```

数据不受影响（`.bak` 与 `todo/` 不改回；如需要，用 `cp -R ./tmp/vcsop-a-backup/todo ./` 覆盖前先确认）。

## 7. 预计反馈后的处理

- 全部通过：A1 到 A5 标记“已验证”，进入 B（迁移与性能）。
- 个别失败：只回退失败项，其余保留；按日志修正后只重跑该节与 `npm test`。
