# B 阶段自动测试失败分析与修复记录（2026-12-17）

## 1. 状态

用户在 Mac 上执行《B 阶段验证清单》的 `npm test`，日志为 **31 项通过、6 项失败**。本次只修复自动测试暴露的问题，**尚未在 Windows 本机运行测试**，不能在 Mac 复测前声称“37 项通过”。当前需重新执行本文第 5 节的命令，并把结果回传。

本次修改范围：`scripts/vcsop-data.js`、`test/server.test.js` 一处断言。未改 `server.js`、`index.html`、`styles/main.css`、迁移包格式、用户 `todo/` 或 `prompt/` 数据。B6.1 画布标题修复保持不动，R-SYNC-01..14 仍需浏览器验证。

## 2. 六项失败的根因与处理

| 序号 | 失败位置/用例 | 根因 | 处理 |
|---|---|---|---|
| 1 | `test/server.test.js:285`，B4 gzip/Vary | 测试要求 `Vary` 的值包含 `gzip`；但 HTTP 规范要求这里填请求头名 **`Accept-Encoding`**，服务器本来就是正确的 | 只把断言改为 `/accept-encoding/i`，**不改服务器响应头** |
| 2 | `test/vcsop-data.test.js:268`，空目标导入后 doctor | 夹具 `prompt/template/orphan.md` 未被模板库引用，doctor 正确地报 `orphan-template` 警告；旧实现却把任何 warn 当成失败，导致正常数据 `ok=false` | `doctor().ok` 改为“仅没有 error”；孤儿模板仍保留为 warn |
| 3 | `test/vcsop-data.test.js:293`，merge 冲突路径 | 实际报告写的是 `A.md`，测试要求相对工作目录的 `todo/A.md`；后续校验也未统一冲突路径 | 冲突路径改为 `todo/A.md`、`prompt/...`；`conflictSet` 使用同一路径，校验可正确跳过保留的目标文件 |
| 4 | `test/vcsop-data.test.js:313`，dry-run/大小写冲突导入 | 包内原文件 `todo/foo.md` 导入时改名为 `todo/foo-1.md`，但校验仍读原路径 `todo/foo.md`，误报 `sha256 mismatch`（Mac 大小写不敏感还会读到另一个文件） | 建立“包内原路径 → 实际写入路径”映射，校验使用改名后的路径；**manifest 与包内 sha256 不变**，`verifyPackage()` 仍是原始包完整性校验 |
| 5 | `test/vcsop-data.test.js:338`，正常目录 doctor | 与第 2 项相同，夹具只有孤儿模板 warn 和备份 info，测试却期望 `ok=true` | 同第 2 项，warn/info 不使 doctor 失败 |
| 6 | `test/vcsop-data.test.js:366`，CLI doctor 正常数据 | CLI 直接使用 `ok`，正常数据因孤儿模板 warn 返回退出码 1，测试期望 0 | CLI 按 error 计数：无 error 返回 0；有 error 返回 1；警告单独显示，不混为失败 |

## 3. doctor 的等级契约（修复后）

| 等级 | 情况 | 是否使 doctor 失败 |
|---|---|---|
| error | 缺失/重复 uuid、重复文件名、非法文件名、v2 schema/JSON 无效、journal 字段无效、缺模板库、缺模板 `file`、**悬空 journal 链接**、**悬空模板库引用** | 是，退出码 1 |
| warn | 孤儿模板（文件存在但模板库未引用）、缺 title | 否；正常数据也可有，仅提示 |
| info | `todo/.bak` 的备份份数与大小 | 否，仅信息 |

因此正常夹具会显示 `orphan-template` 警告，但 doctor 通过；R-MIG-08 的失效 journal 引用仍是 error，退出码仍为 1。不要把“正常数据有孤儿模板”与“链接失效”混为一类。

## 4. 变更明细

- `scripts/vcsop-data.js`
  - `importPackage()`：新增 `plannedBySource`，大小写/名称冲突改名后，报告校验读新路径；冲突报告路径带 `todo/` 或 `prompt/` 目录。
  - `doctor()`：悬空 journal 链接、悬空模板库引用归为 error；孤儿模板与缺 title 保留 warn；`ok` 只按 error 判断。
  - CLI `doctor`：错误与警告分开计数，正常有 warn 时退出 0，有 error 时退出 1。
- `test/server.test.js`：仅将 `Vary` 断言改为检查 `Accept-Encoding`；gzip 解压内容一致、无 Accept-Encoding 不压缩、API 不压缩的断言保持不变。
- 没有新增 npm 依赖，没有修改部署/打包命令。

## 5. Mac 复测命令

```bash
cd /Users/ed/Documents/edwin/Paucode/VibeCodingSOP
node --check server.js && node --check scripts/vcsop-data.js && node --check test/server.test.js && node --check test/vcsop-data.test.js
mkdir -p ./tmp
npm test 2>&1 | tee ./tmp/vcsop-test.log
echo "exit: ${PIPESTATUS[0]}"
```

本次修复**预期**为 37 项通过、0 项失败（server 21 + 迁移 16），但以新日志为准。测试临时目录、报告与日志均使用项目根目录 `./tmp/`，不写系统 `/tmp`。

若仍有失败，请提供 `./tmp/vcsop-test.log` 中 `✖` 的测试名称与完整堆栈；不要继续修改用户数据来“让测试变绿”。迁移演练仅在空目标或 `./tmp/` 中的副本上进行。

## 6. 后续

自动测试通过后，按《B 阶段验证清单》继续 R-MIG-01..10、R-PERF-01..06、R-PLT-01..02，以及 R-SYNC-01..14（13 为画布标题光标，14 为元数据标题回归）。B6 与 B6.1 未因本次迁移测试修复而改动；C1 数据格式 v2 仍在 B6 浏览器验证通过后开始。
