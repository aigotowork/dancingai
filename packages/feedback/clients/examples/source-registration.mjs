/** @aiPurpose Demonstrates scoped current-source reads using the public Core parser and existing Client query lifecycle, without registering or confirming a mutation. */
import { parseContract } from "../../src/model/index.js";
import { callClientQuery } from "../../src/clients/index.js";

/** @aiPurpose Reads exactly the selected source in the bound project. @aiUsage Supply a complete Client; preserve query errors and inactive states, and recover unknown commands only through their original receipt key. */
export function inspectSource(client, sourceId, options) {
  return callClientQuery(() => client.getSource(sourceId, options), input => {
    const parsed = parseContract("sourceConnection", input);
    if (!parsed.ok) return parsed;
    if (parsed.value.projectId !== client.projectId || parsed.value.sourceId !== sourceId) {
      return { ok: false, error: { code: "validation", message: "Source response does not match the bound project and requested source.", retryable: false } };
    }
    return parsed;
  }, options);
}
