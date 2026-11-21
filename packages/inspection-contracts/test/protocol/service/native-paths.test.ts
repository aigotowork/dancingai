import {describe, expect, it} from "vitest";
import {
  createInspectionPaths, inspectionHttpBasePath, normalizeInspectionBasePath, InspectionPathConfigurationSchema,
  inspectionWebSocketBasePath, inspectionWebSocketUrl, RPC_METHODS, SAAS_HTTP_ROUTES,
  validateSaasHttpRequest,
} from "../../../src/protocol/index.js";

describe("native mount contract", () => {
  it("keeps every native method under one mount without changing the root contract", () => {
    expect(createInspectionPaths().httpRoutes).toEqual(SAAS_HTTP_ROUTES);
    const paths = createInspectionPaths("/team/tools/inspect");
    expect(paths.basePath).toBe("/team/tools/inspect/");
    expect(paths.client).toBe("/team/tools/inspect/client");
    expect(paths.runtime).toBe("/team/tools/inspect/runtime");
    for (const [path, method] of Object.entries(SAAS_HTTP_ROUTES)) {
      expect(paths.httpRoutes["/team/tools/inspect" + path]).toBe(method);
      expect(paths.httpRoutes[path]).toBeUndefined();
    }
    expect(InspectionPathConfigurationSchema.safeParse({basePath: paths.basePath}).success).toBe(true);
    expect(InspectionPathConfigurationSchema.safeParse({basePath: "/team/tools/inspect"}).success).toBe(false);
  });

  it.each(["", "//", "/a//b", "/a/../b", "/a/./b", "/a/%2e%2e/b", "/a%2fb", "/a%5cb", "/a?b", "/a#b", "/a\\b", "/a "])("rejects ambiguous mounts %s", value => {
    expect(() => normalizeInspectionBasePath(value)).toThrow();
  });

  it("matches the selected path and method while retaining request validation", () => {
    const base = "/team/tools/inspect/";
    const request = {id: "ticket", type: "request", method: RPC_METHODS.issueConnectionTicket,
      params: {profile: "durable-v1", role: "client", projectId: "project", origin: "https://app.example"}};
    expect(validateSaasHttpRequest(request, "POST", base + "api/v1/connection-tickets", base).ok).toBe(true);
    for (const path of ["/api/v1/connection-tickets", "/team/tools/inspect-other/api/v1/connection-tickets", base + "api/v1/connection-tickets?token=secret", base + "api/v1/review-sessions/get"]) {
      expect(validateSaasHttpRequest(request, "POST", path, base).ok).toBe(false);
    }
  });

  it("derives role endpoints from the trusted origin and rejects normalization aliases", () => {
    const endpoint = inspectionWebSocketUrl("https://app.example", "runtime", "/team/tools/inspect/");
    expect(endpoint).toBe("wss://app.example/team/tools/inspect/runtime");
    expect(inspectionWebSocketBasePath(endpoint, "runtime")).toBe("/team/tools/inspect/");
    expect(() => inspectionWebSocketBasePath(endpoint, "client")).toThrow();
    for (const value of [endpoint + "?token=x", endpoint + "#x", endpoint + "/", "wss://app.example/team/../runtime", "wss://app.example/team/%2e%2e/runtime"]) {
      expect(() => inspectionWebSocketBasePath(value, "runtime")).toThrow();
    }
    expect(() => inspectionWebSocketUrl("https://app.example/arbitrary", "client")).toThrow();
    expect(inspectionHttpBasePath("/team/tools/inspect/api/v1/connection-tickets", "connection-tickets")).toBe("/team/tools/inspect/");
    expect(() => inspectionHttpBasePath("/team/tools/inspect/api/v1/connection-tickets?token=x", "connection-tickets")).toThrow();
  });
});
