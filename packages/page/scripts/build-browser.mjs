/** @aiPurpose Produce self-contained no-build artifacts with no runtime imports or CDN dependencies. */
import {build} from 'esbuild';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const output = process.argv[2] ?? fileURLToPath(new URL('../dist/browser/', import.meta.url));
await mkdir(output, {recursive: true});
for (const [entry, format, file] of [['index.ts','esm','dancingai.js'],['global.ts','iife','dancingai.global.js']]) {
  await build({entryPoints:[fileURLToPath(new URL('../src/browser/'+entry,import.meta.url))],outfile:output+'/'+file,
    plugins: [{name: 'exclude-archived-ui', setup(builder) {
      builder.onLoad({filter: /[\\/]\.archived[\\/]/}, args => ({errors: [{text: `Archived UI must not enter the browser distribution: ${args.path}`}]}));
    }}],
    sourcemap:process.env.DANCINGAI_BROWSER_SOURCEMAP === 'inline' ? 'inline' : false,sourcesContent:true,bundle:true,format,platform:'browser',target:'es2022',minify:true,define:{'process.env.NODE_ENV':'"production"','import.meta.hot':'undefined'},logLevel:'warning'});
}
console.log('Standalone browser artifacts:',output);
