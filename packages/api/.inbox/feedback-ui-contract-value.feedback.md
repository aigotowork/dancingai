---
schema: feedback
description: Feedback UI recovery needs the portable create output schema as a public runtime value.
---

# Portable Feedback contract runtime export

F21 owner `contractcomposition-fifi`, Controller request #52425. Consumer: `capabilities/feedback/ui/src/context-composer/service/index.ts`.

The request lookup intentionally returns both ordinary mutation and handling results. A create-only recovery adapter must check the exact existing `createFeedback` output schema before projecting a found result; canonical handling remains unknown and is never replayed.

`@dancingai/api/feedback` publishes `feedbackServiceContract` only through `export type * from './contract.js'`. Its underlying contract module exports the executable value, but the deliberate client entry does not. A strict noEmit consumer against the validator's freshly built public declarations reports TS1485/TS1362 for a runtime import.

Requested API-owned change: explicitly re-export `feedbackServiceContract` from the existing `src/feedback-service/client.ts` runtime entry, e.g. `export {feedbackServiceContract} from './schema.js';`. This reuses the authoritative schema and requires no new contract, schema relaxation, dependency or private import. Let Controller/nulivo receive the exact API source/build release; composition owns the UI source and authored regressions. No tests/build/install/lock performed here.

API source addressed: `src/feedback-service/client.ts` now explicitly re-exports the original `feedbackServiceContract` value from `schema.ts`. This is the same browser-safe value already imported by that entry; no Provider, schema, package-export or dependency change. Narrow non-emitting syntax/semantic/declaration checks passed for the client root with existing available declarations. Exact source path released to fifi/Controller/nulivo; selected-version public build and UI recovery validation remain with the dedicated validator. See [API Task F21](../../../products/.controller/inspection-contract-upgrade/tasks/api-sdk.md#f21-feedback-contract-runtime-export).
