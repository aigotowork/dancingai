/** @aiPurpose Verify saved remote handoff preserves original identity without secret or local authority. */
import { describe, expect, it } from "vitest";
import type { IssueRecord } from "@dancingai/inspection-contracts/protocol";
import { createRemoteIssueHandoffSource } from "../src/page-host/remote-handoff-source.js";
import { createClientEntrySource } from "../src/client-entry/generated-source.js";
import { resolveTrustedDevelopmentHost } from "../src/trusted-host/options.js";

const origin = "https://central.example:8822";
const binding = {role: "runtime", profile: "durable-v1", projectId: "project", reviewSessionId: "review", origin: "http://127.0.0.1:15298"} as const;
function issue(sessionId = "original-runtime"): IssueRecord {
  const absent = {status: "not-requested" as const};
  return {
    id: "issue:one", revision: 3, scope: {projectId: "project", sessionId}, type: "manual_review",
    target: {type: "page", anchor: "/"}, annotation: {content: "The submit button does not respond.", severity: "bug"},
    resolution: {status: "open"}, createdAt: 1000,
    evidence: {state: absent, visual: absent, screenshot: absent, operation: absent, browser: absent, anomaly: absent, diff: absent, timeline: absent, limitations: []},
  };
}
function formatter(projectId = "project", reviewSessionId = "review") {
  return new Function(`return (${createRemoteIssueHandoffSource(origin, projectId, reviewSessionId)});`)() as (value: IssueRecord) => string;
}

describe("remote saved Issue handoff", () => {
  it.each(["current-runtime", "retained-original-runtime"])("uses saved %s identity and useful independently readable text", sessionId => {
    const record = issue(sessionId);
    const original = structuredClone(record);
    const text = formatter()(record);
    expect(text).toContain(`${origin}/records/inspection/project/review/${sessionId}/issue%3Aone`);
    expect(text).toContain(record.annotation!.content);
    expect(text).toContain("修订 3");
    expect(text).toContain("screenshot: not-requested");
    expect(text).toContain("另行取得 Server 访问权限");
    expect(text).not.toMatch(/icomment|Bearer|credential|\/Users\/|\.sqlite|workspace/i);
    expect(record).toEqual(original);
  });

  it("encodes each original segment without query or fragment injection", () => {
    const record = issue("runtime/old?#");
    record.scope.projectId = "项目/one";
    record.id = "issue:/one?#";
    const text = formatter(record.scope.projectId, "review/one?#")(record);
    const link = text.split("\n").find(line => line.startsWith("读取原始记录："))!.slice("读取原始记录：".length);
    const url = new URL(link);
    expect(url.search).toBe(""); expect(url.hash).toBe("");
    expect(url.pathname.split("/").slice(3).map(decodeURIComponent)).toEqual([record.scope.projectId, "review/one?#", record.scope.sessionId, record.id]);
  });

  it("refuses wrong project, missing original identities and URL dot segments", () => {
    const record = issue();
    expect(() => formatter("different-project")(record)).toThrow("原始范围");
    expect(() => formatter("project", "")(record)).toThrow();
    for (const sessionId of ["", ".", ".."]) expect(() => formatter()(issue(sessionId))).toThrow();
    expect(() => formatter()({...record, id: ""})).toThrow();
  });

  it("projects the formatter only for explicitly selected remote readers", () => {
    const base = {hookSourceMaps: false, styleHints: false, e2eInstallationOracle: false, reviewPageHostEntry: "@dancingai/inspection-page"};
    const pageClient = {binding: {role: "client", profile: "durable-v1", projectId: "project", origin: binding.origin} as const, url: "wss://central.example:8822/client"};
    const authentication = {binding, deadlineMs: 15000, pageClient};
    expect(createClientEntrySource(base)).not.toContain("formatIssueHandoff:");
    expect(createClientEntrySource({...base, authentication})).not.toContain("formatIssueHandoff:");
    const source = createClientEntrySource({...base, authentication: {...authentication, pageClient: {...pageClient, issueReaderOrigin: origin}}});
    expect(source).toContain("formatIssueHandoff: (issue) =>");
    expect(source).toContain(origin);
    expect(source).not.toContain("runtimeCredential"); expect(source).not.toContain("clientCredential");
    expect(() => resolveTrustedDevelopmentHost({binding, applicationEntry: "/main.ts", authorizeDocument: () => false, issueTicket: async () => undefined,
      pageClient: {...pageClient, issueReaderOrigin: "https://other.example", authorizeDocument: () => false, issueTicket: async () => { throw new Error("unused"); }},
    }, "wss://central.example:8822/runtime")).toThrow("Server origin");
  });
});
