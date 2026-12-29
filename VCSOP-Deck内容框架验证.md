# VCSOP-Deck 内容框架 B1 验证清单

> **当前状态：首轮 Mac V-02 的 14 项失败已修复；Windows 便携 Node 最新九文件自动回归129/129、退出码0；底栏正常流/sticky占位修复后，实际1.0.22 VSIX（811128字节）构建与33项资产检查退出码0，包内布局/C整子树关键文件等于当前源码。Mac复测、视觉/宿主安装和R-A/H待执行，尚未宣称B1通过。** 2026-12-19 已按确认的 A1/B1/G2、界面C/类型C/正文A/命名A、M2、Library+框架打包要求完成实现。旧Builder-md/json保持原功能；C 已确认整子树排除，见2.5/R-A03。布局A、C整子树和底栏修复后九文件129/129、83源码JS语法通过，详情见2.7，Mac 视觉/宿主待验收。B1全部通过后才进入D4/D5。
>
> **本轮布局已确认并实施：** 布局A + C整子树，底栏已改正常流 sticky 占位（2.7），缓存 `v=2026121903`。Mac 按以下 R-A/H 界面验收，不把旧的固定底栏遮挡当作未修复。
>
> **Mac 最新125/125是旧8文件测试入口的全部通过结果，不是129项；已修正 package.json 并捕获CLI负例输出，见2.8。** 所有命令块后的 `exit=` 是实际进程退出码，不是终端提示符 `%`，也不是测试项数。
**2026-12-22 本机基线补充：** 当前开发根为 `D:\github-code\vcsop\VibeCodingSOP`，版本1.0.23，真实十文件 `npm test` 为 **133/133、fail0、退出码0**，Vite构建退出码0；日志 `tmp/vcsop-local-env-full-test.log`、`tmp/vcsop-local-env-vite-build.log`。前面129项及1.0.22包是历史轮次证据，不替代Mac当前源码复测。用户已确认Obsidian手动启动实机通过；B1的R-A/H与Mac V-01～V-05门槛不变。历史路线与数据边界见 [当前状态与后续开发路线](./docs/archive/2026-12-pre-1.0/original/VCSOP-当前状态与后续开发路线.md)，当前状态以 AGENTS.md 与 docs/MAINTENANCE.md 为准。

## 1. 验证开始前

停止所有占用 `5501` 的服务：独立 Node、VS Code 插件、Obsidian 插件只能保留一个。备份你的 `WORK_DIR/todo/`、`WORK_DIR/prompt/`、插件安装目录，至少先复制一份再安装新包。验证只新增测试文件；不要清空、覆盖真实 todo 或用户 Library。框架管理是只读的，改源框架前先备份源文件。

在 Mac 项目根打开终端，全部日志写到项目根 `./tmp/`，不要写系统 `/tmp`：

```bash
cd "/替换成真实路径/VibeCodingSOP"
mkdir -p tmp
set -o pipefail
node -v
npm -v
```

本轮没有新增 npm 依赖。已有 Node/npm 和安装过的 `node_modules` 可直接验证；如果 Mac 尚未安装依赖，才运行 `npm install`。`@vscode/vsce` 已在开发依赖中，使用已安装版本，无需全局安装，也无需联网新增包。

安装或更新前确认目标目录。Obsidian 数据在工作目录 `EdPau3`（默认），插件代码在 `.obsidian/plugins/vibecodingsop`，**不要用 `--install` 指向整个 Vault 根目录或 `EdPau3` 数据目录**。

### 1.1 “自动测试 deck-framework.test.js”具体怎么做

自动测试是在项目根用 Node 执行测试脚本，**不需要先启动服务，也不用在浏览器打开页面、手工勾选节点**。它使用脚本内构造的测试树，不会写你的真实 todo。每项测试已经写好输入和预期，Node 打印通过/失败；手工 R-A/H 仍要按第3～5节实际操作界面。

下面的命令复制到 Mac Terminal，逐块执行，每块结束后看 `exit=0`。不要写系统 `/tmp`。

```bash
cd "/替换成真实路径/VibeCodingSOP"
node -v
test -d node_modules || npm install
npm test > tmp/vcsop-b1-test.log 2>&1
rc=$?
printf 'exit=%s\n' "$rc"
tail -n 25 tmp/vcsop-b1-test.log
test "$rc" -eq 0 || exit 1
```

预期：最新九文件输出 `tests 129`、`pass 129`、`fail 0`；`exit=0`。首次运行约需2～3分钟，Mac 网络磁盘可能更慢；命令仍在运行时不要重复启动。若没有结果就结束，先查日志里的 `Cannot find module`、`SyntaxError` 或缺少依赖，把完整日志提供出来。

只测 Deck 内容框架，可执行：

```bash
node --test test/deck-framework.test.js > tmp/vcsop-b1-deck-framework.log 2>&1
rc=$?
printf 'exit=%s\n' "$rc"
tail -n 25 tmp/vcsop-b1-deck-framework.log
test "$rc" -eq 0 || exit 1
```

预期：结尾 `fail 0`、`exit=0`。日志中 `ok 1 - 标题` 表示一项通过，`not ok 1 - 标题` 表示失败；失败下面会打印断言差异、实际值与预期值。自动测试的 `children / levelOrder` 等断言，是在验证算法，不是替你验证画布点击后的界面。

只看文件内容，不运行、不修改：

```bash
less test/deck-framework.test.js
```

用 `↓` 翻页、`q` 退出。`test(...)` 后面的中文是测试标题；脚本会自己准备夹具，不需要你创建同名节点。日志可用 Finder 打开 `tmp/`，或在终端执行 `less tmp/vcsop-b1-test.log`。

### 1.2 “JSON 的 structure.nodes”在哪里看

它不是开发者工具里的某个特殊窗口，而是 Deck 预览弹窗底部的“查看机器快照（只读）”里的 JSON；也是确认保存后生成的 `*-Deck.json`。JSON 是保存后的完整数据，便于精确核对。

1. 主页面选中一个节点，打开 Prompt → Optimization；在“主 LLM 指令（恰好 1 个，默认不选）”选一个指令模板。
2. 点底部 `Deck（内容框架）`。只生成预览，还没有写文件。在弹窗中向下滚动，找到“查看机器快照（只读）”，点这一行展开。若弹窗有阻断诊断，不会提供机器快照，先按诊断修复。
3. 机器快照中找 `structure`，下一层找 `nodes`。它是一组节点记录，第一条通常是根，每条有 `title`、`level`、`levelOrder`、`parentId`、`path`。`path` 是从根到该节点的标题路径。
4. 点“确认成对保存”后，保存文件名在 Toast 和预览摘要中可见。HistoryLog 列表应新增同一组的 `.md` 与 `.json`。

如果想用终端核对已保存 JSON，不必上传隐私正文。把 `<基名>-Deck.json` 换成实际文件名，在项目的 `tmp/` 下保存检查结果：

```bash
# WORK_DIR 就是服务启动时打印的工作目录；Mac 默认可以是项目根目录。
cd "/替换成 WORK_DIR"
node -e 'const fs=require("fs");const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));console.log("schema="+j.schema);console.table(j.structure.nodes.map(n=>({id:n.id.slice(0,8),title:n.title,level:n.level,levelOrder:n.levelOrder,parentId:n.parentId&&n.parentId.slice(0,8),path:n.path.join(" / ")})));' "prompt/.historylog/<基名>-Deck.json" > "/替换成项目根/tmp/vcsop-b1-deck-nodes.txt"
cat "/替换成项目根/tmp/vcsop-b1-deck-nodes.txt"
cd "/替换成项目根"
```

预期 `schema=vcsop-content-framework/1`，表格按树展开顺序排列。此命令只读 JSON，不修改 todo、Library 或 HistoryLog。

## 2. 自动验证：语法、测试、资产与插件包

### 2.0 怎样直接看到实际退出码

