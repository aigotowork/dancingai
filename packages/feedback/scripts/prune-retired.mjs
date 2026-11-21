/** @aiPurpose Remove retired execution artifacts only from this package's development output after compilation. */
import {rm} from 'node:fs/promises';
for (const name of ['workbench/', 'application/', 'journal/', 'node/', 'commands.js', 'commands.d.ts', 'contracts.js', 'contracts.d.ts']) {
  await rm(new URL('../dist/' + name, import.meta.url), {recursive: true, force: true});
}
// Every former current implementation now has one services or bindings/files owner.
await rm(new URL('../dist/current/', import.meta.url), {recursive: true, force: true});
for (const name of ['services/importing/files', 'services/sharing/node', 'bindings/files/direct/summary', 'bindings/files/node', 'bindings/files/importing']) {
  for (const extension of ['js', 'd.ts']) await rm(new URL(`../dist/${name}.${extension}`, import.meta.url), {force: true});
}
