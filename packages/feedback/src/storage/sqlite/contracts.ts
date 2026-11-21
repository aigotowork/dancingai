/** @aiPurpose Declare the owned SQLite binding for ordinary Feedback documents and original bytes. */
import type {CurrentBytesStore} from '../../model/model/index.js';
import type {DatabaseFeedbackDocuments} from '../database.js';
export type {
  DatabaseFeedbackListInput as SqliteFeedbackListInput, DatabaseFeedbackList as SqliteFeedbackList,
  DatabaseFeedbackObservation as SqliteFeedbackObservation, DatabaseFeedbackAnnotationScanInput as SqliteFeedbackAnnotationScanInput,
  DatabaseFeedbackAnnotationScan as SqliteFeedbackAnnotationScan,
} from '../database.js';

/** @aiPurpose Select one explicit local database. @aiUsage Use Node24 and an absolute path with an existing parent; opening rejects unknown nonempty databases and never migrates historical providers. */
export interface SqliteFeedbackOptions {
  database: string;
  /** Nonnegative integer milliseconds, default 5000, maximum 2147483647. */
  busyTimeoutMs?: number;
}

/** @aiPurpose Own a SQLite connection implementing existing ordinary document and byte ports. @aiUsage Keys are opaque nonempty well-formed Unicode strings of at most 16384 UTF-8 bytes; records and blobs have separate namespaces. Keep complete Service use cases under the shared single-writer convention. */
export interface SqliteFeedbackStore extends DatabaseFeedbackDocuments, CurrentBytesStore {
  /** Stop admitting calls immediately, drain admitted calls, and release the connection once. Later calls fail explicitly. */
  close(): Promise<void>;
}
