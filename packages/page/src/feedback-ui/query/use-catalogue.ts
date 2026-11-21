/** @aiPurpose Keep catalogue pagination on the original canonical query snapshot. */
import { appendCatalogue } from "./catalogue.js";
import { useWorkbenchQuery } from "./use-query.js";
import { useCallback, useRef, useState } from "react";
import type { QueryResult } from "@dancingai/feedback/clients";

type CatalogueRequest = { readonly pageSize: number; readonly page?: { readonly snapshotId: string; readonly cursor: string } };

type Catalogue<T> = { readonly snapshotId: string; readonly expiresAt: string; readonly items: readonly T[]; readonly nextCursor: string | null };

/** @aiPurpose Share fixed catalogue discovery and continuation while retaining canonical page values. @aiUsage Pass stable read/keyOf callbacks and a key containing session and filter; restart explicitly starts a new snapshot; refresh retries the current read. */
export function useFixedCatalogue<T, P extends Catalogue<T>>(key: string | null, read: (input: CatalogueRequest, signal: AbortSignal) => Promise<QueryResult<P>>, keyOf: (item: T) => string) {
  const [step, setStep] = useState<{ key: string; page: P } | null>(null);
  const cursor = step?.key === key ? step.page.nextCursor : null;
  const previous = step?.key === key ? step.page : undefined;
  const busy = useRef(false);
  const load = useCallback(async (signal: AbortSignal) => {
    const result = await read({ pageSize: 25, ...(previous && cursor ? { page: { snapshotId: previous.snapshotId, cursor } } : {}) }, signal);
    return result.ok && previous && cursor ? appendCatalogue<T, P>(previous, result.value, cursor, keyOf) : result;
  }, [read, previous, cursor, keyOf]);
  const query = useWorkbenchQuery(key === null ? null : `${key}:${previous?.snapshotId ?? "new"}:${cursor ?? "first"}`, load);
  let state = query.state;
  if (previous && state.status === "loading") state = { status: "ready", key: state.key, value: previous, refreshing: true };
  else if (previous && state.status === "error") state = { ...state, previous };
  busy.current = query.state.status === "loading" || query.state.status === "ready" && query.state.refreshing;
  const more = useCallback(() => {
    if (key !== null && !busy.current && query.state.status === "ready" && query.state.value.nextCursor) setStep({ key, page: query.state.value });
  }, [key, query.state]);
  const restart = useCallback(() => { setStep(null); query.refresh(); }, [query.refresh]);
  return { ...query, state, more, restart };
}
