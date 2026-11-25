# Workbench files read profile

This workload is synthetic. It has 79 carriers (40 Annotations, 8 Reviews, 30 Responses, 1 Resource) and one source text, totaling 32,955 bytes. An original Review includes one deliberately missing member. The selected feedback has eight replies across directories, including a nested chain. A complete run must preserve those eight replies and the missing-target diagnostic; the discussion coverage is incomplete for this sample.

From the root workspace, build the product assets at the two revisions being compared. Sample both against the same provider and copy only the frozen input for each browser process:

```sh
node workbench/test/service-feedback/profile-fixture.mjs /tmp/new-workbench-files-fixture
node workbench/test/service-feedback/profile-browser.mjs /tmp/new-workbench-files-fixture \
  /absolute/baseline-assets /absolute/candidate-assets /tmp/new-workbench-browser-profile.json
```

The original browser measurement below alternated builds across five pairs. It tested the independent comment list and a conversation deep link to an exact member. It recorded request duration and first byte, and elapsed time until the queue, subject and discussion entered the DOM. The dedicated files binding uses its development memory index; the second browser in each run reused the service process. A separate direct HTTP probe compared fresh and restarted development service processes, and warm calls. The default development host does not keep its memory index when it restarts.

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

For changes in the Feedback read layer, set both `WORKBENCH_BASELINE_RUNTIME` and `WORKBENCH_CANDIDATE_RUNTIME` to their independent built checkouts. For a Workbench-only change, use the same runtime in both arms. Never mix base source with candidate distributions. The browser recipe defaults to 12 pairs and opens the normal conversation queue, independent comment queue, and exact member deep link. Set `WORKBENCH_PROFILE_SCENARIOS=selected` to isolate discussion. Warm discussion navigation stays in the same page and waits until all eight replies are visible. The script checks the original reply addresses and order, the missing member, and discussion coverage against the actual page responses. The report preserves errors, pair order, host pressure, request counts, startup and page timings. Run `node workbench/test/service-feedback/profile-report.mjs NEW_REPORT.json` for median, nearest-rank p90 and paired differences.

On 2026-11-25, `366dfcc` compared the one-discovery Workbench with Dev `2af2de1`, both against the Dev server. Each fresh connection went from two discoveries to one in all 12 pairs and all three paths. The separate hosted SQLite browser test passed wrong-token rejection and project switching with a deliberately late response. These results support request reduction; they do not meet the first-open speed gate of 15% and 200 ms on both the default queue and selected subject, with lower p90:

| Browser marks, ms | Dev p50 / p90 | One discovery p50 / p90 |
| --- | ---: | ---: |
| Cold default queue | 1,936 / 2,205 | 1,780 / 2,445 |
| Cold independent comment queue | 4,431 / 4,788 | 4,346 / 7,229 |
| Cold selected subject | 1,997 / 2,106 | 1,962 / 2,252 |

The independent comment tail was also higher in the list HTTP request. Its paired median was 12 ms slower for HTTP and 9 ms faster for the visible queue. Some slow pairs overlapped host pressure; no samples were dropped. This run recorded host startup separately but predates recording the gap from host ready to page navigation, so it does not establish startup-to-usable latency. The private xschema experiment remains separate: the visible upstream source accepted a SourceBinding that the pinned distribution rejects, so neither the pin nor the lockfile was changed.

The staged files discussion comparison used the same one-discovery UI in both arms, Dev `2af2de1` as the server baseline and `f7a964e` as the server candidate. Both used a memory index, source cache off, and a new tmpfs copy of the 79-carrier fixture per fresh process. All 12 pairs completed. Warm marks are measured from returning to the selected subject in the same page, with no new discovery.

| Files discussion deep link, ms | Baseline p50 / p90 | Candidate p50 / p90 |
| --- | ---: | ---: |
| Cold discussion HTTP | 4,533 / 4,650 | 3,365 / 3,428 |
| Cold discussion visible | 6,530 / 6,624 | 5,300 / 5,397 |
| Warm discussion HTTP | 1,448 / 1,585 | 403 / 472 |
| Warm discussion visible | 1,743 / 1,952 | 704 / 764 |
| Cold queue visible | 1,827 / 1,895 | 1,788 / 1,852 |
| Cold subject visible | 1,926 / 1,997 | 1,875 / 1,959 |
| Warm subject visible | 279 / 323 | 278 / 316 |

Cold discussion HTTP improved 25.8% (1,168 ms between medians, 1,135 ms median within pairs), and warm HTTP 72.2% (1,045 ms, 1,034 ms within pairs). Both cleared the discussion gates. A separate untimed acceptance comparison replayed both cold and warm paths with the exact address, order, missing member and coverage assertions. The native ancestry trace on the same storage medium measured 974 → 44 ms median, preserving 44 logical authorization checks and eliminating 52 redundant API record reads. The optimization applies to the staged files discussion; the full read and SQLite/D1 discussion paths do not use it. The cold index preparation remains outside this change.
