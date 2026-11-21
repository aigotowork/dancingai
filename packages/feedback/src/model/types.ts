import type { ByteDigest } from "./integrity.js";

/**
 * @aiPurpose Supplies immutable, source-independent Core domain types.
 * @aiUsage Import domain values and branded IDs from `src/index.ts`; adapters must map their own DTOs at the boundary.
 */

/** @aiPurpose Prevents identifiers from different domain entities being interchanged. @aiUsage Use the concrete `as*Id` parsers rather than casts at runtime boundaries. */
export type Brand<Value, Name extends string> = Value & { readonly __brand: Name };

/** @aiPurpose Represents JSON that is safe to carry through a Core contract. @aiUsage Use `isJsonValue` before accepting unknown external metadata. */
export type JsonPrimitive = string | number | boolean | null;

/** @aiPurpose Represents a JSON object without vendor-specific values. @aiUsage Use for route state, custom selectors, and structured evidence. */
export type JsonObject = { readonly [key: string]: JsonValue };

/** @aiPurpose Represents any recursively valid JSON value. @aiUsage Use instead of `unknown` when a contract intentionally preserves JSON metadata. */
export type JsonValue = JsonPrimitive | ReadonlyArray<JsonValue> | JsonObject;

/** @aiPurpose Identifies an immutable project. @aiUsage Parse external strings with `asProjectId`. */
export type ProjectId = Brand<string, "ProjectId">;

/** @aiPurpose Identifies a source connection within a project. @aiUsage Parse external strings with `asSourceId`. */
export type SourceId = Brand<string, "SourceId">;

/** @aiPurpose Identifies a logical resource independently of paths or URLs. @aiUsage Parse external strings with `asResourceId`. */
export type ResourceId = Brand<string, "ResourceId">;

/** @aiPurpose Identifies one readable representation of a resource. @aiUsage Parse external strings with `asRevisionId`. */
export type RevisionId = Brand<string, "RevisionId">;

/** @aiPurpose Identifies a captured target. @aiUsage Parse external strings with `asTargetId`. */
export type TargetId = Brand<string, "TargetId">;

/** @aiPurpose Identifies stored evidence. @aiUsage Parse external strings with `asEvidenceId`. */
export type EvidenceId = Brand<string, "EvidenceId">;

/** @aiPurpose Identifies an annotation. @aiUsage Parse external strings with `asAnnotationId`. */
export type AnnotationId = Brand<string, "AnnotationId">;

/** @aiPurpose Identifies an annotation discussion thread. @aiUsage Parse external strings with `asThreadId`. */
export type ThreadId = Brand<string, "ThreadId">;

/** @aiPurpose Identifies a review round. @aiUsage Parse external strings with `asReviewId`. */
export type ReviewId = Brand<string, "ReviewId">;

/** @aiPurpose Identifies an immutable AI or export packet. @aiUsage Parse external strings with `asPacketId`. */
export type PacketId = Brand<string, "PacketId">;

/** @aiPurpose Identifies an actor that authored or accepted a domain fact. @aiUsage Parse external strings with `asActorId`. */
export type ActorId = Brand<string, "ActorId">;

/** @aiPurpose Identifies a thread message. @aiUsage Parse external strings with `asMessageId`. */
export type MessageId = Brand<string, "MessageId">;

/** @aiPurpose Identifies a relation between annotations. @aiUsage Parse external strings with `asRelationId`. */
export type RelationId = Brand<string, "RelationId">;

/** @aiPurpose Identifies one body version. @aiUsage Parse external strings with `asBodyVersionId`. */
export type BodyVersionId = Brand<string, "BodyVersionId">;

/** @aiPurpose Identifies a client mutation for retry-safe writes. @aiUsage Keep the value stable across retries of one logical command. */
export type ClientMutationId = Brand<string, "ClientMutationId">;

/** @aiPurpose Identifies a packet item. @aiUsage Parse external strings with `asItemId`. */
export type ItemId = Brand<string, "ItemId">;

/** @aiPurpose Represents a UTC ISO-8601 instant. @aiUsage Parse timestamps with `asIsoDateTime` at input boundaries. */
export type IsoDateTime = Brand<string, "IsoDateTime">;

