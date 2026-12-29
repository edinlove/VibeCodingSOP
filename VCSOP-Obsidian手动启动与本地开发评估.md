# VCSOP-Obsidian 手动启动与本地开发评估

日期：2026-12-22。当前工作区为 Windows 的 `D:\github-code\vcsop\VibeCodingSOP`。

> **后续状态更新（2026-12-22 21:06）：** 用户已确认 Obsidian 手动启动实机验收通过，并将开发副本迁至 `D:\github-code\vcsop\VibeCodingSOP`。第1节“尚未实机验收”、第5节“尚未迁移”为本轮前期历史状态；最新环境与实际路径见第6节。

## 1. 本次需求与结论

Obsidian 打开后，不应由 VibeCodingSOP 自动创建 HTTP 服务。只有用户明确需要时，才在插件设置中手动启动。服务未启动时，点击 Ribbon 图标或“打开思维导图”命令只提示启动方法，不能顺带启动服务或自动重试。

本次已完成 Windows 源码改动与模拟宿主回归，**尚未完成 Obsidian 桌面端实机验收**。本次没有迁移源码到本机、没有修改用户真实 todo/Prompt/HistoryLog/备份，没有 commit、发布或推进 D4/D5。

## 2. 修改后的运行机制

| 操作 | 服务停止/启动失败时 | 服务运行中时 |
|---|---|---|
| 打开 Obsidian、加载或重载插件 | 只注册插件入口，状态保持 `stopped`；不监听 5501、不创建导图视图、不复制默认模板 | 重载插件会停止插件自有旧实例；新加载不自动恢复服务 |
| 点击 Ribbon 图标 / “打开思维导图” | 显示“服务尚未启动”提示；有旧状态视图时只显示该视图，不启动或重试 | 打开或显示已有导图视图 |
| 设置页“启动服务” | 用户明确点击后才启动，初始化数据目录、监听服务、补齐缺失默认模板 | 幂等，不重复创建实例 |
| 状态卡“启动服务 / 重试启动” | 用户明确点击才启动；这是启动失败后的手动重试入口 | 状态卡隐藏 |
| 关闭导图视图 | 不启动服务 | 不停止后台服务，原行为不变 |

提示原文：

> VibeCodingSOP 服务尚未启动。请先保存未保存内容，再在“设置 → 社区插件选项 → VibeCodingSOP”中点击“启动服务”。

启动失败时，提示另附真实失败原因，例如端口 5501 被占用。不会结束其他 Obsidian、VS Code 或独立服务的进程。`EADDRINUSE`、并发启动去重、停止等待/确认、强制停止、状态订阅清理均保留。

### 代码范围

- `obsidian/main.js`：删除 `onload()`、`openView()`、`VibeCodingSOPView.onOpen()` 三处自动启动；增加统一的未启动提示和打开入口保护；停止状态卡明确说明手动启动。
- `test/obsidian-lifecycle.test.js`：新增 4 项模拟 Obsidian 宿主测试，不实际监听 5501；测试目录仅写项目 `tmp/`，结束自动删除。
- `package.json`、`README.md`、`AGENTS.md`：同步真实测试入口、使用步骤和维护契约。

未修改 `server.js` 的数据目录规则、todo v2 格式、localStorage 的暂存键、导图编辑逻辑或 VS Code 宿主行为。

## 3. 本地验证与待验收项

| 检查 | 结果 | 证据 |
|---|---|---|
| `node --check obsidian/main.js` | 通过，退出码0 | `tmp/vcsop-obsidian-manual-syntax.log` |
| 新增测试语法 | 通过，退出码0 | `tmp/vcsop-obsidian-manual-test-syntax.log` |
| 手动启动专项测试 | **4/4、fail0、退出码0** | `tmp/vcsop-obsidian-manual-targeted.log` |
| package.json 十文件全套 | **133/133、fail0、退出码0；整条Node命令101.4秒，测试执行89.6053秒** | `tmp/vcsop-obsidian-entry-check.log`、`tmp/vcsop-obsidian-full-test.log` |

专项覆盖：加载只注册入口；Ribbon 停止时只提示；显式启动后才允许打开；启动失败不自动重试且只 reveal 旧视图；视图 `onOpen()` 不启动、按钮回调才启动、关闭退订状态。

