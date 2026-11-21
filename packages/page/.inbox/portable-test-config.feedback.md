# Portable test filesystem admission

Status: resolved in `test/portable/vitest.config.ts` during the CSS/highlight task.

Running the existing portable workspace suite from `.tools/inspection-development` failed before collection with `Cannot find module '/apps/inspection-page/src/v2/workspace.tsx'` although the module existed. The source root is outside Vite's inferred dev filesystem admission for that working directory. Added the same explicit `server.fs.allow: [root]` already used by the CSS workspace source config. The portable Workspace suite now passes all nine tests, including per-site preference restoration and current Runtime-scope fencing. No application module resolution behavior changed.
