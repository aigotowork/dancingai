> Historical Browser Journey evidence. Active composition was retired on 2026-10-30. Runnable source/configuration is retained at `../.archive/page-first-journey/journeyx-current-composition/`; commands below describe the original campaign, not current Browser support. Evidence and original records remain in place.

# Current Browser composition

The [owning Task](../../../../tools/journeyx/.controller/page-recording/browser.md) records the original caller map, lifecycle decision and retirement scope. The default v2 entry keeps the existing JourneyX workspace, recording, Story, execution and handoff hosts. Inspection declines other feature channels before reaching its protocol handler.

2026-10-11 bounded evidence:

- [Inspection](evidence/inspection.log): 105 checks passed across exact Document/Worker operations, association, native capture and comments reply ownership.
- [JourneyX mechanisms](evidence/mechanism.tap): 27 of 28 passed initially. The remaining fixture sent its synthetic generic Inspection request through an execution-channel helper; after making raw protocol requests explicit, the [affected check passed](evidence/mechanism-correction.tap). No product workaround or repeated business action was involved.
- [Source declarations](evidence/typecheck.log): changed service-worker/worker roots and 211 transitive declarations, zero diagnostics; the reader rejected retired Journey/API Journey paths before reads.
- [Actual MV3](evidence/mv3-corrected/result.json): lamo's audited stage artifact, disposable real Chrome profile and a random loopback plain page. Five JourneyX channels and file Feedback returned their own empty authority states; retired/foreign channels and real content senders received no authority. Original Inspection reads stayed available, scene switching retained models, and same-URL reload withdrew the original Document. [Screenshot](evidence/mv3-corrected/current-scene.png) shows the current scene tools, not visual acceptance of business flows.
- [Initial MV3 failure](evidence/mv3/result.json): the driver read `registry.registry` instead of the canonical `registry.state.registry`; corrected locally, then the bounded scenario passed. Both profiles and servers were cleaned.
- [Retirement ledger](evidence/retirement.json): twelve implementation/test/CSS leaves keep exact original bytes; xmv repaired the one archived guide link. Both xmv run IDs are retained.

From `apps/browser`, rerun only the relevant checks:

```sh
node test/journeyx-current-composition/typecheck.mjs
node node_modules/vitest/vitest.mjs run --config vitest.config.ts src/background/target-worker.test.ts src/background/document-association.test.ts src/background/native-capture.test.ts src/comments/routing.test.ts
node --test test/journeyx-execution/worker.test.mjs test/journeyx-handoff/worker.test.mjs test/journeyx-recording/document.test.mjs
BROWSER_CURRENT_ARTIFACT=/absolute/audited/artifact BROWSER_CURRENT_EVIDENCE=/absolute/new/evidence node test/journeyx-current-composition/browser.mjs
```

Obtain the artifact through the [packaging owner](../../../../tools/journeyx/.controller/page-recording/packaging.md); this check does not build or select shared outputs. No business service, invitations, Run, Issue, Annotation, capture or submit was created. Installed user profiles, authenticated production use and full business execution were not tested. Profile/Chrome/copied extension/HTTP resources are removed in `finally`; result records preserve the actual port, artifact hashes and cleanup. Existing prepared dependency links were borrowed without reinstalling or rewriting their owners.
