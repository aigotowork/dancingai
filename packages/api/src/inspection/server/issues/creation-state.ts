import type { StorageScope } from "../storage/types.js";

/**
 * @aiPurpose Owns per-scope creation ordering for one Issue application lifetime.
 * @aiUsage Serialize create/promote with run; producer receipts own original retry facts.
 */
export class IssueCreationState {
  readonly #queues = new Map<string, Map<string, Promise<void>>>();

  async run<T>(scope: StorageScope, operation: () => Promise<T>): Promise<T> {
    const queueByProject = this.#queues.get(scope.sessionId) ?? new Map<string, Promise<void>>();
    const predecessor = queueByProject.get(scope.projectId) ?? Promise.resolve();
    const run = predecessor.catch(() => undefined).then(operation);
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    queueByProject.set(scope.projectId, settled);
    this.#queues.set(scope.sessionId, queueByProject);
    try {
      return await run;
    } finally {
      if (queueByProject.get(scope.projectId) === settled) queueByProject.delete(scope.projectId);
      if (queueByProject.size === 0) this.#queues.delete(scope.sessionId);
    }
  }

  closeSession(sessionId: string): void {
    this.#queues.delete(sessionId);
  }

  clear(): void {
    this.#queues.clear();
  }
}
