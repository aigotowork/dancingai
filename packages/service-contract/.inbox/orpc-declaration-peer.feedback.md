# Required oRPC declaration peer

Resolved in source for [Foundation Task](../../../products/.controller/inspection-contract-upgrade/tasks/foundation.md), centralized validation failure F01 / Controller request50861.

The validator confirmed `@orpc/shared@1.16.1` declarations unconditionally import `@opentelemetry/api`, while its optional peer is not automatically prepared. Foundation publishes `ContractRouterClient`, `Route`-based descriptors and functions accepting native oRPC router/procedure types; consumers therefore traverse that declaration graph even without telemetry use. `skipLibCheck:true` does not establish a complete public dependency closure.

`package.json` now declares `@opentelemetry/api:1.9.0` as an ordinary dependency, so consumers receive the required declarations. A dev-only dependency would leave the public type boundary incomplete. No telemetry initialization, type replacement or new runtime configuration was added.

`.tools/contract-generation` has no TypeScript/public declaration output. Production code imports Foundation's public runtime projection functions, and its only direct oRPC import is a JavaScript test fixture. Foundation now owns the required peer in that graph; the tool has no separate direct telemetry dependency to declare. No tool manifest change is needed for F01.

Only manifest JSON parsing and scoped whitespace checks were performed for this fix. Dependencies/locks/builds/tests remain with the final validator, who should include the public declaration closure with `skipLibCheck:false` in its targeted recheck. The new manifest has not been installed or validated against prepared dependencies by this owner.
