/** Build owned candidates without modifying dist, locks or dependency trees. */
import {createRequire} from 'node:module';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve, join, dirname} from 'node:path';
const root=resolve(new URL('../../../..',import.meta.url).pathname), app=join(root,'apps/inspection-page');
const require=createRequire(join(app,'package.json')), {build}=require('esbuild');
const candidate=resolve(process.env.LIGHTWEIGHT_CANDIDATE??join(app,'.artifacts/runs/agentation-lightweight'));
const checks=join(app,'.controller/agentation-lightweight/evidence/checks/current');await mkdir(candidate,{recursive:true});await mkdir(checks,{recursive:true});
async function run(name,args,cwd=root){try{const output=execFileSync(process.execPath,args,{cwd,encoding:'utf8',maxBuffer:8_000_000});return writeFile(join(checks,name+'.log'),output);}catch(error){await writeFile(join(checks,name+'.log'),String(error.stdout??'')+String(error.stderr??''));throw error;}}
await run('feedback-build',[require.resolve('typescript/bin/tsc'),'-p','capabilities/feedback/ui/tsconfig.json','--outDir',join(candidate,'feedback-ui')]);
const paths=Object.fromEntries([['context-composer','context-composer/index.d.ts'],['ideas','ideas/index.d.ts'],['session','feedback-session/index.d.ts'],['session/browser','feedback-session/browser.d.ts']].map(([name,file])=>['@dancingai/feedback-ui/'+name,[join(candidate,'feedback-ui',file)]]));
paths['@dancingai/inspection/overlay']=[require.resolve('@dancingai/inspection/overlay/development-source')];
await writeFile(join(candidate,'page-check.json'),JSON.stringify({extends:join(app,'tsconfig.json'),compilerOptions:{paths},include:[join(app,'src')]},null,2));
await run('page-build',[require.resolve('tsup/dist/cli-default.js'),'src/index.ts','src/screenshot-provider.ts','src/context/index.ts','src/experience/index.ts','src/browser-host.ts','--format','esm','--dts','--clean','--tsconfig',join(candidate,'page-check.json'),'--out-dir',join(candidate,'page')],app);
await run('page-typecheck',[require.resolve('typescript/bin/tsc'),'-p',join(candidate,'page-check.json'),'--noEmit']);
const referenceRequire=createRequire(join(dirname(root),'design-workbench/package.json'));
const sqlite=process.env.LIGHTWEIGHT_SQLITE_ENTRY??referenceRequire.resolve('better-sqlite3');
await build({entryPoints:[join(root,'capabilities/inspection/server/dist/index.js')],bundle:true,format:'esm',platform:'node',packages:'external',alias:{'@dancingai/api/events':join(root,'capabilities/events/dist/index.js'),'better-sqlite3':sqlite},external:[sqlite],outfile:join(candidate,'server.mjs')});
await writeFile(join(checks,'candidate.json'),JSON.stringify({candidate,feedback:'Current public UI build',overlay:paths['@dancingai/inspection/overlay'][0],server:'Existing public server + events, isolated bundle',sqlite:'Existing reference package; only imported, memory inspection binding selected'},null,2));
console.log(candidate);
