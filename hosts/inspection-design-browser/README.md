# Inspection design browser

A static HTML host for the shared [Inspection design model](../../capabilities/inspection/docs/design-context.md). It reads authored design knowledge through explicit page/element bindings. It owns browser loading and tool lifetime; it does not install a React observer or the development Client.

Implementation and actual acceptance are tracked in the [browser task](../../.controller/inspection-design-context/tasks/browser.md) and [integration evidence](../../.controller/inspection-design-context/tasks/integration.md). The user approved the Fieldnotes visual direction; the production shell now uses that scoped visual language with native reading data and actual target observation.

## Browser distribution

The local build produces `dist/inspection-design.js` (classic script, global `InspectionDesign`) and `dist/inspection-design.mjs` (ESM). Each bundles its complete browser dependency closure and needs no npm import map. The source package's root import installs nothing. The classic artifact's declarative bootstrap is opt-in with `data-inspection-auto`.

Build using the owning Inspection development workspace after integration has prepared dependencies. The local `build` script emits declarations and copies real consumers into `dist/examples/`:

- `url.html` fetches `catalog/design-manifest.json` from another directory and opens its relative design resource beside that publication; serve this directory over HTTP.
- `inline.html` reads an `application/json` script and loads the adjacent classic artifact. It can use a local script file without fetching a manifest.
- `offline.html` embeds both the manifest and built classic artifact; opening this one file requires no network or server.
- `catalog.html` declares no design markers or document metadata; its subject selector reads the whole authored catalog while page association remains unavailable.
- `workspace.html` hosts an actual, independently interactive `business.html` iframe. Its publication is admitted by the outer workspace; the iframe supplies its own explicit document metadata and business state.

These are local distribution artifacts. No public CDN URL or deployed service is established. For a hosted script/manifest, use the actual URL you control and the host's normal CSP/CORS configuration. The offline example embeds script/style, so hosts with a restrictive CSP must supply their own permitted script/style policy.

## Host API and lifecycle

`installDesignBrowser(options)` returns one live controller per Document. Repeating the call returns the existing controller; changing its source is an explicit `update(options)`. The controller exposes `getState`, `subscribe`, `ready`, `update`, `refresh`, `inspect`, `selectSubjects`, `setPicking` and `dispose`. Public data uses the model package's native publication and reading types.

Sources are `{ kind: 'url', url }`, `{ kind: 'inline', publication }`, or `{ kind: 'script', id }`. The payload is the model's `{manifest, bindings?}` publication, including when the script attribute is named `data-inspection-manifest`. Inline values are unknown until canonical validation succeeds. Each load replaces prior admission, clears prior publication/reading and owns a cancellation signal; late results cannot restore an older load. Load status and source/validation failure are observable state, separate from native domain binding outcomes.

After building, a no-bundler page can use the classic artifact:

```html
<html data-design-project="checkout-demo" data-design-revision="preview-1"
      data-design-document="checkout-document" data-design-page="checkout">
<!-- Business page with markers declared by the shared model. -->
<button data-design-instance="confirm-top">Confirm order</button>
<script src="./inspection-design.js" data-inspection-auto
        data-inspection-manifest="./design-manifest.json"></script>
</html>
```

Use `data-inspection-inline="design-publication"` instead of the manifest URL to read `<script type="application/json" id="design-publication">`. Both attributes refer to the same canonical publication. Place the auto script after the page root and JSON script, or use `defer`. Set `data-inspection-shell="false"` to keep only the state API. Without `data-inspection-auto`, the classic file only exposes its global API.

The same state/reading API is available to an ESM consumer:

```js
import { installDesignBrowser, mountDesignBrowserShell } from './inspection-design.mjs';
const controller = installDesignBrowser({
  source: { kind: 'url', url: './design-manifest.json' },
});
await controller.ready;
const result = controller.inspect(document.querySelector('[data-design-instance]'));
const shell = mountDesignBrowserShell(controller);
// Explicit replacement replaces admission and cancels the previous load.
await controller.update({ source: { kind: 'inline', publication: nextPublication } });
shell.dispose();
controller.dispose();
```

`context` can provide the model's `DesignDocumentContext` directly. Otherwise `contextRoot` (default `document.documentElement`) must declare project, revision and document metadata; no fallback identity is invented. The shared `readDesignMarkers` reads only the selected element. The picker chooses the nearest explicitly marked element in the click path; direct `inspect(element)` never inherits ancestor markers. A detached or foreign Document selection is rejected.

The publication can be `ready` without document metadata. Its authored inventory is `state.publication.manifest.subjects`; `controller.selectSubjects(['component.confirm'])` calls the canonical `reader.readSubjects` with that publication's project/revision. `state.catalogSubjectIds` and native `state.catalogReading` remain separate from DOM `selection`, `context` and `reading`. No document ID or target binding is invented. A missing document context is reported as `state.associationFailure`; catalog reading remains usable. The shell's subject selector switches between authored catalog and current page/element. `selectSubjects([])` returns to the preserved page selection.

Resource locations use the canonical `resolveDesignResourceUrl` and admitted `state.resourceBaseUrl`. URL sources capture the final response URL, including redirects; injected fetchers with an empty response URL use the admitted absolute request URL. Inline/script sources accept optional `resourceBaseUrl`, otherwise capture the document base at admission. Later navigation or `<base>` changes cannot silently relocate those links. Classic inline configuration can provide `data-inspection-resource-base`. Relative offline resources resolve against a captured file base; a fully inline reader needs no network for its own operation, while linked documents still need to be included or reachable separately.

