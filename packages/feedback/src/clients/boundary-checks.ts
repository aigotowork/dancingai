import * as C from "../model/index.js";

/** @aiPurpose Types a private Client shape check. @aiUsage Throw only validation failures; authoritative rules stay in Core/Product. */
export type Check = (input: unknown, path: string) => void;

/** @aiPurpose Reports the failing Client field. @aiUsage Use inside runCheck to return an ordinary validation result. */
export function fail(path: string, expected: string): never { throw new TypeError(`${path}: expected ${expected}`); }

/** @aiPurpose Validates a closed plain record. @aiUsage Required and optional fields are checked without invoking accessors. */
export function object(required: Readonly<Record<string, Check>>, optional: Readonly<Record<string, Check>> = {}): Check {
  return (input, path) => {
    if (!input || typeof input !== "object" || Array.isArray(input)) fail(path, "object");
    if (![Object.prototype, null].includes(Object.getPrototypeOf(input)) || Object.getOwnPropertySymbols(input).length) fail(path, "plain record");
    const descriptors = Object.getOwnPropertyDescriptors(input);
    for (const key of Object.keys(required)) if (!Object.hasOwn(descriptors, key)) fail(`${path}.${key}`, "required field");
    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (!("value" in descriptor) || !descriptor.enumerable) fail(`${path}.${key}`, "enumerable data field");
      const check = Object.hasOwn(required, key) ? required[key] : Object.hasOwn(optional, key) ? optional[key] : undefined;
      if (!check) fail(`${path}.${key}`, "known field");
      check(descriptor.value, `${path}.${key}`);
    }
  };
}

/** @aiPurpose Checks an ordered dense array. @aiUsage The item check preserves order and does not filter missing entries. */
export function list(check: Check): Check {
  return (input, path) => {
    if (!Array.isArray(input) || Object.keys(input).length !== input.length) fail(path, "dense array");
    for (let i = 0; i < input.length; i++) {
      const descriptor = Object.getOwnPropertyDescriptor(input, String(i));
      if (!descriptor || !("value" in descriptor)) fail(`${path}[${i}]`, "array value");
      check(descriptor.value, `${path}[${i}]`);
    }
  };
}

/** @aiPurpose Checks a finite protocol discriminator. @aiUsage Keep supported values tied to their canonical TypeScript union. */
export function oneOf(...values: ReadonlyArray<string | number | boolean | null>): Check {
  return (input, path) => { if (!values.includes(input as string)) fail(path, values.map(String).join(" | ")); };
}

/** @aiPurpose Checks primitive Client text. @aiUsage Empty body text is a value; nonempty identity fields use nonempty instead. */
export const text: Check = (input, path) => { if (typeof input !== "string") fail(path, "string"); };
/** @aiPurpose Checks a nonempty Client label or local key. @aiUsage Preserve its original bytes; never trim the returned value. */
export const nonempty: Check = (input, path) => { if (typeof input !== "string" || !input.trim()) fail(path, "nonempty string"); };
/** @aiPurpose Checks finite numeric facts. @aiUsage Coordinate semantics are validated in their owning shape. */
export const finite: Check = (input, path) => { if (typeof input !== "number" || !Number.isFinite(input)) fail(path, "finite number"); };
/** @aiPurpose Checks safe nonnegative counts and offsets. @aiUsage Versions use positive instead. */
export const natural: Check = (input, path) => { if (typeof input !== "number" || !Number.isSafeInteger(input) || input < 0) fail(path, "nonnegative safe integer"); };
/** @aiPurpose Checks positive versions and one-based coordinates. @aiUsage Never round invalid caller input. */
export const positive: Check = (input, path) => { natural(input, path); if (input === 0) fail(path, "positive integer"); };
/** @aiPurpose Checks canonical JSON values. @aiUsage Reject cycles, accessors, undefined and host objects. */
export const json: Check = (input, path) => {
  if (!C.isJsonValue(input)) fail(path, "JSON value");
  const visibleFields = (value: unknown): void => {
    if (!value || typeof value !== "object") return;
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
      if (Array.isArray(value) && key === "length") continue;
      if (!descriptor.enumerable || !("value" in descriptor)) fail(path, "enumerable JSON data fields");
      visibleFields(descriptor.value);
    }
  };
  visibleFields(input);
};
/** @aiPurpose Checks JSON object metadata. @aiUsage Arrays/scalars do not stand in for a field map. */
export const jsonObject: Check = (input, path) => { if (!C.isJsonObject(input)) fail(path, "JSON object"); };

/** @aiPurpose Reuses a public Core boundary constructor. @aiUsage Pass the constructor for the exact brand, never a cast. */
export function via(parse: (input: unknown) => unknown): Check { return (input) => { parse(input); }; }

/** @aiPurpose Reuses a complete public Core value parser. @aiUsage Local graph fragments must use their actual Client shape. */
export function core<K extends keyof C.DomainContracts>(kind: K): Check {
  return (input, path) => { const result = C.parseContract(kind, input); if (!result.ok) fail(path, result.error.message); };
}

/** @aiPurpose Selects a private shape by an explicit discriminator. @aiUsage Reject unknown variants instead of dropping them. */
export function variant(key: string, variants: Readonly<Record<string, Check>>): Check {
  return (input, path) => {
    if (!input || typeof input !== "object") fail(path, "discriminated object");
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    const tag: unknown = descriptor && "value" in descriptor ? descriptor.value : undefined;
    if (typeof tag !== "string" || !Object.hasOwn(variants, tag)) fail(`${path}.${key}`, "known discriminator");
    variants[tag]!(input, path);
  };
}

/** @aiPurpose Turns checked Client values into canonical validation results. @aiUsage Disable the outer JSON check only for a separately checked binary value envelope. */
export function runCheck<T>(input: unknown, check: Check, requireJson = true): C.DomainResult<T> {
  try {
    if (requireJson) json(input, "$");
    check(input, "$");
    return { ok: true, value: input as T };
  } catch (error) {
    return { ok: false, error: { code: "validation", message: error instanceof Error ? error.message : "Invalid Client value", retryable: false } };
  }
}
