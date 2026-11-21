/** Shared discovery of explicit React public refs; never exposes Fiber or DOM internals. */
import {type FiberLike, isFiberLike, isObjectLike} from "../compatibility/react-19-1-1/FiberLayout.js";
const MAX_DOM_PROTOTYPE_DEPTH = 16;
type PublicHandleResolution =
  | {
      readonly status: "resolved";
      readonly kind: "ref" | "class-instance";
      readonly handle: object;
    }
  | { readonly status: "missing" }
  | { readonly status: "private" }
  | { readonly status: "unsupported" };

export function resolveObjectRefHandle(fiber: FiberLike): PublicHandleResolution {
  const ref = readDataProperty(fiber, "ref");
  if (ref.kind === "missing" || (ref.kind === "value" && ref.value == null)) {
    return { status: "missing" };
  }
  if (ref.kind !== "value" || typeof ref.value === "function" || !isObjectLike(ref.value)) {
    return { status: "unsupported" };
  }
  const current = readDataProperty(ref.value, "current");
  if (current.kind === "missing" || (current.kind === "value" && current.value == null)) {
    return { status: "missing" };
  }
  if (current.kind !== "value" || !isObjectLike(current.value)) {
    return { status: "unsupported" };
  }
  if (isPrivateRuntimeHandle(current.value)) return { status: "private" };
  return { status: "resolved", kind: "ref", handle: current.value };
}

export function resolveClassHandle(fiber: FiberLike): PublicHandleResolution {
  const stateNode = readDataProperty(fiber, "stateNode");
  if (stateNode.kind !== "value" || !isObjectLike(stateNode.value)) {
    return { status: "missing" };
  }
  if (isPrivateRuntimeHandle(stateNode.value)) return { status: "private" };
  const ref = readDataProperty(fiber, "ref");
  if (ref.kind === "missing" || (ref.kind === "value" && ref.value == null)) {
    return { status: "missing" };
  }
  if (ref.kind !== "value" || typeof ref.value === "function" || !isObjectLike(ref.value)) {
    return { status: "unsupported" };
  }
  const current = readDataProperty(ref.value, "current");
  if (current.kind !== "value" || current.value !== stateNode.value) {
    return { status: "missing" };
  }
  return { status: "resolved", kind: "class-instance", handle: stateNode.value };
}

function isPrivateRuntimeHandle(value: object): boolean {
  return isDomLike(value) || isFiberLikeShape(value);
}

function isDomLike(value: object): boolean {
  const visited = new Set<object>();
  let current: object | null = value;
  for (let depth = 0; current !== null && depth < MAX_DOM_PROTOTYPE_DEPTH; depth += 1) {
    if (visited.has(current)) return true;
    visited.add(current);
    const nodeType = readOwnDataProperty(current, "nodeType");
    if (nodeType !== undefined && typeof nodeType.value === "number") return true;
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(current, "nodeType");
    } catch {
      return true;
    }
    if (descriptor !== undefined && !("value" in descriptor)) return true;
    try {
      current = Object.getPrototypeOf(current) as object | null;
    } catch {
      return true;
    }
  }
  return current !== null;
}

function isFiberLikeShape(value: object): boolean {
  if (!isFiberLike(value)) return false;
  const tag = readDataProperty(value, "tag");
  if (tag.kind !== "value" || typeof tag.value !== "number") return false;
  return ["return", "child", "sibling", "alternate"].every((key) => {
    const field = readDataProperty(value, key);
    return (
      field.kind === "value" &&
      (field.value === null || field.value === undefined || isObjectLike(field.value))
    );
  });
}

function readOwnDataProperty(value: object, key: PropertyKey): PropertyDescriptor | undefined {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor !== undefined && "value" in descriptor ? descriptor : undefined;
  } catch {
    return undefined;
  }
}

type DataPropertyRead =
  | { readonly kind: "value"; readonly value: unknown }
  | { readonly kind: "missing" }
  | { readonly kind: "unsafe" };

function readDataProperty(value: object, key: PropertyKey): DataPropertyRead {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined) return { kind: "missing" };
    return "value" in descriptor ? { kind: "value", value: descriptor.value } : { kind: "unsafe" };
  } catch {
    return { kind: "unsafe" };
  }
}

