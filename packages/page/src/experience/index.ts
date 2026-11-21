import type {PageDesignContextOptions} from '../design-context/contracts.js';
import type {PageServiceFeedbackOptions} from '../service-feedback/contracts.js';
import type {ContextComposerOptions} from "../feedback-ui/context-composer/index.js";
/** @aiPurpose Expose the actual Page workspace as an inspectable development subject with an owned presentation lifetime. */
import type { IssueRecord } from "@dancingai/inspection-contracts/protocol";
import {
	createPageInspectionController,
	type PageInspectionController,
	type PageInspectionHostBridge,
	type PageInspectionNavigationIntent,
	type PageInspectionTransport,
} from "../inspection-ui/control/index.js";
import type { PageFileFeedbackOptions } from "../file-feedback/contracts.js";
import { createPageV2Root } from "../v2/root.js";

/** @aiPurpose Bind the subject to explicit host ports. @aiUsage Supply a dedicated transport; the controller connects/disconnects it and the host terminal-disposes it. */
export interface InspectionPageExperienceOptions {
  readonly dom?: import('../inspection-ui/presentation/foundation/dom-surface.js').PresentationDOM;
  readonly initialTask?: 'feedback' | 'runtime' | 'html' | 'css';
	/** Read authored design through the canonical native model; no new Runtime or loader. */
	readonly designContext?: PageDesignContextOptions;
	readonly bridge: PageInspectionHostBridge;
	readonly transport: PageInspectionTransport;
	readonly initiallyOpen?: boolean;
	readonly fileFeedback?: PageFileFeedbackOptions;
  readonly feedbackService?: PageServiceFeedbackOptions;
	/** Explicit retained-context service admission; absent by default, including subjects. */
	readonly contextRetention?: ContextComposerOptions["retain"];
	readonly formatIssueHandoff?: (issue: IssueRecord) => string;
	readonly onNavigate?: (intent: PageInspectionNavigationIntent) => void;
	readonly onRemove?: () => void;
}

/** @aiPurpose Expose the owned subject lifetime and actual controller. @aiUsage Dispose on host unmount; repeated disposal and open after disposal are harmless. */
export interface InspectionPageExperienceMount {
	readonly element: HTMLElement;
	readonly controller: PageInspectionController;
	readonly ready: Promise<void>;
	open(): void;
	dispose(): void;
}

/** @aiPurpose Mount the same v2 Page UI in an open, inspectable and visually contained root. @aiUsage Give parent an explicit height of at least 480px; install one observer Client outside and instrument this source entry for original component identities. */
export function mountInspectionPageExperience(
	parent: HTMLElement,
	options: InspectionPageExperienceOptions,
): InspectionPageExperienceMount {
	const document = parent.ownerDocument;
	if (options.fileFeedback && (
		options.fileFeedback.client.binding.rootId !== options.fileFeedback.root.rootId ||
		options.fileFeedback.client.binding.document?.url !== document.location.href
	)) throw new TypeError("File feedback must bind the displayed root and original page Document");
	const element = document.createElement("div");
	let controller: PageInspectionController | undefined;
	let root: ReturnType<typeof createPageV2Root> | undefined;
	let disposed = false;
	function dispose() {
		if (disposed) return;
		disposed = true;
		document.defaultView?.removeEventListener("pagehide", dispose);
		try {
			root?.dispose();
		} finally {
			try { controller?.dispose(); }
			finally { element.remove(); }
		}
	}
	try {
		parent.append(element);
		controller = createPageInspectionController(options.bridge, options.transport, {
			...(options.onNavigate ? { onNavigate: options.onNavigate } : {}),
		});
		root = createPageV2Root(element, controller, options.bridge, options.transport, {
			document,
			role: "subject",
			dom: options.dom,
			initialTask: options.initialTask,
			initiallyOpen: options.initiallyOpen ?? true,
			restoreFocus: null,
			onRemove() {
				try { options.onRemove?.(); }
				finally { dispose(); }
			},
			...(options.onNavigate ? { onNavigate: options.onNavigate } : {}),
			...(options.fileFeedback ? { fileFeedback: options.fileFeedback } : {}),
      ...(options.feedbackService ? {feedbackService: options.feedbackService} : {}),
            ...(options.contextRetention ? {contextRetention: options.contextRetention} : {}),
            ...(options.designContext ? {designContext: {...options.designContext, resourceBaseUrl: options.designContext.resourceBaseUrl ?? document.baseURI}} : {}),
			...(options.formatIssueHandoff ? { formatIssueHandoff: options.formatIssueHandoff } : {}),
		});
		document.defaultView?.addEventListener("pagehide", dispose, { once: true });
		return {
			element, controller, ready: controller.ready,
			open() { if (!disposed) root?.open(); },
			dispose,
		};
	} catch (error) {
		dispose();
		throw error;
	}
}

export {mountDancingAIDevelopment} from './development.js';
