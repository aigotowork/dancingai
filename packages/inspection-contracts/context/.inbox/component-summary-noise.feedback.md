# Resolved component summary noise

Owner: acceptquality-zabuno. Status: resolved under tori's request #44029; [report and before/after evidence](../../../../.controller/tasks/inspection-scenario-acceptance/context-quality.md#observed-summary-follow-up).

Actual Browser copied text repeated three routine DOM coverage notes and metadata-only redacted Props. Canonical `formatComponentContextDetails` now filters exact known producer notes and the two established top-level use-site identity props, deduplicating remaining gaps before summary limits. It retains semantic data/false/zero, nested domain values, ordinary markers and actual/unfamiliar failures. Original snapshot props/gaps remain unchanged and readable.

Public quality checks pass 46/46 with 13 rejected mutations; Context 19/19 and Composer formatter 18/18. The same actual saved observation's detail summary shrank from 552 to 131 UTF-16 units. This was a pure reprojection; controller owns the next integrated Browser/Agent run.
