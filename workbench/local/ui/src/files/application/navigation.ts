/** @aiPurpose Retain exact return locations and memory-only view context independently of browser history. */
import type { LocationResolution, NavigationEntry, WorkScope } from './contracts.ts';

/** @aiPurpose Keep finite in-memory navigation including unavailable destinations. @aiUsage Host synchronizes browser history and restores scope admission; context never enters a deep link and returning does not grant access. */
export function createNavigation<C>(initial: Omit<NavigationEntry<C>, 'id'>, limit = 100) {
  if (!Number.isSafeInteger(limit) || limit < 2) throw new Error('Navigation limit must be at least two');
  let nextId = 0;
  const entry = (value: Omit<NavigationEntry<C>, 'id'>): NavigationEntry<C> => Object.freeze({
    ...value, id: nextId++, scope: snapshotScope(value.scope), target: snapshotTarget(value.target),
  });
  let entries: NavigationEntry<C>[] = [entry(initial)];
  let cursor = 0;
  const current = () => entries[cursor]!;
  function open(value: Omit<NavigationEntry<C>, 'id'>): NavigationEntry<C> {
    entries = [...entries.slice(0, cursor + 1), entry(value)].slice(-limit);
    cursor = entries.length - 1;
    return current();
  }
  function replace(value: Omit<NavigationEntry<C>, 'id'>): NavigationEntry<C> {
    entries[cursor] = entry(value);
    return current();
  }
  function remember(context: C): NavigationEntry<C> {
    entries[cursor] = Object.freeze({ ...current(), context });
    return current();
  }
  function openResolution(scope: WorkScope, resolution: LocationResolution, context: C): NavigationEntry<C> {
    return open({ scope, context, target: resolution.kind === 'located'
      ? { kind: 'object', location: resolution.location } : { kind: 'unavailable', resolution } });
  }
  return {
    current, open, replace, remember, openResolution,
    back: () => { cursor = Math.max(0, cursor - 1); return current(); },
    forward: () => { cursor = Math.min(entries.length - 1, cursor + 1); return current(); },
    canGoBack: () => cursor > 0,
    canGoForward: () => cursor < entries.length - 1,
    entries: (): readonly NavigationEntry<C>[] => [...entries],
  };
}

/** @aiPurpose Copy inert scope selection without copying or persisting live clients. @aiUsage Module/source identity is exact; duplicate entries are invalid rather than silently merged. */
export function snapshotScope(scope: WorkScope): WorkScope {
  if (!scope.id || !scope.label) throw new Error('Scope identity and label must be nonempty');
  const keys = new Set<string>();
  const sources = scope.sources.map(({ module, source }) => {
    const key = JSON.stringify([module, source]);
    if (!module || !source || keys.has(key)) throw new Error('Empty or duplicate scope source');
    keys.add(key);
    return Object.freeze({ module, source });
  });
  return Object.freeze({ id: scope.id, label: scope.label, sources: Object.freeze(sources) });
}

function snapshotTarget(target: NavigationEntry['target']): NavigationEntry['target'] {
  // Locators are inert JSON-compatible values; snapshots protect old positions from a caller's mutable selection.
  if (target.kind === 'object') return Object.freeze({ kind: 'object', location: Object.freeze({
    ...target.location, locator: freeze(structuredClone(target.location.locator)),
  }) });
  return Object.freeze(structuredClone(target));
}

function freeze(value: unknown): unknown {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}