/** @aiPurpose Represents a source-independent actor reference. @aiUsage Attach it to authored domain values and audit records. */
export type ActorRef = {
  readonly actorId: ActorId;
  readonly kind: "user" | "agent" | "system";
  readonly displayName?: string;
};

/** @aiPurpose Represents a project member whose permissions are interpreted outside Core. @aiUsage Keep membership snapshots with project reads. */
export type ProjectMember = {
  readonly actor: ActorRef;
  readonly role: string;
};

/** @aiPurpose Identifies a source's capture and resolution capabilities. @aiUsage Sources publish this profile before producing a capture. */
export type SourceProfile = {
  readonly sourceType: string;
  readonly version: string;
  readonly targetKinds: ReadonlyArray<TargetKind>;
  readonly selectorTypes: ReadonlyArray<Selector["type"]>;
  readonly evidenceKinds: ReadonlyArray<EvidenceContent["kind"]>;
  readonly canResolve: boolean;
  readonly canCaptureFullRevision: boolean;
  readonly limits?: {
    readonly maxInlineBytes?: number;
    readonly maxAttachmentBytes?: number;
  };
};

/** @aiPurpose Represents a revocable source-to-project connection. @aiUsage Store source identity and profile without secrets or SDK objects. */
export type SourceConnection = {
  readonly sourceId: SourceId;
  readonly projectId: ProjectId;
  readonly sourceType: string;
  readonly sourceVersion: string;
  readonly label: string;
  readonly externalIdentity: string;
  readonly profile: SourceProfile;
  readonly status: "active" | "revoked" | "offline";
  readonly createdAt: IsoDateTime;
};

/** @aiPurpose Represents the project's stable coordination boundary. @aiUsage Use project IDs to validate every child entity. */
export type Project = {
  readonly projectId: ProjectId;
  readonly name: string;
  readonly description?: string;
  readonly members: ReadonlyArray<ProjectMember>;
  readonly sourceIds: ReadonlyArray<SourceId>;
  readonly resourceIds: ReadonlyArray<ResourceId>;
  readonly createdBy: ActorRef;
  readonly createdAt: IsoDateTime;
};

/** @aiPurpose Describes a resource kind understood by Core. @aiUsage Select the closest kind; custom source detail belongs in aliases or selectors. */
export type ResourceKind = "file" | "web-page" | "image" | "design" | "pdf" | "log" | "other";

/** @aiPurpose Represents a stable resource reference and source aliases. @aiUsage Use it when a target or revision needs resource identity without current location. */
export type ResourceRef = {
  readonly projectId: ProjectId;
  readonly resourceId: ResourceId;
  readonly kind: ResourceKind;
  readonly canonicalKey: string;
  readonly label: string;
  readonly aliases: ReadonlyArray<{ readonly sourceId: SourceId; readonly value: string }>;
};

/** @aiPurpose Represents a resource with lifecycle timestamps. @aiUsage Use `ResourceRef` where timestamps are not needed. */
export type Resource = ResourceRef & {
  readonly createdAt: IsoDateTime;
  readonly updatedAt?: IsoDateTime;
};

/** @aiPurpose References evidence without embedding bytes into revision identity. @aiUsage Use this reference for file content or snapshot pointers. */
export type EvidenceRef = {
  readonly evidenceId: EvidenceId;
  readonly revisionId: RevisionId;
};

/** @aiPurpose Represents a file revision, including unsaved editor content. @aiUsage Set `dirtyState` from the editor buffer, not from disk assumptions. */
export type FileRevision = {
  readonly kind: "file";
  readonly workspaceId: string;
  readonly relativePath: string;
  readonly dirtyState: "clean" | "modified" | "untracked" | "unknown";
  readonly contentRef: EvidenceRef;
};

/** @aiPurpose Represents a Git side or commit for a resource. @aiUsage Keep deleted or renamed paths on the captured side. */
export type GitRevision = {
  readonly kind: "git";
  readonly repository: string;
  readonly base?: string;
  readonly head?: string;
  readonly side?: "base" | "head" | "working-tree" | "index";
  readonly commit?: string;
  readonly path: string;
};

