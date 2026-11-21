/** @aiPurpose Exposes portable source capture and navigation contracts without host or persistence ownership. */
import type * as Core from '@dancingai/feedback/history-model';
import type { CaptureGraph, EvidenceFact, ResourceHint, RevisionFact, ByteRepresentation } from '@dancingai/feedback/clients';

/** @aiPurpose Versions the Sources runtime operation contract. @aiUsage Keep distinct from adapter package and Core profile versions. */
export const SOURCE_SDK_CONTRACT_VERSION = '1.1';

/** @aiPurpose States an operation's current host support. @aiUsage Conditional support must name its actual prerequisites. */
export type OperationSupport = { readonly status: 'available' | 'conditional' | 'unsupported'; readonly description: string };

/** @aiPurpose Describes an adapter before any project or source registration. @aiUsage Use the real adapter release version; profile.version is a different contract. */
export type SourceDescriptor = {
  readonly profile: Core.SourceProfile;
  readonly sourceVersion: string;
  readonly sdkContractVersion: string;
  readonly operations: Readonly<Record<'capture' | 'resolve' | 'open', OperationSupport>>;
};

/** @aiPurpose Preserves host failures without inventing application failures. @aiUsage A gap is capture data; cancellation and invalid input are failed operations. */
export type SourceFailure = { readonly code: 'invalid-input' | 'cancelled' | 'context-changed' | 'unavailable' | 'unsupported'; readonly message: string };

/** @aiPurpose Returns either frozen facts or an explicit host failure. @aiUsage Never interpret a failed operation as a saved annotation. */
export type SourceResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: SourceFailure };

/** @aiPurpose Bounds permitted evidence before acquisition is published. @aiUsage Limits count UTF-8 bytes; selection never silently expands to the full document. */
export type CapturePolicy = { readonly context: 'full' | 'selection'; readonly maxInlineBytes: number; readonly maxCaptureBytes: number };

/** @aiPurpose Captures a host selection without project or mutation prerequisites. @aiUsage The adapter freezes host state before asynchronous work. */
export type SourceCaptureRequest<Selection> = { readonly selection: Selection; readonly policy: CapturePolicy; readonly signal?: AbortSignal };

/** @aiPurpose Retains acquired transport bytes separately from evidence metadata. @aiUsage Stage these exact owned bytes; never reacquire the current host content on retry. */
export type CapturedAttachment = { readonly evidenceKey: string; readonly bytes: Uint8Array; readonly manifest: Core.ByteManifest };

/** @aiPurpose Holds a capture-local graph before canonical IDs exist. @aiUsage Facts and owned byte copies are immutable by convention; project binding happens explicitly later. */
export type CaptureFacts = {
  readonly captureId: string;
  readonly capturedAt: Core.IsoDateTime;
  readonly source: Omit<Core.SourceContext, 'sourceId'>;
  readonly resourceHint: Omit<ResourceHint, 'sourceId' | 'knownResourceId'>;
  readonly revisionFacts: ReadonlyArray<RevisionFact>;
  readonly targetFact: CaptureGraph['target'];
  readonly evidenceFacts: ReadonlyArray<EvidenceFact>;
  readonly gaps: ReadonlyArray<Core.ContextGap>;
  readonly textRepresentation?: CaptureGraph['textRepresentation'];
  readonly attachments: ReadonlyArray<CapturedAttachment>;
};

/** @aiPurpose Requests a new observation without modifying the historical target. @aiUsage Current host context is local observation metadata, never a minted RevisionId. */
export type SourceResolveRequest = {
  readonly target: Core.Target;
  readonly originalRevision: Core.Revision;
  readonly representation: { readonly kind: 'revision'; readonly revision: Core.Revision } | { readonly kind: 'current'; readonly context: Core.JsonObject };
  readonly signal?: AbortSignal;
};

/** @aiPurpose Carries versioned host validity separately from domain identities. @aiUsage Recheck this observation at open time. */
export type HostValidity = { readonly provider: string; readonly version: string; readonly context: Core.JsonObject };

/** @aiPurpose Projects Core candidates onto one capture-local observation. @aiUsage Canonical Open uses application binding; observed-candidate Open retains these local keys. */
export type SourceResolution = {
  readonly observationId: string;
  readonly targetId: Core.TargetId;
  readonly status: Core.Resolution['status'];
  readonly observedAt: Core.IsoDateTime;
  readonly revisionFacts: ReadonlyArray<RevisionFact>;
  readonly candidateFacts: ReadonlyArray<Omit<Core.ResolutionCandidate, 'candidateId' | 'resourceId' | 'revisionId'> & { readonly candidateKey: string; readonly revisionKey: string }>;
  readonly validity: HostValidity;
};

/** @aiPurpose Correlates an application Resolution with its host observation. @aiUsage Validate all bindings before opening an explicit candidate. */
export type ObservationBinding = {
  readonly observationId: string;
  readonly resolutionId: string;
  readonly revisionBindings: ReadonlyArray<{ readonly revisionKey: string; readonly revisionId: Core.RevisionId }>;
  readonly candidateBindings: ReadonlyArray<{ readonly candidateKey: string; readonly candidateId: string }>;
};

