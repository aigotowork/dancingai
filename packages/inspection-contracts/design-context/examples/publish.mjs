// Build adapter example. manifest.json is authored source; use-sites.json represents
// an external compiler's explicit design-to-use-site mapping, not name inference.
import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {designAttributes, attachDesignSourceMapReference} from '../../src/design-context/index.js';
import {writeDesignPublication} from '../../src/design-context/node/index.js';

const manifest = JSON.parse(await readFile(new URL('./manifest.json', import.meta.url), 'utf8'));
const sites = JSON.parse(await readFile(new URL('./use-sites.json', import.meta.url), 'utf8'));
const scope = {documentId: 'checkout-preview', pageId: 'checkout'};
const bindings = {
  schemaVersion: 1, projectId: manifest.projectId, revision: manifest.revision,
  bindings: [{id: 'page:checkout', ...scope, target: {kind: 'page', id: 'checkout'}, subjectIds: ['page.checkout']}, ...sites.flatMap(site => [
    {id: `use:${site.useSiteId}`, ...scope, target: {kind: 'use-site', id: site.useSiteId}, subjectIds: site.designIds},
    {id: `instance:${site.instanceId}`, ...scope, target: {kind: 'instance', id: site.instanceId}, subjectIds: site.designIds},
  ])],
};
const out = new URL('./generated/', import.meta.url);
const receipt = await writeDesignPublication({publication: {manifest, bindings}, outFile: fileURLToPath(new URL('design-context.json', out))});
const sourceMap = attachDesignSourceMapReference({version: 3, sources: [], names: [], mappings: ''}, {
  schemaVersion: 1, projectId: manifest.projectId, revision: manifest.revision, publicationUrl: './design-context.json',
});
await writeFile(new URL('app.js.map', out), JSON.stringify(sourceMap, null, 2) + '\n');
// Show how a build injects canonical attributes. A real HTML serializer escapes values.
const attributes = sites.map(site => ({useSiteId: site.useSiteId, attributes: designAttributes({targets: [
  {kind: 'use-site', id: site.useSiteId}, {kind: 'instance', id: site.instanceId},
]})}));
await writeFile(new URL('attributes.json', out), JSON.stringify(attributes, null, 2) + '\n');
console.log(JSON.stringify(receipt));
