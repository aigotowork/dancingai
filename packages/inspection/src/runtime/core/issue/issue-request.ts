import { isReferenceImageDrafts, type ReferenceImageDraft } from "@dancingai/inspection-contracts/values";
import { MAX_TIMELINE_QUERY_LIMIT } from "../timeline-store.js";
import {
  assertIssueOptionalFieldsDefined,
  assertPlainIssueRecord,
  cloneIssueAnnotation,
  cloneIssueTarget,
  cloneIssueViewport,
  readIssueId,
  readMountedIssueComponentId,
  readOptionalIssueText,
  readOptionalIssueLocation,
} from "./issue-clone.js";
import type {
  IssueAnnotation,
  IssueCreateRequest,
  IssueEvidenceRequest,
  IssueListFilter,
  IssueMutationScope,
  IssueResolutionRequest,
  IssueTarget,
  IssueType,
  IssueViewport,
} from "./issue-contracts.js";
import { DEFAULT_ISSUE_LIST_LIMIT, MAX_ISSUE_LIST_LIMIT } from "./issue-contracts.js";

export interface NormalizedIssueRequest {
  readonly previewId?: string;
  readonly selectionId?: string;
  readonly selectedAt?: number;
  readonly referenceImages?: readonly ReferenceImageDraft[];
  readonly clientMutationId: string;
  readonly sessionId?: string;
  readonly projectId?: string;
  readonly route?: string;
  readonly url?: string;
  readonly viewport?: IssueViewport;
  readonly type: IssueType;
  readonly componentId?: string;
  readonly target?: IssueTarget;
  readonly annotation?: IssueAnnotation;
  readonly includeScreenshot: boolean;
  readonly evidence: Required<
    Pick<IssueEvidenceRequest, "state" | "visual" | "operations" | "timeline" | "browser">
  > &
    IssueEvidenceRequest;
}

export interface PreparedIssueRequest {
  readonly previewId?: string;
  readonly selectionId?: string;
  readonly selectedAt?: number;
  readonly referenceImages?: readonly ReferenceImageDraft[];
  readonly clientMutationId: string;
  readonly sessionId: string;
  readonly projectId: string;
  readonly route?: string;
  readonly url?: string;
  readonly viewport?: IssueViewport;
  readonly type: IssueType;
  readonly componentId?: string;
  readonly target?: IssueTarget;
  readonly annotation?: IssueAnnotation;
  readonly includeScreenshot: boolean;
  readonly evidence: NormalizedIssueRequest["evidence"];
}

export interface IssueRequestDefaults {
  readonly route: string | undefined;
  readonly url: string | undefined;
  readonly viewport: IssueViewport | undefined;
}

export function prepareIssueRequest(
  request: NormalizedIssueRequest,
  scope: IssueMutationScope,
  defaults: IssueRequestDefaults,
): PreparedIssueRequest {
  const target =
    request.target ??
    (request.componentId === undefined
      ? undefined
      : ({ type: "component", componentId: request.componentId } satisfies IssueTarget));
  const route = request.route ?? defaults.route;
  const url = request.url ?? defaults.url;
  const viewport = request.viewport ?? defaults.viewport;
  return {
    clientMutationId: request.clientMutationId,
    projectId: scope.projectId,
    sessionId: scope.sessionId,
    ...(route === undefined ? {} : { route }),
    ...(url === undefined ? {} : { url }),
    ...(viewport === undefined ? {} : { viewport: cloneIssueViewport(viewport) }),
    ...(request.previewId === undefined ? {} : { previewId: request.previewId }),
    ...(request.selectionId === undefined ? {} : { selectionId: request.selectionId }),
    ...(request.selectedAt === undefined ? {} : { selectedAt: request.selectedAt }),
    type: request.type,
    ...(request.componentId === undefined ? {} : { componentId: request.componentId }),
    ...(target === undefined ? {} : { target: cloneIssueTarget(target) }),
    ...(request.annotation === undefined
      ? {}
      : { annotation: cloneIssueAnnotation(request.annotation) }),
    includeScreenshot: request.includeScreenshot,
    ...(request.referenceImages === undefined ? {} : { referenceImages: structuredClone(request.referenceImages) }),
    evidence: { ...request.evidence },
  };
}

