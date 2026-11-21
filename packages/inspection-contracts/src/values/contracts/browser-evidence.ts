import type { ComponentInstanceId } from "./component-identity.js";
import type { SerializedValue } from "./serialized-value.js";

export type BrowserErrorSource = "window-error" | "unhandled-rejection" | "console-error";

export interface ErrorRecord {
  readonly id: string;
  readonly source: BrowserErrorSource;
  readonly message: string;
  readonly timestamp: number;
  readonly name?: string;
  readonly stack?: string;
  readonly componentId?: ComponentInstanceId;
  readonly details?: SerializedValue;
}

export type NetworkTransport = "fetch" | "xhr";

export type NetworkOutcome = "succeeded" | "failed" | "aborted";

/** @aiPurpose Record the effective bounded local body policy. @aiUsage Limits apply to one recorder lifetime; text is not a public sharing projection. */
export interface NetworkCapturePolicy {
  readonly version: 1;
  readonly request: boolean;
  readonly response: boolean;
  readonly maxBodyBytes: number;
  readonly maxTotalBytes: number;
  readonly maxConcurrentReads: number;
  readonly timeoutMs: number;
  readonly urlIncludes: readonly string[];
  readonly methods: readonly string[];
}

/** @aiPurpose Distinguish actual body observations from missing capture. @aiUsage text contains bounded UTF-8 text/JSON, not generic redacted previews; totalBytes may be unknown. */
export interface NetworkBodyResult {
  readonly state:
    | "disabled"
    | "pending"
    | "empty"
    | "complete"
    | "truncated"
    | "unavailable"
    | "failed";
  readonly startedAt: number;
  readonly finishedAt?: number;
  readonly capturedBytes: number;
  readonly totalBytes?: number;
  readonly mediaType?: string;
  readonly text?: string;
  readonly reason?: string;
}

/** @aiPurpose Correlate immutable summary and completed sampling records. @aiUsage requestId names the original summary; completion has its own Timeline id. */
export interface NetworkBodyCapture {
  readonly policy: NetworkCapturePolicy;
  readonly requestId: string;
  readonly phase: "summary" | "complete";
  readonly request: NetworkBodyResult;
  readonly response: NetworkBodyResult;
}

export interface NetworkRecord {
  readonly id: string;
  readonly bodyCapture?: NetworkBodyCapture;
  readonly transport: NetworkTransport;
  readonly method: string;
  readonly url: string;
  readonly outcome: NetworkOutcome;
  readonly startedAt: number;
  readonly finishedAt?: number;
  readonly durationMs?: number;
  readonly status?: number;
  readonly statusText?: string;
  readonly componentId?: ComponentInstanceId;
  readonly errorMessage?: string;
}

export type InteractionType =
  | "click"
  | "double-click"
  | "input"
  | "change"
  | "submit"
  | "key-down"
  | "pointer-down";

export interface InteractionTargetSummary {
  readonly tagName: string;
  readonly role?: string;
  readonly inputType?: string;
  readonly elementId?: string;
}

export interface InteractionRecord {
  readonly id: string;
  readonly type: InteractionType;
  readonly timestamp: number;
  readonly componentId?: ComponentInstanceId;
  readonly target?: InteractionTargetSummary;
  readonly key?: string;
  readonly pointerButton?: number;
}