Windows UNC 下直接调用便携 npm 会在 `cmd.exe` 启动阶段因不支持 UNC 当前目录而失败，**未执行项目测试**。Windows 复测按真实 `scripts.test` 解析出10个文件，直接调用 Node `--test`，不修改测试入口；Mac 本机路径仍使用 `npm test`。日志：`tmp/vcsop-obsidian-npm-version.log`、`tmp/vcsop-obsidian-entry-check.log` 和上述全套日志。

测试桩两次失败分别缺少 `settings`、`iframe` 初始化，补齐后通过；这是测试构造方式问题，不是生产服务错误。旧 `release/vibecodingsop-1.0.22.vsix` 和已有 Obsidian 构建产物**不包含本次手动启动改动**，不能拿旧包证明本次功能。Mac 验证必须从当前源码重新构建。

## 4. Mac / Obsidian 手工验收步骤

1. 将当前源码同步到 Mac 开发副本，先停止正在运行的 VCSOP 服务并备份真实数据。不同宿主的运行副本不共享同一个监听端口。
2. 在项目根执行 `npm run build:obsidian`，确认退出码0；构建产物为 `release/vibecodingsop/`。
3. 将完整构建内容同步到测试 Vault 的 `.obsidian/plugins/vibecodingsop/`，保留 Vault 数据目录 `EdPau3/`，不删除或覆盖它。
4. 重载/禁用再启用插件后，查看设置：应为“已停止”。独立服务已关闭时，`lsof -nP -iTCP:5501 -sTCP:LISTEN` 不应有监听进程。这个命令只查看端口，不结束任何进程。
5. 点击 Ribbon 和命令面板中的“打开思维导图”：应只有未启动提示，不创建导图视图、不监听 5501。
6. 设置页点“启动服务”：应显示运行中与地址；再点 Ribbon，导图才打开。关闭视图再打开，服务仍运行。
7. 重启 Obsidian，重新加载插件：服务应默认停止；此前的导图视图如被恢复，应只显示手动启动状态卡。打开该视图或点击它的“启动服务”按钮才是启动入口。
8. 在设置页停止服务：视图显示停止状态且不自动重启。启动失败时可先运行另一个独立服务占用 5501，确认设置页出现原因；点击 Ribbon 只提示，不重试、不终止外部服务。验收结束关闭外部服务。

本步骤不要求迁移 Vault 数据。全程使用测试副本与唯一测试文件。

## 5. 是否将开发源码迁移到本机？

### 结论

**建议开发阶段迁到 Windows 本机磁盘，但不需要、也不应把真实用户数据一起搬过去。** 当前 SMB 共享目录的瓶颈主要在多文件扫描、Node 启动/模块加载、写日志、删除测试目录、构建暂存和缓存。将这些高频小文件操作放到本机，通常比通过 NAS 共享执行更流畅。不过它不会改变 Node 算法、测试规模或浏览器渲染速度，**具体提升多少要在同一台机器、同一版源码上实测**，不能承诺固定倍数。

本轮一次观测：Windows SMB 下单次 `node --check obsidian/main.js` 约22秒；4项测试用例内部执行约8.4秒，但整条 Node 命令的等待时间明显长于用例执行时间。该观测只说明 SMB 下启动和文件访问开销明显，不是受控基准，尚不能证明全部工作负载的提速比例。本地副本建立前可先测当前全套耗时作为基线，迁移后用同一命令对比。

建议采用“本机开发源码 + NAS/Vault 保留生产数据与备份”的方式，而不是把所有目录搬走。Mac 仍是插件最终实机验收环境；Windows 本地主要提高开发、测试、打包和排错效率。

| 方案 | 优点 | 代价 | 建议 |
|---|---|---|---|
| 当前 SMB 工作区 | 不需同步；项目与数据同处 | 文件扫描、Node 启动、构建/删除开销大；Windows 文件锁与 NAS 共享差异影响排错 | 继续维护现有生产副本，不作为主开发目录 |
| Windows 本机源码，NAS 数据/备份 | 明显减少共享文件访问；测试产物本地；生产数据不动 | 需明确代码快照/同步规则，不能两边同时改 | **推荐** |
| 迁到 Mac 主开发 | 与最终宿主更接近 | 当前 Windows 代理不能直接访问 Mac 桌面，仍需跨机同步；Mac 数据风险更高 | 仅作为 Mac 实机验收副本 |

