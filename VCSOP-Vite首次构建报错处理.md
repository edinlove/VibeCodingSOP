# Vite 首次构建报错处理（2026-12-16）

> 关联：[Vite 环境搭建步骤](./VCSOP-Vite环境搭建步骤.md)、[开发计划](./VCSOP-审查总览与整改清单.md)。本文根据 2026-12-16 的 Mac 终端日志整理。
>
> **结论：只有 1 个真正阻塞构建的错误（`main.css` 语法），已在工作目录修正；其余是警告、版本差异、包管理器问题、README 过时和打包污染，不阻塞 Vite 构建。**

## 1. 错误总览

| # | 日志现象 | 原因 | 是否阻塞 | 处理 |
|---|---|---|---|---|
| 1 | `CssSyntaxError: Unexpected }`，`styles/main.css:1113:0` | 第 1110 行提前闭合 `.todolist-group-content`，第 1111 到 1113 行成了孤立声明加多余 `}`。浏览器容错，PostCSS 不容错 | 是（唯一） | 已删除多余 `}`，大括号 485/485 平衡 |
| 2 | `can't be bundled without type="module" attribute`（marked.min.js、config.js、utils.js、toc.js） | Vite 只打包 `type="module"` 的脚本；这些是 classic script，不打包，只警告；`copyStaticDirs` 已复制到 dist | 否 | 可忽略；D1 到 D3 改为 ES modules 后消失 |
| 3 | 实际安装的是 Vite 8.4.4，不是 7.x | 第一次 `vite@^7.0.0` 安装被 Ctrl+C 中断（日志 `⠋^C`），第二次装的是最新 8.4.4；Node 24.21 满足要求，构建已走到 CSS 阶段 | 否 | 保持 8.4.4，package.json 用精确版本 `8.4.4`；lockfile 固定 |
| 4 | `npm warn deprecated inflight / whatwg-encoding / glob` | 来自 `@vscode/vsce` 的传递依赖；运行时不使用，不影响打包 | 否 | 忽略；不要 `npm audit fix --force` |
| 5 | `npm warn install-scripts`：`@vscode/vsce-sign`、`keytar` | npm 11 新策略：安装脚本默认不执行，需显式批准；这两个用于签名与发布凭据，打包（`vsce package`）不需要 | 否 | 保持不批准；只有要 `vsce publish` 时才处理 |
| 6 | `pnpm install`、`pnpm start` 报 `ERR_PNPM_IGNORED_BUILDS` | pnpm 12 同样拒绝执行被忽略的构建脚本（vsce-sign、keytar），命令以非零退出；pnpm 还自动写入 `pnpm-workspace.yaml`（`minimumReleaseAgeExclude`） | 是（仅阻塞 pnpm） | 本项目用 npm，不用 pnpm；删除 pnpm 文件 |
| 7 | `package-lock.json` 与 `pnpm-lock.yaml` 并存 | 混用 npm 与 pnpm，依赖图不一致 | 潜在 | 统一 npm，保留并提交 `package-lock.json` |
| 8 | `npm run build:vscode` 成功，vsix 281 个文件、1.24 MB，包含 `dist/`、`release/`、`.coze`、`VCSOP-*.md`、`vite.config.mjs`、`.DS_Store` | `.vscodeignore` 之前没排除这些；dist 是失败构建留下的部分产物（只有 assets/js/styles，没有 HTML）；release 里是旧 vsix，被再次打包 | 否（仅污染） | 已扩充 `.vscodeignore`；打包前删除 dist 与 release；D4 再接入 dist |
| 9 | `node server.js` 打印 `0.0.0.0:5501`、`Hourly backup cleanup scheduled` | 正常；0.0.0.0 是既有行为，按范围不处理 | 否 | 无需处理 |
| 10 | git 仍在 `修复元数据丢失与覆盖` 分支（HEAD 455daa4 “备份”提交）；`package.json`、`todo/Paulo.md` 修改；`pnpm-workspace.yaml`、`vite.config.mjs` 未跟踪；`package-lock.json` 不在 git status | 未按步骤建新分支；未移除 package-lock 的忽略；todo 数据变化混入工作区 | 潜在 | 新建分支；只提交工具文件；不要提交 todo 数据 |
| 11 | README-CN 写 `pnpm start`、端口 5001、`data/todo` | 文档过时（A-05），代码是 5501、无 start 脚本、目录 `todo/` | 否 | C3 修；现在不要按 README 操作 |

