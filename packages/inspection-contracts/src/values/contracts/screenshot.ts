/** @aiPurpose Describe the exact component portion sampled for a component image, independently of bitmap scale. */
import type { Rect } from "./visual-evidence.js";

/** @aiPurpose Explain the physical basis of a composite component image without live authority.
 * @aiUsage rootCount counts visible first-host rectangles contributing to the bounding rectangle, at most 16. */
export interface ScreenshotComponentBasis {
  readonly kind: "rendered-descendant-dom";
  readonly rootCount: number;
}

/** @aiPurpose Retain sampling geometry without host authority or live handles.
 * @aiUsage Coordinates are viewport CSS pixels; rect is either the complete componentRect or its intersection with the viewport. */
export interface ScreenshotSampling {
  readonly kind: "component-viewport-intersection" | "component-full";
  /** Absent on historical/direct-root captures; the rectangle may include gaps between these roots. */
  readonly basis?: ScreenshotComponentBasis;
  readonly componentRect: Rect;
  readonly rect: Rect;
  readonly viewport: {
    readonly width: number;
    readonly height: number;
    readonly deviceScaleFactor: number;
  };
}

/** @aiPurpose Validate bounded copied image geometry at persistence and wire boundaries.
 * @aiUsage Absence is handled by callers for historical artifacts; supplied values must be exact. */
export function isScreenshotSampling(value: unknown): value is ScreenshotSampling {
  if (!record(value, ["kind", "componentRect", "rect", "viewport"], ["basis"]) ||
      (value.kind !== "component-viewport-intersection" && value.kind !== "component-full") ||
      (Object.hasOwn(value, "basis") && !isScreenshotComponentBasis(value.basis)) ||
      !rect(value.componentRect) || !rect(value.rect) ||
      !record(value.viewport, ["width", "height", "deviceScaleFactor"])) return false;
  const view = value.viewport;
  if (![view.width, view.height, view.deviceScaleFactor].every(positive)) return false;
  const component = value.componentRect, sample = value.rect;
  if (value.kind === "component-full") return sample.x === component.x && sample.y === component.y &&
    sample.width === component.width && sample.height === component.height;
  const x = Math.max(0, component.x), y = Math.max(0, component.y);
  return sample.x === x && sample.y === y &&
    sample.width === Math.min(view.width as number, component.x + component.width) - x &&
    sample.height === Math.min(view.height as number, component.y + component.height) - y;
}

/** @aiPurpose Validate explicit bounded composite screenshot attribution.
 * @aiUsage Used by the capture boundary and retained sampling guard. */
export function isScreenshotComponentBasis(value: unknown): value is ScreenshotComponentBasis {
  return record(value, ["kind", "rootCount"]) && value.kind === "rendered-descendant-dom" &&
    typeof value.rootCount === "number" && Number.isSafeInteger(value.rootCount) &&
    value.rootCount > 0 && value.rootCount <= 16;
}

function rect(value: unknown): value is Rect {
  return record(value, ["x", "y", "width", "height"]) &&
    typeof value.x === "number" && Number.isFinite(value.x) &&
    typeof value.y === "number" && Number.isFinite(value.y) &&
    positive(value.width) && positive(value.height);
}

function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function record(value: unknown, keys: readonly string[], optional: readonly string[] = []): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return (prototype === Object.prototype || prototype === null) &&
    Reflect.ownKeys(value).every((key) => typeof key === "string" && [...keys, ...optional].includes(key)) &&
    [...keys, ...optional.filter((key) => Object.hasOwn(value, key))].every((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor !== undefined && Object.hasOwn(descriptor, "value");
    });
}

/** @aiPurpose Distinguish selected target evidence from contextual images. @aiUsage Optional on historical screenshot references. */
export type ScreenshotRole = "component" | "parent" | "page";
