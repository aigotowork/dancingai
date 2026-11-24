import { retainedIssue } from "../storage/annotation.js";
import { readFile, stat } from "node:fs/promises";
import { ServerServiceError } from "../domain/service-failure.js";
import { parseInspectionJson, readRetainedFile } from "../storage/file-format.js";
import { emptyRepositoryState } from "../storage/repositories/state.js";
import type { ContextAuthority } from "./context.js";
import type { ServerServiceFoundation } from "./contracts.js";
import { origins, stableJson, textId } from "./service-operations.js";

/** Offline import keeps the source untouched and installs one complete empty destination. */
export function createLegacyImporter(
  authority: ContextAuthority,
): ServerServiceFoundation["importLegacyFile"] {
  return async (operator, file, ownership) => {
    authority.assertOperator(operator);
    if (!Array.isArray(ownership) || ownership.length > authority.repositories.limits.maxProjects)
      throw new ServerServiceError("invalid-input");
    const mappingDigest = authority.crypto.digest(
      stableJson(ownership, authority.repositories.limits.maxRecordBytes),
    );
    const info = await stat(file);
    if (!info.isFile() || info.size > authority.repositories.limits.maxSnapshotBytes)
      throw new ServerServiceError("limit-exceeded");
    const bytes = await readFile(file);
    if (bytes.length > authority.repositories.limits.maxSnapshotBytes)
      throw new ServerServiceError("limit-exceeded");
    const after = await stat(file);
    if (after.size !== info.size || after.mtimeMs !== info.mtimeMs)
      throw new ServerServiceError("conflict", "Source changed during offline import");
    const digest = authority.crypto.digest(bytes);
    let evidence: ReturnType<typeof readRetainedFile>["state"];
    try {
      // Preserve byte identity; reject malformed UTF-8 and BOM instead of replacement decoding.
      const raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
      evidence = readRetainedFile(parseInspectionJson(raw, true), authority.repositories.limits, true).state;
    } catch {
      throw new ServerServiceError("corrupt-storage");
    }
    if (evidence.screenshots?.length || evidence.referenceImages?.length)
      throw new ServerServiceError("invalid-input", "Use the offline file converter to preserve embedded Inspection attachments");
    return authority.repositories.transaction(undefined, async (tx) => {
      const prior = await tx.getImportIdentity();
      if (prior?.digest === digest && prior.mappingDigest !== mappingDigest)
        throw new ServerServiceError("conflict", "Import ownership mapping changed");
      if (prior?.digest === digest)
        return {
          digest,
          projects: ownership.length,
          issues: evidence.issues.length,
          existing: true,
        };
      if (prior !== undefined || !(await tx.isEmpty()))
        throw new ServerServiceError("conflict", "Import requires an empty destination");
      const state = emptyRepositoryState();
      state.evidence = { issues: evidence.issues, timeline: evidence.timeline, resolutionMutations: evidence.resolutionMutations };
      state.importDigest = digest;
      state.importMappingDigest = mappingDigest;
      const scopes = new Map<string, { projectId: string; sessionId: string; createdAt: number }>();
      for (const item of [...evidence.issues.map(retainedIssue), ...evidence.timeline]) {
        const scope = "scope" in item ? item.scope : item;
        const createdAt = "createdAt" in item ? item.createdAt : item.occurredAt;
        const key = JSON.stringify([scope.projectId, scope.sessionId]);
        const priorScope = scopes.get(key);
        scopes.set(key, {
          projectId: scope.projectId,
          sessionId: scope.sessionId,
          createdAt: Math.floor(Math.min(priorScope?.createdAt ?? createdAt, createdAt)),
        });
      }
      for (const { projectId, sessionId } of evidence.resolutionMutations) {
        const key = JSON.stringify([projectId, sessionId]);
        if (!scopes.has(key)) scopes.set(key, { projectId, sessionId, createdAt: authority.clock.now() });
      }
      const owned = new Map(ownership.map((input) => [input.projectId, input]));
      if (
        owned.size !== ownership.length ||
        [...scopes.values()].some((scope) => !owned.has(scope.projectId))
      )
        throw new ServerServiceError(
          "invalid-input",
          "Explicit original project ownership mapping required",
        );
      for (const input of ownership) {
        const projectId = textId(input.projectId);
        const createdAt = Math.min(
          authority.clock.now(),
          ...[...scopes.values()]
            .filter((scope) => scope.projectId === projectId)
            .map((scope) => scope.createdAt),
        );
        state.records.projects.push({
          id: projectId,
          projectId,
          name: textId(input.name),
          allowedOrigins: origins(input.allowedOrigins),
          status: "active",
          revision: 1,
          createdAt,
        });
      }
      for (const scope of scopes.values()) {
        const id = authority.crypto.id();
        state.records.reviews.push({
          id,
          projectId: scope.projectId,
          label: "Imported review",
          creatorId: operator.principalId,
          status: "completed",
          revision: 1,
          createdAt: scope.createdAt,
          terminalAt: Math.max(scope.createdAt, authority.clock.now()),
        });
        state.records.bindings.push({
          id: scope.sessionId,
          projectId: scope.projectId,
          reviewSessionId: id,
          instanceId: "offline-import",
          createdAt: scope.createdAt,
        });
      }
      authority.assertOperator(operator);
      await tx.importState(state);
      return {
        digest,
        projects: state.records.projects.length,
        issues: evidence.issues.length,
        existing: false,
      };
    });
  };
}
