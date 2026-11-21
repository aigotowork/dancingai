/** Check the actual exported declarations from a consumer outside the source tree. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, symlink, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('public SDK declarations preserve native input and output types', async t => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const directory = await mkdtemp(join(tmpdir(), 'dancingai-page-sdk-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  await symlink(join(root, 'node_modules'), join(directory, 'node_modules'), 'dir');
  await writeFile(join(directory, 'consumer.ts'), `
import {getDancingaiPageClient, type PageCapabilityClient, type PageCapabilityEvent, type ObjectHandle} from '@dancingai/inspection-page/client';
const page = getDancingaiPageClient(window)!;
const api: PageCapabilityClient = page;
async function useOriginalOwner() {
  const {target} = (await api.html.query({selector: 'button', limit: 10})).items[0]!;
  const captured = await api.html.capture({target});
  const result = await api.notes.addCapture({requestId: 'typed-capture', capture: captured});
  const state: 'accepted' | 'rejected' | 'conflict' = result.state;
  const info = await api.runtime.getInfo({});
  const localHit = await api.runtime.local.getAtPoint({x:10,y:20});
  if (localHit.id) await api.runtime.local.readBox({scopeId:localHit.scopeId,id:localHit.id});
  const source = (await api.objects.listSources({})).items[0]!.source;
  const handle: ObjectHandle = (await api.objects.query({source})).items[0]!.handle;
  const observed = await api.objects.read({handle});
  if (observed.kind === 'canvas-object') console.log(observed.value.node.id, observed.value.properties);
  const image = await api.objects.captureImage({handle});
  const media: 'image/png' | 'image/jpeg' | 'image/webp' = image.mediaType;
  await api.notes.addResource({requestId: 'typed-image', resource: image});
  // @ts-expect-error Captured image resources are files, not clipboard inputs.
  await api.notes.addImage({requestId: 'wrong-image-source', image});
  await api.runtime.rpc['overlay.highlight_component']({sessionId: info.sessionId, params: {componentId: 'component_1'}});
  page.subscribe((event: PageCapabilityEvent) => console.log(event.cursor));
  return state;
}
// @ts-expect-error Native strict input requires selector.
api.html.query({limit: 10});
// @ts-expect-error Notes writes require the original request identity.
api.notes.flush({});
// @ts-expect-error Runtime credentials are not Page methods.
api.runtime.rpc['server.create_project']({});
// @ts-expect-error A plain object id cannot replace a scoped handle.
api.objects.read({handle: {id: 'object-1'}});
void useOriginalOwner;
`);
  await writeFile(join(directory, 'tsconfig.json'), JSON.stringify({compilerOptions: {noEmit: true, strict: true, skipLibCheck: true, target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', lib: ['ES2022', 'DOM', 'DOM.Iterable'], types: ['node', 'react']}, files: ['consumer.ts']}));
  const result = spawnSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', join(directory, 'tsconfig.json')], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stdout + result.stderr);
});
