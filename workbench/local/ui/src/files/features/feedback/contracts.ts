/** @aiPurpose Bind original file Feedback to the governance host without owning business state. */
import type {ReactNode} from 'react';
import type {LocalFeedbackClient, LocalFeedbackRoot} from '@dancingai/api/local-feedback';
import type {CurrentFilesRecovery} from '@dancingai/inspection-page/feedback-ui';

/** @aiPurpose Select storage scope or a reviewed target separately from the exact discussion. @aiUsage The host must bind this directory before mounting; addresses retain carrier and key. */
export type FeedbackSelection = {directory: string; mode: 'direct' | 'subtree' | 'target'; target?: string; address?: string};

/** @aiPurpose Compose an admitted original client and controlled navigation. @aiUsage Change admissionKey and unmount/revoke the old grant on scope withdrawal; slots carry original relationships and precise return actions, never copied bodies. */
export interface FeedbackWorkspaceProps {
  admissionKey: string;
  client: LocalFeedbackClient;
  root: LocalFeedbackRoot;
  selection: FeedbackSelection;
  onSelect(selection: FeedbackSelection): void;
  href?(selection: FeedbackSelection): string;
  recovery?: CurrentFilesRecovery;
  /** Host-owned related objects and exact return action. */
  related?: ReactNode;
  returnAction?: {label: string; run(): void};
}
