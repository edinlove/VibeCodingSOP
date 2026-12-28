# 配置、版本与三端入口

> 行号是复核时的源码定位，不保证永远不变；优先搜索函数名和 schema。真实账户值不复制到本文。当前用户版本 1.0.45，未经用户确认不升级。

## 版本链

| 位置 | 来源 | 当前观察 | 生效/验证边界 |
| --- | --- | --- | --- |
| `package.json.version` | 用户唯一维护 | 1.0.45 | 不因文档维护升版本 |
| `hosts/obsidian/manifest.json.version` | 必须与源版本一致 | 1.0.45 | Obsidian 原生设置标题读取 |
| 源 `package.json.contributes.configuration.title` | 构建暂存同步，源可滞后 | VibeCodingSOP 1.0.44 | 不要求手改源标题；实际安装标题由 VSIX 清单确认 |
| 源 `md2mind.installedVersion` | 默认值、只读单值 enum | 1.0.44 | 用户不要手改枚举；当前 VSIX 同步到 1.0.45 |
| `scripts/host-version.js` / `scripts/build-vscode.js` | 只同步打包暂存 package | 构建时跟随源版本 | 打包暂存包标题/描述/安装版本与 manifest 同步 |
| VSIX `extension/package.json` | 实际包内清单 | 1.0.45 | 标题与安装版本 1.0.45；三宿主模块与源码字节一致 |
| Obsidian 安装目录 `release/vibecodingsop/manifest.json` | 实际安装目录 | 1.0.45 | 无根 package.json；`release/vibecodingsop.zip` 是旧 Obsidian 形式 |
| `package-lock.json.version` / `packages[""].version` | 依赖锁元数据 | 1.0.10 | 审计项；未经授权不升级依赖、不手改锁 |

版本核对以源版本和实际包内清单为准，不以 zip 名、旧 release、浏览器缓存或手改 installedVersion 推断。构建/重载后先看原生设置标题与“查看安装版本与运行信息”。

## 数据根

网页源码模式的父目录为项目根，数据根默认为 `<项目根>/vcsop`。dist 预览的父目录是 dist 的上一级。宿主传入的工作目录已是数据根，不再 append。显式 `MD2MIND_WORK_DIR` 原样作为 WORK_DIR，测试夹具的路径要写实际根，不是 `夹具/vcsop`。

| 宿主 | 数据目录保存入口 | 解析与生效 |
| --- | --- | --- |
| 网页 | 设置配置 / `config.json.dataDir` | 相对按父目录、绝对原样；保存后服务端生效，开发预览 watch 不自动重启后端 |
| VS Code | 侧边栏选择数据目录 / `md2mind.dataDir` | 相对按首个工作区；globalState 记录最后选择，启动显式传 workDir，重启服务生效 |
| Obsidian | 原生设置“数据目录” | 相对按 Vault；`.` 为 Vault 根；默认 `EdPau3`；保存后重启服务生效 |

`config.json.debugLog` 只控制开发调试日志，`MD2MIND_LOG_LEVEL` 优先。`MD2MIND_CONFIG_FILE` 用于测试配置路径；`MD2MIND_SEEDS_DIR` 用于种子夹具；`VCSOP_STATIC_DIR` 用于静态资源根。测试环境变量须在加载服务端模块前设置，否则可能先写入默认日志或数据根。

## plab

唯一持久化来源是 `<数据根>/plab/plab.json`，字段 `vaultDir/siteName/cacheTtlSeconds`。缺省 vault 为 `<数据根>/plab-vault`；网页、Obsidian、VS Code 都读写同一文件。

本机绝对目录原样使用，不追加任何目录。相对目录按数据目录解析一次。`D:\...` 在 macOS 不是本机绝对目录；`/Users/...` 在 Windows 也不能用。跨系统路径给原值/配置路径/数据根诊断，不裁剪、不猜后缀。保存前校验，非法目录返回 409，不覆盖有效 plab.json。缓存是可重建的 `plab/cache/`，备份在 `backups/plab/`。

VS Code `selectPlabVaultDir` 先持久化 globalState 最后选择，再尽力写 Global，最后按 inspect 的旧 Workspace/Folder 值清理；可选清理失败只记录，不阻断已保存选择。启动只读最后选择并显式传后端，不再把旧配置值重新覆盖正确选择。Obsidian 保留原生设置卡（文本输入、浏览、保存、恢复默认）和原启动方式，只增加设置 h2 标题版本。Mac 实机重复路径问题仍必须用户验证。

## 三端入口

| 宿主 | 入口 | 平台注意 |
| --- | --- | --- |
| 网页 | 项目根 `npm run serve:dist:watch` / `npm run serve:dist`；源码 `node hosts\server.js` | Windows PowerShell；macOS `node hosts/server.js`；服务默认 14729 |
| VS Code | 活动栏 VibeCodingSOP；命令面板选择数据目录、选择 plab vault 文件夹…、查看安装版本与运行信息 | Windows/Mac 均可使用本机目录选择；Reload Window 或完全退出后重载 |
| Obsidian | 社区插件 VibeCodingSOP 设置 → 启动服务；视图/Ribbon 打开 | 完整插件目录复制；重载插件或退出重启；原生相对 Vault 设置保留 |

本机浏览器优先 `http://localhost:14729/`，localhost 与 127.0.0.1 是不同的 localStorage origin。远程访问档位由 `voice2md/net.js` 判断：默认本机/局域网，公网拒绝；测试用 `VCSOP_LLM_CLIENT_IP` 模拟，不用于生产。环境变量不是公开网络授权开关。

## 模型账户

`<数据根>/api/accounts.json` 是唯一账户与 Key 来源，GET 只返回掩码；语音识别与文本账户分组，顶层 `llm` 保存 remote、segmentChars、timeoutSeconds、concurrency、contextRatio。保存前备份 `backups/api/`。Deck c 默认 maxTokens 32768，账户 settings.maxTokens 优先；未配置时 adapter 不发 max_tokens，服务端默认上限可能导致截断，finish_reason 必须保留。长 c 分段策略仍待决策，不把拼接当无模型修复。

## 验证边界

最近旧全量 446/446、40 文件及 plab/Obsidian 定向 29/29 来自 1.0.44 日志，不是当前源码重跑。当前 VSIX 1.0.45，404 条目，14,248,248 B，SHA256 `CD3DBDBE7DD3DAAF130BBF3ECE92B586C25C4FB898C5A0AE438A44B98008830F3`；本维护轮只读包核验与隔离服务检查，未替用户重新安装到 Mac。最新真实回归与冷启动证据以 [MAINTENANCE.md](MAINTENANCE.md) 基线块和 `tmp/docs-coldstart.json` 为准。

Logs UTF-16LE BOM 用 Node `TextDecoder('utf-16le')` 解码。PowerShell `node -e` 含引号/反引号易解析失败，应保存 `.js` 到 tmp 再执行。两个进程不可并发写 dist；没有端口/构建进程检查就不要开 build/watch。
