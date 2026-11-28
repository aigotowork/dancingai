/** Build the single downloadable Node ESM from the portable contract and client. */
import {build} from 'esbuild';
import {isBuiltin} from 'node:module';
import {mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const defaultOutput = resolve(root, 'packages/api/assets/project-cli/dancingai-v5.mjs');

export async function buildProjectCli(output = defaultOutput) {
  const {outputFiles, metafile} = await build({
    absWorkingDir: root, entryPoints: ['packages/api/src/project-cli.ts'], outfile: output,
    bundle: true, platform: 'node', format: 'esm', target: 'node24', minify: true, legalComments: 'eof',
    banner: {js: '// DancingAI project CLI'}, metafile: true, write: false,
  });
  const [bundle] = outputFiles;
  const [metadata] = Object.values(metafile.outputs);
  if (outputFiles.length !== 1 || metadata.imports.some(entry => !entry.external || !isBuiltin(entry.path))) {
    throw new Error('The project CLI must be one ESM file with only Node built-ins as external dependencies');
  }
  return {bundle, metafile};
}

if (import.meta.main) {
  const {bundle} = await buildProjectCli();
  const previous = await readFile(bundle.path).catch(error => {if (error.code !== 'ENOENT') throw error;});
  if (!previous?.equals(bundle.contents)) {
    const temporary = `${bundle.path}.${process.pid}.tmp`;
    await mkdir(dirname(bundle.path), {recursive: true});
    try {await writeFile(temporary, bundle.contents, {mode: 0o755}); await rename(temporary, bundle.path);}
    finally {await rm(temporary, {force: true});}
  }
  console.log(`Built ${bundle.path} (${bundle.contents.length} bytes)`);
}
