/** @aiPurpose Stop client admission and drain original calls before releasing connection-owned providers. */
import {isContractProcedure, type AnyContractRouter, type ContractRouterClient} from '@orpc/contract';
/** @aiPurpose Track a contract-derived client without changing operation semantics. @aiUsage Cleanup runs once after all admitted calls settle, including rejected and unknown outcomes. */
export function managedClient<T extends AnyContractRouter>(contract: T, client: ContractRouterClient<T>, cleanup: () => Promise<void> = async () => {}) {
  const pending = new Set<Promise<unknown>>();
  let stopped = false, closing: Promise<void> | undefined;
  function wrap(node: AnyContractRouter, target: any): any {
    if (isContractProcedure(node)) return (...args: unknown[]) => {
      if (stopped) return Promise.reject(new Error('API connection is closed'));
      const work = Promise.resolve().then(() => target(...args));
      pending.add(work); void work.then(() => pending.delete(work), () => pending.delete(work));
      return work;
    };
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, wrap(value, target[key])]));
  }
  return {client: wrap(contract, client) as ContractRouterClient<T>, close() {
    stopped = true;
    return closing ??= (async () => {while (pending.size) await Promise.allSettled([...pending]); await cleanup();})();
  }};
}
