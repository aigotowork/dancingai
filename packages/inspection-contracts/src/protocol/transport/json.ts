import { isPlainRecord } from "../internal/validation.js";
import { isReferenceImage, REFERENCE_IMAGE_LIMITS } from "../../values/index.js";

export type JsonPrimitive = import('zod').infer<typeof import('../contract/wire.js').rpcJsonPrimitiveSchema>;
export type JsonValue = import('zod').infer<typeof import('../contract/wire.js').rpcJsonValueSchema>;

export const MAX_RPC_MESSAGE_LENGTH = 1_048_576;
/** Original user image bytes have a separate finite budget; ordinary JSON retains its original limit. */
export const MAX_RPC_REFERENCE_IMAGE_MESSAGE_LENGTH = MAX_RPC_MESSAGE_LENGTH + 4 * Math.ceil(REFERENCE_IMAGE_LIMITS.totalBytes / 3);
export const MAX_RPC_JSON_DEPTH = 64;
export const MAX_RPC_JSON_VALUES = 100_000;

interface JsonValidationFrame {
  value: unknown;
  depth: number;
  leaving?: boolean;
}

export function isJsonValue(value: unknown): value is JsonValue {
  const activeContainers = new WeakSet<object>();
  const stack: JsonValidationFrame[] = [{ value, depth: 0 }];
  let valueCount = 0;
  let textLength = 0;
  let referenceBytes = 0;
  let referenceCount = 0;

  try {
    while (stack.length > 0) {
      const frame = stack.pop();
      if (!frame) break;

      if (frame.leaving) {
        activeContainers.delete(frame.value as object);
        continue;
      }

      valueCount += 1;
      if (valueCount > MAX_RPC_JSON_VALUES || frame.depth > MAX_RPC_JSON_DEPTH) return false;

      if (frame.value === null || typeof frame.value === "boolean") continue;
      if (typeof frame.value === "number") {
        if (!Number.isFinite(frame.value)) return false;
        continue;
      }
      if (typeof frame.value === "string") {
        textLength += frame.value.length;
        if (textLength > MAX_RPC_MESSAGE_LENGTH) return false;
        continue;
      }
      if (typeof frame.value !== "object") return false;

      const container = frame.value;
      if (activeContainers.has(container)) return false;
      activeContainers.add(container);
      stack.push({ value: container, depth: frame.depth, leaving: true });

      if (Array.isArray(container)) {
        for (let index = container.length - 1; index >= 0; index -= 1) {
          if (!Object.hasOwn(container, index)) return false;
          const descriptor = Object.getOwnPropertyDescriptor(container, String(index));
          if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor)) {
            return false;
          }
          stack.push({ value: descriptor.value, depth: frame.depth + 1 });
        }
        continue;
      }

      if (!isPlainRecord(container)) return false;
      const referenceImage = Object.getOwnPropertyDescriptor(container, "role")?.value === "user-reference" && Object.hasOwn(container, "base64");
      if (referenceImage) {
        if (!isReferenceImage(container, true)) return false;
        referenceBytes += (container as unknown as {byteLength: number}).byteLength;
        referenceCount++;
        if (referenceBytes > REFERENCE_IMAGE_LIMITS.totalBytes || referenceCount > REFERENCE_IMAGE_LIMITS.count) return false;
      }
      const keys = Object.keys(container);
      for (let index = keys.length - 1; index >= 0; index -= 1) {
        const key = keys[index];
        if (key === undefined) continue;
        if (referenceImage && key === "base64") continue;
        textLength += key.length;
        if (textLength > MAX_RPC_MESSAGE_LENGTH) return false;
        const descriptor = Object.getOwnPropertyDescriptor(container, key);
        if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor)) {
          return false;
        }
        stack.push({ value: descriptor.value, depth: frame.depth + 1 });
      }
    }
  } catch {
    return false;
  }

  return true;
}

/** Reject hidden fields, symbols, accessors and decorated arrays before schema parsing can copy them. */
export function isRpcDataValue(value: unknown): value is JsonValue {
  if (!isJsonValue(value)) return false;
  const pending: unknown[] = [value];
  try {
    while (pending.length) {
      const item = pending.pop();
      if (item === null || typeof item !== 'object') continue;
      if (Array.isArray(item)) {
        if (Reflect.ownKeys(item).length !== item.length + 1) return false;
        pending.push(...item);
      } else {
        for (const key of Reflect.ownKeys(item)) {
          const field = Object.getOwnPropertyDescriptor(item, key);
          if (typeof key !== 'string' || !field?.enumerable || !('value' in field)) return false;
          pending.push(field.value);
        }
      }
    }
    return true;
  } catch {return false;}
}
