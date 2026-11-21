import type * as C from "../model/index.js";

/** @aiPurpose Preserves a durable external record identity independently of command retries. @aiUsage Product owns fingerprint/conflict policy; Storage must enforce scoped uniqueness. */
export type ExternalRecordKey = C.ExternalRecordKey;

/** @aiPurpose Carries permitted identity observations without path-based merging. @aiUsage Redacted or query-truncated hints require Product matching or explicit choice. */
export type ResourceHint = Pick<C.ResourceRef, "kind" | "label"> & {
  readonly sourceId: C.SourceId;
  readonly knownResourceId?: C.ResourceId;
  readonly addresses: ReadonlyArray<{ readonly value: string; readonly kind: "path" | "url" | "external"; readonly redactions: ReadonlyArray<C.Redaction> }>;
  readonly stableSourceIdentity?: string;
};

/** @aiPurpose Carries the exact Product policy scope of one verified alias claim. @aiUsage Storage treats this key as opaque and does not normalize paths or URLs. */
export type AliasClaimKey = C.AliasKey;

/** @aiPurpose Compares a specific alias binding instead of a nonexistent Resource version. @aiUsage Use absent for a new alias and bound for an observed owner/version. */
export type AliasPrecondition = Pick<C.AliasChange, "key" | "expected">;

/** @aiPurpose Exposes Product-owned identity matching outcomes. @aiUsage Only matched is an unambiguous suggestion; submit still revalidates it. */
export type ResourceMatch =
  | { readonly status: "matched"; readonly resource: C.ResourceRef; readonly basis: C.JsonObject; readonly binding?: { readonly key: AliasClaimKey; readonly version: number } }
  | { readonly status: "unmatched" }
  | { readonly status: "insufficient"; readonly reason: string }
  | { readonly status: "ambiguous" | "conflict"; readonly candidates: ReadonlyArray<C.ResourceRef>; readonly reason: string };

/** @aiPurpose Expresses an explicit application identity choice. @aiUsage When an alias motivated the choice, carry its exact key/version; an explicit resourceId alone asserts no alias claim. */
export type ResourceChoice = { readonly kind: "existing"; readonly resourceId: C.ResourceId; readonly binding?: { readonly key: AliasClaimKey; readonly version: number } } | { readonly kind: "create-new" };

/** @aiPurpose Maps the canonical Core byte manifest to the Client wire envelope. @aiUsage Representation/length derive from Core; parse algorithm/value with public asByteDigest and retain normalization/redaction provenance. */
export type ByteRepresentation = Omit<C.ByteManifest, "digest" | "mediaType"> & {
  readonly digest: { readonly algorithm: "sha256"; readonly value: string };
  readonly normalization: { readonly kind: "none" } | { readonly kind: "recorded"; readonly description: string };
  readonly redactions: ReadonlyArray<C.Redaction>;
};

/** @aiPurpose Replaces canonical revision references with capture-local references. @aiUsage Preserve base/head identities and resolve every evidenceKey inside the submitted graph. */
export type RevisionFact = Omit<C.Revision, "revisionId" | "resourceId" | "sourceId" | "identity" | "parentRevisionIds"> & {
  readonly revisionKey: string;
  readonly parentRevisionKeys?: ReadonlyArray<string>;
  readonly identity:
    | Exclude<C.RevisionIdentity, C.FileRevision | C.SnapshotRevision>
    | (Omit<C.FileRevision, "contentRef"> & { readonly contentEvidenceKey: string })
    | (Omit<C.SnapshotRevision, "snapshotRef"> & { readonly snapshotEvidenceKey: string });
};

/** @aiPurpose Separates captured absence from acquired bytes awaiting upload. @aiUsage Only a verified stage receipt can later become a permanent blob reference. */
export type EvidenceFact = Pick<C.Evidence, "role" | "mediaType" | "capturedAt" | "redactions"> & {
  readonly evidenceKey: string;
  readonly revisionKey: string;
} & (
  | { readonly state: "missing"; readonly gap: C.ContextGap; readonly content?: never; readonly bytes?: never; readonly digest?: never }
  | { readonly state: "inline"; readonly completeness: "complete" | "bounded"; readonly content: Exclude<C.EvidenceContent, { readonly kind: "blob" }>; readonly digest?: C.ByteDigest }
  | { readonly state: "acquired"; readonly completeness: "complete" | "bounded"; readonly bytes: ByteRepresentation; readonly content?: never }
);

/** @aiPurpose Carries source-independent frozen capture facts before canonical IDs exist. @aiUsage Keys are graph-local; all revisions belong to one selected resource and no host objects are accepted. */
export type CaptureGraph = {
  readonly captureId: string;
  readonly source: C.SourceContext;
  readonly resourceHint: ResourceHint;
  readonly revisions: ReadonlyArray<RevisionFact>;
  readonly target: Omit<C.Target, "targetId" | "resourceId" | "revisionId"> & { readonly revisionKey: string };
  readonly evidence: ReadonlyArray<EvidenceFact>;
  readonly gaps: ReadonlyArray<C.ContextGap>;
  readonly textRepresentation?: { readonly evidenceKey: string; readonly unit: "utf16" | "codepoint"; readonly description: string };
};

