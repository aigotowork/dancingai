/** @aiPurpose Serialize complete asynchronous use cases without claiming transactional storage effects. */

/** @aiPurpose Give a composition owner explicit write admission and drain lifetime. @aiUsage Sharing one lane orders overlapping instances; the owner must close it only after every borrower is finished. Nested use cases call unqueued services to avoid deadlock. */
export interface FeedbackWriteLane {
  write<T>(action: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** @aiPurpose Create one serial lane whose close stops admission and drains accepted operations. @aiUsage Own or explicitly borrow this lane; a failed action does not prevent the next action and is never retried. Storage ports keep their original partial/unknown effects. */
export function createFeedbackWriteLane(): FeedbackWriteLane {
  let pending: Promise<unknown> = Promise.resolve();
  let closed = false;
  return {
    write<T>(action: () => Promise<T>): Promise<T> {
      if (closed) return Promise.reject(new Error('Feedback write lane is closed.'));
      const result = pending.then(action);
      pending = result.catch(() => undefined);
      return result;
    },
    async close() {closed = true; await pending;},
  };
}
