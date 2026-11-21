import { parseContract } from "@dancingai/feedback/history-model";
import type { CommitOutcome, InitializeProjectInput, MetadataRepository, MutationKey, ProjectInitialization } from "@dancingai/feedback/history-model";

/** @aiPurpose Consumes the sole initialization port with the validated public input. @aiUsage The actual provider enforces access, receipt replay and atomic create-if-absent; this example is compile-only. */
export function initializeAtProvider(repository: MetadataRepository, input: InitializeProjectInput): Promise<CommitOutcome<ProjectInitialization>> {
  return repository.initializeProject(input);
}

/** @aiPurpose Consumes the existing receipt namespace for prospective initialization recovery. @aiUsage Retain unknown, expired and provider failures; current object existence is not an original receipt. */
export async function recoverInitialization(repository: MetadataRepository, key: InitializeProjectInput["key"]) {
  const result = await repository.receipt<ProjectInitialization>(key);
  if (!result.ok) return { status: "unresolved" as const, error: result.error };
  if (result.value.status !== "found") return { status: "unresolved" as const, reason: result.value.status };
  return { status: "confirmed" as const, receipt: result.value.receipt };
}

/** @aiPurpose Checks the public first-use tuple and fixed-operation input without provider I/O. @aiUsage Compile only; existence, permission and atomicity are separate provider guarantees. */
export function bootstrapValues(initialization: ProjectInitialization, key: MutationKey, outcome: CommitOutcome<ProjectInitialization>) {
  const input: InitializeProjectInput = { key: { ...key, operation: "initializeProject" }, initialization };
  const parsed = parseContract("initializeProjectInput", input);
  if (parsed.ok) {
    const operation: "initializeProject" = parsed.value.key.operation;
    void operation;
  }
  // @ts-expect-error A bootstrap plan requires the actual source value, not only its ID.
  const missingSource: ProjectInitialization = { project: initialization.project, review: initialization.review };
  // @ts-expect-error Ordinary capture cannot be routed as initialization.
  const wrongOperation: InitializeProjectInput = { key: { ...key, operation: "submitCapture" }, initialization };
  // @ts-expect-error Project has no invented optimistic version.
  initialization.project.version;
  if (outcome.status === "unknown") {
    // @ts-expect-error Unknown initialization has no confirmed canonical tuple.
    outcome.receipt;
  }
  return { parsed, missingSource, wrongOperation };
}
