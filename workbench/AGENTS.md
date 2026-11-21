# Workbench application

Read [root entry](../README.md), [migration design](../.docs/designs/inspection-feedback-migration.md) and the original module guidance beside source. `src/product/` is the default Workbench for both service and local profiles; root `scripts/build.mjs` builds its service entry into `packages/api/assets/workbench/bundled`. The former service shell is archived under `.archived/workbench/service-app/` and used only by the controlled Feedback preview. There is no independent package or lock to install here.

Use public API/Page/Feedback entries, keep presentation and navigation here, and domain/admission rules with their owning packages. Browser builds must reject Node providers and retired workflows. Root pnpm dev owns HMR and the same hosted service lifetime.

The local file/history/recovery profile lives in `local/`, with root `build:workbench`, `workbench` and `check:workbench` commands. Read [local guidance](local/AGENTS.md) before changing it; it has no independent package or installation.
