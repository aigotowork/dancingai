/** @aiPurpose Defines portable application results and atomic persistence contracts without provider implementations. */
import type {
  ActorRef, Annotation, AnnotationId, AnnotationResolutionRecord, CaptureDraft, DomainError,
  Evidence, EvidenceContent, EvidenceId, EvidenceRef, FrozenAnnotation, IsoDateTime, JsonValue,
  Packet, PacketBundle, PacketId, Project, ProjectId, Resource, ResourceId,
  Resolution, Revision, RevisionId, Review, ReviewId, SourceConnection, SourceId, Thread, ThreadId,
} from "./types.js";

import type { MutationKey, MutationReceipt } from "./mutations.js";
import type { ByteManifest } from "./integrity.js";

/** @aiPurpose Represents a portable provider operation failure. @aiUsage Outage, schema and integrity failures never become authoritative absence, empty history or fabricated item gaps. */
export type ProviderError = {
  readonly kind: "provider";
  readonly code: "unavailable" | "schema-unsupported" | "migration-incomplete" | "integrity";
  readonly message: string;
  readonly retryable: boolean;
};
/** @aiPurpose Represents application prerequisites and identity/query decisions. @aiUsage Preserve the stage/query/conflict reason; retryable never authorizes a new mutation identity. */
export type ApplicationError = {
  readonly kind: "application";
  readonly code: "stage-expired" | "stage-not-ready" | "query-snapshot-expired" | "query-cursor-invalid"
    | "external-record-conflict" | "alias-conflict" | "resource-conflict" | "identity-insufficient"
    | "signature-profile-unsupported" | "signature-profile-conflict";
  readonly message: string;
  readonly retryable: boolean;
  readonly details?: JsonValue;
};
/** @aiPurpose Separates pure domain rejection from application and provider errors. @aiUsage DomainError remains unchanged; kind discriminates only the two operational categories. */
export type OperationError = DomainError | ApplicationError | ProviderError;
/** @aiPurpose Returns an application operation value or an explicit failure. @aiUsage Only ok:true can contain a successful authoritative Lookup.absent. */
export type ApplicationResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: OperationError };
/** @aiPurpose Distinguishes a missing record from a failed query. @aiUsage Treat absent as valid only inside a successful authoritative read. */
export type Lookup<T> = { readonly status: "found"; readonly value: T } | { readonly status: "absent" };
/** @aiPurpose Requires explicit creation or optimistic concurrency for mutable records. @aiUsage Store all replaced versions; do not derive workflow transitions here. */
export type VersionedWrite<T> = { readonly expected: { readonly kind: "absent" } | { readonly kind: "version"; readonly version: number }; readonly value: T };

/** @aiPurpose Names an attachment within one durable mutation scope. @aiUsage Reuse this key and immutable manifest across stage attempts. */
export type AttachmentKey = { readonly mutation: MutationKey; readonly captureId: string; readonly evidenceKey: string };
/** @aiPurpose Carries a storage-issued handle for verified durable bytes. @aiUsage Metadata commit must recheck the ledger; this value is not proof supplied by an untrusted caller. */
export type ReadyAttachment = {
  readonly key: AttachmentKey; readonly stageId: string; readonly manifest: ByteManifest;
  readonly content: Extract<EvidenceContent, { readonly kind: "blob" }>; readonly expiresAt: IsoDateTime;
};
/** @aiPurpose Models upload state separately from capture completeness. @aiUsage Bound stages cannot be abandoned; retired stages require a new stage attempt. */
export type AttachmentStage =
  | { readonly status: "staging"; readonly key: AttachmentKey; readonly stageId: string; readonly manifest: ByteManifest; readonly expiresAt: IsoDateTime }
  | { readonly status: "ready"; readonly attachment: ReadyAttachment }
  | { readonly status: "bound"; readonly attachment: ReadyAttachment; readonly ref: EvidenceRef }
  | { readonly status: "retired"; readonly key: AttachmentKey; readonly stageId: string };