### 推荐目录与数据边界

```text
C:\Users\huang\VCSOP-dev\            # 本机 NTFS 磁盘，不用 NAS 映射盘
├── 项目源码（按批准的白名单复制）
├── package.json / package-lock.json
├── node_modules/                     # 本机安装，不用 NAS 符号链接
└── tmp/                              # 本地验证日志与临时产物

\\EDBOOK\VibeCodingSOP\             # 当前生产副本保留，不动
└── todo/、prompt/、logs/、.bak/      # 真实数据继续留在原处/备份

Mac 测试 Vault（本机）               # 完整 release/vibecodingsop 与独立数据目录
└── EdPau3/                          # 经确认的测试副本，不接收开发过程同步
```

源码复制时保留当前 `src/`、`js/`、5个 HTML、styles/assets、server/宿主、scripts、test、templates/frameworks，以及默认 Library 配置/库/全部引用模板；排除日志、真实 todo、HistoryLog、备份、`tmp/`、旧发布产物和用户暂存。不要用 `git checkout -- todo prompt` 或类似命令当作日常清理，当前用户数据可能不在版本控制中。

首次建立本机副本时记录关键源码 SHA-256、文件数量和测试结果；以后通过明确版本快照同步，不进行双向自动同步。若暂不使用 Git，可用带时间戳的只读源码包与文件清单；启用 Git 后只提交经批准的代码变更，不提交真实数据和日志。

### 本机开发环境清单

| 项目 | 需求 | 当前状态/说明 |
|---|---|---|
| Windows 本地可写磁盘 | NTFS/本机 SSD，充足空间用于 node_modules、dist、测试暂存和发布包 | 尚无本地开发目录，待批准后建立 |
| Node.js | ≥22；沿用已验证的 **v24.21.0** | 当前便携 Node 在 `tmp/node-portable/node-v24.21.0-win-x64/`，本机需复制一份，不依赖系统 PATH |
| npm | **11.19.0**（随便携 Node 提供） | 本机运行 `npm ci` 使用现有 lock；无需升级或新增本项目依赖 |
| Git（建议） | 可选便携 Git/系统 Git；用于差异、恢复、明确快照 | 当前 PowerShell PATH 无 git；不要求本次马上安装，若无 Git 用源码包校验和代替 |
| 依赖 | 现有 `package-lock.json`；Vite **8.4.4**、本地 vsce 开发依赖 | 不在 NAS 安装 node_modules 再链接；本机从锁文件安装，必要时只首次联网 |
| 终端/调试 | PowerShell，或 Bash；Chrome DevTools；VS Code 桌面端 | 当前无需 Python、数据库、全局 vsce、Docker 或 Web 服务器 |
| Obsidian 验收 | 桌面端、测试 Vault、完整构建产物、对应 Mac 数据副本 | Windows 宿主模拟测试不等于 Obsidian 实机验收 |

### 建议分步实施（本次未执行）

1. 先确认本机磁盘路径、空闲空间和是否启用 Git；建立当前 SMB 副本的代码/数据校验基线。
2. 把源码白名单复制到本机，保留生产副本；在本机按锁文件安装依赖，先跑专项4项，再跑真实10文件全套。
3. 以相同命令对比 SMB 与本机冷启动、完整测试、Obsidian 打包耗时；确认没有丢文件、路径变化或新失败，再决定是否把本机目录设为 Manus 默认开发工作区。
4. 本机开发产生的验证包经文件清单、SHA-256、CRC/资产/无用户数据检查后，再复制到 Mac 测试 Vault。真实 Vault 数据只在用户批准时做独立备份/恢复，不从开发包导入。
5. 出现异常时停止新服务，保留原生产副本与数据备份，回退宿主源码；不自动执行覆盖式迁移或删除。

以上只是评估与操作清单，**尚未创建本机副本、切换工作区或修改任何生产数据**。

## 6. 本机开发环境实际检查结果（2026-12-22）

