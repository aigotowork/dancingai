/** @aiPurpose Associates one local asynchronous read with its exact route/session input and rejects stale completions. */
import type { QueryState } from "./state.js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { QueryResult } from "@dancingai/feedback/clients";

/** @aiPurpose Runs one cancellable query without creating a global cache or domain authority. @aiUsage Keep load referentially stable with useCallback and include all request inputs/session in key; use null when no read is authorized. @aiBehavior Same-key refresh preserves data; a different key synchronously hides previous content and late responses never replace it. */
export function useWorkbenchQuery<T>(key: string | null, load: (signal: AbortSignal) => Promise<QueryResult<T>>) {
  const [state, setState] = useState<QueryState<T>>({ status: "idle" });
  const [revision, refresh] = useState(0);
  const generation = useRef(0);
  useEffect(() => {
    const current = ++generation.current;
    if (key === null) { setState({ status: "idle" }); return; }
    const controller = new AbortController();
    setState(previous => {
      if (previous.status !== "idle" && previous.key === key) {
        const value = previous.status === "ready" ? previous.value : previous.status === "error" ? previous.previous : undefined;
        if (value !== undefined) return { status: "ready", key, value, refreshing: true };
      }
      return { status: "loading", key };
    });
    void Promise.resolve().then(() => load(controller.signal)).then(result => {
      if (current !== generation.current || controller.signal.aborted) return;
      setState(previous => result.ok
        ? { status: "ready", key, value: result.value, refreshing: false }
        : { status: "error", key, error: result.error, ...(previous.status === "ready" && previous.key === key ? { previous: previous.value } : {}) });
    }, () => {
      if (current !== generation.current || controller.signal.aborted) return;
      setState(previous => ({ status: "error", key, error: { kind: "client", code: "transport-unavailable", message: "读取未完成。请保留当前上下文后重试。" }, ...(previous.status === "ready" && previous.key === key ? { previous: previous.value } : {}) }));
    });
    return () => { generation.current++; controller.abort(); };
  }, [key, load, revision]);
  const visible: QueryState<T> = key === null ? { status: "idle" } : state.status === "idle" || state.key !== key ? { status: "loading", key } : state;
  const refreshQuery = useCallback(() => refresh(value => value + 1), []);
  return { state: visible, refresh: refreshQuery };
}
