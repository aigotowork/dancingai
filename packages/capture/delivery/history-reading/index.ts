/** @aiPurpose Publish read-only Capture intent contracts independently of journal writers and coordinators. */
import type { CommandReceipt, CommandRequest, CommandKey } from "@dancingai/feedback/clients";
import type { DomainResult } from "@dancingai/feedback/history-model";
import type { CaptureTarget, CaptureIntentRecord } from "../contracts.js";
/** @aiPurpose Retain validated original journal facts and their byte signature. @aiUsage Local delivery state never substitutes for a separately selected provider observation. */
export type CaptureHistoryRecord = CaptureIntentRecord & { readonly digest: string };
export type CaptureHistoryFailure = {
  status: "unavailable";
  reason: "missing" | "invalid" | "integrity" | "unsupported" | "limit" | "closed" | "io";
  message: string;
};
export type CaptureHistoryResult<T> = { status: "available"; value: T } | CaptureHistoryFailure;
/** @aiPurpose Borrow only explicit original receipt observations. @aiUsage A closed provider copy is not live authority, and unknown is never permission to replay. */
export type CaptureHistoryReceipts = {
  readonly target: CaptureTarget;
  lookup(
    key: CommandKey<"submitCapture">,
  ): Promise<
    | { state: "recorded"; receipt: CommandReceipt<"submitCapture">; sourceId: string; snapshotId: string }
    | { state: "unknown" | "unavailable"; reason: string }
  >;
};
/** @aiPurpose Select an existing closed journal or consistent copy with finite budgets. @aiUsage directory is the read source, target.dataDir remains original identity; verifier must be the canonical pure Feedback verifier. */
export type OpenCaptureHistory = {
  directory: string;
  target: CaptureTarget;
  limits: { maxEntries: number; maxBytes: number; maxDatabaseBytes: number };
  verifyReceipt(request: CommandRequest<"submitCapture">, receipt: CommandReceipt<"submitCapture">): DomainResult<void>;
};
/** @aiPurpose Expose immutable readback only. @aiUsage close stops admission and drains accepted observe calls, without closing the borrowed receipt source. */
export type CaptureHistoryReader = {
  readonly source: { directory: string; snapshotId: string; target: CaptureTarget };
  list(): CaptureHistoryResult<readonly string[]>;
  inspect(reference: string): CaptureHistoryResult<CaptureHistoryRecord>;
  observe(
    reference: string,
    receipts: CaptureHistoryReceipts,
  ): Promise<
    CaptureHistoryResult<{
      record: CaptureHistoryRecord;
      provider: Awaited<ReturnType<CaptureHistoryReceipts["lookup"]>>;
    }>
  >;
  close(): Promise<void>;
};