/** @aiPurpose Scopes an attachment retry to its original capture command. @aiUsage Map directly to Storage mutation plus attachmentKey; never use a host handle as durable identity. */
export type AttachmentStageKey = Omit<C.AttachmentKey, "mutation"> & { readonly mutation: Omit<C.MutationKey, "operation"> & { readonly operation: "submitCapture" } };

/** @aiPurpose Proves a scoped byte stage has been verified by its provider. @aiUsage Do not mint receipts in Sources or treat their IDs as permanent Core EvidenceRefs. */
export type AttachmentStageReceipt = Pick<C.ReadyAttachment, "stageId" | "manifest" | "expiresAt"> & {
  readonly stageKey: AttachmentStageKey;
  readonly projectId: C.ProjectId; readonly captureId: string; readonly evidenceKey: string;
};

/** @aiPurpose Exposes attachment upload recovery without claiming an annotation was committed. @aiUsage Bound returns authoritative evidence references; expired/unavailable never mutate capture completeness. */
export type AttachmentStageState =
  | { readonly status: "uploading"; readonly stageKey: AttachmentStageKey; readonly expiresAt: C.IsoDateTime }
  | { readonly status: "staged"; readonly receipt: AttachmentStageReceipt }
  | { readonly status: "bound"; readonly receipt: AttachmentStageReceipt; readonly ref: C.EvidenceRef }
  | { readonly status: "expired" | "unavailable"; readonly stageKey: AttachmentStageKey; readonly reason: string };

/** @aiPurpose Preserves upstream facts required for authoritative external-import/1 projection. @aiUsage Product validates profile/mapping allowlists; every graph key needs a timestamp or explicit null, never an import-clock fallback. */
export type ExternalImportFacts = {
  readonly key: ExternalRecordKey;
  readonly signatureProfile: "external-import/1";
  readonly mappingVersion: string;
  readonly provenance: C.JsonObject;
  readonly resourceIdentity: C.JsonObject;
  readonly upstreamCaptureTimes: {
    readonly revisions: Readonly<Record<string, C.IsoDateTime | null>>;
    readonly evidence: Readonly<Record<string, C.IsoDateTime | null>>;
  };
};

/** @aiPurpose Supplies one authoritative capture command with immutable source facts. @aiUsage Stage every acquired attachment first; no canonical blob reference may be fabricated by the caller. */
export type SubmitCapture = {
  readonly graph: CaptureGraph;
  readonly resourceChoice: ResourceChoice;
  readonly body: Pick<C.AnnotationBodyVersion, "text" | "template">;
  readonly reviewId?: C.ReviewId;
  readonly labels?: ReadonlyArray<string>;
  readonly priority?: C.Annotation["priority"];
  readonly stages: ReadonlyArray<AttachmentStageReceipt>;
  readonly acceptedMissingEvidenceKeys: ReadonlyArray<string>;
  readonly acceptedGaps: ReadonlyArray<C.ContextGap>;
  readonly external?: ExternalImportFacts;
};

/** @aiPurpose Returns application-normalized graph identities only after authoritative commit. @aiUsage Persist local-to-canonical bindings with the receipt; retain each evidence's actual revision. */
export type CanonicalCapture = {
  readonly resource: C.Resource;
  readonly revisions: ReadonlyArray<C.Revision>;
  readonly draft: C.CaptureDraft;
  readonly revisionBindings: ReadonlyArray<{ readonly revisionKey: string; readonly revisionId: C.RevisionId }>;
  readonly evidenceBindings: ReadonlyArray<{ readonly evidenceKey: string; readonly ref: C.EvidenceRef; readonly stageId?: string }>;
};

/** @aiPurpose Reports a newly created capture or a durable external identity reuse. @aiUsage Reused identifies the original import; read current annotation separately when needed. */
export type CaptureSubmission = { readonly disposition: "created" | "reused"; readonly capture: CanonicalCapture; readonly gaps: ReadonlyArray<C.ContextGap> };

/** @aiPurpose Exposes the durable external binding after transient receipts expire. @aiUsage Product compares versioned semantic fingerprints before reusing or proposing an explicit update. */
export type ExternalRecordLookup =
  | { readonly status: "found"; readonly key: ExternalRecordKey; readonly annotationId: C.AnnotationId; readonly importedVersion: number; readonly state: "active" | "tombstone"; readonly fingerprint: string; readonly signatureVersion: string }
  | { readonly status: "not-found"; readonly key: ExternalRecordKey }
  | { readonly status: "unavailable"; readonly key: ExternalRecordKey; readonly reason: string };