/** @aiPurpose Binds an already verified object in the metadata commit. @aiUsage Recheck evidence/ref/manifest/content and stage scope in the same arbitration as writes and receipt. Binding and retirement claims are mutually exclusive; reject expired or retired stages. */
export type EvidenceBinding = { readonly ref: EvidenceRef; readonly attachment: ReadyAttachment };
/** @aiPurpose Defines the byte-store operations used by Product composition. @aiUsage Prepare bytes before mutation. Bound bytes are immediately readable; Storage-local finalize/GC cannot delay readability or retire a binding root. */
export interface EvidenceStore {
  begin(key: AttachmentKey, manifest: ByteManifest): Promise<ApplicationResult<AttachmentStage>>;
  put(stageId: string, bytes: Uint8Array, access: { readonly projectId: ProjectId; readonly actor: ActorRef }): Promise<ApplicationResult<ReadyAttachment>>;
  inspect(key: AttachmentKey): Promise<ApplicationResult<Lookup<AttachmentStage>>>;
  read(ref: EvidenceRef, access: { readonly projectId: ProjectId; readonly actor: ActorRef }): Promise<ApplicationResult<
    | { readonly status: "available"; readonly ref: EvidenceRef; readonly bytes: Uint8Array; readonly manifest: ByteManifest }
    | { readonly status: "unavailable" | "forbidden"; readonly ref: EvidenceRef; readonly description: string }
  >>;
}

/** @aiPurpose Separates permanent import identity from transient mutation IDs. @aiUsage Product supplies exact stable namespaces; never substitute a filename or import-run ID. */
export type ExternalRecordKey = { readonly projectId: ProjectId; readonly provider: string; readonly collection: string; readonly externalRecordId: string };
/** @aiPurpose Returns the original committed capture and source-local to canonical identity mapping. @aiUsage Allocate IDs after receipt/identity lookup; store this value with receipt and permanent external binding when supplied. */
export type CaptureCommitValue = {
  readonly draft: CaptureDraft;
  readonly graph: Pick<CaptureGraphRows, "resources" | "revisions">;
  readonly localIds: {
    readonly resources: Readonly<Record<string, ResourceId>>;
    readonly revisions: Readonly<Record<string, RevisionId>>;
    readonly evidence: Readonly<Record<string, EvidenceId>>;
  };
};
/** @aiPurpose Retains the original import mapping even after receipt expiry or record deletion. @aiUsage Different payloadSignature conflicts; binding version supports lifecycle/tombstones, never import-upsert. */
export type ExternalRecordBinding = {
  readonly key: ExternalRecordKey; readonly payloadSignature: string; readonly signatureVersion: string;
  readonly original: CaptureCommitValue; readonly version: number; readonly state: "active" | "tombstone";
};
/** @aiPurpose Identifies a verified claim in Product's exact policy/source scope. @aiUsage Human-readable alias text is not the uniqueness key; Storage performs no normalization. */
export type AliasKey = {
  readonly projectId: ProjectId; readonly sourceId: SourceId; readonly policyNamespace: string;
  readonly policyVersion: string; readonly identityKey: string;
};
/** @aiPurpose Appends a verified alias claim without reassigning another resource's history. @aiUsage Compare the current binding version and owner; first release/transfer or general merge is outside this contract. */
export type AliasChange = {
  readonly key: AliasKey;
  readonly expected: { readonly kind: "absent" } | { readonly kind: "bound"; readonly resourceId: ResourceId; readonly version: number };
  readonly resourceId: ResourceId; readonly displayValue: string; readonly basis: JsonValue;
  readonly changedAt: IsoDateTime;
};
/** @aiPurpose Exposes exact current alias ownership and verification facts. @aiUsage Compare binding version, never invent Resource.version; retain every prior claim event. */
export type AliasBinding = {
  readonly key: AliasKey; readonly version: number; readonly resourceId: ResourceId;
  readonly displayValue: string; readonly basis: JsonValue; readonly registeredAt: IsoDateTime;
};