Node 测试摘要只显示 `tests / pass / fail`，**不直接打印进程退出码**；终端最后出现的 `%` 是命令提示符，不是退出码。上一条 `... | tee ...` 后若没有立即执行 `echo "$?"`，`$?` 往往是 `tee` 的0，而不是测试结果。本节把日志命令统一改成“重定向到 tmp → 立刻保存 rc → 打印 exit → tail → 最后 test”：

```bash
mkdir -p tmp
npm test > tmp/vcsop-exit-code-demo.log 2>&1
rc=$?
printf 'npm test exit=%s\n' "$rc"
tail -n 10 tmp/vcsop-exit-code-demo.log
test "$rc" -eq 0 || exit 1
printf '最后检查退出码=%s（0=通过）\n' "$?"
```

重定向写法在 Mac 默认 zsh 和 Bash 3.2/4+ 都可用，不依赖 `${PIPESTATUS[...]}` 的不同数组下标。终端没有实时滚动输出是正常的，等 `exit=` 出现后查看日志末尾。只想看上次命令结果时，在**该命令后马上**执行 `printf 'exit=%s\n' "$?"`，不要先跑其他命令；每个验证块末尾的 `printf` 用于把最后检查结果显式显示出来。

### 2.8 Mac 第二轮“Error”分析（2026-12-19，不是 Mac B1 验收通过）

附件日志：125项全部通过、`fail 0`、Node进程退出码0；唯一 `错误：ENOENT ... x-not-exist.zip` 是 `test/vcsop-data.test.js` 故意传入不存在包的CLI负例。该测试要求 `verify` 返回1，原实现在 `main()` 捕获异常后 `console.error` 打印诊断，混入总日志，不代表测试失败。

真正发现：根目录 `package.json.scripts.test` 当时仍是8个文件，遗漏 `test/optimization-layout.test.js` 的4项。Windows显式指定9文件129/129不能证明 `npm test` 也覆盖9文件。现已修正入口为9文件；CLI负例改为捕获stdout/stderr后断言 `ENOENT`、用法文案和退出码1/2，再恢复console。CLI正式运行时仍保留诊断，不改用户可见行为，也不新增测试项。运行前静态检查已断言测试入口恰好9文件，完整复测按真实 `package.json.scripts.test` 执行，日志见下文。

因此 Mac 125/125证明8文件无失败，但不能视为B1全部129项通过。同步 `package.json`、`test/vcsop-data.test.js` 后重跑V-02，预期9文件129项，不再出现上述负例Error。本轮未改todo、parser、Library、Deck生成格式或发布运行时代码。

### V-01 Node 语法检查

```bash
{
  find . -type f -name '*.js' \
    -not -path './node_modules/*' -not -path './release/*' \
    -not -path './dist/*' -not -path './obsidian-dist/*' \
    -not -path './tmp/*' -not -path './.git/*' \
    -print0 |
  while IFS= read -r -d '' f; do
    echo "CHECK $f"
    case "$f" in
      ./src/*) node --input-type=module --check < "$f" || exit 1 ;;
      *) node --check "$f" || exit 1 ;;
    esac
  done
} > tmp/vcsop-b1-node-check.log 2>&1
rc=$?
printf 'node --check exit=%s\n' "$rc"
tail -n 25 tmp/vcsop-b1-node-check.log
test "$rc" -eq 0 || exit 1
```

预期：`node --check exit=0`，日志每项打印 `CHECK`，没有 SyntaxError。`src/` 是 ESM，必须使用 `--input-type=module`，不能直接 `node --check`。块内任何检查失败都会经 `|| exit 1` 传到 `rc`，不会因重定向而丢失。

### 2.1 首轮 Mac 失败定位、修复与复测

首轮原始日志保留为项目 `tmp/vcsop-b1-test.log`，不覆盖。14项失败分为10个根因；不能把所有失败归因于缓存，也不能删掉真实错误诊断来迎合测试。

| 测试/失败项 | 根因与修复 | 文件 |
|---|---|---|
| Deck多选顺序1项 | rootIds按点击顺序；改为整树DFS合并，selectedIds也归一化；重叠子树取最上层选中节点。 | `js/deck-framework.js`、测试 |
| Deck深度角色1项 | 原夹具把二级节点期望为point；二级应page、三级+才point，P优先note。重建四级独立夹具，保留P章/取消诊断覆盖。 | Deck测试 |
| Deck进度1项 | 根与第一章均超期，期望1；根为总任务，参与总数/状态/主线，不进入可执行风险/下一步；子行动项逾期独立统计。根N+提示N，新建N断言应2，非代码bug。 | `js/deck-framework.js`、测试 |
| Deck知识清单1项 | 缺失type写成undefined，JSON往返丢键；只写存在的path/size/type。 | `js/deck-framework.js` |
| Deck文件名1项 | a/b?.md净化后以-结尾，拼接成--；拼接标题前去掉基名尾连字符/空白。 | `js/deck-framework.js` |
| 框架命名1项 | 夹具未提供name=测试，无法推导“测试-完整骨架.md”；补命名输入，大小写/NFC/不覆盖逻辑不变。 | 框架测试 |
| Library缺源库1项 | fixture只有dir，测试解构paths.dir；补别名，缺源库拒绝断言不变。 | Library测试 |
| vsce清单1项 | 已有npm error真实诊断后，空清单又加一条；已有errors不再重复空清单计数。 | `scripts/check-package-assets.js` |
| VSIX ZIP2项 | 原测试用endsWith('framework.json')把schema一起删了；改为只删research骨架，并单独删schema验证两个缺文件均被检出。 | 资产测试 |
| pair成对保存4项 | fixture用mdFile/jsonFile，API测试/请求用mdFileName/jsonFileName，实际undefined被INVALID_NAME正确拒绝；补参数别名，文件名/内容断言不变。 | `test/server.test.js` |

Windows 复测还发现并修复了四项自动测试未覆盖或误断言的问题：

- `MD2MIND_LOG_LEVEL=silent` 原先阻止服务端 info 文件日志；现在只静音控制台，info/warn/error 始终写文件，debug 仍受开关控制。
- 本机 NAS/SMB 下 Node 追加模式写入曾返回 EBADF 或写入 NUL。`writeLogLine` 改为独占创建或 `r+` 打开后，在已读取的文件尾位置同步写入，不依赖 `O_APPEND`。日志是尽力而为，不阻断主流程；单实例写入约束不变。
- pair 第二次同秒请求用坏 JSON 时，原先返回 BAD_JSON；现在同名预检先于 JSON/大小检查，稳定返回 409。提交阶段仍以硬链接独占或 wx 回退保护并发，不能由预检替代。
- ZIP CRC 测试原先修改本地文件头名称而非中央目录 CRC；`extension/../escape.md` 虽仍位于根目录，却不在 `extension/` 内。现按中央目录 CRC 验错，并拒绝所有空段、`.`、`..` 路径段，不能仅凭 `inside()` 判定包内路径合法。

Windows便携Node复测进一步发现SMB不支持linkSync时返回EINVAL。pair独占提交增加回退：改用wx独占open，同名仍不覆盖，失败仍清理本次文件；macOS保留硬链接原子独占。此回退不是覆盖策略，Windows网络共享下内容复制可见过程与普通原子写入不同，本项目单机/小团队范围接受该兼容路径。

Mac复测顺序（项目根，先确认所有修复文件已同步）：

```bash
node --test test/deck-framework.test.js test/framework-instantiate.test.js \
  test/package-assets.test.js test/library-defaults.test.js \
  > tmp/vcsop-b1-fix-unit.log 2>&1
rc=$?; printf 'unit exit=%s\n' "$rc"; tail -n 10 tmp/vcsop-b1-fix-unit.log; test "$rc" -eq 0 || exit 1
node --test --test-name-pattern='B1 pair' test/server.test.js \
  > tmp/vcsop-b1-fix-pair.log 2>&1
rc=$?; printf 'pair exit=%s\n' "$rc"; tail -n 10 tmp/vcsop-b1-fix-pair.log; test "$rc" -eq 0 || exit 1
npm test > tmp/vcsop-b1-test-rerun.log 2>&1
rc=$?; printf 'full exit=%s\n' "$rc"; tail -n 25 tmp/vcsop-b1-test-rerun.log; test "$rc" -eq 0 || exit 1
```

