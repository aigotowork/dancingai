/** @aiPurpose Describe borrowed ordered channels and budgets independently of the historical complete Client session. */
import type { ProjectClient } from "../index.js";

/** @aiPurpose Adapts one already-established ordered channel without owning its process or provider. @aiUsage Preserve typed bytes and frame order; invoke send once because resolution, rejection or backpressure cannot prove execution. Subscriptions return cleanup, and onClose reports a terminal channel once, including asynchronously to late subscribers. */
export interface BridgePeer {
  send(message: unknown): Promise<void>;
  onMessage(listener: (message: unknown) => void): () => void;
  onClose(listener: () => void): () => void;
}

/** @aiPurpose Makes frame, concurrency and waiting budgets explicit at both peers. @aiUsage Supply positive safe integers from Product policy; metadata counts UTF-8 non-binary frame data, binary counts all typed bytes in a frame, and deadlines never imply rollback or receipt expiry. */
export interface BridgeLimits {
  readonly maxMetadataBytes: number;
  readonly maxBinaryBytes: number;
  readonly maxInFlight: number;
  readonly requestTimeoutMs: number;
  readonly closeTimeoutMs: number;
}

/** @aiPurpose Reuses the canonical project and actor scope without accepting a storage path over the channel. @aiUsage Product validates backend and dataDir before establishing the peer. */
export type BridgeScope = Pick<ProjectClient, "projectId" | "actor">;