/** @aiPurpose Groups immutable graph records that a capture actually needs to persist. @aiUsage Existing same-ID values must match; include base and head revisions explicitly. Representations reference present evidence and pass validateEvidenceManifest; missing evidence has none. */
export type CaptureGraphRows = {
  readonly resources: ReadonlyArray<Resource>; readonly revisions: ReadonlyArray<Revision>; readonly evidence: ReadonlyArray<Evidence>;
  readonly representations?: ReadonlyArray<{ readonly ref: EvidenceRef; readonly manifest: ByteManifest }>;
};
/** @aiPurpose Defines one application-decided atomic metadata write set. @aiUsage All graph rows, versions, identity claims, evidence bindings and receipt commit together or not at all. */
export type MetadataWrites = {
  /** @aiPurpose Creates or confirms exact source associations under D-021. @aiUsage Arbitrate source identity, current Project.sourceIds and receipt together; append new IDs once, preserve all other Project fields, and reject inconsistent existing membership. Never replace a caller-supplied Project or upsert source configuration. */
  readonly sourceRegistrations?: ReadonlyArray<SourceConnection>;
  readonly graph?: CaptureGraphRows;
  readonly annotations?: ReadonlyArray<VersionedWrite<Annotation>>;
  readonly threads?: ReadonlyArray<VersionedWrite<Thread>>;
  readonly reviews?: ReadonlyArray<VersionedWrite<Review>>;
  readonly packets?: ReadonlyArray<PacketBundle>;
  readonly bindings?: ReadonlyArray<EvidenceBinding>;
  readonly externalRecords?: ReadonlyArray<VersionedWrite<ExternalRecordBinding>>;
  readonly aliasChanges?: ReadonlyArray<AliasChange>;
  readonly resolutionRecords?: ReadonlyArray<AnnotationResolutionRecord>;
  readonly resolutions?: ReadonlyArray<Resolution>;
};
/** @aiPurpose Gives the application one consistent metadata read view. @aiUsage Historical reads never substitute current values; the full FrozenAnnotation triple must match. The view lives only within its callback and is scoped to that call's project. */
export interface MetadataReadView {
  project(): Promise<ApplicationResult<Project>>;
  source(sourceId: SourceId): Promise<ApplicationResult<SourceConnection>>;
  resource(resourceId: ResourceId): Promise<ApplicationResult<Lookup<Resource>>>;
  revision(revisionId: RevisionId): Promise<ApplicationResult<Lookup<Revision>>>;
  evidence(evidenceId: EvidenceId): Promise<ApplicationResult<Lookup<Evidence>>>;
  evidenceManifest(ref: EvidenceRef): Promise<ApplicationResult<Lookup<ByteManifest>>>;
  annotation(annotationId: AnnotationId): Promise<ApplicationResult<Lookup<Annotation>>>;
  annotationVersion(snapshot: FrozenAnnotation): Promise<ApplicationResult<Lookup<Annotation>>>;
  thread(threadId: ThreadId, version: { readonly kind: "current" } | { readonly kind: "exact"; readonly version: number }): Promise<ApplicationResult<Lookup<Thread>>>;
  review(reviewId: ReviewId): Promise<ApplicationResult<Lookup<Review>>>;
  packet(packetId: PacketId): Promise<ApplicationResult<Lookup<PacketBundle>>>;
  externalRecord(key: ExternalRecordKey): Promise<ApplicationResult<Lookup<ExternalRecordBinding>>>;
  alias(key: AliasKey): Promise<ApplicationResult<Lookup<AliasBinding>>>;
}
/** @aiPurpose Exposes receipt retention without implying that a missing receipt proves rollback. @aiUsage Recover expired or unknown via durable identity, otherwise require reconciliation. */
export type ReceiptLookup<T> =
  | { readonly status: "found"; readonly receipt: MutationReceipt<T>; readonly retainUntil: IsoDateTime }
  | { readonly status: "expired"; readonly expiredAt: IsoDateTime }
  | { readonly status: "unknown" };
/** @aiPurpose Distinguishes committed/replayed writes from definite rejection and unknown outcome. @aiUsage Rejected proves no new commit by this attempt; ambiguous provider commit failures stay unknown. Receipt unknown or expiry never proves rollback. */
export type CommitOutcome<T> =
  | { readonly status: "committed" | "replayed"; readonly receipt: MutationReceipt<T>; readonly retainUntil: IsoDateTime }
  | { readonly status: "rejected"; readonly error: OperationError }
  | { readonly status: "unknown"; readonly key: MutationKey; readonly reason: string };
/** @aiPurpose Defines the current fixed-list filters needed by ProjectClient. @aiUsage A continuation must retain identical filter semantics and project/actor scope. */
export type AnnotationFilter = { readonly resourceId?: ResourceId; readonly reviewId?: ReviewId; readonly workflow?: Annotation["workflow"] };
/** @aiPurpose Defines bounded pages of a frozen annotation query. @aiUsage Pin exact versions until expiry or reject snapshot creation; sort by createdAt then annotationId and never silently drop missing history. This snapshot is separate from Packet identity. */
export type AnnotationQueryPage = {
  readonly snapshotId: string; readonly expiresAt: IsoDateTime;
  readonly items: ReadonlyArray<Annotation>; readonly nextCursor: string | null;
};