Mac 目标复测和全量均应退出码0；全量通过数不得低于首轮。随后继续V-03～V-05与R-A/H，不能只凭Windows逻辑测试通过进入D4。Windows便携Node为`tmp/node-portable/`，不加入依赖、不提交、不发布。

### 2.2 Windows 自动复测证据（不是 Mac 验收结果）

- 执行时间：2026-12-19。环境：Windows 桌面访问 SMB/NAS 工作区，Node `v24.21.0`（仅 `tmp/node-portable/` 临时工具）。
- 命令：项目根用该 Node 直接执行 `node.exe --test test/parser.test.js test/server.test.js test/vcsop-data.test.js test/deck-framework.test.js test/framework-instantiate.test.js test/library-defaults.test.js test/package-assets.test.js`。
- 结果：**120 项、120 通过、0 失败、0 跳过；退出码 0；用时 159632.5284 ms。** 完整日志：[`tmp/vcsop-b1-fix-test-final.log`](./tmp/vcsop-b1-fix-test-final.log)。
- 上述是上一轮七文件证据。本轮增加框架弹窗回归及 VS Code 打包回归4项，历史八文件结果 **124/124、fail 0、退出码 0、159304.2061 ms**，日志 `tmp/vcsop-b1-fix-v124-test.log`；**本轮最终九文件128/128见2.5。**外层 Python 捕获日志在 GBK 控制台打印勾选符号时报编码错误（外层退出1），Node 测试本身退出0，日志结尾为 tests 124 / pass 124 / fail 0；不能把外层显示错误当作测试失败。
- 真实 Node 语法检查（Windows 补充，不替代 Mac V-01）：历史81个源码 JS 的 CJS 文件用 `--check`、ESM 用 `--input-type=module --check` 逐项检查，**81/81 通过、退出码 0**；日志 `tmp/vcsop-b1-fix-v123-node-check.log`，工具仅位于 `tmp/check-node-syntax.cjs`。
- 轻量静态自检（非 Node 语法检查、非 V-01）：80 个 JS 括号/字符串/模板/注释/正则平衡，页面/CSS/HTML/ID 检查退出码 0；日志 `tmp/vcsop-b1-fix-static-final.log`。
- 并发 createOnly 测试单独通过；完整回归时高磁盘负载曾偶发 ECONNRESET。测试仅在该幂等冲突断言上加一次传输错误重试，服务器仍须恰好一个 200、一个 409，文件内容不得覆盖。未对其他 POST 做重试。
- 已真实构建 VS Code VSIX并独立检查资产（历史1.0.21见2.3；本轮最终1.0.22见2.6）。Vite、Obsidian实际构建安装、Mac宿主界面、LLM调用未执行。Windows证据不替代Mac V-04/V-05，不能当作Mac安装通过。

Mac 应以第 2.1 节命令重新执行 `npm test`，不能在提交结果时引用上述 Windows 日志作为 macOS 证据。日志与工具的 `tmp/` 忽略规则不变。

### 2.3 历史 V-05 修复与 Windows 真实包证据（1.0.21；最新见2.6）

**附件根因一：报告路径类型错误。** 原 `build-vscode.js` 把绝对 `reportPath` 传给只允许项目内相对路径的 `writeReport`，macOS 报“报告路径必须位于项目内”。已改为 `path.relative(PROJECT_ROOT, reportPath)`；报告仍只写项目 `tmp/`。

**附件根因二：真实 VSIX 根元数据被误判为非法路径。** 原 `readZipListing` 不允许 `[Content_Types].xml`、`extension.vsixmanifest`、`extension.vsixsignature`、`_rels/.rels`，遇到第一个根文件就停止，未解析后面的 `extension/**`，因此所有 Library/框架必需文件均被误报缺失。现只接受这些安全根元数据，全部条目仍验 CRC；`names` 仍只保存 `extension/**`，拒绝重复条目，文件名统一 NFC。开发目录 `.coze/.manus/.mcp-results/tmp.txt/AGENTS.md/DESIGN.md` 被检查器拒绝。

**附件根因三：vsce 先扫描整个项目。** 增加 `files` 不够，vsce 2.32 在应用忽略规则前先 `glob('**')`，仍会进入 `tmp/` 并在并发测试删除目录时返回 EPERM。现已移除 `.vscodeignore`（vsce 2.x 不允许它和 `files` 同时存在），在 `package.json.files` 声明运行时白名单，并在 `tmp/vscode-package-staging` 只暂存运行时 HTML/JS/CSS/图标、Library 配置/库/模板MD和框架资产；VS Code 插件自身 vsce 的工作目录是这个临时目录，不遍历真实 todo、historylog、备份或验证日志。无论成功或失败，暂存目录最终清理。

**Windows 真实结果：** `release/vibecodingsop-1.0.21.vsix`，**806136 字节；ZIP 187 条目（185 个 extension 文件、2 个根元数据）；33 项 Library/框架必需资产全部通过；退出码 0；用时318.62秒（NAS 复制/打包较慢）。** Python `zipfile.testzip()` 返回 `None`，无重复条目，全部条目 NFC，无 todo/logs/.historylog/.bak/.manus/.coze；16 个模板MD、14 个框架文件完整。vsce 提示没有 LICENSE 文件但可完成构建；本轮不新增发布许可文件。

证据：[真实构建日志](./tmp/vcsop-b1-fix-v05-build-vscode.log)、[独立资产检查日志](./tmp/vcsop-b1-fix-v05-assets-vscode.log)、[资产 JSON 报告](./tmp/package-assets-vscode.json)、[VSIX 内完整文件清单](./tmp/package-assets-vscode-2026-12-19T04-04-46-500Z.txt)。原 Mac 失败包已另存 `tmp/vcsop-b1-vscode-before-v05-fix.vsix`，不得把旧包当作新包。Windows 构建使用 `tmp/node-portable/` 临时 Node，不新增依赖。

### 2.4 Chrome“打开 → 从框架新建”一直加载框架：修复与回归

Console 的 `frameworkManager.js:60 Cannot set properties of null (setting 'value')` 是真实初始化 Bug：名称 input 只在选定框架、渲染详情后才动态创建，`showFrameworkCreate` 一开始就访问 `frameworkCreateName.value/disabled`，中断整函数，列表停在“加载框架…”。现已移除过早访问，重置 `createState.framework=null`，并用安全 `disableCreate()` 仅操作存在的按钮；其余确认按钮引用也安全化。

新增 `test/framework-modal.test.js`：用最小 DOM 桩执行真实模块体，验证“名称字段尚未创建也能读取索引并加载第一框架”和“框架 API 缺失不打开弹窗、不抛异常”。该2项已加入 `npm test`；本轮单独运行2/2通过，完整八文件运行也通过。

**Mac 界面复测：**

1. 独立服务模式：停止旧 `node server.js`，在当前源码目录重启；Chrome 强制刷新 `Cmd+Shift+R`。打开 DevTools → Network，确认 `frameworkManager.js`、`core/frameworks.js`、`framework-instantiate.js` 不是 `(disk cache)` 的旧版本，`/templates/frameworks/index.json` 返回200。
2. 文件面板“从框架新建”：应自动显示4套框架并选中第一套、显示骨架、变体、可编辑文件名和启用确认按钮；切换4套框架/变体/改名均正常，不继续停在“加载框架…”。
3. 创建唯一测试文件，确认根R/其余继承、children顺序、源框架未修改；同名测试提示改名且不覆盖、不自动加序号。再打开只读“框架管理”切换/刷新/关闭。
4. VS Code/Obsidian 必须安装本轮重新构建的包，不能继续打开旧源码副本；安装/重载/强刷后重复以上2～3步，并记录 H-01。

