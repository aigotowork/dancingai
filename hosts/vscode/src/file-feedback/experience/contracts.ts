/** @aiPurpose Defines the app-private ReviewSession borrowed by native navigation, Comments and settings. */
import type {ReviewConnection} from '../review-provider.js';
import type { InlineSnapshot } from '../inline/documents.js';
import type { VscodeContext, readEditorSelection } from '@icomment/sources/vscode/current';
import type {DisplayAnnotation, DisplayQuery, DisplayRead, DisplayResponse} from '../reading-presentation.js';
import type { FeedbackStatus } from '@dancingai/feedback/model';
import type {EvidenceReference} from '@dancingai/feedback/service';
import type { FileFeedbackWorkspace, FileFeedbackConfiguration, FileFeedbackConfigurationChange, FileFeedbackConfigurationPreview, FileFeedbackAddressInput } from '@dancingai/feedback/storage/files';

/** @aiPurpose Reuse the actual host API types without a second VSCode dependency boundary. @aiUsage UI adapters own native controls; session data never carries a CommentController. */
export type ReviewApi = Parameters<typeof readEditorSelection>[0];
/** @aiPurpose Carry the actual extension's resource lifetime. @aiUsage Factories return an owned dispose/close function and add no provider or process. */
export type ReviewContext = VscodeContext;
/** @aiPurpose Keep the last ordinary source when focus moves into a discussion or settings. @aiUsage absolutePath is local selected resource authority, not a stored business reference. */
export type ReviewSource = { uri: string; absolutePath: string; label: string };
/** @aiPurpose Preserve current query response and pending/failure state together. @aiUsage A retained result is the last observation, stale marks known invalidation, and error never means empty; absence of stale is not continuous filesystem monitoring. */
export type ReviewReadState<T> = { state: 'idle' | 'loading' | 'available' | 'partial' | 'error'; result?: DisplayQuery<T>; message?: string; limit: number; stale?: boolean };
/** @aiPurpose Project bounded native list presentation. @aiUsage sourcePath is supplied from the public resolved target; navigation never parses authored refs. */
export type ReviewIndexItem = DisplayAnnotation & {targetLabel: string; sourcePath?: string};
/** @aiPurpose Share one selected root and its current reads with all native consumers. @aiUsage Subscribe for updates; no view opens another provider or owns a competing current selection. */
export type ReviewSnapshot = {
  generation: number;
  inline?: InlineSnapshot;
  readiness: 'idle' | 'needsSetup' | 'opening' | 'ready' | 'closing' | 'closed';
  root?: string;
  workspace?: FileFeedbackWorkspace;
  provider?: ReviewConnection;
  source?: ReviewSource;
  selectedAddress?: string;
  current: ReviewReadState<DisplayAnnotation>;
  all: ReviewReadState<ReviewIndexItem>;
  discussion?: { address: string; record: DisplayQuery<DisplayRead>; embeddedResponses: DisplayQuery<DisplayResponse>; responses?: DisplayQuery<DisplayResponse> };
  message?: string;
};
/** @aiPurpose Express user intentions independently of which native entry initiated them. @aiUsage Resource menu actions pass their clicked URI/path; absent input borrows the retained current source. */
export type ReviewCommentKind = 'selection' | 'file' | 'directory' | 'project';
/** @aiPurpose Offer a single borrowed session to Tree and settings. @aiUsage begin is lazy; refresh(false) refreshes current-file queries and the selected direct body, while explicit refresh also updates an already loaded all-list. */
export interface ReviewSessionAccess {
  snapshot(): ReviewSnapshot;
  onDidChange(listener: (snapshot: ReviewSnapshot) => unknown): { dispose(): unknown };
  begin(resource?: string): Promise<void>;
  selectScope(resource?: string): Promise<void>;
  refresh(includeAll?: boolean): Promise<void>;
  loadAll(more?: boolean): Promise<void>;
  showSources(references: readonly EvidenceReference[]): Promise<void>;
  addComment(kind: ReviewCommentKind, resource?: string): Promise<void>;
  openDiscussion(address: string): Promise<void>;
  openRecord(address?: string): Promise<void>;
  copyReadingRecipe(address?: string): Promise<void>;
  setStatus(address: string, status: FeedbackStatus): Promise<void>;
  readConfiguration(): Promise<FileFeedbackConfiguration>;
  previewConfiguration(change: FileFeedbackConfigurationChange, sample: FileFeedbackAddressInput): Promise<FileFeedbackConfigurationPreview>;
  updateConfiguration(change: FileFeedbackConfigurationChange): Promise<FileFeedbackConfiguration>;
  close(): Promise<void>;
}
/** @aiPurpose Bind the settings entry into the same native shell without making it session-owned UI. @aiUsage Activation supplies the actual settings factory callback; it does not run on idle activation. */
export type ReviewShellActions = { openSettings(): Promise<void> };
/** @aiPurpose Own only native resources created by a consumer. @aiUsage Dispose when the shared host closes; the ReviewSession owns its child separately. */
export type ReviewUi = { dispose(): void };
