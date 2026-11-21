import {InspectionAnnotationResultSchema, type InspectionAnnotationResult} from '@dancingai/inspection-contracts/protocol';
/** @aiPurpose Export retained inspection facts through a project-bound, lifecycle-owned read port. */
import {createRetainedCatalog, type RetainedInspectionCatalog} from "./retained-catalog.js";
import { createHash } from "node:crypto";
import {
  isGetIssueReferenceImageParams,
  type GetIssueReferenceImageResult,
  isGetIssueTraceParams,
  isGetIssueScreenshotParams,
  type GetIssueScreenshotResult,
  isGetIssueTraceResult,
  type IssueTrace,
  MAX_ISSUE_TRACE_LIMIT,
} from "@dancingai/inspection-contracts/protocol";
import {
  normalizeStorageProjectId,
  normalizeStorageSessionId,
  type ServerStorage,
  StorageError,
} from "./storage/index.js";

/** @aiPurpose Bind a retained reader to host-authorized storage identity.
 * @aiUsage Supply stable authorityId from host configuration; neither value is remote caller authorization. */
export interface RetainedInspectionReaderOptions {
  authorityId: string;
  projectId: string;
}

export interface RetainedInspectionSelection {
  retainedSessionId: string;
  issueId: string;
  expectedRevision?: number;
}

export interface RetainedInspectionLocator {
  readonly authorityId: string;
  readonly projectId: string;
  readonly sessionId: string;
  readonly issueId: string;
}

export interface RetainedInspectionSnapshot {
  readonly format: "inspection-issue-trace/1";
  readonly identity: RetainedInspectionLocator & { readonly revision: number };
  /** Frozen copied facts; references are not archived professional assets. */
  readonly trace: IssueTrace;
  /** UTF-8 JSON of {format,identity,trace}; object keys sorted by JS string order, arrays unchanged. */
  readonly content: string;
  /** SHA-256 of UTF-8 content, formatted sha256:<lowercase hex>. */
  readonly digest: string;
}

export type RetainedInspectionReadResult =
  | { readonly status: "found"; readonly snapshot: RetainedInspectionSnapshot }
  | { readonly status: "not-found"; readonly locator: RetainedInspectionLocator }
  | {
      readonly status: "conflict";
      readonly locator: RetainedInspectionLocator;
      readonly actualRevision: number;
    }
  | {
      readonly status: "unavailable";
      readonly locator: RetainedInspectionLocator;
      readonly reason: "binding-closed" | "storage-unavailable" | "invalid-record";
    };

/** @aiPurpose Read immutable retained facts without a live runtime or storage mutation access.
 * @aiUsage Host authorizes the actor before injection. Pin digest as well as revision when confirming an archive. */
export interface RetainedScreenshotSelection extends RetainedInspectionSelection {referenceId: string; expectedRevision: number;}
export type RetainedScreenshotReadResult = GetIssueScreenshotResult | {status: "conflict"; actualRevision: number; issueId: string; referenceId: string; projectId: string; sessionId: string};

export interface RetainedReferenceImageSelection extends RetainedInspectionSelection {referenceId: string; expectedRevision: number;}

export interface RetainedInspectionReader {
  readAnnotation?(selection: RetainedInspectionSelection): Promise<InspectionAnnotationResult>;
  readReferenceImage?(selection: RetainedReferenceImageSelection): Promise<GetIssueReferenceImageResult>;
  readScreenshot?(selection: RetainedScreenshotSelection): Promise<RetainedScreenshotReadResult>;
  read(selection: RetainedInspectionSelection): Promise<RetainedInspectionReadResult>;
}

