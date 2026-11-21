/** @aiPurpose Keep admission, asynchronous completion and shutdown with the composition owner. */
export function feedbackLifetime() {
  const active = new Set<Promise<unknown>>();
  let closing: Promise<void> | undefined;
  let ended = false;
  return {
    assertOpen() {if (ended) throw new Error('Feedback owner is closed.');},
    run<T>(action: () => Promise<T>): Promise<T> {
      if (ended) return Promise.reject(new Error('Feedback owner is closed.'));
      try {
        // Admit into the selected binding before returning, so immediate shutdown cannot overtake it.
        const task = Promise.resolve(action()).finally(() => active.delete(task));
        active.add(task); return task;
      } catch (error) {return Promise.reject(error);}
    },
    close(dispose: () => Promise<void>): Promise<void> {
      ended = true;
      return closing ??= Promise.allSettled([...active]).then(dispose);
    },
  };
}
