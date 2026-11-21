/** @aiPurpose Run only the new Feedback supply checks against current native sources without touching shared builds or running instances. */
import {build} from 'esbuild';
import {mkdtemp, rm} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {aliases, sourceRoot} from '../../../test/service-feedback/run-unified.mjs';
const here = dirname(fileURLToPath(import.meta.url)), temporary = await mkdtemp(join(sourceRoot, '.feedback-contract-check-'));
try {
  const entry = join(temporary, 'check.mjs');
  await build({entryPoints: [join(here, 'feedback-mock.check.ts')], outfile: entry, bundle: true, platform: 'node', format: 'esm', external: ['react', 'react-dom'], logLevel: 'warning',
    alias: {...aliases, '@dancingai/feedback/decisions': resolve(sourceRoot, 'packages/feedback/src/services/decisions/index.ts'), '@dancingai/feedback/service': resolve(sourceRoot, 'packages/feedback/src/service.ts')},
  });
  await import(pathToFileURL(entry).href);
} finally {await rm(temporary, {recursive: true, force: true});}
