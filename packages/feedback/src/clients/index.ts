/** @aiPurpose Declares portable Client commands, exact historical projections and boundary helpers for Product and Sources. */
import type * as C from "../model/index.js";
import type { AliasPrecondition, AttachmentStageKey, AttachmentStageState, ByteRepresentation, CaptureGraph, CaptureSubmission, ExternalRecordKey, ExternalRecordLookup, ResourceMatch, SubmitCapture } from "./capture.js";

/** @aiPurpose Exposes only source-independent capture boundary declarations. @aiUsage These are candidate DTOs; Product and Storage providers are not implemented here. */
export type { ExternalRecordKey, ExternalImportFacts, ResourceHint, AliasClaimKey, AliasPrecondition, ResourceMatch, ResourceChoice, ByteRepresentation, RevisionFact, EvidenceFact, CaptureGraph, AttachmentStageKey, AttachmentStageReceipt, AttachmentStageState, SubmitCapture, CanonicalCapture, CaptureSubmission, ExternalRecordLookup } from "./capture.js";

/** @aiPurpose Separates Core failures from delivery failures and application decisions. @aiUsage Preserve public Core ApplicationError/ProviderError codes and DomainError verbatim; only delivery/decoding failures are client-local. */
export type ClientError =
  | { readonly kind: "domain"; readonly error: C.DomainError }
  | { readonly kind: "client"; readonly code: "transport-unavailable" | "invalid-response" | "cancelled" | "unsupported-contract"; readonly message: string }
  | C.ProviderError
  | C.ApplicationError;

/** @aiPurpose Returns query values without interpreting failed reads as absent data. @aiUsage A query error has no command commit implications. */
export type QueryResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: ClientError };

/** @aiPurpose Carries local cancellation separately from serializable requests. @aiUsage Aborting after dispatch does not undo authoritative writes. */
export type CallOptions = { readonly signal?: AbortSignal };

/** @aiPurpose Preserves the user's observed Review membership before an atomic submit. @aiUsage Compare all triples and Review expectedVersion; do not silently take newer annotation versions. */
export type ReviewPrecondition = { readonly reviewId: C.ReviewId; readonly expectedVersion: number; readonly observedMembers: ReadonlyArray<C.FrozenAnnotation> };

/** @aiPurpose Defines the exact payload and result for each public command. @aiUsage Every update has an explicit concurrency precondition; this map declares no implementation. */
export interface Commands {
  readonly initializeProject: { readonly input: { readonly initialization: C.ProjectInitialization }; readonly value: C.ProjectInitialization };
  readonly registerSource: { readonly input: { readonly source: C.SourceConnection }; readonly value: C.SourceConnection };
  readonly createReview: { readonly input: { readonly review: C.Review }; readonly value: C.Review };
  readonly submitCapture: { readonly input: SubmitCapture; readonly value: CaptureSubmission };
  readonly editBody: { readonly input: { readonly annotationId: C.AnnotationId; readonly expectedVersion: number; readonly body: Pick<C.AnnotationBodyVersion, "text" | "template"> }; readonly value: C.Annotation };
  readonly setReviewMembers: { readonly input: ReviewPrecondition; readonly value: C.Review };
  readonly submitReview: { readonly input: ReviewPrecondition; readonly value: C.SubmittedReview };
  readonly createPacket: { readonly input: { readonly reviewId: C.ReviewId; readonly readPolicy: C.Packet["readPolicy"] }; readonly value: C.Packet };
  readonly appendMessage: { readonly input: { readonly threadId: C.ThreadId; readonly expectedVersion: number; readonly text: string; readonly inReplyTo?: C.MessageId; readonly evidenceIds?: ReadonlyArray<C.EvidenceId> } & (
    | { readonly kind: "ai-response"; readonly basis: { readonly packetId: C.PacketId; readonly itemId: C.ItemId; readonly annotationVersion: number } }
    | { readonly kind: Exclude<C.Message["kind"], "ai-response">; readonly basis?: { readonly packetId: C.PacketId; readonly itemId: C.ItemId; readonly annotationVersion: number } }
  ); readonly value: C.Thread };
  readonly transitionAnnotation: { readonly input: { readonly annotationId: C.AnnotationId; readonly expectedVersion: number; readonly action: C.WorkflowAction }; readonly value: C.Annotation };
  readonly recordResolution: { readonly input: { readonly annotationId: C.AnnotationId; readonly expectedVersion: number; readonly outcome: C.AnnotationResolutionRecord["outcome"]; readonly summary: string; readonly evidenceIds: ReadonlyArray<C.EvidenceId> }; readonly value: { readonly annotation: C.Annotation; readonly record: C.AnnotationResolutionRecord } };
  readonly applyTargetResolution: { readonly input: { readonly annotationId: C.AnnotationId; readonly expectedVersion: number; readonly resolution: C.Resolution; readonly observedRevision: C.Revision }; readonly value: C.Annotation };
  readonly appendResourceAlias: { readonly input: { readonly resourceId: C.ResourceId; readonly claim: AliasPrecondition; readonly alias: string; readonly continuity: C.JsonObject }; readonly value: { readonly resource: C.ResourceRef; readonly bindingVersion: number } };
}

