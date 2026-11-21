import type {
  ComponentOperation,
  OperationParameterSchema,
  SerializedValue,
  SourceLocation,
  StateAdapterSnapshot,
  StyleSource,
} from "@dancingai/inspection-contracts/values";
import type {
  AdapterFor,
  AdapterKind,
  AdapterLibraryVersions,
  AdapterManifest,
  AdapterResult,
  BoundComponentAdapterContext,
  ComponentAdapterContext,
  ComponentAdapterInvocationResult,
  ComponentAdapterMatchResult,
  ComponentAdapterUnsupportedCode,
  ComponentAdapterUnsupportedDiagnostic,
  ComponentOperationInvocation,
  ComponentPublicApi,
  DesignToken,
} from "../contracts.js";

export type AnyAdapter = AdapterFor<AdapterKind>;

const ADAPTER_KINDS = new Set<AdapterKind>(["state", "component", "style"]);
const PUBLIC_API_KINDS = new Set<ComponentPublicApi["kind"]>([
  "ref",
  "class-instance",
  "official-api",
]);
const LIFECYCLE_STATES = new Set(["mounted", "unmounted"]);
const SAFETY_LEVELS = new Set(["read", "local-state", "network-read", "mutation", "dangerous"]);
const PARAMETER_TYPES = new Set(["string", "number", "boolean", "object", "array", "unknown"]);
const UNSUPPORTED_CODES = new Set<ComponentAdapterUnsupportedCode>([
  "COMPONENT_NOT_SUPPORTED",
  "COMPONENT_UNMOUNTED",
  "PUBLIC_API_UNAVAILABLE",
  "PUBLIC_API_INCOMPATIBLE",
  "PUBLIC_API_AMBIGUOUS",
  "COMPONENT_CONTEXT_STALE",
  "OPERATION_CHANGED",
  "OPERATION_UNAVAILABLE",
]);
const STYLE_SOURCE_TYPES = new Set<StyleSource["type"]>([
  "inline",
  "class",
  "tailwind",
  "css-module",
  "stylesheet",
  "library",
  "unknown",
]);
const MAX_TEXT_LENGTH = 200;
const MAX_PUBLIC_APIS = 64;
const MAX_LIBRARY_VERSIONS = 64;
const MAX_MANIFEST_ENTRIES = 64;
const MAX_OPERATIONS = 64;
const MAX_PARAMETERS = 32;
const MAX_ARGUMENTS = 32;
const MAX_SERIALIZED_DEPTH = 8;
const MAX_SERIALIZED_ENTRIES = 256;

function requireText(
  value: unknown,
  field: string,
  maxLength = MAX_TEXT_LENGTH,
): asserts value is string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maxLength) {
    throw new TypeError(`${field} must be a non-empty string of at most ${maxLength} characters`);
  }
}

function assertFunction(value: unknown, name: string): void {
  if (typeof value !== "function") throw new TypeError(`loaded adapter must implement ${name}()`);
}

function isPlainSerializedObject(value: object): value is Record<string, unknown> {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isSerializedValue(
  value: unknown,
  depth = 0,
  entries = { count: 0 },
): value is SerializedValue {
  if (depth > MAX_SERIALIZED_DEPTH) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) {
    if (value.length > MAX_SERIALIZED_ENTRIES) return false;
    for (const item of value) {
      entries.count += 1;
      if (entries.count > MAX_SERIALIZED_ENTRIES || !isSerializedValue(item, depth + 1, entries)) {
        return false;
      }
    }
    return true;
  }
  if (typeof value !== "object" || !isPlainSerializedObject(value)) return false;
  const keys = Object.keys(value);
  if (keys.length > MAX_SERIALIZED_ENTRIES) return false;
  for (const key of keys) {
    entries.count += 1;
    if (
      entries.count > MAX_SERIALIZED_ENTRIES ||
      !isSerializedValue(value[key], depth + 1, entries)
    ) {
      return false;
    }
  }
  return true;
}

