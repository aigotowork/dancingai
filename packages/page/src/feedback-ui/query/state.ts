/** @aiPurpose Express local read lifecycle independently of routes and domain presentation. */
import type { ClientError } from "@dancingai/feedback/clients";

/** @aiPurpose Associates all asynchronous read states with their exact input identity. @aiUsage Retain data only on same-key refresh; partiality remains inside canonical values and is never inferred from an empty result. */
export type QueryState<T> =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly key: string }
  | { readonly status: "ready"; readonly key: string; readonly value: T; readonly refreshing: boolean }
  | { readonly status: "error"; readonly key: string; readonly error: ClientError; readonly previous?: T };

/** @aiPurpose Project query values while preserving their identity and failure state. @aiUsage A same-key previous value remains explicitly previous; consumers decide whether it may be shown. */
export function mapQueryState<T, U>(state: QueryState<T>, project: (value: T) => U): QueryState<U> {
  if (state.status === "ready") return { ...state, value: project(state.value) };
  if (state.status === "error") return { status: "error", key: state.key, error: state.error, ...(state.previous !== undefined ? { previous: project(state.previous) } : {}) };
  return state;
}
