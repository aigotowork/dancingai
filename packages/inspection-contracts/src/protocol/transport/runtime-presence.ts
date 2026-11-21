/** @aiPurpose Describe lightweight current-page presence independently of immutable Runtime session identity. */
import {
  hasOnlyKeys,
  hasOptionalBoundedString,
  isBoundedNonEmptyString,
  isPlainRecord,
  MAX_METADATA_STRING_LENGTH,
  MAX_METHOD_LENGTH,
} from "../internal/validation.js";
import { isJsonValue } from "./json.js";
import type { RuntimeSession } from "./foundation.js";

/** @aiPurpose Report metadata without collecting components, state or screenshots.
 * @aiUsage Local registered Runtime publishes through runtime.presence; the socket supplies project/session authority. */
export type RuntimePresence = import("zod").infer<typeof import('../contract/events.js').runtimePresenceSchema>;

/** @aiPurpose Combine an immutable session with the latest observed page metadata.
 * @aiUsage Presence is ephemeral self-reporting and is never Document proof or persistent evidence. */
export interface RuntimePage {
  readonly session: RuntimeSession;
  readonly presence?: RuntimePresence;
}

/** @aiPurpose Validate bounded local page metadata before storing it in the online index.
 * @aiUsage Invalid metadata must not change the current session or its project. */
export function isRuntimePresence(value: unknown): value is RuntimePresence {
  return (
    isPlainRecord(value) &&
    isJsonValue(value) &&
    hasOnlyKeys(value, ["route", "url", "title", "capabilities", "componentReadiness"]) &&
    hasOptionalBoundedString(value, "route", MAX_METADATA_STRING_LENGTH) &&
    hasOptionalBoundedString(value, "url", MAX_METADATA_STRING_LENGTH) &&
    hasOptionalBoundedString(value, "title", MAX_METADATA_STRING_LENGTH) &&
    Array.isArray(value.capabilities) &&
    value.capabilities.length <= 128 &&
    value.capabilities.every((entry) => isBoundedNonEmptyString(entry, MAX_METHOD_LENGTH)) &&
    new Set(value.capabilities).size === value.capabilities.length &&
    ["starting", "ready", "unsupported", "failed"].includes(value.componentReadiness as string)
  );
}
