/** Exercise the exact kit in a consumer outside the workspace and without DancingAI packages. */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {createServer} from 'vite';
import {buildReactVite} from './build-react-vite.mjs';
import {preflightBrowserExecutable} from './browser-executable.mjs';
import {verifyReactSources} from '../examples/test/verify-react-sources.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const example = join(root, 'examples/react-browser');
const consumer = await mkdtemp(join(tmpdir(), 'dancingai-react-vite-'));
const run = promisify(execFile);
let server;
try {
  const executablePath = await preflightBrowserExecutable();
  const archive = process.argv[2];
  await Promise.all([
    archive ? run('unzip', ['-q', resolve(archive), '-d', consumer]) : buildReactVite(join(consumer, 'dancingai')),
    mkdir(join(consumer, 'src')),
    writeFile(join(consumer, 'package.json'), '{"type":"module"}'),
    copyFile(join(example, 'index.html'), join(consumer, 'index.html')),
  ]);
  // Borrow only the consumer's own toolchain; no workspace package can resolve here.
  for (const name of ['react','react-dom','vite','@vitejs/plugin-react','@types/react','@types/react-dom','@types/node']) {
    const target = join(consumer, 'node_modules', name);
    await mkdir(dirname(target), {recursive:true});
    await symlink(join(root, 'node_modules', name), target, 'dir');
  }
  const source = (await readFile(join(example, 'src/main.tsx'), 'utf8'))
    .replace('@dancingai/inspection-page/react', '../dancingai/DancingAI.mjs');
  await writeFile(join(consumer, 'src/main.tsx'), source);
  await writeFile(join(consumer, 'vite.config.mjs'), `
import react from '@vitejs/plugin-react';
import {objectSources} from './dancingai/object-sources.mjs';
export default {plugins:[objectSources({reactComponents:true,htmlElements:true}),react()]};
`);
  await writeFile(join(consumer, 'type-check.ts'), `
import {DancingAI, type DancingAIProps} from './dancingai/DancingAI.mjs';
import {objectSources, type ObjectSourcesOptions} from './dancingai/object-sources.mjs';
const props: DancingAIProps = { endpoint: 'https://feedback.example/projects/demo/', frames: false,
  sourceBuild: {projectId:'demo', buildId:'verify'} };
const options: ObjectSourcesOptions = { include: file => file.startsWith('src/') };
void [DancingAI, props, objectSources(options)];
`);
  await run(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict', '--skipLibCheck',
    '--target', 'es2022', '--module', 'esnext', '--moduleResolution', 'bundler', 'type-check.ts', 'src/main.tsx',
    '--jsx', 'react-jsx', '--lib', 'es2022,dom'], {cwd:consumer});
  await run(process.execPath, ['--input-type=module', '-e', `
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToString} from 'react-dom/server';
import {DancingAI} from './dancingai/DancingAI.mjs';
assert.equal(renderToString(createElement(DancingAI)), '');
`], {cwd:consumer});
  const host = process.env.DANCINGAI_VERIFY_HOST ?? '127.0.0.1';
  server = await createServer({root:consumer, server:{host,port:0,
    // Vite's inline preamble is allowed; dynamic code evaluation stays blocked.
    headers:{'content-security-policy': "script-src 'self' 'unsafe-inline'"}}});
  await server.listen();
  const {port} = server.httpServer.address();
  assert.ok(port > 0);
  await verifyReactSources(`http://${host}:${port}`, executablePath);
  console.log('Portable kit verified: consumer declarations, Node SSR without a DOM, and browser source positions with dynamic evaluation blocked.');
} finally {
  await server?.close();
  await rm(consumer, {recursive:true,force:true});
}
