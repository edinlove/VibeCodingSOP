# plab（Paulolab 知识库站点）

本目录是原 **qflab** 项目迁移进 VCSOP 后的站点模板，由 VCSOP 服务（14729）以子路径 `/plab/` 提供。浏览器打开 `http://localhost:14729/plab/` 即进入 Paulolab 知识库（docsify 站点）；VCSOP 设置页把“首页显示”选为 plab 时，打开 `http://localhost:14729/` 会自动跳转到 `/plab/`。

## 1. 与 VCSOP 的关系

| 部分 | 位置 | 说明 |
|---|---|---|
| 站点模板（HTML/CSS/JS/字体/第三方库） | `plab/`（本目录） | 随 VCSOP 一起构建、打包、升级；**不存放内容** |
| Node 后端（原 Python `serve_http.py` / `dir_index.py` / `preview_data.py` / `site_config.py`） | `hosts/plab/` | `index.js`（HTTP）、`dir-index.js`（目录列表指令 / 虚拟目录页）、`preview-data.js`（导航缓存）、`site-config.js`（plab.json）、`compat.js`（Python 语义工具） |
| 内容（Markdown vault） | `<数据目录>/vcsop/plab-vault/`（默认）或任意绝对路径 | **只读**，VCSOP 不修改 vault 文件（二期“生成合集目录”等写功能另做，写前备份到 `backups/plab/`） |
| 站点配置 | `<数据目录>/vcsop/plab/plab.json` | `{ vaultDir, siteName, cacheTtlSeconds }`，**唯一真实值** |
| 导航缓存 | `<数据目录>/vcsop/plab/cache/` | `_sidebar.md`、`navigation.json`、`course_index.json`、`sidebar.json`、`file_times.json`、`meta.json`（含 namespace 计算用的 order） |
| 首页显示（网页端独立运行） | `config.json` 的 `home` | `vcsop`（默认）或 `plab`；Obsidian / VS Code 运行时以宿主设置为准 |

一个服务、一个端口、一份数据：网页端、Obsidian、VS Code 三种运行方式共用 `14729` 与同一份 `<数据目录>/vcsop/`，不存在两份数据。升级 VCSOP（替换代码）不会触碰 `vcsop/plab-vault/`、`plab.json` 与缓存目录。

原 qflab 的 `serve_http.py`、`scripts/*.py`、`qflab.config.*`、`serve.sh/stop.sh` 不再迁移；原 Git 历史不合并。

## 2. 设置项

| 入口 | 配置项 | 写入 | 生效 |
|---|---|---|---|
| VCSOP 设置 → 配置 → **plab 知识库** | vault 目录（输入 / 浏览… / 保存路径 / 恢复默认）、站点名称、首页显示（/）、重建导航缓存、打开 plab 页、维护手册、使用指南 | `plab.json`；首页显示写 `config.json` 的 `home` | vault 目录与侧栏设置改动后点“重建导航缓存”；首页显示网页端立即生效 |
| Obsidian 设置 → VibeCodingSOP → **plab 知识库** | vault 目录（输入 / 浏览… / 保存）、首页显示（下拉）、站点地址（在浏览器中打开） | vault 目录写 `plab.json`（R8 A）；首页显示存插件设置，启动服务时传入 | 重建导航缓存或重启服务 |
| VS Code 设置 | `md2mind.plabVaultDir`（留空 = 使用 `plab.json` 当前值）、`md2mind.home`（`vcsop` / `plab`） | `plabVaultDir` 在启动服务时写入 `plab.json` | 重启服务 |
| VCSOP 主工具栏 | 第一个按钮 **plab**（`assets/icon-plab.png`） | — | 全屏浮层内嵌 `/plab/`，顶部条可“在新标签页打开 / 关闭”；Esc 收起 |

默认 vault 位置 `<数据目录>/vcsop/plab-vault` 是开发期安全位置（在 `vcsop/` 数据区、已被 `.gitignore` 忽略）。正式使用时在 Obsidian / VS Code 设置中改为项目外的绝对路径；设置页会在 vault 位于 VCSOP 仓库内时显示黄色警告。

## 3. 运行原理

1. 浏览器请求 `GET /plab/` → `hosts/server.js` 在路由最前面交给 `hosts/plab/index.js`。
2. 首次访问（或缓存缺失、vault 变化）时按 vault 生成导航缓存：有序路由表 `order`、`navigation.json`、侧栏 `_sidebar.md`（`05-站点维护/_侧栏设置.md` 控制分组与折叠）、`course_index.json`（含 `合集目录.md` 的文件夹 = 课程）、`sidebar.json`。搜索 namespace = `plab-` + `sha256(order.join('\n'))` 前 12 位。
3. 返回 `plab/index.html` 时注入 `namespace` 与 `paths`（模板中 `/* plab-inject:begin … end */` 标记块）和站点名称；每个内联 `<script>` 加随机 nonce，响应头 `Content-Security-Policy: default-src 'self'; script-src 'self' 'nonce-…'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; form-action 'none'; object-src 'none'`。
4. 导航资源：`/plab/assets/_sidebar.md|navigation.json|course_index.json|sidebar.json|file_times.json` 从缓存目录返回；其余 `/plab/assets/*` 来自本目录。
5. 内容：`/plab/plab-vault/<vault 相对路径>`。`.md` 请求先经目录列表引擎渲染（含 `<!-- 目录列表 -->` 指令的页面、无目录页文件夹的虚拟目录页），无指令时原样返回文件字节；HTML/PDF/图片等原样返回。目录无尾斜杠 302 补斜杠；隐藏目录（`.` 开头）、`..`、反斜杠、`\0` 一律 403；realpath 前缀校验防符号链接穿越。vault 内 HTML 不加 CSP（自包含讲义含内联脚本）。
6. 接口：`GET /api/plab/status`（vault 解析、缓存状态、首页显示）；`POST /api/plab/rebuild`（重建缓存）；`POST /api/plab/config`（`vaultDir` / `siteName` / `home`）。两个写接口要求同源 `Origin` 与请求头 `x-vcsop-plab: 1`（浏览器表单无法伪造该头）。
7. vault 不使用 Git：时间排序取文件修改时间（mtime）。

