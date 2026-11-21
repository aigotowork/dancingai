/** @aiPurpose Declare ordinary document and byte I/O required by Feedback use cases independently of file or database binding. */
import type {JsonObject} from "../types.js";
import type {CurrentAnnotationDraft, CurrentDiagnostic, CurrentDocument, FeedbackAddress} from "./records.js";

/** @aiPurpose Describe a concrete local operation failure. @aiUsage Preserve address and diagnostics for direct file repair. */
export type CurrentFailure = {
  code: "invalid_input" | "not_found" | "already_exists" | "invalid_document" | "out_of_scope" | "basis_conflict" | "io_error";
  message: string; address?: FeedbackAddress; diagnostics?: CurrentDiagnostic[];
};
/** @aiPurpose Return an ordinary current read or pure decision. @aiUsage This is not a historical application receipt. */
export type CurrentResult<T> = {ok: true; value: T} | {ok: false; error: CurrentFailure};
/** @aiPurpose Report one storage operation and the knowledge of its effect. @aiUsage Unknown is not proof of rollback and does not authorize automatic replay. */
export type CurrentWriteResult<T> = {ok: true; value: T} | {ok: false; error: CurrentFailure; effect: "none" | "unknown"};
/** @aiPurpose Change explicitly named top-level fields while preserving all other source values. @aiUsage Missing content means preserve; empty content means replace with an empty body. */
export type CurrentPatch = {metadata?: {set?: JsonObject; remove?: string[]}; content?: string};
/** @aiPurpose Read one stored document. @aiUsage The provider checks encoding and storage access; Feedback validates domain meaning. */
export interface CurrentDocumentReader {
  read(address: FeedbackAddress): Promise<CurrentResult<CurrentDocument>>;
}
/** @aiPurpose Support ordinary single-document changes. @aiUsage Create requires absence, update/remove require presence, and callers own complete-use-case single-writer discipline and provider lifetime. */
export interface CurrentDocumentWriter {
  create(document: CurrentDocument): Promise<CurrentWriteResult<{address: FeedbackAddress}>>;
  update(address: FeedbackAddress, patch: CurrentPatch): Promise<CurrentWriteResult<{address: FeedbackAddress}>>;
  /** Compare the original logical record within the final storage write. */
  updateIf?(address: FeedbackAddress, patch: CurrentPatch, expected: string): Promise<CurrentWriteResult<{address: FeedbackAddress}>>;
  remove(address: FeedbackAddress): Promise<CurrentWriteResult<{address: FeedbackAddress}>>;
}
/** @aiPurpose Allocate a collection-local c100-or-higher key and save its annotation in one carrier operation. @aiUsage Persist next_comment with the member; include external numeric keys, retain the high watermark on member deletion, reject invalid counters/duplicate keys, and never replay unknown effects. A deleted carrier has no remaining identity or counter. */
export interface CurrentCollectionWriter {
  createAnnotation(collection: FeedbackAddress, draft: CurrentAnnotationDraft): Promise<CurrentWriteResult<{address: FeedbackAddress}>>;
}
/** @aiPurpose Read or exclusively create bounded original attachment bytes under the selected storage authority. @aiUsage Zero bytes is valid. Positive maxBytes is mandatory; neither method interprets text/media or fetches URI. Unknown create may leave bytes at the original address and never permits replay. */
export interface CurrentBytesStore {
  readBytes(address: FeedbackAddress, maxBytes: number): Promise<CurrentResult<Uint8Array>>;
  createBytes(address: FeedbackAddress, bytes: Uint8Array, maxBytes: number): Promise<CurrentWriteResult<{address: FeedbackAddress}>>;
}
