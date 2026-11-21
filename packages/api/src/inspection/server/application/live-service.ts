import { ServerServiceError } from "../domain/service-failure.js";
import type { ProjectPermission } from "../domain/service-model.js";
import { StorageError } from "../storage/errors.js";
import type { ServiceTransaction } from "../storage/repository-ports.js";
import type { ContextAuthority } from "./context.js";
import type { LiveService, ServiceContext } from "./contracts.js";
import { activity, review, transaction } from "./service-operations.js";

/** Reuses the sole canonical evidence authority after transport/Core correlation. */
export function createLiveService(authority: ContextAuthority): LiveService {
  async function run<T>(
    context: ServiceContext,
    runtime: string,
    permission: ProjectPermission,
    write: boolean,
    work: (tx: ServiceTransaction, project: string) => Promise<T>,
  ): Promise<T> {
    return transaction(
      authority,
      context,
      permission,
      async (tx) => {
        const project = authority.project(context);
        const grant = authority.grant(context);
        if (grant.targetSessionId !== undefined && grant.targetSessionId !== runtime)
          throw new ServerServiceError("not-found");
        const binding = await tx.get("bindings", project, runtime);
        if (!binding || (grant.profile === "durable-v1" && !binding.reviewSessionId))
          throw new ServerServiceError("not-found");
        if (binding.reviewSessionId)
          await review(tx, project, binding.reviewSessionId, authority.clock.now(), true);
        return work(tx, project);
      },
      write,
    );
  }
  return {
    readAnnotation: (context, runtime, issueId) => run(context, runtime, 'history:read', false, async (tx, project) =>
      (await tx.evidence(project)).issues.readAnnotation!({projectId: project, sessionId: runtime}, issueId)),
    handleAnnotation: (context, runtime, issueId, input) => run(context, runtime, 'issue:write', true, async (tx, project) =>
      (await tx.evidence(project)).issues.handleAnnotation!({projectId: project, sessionId: runtime}, issueId, input)),
    replyAnnotation: (context, runtime, issueId, input) => run(context, runtime, 'issue:write', true, async (tx, project) =>
      (await tx.evidence(project)).issues.replyAnnotation!({projectId: project, sessionId: runtime}, issueId, input)),
    create: (context, runtime, bundle) =>
      run(context, runtime, "issue:write", true, async (tx, project) => {
        if (bundle.issue.scope.projectId !== project || bundle.issue.scope.sessionId !== runtime)
          throw new ServerServiceError("not-found");
        const evidence = await tx.evidence(project);
        const result = await evidence.issues.create(
          { projectId: project, sessionId: runtime },
          bundle.issue,
          bundle.events,
          bundle.screenshots ?? [],
          [],
          bundle.annotation,
        );
        if (result.status === "created")
          await activity(
            tx,
            authority,
            context,
            "issue-retained",
            (await tx.get("bindings", project, runtime))?.reviewSessionId,
          );
        return result;
      }),
    list: (context, runtime, params) =>
      run(context, runtime, "history:read", false, async (tx, project) =>
        (await tx.evidence(project)).issues.list(
          { projectId: project, sessionId: runtime },
          params,
        ),
      ),
    trace: (context, runtime, params) =>
      run(context, runtime, "history:read", false, async (tx, project) => {
        try {
          return await (await tx.evidence(project)).issues.trace(
            { projectId: project, sessionId: runtime },
            params,
          );
        } catch (error) {
          // An identical realm-local ID in another runtime is absent in this authorized scope.
          if (error instanceof StorageError && error.code === "STORAGE_SCOPE_DENIED")
            return {
              status: "not-found",
              projectId: project,
              sessionId: runtime,
              issueId: params.issueId,
            };
          throw error;
        }
      }),
    resolve: (context, runtime, params) =>
      run(context, runtime, "issue:write", true, async (tx, project) =>
        (await tx.evidence(project)).issues.resolve(
          { projectId: project, sessionId: runtime },
          params,
        ),
      ),
    recent: (context, runtime, params) =>
      run(context, runtime, "history:read", false, async (tx, project) =>
        (await tx.evidence(project)).timeline.recent(
          { projectId: project, sessionId: runtime },
          params,
        ),
      ),
  };
}
