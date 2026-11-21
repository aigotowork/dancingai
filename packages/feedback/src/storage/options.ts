/** @aiPurpose Preserve explicit historical storage configuration as pure values without loading a provider. */
import type { ApplicationResult, EvidenceStore, MetadataRepository } from "../model/index.js";

/** @aiPurpose Configures the real local metadata provider without hidden retention defaults. @aiUsage Supply a private absolute directory on a supported local filesystem and explicit positive millisecond durations. */
export type LocalMetadataOptions = {
  readonly dataDir: string;
  readonly receiptRetentionMs: number;
  readonly querySnapshotRetentionMs: number;
  readonly busyTimeoutMs: number;
};

/** @aiPurpose Requires explicit local metadata and staging retention policy. @aiUsage Both real backends accept the same positive millisecond options and an absolute private dataDir. */
export type LocalStorageOptions = LocalMetadataOptions & { readonly stageRetentionMs: number };

/** @aiPurpose Selects one authoritative local backend. @aiUsage Product normalizes legacy configuration to sqlite before calling openStorage and binds this choice to durable plans. */
export type StorageOptions = LocalStorageOptions & { readonly backend: "sqlite" | "filesystem" };

/** @aiPurpose Shares one metadata and evidence arbitration domain and lifetime. @aiUsage Inject these Core ports, then await idempotent close in finally; paths and maintenance remain private. */
export type LocalStorageHandle = {
  readonly metadata: MetadataRepository;
  readonly evidence: EvidenceStore;
  readonly close: () => Promise<ApplicationResult<void>>;
};
