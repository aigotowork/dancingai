export const COMPONENT_VISUAL_LIMITS = {
  maxBoxes: 64,
  maxCssProperties: 32,
  maxStyleSources: 32,
  maxSourceDeclarations: 24,
  maxTextLength: 96,
  maxCssValueLength: 512,
  maxSnapshotIdLength: 256,
} as const;

export type ComponentVisualRequestKind = "box" | "context" | "computed-style" | "style-sources";

export interface ComponentVisualViewport {
  readonly width: number;
  readonly height: number;
  readonly deviceScaleFactor: number;
}

export interface ComponentVisualBox {
  readonly id: string;
  readonly label?: string;
  readonly visible: boolean;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type ComponentVisualComputedStyle = Readonly<Record<string, string>>;

export type ComponentVisualStyleSourceReason =
  | "no-matching-rule"
  | "stylesheet-unavailable"
  | "computed-style-unavailable";

export type ComponentVisualStyleSource =
  | {
      readonly type: "inline";
      readonly provenance: "evidenced";
      readonly declarations: ComponentVisualComputedStyle;
    }
  | {
      readonly type: "class" | "stylesheet";
      readonly provenance: "evidenced";
      readonly selector: string;
      readonly declarations: ComponentVisualComputedStyle;
    }
  | {
      readonly type: "unknown";
      readonly provenance: "unresolved";
      readonly reason: ComponentVisualStyleSourceReason;
      readonly declarations?: ComponentVisualComputedStyle;
    };

export interface ComponentVisualBoxValue {
  readonly kind: "box";
  readonly componentId: string;
  readonly box: ComponentVisualBox;
  readonly capturedAt: number;
}

export interface ComponentVisualContextValue {
  readonly kind: "context";
  readonly componentId: string;
  readonly viewport: ComponentVisualViewport;
  readonly componentBox: ComponentVisualBox;
  readonly childBoxes?: readonly ComponentVisualBox[];
  readonly domBoxes?: readonly ComponentVisualBox[];
  readonly computedStyle?: ComponentVisualComputedStyle;
  readonly styleSources?: readonly ComponentVisualStyleSource[];
  readonly capturedAt: number;
}

export interface ComponentVisualComputedStyleValue {
  readonly kind: "computed-style";
  readonly componentId: string;
  readonly computedStyle: ComponentVisualComputedStyle;
  readonly capturedAt: number;
}

export interface ComponentVisualStyleSourcesValue {
  readonly kind: "style-sources";
  readonly componentId: string;
  readonly styleSources: readonly ComponentVisualStyleSource[];
  readonly capturedAt: number;
}

export type ComponentVisualProviderValue =
  | ComponentVisualBoxValue
  | ComponentVisualContextValue
  | ComponentVisualComputedStyleValue
  | ComponentVisualStyleSourcesValue;

export type ComponentVisualValueValidationCode =
  | "invalid-shape"
  | "kind-mismatch"
  | "component-mismatch"
  | "invalid-timestamp"
  | "invalid-viewport"
  | "invalid-box"
  | "duplicate-box-id"
  | "too-many-boxes"
  | "invalid-computed-style"
  | "too-many-css-properties"
  | "invalid-style-source"
  | "too-many-style-sources";

export class ComponentVisualValueValidationError extends Error {
  readonly code: ComponentVisualValueValidationCode;

