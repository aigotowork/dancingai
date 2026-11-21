/** @aiPurpose Declare current Feedback use cases and typed reads without historical ProjectClient semantics. */
import type {CurrentDocument, CurrentDraft, CurrentMetadata, CurrentPatch, CurrentRecord, CurrentTarget, CurrentWriteResult, FeedbackAddress, FeedbackRef, FeedbackStatus} from "../model/model/index.js";
import type {Coverage, Diagnostic, QueryError, RelationItem, ResourceItem} from "@icomment/xschema";
import type {EvidenceReference, ContextInputQuality, ContextSqlResult, ContextProgress, ContextRead} from "@icomment/xschema/contexts";

/** @aiPurpose Borrow the canonical observed-input detail contract. @aiUsage References bind an accepted publication; readers re-admit binding, plan and authority. They never grant file or write access. */
export type {EvidenceReference, InputWitness, ContextInputPage, ContextInputPageOptions, ContextInlineInputs} from "@icomment/xschema/contexts";

/** @aiPurpose Retain current scope/demand evidence separately from historical maintenance and body coverage. @aiUsage Present evidence, stale and receipt faithfully; unrequested content is not a failed requirement, and this observation never authorizes a write or proves filesystem-wide freshness. */
export type CurrentQueryObservation = Omit<Extract<ContextRead, {kind: 'result'}>, 'kind' | 'result'> & {inputReference?: EvidenceReference; inputQuality?: ContextInputQuality};

/** @aiPurpose Preserve readable invalid records and unavailable observations. @aiUsage Inspect state before treating a document as a valid domain record. */
export type CurrentRead =
  | {state: "valid"; record: CurrentRecord; fingerprint?: string}
  | {state: "invalid"; document: CurrentDocument; fingerprint?: string}
  | {state: "unavailable"; address: FeedbackAddress; reason: string};
/** @aiPurpose Identify omitted optional summary fields. @aiUsage Omission never changes an address or silently truncates a status value. */
export type CurrentSummaryField = 'title' | 'description' | 'status' | 'author' | 'role' | 'created_at' | 'preview' | 'target.ref' | 'target.address';
/** @aiPurpose Present a bounded declared or checked target without its full relation evidence. @aiUsage Only resolved addresses identify checked targets; unchecked authored refs are display data. */
export type CurrentSummaryTarget = {kind?: CurrentTarget['kind']; ref?: FeedbackRef; address?: FeedbackAddress; resolution: RelationItem['resolution'] | 'unchecked'};
/** @aiPurpose List a source-bound record without carrying its body or arbitrary metadata. @aiUsage Model classifies the observed schema, not complete record/reference validity; select address for a fresh direct read before acting. Missing preview means not provided, never empty content. */
export type CurrentRecordSummary = {
  kind: 'summary'; address: FeedbackAddress; schema: CurrentMetadata['schema']; fingerprint?: string; model: ResourceItem['model'];
  /** Optional whole values: annotation title <=200 code points, description <=512, status/author/role <=256, created_at <=64; larger values are omitted. */
  title?: string; description?: string; status?: string; author?: string; role?: string; created_at?: string;
  /** Declared resources/outputs array length, not a count of readable attachments. */
  resourceCount?: number;
  /** At most 160 Unicode code points; derived only from already observed content. */
  preview?: {text: string; truncated: boolean};
  omittedFields: CurrentSummaryField[];
  /** Authored ref and resolved address each remain exact when <=16KiB UTF-8, otherwise omitted. */
  target?: CurrentSummaryTarget; applicability?: 'direct' | 'scope';
};
/** @aiPurpose Select an indexed record list or annotations applicable to an explicit target. @aiUsage Storage directory selection belongs to the Node listDirectory facade; complete-body use cases remain separate. */
export type CurrentSummarySelection =
  | {kind: 'records'; schema?: CurrentMetadata['schema']}
  | {kind: 'annotations'; match: 'all' | 'project'}
  | {kind: 'annotations'; match: 'file' | 'context'; file: string}
  /** Declared ownership, independent of storage placement; subtree includes the directory itself. */
  | {kind: 'annotations'; match: 'directory' | 'subtree'; directory: string};
/** @aiPurpose Retain actual observation coverage separately from relation validity. @aiUsage Complete record discovery does not imply all references are valid. */
export type FeedbackCoverage = Omit<Coverage, 'observation' | 'freshness' | 'change_detection'> & {
  observation: Coverage['observation'] | 'database';
  freshness: Coverage['freshness'] | 'database-read';
  change_detection: Coverage['change_detection'] | 'database';
};
export type CurrentQueryResult<T> = {
  items: T[]; coverage: FeedbackCoverage; diagnostics: Diagnostic[]; provenance?: ContextSqlResult["provenance"];
  /** Exact paths observed by Storage in this operation. Coverage is this finite read footprint, never workspace discovery or an index receipt. */
  direct?: {kind: 'direct'; paths: string[]};
  /** Replies from the same observed carrier only; never proves external reply completeness. */
  embeddedResponses?: ResponseMatch[];
  /** Original input counts across contributing queries; omitted detail remains visible after body and relation diagnostics are added. */
  inputQuality?: ContextInputQuality;
  relations: {validity: "unchecked" | "valid" | "invalid" | "incomplete"};
  observations?: CurrentQueryObservation[];
};
/** @aiPurpose Preserve bounded operation errors and useful partial results. @aiUsage Check error before items; direct marks finite file observations, indexed results retain xschema evidence. */
export type CurrentQueryResponse<T> = CurrentQueryResult<T> | QueryError;
/** @aiPurpose Bound the returned record count without claiming snapshot pagination. @aiUsage Increase limit or narrow the query when coverage reports truncation. */
export type CurrentQueryOptions = {
  /** Force queries maintain and answer their first dependent view under current consistency. Exact reads always observe their source file and never initialize or refresh an index. */
  refresh?: 'force';
  limit?: number; onProgress?: (value: CurrentQueryProgress) => void};
