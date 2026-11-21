import { safeSerialize } from "@dancingai/inspection-contracts/values";
import type {
  AdapterPublicContext,
  GlobalStateOptions,
  StateSnapshotOptions,
} from "../contracts.js";

export function findPublicApi(
  publicApis: readonly AdapterPublicContext[] | undefined,
  kinds: readonly string[],
): AdapterPublicContext | undefined {
  return publicApis?.find((api) => kinds.includes(api.kind));
}

export function publicApisFromOptions(
  options: StateSnapshotOptions | GlobalStateOptions | undefined,
): readonly AdapterPublicContext[] | undefined {
  return options?.publicApis;
}

export function serializeSnapshot(value: unknown) {
  return safeSerialize(value, {
    maxDepth: 6,
    maxArrayLength: 64,
    maxObjectKeys: 64,
    maxStringLength: 500,
  });
}

export function capturedAt(): number {
  return Date.now();
}
