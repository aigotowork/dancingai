# Inspection CLI projection fields

Source: `contractcli-rosa` / `contractinspection-zamu`, active [Foundation Task](../../../products/.controller/inspection-contract-upgrade/tasks/foundation.md).

Resolved in metadata and projections: existing Inspection methods include literal-dot property names; descriptor `path` retains these exact keys. CLI schema argument paths such as `params.componentId` use dotted field navigation separately. `cli.inputField: 'params'` projects the declared target for old flat CLI JSON; the host maps fields and rejects conflicts. Generator normalizes MCP names and rejects collisions without altering the native Client path. Regression tests are authored and deferred to final validation.

## F03 object union destinations

The official generator exposed a properties-only lookup assumption: `params` for `get_component_exploration` has strict object union branches, so it has no direct `type:object`. Inspection also confirmed `server.set_event_association` and `overlay.set_interaction_control` use intentional strict object unions. Their domain schemas and metadata remain authoritative.

Foundation now accepts `cli.inputField` only when the existing outer field is an object or every `anyOf`/`oneOf` branch proves it is an object. Public `cliFieldSchema(inputSchema, dottedField)` is shared by projector argument checks and the generic CLI host. The parsing view keeps the original branch field schemas under `anyOf` and supplies a common type only when every member agrees; it does not change the complete input schema, invent fields or remove native validation. Property views of a `oneOf` must use `anyOf`, because values of a shared property can overlap even when complete object branches are exclusive.

Missing fields return undefined; `$ref`, `allOf` and combined direct/composed lookups throw explicit unsupported errors. These three Inspection destinations do not require those structures. No generic JSON Schema/reference merger was added. Host synchronization belongs to Rosa in `apps/cli/src/command.mjs` and `test/command.test.mjs`; plain common strings retain ordinary CLI text parsing while mixed types require explicit JSON.

Native regression tests cover object unions, branch-specific positional fields, original strict invalid cases, overlapping oneOf property values, mixed scalar types, scalar/null destination refusal and explicit unsupported lookups. They are authored only; final validation owns the Foundation suite, formal generator/check and affected CLI tests.

## F16 complete leaf schemas

The F03 rejection was applied too broadly: lookup rejected a final `$ref` schema even when no traversal was requested. Runtime catalog binding therefore failed on an unrelated valid `shareResponses.response` recursive JSON leaf before `discover` or `runtime sessions` could execute.

`cliFieldSchema` now returns the original complete leaf without inspecting its `$ref`/`allOf`; it still rejects attempting to continue a dotted path through those structures. References retain their original root in `command.inputSchema`, and the host uses explicit JSON parsing plus full native validation rather than dereferencing or rewriting schemas. Object-shape proof for `inputField` remains strict. No operation is removed and no unknown/empty fallback is introduced.

Foundation regressions cover exact leaf identity/constraints, retained recursive resources, refusing deeper reference/intersection traversal, and native recursive JSON operations coexisting with an unrelated command. The CLI owner supplies JSON leaf parsing and the unrelated-command runtime regression in its own files. Only static syntax/noEmit/whitespace checks are allowed here; the validator reruns the helper/CLI scope and the two failed remote cases from F16.