function cloneSerializedValue(value: SerializedValue): SerializedValue {
  if (Array.isArray(value)) return value.map(cloneSerializedValue);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, cloneSerializedValue(item)]),
    );
  }
  return value;
}

function normalizeSourceLocation(value: unknown, field: string): SourceLocation {
  if (typeof value !== "object" || value === null) {
    throw new TypeError(`${field} is invalid`);
  }
  const source = value as Record<string, unknown>;
  requireText(source.file, `${field} file`, 500);
  if (typeof source.line !== "number" || !Number.isSafeInteger(source.line) || source.line < 1) {
    throw new TypeError(`${field} line is invalid`);
  }
  if (
    source.column !== undefined &&
    (typeof source.column !== "number" || !Number.isSafeInteger(source.column) || source.column < 0)
  ) {
    throw new TypeError(`${field} column is invalid`);
  }
  return {
    file: source.file,
    line: source.line,
    ...(source.column === undefined ? {} : { column: source.column }),
  };
}

function normalizeParameter(value: unknown): OperationParameterSchema {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("adapter operation parameter must be an object");
  }
  const parameter = value as Record<string, unknown>;
  requireText(parameter.name, "adapter operation parameter name");
  if (!PARAMETER_TYPES.has(parameter.type as string)) {
    throw new TypeError("adapter operation parameter type is invalid");
  }
  if (parameter.required !== undefined && typeof parameter.required !== "boolean") {
    throw new TypeError("adapter operation parameter required must be boolean");
  }
  if (parameter.description !== undefined) {
    requireText(parameter.description, "adapter operation parameter description", 500);
  }
  return {
    name: parameter.name,
    type: parameter.type as OperationParameterSchema["type"],
    ...(parameter.required === undefined ? {} : { required: parameter.required }),
    ...(parameter.description === undefined ? {} : { description: parameter.description }),
  };
}

function validateDiagnostic(value: unknown): ComponentAdapterUnsupportedDiagnostic {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("adapter unsupported result must include a diagnostic");
  }
  const diagnostic = value as Record<string, unknown>;
  if (!UNSUPPORTED_CODES.has(diagnostic.code as ComponentAdapterUnsupportedCode)) {
    throw new TypeError("adapter unsupported diagnostic code is invalid");
  }
  requireText(diagnostic.message, "adapter unsupported diagnostic message", 500);
  return {
    code: diagnostic.code as ComponentAdapterUnsupportedCode,
    message: diagnostic.message,
  };
}

export function cloneManifest<K extends AdapterKind>(
  manifest: AdapterManifest<K>,
): AdapterManifest<K> {
  return {
    id: manifest.id,
    name: manifest.name,
    kind: manifest.kind,
    ...(manifest.version === undefined ? {} : { version: manifest.version }),
    ...(manifest.description === undefined ? {} : { description: manifest.description }),
    ...(manifest.compatibility === undefined
      ? {}
      : {
          compatibility: manifest.compatibility.map((entry) => ({
            packageName: entry.packageName,
            versionRange: entry.versionRange,
            ...(entry.notes === undefined ? {} : { notes: entry.notes }),
            ...(entry.required === undefined ? {} : { required: entry.required }),
          })),
        }),
    ...(manifest.limitations === undefined ? {} : { limitations: [...manifest.limitations] }),
    ...(manifest.requiredContext === undefined
      ? {}
      : {
          requiredContext: manifest.requiredContext.map((entry) => ({
            kind: entry.kind,
            description: entry.description,
            ...(entry.required === undefined ? {} : { required: entry.required }),
          })),
        }),
  };
}

