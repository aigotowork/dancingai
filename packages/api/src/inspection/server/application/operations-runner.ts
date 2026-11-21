import { ServerServiceError } from "../domain/service-failure.js";
import { createAssetService } from "./asset-service.js";
import type { ContextAuthority } from "./context.js";
import { createEventDelivery } from "./event-delivery.js";
import type { OperationsOptions } from "./operations-contracts.js";
import { batchLimit, diagnostic, operationsPolicy } from "./operations-policy.js";
import { createReviewRetention } from "./review-retention.js";

/** One owner for manual/automatic operation admission, cancellation and shutdown drain. */
export function createOperationsRunner(
  authority: ContextAuthority,
  options: OperationsOptions,
  operatorSecret: string,
) {
  operationsPolicy(options);
  const worker = options.worker;
  if (
    worker &&
    (!Number.isSafeInteger(worker.intervalMs) ||
      worker.intervalMs < 10 ||
      worker.intervalMs > 3600000)
  )
    throw new ServerServiceError("invalid-input");
  if (worker) batchLimit(worker.batchLimit);
  const abort = new AbortController();
  const pending = new Set<Promise<unknown>>();
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const track = <T extends object>(service: T): T =>
    Object.fromEntries(
      Object.entries(service).map(([name, method]) => [
        name,
        (...args: unknown[]) => {
          if (stopped) return Promise.reject(new ServerServiceError("unavailable"));
          const task = Promise.resolve().then(() =>
            (method as (...values: unknown[]) => Promise<unknown>)(...args),
          );
          pending.add(task);
          void task.then(
            () => pending.delete(task),
            () => pending.delete(task),
          );
          return task;
        },
      ]),
    ) as T;
  const assets = track(createAssetService(authority, options, abort.signal));
  const deliveries = track(createEventDelivery(authority, options, abort.signal));
  const retention = track(createReviewRetention(authority, options, assets, abort.signal));
  let projectOffset = 0;
  const runStage = async (work: () => Promise<unknown>) => {
    if (stopped) return;
    try {
      await work();
    } catch {
      diagnostic(options, { operation: "worker", outcome: "failure" });
    }
  };
  const tick = async () => {
    try {
      if (stopped) return;
      // A full retention quota must not starve unrelated blob repair or delivery work.
      await runStage(async () => {
        const projects = await authority.repositories.read(undefined, (tx) => tx.projectIds());
        const projectId = projects[projectOffset % Math.max(1, projects.length)];
        projectOffset++;
        if (projectId && !stopped)
          await retention.run(authority.operator(operatorSecret), {
            projectId,
            ...(worker && worker.batchLimit !== undefined ? { limit: worker.batchLimit } : {}),
          });
      });
      if (options.blobStore)
        await runStage(() =>
          assets.sweep(authority.operator(operatorSecret), worker ? worker.batchLimit : undefined),
        );
      if (options.publisher && !stopped)
        await runStage(() =>
          deliveries.dispatchDue(
            authority.operator(operatorSecret),
            worker ? worker.batchLimit : undefined,
          ),
        );
    } finally {
      if (!stopped && worker) {
        timer = setTimeout(() => {
          void tick();
        }, worker.intervalMs);
        timer.unref();
      }
    }
  };
  return {
    assets,
    deliveries,
    retention,
    start() {
      if (worker && !stopped && !timer) {
        timer = setTimeout(() => {
          void tick();
        }, worker.intervalMs);
        timer.unref();
      }
    },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      abort.abort();
      await Promise.allSettled([...pending]);
    },
  };
}