/** @aiPurpose Gives each command a stable retry ID without embedding delivery options in its signature. @aiUsage Persist the whole request before dispatch when restart recovery is promised. */
export type CommandRequest<K extends keyof Commands> = Commands[K]["input"] & { readonly clientMutationId: C.ClientMutationId };

/** @aiPurpose Narrows Core mutation scope to one public command. @aiUsage Actor and project must match the bound ProjectClient. */
export type CommandKey<K extends keyof Commands> = Omit<C.MutationKey, "operation"> & { readonly operation: K };

/** @aiPurpose Exposes a committed original value with retention and replay information. @aiUsage expiresAt bounds receipt lookup; it does not expire external record identity. */
export type CommandReceipt<K extends keyof Commands> = Omit<C.MutationReceipt<Commands[K]["value"]>, "key"> & { readonly key: CommandKey<K>; readonly expiresAt: C.IsoDateTime; readonly replayed: boolean };

/** @aiPurpose Distinguishes a confirmed commit, confirmed rejection and unknowable delivery outcome. @aiUsage Never retry unknown under a new key or turn transport failure into a domain rejection. */
export type CommandResult<K extends keyof Commands> =
  | { readonly status: "committed"; readonly receipt: CommandReceipt<K> }
  | { readonly status: "rejected"; readonly error: ClientError }
  | { readonly status: "unknown"; readonly key: CommandKey<K>; readonly cause: "transport" | "cancelled" | "invalid-response" | "commit-unconfirmed" };

/** @aiPurpose Makes receipt absence and expiration explicitly inconclusive. @aiUsage Only replay before replaySafeUntil when the provider guarantees retained deduplication; otherwise reconcile durable identity. */
export type ReceiptLookup<K extends keyof Commands> =
  | { readonly status: "found"; readonly receipt: CommandReceipt<K> }
  | { readonly status: "not-found"; readonly key: CommandKey<K>; readonly replaySafeUntil?: C.IsoDateTime }
  | { readonly status: "expired"; readonly key: CommandKey<K> }
  | { readonly status: "unavailable"; readonly key: CommandKey<K>; readonly reason: string };

/** @aiPurpose Preserves positions for readable and unavailable frozen Packet members. @aiUsage A gap always occupies its original item slot; never fill it from the live annotation. */
export type PacketSlot =
  | { readonly status: "item"; readonly itemId: C.ItemId; readonly item: C.PacketItem; readonly gaps: ReadonlyArray<C.PacketGap> }
  | { readonly status: "gap"; readonly itemId: C.ItemId; readonly gaps: readonly [C.PacketGap, ...C.PacketGap[]] };

