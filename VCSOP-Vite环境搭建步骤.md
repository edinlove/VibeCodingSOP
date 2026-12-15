# VCSOP Vite 环境搭建步骤（Mac）

> 关联：[开发计划](./VCSOP-审查总览与整改清单.md)、[任务明细](./VCSOP-开发计划-任务明细.md) 的 D4。决策：F1A（ES modules + Vite，不用框架）、F2A（全部页面统一模块化）。
>
> **本步骤只做环境搭建与验证，不迁移代码、不改 index.html、不移动文件。** 完成后把结果发给我，我再做 D1 到 D5 的重构。
>
> 你的环境：Node 24.21.0、npm 11.19.0（满足 Vite 的要求：Vite 7 需要 Node 20.19 以上或 22.12 以上）。预计用时 15 到 30 分钟。

## 0. 先决条件

| 项目 | 要求 | 检查方式 |
|---|---|---|
| 系统 | macOS，已安装 Xcode 命令行工具（git 需要） | `xcode-select -p` |
| Node | 20.19 以上，或 22.12 以上 | `node -v` |
| npm | 10 以上 | `npm -v` |
| git | 已安装 | `git --version` |
| 网络 | 能访问 npm registry | `npm ping` |
| 磁盘 | 项目目录至少有 300 MB 空闲（node_modules） | 访达查看 |

## 1. 备份与分支（5 分钟）

1. 完全退出 VSCode、Obsidian 里的 VibeCodingSOP 插件（避免端口 5501 被占用）。
2. 在工作目录之外复制一份 `todo/` 与 `prompt/` 作为备份（数据是测试项目也建议先备份）。
3. 打开“终端”，进入项目目录：

```bash
cd "/path/to/VibeCodingSOP"
git status
git branch --show-current
```

4. 新建开发分支（不要直接改 main）：

```bash
git checkout -b dev/frontend-vite
```

5. 确认 `.gitignore` 内容：

```bash
cat .gitignore
```

要求：包含 `node_modules/`、`dist/`、`.vite/`；**删除** `package-lock.json` 那一行（如果存在），因为要提交锁文件保证可复现。

手动编辑 `.gitignore`（或执行）：

```bash
# 删除 package-lock.json 行（若存在）
sed -i.bak '/^package-lock\.json$/d' .gitignore
# 追加需要忽略的目录
printf '\nnode_modules/\ndist/\n.vite/\n' >> .gitignore
rm -f .gitignore.bak
cat .gitignore
```

## 2. 检查 Node 与 npm（1 分钟）

```bash
node -v
npm -v
npx --version
npm config get registry
```

预期：Node 为 v24.21.0；npm 为 11.19.0。记录实际输出，后面回报时需要。

如果 npm 下载慢或超时，可临时使用镜像（只影响本机配置）：

```bash
npm config set registry https://registry.npmmirror.com
npm ping
```

## 3. 安装 Vite（3 到 5 分钟）

在项目根目录执行（已确认可用的版本 8.4.4）：

```bash
npm install --save-dev vite@8.4.4
```

安装后记录实际版本：

```bash
npm ls vite --depth=0
npx vite --version
```

预期：`node_modules/` 出现，`package.json` 的 `devDependencies` 新增 `"vite": "8.4.4"`，根目录出现 `package-lock.json`。

> 注意：2026-12-16 首次安装时，`vite@^7.0.0` 被 Ctrl+C 中断，随后装成了 8.4.4；Vite 8 在 Node 24.21 上可用，因此本步骤统一固定 8.4.4。不要用 `pnpm` 安装，原因见[报错处理文档](./VCSOP-Vite首次构建报错处理.md)。

**注意：**

- 不要使用 `sudo npm install`（会把 node_modules 变成 root 所有，后续权限麻烦）。
- 不要安装 Vue、React 或其他框架（F1A 不用框架）。
- 安装后不要执行 `npm audit fix --force`，它可能把 Vite 降级或升级到不兼容版本。
- 如果 npm 报告漏洞（vite 或 esbuild 的 advisory），先忽略并记录；本次是开发依赖，不会进入发布包。

## 4. 新增 Vite 配置（2 分钟）

在项目根目录新建 `vite.config.mjs`（文件名必须是 `.mjs`，避免把 `package.json` 改为 `"type": "module"` 而影响 `server.js`、`extension.js` 等 CommonJS 代码）。