/** @aiPurpose Represents a web page revision and its environment. @aiUsage Keep route state and viewport separate from target selectors. */
export type WebRevision = {
  readonly kind: "web";
  readonly url: string;
  readonly canonicalUrl?: string;
  readonly title?: string;
  readonly loadedAt: IsoDateTime;
  readonly viewport?: Viewport;
  readonly routeState?: JsonObject;
  readonly buildId?: string;
};

/** @aiPurpose Represents a revision backed by an immutable snapshot blob. @aiUsage Use when the source cannot expose a richer identity. */
export type SnapshotRevision = {
  readonly kind: "snapshot";
  readonly snapshotRef: EvidenceRef;
  readonly mediaType: string;
};

/** @aiPurpose Represents an extension revision while preserving an explicit provider boundary. @aiUsage Put provider-specific fields in JSON attributes. */
export type OtherRevision = {
  readonly kind: "other";
  readonly provider: string;
  readonly externalId?: string;
  readonly attributes: JsonObject;
};

/** @aiPurpose Unifies source-specific revision identities. @aiUsage Pattern-match on `kind` before reading identity fields. */
export type RevisionIdentity = FileRevision | GitRevision | WebRevision | SnapshotRevision | OtherRevision;

/** @aiPurpose Represents one readable or partially readable resource revision. @aiUsage A readable revision does not imply that current target resolution succeeds. */
export type Revision = {
  readonly revisionId: RevisionId;
  readonly resourceId: ResourceId;
  readonly capturedAt: IsoDateTime;
  readonly sourceId: SourceId;
  readonly identity: RevisionIdentity;
  readonly availability: "available" | "partial" | "unavailable";
  readonly gaps: ReadonlyArray<ContextGap>;
  readonly contentDigest?: ByteDigest;
  readonly sizeBytes?: number;
  readonly parentRevisionIds?: ReadonlyArray<RevisionId>;
};

/** @aiPurpose Represents a viewport captured with visual evidence. @aiUsage Keep CSS pixel dimensions and scroll position explicit. */
export type Viewport = {
  readonly width: number;
  readonly height: number;
  readonly devicePixelRatio?: number;
  readonly scrollX?: number;
  readonly scrollY?: number;
};

/**
 * @aiPurpose Defines one-based lines and UTF-16 code-unit columns in the captured text representation.
 * @aiUsage Supply both columns for a start-inclusive/end-exclusive range; omit both for inclusive whole lines. CRLF is one line separator and columns never span it.
 */
export type LineRange = { readonly startLine: number; readonly endLine: number } & (
  | { readonly startColumn: number; readonly endColumn: number }
  | { readonly startColumn?: never; readonly endColumn?: never }
);

/** @aiPurpose Represents a recorded redaction operation. @aiUsage Preserve rule and time so missing content is not mistaken for absence. */
export type Redaction = {
  readonly rule: string;
  readonly appliedAt: IsoDateTime;
  readonly summary?: string;
};

/** @aiPurpose Enumerates target selectors supported by Core. @aiUsage Pair complementary selectors and keep unsupported custom values structured. */
export type Selector =
  | { readonly type: "text-quote"; readonly exact: string; readonly prefix?: string; readonly suffix?: string }
  // Zero-based half-open offsets in the fixed representation; UTF-16 CR and LF each count once.
  | { readonly type: "text-position"; readonly start: number; readonly end: number; readonly unit: "utf16" | "codepoint" }
  | (LineRange & { readonly type: "line-range"; readonly side?: "base" | "head" | "single" })
  | { readonly type: "path"; readonly path: string; readonly commit?: string; readonly side?: "base" | "head" }
  | { readonly type: "diff-hunk"; readonly hunk: string; readonly oldRange?: LineRange; readonly newRange?: LineRange; readonly oldPath?: string; readonly newPath?: string }
  | { readonly type: "dom"; readonly css?: string; readonly xpath?: string; readonly testId?: string; readonly role?: string; readonly textQuote?: string }
  | { readonly type: "rect"; readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly coordinate: "viewport-css-px" | "document-css-px" | "image-px" }
  | { readonly type: "fragment"; readonly value: string; readonly conformsTo?: string }
  | { readonly type: "custom"; readonly provider: string; readonly value: JsonValue };

/** @aiPurpose Enumerates the semantic kinds of a target. @aiUsage Validate source profile support before capture. */
export type TargetKind = "whole-resource" | "text" | "diff" | "element" | "region" | "time-range" | "custom";

