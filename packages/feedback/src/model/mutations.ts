import type { ActorId, ClientMutationId, ProjectId } from "./types.js";

/** @aiPurpose Scopes one logical write independently of transport. @aiUsage The application serializes writes using projectId/actorId/operation/clientMutationId. */
export type MutationKey = {
  readonly projectId: ProjectId; readonly actorId: ActorId; readonly operation: string;
  readonly clientMutationId: ClientMutationId;
};
/** @aiPurpose Records a successful mutation for exact replay. @aiUsage Persist atomically with its aggregate write; do not store only after committing data. */
export type MutationReceipt<T> = {
  readonly key: MutationKey; readonly requestSignature: string; readonly value: T;
};
/** @aiPurpose Describes a write or replay result and the receipt the application must keep. @aiUsage A replay never invokes the supplied pure operation again. */
export type MutationResult<T> = {
  readonly value: T; readonly receipt: MutationReceipt<T>; readonly replayed: boolean;
};
