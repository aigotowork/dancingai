/** @aiPurpose Discover the Page's exact Runtime through its independently admitted Client connection. */
import {isAuthenticatedSessionList, isServerListSessionsResult, RPC_METHODS, type RuntimeSession} from "@dancingai/inspection-contracts/protocol";
import type {PageInspectionConnection, PageInspectionTransport} from "./inspection-ui/control/index.js";
import type {DevtoolsAuthenticatedAuthority} from "@dancingai/api/inspection/transport";

type PageConnection = PageInspectionConnection & {readonly authentication?: DevtoolsAuthenticatedAuthority | null};

/** @aiPurpose Preserve optional public transport authority without changing the controller's minimal port. @aiUsage An explicit null authentication is withdrawn authority, never anonymous fallback. */
export function readPageConnection(transport: PageInspectionTransport): PageConnection {
  return transport.getConnectionSnapshot();
}

/** @aiPurpose Identify the current connection grant. @aiUsage Include this key in UI generations so a same-status grant replacement fences old reads. */
export function pageConnectionKey(connection: PageConnection): string {
  const auth = connection.authentication;
  return JSON.stringify([connection.status, auth ? [auth.generation, auth.binding.profile, auth.binding.projectId, auth.binding.origin, auth.binding.targetSessionId, auth.authenticatedAt, auth.expiresAt] : "authentication" in connection ? "withdrawn" : "anonymous"]);
}

/** @aiPurpose Fence reads and effects against current admission. @aiUsage Check before sending and after awaiting borrowed connection work. */
export function isPageConnectionCurrent(transport: PageInspectionTransport, original: PageConnection): boolean {
  const current = readPageConnection(transport);
  return current.status === "connected" && pageConnectionKey(current) === pageConnectionKey(original) &&
    (!("authentication" in current) || !!current.authentication && current.authentication.expiresAt > Date.now());
}

/** @aiPurpose Validate canonical session publication for exactly the Page bridge's Runtime. @aiUsage Authenticated reads use only the approved project and discovery method; no legacy fallback. */
export async function readPageRuntimeSession(transport: PageInspectionTransport, sessionId: string, connection = readPageConnection(transport)): Promise<RuntimeSession> {
  if (!isPageConnectionCurrent(transport, connection)) throw new Error("Page connection authority is unavailable");
  const authority = connection.authentication;
  if (authority) {
    const value = await transport.request({method: RPC_METHODS.listAuthenticatedSessions, params: {}});
    if (!isPageConnectionCurrent(transport, connection) || !isAuthenticatedSessionList(value, {projectId: authority.binding.projectId, binding: authority.binding}))
      throw new Error("Invalid authenticated Page session publication");
    const original = value.sessions.find(({session}) => session.id === sessionId);
    if (!original || original.binding.origin !== authority.binding.origin) throw new Error("Original Page Runtime is unavailable");
    return structuredClone(original.session);
  }
  const value = await transport.request({method: RPC_METHODS.serverListSessions});
  if (!isPageConnectionCurrent(transport, connection) || !isServerListSessionsResult(value)) throw new Error("Invalid Page session publication");
  const original = value.sessions.find(session => session.id === sessionId);
  if (!original) throw new Error("Original Page Runtime is unavailable");
  return structuredClone(original);
}
