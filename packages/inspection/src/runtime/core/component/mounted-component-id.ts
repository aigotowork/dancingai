import type { ComponentInstanceId } from "@dancingai/inspection-contracts/values";

export const MAX_MOUNTED_COMPONENT_ID_LENGTH = 256;

/** The shared mounted selector rule. It validates identity without normalizing it. */
export function isMountedComponentId(value: unknown): value is ComponentInstanceId {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_MOUNTED_COMPONENT_ID_LENGTH &&
    value.trim() === value &&
    !value.includes("\0") &&
    !value.startsWith("dus_")
  );
}