/** @aiPurpose Binds each ordered page to one immutable Packet. @aiUsage page size and offsets count gap slots; nextCursor=null is the only completed-page signal. */
export type PacketPage = { readonly packetId: C.PacketId; readonly snapshotId: C.PacketId; readonly startIndex: number; readonly slots: ReadonlyArray<PacketSlot>; readonly nextCursor: string | null };

/** @aiPurpose Pages a fixed annotation query independently from a submitted Review. @aiUsage Keep snapshotId, filter and cursor together; restart explicitly when it expires. */
export type AnnotationPage = C.AnnotationQueryPage;

/** @aiPurpose Reads fixed-item evidence without exposing a storage path protocol. @aiUsage Bytes travel separately from JSON; failure preserves original captured metadata. */
export type EvidencePayload =
  | { readonly status: "available"; readonly ref: C.EvidenceRef; readonly content: Exclude<C.EvidenceContent, { readonly kind: "blob" }> }
  | { readonly status: "bytes"; readonly ref: C.EvidenceRef; readonly bytes: Uint8Array; readonly manifest: C.ByteManifest }
  | Extract<C.EvidenceReadResult, { readonly status: "unavailable" | "forbidden" }>;

/** @aiPurpose Preserves one ordered historical evidence metadata result, including authoritative gaps. @aiUsage Available metadata may describe captured-missing evidence; each readable summary keeps its own resource and revision. */
export type AnnotationEvidenceContext =
  | { readonly status: "available"; readonly summary: C.EvidenceSummary; readonly resource: C.ResourceRef; readonly revision: C.Revision }
  | { readonly status: "gap"; readonly evidenceId: C.EvidenceId; readonly error: C.DomainError & { readonly code: "not-found" | "permission-denied" } };

/** @aiPurpose Projects an exact saved annotation and its original context without a Packet. @aiUsage Slots match annotation.evidenceIds in order; resource labels are read-time metadata, and current Thread/content is not part of this projection. */
export type AnnotationContext = {
  readonly basis: C.FrozenAnnotation;
  readonly annotation: C.Annotation;
  readonly target: { readonly resource: C.ResourceRef; readonly revision: C.Revision };
  readonly evidenceSlots: ReadonlyArray<AnnotationEvidenceContext>;
};

