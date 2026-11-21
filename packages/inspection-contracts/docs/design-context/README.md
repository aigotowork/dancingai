# @dancingai/inspection-design-context

Publish and read authored design knowledge in static HTML and engineering projects. Stable subject IDs connect site/page/region/component intent to explicit use-sites and instances. No React, server, runtime observation or public source content is required.

The [current model](../docs/design-context.md) explains identity and failure semantics; [native declarations](src/contracts.ts) and [schema definitions](src/schema.ts) own the exact contract. This is local implementation version `0.0.0`, not a claim of npm/CDN publication.

## Author and validate

Keep the existing design source authoritative. Adapt it into a `DesignPublication` bundle `{manifest, bindings?}`; see [manifest.json](examples/manifest.json) for subjects, resource links, relationships, structured scenarios and a process with failure recovery. Supply your own project ID and explicit publication revision. Do not derive stable subject IDs from paths or compile use-site IDs.

```js
import {validateDesignPublication, createDesignReader} from '@dancingai/inspection-design-context';
const publication = {manifest: authoredManifest, bindings: generatedBindings};
const checked = validateDesignPublication(publication);
if (checked.status === 'invalid') console.error(checked.issues);
const reader = createDesignReader(publication);
const result = reader.read({
  context: {projectId: 'portable-checkout', revision: 'preview-42', documentId: 'checkout-preview', pageId: 'checkout'},
  targets: [{kind: 'use-site', id: 'checkout:confirm:header'}],
});
// result.subjects, resources, scenarios, processes, relationships, bindings, issues
// Always inspect result.status before presenting the knowledge as associated.
```

Non-TypeScript publishers can consume Draft 2020-12 JSON Schema at package exports `/schema/publication.json`, `/schema/manifest.json`, `/schema/bindings.json`. These generated files describe structure. The public validators additionally enforce reference integrity, unique IDs, process links and manifest/binding fences. Duplicate target candidates are allowed in publication and refused as ambiguous when queried; a binding explicitly naming multiple subjects is valid.

Version 1 rejects unknown core fields/versions and preserves namespaced JSON `extensions`. Relative and HTTP(S) resource links stay inert. Hosts render prose as text and own fetching/opening policy. A bare manifest is explicitly wrapped as `{manifest}`; the API never guesses the payload shape.

## Bind HTML or build output

```html
<html data-design-project="portable-checkout" data-design-revision="preview-42"
      data-design-document="checkout-preview" data-design-page="checkout">
<button data-design-id="component.confirm" data-design-instance="confirm-header">Confirm</button>
<button data-design-id="component.confirm" data-design-instance="confirm-footer">Confirm</button>
```

`readDesignMarkers(element)` returns `{subjectIds,bindingIds,targets}` for that element. `designAttributes(selection)` emits unescaped attribute values for a build's serializer. `DESIGN_MARKERS` exports canonical names. The host supplies document admission context separately; selectors never inherit or infer ancestor identity. See [static.html](examples/static.html). Actual bundled script/inline/offline adoption is owned by [the browser host](../../../apps/inspection-design-browser/README.md).

One component may have many roots/instances. Targets distinguish `page`, `region`, `definition`, `use-site`, `instance`. A build explicitly maps its existing compile addresses; the domain library never discovers React/Fiber identity. Missing targets return `missing` or `partial`; overlapping target records return `ambiguous`, wrong project/document/page `mismatch`, old revision `stale`, invalid publication/query `invalid`, absent publication `unavailable`. Refusal results contain no guessed subjects. `createDesignReader` snapshots and freezes accepted publication data; create a new reader on update. The pure reader owns no listeners or persistent resources.

## Publish with Node

```js
import {writeDesignPublication, DesignPublicationError} from '@dancingai/inspection-design-context/node';
const receipt = await writeDesignPublication({publication, outFile: './public/design-context.json'});
// receipt = {file: absolutePath, projectId, revision}
```

The writer validates before effects and atomically replaces one JSON bundle with a temporary-file rename. A validation failure throws `DesignPublicationError` with structured `issues`; an I/O failure is the native Node error. It makes no network requests or automatic retries. A caller owns output location and authoring-source separation. Atomic visibility is not a crash-durability guarantee or multi-file deployment transaction.

Build the package with `npm run build`; run `node examples/publish.mjs` inside this package for a complete local publication adapter. It reads the authored manifest plus a representative external compile index, generates use-site/instance bindings, and writes `examples/generated/design-context.json`, canonical attribute values and an optional map reference. The fixture compile index demonstrates adaptation; real Vite build evidence belongs to integration. Generated data is disposable projection, never an editable source.

Optional bridge:

```js
import {attachDesignSourceMapReference} from '@dancingai/inspection-design-context';
const nextMap = attachDesignSourceMapReference(existingV3Map, {
  schemaVersion: 1, projectId: 'portable-checkout', revision: 'preview-42',
  publicationUrl: './design-context.json',
});
```

This preserves existing map fields and adds `x_inspection_design`; it never requires or adds source text. Unsupported map versions and invalid references throw. Source maps are optional. The build owner ensures extension retention after final transforms.

## Development and evidence

Runtime dependency is Zod `4.6.7`; Node tools require Node >=20.19. TypeScript `5.9.2` and Node declarations `24.2.0` are build-only. Root has no Node imports. `npm run build` emits ESM/declarations and JSON Schemas. `npm test` runs the authored focused cases against built output. Shared dependency installation and actual composition verification belong to [Inspection development](../../../.tools/inspection-development/README.md); [task state](../../../.controller/inspection-design-context/tasks/model.md) records authored versus executed coverage.

Relative resource links use the publication location, not the currently viewed business page. Hosts call `resolveDesignResourceUrl(resource.url, publicationBaseUrl)`: fetched publications supply the admitted final response URL; inline/engineering inputs supply explicit `resourceBaseUrl` or their document base captured at admission. The helper accepts absolute HTTP(S)/file bases, remains inert and rejects unsupported schemes. A later navigation or `<base>` mutation does not change admitted resource identity. See [resource location admission](../docs/design-context.md#resource-location-admission).

For a whole-site catalog with no page bindings or document metadata, read the validated native manifest inventory, then call `reader.readSubjects({projectId, revision, subjectIds})`. This publication-only operation returns the same native reading shape with no bindings or DOM association claim. It never invents a document ID. Keep catalog state distinct from document selection; `.read` still requires the complete current document context.
