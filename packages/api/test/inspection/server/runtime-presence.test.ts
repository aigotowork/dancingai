/** @aiPurpose Preserve socket/project authority and online-only lifetime of page presence. */
import { expect, it } from "vitest";
import type { WebSocket } from "ws";
import { isRuntimePresence, PROTOCOL_VERSION } from "@dancingai/inspection-contracts/protocol";
import { RuntimeSessionManager } from "../../../src/inspection/server/runtime/sessions.js";

it("binds copied presence only to an admitted socket and removes it with the original session", () => {
  const manager = new RuntimeSessionManager(),
    a = {} as WebSocket,
    b = {} as WebSocket;
  const first = manager.addSession(
    a,
    { role: "runtime", protocolVersion: PROTOCOL_VERSION, appName: "A" },
    "project-a",
  );
  manager.addSession(
    b,
    { role: "runtime", protocolVersion: PROTOCOL_VERSION, appName: "B" },
    "project-b",
  );
  const presence = {
    route: "/next",
    capabilities: ["component-index"],
    componentReadiness: "ready" as const,
  };
  expect(manager.updatePresence({} as WebSocket, presence)).toBe(false);
  expect(manager.updatePresence(a, presence)).toBe(true);
  presence.capabilities.push("changed-after-publication");
  expect(manager.listRuntimePages().find((page) => page.session.id === first.id)).toMatchObject({
    session: { projectId: "project-a" },
    presence: { capabilities: ["component-index"] },
  });
  expect(
    manager.listRuntimePages().find((page) => page.session.projectId === "project-b")?.presence,
  ).toBeUndefined();
  expect(isRuntimePresence({ ...presence, projectId: "project-b" })).toBe(false);
  expect(isRuntimePresence({ ...presence, componentReadiness: "connected" })).toBe(false);
  manager.removeSocket(a);
  expect(manager.listRuntimePages().some((page) => page.presence)).toBe(false);
  manager.clear();
  expect(manager.listRuntimePages()).toEqual([]);
});
