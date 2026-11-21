/** @aiPurpose Describe bounded append-order reads of the original volatile timeline. */
import type { TimelineRecord, TimelineRecordType } from "@dancingai/inspection-contracts/values";

/** @aiPurpose Fence continuation to its original store lifetime. @aiUsage Keep throughSequence while paging; omit it for a later explicit incremental read. */
export interface TimelineReadCursor {
  readonly sourceId: string;
  readonly afterSequence: number;
  readonly throughSequence?: number;
}

/** @aiPurpose Select retained records without collecting or widening component scope. @aiUsage A missing component selects the page timeline. */
export interface TimelineReadRequest {
  readonly componentId?: string;
  readonly type?: TimelineRecordType;
  readonly cursor?: TimelineReadCursor;
  readonly limit?: number;
}

/** @aiPurpose Preserve insertion order independently of producer clocks. @aiUsage sequence is a store position, never a causal relation. */
export interface TimelineReadEntry {
  readonly sequence: number;
  readonly record: TimelineRecord;
}

/** @aiPurpose Expose exact retained coverage and fixed continuation. @aiUsage Eviction is store-wide, not a count of missing matching records. */
export type TimelineReadResult =
  | {
      readonly status: "unavailable";
      readonly reason: "disposed" | "source-changed" | "invalid-cursor";
    }
  | {
      readonly status: "read";
      readonly sourceId: string;
      readonly afterSequence: number;
      readonly throughSequence: number;
      readonly oldestRetainedSequence: number;
      readonly evicted: number;
      readonly entries: readonly TimelineReadEntry[];
      readonly nextCursor: TimelineReadCursor | null;
    };
