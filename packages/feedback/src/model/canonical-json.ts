import { isJsonValue } from "./ids.js";
import type { JsonValue } from "./types.js";

/** @aiPurpose Exposes Core's existing deterministic command-signature representation. @aiUsage Supply finite acyclic JSON; this preserves strings and array order and is not a byte serialization or cryptographic hash. */
export function canonicalJson(value: JsonValue): string {
  if (!isJsonValue(value)) throw new TypeError("canonicalJson requires a finite acyclic JSON value");
  return serialize(value);
}

function serialize(value: JsonValue): string {
  if (Array.isArray(value)) return `[${value.map(serialize).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, child]) => `${JSON.stringify(key)}:${serialize(child)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