`mountDesignBrowserShell(controller, options)` is optional and returns an idempotent cleanup. A replacement view can subscribe and invoke the same public actions. The shell's `container` may belong to a different accessible Document from the controller's target. It keeps directory, pinned object/source controls and independently scrolling reading; selection remains in the controller when the shell closes. Disposal closes mounted shells and cancels active picking. Scoped production CSS is bundled as text, including in the one-file offline artifact.

## Real business Document workspace

```js
import { mountDesignDocumentWorkspace } from './inspection-design.mjs';
const workspace = mountDesignDocumentWorkspace({
  container: document.getElementById('workspace'),
  frame: document.getElementById('business'),
  browser: { source: { kind: 'url', url: './design-manifest.json' } },
  // Optional evidenceProvider supplies existing native implementation/Runtime records.
});
await workspace.ready;
const targetController = workspace.getState().controller;
const catalogResult = workspace.selectSubjects(['component.confirm']);
const actualView = workspace.getViewState();
```

The outer ownerDocument admits the publication once. URL/script/inline options refer to that outer Document; resource base is captured with publication admission. The target controller receives the validated publication and admitted resource base as inline input. A real same-origin iframe supplies its own Document/context; no parent document token is substituted. Reload/navigation rebinds the target and aborts obsolete selection/provider work, while catalog identity can survive. `workspace.refresh()` replaces publication admission; `workspace.ready` observes that operation. The `刷新页面` control navigates the actual iframe separately.

`getState()` exposes target availability, current target controller or null, the native publication and native author-only `catalogReading`. A cross-origin/inaccessible/removed target is explicitly unavailable; its DOM and Runtime are not read. The independent native catalog remains usable, including when the initial target is foreign. No new frame messaging protocol is installed. Existing Page frame cooperation retains its own public boundary.

Directory choices read native subjects; explicit Pick selects real elements through target listeners. `设计 / 实现 / 现场` keep the same object. Native scenarios/processes/relationships drive authored SVG nodes and outcomes; graph state does not report execution. Implementation shows native declared bindings and real supplied addresses separately. Actual occurrence buttons choose the corresponding target element. Resource links use the canonical location; `阅读资源` opens the actual resource in a sandboxed dialog with an external link, and closing returns focus to the exact trigger.

Pinned identity includes the actual selected binding/target, so repeated occurrences of one design remain distinguishable. Explicit physical selection and preview expand/collapse reveal that target in its existing iframe; ordinary business changes and observation snapshots do not force scrolling. The expand control reports its current state and offers the corresponding collapse action. Design summary and resources precede diagrams; source availability and compact DOM/binding facts precede locally disclosed original JSON.

`getViewState()` exposes source, subject IDs, native catalog reading, actual `observation` and asynchronous evidence state. DOM snapshots include target URL/time, tag/identity/text, bounded attributes/form values, geometry, computed display/color/font/background and target viewport/DPR. They are observation snapshots; the refresh control takes new data. No component source, Hook state or execution trace is inferred from authored intent.

An optional `evidenceProvider({document,element,context,subjectIds,signal})` returns `{implementation,runtime}`. Each lane is `{status:'available',source,value,facts?}` or `{status:'unavailable',source,reason}`. `value` retains the actual native record/result supplied by the host. Optional `facts` is a readonly list of `{label,value}` where value is a string, number, boolean or null, derived by that provider from its native input for compact display. This is presentation metadata; the generic host never guesses a component or Hook schema. Original values remain complete in local disclosure and `getViewState()`. Integration may read the existing public Runtime, without installing another producer or invoking business operations. Request identity fences include target Document/controller, publication load and actual element/subject selection. Superseded or disposed responses cannot restore old evidence. Without a provider, enhanced sources are explicitly unavailable.

Workspace disposal removes owned UI, picker/observation, pending source/provider work and target controller resources. It does not dispose a borrowed pre-existing controller or Runtime. The supplied iframe stays in its stable inert slot wrapper, preserving its actual Document and business state; the caller can remove the frame/container explicitly. Selecting objects and switching sources never reparents or reconstructs the business Document.

```mermaid
stateDiagram-v2
  [*] --> loading: install
  loading --> ready: validated current publication
  loading --> error: source or model failure
  loading --> loading: update / abort older request
  ready --> loading: update or refresh
  error --> loading: update or refresh
  loading --> disposed: dispose
  ready --> disposed: dispose
  error --> disposed: dispose
  disposed --> [*]
```

Explicit marker and navigation changes refresh the selected association. Removed selection falls back to the document's declared page target. Back/forward and hash navigation re-evaluate association; applications using `pushState` should call `update` with their new explicit page/revision context. The loader does not replace business history methods or infer page identity from URL/component names.

Inactive picking does not cancel or alter business interactions. Active picking owns its click and Escape capture; shell events are excluded. Escape returns to normal page behavior. The controller owns its observer, navigation/picker listeners, load timer/abort handle, subscriptions and shell cleanups. `dispose()` removes them and releases the singleton; reinstalling creates a fresh controller.

## Focused verification handoff

The scenario table in the browser task defines required cases before execution. The integration owner runs the local build, authored `test/*.test.mjs` cases and real browser consumers. Node/DOM cases establish controller rules; actual compiled HTTP/file consumers establish distribution and browser behavior. No final visual approval follows from those checks.

The build's source HTML templates are not generated consumers: inline data is inserted from the one `examples/design-manifest.json` fixture at build time. Use the files in `dist/examples/` for HTTP/file checks. Neither distribution requires React, source maps, public source content or an Inspection server. This host covers explicit light-DOM bindings and a supplied same-origin iframe. Arbitrary cross-origin DOM, automatic business ShadowRoot discovery and a full React Runtime from the static loader remain outside its support boundary. The engineering consumer's dev-only provider demonstrates enhanced reading over its original Runtime; its production composition keeps Runtime excluded.
