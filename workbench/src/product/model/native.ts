/** @aiPurpose Keep online Runtime identity separate from retained Context, local Source and authenticated historical versions. */
import type {RuntimeSession} from '@dancingai/inspection-contracts/protocol';
import type {AuthenticatedHistoryReader} from '@dancingai/inspection-page/inspection-ui/workspace/authenticated-history';

/** @aiPurpose Present the real session address and connection generation without inventing a page preview URL or image. @aiUsage Use the entire source for actual native calls; route is a display/navigation fact and cannot be treated as a safe iframe URL. */
export function nativeSessionView(source: RuntimeSession) {
  return {source, id: source.id, projectId: source.projectId, connectedAt: source.connectedAt, title: source.appName, route: source.route,
    identity: JSON.stringify([source.projectId, source.id, source.connectedAt])};
}
/** @aiPurpose Reuse the actual authenticated reader state rather than a prototype history DTO. @aiUsage It requires independent native admission; a selected closed Review can remain readable without an online Runtime session. */
export type NativeHistoryView = ReturnType<AuthenticatedHistoryReader['getState']>;
