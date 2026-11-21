# Development host access

The repository's default development LAN workflow connects directly over HTTP/WS. It uses no proxy, certificate, browser token, ticket broker, ticket supplier or authentication handshake. Start from the root README; `DANCINGAI_DEV_HOST` selects the exact private IP.

```js
createDevelopmentLanHost({
  origin: 'http://192.168.2.178:5432',
  projectId: originalProjectId,
  appName: 'Reading Room',
  runtimeUrl: 'ws://192.168.2.178:8823/runtime',
  inspectionClientUrl: 'ws://192.168.2.178:8823/client',
  reviewPageHostEntry: '/src/inspection-page-host.mjs',
  screenshotProviderEntry: '/src/inspection-screenshot.ts',
})
```

This serve-only adapter composes the existing local project connection lifecycle and returns only public endpoints and project metadata. It never reads private credential configuration or creates an issuer. The API explicitly selects `developmentLan` for one existing public project; it fixes the project and checks exact private-network Host/Origins before either socket is accepted. Runtime uses existing local registration and Client uses existing business RPCs. Workbench discovers `inspection.mode: 'local'` and connects directly.

A socket owns its live session and presentations. Refresh or socket loss withdraws that generation; local connection owners reconnect with bounded backoff and register a fresh session. Dispose cancels timers. Feedback/Context persistence and original request IDs are independent; reconnect never replays a business write. The original private bootstrap receipt is still required to open an existing database; it is not browser admission and is never projected into generated code. Root development no longer writes a separate LAN credential configuration.

## Independent remote authentication

`createRemoteDevelopmentHost` remains the explicit authenticated remote/loopback adapter, with default `accessMode: 'token'` or optional `accessMode: 'document-approval'`. It accepts a private owner-readable configuration outside Vite roots, uses independent role tickets and preserves its original HTTPS/loopback policy. `accessMode: 'lan'` is no longer part of this helper. LAN cannot fall back to it. Production hosted access retains its original authenticated binding.

`DANCINGAI_DEV_ACCESS=token` deliberately selects the older authenticated local recipe. Neither token storage nor Document approval is part of the direct LAN connection. HMR, pagehide and Vite shutdown release resources through their existing owners. Current start commands and evidence are in the root README and `.controller/tasks/toolbar-mode-visibility.md`.