## 2. 命令对照（回答“是否输错命令”）

**你猜对了一部分，但不完全。** README 里的 `build:vscode` 是“打包插件”，不是“验证 Vite 构建”；我们的 `npm run build` 才是 Vite 构建。两者作用不同，不能互相替代。

| 命令 | 实际作用 | 是否运行 Vite | 何时用 |
|---|---|---|---|
| `npm run build`（新增） | `vite build`，把 5 个页面构建到 `dist/` | 是 | 验证前端构建，D 阶段开发 |
| `npm run build:vscode` | `node scripts/build-release.js --vscode-only`，同步版本号后调用 `npx @vscode/vsce package` | 否 | 生成 `.vsix`，用源码目录，不是 dist |
| `npm run build:obsidian` | 同上，只构建 Obsidian 产物到 `release/vibecodingsop` | 否 | 生成 Obsidian 插件目录 |
| `npm run build:release` | 两个都构建 | 否 | 一次生成两个插件 |
| `node server.js` | 启动 5501 本地 HTTP 服务 | 否 | 浏览器开发或独立运行 |
| `pnpm start` | README 的旧命令，`package.json` 没有 start 脚本 | 否 | 不用 |

D4 时会把 Vite 构建接入 `build:release` / `build:vscode`：先 `vite build` 再 `vsce package`，并让 `server.js` 服务 `dist/`。现在不要改这两个脚本。

## 3. 需要你执行的步骤

按顺序执行，每步后把结果贴给我。

1. **确认 CSS 修复已同步到 Mac。** 工作目录在共享盘，你的 Mac 本地路径应能看到同样改动：

   ```bash
   cd "/Users/ed/Documents/edwin/Paucode/VibeCodingSOP"
   git diff -- styles/main.css | head -40
   ```

   预期：看到删除一个多余的 `}`，`.todolist-group-content` 的 `border-radius` 与 `margin-bottom` 仍在块内。

2. **删除 pnpm 产物，统一 npm。** pnpm 安装过的 `node_modules` 布局与 npm 不同，建议重建：

   ```bash
   rm -f pnpm-lock.yaml pnpm-workspace.yaml
   rm -rf node_modules
   npm ci
   npm ls vite --depth=0
   ```

   预期：`npm ls` 显示 `vite@8.4.4`。若 `npm ci` 报错，先 `npm install` 再重试，并记录错误。

3. **清理残留构建产物。**

   ```bash
   rm -rf dist release
   ```

   注意：`release/` 里可能有你之前要保留的 vsix，需要的话先复制到工作目录之外。

4. **锁定 Vite 版本为 8.4.4。** 当前 package.json 是 `"vite": "^8.4.4"`，可改成精确版本，避免以后自动升级：

   ```bash
   npm pkg set devDependencies.vite=8.4.4
   npm install
   npm ls vite --depth=0
   ```

   说明：你第一次执行 `vite@^7.0.0` 时被 Ctrl+C 中断，随后装成了 8.4.4；这是安装过程的差异，不是命令错误。Vite 8 在你的 Node 24.21 上已能走到 CSS 阶段，可以继续用。

5. **更新 `vite.config.mjs`。** 用第 5 节的完整内容覆盖现有文件，或只替换 `copyStaticDirs` 部分（增加过滤 `.DS_Store`、`.historylog`、`*.tmp`）。完整内容见第 5 节。

