/** @aiPurpose Snapshot the public Client network options as inert generated-module data without owning capture policy. */
import type { InstallDebugToolsOptions } from "@dancingai/inspection/client";

/**
 * @aiPurpose Validate only the Node-to-browser data boundary and retain an immutable source snapshot.
 * @aiUsage Call once at plugin creation; omit the result outside the generated development installation.
 */
export function createNetworkCaptureSource(
  options: InstallDebugToolsOptions["networkCapture"],
): string | undefined {
  if (options === undefined) return undefined;
  const invalid = () => new TypeError("networkCapture must contain only plain finite JSON data");
  const ancestors = new Set<object>();
  function validate(value: unknown): void {
    if (value === null || typeof value === "string" || typeof value === "boolean") return;
    if (typeof value === "number" && Number.isFinite(value)) return;
    if (typeof value !== "object" || value === null || ancestors.has(value)) throw invalid();
    const array = Array.isArray(value);
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== (array ? Array.prototype : Object.prototype) && prototype !== null)
      throw invalid();
    ancestors.add(value);
    for (const key of Reflect.ownKeys(value)) {
      if (array && key === "length") continue;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (typeof key !== "string" || !descriptor || !("value" in descriptor)) throw invalid();
      // Optional object properties may be explicitly undefined; JSON omits them.
      if (!array && descriptor.value === undefined) continue;
      if (
        !descriptor.enumerable ||
        (array && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length))
      )
        throw invalid();
      validate(descriptor.value);
    }
    if (array && Object.keys(value).length !== value.length) throw invalid();
    ancestors.delete(value);
  }
  if (typeof options !== "object" || options === null || Array.isArray(options)) throw invalid();
  validate(options);
  // Parse data instead of emitting object-literal __proto__ semantics. Escape script delimiters
  // and line separators even though Vite serves this as an external ES module.
  const json = JSON.stringify(JSON.stringify(options)).replace(
    /[<\u2028\u2029]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  return `JSON.parse(${json})`;
}