若仍失败，附完整 Console 第一条报错、Network 返回的框架索引/资产状态及 `logs/client.log`，不能只反馈“一直加载”。

### 2.7 底栏遮挡与折叠后大空白修复（2026-12-19，Mac视觉待验收）

用户指出 Deck 底部文本被“选中节点数”等状态底栏遮挡；四区折叠后 Deck 与底栏之间出现巨大空白。根因是 `.opt-footer` 固定覆盖滚动区，同时 `.opt-container min-height:100vh` 在短内容时强制撑满视口。不是 Deck 生成失败。

修复：底栏移入 `.opt-container` 正常流末尾，始终紧跟 Deck；`position:sticky;bottom:0;flex:0 0 auto;width:100%;margin-top:3px`，长页面滚动时按钮可见且自身占位，不再覆盖末项。容器 `min-height:0`，移除 `padding-bottom:52px`；预览弹窗仍为独立 sibling，不进入底栏。HTML/CSS缓存为 `v=2026121903`。未改 todo v2、parser、主指令/规则选择、Module或生成接口。

**Windows非Mac证据：** 九文件 **129/129、fail 0、退出码0、146714.5995ms**，`tmp/vcsop-footer-full-test.log`；布局/Deck/框架弹窗重点 **22/22、退出0**，`tmp/vcsop-footer-targeted-test.log`。新增1项真实 HTML 树/CSS 回归，检查底栏紧跟 Deck、容器末尾、sticky占位、预览弹窗不嵌套及旧高度规则不复发。HTML ID唯一、div/CSS平衡和控件/缓存参数静态检查通过。

**最新实际VSIX：** `release/vibecodingsop-1.0.22.vsix`，**811128字节、188条目、33项必需资产、构建/资产/独立核验退出0**；SHA-256 `b6fc796ff15539ddcfe06543a311f75f4d594832869340d5d1adb31fb6650c0f`。ZIP CRC/无重复/NFC/无用户数据通过，7个关键文件（含package.json）逐字节等于当前源码，包内npm测试入口9文件，test源码不进入发布包。构建 `tmp/vcsop-exitcode-release-build-vscode.log`、独立资产 `tmp/vcsop-exitcode-release-assets-vscode.log`、报告 `tmp/package-assets-vscode.json` 和 `tmp/package-exitcode-vsix-verify.json`。

**视觉限制：** 尝试本机无头 Edge/Chrome 127.0.0.1 只读预览，均被宿主策略403拒绝，页面未加载、无截图，`tmp/vcsop-footer-browser.log` 仅为该诊断；不宣称Windows视觉通过。Mac需重启当前服务并强刷，VSCode/Obsidian安装本轮重建包，按布局方案第4节检查短内容贴紧、长内容末段不遮、700宽底栏换行与三宿主。DOM测量不能替代Mac视觉验收。

### 2.6 前一轮实际 VSIX 与源码一致性（1.0.22旧构建；底栏修复后最新见2.7）

执行：便携 Node `v24.21.0` 直接运行 `scripts/build-vscode.js`，发布版本为 `1.0.22`。项目运行时白名单先复制到 `tmp/vscode-package-staging`，vsce使用绝对 `process.execPath`，成功后清理暂存。这里绕开的是Windows NAS/UNC下CMD子进程目录不支持，不是改发布功能或Mac命令。

**本轮实际VSIX：** `release/vibecodingsop-1.0.22.vsix`，**810041字节、188条目（186个extension文件+2个根元数据）、33项必需资产、退出码0**；SHA-256 `88b026597e6e79bb0e7178e45784ac76955f95f242b5d46d35bbd887ccc1afd3`。独立ZIP CRC/无重复/NFC/无用户数据检查通过，包内 `layout.js`、优化HTML/CSS、Deck及规则模块逐字节等于当前源码。日志 `tmp/vcsop-layout-a-build-vscode.log`、`tmp/vcsop-layout-a-assets-vscode.log`；报告 `tmp/package-assets-vscode.json`、`tmp/package-exitcode-vsix-verify.json`。旧1.0.21记录仅作历史，不得复用为Mac安装包。

独立命令的等价形式（Mac改用系统node，VSIX路径按当前版本）：

```bash
VSIX=$(ls -t release/vibecodingsop-*.vsix | head -1)
printf '验证包：%s\n' "$VSIX"
node scripts/check-package-assets.js --vsix="$VSIX" \
  --report=tmp/package-assets-vscode.json \
  > tmp/vcsop-layout-a-assets-vscode.log 2>&1
rc=$?; printf 'assets exit=%s\n' "$rc"; tail -n 25 tmp/vcsop-layout-a-assets-vscode.log; test "$rc" -eq 0 || exit 1
```

Windows独立检查：**33项资产通过，退出码0**，日志 `tmp/vcsop-layout-a-assets-vscode.log`。Python标准库 `zipfile.testzip()` 为 `None`（CRC无错），188条目无重复、全部NFC、无用户数据；关键6个文件逐字节与当前源码一致：`src/pages/prompt-optimization/layout.js`、`styles/prompt-optimization.css`、`prompt-optimization.html`、`js/deck-framework.js`、`src/pages/prompt-optimization/index.js`、`src/pages/prompt-optimization/deckRules.js`。每个文件哈希/字节数在 `tmp/package-exitcode-vsix-verify.json`；包内HTML样式参数为 `v=2026121902`。

Mac仍必须按V-01～V-05重新构建并安装本轮自己的包，`Cmd+Shift+R`强刷，完成三宿主R-A/H与布局视觉；Windows包不能替代Mac安装。Obsidian本轮实际构建安装和Vite仍未执行，未commit、未发布、未进入D4/D5。

### 2.5 前一轮布局A与 C 整子树修复证据（128项；最新见2.7）

用户确认布局A + C整子树。布局新增 `src/pages/prompt-optimization/layout.js` 与 `test/optimization-layout.test.js`；四区域默认展开，标题栏可点击折叠，Deck宽屏双列/≤860px单列，折叠仅本次会话。`prompt-optimization.html` 样式缓存参数为 `v=2026121902`。C及其全部后代不进入正文/Journal/汇总/行动项/逾期诊断，JSON仍保留结构定位：后代 `excludedFromContent=true`、`cancelledBy` 为C根id，自身 `cancelled` 仅表示Status=C。只选取消后代的正文也不泄露。

Windows 非 Mac 证据：

- **九文件128/128、fail0、退出0、176284.4575ms**，日志 `tmp/vcsop-layout-a-full-test.log`；新增1个Deck取消整子树测试、3个布局DOM回归。
- 重点三文件（Deck、布局、框架弹窗）**21/21、退出0**，`tmp/vcsop-layout-a-targeted-test.log`。
- **83个源码JS真实CJS/ESM语法83/83、退出0**，`tmp/vcsop-layout-a-node-check.log`。
- HTML ID唯一、div/CSS括号平衡、控件ID和样式参数静态检查通过。DOM不是浏览器视觉测量，Mac必须验证实际尺寸/宿主。**后续底栏正常流sticky修复已取代本节的固定底栏实现；以2.7的129/129、缓存v=2026121903和最新VSIX为准，本节128项是历史证据。**

Mac 先重新启动当前源码，`Cmd+Shift+R` 强刷；若用VS Code/Obsidian，本轮包重构建后安装，不能沿用旧iframe。R-A03按C整子树预期，不按旧“仅自身”验收。布局视觉步骤见 [布局方案](./VCSOP-Optimization布局优化方案.md)第4节与H-06：窗口900×650、700×600、较宽窗口，默认展开/滚动/固定底栏不遮按钮，逐个折叠并检查选择不丢，宽屏双列/≤860px单列，关闭iframe再开恢复展开。

