import { ServerServiceError } from "../domain/service-failure.js";
import { defaultServiceClock, defaultServiceCrypto } from "../infrastructure/service-crypto.js";
import { createAuthService } from "./auth-service.js";
import { ContextAuthority } from "./context.js";
import type { FoundationOptions, ServerServiceFoundation } from "./contracts.js";
import { createIssueService } from "./issue-service.js";
import { createLegacyImporter } from "./legacy-import.js";
import { createLiveService } from "./live-service.js";
import { createOperationsRunner } from "./operations-runner.js";
import { createProjectService } from "./project-service.js";
import { createReviewSessionService } from "./review-session-service.js";
import { page, recordKey, textId, transaction } from "./service-operations.js";

/** Composes one authenticated programmatic foundation; it does not publish HTTP/WS handlers. */
export function createServerServiceFoundation(options: FoundationOptions): ServerServiceFoundation {
  if (
    !options.repositories ||
    typeof options.operatorSecret !== "string" ||
    options.operatorSecret.length < 32 ||
    options.operatorSecret.length > 4096 ||
    "storage" in options ||
    "storageMode" in options ||
    "storageDir" in options
  )
    throw new ServerServiceError(
      "invalid-input",
      "Provide one repository authority and a strong operator secret",
    );
  const crypto = options.crypto ?? defaultServiceCrypto;
  const clock = options.clock ?? defaultServiceClock;
  const authority = new ContextAuthority(
    options.repositories,
    crypto,
    clock,
    crypto.digest(options.operatorSecret),
  );
  const auth = createAuthService(authority);
  const operations = createOperationsRunner(
    authority,
    options.operations ?? {},
    options.operatorSecret,
  );
  const projects = createProjectService(authority);
  const reviews = createReviewSessionService(authority, options.instanceId ?? crypto.id());
  let opened = false;
  let disposed = false;
  return {
    retention: operations.retention,
    assets: operations.assets,
    deliveries: operations.deliveries,
    subscribeInvalidation(listener) {
      authority.listeners.add(listener);
      return () => {
        authority.listeners.delete(listener);
      };
    },
    live: createLiveService(authority),
    async open() {
      if (disposed) throw new ServerServiceError("unavailable");
      if (opened) return;
      await options.repositories.open();
      authority.setOpen(true);
      opened = true;
      operations.start();
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      await operations.stop();
      authority.setOpen(false);
      await options.repositories.dispose();
    },
    authenticateOperator: (secret, request) => authority.operator(secret, request),
    authenticate: auth.authenticate,
    async forProject(operator, projectId) {
      authority.assertOperator(operator);
      const parent = authority.grant(operator);
      textId(projectId);
      return options.repositories.read(projectId, async (tx) => {
        if (!(await tx.get("projects", projectId, projectId)))
          throw new ServerServiceError("not-found");
        authority.assertOperator(operator);
        return authority.issue(
          operator.principalId,
          { provenance: "operator", projectId },
          { requestId: operator.requestId, ...(parent.signal ? { signal: parent.signal } : {}) },
          parent.deadline,
        );
      });
    },
    projects: {
      ...projects,
      async setStatus(context, projectId, input) {
        const result = await projects.setStatus(context, projectId, input);
        if (result.status === "disabled") authority.invalidate({ projectId });
        return result;
      },
      async setOrigins(context, projectId, input) {
        const result = await projects.setOrigins(context, projectId, input);
        authority.invalidate({ projectId });
        return result;
      },
    },
    auth: {
      ...auth.service,
      async rotateCredential(context, id, revision, issuance) {
        const result = await auth.service.rotateCredential(context, id, revision, issuance);
        authority.invalidate({ projectId: authority.project(context), credentialId: id });
        return result;
      },
      async revokeCredential(context, id, revision, mutationId) {
        const result = await auth.service.revokeCredential(context, id, revision, mutationId);
        authority.invalidate({ projectId: authority.project(context), credentialId: id });
        return result;
      },
    },
    reviews: {
      ...reviews,
      async complete(context, input) {
        const result = await reviews.complete(context, input);
        authority.invalidate({ projectId: authority.project(context), reviewSessionId: result.id });
        return result;
      },
      async expireDue(context) {
        const count = await reviews.expireDue(context);
        // Exact current checks in the gateway sweep discover which runtime reviews expired.
        return count;
      },
    },
    issues: createIssueService(authority),
    activity: (context, request = {}) =>
      transaction(
        authority,
        context,
        "history:read",
        async (tx) => {
          const withdrawn = new Set(
            (await tx.list("retention", authority.project(context)))
              .filter((r) => r.kind === "review")
              .map((r) => r.reviewSessionId),
          );
          return page(
            (await tx.list("activities", authority.project(context))).filter(
              (a) => !a.reviewSessionId || !withdrawn.has(a.reviewSessionId),
            ),
            request,
            JSON.stringify([authority.project(context), "activity"]),
            clock.now(),
            recordKey,
          );
        },
        false,
      ),
    importLegacyFile: createLegacyImporter(authority),
  };
}