/** @aiPurpose Declares the project-scoped consumer boundary for Sources, UI and AI. @aiUsage Product supplies the concrete facade; Clients runtime helpers do not implement application operations. */
export interface ProjectClient {
  readonly projectId: C.ProjectId;
  readonly actor: C.ActorRef;
  /** @aiPurpose Initializes the explicit first-use tuple in this prospective scope. @aiUsage Persist the complete plan before dispatch; scope binding proves neither existence nor access. Ordinary operations still require an existing project. */
  initializeProject(input: CommandRequest<"initializeProject">, options?: CallOptions): Promise<CommandResult<"initializeProject">>;
  /** @aiPurpose Registers or confirms a complete active source in the bound existing project. @aiUsage Freeze source and mutation before dispatch; this command never upgrades a connection or confirms an older unknown mutation. */
  registerSource(input: CommandRequest<"registerSource">, options?: CallOptions): Promise<CommandResult<"registerSource">>;
  /** @aiPurpose Starts an independent empty draft/v1 Review in the bound project and actor scope. @aiUsage Fix the complete Review and mutation before dispatch; a replay returns its original value and an existing ID is never overwritten. */
  createReview(input: CommandRequest<"createReview">, options?: CallOptions): Promise<CommandResult<"createReview">>;
  getProject(options?: CallOptions): Promise<QueryResult<C.Project>>;
  /** @aiPurpose Reads one source connection currently belonging to the bound project. @aiUsage Preserve offline/revoked states and query failures; matching current data is not a recovered command receipt. */
  getSource(sourceId: C.SourceId, options?: CallOptions): Promise<QueryResult<C.SourceConnection>>;
  getResource(resourceId: C.ResourceId, options?: CallOptions): Promise<QueryResult<C.Resource>>;
  getAnnotation(input: { readonly annotationId: C.AnnotationId } & ({ readonly version?: never; readonly targetRevisionId?: never } | { readonly version: number; readonly targetRevisionId: C.RevisionId }), options?: CallOptions): Promise<QueryResult<C.Annotation>>;
  /** @aiPurpose Reads exact saved draft or submitted annotation context. @aiUsage Pass the full frozen triple; Product validates scoped historical relationships on every read without creating a Packet or changing workflow. */
  readAnnotationContext(basis: C.FrozenAnnotation, options?: CallOptions): Promise<QueryResult<AnnotationContext>>;
  /** @aiPurpose Reads one evidence representation reachable from the exact historical annotation. @aiUsage Product revalidates basis/ref reachability and access on every call; use parseEvidencePayload for the returned bytes or explicit unavailability. */
  readAnnotationEvidence(input: { readonly basis: C.FrozenAnnotation; readonly ref: C.EvidenceRef }, options?: CallOptions): Promise<QueryResult<EvidencePayload>>;
  getThread(threadId: C.ThreadId, options?: CallOptions): Promise<QueryResult<C.Thread>>;
  getReview(reviewId: C.ReviewId, options?: CallOptions): Promise<QueryResult<C.Review>>;
  /** @aiPurpose Discovers authoritative Review rounds through a fixed project query. @aiUsage Page size is 1–1000; preserve snapshot/cursor and handle expiry explicitly. */
  listReviews(input: C.ListReviewsQuery, options?: CallOptions): Promise<QueryResult<C.ReviewQueryPage>>;
  /** @aiPurpose Discovers Packet metadata, including expired Packets. @aiUsage Keep optional reviewId unchanged on continuation; opening still uses readPacket and its access/expiry checks. */
  listPackets(input: C.ListPacketsQuery, options?: CallOptions): Promise<QueryResult<C.PacketQueryPage>>;
  listAnnotations(input: { readonly filter: C.AnnotationFilter; readonly pageSize: number; readonly page?: { readonly snapshotId: string; readonly cursor: string } }, options?: CallOptions): Promise<QueryResult<AnnotationPage>>;
  previewCapture(graph: CaptureGraph, options?: CallOptions): Promise<QueryResult<{ readonly resource: ResourceMatch; readonly gaps: ReadonlyArray<C.ContextGap> }>>;
  stageAttachment(input: { readonly stageKey: AttachmentStageKey; readonly mediaType: string; readonly representation: ByteRepresentation; readonly bytes: Uint8Array }, options?: CallOptions): Promise<QueryResult<AttachmentStageState>>;
  getAttachmentStage(stageKey: AttachmentStageKey, options?: CallOptions): Promise<QueryResult<AttachmentStageState>>;
  submitCapture(input: CommandRequest<"submitCapture">, options?: CallOptions): Promise<CommandResult<"submitCapture">>;
  lookupReceipt<K extends keyof Commands>(key: CommandKey<K>, options?: CallOptions): Promise<QueryResult<ReceiptLookup<K>>>;
  lookupExternalRecord(key: ExternalRecordKey, options?: CallOptions): Promise<QueryResult<ExternalRecordLookup>>;
  editBody(input: CommandRequest<"editBody">, options?: CallOptions): Promise<CommandResult<"editBody">>;
  setReviewMembers(input: CommandRequest<"setReviewMembers">, options?: CallOptions): Promise<CommandResult<"setReviewMembers">>;
  submitReview(input: CommandRequest<"submitReview">, options?: CallOptions): Promise<CommandResult<"submitReview">>;
  createPacket(input: CommandRequest<"createPacket">, options?: CallOptions): Promise<CommandResult<"createPacket">>;
  readPacket(packetId: C.PacketId, options?: CallOptions): Promise<QueryResult<C.Packet>>;
  readPacketItems(input: { readonly packetId: C.PacketId; readonly cursor?: string; readonly pageSize: number }, options?: CallOptions): Promise<QueryResult<PacketPage>>;
  readEvidence(input: { readonly packetId: C.PacketId; readonly itemId: C.ItemId; readonly ref: C.EvidenceRef }, options?: CallOptions): Promise<QueryResult<EvidencePayload>>;
  appendMessage(input: CommandRequest<"appendMessage">, options?: CallOptions): Promise<CommandResult<"appendMessage">>;
  transitionAnnotation(input: CommandRequest<"transitionAnnotation">, options?: CallOptions): Promise<CommandResult<"transitionAnnotation">>;
  recordResolution(input: CommandRequest<"recordResolution">, options?: CallOptions): Promise<CommandResult<"recordResolution">>;
  applyTargetResolution(input: CommandRequest<"applyTargetResolution">, options?: CallOptions): Promise<CommandResult<"applyTargetResolution">>;
  appendResourceAlias(input: CommandRequest<"appendResourceAlias">, options?: CallOptions): Promise<CommandResult<"appendResourceAlias">>;
}

