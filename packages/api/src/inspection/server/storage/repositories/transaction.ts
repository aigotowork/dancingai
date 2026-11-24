import {retainedIssue} from '../annotation.js';
import { ServerServiceError } from "../../domain/service-failure.js";
import {
  type FoundationLimits,
  RECORD_KINDS,
  type RecordKind,
  type ServiceRecordMap,
} from "../../domain/service-model.js";
import { cloneBoundedJson, clonePersistedState } from "../clone.js";
import { assertHistoryQuery, compareHistoryKeys } from "../history-query.js";
import { MemoryStorageCore } from "../memory-storage.js";
import type {
  EvidenceHistoryRecords,
  RepositoryState,
  ServiceTransaction,
} from "../repository-ports.js";
import { purgeReviewEvidence } from "./retention-state.js";
import { validateRepositoryState } from "./state.js";

/** One callback-owned transaction, with lazy canonical evidence mutation engines. */
export function createRepositoryTransaction(
  initial: RepositoryState,
  limits: FoundationLimits,
  projectId: string | undefined,
  writable: boolean,
) {
  let state = clonePersistedState(initial);
  let active = true;
  const engines = new Map<string, MemoryStorageCore>();
  const assert = (scope?: string, write = false) => {
    if (!active || (write && !writable))
      throw new ServerServiceError("unavailable", "Transaction capability is closed or read-only");
    if (scope !== undefined && projectId !== undefined && scope !== projectId)
      throw new ServerServiceError("not-found");
  };
  const tx: ServiceTransaction = {
    async queryHistory(kind, query) {
      assert(query.projectId);
      assertHistoryQuery(query);
      const bindings = new Set(
        state.records.bindings
          .filter(
            (binding) =>
              binding.projectId === query.projectId &&
              binding.reviewSessionId === query.reviewSessionId,
          )
          .map((binding) => binding.id),
      );
      const evidence = engines.get(query.projectId)?.snapshot() ?? {...state.evidence, issues: state.evidence.issues.map(retainedIssue)};
      const key = (
        value: EvidenceHistoryRecords[keyof EvidenceHistoryRecords],
      ): [number, string, string] =>
        "scope" in value
          ? [value.createdAt, value.scope.sessionId, value.id]
          : [value.occurredAt, value.sessionId, value.id];
      const selected = (evidence[kind] as EvidenceHistoryRecords[typeof kind][])
        .filter((value) => {
          const record: EvidenceHistoryRecords[keyof EvidenceHistoryRecords] = value;
          const scope = "scope" in record ? record.scope : record;
          const current = key(value);
          return (
            scope.projectId === query.projectId &&
            bindings.has(current[1]) &&
            current[0] <= query.cutoff &&
            (!query.after || compareHistoryKeys(current, query.after) > 0)
          );
        })
        .sort((a, b) => compareHistoryKeys(key(a), key(b)))
        .slice(0, query.limit);
      return clonePersistedState(selected);
    },
    async projectIds() {
      assert();
      if (projectId !== undefined) throw new ServerServiceError("forbidden");
      return state.records.projects.map((project) => project.id);
    },
    async get(kind, scope, id) {
      assert(scope);
      return cloneOptional(
        state.records[kind].find((row) => row.id === id && row.projectId === scope),
      );
    },
    async list(kind, scope) {
      assert(scope);
      return clonePersistedState(state.records[kind].filter((row) => row.projectId === scope));
    },
    async put<K extends RecordKind>(kind: K, record: ServiceRecordMap[K]) {
      assert(record.projectId, true);
      const rows = state.records[kind] as ServiceRecordMap[K][];
      const index = rows.findIndex(
        (row) => row.id === record.id && row.projectId === record.projectId,
      );
      let copied: ServiceRecordMap[K];
      try {
        copied = cloneBoundedJson(record, limits.maxRecordBytes);
      } catch {
        throw new ServerServiceError("limit-exceeded");
      }
      if (
        index < 0 &&
        (rows.filter((row) => row.projectId === record.projectId).length >=
          limits.maxRecordsPerProject ||
          (kind === "projects" && rows.length >= limits.maxProjects))
      )
        throw new ServerServiceError("limit-exceeded");
      if (index < 0) rows.push(copied);
      else rows[index] = copied;
    },
    async remove(kind, scope, id) {
      assert(scope, true);
      const rows = state.records[kind];
      const index = rows.findIndex((row) => row.id === id && row.projectId === scope);
      if (index >= 0) rows.splice(index, 1);
    },
    async evidence(scope) {
      assert(scope);
      let engine = engines.get(scope);
      if (!engine) {
        engine = new MemoryStorageCore("volatile", limits);
        engine.openCanonical({
          issues: state.evidence.issues.filter((row) => row.context.scope.projectId === scope),
          timeline: state.evidence.timeline.filter((row) => row.projectId === scope),
          resolutionMutations: state.evidence.resolutionMutations.filter(
            (row) => row.projectId === scope,
          ),
        });
        engines.set(scope, engine);
      }
      const current = engine;
      return {
        issues: {
          replyAnnotation: async (selected, issueId, input) => {
            assert(scope, true);
            if (selected.projectId !== scope) throw new ServerServiceError("not-found");
            return current.replyAnnotation(selected, issueId, input);
          },
          handleAnnotation: async (selected, issueId, input) => {
            assert(scope, true);
            if (selected.projectId !== scope) throw new ServerServiceError("not-found");
            return current.handleAnnotation(selected, issueId, input);
          },
          readAnnotation: async (selected, issueId) => {
            assert(scope);
            if (selected.projectId !== scope) throw new ServerServiceError("not-found");
            return current.getAnnotation(selected, issueId);
          },
          create: (...args) => {
            assert(scope, true);
            if (args[0].projectId !== scope) throw new ServerServiceError("not-found");
            return current.issues.create(...args);
          },
          list: (...args) => {
            assert(scope);
            if (args[0].projectId !== scope) throw new ServerServiceError("not-found");
            return current.issues.list(...args);
          },
          trace: (...args) => {
            assert(scope);
            if (args[0].projectId !== scope) throw new ServerServiceError("not-found");
            return current.issues.trace(...args);
          },
          resolve: (...args) => {
            assert(scope, true);
            if (args[0].projectId !== scope) throw new ServerServiceError("not-found");
            return current.issues.resolve(...args);
          },
        },
        timeline: {
          append: (...args) => {
            assert(scope, true);
            if (args[0].projectId !== scope) throw new ServerServiceError("not-found");
            return current.timeline.append(...args);
          },
          recent: (...args) => {
            assert(scope);
            if (args[0].projectId !== scope) throw new ServerServiceError("not-found");
            return current.timeline.recent(...args);
          },
        },
        records: () => {
          assert(scope);
          const snapshot = current.snapshot();
          return { issues: snapshot.issues, timeline: snapshot.timeline };
        },
      };
    },
    async purgeReviewEvidence(scope, reviewId, limit) {
      assert(scope, true);
      // Do not mix an already-issued evidence engine with direct purge mutation in one callback.
      if (engines.has(scope)) throw new ServerServiceError("conflict");
      return purgeReviewEvidence(state, scope, reviewId, limit);
    },
    async importState(input) {
      assert(undefined, true);
      if (projectId !== undefined || !(await tx.isEmpty()))
        throw new ServerServiceError("conflict");
      state = validateRepositoryState(input, limits);
    },
    async getImportIdentity() {
      assert();
      return state.importDigest && state.importMappingDigest
        ? { digest: state.importDigest, mappingDigest: state.importMappingDigest }
        : undefined;
    },
    async isEmpty() {
      assert();
      return (
        RECORD_KINDS.every((kind) => state.records[kind].length === 0) &&
        state.evidence.issues.length === 0 &&
        state.evidence.timeline.length === 0
      );
    },
  };
  return {
    tx,
    async finish() {
      assert();
      for (const [scope, engine] of engines) {
        const snapshot = engine.canonicalSnapshot();
        state.evidence.issues = [
          ...state.evidence.issues.filter((row) => row.context.scope.projectId !== scope),
          ...snapshot.issues,
        ];
        state.evidence.timeline = [
          ...state.evidence.timeline.filter((row) => row.projectId !== scope),
          ...snapshot.timeline,
        ];
        state.evidence.resolutionMutations = [
          ...state.evidence.resolutionMutations.filter((row) => row.projectId !== scope),
          ...snapshot.resolutionMutations,
        ];
      }
      try {
        cloneBoundedJson(state, limits.maxSnapshotBytes);
      } catch {
        throw new ServerServiceError("limit-exceeded", "Repository snapshot exceeds capacity");
      }
      return validateRepositoryState(state, limits);
    },
    async close() {
      active = false;
      await Promise.all([...engines.values()].map((engine) => engine.close()));
    },
  };
}
function cloneOptional<T>(value: T | undefined): T | undefined {
  return value === undefined ? undefined : clonePersistedState(value);
}
