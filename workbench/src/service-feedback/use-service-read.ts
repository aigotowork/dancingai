/** @aiPurpose Observe one scoped read and fence results from replaced views. */
import {useEffect, useState} from 'react';

/** @aiPurpose Keep one local read observation and fence replaced keys. @aiUsage retainWhileRefreshing keeps only a same-key observation visible during explicit refresh; it never restores replaced scope data. */
export function useServiceRead<T>(key: object | string, read: (signal: AbortSignal) => Promise<T>, retainWhileRefreshing = false) {
  const [attempt, setAttempt] = useState(0), [state, setState] = useState<{key: object | string; attempt: number; value?: T; error?: string}>();
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void read(controller.signal).then(value => {if (active) setState({key, attempt, value});}, error => {if (active && !controller.signal.aborted) setState({key, attempt, error: String(error.message ?? error)});});
    return () => {active = false; controller.abort();};
  }, [key, attempt]);
  return {value: state?.key === key && (state.attempt === attempt || retainWhileRefreshing) ? state.value : undefined, error: state?.key === key && state.attempt === attempt ? state.error : undefined, refreshing: !state || state.key !== key || state.attempt !== attempt, refresh: () => setAttempt(value => value + 1)};
}