export function validateManifest(manifest: AdapterManifest): void {
  requireText(manifest.id, "adapter manifest id");
  requireText(manifest.name, "adapter manifest name");
  if (manifest.version !== undefined) requireText(manifest.version, "adapter manifest version");
  if (!ADAPTER_KINDS.has(manifest.kind)) {
    throw new TypeError(`adapter manifest kind is invalid: ${String(manifest.kind)}`);
  }
  if ((manifest.compatibility?.length ?? 0) > MAX_MANIFEST_ENTRIES) {
    throw new TypeError("adapter compatibility entries exceed their limit");
  }
  for (const entry of manifest.compatibility ?? []) {
    requireText(entry.packageName, "adapter compatibility packageName");
    requireText(entry.versionRange, "adapter compatibility versionRange");
    if (entry.notes !== undefined) requireText(entry.notes, "adapter compatibility notes");
    if (entry.required !== undefined && typeof entry.required !== "boolean") {
      throw new TypeError("adapter compatibility required must be boolean");
    }
  }
  if ((manifest.limitations?.length ?? 0) > MAX_MANIFEST_ENTRIES) {
    throw new TypeError("adapter limitations exceed their limit");
  }
  for (const limitation of manifest.limitations ?? []) {
    requireText(limitation, "adapter limitation", 500);
  }
  if ((manifest.requiredContext?.length ?? 0) > MAX_MANIFEST_ENTRIES) {
    throw new TypeError("adapter required context entries exceed their limit");
  }
  for (const requirement of manifest.requiredContext ?? []) {
    requireText(requirement.kind, "adapter required context kind");
    requireText(requirement.description, "adapter required context description", 500);
    if (requirement.required !== undefined && typeof requirement.required !== "boolean") {
      throw new TypeError("adapter required context required must be boolean");
    }
  }
}

export function requireDetectionResult(value: unknown): boolean {
  if (typeof value !== "boolean") {
    throw new TypeError("adapter detection must return a boolean");
  }
  return value;
}

export function validateLoadedAdapter(manifest: AdapterManifest, value: unknown): AnyAdapter {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("loaded adapter must be an object");
  }
  const adapter = value as Record<string, unknown>;
  if (
    adapter.id !== manifest.id ||
    adapter.name !== manifest.name ||
    adapter.kind !== manifest.kind ||
    adapter.version !== manifest.version
  ) {
    throw new TypeError("loaded adapter identity must match its registration manifest");
  }
  switch (manifest.kind) {
    case "state":
      assertFunction(adapter.detect, "detect");
      assertFunction(adapter.getGlobalState, "getGlobalState");
      if (adapter.getComponentRelatedState !== undefined) {
        assertFunction(adapter.getComponentRelatedState, "getComponentRelatedState");
      }
      break;
    case "component":
      assertFunction(adapter.match, "match");
      assertFunction(adapter.getOperations, "getOperations");
      assertFunction(adapter.invokeOperation, "invokeOperation");
      break;
    case "style":
      assertFunction(adapter.detect, "detect");
      assertFunction(adapter.resolveStyleSources, "resolveStyleSources");
      if (adapter.getDesignTokens !== undefined) {
        assertFunction(adapter.getDesignTokens, "getDesignTokens");
      }
      if (adapter.resolveStyleAttribution !== undefined) {
        assertFunction(adapter.resolveStyleAttribution, "resolveStyleAttribution");
      }
      break;
  }
  return value as AnyAdapter;
}