/** @aiPurpose Requests a project-scoped frozen Review catalogue. @aiUsage Use pageSize 1–1000; continue with the returned snapshotId/nextCursor until null, or restart explicitly after expiry. */
export type ListReviewsQuery = { readonly pageSize: number; readonly page?: { readonly snapshotId: string; readonly cursor: string } };
/** @aiPurpose Requests actual Packet metadata with an optional exact Review filter. @aiUsage Omit reviewId to include all project Packets, including those without a Review or already expired; retain the same filter on continuation. */
export type ListPacketsQuery = ListReviewsQuery & { readonly reviewId?: ReviewId };
/** @aiPurpose Returns a bounded page of authoritative Review versions frozen at query creation. @aiUsage Sort ascending by createdAt then reviewId; later changes never replace pinned values. Snapshot creation rejects over 10000 matches rather than truncating. */
export type ReviewQueryPage = { readonly snapshotId: string; readonly expiresAt: IsoDateTime; readonly items: ReadonlyArray<Review>; readonly nextCursor: string | null };
/** @aiPurpose Returns frozen Packet metadata without loading Packet items. @aiUsage Sort ascending by createdAt then packetId; Packet.expiresAt is independent of query expiry and discovery grants no read access. Snapshot creation rejects over 10000 matches rather than truncating. */
export type PacketQueryPage = { readonly snapshotId: string; readonly expiresAt: IsoDateTime; readonly items: ReadonlyArray<Packet>; readonly nextCursor: string | null };

/** @aiPurpose Holds the explicit first-use project, active source and empty draft Review plan. @aiUsage Persist this complete plan before dispatch; parseContract validates its initial values, not existence or permission. */
export type ProjectInitialization = {
  readonly project: Project;
  readonly source: SourceConnection;
  readonly review: Review;
};
/** @aiPurpose Binds an initialization plan to its original project-scoped command identity. @aiUsage Reuse the full input on recovery; changing IDs, time or configuration changes the semantic request. */
export type InitializeProjectInput = {
  readonly key: MutationKey & { readonly operation: "initializeProject" };
  readonly initialization: ProjectInitialization;
};
/** @aiPurpose Defines one metadata consistency boundary for Core application decisions. @aiUsage Callback uses only the view and pure Core; receipt replay precedes callback/CAS, and callback output must be JSON serializable and runtime-validated. All reads, absences and claims participate in commit arbitration; callbacks may rerun and have no external side effects. */
export interface MetadataRepository {
  /** @aiPurpose Atomically creates the explicit project/source/Review tuple and ordinary receipt. @aiUsage Validate input/access first; requestSignature is canonicalJson(initialization), without a wrapper and with key compared separately. Replay a matching receipt before absent checks; otherwise require all three absent, commit all or none, and preserve unknown on ambiguous commit. */
  initializeProject(input: InitializeProjectInput): Promise<CommitOutcome<ProjectInitialization>>;
  /** @aiPurpose Reads one existing project's consistent view. @aiUsage Missing projects return not-found; this call never initializes a project. */
  read<T>(projectId: ProjectId, reader: (view: MetadataReadView) => Promise<ApplicationResult<T>>): Promise<ApplicationResult<T>>;
  mutate<T>(input: { readonly key: MutationKey; readonly request: JsonValue }, decide: (view: MetadataReadView) => Promise<ApplicationResult<{ readonly writes: MetadataWrites; readonly value: T }>>): Promise<CommitOutcome<T>>;
  listAnnotations(input: {
    readonly projectId: ProjectId; readonly actor: ActorRef; readonly filter: AnnotationFilter; readonly pageSize: number;
    readonly page?: { readonly snapshotId: string; readonly cursor: string };
  }): Promise<ApplicationResult<AnnotationQueryPage>>;
  /** @aiPurpose Discovers stored Review versions in a fixed durable query. @aiUsage Bind continuations to query kind, project and complete actor; preserve cursor, expiry and provider failures. */
  listReviews(input: ListReviewsQuery & { readonly projectId: ProjectId; readonly actor: ActorRef }): Promise<ApplicationResult<ReviewQueryPage>>;
  /** @aiPurpose Discovers immutable Packet metadata through the same snapshot protocol. @aiUsage Retain optional Review filtering and expired metadata; never substitute pending intents or annotation membership. */
  listPackets(input: ListPacketsQuery & { readonly projectId: ProjectId; readonly actor: ActorRef }): Promise<ApplicationResult<PacketQueryPage>>;
  /** @aiPurpose Looks up the original project-scoped receipt, including prospective initialization scope. @aiUsage Lookup creates nothing; unknown, expired or failed lookup never proves rollback or authorizes replacing the plan or IDs. */
  receipt<T>(key: MutationKey): Promise<ApplicationResult<ReceiptLookup<T>>>;
}