本轮实际1.0.22 VSIX及源码一致性证据见2.6，不把Windows包当作Mac安装证据。Windows NAS/UNC下CMD子进程不支持当前目录，npm包装命令未完成；最终直接调用绝对便携Node的 `scripts/build-vscode.js` 成功。Mac仍按V-05使用原npm命令。

### V-02 全部自动测试

```bash
npm test > tmp/vcsop-b1-test.log 2>&1
rc=$?
printf 'V-02 npm test exit=%s（0=通过）\n' "$rc"
tail -n 25 tmp/vcsop-b1-test.log
test "$rc" -eq 0 || exit 1
printf 'V-02 最后检查退出码=%s\n' "$?"
```

预期：先看到 `V-02 npm test exit=0`，再看到 `V-02 最后检查退出码=0`；日志 `fail 0`，最新共 **129项**，没有未处理的拒绝或残留测试失败。终端没有退出码输出时，先确认执行的是本版命令，而不是只复制了旧的一行 `npm test | tee ...`。测试入口共9个文件：

```text
test/parser.test.js
test/server.test.js
test/vcsop-data.test.js
test/deck-framework.test.js
test/framework-instantiate.test.js
test/package-assets.test.js
test/library-defaults.test.js
test/framework-modal.test.js
test/optimization-layout.test.js
```

这些测试覆盖 children 顺序、Level/LevelOrder、子树范围、Module、进度复盘、诊断、主指令/规则快照、阶段边界、知识清单、md/json 成对保存、冲突、并发、回滚、框架实例化、资产打包，以及内置 Library 补齐/备份/BOM/幂等。重点手工复测回滚用例：

```bash
node --test --test-name-pattern='第二份提交失败' test/server.test.js \
  > tmp/vcsop-b1-pair-rollback.log 2>&1
rc=$?; printf 'pair rollback exit=%s\n' "$rc"; tail -n 25 tmp/vcsop-b1-pair-rollback.log; test "$rc" -eq 0 || exit 1
```

预期：模拟第二份提交失败时，第一份已被回滚，目录无 `.tmp`，没有 journal 成功调用。

### V-03 源码发布资产

```bash
npm run check:package-assets > tmp/vcsop-b1-assets-source.log 2>&1
rc=$?
printf 'V-03 assets exit=%s\n' "$rc"
tail -n 25 tmp/vcsop-b1-assets-source.log
test "$rc" -eq 0 || exit 1
```

预期退出码 `0`，报告 **应有 33 个文件**。当前源码应核对为：Library 15 条（14 general、1 llmInstruction、0 rule），15 个被引用 MD，1 个宿主补齐模块，4 套框架。`prompt/template/test.md` 不是 Library 引用文件，但 Obsidian 目录完整复制时也应在包中。

发布必需文件由脚本逐项扫描，不能只看“复制目录成功”：

| 类别 | 应存在文件 |
|---|---|
| Library | `prompt/promptTemplateConfig.json`、`prompt/promptTemplateLibrary.json` |
| 全部引用模板 | Library 中每条 `promptTemplateContent.file` 对应 MD；含 `prompt/template/内容框架→完整底稿-1.0.0-20261219.md` |
| 宿主升级 | `js/library-defaults.js`，Obsidian 包内同名路径、VS Code `extension/js/library-defaults.js` |
| 框架 | `templates/frameworks/index.json`、`framework.schema.json` |
| 四套框架 | `generic`、`academic-research`、`paper-reading`、`book-reading` 各自的 `framework.json`、`outline.md`、`README.md` |

### V-04 Obsidian 包

```bash
npm run build:obsidian > tmp/vcsop-b1-build-obsidian.log 2>&1
rc=$?
printf 'V-04 build exit=%s\n' "$rc"
tail -n 25 tmp/vcsop-b1-build-obsidian.log
test "$rc" -eq 0 || exit 1
npm run check:obsidian-assets > tmp/vcsop-b1-assets-obsidian.log 2>&1
rc=$?
printf 'V-04 assets exit=%s\n' "$rc"
tail -n 25 tmp/vcsop-b1-assets-obsidian.log
test "$rc" -eq 0 || exit 1
```

预期：构建产物是 `release/vibecodingsop/`，两次检查退出码 `0`，33 个必需文件全部存在，报告在 `tmp/package-assets-obsidian.json`。不能复用旧 `release` 目录或旧包作为证据；应使用本轮重新构建产物。

### V-05 VS Code 实际 VSIX

```bash
npm run build:vscode > tmp/vcsop-b1-build-vscode.log 2>&1
rc=$?
printf 'V-05 build exit=%s\n' "$rc"
tail -n 25 tmp/vcsop-b1-build-vscode.log
test "$rc" -eq 0 || exit 1
VSIX=$(node -e 'const fs=require("fs");console.log(fs.readdirSync("release").filter(x=>/^vibecodingsop-.*\.vsix$/.test(x)).map(x=>"release/"+x).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs)[0]||"")')
echo "验证包：$VSIX"
if [ -n "$VSIX" ] && [ -f "$VSIX" ]; then printf 'VSIX检查退出码=0\n'; else printf 'VSIX检查退出码=1\n'; exit 1; fi
node scripts/check-package-assets.js --vsix="$VSIX" \
  --report=tmp/package-assets-vscode.json > tmp/vcsop-b1-assets-vscode.log 2>&1
rc=$?
printf 'V-05 assets exit=%s\n' "$rc"
tail -n 25 tmp/vcsop-b1-assets-vscode.log
test "$rc" -eq 0 || exit 1
```

预期：`V-05 build exit=0`、`VSIX检查退出码=0`、`V-05 assets exit=0`，**33 个必需文件**。构建前确认根目录没有 `.vscodeignore` 与 `files` 混用，脚本只使用本地 vsce 的 bin，不经 `out/main.js`（它仅导出函数、不运行 CLI）。构建会先复制白名单到 `tmp/vscode-package-staging` 并自动清理。脚本读取实际 ZIP 中央目录、核对全部必需 `extension/...` 文件、CRC 与大小。包内应有 `extension/prompt/**`、`extension/templates/frameworks/**`、`extension/js/library-defaults.js`；不得有用户 todo、`.historylog`、`.bak`、日志。修复/真实 Windows 结果见2.3，Mac 必须重跑本节并安装本轮包。

## 3. 浏览器 / 独立服务的功能验收

### 3.1 启动、准备一份小型测试树

先确认 Mac 项目是最新源码，按 V-01～V-05 完成命令。下面的服务日志放在项目 `tmp/`：

```bash
cd "/替换成真实路径/VibeCodingSOP"
node server.js > tmp/vcsop-b1-server.log 2>&1
```

另开 Terminal，服务启动时会打印 `WORK_DIR / TODO_DIR / BAK_DIR / PROMPT_DIR`。Chrome 打开 `http://localhost:5501`，按 `Cmd+Shift+R` 强刷；局域网用 `http://192.168.0.212:5501`，IP 变动时以实际地址为准。一个工作目录只保留一个服务。

先在文件面板打开测试 todo，或新建并保存 `b1-accept-<当天日期>.md`。只在测试文件中建下列树，不修改真实研究导图：

```text
总研究 R
├── A 第一章 R      正文：这是第一章事实A
│   ├── A1 F         正文：第一节事实A1
│   └── A2 F         正文：第二节事实A2
├── B 第二章 R      正文：这是第二章事实B
│   ├── B1 F         正文：第一节事实B1
│   └── B2 P         正文：这是一个提示P
├── 模块甲 F         正文：模块甲事实
└── 模块乙 F         正文：模块乙事实
```

点击节点选中，多选按现有画布操作。元数据整合区的每条记录就是一个节点；Title/正文保存后应先同步到 Optimization。没有准备好的元数据可留空，先核对结构，不编造资料。

