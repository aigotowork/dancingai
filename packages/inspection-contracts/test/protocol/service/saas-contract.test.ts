import { describe, expect, it } from "vitest";
import {
  AUTHENTICATION_DEADLINE_MS,
  type AuthenticatedRuntimeSession,
  CONNECTION_TICKET_TTL_MS,
  type ConnectionTicketResult,
  createSaasError,
  type DurableReviewSession,
  type IssueRecord,
  type IssueSummary,
  type IssueTrace,
  isAuthenticatedRuntimeSession,
  isConnectionTicketCurrent,
  isDurableReviewSession,
  isProjectCredential,
  isRuntimeRegistration,
  isRuntimeSession,
  isSaasBinding,
  isSaasError,
  isSaasParams,
  isSaasResponse,
  isSaasResult,
  PROTOCOL_VERSION,
  type ProjectCredential,
  RPC_METHODS,
  SAAS_FAILURES,
  SAAS_HTTP_ROUTES,
  type SaasBinding,
  type SaasMethod,
  type SaasParams,
  type SaasRequest,
  type SaasResult,
  type SaasResultContext,
  type SaasSurface,
  saasErrorHttpStatus,
  type TimelineEvent,
  validateFoundationRequest,
  validatePersistentIssueRequest,
  validateSaasHttpRequest,
  validateSaasRequest,
} from "../../../src/protocol/index.js";

const projectId = "project:authorized";
const reviewSessionId = "review:durable";
const mutationId = "mutation:1";
const issuanceId = "issuance:1";
const secret = "A".repeat(43);
const context = { projectId };
const runtimeBinding: SaasBinding = {
  profile: "durable-v1",
  role: "runtime",
  projectId,
  origin: "https://dev.example",
  reviewSessionId,
};
const clientBinding: SaasBinding = {
  profile: "durable-v1",
  role: "client",
  projectId,
  origin: "https://tools.example",
};
const runtimeContext = { projectId, binding: runtimeBinding };
const clientContext = { projectId, binding: clientBinding };
const registration = {
  role: "runtime" as const,
  protocolVersion: PROTOCOL_VERSION,
  appName: "different-display-name",
};
const session: AuthenticatedRuntimeSession = {
  binding: runtimeBinding,
  session: { id: "runtime:one", projectId, appName: registration.appName, connectedAt: 100 },
};
const project = {
  projectId,
  name: "Authorized",
  status: "active" as const,
  revision: 1,
  allowedOrigins: ["https://dev.example"],
  createdAt: 10,
};
const review: DurableReviewSession = {
  projectId,
  reviewSessionId,
  label: "Check checkout",
  createdBy: "principal:1",
  status: "open",
  revision: 1,
  createdAt: 20,
  expiresAt: 200,
};
const credential: ProjectCredential = {
  projectId,
  credentialId: "credential:1",
  issuanceId,
  nativeClient: false,
  label: "Editor",
  preset: "editor",
  status: "active",
  revision: 1,
  createdAt: 10,
  expiresAt: 500,
};
function event(sessionId = "runtime:one"): TimelineEvent {
  return {
    id: "event:same",
    projectId,
    sessionId,
    type: "interaction",
    occurredAt: 30,
    summary: "Clicked checkout",
    evidence: [],
  };
}
function summary(sessionId = "runtime:one"): IssueSummary {
  return {
    id: "issue:same",
    revision: 1,
    scope: { projectId, sessionId },
    type: "manual_review",
    annotation: { content: "Checkout needs review", severity: "bug" },
    component: { id: "component:checkout", displayName: "Checkout" },
    target: { type: "component", componentId: "component:checkout" },
    status: "open",
    evidenceStatus: "unavailable",
    createdAt: 30,
  };
}
function trace(): IssueTrace {
  const absent = { status: "not-requested" as const };
  const issue: IssueRecord = {
    id: "issue:same",
    revision: 1,
    scope: { projectId, sessionId: "runtime:one" },
    type: "manual_review",
    annotation: { content: "Checkout needs review", severity: "bug" },
    component: { id: "component:checkout", displayName: "Checkout" },
    target: { type: "component", componentId: "component:checkout" },
    resolution: { status: "open" },
    createdAt: 30,
    evidence: {
      state: absent,
      visual: absent,
      screenshot: absent,
      operation: absent,
      browser: absent,
      anomaly: absent,
      diff: absent,
      timeline: absent,
      limitations: [],
    },
  };
  return {
    issue,
    events: [],
    partial: true,
    truncated: false,
    limitations: [{ code: "evicted", message: "Original timeline evicted" }],
  };
}
const ticket: ConnectionTicketResult = {
  binding: runtimeBinding,
  ticket: secret,
  issuedAt: 10,
  expiresAt: 30_010,
};
const auth = {
  protocolVersion: PROTOCOL_VERSION,
  profile: "durable-v1" as const,
  role: "runtime" as const,
  ticket: secret,
};
const history = { projectId, reviewSessionId, limit: 2 };
const historyPage = {
  ...history,
  items: [summary("runtime:one"), summary("runtime:two")],
  snapshotAt: 100,
  limitations: [],
};
function request<M extends SaasMethod>(method: M, params: SaasParams<M>): SaasRequest<M> {
  return { id: "request:1", type: "request", method, params } as SaasRequest<M>;
}
function result<M extends SaasMethod>(
  method: M,
  params: SaasParams<M>,
  value: unknown,
  trusted: SaasResultContext = context,
) {
  return isSaasResult(method, value, params, trusted);
}

