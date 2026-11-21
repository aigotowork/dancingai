# Public local console-error reader

Controller request#36026 requires a local console-error text resource for Browser/Page Feedback without mandatory Server persistence. Discovery/proposed exact contract: [capture evidence](../../../../products/.controller/context-workspace/evidence/portable-context/capture.md#console-error-resource-discovery--design-only-36026).

Client already owns the original BrowserCollectors -> Core timeline path. Current public `getActiveDebugTools()` / `DebugToolsInstance` expose no error-payload read; `get_recent_timeline` projects only generic `error evidence` summaries and references. Network payload reads cannot supply error records. Consumers must not import Client internals, expose the bus or install a second Runtime collector.

Proposed narrow public `readConsoleErrors(document, limit?)` returns copied bounded existing error payloads plus current original acquisition page/time and actual coverage under Client Document/navigation/session checks. Forward through existing singleton/authenticated/local-project wrappers. Preserve current producer redaction/truncation; no historical route or stack reconstruction. This is a design-only request, not authority to modify public contracts during controller's live acceptance freeze.
