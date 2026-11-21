/** @aiPurpose Coordinate domain-authorized delivery around shared lease transitions and atomic repository writes. */
import { claimDelivery, type DeliveryClaim, isDeliveryDue, settleDelivery } from "../../../events/index.js";
import type { DeliveryRecord, DestinationRecord } from "../domain/operations-model.js";
import { reviewRetentionId } from "../domain/retention-model.js";
import { ServerServiceError } from "../domain/service-failure.js";
import type { ActivityRecord } from "../domain/service-model.js";
import type { ServiceTransaction } from "../storage/repository-ports.js";
import type { ContextAuthority } from "./context.js";
import type { EventDeliveryService, OperationsOptions } from "./operations-contracts.js";
import { batchLimit, diagnostic, operationSignal, operationsPolicy } from "./operations-policy.js";
import { activity, page, recordKey, textId, transaction } from "./service-operations.js";

/** Called inside the primary write; event and delivery identity commit atomically. */
export async function enqueueActivity(
  tx: ServiceTransaction,
  authority: ContextAuthority,
  event: ActivityRecord,
): Promise<void> {
  for (const destination of await tx.list("destinations", event.projectId)) {
    if (!destination.enabled) continue;
    await tx.put("deliveries", {
      id: authority.crypto.id(),
      projectId: event.projectId,
      createdAt: event.createdAt,
      eventId: event.id,
      destinationId: destination.id,
      status: "pending",
      attempts: 0,
      nextAttemptAt: event.createdAt,
    });
  }
}

