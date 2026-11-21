---
scope: runtime-react-compatibility
status: implemented
owner: runtime-react-maintainers
related: ["../src/compatibility/renderer-policy.ts", "architecture.md"]
last_updated: "2026-10-08"
---

# React DOM Compatibility

The release-line policy in [`renderer-policy.ts`](../src/compatibility/renderer-policy.ts) admits stable React DOM 18.2.x, 18.3.x, 19.0.x, 19.1.x, 19.2.x and 19.3.x. The bridge requires `rendererPackageName === "react-dom"` and identical, canonical renderer/reconciler versions. The exact Next 15.5.26 embedded prerelease `19.2.0-canary-0bdb9206-20250818` is also admitted after its layout and producer browser gates. Other prereleases, unknown lines, malformed versions, absent evidence and inconsistent versions remain unsupported. Admission is eligibility for inspection; every read still validates the private structure and committed component identity it relies on.

The shared implementation was exercised in Chrome against exact pairs 18.2.0, 18.3.1, 19.0.0, 19.1.1, 19.2.0, 19.2.6 and 19.3.0. Before 19.3 admission, the real renderer passed the existing root/Fiber/current-alternate probes while the original policy still rejected it; see the [extension Task](../../../../tools/ui-preview/.controller/design-review/react-compatibility.md). Patch admission within those lines is a compatibility policy, not a claim that every past or future patch has been tested. The optional React peer dependency is an installation constraint; this document owns observation support. React Native and legacy ReactDOM.render integration are outside this acceptance matrix.

One producer, bridge, set of Fiber probes and provider lease serve all these lines. The historical `React19*` public names and `compatibility/react-19-1-1/` directory remain to avoid consumer churn; they no longer restrict execution to 19.1.1. The original [exact-baseline proposal](../.controller/proposals/PROP-20260808-001-react19-fiber-driver.md) is historical and its per-patch-driver rule is superseded by this policy.

## Capability and connection boundaries

Transport connection readiness only proves WebSocket registration. The Client activates component providers after successful identity publication. Index, Hook and discovery capability descriptors carry live renderer versions when available; a descriptor does not guarantee a particular component or Hook layout. Hook and operation requests perform their own validation, so a missing Hook map does not disable a working component index or operation provider. No new capability registry or wire contract is introduced.

Root/Fiber failure blocks the affected capture. Hook shape or source-map failure returns a typed Hook result; operation target or lifecycle failure prevents invocation. Shape checks cannot prove every possible React internal semantic, so release-line expansion also requires real-renderer evidence. With mixed supported/unsupported renderer evidence, a DOM-discovered root must already be tied to an admitted renderer's observed commit; otherwise capture returns `root-renderer-unverifiable`. Full mixed-renderer application behavior is outside the browser matrix.

```mermaid
flowchart LR
  E["Real react-dom renderer + reconciler evidence"] --> V{"Admitted release line or exact prerelease?"}
  V -->|No| U["unsupported-react-version"]
  V -->|Yes| P["Shared root/Fiber probes"]
  P --> I["Committed component index"]
  I --> H["Request-time Hook and source-map checks"]
  I --> O["Request-time public operation and lifecycle checks"]
```

## Cooperative Bridge

[`bridge.ts`](../src/compatibility/react-19-1-1/bridge.ts) composes with the development DevTools hook:

- If a hook exists, it scans its renderer registry and conditionally wraps `inject`, commit, and unmount callbacks without replacing the hook object.
- If no hook exists, it installs a minimal Fiber-capable hook that records renderer injection and commit roots; it exposes no mutation or override API.
- Original callbacks run with their original receiver and arguments. Commit/unmount observation occurs without converting the bridge into the refresh scheduler.
- Commit/unmount signals from a root with a validated, connected container outside the configured Document/ShadowRoot are ignored. This keeps a separate closed-shadow page-tool React root from invalidating business discovery revisions. Previously observed business roots, disconnected/unknown containers and malformed root evidence remain conservative invalidations; business portals retain their owning root. This does not weaken current operation revision checks.
- Root references are `WeakRef` entries and are bounded; commit/unmount and optional DOM mutation observation emit dirty signals only.
- Disposal disconnects the observer, clears evidence/root references, restores a method only when this producer's wrapper is still installed, and removes only the minimal hook it created.

