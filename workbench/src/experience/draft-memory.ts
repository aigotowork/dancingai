import {useSyncExternalStore} from 'react';

/** Browser-window UI drafts and original attempts only; never caches records, credentials or write authority. */
export function createDraftMemory<T>() {
  const values = new Map<string, T>(), listeners = new Map<string, Set<() => void>>();
  return {
    entries: () => [...values.entries()],
    get: (key: string) => values.get(key)!,
    set(key: string, value: T) {values.set(key, value); listeners.get(key)?.forEach(listener => listener());},
    use(key: string, initial: () => T) {
      if (!values.has(key)) values.set(key, initial());
      return useSyncExternalStore(listener => {const group = listeners.get(key) ?? new Set(); listeners.set(key, group); group.add(listener); return () => {group.delete(listener); if (!group.size) listeners.delete(key);};}, () => values.get(key)!);
    },
  };
}
