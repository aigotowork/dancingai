/** @aiPurpose Optional platform boundaries share one workspace and one explicit build order. */
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const hosts=['cli','vscode','feedback-native','browser','inspection-design-browser'];
for(const host of process.argv.length>2?process.argv.slice(2):hosts){
 if(!hosts.includes(host))throw new Error(`Unknown host ${host}`);
 const result=spawnSync('pnpm',['--dir',`hosts/${host}`,'build'],{cwd:root,stdio:'inherit'});
 if(result.status!==0)process.exit(result.status??1);
}
