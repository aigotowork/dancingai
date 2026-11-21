/** @aiPurpose Validate and copy retained Issue evidence without changing original identity or sampled geometry. */
import { isScreenshotSampling } from "@dancingai/inspection-contracts/values";
import type { ComponentStateSnapshot, TimelineRecord } from "@dancingai/inspection-contracts/values";
import {
  cloneComponentIndexRecord,
  cloneSourceLocation,
} from "../component/component-index-snapshot.js";
import { isMountedComponentId } from "../component/mounted-component-id.js";
import type { OperationTerminalTrace } from "../operation/operation-contracts.js";
import { cloneOperationTrace } from "../operation/operation-snapshot.js";
import { cloneAndValidateComponentStateSnapshot } from "../state/state-snapshot.js";
import { cloneTimelineRecord } from "../timeline-store.js";
import type { ComponentVisualContextValue } from "../visual/component-visual-value.js";
import { cloneComponentVisualProviderValue } from "../visual/component-visual-value.js";
import type {
  EvidenceCapture,
  IssueAnnotation,
  IssueComponentCapture,
  IssueMutationIdentity,
  IssueMutationScope,
  IssueRect,
  IssueScreenshotArtifact,
  IssueScreenshotReference,
  IssueTarget,
  IssueViewport,
  RuntimeIssue,
} from "./issue-contracts.js";

export function cloneIssue(issue: RuntimeIssue): RuntimeIssue {
  return {
    ...issue,
    ...(issue.referenceImages === undefined ? {} : { referenceImages: structuredClone(issue.referenceImages) }),
    mutation: cloneIssueMutationIdentity(issue.mutation),
    ...(issue.promotion === undefined ? {} : { promotion: structuredClone(issue.promotion) }),
    ...(issue.route === undefined ? {} : { route: issue.route }),
    ...(issue.url === undefined ? {} : { url: issue.url }),
    ...(issue.viewport === undefined ? {} : { viewport: cloneIssueViewport(issue.viewport) }),
    ...(issue.target === undefined ? {} : { target: cloneIssueTarget(issue.target) }),
    ...(issue.component === undefined
      ? {}
      : { component: cloneComponentIndexRecord(issue.component) }),
    ...(issue.source === undefined ? {} : { source: cloneSourceLocation(issue.source) }),
    ...(issue.annotation === undefined
      ? {}
      : { annotation: cloneIssueAnnotation(issue.annotation) }),
    evidence: {
      component: cloneComponentCapture(issue.evidence.component),
      state: cloneEvidence(issue.evidence.state, "state"),
      visual: cloneEvidence(issue.evidence.visual, "visual"),
      operations: cloneEvidence(issue.evidence.operations, "operations"),
      timeline: cloneEvidence(issue.evidence.timeline, "timeline"),
      browser: cloneEvidence(issue.evidence.browser, "browser"),
      screenshot: cloneEvidence(issue.evidence.screenshot, "screenshot"),
    },
    resolution: { ...issue.resolution },
  };
}

export function cloneIssueMutationIdentity(identity: IssueMutationIdentity): IssueMutationIdentity {
  return {
    clientMutationId: identity.clientMutationId,
    projectId: identity.projectId,
    sessionId: identity.sessionId,
  };
}

export function sameIssueMutationScope(
  left: IssueMutationScope,
  right: IssueMutationScope,
): boolean {
  return left.projectId === right.projectId && left.sessionId === right.sessionId;
}

export function cloneIssueTarget(value: IssueTarget): IssueTarget {
  assertPlainIssueRecord(value, ["type", "componentId", "rect", "anchor"], "Issue target");
  assertIssueOptionalFieldsDefined(value, ["type", "componentId", "rect", "anchor"]);
  if (value.type === "page") {
    if (!hasOnlyIssueKeys(value, ["type", "anchor"]) || typeof value.anchor !== "string" || !value.anchor.trim() || value.anchor.length > 512) throw new TypeError("Invalid Issue page target");
    return { type: "page", anchor: value.anchor };
  }
  if (value.type === "component") {
    if (!hasOnlyIssueKeys(value, ["type", "componentId"])) {
      throw new TypeError("Invalid Issue component target");
    }
    return {
      type: "component",
      componentId: readMountedIssueComponentId(value.componentId),
    };
  }
  if (value.type !== "region" || !hasOnlyIssueKeys(value, ["type", "rect"])) {
    throw new TypeError("Invalid Issue target");
  }
  return { type: "region", rect: cloneIssueRect(value.rect) };
}

