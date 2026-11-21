/** @aiPurpose Check only native product mapping declarations under current Workbench settings without updating shared build outputs. */
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../../../..');
const temporary = await mkdtemp(join(root, '.product-model-types-'));
try {
  const config = join(temporary, 'tsconfig.json');
  await writeFile(config, JSON.stringify({extends: join(root, 'workbench/tsconfig.product.json'), files: [join(here, 'index.ts')], include: []}));
  const code = await new Promise((accept, reject) => {const child = spawn('pnpm', ['exec', 'tsc', '-p', config, '--noEmit'], {cwd: root, stdio: 'inherit'}); child.on('error', reject); child.on('exit', accept);});
  process.exitCode = code ?? 1;
} finally {await rm(temporary, {recursive: true, force: true});}