export function validateComponentContext(context: ComponentAdapterContext): void {
  if (typeof context !== "object" || context === null) {
    throw new TypeError("component adapter context must be an object");
  }
  if (typeof context.component !== "object" || context.component === null) {
    throw new TypeError("component adapter context component is invalid");
  }
  requireText(context.component.id, "component adapter context component id");
  if (typeof context.lifecycle !== "object" || context.lifecycle === null) {
    throw new TypeError("component adapter lifecycle is invalid");
  }
  if (
    !Number.isSafeInteger(context.lifecycle.revision) ||
    context.lifecycle.revision < 0 ||
    !LIFECYCLE_STATES.has(context.lifecycle.state)
  ) {
    throw new TypeError("component adapter lifecycle revision or state is invalid");
  }
  if (!Array.isArray(context.publicApis) || context.publicApis.length > MAX_PUBLIC_APIS) {
    throw new TypeError("component adapter publicApis is invalid or exceeds its limit");
  }
  const ids = new Set<string>();
  for (const api of context.publicApis) {
    if (typeof api !== "object" || api === null) {
      throw new TypeError("component adapter public API is invalid");
    }
    requireText(api.id, "component adapter public API id");
    if (ids.has(api.id)) throw new TypeError("component adapter public API ids must be unique");
    ids.add(api.id);
    if (!PUBLIC_API_KINDS.has(api.kind) || typeof api.handle !== "object" || api.handle === null) {
      throw new TypeError("component adapter public API kind or handle is invalid");
    }
    if (api.label !== undefined) requireText(api.label, "component adapter public API label");
    if (api.version !== undefined) requireText(api.version, "component adapter public API version");
  }
  validateLibraryVersions(context.libraryVersions);
}

export function validateLibraryVersions(versions: AdapterLibraryVersions | undefined): void {
  if (versions === undefined) return;
  if (
    typeof versions !== "object" ||
    versions === null ||
    Array.isArray(versions) ||
    Object.keys(versions).length > MAX_LIBRARY_VERSIONS
  ) {
    throw new TypeError("adapter libraryVersions are invalid or exceed their limit");
  }
  for (const [packageName, version] of Object.entries(versions)) {
    requireText(packageName, "adapter library version packageName");
    requireText(version, "adapter library version");
  }
}

export function validateMatchResult(value: unknown): ComponentAdapterMatchResult {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("adapter match must return a result object");
  }
  const result = value as Record<string, unknown>;
  if (result.status === "matched") {
    requireText(result.publicApiId, "adapter match publicApiId");
    return { status: "matched", publicApiId: result.publicApiId };
  }
  if (result.status === "unsupported") {
    return { status: "unsupported", diagnostic: validateDiagnostic(result.diagnostic) };
  }
  throw new TypeError("adapter match status is invalid");
}

export function normalizeComponentOperation(value: unknown): ComponentOperation {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("adapter operation must be an object");
  }
  const operation = value as Record<string, unknown>;
  requireText(operation.id, "adapter operation id");
  requireText(operation.componentId, "adapter operation componentId");
  requireText(operation.name, "adapter operation name");
  if (operation.source !== "adapter") {
    throw new TypeError("adapter operation source must be adapter");
  }
  if (!SAFETY_LEVELS.has(operation.safety as string)) {
    throw new TypeError("adapter operation safety is invalid");
  }
  if (operation.description !== undefined) {
    requireText(operation.description, "adapter operation description", 500);
  }
  let parameters: OperationParameterSchema[] | undefined;
  if (operation.parameters !== undefined) {
    if (!Array.isArray(operation.parameters) || operation.parameters.length > MAX_PARAMETERS) {
      throw new TypeError("adapter operation parameters are invalid or exceed their limit");
    }
    parameters = operation.parameters.map(normalizeParameter);
    const names = new Set<string>();
    for (const parameter of parameters) {
      if (names.has(parameter.name)) {
        throw new TypeError("adapter operation parameter names must be unique");
      }
      names.add(parameter.name);
    }
  }
  const sourceLocation =
    operation.sourceLocation === undefined
      ? undefined
      : normalizeSourceLocation(operation.sourceLocation, "adapter operation source");
  return {
    id: operation.id,
    componentId: operation.componentId,
    name: operation.name,
    source: "adapter",
    safety: operation.safety as ComponentOperation["safety"],
    ...(operation.description === undefined ? {} : { description: operation.description }),
    ...(parameters === undefined ? {} : { parameters }),
    ...(sourceLocation === undefined ? {} : { sourceLocation }),
  };
}

