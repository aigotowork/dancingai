/** @aiPurpose Defines the shared local lifecycle and bounded JSON boundary for optional page identity. */
import type { SourceResult } from '../../src/index.js';

/** @aiPurpose Identifies the page descriptor protocol. @aiUsage Treat this as observation metadata, never authorization. */
export const WEB_IDENTITY_PROTOCOL = 'icomment.web-identity';
/** @aiPurpose Versions the descriptor independently of the desktop SDK. @aiUsage Reject unsupported versions without inventing identity. */
export const WEB_IDENTITY_SCHEMA_VERSION = 1;
/** @aiPurpose Names the document-element attribute owned by the page publisher. @aiUsage Preserve unrelated page attributes. */
export const WEB_IDENTITY_ROOT_ATTRIBUTE = 'data-icomment-web-root';
/** @aiPurpose Names an identified element's published descriptor. @aiUsage Read only in an independently verified host context. */
export const WEB_IDENTITY_NODE_ATTRIBUTE = 'data-icomment-web-node';

/** @aiPurpose Carries optional build-bound source context. @aiUsage Validate a repository-relative path and positive safe-integer positions. */
export type WebSourceRef = {
  readonly buildId: string;
  readonly path: string;
  readonly line?: number;
  readonly column?: number;
};

/** @aiPurpose Registers one document's developer-supplied build context. @aiUsage Use nonempty strings and dispose before changing parameters. */
export type WebRegistrationInput = { readonly buildId: string; readonly projectKey?: string };

/** @aiPurpose Supplies one mounted element's logical identity. @aiUsage Duplicate stable IDs remain separate mounted instances. */
export type WebElementIdentityInput = {
  readonly stableId: string;
  readonly component: string;
  readonly sourceRef?: WebSourceRef;
};

/** @aiPurpose Serializes the current registration and publication state. @aiUsage Positive safe-integer generation and revision must match both root reads. */
export type WebRootDescriptor = {
  readonly protocol: typeof WEB_IDENTITY_PROTOCOL;
  readonly schemaVersion: typeof WEB_IDENTITY_SCHEMA_VERSION;
  readonly registrationKey: string;
  readonly generation: number;
  readonly publicationRevision: number;
  readonly state: 'updating' | 'ready';
  readonly buildId: string;
  readonly projectKey?: string;
};

/** @aiPurpose Serializes one mounted instance without DOM or domain handles. @aiUsage Match registration and generation before consuming identity hints. */
export type WebNodeDescriptor = WebElementIdentityInput & {
  readonly registrationKey: string;
  readonly generation: number;
  readonly instanceKey: string;
};

/** @aiPurpose Owns one document-local registration and its child identities. @aiUsage Same inputs are idempotent; disposal invalidates every old child and publication hook. */
export interface WebRegistrationHandle {
  readonly document: Document;
  readonly registrationKey: string;
  readonly generation: number;
  readonly buildId: string;
  readonly projectKey?: string;
  identifyElement(element: Element, input: WebElementIdentityInput): SourceResult<WebElementIdentityHandle>;
  isCurrent(): boolean;
  /** Subscribe to this lifetime only; an already-disposed handle invokes the listener immediately. Returns an unsubscribe function. */
  onDispose(listener: () => void): () => void;
  dispose(): void;
}

/** @aiPurpose Retains an opaque local node and its immutable instance identity. @aiUsage isCurrent rechecks registration, ownership and connection; dispose never touches a replacement. */
export interface WebElementIdentityHandle {
  readonly element: Element;
  readonly registration: WebRegistrationHandle;
  readonly identity: WebNodeDescriptor;
  isCurrent(): boolean;
  /** Uses the same immediate-on-disposed, unsubscribe and repeatable-dispose semantics as the parent handle. */
  onDispose(listener: () => void): () => void;
  dispose(): void;
}

/** @aiPurpose Describes C01's registration callable without claiming an implementation exists. @aiUsage Implement register with this signature in the identity leaf. */
export type RegisterWebIdentity = (document: Document, input: WebRegistrationInput) => SourceResult<WebRegistrationHandle>;

/** @aiPurpose Bounds unknown JSON before parsing or candidate traversal. @aiUsage Supply finite positive safe integers; total bytes include both root reads and considered node strings. */
export type WebDescriptorPolicy = {
  readonly maxRootBytes: number;
  readonly maxNodeBytes: number;
  readonly maxCandidates: number;
  readonly maxTotalBytes: number;
};

/** @aiPurpose Represents one host-sampled root/node/root observation. @aiUsage Preserve caller truncation; null is missing identity, not an empty descriptor. */
export type WebDescriptorSnapshotInput = {
  readonly rootBefore: string | null;
  readonly nodes: ReadonlyArray<string | null>;
  readonly rootAfter: string | null;
  readonly truncated?: boolean;
};

/** @aiPurpose Explains omitted optional context or incomplete observations. @aiUsage nodeIndex refers to the supplied snapshot array. */
export type WebIdentityWarning = {
  readonly code: 'source-ref-omitted' | 'unknown-field-ignored' | 'truncated';
  readonly message: string;
  readonly nodeIndex?: number;
};

/** @aiPurpose Keeps usable identity, incompleteness and unavailable enhancement explicit. @aiUsage Never infer uniqueness from incomplete candidates or trust page JSON as canonical identity. */
export type WebIdentityReadResult =
  | { readonly status: 'available'; readonly root: WebRootDescriptor; readonly nodes: ReadonlyArray<WebNodeDescriptor>; readonly completeness: 'complete' | 'incomplete'; readonly warnings: ReadonlyArray<WebIdentityWarning> }
  | { readonly status: 'unavailable'; readonly reason: 'missing-sdk' | 'unsupported-protocol' | 'invalid-input' | 'budget-exceeded' | 'context-changed'; readonly warnings: ReadonlyArray<WebIdentityWarning> };

/** @aiPurpose Defines the independent C02 pure codec boundary. @aiUsage Implement decodeWebIdentitySnapshot without DOM, Client, network or publisher dependencies. */
export type DecodeWebIdentitySnapshot = (input: WebDescriptorSnapshotInput, policy: WebDescriptorPolicy) => WebIdentityReadResult;

/** @aiPurpose Owns one registration's bounded root/node publication. @aiUsage Publish only current same-registration handles; updating/ready and revision changes bracket writes. */
export interface WebIdentityPublisher {
  publish(handles: ReadonlyArray<WebElementIdentityHandle>): SourceResult<void>;
  dispose(): void;
}

/** @aiPurpose Defines C02's later DOM publisher integration with C01. @aiUsage Dispose hooks remove only still-owned attributes and reject late old-generation work. */
export type CreateWebIdentityPublisher = (registration: WebRegistrationHandle, policy: WebDescriptorPolicy) => SourceResult<WebIdentityPublisher>;
