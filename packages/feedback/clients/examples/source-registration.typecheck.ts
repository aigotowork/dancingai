/** @aiPurpose Checks operation-specific public registration and discovery types through the built package. */
import type * as C from "../../src/model/index.js";
import { parseClientCommandRequest, parseClientCommandResult, parseClientReceiptLookup, type CommandKey, type CommandRequest, type CommandResult, type ProjectClient, type QueryResult } from "../../src/clients/index.js";

/** @aiPurpose Verifies the complete source request, exact registration result and original receipt inference. @aiUsage Compile only; real authority and durable membership updates remain Product/Storage responsibilities. */
export async function inspectRegistration(client: ProjectClient, request: CommandRequest<"registerSource">, key: CommandKey<"registerSource">, input: unknown) {
  const parsed = parseClientCommandRequest("registerSource", input, key);
  if (parsed.ok) {
    const source: C.SourceConnection = parsed.value.source;
    // @ts-expect-error Registration never replaces the entire Project.
    const project: C.Project = parsed.value.project;
    void [source, project];
  }
  const decoded = parseClientCommandResult(key, input);
  if (decoded.ok && decoded.value.status === "committed") {
    const source: C.SourceConnection = decoded.value.receipt.value;
    // @ts-expect-error Registration results are not initialization tuples.
    const initial: C.ProjectInitialization = decoded.value.receipt.value;
    void [source, initial];
  }
  const lookup = parseClientReceiptLookup(key, input);
  if (lookup.ok && lookup.value.status === "found") {
    const source: C.SourceConnection = lookup.value.receipt.value;
    // @ts-expect-error Receipt keys keep their operation-specific identity.
    const wrongKey: CommandKey<"createReview"> = lookup.value.receipt.key;
    void [source, wrongKey];
  }
  const registered: CommandResult<"registerSource"> = await client.registerSource(request);
  const current: QueryResult<C.SourceConnection> = await client.getSource(request.source.sourceId);
  // @ts-expect-error Registration requires the full source value.
  await client.registerSource({ clientMutationId: request.clientMutationId, source: { sourceId: request.source.sourceId } });
  // @ts-expect-error Registration has no Project numeric expectedVersion.
  await client.registerSource({ ...request, expectedVersion: 1 });
  // @ts-expect-error A different command key cannot widen registration inference.
  parseClientCommandRequest("registerSource", input, { ...key, operation: "initializeProject" });
  return { registered, current };
}