export function validateOperations(
  componentId: string,
  operations: unknown,
): readonly ComponentOperation[] {
  if (!Array.isArray(operations) || operations.length > MAX_OPERATIONS) {
    throw new TypeError("adapter operations must be a bounded array");
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  return operations.map((value) => {
    const operation = normalizeComponentOperation(value);
    if (operation.componentId !== componentId) {
      throw new TypeError("adapter operation componentId must match its context");
    }
    if (ids.has(operation.id)) throw new TypeError("adapter operation ids must be unique");
    if (names.has(operation.name)) throw new TypeError("adapter operation names must be unique");
    ids.add(operation.id);
    names.add(operation.name);
    return operation;
  });
}

export function componentOperationDescriptorsEqual(
  left: ComponentOperation,
  right: ComponentOperation,
): boolean {
  const a = normalizeComponentOperation(left);
  const b = normalizeComponentOperation(right);
  if (
    a.id !== b.id ||
    a.componentId !== b.componentId ||
    a.name !== b.name ||
    a.source !== b.source ||
    a.safety !== b.safety ||
    a.description !== b.description
  ) {
    return false;
  }
  const aParameters = a.parameters ?? [];
  const bParameters = b.parameters ?? [];
  if (aParameters.length !== bParameters.length) return false;
  if (
    aParameters.some((parameter, index) => {
      const other = bParameters[index];
      return (
        other === undefined ||
        parameter.name !== other.name ||
        parameter.type !== other.type ||
        parameter.required !== other.required ||
        parameter.description !== other.description
      );
    })
  ) {
    return false;
  }
  return (
    a.sourceLocation?.file === b.sourceLocation?.file &&
    a.sourceLocation?.line === b.sourceLocation?.line &&
    a.sourceLocation?.column === b.sourceLocation?.column
  );
}

export function validateInvocation(
  invocation: ComponentOperationInvocation,
): ComponentOperationInvocation {
  if (typeof invocation !== "object" || invocation === null) {
    throw new TypeError("component operation invocation must be an object");
  }
  requireText(invocation.componentId, "component operation invocation componentId");
  const operation = normalizeComponentOperation(invocation.operation);
  if (operation.componentId !== invocation.componentId) {
    throw new TypeError("component operation invocation descriptor componentId does not match");
  }
  if (!Number.isSafeInteger(invocation.expectedRevision) || invocation.expectedRevision < 0) {
    throw new TypeError("component operation invocation expectedRevision is invalid");
  }
  let args: SerializedValue[] | undefined;
  if (invocation.args !== undefined) {
    if (!Array.isArray(invocation.args) || invocation.args.length > MAX_ARGUMENTS) {
      throw new TypeError("component operation invocation args are invalid or exceed their limit");
    }
    args = invocation.args.map((argument) => {
      if (!isSerializedValue(argument)) {
        throw new TypeError("component operation invocation args must be serialized values");
      }
      return cloneSerializedValue(argument);
    });
  }
  return {
    componentId: invocation.componentId,
    operation,
    expectedRevision: invocation.expectedRevision,
    ...(args === undefined ? {} : { args }),
  };
}

export function validateInvocationResult(value: unknown): ComponentAdapterInvocationResult {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("adapter invocation must return a result object");
  }
  const result = value as Record<string, unknown>;
  if (result.status === "unsupported") {
    return { status: "unsupported", diagnostic: validateDiagnostic(result.diagnostic) };
  }
  if (result.status === "succeeded" && isSerializedValue(result.value)) {
    return { status: "succeeded", value: cloneSerializedValue(result.value) };
  }
  throw new TypeError("adapter invocation result is invalid");
}

export function validateStateSnapshot(adapterId: string, value: unknown): StateAdapterSnapshot {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("state adapter snapshot must be an object");
  }
  const snapshot = value as Record<string, unknown>;
  if (snapshot.adapter !== adapterId || !isSerializedValue(snapshot.value)) {
    throw new TypeError("state adapter snapshot adapter or value is invalid");
  }
  if (typeof snapshot.capturedAt !== "number" || !Number.isFinite(snapshot.capturedAt)) {
    throw new TypeError("state adapter snapshot capturedAt is invalid");
  }
  return {
    adapter: adapterId,
    value: cloneSerializedValue(snapshot.value),
    capturedAt: snapshot.capturedAt,
  };
}