/** Private binding-owned reader collection: admitted reads drain before storage disposal. */
export function createRetainedInspectionExports(dependencies: {
  storage: ServerStorage;
  projectId: string | undefined;
  isOpen(): boolean;
}) {
  const pending = new Set<Promise<unknown>>();
  function boundScope(options: RetainedInspectionReaderOptions) {
    const projectId = normalizeStorageProjectId(options.projectId), authorityId = readAuthorityId(options.authorityId);
    if (dependencies.projectId !== undefined && dependencies.projectId !== projectId) throw new TypeError("Retained reader project must match the local binding project");
    return {projectId, authorityId};
  }
  return {
    createReader(options: RetainedInspectionReaderOptions): RetainedInspectionReader {
      const {projectId, authorityId} = boundScope(options);
      return Object.freeze({
        async readAnnotation(selection: RetainedInspectionSelection): Promise<InspectionAnnotationResult> {
          const sessionId = normalizeStorageSessionId(selection.retainedSessionId), scope = {projectId, sessionId};
          const issueId = selection.issueId;
          const unavailable = {scope, issueId, result: {status: 'unavailable' as const, message: 'Retained Annotation reader is unavailable'}};
          if (!dependencies.isOpen()) return unavailable;
          const reading = (async () => {
            const value = await dependencies.storage.issues.readAnnotation?.(scope, issueId);
            const result = !value ? {status: 'not-found' as const} : selection.expectedRevision !== undefined && value.revision !== selection.expectedRevision
              ? {status: 'conflict' as const, message: 'Annotation revision conflict'} : {status: 'found' as const, value};
            return InspectionAnnotationResultSchema.parse({scope, issueId, result});
          })().catch(() => unavailable);
          pending.add(reading);
          try {return await reading;} finally {pending.delete(reading);}
        },
        async readReferenceImage(selection: RetainedReferenceImageSelection): Promise<GetIssueReferenceImageResult> {
          const sessionId = normalizeStorageSessionId(selection.retainedSessionId);
          const params = {issueId: selection.issueId, referenceId: selection.referenceId, expectedRevision: selection.expectedRevision};
          if (!isGetIssueReferenceImageParams(params)) throw new TypeError("Invalid retained user image selection");
          const identity = {projectId, sessionId, ...params};
          const unavailable = {status: "unavailable" as const, reason: "artifact-unavailable" as const, ...identity};
          if (!dependencies.isOpen()) return unavailable;
          const reading = Promise.resolve().then(() => dependencies.storage.issues.readReferenceImage?.({projectId, sessionId}, params) ?? unavailable).catch(() => unavailable);
          pending.add(reading);
          try { return await reading; } finally { pending.delete(reading); }
        },
        async readScreenshot(selection: RetainedScreenshotSelection): Promise<RetainedScreenshotReadResult> {
          const sessionId = normalizeStorageSessionId(selection.retainedSessionId);
          const params = {issueId: selection.issueId, referenceId: selection.referenceId};
          const expectedRevision = selection.expectedRevision;
          if (!isGetIssueScreenshotParams(params) || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1) throw new TypeError("Invalid retained screenshot selection");
          const identity = {projectId, sessionId, ...params};
          const unavailable = {status: "unavailable" as const, reason: "artifact-unavailable" as const, ...identity};
          if (!dependencies.isOpen()) return unavailable;
          const reading = (async (): Promise<RetainedScreenshotReadResult> => {
            const result = await readSnapshot({authorityId, projectId, sessionId, issueId: params.issueId}, {issueId: params.issueId, limit: 1}, expectedRevision);
            if (result.status === "conflict") return {status: "conflict", actualRevision: result.actualRevision, ...identity};
            if (result.status === "not-found") return {status: "not-found", ...identity};
            if (result.status !== "found") return unavailable;
            return await dependencies.storage.issues.readScreenshot?.({projectId, sessionId}, params) ?? unavailable;
          })().catch(() => unavailable);
          pending.add(reading);
          try {return await reading;} finally {pending.delete(reading);}
        },
        async read(selection: RetainedInspectionSelection): Promise<RetainedInspectionReadResult> {
          const sessionId = normalizeStorageSessionId(selection.retainedSessionId);
          const params = { issueId: selection.issueId, limit: MAX_ISSUE_TRACE_LIMIT };
          if (
            !isGetIssueTraceParams(params) ||
            (selection.expectedRevision !== undefined &&
              (!Number.isSafeInteger(selection.expectedRevision) || selection.expectedRevision < 1))
          ) {
            throw new TypeError("Invalid retained Issue selection");
          }
          const locator = Object.freeze({
            authorityId,
            projectId,
            sessionId,
            issueId: params.issueId,
          });
          if (!dependencies.isOpen())
            return { status: "unavailable", locator, reason: "binding-closed" };
          // Capture caller inputs before suspension; a mutation cannot change the selected revision.
          const expectedRevision = selection.expectedRevision;
          const reading = readSnapshot(locator, params, expectedRevision);
          pending.add(reading);
          try {
            return await reading;
          } finally {
            pending.delete(reading);
          }
        },
      });
    },
    createCatalog(options: RetainedInspectionReaderOptions): RetainedInspectionCatalog {
      return createRetainedCatalog(boundScope(options), {...dependencies, async track<T>(reading: Promise<T>) {
        pending.add(reading); try {return await reading;} finally {pending.delete(reading);}
      }});
    },
    async drain(): Promise<void> {
      await Promise.allSettled([...pending]);
    },
  };

  async function readSnapshot(
    locator: RetainedInspectionLocator,
    params: { issueId: string; limit: number },
    expectedRevision: number | undefined,
  ): Promise<RetainedInspectionReadResult> {
    let result;
    try {
      result = await dependencies.storage.issues.trace(
        { projectId: locator.projectId, sessionId: locator.sessionId },
        params,
      );
    } catch (error) {
      if (error instanceof StorageError && error.code === "STORAGE_SCOPE_DENIED") {
        return { status: "not-found", locator };
      }
      return { status: "unavailable", locator, reason: "storage-unavailable" };
    }
    if (
      !isGetIssueTraceResult(result, params, locator.sessionId) ||
      (result.status === "found" ? result.trace.issue.scope.projectId : result.projectId) !==
        locator.projectId
    ) {
      return { status: "unavailable", locator, reason: "invalid-record" };
    }
    if (result.status === "not-found") return { status: "not-found", locator };
    if (result.status === "unavailable")
      return { status: "unavailable", locator, reason: "storage-unavailable" };
    const revision = result.trace.issue.revision;
    if (expectedRevision !== undefined && expectedRevision !== revision) {
      return { status: "conflict", locator, actualRevision: revision };
    }
    const trace = structuredClone(result.trace);
    const identity = { ...locator, revision };
    const format = "inspection-issue-trace/1" as const;
    const content = canonicalJson({ format, identity, trace });
    const digest = `sha256:${createHash("sha256").update(content, "utf8").digest("hex")}`;
    return deepFreeze({
      status: "found" as const,
      snapshot: { format, identity, trace, content, digest },
    });
  }
}

function readAuthorityId(value: string): string {
  if (typeof value !== "string" || !value.length || value.length > 256 || value.trim() !== value) {
    throw new TypeError("Retained authorityId must be a bounded non-empty string");
  }
  return value;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  return `{${Object.keys(value)
    .sort()
    .map(
      (key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`,
    )
    .join(",")}}`;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