/** @aiPurpose Selects one fact from one original host observation. @aiUsage These local keys are never canonical candidate or revision IDs. */
export type ObservedCandidateSelection = { readonly observationId: string; readonly candidateKey: string };

/** @aiPurpose Opens an observed current landing without creating a canonical graph. @aiUsage The host must retain the original observation, verify association and recheck lifetime before navigation. */
export type ObservedCandidateOpenRequest = {
  readonly intent: 'observed-candidate';
  readonly target: Core.Target;
  readonly originalRevision: Core.Revision;
  readonly observation: SourceResolution;
  readonly selection: ObservedCandidateSelection;
  readonly signal?: AbortSignal;
};

/** @aiPurpose Returns the selected existing local facts without allocating or rewriting identities. @aiUsage Structural selection does not establish host ownership, current validity or permission to open. */
export type SelectedObservedCandidate = {
  readonly candidate: SourceResolution['candidateFacts'][number];
  readonly revision: RevisionFact;
};

/** @aiPurpose Distinguishes canonical historical/current navigation from local observed-candidate navigation. @aiUsage Narrow intent before reading revision/originalRevision; preserve the canonical candidate binding and never silently fall back. */
export type SourceOpenRequest = ObservedCandidateOpenRequest | ({ readonly target: Core.Target; readonly revision: Core.Revision; readonly signal?: AbortSignal } & (
  | { readonly intent: 'historical' | 'current-resource' }
  | { readonly intent: 'candidate'; readonly resolution: Core.Resolution; readonly selection: Core.CandidateSelection; readonly observationBinding: ObservationBinding; readonly validity: HostValidity }
));

/** @aiPurpose Reports actual presentation without claiming target resolution. @aiUsage Unsupported and unavailable operations must remain visible. */
export type SourceOpenOutcome = {
  readonly status: 'opened' | 'presented' | 'unsupported' | 'unavailable' | 'selection-expired';
  readonly description: string;
  readonly representation?: 'historical' | 'current';
  readonly scope?: 'full' | 'fragment';
  readonly targetLocated?: boolean;
};

/** @aiPurpose Defines the four project-independent host operations. @aiUsage Factories bind host-specific selection types; no host object enters Client DTOs. */
export interface SourceAdapter<Selection> {
  profile(): Promise<SourceDescriptor>;
  capture(request: SourceCaptureRequest<Selection>): Promise<SourceResult<CaptureFacts>>;
  resolve(request: SourceResolveRequest): Promise<SourceResult<SourceResolution>>;
  open(request: SourceOpenRequest): Promise<SourceResult<SourceOpenOutcome>>;
}

/** @aiPurpose Represents an explicit whole-document action or UTF-16 range. @aiUsage Reversed endpoints normalize; empty ranges require a separate whole-document action. */
export type FrozenTextSelection = { readonly kind: 'range'; readonly anchor: number; readonly active: number } | { readonly kind: 'whole' };

/** @aiPurpose Describes already-permitted frozen text and observed identity. @aiUsage Redact before calling, remap selection to permitted text, and preserve redaction provenance. */
export type FrozenTextInput = {
  readonly descriptor: SourceDescriptor;
  readonly captureId: string;
  readonly capturedAt: Core.IsoDateTime;
  readonly text: string;
  readonly mediaType: string;
  readonly resourceHint: CaptureFacts['resourceHint'];
  readonly identity: Omit<Core.FileRevision, 'contentRef'> | Omit<Core.SnapshotRevision, 'snapshotRef'>;
  readonly selection: FrozenTextSelection;
  readonly policy: CapturePolicy;
  readonly redactions?: ReadonlyArray<Core.Redaction>;
  readonly gaps?: ReadonlyArray<Core.ContextGap>;
  readonly signal?: AbortSignal;
};

/** @aiPurpose Binds capture facts to an explicitly selected application source. @aiUsage Known resource identity is supplied by the application, never inferred from a path. */
export type SourceBinding = { readonly sourceId: Core.SourceId; readonly knownResourceId?: Core.ResourceId };

/** @aiPurpose Exposes pure text selection and explicit Client graph binding. @aiUsage Inject a byte hasher or use the Node subpath for desktop/CLI capture. */
export { captureFrozenText, bindCaptureFacts, toClientByteRepresentation, inspectText } from './text.js';

/** @aiPurpose Exposes canonical projected values without defining parallel domain schemas. @aiUsage Import the Core/Clients packages for full canonical declarations. */
export type { ByteRepresentation, EvidenceFact, RevisionFact };

/** @aiPurpose Exposes portable D-024 observation validation and explicit selection. @aiUsage Recheck the host-held observation and chosen landing immediately before opening. */
export { selectObservedCandidate } from './observation.js';