Document root-discovery mutation fallback ignores only pure insertion/removal of the
page screenshot provider's `data-dancingai-screenshot-sandbox` DIV with fixed position,
zero width/height, hidden overflow/visibility and strict containment. Its cloned iframe
lives in a closed shadow root. A business node in the same batch, a different root shape
or any actual React hook commit/unmount still invalidates. Screenshot staging therefore
does not invent a business registry generation; component capture's generation fence
remains unchanged.

The pinned renderer's two `BOUNDTEST` range probes are also ignored only when the
same detached node is inserted and removed from `body` in one mutation delivery with
its exact known empty-height or text-measurement shape. Persistent, changed or mixed
business mutations retain invalidation; this is not a tag-wide exemption.

The bridge is a development-only observation seam. Client must install the producer before React/application evaluation to capture renderer injection and early commits.

## Probed Layout

The driver currently recognizes these shared React DOM facts:

| Evidence | Required interpretation |
| --- | --- |
| `__reactFiber$*` | Own DOM host marker that may identify a Fiber associated with an element. |
| `__reactContainer$*` | Own DOM container marker that may identify a HostRoot Fiber. |
| work tag `3` | HostRoot whose `stateNode` is the Fiber root and points back through `root.current`. |
| work tag `4` | HostPortal; physical host-root collection resets host ancestry across the portal. |
| `return`, `child`, `sibling`, `alternate`, `stateNode` | Required own data fields on every credible traversed Fiber. |
| `memoizedProps` | Definition marker and controlled-prop evidence on committed Fibers. |
| `memoizedState` | Hook-list head on supported Hook-bearing composite Fibers. |
| `ref` | Private input to fail-closed public ref/class capability discovery. |
| `key` | Optional own scalar data field copied into bounded locator ancestry; accessors, oversized and malformed keys withhold the locator. |

Credible Fiber tags are bounded integers in the supported shared range. Required links must be own data properties and object-or-null. Accessors are not invoked to manufacture evidence. Traversals reject cycles, malformed links, and budget overflow. The current general tree limit is 20,000 Fibers and bounded ancestry is 512.

## Root Discovery and Current Membership

Root discovery combines weak commit-root evidence with bounded DOM-marker discovery inside the configured `Document` or `ShadowRoot`:

