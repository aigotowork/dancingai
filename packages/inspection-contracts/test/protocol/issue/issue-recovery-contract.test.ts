import { describe, expect, it } from "vitest";
import {
  DEFAULT_ISSUE_QUERY_LIMIT,
  DEFAULT_ISSUE_TRACE_LIMIT,
  DEFAULT_PERSISTENT_ISSUE_SCOPE_LIMIT,
  isGetPersistentIssueScopesResult,
  isGetPersistentIssuesResult,
  isGetPersistentIssueTraceResult,
  isIssueEvidenceScope,
  isPersistentIssueMethod,
  MAX_EVIDENCE_ROUTE_LENGTH,
  MAX_PERSISTENT_ISSUE_SCOPE_LIMIT,
  RPC_METHODS,
  validatePersistentIssueRequest,
} from "../../../src/protocol/index.js";

const projectId = "project:checkout";
const authorizationSessionId = "session:current";
const retainedSessionId = "session:retained";
const selector = { retainedSessionId };
const retainedScope = { projectId, sessionId: retainedSessionId };

function summary(overrides: Record<string, unknown> = {}) {
  return {
    id: "issue:retained",
    revision: 1,
    scope: {
      ...retainedScope,
      route: "/checkout",
      url: "http://localhost:5173/checkout",
    },
    type: "manual_review",
    target: { type: "component", componentId: "component:checkout" },
    component: { id: "component:checkout", displayName: "Checkout" },
    annotation: { content: "Submit stays idle", severity: "bug" },
    status: "open",
    evidenceStatus: "partial",
    createdAt: 100,
    ...overrides,
  };
}

function issue(overrides: Record<string, unknown> = {}) {
  return {
    id: "issue:retained",
    revision: 1,
    scope: {
      ...retainedScope,
      route: "/checkout",
      url: "http://localhost:5173/checkout",
    },
    type: "manual_review",
    target: { type: "component", componentId: "component:checkout" },
    component: { id: "component:checkout", displayName: "Checkout" },
    annotation: { content: "Submit stays idle", severity: "bug" },
    evidence: {
      state: { status: "not-requested" },
      visual: { status: "not-requested" },
      screenshot: { status: "not-requested" },
      operation: { status: "not-requested" },
      browser: { status: "not-requested" },
      anomaly: { status: "not-requested" },
      diff: { status: "not-requested" },
      timeline: { status: "not-requested" },
      limitations: [],
    },
    resolution: { status: "open" },
    createdAt: 100,
    ...overrides,
  };
}

function trace(overrides: Record<string, unknown> = {}) {
  return {
    issue: issue(),
    events: [],
    partial: false,
    truncated: false,
    limitations: [],
    ...overrides,
  };
}

describe("Phase 7 portable Issue location", () => {
  it("accepts canonical captured route and URL without changing reference scope", () => {
    expect(
      isIssueEvidenceScope({
        projectId,
        sessionId: retainedSessionId,
        route: "/checkout",
        url: "http://localhost:5173/checkout",
      }),
    ).toBe(true);
    expect(isIssueEvidenceScope({ projectId, sessionId: retainedSessionId })).toBe(true);
  });

  it("rejects malformed, oversized, and substituted location facts", () => {
    expect(
      isIssueEvidenceScope({ projectId, sessionId: retainedSessionId, route: " /checkout " }),
    ).toBe(false);
    expect(
      isIssueEvidenceScope({
        projectId,
        sessionId: retainedSessionId,
        route: "x".repeat(MAX_EVIDENCE_ROUTE_LENGTH + 1),
      }),
    ).toBe(false);
    expect(
      isIssueEvidenceScope(
        { projectId, sessionId: "session:other", route: "/checkout" },
        projectId,
        retainedSessionId,
      ),
    ).toBe(false);
  });
});