内容如下，可直接复制：

```javascript
import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { cpSync, existsSync } from 'node:fs';

const SKIP = new Set(['.DS_Store', '.historylog', 'node_modules', 'dist']);

// 仅用于首次构建验证：把尚未模块化的静态目录复制到 dist。
// 重构完成后（D4）会改为按模块处理，可删除这个插件。
function copyStaticDirs() {
  return {
    name: 'vcsop-copy-static',
    apply: 'build',
    closeBundle() {
      const dirs = ['assets', 'styles', 'js'];
      for (const dir of dirs) {
        const src = resolve(process.cwd(), dir);
        if (!existsSync(src)) continue;
        cpSync(src, resolve(process.cwd(), 'dist', dir), {
          recursive: true,
          filter: (p) => {
            const name = p.split('/').pop();
            return !SKIP.has(name) && !name.endsWith('.tmp');
          },
        });
      }
    },
  };
}

const page = (name) => resolve(process.cwd(), name);

export default defineConfig({
  root: process.cwd(),
  base: '/',
  publicDir: false,
  plugins: [copyStaticDirs()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome100',
    sourcemap: false,
    rollupOptions: {
      input: {
        index: page('index.html'),
        library: page('prompt-library.html'),
        optimization: page('prompt-optimization.html'),
        historylog: page('prompt-historylog.html'),
        tableViewer: page('table-viewer.html'),
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:5501',
      '/download': 'http://127.0.0.1:5501',
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
});
```
说明：

- `target: chrome100` 是为了兼容较旧版本的 VSCode webview（Electron 版本较旧）；后续可调整。
- `server.host` 为 `127.0.0.1`，不对局域网暴露。
- 代理把 `/api` 与 `/download` 转发到 `server.js` 的 5501 端口，供浏览器开发时使用；不经过插件宿主。
- `publicDir: false` 加 `copyStaticDirs` 只是过渡方案，避免 `assets/`、`styles/`、`js/` 在构建后丢失；D4 会重新整理。

## 5. 修改 package.json 的 scripts（1 分钟）

在 `scripts` 中新增三个条目，**不要删除或修改已有的脚本**：

```json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  }
}
```

提示：如果已有同名脚本，先不要覆盖，告诉我现有的脚本内容，我再调整。可用如下命令查看：

```bash
node -e "console.log(require('./package.json').scripts)"
```

## 6. 首次构建验证（3 分钟）

> 构建命令说明：`npm run build` 是 Vite 构建；`npm run build:vscode` 是插件打包，不运行 Vite（README-CN 写的是后者）。首次构建时的 CSS 报错已修复，详见[报错处理文档](./VCSOP-Vite首次构建报错处理.md)。



```bash
npm run build
```

预期：

- 输出 `vite v8.4.4`，以及 `building for production...`、`built in ... ms`。
- 生成 `dist/`，至少包含：
  - `dist/index.html`
  - `dist/prompt-library.html`
  - `dist/prompt-optimization.html`
  - `dist/prompt-historylog.html`
  - `dist/table-viewer.html`
  - `dist/assets/`（Vite 生成的带哈希资源，以及复制来的原 assets）
  - `dist/styles/`、`dist/js/`（过渡复制的目录）

检查：

```bash
ls -la dist
find dist -maxdepth 2 -type f | sort | head -50
```

如果报错，记录完整错误信息，先不要改配置，发给我。2026-12-16 已在 Mac 上验证：构建成功，用时 424 ms，5 个页面全部生成；剩余的 `@import` 位置警告已修复（`styles/main.css` 第 1 行），classic script 警告可忽略。

## 7. 预览与基本验证（5 分钟）

1. 在另一个终端，启动本地服务（需要项目自带 `server.js` 的 5501 端口）：

   > 必须先启动 `node server.js`，再打开预览页面。只运行 `npm run preview` 时，页面能打开，但所有 `/api/*` 请求都会失败（终端打印 `http proxy error ... ECONNREFUSED 127.0.0.1:5501`）。这不是应用缺陷，是后端没启动。

```bash
cd "/path/to/VibeCodingSOP"
node server.js
```

如果 `server.js` 没有按预期启动（例如端口被占用、工作目录不对），记录错误，先只验证静态页面。

2. 回到项目终端，启动预览：

