/** @aiPurpose Fence stale view reads while leaving submitted effects and their recovery with original domain owners. */
import type { ObjectLocation, ReadTicket } from './contracts.ts';
import type { SourceLease } from './scope.ts';

/** @aiPurpose Fence the latest read for one exact original selection and source lease. @aiUsage Call begin before a read, check isCurrent immediately before synchronous view publication, and dispose on unmount; never discard original write receipts through this fence. */
export function createReadFence<L>(lease: SourceLease<unknown>, initial: ObjectLocation<L>, key: (location: ObjectLocation<L>) => string) {
  let identity = validate(initial);
  let epoch = 0;
  let disposed = false;
  let pending: AbortController | undefined;
  function validate(location: ObjectLocation<L>): string {
    if (location.module !== lease.selection.module || location.source !== lease.selection.source) {
      throw new Error('Read location does not belong to the borrowed source');
    }
    return key(location);
  }
  function invalidate(): void { epoch++; pending?.abort(); pending = undefined; }
  lease.signal.addEventListener('abort', invalidate);
  function select(location: ObjectLocation<L>): void {
    const next = validate(location);
    invalidate();
    identity = next;
  }
  function begin(): ReadTicket {
    invalidate();
    const controller = new AbortController();
    pending = controller;
    const started = epoch;
    const target = identity;
    if (disposed || !lease.isCurrent()) controller.abort();
    return Object.freeze({ signal: controller.signal,
      isCurrent: () => !disposed && !controller.signal.aborted && lease.isCurrent() && epoch === started && identity === target,
    });
  }
  function dispose(): void {
    if (disposed) return;
    disposed = true;
    invalidate();
    lease.signal.removeEventListener('abort', invalidate);
  }
  return { select, begin, dispose };
}