6. **修正 .gitignore 并提交工具文件。** 工作目录里的 `.gitignore` 已修改（移除 `package-lock.json` 忽略，新增 `pnpm-workspace.yaml`、`.vite/`）。确认：

   ```bash
   grep -n "package-lock\|pnpm\|dist\|node_modules" .gitignore
   git add .gitignore package.json package-lock.json vite.config.mjs styles/main.css
   git status --short
   ```

   不要 `git add .`（会把 `todo/Paulo.md` 等数据变化带进去）。

7. **建分支并提交（如果还没建）。** 日志显示 HEAD 仍在 `修复元数据丢失与覆盖`：

   ```bash
   git checkout -b dev/frontend-vite
   git commit -m "chore: add vite tooling, fix stray CSS brace, tighten ignores"
   git log --oneline -2
   ```

   如果分支已存在，先 `git branch --show-current` 确认，再提交。不要提交 `node_modules/`、`dist/`、`release/`、`pnpm-*`。

8. **重新构建，确认 CSS 错误消失。**

   ```bash
   rm -rf dist
   npm run build 2>&1 | tee /tmp/vcsop-build.log
   echo "exit: ${PIPESTATUS[0]}"
   find dist -maxdepth 2 -type f | sort | head -40
   ```

   预期：输出 `built in ... ms`，退出码 0；`dist/` 含 5 个 HTML（`index.html`、`prompt-library.html`、`prompt-optimization.html`、`prompt-historylog.html`、`table-viewer.html`）。classic-script 警告仍会出现，可以忽略。

9. **预览并检查。**

   ```bash
   npm run preview
   ```

   浏览器打开 `http://127.0.0.1:4173/index.html`，看 Console 是否有红色报错；再开一个终端运行 `node server.js` 测试代理（`/api/todo/files` 应返回 200，前提是项目目录有 todo 数据）。

10. **回报。** 把第 4 节清单发给我。

## 4. 回报清单

```bash
git branch --show-current
git status --short
git diff --stat
npm ls vite --depth=0
npm run build 2>&1 | tail -40
find dist -maxdepth 2 -type f | sort | head -40
ls -la dist | head
```

另外说明：

- 构建是否成功，退出码是多少。
- Console 是否有报错；哪个页面；完整错误文本。
- 是否还有 `pnpm-*` 文件。
- `package.json` 的 `version` 现在是 1.0.10（日志显示），确认这是你有意升级的版本。

## 5. 完整 vite.config.mjs（覆盖现有文件）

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

## 6. 本次对工作目录的改动

| 文件 | 改动 |
|---|---|
| `styles/main.css` | 删除第 1110 行多余的 `}`，恢复 `.todolist-group-content` 的 `border-radius` 与 `margin-bottom`；大括号 485/485 平衡 |
| `.gitignore` | 移除 `package-lock.json` 忽略；新增 `pnpm-workspace.yaml`、`.vite/` |
| `.vscodeignore` | 新增 `release/**`、`dist/**`、`.coze/**`、`VCSOP-*.md`、`vite.config.mjs`、`pnpm-workspace.yaml`、`package-lock.json`、`.vite/**`、`*.vsix`、`**/.DS_Store`、`**/.historylog/**`、`**/*.tmp` |

## 7. 影响与后续

- 这次没有改动任何业务逻辑，只修 CSS 语法和打包、忽略规则。
- `.vscodeignore` 目前排除 `dist/**`；D4 接入 Vite 产物后要改为“包含 dist、排除源码”，届时更新。
- 构建警告中的 classic-script 提示会在 D1 到 D3 改成 ES modules 后消失。
- README-CN 的 `pnpm start`、端口 5001、`data/todo` 过时，按计划 C3 修正；现阶段以本文和 `node server.js` 为准。
- 不要再用 `pnpm install`、`pnpm start`；不要执行 `npm audit fix --force`；不要批准 vsce-sign、keytar 的安装脚本，除非要签名或发布。
