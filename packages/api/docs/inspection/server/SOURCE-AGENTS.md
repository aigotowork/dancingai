# Inspection server

Read [inspection](../AGENTS.md), the [public binding contract](README.md), and only the relevant preserved [service documentation](../../../apps/inspection-server/docs/architecture.md), [routing](../../../apps/inspection-server/docs/session-routing.md), or [authenticated authority](../../../apps/inspection-server/docs/authenticated-adapters.md).

`src/index.ts` is the package export boundary. `binding.ts`, `local-binding.ts` and `authenticated-binding.ts` own mountable composition; application/domain/storage/runtime/transport own the existing private semantics. The [common API host](../../../apps/api/hosted/AGENTS.md) owns current listener and process lifetime; standalone Server startup is deleted. No capability factory opens an HTTP listener.

Preserve exact project/runtime/document identity, request budgets, cancellation, receipt correlation, atomic Issue/event retention, current authorization and one repository authority. Never expose the mutable session registry or an unauthenticated call port from the authenticated binding. Shared feedback integration uses its public contract; legacy `resolved` has no automatic accepted-resolution meaning.

Run focused existing server/domain tests and source typechecks for affected behavior. Changes to bindings require real HTTP/WS lifecycle checks through the shared common host or the canonical binding's disposable listener tests. Tests under this package may access private internals; consumers import public entries.
