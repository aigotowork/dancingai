# Receiver cases for integration

These cases bind the receiver contract to the S5 acceptance scenarios. The integration owner supplies a temporary state directory and a deterministic public adapter when checking recovery. No case selects an existing business Agent by discovery.

| Case | Setup and interruption | Expected durable fact |
| --- | --- | --- |
| Page before commit | Interrupt the process while accepting a page | Restart can rescan the same page; no position skips an item. |
| Page after commit | Exit after the transaction returns, before processing | Every accepted work item and its position remain available. |
| Dispatch receipt lost | Public Requests accepts the original operation, then the adapter loses the response | Work stays `dispatching`/`unknown`; recovery queries the same operation and never submits a second one. |
| Original operation absent | Query the exact operation after a lost receipt and return no record | Work remains `unknown`; absence does not authorize replay. |
| Needs input | Return a structured `needs-input` result with the original Session and Execution witness | Work retains the Request/Session; `continueWork` creates a continuation on that Session. |
| Report partial/unknown | Feedback report writes partially or loses its response | Work retains the original report request and queries it later; it does not create another reply or set status as a substitute. |
| New version | Scan changed content while version 1 is active | Version 2 is queued or held as conflict; version 1 cannot report over version 2. |
| Second writer | Open two receivers on one state directory | One fails at the ownership lock before scanning or dispatch. |
| Capacity | Reach item or byte budget | Pulling pauses with a capacity error; position and unprocessed items are retained. |
| Authority change | Change service instance, space, actor, Agent target or workspace | Existing state is rejected for silent reuse; operator chooses a separate state directory after inspection. |
| Two consumers | Run two separate state directories against the same service | Both may observe the current source; receiver documentation makes no shared queue or cross-consumer exclusivity promise. |
| Non-snapshot gap | A complete round misses a previously received item, then observes it unchanged | It retains the original selected input/version and cannot create another dispatch from absence. |
| Invalid first body | A summary is present but its direct read is invalid/unavailable | The address is saved as blocked together with the continuation, then retried by direct read. |
| Configured CLI path | Use the actual `@dancingai/agents-platform/client` export with deterministic transport, explicit Team/role/workspace and operator identity | Public health/actor/execution-configuration reads establish the chosen binding before any POST; changed cwd fails before dispatch. |
| Public SDK absent | Prepare the ordinary receiver without the declared public Agents dependency/export | `AGENTS_PUBLIC_CLIENT_UNAVAILABLE`, no private-source fallback and no invented accepted result. |

The deterministic adapter demonstrates state and recovery only. S5/C7 remains open until fila connects a user-selected Agents target and records the real Request, Execution, result, original Feedback address and management readback.

Authored executable cases are in `test/recovery.test.mjs`; run them only in fila's prepared candidate with `node --test src/receiver/test/recovery.test.mjs` from remote-cli. They cover atomic rollback/reopen, second writer, non-snapshot gaps, invalid-body retention, receipt loss, later input conflict, credential selection, and the configured default public Client path. Original absent/needs-input/report partial/authority-change business scenarios additionally require the fixtures and real protocol combinations in the table; they are not claimed as executed by authorship.
