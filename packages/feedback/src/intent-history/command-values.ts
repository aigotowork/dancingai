/** @aiPurpose Own pure historical command identity/scope/signature payload helpers independently of handlers. */
import { asProjectId, isJsonObject, parseContract } from "../model/index.js";
import type * as C from "../model/index.js";
import type { CommandKey, CommandRequest, Commands } from "../clients/index.js";
import type { ProjectScope } from "../scope.js";
export function commandKey<K extends keyof Commands>(
  scope: ProjectScope,
  operation: K,
  clientMutationId: C.ClientMutationId,
): CommandKey<K> {
  return { projectId: scope.projectId, actorId: scope.actor.actorId, operation, clientMutationId };
}

export function checkedScope(scope: ProjectScope): ProjectScope {
  const actor = parseContract("actor", scope.actor);
  if (!actor.ok) throw new TypeError(actor.error.message);
  return { projectId: asProjectId(scope.projectId), actor: actor.value };
}

export function commandPayload<K extends Exclude<keyof Commands, "submitCapture">>(
  input: CommandRequest<K>,
): C.JsonObject {
  const { clientMutationId: _clientMutationId, ...payload } = input;
  if (!isJsonObject(payload)) throw new TypeError("Command payload must be a JSON object");
  return payload;
}
