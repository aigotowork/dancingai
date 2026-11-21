---
schema: task
status: completed
agent: varemo
---

# Browser service activation and live Studio consumer

User outcome: 6216 defaults to the supported live Inspection Studio, retaining the fixture prototype at `?tools=prototype`. Clicking the browser extension with a configured endpoint explicitly connects the existing local workspace without replacing its editor, persistence, materials or page observation. Empty extension settings only reveal the current workspace. No automatic submission.

Current evidence: PID585734 serves `playground/prototypes/inspection-studio`, which is fixture-only with no native Runtime source. Browser launcher exits on an existing host; local service:false omits both service loading and editor submission ports. Full service-backed Runtime mounts bind their inspection transport to the project endpoint and must not silently redirect that transport.

Design: retain the local owner; add an explicit public connectService operation. Lazy service loading is single-flight, local-only stays network-free until activation, original journal locks reject destination changes before locating another server. Local editor submission ports remain stable and read current service availability. Returned admission facts determine extension success; failure preserves the workspace and draft. Different host-managed Runtime destinations remain a separate unsupported operation with an actionable error.

Verification cases: local→service with editor identity/body/material preservation; repeat activation; endpoint A→B when idle; blocked/unknown request refuses switch; failure/retry and no implicit submit; empty plugin settings preserve endpoint; exact document binding; 6216 real entry and fixture opt-in. Evidence to `.local/browser-service-activation/`, temporary browser profile and owned test service; no writes to user services or installed extension profile.

Sources: `packages/page/src/{browser,local,service-feedback/local}`, `hosts/browser/src/launcher.ts`, `playground/prototypes/inspection-studio` and `.docs/designs/inspection-studio.md`.


## Delivered

6216 now defaults to the real local Studio, with real CSS/HTML/local React observation on the retained Reading Room sample. The original fixture tools remain at `?scene=css&tools=prototype`. Default consumer has no fabricated Runtime; complete service-backed Runtime transport reconfiguration remains deliberately outside connectService, and returns a host-configuration error. User confirmed the default switch in chat.

Native browser connectService and local lease operations enable HTTP feedback in place. Public browser bundle is rebuilt, Browser dist is rebuilt, no installed profile changed. Settings text reflects that nonempty endpoints apply to an existing local workspace and empty settings only reveal it. Credentials/custom transports cannot follow endpoint changes, and pending/unknown original requests reject changes before new network calls.

Evidence: `.local/browser-service-activation/report.json` records the exact user LAN origin `http://192.168.2.178:6216`, temporary real MV3 action, service A→B, idempotent action, empty settings, failure/reconnection, original DOM/Page/editor and content/resource equality, and no submit/import requests; page errors empty. Desktop image reviewed: real canvas and Studio visible together after correcting the live layout's absent prototype banner row. An earlier snapshot exposed the blank-canvas defect and was corrected before delivery; no claim of original prototype pixel identity. Native service supplied by an isolated temporary public local binding; user service reachability/authentication is not asserted.

Executed: Page build (declarations and browser assets), Browser typecheck/build and 10 launcher tests; 13 local-service and 5 local-location cases, including unresolved-original-request destination guard and host-credential/transport refusal; 40 portable interactions; prototype TypeScript check and archived-panel distribution boundary. Temporary service/browser profile and Xvfb cleaned. No feedback was submitted to any user service.

Runtime: old confirmed 6216 process PID585734 required replacement because the running Vite stopped observing config/dist changes. Current listener PID3693010 (0.0.0.0:6216), owned log `/tmp/dancingai-studio-6216-live.log`, PID file same stem `.pid`. Running instance remains available. Config excludes Page local/client prebundling and invalidates server transforms on document navigation without HMR, so refresh reads newly built public packages. Other instances/data were preserved.
