/** @aiPurpose Produce self-contained no-build artifacts with no runtime imports or CDN dependencies. */
import {build} from 'esbuild';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export async function buildBrowserArtifacts(output, {diagnostic = false, write = true} = {}) {
  if (write) await mkdir(output, {recursive: true});
  return Promise.all([['index.ts', 'esm', 'dancingai.js'], ['global.ts', 'iife', 'dancingai.global.js']].map(async ([entry, format, file]) => {
    const result = await build({entryPoints: [fileURLToPath(new URL('../src/browser/' + entry, import.meta.url))], outfile: resolve(output, file),
      absWorkingDir: fileURLToPath(new URL('../../../', import.meta.url)),
      plugins: [{name: 'exclude-archived-ui', setup(builder) {
        builder.onLoad({filter: /[\\/]\.archived[\\/]/}, args => ({errors: [{text: `Archived UI must not enter the browser distribution: ${args.path}`}]}));
      }}],
      sourcemap: diagnostic ? 'inline' : false, sourcesContent: diagnostic, legalComments: 'eof',
      bundle: true, format, platform: 'browser', target: 'es2022', minify: true, write, metafile: true,
      define: {'process.env.NODE_ENV': '"production"', 'import.meta.hot': 'undefined'}, logLevel: 'warning'});
    return {file, ...result};
  }));
}

if (import.meta.main) {
  const output = process.argv[2] ?? fileURLToPath(new URL('../dist/browser/', import.meta.url));
  await buildBrowserArtifacts(output, {diagnostic: process.env.DANCINGAI_BROWSER_SOURCEMAP === 'inline'});
  console.log('Standalone browser artifacts:', output);
}
