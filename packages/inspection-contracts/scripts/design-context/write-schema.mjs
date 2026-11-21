import {writeFile, mkdir} from 'node:fs/promises';
import {designManifestJsonSchema, designBindingIndexJsonSchema, designPublicationJsonSchema} from '../../dist/design-context/index.js';
await mkdir(new URL('../../schema/design-context/', import.meta.url), {recursive: true});
for (const [name, schema] of Object.entries({manifest: designManifestJsonSchema, bindings: designBindingIndexJsonSchema, publication: designPublicationJsonSchema})) {
  await writeFile(new URL(`../../schema/design-context/${name}.json`, import.meta.url), JSON.stringify(schema, null, 2) + '\n');
}
