/** Build only current readers and retire exact obsolete development outputs after a successful compile. */
import {spawnSync} from 'node:child_process';
import {rm} from 'node:fs/promises';
const result = spawnSync(process.execPath, [new URL('../node_modules/typescript/bin/tsc', import.meta.url).pathname, '-p', new URL('../../page-review-workflow/tsconfig.json', import.meta.url).pathname], {stdio: 'inherit'});
if (result.status !== 0) process.exit(result.status ?? 1);
for (const name of ['index', 'workflow', 'mapping', 'contracts']) for (const extension of ['js', 'd.ts']) {
  await rm(new URL(`../dist/${name}.${extension}`, import.meta.url), {force: true});
}
