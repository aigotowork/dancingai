/** @aiPurpose Borrow the canonical Feedback capability and define the bounded presentation inputs needed by the complete Feedback workspace. */
import type {ReactNode, Ref} from 'react';
import type {FeedbackClient, FeedbackRecord, FeedbackConversationRead} from '@dancingai/api/feedback';
import type {CurrentRecord} from '@dancingai/feedback/model';
import type {ServiceAdmission} from '../admission';
import type {ServiceLocation} from '../navigation';
import type {FeedbackEditorValue, FeedbackAttempt} from './FeedbackEditor';

/** @aiPurpose Reuse the complete public client for the complete Workbench, including its original Context reads. @aiUsage Unsupported controlled-Mock methods explicitly reject; no second procedure shape or operation registry is defined. */
export type FeedbackClientPort = FeedbackClient;
/** @aiPurpose Preserve the existing admission lifetime and recovery partition around the native port. @aiUsage Real ServiceAdmission and the isolated Mock source are structurally identical; simulated sources confer no production authority. */
export type FeedbackSource = Omit<ServiceAdmission, 'client'> & {client: FeedbackClientPort};

/** @aiPurpose Present the original subject and authorized action intents. @aiUsage Status remains the original record string; callbacks disclose existing owners rather than executing domain operations in the view. */
export type FeedbackSubjectViewProps = {
  record?: CurrentRecord; location: ServiceLocation; heading: Ref<HTMLHeadingElement>;
  handling?(): void; handlingWritable?: boolean; evidence(): void; evidenceCount?: string;
  incompleteEvidence?: boolean; more(): void; refreshing: boolean; refresh(): void;
};

/** @aiPurpose Compose the observed Annotation and its separately owned discussion. @aiUsage Undefined value is pending, native invalid/unavailable remains in the record, and an observation error does not overwrite the retained subject. */
export type FeedbackReadingViewProps = {value?: FeedbackRecord; error?: string; refreshing: boolean; discussion: ReactNode};

/** @aiPurpose Present literal reply drafts and original attempt observation. @aiUsage Draft and attempt types remain with the existing editor owner; submit creates an explicit intent and lookup only observes that original attempt. */
export type FeedbackComposerViewProps = {
  editor: FeedbackEditorValue; blocked: boolean; writable: boolean; available: boolean; checking: boolean;
  update(value: FeedbackEditorValue): void; submit(): void; lookup(attempt: FeedbackAttempt): void;
};

/** @aiPurpose Present the native Review, ordered member observations and derived progress. @aiUsage Select only a confirmed member address; positions, repeated slots and unavailable reads retain native meaning. */
export type ConversationHeaderViewProps = {
  value: Extract<FeedbackConversationRead, {ok: true}>['value'];
  selectedFeedbackId: string; select(feedbackId: string): void; refresh(): void; append: ReactNode;
};
