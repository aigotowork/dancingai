/** @aiPurpose Adapt the bounded database Annotation inventory to the common current-work observer. */
import {checkCurrentRecord} from '../../../model/model/index.js';
import type {DatabaseFeedbackDocuments} from '../../../storage/database.js';
import type {FeedbackObservationRead} from '../../../services/observation/contracts.js';
import type {CurrentRecordSummary, FeedbackCoverage} from '../../../services/contracts.js';
import {directRecordSummary} from '../../../services/summary.js';

/** @aiPurpose Read only one source key range and preserve invalid/oversized candidates. @aiUsage maxReadBytes comes from the owner's source budget; returned summaries never substitute for a direct processing read. */
export function readDatabaseCurrentWork(documents: Pick<DatabaseFeedbackDocuments, 'scanAnnotations'>, maxReadBytes = 64 * 1024 * 1024): FeedbackObservationRead {
  return async request => {
    const result = await documents.scanAnnotations({after: request.after, prefix: request.prefix, statuses: request.statuses,
      limit: request.limit, maxReadBytes});
    if (!result.ok) return {error: result.error.message};
    const diagnostics: {code: string; message: string; subject: {path: string}}[] = [];
    const coverage: FeedbackCoverage = {selection: {include: [request.prefix || '.'], exclude: []}, complete: true, truncated: false,
      observation: 'database', formats: ['feedback-record'], omissions: [], ignore: {policy: 'none', sources: []}, freshness: 'database-read', change_detection: 'database'};
    const candidates = result.value.rows.map(row => {
      let summary: CurrentRecordSummary = {kind: 'summary', address: row.address, schema: 'feedback-annotation', model: 'unmodeled', omittedFields: []};
      if (row.document) {
        const checked = checkCurrentRecord(row.document);
        summary = directRecordSummary(row.document, '', checked.valid ? 'supported' : 'invalid')!;
        delete summary.fingerprint;
        diagnostics.push(...checked.diagnostics.map(value => ({code: value.code, message: value.message, subject: {path: value.address}})));
      } else if (row.matches) {
        summary.omittedFields = ['title', 'description', 'status', 'author', 'role', 'created_at', 'preview', 'target.ref'];
        coverage.complete = false;
        coverage.omissions.push({reason: 'read_budget', subject: {path: row.address}});
        diagnostics.push({code: 'read_budget', message: 'Candidate document exceeds the remaining source byte budget; use a fresh explicit read.', subject: {path: row.address}});
      }
      return {summary, matches: row.matches};
    });
    return {candidates, exhausted: result.value.exhausted, coverage, diagnostics};
  };
}
