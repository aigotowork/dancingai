import type { ClientMutationId, ProjectInitialization } from "../../src/model/index.js";
import type { CommandKey, CommandRequest, ProjectClient } from "../../src/clients/index.js";

/** @aiPurpose Checks the single explicit first-use operation and its existing receipt recovery. @aiUsage Compile only with a durably frozen proposed plan; this does not execute initialization or prove provider atomicity. */
export async function initializeFirstReview(client: ProjectClient, initialization: ProjectInitialization, clientMutationId: ClientMutationId) {
  const request: CommandRequest<"initializeProject"> = { initialization, clientMutationId };
  const outcome = await client.initializeProject(request);
  if (outcome.status === "committed") {
    const confirmed: ProjectInitialization = outcome.receipt.value;
    return { status: "confirmed" as const, confirmed };
  }
  if (outcome.status === "rejected") return outcome;
  const key: CommandKey<"initializeProject"> = outcome.key;
  const lookup = await client.lookupReceipt(key);
  if (lookup.ok && lookup.value.status === "found") {
    const confirmed: ProjectInitialization = lookup.value.receipt.value;
    return { status: "confirmed" as const, confirmed };
  }
  // Keep this complete plan/key unresolved; absence/expiry cannot authorize replacement IDs.
  return { status: "unresolved" as const, request, key, lookup };
}

function invalidInitialization(client: ProjectClient, initialization: ProjectInitialization, clientMutationId: ClientMutationId) {
  // @ts-expect-error Explicit initialization requires the source and empty draft Review together with the project.
  void client.initializeProject({ initialization: { project: initialization.project }, clientMutationId });
  // @ts-expect-error The initialization result is a project/source/review tuple, not a capture draft.
  const draft: import("../../src/clients/index.js").Commands["submitCapture"]["value"] = initialization;
  void draft;
}
void invalidInitialization;
