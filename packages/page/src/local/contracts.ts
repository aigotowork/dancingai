/** @aiPurpose Describe the local Page lifetime without a Runtime, transport or service prerequisite. */
import type {
  ContextCapture,
  ContextComposer,
  ContextComposerPersistence,
} from "../feedback-ui/context-composer/index.js";
import type { IdeaPersistence } from "../feedback-ui/ideas/index.js";
import type { InspectionFeedbackServiceOptions, InspectionServiceState } from "../service-feedback/local/contracts.js";
import type { PageEditorPresentation } from "../feedback-session/presentation.js";
export type { PageEditorPresentation } from "../feedback-session/presentation.js";
export type {
  InspectionFeedbackServiceOptions,
  InspectionServiceState,
} from "../service-feedback/local/contracts.js";

/** @aiPurpose Borrow the original local editor for an explicit enhancement. @aiUsage Never replace its persistence or infer service authority from the Document. */
export interface InspectionPageEnhancementHost {
  readonly document: Document;
  readonly container: HTMLElement;
  readonly signal: AbortSignal;
  /** Resolves the shared Document's original editor; absent when another host owns it. */
  editor(): Promise<ContextComposer | null>;
  /** After editor() succeeds, lend only its original DOM/callback presentation to a full Page. */
  editorPresentation(): PageEditorPresentation | null;
  addLocalCapture(capture: ContextCapture): Promise<boolean>;
  report(message: string): void;
  /** Hide local controls and activate the borrowed editor presentation until release. */
  takePresentation(): () => void;
  /** End this visible activation, releasing its picker/presentation; retained effects stay owner-held. */
  close(): void;
  showLocal(): void;
}

/** @aiPurpose Offer a user-activated, independently loaded capability. @aiUsage Import heavy modules inside open; disposal must release only resources this enhancement acquired. */
export interface InspectionPageEnhancement {
  readonly id: string;
  readonly label: string;
  open(host: InspectionPageEnhancementHost): void | (() => void) | Promise<void | (() => void)>;
}

/** @aiPurpose Configure the local owner with the shared DancingAI presentation. @aiUsage First active Document mount owns persistence; repeated mounts borrow it and cannot replace these resources. */
export interface MountLocalInspectionPageOptions {
  /** Disable opportunistic read-only React observation when only HTML is wanted. */
  readonly react?: false;
  readonly frames?: false | import('../frames/protocol.js').InspectionFrameOptions;
  readonly document?: Document;
  readonly parent?: HTMLElement;
  /** Open the existing Ideas editor. Otherwise the shared ring reveals the toolbar; picking is always an explicit separate action. */
  readonly initiallyOpen?: boolean;
  readonly persistence?: ContextComposerPersistence;
  readonly ideas?: IdeaPersistence;
  readonly enhancements?: readonly InspectionPageEnhancement[];
  /** Omit for one bounded same-origin location attempt. false starts without service discovery/import; only explicit connectService enables it. */
  readonly service?: false | InspectionFeedbackServiceOptions;
}

/** @aiPurpose Lease the one local Page in a Document. @aiUsage ready means the shared presentation has committed and can accept commands, independently of editor restoration or any remote readiness. */
export interface LocalInspectionPageMount {
  readonly element: HTMLElement;
  readonly ready: Promise<void>;
  open(): void;
  suspend(): void;
  /** Explicitly picks an HTML target; no automatic whole-tree or visual capture. */
  pick(): void;
  addLocalCapture(capture: ContextCapture): Promise<boolean>;
  addEnhancement(enhancement: InspectionPageEnhancement): () => void;
  /** Explicit bounded re-location after login or a host configuration change; never resubmits.
   * An unresolved request pins its original destination/actor. An idle identity change
   * requires a fresh admitted space; local ideas are independent of that selection. */
  refreshService(): Promise<void>;
  /** Explicitly enable or change HTTP feedback without replacing the local editor or observation.
   * Rejects destination changes while an original request is unresolved. Never submits. */
  connectService(endpoint: string): Promise<InspectionServiceState>;
  /** Host logout/withdrawal: cancel actual HTTP work and retain original drafts/unknown attempts.
   * The host separately invalidates its real session. Cancellation or a not-found
   * original lookup does not authorize replay or acknowledgement of an unknown attempt.
   * Delivered pagehide withdraws the same HTTP lifetime before ending a non-persisted
   * Document owner. Cancellation does not undo a remote commit; a new Document
   * recovers the original unresolved journal, never the old live HTML identities. */
  disconnectService(): void;
  /** Idempotently release this lease; the last lease disposes only Page resources. */
  dispose(): void;
}
