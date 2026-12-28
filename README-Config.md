# VCSOP 配置入口

> 当前配置清单见 [CONFIG-MATRIX.md](docs/CONFIG-MATRIX.md)。旧 5051 B 原文逐字保留在 [README-Config-original.md](docs/history/README-Config-original.md)。旧 `node server.js`、5000 端口、`prompt/` 路径、`.vscodeignore` 和 `startServer(port, workDir)` 说明不再代表当前实现。

## 启动与打包

网页源码模式在项目根执行 `node hosts\server.js`（macOS `node hosts/server.js`），默认端口 14729；构建后 `npm run serve:dist` 或 `npm run serve:dist:watch`。服务地址通常为 `http://localhost:14729/`，localhost 与 127.0.0.1 的 localStorage 分开。

VS Code：`npm run build:vscode` 输出 `release/vibecodingsop-<version>.vsix`。Obsidian：`npm run build:obsidian` 输出完整目录 `release/vibecodingsop/`，复制到 `<Vault>/.obsidian/plugins/vibecodingsop/`。双端统一构建：`npm run build:release`。不要使用未先构建前端的 `npm run package`。

## 版本源

`package.json.version` 是用户维护的唯一源；Obsidian `hosts/obsidian/manifest.json.version` 必须一致。打包时 `scripts/host-version.js` 同步暂存 VSIX 的原生标题、默认安装版本和只读单值枚举；用户源 VS Code 标题可滞后，正式标题以包内清单为准。`package-lock.json` 的 1.0.10 是依赖元数据审计项，未经授权不升级依赖。

## 配置归属

| 配置 | 文件/入口 | 注意 |
| --- | --- | --- |
| 开发/服务配置 | 资源根 `config.json`，或 `MD2MIND_CONFIG_FILE` | 当前根配置只有 `debugLog=true`；不是数据根库配置 |
| 日志级别 | `MD2MIND_LOG_LEVEL` 优先于 `debugLog` | 环境变量 silent/info/debug/warn，不打印账户秘密 |
| 数据根 | 宿主 workDir 或 `MD2MIND_WORK_DIR` | 已是 `<数据目录>/vcsop`，不能追加第二次；数据根和 vault 不同 |
| VS Code 数据目录 | `md2mind.dataDir` / 侧边栏最后选择 globalState | 相对首个工作区；改后重启服务，不自动迁移 |
| Obsidian 数据目录 | 原生设置 dataDir，默认 `EdPau3` | 相对 Vault，`.` 为 Vault 根；保留浏览/保存/恢复默认原功能 |
| plab | `<数据根>/plab/plab.json` | 唯一来源；显式目录原样，不追加 `vcsop/plab-vault`；跨系统路径拒绝 |
| Library | `<数据根>/library/promptTemplateConfig.json`、`promptTemplateLibrary.json` + 正文 md | 种子只补缺失；编辑差分保存 |
| 框架 | `<数据根>/frameworks/<id>/framework.json`、`meta.json`、`framework-config.json` | 原文与元信息分离 |
| DeckScript 场景 | `<数据根>/deckscript/scenarios/*.json`、`scenario-config.json` | 不静默拆列表/trim/截短；覆盖只影响本次 |
| DeckScript 生成记录 | `<数据根>/deckscript/history/{runs,b,c,llm}/`，草稿在 `c-tasks/` | 草稿不等于正式 c |
| voice2md | `<数据根>/voice2md/config.json`、`tasks.json`、`results/`、`reports/` | 测试目录只是用户选择目录 |
| 账户与模型调用配置 | `<数据根>/api/accounts.json`，顶层 `llm` | GET 只回掩码；写前备份 `backups/api/` |
| 备份与日志 | `<数据根>/backups/<area>/`、`logs/` | 日志 5 MB 轮转保留 5 份；不自动删除用户备份 |

日志接口为 `POST /api/log`（≤64 KB）与 `GET /api/log/tail?stream=server|client&lines=200`。备份默认上限为 50，框架配置等写入前自动备份；不要用另一套策略或清空 backups 来“修复”。

## 启动参数与安全

`startServer(customPort, workDir, options)` 的 workDir 是数据根；VS Code 传入 `options.plabVaultDir` 表示用户原生选择的绝对目录，服务先校验再原样写 plab.json，不覆盖旧配置在无效选择时。Obsidian 启动只传 `{ home }`，目录仍由唯一 plab.json 来源维护。

Mac 的 `/Users/...` 和 Windows 的 `D:\...` 不能跨系统使用。设置提示的原值、plab.json、数据根用于诊断，不能猜后缀或自动裁剪。远程模型访问默认本机/局域网，公网拒绝；`VCSOP_LLM_CLIENT_IP` 只用于测试模拟，不是生产授权开关。