export function fingerprintIssueRequest(request: PreparedIssueRequest): string {
  return JSON.stringify({
    ...(request.previewId === undefined ? {} : { previewId: request.previewId }),
    ...(request.selectionId === undefined ? {} : { selectionId: request.selectionId }),
    ...(request.selectedAt === undefined ? {} : { selectedAt: request.selectedAt }),
    type: request.type,
    componentId: request.componentId ?? null,
    target: request.target ?? null,
    annotation: request.annotation ?? null,
    includeScreenshot: request.includeScreenshot,
    ...(request.referenceImages === undefined ? {} : { referenceImages: structuredClone(request.referenceImages) }),
    route: request.route ?? null,
    url: request.url ?? null,
    viewport: request.viewport ?? null,
    evidence: request.evidence,
  });
}

export function normalizeIssueRequest(value: IssueCreateRequest): NormalizedIssueRequest {
  assertPlainIssueRecord(
    value,
    [
      "clientMutationId",
      "sessionId",
      "projectId",
      "route",
      "url",
      "viewport",
      "type",
      "componentId",
      "target",
      "annotation",
      "evidence",
      "includeScreenshot",
    "referenceImages", "previewId", "selectionId", "selectedAt",
    ],
    "Issue request",
  );
  assertIssueOptionalFieldsDefined(value, [
    "clientMutationId",
    "sessionId",
    "projectId",
    "route",
    "url",
    "viewport",
    "type",
    "componentId",
    "target",
    "annotation",
    "evidence",
    "includeScreenshot",
    "referenceImages", "previewId", "selectionId", "selectedAt",
  ]);
  if (value.referenceImages !== undefined && !isReferenceImageDrafts(value.referenceImages)) throw new TypeError("Invalid user reference images");
  if (value.selectedAt !== undefined && !isTimestamp(value.selectedAt)) throw new TypeError("Invalid selectedAt");
  if (value.previewId !== undefined && (value.selectionId === undefined || value.selectedAt === undefined)) throw new TypeError("Preview requires original selection identity");
  const evidence = value.evidence ?? {};
  assertPlainIssueRecord(
    evidence,
    [
      "state",
      "visual",
      "operations",
      "timeline",
      "browser",
      "timelineSince",
      "timelineUntil",
      "timelineLimit",
    ],
    "Issue evidence request",
  );
  assertIssueOptionalFieldsDefined(evidence, [
    "state",
    "visual",
    "operations",
    "timeline",
    "browser",
    "timelineSince",
    "timelineUntil",
    "timelineLimit",
  ]);
  const explicitComponentId =
    value.componentId === undefined ? undefined : readMountedIssueComponentId(value.componentId);
  const target = value.target === undefined ? undefined : cloneIssueTarget(value.target);
  if (
    target?.type === "component" &&
    explicitComponentId !== undefined &&
    target.componentId !== explicitComponentId
  ) {
    throw new TypeError("Issue component target does not match componentId");
  }
  const componentId =
    explicitComponentId ?? (target?.type === "component" ? target.componentId : undefined);
  const type = value.type ?? "manual_review";
  if (!isIssueType(type)) throw new TypeError("Invalid Issue type");
  if (value.includeScreenshot !== undefined && typeof value.includeScreenshot !== "boolean") {
    throw new TypeError("Invalid includeScreenshot");
  }
  for (const key of ["state", "visual", "operations", "timeline", "browser"] as const) {
    if (evidence[key] !== undefined && typeof evidence[key] !== "boolean") {
      throw new TypeError(`Invalid Issue evidence flag: ${key}`);
    }
  }
  const timelineLimit = evidence.timelineLimit;
  if (
    timelineLimit !== undefined &&
    (!Number.isSafeInteger(timelineLimit) ||
      timelineLimit < 1 ||
      timelineLimit > MAX_TIMELINE_QUERY_LIMIT)
  ) {
    throw new RangeError(`Issue timeline limit must be between 1 and ${MAX_TIMELINE_QUERY_LIMIT}`);
  }
  if (evidence.timelineSince !== undefined && !isTimestamp(evidence.timelineSince)) {
    throw new TypeError("Invalid Issue timelineSince");
  }
  if (evidence.timelineUntil !== undefined && !isTimestamp(evidence.timelineUntil)) {
    throw new TypeError("Invalid Issue timelineUntil");
  }
  if (
    evidence.timelineSince !== undefined &&
    evidence.timelineUntil !== undefined &&
    evidence.timelineSince > evidence.timelineUntil
  ) {
    throw new TypeError("Invalid Issue timeline range");
  }
  const sessionId = readOptionalIssueText(value.sessionId, "sessionId");
  const projectId = readOptionalIssueText(value.projectId, "projectId");
  const route = readOptionalIssueLocation(value.route, "route");
  const url = readOptionalIssueLocation(value.url, "url");
  const viewport = value.viewport === undefined ? undefined : cloneIssueViewport(value.viewport);
  return {
    ...(value.previewId === undefined ? {} : { previewId: readIssueId(value.previewId, "previewId") }),
    ...(value.selectionId === undefined ? {} : { selectionId: readIssueId(value.selectionId, "selectionId") }),
    ...(value.selectedAt === undefined ? {} : { selectedAt: value.selectedAt }),
    clientMutationId: readIssueId(value.clientMutationId, "clientMutationId"),
    ...(sessionId === undefined ? {} : { sessionId }),
    ...(projectId === undefined ? {} : { projectId }),
    ...(route === undefined ? {} : { route }),
    ...(url === undefined ? {} : { url }),
    ...(viewport === undefined ? {} : { viewport }),
    type,
    ...(componentId === undefined ? {} : { componentId }),
    ...(target === undefined ? {} : { target }),
    ...(value.annotation === undefined
      ? {}
      : { annotation: cloneIssueAnnotation(value.annotation) }),
    includeScreenshot: value.includeScreenshot ?? false,
    ...(value.referenceImages === undefined ? {} : { referenceImages: structuredClone(value.referenceImages) }),
    evidence: {
      state: evidence.state ?? true,
      visual: evidence.visual ?? true,
      operations: evidence.operations ?? true,
      timeline: evidence.timeline ?? true,
      browser: evidence.browser ?? true,
      ...(evidence.timelineSince === undefined ? {} : { timelineSince: evidence.timelineSince }),
      ...(evidence.timelineUntil === undefined ? {} : { timelineUntil: evidence.timelineUntil }),
      ...(timelineLimit === undefined ? {} : { timelineLimit }),
    },
  };
}