全部路径、HEAD、ETag/304、gzip（>1KB 文本）均与 VCSOP 其它静态资源一致。

## 4. 目录结构

```
plab/
├── index.html              # docsify 配置与脚本引用（basePath 'plab-vault/'，nameLink '/plab/'）
├── README.md               # 本文件
└── assets/
    ├── style.css、katex-fonts.css
    ├── fonts/              # 本地字体
    ├── vendor/             # docsify、KaTeX、Prism（第三方，本地）
    ├── breadcrumbs.js、toc.js、sidebar-toggle.js、sidebar-groups.js、course-nav.js、back-to-top.js、search.js
    └── （生成物不在这里）_sidebar.md 等由服务从 <数据目录>/vcsop/plab/cache/ 返回
hosts/plab/
├── index.js                # HTTP 路由、CSP、写接口
├── dir-index.js            # 目录列表指令、虚拟目录页、排序、缓存
├── preview-data.js         # 导航缓存生成、index.html 注入
├── site-config.js          # plab.json 读写、vault 解析
└── compat.js               # Python 字符串/路径/比较语义
```

## 5. vault 内容约定（与 qflab 相同）

- 文件夹按名称排序；`数字-` 前缀用于固定顺序，`_` 开头的文件/文件夹不出现在目录中，`.` 开头的目录视为隐藏。
- 目录页优先级：`README.md` > `<文件夹名>.md`；都没有时自动生成“虚拟目录页”。含 `合集目录.md` 的文件夹视为课程（侧栏显示讲次数）。
- 页面首行 `# 标题` 作为标题；可用 `---` front matter（会被去除）。
- 页面中可插入目录列表：

  ```markdown
  <!-- 目录列表
  路径 = ./
  类型 = 全部        （全部 / 文件夹 / 文件）
  排序 = 时间        （时间 / 名称）
  顺序 = 降序        （可选；时间默认降序、名称默认升序）
  深度 = 1           （1–6，或“全部”）
  分组 = 是
  标题 = 本目录内容   （“无” = 不加标题）
  标题级别 = 2
  简介 = 是、个数 = 50、时间 = 否、讲次 = 是、展开子项 = 是、隐藏 = 否
  空 = （此文件夹暂无内容）
  -->
  ```

  围栏代码块与引用中的“目录列表”不生效；参数错误显示黄色提示，不中断页面。
- 站内链接使用 vault 绝对路径（docsify hash 路由），与 vault 文件夹名无关。

## 6. 维护与 FAQ

- **改了 `_侧栏设置.md` 或新增/移动了页面，何时生效？** 设置页点“重建导航缓存”，或重启服务。
- **搜索“最近搜索 / 面板宽度”等记忆重置了？** `qf-search-*` 存储键在旧地址（8000 端口 / `/qf-vault`）下与 `14729` 下属于不同 origin，首次打开需重建索引，属正常现象。
- **旧地址还能用吗？** 不能。原 `serve_http.py`（8000）已停用；新地址 `http://localhost:14729/plab/`。
- **vault 文件夹必须叫 `plab-vault` 吗？** 不必；浏览器 URL 段固定为 `/plab/plab-vault/…`，与文件夹实际名称无关。
- **站点标题改了不生效？** 站点名称在“plab 知识库”设置中修改，刷新页面即可。

## 7. 文档索引（vault 内，站点路由）

- 维护手册：`/plab/#/05-站点维护/03-维护手册/维护手册`
- 使用指南：`/plab/#/05-站点维护/01-使用指南/使用指南`
- 目录列表示例：`/plab/#/05-站点维护/_目录列表示例`

## 8. 开发约束

- 本目录**不进 Vite 模块图**：`vite.config.mjs` 的复制插件整目录逐字复制到 `dist/plab/`。`index.html` 中 `assets/…` 相对路径与 `?v=` 版本号是站点约定，不要改成 Vite 入口（否则会被哈希化改写，服务端注入也会失效）。
- 渲染逻辑以原 Python 为准：开发期用 `tmp/plab-parity/`（Python 与 Node 对照，vault = `vcsop/plab-vault`）验证：699 个页面与 34 个虚拟目录页逐字一致，`_sidebar.md`（首页链接改为 `/plab/`）、`navigation.json`、`course_index.json`、`sidebar.json` 内容一致。修改 `hosts/plab/*.js` 后应重跑对照与 `test/plab.test.js`。
- Python 在 Windows 文本模式读文件会把 CRLF 转为 LF；Node 端在渲染前统一 `universalNewlines`，保证目录列表输出一致。