export function cloneIssueViewport(value: IssueViewport): IssueViewport {
  assertPlainIssueRecord(value, ["width", "height", "deviceScaleFactor"], "Issue viewport");
  assertIssueOptionalFieldsDefined(value, ["width", "height", "deviceScaleFactor"]);
  if (
    !isFiniteNumber(value.width) ||
    !isFiniteNumber(value.height) ||
    value.width <= 0 ||
    value.height <= 0 ||
    (value.deviceScaleFactor !== undefined &&
      (!isFiniteNumber(value.deviceScaleFactor) || value.deviceScaleFactor <= 0))
  ) {
    throw new TypeError("Invalid Issue viewport");
  }
  return {
    width: value.width,
    height: value.height,
    ...(value.deviceScaleFactor === undefined
      ? {}
      : { deviceScaleFactor: value.deviceScaleFactor }),
  };
}

export function cloneIssueAnnotation(value: IssueAnnotation): IssueAnnotation {
  assertPlainIssueRecord(value, ["content", "severity", "author"], "Issue annotation");
  assertIssueOptionalFieldsDefined(value, ["content", "severity", "author"]);
  if (
    typeof value.content !== "string" ||
    value.content.length === 0 ||
    value.content.trim().length === 0 ||
    value.content.length > 4_096 ||
    !["bug", "suggestion", "question"].includes(value.severity)
  ) {
    throw new TypeError("Invalid Issue annotation");
  }
  const author =
    value.author === undefined ? undefined : readOptionalIssueText(value.author, "author");
  return {
    content: value.content,
    severity: value.severity,
    ...(author === undefined ? {} : { author }),
  };
}

export function readIssueId(value: unknown, label: string): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 256 ||
    value.trim() !== value ||
    value.includes("\0")
  ) {
    throw new TypeError(`Invalid ${label}`);
  }
  return value;
}

export function readMountedIssueComponentId(value: unknown): string {
  if (!isMountedComponentId(value)) throw new TypeError("Invalid componentId");
  return value;
}

export function readOptionalIssueText(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  return readIssueId(value, label);
}

/** Page locations follow the native runtime-presence 4096-character bound, independently of 256-character identities. */
export function readOptionalIssueLocation(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length === 0 || value.length > 4096 || value.trim() !== value || value.includes("\0")) throw new TypeError(`Invalid ${label}`);
  return value;
}

export function cloneIssueScreenshotReference(
  value: IssueScreenshotReference,
): IssueScreenshotReference {
  assertPlainIssueRecord(
    value,
    ["id", "kind", "mimeType", "width", "height", "capturedAt", "sampling", "role", "sourceComponentId"],
    "Screenshot reference",
  );
  assertIssueOptionalFieldsDefined(value, [
    "id",
    "kind",
    "mimeType",
    "width",
    "height",
    "capturedAt",
  ]);
  if (
    (Object.hasOwn(value, "sampling") && !isScreenshotSampling(value.sampling)) ||
    (Object.hasOwn(value, "role") && !["component", "parent", "page"].includes(value.role as string)) ||
    (Object.hasOwn(value, "sourceComponentId") && (!isMountedComponentId(value.sourceComponentId) || value.role === undefined || value.role === "page")) ||
    value.kind !== "screenshot" ||
    !["image/png", "image/webp"].includes(value.mimeType) ||
    !isFiniteNumber(value.width) ||
    !isFiniteNumber(value.height) ||
    !isFiniteNumber(value.capturedAt)
  ) {
    throw new TypeError("Invalid Screenshot reference");
  }
  return {
    id: readIssueId(value.id, "screenshot referenceId"),
    kind: "screenshot",
    mimeType: value.mimeType,
    width: value.width,
    height: value.height,
    capturedAt: value.capturedAt,
    ...(value.role === undefined ? {} : { role: value.role }),
    ...(value.sourceComponentId === undefined ? {} : { sourceComponentId: value.sourceComponentId }),
    ...(value.sampling === undefined ? {} : { sampling: {
      kind: value.sampling.kind, componentRect: { ...value.sampling.componentRect },
      rect: { ...value.sampling.rect }, viewport: { ...value.sampling.viewport },
      ...(value.sampling.basis === undefined ? {} : { basis: { ...value.sampling.basis } }),
    } }),
  };
}