const assetLocator = {
  projectId,
  reviewSessionId,
  runtimeSessionId: "runtime:one",
  issueId: "issue:same",
  referenceId: "screenshot:one",
};
const examples: {
  method: SaasMethod;
  params: unknown;
  result: unknown;
  surface: SaasSurface;
  context: SaasResultContext;
}[] = [
  {
    method: RPC_METHODS.issueConnectionTicket,
    params: runtimeBinding,
    result: ticket,
    surface: "http",
    context,
  },
  {
    method: RPC_METHODS.authenticate,
    params: auth,
    result: {
      binding: runtimeBinding,
      authenticatedAt: 11,
      expiresAt: 100,
      methods: [RPC_METHODS.registerAuthenticatedRuntime],
    },
    surface: "runtime-auth",
    context: runtimeContext,
  },
  {
    method: RPC_METHODS.registerAuthenticatedRuntime,
    params: registration,
    result: session,
    surface: "runtime",
    context: runtimeContext,
  },
  {
    method: RPC_METHODS.listAuthenticatedSessions,
    params: {},
    result: { sessions: [session] },
    surface: "client",
    context: clientContext,
  },
  {
    method: RPC_METHODS.createProject,
    params: { mutationId, name: project.name, allowedOrigins: project.allowedOrigins },
    result: { mutationId, project },
    surface: "client",
    context: {},
  },
  {
    method: RPC_METHODS.getProject,
    params: { projectId },
    result: { project },
    surface: "http",
    context,
  },
  {
    method: RPC_METHODS.setProjectStatus,
    params: { projectId, mutationId, expectedRevision: 1, status: "disabled" },
    result: { mutationId, project: { ...project, status: "disabled", revision: 2 } },
    surface: "client",
    context,
  },
  {
    method: RPC_METHODS.getProjectCredential,
    params: { projectId, credentialId: credential.credentialId },
    result: { credential },
    surface: "http",
    context,
  },
  {
    method: RPC_METHODS.getCredentialIssuance,
    params: { projectId, issuanceId },
    result: { issuanceId, credential },
    surface: "http",
    context,
  },
  {
    method: RPC_METHODS.listProjectCredentials,
    params: { projectId, limit: 2 },
    result: { projectId, limit: 2, items: [credential], snapshotAt: 100, limitations: [] },
    surface: "client",
    context,
  },
  {
    method: RPC_METHODS.createProjectCredential,
    params: {
      projectId,
      issuanceId,
      nativeClient: false,
      label: credential.label,
      preset: credential.preset,
      expiresAt: 500,
    },
    result: { issuanceId, credential, status: "issued", secret },
    surface: "http",
    context,
  },
  {
    method: RPC_METHODS.rotateProjectCredential,
    params: { projectId, issuanceId, credentialId: credential.credentialId, expectedRevision: 1 },
    result: { issuanceId, credential: { ...credential, revision: 2 }, status: "issued", secret },
    surface: "http",
    context,
  },
  {
    method: RPC_METHODS.revokeProjectCredential,
    params: { projectId, mutationId, credentialId: credential.credentialId, expectedRevision: 1 },
    result: {
      mutationId,
      credential: { ...credential, revision: 2, status: "revoked", revokedAt: 100 },
    },
    surface: "http",
    context,
  },
  {
    method: RPC_METHODS.createReviewSession,
    params: { projectId, mutationId, label: review.label, expiresAt: 200 },
    result: { mutationId, review },
    surface: "client",
    context,
  },
  {
    method: RPC_METHODS.listReviewSessions,
    params: { projectId, limit: 2 },
    result: { projectId, limit: 2, items: [review], snapshotAt: 100, limitations: [] },
    surface: "http",
    context,
  },
  {
    method: RPC_METHODS.getReviewSession,
    params: { projectId, reviewSessionId },
    result: { review },
    surface: "client",
    context,
  },
  {
    method: RPC_METHODS.completeReviewSession,
    params: { projectId, reviewSessionId, mutationId, expectedRevision: 1 },
    result: {
      mutationId,
      review: { ...review, status: "completed", revision: 2, terminalAt: 100 },
    },
    surface: "http",
    context,
  },
  {
    method: RPC_METHODS.getReviewIssues,
    params: history,
    result: historyPage,
    surface: "http",
    context,
  },
  {
    method: RPC_METHODS.getReviewTrace,
    params: {
      projectId,
      reviewSessionId,
      runtimeSessionId: "runtime:one",
      issueId: "issue:same",
      limit: 2,
    },
    result: {
      projectId,
      reviewSessionId,
      runtimeSessionId: "runtime:one",
      issueId: "issue:same",
      trace: trace(),
    },
    surface: "client",
    context,
  },
  {
    method: RPC_METHODS.getReviewTimeline,
    params: history,
    result: { ...historyPage, items: [event("runtime:one"), event("runtime:two")] },
    surface: "client",
    context,
  },
  {
    method: RPC_METHODS.persistIssueScreenshot,
    params: { ...assetLocator, mutationId },
    result: { ...assetLocator, mutationId, status: "unavailable", reason: "session-unavailable" },
    surface: "client",
    context,
  },
  {
    method: RPC_METHODS.getIssueAsset,
    params: assetLocator,
    result: { ...assetLocator, status: "not-found" },
    surface: "client",
    context,
  },
  {
    method: RPC_METHODS.readIssueAsset,
    params: { ...assetLocator, assetId: "asset:one" },
    result: {
      ...assetLocator,
      assetId: "asset:one",
      status: "unavailable",
      reason: "object-unavailable",
    },
    surface: "client",
    context,
  },
  {
    method: RPC_METHODS.removeIssueAsset,
    params: { ...assetLocator, assetId: "asset:one", mutationId },
    result: { ...assetLocator, assetId: "asset:one", mutationId, status: "removed" },
    surface: "client",
    context,
  },
];

