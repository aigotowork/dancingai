/** @aiPurpose Compare immutable JSON intents independently of object property order. */
/** @aiPurpose Preserve array order and every JSON value while ignoring irrelevant object key order. @aiUsage Client correlation and durable request fencing use the same comparison. */
export function equalIntent(a: unknown, b: unknown): boolean {
  const stable = (value: any): any => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
  return JSON.stringify(stable(a)) === JSON.stringify(stable(b));
}