  constructor(code: ComponentVisualValueValidationCode) {
    super(`Invalid component visual provider value: ${code}`);
    this.name = "ComponentVisualValueValidationError";
    this.code = code;
  }
}

export interface ComponentVisualValueValidationContext {
  readonly componentId: string;
  readonly kind: ComponentVisualRequestKind;
  readonly includeChildren?: boolean;
  readonly includeDom?: boolean;
  readonly includeComputedStyle?: boolean;
  readonly includeStyleSources?: boolean;
  readonly includeCustomProperties?: boolean;
  readonly maxBoxes?: number;
  readonly maxCssProperties?: number;
  readonly maxStyleSources?: number;
  readonly properties?: readonly string[];
}

const CSS_PROPERTY_RE = /^(?:--[a-z0-9_-]+|[a-z][a-z0-9-]*)$/;

export function cloneAndValidateComponentVisualProviderValue(
  value: unknown,
  context: ComponentVisualValueValidationContext,
): ComponentVisualProviderValue {
  const record = readRecord(value, [
    "kind",
    "componentId",
    "box",
    "viewport",
    "componentBox",
    "childBoxes",
    "domBoxes",
    "computedStyle",
    "styleSources",
    "capturedAt",
  ]);
  const kind = readData(record, "kind");
  if (!isVisualKind(kind) || kind !== context.kind) {
    throw new ComponentVisualValueValidationError("kind-mismatch");
  }
  if (readData(record, "componentId") !== context.componentId) {
    throw new ComponentVisualValueValidationError("component-mismatch");
  }

  switch (context.kind) {
    case "box":
      requireExactKeys(record, ["kind", "componentId", "box", "capturedAt"]);
      return {
        kind: "box",
        componentId: context.componentId,
        box: readBox(readData(record, "box"), context.componentId),
        capturedAt: readTimestamp(readData(record, "capturedAt")),
      };
    case "context":
      return readContextValue(record, context);
    case "computed-style":
      requireExactKeys(record, ["kind", "componentId", "computedStyle", "capturedAt"]);
      return {
        kind: "computed-style",
        componentId: context.componentId,
        computedStyle: readComputedStyle(readData(record, "computedStyle"), {
          allowCustomProperties: context.includeCustomProperties === true,
          maximum: context.maxCssProperties ?? COMPONENT_VISUAL_LIMITS.maxCssProperties,
          ...(context.properties === undefined ? {} : { properties: context.properties }),
        }),
        capturedAt: readTimestamp(readData(record, "capturedAt")),
      };
    case "style-sources":
      requireExactKeys(record, ["kind", "componentId", "styleSources", "capturedAt"]);
      return {
        kind: "style-sources",
        componentId: context.componentId,
        styleSources: readStyleSources(
          readData(record, "styleSources"),
          context.maxStyleSources ?? COMPONENT_VISUAL_LIMITS.maxStyleSources,
          context.properties,
        ),
        capturedAt: readTimestamp(readData(record, "capturedAt")),
      };
  }
}

export function cloneComponentVisualProviderValue(
  value: ComponentVisualProviderValue,
): ComponentVisualProviderValue {
  switch (value.kind) {
    case "box":
      return { ...value, box: { ...value.box } };
    case "context":
      return {
        ...value,
        viewport: { ...value.viewport },
        componentBox: { ...value.componentBox },
        ...(value.childBoxes === undefined
          ? {}
          : { childBoxes: value.childBoxes.map((box) => ({ ...box })) }),
        ...(value.domBoxes === undefined
          ? {}
          : { domBoxes: value.domBoxes.map((box) => ({ ...box })) }),
        ...(value.computedStyle === undefined
          ? {}
          : { computedStyle: cloneComputedStyle(value.computedStyle) }),
        ...(value.styleSources === undefined
          ? {}
          : { styleSources: value.styleSources.map(cloneStyleSource) }),
      };
    case "computed-style":
      return { ...value, computedStyle: cloneComputedStyle(value.computedStyle) };
    case "style-sources":
      return { ...value, styleSources: value.styleSources.map(cloneStyleSource) };
  }
}

function readContextValue(
  record: Record<string, unknown>,
  context: ComponentVisualValueValidationContext,
): ComponentVisualContextValue {
  requireRequiredKeys(record, ["kind", "componentId", "viewport", "componentBox", "capturedAt"]);
  const maximumBoxes = context.maxBoxes ?? COMPONENT_VISUAL_LIMITS.maxBoxes;
  const result: ComponentVisualContextValue = {
    kind: "context",
    componentId: context.componentId,
    viewport: readViewport(readData(record, "viewport")),
    componentBox: readBox(readData(record, "componentBox"), context.componentId),
    capturedAt: readTimestamp(readData(record, "capturedAt")),
  };

  const childBoxes = readOptionalData(record, "childBoxes");
  if (childBoxes.present) {
    if (context.includeChildren === false) {
      throw new ComponentVisualValueValidationError("invalid-shape");
    }
    Object.assign(result, { childBoxes: readBoxes(childBoxes.value, maximumBoxes) });
  }
  const domBoxes = readOptionalData(record, "domBoxes");
  if (domBoxes.present) {
    if (context.includeDom === false) {
      throw new ComponentVisualValueValidationError("invalid-shape");
    }
    Object.assign(result, { domBoxes: readBoxes(domBoxes.value, maximumBoxes) });
  }
  const computedStyle = readOptionalData(record, "computedStyle");
  if (computedStyle.present) {
    if (context.includeComputedStyle === false) {
      throw new ComponentVisualValueValidationError("invalid-shape");
    }
    Object.assign(result, {
      computedStyle: readComputedStyle(computedStyle.value, {
        allowCustomProperties: false,
        maximum: context.maxCssProperties ?? COMPONENT_VISUAL_LIMITS.maxCssProperties,
      }),
    });
  }
  const styleSources = readOptionalData(record, "styleSources");
  if (styleSources.present) {
    if (context.includeStyleSources !== true) {
      throw new ComponentVisualValueValidationError("invalid-shape");
    }
    const requestedProperties =
      "computedStyle" in result ? Object.keys(result.computedStyle ?? {}) : undefined;
    Object.assign(result, {
      styleSources: readStyleSources(
        styleSources.value,
        COMPONENT_VISUAL_LIMITS.maxStyleSources,
        requestedProperties,
      ),
    });
  }
  return result;
}

function readViewport(value: unknown): ComponentVisualViewport {
  const record = readExactRecord(value, ["width", "height", "deviceScaleFactor"]);
  const width = readPositiveFinite(readData(record, "width"), "invalid-viewport");
  const height = readPositiveFinite(readData(record, "height"), "invalid-viewport");
  const deviceScaleFactor = readPositiveFinite(
    readData(record, "deviceScaleFactor"),
    "invalid-viewport",
  );
  return { width, height, deviceScaleFactor };
}

function readBoxes(value: unknown, maximum: number): ComponentVisualBox[] {
  const values = readArray(value);
  if (values.length > maximum || values.length > COMPONENT_VISUAL_LIMITS.maxBoxes) {
    throw new ComponentVisualValueValidationError("too-many-boxes");
  }
  const ids = new Set<string>();
  const boxes = values.map((item) => readBox(item));
  for (const box of boxes) {
    if (ids.has(box.id)) throw new ComponentVisualValueValidationError("duplicate-box-id");
    ids.add(box.id);
  }
  return boxes;
}

function readBox(value: unknown, expectedId?: string): ComponentVisualBox {
  const record = readRecord(value, ["id", "label", "visible", "x", "y", "width", "height"]);
  requireRequiredKeys(record, ["id", "visible", "x", "y", "width", "height"]);
  const id = readCanonicalText(readData(record, "id"), COMPONENT_VISUAL_LIMITS.maxSnapshotIdLength);
  if (expectedId !== undefined && id !== expectedId) {
    throw new ComponentVisualValueValidationError("component-mismatch");
  }
  const visible = readData(record, "visible");
  if (typeof visible !== "boolean") throw new ComponentVisualValueValidationError("invalid-box");
  const label = readOptionalData(record, "label");
  return {
    id,
    ...(label.present
      ? { label: readCanonicalText(label.value, COMPONENT_VISUAL_LIMITS.maxTextLength) }
      : {}),
    visible,
    x: readFinite(readData(record, "x"), "invalid-box"),
    y: readFinite(readData(record, "y"), "invalid-box"),
    width: readNonNegativeFinite(readData(record, "width"), "invalid-box"),
    height: readNonNegativeFinite(readData(record, "height"), "invalid-box"),
  };
}

interface ComputedStyleReadOptions {
  readonly allowCustomProperties: boolean;
  readonly maximum: number;
  readonly properties?: readonly string[];
  readonly requireNonEmpty?: boolean;
}

function readComputedStyle(
  value: unknown,
  options: ComputedStyleReadOptions,
): ComponentVisualComputedStyle {
  const record = readRecord(value);
  const keys = Object.keys(record).sort();
  if (keys.length > options.maximum || keys.length > COMPONENT_VISUAL_LIMITS.maxCssProperties) {
    throw new ComponentVisualValueValidationError("too-many-css-properties");
  }
  if (options.requireNonEmpty === true && keys.length === 0) {
    throw new ComponentVisualValueValidationError("invalid-computed-style");
  }
  const requested = options.properties === undefined ? undefined : new Set(options.properties);
  const result: Record<string, string> = {};
  for (const property of keys) {
    if (
      property.length === 0 ||
      property.length > COMPONENT_VISUAL_LIMITS.maxTextLength ||
      !CSS_PROPERTY_RE.test(property) ||
      (property.startsWith("--") && !options.allowCustomProperties) ||
      (requested !== undefined && !requested.has(property))
    ) {
      throw new ComponentVisualValueValidationError("invalid-computed-style");
    }
    Object.defineProperty(result, property, {
      configurable: true,
      enumerable: true,
      value: readCanonicalText(
        readData(record, property),
        COMPONENT_VISUAL_LIMITS.maxCssValueLength,
      ),
      writable: true,
    });
  }
  return result;
}

function readStyleSources(
  value: unknown,
  maximum: number,
  properties?: readonly string[],
): ComponentVisualStyleSource[] {
  const values = readArray(value);
  if (values.length > maximum || values.length > COMPONENT_VISUAL_LIMITS.maxStyleSources) {
    throw new ComponentVisualValueValidationError("too-many-style-sources");
  }
  return values.map((item) => readStyleSource(item, properties));
}

function readStyleSource(
  value: unknown,
  properties?: readonly string[],
): ComponentVisualStyleSource {
  const record = readRecord(value, ["type", "provenance", "selector", "reason", "declarations"]);
  const type = readData(record, "type");
  const provenance = readData(record, "provenance");
  if (type === "inline") {
    requireExactKeys(record, ["type", "provenance", "declarations"]);
    if (provenance !== "evidenced") {
      throw new ComponentVisualValueValidationError("invalid-style-source");
    }
    return {
      type,
      provenance,
      declarations: readSourceDeclarations(readData(record, "declarations"), properties),
    };
  }
  if (type === "class" || type === "stylesheet") {
    requireExactKeys(record, ["type", "provenance", "selector", "declarations"]);
    if (provenance !== "evidenced") {
      throw new ComponentVisualValueValidationError("invalid-style-source");
    }
    return {
      type,
      provenance,
      selector: readCanonicalText(
        readData(record, "selector"),
        COMPONENT_VISUAL_LIMITS.maxTextLength,
      ),
      declarations: readSourceDeclarations(readData(record, "declarations"), properties),
    };
  }
  if (type !== "unknown" || provenance !== "unresolved") {
    throw new ComponentVisualValueValidationError("invalid-style-source");
  }
  requireRequiredKeys(record, ["type", "provenance", "reason"]);
  const reason = readData(record, "reason");
  if (
    reason !== "no-matching-rule" &&
    reason !== "stylesheet-unavailable" &&
    reason !== "computed-style-unavailable"
  ) {
    throw new ComponentVisualValueValidationError("invalid-style-source");
  }
  const declarations = readOptionalData(record, "declarations");
  return {
    type,
    provenance,
    reason,
    ...(declarations.present
      ? { declarations: readSourceDeclarations(declarations.value, properties) }
      : {}),
  };
}

function readSourceDeclarations(
  value: unknown,
  properties?: readonly string[],
): ComponentVisualComputedStyle {
  return readComputedStyle(value, {
    allowCustomProperties: properties?.some((property) => property.startsWith("--")) === true,
    maximum: COMPONENT_VISUAL_LIMITS.maxSourceDeclarations,
    ...(properties === undefined ? {} : { properties }),
    requireNonEmpty: true,
  });
}

function cloneComputedStyle(value: ComponentVisualComputedStyle): ComponentVisualComputedStyle {
  const result: Record<string, string> = {};
  for (const key of Object.keys(value)) {
    Object.defineProperty(result, key, {
      configurable: true,
      enumerable: true,
      value: value[key],
      writable: true,
    });
  }
  return result;
}

function cloneStyleSource(value: ComponentVisualStyleSource): ComponentVisualStyleSource {
  if (value.type === "inline") {
    return { ...value, declarations: cloneComputedStyle(value.declarations) };
  }
  if (value.type === "class" || value.type === "stylesheet") {
    return { ...value, declarations: cloneComputedStyle(value.declarations) };
  }
  return {
    ...value,
    ...(value.declarations === undefined
      ? {}
      : { declarations: cloneComputedStyle(value.declarations) }),
  };
}

function readExactRecord(value: unknown, keys: readonly string[]): Record<string, unknown> {
  const record = readRecord(value, keys);
  requireExactKeys(record, keys);
  return record;
}

function readRecord(value: unknown, keys?: readonly string[]): Record<string, unknown> {
  try {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new ComponentVisualValueValidationError("invalid-shape");
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new ComponentVisualValueValidationError("invalid-shape");
    }
    const allowed = keys === undefined ? undefined : new Set(keys);
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string" || (allowed !== undefined && !allowed.has(key))) {
        throw new ComponentVisualValueValidationError("invalid-shape");
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor)) {
        throw new ComponentVisualValueValidationError("invalid-shape");
      }
    }
    return value as Record<string, unknown>;
  } catch (error) {
    if (error instanceof ComponentVisualValueValidationError) throw error;
    throw new ComponentVisualValueValidationError("invalid-shape");
  }
}