**统一查看方法：** 先选至少一个节点，在“Deck 规则来源（内容框架）”选主 LLM 指令，再点底部 `Deck（内容框架）`。按1.2节展开“查看机器快照（只读）”。“MD 应…”指预览摘要已生成的包，确认保存后在 HistoryLog 对应 `.md` 核对；没有确认时不写真实文件。

### 3.2 结构、范围、角色（R-A01～R-A03）

#### R-A01 同级顺序必须等于画布顺序

1. 选择“总研究”，按1.2节打开机器快照。记下根下顺序 A → B → 模块甲 → 模块乙。
2. JSON `structure.nodes` 的一级节点应保持此顺序，`level` 全为1，`levelOrder` 分别为1、2、3、4；根 `level=0`、`levelOrder=0`。
3. A 的两个子节点应 A1 → A2，`level=2`、`levelOrder=1/2`；换到 B 下，B1 → B2 又回到1、2。`parentId` 应等于父节点完整 `id`，不是标题。
4. 画布把 A2 拖到 A1 前，重新预览，A2 的 `levelOrder` 应为1；不要拖到 B 下，便于核对同级重排。最后拖回原位置。
5. 对照 MD“L=1；LevelOrder=…”和 `path=总研究 / A / A1` 注释，顺序与 JSON 一致。

证据：`tmp/vcsop-b1-deck-nodes.txt` 或机器快照、交换前后 JSON。不能按 UUID、标题或 Priority 排序。

#### R-A02 未选、中层单选、多选和根选择

1. 画布空白处取消全部选中，点 Deck：Toast“请先在画布选中至少一个节点（G2）”，不出现预览、不新增 HistoryLog 文件。
2. 只选 A1：范围行“已选1节点；范围含1个节点；纳入框架1个；祖先上下文…”应一致，JSON 输出 A1 完整子树；祖先根/A 的 `contextOnly=true`、`body=''`，路径保留。取消预览，不落盘。
3. 清空后依次选 A1、B1：JSON 按原树 A1 → B1 合并，不按点击顺序；两条 `selected=true`，无重复 id。
4. 再同时选 A 与 A1：只合并 A 子树一次，不输出两份 A1；最上层选中范围 A 保留正文，A1 不变成祖先上下文。
5. 只选根“总研究”：明确选中的根整树；根不是自动推断的上下文，根及后代正常输出。

证据：每次范围行与 JSON 节点 id 列表。每个子项可点预览“取消”，避免留下未确认状态。

#### R-A03 P 在章层、空正文与取消节点

1. 画布将 B2（P）提升到根下，成为章层 P；选根预览。MD 应显示 P 的“备注/附录”角色，原树章节顺序不变，出现 `P_CHAPTER` 诊断，不报错退出。
2. 测试树加“空正文测试”，不填 body。选根后诊断包含 `NO_BODY`，该节点不编造内容，其余节点仍可输出。看完删除测试节点。
3. 把“模块乙”Status 改 C，在其下加“取消下正常项”，给它填写唯一正文。选根预览：范围行显示取消根1个、取消整子树排除2个（C自身+正常子项）；JSON `structure.nodes` 仍含这两条，`excludedFromContent=true`，子项 `cancelled=false`、`cancelledBy=取消根id`、body为空、journal为空。
4. **C策略B（已确认）：** C及全部后代不进入正文/汇总/行动项/逾期诊断，但保留结构定位。MD仍可看到子项标题，不能看到唯一正文；取消不算D。只选“取消下正常项”也不泄露正文，范围行显示范围内取消祖先1个。自动测试见2.5。

证据：JSON 对应节点 `cancelled/body/meta.status` 与诊断截图。保留测试子节点，不删真实节点。

### 3.3 Module、进度复盘、指令与规则（R-A04～R-A08）

#### R-A04 Module 汇总：附录与专题章

1. 在测试树给 A1、B1、模块乙三个不同层级节点填同一非空 Module，如“数据采集”。保存元数据，确认 Optimization 自动刷新。
2. 选根，`Module 专题` 保持“附录汇总（默认）”，生成预览。MD 只有一组“数据采集”汇总，列出3个关联节点，状态/主线分布、超期数与元数据一致；结论保留 `{{待补}}`。
3. 改“独立专题章（原树章之后）”，重新预览。新专题章在原树章节之后、附录之前；原树 A → B → 模块甲 → 模块乙顺序及 JSON `structure.nodes` 不因此重排。
4. 切回默认附录，取消预览；重复 Module 不重复专题。

证据：两份 MD 章标题顺序、汇总关联数量。

#### R-A05 进度总览与总结复盘

1. 测试树准备 Status=N、O、D、U 四个可行动节点各1个，选根生成预览。
2. 展开机器快照，在 `summaries` 找进度/复盘汇总（完整键名以实际快照为准）。MD“进度总览”与“总结与复盘”应含当前进展、不足与风险、下一步计划、所需资源与待决问题；状态计数、主线计数正确，Priority 只作统计/建议，不重排原树。
3. 给一个节点填早于今天且 `created + estDays` 已过期的日期，保留正常天数；该节点出现在超期风险/下一步。根是总任务，参与统计，但不计为可执行的逾期子任务。
4. 可另加缺 `created` 或空 `estDays` 节点：出现 `OVERDUE_UNKNOWN` 警告，不猜日期。看完恢复测试值。

证据：元数据截图、JSON 汇总对象、MD 复盘段落。此设计可用于以后的进度汇报，但本轮不改树序。

#### R-A06 主指令必须恰好一个

1. 保持节点已选，主指令选“请选择 LLM 指令模板”，点 Deck：明确 Toast，不出现预览、不保存。
2. Library 选内置“内容框架→完整底稿”，确保用途为 `llmInstruction`；general 旧模板不能当主指令。
3. 备份 Library，复制临时测试模板，把正文清空并保存，用途改 `llmInstruction`，在 Deck 选它。点 Deck 应明确阻止，不落盘。
4. 删除临时空模板、刷新规则来源，改选有效主指令后预览成功。需要时用备份恢复测试前 Library，禁止未备份就删真实模板。

证据：Toast、用途显示、没有新增 HistoryLog。每次恰好1个有效主指令，非法主指令不能回退 general。

#### R-A07 补充规则默认无、可选、可排序

1. Library 备份后新建两份 MD：“测试规则甲/乙”，用途 `rule`，正文分别“引用必须可追溯”“缺失资料保留 {{待补}}”。填必填名称/类型等。
2. 回 Optimization，刷新 Deck 规则来源。初始已选规则计数为0，没有默认全选。
3. 勾选甲→乙，已选列表应“甲 → 乙”；重新生成，JSON `instructions.libraryRules` 或 MD 规则顺序与已选一致。再乙→甲重生成，顺序应改变。
4. 点已选行↑/↓/×，顺序和删除立即变化；旧 Builder 模板区勾选与 Deck 互不覆盖。
5. 规则里的新标题不新增树章节，不覆盖节点事实。

证据：选择截图、预览规则顺序。默认规则仍为空，规则不做全选。

#### R-A08 工作区只带清单

1. 在测试 WORK_DIR 工作区勾选一个 MD，末尾加唯一字符串 `DECK_BODY_SHOULD_NOT_BE_EMBEDDED_20261219`。不要用隐私全文做验证。
2. 生成 Deck 预览，在机器快照查 `knowledgeBase.mode=file-list`，`files` 只有路径/大小/实际存在的类型。
3. 预览全文或保存后的 MD/JSON 搜索该字符串，**不应出现文件全文**；应看到路径及“请一并上传实际文件”提示。
4. 测试文件最后清理，不影响真实知识文件。

证据：清单对象、搜索无全文。LLM 不能读取本地路径，将来交给 LLM 时还要实际上传附件。

### 3.4 保存、旧功能与框架（R-A09～R-A18）

#### R-A09 成对保存与同名冲突

