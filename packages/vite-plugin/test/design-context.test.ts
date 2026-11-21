/** @aiPurpose Verify actual Vite publication and optional map references preserve Runtime production exclusion. */
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {afterEach, expect, it} from 'vitest';
import {build, createServer, type ViteDevServer} from 'vite';
import {designContextPlugin} from '../src/design-context/index.js';
import {debugToolsPlugin} from '../src/index.js';
import {createDesignReader, type DesignPublication} from '@dancingai/inspection-contracts/design-context';

const roots: string[] = [], servers: ViteDevServer[] = [];
afterEach(async () => {await Promise.all(servers.splice(0).map(server => server.close())); await Promise.all(roots.splice(0).map(root => rm(root, {recursive: true, force: true})));});
const publication: DesignPublication = {manifest: {schemaVersion: 1, projectId: 'build-project', revision: 'r1', subjects: [{id: 'shared-card', kind: 'component', title: 'Shared design'}]}, bindings: {schemaVersion: 1, projectId: 'build-project', revision: 'r1', bindings: [
  {id: 'first', documentId: 'document', target: {kind: 'instance', id: 'first'}, subjectIds: ['shared-card']},
  {id: 'second', documentId: 'document', target: {kind: 'instance', id: 'second'}, subjectIds: ['shared-card']},
]}};
async function root() {
  const root = await mkdtemp(fileURLToPath(new URL('../tmp-design-', import.meta.url))); roots.push(root);
  await writeFile(path.join(root, 'index.html'), '<!doctype html><html><body><div id="app" data-design-binding="first"></div><script type="module" src="/main.js"></script></body></html>');
  await writeFile(path.join(root, 'main.js'), 'document.getElementById("app").textContent = "Published design";');
  return root;
}
it.each(['/consumer/', './'])('emits canonical publication and discoverable source-map references with base %s without exposing Runtime or source text', async base => {
  const projectRoot = await root();
  const result = await build({configFile: false, root: projectRoot, base, logLevel: 'silent', plugins: [debugToolsPlugin(), designContextPlugin({publication, sourceMapReference: true})], build: {write: false, sourcemap: true}});
  const outputs = (Array.isArray(result) ? result : [result]).flatMap(value => 'output' in value ? value.output : []);
  const text = (name: string) => {const output = outputs.find(value => value.fileName === name); if (!output || output.type !== 'asset') throw new Error(`Missing ${name}`); return typeof output.source === 'string' ? output.source : new TextDecoder().decode(output.source);};
  const emitted = JSON.parse(text('inspection-design.json'));
  const reader = createDesignReader(emitted);
  const context = {projectId: 'build-project', revision: 'r1', documentId: 'document'};
  expect(reader.read({context, bindingIds: ['first']}).subjects).toEqual(reader.read({context, bindingIds: ['second']}).subjects);
  expect(text('index.html')).toContain(`rel="inspection-design" href="${base}inspection-design.json"`);
  const maps = outputs.filter(value => value.fileName.endsWith('.map'));
  expect(maps.length).toBeGreaterThan(0);
  for (const map of maps) {
    const value = JSON.parse(text(map.fileName));
    expect(value.x_inspection_design).toEqual({schemaVersion: 1, projectId: 'build-project', revision: 'r1', publicationUrl: base === './' ? '../inspection-design.json' : '/consumer/inspection-design.json'});
    expect(value).not.toHaveProperty('sourcesContent');
    expect(JSON.stringify(value.sources)).not.toContain(projectRoot);
  }
  const code = outputs.filter(value => value.type === 'chunk').map(value => value.code).join('\n');
  expect(code).not.toMatch(/@dancingai\/client|virtual:dancingai|installDebugTools|__dancingaiUseSiteId/);
});
it('serves the same canonical document and reports invalid replacement without a stale success', async () => {
  let value: unknown = publication;
  const server = await createServer({configFile: false, root: await root(), logLevel: 'silent', plugins: [designContextPlugin({publication: () => value})], server: {host: '127.0.0.1', port: 0}}); servers.push(server); await server.listen();
  const address = server.httpServer!.address(); if (!address || typeof address === 'string') throw new Error('Missing port');
  const url = `http://127.0.0.1:${address.port}/inspection-design.json`;
  expect(await (await fetch(url)).json()).toEqual(publication);
  value = {manifest: {schemaVersion: 2}};
  const response = await fetch(url); expect(response.status).toBe(500); expect(await response.text()).toContain('Invalid design publication');
});
it('rejects invalid assets and invalid publication at the build boundary', async () => {
  expect(() => designContextPlugin({publication, fileName: '../outside.json'})).toThrow();
  await expect(build({configFile: false, root: await root(), logLevel: 'silent', plugins: [designContextPlugin({publication: {manifest: {schemaVersion: 2}}})]})).rejects.toThrow('Invalid design publication');
});
