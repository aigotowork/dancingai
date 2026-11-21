import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
const root = new URL('../', import.meta.url).pathname;
await mkdir(`${root}.preview`, { recursive: true });
await build({ absWorkingDir: root, entryPoints: ['preview/main.tsx'], bundle: true, format: 'esm', target: 'es2022', outdir: '.preview', sourcemap: true, jsx: 'automatic' });
// Build the discoverable preview entry too, so it cannot silently diverge from production exports.
await build({ absWorkingDir: root, entryPoints: ['preview/foundation.preview.tsx'], bundle: true, format: 'esm', target: 'es2022', outdir: '.preview/discovery', jsx: 'automatic' });
await copyFile(`${root}preview/index.html`, `${root}.preview/index.html`);
