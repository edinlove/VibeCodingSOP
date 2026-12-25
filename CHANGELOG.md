# Changelog

VibeCodingSOP（VCSOP）版本变更记录。日期为开发备份日期；插件包中的版本号以 `package.json` 为准。

## 未发布（1.0.31 开发中）
- 阶段 C（Slide 演示交付）一期：工具栏新增“Slide”按钮（DeckScript 与保存之间）→ 选脚本 c（默认 `vcsop/deckscript/`）→ 18 套模板（html-ppt 17 套 + PKU 红答辩，已去校徽与校园照片）编译纯静态 HTML 交付物，保存到 `<数据目录>/vcsop/slides/`；SlideLibrary 页签支持预览（新标签页）、编辑（字段修改存 data/edits.json）、重新打包 zip、打开目录、删除（二次确认，移到 backups/slides/）。本项目不调用大模型。
- Slide 编译：c（Markdown 页级结构 + 可选 JSON 附录）→ `vcsop-slide-json/1` → 专用/通用渲染器；诊断分阻断（无题目/无页/无章节）与提示；支持“编辑 JSON”后直接编译。
- 第三方模板移到根目录 `vendor/pku-ppt/`（`vendor/<项目>/` 约定，含 LICENSE 与修改清单），`.gitignore` 取消对 `/vendor` 的忽略。

- 迁移工具 `scripts/vcsop-data.js` 按 `vcsop/` 数据目录布局重写：导出包 `data/` 直接映射数据目录（todos、library、frameworks、historylog、exports、seed.json，可选 backups、logs），导入/校验/回滚/体检全部按新布局；删除 Coze/prod 时期与 `AITaskJournal::` 旧格式处理。
- 默认 Library 种子剔除测试模板（p-1～p-14），只保留内置主指令 p-15 与内置片段 snip-1、snip-2。
- 内置片段/主指令升级提示（P2b 10.7）：内置内容有新版时只提示"有新版可用"，提供"查看差异 / 恢复内置"，不静默覆盖用户修改。
- 系统服务端口由 5501 改为 14729（网页、VS Code、Obsidian 三宿主统一；localStorage 按 origin 隔离，旧地址下的暂存与设置不迁移）。

## 1.0.30（2026-12-24）

- 文件系统与服务分离：数据根为"数据目录/vcsop"，三宿主（网页、VS Code、Obsidian）统一；VS Code 侧栏新增数据目录配置，网页在设置"配置"页签修改。
- 新增框架管理页面（工具栏"框架"按钮），参考 Library 布局；框架卡片支持编辑、停用/启用、来源（内置/自定义/内置·已修改）筛选。
- 设置"配置"页签新增"框架分组&标签"，Library 增加模板来源（内置/自定义）显示、编辑与筛选。
- 新增 `docs/VCSOP-框架与模板配置来源维护说明.md`，说明 index.json、framework.json、framework-config.json、meta.json、seed.json 等配置来源。

## 1.0.28～1.0.29（2026-12-24）

- Library 与框架设置页面补充，Library 卡片/编辑弹窗增加内置片段查看原文、恢复内置。
- 修复一批界面与交付相关缺陷（含 HistoryLog 交付按钮 bundleId 校验、Deck 诊断文案）。

## 1.0.26～1.0.27（2026-12-23）

- 完成 Deck 内容框架（阶段 A）：内容框架包生成、成对写入 HistoryLog、交付到 exports。
- Optimization 页面布局调整为宽区固定、展开区自动填满、底部统计行常驻。
- 设置页面版本号显示位置调整；快捷键"保存文件"默认启用。

## 1.0.23～1.0.25（2026-12-23）

- P4 完成：前端改为 Vite 构建产物，插件包加载 dist/；宿主入口迁至 `hosts/`，库与模板迁至 `library/`。
- 新增 Deck 规则栈（主指令、补充规则、Module 追加页）。

## 1.0.18～1.0.22（2026-12-17 ～ 2026-12-19）

- B/C 阶段：vcsop schema 2 格式解析、校验、序列化；数据迁移工具（export/verify/import/doctor/rollback）。
- D1～D3：页面拆分为 ES modules（主页面、Table、Library、Optimization、HistoryLog）。
- B1：Deck 三阶段内容框架（A 中性框架、B 汇报脚本、C 编译）方案与阶段 A 实现。

## 1.0.10～1.0.12（2026-12-16 ～ 2026-12-17）

- 阶段 A 开发完成：基础功能测试通过，里程碑备份。

## 1.0.4～1.0.9（2026-06）

- 初始化 VibeCodingSOP：思维导图编辑器、Markdown 导入导出、节点元数据管理、Prompt 模板库、VS Code 插件。
- 修复节点元数据展示、todo/prompt 文件保存覆盖问题、服务状态同步问题。
