import {build} from 'esbuild';
import {mkdir, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
await mkdir(new URL('../assets/', import.meta.url), {recursive: true});
const result = await build({absWorkingDir: root, entryPoints: ['client/main.tsx', 'client/inspection.ts'], outdir: 'assets', bundle: true, splitting: true, format: 'esm', platform: 'browser', minify: true, metafile: true, define: {'process.env.NODE_ENV': '"production"'}});
await writeFile(new URL('../assets/build-inputs.json', import.meta.url), JSON.stringify(result.metafile, null, 2) + '\n');
console.log('Public5312 scene + SDK injection bundle ready');
