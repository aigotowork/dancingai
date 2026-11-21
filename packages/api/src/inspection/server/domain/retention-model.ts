import type { OwnedRecord } from "./service-model.js";

/** Durable cleanup intent and original identities; never a second evidence authority. */
export type RetentionRecord = OwnedRecord &
  (
    | {
        kind: "review";
        reviewSessionId: string;
        status: "purging" | "purged";
        updatedAt: number;
        reservedBindings: number;
      }
    | { kind: "binding"; reviewSessionId: string; runtimeSessionId: string }
  );

export const reviewRetentionId = (id: string): string => `review:${id}`;
export const bindingRetentionId = (id: string): string => `runtime:${id}`;
