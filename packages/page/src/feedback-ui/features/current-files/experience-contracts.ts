/** @aiPurpose Define finite Feedback collection and workspace inputs while hosts retain scope, routes and live authority. */
import type {CurrentFilesClient, CurrentFilesComposerClient} from './client-contract.js';
import type {ReactNode} from 'react';
import type {CurrentRecord, CurrentTarget} from '@dancingai/feedback/model';
import type {CurrentQueryResponse, CurrentRecordSummary} from '@dancingai/feedback/service';
import type {LocalFeedbackRoot, LocalFeedbackSavedPage} from '@dancingai/api/local-feedback';
import type {FeedbackHandlingOptions} from './handling-contract.js';

/** @aiPurpose Select a view over loaded annotations without inventing task ownership or full-text search. @aiUsage Unknown and omitted statuses belong to unclassified and all only. */
export type FeedbackQueue = 'all' | 'open' | 'addressed' | 'resolved' | 'closed' | 'unclassified';
/** @aiPurpose Retain collection navigation state with its host. @aiUsage Search covers supplied summaries only; target text and carrier text are searchable but never grant authority. */
export type FeedbackCollectionFilter = {queue: FeedbackQueue; search: string};
/** @aiPurpose Present canonical summaries and controlled navigation independently of data acquisition. @aiUsage Supply loading separately from an empty successful result and preserve filter when returning from detail. */
export type FeedbackCollectionProps = {
  value?: CurrentQueryResponse<CurrentRecordSummary>; loading?: boolean; error?: string;
  filter: FeedbackCollectionFilter; onFilterChange(filter: FeedbackCollectionFilter): void;
  selected?: string; href(address: string): string; onSelect?(address: string): void;
  /** Local paging only: 1-based page, positive pageSize; counts and filters still cover all supplied summaries. */
  pagination?: {page: number; pageSize: number; onPageChange(page: number): void};
};
/** @aiPurpose Keep target interpretation and any live navigation with the owning host. @aiUsage Original carrier/ref are preserved; an open callback is a request to the host to recheck current authority, never a claim of current availability. */
export type FeedbackTargetSelection = {address: string; target: CurrentTarget};
/** @aiPurpose Borrow one immutable client and show a domain workspace with optional host-owned continuations. @aiUsage Revoke/unmount when authority is withdrawn. Identity changes remount drafts and reads; onChanged requests fresh observations and never retries a mutation. */
export type FeedbackWorkspaceProps = {
  client: CurrentFilesClient; root: LocalFeedbackRoot; address: string; refresh: number; onChanged(): void;
  onOpenTarget?(selection: FeedbackTargetSelection): void;
  /** Pure rendering of the currently read record; host scenes must retain their own original provenance. */
  originalScene?(value: {address: string; record: CurrentRecord}): ReactNode;
  renderObservation?(saved: LocalFeedbackSavedPage): ReactNode;
  handling?: FeedbackHandlingOptions;
  footer?: ReactNode;
};
/** @aiPurpose Compose a new feedback for a host-selected original target. @aiUsage The host chooses the target independently of the bound save directory; use client.save in the page host when original page observations must be acquired. */
export type FeedbackComposerProps = {
  client: CurrentFilesComposerClient; root: LocalFeedbackRoot; target: CurrentTarget;
  onChanged(address?: string): void;
};
