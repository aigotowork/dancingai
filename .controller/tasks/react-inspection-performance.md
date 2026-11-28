# React inspection hot paths

## Scope and constraints

Maintain the existing source-backed identity index and public inspection contracts. Cut repeated work for a normal commit and for a selected component's read-only Props snapshot; keep scope, renderer admission, stale/unmounted handling and higher-risk operation/DOM verification. The consumer is the installed inspection runtime, not the optional panel. No Vite instrumentation, protocol or deployment changes are required.

## Plan

1. Reuse roots for ordinary commit refreshes after discovery. Keep recovery scans for initial/explicit refresh, mixed renderer evidence and DOM topology changes; preserve root ordering, scope and proof provenance. Test the public producer with counted DOM queries and newly attached/detached roots.
2. Publish weak membership evidence from the validated committed traversal. Use it only in the read-only Props path and fence both before and after serialization. Keep independent DOM and operation verification. Test large-root lookup counts, no-signal root switches and reentrant invalidation.
3. Remove avoidable record and locator copies inside capture without changing the published generation or snapshot ownership. Keep coalescing and invalidation semantics. Deferring global-index/delta publication is intentional: locators, mounted IDs and downstream value/operation freshness currently rely on a complete generation.

For each slice, reproduce the old work and verify the new invariant. Run package builds, React and client tests; exercise actual Chromium commit behavior where available. Report operation counts separately from timings.

## Evidence and limits

- The new regression tests first failed on the baseline: a clean commit refresh made two whole-document selector calls, and a selected Props read probed an unrelated sibling's Fiber descriptors. They now check that both counts are zero on the fast path and exercise late attachment, mixed renderer authority, detachment, alternate mismatch, and stale root changes.
- Inspection, API and Page builds passed, as did all 151 React runtime and Client identity assertions. The full Inspection run had 885 passing assertions, three more than a `HEAD` source overlay with the same built dependencies. The same 44 assertions failed and the same two browser suites could not collect in both runs. No unrelated failures were changed.
- An isolated Chromium run used the workspace's real React DOM 19.3.0, one selected component and 2,000 static hosts. For 36 same-root value commits, document-wide selector calls fell from 72 to 0. Synchronous producer refresh plus Props read measured 12.2 → 2.3 ms p50 and 13.7 → 3.7 ms p95 (30 samples after six warmups, one local run; excludes React rendering and transport). The same run verified current Props, stable mounted IDs, stale rejection before refresh, a second root and its removal.
- A DOM-only root discovered during a failed capture is found again on the next commit refresh. Scan coverage is published together with the successfully captured root list; discovery alone cannot authorize a later scan skip.
- Migration verification against dev `69cc7c3`: Chrome 147 and React DOM 19.3.0, one selected component and 2,000 static hosts, six alternating runs per variant with 30 samples per run after warmup. For synchronous commit refresh plus Props, p50 fell from 31.0 to 5.1 ms and p95 from 38.5 to 6.0 ms. The 180 measured commits per variant made 360 versus 0 whole-document selector calls. The fixture also checked fresh Props, stable identity, rejection before refresh, and adding/removing a second root.
- Full committed topology capture and Core publication still run when scheduled, and DOM/Hook/operation reads retain their independent verification. This change does not claim end-to-end latency or frame-rate gains in every workload. If those paths dominate a real trace, measure publication and combined detail separately before changing their contracts.
