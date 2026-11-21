import type { ServerServiceFoundation, ServiceContext } from "../application/contracts.js";
import { ServerServiceError } from "../domain/service-failure.js";
import type { IssueStoragePort } from "../issues/application.js";
import type { StorageScope } from "../storage/types.js";

/** Adapt correlated live evidence to the selected foundation; owns no retained state. */
export function createLiveStorage(
  service: ServerServiceFoundation,
  context: ServiceContext,
): IssueStoragePort {
  const runtime = (scope: StorageScope) => {
    if (scope.projectId !== context.projectId) throw new ServerServiceError("not-found");
    return scope.sessionId;
  };
  const unsupported = async (): Promise<never> => {
    throw new ServerServiceError("forbidden");
  };
  return {
    readAnnotation: (scope, issueId) => service.live.readAnnotation(context, runtime(scope), issueId),
    handleAnnotation: (scope, issueId, input) => service.live.handleAnnotation(context, runtime(scope), issueId, input),
    replyAnnotation: (scope, issueId, input) => service.live.replyAnnotation(context, runtime(scope), issueId, input),
    createIssue: (scope, issue, events = [], screenshots = [], _referenceImages = [], annotation) =>
      service.live.create(context, runtime(scope), { issue, events, screenshots, ...(annotation ? {annotation} : {}) }),
    listIssues: (scope, params) => service.live.list(context, runtime(scope), params),
    getIssueTrace: (scope, params) => service.live.trace(context, runtime(scope), params),
    resolveIssue: (scope, params) => service.live.resolve(context, runtime(scope), params),
    recentTimeline: (scope, params) => service.live.recent(context, runtime(scope), params),
    listRecoveryScopes: unsupported,
    listRecoveredIssues: unsupported,
    getRecoveredIssueTrace: unsupported,
  };
}
