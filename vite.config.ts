import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';

const git = (cwd: string) => { try { return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return 'local'; } };
const root = new URL('.', import.meta.url).pathname;

export default defineConfig({
  base: './',
  publicDir: 'public', // tools/sync-assets.mjs が作る（Git には入れない）
  resolve: { alias: { '@et': `${root}vendor/earth-terrarium/src` } },
  define: { __WORLD_BUILD__: JSON.stringify(git(root)), __ENGINE_BUILD__: JSON.stringify(git(`${root}vendor/earth-terrarium`)) },
  worker: { format: 'es' },
  build: { target: 'safari15', rollupOptions: { output: { manualChunks: { three: ['three'] } } } },
  test: { include: ['tests/**/*.test.ts'] }
});
