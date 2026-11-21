/** @aiPurpose Own live socket/session identity and disposable local page presence. */
import {
  isRuntimePresence,
  type RuntimePresence,
  type RuntimePage,
  isRuntimeSession,
  type RuntimeRegistration,
  type RuntimeSession,
} from "@dancingai/inspection-contracts/protocol";
import { createId } from "@dancingai/inspection-contracts/values";
import type { WebSocket } from "ws";

export interface RuntimeConnection {
  readonly session: Readonly<RuntimeSession>;
  readonly socket: WebSocket;
}

export class RuntimeSessionManager {
  #revision = 0;
  get revision(): number {
    return this.#revision;
  }
  readonly #bySessionId = new Map<string, RuntimeConnection>();
  readonly #bySocket = new Map<WebSocket, string>();
  readonly #presence = new Map<string, RuntimePresence>();

  updatePresence(socket: WebSocket, presence: RuntimePresence): boolean {
    const sessionId = this.#bySocket.get(socket);
    if (!sessionId || !isRuntimePresence(presence)) return false;
    this.#presence.set(sessionId, structuredClone(presence));
    this.#revision++;
    return true;
  }

  listRuntimePages(): RuntimePage[] {
    return this.listSessions().map((session) => {
      const presence = this.#presence.get(session.id);
      return { session, ...(presence ? { presence: structuredClone(presence) } : {}) };
    });
  }

  addSession(
    socket: WebSocket,
    registration: RuntimeRegistration,
    projectId?: string,
    sessionId?: string,
  ): RuntimeSession {
    if (this.#bySocket.has(socket)) throw new Error("Runtime socket is already registered");
    const session: RuntimeSession = {
      id: sessionId ?? createId("session"),
      projectId: projectId ?? registration.appName,
      appName: registration.appName,
      connectedAt: Date.now(),
      ...(registration.route === undefined ? {} : { route: registration.route }),
      ...(registration.url === undefined ? {} : { url: registration.url }),
    };
    if (!isRuntimeSession(session)) throw new TypeError("Runtime session scope is invalid");
    if (this.#bySessionId.has(session.id)) throw new Error("Runtime session already exists");
    const connection = { session: Object.freeze(session), socket };
    this.#bySessionId.set(session.id, connection);
    this.#revision++;
    this.#bySocket.set(socket, session.id);
    return { ...session };
  }

  removeSession(sessionId: string): boolean {
    const connection = this.#bySessionId.get(sessionId);
    if (!connection) return false;
    this.#bySessionId.delete(sessionId);
    this.#presence.delete(sessionId);
    this.#revision++;
    if (this.#bySocket.get(connection.socket) === sessionId)
      this.#bySocket.delete(connection.socket);
    return true;
  }

  removeSocket(socket: WebSocket): RuntimeConnection | undefined {
    const sessionId = this.#bySocket.get(socket);
    if (!sessionId) return undefined;
    const connection = this.#bySessionId.get(sessionId);
    this.#bySocket.delete(socket);
    this.#presence.delete(sessionId);
    this.#revision++;
    if (connection && connection.socket === socket) this.#bySessionId.delete(sessionId);
    return connection;
  }

  getSession(sessionId: string): RuntimeSession | undefined {
    const connection = this.#bySessionId.get(sessionId);
    return connection ? { ...connection.session } : undefined;
  }

  getConnection(sessionId: string): RuntimeConnection | undefined {
    return this.#bySessionId.get(sessionId);
  }

  getProjectId(sessionId: string): string | undefined {
    return this.#bySessionId.get(sessionId)?.session.projectId;
  }

  getSessionId(socket: WebSocket): string | undefined {
    return this.#bySocket.get(socket);
  }

  getActiveSession(): RuntimeSession | undefined {
    return this.listSessions()[0];
  }

  listSessions(): RuntimeSession[] {
    return [...this.#bySessionId.values()]
      .map(({ session }) => ({ ...session }))
      .sort(
        (left, right) => left.connectedAt - right.connectedAt || left.id.localeCompare(right.id),
      );
  }

  clear(): void {
    this.#revision++;
    this.#bySessionId.clear();
    this.#bySocket.clear();
    this.#presence.clear();
  }
}
