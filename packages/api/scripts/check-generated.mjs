/** Check each owned projection without rewriting generated source. */
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
for (const name of ['current-feedback', 'local-feedback', 'page-review-current', 'context', 'feedback-service']) {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('./generate-' + name + '.mjs', import.meta.url)), '--check'], {stdio: 'inherit'});
  if (result.status !== 0) process.exit(result.status ?? 1);
}
process.stdout.write('Current API contract projections are reproducible.\n');