export function validateStyleSources(value: unknown): readonly StyleSource[] {
  if (!Array.isArray(value) || value.length > MAX_OPERATIONS) {
    throw new TypeError("style adapter sources must be a bounded array");
  }
  return value.map((item) => {
    if (typeof item !== "object" || item === null) {
      throw new TypeError("style source must be an object");
    }
    const source = item as Record<string, unknown>;
    if (!STYLE_SOURCE_TYPES.has(source.type as StyleSource["type"])) {
      throw new TypeError("style source type is invalid");
    }
    if (source.selector !== undefined) requireText(source.selector, "style source selector", 500);
    if (source.className !== undefined) {
      requireText(source.className, "style source className", 500);
    }
    let declarations: Record<string, string> | undefined;
    if (source.declarations !== undefined) {
      if (typeof source.declarations !== "object" || source.declarations === null) {
        throw new TypeError("style source declarations are invalid");
      }
      declarations = {};
      for (const [key, declaration] of Object.entries(source.declarations)) {
        requireText(key, "style source declaration name", 200);
        requireText(declaration, "style source declaration value", 500);
        declarations[key] = declaration;
      }
    }
    const location =
      source.source === undefined
        ? undefined
        : normalizeSourceLocation(source.source, "style source location");
    return {
      type: source.type as StyleSource["type"],
      ...(source.selector === undefined ? {} : { selector: source.selector }),
      ...(source.className === undefined ? {} : { className: source.className }),
      ...(declarations === undefined ? {} : { declarations }),
      ...(location === undefined ? {} : { source: location }),
    };
  });
}

export function validateDesignTokens(value: unknown): readonly DesignToken[] {
  if (!Array.isArray(value) || value.length > MAX_OPERATIONS) {
    throw new TypeError("design tokens must be a bounded array");
  }
  return value.map((item) => {
    if (typeof item !== "object" || item === null) {
      throw new TypeError("design token must be an object");
    }
    const token = item as Record<string, unknown>;
    requireText(token.id, "design token id");
    requireText(token.name, "design token name");
    if (!isSerializedValue(token.value)) throw new TypeError("design token value is invalid");
    if (token.category !== undefined) requireText(token.category, "design token category");
    if (token.cssVariable !== undefined) {
      requireText(token.cssVariable, "design token cssVariable");
    }
    const source =
      token.source === undefined
        ? undefined
        : normalizeSourceLocation(token.source, "design token source");
    return {
      id: token.id,
      name: token.name,
      value: cloneSerializedValue(token.value),
      ...(token.category === undefined ? {} : { category: token.category }),
      ...(token.cssVariable === undefined ? {} : { cssVariable: token.cssVariable }),
      ...(source === undefined ? {} : { source }),
    };
  });
}

export function bindComponentContext(
  adapterId: string,
  context: ComponentAdapterContext,
  publicApiId: string,
): AdapterResult<BoundComponentAdapterContext> {
  const publicApi = context.publicApis.find((candidate) => candidate.id === publicApiId);
  if (!publicApi) {
    return {
      ok: false,
      error: {
        adapterId,
        kind: "component",
        stage: "detect",
        code: "ADAPTER_DETECTION_FAILED",
        message: "adapter selected a public API that is absent from the context",
      },
    };
  }
  return {
    ok: true,
    value: {
      ...(context.signal === undefined ? {} : { signal: context.signal }),
      component: context.component,
      lifecycle: { ...context.lifecycle },
      publicApi,
      ...(context.libraryVersions === undefined
        ? {}
        : { libraryVersions: { ...context.libraryVersions } }),
    },
  };
}
