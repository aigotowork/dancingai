/** @aiPurpose Validate Review/Packet discovery continuation independently from React state. */
import type { ClientError, QueryResult } from "@dancingai/feedback/clients";

type Catalogue<T> = { readonly snapshotId: string; readonly expiresAt: string; readonly items: readonly T[]; readonly nextCursor: string | null };

/** @aiPurpose Validate and append fixed catalogue pages without merging snapshots. @aiUsage Supply the entity's exact keyOf; continue only using the previous page's opaque cursor and unchanged filter. */
export function appendCatalogue<T, P extends Catalogue<T>>(previous: P, next: P, requestedCursor: string, keyOf: (item: T) => string): QueryResult<P> {
  if (previous.snapshotId !== next.snapshotId || previous.expiresAt !== next.expiresAt || !previous.nextCursor || requestedCursor !== previous.nextCursor || next.nextCursor !== null && (next.nextCursor === previous.nextCursor || next.nextCursor === requestedCursor)) {
    return { ok: false, error: { kind: "client", code: "invalid-response", message: "Catalogue snapshot or cursor changed during continuation" } };
  }
  const ids = new Set(previous.items.map(keyOf));
  if (next.items.some(item => { const id = keyOf(item); if (ids.has(id)) return true; ids.add(id); return false; })) return { ok: false, error: { kind: "client", code: "invalid-response", message: "Catalogue repeated an item identity" } };
  return { ok: true, value: { ...next, items: [...previous.items, ...next.items] } };
}

/** @aiPurpose Detect fixed query-snapshot expiry before choosing catalogue recovery. @aiUsage Restart page one after query-snapshot-expired; retain Packet/item identity for item expiry. */
export function isSnapshotExpired(error: ClientError): boolean {
  return (error.kind === "domain" ? error.error.code : error.code) === "query-snapshot-expired";
}