/** @aiPurpose Represents the original target and its complementary locators. @aiUsage Never overwrite it after a later resolution attempt. */
export type Target = {
  readonly targetId: TargetId;
  readonly resourceId: ResourceId;
  readonly revisionId: RevisionId;
  readonly kind: TargetKind;
  readonly selectors: ReadonlyArray<Selector>;
  readonly capturedLabel?: string;
  readonly sourceCapabilities: ReadonlyArray<string>;
};

/** @aiPurpose Groups all locator evidence for one complete, explicitly selectable landing point. @aiUsage candidateId is stable only within its Resolution; locator scores alone never prove exact. */
export type ResolutionCandidate = {
  readonly candidateId: string;
  readonly label: string;
  readonly resourceId: ResourceId;
  readonly revisionId: RevisionId;
  readonly locators: ReadonlyArray<Selector>;
  readonly reasons: ReadonlyArray<{ readonly selectorType: Selector["type"]; readonly reason: string; readonly score?: number }>;
};

/** @aiPurpose Identifies an explicit candidate choice within one immutable resolution attempt. @aiUsage Sources must revalidate host lifetime separately before opening or highlighting it. */
export type CandidateSelection = { readonly resolutionId: string; readonly candidateId: string };

/** @aiPurpose Represents one attempt to locate a historical target in an observed revision. @aiUsage Exact/candidate requires one complete candidate; ambiguous requires at least two; failures carry none. */
export type Resolution = {
  readonly resolutionId: string;
  readonly targetId: TargetId;
  readonly requestedRevisionId?: RevisionId;
  readonly resolvedRevisionId?: RevisionId;
  readonly status: "exact" | "candidate" | "ambiguous" | "not-found" | "unsupported" | "not-attempted";
  readonly candidates: ReadonlyArray<ResolutionCandidate>;
  readonly resolvedAt: IsoDateTime;
  readonly resolverSourceId: SourceId;
};

/** @aiPurpose Enumerates evidence roles used to reconstruct a historical target. @aiUsage Select `primary` for the captured subject and other roles for context. */
export type EvidenceRole = "primary" | "context" | "visual" | "environment" | "operation";

/** @aiPurpose Represents evidence content independently of its storage adapter. @aiUsage Blob and external values require an EvidenceStore policy outside Core. */
export type EvidenceContent =
  | { readonly kind: "inline-text"; readonly text: string; readonly start?: number; readonly end?: number }
  | { readonly kind: "blob"; readonly blobRef: string; readonly byteLength: number }
  | { readonly kind: "structured"; readonly value: JsonValue }
  | { readonly kind: "external"; readonly uri: string; readonly expiresAt?: IsoDateTime };

/** @aiPurpose Represents evidence attached to one revision. @aiUsage Mark absent or bounded content explicitly with `completeness`. */
export type Evidence = {
  readonly evidenceId: EvidenceId;
  readonly revisionId: RevisionId;
  readonly role: EvidenceRole;
  readonly mediaType: string;
  readonly redactions?: ReadonlyArray<Redaction>;
  readonly capturedAt: IsoDateTime;
} & (
  | { readonly completeness: "missing"; readonly gap: ContextGap; readonly content?: never; readonly digest?: never; readonly manifest?: never }
  | { readonly completeness: "complete" | "bounded"; readonly content: EvidenceContent; readonly digest?: ByteDigest; readonly gap?: never }
);

/** @aiPurpose Provides historical evidence metadata without silently replacing missing bytes. @aiUsage A read failure never changes this captured completeness or digest. */
export type EvidenceSummary = {
  readonly evidenceId: EvidenceId;
  readonly revisionId: RevisionId;
  readonly role: EvidenceRole;
  readonly mediaType: string;
} & (
  | { readonly completeness: "missing"; readonly gap: ContextGap; readonly digest?: never; readonly manifest?: never }
  | { readonly completeness: "complete" | "bounded"; readonly digest?: ByteDigest; readonly gap?: never }
);

