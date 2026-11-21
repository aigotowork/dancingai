/** @aiPurpose Verify finite preview wire validation, original selection correlation and screenshot provenance. */
import { describe, expect, it } from "vitest";
import {
  isCaptureReviewPreviewParams,
  isCaptureReviewPreviewResult,
  isCreateReviewIssueParams,
  RPC_METHODS,
  validateCaptureReviewPreviewRequest,
  type CaptureReviewPreviewResult,
} from "../../../src/protocol/index.js";

import { isCapturedEvidenceReference } from "../../../src/protocol/evidence.js";

const scope = { projectId: "project", sessionId: "session" };
const params = {
  selection: {
    selectionId: "selection",
    selectedAt: 100,
    target: { type: "component" as const, componentId: "component_a" },
  },
  includeScreenshot: true,
};
const captured = (): CaptureReviewPreviewResult => ({
  status: "captured",
  preview: {
    id: "preview_a",
    scope,
    selection: params.selection,
    capturedAt: 100,
    expiresAt: 300100,
    facts: {
      state: { status: "captured", capturedAt: 100, value: { count: 1 } },
      visual: { status: "unavailable", reason: "provider-not-registered" },
      timeline: { status: "captured", capturedAt: 100, value: [] },
    },
    screenshots: [
      {
        role: "component",
        status: "captured",
        mimeType: "image/png",
        width: 1,
        height: 1,
        base64: "AAAA",
        capturedAt: 101,
        sourceComponentId: "component_a",
      },
      { role: "parent", status: "unavailable", reason: "parent-unavailable" },
      {
        role: "page",
        status: "captured",
        mimeType: "image/png",
        width: 1,
        height: 1,
        base64: "AAAA",
        capturedAt: 102,
      },
    ],
  },
});

describe("selection preview protocol", () => {
  it("accepts explicit capture and later optional preview reference, rejecting authority injection", () => {
    expect(isCaptureReviewPreviewParams(params)).toBe(true);
    expect(
      validateCaptureReviewPreviewRequest({
        id: "request",
        type: "request",
        method: RPC_METHODS.captureReviewPreview,
        sessionId: scope.sessionId,
        params,
      }),
    ).toMatchObject({ ok: true });
    for (const extra of [
      { projectId: "foreign" },
      { annotation: {} },
      { clientMutationId: "mutation" },
      { previewId: "old" },
    ])
      expect(isCaptureReviewPreviewParams({ ...params, ...extra })).toBe(false);
    expect(
      isCreateReviewIssueParams({
        ...params,
        previewId: "preview_a",
        clientMutationId: "mutation",
        annotation: { content: "later", severity: "bug" },
      }),
    ).toBe(true);
    expect(
      isCreateReviewIssueParams({
        ...params,
        previewId: "",
        clientMutationId: "mutation",
        annotation: { content: "later", severity: "bug" },
      }),
    ).toBe(false);
  });
  it("checks original selection, trusted scope, finite facts, image order and roles", () => {
    expect(isCaptureReviewPreviewResult(captured(), params, scope)).toBe(true);
    for (const mutate of [
      (p: Extract<CaptureReviewPreviewResult, { status: "captured" }>["preview"]) =>
        (p.scope.sessionId = "foreign"),
      (p: Extract<CaptureReviewPreviewResult, { status: "captured" }>["preview"]) =>
        (p.selection.selectionId = "foreign"),
      (p: Extract<CaptureReviewPreviewResult, { status: "captured" }>["preview"]) =>
        p.selection.selectedAt++,
      (p: Extract<CaptureReviewPreviewResult, { status: "captured" }>["preview"]) => p.expiresAt++,
      (p: Extract<CaptureReviewPreviewResult, { status: "captured" }>["preview"]) =>
        Object.assign(p.facts.state, { value: "x".repeat(65537) }),
      (p: Extract<CaptureReviewPreviewResult, { status: "captured" }>["preview"]) =>
        p.screenshots.reverse(),
      (p: Extract<CaptureReviewPreviewResult, { status: "captured" }>["preview"]) =>
        p.screenshots.push(p.screenshots[0]!),
      (p: Extract<CaptureReviewPreviewResult, { status: "captured" }>["preview"]) =>
        Object.assign(p.screenshots[0]!, { sourceComponentId: "component_b" }),
      (p: Extract<CaptureReviewPreviewResult, { status: "captured" }>["preview"]) =>
        Object.assign(p.screenshots[2]!, { sourceComponentId: "component_a" }),
      (p: Extract<CaptureReviewPreviewResult, { status: "captured" }>["preview"]) =>
        Object.assign(p.screenshots[0]!, { capturedAt: 99 }),
    ]) {
      const value = structuredClone(captured());
      if (value.status !== "captured") throw new Error("Expected captured");
      mutate(value.preview);
      expect(isCaptureReviewPreviewResult(value, params, scope)).toBe(false);
    }
    expect(
      isCaptureReviewPreviewResult(captured(), { ...params, includeScreenshot: false }, scope),
    ).toBe(false);
  });
  it("retains optional screenshot context without rewriting the selected component scope", () => {
    const ref = {
      ...scope,
      kind: "screenshot",
      id: "image",
      capturedAt: 100,
      componentId: "component_a",
    };
    expect(isCapturedEvidenceReference(ref, scope)).toBe(true);
    expect(
      isCapturedEvidenceReference(
        { ...ref, role: "parent", sourceComponentId: "component_parent" },
        scope,
      ),
    ).toBe(true);
    expect(
      isCapturedEvidenceReference({ ...ref, kind: "state-snapshot", role: "parent" }, scope),
    ).toBe(false);
    expect(
      isCapturedEvidenceReference(
        { ...ref, role: "page", sourceComponentId: "component_parent" },
        scope,
      ),
    ).toBe(false);
  });
});

it('validates explicit role subsets and correlates only those canonical image roles', () => {
  for (const roles of [['component'], ['parent'], ['page'], ['page', 'component']]) {
    const request = {...params, screenshotRoles: roles};
    expect(isCaptureReviewPreviewParams(request)).toBe(true);
    const result = captured();
    if (result.status !== 'captured') throw Error('fixture');
    result.preview.screenshots = result.preview.screenshots.filter(image => roles.includes(image.role));
    expect(isCaptureReviewPreviewResult(result, request as never, scope)).toBe(true);
    expect(isCaptureReviewPreviewResult(captured(), request as never, scope)).toBe(false);
  }
  for (const screenshotRoles of [[], ['component', 'component'], ['selected'], ['foreign'], undefined, null]) {
    expect(isCaptureReviewPreviewParams({...params, screenshotRoles})).toBe(false);
  }
  expect(isCaptureReviewPreviewParams({...params, includeScreenshot: false, screenshotRoles: ['page']})).toBe(false);
  for (const type of ['page', 'region']) {
    const target = type === 'page' ? {type, anchor: '/'} : {type, rect: {x: 0, y: 0, width: 10, height: 10}};
    expect(isCaptureReviewPreviewParams({...params, selection: {...params.selection, target}, screenshotRoles: ['parent']})).toBe(false);
  }
});
