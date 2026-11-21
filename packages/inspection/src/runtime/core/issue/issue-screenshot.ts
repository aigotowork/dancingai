/** @aiPurpose Stage bounded screenshot bytes and their original sampling geometry for atomic Issue retention. */
import { isScreenshotSampling } from "@dancingai/inspection-contracts/values";
import { createId } from "@dancingai/inspection-contracts/values";
import {
  assertIssueOptionalFieldsDefined,
  assertPlainIssueRecord,
  cloneIssueScreenshotArtifact,
  cloneIssueTarget,
  cloneIssueViewport,
} from "./issue-clone.js";
import type {
  IssueScreenshotArtifact,
  IssueScreenshotArtifactDraft,
  IssueScreenshotCapturePort,
  IssueScreenshotCaptureRequest,
  IssueScreenshotReference,
  IssueTarget,
  IssueViewport,
} from "./issue-contracts.js";
import {
  ISSUE_SCREENSHOT_ARTIFACT_LIMIT,
  ISSUE_SCREENSHOT_BASE64_LIMIT,
  ISSUE_SCREENSHOT_CAPTURE_DEADLINE_MS,
  ISSUE_SCREENSHOT_PIXEL_LIMIT,
  ISSUE_SCREENSHOT_STORE_BASE64_LIMIT,
} from "./issue-contracts.js";

export interface IssueScreenshotCaptureInput {
  readonly port: IssueScreenshotCapturePort | undefined;
  readonly projectId: string;
  readonly sessionId: string;
  readonly componentId?: string;
  readonly target?: IssueTarget;
  readonly viewport?: IssueViewport;
  readonly captureStartedAt: number;
  readonly signal: AbortSignal;
  readonly now: () => number;
}

export type IssueScreenshotCaptureResult =
  | { readonly status: "captured"; readonly artifact: IssueScreenshotArtifactDraft }
  | { readonly status: "unavailable"; readonly reason: string }
  | { readonly status: "error"; readonly code: string; readonly message: string };

export interface StagedIssueScreenshot {
  readonly artifact: IssueScreenshotArtifact;
  readonly reference: IssueScreenshotReference;
}

/** Owns bounded bytes only after the Issue coordinator has claimed a mutation. */
export class IssueScreenshotStore {
  readonly #artifacts = new Map<
    string,
    { readonly issueId: string; readonly artifact: IssueScreenshotArtifact }
  >();
  #base64Length = 0;

  stage(
    draft: IssueScreenshotArtifactDraft,
    capturedAt: number,
    context: Pick<IssueScreenshotReference, "role" | "sourceComponentId"> = {},
  ):
    | { readonly status: "staged"; readonly stage: StagedIssueScreenshot }
    | { readonly status: "invalid"; readonly code: string; readonly message: string }
    | { readonly status: "capacity" } {
    let normalized: IssueScreenshotArtifactDraft;
    try {
      normalized = cloneAndValidateDraft(draft);
    } catch (error) {
      return { status: "invalid", code: "invalid-screenshot", message: messageFor(error) };
    }
    if (
      this.#artifacts.size >= ISSUE_SCREENSHOT_ARTIFACT_LIMIT ||
      this.#base64Length + normalized.base64.length > ISSUE_SCREENSHOT_STORE_BASE64_LIMIT
    ) {
      return { status: "capacity" };
    }
    const id = this.#allocateId();
    const reference: IssueScreenshotReference = {
      id,
      kind: "screenshot",
      mimeType: normalized.mimeType,
      width: normalized.width,
      height: normalized.height,
      capturedAt,
      ...context,
      ...(normalized.sampling === undefined ? {} : { sampling: normalized.sampling }),
    };
    return {
      status: "staged",
      stage: {
        reference,
        artifact: { ...reference, base64: normalized.base64 },
      },
    };
  }

  /** Check a complete batch before the Issue commit; no bytes are retained by staging. */
  canCommit(stages: readonly StagedIssueScreenshot[]): boolean {
    return this.#artifacts.size + stages.length <= ISSUE_SCREENSHOT_ARTIFACT_LIMIT &&
      this.#base64Length + stages.reduce((n, s) => n + s.artifact.base64.length, 0) <= ISSUE_SCREENSHOT_STORE_BASE64_LIMIT &&
      new Set(stages.map(s => s.reference.id)).size === stages.length;
  }

  commit(issueId: string, stage: StagedIssueScreenshot): void {
    const artifact = cloneIssueScreenshotArtifact(stage.artifact);
    this.#artifacts.set(stage.reference.id, { issueId, artifact });
    this.#base64Length += artifact.base64.length;
  }

  get(issueId: string, referenceId: string): IssueScreenshotArtifact | undefined {
    const stored = this.#artifacts.get(referenceId);
    if (stored === undefined || stored.issueId !== issueId) return undefined;
    return cloneIssueScreenshotArtifact(stored.artifact);
  }

  releaseIssue(issueId: string): void {
    for (const [referenceId, stored] of this.#artifacts) {
      if (stored.issueId !== issueId) continue;
      this.#base64Length -= stored.artifact.base64.length;
      this.#artifacts.delete(referenceId);
    }
  }

  clear(): void {
    this.#artifacts.clear();
    this.#base64Length = 0;
  }

  #allocateId(): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const id = createId("screenshot");
      if (!this.#artifacts.has(id)) return id;
    }
    throw new Error("Unable to allocate a unique Screenshot artifact id");
  }
}