/** @aiPurpose Represents one immutable annotation body version. @aiUsage Increment annotation version when replacing the body; retain prior versions externally. */
export type AnnotationBodyVersion = {
  readonly bodyVersionId: BodyVersionId;
  readonly text: string;
  readonly template?: {
    readonly templateId: string;
    readonly templateVersion: string;
    readonly fields: JsonObject;
  };
  readonly createdAt: IsoDateTime;
  readonly createdBy: ActorRef;
};

/** @aiPurpose Represents the annotation workflow dimension. @aiUsage Persist only the canonical hyphenated literals. */
export type AnnotationWorkflow = "draft" | "submitted" | "in-progress" | "awaiting-verification" | "resolved" | "reopened" | "archived";

/** @aiPurpose Represents target location confidence independently from workflow. @aiUsage Change this value after resolution without auto-resolving the annotation. */
export type LocationStatus = "captured" | "partial" | "stale" | "ambiguous" | "unsupported";

/** @aiPurpose Represents a complete annotation aggregate at one optimistic-concurrency version. @aiUsage Treat target, project and evidence IDs as immutable history. */
export type Annotation = {
  readonly annotationId: AnnotationId;
  readonly projectId: ProjectId;
  readonly reviewId?: ReviewId;
  readonly target: Target;
  readonly body: AnnotationBodyVersion;
  readonly evidenceIds: ReadonlyArray<EvidenceId>;
  readonly threadId: ThreadId;
  readonly labels: ReadonlyArray<string>;
  readonly priority?: "low" | "normal" | "high" | "critical";
  readonly workflow: AnnotationWorkflow;
  readonly locationStatus: LocationStatus;
  readonly createdBy: ActorRef;
  readonly createdAt: IsoDateTime;
  readonly version: number;
  readonly supersedes?: AnnotationId;
};

/** @aiPurpose Represents a thread message without flattening discussion into annotation text. @aiUsage Keep packet/version provenance on processing responses. */
export type Message = {
  readonly messageId: MessageId;
  readonly threadId: ThreadId;
  readonly author: ActorRef;
  readonly kind: "comment" | "ai-response" | "processing-note" | "system";
  readonly text: string;
  readonly evidenceIds?: ReadonlyArray<EvidenceId>;
  readonly createdAt: IsoDateTime;
  readonly inReplyTo?: MessageId;
  readonly basedOn?: ReadonlyArray<{ readonly packetId: PacketId; readonly annotationVersion: number }>;
};

/** @aiPurpose Represents the ordered discussion owned by an annotation. @aiUsage Append messages through a version-checked operation. */
export type Thread = {
  readonly threadId: ThreadId;
  readonly projectId: ProjectId;
  readonly annotationId: AnnotationId;
  readonly messages: ReadonlyArray<Message>;
  readonly version: number;
};

/** @aiPurpose Records one frozen annotation version in a submitted review. @aiUsage Packet creation must copy this snapshot rather than query current annotations. */
export type FrozenAnnotation = {
  readonly annotationId: AnnotationId;
  readonly version: number;
  readonly targetRevisionId: RevisionId;
};

/** @aiPurpose Represents a review round whose members become immutable on submission. @aiUsage Keep draft membership changes local to the draft status. */
export type Review = {
  readonly reviewId: ReviewId;
  readonly projectId: ProjectId;
  readonly title: string;
  readonly status: "draft" | "submitted" | "closed" | "archived";
  readonly annotationIds: ReadonlyArray<AnnotationId>;
  readonly submittedSnapshot?: ReadonlyArray<FrozenAnnotation>;
  readonly submittedAt?: IsoDateTime;
  readonly submittedBy?: ActorRef;
  readonly createdAt: IsoDateTime;
  readonly createdBy: ActorRef;
  readonly version: number;
};

/** @aiPurpose Describes a packet read gap without silently substituting live data. @aiUsage Return gaps to clients alongside readable items. */
export type PacketGap = {
  readonly itemId?: ItemId;
  readonly evidenceIds?: ReadonlyArray<EvidenceId>;
  readonly code: "evidence-unavailable" | "permission-denied" | "annotation-unavailable" | "packet-expired";
  readonly description: string;
  readonly blocking: boolean;
};

