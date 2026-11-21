/** @aiPurpose Remove only retired generated bridge execution from this package's development output. */
import {rm} from 'node:fs/promises';
for (const name of ['session', 'registry', 'protocol', 'session-contracts']) {
  for (const extension of ['js', 'd.ts']) await rm(new URL(`../dist/bridge/${name}.${extension}`, import.meta.url), {force: true});
}
