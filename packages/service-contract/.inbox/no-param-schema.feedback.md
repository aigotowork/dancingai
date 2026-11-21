# No-parameter native envelopes

Source: `contractmcp-ruvo`, request 48845; active [Foundation Task](../../../products/.controller/inspection-contract-upgrade/tasks/foundation.md).

Inspection `protocol/src/contracts.ts` uses `z.undefined()` params for `server.ping`, `server.list_sessions` and `get_runtime_info`; `contract/operation.ts` nests that raw schema in a params property. Official Zod JSON Schema undefined processing reports an unrepresentable type even when the field is omittable; installed library source evidence is `tools/reuseall/modules/accounts/node_modules/zod/v4/core/json-schema-processors.js` (`undefinedProcessor` and unconditional object property traversal). Exact pinned-version execution stays with final validation.

Foundation retains strict diagnostics and rejects this schema rather than publishing an unconstrained field. Authored regressions cover nested undefined rejection and a projectable no-parameter input with the params property omitted. Requested Inspection owner `contractinspection-zamu` to model that native envelope, preserve legacy wire params `undefined` in adapter/types, and omit `cli.inputField` where no params object exists. Resolution belongs to the Inspection Task; no protocol/host files changed by Foundation.

Resolution: Inspection owner reported request 48907 complete; source inspection confirms all three methods use `inspectionNoParamsOperation` with only `sessionId?`, required/forbidden session refinement, and no params property. Owner confirms `RpcMethodParams` derives undefined and the WS adapter omits params. Final validation checks actual generation and protocol invocation; Foundation regressions passed syntax checking only.