/** @aiPurpose Represents an immutable reading snapshot for clients or AI adapters. @aiUsage Read only the packet's item/version range and report gaps explicitly. */
export type Packet = {
  readonly packetId: PacketId;
  readonly projectId: ProjectId;
  readonly reviewId?: ReviewId;
  readonly itemIds: ReadonlyArray<ItemId>;
  readonly createdAt: IsoDateTime;
  readonly expiresAt?: IsoDateTime;
  readonly sourceSnapshot: ReadonlyArray<{ readonly annotationId: AnnotationId; readonly version: number; readonly targetRevisionId: RevisionId }>;
  readonly schemaVersion: string;
  readonly readPolicy: "embedded-evidence" | "on-demand-evidence" | "hybrid";
  readonly gaps?: ReadonlyArray<PacketGap>;
};

/** @aiPurpose Represents one packet item with copied annotation context and evidence summaries. @aiUsage Treat all nested values as the packet's frozen view. */
export type PacketItem = {
  readonly itemId: ItemId;
  readonly annotation: Annotation;
  readonly thread: ReadonlyArray<Message>;
  readonly target: Target;
  readonly evidence: ReadonlyArray<EvidenceSummary>;
  readonly resolution?: Resolution;
};

/** @aiPurpose Represents a user or system acceptance/reopen fact for an annotation. @aiUsage This fact, not an AI reply or locator result, drives workflow resolution. */
export type AnnotationResolutionRecord = {
  readonly resolutionRecordId: string;
  readonly annotationId: AnnotationId;
  readonly outcome: "verified" | "reopened";
  readonly summary: string;
  readonly evidenceIds: ReadonlyArray<EvidenceId>;
  readonly actor: ActorRef;
  readonly createdAt: IsoDateTime;
  readonly authority?: VerificationAuthority;
};

/** @aiPurpose Records the source of an accepted verification decision. @aiUsage Application authorization must verify policy grants before invoking Core. */
export type VerificationAuthority = { readonly kind: "human" } | { readonly kind: "project-policy"; readonly policyId: string; readonly decisionId: string };

/** @aiPurpose Represents an explicit relationship between annotations. @aiUsage Use relations for auxiliary targets instead of copying a second target into an annotation. */
export type AnnotationRelation = {
  readonly relationId: RelationId;
  readonly projectId: ProjectId;
  readonly fromAnnotationId: AnnotationId;
  readonly toAnnotationId: AnnotationId;
  readonly kind: "related" | "duplicates" | "blocks" | "derived-from";
  readonly createdBy: ActorRef;
  readonly createdAt: IsoDateTime;
};

/** @aiPurpose Describes a capture source in a source-agnostic command. @aiUsage Use capability names to validate selectors and evidence before persistence. */
export type SourceContext = {
  readonly sourceId: SourceId;
  readonly sourceType: string;
  readonly sourceVersion: string;
  readonly capabilities: ReadonlyArray<string>;
};

/** @aiPurpose Represents a user-visible context gap discovered during capture. @aiUsage Keep blocking and recoverable gaps distinct for host UI. */
export type ContextGap = {
  readonly code: "full-revision-unavailable" | "screenshot-failed" | "selector-missing" | "external-reference" | "redacted" | "missing-evidence";
  readonly severity: "info" | "warning" | "blocking";
  readonly description: string;
  readonly canContinue: boolean;
};

/** @aiPurpose Represents the input needed to build a draft without generating IDs or reading storage. @aiUsage Call `buildCaptureDraft` after source capture and before an application write. */
export type CaptureInput = {
  readonly draftId: string;
  readonly annotationId: AnnotationId;
  readonly threadId: ThreadId;
  readonly projectId: ProjectId;
  readonly reviewId?: ReviewId;
  readonly target: Target;
  readonly body: AnnotationBodyVersion;
  readonly evidence: ReadonlyArray<Evidence>;
  readonly labels?: ReadonlyArray<string>;
  readonly priority?: Annotation["priority"];
  readonly createdBy: ActorRef;
  readonly createdAt: IsoDateTime;
  readonly source: SourceContext;
  readonly gaps?: ReadonlyArray<ContextGap>;
  readonly warnings?: ReadonlyArray<string>;
  readonly clientMutationId: ClientMutationId;
};

