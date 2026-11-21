# Reading Room consumer

Follow root [AGENTS.md](../../AGENTS.md), the [maintainer map](../../.docs/maintenance.md), and this example’s [README](README.md). Historical integration tasks and independent installs do not own the current consumer.

`src/reading-room.tsx` owns articles, progress, saved notes and draft lifetime. Business state stays in React memory and resets on reload; preserve that explanation and the existing reading flow.

`src/main.tsx` renders the public `<DancingAI />` component. `vite.config.mjs` uses `dancingAI({service: …})` to mount the complete public local service at `/dancingai/` on the application's existing listener. Do not restore a second service port, custom app-owned bootstrap globals or duplicated HTTP/WebSocket assembly. The public plugin owns service lifecycle and instrumentation. Keep the configured data directory and existing feedback intact.

Install and build from the root workspace. Use isolated output directories for candidate builds, targeted public-service tests and an actual browser scenario for integration changes. Private data and browser evidence belong in ignored `.local` or explicit temporary paths. Stop only the instance owned by the current session.
