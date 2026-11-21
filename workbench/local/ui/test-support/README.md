# Frontend browser test support

`chrome-pipe.mjs` is the single maintained Chrome CDP-pipe helper for the app's foundation, Page, discussion and Review browser witnesses. This is a test-only entry, not part of the browser build or a production package export.

`ChromePipe.launch({executable, profile, evidence})` receives an explicitly selected Chrome executable, a caller-owned disposable profile and an existing evidence directory. It owns one recorded child and CDP pipe, opens no listener, and never registers a native host. The caller owns temporary directories and any frontend server. Always await `close()` in `finally`; `observeExit(pid)` can confirm an owned child's return.

For a small actual consumer check, start the normal app preview on an owned loopback port, then run `WORKBENCH_CHECK_ORIGIN=http://127.0.0.1:PORT npm run test:browser:foundation -- --production`. This verifies real browser bootstrap without a provider; it records the temporary evidence path and closes Chrome. The caller preserves needed evidence, removes that exact disposable profile/root, and stops its server. Other browser witness scripts retain their existing scenario assertions and inputs.

The helper moved byte-for-byte from the old Product campaign. Historical campaign sources and recorded hash paths remain archived; see the [ownership Task](../../../../.controller/tasks/v1-migration/feedback-development-ownership.md).
