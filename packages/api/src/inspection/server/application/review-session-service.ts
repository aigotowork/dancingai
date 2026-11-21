import { bindingRetentionId, reviewRetentionId } from "../domain/retention-model.js";
import { ServerServiceError } from "../domain/service-failure.js";
import type { ContextAuthority } from "./context.js";
import type { ServerServiceFoundation } from "./contracts.js";
import {
  activity,
  mutation,
  page,
  recordKey,
  review,
  textId,
  transaction,
} from "./service-operations.js";

export function createReviewSessionService(
  authority: ContextAuthority,
  instanceId: string,
): ServerServiceFoundation["reviews"] {
  return {
    create: (context, input) =>
      transaction(authority, context, "review:write", async (tx) => {
        const result = await mutation(
          authority,
          tx,
          context,
          "review-create",
          "new",
          input.mutationId,
          input,
          async () => {
            textId(input.label);
            const now = authority.clock.now();
            if (
              input.expiresAt !== undefined &&
              (!Number.isSafeInteger(input.expiresAt) || input.expiresAt <= now)
            )
              throw new ServerServiceError("invalid-input");
            const record = {
              id: authority.crypto.id(),
              projectId: authority.project(context),
              label: input.label,
              creatorId: context.principalId,
              status: "open" as const,
              revision: 1,
              createdAt: now,
              ...(input.expiresAt === undefined ? {} : { expiresAt: input.expiresAt }),
            };
            if (await tx.get("retention", record.projectId, reviewRetentionId(record.id)))
              throw new ServerServiceError("conflict");
            await tx.put("reviews", record);
            await activity(tx, authority, context, "review-created", record.id);
            return record;
          },
        );
        await review(tx, authority.project(context), result.id, authority.clock.now());
        return result;
      }),
    get: (context, id) =>
      transaction(
        authority,
        context,
        "history:read",
        (tx) => review(tx, authority.project(context), id, authority.clock.now()),
        false,
      ),
    list: (context, options = {}) =>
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
            (await tx.list("reviews", authority.project(context))).filter(
              (r) => !withdrawn.has(r.id),
            ),
            options,
            JSON.stringify([authority.project(context), "reviews"]),
            authority.clock.now(),
            recordKey,
          );
        },
        false,
      ),
    complete: (context, input) =>
      transaction(authority, context, "review:write", async (tx) => {
        await review(tx, authority.project(context), input.reviewSessionId, authority.clock.now());
        return mutation(
          authority,
          tx,
          context,
          "review-complete",
          input.reviewSessionId,
          input.mutationId,
          input,
          async () => {
            const current = await review(
              tx,
              authority.project(context),
              input.reviewSessionId,
              authority.clock.now(),
              true,
            );
            if (current.revision !== input.expectedRevision)
              throw new ServerServiceError("conflict");
            const next = {
              ...current,
              status: "completed" as const,
              revision: current.revision + 1,
              terminalAt: authority.clock.now(),
            };
            await tx.put("reviews", next);
            await activity(tx, authority, context, "review-completed", current.id);
            return next;
          },
        );
      }),
    bindRuntime: (context, input) =>
      transaction(authority, context, "runtime:attach", async (tx) => {
        const projectId = authority.project(context);
        const grant = authority.grant(context);
        if (grant.provenance === "ticket" && grant.reviewSessionId !== input.reviewSessionId)
          throw new ServerServiceError("not-found");
        if (input.reviewSessionId !== undefined)
          await review(tx, projectId, input.reviewSessionId, authority.clock.now(), true);
        else if (grant.profile === "durable-v1") throw new ServerServiceError("invalid-input");
        const id =
          input.runtimeSessionId === undefined
            ? authority.crypto.id()
            : textId(input.runtimeSessionId);
        const existing = await tx.get("bindings", projectId, id);
        if (await tx.get("retention", projectId, bindingRetentionId(id)))
          throw new ServerServiceError("not-found");
        if (existing) {
          if (existing.reviewSessionId !== input.reviewSessionId)
            throw new ServerServiceError("conflict");
          return existing;
        }
        const binding = {
          id,
          projectId,
          ...(input.reviewSessionId === undefined
            ? {}
            : { reviewSessionId: input.reviewSessionId }),
          instanceId,
          createdAt: authority.clock.now(),
        };
        await tx.put("bindings", binding);
        return binding;
      }),
    expireDue: (context) =>
      transaction(authority, context, "review:write", async (tx) => {
        let count = 0;
        const now = authority.clock.now();
        for (const current of await tx.list("reviews", authority.project(context)))
          if (
            current.status === "open" &&
            current.expiresAt !== undefined &&
            current.expiresAt <= now
          ) {
            await tx.put("reviews", {
              ...current,
              status: "expired",
              revision: current.revision + 1,
              terminalAt: now,
            });
            await activity(tx, authority, context, "review-expired", current.id);
            count++;
          }
        return count;
      }),
  };
}