1. 选有效主指令，预览后点“取消”，HistoryLog 无新增。再次生成并点“确认成对保存”：新增同基名 `.md/.json` 两条，Toast 显示结果，节点 Journal 新增该组引用，HistoryLog 自动刷新。
2. 手动冲突：同一秒内重新生成并确认时可能同名；若出现，Toast 应说明“本次 md/json 均未保存、journal 未更新”。不覆盖、不自动加序号。若已经跨秒，得到新名字是正常行为，不据此判定冲突通过或失败。
3. 同名/并发保护由自动测试保证。记录 `tmp/vcsop-b1-test.log` 的成对保存/同名测试项，不依赖手工挤同一秒来判定代码。

证据：HistoryLog 成对文件、Journal、冲突 Toast。失败时附日志，不把半份文件手动“凑成功”。

#### R-A10 回滚只读自动测试

1. 按1.1节运行全量测试，另执行：

```bash
node --test --test-name-pattern='第二份提交失败' test/server.test.js > tmp/vcsop-b1-pair-rollback.log 2>&1
echo "exit=$?"
tail -n 25 tmp/vcsop-b1-pair-rollback.log
```

2. 预期 `exit=0`、`fail 0`，第一份提交回滚、无 `.tmp` 残留、journal 不追加。测试夹具在项目 `tmp/`，不碰真实数据。

证据：日志回滚断言与 `pass`。不在真实 WORK_DIR 制造写失败。

#### R-A11 旧 Builder 保持原功能

1. 同一测试选中节点点 `Builder-md`、`Builder-json`：旧文件仍生成、旧命名不变，不要求先选 Deck 主指令。
2. 旧输出保持原数据包结构，Journal 引用只指向旧 Builder 文件；Deck 文件和选择不混入。
3. 重复选根检查同级顺序，旧 Builder 不再按 UUID 前缀排序，LevelOrder 不被打乱。

证据：新旧文件名/JSON 结构对比、journal 路径。不让 Deck 替换旧按钮。

#### R-A12 阶段 A 数据边界

1. 打开已保存 Deck JSON，按实际顶层核对 `schema/structure/instructions/summaries/knowledgeBase/bundle`，确认没有阶段 B/C 的 `framework`、受众、叙事、页数、视觉模板、layout 数据。
2. 节点 `body` 是 todo 原文，不新写 `vcsop-deck` 围栏；生成/预览不调用 LLM API。
3. **只检查 JSON 键/结构，不在整份 MD 搜禁词。** 用户规则可以合法提到“PPT/layout”等，不会因此生成视觉数据。

证据：JSON 顶层键截图、生成前后 todo 原文不变。阶段 A 是中性内容框架，不是完整底稿。

#### R-A13 从四套框架新建导图

1. 文件面板点“打开”，找“从框架新建”。弹窗自动显示4套框架，不停在“加载框架…”。
2. 依次选 `generic`、`academic-research`、`paper-reading`、`book-reading`，勾选完整骨架。每套填唯一测试文件名并确认；没有完整骨架/变体时选实际存在的变体，不声称选项一定存在。
3. 四份文件分别打开，保存无 v2 错误；根 R，其余按框架 R/F/P，children 顺序与 outline 一致，UUID 全新建。
4. 同路径再次创建，应提示改名/冲突，不覆盖、不自动加序号；已有文件打开/保存正常。源 `templates/frameworks/` 不变。

证据：测试文件名、类型/正文截图、冲突提示。框架是建图任务骨架，不自动插入 Deck 章节。

#### R-A14 新建正文与元数据边界

1. 打开刚建 todo，点击含 hint/example 的节点，看正文预览或保存后 MD。提示/例子为引用块 `>`，保留 `{{占位/待补}}`，不编造事实。
2. 根正文有来源、变体、质量检查；根 R，其余继承框架；UUID/Level/LevelOrder 元数据只读正常。
3. 查看 todo 源文件，不出现框架视觉、页数、slideRole、layout、rel 字段，也不把框架提示误写成节点注解；不自动选 Deck 主指令。

证据：根/子节点截图、todo v2 原文。以上是建图提示，不是阶段 A 视觉数据。

#### R-A15 框架管理只读

1. 同一文件面板打开“框架管理”，点4套框架，切换变体/质量检查。
2. 点刷新仍可用；只允许查看、打开源文件/复制路径，不应有新增、删除、导入、编辑后保存框架的入口。
3. 打开源文件只读核对；改测试 todo 后刷新管理，不写 todo/框架，不新增 localStorage 格式。

证据：只读按钮与刷新截图。框架维护用外部编辑器，改前备份。

#### R-A16 Obsidian 包必需资产

1. 执行 V-04，打开 `tmp/package-assets-obsidian.json`：`ok=true`、`missing=[]`、`errors=[]`、33项必需资产。
2. 包内 `prompt/**`、被引用模板 MD、`js/library-defaults.js`、`templates/frameworks/**` 存在；无用户 todo、`.historylog`、`.bak`、验证日志。
3. 此步只证明打包完整；实际静态读取和功能按 H-01～H-03 安装验证。

证据：日志、报告、包内清单，不只数源码目录。

#### R-A17 VS Code 实际 VSIX

1. 执行 V-05，用实际构建的最新 `release/vibecodingsop-*.vsix`，打开 `tmp/package-assets-vscode.json`。
2. 预期 `ok=true`、`missing=[]`、`errors=[]`、33项必需文件；中央目录 CRC 正确，无重复/NFC异常、用户数据/开发目录/日志。
3. 记录包名、字节数、构建时间，下一节安装这个包，不用旧包。

证据：ZIP 报告与构建日志。Mac 本轮重构建，Windows 包不能替代 Mac 安装证据。

#### R-A18 升级旧 Library 只补缺失主指令

1. 备份当前 WORK_DIR。首次升级测试用旧 WORK_DIR 的**副本**作宿主工作目录，避免改写真实 Library。
2. 原库含14条 general、缺 p15。启动当前宿主，Library 保留原顺序、普通模板、用户改过的用途，只补缺失“内容框架→完整底稿”，用途 `llmInstruction`，不自动选中。
3. 查 WORK_DIR 的 `todo/.bak/promptTemplateLibrary.*.default-merge.bak`，它应是升级前原库，保留 BOM/原字节；日志记录补齐数量。
4. 不改库再重启：已有 p15 时不重复写库/备份。把 p15 改 general 后不强制改回；用户另选有效主指令或自行恢复角色。
5. 空目录测试另用唯一空目录，首次安装释放完整默认库；不用空目录规则误判用户升级保留。

证据：升级前后库、备份、宿主日志，不只数源码文件。

## 4. Chrome 插件 / Obsidian 插件回归（不能只测独立服务）

先完成 V-01～V-05 和独立服务 R-A，再安装**本轮重构建**的包。VS Code Webview iframe、Obsidian Electron iframe 与 Chrome 是不同宿主，分别执行 H01～H07。

### 4.1 怎样进入插件并打开开发者工具

Obsidian 更新：

```bash
npm run build:obsidian -- --install="/替换成真实Vault/.obsidian/plugins/vibecodingsop" > tmp/vcsop-b1-obsidian-install.log 2>&1
echo "exit=$?"
tail -n 25 tmp/vcsop-b1-obsidian-install.log
```

1. 目标只指向插件目录，不指向 Vault 根或 `EdPau3` 数据目录。退出0后在 Obsidian 设置 → 第三方插件停止/重载 VibeCodingSOP，重开视图。
2. 设置 → 第三方插件 → VibeCodingSOP → 选项 → “VibeCodingSOP 设置”，在“服务状态与控制”确认端口只在运行中显示，用启动/重启按钮更新旧实例。
3. 左侧 Ribbon 或命令“打开 VibeCodingSOP”开视图。`Cmd+Option+I` 或命令“开发者工具: 打开开发者工具”打开 Console，上下文选主页面或 `prompt-optimization.html`，不是 Obsidian 外层。

