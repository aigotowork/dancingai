/** @aiPurpose Define finite, operation-scoped direct file observations without discovery or index ownership. */
import type {CurrentDiagnostic, CurrentDocument, CurrentDocumentReader, CurrentMetadata, CurrentResult} from '../../model/model/index.js';

/** @aiPurpose Borrow exact-path policy and finite work limits from Application. @aiUsage All limits are positive safe integers; admit receives normalized root-relative files/directories (including dot and missing paths), never fragments. Storage does not close the borrowed policy. */
export type FileFeedbackReaderOptions = {
  maxFileBytes: number;
  maxTotalBytes: number;
  maxDirectoryEntries: number;
  maxRecords: number;
  admit(path: string): Promise<CurrentResult<unknown>>;
};
/** @aiPurpose Bind a decoded document to its original carrier content version. @aiUsage fingerprint is sha256: followed by lowercase SHA-256 of complete original bytes, matching xschema resource fingerprints; it is not an index generation. */
export type FileFeedbackObservedRecord = {document: CurrentDocument; carrier: string; fingerprint: string};
/** @aiPurpose Observe one selected record without copying its carrier's other records. @aiUsage Diagnostics include only the carrier root, selected record, its ancestors and descendants; use observe for every carrier diagnostic. */
export type FileFeedbackRecordObservation = FileFeedbackObservedRecord & {diagnostics: CurrentDiagnostic[]};
/** @aiPurpose Retain the selected document and every decodable logical record from one carrier read. @aiUsage carrierDocument/source preserve the original parsed carrier and source text; records excludes collection containers and unknown schemas. Domain validation belongs to Core/Application, and diagnostics retain malformed member slots. */
export type FileFeedbackObservation = FileFeedbackObservedRecord & {
  address: string;
  carrierDocument: CurrentDocument;
  source: string;
  records: CurrentDocument[];
  diagnostics: CurrentDiagnostic[];
};
/** @aiPurpose Report each finite placement directory actually attempted. @aiUsage Missing means only this exact location is absent; unavailable/truncated do not establish an empty directory. */
export type FileFeedbackDirectoryLocation = {
  path: string;
  status: 'complete' | 'missing' | 'unavailable' | 'truncated';
  diagnostics: CurrentDiagnostic[];
};
/** @aiPurpose Select directory records before applying a business result limit. @aiUsage Results sort by full logical address; schemas does not narrow filesystem admission or the separate resource budgets. */
export type FileFeedbackDirectoryOptions = {schemas?: readonly CurrentMetadata['schema'][]; limit?: number;
  /** Pure selection on a decoded record, before the result limit. */
  matches?: (document: CurrentDocument) => boolean};
/** @aiPurpose Describe bounded direct membership without claiming workspace query coverage. @aiUsage complete means every listed location was examined within budgets; malformed candidates remain diagnostics, and truncated results never prove absence elsewhere. */
export type FileFeedbackDirectoryResult = {
  directory: string;
  locations: FileFeedbackDirectoryLocation[];
  records: FileFeedbackObservedRecord[];
  diagnostics: CurrentDiagnostic[];
  complete: boolean;
  truncated: boolean;
};
/** @aiPurpose Own one operation's carrier cache, input budgets and pending reads. @aiUsage Open per Application operation and await close in finally; close stops admission, drains admitted work and clears cache without closing borrowed policy. Reads within this owner reuse the first carrier observation; a new owner observes later edits. */
export interface FileFeedbackReader extends CurrentDocumentReader {
  /** Observe only the selected document and carrier version; member hydration does not copy sibling records or source. */
  observeRecord(address: string): Promise<CurrentResult<FileFeedbackRecordObservation>>;
  verifyObserved(signal?: AbortSignal): Promise<CurrentResult<void>>;
  observe(address: string): Promise<CurrentResult<FileFeedbackObservation>>;
  listDirectory(directory: string, options?: FileFeedbackDirectoryOptions): Promise<CurrentResult<FileFeedbackDirectoryResult>>;
  inspect(path: string): Promise<CurrentResult<{path: string; kind: 'file' | 'directory' | 'missing'}>>;
  readText(path: string): Promise<CurrentResult<string>>;
  readBytes(path: string, maxBytes?: number): Promise<CurrentResult<Uint8Array>>;
  close(): Promise<void>;
}
