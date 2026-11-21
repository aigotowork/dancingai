/** @aiPurpose Prepare detached cold row resources within one surface read, without partial publication. */
export async function prepareExplorationRows<Row extends { dispose(): void }>(options: {
  window: Pick<Window, "setTimeout" | "clearTimeout">;
  signal: AbortSignal;
  isCurrent(): boolean;
  /** Recompute from copied facts and the latest navigation after each real task. */
  ids(): readonly string[];
  create(id: string): Row;
}): Promise<Map<string, Row> | undefined> {
  const prepared = new Map<string, Row>();
  let transferred = false;
  const current = () => !options.signal.aborted && options.isCurrent();
  try {
    while (current()) {
      const ids = options.ids();
      const missing = ids.filter((id) => !prepared.has(id));
      for (const id of missing.slice(0, 32)) {
        if (!current()) return undefined;
        prepared.set(id, options.create(id));
      }
      if (!current()) return undefined;
      const wanted = new Set(options.ids());
      if ([...wanted].every((id) => prepared.has(id))) {
        for (const [id, row] of prepared)
          if (!wanted.has(id)) {
            row.dispose();
            prepared.delete(id);
          }
        transferred = true;
        return prepared;
      }
      if (!(await nextTask(options.window, options.signal))) return undefined;
    }
    return undefined;
  } finally {
    if (!transferred) for (const row of prepared.values()) row.dispose();
  }
}

/** A cancellable task boundary, not an animation frame or a timer latency promise. */
function nextTask(
  window: Pick<Window, "setTimeout" | "clearTimeout">,
  signal: AbortSignal,
): Promise<boolean> {
  return new Promise((resolve) => {
    let active = true;
    let timer: number | undefined;
    const finish = (ready: boolean) => {
      if (!active) return;
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      resolve(ready);
    };
    const cancel = () => finish(false);
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) {
      cancel();
      return;
    }
    try {
      timer = window.setTimeout(() => finish(true), 0);
      // A platform wrapper may revoke during scheduling, before returning its handle.
      if (!active) window.clearTimeout(timer);
    } catch (error) {
      signal.removeEventListener("abort", cancel);
      throw error;
    }
  });
}
