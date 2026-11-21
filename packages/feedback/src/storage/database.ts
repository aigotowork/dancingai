/** @aiPurpose Declare the finite database document operations used by Feedback composition. */
import type {PageAnchorSelection, SourceBuildSelection} from '../services/creation-contracts.js';
import type {CurrentDocument, CurrentDocumentReader, CurrentDocumentWriter, CurrentResult} from '../model/model/index.js';

/** @aiPurpose Select a finite inventory before pagination. @aiUsage Schema, direct namespace, page and build selections apply before limit/offset; prefix selects the exact key or slash-delimited descendants, with optional trailing slashes. Empty prefix selects all keys. */
export interface DatabaseFeedbackListInput {
  schema?: string;
  prefix?: string;
  pageAnchor?: PageAnchorSelection;
  sourceBuild?: SourceBuildSelection;
  direct?: boolean;
  /** Positive integer, default 100, maximum 1000. */
  limit?: number;
  /** Nonnegative safe integer; pagination observes each call independently. */
  offset?: number;
}

/** @aiPurpose Return one address-ordered inventory page. @aiUsage Complete means no remaining matching documents in the page read; it does not describe files or a workspace scan. */
export interface DatabaseFeedbackList {
  documents: CurrentDocument[];
  complete: boolean;
  nextOffset?: number;
}

/** @aiPurpose Observe one document with a content fingerprint from the same read. @aiUsage Compare fingerprints for observation only; this is neither a revision, a mutation token nor a multi-read snapshot. */
export interface DatabaseFeedbackObservation {
  document: CurrentDocument;
  fingerprint: string;
}

/** @aiPurpose Bound one current Annotation keyset read. @aiUsage after is exclusive BINARY order, prefix is a literal namespace, statuses are exact strings with at most 8192 UTF-8 JSON bytes; caller owns authorization and source lifetime. */
export type DatabaseFeedbackAnnotationScanInput = {after: string; prefix: string; statuses: string[]; limit: number; maxReadBytes: number};
/** @aiPurpose Retain a candidate even when its full document exceeds source acquisition budgets. @aiUsage Omitted documents require a fresh bounded direct read and are never empty valid inputs; exhausted is only this traversal range. */
export type DatabaseFeedbackAnnotationScan = {rows: {address: string; matches: boolean; document?: CurrentDocument; omitted?: 'read_budget'}[]; exhausted: boolean; readBytes: number};

/** Borrow document operations and finite discovery for one database authority. Each query observes its own read. */
export interface DatabaseFeedbackDocuments extends CurrentDocumentReader, CurrentDocumentWriter {
  scanAnnotations(input: DatabaseFeedbackAnnotationScanInput): Promise<CurrentResult<DatabaseFeedbackAnnotationScan>>;
  list(input?: DatabaseFeedbackListInput): Promise<CurrentResult<DatabaseFeedbackList>>;
  observe(address: string): Promise<CurrentResult<DatabaseFeedbackObservation>>;
}