/** @aiPurpose Represents the validated capture aggregate handed to an application or repository port. @aiUsage Persist annotation and evidence as one logical mutation. */
export type CaptureDraft = {
  readonly draftId: string;
  readonly annotation: Annotation;
  readonly evidence: ReadonlyArray<Evidence>;
  readonly gaps: ReadonlyArray<ContextGap>;
  readonly warnings: ReadonlyArray<string>;
  readonly clientMutationId: ClientMutationId;
};

/** @aiPurpose Supplies the immutable values required to freeze a review. @aiUsage Preserve original annotation versions and expected review version when decoding historical plans. */
export type SubmitReviewInput = {
  readonly review: Review;
  readonly annotations: ReadonlyArray<Annotation>;
  readonly clientMutationId: ClientMutationId;
  readonly expectedVersion: number;
  readonly submittedBy: ActorRef;
  readonly submittedAt: IsoDateTime;
};

/** @aiPurpose Supplies the immutable values required to build a Packet. @aiUsage Build packets from a submitted review and its captured threads/evidence summaries. */
export type CreatePacketInput = {
  readonly packetId: PacketId;
  readonly review: Review;
  readonly annotations: ReadonlyArray<Annotation>;
  readonly threads: ReadonlyArray<Thread>;
  readonly evidence: ReadonlyMap<EvidenceId, EvidenceSummary>;
  /** Required to validate auxiliary evidence from another revision; absent historical metadata becomes a Packet gap. */
  readonly evidenceContext?: Pick<ValidationContext, "resources" | "revisions">;
  readonly createdAt: IsoDateTime;
  readonly expiresAt?: IsoDateTime;
  readonly schemaVersion: string;
  readonly readPolicy: Packet["readPolicy"];
  readonly clientMutationId: ClientMutationId;
  readonly gaps?: ReadonlyArray<PacketGap>;
};

/** @aiPurpose Identifies an operation's retry and optimistic-concurrency contract. @aiUsage Carry the same mutation ID over transient retries and pass expectedVersion for updates. */
export type MutationOptions = {
  readonly clientMutationId: ClientMutationId;
  readonly expectedVersion?: number;
};

/** @aiPurpose Enumerates errors that Core can determine without transport or storage. @aiUsage Map these stable codes to transport-specific errors in another module. */
export type DomainErrorCode = "validation" | "version-conflict" | "invalid-transition" | "idempotency-conflict" | "evidence-gap" | "not-found" | "permission-denied" | "unsupported" | "packet-expired";

/** @aiPurpose Describes a deterministic domain failure and whether retrying unchanged input can help. @aiUsage Preserve details for callers instead of throwing vendor errors. */
export type DomainError = {
  readonly code: DomainErrorCode;
  readonly message: string;
  readonly retryable: boolean;
  readonly details?: JsonValue;
};

/** @aiPurpose Represents a successful or rejected pure Core operation. @aiUsage Branch on `ok` before reading `value` or `error`. */
export type DomainResult<Value> = { readonly ok: true; readonly value: Value } | { readonly ok: false; readonly error: DomainError };

/** @aiPurpose Provides the graph context needed to validate project and revision ownership. @aiUsage Construct maps from authoritative reads; Core never queries storage itself. */
export type ValidationContext = {
  readonly project?: Project;
  readonly resources: ReadonlyMap<ResourceId, ResourceRef>;
  readonly revisions: ReadonlyMap<RevisionId, Revision>;
  readonly evidence: ReadonlyMap<EvidenceId, Evidence>;
};
/** @aiPurpose Carries the post-submit aggregate write set for one application transaction. @aiUsage Atomically persist review, changed annotation versions and mutation receipt. */
export type SubmittedReview = { readonly review: Review; readonly annotations: ReadonlyArray<Annotation> };

/** @aiPurpose Fixes packet membership even when individual historical items are unavailable. @aiUsage Read ordered itemIds and gaps together; never fill gaps with current annotations. */
export type PacketBundle = { readonly packet: Packet; readonly items: ReadonlyArray<PacketItem> };

/** @aiPurpose Exposes evidence read availability without rewriting capture-time metadata. @aiUsage Storage returns an explicit result for each requested evidence reference. */
export type EvidenceReadResult =
  | { readonly status: "available"; readonly ref: EvidenceRef; readonly content: EvidenceContent }
  | { readonly status: "unavailable" | "forbidden"; readonly ref: EvidenceRef; readonly description: string };
