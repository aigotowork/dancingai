/** @aiPurpose Bind page presentation to the public directory client without owning filesystem or Runtime authority. */
import type {LocalFeedbackClient, LocalFeedbackRoot, LocalFeedbackMaterialInput} from "@dancingai/api/local-feedback";

/** @aiPurpose Supply fixed original feedback materials before dispatch. @aiUsage An empty result is valid; unresolved required materials must reject. Host owns cutoff/receipt recovery, Page clones the returned values for one save. */
export interface PagePreparedSubmission {
	readonly materials?: readonly LocalFeedbackMaterialInput[];
}

/** @aiPurpose Supply one explicit directory/Document connection to the page mount. @aiUsage The host owns connection/revocation; isCurrent must become false on Document or root withdrawal. */
export interface PageFileFeedbackOptions {
	readonly client: LocalFeedbackClient;
	readonly root: LocalFeedbackRoot;
	readonly isCurrent: () => boolean;
	/** Subscribe to host withdrawal so stale readable content is cleared immediately. */
	readonly subscribe: (listener: () => void) => () => void;
	/** Called once for each admitted explicit submission, after preview and before save. Reject on unresolved/over-budget required material; Page preserves the draft and sends nothing. Unknown save never calls this again. */
	readonly prepareSubmission?: (input: {readonly signal: AbortSignal}) => Promise<PagePreparedSubmission>;
	readonly author?: string;
	/** Explicit continuation for the complete saved address. Destination revalidates its own root/directory admission; omit when unavailable. */
	readonly onOpenFeedback?: (address: string) => void;
}