**结论：可以开始后续开发与调试。** 用户选择的根目录下实际项目在 `D:\github-code\vcsop\VibeCodingSOP`，以后以这个实际项目根为准；所选 `D:\github-code\vcsop` 是它的父目录。

| 检查 | 实际结果 |
|---|---|
| 工具链 | 系统 Node **26.15.1**、npm **11.21.3**、Git **2.56.1.windows.2**，版本命令退出0 |
| 项目版本 | `1.0.23`；`package.json.scripts.test` 确认为10个显式测试文件 |
| 依赖 | `npm ci --no-audit --no-fund --cache tmp/npm-cache` 退出0，新增195个开发依赖；`npm ls --depth=0` 退出0，Vite 8.4.4、vsce 2.32.0 |
| 锁文件/依赖要求 | lockfile v3；Vite要求 `^20.19.0 || >=22.12.0`，Node26满足 |
| 完整测试 | **133/133、fail0、实际 `npm test` 退出0，整条命令3.59秒**；测试执行2.60秒 |
| Vite | `npm run build` 退出0，五页产物 `dist/` 已生成 |
| vsce | 本地 vsce CLI `--version` 输出2.32.0，退出0；本轮未生成/验收新的插件包 |
| 源码资产 | 33个必需资产检查退出0，Library15条、引用模板15、框架4 |
| 运行服务 | `/api/config` HTTP200，工作目录为实际本机项目根；localhost和 `http://192.168.0.37:5501/` 主页面、主页面ESM入口均HTTP200 |

### Node26 / CRLF兼容修复

迁移后的源码使用CRLF，`framework-modal.test.js` 原有移除import的正则只处理LF，Node26的VM又比旧Node更严格，因此初次全量为131/133，失败2项均来自同一测试加载器：`Cannot use import statement outside a module`。已在测试内先统一 `\r\n?` 为LF，再剥离单行import/export；生产 `frameworkManager.js` 未改。框架弹窗2项加Obsidian生命周期4项复测6/6，随后完整133/133通过。当前开发使用Node26；Mac仍按既有Node24进行宿主验收，版本差异已有本轮Windows回归证据，不替代Mac验收。

### 注意事项

- 依赖已按原锁文件安装，不升级Vite/vsce；npm的弃用和安装脚本警告是警告，安装退出0。`@vscode/vsce-sign`/`keytar` 的签名、认证安装脚本本轮未批准，本轮未验证签名；需要时再明确处理，不影响本机开发、测试、Vite构建或已通过的vsce CLI版本检查。
- Vite有两条 `INEFFECTIVE_DYNAMIC_IMPORT` 提示，构建退出0；模块被动态+静态同时导入属于D4构建优化事项，不能称为B1功能失败。
- Git工作区原先有两个 `todo/*.md` 用户数据修改，已保留；本轮另有唯一一项 `test/framework-modal.test.js` 兼容修复。未commit、未发布、未改动用户真实todo/HistoryLog/备份/Library数据。
- `tmp/`、`node_modules/`、`dist/` 均在本机项目根，依赖缓存仅放 `tmp/npm-cache`。以后日志和临时产物仍统一放本机项目根 `tmp/`。
- 下一步 B1 清单3.1使用 `D:\github-code\vcsop\VibeCodingSOP\todo\b1-accept-<日期>.md`；现有 `b1-accept-20261219.md` 随迁移进入本机，按清单核对内容后可复用，必要时另建唯一日期文件，不覆盖用户文件。环境检查本身没有自动创建测试树。Mac验收、B1 R-A/H和D4/D5门槛均未改变；历史路线见 [VCSOP当前状态与后续开发路线](./docs/archive/2026-12-pre-1.0/original/VCSOP-当前状态与后续开发路线.md)，当前入口见 AGENTS.md 与 docs/MAINTENANCE.md。

证据日志均在本机 `tmp/`：`vcsop-local-env-full-test.log`、`vcsop-local-env-vite-build.log`、`vcsop-local-env-npm-ci.log`、`vcsop-local-env-npm-ls.log`、`vcsop-local-env-targeted.log`、`vcsop-local-env-assets.log`、`vcsop-local-env-vsce-version.log`。