/** Durable at-least-once delivery; publisher owns only a single external attempt. */
export function createEventDelivery(
  authority: ContextAuthority,
  options: OperationsOptions,
  shutdown: AbortSignal,
): EventDeliveryService {
  const policy = operationsPolicy(options);
  const publisher = () => {
    if (!options.publisher)
      throw new ServerServiceError("unavailable", "Event publisher is not configured");
    return options.publisher;
  };
  return {
    configure: (context, input) => {
      publisher().validateDestination(input.url, input.keyId);
      return transaction(authority, context, "project:admin", async (tx) => {
        const projectId = authority.project(context);
        const previous = input.destinationId
          ? await tx.get("destinations", projectId, textId(input.destinationId))
          : undefined;
        if (input.destinationId && !previous) throw new ServerServiceError("not-found");
        if (previous && input.expectedRevision !== previous.revision)
          throw new ServerServiceError("conflict");
        const next: DestinationRecord = {
          id: previous?.id ?? authority.crypto.id(),
          projectId,
          createdAt: previous?.createdAt ?? authority.clock.now(),
          url: input.url,
          keyId: textId(input.keyId),
          enabled: input.enabled,
          revision: (previous?.revision ?? 0) + 1,
        };
        await tx.put("destinations", next);
        await activity(tx, authority, context, "delivery-destination-configured");
        return next;
      });
    },
    destinations: (context) =>
      transaction(
        authority,
        context,
        "project:admin",
        (tx) => tx.list("destinations", authority.project(context)),
        false,
      ),
    list: (context, options = {}) =>
      transaction(
        authority,
        context,
        "project:admin",
        async (tx) => {
          const projectId = authority.project(context);
          const withdrawn = new Set(
            (await tx.list("retention", projectId))
              .filter((r) => r.kind === "review")
              .map((r) => r.reviewSessionId),
          );
          const hiddenEvents = new Set(
            (await tx.list("activities", projectId))
              .filter((e) => e.reviewSessionId && withdrawn.has(e.reviewSessionId))
              .map((e) => e.id),
          );
          return page(
            (await tx.list("deliveries", projectId)).filter((d) => !hiddenEvents.has(d.eventId)),
            options,
            JSON.stringify([authority.project(context), "deliveries"]),
            authority.clock.now(),
            recordKey,
          );
        },
        false,
      ),
    retry: (context, id) =>
      transaction(authority, context, "project:admin", async (tx) => {
        const projectId = authority.project(context);
        const prior = await tx.get("deliveries", projectId, textId(id));
        if (!prior) throw new ServerServiceError("not-found");
        const event = await tx.get("activities", projectId, prior.eventId);
        if (
          event?.reviewSessionId &&
          (await tx.get("retention", projectId, reviewRetentionId(event.reviewSessionId)))
        )
          throw new ServerServiceError("not-found");
        if (prior.status !== "failed") throw new ServerServiceError("conflict");
        const next: DeliveryRecord = {
          id: prior.id,
          projectId,
          createdAt: prior.createdAt,
          eventId: prior.eventId,
          destinationId: prior.destinationId,
          status: "pending",
          attempts: 0,
          nextAttemptAt: authority.clock.now(),
        };
        await tx.put("deliveries", next);
        return next;
      }),
    async dispatchDue(operator, limit) {
      authority.assertOperator(operator);
      const port = publisher();
      const bound = batchLimit(limit);
      const claimed = await authority.repositories.transaction(undefined, async (tx) => {
        const claims: {
          delivery: DeliveryClaim<DeliveryRecord>;
          destination: DestinationRecord;
          event: ActivityRecord;
        }[] = [];
        let considered = 0;
        for (const projectId of await tx.projectIds()) {
          if ((await tx.get("projects", projectId, projectId))?.status !== "active") continue;
          const rows = (await tx.list("deliveries", projectId)).sort(
            (a, b) => a.nextAttemptAt - b.nextAttemptAt || a.id.localeCompare(b.id),
          );
          for (const row of rows) {
            if (considered >= bound) break;
            const now = authority.clock.now();
            if (!isDeliveryDue(row, now)) continue;
            considered++;
            const destination = await tx.get("destinations", projectId, row.destinationId);
            const event = await tx.get("activities", projectId, row.eventId);
            if (
              event?.reviewSessionId &&
              (await tx.get("retention", projectId, reviewRetentionId(event.reviewSessionId)))
            )
              continue;
            const { leaseToken: _token, leaseUntil: _until, ...base } = row;
            if (!destination?.enabled || !event || row.attempts >= policy.maxAttempts) {
              await tx.put("deliveries", {
                ...base,
                status: "failed",
                lastFailure: destination?.enabled ? "timeout" : "configuration",
              });
              continue;
            }
            const delivery = claimDelivery(row, now, authority.crypto.id(), policy);
            if (!delivery) continue;
            await tx.put("deliveries", delivery);
            claims.push({ delivery, destination, event });
          }
          if (considered >= bound) break;
        }
        authority.assertOperator(operator);
        return claims;
      });
      // Concurrent sends share one bounded batch; queued work cannot outlive its claim before starting.
      await Promise.all(
        claimed.map(async ({ delivery, destination, event }) => {
          let failure: DeliveryRecord["lastFailure"] | undefined;
          try {
            const current = await authority.repositories.read(delivery.projectId, async (tx) => {
              authority.assertOperator(operator);
              const project = await tx.get("projects", delivery.projectId, delivery.projectId);
              const configured = await tx.get("destinations", delivery.projectId, destination.id);
              if (
                event.reviewSessionId &&
                (await tx.get(
                  "retention",
                  delivery.projectId,
                  reviewRetentionId(event.reviewSessionId),
                ))
              )
                return false;
              return (
                project?.status === "active" &&
                configured?.enabled &&
                configured.revision === destination.revision
              );
            });
            if (!current) failure = "configuration";
            else
              await port.publish(
                destination,
                delivery,
                event,
                operationSignal(authority, operator, policy.ioTimeoutMs, shutdown),
              );
          } catch {
            failure = shutdown.aborted ? "timeout" : "unavailable";
          }
          await authority.repositories.transaction(delivery.projectId, async (tx) => {
            const current = await tx.get("deliveries", delivery.projectId, delivery.id);
            const next = settleDelivery(
              current,
              delivery.leaseToken,
              authority.clock.now(),
              failure === undefined,
              policy,
            );
            if (!next) return;
            const { lastFailure: _failure, ...base } = next;
            await tx.put(
              "deliveries",
              failure === undefined ? base : { ...base, lastFailure: failure },
            );
          });
          diagnostic(options, {
            operation: "delivery",
            outcome: failure ? "failure" : "success",
            projectId: delivery.projectId,
            recordId: delivery.id,
            requestId: event.requestId,
          });
        }),
      );
      return claimed.length;
    },
  };
}
