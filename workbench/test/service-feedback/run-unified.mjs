/** @aiPurpose Run scoped consumer checks against live native schemas without updating shared dist artifacts. */
import {build} from 'esbuild';
import {mkdtemp, rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../../../',import.meta.url));
export const aliases={
  '@dancingai/api/feedback':join(root,'packages/api/src/feedback-service/client.ts'),
  '@dancingai/api/service':join(root,'packages/api/src/service/index.ts'),
  '@dancingai/inspection-contracts/context':join(root,'packages/inspection-contracts/src/context/index.ts'),
  '@dancingai/feedback/model':join(root,'packages/feedback/src/model/model/index.ts'),
  '@dancingai/feedback/model/decisions':join(root,'packages/feedback/src/model/model/decisions/index.ts'),
  '@dancingai/feedback/history-model':join(root,'packages/feedback/src/model/index.ts'),
  '@dancingai/feedback/clients':join(root,'packages/feedback/src/clients/index.ts'),
  '@dancingai/feedback/contract':join(root,'packages/feedback/src/contract/index.ts'),
  '@dancingai/feedback/contract/schemas':join(root,'packages/feedback/src/contract/schemas/index.ts'),
  '@dancingai/feedback/decisions':join(root,'packages/feedback/src/services/decisions/index.ts'),
  '@dancingai/feedback/service':join(root,'packages/feedback/src/service.ts'),
};
export const sourceRoot=root;
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const temporary=await mkdtemp(join(root,'workbench/test/service-feedback/.unified-run-'));
  try {
    const files = [['workbench/test/service-feedback/unified.test.ts','unified.test.mjs'],
      ['workbench/test/service-feedback/recovery.test.mjs','recovery.test.mjs'],
      ['workbench/src/service-feedback/feedback/feedback-mock.check.ts','feedback-mock.test.mjs']];
    for(const [source,name] of files) await build({entryPoints:[join(root,source)],outfile:join(temporary,name),bundle:true,platform:'node',format:'esm',external:['react','react-dom'],alias:aliases,logLevel:'warning'});
    const result=spawnSync(process.execPath,['--test',...files.map(([,name])=>join(temporary,name))],{cwd:root,stdio:'inherit'});
    if(result.status)process.exitCode=result.status;
  } finally {await rm(temporary,{recursive:true,force:true});}
}
