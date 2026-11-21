/** @aiPurpose Compose canonical read-only Capture and Feedback history for original page-review recovery. */
import {openCaptureHistory} from '@icomment/sources/delivery/history-reading/node';
import type {CaptureHistoryRecord, CaptureHistoryResult, OpenCaptureHistory} from '@icomment/sources/delivery/history-reading';
import {verifyCaptureReceipt, observeHistoryReceipt} from '@dancingai/feedback/intent-history';
import type {FeedbackHistoryReader} from '@dancingai/feedback/history-reading';
import type {PageReviewHistory, PageReviewHistoryRecord} from './history.js';

/** @aiPurpose Open a closed original journal and borrow an independently admitted provider snapshot. @aiUsage directory is the copied journal; target retains original identity. Closing this workflow closes only its Capture reader. */
export async function openPageReviewHistory(options: Omit<OpenCaptureHistory, 'verifyReceipt'> & {receipts: FeedbackHistoryReader}): Promise<CaptureHistoryResult<PageReviewHistory>> {
  const target = structuredClone(options.target);
  const opened = await openCaptureHistory({...options, verifyReceipt: (request, receipt) => verifyCaptureReceipt(target, request, receipt)});
  if (opened.status !== 'available') return opened;
  const reader = opened.value;
  const project = (record: CaptureHistoryRecord): PageReviewHistoryRecord => {
    const {attachments, ...intent} = record.intent;
    return {...record, intent, attachments: attachments.map(({bytes: _bytes, ...value}) => value)};
  };
  return {status: 'available', value: {source: reader.source, list: () => reader.list(),
    inspect(reference) {const value = reader.inspect(reference); return value.status === 'available' ? {...value, value: project(value.value)} : value;},
    async observe(reference) {
      const value = await reader.observe(reference, {target, lookup: async key => observeHistoryReceipt(options.receipts, target, key)});
      return value.status === 'available' ? {...value, value: {...value.value, record: project(value.value.record)}} : value;
    }, close: () => reader.close(),
  }};
}
