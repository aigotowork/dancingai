/** @aiPurpose Remove retired provider artifacts only from this package's development output after compilation. */
import {rm} from 'node:fs/promises';
for (const name of ['local/', 'filesystem/', 'providers.js', 'providers.d.ts', 'candidate.js', 'candidate.d.ts']) {
  await rm(new URL('../../dist/storage/' + name, import.meta.url), {recursive: true, force: true});
}
