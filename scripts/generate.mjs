/** Regenerate the owned projections after the native contracts have built. */
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
for (const script of ['packages/inspection-contracts/scripts/design-context/write-schema.mjs', 'packages/api/scripts/generate.mjs', 'packages/api/scripts/hosted/generate.mjs', 'packages/page/scripts/generate-client.mjs', 'scripts/build-agent-docs.mjs']) {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../' + script, import.meta.url)), ...process.argv.slice(2)], {stdio: 'inherit'});
  if (result.status !== 0) process.exit(result.status ?? 1);
}