function readArray(value: unknown): unknown[] {
  try {
    if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) {
      throw new ComponentVisualValueValidationError("invalid-shape");
    }
    let indexed = 0;
    for (const key of Reflect.ownKeys(value)) {
      if (key === "length") continue;
      if (typeof key !== "string" || !/^(?:0|[1-9][0-9]*)$/.test(key)) {
        throw new ComponentVisualValueValidationError("invalid-shape");
      }
      const index = Number(key);
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (
        !Number.isSafeInteger(index) ||
        index < 0 ||
        index >= value.length ||
        descriptor === undefined ||
        !descriptor.enumerable ||
        !("value" in descriptor)
      ) {
        throw new ComponentVisualValueValidationError("invalid-shape");
      }
      indexed += 1;
    }
    if (indexed !== value.length) throw new ComponentVisualValueValidationError("invalid-shape");
    return Array.from({ length: value.length }, (_, index) => {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (descriptor === undefined || !("value" in descriptor)) {
        throw new ComponentVisualValueValidationError("invalid-shape");
      }
      return descriptor.value;
    });
  } catch (error) {
    if (error instanceof ComponentVisualValueValidationError) throw error;
    throw new ComponentVisualValueValidationError("invalid-shape");
  }
}

function requireExactKeys(record: Record<string, unknown>, keys: readonly string[]): void {
  requireRequiredKeys(record, keys);
  if (Reflect.ownKeys(record).length !== keys.length) {
    throw new ComponentVisualValueValidationError("invalid-shape");
  }
}

