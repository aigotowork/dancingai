/** @aiPurpose Validate copied component location clues independently of mounted IDs or authority. */
export interface ComponentLocator {
  version: 1;
  /** Definition/key ancestry; no sibling indexes, DOM handles or React objects. */
  path: string[];
}

/** @aiPurpose Validate the bounded locator value. @aiUsage Admission and unique current-snapshot matching remain the consumer's responsibility. */
export function isComponentLocator(value: unknown): value is ComponentLocator {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)
    return false;
  if (
    Object.values(Object.getOwnPropertyDescriptors(value)).some(
      (property) => !("value" in property),
    )
  )
    return false;
  const record = value as Record<string, unknown>;
  return (
    Object.keys(record).every((key) => key === "version" || key === "path") &&
    record.version === 1 &&
    Array.isArray(record.path) &&
    record.path.length > 0 &&
    record.path.length <= 64 &&
    [...record.path].every(
      (part) =>
        typeof part === "string" &&
        part.length <= 260 &&
        (/^site:dus_[0-9a-f]{32}$/.test(part) || (part.startsWith("key:") && part.length > 4)),
    ) &&
    /^site:dus_[0-9a-f]{32}$/.test(record.path[record.path.length - 1])
  );
}
