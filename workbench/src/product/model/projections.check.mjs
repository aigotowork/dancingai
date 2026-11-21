/** @aiPurpose Run bounded projection checks using live native source declarations and owned temporary output only. */
import {build} from 'esbuild';
import {mkdtemp, rm} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {aliases, sourceRoot} from '../../../test/service-feedback/run-unified.mjs';
const here=dirname(fileURLToPath(import.meta.url)),temporary=await mkdtemp(join(sourceRoot,'.product-model-check-'));
try {const output=join(temporary,'check.mjs');await build({entryPoints:[join(here,'projections.check.ts')],outfile:output,bundle:true,platform:'node',format:'esm',external:['react','react-dom'],alias:aliases,logLevel:'warning'});await import(pathToFileURL(output).href);}
finally {await rm(temporary,{recursive:true,force:true});}