export async function captureIssueScreenshot(
  input: IssueScreenshotCaptureInput,
): Promise<IssueScreenshotCaptureResult> {
  if (input.port === undefined) return { status: "unavailable", reason: "provider-not-registered" };
  const controller = new AbortController();
  let timedOut = false;
  const forwardAbort = () => controller.abort();
  input.signal.addEventListener("abort", forwardAbort, { once: true });
  if (input.signal.aborted) controller.abort();
  const deadlineAt = input.now() + ISSUE_SCREENSHOT_CAPTURE_DEADLINE_MS;
  const timeout = setTimeout(
    () => {
      timedOut = true;
      controller.abort();
    },
    Math.max(0, deadlineAt - input.now()),
  );
  try {
    if (controller.signal.aborted) return { status: "unavailable", reason: "stale-capture" };
    const outcome = await Promise.race([
      awaitPortOutcome(input.port, {
        projectId: input.projectId,
        sessionId: input.sessionId,
        ...(input.componentId === undefined ? {} : { componentId: input.componentId }),
        ...(input.target === undefined ? {} : { target: cloneIssueTarget(input.target) }),
        ...(input.viewport === undefined ? {} : { viewport: cloneIssueViewport(input.viewport) }),
        captureStartedAt: input.captureStartedAt,
        deadlineAt,
        signal: controller.signal,
      }),
      new Promise<undefined>((resolve) => {
        controller.signal.addEventListener("abort", () => resolve(undefined), { once: true });
      }),
    ]);
    if (outcome === undefined || controller.signal.aborted) {
      return timedOut
        ? { status: "error", code: "screenshot-timeout", message: "Screenshot capture timed out" }
        : { status: "unavailable", reason: "stale-capture" };
    }
    return outcome;
  } catch (error) {
    return {
      status: "error",
      code: "screenshot-provider-error",
      message: messageFor(error),
    };
  } finally {
    clearTimeout(timeout);
    input.signal.removeEventListener("abort", forwardAbort);
  }
}

async function awaitPortOutcome(
  port: IssueScreenshotCapturePort,
  request: IssueScreenshotCaptureRequest,
): Promise<IssueScreenshotCaptureResult> {
  const outcome: unknown = await port.capture(request);
  assertPlainIssueRecord(outcome, ["status", "artifact", "code", "message"], "Screenshot outcome");
  assertIssueOptionalFieldsDefined(outcome, ["status", "artifact", "code", "message"]);
  if (outcome.status === "captured") {
    if (!Object.hasOwn(outcome, "artifact")) throw new TypeError("Invalid Screenshot outcome");
    try { return { status: "captured", artifact: cloneAndValidateDraft(outcome.artifact as IssueScreenshotArtifactDraft) }; }
    catch (error) { return { status: "error", code: "invalid-screenshot", message: messageFor(error) }; }
  }
  if (outcome.status === "unavailable") {
    return { status: "unavailable", reason: readCode(outcome.code, "Screenshot unavailable code") };
  }
  if (outcome.status === "error") {
    return {
      status: "error",
      code: readCode(outcome.code, "Screenshot error code"),
      message: readMessage(outcome.message),
    };
  }
  throw new TypeError("Invalid Screenshot outcome");
}

export function cloneAndValidateDraft(value: IssueScreenshotArtifactDraft): IssueScreenshotArtifactDraft {
  assertPlainIssueRecord(value, ["mimeType", "width", "height", "base64", "sampling"], "Screenshot artifact");
  assertIssueOptionalFieldsDefined(value, ["mimeType", "width", "height", "base64"]);
  if (
    (Object.hasOwn(value, "sampling") && !isScreenshotSampling(value.sampling)) ||
    !["image/png", "image/webp"].includes(value.mimeType) ||
    !Number.isSafeInteger(value.width) ||
    !Number.isSafeInteger(value.height) ||
    value.width < 1 ||
    value.width > 4096 ||
    value.height < 1 ||
    value.height > 4096 ||
    value.width * value.height > ISSUE_SCREENSHOT_PIXEL_LIMIT ||
    typeof value.base64 !== "string" ||
    value.base64.length === 0 ||
    value.base64.length > ISSUE_SCREENSHOT_BASE64_LIMIT ||
    value.base64.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.base64)
  ) {
    throw new TypeError("Invalid Screenshot artifact");
  }
  return {
    mimeType: value.mimeType,
    width: value.width,
    height: value.height,
    base64: value.base64,
    ...(value.sampling === undefined ? {} : { sampling: {
      kind: value.sampling.kind, componentRect: { ...value.sampling.componentRect },
      rect: { ...value.sampling.rect }, viewport: { ...value.sampling.viewport },
      ...(value.sampling.basis === undefined ? {} : { basis: { ...value.sampling.basis } }),
    } }),
  };
}

function readCode(value: unknown, label: string): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 64 ||
    !/^[a-z0-9-]+$/.test(value)
  ) {
    throw new TypeError(`Invalid ${label}`);
  }
  return value;
}

function readMessage(value: unknown): string {
  if (typeof value !== "string" || value.length === 0)
    throw new TypeError("Invalid Screenshot error");
  return value.slice(0, 256);
}

function messageFor(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown Screenshot error";
  return message.slice(0, 256);
}
