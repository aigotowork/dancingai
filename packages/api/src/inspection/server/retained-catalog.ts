/** @aiPurpose Discover bounded retained session/Issue summaries without live Runtime or mutable storage access. */
import {isGetIssuesParams, isGetIssuesResult, type GetIssuesParams, type IssueSummary} from '@dancingai/inspection-contracts/protocol';
import {normalizeStorageProjectId, normalizeStorageSessionId, type ServerStorage, type StorageScopeSummary} from './storage/index.js';

export type RetainedCatalogScope = {readonly authorityId: string; readonly projectId: string};
export type RetainedCatalogPage = {readonly limit?: number; readonly cursor?: string};
export type RetainedCatalogIssuePage = RetainedCatalogPage & Pick<GetIssuesParams, "status" | "severity" | "componentId"> & {readonly retainedSessionId: string};
export type RetainedCatalogUnavailable = {readonly status: 'unavailable'; readonly reason: 'binding-closed' | 'storage-unavailable' | 'invalid-record'};
export type RetainedSessionsResult = RetainedCatalogScope & (
  | {readonly status: 'ok'; readonly sessions: readonly StorageScopeSummary[]; readonly nextCursor?: string; readonly truncated: boolean}
  | RetainedCatalogUnavailable
);
export type RetainedIssuesResult = RetainedCatalogScope & {readonly sessionId: string} & (
  | {readonly status: 'ok'; readonly issues: readonly IssueSummary[]; readonly nextCursor?: string; readonly truncated: boolean}
  | {readonly status: 'not-found'}
  | RetainedCatalogUnavailable
);
/** @aiPurpose Provide project-bound offline discovery with original Inspection facts. @aiUsage Cursors traverse live retained data, not an immutable snapshot; refresh after retention changes and pin revision/digest during review. */
export interface RetainedInspectionCatalog {
  sessions(page?: RetainedCatalogPage): Promise<RetainedSessionsResult>;
  issues(selection: RetainedCatalogIssuePage): Promise<RetainedIssuesResult>;
}

/** Private composition shares the retained-reader owner's admission and drain. */
export function createRetainedCatalog(scope: RetainedCatalogScope, dependencies: {storage: ServerStorage; isOpen(): boolean; track<T>(work: Promise<T>): Promise<T>}): RetainedInspectionCatalog {
  function page(input: RetainedCatalogPage = {}): {limit: number; cursor?: string} {
    const limit = input.limit ?? 25, cursor = input.cursor;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new TypeError('Retained discovery limit must be 1..100');
    if (cursor !== undefined) normalizeStorageSessionId(cursor);
    return {limit, ...(cursor === undefined ? {} : {cursor})};
  }
  async function observe<T extends object, R>(identity: T, read: () => Promise<R>): Promise<R | (T & RetainedCatalogUnavailable)> {
    if (!dependencies.isOpen()) return {...identity, status: 'unavailable' as const, reason: 'binding-closed' as const};
    return dependencies.track((async () => {
      try {return await read();}
      catch {return {...identity, status: 'unavailable' as const, reason: 'storage-unavailable' as const};}
    })());
  }
  return Object.freeze({
    async sessions(input: RetainedCatalogPage = {}): Promise<RetainedSessionsResult> {
      const query = page(input);
      return observe(scope, async (): Promise<RetainedSessionsResult> => {
        const result = await dependencies.storage.listScopes(scope.projectId, query);
        let valid = Array.isArray(result.scopes) && result.scopes.length <= query.limit && typeof result.truncated === 'boolean' && (result.truncated ? result.scopes.length === query.limit && typeof result.nextCursor === 'string' : result.nextCursor === undefined);
        try {
          const seen = new Set<string>();
          for (const item of result.scopes) {
            valid &&= normalizeStorageProjectId(item.projectId) === scope.projectId && normalizeStorageSessionId(item.sessionId) === item.sessionId && !seen.has(item.sessionId) && Number.isSafeInteger(item.issueCount) && item.issueCount > 0 && Number.isFinite(item.oldestIssueAt) && item.oldestIssueAt >= 0 && Number.isFinite(item.newestIssueAt) && item.newestIssueAt >= item.oldestIssueAt;
            seen.add(item.sessionId);
          }
          if (result.nextCursor !== undefined) valid &&= normalizeStorageSessionId(result.nextCursor) === result.scopes.at(-1)?.sessionId;
        } catch {valid = false;}
        if (!valid) return {...scope, status: 'unavailable', reason: 'invalid-record'};
        return freeze({...scope, status: 'ok', sessions: structuredClone(result.scopes), truncated: result.truncated, ...(result.nextCursor === undefined ? {} : {nextCursor: result.nextCursor})});
      });
    },
    async issues(input: RetainedCatalogIssuePage): Promise<RetainedIssuesResult> {
      const sessionId = normalizeStorageSessionId(input.retainedSessionId), query = {...page(input), ...(input.status === undefined ? {} : {status: input.status}), ...(input.severity === undefined ? {} : {severity: input.severity}), ...(input.componentId === undefined ? {} : {componentId: input.componentId})}, identity = {...scope, sessionId};
      if (!isGetIssuesParams(query)) throw new TypeError('Invalid retained Issue page');
      return observe(identity, async (): Promise<RetainedIssuesResult> => {
        const storageScope = {projectId: scope.projectId, sessionId};
        if (!dependencies.storage.hasScope(storageScope)) return {...identity, status: 'not-found'};
        const result = await dependencies.storage.issues.list(storageScope, query);
        if (!isGetIssuesResult(result, query, sessionId) || result.projectId !== scope.projectId) return {...identity, status: 'unavailable', reason: 'invalid-record'};
        if (result.status === 'unavailable') return {...identity, status: 'unavailable' as const, reason: 'storage-unavailable' as const};
        return freeze({...identity, status: 'ok', issues: structuredClone(result.issues), truncated: result.truncated, ...(result.nextCursor === undefined ? {} : {nextCursor: result.nextCursor})});
      });
    },
  });
}
function freeze<T>(value: T): T {if (value !== null && typeof value === 'object') {for (const child of Object.values(value)) freeze(child); Object.freeze(value);} return value;}
