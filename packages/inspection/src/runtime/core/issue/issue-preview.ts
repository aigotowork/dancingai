/** @aiPurpose Retain bounded frozen selection evidence independently of Issue mutations and mutable annotations. */
import { createId, type ComponentIndexRecord, type ScreenshotRole } from "@dancingai/inspection-contracts/values";
import type { IssueCreateRequest, IssueScreenshotArtifactDraft } from "./issue-contracts.js";
import type { IssueEvidenceCaptureResult } from "./issue-evidence.js";
import type { PreparedIssueRequest } from "./issue-request.js";

export const ISSUE_PREVIEW_TTL_MS = 300_000;
const MAX_PREVIEWS = 4;
const MAX_PREVIEW_BYTES = 2_097_152;
const MAX_STORE_BYTES = 4_194_304;

/** @aiPurpose Capture without authoring or mutation identity. @aiUsage Supply original selection identity and host scope. */
export type IssuePreviewRequest = Omit<
  IssueCreateRequest,
  "clientMutationId" | "annotation" | "referenceImages" | "previewId"
> & { readonly selectionId: string; readonly selectedAt: number; readonly screenshotRoles?: readonly ScreenshotRole[] };

export type IssuePreviewScreenshot =
  | {
      readonly role: ScreenshotRole;
      readonly status: "captured";
      readonly artifact: IssueScreenshotArtifactDraft;
      readonly capturedAt: number;
      readonly sourceComponentId?: string;
    }
  | { readonly role: ScreenshotRole; readonly status: "unavailable"; readonly reason: string };

/** @aiPurpose Expose copied original evidence without issuing an Issue identity. @aiUsage Client projects bounded display facts and screenshots from this value. */
export interface IssueCapturePreview {
  readonly id: string;
  readonly capturedAt: number;
  readonly expiresAt: number;
  readonly request: PreparedIssueRequest;
  readonly component?: ComponentIndexRecord;
  readonly evidence: IssueEvidenceCaptureResult;
  readonly screenshots: readonly IssuePreviewScreenshot[];
}

export type IssuePreviewResult =
  | { readonly status: "captured"; readonly preview: IssueCapturePreview }
  | {
      readonly status: "unavailable";
      readonly reason:
        | "runtime-not-ready"
        | "target-unavailable"
        | "capture-invalidated"
        | "capacity-exhausted"
        | "capture-failed";
    };

export interface RetainedIssuePreview {
  readonly preview: IssueCapturePreview;
  readonly isCurrent: () => boolean;
}

/** Owns TTL/FIFO/byte retention; closure guards borrow only the original session and Document authority. */
export class IssuePreviewStore {
  readonly #entries = new Map<string, RetainedIssuePreview & { bytes: number }>();
  #bytes = 0;
  constructor(readonly now: () => number) {}

  retain(
    value: Omit<IssueCapturePreview, "id" | "expiresAt">,
    isCurrent: () => boolean,
  ): IssuePreviewResult {
    this.#prune();
    const preview: IssueCapturePreview = structuredClone({
      ...value,
      id: createId("preview"),
      expiresAt: value.capturedAt + ISSUE_PREVIEW_TTL_MS,
    });
    const bytes = JSON.stringify(preview).length * 2;
    if (bytes > MAX_PREVIEW_BYTES || preview.expiresAt <= this.now())
      return { status: "unavailable", reason: "capacity-exhausted" };
    while (this.#entries.size >= MAX_PREVIEWS || this.#bytes + bytes > MAX_STORE_BYTES)
      this.#remove(this.#entries.keys().next().value!);
    this.#entries.set(preview.id, { preview, isCurrent, bytes });
    this.#bytes += bytes;
    return { status: "captured", preview: structuredClone(preview) };
  }

  get(request: PreparedIssueRequest): RetainedIssuePreview | undefined {
    this.#prune();
    const stored =
      request.previewId === undefined ? undefined : this.#entries.get(request.previewId);
    if (stored === undefined || !current(stored.isCurrent)) return undefined;
    const original = stored.preview.request;
    const expectedRoles = original.includeScreenshot ? original.target?.type === "component" ? ["component", "parent", "page"] : original.target?.type === "page" ? ["page"] : ["component", "page"] : [];
    // A single-scope inspection preview cannot stand in for complete Issue evidence.
    if (stored.preview.screenshots.length !== expectedRoles.length || stored.preview.screenshots.some((image, index) => image.role !== expectedRoles[index])) return undefined;
    if (
      original.projectId !== request.projectId ||
      original.sessionId !== request.sessionId ||
      original.selectionId !== request.selectionId ||
      original.selectedAt !== request.selectedAt ||
      original.componentId !== request.componentId ||
      original.includeScreenshot !== request.includeScreenshot ||
      JSON.stringify(original.target) !== JSON.stringify(request.target)
    )
      return undefined;
    return { preview: structuredClone(stored.preview), isCurrent: stored.isCurrent };
  }

  clear(): void {
    this.#entries.clear();
    this.#bytes = 0;
  }
  #prune(): void {
    for (const [id, entry] of this.#entries)
      if (entry.preview.expiresAt <= this.now() || !current(entry.isCurrent)) this.#remove(id);
  }
  #remove(id: string): void {
    const entry = this.#entries.get(id);
    if (entry) this.#bytes -= entry.bytes;
    this.#entries.delete(id);
  }
}

function current(check: () => boolean): boolean {
  try {
    return check() === true;
  } catch {
    return false;
  }
}