```bash
npm run preview
```

3. 浏览器打开 `http://127.0.0.1:4173/index.html`，检查：

- 页面能加载，无白屏。
- 打开开发者工具 Console，没有红色报错（黄色警告可记录）。
- Network 面板中 CSS、JS 请求为 200。
- 点击思维导图的空白处、打开 Markdown 面板，不要求功能完整，只确认页面没有崩溃。

4. 如果有报错，截图或复制完整错误，并记录是哪个页面。

5. 按 `Ctrl + C` 停止预览；再按一次停止 `node server.js`。

## 8. 可选：开发模式（dev server）验证（5 分钟）

这一步用于后续开发，不影响首次构建。

```bash
# 终端 1
node server.js
# 终端 2
npm run dev
```

打开 `http://127.0.0.1:5173/index.html`，在 Network 中查看 `/api/todo/files` 是否返回 200（说明代理生效）。若返回 404 或 502，记录响应并停止，不要继续排查。

## 9. 提交（2 分钟）

```bash
git status --short
git add package.json package-lock.json vite.config.mjs .gitignore
git commit -m "chore: add vite build tooling (no code migration)"
git log --oneline -1
```

注意：

- 不要把 `node_modules/`、`dist/` 提交进去（`.gitignore` 已排除）。
- 不要提交 `todo/`、`prompt/` 的用户数据变化。
- 暂不推送远程，等结果确认后再决定。

## 10. 需要回报给我的内容

把以下命令的输出贴给我（或截图）：

```bash
node -v
npm -v
npx vite --version
npm ls vite --depth=0
npm config get registry
node -e "console.log(JSON.stringify(require('./package.json').scripts, null, 2))"
npm run build 2>&1 | tail -30
find dist -maxdepth 2 -type f | sort | head -50
git status --short
git log --oneline -2
```

另外请说明：

- 构建是否成功；若有报错，贴完整错误。
- 预览页面的 Console 是否有报错，哪个页面、什么错误。
- `npm install` 的警告摘要（漏洞数量与等级）。
- `package.json` 里原有的 `scripts` 是否有与 `dev`、`build`、`preview` 冲突的条目。
- 安装后的 Vite 实际版本号。

## 11. 故障排查

| 现象 | 处理 |
|---|---|
| `npm install` 超时或 `ETIMEDOUT` | 检查网络；`npm config set registry https://registry.npmmirror.com` 后重试；仍失败则报告 |
| `EACCES` 权限错误 | 不要用 sudo；检查项目目录属主，把 node_modules 删掉后重试 |
| `Vite requires Node.js version ...` | 升级 Node（你已是 24.21，应该不会出现） |
| `Cannot find package 'vite'` | 确认在项目根目录执行，且 `package.json` 有 devDependencies；重新 `npm install` |
| `vite.config.mjs` 报 `__dirname is not defined` | 本配置未使用 `__dirname`；若你改了，改回本文件原样 |
| 构建后页面白屏 | 看 Console 报错；记录是否与 `assets/` 路径有关；先不要改代码 |
| 预览端口 4173 被占用 | 关掉占用进程，或临时改 `preview.port` |
| `npm audit` 报漏洞 | 记录数量与等级；不要 `npm audit fix --force` |
| 公司代理 | `npm config set proxy`、`npm config set https-proxy`，或使用镜像 |

## 12. 本步骤不做的事

- 不迁移任何 JS 代码，不新建 `src/`，不改 `index.html`。
- 不安装框架（Vue、React、Svelte 等）。
- 不改 `server.js`、`extension.js`、`obsidian/main.js`。
- 不修改 `.vscodeignore`、`scripts/build-*.js`（D4 再做）。
- 不提交 `node_modules/`、`dist/`。

## 13. 完成后我会做什么

拿到你的结果后，进入 D1 到 D5：

1. D1：抽共享层（core、api、state、utils），先加测试。
2. D2：拆 `index.html` 的渲染、事件、画布、面板、弹窗。
3. D3：拆其他页面，共用 core 与 api，保持 iframe 通信不变。
4. D4：把 `dist/` 接入 `server.js` 的静态服务与 VSCode、Obsidian 打包，去掉过渡的 `copyStaticDirs`。
5. D5：全量回归（R-REF、R-DOC、R-TPL、R-BAK、R-MIG），性能基线对比。