describe("authenticated durable Server contracts", () => {
  it.each(examples)("validates $method on its surface and correlates the response", (example) => {
    const req = {
      id: "request:1",
      type: "request" as const,
      method: example.method,
      params: example.params,
    };
    const checked = validateSaasRequest(req, example.surface);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    expect(
      isSaasResponse(
        { id: req.id, type: "response", ok: true, result: example.result },
        checked.request,
        example.context,
      ),
    ).toBe(true);
    expect(
      isSaasResponse(
        { id: "wrong", type: "response", ok: true, result: example.result },
        checked.request,
        example.context,
      ),
    ).toBe(false);
    expect(validateSaasRequest({ ...req, sessionId: "dummy" }, example.surface).ok).toBe(false);
    expect(
      validateSaasRequest(
        { ...req, params: { ...(example.params as object), principal: "operator" } },
        example.surface,
      ).ok,
    ).toBe(false);
    expect(
      isSaasResponse(
        {
          id: req.id,
          type: "response",
          ok: true,
          result: { ...(example.result as object), authority: "spoof" },
        },
        checked.request,
        example.context,
      ),
    ).toBe(false);
  });
  it("covers every route with an exact method/body pair and rejects cross-family dispatch", () => {
    for (const [path, method] of Object.entries(SAAS_HTTP_ROUTES)) {
      const example = examples.find((entry) => entry.method === method);
      expect(example).toBeDefined();
      const req = { id: "route:1", type: "request", method, params: example?.params };
      expect(validateSaasHttpRequest(req, "POST", path).ok).toBe(true);
      expect(validateSaasHttpRequest(req, "GET", path).ok).toBe(false);
      expect(
        validateSaasHttpRequest({ ...req, method: RPC_METHODS.authenticate }, "POST", path).ok,
      ).toBe(false);
    }
    expect(validateSaasHttpRequest({}, "POST", "/api/v1/unknown").ok).toBe(false);
    expect(validateSaasRequest(request(RPC_METHODS.getProject, { projectId }), "runtime").ok).toBe(
      false,
    );
    expect(validateSaasRequest(request(RPC_METHODS.authenticate, auth), "client-auth").ok).toBe(
      false,
    );
    expect(
      validateSaasRequest(request(RPC_METHODS.issueConnectionTicket, runtimeBinding), "client").ok,
    ).toBe(false);
    expect(
      validateSaasRequest(request(RPC_METHODS.getProject, { projectId }), "unknown" as SaasSurface)
        .ok,
    ).toBe(false);
  });
  it("keeps V4 local contracts while authenticated profiles explicitly govern association", () => {
    expect(PROTOCOL_VERSION).toBe(6);
    expect(isRuntimeRegistration(registration)).toBe(true);
    expect(isRuntimeSession(session.session)).toBe(true);
    expect(isRuntimeSession({ ...session.session, reviewSessionId })).toBe(false);
    expect(
      validateFoundationRequest({
        id: "legacy",
        type: "request",
        method: RPC_METHODS.runtimeRegister,
        params: registration,
      }).ok,
    ).toBe(true);
    expect(
      validatePersistentIssueRequest({
        id: "offline",
        type: "request",
        method: RPC_METHODS.getPersistentIssueScopes,
        params: {},
      }).ok,
    ).toBe(false);
    expect(isSaasBinding({ ...runtimeBinding, profile: "unknown" })).toBe(false);
    const { reviewSessionId: omitted, ...withoutReview } = runtimeBinding;
    expect(omitted).toBe(reviewSessionId);
    expect(isSaasBinding(withoutReview)).toBe(false);
    expect(isSaasBinding({ ...withoutReview, profile: "authenticated-v1" })).toBe(true);
    expect(isSaasBinding({ ...runtimeBinding, targetSessionId: "runtime:one" })).toBe(false);
    expect(isSaasBinding({ ...clientBinding, reviewSessionId })).toBe(false);
    expect(isSaasBinding({ ...clientBinding, origin: null })).toBe(true);
    expect(isSaasBinding({ ...clientBinding, origin: "https://tools.example/path" })).toBe(false);
  });
  it("bootstraps trusted project before producer construction and fails mismatched publication", () => {
    expect(ticket.binding.projectId).not.toBe(registration.appName);
    expect(result(RPC_METHODS.issueConnectionTicket, runtimeBinding, ticket)).toBe(true);
    expect(isAuthenticatedRuntimeSession(session, runtimeContext, registration)).toBe(true);
    expect(
      isAuthenticatedRuntimeSession(
        { ...session, session: { ...session.session, projectId: registration.appName } },
        runtimeContext,
        registration,
      ),
    ).toBe(false);
    expect(result(RPC_METHODS.registerAuthenticatedRuntime, registration, session, context)).toBe(
      false,
    );
    expect(
      result(
        RPC_METHODS.listAuthenticatedSessions,
        {},
        { sessions: [session, session] },
        clientContext,
      ),
    ).toBe(false);
    expect(
      result(
        RPC_METHODS.listAuthenticatedSessions,
        {},
        { sessions: [session] },
        { projectId, binding: { ...clientBinding, targetSessionId: "other" } },
      ),
    ).toBe(false);
    expect(
      result(
        RPC_METHODS.authenticate,
        auth,
        {
          binding: runtimeBinding,
          authenticatedAt: 10,
          expiresAt: 20,
          methods: [RPC_METHODS.getReviewIssues],
        },
        runtimeContext,
      ),
    ).toBe(false);
    expect(
      result(
        RPC_METHODS.authenticate,
        auth,
        { binding: runtimeBinding, authenticatedAt: 10, expiresAt: 20, methods: [] },
        clientContext,
      ),
    ).toBe(false);
  });
  it("bounds redemption time independently from connection expiry", () => {
    expect(AUTHENTICATION_DEADLINE_MS).toBe(5000);
    expect(CONNECTION_TICKET_TTL_MS).toBe(30000);
    expect(isConnectionTicketCurrent(ticket, 10)).toBe(true);
    expect(isConnectionTicketCurrent(ticket, 30009)).toBe(true);
    expect(isConnectionTicketCurrent(ticket, 30010)).toBe(false);
    expect(isConnectionTicketCurrent(ticket, 9)).toBe(false);
    expect(
      result(RPC_METHODS.issueConnectionTicket, runtimeBinding, { ...ticket, expiresAt: 30011 }),
    ).toBe(false);
    expect(
      result(RPC_METHODS.issueConnectionTicket, runtimeBinding, {
        ...ticket,
        issuedAt: Number.MAX_SAFE_INTEGER,
        expiresAt: Number.MAX_SAFE_INTEGER + 30000,
      }),
    ).toBe(false);
  });
  it("rejects malformed, oversized, non-JSON and accessor authority without getter reads", () => {
    const req = request(RPC_METHODS.getReviewIssues, history);
    const malformed = [
      null,
      [],
      {},
      { ...req, id: "x".repeat(257) },
      { ...req, params: { ...history, cursor: "x".repeat(2049) } },
      { ...req, params: { ...history, limit: 0 } },
      { ...req, params: { ...history, limit: 101 } },
      { ...req, params: { ...history, limit: 1.5 } },
      { ...req, params: { ...history, cursor: undefined } },
      { ...req, params: { ...history, projectId: " spaced " } },
    ];
    for (const value of malformed) expect(validateSaasRequest(value, "client").ok).toBe(false);
    let reads = 0;
    const hostile = { ...history };
    Object.defineProperty(hostile, "projectId", {
      enumerable: true,
      get() {
        reads++;
        return projectId;
      },
    });
    expect(validateSaasRequest({ ...req, params: hostile }, "client").ok).toBe(false);
    expect(reads).toBe(0);
    const hidden = { ...history };
    Object.defineProperty(hidden, "principal", { value: "operator" });
    expect(validateSaasRequest({ ...req, params: hidden }, "client").ok).toBe(false);
    expect(
      validateSaasRequest(
        { ...req, params: { ...history, [Symbol("authority")]: "operator" } },
        "client",
      ).ok,
    ).toBe(false);
    expect(isSaasParams(RPC_METHODS.authenticate, { ...auth, ticket: "A".repeat(513) })).toBe(
      false,
    );
    expect(
      isSaasParams(RPC_METHODS.createProject, {
        mutationId,
        name: "project",
        allowedOrigins: Array(33).fill("https://a.example"),
      }),
    ).toBe(false);
  });
  it("requires trusted project, original composite identity, stable page and request selectors", () => {
    expect(
      result(RPC_METHODS.getReviewIssues, history, historyPage, { projectId: "project:other" }),
    ).toBe(false);
    expect(
      result(RPC_METHODS.getReviewIssues, history, {
        ...historyPage,
        reviewSessionId: "review:other",
      }),
    ).toBe(false);
    expect(
      result(RPC_METHODS.getReviewIssues, history, {
        ...historyPage,
        items: [summary(), summary()],
      }),
    ).toBe(false);
    expect(
      result(RPC_METHODS.getReviewIssues, history, {
        ...historyPage,
        items: [summary("runtime:two"), summary("runtime:one")],
      }),
    ).toBe(false);
    expect(result(RPC_METHODS.getReviewIssues, history, { ...historyPage, snapshotAt: 29 })).toBe(
      false,
    );
    expect(result(RPC_METHODS.getReviewIssues, history, { ...historyPage, limit: 3 })).toBe(false);
    expect(
      result(
        RPC_METHODS.getReviewIssues,
        { ...history, cursor: "page:1" },
        { ...historyPage, cursor: "page:1", nextCursor: "page:1" },
      ),
    ).toBe(false);
    expect(
      result(RPC_METHODS.getReviewIssues, history, {
        ...historyPage,
        items: [],
        nextCursor: "page:2",
      }),
    ).toBe(false);
    expect(result(RPC_METHODS.getReviewIssues, history, { ...historyPage, items: [] })).toBe(true);
    const params = { ...history, runtimeSessionId: "runtime:one", issueId: "issue:same" };
    const { limit, ...selector } = params;
    expect(result(RPC_METHODS.getReviewTrace, params, { ...selector, trace: trace() })).toBe(true);
    expect(
      result(RPC_METHODS.getReviewTrace, params, {
        ...selector,
        runtimeSessionId: reviewSessionId,
        trace: trace(),
      }),
    ).toBe(false);
    const foreign = trace();
    foreign.issue.scope.projectId = "project:other";
    expect(result(RPC_METHODS.getReviewTrace, params, { ...selector, trace: foreign })).toBe(false);
    expect(limit).toBe(2);
  });
  it("correlates mutation intent/revision and one-time credential replay", () => {
    const params = { projectId, mutationId, expectedRevision: 1, status: "disabled" as const };
    const success = { mutationId, project: { ...project, revision: 2, status: "disabled" } };
    expect(result(RPC_METHODS.setProjectStatus, params, success)).toBe(true);
    expect(result(RPC_METHODS.setProjectStatus, params, { ...success, mutationId: "wrong" })).toBe(
      false,
    );
    expect(result(RPC_METHODS.setProjectStatus, params, { mutationId, project })).toBe(false);
    const create = {
      projectId,
      issuanceId,
      nativeClient: false,
      label: credential.label,
      preset: credential.preset,
      expiresAt: 500,
    };
    expect(
      result(RPC_METHODS.createProjectCredential, create, {
        issuanceId,
        credential,
        status: "replayed",
      }),
    ).toBe(true);
    expect(
      result(RPC_METHODS.createProjectCredential, create, {
        issuanceId,
        credential,
        status: "replayed",
        secret,
      }),
    ).toBe(false);
    expect(isProjectCredential({ ...credential, secret })).toBe(false);
    expect(
      isDurableReviewSession({ ...review, status: "completed", revision: 2, terminalAt: 201 }),
    ).toBe(false);
    expect(
      isDurableReviewSession({ ...review, status: "expired", revision: 2, terminalAt: 200 }),
    ).toBe(true);
    expect(isDurableReviewSession({ ...review, terminalAt: 100 })).toBe(false);
    expect(
      isSaasParams(RPC_METHODS.setProjectStatus, {
        ...params,
        expectedRevision: Number.MAX_SAFE_INTEGER,
      }),
    ).toBe(false);
  });
  it("reconciles a stable issuance snapshot separately from current revoked metadata", () => {
    const current = {
      ...credential,
      issuanceId: "issuance:later",
      revision: 3,
      status: "revoked",
      revokedAt: 200,
    };
    expect(
      result(
        RPC_METHODS.getCredentialIssuance,
        { projectId, issuanceId },
        { issuanceId, credential },
      ),
    ).toBe(true);
    expect(
      result(
        RPC_METHODS.getProjectCredential,
        { projectId, credentialId: credential.credentialId },
        { credential: current },
      ),
    ).toBe(true);
    expect(
      result(
        RPC_METHODS.getCredentialIssuance,
        { projectId, issuanceId },
        { issuanceId, credential: current },
      ),
    ).toBe(false);
    expect(
      result(
        RPC_METHODS.getCredentialIssuance,
        { projectId, issuanceId },
        { issuanceId, credential, secret },
      ),
    ).toBe(false);
    expect(
      result(
        RPC_METHODS.getCredentialIssuance,
        { projectId, issuanceId },
        { issuanceId: "wrong", credential },
      ),
    ).toBe(false);
    expect(
      result(
        RPC_METHODS.getProjectCredential,
        { projectId, credentialId: "other" },
        { credential: current },
      ),
    ).toBe(false);
  });
  it("keeps failure reason/retry/status tuples exact and response IDs mandatory", () => {
    for (const [kind, failure] of Object.entries(SAAS_FAILURES)) {
      const error = createSaasError(kind as keyof typeof SAAS_FAILURES);
      expect(isSaasError(error)).toBe(true);
      expect(saasErrorHttpStatus(error)).toBe(failure.httpStatus);
      expect(isSaasError({ ...error, data: { reason: failure.reason, retry: "forged" } })).toBe(
        false,
      );
    }
    const req = request(RPC_METHODS.getReviewIssues, history);
    const error = createSaasError("missing");
    expect(
      isSaasResponse(
        { id: req.id, type: "response", ok: false, error: createSaasError("unknown") },
        req,
        context,
      ),
    ).toBe(false);
    expect(isSaasResponse({ id: req.id, type: "response", ok: false, error }, req, context)).toBe(
      true,
    );
    expect(
      isSaasResponse(
        { id: req.id, type: "response", ok: false, error, result: historyPage },
        req,
        context,
      ),
    ).toBe(false);
  });
});

// Canonical result types remain available through the family map.
export type DurableIssueResult = SaasResult<"server.get_review_issues">;
