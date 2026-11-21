import type { Rect, VisualBox, VisualTarget } from "@dancingai/inspection-contracts/values";
import type {
  CapturedVisualContext,
  CaptureVisualContextOptions,
  VisualViewport,
} from "../contracts.js";
import type { VisualRootEvidence } from "./DomVisualEvidenceReader.js";

export interface ComponentAssemblyInput {
  readonly target: VisualTarget;
  readonly viewport: VisualViewport;
  readonly roots: readonly VisualRootEvidence[];
  readonly capturedAt: number;
  readonly truncated: boolean;
  readonly options: CaptureVisualContextOptions;
  readonly maxBoxes: number;
  readonly maxStyleSources: number;
}

export interface RegionAssemblyInput {
  readonly target: VisualTarget;
  readonly rect: Rect;
  readonly viewport: VisualViewport;
  readonly capturedAt: number;
}

/** Pure copied-evidence assembly seam; browser objects must not enter here. */
export function assembleComponentContext(input: ComponentAssemblyInput): CapturedVisualContext {
  const rootBoxes = input.roots.map(({ box }) => box);
  const childBoxes = namespaceBoxes(
    input.roots.flatMap((item) => item.childBoxes),
    "child",
  );
  const domBoxes = namespaceBoxes(
    input.roots.flatMap((item) => item.domBoxes),
    "dom",
  );
  const primary = input.roots[0];
  return {
    target: input.target,
    viewport: input.viewport,
    componentBox: unionCopiedBoxes(
      input.target.type === "component" ? input.target.componentId : "region",
      rootBoxes,
    ),
    ...(input.options.includeChildren === false || childBoxes.length === 0
      ? {}
      : { childBoxes: childBoxes.slice(0, input.maxBoxes) }),
    ...(input.options.includeDom === false || domBoxes.length === 0
      ? {}
      : { domBoxes: domBoxes.slice(0, input.maxBoxes) }),
    ...(primary?.computedStyle === undefined || Object.keys(primary.computedStyle).length === 0
      ? {}
      : { computedStyle: { ...primary.computedStyle } }),
    ...(primary?.styleSources === undefined || primary.styleSources.length === 0
      ? {}
      : {
          styleSources: primary.styleSources.slice(0, input.maxStyleSources).map((source) => ({
            ...source,
            ...(source.declarations === undefined
              ? {}
              : { declarations: { ...source.declarations } }),
          })),
        }),
    capturedAt: input.capturedAt,
    truncated: input.truncated,
  };
}

export function assembleRegionContext(input: RegionAssemblyInput): CapturedVisualContext {
  return {
    target: input.target,
    viewport: input.viewport,
    componentBox: {
      ...input.rect,
      id: "region",
      visible: input.rect.width > 0 && input.rect.height > 0,
    },
    capturedAt: input.capturedAt,
    truncated: false,
  };
}

function unionCopiedBoxes(id: string, boxes: readonly VisualBox[]): VisualBox {
  const minX = Math.min(...boxes.map(({ x }) => x));
  const minY = Math.min(...boxes.map(({ y }) => y));
  const maxX = Math.max(...boxes.map(({ x, width }) => x + width));
  const maxY = Math.max(...boxes.map(({ y, height }) => y + height));
  return {
    id,
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
    visible: boxes.some(({ visible }) => visible),
  };
}

function namespaceBoxes(boxes: readonly VisualBox[], kind: "child" | "dom"): VisualBox[] {
  const seen = new Set<string>();
  return boxes.map((box, index) => {
    const fallback = `root:${kind}:${index}`;
    const base = canonicalBoxId(`root:${kind}:${box.id}`, fallback);
    const id = uniqueBoxId(base, fallback, seen);
    seen.add(id);
    return { ...box, id };
  });
}

function uniqueBoxId(base: string, fallback: string, seen: ReadonlySet<string>): string {
  if (!seen.has(base)) return base;
  for (let suffix = 1; suffix < 256; suffix += 1) {
    const candidate = canonicalBoxId(`${base}:${suffix}`, `${fallback}:${suffix}`);
    if (!seen.has(candidate)) return candidate;
  }
  return fallback;
}

function canonicalBoxId(value: string | null | undefined, fallback: string): string {
  if (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 256 &&
    value.trim() === value &&
    !value.includes("\0")
  )
    return value;
  return fallback;
}
