import type {
  ComponentVisualProviderResult,
  ComponentVisualProviderValue,
} from "@dancingai/inspection/core";
import type { ReactAssociationPort } from "@dancingai/inspection/react";
import type {
  ComponentRootBorrower,
  DomVisualContextCollector,
  ScreenshotCaptureAnchor,
  ScreenshotCaptureCorrelationV1,
  ScreenshotCaptureSelection,
  ScreenshotProvider,
  ScreenshotTargetScopeV1,
  StyleAttributionAssemblyInput,
  StyleAttributionAssemblyOutcome,
  VisualStyleSource,
} from "@dancingai/inspection/visual";
import { assembleStyleAttribution, captureScreenshot } from "@dancingai/inspection/visual";

/** Compile-only proof that Client can pass the React association structurally. */
export function adaptReactAssociation(association: ReactAssociationPort): ComponentRootBorrower {
  return association;
}

/** Compile-only proof that copied Runtime Visual evidence fits Core provider values. */
export async function collectCoreCompatibleValues(
  collector: DomVisualContextCollector,
  componentId: string,
  signal: AbortSignal,
): Promise<readonly ComponentVisualProviderResult[]> {
  const context = await collector.captureComponent(componentId, {
    signal,
    includeChildren: true,
    includeDom: true,
    includeComputedStyle: true,
    includeStyleSources: true,
  });
  if (context.componentBox === undefined) {
    return [{ status: "unavailable", reason: "target-unavailable" }];
  }
  const box = await collector.getComponentBox(componentId, { signal });
  const computedStyle = await collector.getComponentComputedStyle(componentId, { signal });
  const styleSources = await collector.getComponentStyleSources(componentId, { signal });
  const copiedSources: readonly VisualStyleSource[] = styleSources;
  const values = [
    {
      kind: "box",
      componentId,
      box,
      capturedAt: context.capturedAt,
    },
    {
      kind: "context",
      componentId,
      viewport: context.viewport,
      componentBox: context.componentBox,
      ...(context.childBoxes === undefined ? {} : { childBoxes: context.childBoxes }),
      ...(context.domBoxes === undefined ? {} : { domBoxes: context.domBoxes }),
      ...(context.computedStyle === undefined ? {} : { computedStyle: context.computedStyle }),
      ...(context.styleSources === undefined ? {} : { styleSources: context.styleSources }),
      capturedAt: context.capturedAt,
    },
    {
      kind: "computed-style",
      componentId,
      computedStyle,
      capturedAt: context.capturedAt,
    },
    {
      kind: "style-sources",
      componentId,
      styleSources: copiedSources,
      capturedAt: context.capturedAt,
    },
  ] satisfies readonly ComponentVisualProviderValue[];

  return values.map((value) => ({ status: "found", value }));
}

/** Compile-only proof that Client can compose copied Screenshot and attribution ports. */
export async function validateRuntimeReviewVisualEvidence(
  anchor: ScreenshotCaptureAnchor,
  provider: ScreenshotProvider,
  attribution: StyleAttributionAssemblyInput,
): Promise<StyleAttributionAssemblyOutcome> {
  const screenshot = await captureScreenshot(anchor, provider);
  if (screenshot.status === "captured") {
    const copiedBase64: string = screenshot.artifact.base64;
    void copiedBase64;
  }
  return assembleStyleAttribution(attribution);
}

/** Compile-only proof for the additive Client host-correlation adoption surface. */
export function createHostAuthoritativeCaptureSelection(
  correlation: ScreenshotCaptureCorrelationV1,
): ScreenshotCaptureSelection {
  return {
    visualRevision: correlation.visualRevision,
    correlation,
  };
}

/** Compile-only proof that the package-root anchor and scope types compose. */
export async function validateHostAuthoritativeScreenshot(
  anchor: ScreenshotCaptureAnchor,
  scope: ScreenshotTargetScopeV1,
  correlation: ScreenshotCaptureCorrelationV1,
  provider: ScreenshotProvider,
): ReturnType<typeof captureScreenshot> {
  return captureScreenshot({ ...anchor, scope, correlation }, provider, {
    isCurrent: (copied) => copied.correlation?.hostGeneration === correlation.hostGeneration,
  });
}
