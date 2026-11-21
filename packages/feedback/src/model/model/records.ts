/** @aiPurpose Define editable current Feedback records independently of historical evidence and persistence. */
import type {JsonObject} from "../types.js";

/** @aiPurpose Identify a record within its selected storage instance. @aiUsage File bindings use carrier paths and optional map fragments; database bindings use logical keys. Changing the address changes identity; do not duplicate it in metadata. */
export type FeedbackAddress = string;
/** @aiPurpose Preserve an authored reference for the selected binding. @aiUsage File bindings resolve ./ and ../ from the carrying file; database bindings resolve logical keys. Reference syntax does not grant access. */
export type FeedbackRef = string;
/** @aiPurpose Carry an open, nonblank status vocabulary. @aiUsage Preserve unknown strings without inferring workflow transitions. */
export type FeedbackStatus = string;
/** @aiPurpose Explain only the three selected status words. @aiUsage Show all other values as unclassified with their original spelling. */
export type StatusGroup = "open" | "addressed" | "resolved" | "closed" | "unclassified";
/** @aiPurpose Retain actual selected text and optional surrounding context. @aiUsage This is editable context, not a frozen revision or relocation promise. */
export type CurrentTextQuote = {type: "text-quote"; exact: string; prefix?: string; suffix?: string};
/** @aiPurpose Distinguish the reviewed object from the record's storage address. @aiUsage Directory targets cannot carry text selectors. */
export type CurrentTarget =
  | {kind: "file" | "resource"; ref: FeedbackRef; selectors?: CurrentTextQuote[]}
  | {kind: "directory"; ref: FeedbackRef};
/** @aiPurpose Carry optional human descriptions without requiring Actor registration. @aiUsage Author is descriptive text, never authorization. */
export type CurrentCommon = {description?: string; author?: string; role?: string; created_at?: string; tags?: string[]};
/** @aiPurpose Describe one independently referenced current opinion. @aiUsage Its body is carried separately as content. */
export type CurrentAnnotation = CurrentCommon & {
  schema: "feedback-annotation"; target: CurrentTarget; status: FeedbackStatus; title?: string;
  next_reply?: number;
  priority?: "low" | "normal" | "high"; related?: FeedbackRef[]; resources?: FeedbackRef[];
};
/** @aiPurpose Describe a direct reply to an Annotation, Review or Response. @aiUsage Creating a response does not change an annotation's status. */
export type CurrentResponse = CurrentCommon & {schema: "feedback-response"; reply_to: FeedbackRef; thread?: FeedbackRef; sequence?: number; outputs?: FeedbackRef[]};
/** @aiPurpose Describe optional material independently of the reviewed file. @aiUsage URI values are data and grant no fetching authority. */
export type CurrentResource = CurrentCommon & {
  schema: "feedback-resource"; location: {file: FeedbackRef; uri?: never; blob?: never} | {uri: string; file?: never; blob?: never} | {blob: FeedbackRef; file?: never; uri?: never};
  /** Optional declared facts; imported copies supply all four. Reference-only Resources need not invent them. */
  name?: string; mediaType?: string; byteLength?: number; digest?: string; source?: JsonObject;
};
/** @aiPurpose Organize a mutable ordered set of opinions. @aiUsage Members are current references; no submitted snapshot or Packet is implied. */
export type CurrentReview = CurrentCommon & {schema: "feedback-review"; members: FeedbackRef[]};
/** @aiPurpose Select the four current metadata shapes. @aiUsage Keep historical Core types on their original public entry. */
export type CurrentMetadata = CurrentAnnotation | CurrentResponse | CurrentResource | CurrentReview;
/** @aiPurpose Carry a document before domain validation. @aiUsage Bindings supply body text as content alongside open JSON metadata; file codecs remove their encoded body field from metadata. */
export type CurrentDocument = {address: FeedbackAddress; metadata: JsonObject; content: string};
/** @aiPurpose Carry a structurally valid current record while preserving additional authored fields. @aiUsage References need separate current-resource checks. */
export type CurrentRecord<M extends CurrentMetadata = CurrentMetadata> = {
  address: FeedbackAddress; metadata: M & JsonObject; content: string;
};
/** @aiPurpose Supply a new record's content without allocating a hidden identity. @aiUsage The caller chooses the destination file address separately. */
export type CurrentDraft = {metadata: CurrentMetadata & JsonObject; content: string};
/** @aiPurpose Supply one annotation for placement and collection allocation. @aiUsage Address and collection counters belong to the selected writer, never the draft. */
export type CurrentAnnotationDraft = {metadata: CurrentAnnotation & JsonObject; content: string};
/** @aiPurpose Locate a current record problem without hiding the original document. @aiUsage Treat unknown codes as readable diagnostics, not successful validation. */
export type CurrentDiagnostic = {code: string; message: string; address: FeedbackAddress; field?: (string | number)[]; ref?: string};
/** @aiPurpose Separate domain-valid values from parsed but invalid editable documents. @aiUsage Never discard invalid documents when presenting a current record list. */
export type CurrentRecordCheck =
  | {valid: true; record: CurrentRecord; diagnostics: CurrentDiagnostic[]}
  | {valid: false; document: CurrentDocument; diagnostics: CurrentDiagnostic[]};
