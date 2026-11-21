import type { ServiceContext } from "./contracts.js";

/** Explicit installation policy. Omission starts no new purge; committed work remains resumable. */
export interface ReviewRetentionPolicy {
  terminalAgeMs: number;
  projectIds: string[];
}
export interface ReviewRetentionSelection {
  projectId: string;
  reviewSessionId?: string;
  limit?: number;
}
export interface ReviewRetentionProgress {
  projectId: string;
  reviewSessionId?: string;
  status: "idle" | "purging" | "purged";
  phase:
    | "selection"
    | "assets"
    | "evidence"
    | "tickets"
    | "deliveries"
    | "activities"
    | "bindings"
    | "review"
    | "done";
  removed: number;
}
export interface ReviewRetentionService {
  run(
    operator: ServiceContext,
    selection: ReviewRetentionSelection,
  ): Promise<ReviewRetentionProgress>;
  status(
    operator: ServiceContext,
    selection: { projectId: string; reviewSessionId: string },
  ): Promise<"retained" | "purging" | "purged" | "not-found">;
}
