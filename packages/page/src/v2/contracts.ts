import type { PageDesignContextOptions } from "../design-context/contracts.js";
import type { PageServiceFeedbackOptions } from "../service-feedback/contracts.js";
import type { ContextComposerOptions } from "../feedback-ui/context-composer/index.js";
import type { PageEditorPresentation } from "../feedback-session/presentation.js";
/** @aiPurpose Bind v2 page tasks to one host-validated Runtime session without transferring transport ownership. */
import type {
  ComponentSummary,
  IssueRecord,
  ReviewSelectionEventPayload,
  RuntimeSession,
} from "@dancingai/inspection-contracts/protocol";
import type { PageInspectionTransport } from "../inspection-ui/control/index.js";
import type { PageFileFeedbackOptions } from "../file-feedback/contracts.js";

/** One native, same-Document painting intent; disposal is terminal and owner-scoped. */
export interface PageComponentPresentation {
  highlightComponent(componentId: string): Promise<void>;
  dispose(): void;
}

/** Structural projection of Client's optional native host port; never a remote clear RPC. */
export interface PageComponentPresentationHost {
  acquireComponentPresentation?(): PageComponentPresentation | undefined;
  subscribeComponentChanges?(listener: () => void): () => void;
}

/** @aiPurpose Supply current read/effect authority to mounted tasks. @aiUsage Check isCurrent before sending and after awaiting; the host disposes transport. */
export interface PageV2Scope extends PageComponentPresentationHost {
  readonly frameTarget?: import("../frames/target.js").FrameTarget;
  readonly key: string;
  readonly session: RuntimeSession;
  readonly capabilities: readonly string[];
  readonly transport: PageInspectionTransport;
  readonly isCurrent: () => boolean;
}

/** @aiPurpose Share the current object across independently rendered tasks. @aiUsage Callbacks revalidate live components and preserve historical Issue identity. */
export interface PageV2TaskProps {
  readonly scope: PageV2Scope;
  readonly component: ComponentSummary | null;
  readonly target: ReviewSelectionEventPayload["target"] | null;
  readonly onSelectComponent: (componentId: string) => Promise<void>;
  readonly onOpenIssue: (issue: IssueRecord) => void;
}

import type { PageInspectionNavigationIntent } from "../inspection-ui/control/index.js";
/** @aiPurpose Compose owned UI with explicit host resources. @aiUsage Disposing the root only releases presentation subscriptions. */
export interface PageV2RootOptions {
  /** Ordinary DOM is explicit for development subjects; nested editors inherit its surface. */
  readonly dom?: import('../inspection-ui/presentation/foundation/dom-surface.js').PresentationDOM;
  /** Initial task only; subsequent panel state belongs to the actual Workspace. */
  readonly initialTask?: 'feedback' | 'runtime' | 'html' | 'css';
  /** An existing local owner lends DOM/callbacks; session requests still go through that owner. */
  readonly editorPresentation?: PageEditorPresentation;
  /** Read authored design through the canonical native model; no new Runtime or loader. */
  readonly designContext?: PageDesignContextOptions;
  /** The development subject is inspectable, contained and never shares tool storage. */
  role?: "tool" | "subject";
  initiallyOpen?: boolean;
  fileFeedback?: PageFileFeedbackOptions;
  feedbackService?: PageServiceFeedbackOptions;
  /** Explicit retained-context service admission; absent by default, including subjects. */
  readonly contextRetention?: ContextComposerOptions["retain"];
  formatIssueHandoff?: (issue: IssueRecord) => string;
  document: Document;
  restoreFocus: HTMLElement | null;
  onRemove: () => void;
  /** Host capability; absent when this host cannot open an extension Sidebar. */
  onNavigate?: (intent: PageInspectionNavigationIntent) => void;
}
