# Workbench files read profile

This workload is synthetic. It has 79 carriers (40 Annotations, 8 Reviews, 30 Responses, 1 Resource) and one source text, totaling 32,955 bytes. An original Review includes one deliberately missing member. The selected feedback has eight replies across directories, including a nested chain. A complete run must preserve those eight replies and the missing-target diagnostic; the discussion coverage is incomplete for this sample.

From the root workspace, build the product assets at the two revisions being compared. Sample both against the same provider and copy only the frozen input for each browser process:

```sh
node workbench/test/service-feedback/profile-fixture.mjs /tmp/new-workbench-files-fixture
node workbench/test/service-feedback/profile-browser.mjs /tmp/new-workbench-files-fixture \
  /absolute/baseline-assets /absolute/candidate-assets /tmp/new-workbench-browser-profile.json
```

The browser recipe alternates builds across five pairs. It tests the independent comment list, and a conversation deep link to an exact member. It records request duration and first byte, and elapsed time until the queue, subject and discussion enter the DOM. The dedicated files binding uses its development memory index; the second browser in each run reuses the service process. Host load and pressure are recorded. A separate direct HTTP probe compared fresh and restarted development service processes, and warm calls. The default development host does not keep its memory index when it restarts.

2026-11-24, dev `7d3a4d118` vs. Workbench candidate `3db0f29`, Node 24.22.2. All durations below are ms, median and maximum of five. Independent list is a distinct request from the default conversation list.

| Files browser, new process | Baseline | Candidate |
| --- | ---: | ---: |
| Independent list HTTP | 3,980 / 5,602 | 3,968 / 4,670 |
| Independent queue visible | 4,867 / 7,263 | 5,040 / 5,749 |
| Selected conversation members HTTP | 974 / 1,090 | 942 / 1,308 |
| Selected feedback subject HTTP | 42 / 45 | 38 / 55 |
| Selected subject visible | 2,463 / 3,005 | 2,207 / 2,617 |
| Selected discussion HTTP | 5,063 / 6,387 | 5,162 / 5,918 |
| Selected discussion visible | 7,324 / 8,888 | 7,407 / 8,572 |

The same-process browser median was 634 → 620 ms for list and 1,643 → 1,758 ms for discussion. No stable speedup is established. The baseline already showed the subject separately; the consumer change removes the alternate full-read path when a split operation fails. Direct HTTP medians in the development profile were 5,537 ms (fresh), 6,141 ms (same directory after restart) and 1,565 ms (warm) for discussion; list medians were 3,720, 3,709 and 525 ms.

A traced cold discussion took 6,927 ms: the first path policy open was 580 ms, query context creation 629 ms, and the response view call 3,262 ms. Within that view, maintenance took 2,830 ms, including discovery, relation validation and projection; final query work was 111 ms. The cold independent list used an indexed filter and observed all 79 carriers. In contrast, the default conversation list used a direct directory read after first path policy initialization. Warm discussion still checks the exact original replies and their ancestors. Timings overlap and cannot be added. None estimates D1 performance.

The storage follow-up explicitly enabled a persistent index on the same input and compared it with the default memory index through the same provider, without HTTP. On restart, the persistent index reused its catalogue and parsed records (zero of the 79 YAML carriers reread by index maintenance), but revalidated 24 directories and 104 entries. Discussion still checked 113 relation edges and wrote 50 projection rows before the provider checked reply admission. All eight replies and the missing-target diagnostic remained; the non-Git fixture also reported the filesystem fallback.

| Provider operation, median of five (ms) | Index mode | Fresh | Restart | Warm |
| --- | --- | ---: | ---: | ---: |
| Independent list | Persistent | 3,626 | 3,112 | 454 |
| Independent list | Memory | 3,534 | 3,577 | 467 |
| Discussion | Persistent | 5,649 | 5,140 | 1,453 |
| Discussion | Memory | 5,293 | 5,175 | 1,604 |

These measurements do not support enabling persistence in the development profile. A later change should isolate repeated exact reply and ancestor observations, and show unchanged authorization and coverage when a parent changes, a missing target appears, or access is withdrawn.

## Paired host and UI candidates

For changes in the Feedback read layer, set both `WORKBENCH_BASELINE_RUNTIME` and `WORKBENCH_CANDIDATE_RUNTIME` to their independent built checkouts. For a Workbench-only change, use the same runtime in both arms. Never mix base source with candidate distributions. The browser recipe defaults to 12 pairs and opens the normal conversation queue, independent comment queue, and exact member deep link. Warm discussion navigation stays in the same page and waits until all eight replies are visible. The report preserves errors, pair order, host pressure, request counts, startup and page timings. Run `node workbench/test/service-feedback/profile-report.mjs NEW_REPORT.json` for median, nearest-rank p90 and paired differences.
