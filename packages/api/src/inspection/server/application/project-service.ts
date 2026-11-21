import { ServerServiceError } from "../domain/service-failure.js";
import type { ContextAuthority } from "./context.js";
import type { ServerServiceFoundation } from "./contracts.js";
import { activity, mutation, origins, textId } from "./service-operations.js";

export function createProjectService(
  authority: ContextAuthority,
): ServerServiceFoundation["projects"] {
  return {
    async create(operator, input) {
      authority.assertOperator(operator);
      textId(input.name);
      textId(input.mutationId);
      const allowedOrigins = origins(input.allowedOrigins);
      const projectId = `project_${authority.crypto.digest(JSON.stringify([operator.principalId, input.mutationId])).slice(0, 32)}`;
      const context = authority.issue(operator.principalId, { provenance: "operator", projectId });
      return authority.repositories.transaction(projectId, (tx) =>
        mutation(
          authority,
          tx,
          context,
          "project-create",
          projectId,
          input.mutationId,
          input,
          async () => {
            if (await tx.get("projects", projectId, projectId))
              throw new ServerServiceError("conflict");
            const project = {
              id: projectId,
              projectId,
              name: input.name,
              allowedOrigins,
              status: "active" as const,
              revision: 1,
              createdAt: authority.clock.now(),
            };
            await tx.put("projects", project);
            await activity(tx, authority, context, "project-created");
            authority.assertOperator(operator);
            return project;
          },
        ),
      );
    },
    get: (context) => {
      const scope = authority.project(context);
      return authority.repositories.read(scope, async (tx) => {
        await authority.authorize(context, tx, "history:read", true);
        const value = await tx.get("projects", scope, scope);
        if (!value) throw new ServerServiceError("not-found");
        await authority.authorize(context, tx, "history:read", true);
        return value;
      });
    },
    async setStatus(operator, projectId, input) {
      authority.assertOperator(operator);
      textId(projectId);
      if (!["active", "disabled"].includes(input.status))
        throw new ServerServiceError("invalid-input");
      const context = authority.issue(operator.principalId, { provenance: "operator", projectId });
      return authority.repositories.transaction(projectId, async (tx) => {
        await authority.authorize(context, tx, "project:admin", true);
        const result = await mutation(
          authority,
          tx,
          context,
          "project-status",
          projectId,
          input.mutationId,
          input,
          async () => {
            const project = await tx.get("projects", projectId, projectId);
            if (!project || project.revision !== input.expectedRevision)
              throw new ServerServiceError("conflict");
            const next = { ...project, status: input.status, revision: project.revision + 1 };
            await tx.put("projects", next);
            await activity(tx, authority, context, "project-status");
            return next;
          },
        );
        authority.assertOperator(operator);
        return result;
      });
    },
    async setOrigins(operator, projectId, input) {
      authority.assertOperator(operator);
      textId(projectId);
      if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 1)
        throw new ServerServiceError("invalid-input");
      const allowedOrigins = origins(input.allowedOrigins);
      const context = authority.issue(operator.principalId, { provenance: "operator", projectId });
      return authority.repositories.transaction(projectId, async (tx) => {
        await authority.authorize(context, tx, "project:admin", true);
        const result = await mutation(
          authority,
          tx,
          context,
          "project-origins",
          projectId,
          input.mutationId,
          input,
          async () => {
            const project = await tx.get("projects", projectId, projectId);
            if (!project || project.revision !== input.expectedRevision)
              throw new ServerServiceError("conflict");
            const next = { ...project, allowedOrigins, revision: project.revision + 1 };
            await tx.put("projects", next);
            await activity(tx, authority, context, "project-origins");
            return next;
          },
        );
        authority.assertOperator(operator);
        return result;
      });
    },
  };
}
