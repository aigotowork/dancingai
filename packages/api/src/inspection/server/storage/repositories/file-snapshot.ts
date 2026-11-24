import { ServerServiceError } from "../../domain/service-failure.js";
import type { FoundationLimits } from "../../domain/service-model.js";
import { isRetainedAnnotation } from "../annotation.js";
import type { parseInspectionJson } from "../file-format.js";
import type { RepositoryState } from "../repository-ports.js";
import { validateRepositoryState } from "./state.js";

export const FOUNDATION_FILE_VERSION = 5;

/** Apply the same forward snapshot upgrades for the runtime opt-in and the closed-copy tool. */
export function readFoundationFile(
  input: ReturnType<typeof parseInspectionJson>,
  limits: FoundationLimits,
  earliest = FOUNDATION_FILE_VERSION,
): { state: RepositoryState; legacyIssues: number } {
  const { version, state } = input;
  if (!Number.isInteger(version) || version < earliest || version > FOUNDATION_FILE_VERSION)
    throw new ServerServiceError("corrupt-storage", "Explicit legacy import required");
  try {
    const records = state.records as Record<string, unknown>;
    if (version === 2) {
      for (const ticket of records.tickets as Record<string, unknown>[]) ticket.profile = "durable-v1";
    }
    if (version <= 3) {
      if (["assets", "destinations", "deliveries"].some(kind => kind in records)) throw new Error();
      Object.assign(records, { assets: [], destinations: [], deliveries: [] });
    }
    if (version <= 4) {
      if ("retention" in records) throw new Error();
      records.retention = [];
    }
    const rawIssues = (state.evidence as { issues: unknown[] }).issues;
    const legacyIssues = rawIssues.filter(value => !isRetainedAnnotation(value)).length;
    return { state: validateRepositoryState(state, limits), legacyIssues };
  } catch {
    throw new ServerServiceError("corrupt-storage", "Invalid foundation file snapshot");
  }
}
