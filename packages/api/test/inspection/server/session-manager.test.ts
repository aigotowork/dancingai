import { CONNECTION_ROLES, PROTOCOL_VERSION, type RuntimeRegistration } from "@dancingai/inspection-contracts/protocol";
import { describe, expect, it } from "vitest";
import type { WebSocket } from "ws";
import { RuntimeSessionManager } from "../../../src/inspection/server/runtime/sessions.js";

const registration: RuntimeRegistration = {
  role: CONNECTION_ROLES.runtime,
  protocolVersion: PROTOCOL_VERSION,
  appName: "session-manager-test",
};

describe("RuntimeSessionManager", () => {
  it("publishes one immutable project authority and fresh identity after replacement", () => {
    const sessions = new RuntimeSessionManager();
    const socket = {} as WebSocket;
    const first = sessions.addSession(socket, registration, "configured-project");
    expect(first.projectId).toBe("configured-project");
    first.projectId = "caller-change";
    const listed = sessions.listSessions()[0];
    if (listed === undefined) throw new Error("Expected a live session");
    listed.projectId = "list-change";
    expect(sessions.getSession(first.id)?.projectId).toBe("configured-project");
    expect(sessions.getProjectId(first.id)).toBe("configured-project");
    expect(Object.isFrozen(sessions.getConnection(first.id)?.session)).toBe(true);
    sessions.removeSocket(socket);
    expect(sessions.getProjectId(first.id)).toBeUndefined();
    const replacement = sessions.addSession(socket, registration, "replacement-project");
    expect(replacement.id).not.toBe(first.id);
    expect(replacement.projectId).toBe("replacement-project");
  });

  it("rejects an invalid project before publishing either session index", () => {
    const sessions = new RuntimeSessionManager();
    const socket = {} as WebSocket;
    expect(() => sessions.addSession(socket, registration, " padded ")).toThrow();
    expect(sessions.listSessions()).toEqual([]);
    expect(sessions.getSessionId(socket)).toBeUndefined();
  });

  it("owns both session-to-socket and socket-to-session identity until socket cleanup", () => {
    const sessions = new RuntimeSessionManager();
    const socket = {} as WebSocket;
    const session = sessions.addSession(socket, registration, "project-a");

    expect(sessions.getSessionId(socket)).toBe(session.id);
    expect(sessions.getConnection(session.id)?.socket).toBe(socket);
    expect(sessions.getProjectId(session.id)).toBe("project-a");

    expect(sessions.removeSocket(socket)?.session).toEqual(session);
    expect(sessions.getSessionId(socket)).toBeUndefined();
    expect(sessions.getConnection(session.id)).toBeUndefined();
  });

  it("removes the reverse identity when a session is closed by ID or the registry is cleared", () => {
    const sessions = new RuntimeSessionManager();
    const firstSocket = {} as WebSocket;
    const secondSocket = {} as WebSocket;
    const first = sessions.addSession(firstSocket, registration, "project-a");
    sessions.addSession(secondSocket, { ...registration, appName: "other-runtime" }, "project-b");

    expect(sessions.removeSession(first.id)).toBe(true);
    expect(sessions.getSessionId(firstSocket)).toBeUndefined();
    expect(sessions.listSessions()).toHaveLength(1);

    sessions.clear();
    expect(sessions.getSessionId(secondSocket)).toBeUndefined();
    expect(sessions.listSessions()).toEqual([]);
  });
});
