/** @aiPurpose Bundle the small extension popup and reuse the public standalone Page artifact. */
import {build} from 'esbuild';
import {cp,mkdir,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)), output=process.argv[2]??root+'dist';
await rm(output,{recursive:true,force:true});
for(const entry of ['options', 'reference']) {
  await mkdir(output+'/'+entry,{recursive:true});
  await build({entryPoints:[root+'src/'+entry+'/index.ts'],outfile:output+'/'+entry+'/index.js',bundle:true,format:'esm',platform:'browser',target:'chrome116',minify:true});
  for(const file of ['index.html','style.css'])await cp(root+'src/'+entry+'/'+file,output+'/'+entry+'/'+file);
}
await build({entryPoints:[root+'src/reference/relay.ts'],outfile:output+'/reference/relay.js',bundle:true,format:'iife',platform:'browser',target:'chrome116',minify:true});
await build({entryPoints:[root+'src/background.ts'],outfile:output+'/background.js',bundle:true,format:'esm',platform:'browser',target:'chrome116',minify:true});
await cp(fileURLToPath(import.meta.resolve('@dancingai/ui/tokens.css')),output+'/options/tokens.css');
await cp(root+'manifest.json',output+'/manifest.json');
await cp(fileURLToPath(import.meta.resolve('@dancingai/inspection-page/browser/global')),output+'/page.js');
console.log('Built DancingAI page launcher: '+output);
