# Original VSCode queue reader

`@icomment/sources/vscode/history-reading` exports `openVscodeCaptureHistory({directory, target?, limits, verifyReceipt})`. `directory` is the existing `capture-queue/v1` root or closed copy. `limits` has finite `maxEntries/maxBytes`. The verifier receives `(originalRequest, receipt, originalConfirmedTarget)`; bind the public Feedback pure `verifyCaptureReceipt` to that target.

The reader pins original associations, confirmed connections, pending registrations, local intents, frozen bytes and delivery records. It shares only `delivery-codec.ts` with `LocalCaptureQueue`. It never constructs the queue owner or calls init/exclusive/lock recovery. Writer/recovery markers, unknown entries, checksum corruption and manifest mismatch are visible failures.

Without target, discovery retains all original requested identities, including unbound drafts that encode only actorId. Embedded associations without a separately persisted association file remain readable. No full Actor is invented. With target, selection compares original requested identity and every retained complete target. `targetEvidence` distinguishes requested/confirmed. `observe` requires a saved delivery's original confirmed full target and matching borrowed receipt source; an unbound draft is not a receipt claim.

`associations/list/inspect` return cloned pinned values; `observe` keeps original local and provider facts separate; `close` revokes and drains. Missing facts never authorize publishing or resending. Actual producer and import-denial tests live under `capture/test/history-reading`; Editor owns its host/UI acceptance.
