/** Release every tool resource even when an adapter cleanup fails. Never calls business object disposal. */
export function releaseObjectResources(actions: Iterable<() => void>): void {
  const errors: unknown[] = [];
  for (const action of actions) {try {action();} catch (error) {errors.push(error);}}
  if (errors.length) throw new AggregateError(errors, 'Object inspection resource cleanup failed');
}
