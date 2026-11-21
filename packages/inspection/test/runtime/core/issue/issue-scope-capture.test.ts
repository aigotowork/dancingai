import { describe, expect, it, vi } from "vitest";
import { ComponentDebugBus, type IssueCreateRequest } from "../../../../src/runtime/core/index.js";

const request: IssueCreateRequest = {
  clientMutationId: "scope-review",
  target: { type: "page", anchor: "page" },
  includeScreenshot: true,
};

function busForScope() {
  return new ComponentDebugBus({
    appName: "scope",
    projectId: "project",
    sessionId: "session",
    route: "/installed",
    issues: { issueLimit: 1 },
  });
}

describe("Issue creation environment scope", () => {
  it("samples once for concurrent/original replay and does not sample conflicts or expired results", async () => {
    const bus = busForScope();
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const screenshot = vi.fn(async () => {
      await gate;
      return { status: "unavailable" as const, code: "no-bitmap" };
    });
    bus.registerIssueScreenshotCapturePort({ capture: screenshot });
    const source = vi.fn(() => ({
      route: "/current",
      url: "https://example.test/current",
      isCurrent: () => true,
    }));
    try {
      const first = bus.createReviewIssue(request, source);
      const concurrent = bus.createReviewIssue(request, source);
      finish();
      const saved = await first;
      expect(saved).toMatchObject({
        status: "created",
        issue: { route: "/current", url: "https://example.test/current" },
      });
      expect(await concurrent).toEqual({ ...saved, status: "existing" });
      expect(
        await bus.createReviewIssue(request, () => {
          throw new Error("must not resample");
        }),
      ).toEqual({ ...saved, status: "existing" });
      expect(
        await bus.createReviewIssue({ ...request, route: "/different" }, source),
      ).toMatchObject({ status: "conflict", reason: "mutation-request-mismatch" });
      await bus.createIssue({ clientMutationId: "evict-original" });
      expect(await bus.createReviewIssue(request, source)).toMatchObject({
        status: "conflict",
        reason: "mutation-result-expired",
      });
      expect(source).toHaveBeenCalledTimes(1);
      expect(screenshot).toHaveBeenCalledTimes(1);
    } finally {
      finish();
      bus.dispose();
    }
  });

  it("retains explicit caller scope and legacy defaults independently of ambient facts", async () => {
    const bus = busForScope();
    try {
      expect(await bus.createIssue({ clientMutationId: "legacy" })).toMatchObject({
        status: "created",
        issue: { route: "/installed" },
      });
      expect(
        await bus.createIssue(
          { clientMutationId: "explicit", route: "/host", url: "custom:host" },
          () => ({ route: "/ambient", url: "https://example.test/", isCurrent: () => true }),
        ),
      ).toMatchObject({ status: "created", issue: { route: "/host", url: "custom:host" } });
      const missing = await bus.createIssue({ clientMutationId: "missing" }, () => ({
        isCurrent: () => true,
      }));
      if (missing.status !== "created") throw new Error("Expected created Issue");
      expect(missing.issue).not.toHaveProperty("route");
    } finally {
      bus.dispose();
    }
  });

  it.each([false, "throw"] as const)(
    "fails closed when scope becomes stale before commit: %s",
    async (next) => {
      const bus = busForScope();
      let current = true;
      const source = () => ({
        isCurrent: () => {
          if (!current && next === "throw") throw new Error("lost source");
          return current;
        },
      });
      try {
        const pending = bus.createIssue({ clientMutationId: "late" }, source);
        current = false;
        expect(await pending).toMatchObject({
          status: "error",
          error: { code: "collection-invalidated" },
        });
        expect(bus.getIssues().issues).toEqual([]);
        expect(bus.getRecentTimeline({ type: "issue_created" }).records).toEqual([]);
      } finally {
        bus.dispose();
      }
    },
  );
});

// Opaque Workbench addresses routinely exceed identifier limits. Keep the complete
// page location through installation, selection capture, frozen save and replay.
describe("long page locations", () => {
  it("retains installed, explicit and captured 4096-character scope without widening IDs or page anchors", async () => {
    const route = "/feedback?conversation=" + "c".repeat(1200) + "&feedback=" + "a".repeat(1200);
    const url = "https://workbench.example/#" + route;
    const bus = new ComponentDebugBus({appName:"long-location",projectId:"project",sessionId:"session",route,url});
    const screenshot = vi.fn(async () => ({status:"unavailable" as const,code:"no-bitmap"}));
    bus.registerIssueScreenshotCapturePort({capture:screenshot});
    try {
      const installed = await bus.createIssue({clientMutationId:"installed-long"});
      expect(installed).toMatchObject({status:"created",issue:{route,url}});
      const exact = "x".repeat(4096);
      const explicit = await bus.createIssue({clientMutationId:"explicit-long",route:exact,url:exact});
      expect(explicit).toMatchObject({status:"created",issue:{route:exact,url:exact}});
      const capture = await bus.captureReviewPreview({selectionId:"long-selection",selectedAt:Date.now(),target:{type:"page",anchor:"page"},includeScreenshot:true},()=>({route,url,isCurrent:()=>true}));
      expect(capture.status).toBe("captured");
      if(capture.status!=="captured")throw Error("Expected captured long location");
      expect(capture.preview.request).toMatchObject({route,url});
      expect(screenshot).toHaveBeenCalledWith(expect.objectContaining({target:{type:"page",anchor:"page"}}));
      const request={clientMutationId:"save-long-preview",previewId:capture.preview.id,selectionId:"long-selection",selectedAt:capture.preview.request.selectedAt,target:{type:"page" as const,anchor:"page"},includeScreenshot:true};
      const saved=await bus.createIssue(request);
      expect(saved).toMatchObject({status:"created",issue:{route,url}});
      expect(await bus.createIssue(request)).toMatchObject({status:"existing",issue:{route,url}});
      expect(bus.getIssues().issues).toEqual(expect.arrayContaining([expect.objectContaining({route,url})]));
      expect(()=>new ComponentDebugBus({appName:"invalid-location",url:"x".repeat(4097)})).toThrow("Invalid url");
      expect(()=>new ComponentDebugBus({appName:"invalid-id",projectId:"x".repeat(257)})).toThrow("Invalid projectId");
      for(const invalid of ["x".repeat(4097)," leading","nul\0value"]){
        expect(await bus.createIssue({clientMutationId:"invalid-location",url:invalid})).toMatchObject({status:"error"});
        expect(await bus.captureReviewPreview({selectionId:"invalid-scope",selectedAt:Date.now(),target:{type:"page",anchor:"page"}},()=>({url:invalid,isCurrent:()=>true}))).toMatchObject({status:"unavailable"});
      }
    }finally{bus.dispose();}
  });
});
