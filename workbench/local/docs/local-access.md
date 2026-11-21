> Historical compatibility contract. Normal source launch now uses [current/history configuration](focused-history.md); the old launcher and writable bootstrap are no longer public defaults. The following text records the prior host and its retained evidence.

---
schema: document
description: Browser-safe Workbench access and the bounded same-origin local transport.
links: [../../../.controller/tasks/v1-migration/feedback-workbench-host.md, ../../../capabilities/feedback/application/src/workbench/contracts.ts, ../src/.archive/server.ts]
---

# Workbench Local Access

Import `openWorkbenchFetchAccess` from `@dancingai/feedback/workbench` in the browser. That canonical entry exports WorkbenchSessionInfo, WorkbenchAccess and query/action types without Node imports. `@dancingai/feedback-workbench` owns the Node launcher; its root exports configuration, `openWorkbench` and `createWorkbenchServer`, and `/cli` exports inert, awaited `main(args): Promise<number>`.

The local workspace bin (after building this application) is:

    icomment-workbench --config /absolute/config.json --session /absolute/init.plan.json --journal /absolute/private/workbench --ui /absolute/workbench-ui --port 49241

All selectors are required. Environment names are ICOMMENT_CONFIG, ICOMMENT_SESSION, ICOMMENT_WORKBENCH_JOURNAL, ICOMMENT_WORKBENCH_UI, and ICOMMENT_WORKBENCH_PORT; an explicit command-line option wins over its environment value. The launcher validates help and selectors, reads the existing config and initialization plan, verifies their original store/backend/source-root/actor, opens only the existing project, and verifies the initial Review and full user membership before listening. It requires explicit stageRetentionMs. It never initializes, imports, captures, registers a source, or chooses an actor/project from browser input.

The launcher creates one verified session and one existing Feedback Client, then passes them to createWorkbenchAccess. session.instanceId identifies the running process. session.draftScopeId is a persistent hash of backend, canonical store directory, project ID and complete actor; it survives a Node restart. It is not an authorization token. Pages retain only selection and return context.

The listener binds only 127.0.0.1 and requires a port from 1024 through 65535. POST requires exact Host, Origin and current instance headers plus JSON. There is no CORS response. Defaults are 1 MiB request body, 16 MiB evidence, 24 MiB response, 16 concurrent requests, 15 seconds per request and 5 seconds for shutdown; validation caps configurable limits. Static UI is loaded before provider opening and capped at 512 files, 8 MiB per file and 32 MiB total. The server sets a restrictive CSP. Routes are:

| Route | Meaning |
| --- | --- |
| GET /workbench/session | Verified session only; no provider path or configuration. |
| GET /projects/:projectId/{review,resources,verification,packets} and /projects/:projectId/packets/:packetId | Preloaded index for supported routes of the bound project; Pages validate selection parameters. Other projects, unknown assets and unsupported routes remain 404. |
| POST /workbench/query | {method,input} for the canonical query subset. |
| POST /workbench/action | {operation,phase,reference,input?} with prepare, inspect, execute, or recover. |
| POST /workbench/decision | Exact current annotation context and evidence preview for an ordinary human decision; no Packet response or fake receipt. |
| POST /workbench/pending | Storage-only pending journal discovery. |

The launcher-owned private journal is bounded to 3000 physical entries. The browser generates and retains one UUID before prepare; Feedback writes the complete canonical plan with that supplied mutation identity before responding. If prepare response is lost, inspect or prepare with that same input/reference returns the original plan. A different input under the same reference is rejected. The dispatch marker makes later execute/recover query the original receipt instead of sending again. A failed local result write remains separate from an authoritative commit.

The browser sends same-origin fetch requests and preserves the caller's AbortSignal. If the browser connection closes after dispatch, the actual Feedback call remains tracked and may commit; the plan is retained for later recovery. Unknown, expired, unavailable, or cancelled work remains unresolved; no automatic new reference or retry is generated. Shutdown stops admission, waits for in-flight calls up to its deadline, then closes the owned provider and reports drain, provider and transport outcomes separately. GUI export remains a handoff to the existing Packet CLI; the page cannot choose an output path.

The process installs temporary SIGINT/SIGTERM listeners only during explicit `main`; it waits for shutdown, reports JSON `listening`/`closed`, removes those listeners and returns an exit code. Executable invocation exits nonzero on startup or bounded-close failure. Importing any public entry or requesting help opens no provider. The bin is a source-workspace executable; independent distribution and user installation are separate.