function requireRequiredKeys(record: Record<string, unknown>, keys: readonly string[]): void {
  if (!keys.every((key) => Object.hasOwn(record, key))) {
    throw new ComponentVisualValueValidationError("invalid-shape");
  }
}

function readData(record: Record<string, unknown>, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  if (descriptor === undefined || !("value" in descriptor)) {
    throw new ComponentVisualValueValidationError("invalid-shape");
  }
  return descriptor.value;
}

function readOptionalData(
  record: Record<string, unknown>,
  key: string,
): { readonly present: false } | { readonly present: true; readonly value: unknown } {
  if (!Object.hasOwn(record, key)) return { present: false };
  const value = readData(record, key);
  if (value === undefined) throw new ComponentVisualValueValidationError("invalid-shape");
  return { present: true, value };
}

function readTimestamp(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new ComponentVisualValueValidationError("invalid-timestamp");
  }
  return value;
}

function readCanonicalText(value: unknown, maximum: number): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maximum ||
    value.trim() !== value ||
    value.includes("\0")
  ) {
    throw new ComponentVisualValueValidationError("invalid-shape");
  }
  return value;
}

function readFinite(value: unknown, code: ComponentVisualValueValidationCode): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ComponentVisualValueValidationError(code);
  }
  return Object.is(value, -0) ? 0 : value;
}

function isVisualKind(value: unknown): value is ComponentVisualRequestKind {
  return (
    value === "box" ||
    value === "context" ||
    value === "computed-style" ||
    value === "style-sources"
  );
}

function readNonNegativeFinite(value: unknown, code: ComponentVisualValueValidationCode): number {
  const result = readFinite(value, code);
  if (result < 0) throw new ComponentVisualValueValidationError(code);
  return result;
}

function readPositiveFinite(value: unknown, code: ComponentVisualValueValidationCode): number {
  const result = readFinite(value, code);
  if (result <= 0) throw new ComponentVisualValueValidationError(code);
  return result;
}
