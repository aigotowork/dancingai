# Executable grant contract boundary

Resolved in [grant-adapters Task](../../../../../products/.controller/inspection-contract-upgrade/tasks/grant-adapters.md).

The active local/current Document/root protocols previously derived runtime schemas from bare TypeScript. Their native Zod/oRPC declarations now own the operation/input/output/envelope contract; generators only project the built contract into existing protocol files. Source validators are no longer generated. Preserve the host's original grant admission, writer lane and retained-attempt behavior.

Canonical provider ports still include readonly JSON arrays and stricter optional-property representations. The adapter validates provider values with the public canonical/native schema and returns the original object, preserving query evidence and independent partial/unknown effects. Narrow type assertions occur only at existing validated provider boundaries; they do not replace wire validation or admit client roots. Build API before invoking either grant generator. Runtime generation and integrated checks belong to the final validation Task.

## F12 public build boundaries

The integrated API build exposed two grant declaration boundaries. `application.ts` now explicitly targets the existing `HostInspection` port and omits undefined `route`/`url` while adapting native schema-derived sessions. Present strings, including empty strings, and all remaining session fields retain their original values. The existing host port keeps exact optional omission semantics.

`saved-page.ts` explicitly types its defaulted reader through public `Feedback['service']['queries']['read']`, so emitted declarations can name the existing public Feedback export rather than infer a private module path. The original metadata validator supplies narrowing directly; no cast is needed. No new public alias, schema change or domain behavior is introduced. Scoped noEmit reported no diagnostics in grant sources; final declaration emission still requires the validator's native API build.
