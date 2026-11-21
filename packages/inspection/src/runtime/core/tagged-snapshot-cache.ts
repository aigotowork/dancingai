export interface TaggedSnapshotCacheEntry<T> {
  readonly value: T;
  readonly storedAt: number;
  readonly tags: readonly string[];
}

export type TaggedSnapshotCacheRead<T> =
  | { readonly status: "miss" }
  | { readonly status: "hit"; readonly entry: TaggedSnapshotCacheEntry<T> };

/** Small request cache with deterministic, clock-injected expiry and tag invalidation. */
export class TaggedSnapshotCache<T> {
  readonly #entries = new Map<string, TaggedSnapshotCacheEntry<T>>();

  get(key: string, now: number, ttlMs: number): TaggedSnapshotCacheRead<T> {
    const entry = this.#entries.get(key);
    if (entry === undefined) return { status: "miss" };
    if (now - entry.storedAt >= ttlMs || now < entry.storedAt) {
      this.#entries.delete(key);
      return { status: "miss" };
    }
    return { status: "hit", entry };
  }

  set(key: string, value: T, storedAt: number, tags: readonly string[]): void {
    this.#entries.set(key, {
      value,
      storedAt,
      tags: [...new Set(tags)],
    });
  }

  invalidateTag(tag: string): number {
    let removed = 0;
    for (const [key, entry] of this.#entries) {
      if (entry.tags.includes(tag)) {
        this.#entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  invalidateAll(): number {
    const size = this.#entries.size;
    this.#entries.clear();
    return size;
  }
}
