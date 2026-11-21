/** Explicit owned-window OS screenshot, including native menus absent from CDP. */
import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {readFile,writeFile,stat} from 'node:fs/promises';import {join} from 'node:path';import {fileURLToPath} from 'node:url';
const exec=promisify(execFile),runPath=process.env.REVIEW_RUN_FILE;if(!runPath)throw new Error('Set REVIEW_RUN_FILE to the running owned host run.json.');
const run=JSON.parse(await readFile(runPath,'utf8')),label=process.argv[2]??'native-window';if(!/^[a-zA-Z0-9-]+$/.test(label))throw new Error('Screenshot label must contain only letters, digits or hyphens.');
await stat(run.profile);
const command=(await exec('/bin/ps',['-p',String(run.pid),'-o','command='])).stdout;
if(!command.includes(run.executable)||!command.includes(run.profile))throw new Error('Original owned Code PID/profile binding no longer matches.');
const probe=join(run.temporary,'owned-window-probe');await exec('clang',['-fno-modules',fileURLToPath(new URL('window.c',import.meta.url)),'-framework','ApplicationServices','-o',probe]);
const output=(await exec(probe,[String(run.pid)])).stdout;const windows=output.trim().split('\n').filter(Boolean).map(JSON.parse).filter(x=>x.pid===run.pid&&x.layer===0);
if(windows.length!==1)throw new Error(`Expected one owned Code window; observed ${windows.length}.`);
const evidence={pid:run.pid,windowId:windows[0].windowId,path:join(run.evidence,label+'.png')};
try{await exec('/usr/sbin/screencapture',['-x','-l',String(evidence.windowId),evidence.path]);evidence.status='captured'}catch(e){evidence.status='unavailable';evidence.error=e.stderr||e.message;throw e}finally{await writeFile(join(run.evidence,label+'.window.json'),JSON.stringify(evidence,null,2));}
console.log(JSON.stringify(evidence));
