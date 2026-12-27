import { defineConfig } from 'vite';
import { resolve, relative, isAbsolute } from 'node:path';
import { cpSync, existsSync } from 'node:fs';
import { vcsopAssetRefs } from './scripts/vite-plugin-asset-refs.mjs';

const SKIP = new Set([
  '.DS_Store', '.historylog', '.bak', '__pycache__', 'node_modules',
  'release', 'obsidian-dist', 'tmp', 'coverage', '.git', 'logs',
  'todos', 'historylog', 'exports', 'backups', 'hosts', 'vcsop', 'library', 'frameworks', 'seeds',
]);
const SKIP_SUFFIXES = ['.tmp', '.pyc', '.log', '.swp'];

// 仅用于首次构建验证：把尚未模块化的静态目录复制到 dist。
// 重构完成后（D4）会改为按模块处理，可删除这个插件。
function copyStaticDirs() {
  return {
    name: 'vcsop-copy-static',
    apply: 'build',
    closeBundle() {
      // 2026-12-24：frameworks/library 属于用户数据（<数据目录>/vcsop/），不再作为前端静态资产打包。
      // 2026-12-25 阶段 C：vendor（第三方 pku-ppt 模板资源，服务端读取）与 slide-assets（交付物注入脚本）随包分发。
      // 2026-12-26 plab 一期：plab/（docsify 站点模板）整目录逐字复制，不进 Vite 模块图
      // （index.html 内引用 assets/… 相对路径与 ?v= 版本号；让 Vite 处理会被哈希化改写，服务端也在请求时注入 namespace/paths）。
      const dirs = ['assets', 'styles', 'js', 'vendor', 'slide-assets', 'plab'];
      for (const dir of dirs) {
        const src = resolve(process.cwd(), dir);
        if (!existsSync(src)) continue;
        cpSync(src, resolve(process.cwd(), 'dist', dir), {
          recursive: true,
          filter: (p) => {
            // 2026-12-26：SKIP 里的 dist 只指目录顶层的构建输出；第三方 vendor 自带的 dist/ 子目录必须复制
            // （docsify/assets/vendor/docsify/dist/docsify.min.js、katex/dist/katex.min.js）。
            const rel = relative(src, p);
            if (rel && !isAbsolute(rel) && rel.split(/[\\/]/)[0] === 'dist') return false;
            const name = p.split(/[\\/]/).pop();
            return !SKIP.has(name) && !SKIP_SUFFIXES.some(s => name.endsWith(s));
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
  // 2026-12-27 第 6 批：Vite 8 命令锁在 <cacheDir>/lock。14729 若跑 serve:dist:watch（vite build --watch），会长期持有
  // node_modules/.vite/lock → 测试/脚本里的 vite build 报 “Found another Vite build process”。
  // scripts/build-frontend.js 传入独立缓存目录（默认仍是 node_modules/.vite），两者互不影响。
  cacheDir: process.env.VCSOP_VITE_CACHE_DIR || undefined,
  // 2026-12-27：JS 字符串里的 assets/ 图标 → 构建产物带 hash（长缓存）
  plugins: [vcsopAssetRefs(process.cwd()), copyStaticDirs()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome100',
    sourcemap: false,
    // 2026-12-27 第 8 轮批次 2 B：≤12 KB 的图片/字体直接内联为 data URI（dist 中 109 张图全部 ≤12 KB）。
    // 首屏 43 张非 lazy 图标不再发请求（每请求在本机实测 30–200 ms，用户环境更多），lazy 图标变 data URI 后也不再请求；
    // index.html / 主 chunk 增加约 140 KB（本机可忽略）。>12 KB 的资源仍走 assets/<name>-<hash>（A2 immutable 长缓存不变）。
    assetsInlineLimit: 12000,
    rollupOptions: {
      input: {
        index: page('index.html'),
        library: page('prompt-library.html'),
        optimization: page('prompt-optimization.html'),
        historylog: page('prompt-historylog.html'),
        tableViewer: page('table-viewer.html'),
        frameworks: page('frameworks.html'),
        deckscript: page('deckscript.html'),
        slide: page('slide.html'),
        // 2026-12-26 voice2md 一期：语音转写页（浮层 iframe 内嵌，也可在新标签页直接打开）
        voice2md: page('voice2md.html'),
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:14729',
      // 2026-12-26 plab：站点入口 /plab/、导航资源与只读 vault 都由服务端（hosts/plab）处理
      '/plab': 'http://127.0.0.1:14729',
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
});
