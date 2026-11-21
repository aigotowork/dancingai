import { IncidentActionError, type IncidentActionName } from "./public-actions";

/** Private owner lifecycle. React calls commit/dispose; public handles contain guarded methods only. */
export function createActionOwner() {
  let committed: object | null = null;
  let currentScope: unknown;
  let lifetime: AbortController | undefined;
  const inFlight = new Set<IncidentActionName>();
  return {
    commit(token: object, scope?: unknown) {
      if (!lifetime || lifetime.signal.aborted || currentScope !== scope) {
        lifetime?.abort();
        lifetime = new AbortController();
        currentScope = scope;
      }
      committed = token;
    },
    dispose() {
      committed = null;
      lifetime?.abort();
    },
    method(name: IncidentActionName, token: object, enabled: boolean, action: () => Promise<void>) {
      return function invoke(...args: readonly unknown[]): Promise<void> {
        if (args.length !== 0) return Promise.reject(new IncidentActionError("invalid-arguments"));
        if (committed !== token || !lifetime || lifetime.signal.aborted) {
          return Promise.reject(new IncidentActionError("stale"));
        }
        if (!enabled) return Promise.reject(new IncidentActionError("unavailable"));
        if (inFlight.has(name)) return Promise.reject(new IncidentActionError("pending"));
        inFlight.add(name);
        const signal = lifetime.signal;
        return new Promise<void>((resolve, reject) => {
          const abort = () => reject(new IncidentActionError("stale"));
          signal.addEventListener("abort", abort, { once: true });
          try {
            Promise.resolve(action())
              .then(resolve, reject)
              .finally(() => signal.removeEventListener("abort", abort));
          } catch (error) {
            signal.removeEventListener("abort", abort);
            reject(error);
          }
        }).finally(() => {
          inFlight.delete(name);
        });
      };
    },
  };
}

/** Business failures render through resource state; visible buttons also observe lifecycle rejection. */
export function runVisibleAction(action: () => Promise<void>): void {
  void action().catch(() => undefined);
}
