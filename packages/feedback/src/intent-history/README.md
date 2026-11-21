# Original Product intent reading

`@dancingai/feedback/intent-history/node` exposes `inspectProductPlan({path,target?,limits})` for one exact arbitrary filename and adjacent sidecars, and `openProductIntentHistory({directory,extension,target,limits})` for an existing finite UUID family. The supported extensions are `.review.json`, `.registration.json` and `.native.json`. CLI arbitrary plans may share a directory with unrelated files; exact-file inspection does not scan them.

`@dancingai/feedback/intent-history` supplies pure `verifyCaptureReceipt`, `observeHistoryReceipt`, `observeProductPlan` and family validators. These entries retain pure Core/Clients semantics but do not import the writable application, provider, journal executor or Workbench. Original writers consume the same extracted plan/signature and human family validators, avoiding two validation policies.

Plan source `{path,digest}` identifies where validated plan/sidecar bytes were read. `target` retains the original backend/dataDir/projectId/full Actor. `category` is `workflow`, `packet-response` or `action`; original workflow user/processing actions and Packet response basis/evidence constraints are checked. The original optional sourceRoot remains in plan.location. It is not replaced by a copy path.

Readers return original request/signature/key and separate prepared/dispatched/local-outcome facts. A separately borrowed `IntentHistoryReceipts` must carry the same complete target. `observeHistoryReceipt` adapts an explicitly selected `history-reading` snapshot's retained receipt into a historical `recorded/unknown/unavailable` observation; retention timestamps do not establish live replay permission. No recovery sidecar is written.

All paths are explicit, files bounded and regular, sidecar key/signature/result integrity checked, directory references finite, and reads pinned. Close stops new reads and drains admitted observations; it never owns the borrowed history source. Native, CLI, focused Workbench and Editor supply their own deployment/source selection and presentation.
