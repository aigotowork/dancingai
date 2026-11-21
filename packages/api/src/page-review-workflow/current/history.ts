/** @aiPurpose Present original page-review journal observations independently of writable delivery services. */
import type {CaptureHistoryRecord, CaptureHistoryResult, CaptureHistoryReceipts} from '@icomment/sources/delivery/history-reading';

/** @aiPurpose Preserve original request/key/digest while material bytes are separately bounded. @aiUsage Page-review archives are inline original JSON; attachment manifests retain visible limits, never replacement content. */
export type PageReviewHistoryRecord = Omit<CaptureHistoryRecord, 'intent'> & {intent: Omit<CaptureHistoryRecord['intent'], 'attachments'>;
  attachments: Omit<CaptureHistoryRecord['intent']['attachments'][number], 'bytes'>[]};
/** @aiPurpose Read one explicitly configured closed original journal. @aiUsage No method executes, retries, repairs or persists local delivery state. */
export type PageReviewHistory = {
  readonly source: {directory: string; snapshotId: string; target: CaptureHistoryRecord['intent']['target']};
  list(): CaptureHistoryResult<readonly string[]>;
  inspect(reference: string): CaptureHistoryResult<PageReviewHistoryRecord>;
  observe(reference: string): Promise<CaptureHistoryResult<{record: PageReviewHistoryRecord; provider: Awaited<ReturnType<CaptureHistoryReceipts['lookup']>>}>>;
  close(): Promise<void>;
};