/** @aiPurpose Restricts the AI surface to fixed evidence consumption and attributed replies. @aiUsage Human verification and provider model configuration are not part of this view. */
export type PacketAgentClient = Pick<ProjectClient, "projectId" | "actor" | "readPacket" | "readPacketItems" | "readEvidence" | "getThread" | "appendMessage" | "lookupReceipt">;

/** @aiPurpose Exposes the portable runtime Client query boundary. @aiUsage Product owns application operations; parsing does not execute a provider. */
export { parseClientQueryResult, parseClientCommandRequest, parseClientCommandResult, parseClientReceiptLookup } from "./boundary.js";

/** @aiPurpose Exposes local-key capture validation without canonical ID allocation. @aiUsage Normalize and revalidate through Product before any authoritative commit. */
export { parseCaptureGraph } from "./capture-boundary.js";

/** @aiPurpose Exposes fixed Packet paging and exact evidence value decoding. @aiUsage Reads retain historical slots and return explicit query failures; Product owns access and history. */
export { parsePacketPage, parseEvidencePayload, readPacketPages } from "./packet-reader.js";
/** @aiPurpose Exposes scoped discovery page parsers for any Client transport. @aiUsage Validate against the original query and bound project; query errors stay explicit. */
export { parseReviewQueryPage, parsePacketQueryPage } from "./discovery.js";

/** @aiPurpose Exposes exact annotation context decoding without adding storage or authority. @aiUsage Compose with parseClientQueryResult; evidence representations reuse parseEvidencePayload. */
export { parseAnnotationContext } from "./history-boundary.js";

/** @aiPurpose Exposes single-dispatch command/query delivery without retry or persistence policy. @aiUsage Inject Product operations and keep the original durable request until its outcome is confirmed. */
export { callClientCommand, callClientQuery } from "./calls.js";

/** Decodes capture preview using the canonical scoped bridge boundary. */
export { parsePreview as parseCapturePreview } from "./bridge/query-codecs.js";

/** @aiPurpose Reuse canonical upload validation across finite host transports. @aiUsage Preserve original stage keys after uncertain transport results. */
export {parseAttachmentStageKey, parseStageRequest as parseAttachmentStageRequest, parseStageState as parseAttachmentStageState} from "./bridge/query-codecs.js";

/** @aiPurpose Expose existing canonical query codecs for finite host transports. @aiUsage Keep original project, snapshot/filter and external-record key correlation. */
export {parseAnnotationQuery, parseAnnotationPage, parseExternalLookup} from "./bridge/query-codecs.js";
