# react-basic development example

Read [Inspection](../../../../capabilities/inspection/AGENTS.md), [suite usage](../README.md), [development setup](../../README.md), and the [example migration Task](../../../../.controller/tasks/v1-migration/inspection-example-consumers.md). This package is a maintained public-API consumer in the Inspection development composition; it is not a production capability.

Own the example's ordinary application, deterministic scenario and package-local tests. Consume public Vite/page/Server interfaces only. Preserve source-use-site oracles, scenario/seed IDs, accessible controls, default ports and reset/effect behavior. Do not add debug wrappers, props, application-private Runtime imports or verifier-only UI. Vite owns development instrumentation and production exclusion. The containing development entry owns pnpm workspace/lock/config; coordinate exact manifest changes with that owner.

Read the preserved [original design](../../../../v1/dancingai/examples/react-basic/.controller/design.md) before changing scenario behavior. Historical local Controllers and Requests retain their original evidence; the current migration Task and target ownership supersede their old leases. Use existing package fixture/type/build checks, plus the suite service check when the HTTP dependency changes.
