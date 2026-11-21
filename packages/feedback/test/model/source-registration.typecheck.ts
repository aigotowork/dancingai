/** @aiPurpose Checks D-021 registration through the public Core package without a provider implementation. */
import { asJsonObject, parseContract, validateSourceRegistrations } from "@dancingai/feedback/history-model";
import type { MetadataRepository, MetadataWrites, MutationKey, Project, SourceConnection } from "@dancingai/feedback/history-model";

/** @aiPurpose Consumes the source write group through the existing mutation port. @aiUsage Compile-only mapping; Product validates command scope and Storage arbitrates source identity, current Project membership and receipt. */
export function registerThroughMutation(repository: MetadataRepository, key: MutationKey, source: SourceConnection) {
  return repository.mutate({ key, request: asJsonObject({ source }) }, async view => {
    const project = await view.project();
    if (!project.ok) return project;
    const parsed = parseContract("sourceRegistration", source);
    if (!parsed.ok) return parsed;
    if (parsed.value.projectId !== project.value.projectId) {
      return { ok: false, error: { code: "validation", message: "Wrong project", retryable: false } };
    }
    const writes: MetadataWrites = { sourceRegistrations: [parsed.value] };
    return { ok: true, value: { writes, value: parsed.value } };
  });
}

/** @aiPurpose Checks typed registration inputs and the absence of Project replacement or a parallel repository method. @aiUsage Compile only; complete authoritative source state is required by the pure validator. */
export function registrationTypes(repository: MetadataRepository, project: Project, existing: ReadonlyArray<SourceConnection>, source: SourceConnection) {
  const additions = validateSourceRegistrations(project, existing, [source]);
  // @ts-expect-error Registrations carry complete canonical source values, not IDs.
  const missingValue: MetadataWrites = { sourceRegistrations: [source.sourceId] };
  // @ts-expect-error Clients cannot replace the whole Project during registration.
  const overwriteProject: MetadataWrites = { project };
  // @ts-expect-error Registration uses mutate, not a repository-specific operation.
  repository.registerSource;
  return { additions, missingValue, overwriteProject };
}
