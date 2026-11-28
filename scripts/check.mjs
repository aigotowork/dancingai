/** @aiPurpose Focused migration guarantees; browser and external installation have separate explicit lifetimes. */
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const nodeTests=[
 'packages/feedback/test/storage-composition.test.mjs',
 'packages/feedback/test/unified-conversations.test.mjs',
 'packages/api/test/hosted/binding.test.mjs','packages/api/test/hosted/binding-native.test.mjs',
 'packages/api/test/hosted/portable.test.mjs','packages/api/test/feedback-service.test.mjs',
 'packages/api/test/account-service.test.mjs', 'packages/api/test/hosted/accounts.test.mjs',
 'packages/api/test/project-cli.test.mjs', 'service/test/native-registration.test.mjs',
 'packages/api/test/feedback-conversations.test.mjs',
 'packages/api/test/local-feedback-conversations.test.mjs',
 'packages/page/src/feedback-ui/context-composer/composer.test.mjs','packages/page/src/feedback-ui/ideas/ideas.test.mjs','packages/page/test/client.test.mjs','packages/page/test/panel-distribution.test.mjs',
 'packages/api/test/sdk/connection.test.mjs','packages/api/test/sdk/watch.test.mjs','packages/cli/test/command.test.mjs','packages/cli/test/reading-recipe.test.mjs',
 'hosts/cli/test/remote/cli.test.mjs',
];
// Resolve existing host test filenames rather than depending on shell glob expansion.
import {readdirSync} from 'node:fs';
nodeTests.splice(nodeTests.indexOf('hosts/cli/test/remote/cli.test.mjs'),1,...readdirSync(new URL('../hosts/cli/test/remote/',import.meta.url)).filter(n=>n.endsWith('.test.mjs')).map(n=>'hosts/cli/test/remote/'+n));
for(const [command,args] of [
 ['node',['scripts/check-design-system.mjs']],
 ['node',['--experimental-test-module-mocks','--test','--test-concurrency=1',...nodeTests]],
 ['pnpm',['exec','vitest','run','packages/vite-plugin/test/vite-integration.test.ts','packages/api/test/inspection/server/runtime-connection-witness.test.ts','packages/api/test/inspection/server/event-delivery-fencing.test.ts','packages/api/test/inspection/server/unified-annotation.test.ts','packages/page/test/inspection-ui/control/selection-recovery.test.ts']],
]){const result=spawnSync(command,args,{cwd:root,stdio:'inherit'});if(result.status!==0)process.exit(result.status??1);}