Document membership follows the shared [business-root registry](architecture.md#business-root-membership),
including nested open and explicitly enrolled closed roots. Container markers on the
ShadowRoot itself are checked. Tool/screenshot roots and unregistered closed roots remain
outside Document scope; withdrawal removes a closed root from discovery and connected
commit observation. The original React Fiber parentage remains authoritative for portals.

1. Normalize each candidate to a root whose `current` is a credible HostRoot pointing back to that root object.
2. Confirm container agreement when a container marker supplied the candidate.
3. Deduplicate candidates by root object and keep only roots inside the requested scope.
4. Traverse only `root.current`'s committed child/sibling tree.
5. Recheck every root's `current` identity before committing a capture.

A held Fiber is current only when that exact Fiber or its symmetric alternate is found in the committed root tree. `return` ancestry alone is insufficient because deleted Fibers may retain stale parent pointers. Both alternates present, asymmetric alternates, broken membership, cycles, and invalid links are unsupported layout evidence. A valid held Fiber absent from the committed tree is `unmounted`.

Each synchronous resolution probes the root and alternate relationship anew. One
child/sibling traversal searches for both sides; it retains the original early stop
when there is no alternate, and otherwise continues until both are found, absence
is proved, or required traversal fails. The existing 20,000-node/cycle/link guards
apply to that same search prefix. Required own-data shape probes may share a local
WeakMap during this call because the same neighbours recur in link validation.
The map is discarded before return: it is not membership evidence for another read.
No root-current pointer, producer revision or successful capture authorizes reuse
across queries. In-place removal or malformed links must still be discovered on
the next query even without a commit notification. Root/epoch and callback fences
remain separate checks. This changes no renderer admission, Hook/operation policy,
mounted identity or refusal outcome.

The same rule applies to capture ancestry: bailed-out descendants can have a `return` pointing
to a parent alternate even while reachable from the current child/sibling tree. Capture carries
the selected parent along that actual traversal for DOM association and copied parent/child
records. It does not follow alternate return chains to infer ownership. The focused regression
and React 19.1.1 browser evidence are recorded by the [runtime correctness Task](../../../../products/.controller/dancingai-improvements/tasks/runtime-correctness.md);
that bounded rerun does not replace the earlier six-version compatibility matrix.

## Definition and Mounted Identity

The compatibility driver consumes a complete Vite definition snapshot. A selected composite Fiber must carry a valid `data-dancingai-use-site-id` that resolves to one definition in the expected generation. Current producers emit this DOM-safe marker alone so components can forward props to HTML/SVG without React warnings or hydration differences. The legacy `__dancingaiUseSiteId` is still accepted; when both are present they must match exactly. Conflicting or malformed aliases are unsupported, and a marker that no longer resolves after HMR is returned as an unavailable component result rather than a fabricated record.

Mounted identity follows the Fiber/alternate pair:

1. Reuse the ID already attached weakly to the current Fiber or symmetric alternate.
2. Otherwise allocate a new non-`dus_` component instance ID.
3. Stage mappings for both Fiber sides and commit them only after the full capture validates.
4. Sweep reverse weak references on successful replacement.

This preserves IDs across ordinary rerenders and alternate flips. Repeated instances from one use site have different component IDs and shared definition facts. A true unmount/remount receives a new ID. React key, component name, source path, DOM address, props, and private Fiber data never form the ID.

## Failure Outcomes

| Condition | Outcome |
| --- | --- |
| No verified renderer, version mismatch, or unsupported release line | `unsupported: unsupported-react-version` |
| Root, marker, Fiber link, alternate, or membership probe fails | `unsupported: unsupported-fiber-layout` |
| No React evidence exists yet | `unavailable: fiber-not-found` |
| Held Fiber is no longer in the committed tree | `unavailable: unmounted` |
| React exists but no selected definition-backed ancestor is found | `unavailable: component-not-found` |
| Definition is absent or its generation drifts | explicit error, no replacement |
| Dirty/root-current state changes during capture | `error: refresh-invalidated`, no replacement |

Diagnostic `detail` values are bounded codes such as `invalid-fiber-links` or `root-current-mismatch`, never Fiber dumps, props, source contents, callbacks, or thrown messages. Unsupported results do not erase the last valid view or become partial/empty success.

## Verification and extension

The maintained `test/browser/run.mjs` is a bounded exact React DOM **19.1.1**
correctness gate. It uses already prepared real packages and runs the original
layout and producer fixtures in separate fresh browser contexts. It never installs
dependencies or selects a version matrix. Give explicit absolute paths; `--react`
and `--react-dom` are package directories containing package.json, `--playwright`
and `--esbuild` are importable installed module entry files, and `--dependencies`
is the prepared node_modules directory for bundling the real source dependencies:

```text
node test/browser/run.mjs --react /absolute/react-19.1.1 --react-dom /absolute/react-dom-19.1.1 --playwright /absolute/playwright/index.mjs --esbuild /absolute/esbuild/lib/main.js --dependencies /absolute/prepared/node_modules --browser /usr/bin/google-chrome --output /absolute/new-gate-output
```

The existing `test:compatibility` script calls that same entry and accepts the
same named arguments. Missing paths, other versions or positional version lists
are rejected before browser acquisition. Manifest/dependency preparation belongs
to the consuming execution owner. Source aliases select this checkout's actual
Shared, Protocol and Core code; no synthetic Runtime substitutes for the producer.
The runner bundles without writing build output into the package, serves only its
two bundles on random loopback HTTP, and uses public Playwright launchServer/connect.

Linux ownership is verified with PID/startTicks/PGID/session before navigation.
After browser ownership the independent Node timer bounds the combined gate to
60 seconds; cleanup has a 4-second deadline and at most a further 4-second forced
tail if cooperation fails. During the public 30-second browser acquisition,
interrupts wait for that bounded acquisition to return its handle or perform its
own failure cleanup before the runner exits. Interrupts persist partial results
and signal only the verified owned browser group (or the exact owned child PID if
detached-group admission failed before navigation); the HTTP server is runner-owned. `results.json`
retains phase, package paths, actual browser/version/check results, errors and
cleanup facts. A nonzero result, missing required state, page error or incomplete
cleanup fails the gate. The integration owner independently checks process/port
cleanup. This is correctness evidence, not a benchmark or a physical-frame claim.

The historical multi-version/Next matrix results below retain their original
scope. This single-version runner does not re-establish them, install another
renderer, or pretend that the independent identity scenario is the layout gate.
An expansion to a different version remains a separately selected integration
responsibility.

The layout fixture observes real injection, root/container/DOM markers, own Fiber links and tags, symmetric alternates, Hook head, committed-current resolution and unmount membership independently of policy admission. A fresh Document then runs the public producer fixture: StrictMode, repeated/nested instances, multiple roots, portals, memo/forwardRef, named state/reducer/memo/ref Hooks, controlled/ref/form invocation, stale-operation rejection, alternate flips, remount/unmount, exact use-site source/definition replacement, DOM borrowing, shared terminal lease release and disposal. Definition replacement here tests the producer input contract; actual Vite HMR and UI Preview Document lifetime remain consumer gates. React 18.3.1, 19.1.1, 19.2.6 and 19.3.0 additionally select the real Vite example through Client/Server RPC and production-build/browser checks. Synthetic guards cover malformed evidence and unsupported layouts. Dated results and limitations live in [the original report](../.controller/reports/REACT-COMPATIBILITY-20260914.md) and [the extension Task](../../../../tools/ui-preview/.controller/design-review/react-compatibility.md).

For another release line, run the same fixture against real pinned dependencies and inspect any changed fields or semantics. Add a line to the policy only after it passes. Reuse the shared implementation when layouts agree; add a narrowly scoped branch only when a demonstrated difference requires it. Never duplicate the producer, bridge, registry or lifecycle per patch, and never substitute a version-parser test for browser evidence.

### Next embedded React

The exact-19.1.1 runner above does not select Next's embedded renderer or accept a
`--layout-only`/version-matrix switch. The existing
[t3template integration task](../../../../t3template/.controller/tasks/dancingai-integration.md)
owns that real installed renderer and its consumer evidence. Select its actual
maintained execution seam before claiming new Next evidence. Layout probes must
precede producer checks for an admission change; neither replaces Next App Router
hydration, navigation or page-feedback acceptance. A Next upgrade to a different
prerelease requires its own exact-version gate.

### Observation-only real-renderer gate

Append `--stage observation` to the same seven explicit path arguments to run only
`test/browser/inventory-observation-fixture.js`. Omitting the flag preserves the
original layout then producer stages. The new stage installs the actual public
producer before importing real React DOM19.1.1; it checks a shared real root with two
direct candidates, a synchronous real commit during sampling, explicit removed-ID
gaps, remount identity, alternate-commit identity, bounded recursive observation,
independent old borrowing, and terminal lease release/unmount/disposal. It uses the
same owned Linux browser group, external 60-second deadline and cleanup obligations.

This stage is a new-path correctness gate, not fresh-batch equivalence, a performance
capture, a compatibility-policy expansion or a replacement for historical matrix
results. Its authored checks are not executed evidence; dated results belong to the
consuming Task and execution ledger. Use a new output directory and prepared exact
19.1.1 packages, with dependency/manifests and execution owned by integration.
