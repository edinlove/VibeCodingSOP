import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { cpSync, existsSync } from 'node:fs';

const SKIP = new Set([
  '.DS_Store', '.historylog', '.bak', '__pycache__', 'node_modules',
  'dist', 'release', 'obsidian-dist', 'tmp', 'coverage', '.git', 'logs',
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
      const dirs = ['assets', 'styles', 'js', 'vendor', 'slide-assets'];
      for (const dir of dirs) {
        const src = resolve(process.cwd(), dir);
        if (!existsSync(src)) continue;
        cpSync(src, resolve(process.cwd(), 'dist', dir), {
          recursive: true,
          filter: (p) => {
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
        frameworks: page('frameworks.html'),
        deckscript: page('deckscript.html'),
        slide: page('slide.html'),
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:14729',
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
});
