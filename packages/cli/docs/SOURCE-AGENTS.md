# Shared CLI adapters

Read [application ownership](../AGENTS.md). This package owns shared contract-derived command parsing, help, explicit JSON/stdin/file input, output and connection lifetime. Executable composition roots inject the official Client and its owning close handle. Keep Provider, API, storage and HTTP imports out of this package.

The browser-safe `./current-files` export owns copyable current-file read recipes. All hosts consume `@dancingai/cli/current-files` directly; importing a recipe never acquires resources.

Current upgrade scope and verification limits are in the [CLI Task](../../products/.controller/inspection-contract-upgrade/tasks/cli.md). Do not run tests, installations, builds or applications under the implementation assignment; the dedicated validation owner runs integrated checks.
