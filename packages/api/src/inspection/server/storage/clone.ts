import { isJsonValue, type JsonValue } from "@dancingai/inspection-contracts/protocol";
import {
  DEFAULT_STORAGE_MAX_RECORD_BYTES,
  MAX_STORAGE_ID_LENGTH,
  normalizeLimit,
  type StorageListOptions,
} from "./types.js";

export function cloneBoundedJson<T>(
  value: T,
  maxRecordBytes = DEFAULT_STORAGE_MAX_RECORD_BYTES,
): T {
  if (!isJsonValue(value)) {
    throw new TypeError("Stored value must be bounded JSON-safe data");
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch (error) {
    throw new TypeError("Stored value could not be serialized", { cause: error });
  }
  if (Buffer.byteLength(serialized, "utf8") > maxRecordBytes) {
    throw new TypeError(`Stored value exceeds ${maxRecordBytes} bytes`);
  }
  return JSON.parse(serialized) as T;
}

export function clonePersistedState<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function readRecordId(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const id = Reflect.get(value, "id");
  return typeof id === "string" && id.length > 0 && id.length <= MAX_STORAGE_ID_LENGTH
    ? id
    : undefined;
}

export function readLimit(options: StorageListOptions | undefined, fallback: number): number {
  return normalizeLimit(options?.limit, fallback);
}

export function isJsonRecord(value: unknown): value is Record<string, JsonValue> {
  return isJsonValue(value) && typeof value === "object" && value !== null && !Array.isArray(value);
}
