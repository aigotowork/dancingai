/** @aiPurpose Serialize this process's mutations of a physical carrier across independently opened stores. */
const lanes = new Map<string, Promise<unknown>>();

/** @aiPurpose Drain one carrier operation before the next begins. @aiUsage Internal only; this is not a cross-process lock or a filesystem transaction. */
export function serializeFileWrite<T>(path: string, action: () => Promise<T>): Promise<T> {
  const result = (lanes.get(path) ?? Promise.resolve()).then(action);
  const tail = result.catch(() => undefined);
  lanes.set(path, tail);
  void tail.then(() => {if (lanes.get(path) === tail) lanes.delete(path);});
  return result;
}
