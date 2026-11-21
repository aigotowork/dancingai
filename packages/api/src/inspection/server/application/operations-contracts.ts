import type { GetIssueScreenshotResult } from "@dancingai/inspection-contracts/protocol";
import type {
  AssetDescriptor,
  DeliveryRecord,
  DestinationRecord,
} from "../domain/operations-model.js";
import type { ActivityRecord } from "../domain/service-model.js";
import type { HistoryPage, HistoryPageOptions, IssueLocator, ServiceContext } from "./contracts.js";
import type { ReviewRetentionPolicy } from "./retention-contracts.js";

export interface BlobMetadata {
  byteLength: number;
  sha256: string;
  mimeType: "image/png" | "image/webp";
}
/** Server supplies an opaque generated key; implementations never authorize callers. */
export interface BlobStore {
  put(key: string, bytes: Uint8Array, metadata: BlobMetadata, signal: AbortSignal): Promise<void>;
  head(key: string, signal: AbortSignal): Promise<BlobMetadata | undefined>;
  read(key: string, maxBytes: number, signal: AbortSignal): Promise<Uint8Array | undefined>;
  delete(key: string, signal: AbortSignal): Promise<void>;
}
export interface EventPublisher {
  /** One external attempt; exact serialized wire is Protocol-owned. */
  publish(
    destination: DestinationRecord,
    delivery: DeliveryRecord,
    event: ActivityRecord,
    signal: AbortSignal,
  ): Promise<void>;
  validateDestination(url: string, keyId: string): void;
}
export interface OperationsDiagnostic {
  operation: "asset" | "asset-sweep" | "delivery" | "retention" | "worker";
  outcome: "success" | "failure";
  projectId?: string;
  recordId?: string;
  requestId?: string;
}
export interface OperationsOptions {
  retention?: ReviewRetentionPolicy;
  blobStore?: BlobStore;
  publisher?: EventPublisher;
  ioTimeoutMs?: number;
  stagingGraceMs?: number;
  deliveryLeaseMs?: number;
  maxAttempts?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
  /** Omit/false for explicit manual sweep/dispatch. */
  worker?: { intervalMs: number; batchLimit?: number } | false;
  diagnosticSink?: (entry: OperationsDiagnostic) => void;
}
export interface AssetService {
  verify(
    context: ServiceContext,
    locator: IssueLocator & { referenceId: string },
    writable?: boolean,
  ): Promise<void>;
  persist(
    context: ServiceContext,
    locator: IssueLocator & { referenceId: string; mutationId: string },
    source: () => Promise<GetIssueScreenshotResult>,
  ): Promise<
    | { status: "stored"; asset: AssetDescriptor }
    | {
        status: "unavailable";
        reason: "session-unavailable" | "artifact-unavailable" | "storage-unavailable";
      }
  >;
  /** Trusted in-process producer seam; transport must independently prove its runtime reply. */
  store(
    context: ServiceContext,
    locator: IssueLocator,
    screenshot: Extract<GetIssueScreenshotResult, { status: "found" }>,
    mutationId?: string,
  ): Promise<AssetDescriptor>;
  get(context: ServiceContext, assetId: string): Promise<AssetDescriptor>;
  find(
    context: ServiceContext,
    locator: IssueLocator & { referenceId: string },
  ): Promise<AssetDescriptor | undefined>;
  read(
    context: ServiceContext,
    assetId: string,
  ): Promise<{ asset: AssetDescriptor; bytes: Uint8Array }>;
  remove(
    context: ServiceContext,
    assetId: string,
    mutationId?: string,
    locator?: IssueLocator & { referenceId: string },
  ): Promise<void>;
  sweep(
    operator: ServiceContext,
    limit?: number,
    review?: { projectId: string; reviewSessionId: string },
  ): Promise<number>;
}
export interface EventDeliveryService {
  configure(
    context: ServiceContext,
    input: {
      destinationId?: string;
      expectedRevision?: number;
      url: string;
      keyId: string;
      enabled: boolean;
    },
  ): Promise<DestinationRecord>;
  destinations(context: ServiceContext): Promise<DestinationRecord[]>;
  list(context: ServiceContext, options?: HistoryPageOptions): Promise<HistoryPage<DeliveryRecord>>;
  retry(context: ServiceContext, deliveryId: string): Promise<DeliveryRecord>;
  dispatchDue(operator: ServiceContext, limit?: number): Promise<number>;
}
