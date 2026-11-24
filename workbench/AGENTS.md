# Workbench application

Read the [root entry](../README.md), [migration design](../.docs/designs/inspection-feedback-migration.md) and module guidance. `src/product/` is the default Workbench for service, and `local/ui/src/app/focused/` owns its local composition. Root `scripts/build.mjs` builds the service entry into `packages/api/assets/workbench/bundled`. The [current controlled scene](feedback-preview/README.md) uses the product components; the former shell is archived. Use the root workspace for dependencies and builds.

Use public API/Page/Feedback entries, keep presentation and navigation here, and domain/admission rules with their owning packages. Browser builds must reject Node providers and retired workflows. Root pnpm dev owns HMR and the same hosted service lifetime.

The local file/history/recovery profile lives in `local/`, with root `build:workbench`, `workbench` and `check:workbench` commands. Read [local guidance](local/AGENTS.md) before changing it; it has no independent package or installation.
