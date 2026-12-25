# vendor/pku-ppt —— 阶段 C（Slide）模板与运行时

本目录是从第三方项目复制来的幻灯片模板与浏览器运行时，供 VCSOP 阶段 C 的 Slide 编译器把 `vcsop-slide-json/1` 渲染成交付物（`deck/index.html + style.css + assets/`）。**只读**：运行时不从这里直接加载，而是由 `js/slide-deck.js` 在编译时复制进每个交付物目录，交付物是纯静态 HTML，可单独分发。

| 项 | 内容 |
|---|---|
| 来源 | `https://github.com/fxt-gw-pb/pku_ppt_try`（用户本地副本 `D:\github-code\vcsop\pkuppt`） |
| 复制日期 | 2026-12-25 |
| 许可证 | `LICENSE-html-ppt.txt`（来自 pkuppt 内 `html-ppt-templates/LICENSE`，随模板一起保留）；pkuppt 本身的 Python 代码没有许可证，**没有复制**，只按逻辑重写为 `js/slide-render/*.js`、`js/slide-json.js`、`js/slide-c.js` |
| 用途 | 仅作个人使用；发布或对外分发前需自行确认上游许可证 |

## 目录与来源对应

| 本目录 | 来源（pkuppt） | 处理 |
|---|---|---|
| `shared/assets/{base.css,runtime.js,jszip.min.js,animations/animations.css}` | `templates/html-ppt/shared/assets/` | 原样；`runtime.js` 改了 3 处文案（见下） |
| `shared/assets/fonts.css` | 同上 | 改写为系统字体栈，去掉 8 个 Google Fonts 外链（VCSOP 离线优先，2026-12-18 起无外部字体） |
| `templates/<17 个 id>/{style.css,manifest.json}` | `templates/html-ppt/<id>/` | 原样 |
| `pku-red/{index.html,deck-stage.js,assets/{base.css,jszip.min.js,runtime.js,theme-pku-red.css}}` | `pku-red-defense-ppt/assets/template/` | **去掉** `assets/media/` 全部图片（北大校徽 `pku-logo.png` 与校园照片）；箴言默认留空（Slide 配置里可填）；`runtime.js` 改同样 3 处文案 |

未复制的部分（留在 pkuppt 原目录）：`server/`、`web/`、`src/llm/`（移交阶段 D 参考）、`previews/`（只用于开发期逐模板对照验证）、`scripts/`、`html-ppt-templates/` 其余内容。

## 对上游文件的修改清单（VCSOP 交付物依赖）

1. `shared/assets/fonts.css`、`pku-red/assets/base.css` 等引用的外部字体：`fonts.css` 改为系统字体栈（`PingFang SC / Microsoft YaHei / Source Han Sans / Noto Sans CJK SC / Segoe UI` 等），无 `@import`、无 `https://`。
2. `shared/assets/runtime.js`、`pku-red/assets/runtime.js`：字段修改面板 3 处文案由“本浏览器”改为“VCSOP 交付物（edits.json）”，与实际存储位置一致（存储行为由交付物内注入的 `assets/vcsop-bridge.js` 接管，见下）。没有改任何存储逻辑。
3. `pku-red/`：去掉 `assets/media/`（校徽、校园照片）；`deck-stage.js` 原样（它的注释里可能仍提到这些图片，不影响运行）。
4. `shared/assets/runtime.js`、`pku-red/assets/runtime.js`：导出 HTML/ZIP 时加载 JSZip 的逻辑，原先是“本地 `assets/jszip.min.js` 失败则回退 jsdelivr CDN”，现改为只加载本地文件（VCSOP 离线优先、交付物 CSP `script-src 'self'` 本就不允许 CDN）；本地文件加载失败时导出按钮给出“JSZip 未加载成功”，不影响演示。
5. 资源选择（`js/slide-deck.js`）：PKU 红交付物只用 `pku-red/assets/{base.css,jszip.min.js,runtime.js}` 与 `theme-pku-red.css`，**不**混入 `shared/assets/`（两个 runtime.js 不通用：PKU 的负责从 `data/slides.json` 渲染页面，html-ppt 的按静态 `<section>` 驱动键盘演示；2026-12-25 实机发现混用后 PKU 页只显示 LOADING 骨架）。html-ppt 模板才使用 `shared/assets/`。
6. 移植的 `js/slide-render/pku-red.js`（由 pkuppt Python `pku_red` 渲染逻辑改写）：除原版读取的 `presenter/advisor/school/date/motto/logo` 外，额外把 Slide 配置的“封面副标题”作为 `subtitle` 传入，填写后优先于 c 的副标题；`logo` 不传入，交付物不含校徽。

## VCSOP 在交付物里额外注入的脚本（不在本目录，在 `slide-assets/`）

| 文件 | 作用 |
|---|---|
| `assets/vcsop-bridge.js` | 在 `runtime.js` 之前加载；对 localStorage 键 `fxt-ppt-deck-edits:<pathname>` 拦截读/写/删：读取返回服务端 `data/edits.json`，写入/删除时 POST `/api/slide/edits`。双击打开（无服务）时不拦截，保持上游行为 |
| `assets/vcsop-slide.js` / `.css` | 在 `runtime.js` 之后加载；按 Slide 配置隐藏/显示页脚（作者·机构·日期）、页码，隐藏演讲备注浮层 |
| `data/slides.json` | 只有 PKU 红模板有：`deck-stage.js` 通过 `fetch('data/slides.json')` 读取（因此 PKU 红交付物需要经服务或本地静态服务器打开，Chrome 不允许 `file://` 页面 fetch） |

html-ppt 模板的演讲备注：编译时给每页 `<section class="slide">` 末尾注入 `<aside class="notes" hidden>`，runtime 的 `N` 键浮层和 `S` 演示者模式窗口读取它。