export function normalizeIssueResolutionRequest(
  value: IssueResolutionRequest | string | undefined,
): IssueResolutionRequest {
  if (typeof value === "string") {
    const resolvedBy = readOptionalIssueText(value, "resolvedBy");
    return resolvedBy === undefined ? {} : { resolvedBy };
  }
  if (value === undefined) return {};
  assertPlainIssueRecord(value, ["expectedVersion", "resolvedBy", "note"], "resolution request");
  assertIssueOptionalFieldsDefined(value, ["expectedVersion", "resolvedBy", "note"]);
  if (
    value.expectedVersion !== undefined &&
    (!Number.isSafeInteger(value.expectedVersion) || value.expectedVersion < 0)
  ) {
    throw new TypeError("Invalid expectedVersion");
  }
  const resolvedBy =
    value.resolvedBy === undefined
      ? undefined
      : readOptionalIssueText(value.resolvedBy, "resolvedBy");
  const note = value.note === undefined ? undefined : readOptionalIssueText(value.note, "note");
  return {
    ...(value.expectedVersion === undefined ? {} : { expectedVersion: value.expectedVersion }),
    ...(resolvedBy === undefined ? {} : { resolvedBy }),
    ...(note === undefined ? {} : { note }),
  };
}

export function normalizeIssueListFilter(
  value: IssueListFilter,
): IssueListFilter & { readonly limit: number } {
  assertPlainIssueRecord(value, ["componentId", "type", "resolved", "limit"], "Issue list filter");
  assertIssueOptionalFieldsDefined(value, ["componentId", "type", "resolved", "limit"]);
  const componentId =
    value.componentId === undefined ? undefined : readMountedIssueComponentId(value.componentId);
  if (value.type !== undefined && !isIssueType(value.type)) {
    throw new TypeError("Invalid Issue type filter");
  }
  if (value.resolved !== undefined && typeof value.resolved !== "boolean") {
    throw new TypeError("Invalid Issue resolved filter");
  }
  return {
    ...(componentId === undefined ? {} : { componentId }),
    ...(value.type === undefined ? {} : { type: value.type }),
    ...(value.resolved === undefined ? {} : { resolved: value.resolved }),
    limit: readIssueLimit(
      value.limit,
      DEFAULT_ISSUE_LIST_LIMIT,
      MAX_ISSUE_LIST_LIMIT,
      "Issue query",
    ),
  };
}

export function readIssueLimit(
  value: unknown,
  fallback: number,
  maximum: number,
  label: string,
): number {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > maximum) {
    throw new RangeError(`${label} limit must be between 1 and ${maximum}`);
  }
  return value;
}

function isTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isIssueType(value: unknown): value is IssueType {
  return (
    value === "runtime_error" ||
    value === "network_error" ||
    value === "manual_review" ||
    value === "state_anomaly" ||
    value === "visual_anomaly"
  );
}
