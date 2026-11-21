# Injected UI ownership gap

User requirement: Browser-injected webpage tools, Runtime-mounted tools and direct SDK tools must expose the same interaction. Runtime provides additional component inspection; extension provides privileged Chrome capabilities. Injection does not select a different feedback product or submit workflow.

Original diagnosis before the correction: direct SDK/React → `local/index.ts`; Vite → `host/index.ts` → local shell plus optional full `runtime.ts`; Browser → `apps/browser/src/page-context/tools.ts` and `view.ts`. They reuse Ideas/Feedback Session and some UI, but launcher/layout/connection composition remains split. The Browser sidebar itself is outside this comparison.

Disposition in this change: shared ContextComposer owns one visible primary submit action, host supplies current availability/subscription. Available routes to original service submission; unavailable routes to existing local finish. Remote failure/unknown never falls back to local success. Page and Browser adapters supply connection facts; Page publishes management in the common toolbar; Browser publishes management from Worker-owned discovery. Discovery itself is non-granting; the SDK now attempts admission once by default (`autoConnect:false` requests discovery only). Configured `spaceId` selects among multiple destinations; a sole writable space is selected on explicit submit.

Resolved presentation composition: Browser consumes Page's public `mountToolWorkspaceHost`, using Runtime's actual launcher, mode and panel-shell components with native content in named slots. Removed the separate imperative toolbar and floating headers. Original Worker/Document grants, picker and editor remain their owners; management URL is published to the shared toolbar. The complete isolated Browser candidate builds with matching public inputs; no installed profile changed.

Actual MV3 injection, toolbar toggles, compact panels, element picking/Escape, mobile mode and reinjection passed 7 browser checkpoints. Page's actual Runtime subject passed 5 toggle checkpoints. This establishes shared presentation and the stated flows, not equivalence of authority or a new remote-submit acceptance. See [Browser scenarios](../../../apps/browser/test/page-tools/README.md).

Evidence: [LAN UI/E2E result](../../../products/.controller/inspection-integration/evidence/integration/demo/local-ui-review/README.md). Original isolated work: `/home/long/.cache/inspection-submit-unification-ru467qvg`.

## Current SDK correction

SDK local/react now render `v2/Workspace` directly. The local adapter owns editor/session/service/scope resources; it no longer implements its own launcher/mode/picking/panel UI. Runtime root supplies its real InspectionPanel to the same renderer; default host source mounts Runtime directly rather than a nested full-check enhancement. SDK native public artifacts and LAN 14-step journey are accepted. Full Runtime source/type preparation currently lacks matching observation exports in the selected Protocol artifact, so its full entry artifacts are retained. Browser presentation was subsequently consolidated and verified as recorded above; the preparation limitation in this paragraph describes the earlier run. See [actual evidence](../../../products/.controller/inspection-integration/evidence/integration/demo/local-ui-review/runtime-workspace/README.md).


## SDK settings retirement

Removed the old SDK-only connection card/settings/styles and unused service DOM
container. The adapter retains HTTP admission, original journals, disconnect and
reconnect; it renders no UI. Runtime connected feedback remains composed from the
shared editor. Necessary headless cases and a real source SDK journey are linked
from `test/service-feedback/README.md` and `test/experience/README.md`. The later Browser presentation acceptance above closes that separate migration.
