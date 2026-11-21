# Page inspection feature

Read [Inspection](../AGENTS.md), [usage/state model](README.md) and the bound [Task](../../../.controller/tasks/v1-migration/inspection-experience.md). This headless package owns the professional page task, not terminal presentation or transport implementation.

| Change | Owner |
| --- | --- |
| Public inputs, actions, snapshots, navigation, required transport/host lifetime | `src/contracts.ts`, exported deliberately by `src/index.ts` |
| Task/draft/receipt/recovery, async generations and disposal | `src/controller.ts` |
| Copied identity, bounded messages, lease/value helpers | `src/model.ts` |
| Current connection/event/capability preparation | `src/session-preparation.ts` |
| Validated Inspect/Review mode commands | `src/selection-mode.ts` |
| Terminal endpoint, React/DOM/styles/focus/URL and old names | Public page application / page-ui / terminal navigation adapter; no reverse private dependency |

Require Protocol guards before exposing remote facts. Preserve exact session epochs, lease release ordering, frozen unknown-outcome intent and bounded reads. A destination must revalidate navigation hints. Use a dedicated transport because the controller disconnects it; never steal another feature's shared connection. Client owns host activation and interaction authority. Do not introduce another UI store, server persistence model, React dependency or common-feedback acceptance state.

Package typecheck/build and affected existing terminal tests are sufficient for routine changes. Reuse the real Vite/browser fixture when changing the composed journey or cleanup; do not repeat the unrelated Runtime matrix. Record work in the bound Task and stable semantics here/README/source declarations.

For immutable Review input and receipt correlation shared with standalone composition, use public `./submission` (`src/submission.ts`). Read [value contract](README.md#shared-review-submission-values). It validates/copies canonical params and guards original result correlation; trusted project checks and request lifetime remain caller responsibilities. Keep it pure and independent of the controller's dedicated transport/lease machine. Verify changes with affected existing page tests plus workspace composer tests; the extraction evidence belongs to the [composer Task](../../../.controller/tasks/v1-migration/inspection-review-composer.md).