VS Code：

1. 扩展面板右上角 `...` → “从 VSIX 安装”选本轮验证包，安装后 Command Palette 执行 `Developer: Reload Window`。
2. 左 Activity Bar 开 VibeCodingSOP 侧边栏，用“打开思维导图”；未配置时先“选择工作目录”选独立测试目录。独立 Node 占端口时先停止，不启动第二实例。
3. Command Palette 执行 `Developer: Toggle Developer Tools`，Console 上下文切到 `prompt-optimization.html`。

两边勾 Console 的 `Preserve log`。H-03 在 iframe Console 用相对路径请求，确认资产来自宿主服务，不是另一个旧 Node。

### 4.2 H-01～H-07：逐项怎么做

#### H-01 宿主内框架新建与管理

1. 宿主 Prompt → Optimization 正常后，工具栏“打开”文件面板进入“从框架新建”。
2. 4套框架/变体/骨架加载，能选中/改名/取消；从“框架管理”切换/刷新/关闭。
3. Network 中 `/templates/frameworks/index.json` 及框架 `framework.json/outline.md/README.md` 返回200，无404/白屏，Console 不抛 `Cannot set properties of null`。

证据：截图、Network、Console。此步不用创建真实文件。

#### H-02 宿主内 Deck 全链路

1. 宿主开测试树，选根，Optimization 选有效主指令，规则默认无，预览确认成对保存。
2. HistoryLog 立即新增 `.md/.json` 两条，Journal 正确；切 HistoryLog 或触发 `RELOAD_HISTORYLOG` 后不显示旧列表。
3. Title/正文同步正常，规则区折叠/展开不丢选择；Console 无 origin、undefined、postMessage、message channel 报错。

证据：成对文件、Journal、刷新截图；这是实际 iframe 消息链，不只是单元测试。

#### H-03 宿主内置资产静态检查

在已运行宿主 iframe Console 粘贴：

```javascript
Promise.all(['/templates/frameworks/index.json', '/prompt/promptTemplateLibrary.json', '/js/library-defaults.js']
  .map(async p => { const r = await fetch(p, {cache: 'no-store'}); return [p, r.status]; }))
  .then(rows => console.table(rows));
```

预期三条200，返回真实 JSON/JS 而非旧版文件。截图记录，并由宿主侧边栏/设置确认端口来源，不能只凭 localhost 能打开就认定是宿主包。

#### H-04 宿主升级已有 WORK_DIR

1. 4.1节加载新包，打开已有 WORK_DIR（非空），按 R-A18 检查 Library 顺序/用途保留、只补 p15。
2. 查宿主日志 `logs/server.log`、`logs/client.log` 的补齐信息，原库备份在 `todo/.bak/`。
3. 已有 p15 时重载/重启不重复写库/备份。补齐失败只告警、服务仍可启动；失败附日志，不覆盖原库。

证据：前后库、备份、宿主日志。不要把已补好的库当“从14条升级”，必要时用备份副本。

#### H-05 旧保存、暂存、备份恢复回归

1. 新测试 todo 选节点改 Title/正文并保存，关闭再开内容/uuid 不丢。触发自动保存一次，`todo/.historylog/` 文件无 v2 错误。
2. 再改一处触发暂存，在应用暂存恢复界面恢复，对应 uuid 的 body/meta/journal 回来；关窗口再开暂存仍在。
3. 日志面板打开备份恢复界面，查看测试文件备份；恢复前再备份当前文件，恢复后对应那次版本，失败有提示。

证据：保存/暂存/备份前后文件差异，不清空真实数据制造回滚。

#### H-06 D3 旧功能回归

1. Library 搜索/类型/标签/模型/作用域筛选、常用折叠、组内拖拽排序；拖后重开刷新，序号1..N保存，常用置顶不拖、不跨组。
2. Optimization 右栏改 Title/正文，保存后卡片约1秒内同步，无需切 Library 再回来；规则区折叠/展开不丢主指令/规则。
3. 点旧 `Builder-md`、`Builder-json`，文件可读；HistoryLog 筛选/分页/上一页/下一页/回到首页/回到尾页正常。
4. 目录折叠按钮不遮挡，正文间距符合布局方案验收；Table 只读、不能编辑，亮暗主题工具栏高对比。

证据：逐项截图、前后排序、Builder 文件、分页状态。新 Deck 不替换旧 Builder。

#### H-07 服务控制与视图重开

1. 宿主设置停止 → 确认完成 → 启动/重启：只操作自有实例，不杀独立 Node/其他宿主。EADDRINUSE 显示原因，不杀占用者。
2. 关闭视图不停自有服务，重开能重连；重启宿主服务后重复 H-01/H-03，不卡“正在启动”。
3. 切工作目录前保存，切到独立测试副本再重启；Library/todo/HistoryLog 路径随新目录正确，已有 p15 不重复补齐。
4. 观察一段时间，服务状态无无限轮询/日志刷屏；关闭设置页退订，等待5秒后没有持续状态更新。

证据：状态截图、服务日志、端口请求。停止/重启确认弹窗不能绕开。

## 5. 内置 Library 更新：旧目录不会“只有 MD 文件却无模板卡片”

旧宿主的默认复制只补缺失文件，已有 `promptTemplateLibrary.json` 不会整体替换。本轮 `js/library-defaults.js` 在宿主启动时补齐缺失的 llmInstruction 条目：先复制缺失 MD，再补用户库中缺失的内置主指令；写入前备份，临时文件原子 rename，失败保留原库。

这项行为不把 general/rule 全部重新加入，不覆盖用户改过的 p15 角色，不自动选中。旧用户库若已有 14 条 general、缺 p15，升级后应显示 15 条 Library、1 个主指令；若用户早已改过角色，以用户现有条目为准，不保证恢复出厂 15 条。真正的补齐证据是宿主日志加原库备份，而不是只在源码目录数 MD 文件。

自动测试覆盖：首次释放完整库、只补缺失主指令、保留普通模板和顺序、BOM 原字节备份、幂等不重复备份、坏 JSON 不覆盖、rename 失败原库回滚与临时文件清理。真实宿主升级则按 R-A18/H-04 核对。

## 6. 失败时提交什么

失败项请提供编号、实际结果、期望结果、Console 截图/完整报错。日志全部从 `tmp/` 取：

```text
tmp/vcsop-b1-node-check.log
tmp/vcsop-b1-test.log
tmp/vcsop-b1-assets-source.log
tmp/vcsop-b1-build-obsidian.log
tmp/vcsop-b1-assets-obsidian.log
tmp/vcsop-b1-build-vscode.log
tmp/vcsop-b1-assets-vscode.log
tmp/vcsop-b1-obsidian-install.log
tmp/vcsop-b1-server.log
tmp/package-assets-obsidian.json
tmp/package-assets-vscode.json
```

宿主日志在工作目录 `logs/server.log`、`logs/client.log`。附库升级备份所在路径；涉及节点结构时附对应 Deck JSON，不附私人正文截图。

## 7. Mac 通过后的记录

把执行日期、Node/npm 版本、全部 R-A/H 编号的通过结论、实际包名、日志路径记录在本文件末尾。出现失败先只修复失败项并复测，不能把旧日志当成本轮结果。

```markdown
## Mac 验证结果

- 日期：待填
- 环境：macOS / Node __ / npm __
- V-01～V-05：待填
- R-A01～R-A18：待填
- H-01～H-07：待填
- 实际 VSIX / Obsidian 包：待填
- 日志：待填
- 结论：待填（仅全部通过后进入 D4/D5）
```

验证通过后下一阶段是 D4：Vite 多入口构建与三宿主接入；D5 做全量回归；随后才开展阶段 B 的 Deck Studio 汇报配置。B1 不提前实现 PPT/PDF/网页编译，不调用 LLM API，不发布插件。
