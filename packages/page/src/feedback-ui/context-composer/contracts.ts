import type {ContextSnapshot, ContextCapture, ContextReference, ContextImportResult, ContextImportStep} from '@dancingai/inspection-contracts/context';
import type {FeedbackSubmissionResult, SourceEvidence} from '@dancingai/api/feedback';
import type {LocalFeedbackConversationResult} from '@dancingai/api/local-feedback';
export type {ContextSnapshot, ComponentContext, ElementContext, ContextCapture} from '@dancingai/inspection-contracts/context';
/** One selected location in a prompt draft; IDs remain stable when other references are removed. */
export type RetainedContextReference = ContextReference & ({readonly readUrl: string; readonly service?: {readonly serverId: string; readonly spaceId: string}} | {readonly service: {readonly serverId: string; readonly spaceId: string}; readonly readUrl?: never});
export type ContextRetainResult = {state: 'saved'; reference: RetainedContextReference; steps: ContextImportStep[]} | Extract<ContextImportResult, {state: 'failed'}>;
export interface PageContextReference {
  readonly id: number;
  readonly context: ContextSnapshot;
  readonly structure?: ContextCapture['structure'];
  readonly visual?: ContextCapture['visual'];
  readonly retention?: ContextRetainResult;
}
/** User-supplied bytes, not a DOM or Runtime observation. IDs share the reference marker namespace. */
export interface PromptImage {readonly id: number; readonly source: 'clipboard'; readonly name: string; readonly mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'; readonly base64: string}
export type PromptImageInput = Omit<PromptImage, 'id'>;
/** One local material value. Only explicit Feedback submission uploads original bytes. */
export interface PromptResource {
  readonly id: number;
  readonly source: 'clipboard' | 'file' | 'console';
  readonly name: string;
  readonly mediaType: string;
  readonly base64: string;
  readonly page?: ContextSnapshot['page'];
  readonly feedbackAnchor?: ContextSnapshot['feedbackAnchor'];
  readonly sourceEvidence?: SourceEvidence;
  readonly capturedAt?: string;
  readonly gaps?: readonly string[];
}
export type PromptResourceInput = Omit<PromptResource, 'id'>;
/** One independently handled comment; material marker IDs belong to this comment. */
export interface PromptComment {id: string; body: string; references: PageContextReference[]; images?: PromptImage[]; resources?: PromptResource[]; nextId: number}
/** A local conversation draft plus its current comment editor. Existing single-comment drafts retain their shape. */
export interface PromptContent {title?: string; commentId?: string; body: string; references: PageContextReference[]; images?: PromptImage[]; resources?: PromptResource[]; nextId: number; comments?: PromptComment[]}
export interface PromptDraft extends PromptContent {revision: number}
export type DraftRequest = {operation: 'read-draft'} | {operation: 'write-draft'; expectedRevision: number; content: PromptContent} | {operation: 'new-draft'; expectedRevision: number};
export type DraftReply = {ok: true; draft: PromptDraft} | {ok: false; error: string; conflict?: boolean};
/** Borrowed host persistence; serialize CAS writes and retain unknown outcomes. */
export interface ContextComposerPersistence {request(message: DraftRequest): Promise<DraftReply>}
/** UI projection only; the host retains its original mutation/journal and recovery authority. */
export type CompositionReceipt = FeedbackSubmissionResult | LocalFeedbackConversationResult;
export type CompositionSubmitResult = {state: 'saved'; serverId: string; spaceId: string; conversationIds: string[]; receipt: FeedbackSubmissionResult} | {state: 'saved'; conversationIds: string[]; receipt: LocalFeedbackConversationResult} | {state: 'saved'; serverId: string; spaceId: string; feedbackId: string} | {state: 'saved'; address: string} | {state: 'partial'; serverId: string; spaceId: string; message: string; receipt: FeedbackSubmissionResult} | {state: 'partial'; message: string; receipt: LocalFeedbackConversationResult} | {state: 'failed'; message: string; receipt?: CompositionReceipt} | {state: 'unknown'; message: string; receipt?: CompositionReceipt};
export interface CompositionOriginal {content: PromptContent; contents?: PromptContent[]; result?: CompositionSubmitResult}
export interface ParkedFeedbackHistory {
  list(): Promise<{id: string; title: string; content: PromptContent[]; result: CompositionSubmitResult}[]>;
  lookup(id: string, signal: AbortSignal): Promise<CompositionSubmitResult>;
}
/** Read-only retained messages. Hosts keep source identity and persistence authority. */
export interface CompositionHistory {
  parked?: ParkedFeedbackHistory;
  subscribeScope?(listener: () => void): () => void;
  list(signal: AbortSignal): Promise<{items: {id: string; title: string; preview: string; createdAt?: string}[]; complete: boolean}>;
  read(id: string, signal: AbortSignal): Promise<{text: string; href?: string}>;
}
export interface ContextComposerOptions {
  /** Layout only; inline keeps the same editor and discloses supporting controls. */
  presentation?: "standard" | "inline";
  /** Parent collection saves the local feedback draft and prepares the next one. No service submit. */
  onFinishLocal?: () => Promise<boolean>;
  document: Document;
  /** Presentation vocabulary and shared foundation palette; no change to draft values. */
  noun?: '反馈' | '想法';
  palette?: 'default' | 'sage';
  /** Parent collection owns creation when supplied; the current draft is never reset. */
  onNewDraft?: () => void | Promise<void>;
  /** A containing workspace may provide the single new-record control. Defaults to composer. */
  newDraftControl?: 'composer' | 'host';
  /** Parent collections reload their authoritative library and confirm unsaved edits. */
  onReloadDraft?: () => void | Promise<void>;
  /** Borrowed local metadata region, e.g. the collection's tag editor. */
  metadata?: HTMLElement;
  formatText?: (content: PromptContent, resourcesLinked?: boolean) => string;
  publishMaterials?: import('./handoff.js').MaterialPublisher;
  container?: HTMLElement;
  /** Borrowed visual placement only, ignored by embedded composers. */
  floatingPanel?: import('@dancingai/ui/dom').FloatingPanelDragOptions;
  persistence: ContextComposerPersistence;
  /** A containing feedback workspace owns the single records entry. */
  historyControl?: 'composer' | 'host';
  submission?: {
    history?: CompositionHistory; park?(): Promise<boolean>;
    /** Collection-owned completed consumption guard across editor remounts. */
    consumed?: boolean; onConsumed?(): void;
    /** Durable original request restored by the host; never dispatched here. */
    original?: CompositionOriginal; readOriginal?(): CompositionOriginal | undefined;
    label?: string; available?: () => boolean; subscribe?: (listener: () => void) => () => void;
    /** If absent, an unavailable connection offers the existing local finish action. */
    unavailableMessage?(): string | undefined;
    /** Open a host's recovery controls in response to a user's refused send. */
    onUnavailable?(): void;
    /** A link to the confirmed original record. The editor stays open. */
    savedFeedbackUrl?(result: Extract<CompositionSubmitResult, {state: 'saved'}>): string | undefined;
    submit(content: PromptContent): Promise<CompositionSubmitResult>;
    submitMany?(contents: PromptContent[]): Promise<CompositionSubmitResult>;
    recover?(originalContent: PromptContent): Promise<CompositionSubmitResult>;
  };
  /** Allow the browser reference selector while this original project owner is current. */
  localReferences?: () => (() => boolean) | undefined;
  /** Borrowed host attachment/recovery DOM; never cleared or disposed by this component. */
  footer?: HTMLElement;
  /** Explicit capture only; abort on disposal or another capture. Undefined means cancellation. */
  capture?: (signal: AbortSignal) => Promise<ContextSnapshot | ContextCapture | undefined>;
  /** Explicit current-scope acquisition; the host supplies real capture and current Document authority. Always added locally. */
  quickActions?: {subject?: 'component' | 'object'; componentScreenshot?: (signal: AbortSignal) => Promise<ContextCapture | PromptResourceInput | undefined>; pageStructure?: (signal: AbortSignal) => Promise<ContextCapture | undefined>; componentStructure?: (signal: AbortSignal) => Promise<ContextCapture | PromptResourceInput | undefined>; pageScreenshot?: (signal: AbortSignal) => Promise<ContextCapture | undefined>; consoleErrors?: (signal: AbortSignal) => Promise<PromptResourceInput | undefined>};
  /** Borrowed host clipboard writer, including hosts whose document has no Clipboard API. */
  copyText?: (text: string) => Promise<void>;
  /** Optional borrowed retention port. One attempt per explicit capture; never automatically replayed. */
  retain?: (capture: ContextCapture, signal: AbortSignal) => Promise<ContextRetainResult>;
  /** Open the host explorer without capturing or changing the draft. */
  onBrowse?: () => void | Promise<void>;
  /** Notification after hiding the panel; local unsaved text remains until explicit dispose. */
  onClose?: () => void;
}
export interface ContextComposer {
  /** Collection-owned transition lock; saving remains available while editing is suspended. */
  setEditingSuspended?(suspended: boolean): void;
  /** Contract-derived original-owner API; absent on older host adapters. */
  readonly api?: import('./native-contract.js').NotesClient;
  /** Initial draft restoration only; false on failure or disposal. Never authorizes a later write. */
  readonly ready: Promise<boolean>;
  /** Drain current CAS writes before a host destination switch; false preserves this mounted draft. */
  flush(): Promise<boolean>;
  /** Lookup the original unknown submission through the host journal; never resubmit. */
  recoverSubmission(): Promise<CompositionSubmitResult | undefined>;
  dispose(): void;
  show(): boolean;
  /** Replace available acquisition callbacks without remounting or changing the current draft. */
  setQuickActions(actions?: ContextComposerOptions['quickActions']): void;
  /** Borrow one spot in the existing footer for a host action. */
  bindToolbarAccessory?(element: HTMLElement): () => void;
  /** Change disclosure without resetting content or pending/unknown effects. */
  setPresentation?(presentation: "standard" | "inline"): void;
  /** Open the original local collection; unavailable on standalone composers. */
  showLibrary?(): Promise<boolean>;
  /** Detached current local content, including edits not yet saved to the draft store. */
  getContent(): PromptContent;
  /** Clone JSON now, insert a stable numbered marker at the remembered caret. False if not writable. */
  addReference(snapshot: ContextSnapshot): boolean;
  /** True means local acceptance, not remote success. Snapshot and materials are cloned before await. */
  addCapture(capture: ContextCapture): Promise<boolean>;
  /** Append frozen material locally even when a retain callback exists. Never writes to a server. */
  addLocalCapture(capture: ContextCapture): boolean;
  /** Add actual image bytes and a stable marker at the remembered caret. */
  addImage(image: PromptImageInput): boolean;
  /** Add local file/clipboard/console bytes with the same stable numbered marker namespace. */
  addResource(resource: PromptResourceInput): boolean;
  /** Append an already retained capture without invoking retain again. False if the draft is not writable. */
  addRetainedCapture(capture: ContextCapture, retention: Extract<ContextRetainResult, {state: 'saved'}>): boolean;
}
