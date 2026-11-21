/** @aiPurpose Validate retained wire observations with the canonical Inspection guards and exact requested scope. */
import {isGetIssuesParams, isGetIssueTraceParams, isGetIssueScreenshotParams, isGetIssueReferenceImageParams, isGetIssuesResult, isIssueTrace, isGetIssueScreenshotResult, isGetIssueReferenceImageResult} from '@dancingai/inspection-contracts/protocol';
import {canonicalJson, type JsonValue} from '@dancingai/feedback/history-model';
import type {RetainedCatalogueRequest, RetainedCatalogueResults} from './catalogue-contract.js';
type Scope = {authorityId: string; projectId: string};
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
function requireValid(value: unknown): asserts value {if (!value) throw new Error('Retained response differs from the original scope, selection or canonical record.');}
const positive = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const unavailable = (value: {status?: unknown; reason?: unknown}) => value.status === 'unavailable' && ['binding-closed', 'storage-unavailable', 'invalid-record'].includes(String(value.reason));

/** @aiPurpose Apply canonical selection limits after generated wire-shape validation, including absent optional readers. */
export function requireRetainedSelection(request: RetainedCatalogueRequest): void {
  const selection = request.input.selection;
  if (request.action === 'sessions') {requireValid(isGetIssuesParams(request.input.selection)); return;}
  requireValid('retainedSessionId' in selection && isGetIssuesParams({cursor: selection.retainedSessionId}));
  switch (request.action) {
    case 'issues': {const {retainedSessionId: _session, ...page} = request.input.selection; requireValid(isGetIssuesParams(page)); break;}
    case 'trace': requireValid(isGetIssueTraceParams({issueId: request.input.selection.issueId}) && (request.input.selection.expectedRevision === undefined || positive(request.input.selection.expectedRevision))); break;
    case 'screenshot': {const {issueId, referenceId, expectedRevision} = request.input.selection; requireValid(isGetIssueScreenshotParams({issueId, referenceId}) && positive(expectedRevision)); break;}
    case 'reference-image': {const {retainedSessionId: _session, ...image} = request.input.selection; requireValid(isGetIssueReferenceImageParams(image)); break;}
  }
}

/** @aiPurpose Keep discoverable facts independent of new capture and Feedback authority. @aiUsage Both HTTP producer and client validate; a canonical trace contains protocol-owned structured values, not a second API schema. */
export async function validateRetainedCatalogue(request: RetainedCatalogueRequest, scope: Scope, raw: unknown): Promise<RetainedCatalogueResults[keyof RetainedCatalogueResults]> {
  requireValid(object(raw));
  if (raw.status === 'not-configured') {
    requireValid(request.action !== 'trace' && raw.authorityId === scope.authorityId && raw.projectId === scope.projectId);
    return raw as RetainedCatalogueResults['sessions'];
  }
  switch (request.action) {
    case 'sessions': {
      const result = raw as RetainedCatalogueResults['sessions'];
      requireValid(result.authorityId === scope.authorityId && result.projectId === scope.projectId);
      if (result.status !== 'ok') {requireValid(unavailable(result)); break;}
      const limit = request.input.selection.limit ?? 25;
      requireValid(Array.isArray(result.sessions) && result.sessions.length <= limit && new Set(result.sessions.map(value => value.sessionId)).size === result.sessions.length &&
        typeof result.truncated === 'boolean' && (result.truncated ? result.sessions.length === limit && result.nextCursor === result.sessions.at(-1)?.sessionId : result.nextCursor === undefined));
      requireValid(result.sessions.every(value => value.projectId === scope.projectId && isGetIssuesParams({cursor: value.sessionId}) && positive(value.issueCount) && Number.isFinite(value.oldestIssueAt) && value.oldestIssueAt >= 0 && Number.isFinite(value.newestIssueAt) && value.newestIssueAt >= value.oldestIssueAt));
      break;
    }
    case 'issues': {
      const result = raw as Exclude<RetainedCatalogueResults['issues'], {status: 'not-configured'}>, {retainedSessionId, ...page} = request.input.selection;
      requireValid(result.authorityId === scope.authorityId && result.projectId === scope.projectId && result.sessionId === retainedSessionId);
      if (result.status !== 'ok') {requireValid(result.status === 'not-found' || unavailable(result)); break;}
      requireValid(Array.isArray(result.issues) && isGetIssuesResult({projectId: result.projectId, sessionId: result.sessionId, issues: result.issues, truncated: result.truncated, ...(result.nextCursor === undefined ? {} : {nextCursor: result.nextCursor}), status: result.truncated ? 'truncated' : result.issues.length ? 'found' : 'empty', limit: page.limit ?? 25}, {...page, limit: page.limit ?? 25}, retainedSessionId));
      break;
    }
    case 'trace': {
      const result = raw as RetainedCatalogueResults['trace'], selection = request.input.selection;
      const identity = result.status === 'found' ? result.snapshot?.identity : result.locator;
      requireValid(identity && identity.authorityId === scope.authorityId && identity.projectId === scope.projectId && identity.sessionId === selection.retainedSessionId && identity.issueId === selection.issueId);
      if (result.status !== 'found') {requireValid(result.status === 'not-found' || unavailable(result) || result.status === 'conflict' && selection.expectedRevision !== undefined && positive(result.actualRevision) && result.actualRevision !== selection.expectedRevision); break;}
      const snapshot = result.snapshot;
      requireValid(snapshot.format === 'inspection-issue-trace/1' && isIssueTrace(snapshot.trace, {projectId: scope.projectId, sessionId: selection.retainedSessionId}) && snapshot.trace.issue.id === selection.issueId && snapshot.trace.issue.revision === snapshot.identity.revision && (selection.expectedRevision === undefined || snapshot.identity.revision === selection.expectedRevision));
      requireValid(typeof snapshot.content === 'string');
      const bytes = new TextEncoder().encode(snapshot.content), digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      requireValid(snapshot.digest === 'sha256:' + [...digest].map(value => value.toString(16).padStart(2, '0')).join(''));
      const archive: unknown = JSON.parse(snapshot.content);
      requireValid(object(archive) && archive.format === snapshot.format && canonicalJson(archive.identity as JsonValue) === canonicalJson(snapshot.identity as unknown as JsonValue) && canonicalJson(archive.trace as JsonValue) === canonicalJson(snapshot.trace as unknown as JsonValue));
      break;
    }
    case 'screenshot': {
      const result = raw as Exclude<RetainedCatalogueResults['screenshot'], {status: 'not-configured'}>, {retainedSessionId, ...selection} = request.input.selection;
      requireValid(result.projectId === scope.projectId && result.sessionId === retainedSessionId && result.issueId === selection.issueId && result.referenceId === selection.referenceId);
      requireValid(result.status === 'conflict' ? positive(result.actualRevision) && result.actualRevision !== selection.expectedRevision : isGetIssueScreenshotResult(result, {issueId: selection.issueId, referenceId: selection.referenceId}, retainedSessionId));
      break;
    }
    case 'reference-image': {
      const result = raw as unknown as Exclude<RetainedCatalogueResults['reference-image'], {status: 'not-configured'}>, {retainedSessionId, ...selection} = request.input.selection;
      requireValid(result.projectId === scope.projectId && isGetIssueReferenceImageResult(result, selection, retainedSessionId));
      break;
    }
  }
  return raw as RetainedCatalogueResults[keyof RetainedCatalogueResults];
}