export function cloneIssueScreenshotArtifact(
  value: IssueScreenshotArtifact,
): IssueScreenshotArtifact {
  assertPlainIssueRecord(
    value,
    ["id", "kind", "mimeType", "width", "height", "capturedAt", "base64", "sampling", "role", "sourceComponentId"],
    "Screenshot artifact",
  );
  assertIssueOptionalFieldsDefined(value, [
    "id",
    "kind",
    "mimeType",
    "width",
    "height",
    "capturedAt",
    "base64",
  ]);
  const reference = cloneIssueScreenshotReference({
    id: value.id,
    kind: value.kind,
    mimeType: value.mimeType,
    width: value.width,
    height: value.height,
    capturedAt: value.capturedAt,
    ...(value.role === undefined ? {} : { role: value.role }),
    ...(value.sourceComponentId === undefined ? {} : { sourceComponentId: value.sourceComponentId }),
    ...(Object.hasOwn(value, "sampling") ? { sampling: value.sampling } : {}),
  });
  if (typeof value.base64 !== "string") throw new TypeError("Invalid Screenshot artifact");
  return { ...reference, base64: value.base64 };
}

export function assertPlainIssueRecord<T>(
  value: T,
  knownKeys: readonly string[],
  label: string,
): asserts value is T & Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`Invalid ${label}`);
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(`Invalid ${label}`);
  }
  if (!hasOnlyIssueKeys(value as Record<string, unknown>, knownKeys)) {
    throw new TypeError(`Invalid ${label}`);
  }
  for (const key of Object.keys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !("value" in descriptor)) {
      throw new TypeError(`Invalid ${label}`);
    }
  }
}

export function assertIssueOptionalFieldsDefined(
  value: Record<string, unknown>,
  keys: readonly string[],
): void {
  for (const key of keys) {
    if (Object.hasOwn(value, key) && value[key] === undefined) {
      throw new TypeError(`Invalid ${key}`);
    }
  }
}

function cloneIssueRect(value: IssueRect): IssueRect {
  assertPlainIssueRecord(value, ["x", "y", "width", "height"], "Issue region");
  assertIssueOptionalFieldsDefined(value, ["x", "y", "width", "height"]);
  if (
    !isFiniteNumber(value.x) ||
    !isFiniteNumber(value.y) ||
    !isFiniteNumber(value.width) ||
    !isFiniteNumber(value.height) ||
    value.width < 0 ||
    value.height < 0
  ) {
    throw new TypeError("Invalid Issue region");
  }
  return { x: value.x, y: value.y, width: value.width, height: value.height };
}

function cloneEvidence<T>(evidence: EvidenceCapture<T>, kind: string): EvidenceCapture<T> {
  if (evidence.status !== "captured") return { ...evidence } as EvidenceCapture<T>;
  let value: T;
  if (kind === "state") {
    const snapshot = evidence.value as ComponentStateSnapshot;
    value = cloneAndValidateComponentStateSnapshot(snapshot, snapshot.componentId) as T;
  } else if (kind === "visual") {
    value = cloneComponentVisualProviderValue(evidence.value as ComponentVisualContextValue) as T;
  } else if (kind === "operations") {
    value = (evidence.value as readonly OperationTerminalTrace[]).map(cloneOperationTrace) as T;
  } else if (kind === "screenshot") {
    value = (evidence.value as readonly IssueScreenshotReference[]).map(
      cloneIssueScreenshotReference,
    ) as T;
  } else {
    value = (evidence.value as readonly TimelineRecord[]).map(cloneTimelineRecord) as T;
  }
  return {
    status: "captured",
    value,
    capturedAt: evidence.capturedAt,
    ...(evidence.truncated === undefined ? {} : { truncated: evidence.truncated }),
    ...(evidence.partial === undefined ? {} : { partial: evidence.partial }),
    ...(evidence.limitations === undefined ? {} : { limitations: [...evidence.limitations] }),
    ...(evidence.snapshotId === undefined ? {} : { snapshotId: evidence.snapshotId }),
  };
}

function cloneComponentCapture(value: IssueComponentCapture): IssueComponentCapture {
  return value.status === "captured"
    ? { status: "captured", component: cloneComponentIndexRecord(value.component) }
    : { ...value };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function hasOnlyIssueKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}