/** @aiPurpose Map canonical Context attempts to a Feedback call without creating another work identity. @aiUsage Only the maintained owner emits these best-effort values during the call; ordinary body stats remain separate. Observers cannot affect business results. */
export type CurrentQueryProgress = {phase: 'view' | 'maintenance'; view: string; progress: ContextProgress};
/** @aiPurpose Associate a current annotation with its explicit target and applicability. @aiUsage Scope applies only to ancestor-directory feedback. */
export type AnnotationMatch = {address: FeedbackAddress; read: CurrentRead; applicability: "direct" | "scope"; target: RelationItem};
/** @aiPurpose Expose a normalized annotation target without requiring host-side ref parsing. @aiUsage Only resolved targets authorize presenting an observed address as available; resource addresses identify the Resource record, not its location. */
export type AnnotationTarget =
  | {resolution: "resolved"; kind: CurrentTarget["kind"]; address: string; ref: FeedbackRef; relation: RelationItem}
  | {resolution: Exclude<RelationItem["resolution"], "resolved">; kind?: CurrentTarget["kind"]; address?: string; ref?: FeedbackRef; relation?: RelationItem};
/** @aiPurpose Read one annotation with its checked target independently of a selected source file. @aiUsage Invalid record bodies and missing targets remain distinct visible facts. */
export type AnnotationOverview = {address: FeedbackAddress; read: CurrentRead; target: AnnotationTarget};
/** @aiPurpose Retain every selected ordered member slot, including missing records. @aiUsage Position is zero-based in the authored Review members array. */
export type ReviewMember = {position: number; ref: FeedbackRef; relation: RelationItem; read: CurrentRead};
/** @aiPurpose Read one direct response and its original reply target. @aiUsage Aggregation never copies a Review reply into member responses. */
export type ResponseMatch = {address: FeedbackAddress; read: CurrentRead; replyTo: RelationItem};
/** @aiPurpose Return independent direct owner and indexed reply results. @aiUsage Each part retains its own scope/version; the combined wait does not establish an atomic filesystem snapshot. */
export type CurrentDiscussion = {record: CurrentQueryResponse<CurrentRead>; responses: CurrentQueryResponse<ResponseMatch>};
/** @aiPurpose Offer direct records and indexed discovery through the shared service contract. @aiUsage read/reviewMembers are direct; discovery and reverse relations use the owner's xschema index. All addresses are normalized workspace-relative. */
export interface CurrentFeedbackQueries {
  read(address: FeedbackAddress, options?: CurrentQueryOptions): Promise<CurrentQueryResponse<CurrentRead>>;
  /** @aiPurpose Await both direct owner and indexed reverse replies. @aiUsage Interactive hosts call read/responses separately so a slow index cannot delay body publication. */
  discussion(address: FeedbackAddress, options?: CurrentQueryOptions): Promise<CurrentDiscussion>;
  /** @aiPurpose List bounded summaries without reading result bodies. @aiUsage Preserve model/omissions and query evidence; a summary is not a validated complete record or write authority. */
  summaries(selection: CurrentSummarySelection, options?: CurrentQueryOptions): Promise<CurrentQueryResponse<CurrentRecordSummary>>;
  forFile(file: string, options?: CurrentQueryOptions): Promise<CurrentQueryResponse<AnnotationMatch>>;
  forProject(options?: CurrentQueryOptions): Promise<CurrentQueryResponse<AnnotationMatch>>;
  fileContext(file: string, options?: CurrentQueryOptions): Promise<CurrentQueryResponse<AnnotationMatch>>;
  reviewMembers(review: FeedbackAddress, options?: CurrentQueryOptions): Promise<CurrentQueryResponse<ReviewMember>>;
  responses(to: FeedbackAddress, options?: CurrentQueryOptions & {includeMembers?: boolean}): Promise<CurrentQueryResponse<ResponseMatch>>;
}
/** @aiPurpose Offer ordinary editable Feedback use cases over borrowed ports. @aiUsage Await single-file changes in order; reply creation and status changes are separate effects. */
export interface CurrentFeedbackService {
  readonly queries: CurrentFeedbackQueries;
  create(address: FeedbackAddress, draft: CurrentDraft): Promise<CurrentWriteResult<{address: FeedbackAddress}>>;
  edit(address: FeedbackAddress, patch: CurrentPatch): Promise<CurrentWriteResult<{address: FeedbackAddress}>>;
  setStatus(address: FeedbackAddress, status: FeedbackStatus, expected?: string): Promise<CurrentWriteResult<{address: FeedbackAddress}>>;
  setMembers(address: FeedbackAddress, members: FeedbackRef[]): Promise<CurrentWriteResult<{address: FeedbackAddress}>>;
  remove(address: FeedbackAddress): Promise<CurrentWriteResult<{address: FeedbackAddress}>>;
}