describe("persistent Issue recovery requests", () => {
  it("keeps the recovery family separate and requires current live authorization", () => {
    expect(isPersistentIssueMethod(RPC_METHODS.getPersistentIssueScopes)).toBe(true);
    expect(isPersistentIssueMethod(RPC_METHODS.getPersistentIssues)).toBe(true);
    expect(isPersistentIssueMethod(RPC_METHODS.getPersistentIssueTrace)).toBe(true);
    expect(isPersistentIssueMethod(RPC_METHODS.resolveIssue)).toBe(false);

    expect(
      validatePersistentIssueRequest({
        id: "scopes",
        type: "request",
        method: RPC_METHODS.getPersistentIssueScopes,
        sessionId: authorizationSessionId,
        params: {},
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.getPersistentIssueScopes,
      params: { limit: DEFAULT_PERSISTENT_ISSUE_SCOPE_LIMIT },
    });
    expect(
      validatePersistentIssueRequest({
        id: "missing-session",
        type: "request",
        method: RPC_METHODS.getPersistentIssueScopes,
        params: {},
      }),
    ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
  });

  it("normalizes list/trace bounds and rejects caller scope substitution", () => {
    expect(
      validatePersistentIssueRequest({
        id: "issues",
        type: "request",
        method: RPC_METHODS.getPersistentIssues,
        sessionId: authorizationSessionId,
        params: { selector },
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.getPersistentIssues,
      params: { selector, limit: DEFAULT_ISSUE_QUERY_LIMIT },
    });
    expect(
      validatePersistentIssueRequest({
        id: "trace",
        type: "request",
        method: RPC_METHODS.getPersistentIssueTrace,
        sessionId: authorizationSessionId,
        params: { selector, issueId: "issue:retained" },
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.getPersistentIssueTrace,
      params: { selector, issueId: "issue:retained", limit: DEFAULT_ISSUE_TRACE_LIMIT },
    });
    for (const params of [
      { selector, projectId },
      { selector: { retainedSessionId: ` ${retainedSessionId} ` } },
      { selector: { retainedSessionId }, sessionId: authorizationSessionId },
      { selector: { retainedSessionId: authorizationSessionId } },
    ]) {
      expect(
        validatePersistentIssueRequest({
          id: "spoofed",
          type: "request",
          method: RPC_METHODS.getPersistentIssues,
          sessionId: authorizationSessionId,
          params,
        }),
      ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
    }
    expect(
      validatePersistentIssueRequest({
        id: "oversized",
        type: "request",
        method: RPC_METHODS.getPersistentIssueScopes,
        sessionId: authorizationSessionId,
        params: { limit: MAX_PERSISTENT_ISSUE_SCOPE_LIMIT + 1 },
      }),
    ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
  });
});

describe("persistent Issue recovery result correlation", () => {
  const authorization = { projectId, sessionId: authorizationSessionId };

  it("discovers only bounded historical scopes in the authorized project", () => {
    const params = { limit: 1 };
    const result = {
      status: "truncated",
      authorization,
      limit: 1,
      scopes: [
        {
          selector,
          scope: retainedScope,
          issueCount: 2,
          oldestIssueAt: 100,
          newestIssueAt: 200,
        },
      ],
      nextCursor: "cursor:next",
      truncated: true,
    };
    expect(isGetPersistentIssueScopesResult(result, params, authorizationSessionId)).toBe(true);
    expect(
      isGetPersistentIssueScopesResult(
        {
          ...result,
          scopes: [
            {
              ...result.scopes[0],
              scope: { projectId: "project:other", sessionId: retainedSessionId },
            },
          ],
        },
        params,
        authorizationSessionId,
      ),
    ).toBe(false);
    expect(
      isGetPersistentIssueScopesResult(
        {
          ...result,
          scopes: [
            {
              ...result.scopes[0],
              selector: { retainedSessionId: authorizationSessionId },
              scope: authorization,
            },
          ],
        },
        params,
        authorizationSessionId,
      ),
    ).toBe(false);
  });

  it("lists original scoped Issues without rebinding them to the live session", () => {
    const params = { selector, status: "open" as const, severity: "bug" as const, limit: 1 };
    const result = {
      status: "found",
      authorization,
      selector,
      retainedScope,
      limit: 1,
      issues: [summary()],
      truncated: false,
    };
    expect(isGetPersistentIssuesResult(result, params, authorizationSessionId)).toBe(true);
    expect(
      isGetPersistentIssuesResult(
        {
          ...result,
          issues: [summary({ scope: { projectId, sessionId: authorizationSessionId } })],
        },
        params,
        authorizationSessionId,
      ),
    ).toBe(false);
    expect(
      isGetPersistentIssuesResult(
        { ...result, selector: { retainedSessionId: "session:other" } },
        params,
        authorizationSessionId,
      ),
    ).toBe(false);
  });

  it("retrieves a correlated retained trace and rejects cross-result substitution", () => {
    const params = { selector, issueId: "issue:retained", limit: 2 };
    const result = {
      status: "found",
      authorization,
      selector,
      retainedScope,
      trace: trace(),
    };
    expect(isGetPersistentIssueTraceResult(result, params, authorizationSessionId)).toBe(true);
    expect(
      isGetPersistentIssueTraceResult(
        {
          ...result,
          trace: trace({ issue: issue({ id: "issue:substituted" }) }),
        },
        params,
        authorizationSessionId,
      ),
    ).toBe(false);
    expect(
      isGetPersistentIssueTraceResult(
        { ...result, authorization: { projectId, sessionId: "session:other-live" } },
        params,
        authorizationSessionId,
      ),
    ).toBe(false);
  });

  it("keeps volatile, absent-scope, and absent-Issue outcomes explicit", () => {
    expect(
      isGetPersistentIssueScopesResult(
        {
          status: "unavailable",
          code: "persistent-storage-disabled",
          message: "Persistent Issue recovery is disabled",
          authorization,
        },
        {},
        authorizationSessionId,
      ),
    ).toBe(true);
    expect(
      isGetPersistentIssuesResult(
        {
          status: "not-found",
          reason: "retained-scope-not-found",
          authorization,
          selector,
        },
        { selector },
        authorizationSessionId,
      ),
    ).toBe(true);
    expect(
      isGetPersistentIssueTraceResult(
        {
          status: "not-found",
          reason: "issue-not-found",
          authorization,
          selector,
          issueId: "issue:retained",
        },
        { selector, issueId: "issue:retained" },
        authorizationSessionId,
      ),
    ).toBe(true);
  });

  it("rejects accessor-bearing recovery values without executing them", () => {
    let reads = 0;
    const hostile = { retainedSessionId };
    Object.defineProperty(hostile, "retainedSessionId", {
      enumerable: true,
      get() {
        reads += 1;
        return retainedSessionId;
      },
    });
    expect(
      validatePersistentIssueRequest({
        id: "hostile",
        type: "request",
        method: RPC_METHODS.getPersistentIssues,
        sessionId: authorizationSessionId,
        params: { selector: hostile },
      }),
    ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
    expect(reads).toBe(0);
  });
});
