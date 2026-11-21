/** @aiPurpose Encodes bounded plain data and typed bytes without JSON tag collisions or byte loss. */
import type { BridgeLimits } from "@dancingai/feedback/clients/bridge";

type Node = ["v", null | string | number | boolean] | ["z"] | ["b", string] | ["a", Node[]] | ["o", Array<[string, Node]>];
const utf8 = new TextEncoder();

/** @aiPurpose Encodes bytes with browser-native base64 primitives. @aiUsage Call only after checking the byte budget; no Buffer or Node import is required. */
export function base64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 16_384) text += String.fromCharCode(...bytes.subarray(i, i + 16_384));
  return btoa(text);
}

/** @aiPurpose Decodes canonical base64 within a checked allocation bound. @aiUsage Reject malformed padding, noncanonical bits and excess size before exposing bytes. */
export function unbase64(text: unknown, limit: number): Uint8Array {
  if (typeof text !== "string" || text.length > Math.ceil(limit / 3) * 4 || text.length % 4 || /[^A-Za-z0-9+/]/.test(text.slice(0, text.endsWith("==") ? -2 : text.endsWith("=") ? -1 : undefined))) throw new TypeError("Invalid bounded base64");
  const raw = atob(text);
  if (raw.length > limit || btoa(raw) !== text) throw new TypeError("Noncanonical or oversized base64");
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

function accounting(limits: BridgeLimits) {
  let metadata = 0, binary = 0;
  return {
    metadata(amount: number) { if ((metadata += amount) > limits.maxMetadataBytes) throw new TypeError("Metadata budget exceeded"); },
    binary(amount: number) { if ((binary += amount) > limits.maxBinaryBytes) throw new TypeError("Binary budget exceeded"); },
    token(value: null | string | number | boolean) {
      if (typeof value === "string" && value.length > limits.maxMetadataBytes) throw new TypeError("Metadata token too large");
      this.metadata(utf8.encode(JSON.stringify(value)).length);
    },
  };
}

/** @aiPurpose Snapshots and encodes a complete bounded logical frame. @aiUsage Every node is explicitly tagged, so ordinary objects resembling byte tags remain ordinary objects. */
export function encodeLogical(value: unknown, limits: BridgeLimits, maxEncodedBytes: number): Uint8Array {
  const budget = accounting(limits), ancestors = new Set<object>();
  function visit(value: unknown, depth: number): Node {
    if (depth > 128) throw new TypeError("Logical frame nesting exceeds 128");
    if (value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value)) {
      budget.token(value);
      return Object.is(value, -0) ? ["z"] : ["v", value];
    }
    if (!value || typeof value !== "object") throw new TypeError("Expected plain transport data");
    if (value instanceof Uint8Array) {
      budget.binary(value.byteLength);
      if (!(value.buffer instanceof ArrayBuffer)) throw new TypeError("Shared byte buffers are unsupported");
      return ["b", base64(value)];
    }
    if (ancestors.has(value) || Object.getOwnPropertySymbols(value).length) throw new TypeError("Cyclic or symbolic transport data");
    const array = Array.isArray(value), descriptors = Object.getOwnPropertyDescriptors(value);
    if (!array && ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new TypeError("Host objects are unsupported");
    const keys = Object.keys(descriptors).filter(key => !array || key !== "length");
    if (array && (keys.length !== value.length || keys.some((key, i) => key !== String(i)))) throw new TypeError("Expected dense array");
    budget.metadata(2 + Math.max(0, keys.length - 1));
    ancestors.add(value);
    const entries = keys.map(key => {
      const descriptor = descriptors[key]!;
      if (!("value" in descriptor) || !descriptor.enumerable) throw new TypeError("Hidden fields or accessors are unsupported");
      if (!array) { budget.token(key); budget.metadata(1); }
      return [key, visit(descriptor.value, depth + 1)] as [string, Node];
    });
    ancestors.delete(value);
    return array ? ["a", entries.map(([, value]) => value)] : ["o", entries];
  }
  const encoded = utf8.encode(JSON.stringify(visit(value, 0)));
  if (encoded.length > maxEncodedBytes) throw new TypeError("Encoded frame budget exceeded");
  return encoded;
}

/** @aiPurpose Restores independent typed-byte leaves after complete frame assembly. @aiUsage Enforce semantic budgets and reject duplicate keys or malformed nodes before application delivery. */
export function decodeLogical(bytes: Uint8Array, limits: BridgeLimits, maxEncodedBytes: number): unknown {
  if (bytes.length > maxEncodedBytes) throw new TypeError("Encoded frame budget exceeded");
  const budget = accounting(limits);
  function visit(node: unknown, depth: number): unknown {
    if (depth > 128 || !Array.isArray(node)) throw new TypeError("Malformed encoded node");
    const [tag, value] = node;
    if (tag === "z" && node.length === 1) { budget.token(0); return -0; }
    if (node.length !== 2) throw new TypeError("Malformed encoded node");
    if (tag === "v" && (value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value))) { budget.token(value); return value; }
    if (tag === "b") {
      if (typeof value !== "string") throw new TypeError("Malformed byte node");
      const length = value.length / 4 * 3 - (value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0);
      budget.binary(length);
      return unbase64(value, length);
    }
    if ((tag !== "a" && tag !== "o") || !Array.isArray(value)) throw new TypeError("Malformed container");
    budget.metadata(2 + Math.max(0, value.length - 1));
    if (tag === "a") return value.map(item => visit(item, depth + 1));
    const result: Record<string, unknown> = {}, seen = new Set<string>();
    for (const entry of value) {
      if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" || seen.has(entry[0])) throw new TypeError("Malformed or duplicate object key");
      const key = entry[0]; seen.add(key); budget.token(key); budget.metadata(1);
      Object.defineProperty(result, key, { value: visit(entry[1], depth + 1), enumerable: true, writable: true, configurable: true });
    }
    return result;
  }
  return visit(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)), 0);
}
