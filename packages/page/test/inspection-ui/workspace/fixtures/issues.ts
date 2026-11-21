import { type IssueRecord, type IssueSummary } from "@dancingai/inspection-contracts/protocol";

export function reviewIssue(id = "issue_one"): IssueRecord {
  const absent = { status: "not-requested" as const };
  return {
    id,
    revision: 2,
    scope: { projectId: "project_one", sessionId: "session_one" },
    type: "manual_review",
    target: { type: "component", componentId: "root_one" },
    component: { id: "root_one", displayName: "CheckoutSummary" },
    annotation: { content: `Review checkout layout: ${id}`, severity: "bug" },
    evidence: {
      state: absent,
      visual: absent,
      timeline: {
        status: "captured",
        capturedAt: 1,
        references: [],
        partial: false,
        truncated: false,
        limitations: [],
      },
      screenshot: absent,
      operation: absent,
      browser: { status: "unavailable", reason: "provider-not-registered" },
      anomaly: absent,
      diff: absent,
      limitations: [],
    },
    resolution: { status: "open" },
    createdAt: 1,
  };
}

export function reviewSummary(id = "issue_one"): IssueSummary {
  const { evidence: _evidence, resolution, ...issue } = reviewIssue(id);
  return { ...issue, status: resolution.status, evidenceStatus: "partial" };
}


export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
