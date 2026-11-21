/** @aiPurpose Coordinate selected source admission and release borrowed observers without controlling domain execution. */
import type { BorrowedSource, SourceAvailability, SourceSelection, WorkScope } from './contracts.ts';
import { snapshotScope } from './navigation.ts';

/** @aiPurpose Report resource cleanup failures without restoring withdrawn authority. @aiUsage Host displays/logs original failures; release is attempted once and not automatically replayed. */
export interface ReleaseFailure { readonly selection: SourceSelection; readonly error: unknown }

/** @aiPurpose Expose an admitted original client with a local lifetime check. @aiUsage Recheck current admission before actions; the original provider still enforces its own authority and effect policy. */
export interface SourceLease<P> {
  readonly selection: SourceSelection;
  readonly ports: P;
  readonly signal: AbortSignal;
  isCurrent(): boolean;
  release(): Promise<readonly ReleaseFailure[]>;
}

type Held = { readonly lease: SourceLease<unknown>; release(): Promise<readonly ReleaseFailure[]> };
const sourceKey = ({ module, source }: SourceSelection) => JSON.stringify([module, source]);

/** @aiPurpose Separate persistent source selection from currently borrowed clients. @aiUsage select/withdraw/close revoke locally before asynchronous cleanup; release callbacks must only release this borrowing, never stop an original execution. */
export function createScopeSession(initial: WorkScope) {
  let scope = snapshotScope(initial);
  let closed = false;
  let changing = false;
  const held = new Map<string, Held>();
  const releasing = new Set<Promise<readonly ReleaseFailure[]>>();
  const availability = new Map<string, SourceAvailability>();
  const selected = (selection: SourceSelection) => scope.sources.some(value => sourceKey(value) === sourceKey(selection));

  function admit<P>(borrow: BorrowedSource<P>): SourceLease<P> {
    const key = sourceKey(borrow.selection);
    if (closed || changing || !selected(borrow.selection)) throw new Error('Source is outside the active scope');
    if (held.has(key)) throw new Error('Withdraw the existing source lease before replacing it');
    const selection = Object.freeze({ ...borrow.selection });
    const controller = new AbortController();
    let released: Promise<readonly ReleaseFailure[]> | undefined;
    const lease: SourceLease<P> = {
      selection, ports: borrow.ports, signal: controller.signal,
      isCurrent: () => !closed && !changing && !controller.signal.aborted && held.get(key)?.lease === lease,
      release: () => {
        if (released) return released;
        // Install the cleanup promise before notifying observers: abort listeners may re-enter release.
        let finish!: (failures: readonly ReleaseFailure[]) => void;
        released = new Promise(resolve => { finish = resolve; });
        releasing.add(released);
        const original = released;
        void original.then(() => releasing.delete(original));
        if (held.get(key)?.lease === lease) {
          held.delete(key);
          availability.set(key, { kind: 'withdrawn', reason: 'Borrow released' });
        }
        controller.abort();
        Promise.resolve().then(() => borrow.release()).then(
          () => finish([]), error => finish([{ selection, error }]),
        );
        return released;
      },
    };
    held.set(key, { lease, release: lease.release });
    availability.set(key, { kind: 'available' });
    return lease;
  }

  function withdraw(selection: SourceSelection, state: Exclude<SourceAvailability, { kind: 'available' }>): Promise<readonly ReleaseFailure[]> {
    const key = sourceKey(selection);
    const released = held.get(key)?.release() ?? Promise.resolve([]);
    availability.set(key, state);
    return released;
  }
  function releaseAll(): Promise<readonly ReleaseFailure[]> {
    for (const value of [...held.values()]) value.release();
    return Promise.all([...releasing]).then(results => results.flat());
  }
  function select(next: WorkScope): Promise<readonly ReleaseFailure[]> {
    if (closed) throw new Error('Scope session is closed');
    const validated = snapshotScope(next);
    changing = true;
    try {
      const cleanup = releaseAll();
      scope = validated;
      availability.clear();
      return cleanup;
    } finally { changing = false; }
  }
  let closing: Promise<readonly ReleaseFailure[]> | undefined;
  function close(): Promise<readonly ReleaseFailure[]> {
    if (closing) return closing;
    closed = true;
    closing = releaseAll();
    return closing;
  }
  return {
    scope: () => scope, admit, withdraw, select, close,
    availability: (selection: SourceSelection): SourceAvailability => availability.get(sourceKey(selection))
      ?? { kind: 'unconfigured', reason: 'No current source admission' },
  };
}
