import {describe, expect, it, vi} from "vitest";
import {createServerTicketIssuer} from "../src/trusted-host/server-ticket-issuer.js";
import {resolveTrustedDevelopmentHost} from "../src/trusted-host/options.js";
import {createClientEntrySource} from "../src/client-entry/generated-source.js";

const basePath = "/team/tools/inspect/";
const origin = "https://app.example";
const binding = {profile: "durable-v1", role: "runtime", projectId: "project", reviewSessionId: "review", origin} as const;
const client = {profile: "durable-v1", role: "client", projectId: "project", origin} as const;
const ports = {authorizeDocument: () => false, issueTicket: async () => undefined};

describe("mounted trusted development host", () => {
  it("requires both independently admitted roles to select the same mount", () => {
    const options = {binding, applicationEntry: "/main.ts", ...ports,
      pageClient: {binding: client, url: "wss://service.example" + basePath + "client", ...ports}};
    expect(resolveTrustedDevelopmentHost(options, "wss://service.example" + basePath + "runtime").basePath).toBe(basePath);
    expect(() => resolveTrustedDevelopmentHost({...options, pageClient: {...options.pageClient, url: "wss://service.example/other/client"}}, "wss://service.example" + basePath + "runtime")).toThrow();
    expect(() => resolveTrustedDevelopmentHost({...options, basePath: "/wrong/"}, "wss://service.example" + basePath + "runtime")).toThrow();
  });

  it.each(["/team/../client", "/team/%2e%2e/client", "/team/./client", "/team\\client"])("rejects raw client path %s before invoking trusted ports", path => {
    const authorizeDocument = vi.fn(() => false), issueTicket = vi.fn(async () => undefined);
    expect(() => resolveTrustedDevelopmentHost({binding, applicationEntry: "/main.ts", authorizeDocument, issueTicket,
      pageClient: {binding: client, url: "wss://service.example" + path, authorizeDocument, issueTicket}},
    "wss://service.example" + basePath + "runtime")).toThrow();
    expect(authorizeDocument).not.toHaveBeenCalled();
    expect(issueTicket).not.toHaveBeenCalled();
  });

  it("passes the selected public host entry and exact deep endpoints to the existing Client", () => {
    const runtimeUrl = "wss://service.example" + basePath + "runtime";
    const clientUrl = "wss://service.example" + basePath + "client";
    const source = createClientEntrySource({hookSourceMaps: false, styleHints: false, e2eInstallationOracle: false,
      reviewPageHostEntry: "@dancingai/inspection-page/host", serverUrl: runtimeUrl,
      authentication: {basePath, binding, deadlineMs: 10_000, pageClient: {binding: client, url: clientUrl}}});
    expect(source).toContain('await import("@dancingai/inspection-page/host")');
    expect(source).toContain(`serverUrl: ${JSON.stringify(runtimeUrl)}`);
    expect(source).toContain(`inspectionClientUrl: ${JSON.stringify(clientUrl)}`);
    expect(source.indexOf("installDebugTools(")).toBeLessThan(source.indexOf('await import("@dancingai/inspection-page/host")'));
    expect(source).not.toContain('import("@dancingai/inspection-page")');
  });

  it("issues only to the mounted ticket path with the original bearer and correlation", async () => {
    const send = vi.fn(async (_url: unknown, init: RequestInit) => {
      const request = JSON.parse(String(init.body));
      const issuedAt = Date.now();
      return new Response(JSON.stringify({id: request.id, type: "response", ok: true,
        result: {binding: request.params, ticket: "one-use-ticket-with-32-characters", issuedAt, expiresAt: issuedAt + 30_000}}), {headers: {"content-type": "application/json"}});
    });
    vi.stubGlobal("fetch", send);
    try {
      const issuer = createServerTicketIssuer({serverOrigin: "https://service.example", basePath, credential: "node-only-bearer-0123456789"});
      const result = await issuer({binding, signal: new AbortController().signal});
      expect(result.binding).toEqual(binding);
      expect(send).toHaveBeenCalledOnce();
      expect(send.mock.calls[0]![0]).toBe("https://service.example" + basePath + "api/v1/connection-tickets");
      expect(send.mock.calls[0]![1].headers).toMatchObject({Authorization: "Bearer node-only-bearer-0123456789"});
    } finally {vi.unstubAllGlobals();}
  });
});
