/** @aiPurpose Discover bounded public ref/class methods under explicit operation protocols. */
import type {
  ComponentIndexRecord,
  ComponentOperation,
  OperationParameterSchema,
  OperationSafety,
} from "@dancingai/inspection-contracts/values";
import { isFiberLike, isObjectLike } from "../compatibility/react-19-1-1/FiberLayout.js";
import type { ReactFiberHandle } from "../component/ReactComponentIndexer.js";
import type { ReactOperationDiscoveryDiagnostic } from "./ReactOperationDiscovery.js";

const DEFAULT_MAX_METHODS = 32;
const MAX_PROTOTYPE_DEPTH = 8;
const MAX_DOM_PROTOTYPE_DEPTH = 16;
const MAX_OWN_PROPERTIES = 128;
const MAX_PROTOCOLS = 32;
const MAX_PARAMETERS = 8;
const MAX_DESCRIPTION_LENGTH = 500;
const PUBLIC_METHOD_NAME = /^[A-Za-z][A-Za-z0-9_$]{0,63}$/;
const OPERATION_SAFETY = new Set<OperationSafety>([
  "read",
  "local-state",
  "network-read",
  "mutation",
  "dangerous",
]);
const PARAMETER_TYPES = new Set<OperationParameterSchema["type"]>([
  "string",
  "number",
  "boolean",
  "object",
  "array",
  "unknown",
]);
const OFFICIAL_PROTOCOL = "incident-actions/v1";
const ACTION_COMPLETIONS = new Set([
  "incident-detail-terminal",
  "incident-acknowledgement-terminal",
  "incident-filters-settled",
  "incident-console-reset",
]);
const OFFICIAL_ACTIONS: ReadonlyMap<
  string,
  { readonly safety: OperationSafety; readonly completion: string; readonly owner: string }
> = new Map([
  [
    "retryIncidentDetails",
    { safety: "network-read", completion: "incident-detail-terminal", owner: "IncidentDetail" },
  ],
  [
    "acknowledgeIncident",
    {
      safety: "mutation",
      completion: "incident-acknowledgement-terminal",
      owner: "IncidentDetail",
    },
  ],
  [
    "clearIncidentFilters",
    { safety: "local-state", completion: "incident-filters-settled", owner: "IncidentFilters" },
  ],
  [
    "resetIncidentConsole",
    { safety: "local-state", completion: "incident-console-reset", owner: "IncidentConsole" },
  ],
]);
const CLASS_METHOD_BLOCKLIST = new Set([
  "constructor",
  "render",
  "setState",
  "forceUpdate",
  "componentDidCatch",
  "componentDidMount",
  "componentDidUpdate",
  "componentWillMount",
  "componentWillReceiveProps",
  "componentWillUnmount",
  "componentWillUpdate",
  "getSnapshotBeforeUpdate",
  "shouldComponentUpdate",
  "UNSAFE_componentWillMount",
  "UNSAFE_componentWillReceiveProps",
  "UNSAFE_componentWillUpdate",
]);

export interface RefMethodReaderOptions {
  readonly maxMethods?: number;
  readonly protocols?: readonly RefMethodProtocol[];
}

export interface RefMethodProtocol {
  readonly name: string;
  readonly safety: OperationSafety;
  readonly description?: string;
  readonly parameters?: readonly OperationParameterSchema[];
}

export const defaultRefMethodProtocols: readonly RefMethodProtocol[] = [
  { name: "blur", safety: "local-state", description: "Remove focus from the component." },
  { name: "close", safety: "local-state", description: "Close the component." },
  { name: "focus", safety: "local-state", description: "Focus the component." },
  {
    name: "getSnapshot",
    safety: "read",
    description: "Read the component's explicit public state snapshot without mutation.",
  },
  { name: "open", safety: "local-state", description: "Open the component." },
  { name: "reset", safety: "local-state", description: "Reset the component." },
  {
    name: "setValue",
    safety: "local-state",
    description: "Set the component's public value.",
    parameters: [{ name: "value", type: "unknown", required: true }],
  },
  { name: "submit", safety: "mutation", description: "Submit the component." },
  { name: "validate", safety: "read", description: "Validate the component." },
];

export interface RefMethodReadResult {
  readonly operations: readonly ComponentOperation[];
  readonly diagnostics: readonly ReactOperationDiscoveryDiagnostic[];
}

/** Reads public method names without invoking, retaining, or replacing a component ref. */
export class RefMethodReader {
  readonly #maxMethods: number;
  readonly #protocols: ReadonlyMap<string, RefMethodProtocol>;

  constructor(options: RefMethodReaderOptions = {}) {
    this.#maxMethods = normalizeLimit(options.maxMethods, DEFAULT_MAX_METHODS);
    this.#protocols = normalizeProtocols(options.protocols ?? defaultRefMethodProtocols);
  }

  readOperations(component: ComponentIndexRecord, fiber: ReactFiberHandle): RefMethodReadResult {
    try {
      const tag = readDataProperty(fiber, "tag");
      if (tag.kind !== "value") return empty();
      if (tag.value === 1 || tag.value === 2) {
        return this.#readClassMethods(component, fiber);
      }
      return this.#readObjectRef(component, fiber);
    } catch {
      return diagnostic("ref-handle-unreadable", "ref");
    }
  }

  #readObjectRef(component: ComponentIndexRecord, fiber: ReactFiberHandle): RefMethodReadResult {
    const ref = readDataProperty(fiber, "ref");
    if (ref.kind === "missing") return empty();
    if (ref.kind === "unsafe") return diagnostic("ref-object-unreadable", "ref");
    if (ref.value === null || ref.value === undefined) return empty();
    if (!isObjectLike(ref.value) && typeof ref.value !== "function") {
      return diagnostic("ref-object-unreadable", "ref");
    }
    if (typeof ref.value === "function") {
      return diagnostic("ref-callback-unobservable", "ref");
    }
    const current = readDataProperty(ref.value, "current");
    if (current.kind === "unsafe" || current.kind === "missing") {
      return diagnostic("ref-object-unreadable", "ref");
    }
    if (current.value === null || current.value === undefined) {
      return diagnostic("ref-current-unavailable", "ref");
    }
    if (!isObjectLike(current.value) || isPrivateRuntimeHandle(current.value)) {
      return diagnostic("ref-handle-private", "ref");
    }
    const official = readOfficialOperations(component, current.value, this.#maxMethods);
    const generic = this.#operationsForOwnMethods(component, current.value);
    return {
      operations: [...official.operations, ...generic.operations],
      diagnostics: [...official.diagnostics, ...generic.diagnostics],
    };
  }

  #operationsForOwnMethods(component: ComponentIndexRecord, handle: object): RefMethodReadResult {
    const read = readMethodNames(handle, this.#maxMethods, true, new Map());
    if (read.status === "limit") return diagnostic("ref-method-limit-exceeded", "ref");
    if (read.status === "unreadable") return diagnostic("ref-handle-unreadable", "ref");
    return this.#toOperations(component, "ref", read.methods);
  }

  #readClassMethods(component: ComponentIndexRecord, fiber: ReactFiberHandle): RefMethodReadResult {
    const stateNode = readDataProperty(fiber, "stateNode");
    if (
      stateNode.kind !== "value" ||
      !isObjectLike(stateNode.value) ||
      isPrivateRuntimeHandle(stateNode.value)
    ) {
      return diagnostic("class-instance-unavailable", "class-instance");
    }
    const ref = readDataProperty(fiber, "ref");
    if (ref.kind === "missing" || (ref.kind === "value" && ref.value == null)) return empty();
    if (ref.kind === "unsafe") return diagnostic("class-instance-unavailable", "class-instance");
    if (typeof ref.value === "function") {
      return diagnostic("ref-callback-unobservable", "class-instance");
    }
    if (!isObjectLike(ref.value)) {
      return diagnostic("class-instance-unavailable", "class-instance");
    }
    const currentRefValue = readDataProperty(ref.value, "current");
    if (currentRefValue.kind !== "value" || currentRefValue.value !== stateNode.value) {
      return diagnostic("class-instance-unavailable", "class-instance");
    }
    const methods = new Map<string, number>();
    let current: object | null;
    try {
      current = Object.getPrototypeOf(stateNode.value) as object | null;
    } catch {
      return diagnostic("class-instance-unavailable", "class-instance");
    }
    for (let depth = 0; current !== null && depth < MAX_PROTOTYPE_DEPTH; depth += 1) {
      if (current === Object.prototype) break;
      const read = readMethodNames(current, this.#maxMethods, false, methods);
      if (read.status === "limit") {
        return diagnostic("class-method-limit-exceeded", "class-instance");
      }
      if (read.status === "unreadable") {
        return diagnostic("class-instance-unavailable", "class-instance");
      }
      try {
        current = Object.getPrototypeOf(current) as object | null;
      } catch {
        return diagnostic("class-instance-unavailable", "class-instance");
      }
    }
    if (current !== null && current !== Object.prototype) {
      return diagnostic("class-method-limit-exceeded", "class-instance");
    }
    return this.#toOperations(component, "class-instance", [...methods.entries()]);
  }

  #toOperations(
    component: ComponentIndexRecord,
    source: "class-instance" | "ref",
    methods: readonly (readonly [string, number])[],
  ): RefMethodReadResult {
    const operations: ComponentOperation[] = [];
    let sawUnknown = false;
    let sawParameterMismatch = false;
    for (const [name, arity] of methods) {
      const protocol = this.#protocols.get(name);
      if (protocol === undefined) {
        sawUnknown = true;
        continue;
      }
      if (arity !== (protocol.parameters?.length ?? 0)) {
        sawParameterMismatch = true;
        continue;
      }
      operations.push(operation(component.id, source, protocol));
    }
    const diagnostics: ReactOperationDiscoveryDiagnostic[] = [];
    if (sawUnknown) {
      diagnostics.push({
        code: source === "ref" ? "ref-method-not-allowlisted" : "class-method-not-allowlisted",
        source,
      });
    }
    if (sawParameterMismatch) {
      diagnostics.push({
        code:
          source === "ref"
            ? "ref-method-parameters-unsupported"
            : "class-method-parameters-unsupported",
        source,
      });
    }
    return { operations, diagnostics };
  }
}

type MethodRead =
  | {
      readonly status: "ok";
      readonly methods: readonly (readonly [string, number])[];
    }
  | { readonly status: "limit" }
  | { readonly status: "unreadable" };

function readMethodNames(
  value: object,
  maxMethods: number,
  ownEnumerableOnly: boolean,
  existing: Map<string, number>,
): MethodRead {
  let keys: string[];
  try {
    keys = Object.getOwnPropertyNames(value);
  } catch {
    return { status: "unreadable" };
  }
  if (keys.length > MAX_OWN_PROPERTIES) return { status: "limit" };
  for (const key of keys.sort(compareText)) {
    if (!isPublicMethodName(key) || CLASS_METHOD_BLOCKLIST.has(key) || existing.has(key)) continue;
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, key);
    } catch {
      return { status: "unreadable" };
    }
    if (
      descriptor === undefined ||
      !("value" in descriptor) ||
      (ownEnumerableOnly && descriptor.enumerable !== true) ||
      typeof descriptor.value !== "function"
    ) {
      continue;
    }
    const arity = readFunctionArity(descriptor.value);
    if (arity === undefined) return { status: "unreadable" };
    existing.set(key, arity);
    if (existing.size > maxMethods) return { status: "limit" };
  }
  return {
    status: "ok",
    methods: [...existing.entries()].sort(([left], [right]) => compareText(left, right)),
  };
}

function readFunctionArity(value: object): number | undefined {
  const length = readDataProperty(value, "length");
  return length.kind === "value" &&
    typeof length.value === "number" &&
    Number.isSafeInteger(length.value) &&
    length.value >= 0
    ? length.value
    : undefined;
}

function operation(
  componentId: string,
  source: "ref" | "class-instance",
  protocol: RefMethodProtocol,
): ComponentOperation {
  return {
    id: `${componentId}:${source}:${protocol.name}`,
    componentId,
    name: protocol.name,
    source,
    safety: protocol.safety,
    ...(protocol.description === undefined ? {} : { description: protocol.description }),
    ...(protocol.parameters === undefined
      ? {}
      : { parameters: protocol.parameters.map((parameter) => ({ ...parameter })) }),
  };
}

function readOfficialOperations(
  component: ComponentIndexRecord,
  handle: object,
  maxMethods: number,
): RefMethodReadResult {
  const protocol = readDataProperty(handle, "protocol");
  if (protocol.kind !== "value" || protocol.value !== OFFICIAL_PROTOCOL) return empty();
  const operations = readDataProperty(handle, "operations");
  if (operations.kind !== "value" || !Array.isArray(operations.value)) {
    return diagnostic("ref-handle-unreadable", "ref");
  }
  const result: ComponentOperation[] = [];
  const names = new Set<string>();
  for (const descriptor of operations.value.slice(0, maxMethods)) {
    if (
      !isOfficialDescriptor(descriptor) ||
      !descriptor.availability.enabled ||
      names.has(descriptor.name)
    )
      continue;
    const method = readOwnDataProperty(handle, descriptor.name);
    if (
      method === undefined ||
      method.enumerable !== true ||
      typeof method.value !== "function" ||
      readFunctionArity(method.value) !== 0
    ) {
      continue;
    }
    names.add(descriptor.name);
    result.push({
      id: `${component.id}:ref:${descriptor.name}`,
      componentId: component.id,
      name: descriptor.name,
      source: "ref",
      safety: descriptor.safety,
      description: `${descriptor.owner} ${descriptor.name} (${descriptor.completion}).`,
      parameters: [],
    });
  }
  return { operations: result, diagnostics: [] };
}

function isOfficialDescriptor(value: unknown): value is {
  readonly name: string;
  readonly safety: OperationSafety;
  readonly completion: string;
  readonly owner: string;
  readonly parameters: readonly [];
  readonly availability: { readonly enabled: boolean };
} {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  const expected =
    typeof candidate.name === "string" ? OFFICIAL_ACTIONS.get(candidate.name) : undefined;
  return (
    expected !== undefined &&
    typeof candidate.name === "string" &&
    PUBLIC_METHOD_NAME.test(candidate.name) &&
    candidate.name.length <= 64 &&
    typeof candidate.safety === "string" &&
    OPERATION_SAFETY.has(candidate.safety as OperationSafety) &&
    candidate.safety !== "dangerous" &&
    typeof candidate.completion === "string" &&
    ACTION_COMPLETIONS.has(candidate.completion) &&
    candidate.safety === expected.safety &&
    candidate.completion === expected.completion &&
    candidate.owner === expected.owner &&
    Array.isArray(candidate.parameters) &&
    candidate.parameters.length === 0 &&
    typeof candidate.availability === "object" &&
    candidate.availability !== null &&
    typeof (candidate.availability as Record<string, unknown>).enabled === "boolean"
  );
}

function normalizeProtocols(
  values: readonly RefMethodProtocol[],
): ReadonlyMap<string, RefMethodProtocol> {
  const protocols = new Map<string, RefMethodProtocol>();
  for (const value of values.slice(0, MAX_PROTOCOLS)) {
    if (
      typeof value !== "object" ||
      value === null ||
      !isPublicMethodName(value.name) ||
      protocols.has(value.name) ||
      !OPERATION_SAFETY.has(value.safety) ||
      (value.description !== undefined &&
        (typeof value.description !== "string" ||
          value.description.length > MAX_DESCRIPTION_LENGTH))
    ) {
      continue;
    }
    const parameters = normalizeParameters(value.parameters);
    if (parameters === undefined && value.parameters !== undefined) continue;
    protocols.set(value.name, {
      name: value.name,
      safety: value.safety,
      ...(value.description === undefined ? {} : { description: value.description }),
      ...(parameters === undefined ? {} : { parameters }),
    });
  }
  return protocols;
}

function normalizeParameters(
  value: readonly OperationParameterSchema[] | undefined,
): OperationParameterSchema[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_PARAMETERS) return undefined;
  const names = new Set<string>();
  const parameters: OperationParameterSchema[] = [];
  for (const parameter of value) {
    if (
      typeof parameter !== "object" ||
      parameter === null ||
      !isPublicMethodName(parameter.name) ||
      names.has(parameter.name) ||
      !PARAMETER_TYPES.has(parameter.type) ||
      (parameter.required !== undefined && typeof parameter.required !== "boolean") ||
      (parameter.description !== undefined &&
        (typeof parameter.description !== "string" ||
          parameter.description.length > MAX_DESCRIPTION_LENGTH))
    ) {
      return undefined;
    }
    names.add(parameter.name);
    parameters.push({ ...parameter });
  }
  return parameters;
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
    let nodeType: PropertyDescriptor | undefined;
    try {
      nodeType = Object.getOwnPropertyDescriptor(current, "nodeType");
    } catch {
      return true;
    }
    if (nodeType !== undefined) {
      if (!("value" in nodeType)) return true;
      if (typeof nodeType.value === "number") return true;
    }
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

function isPublicMethodName(value: string): boolean {
  return PUBLIC_METHOD_NAME.test(value) && !value.startsWith("_") && !value.startsWith("$");
}

function normalizeLimit(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function empty(): RefMethodReadResult {
  return { operations: [], diagnostics: [] };
}

function diagnostic(
  code: ReactOperationDiscoveryDiagnostic["code"],
  source: ReactOperationDiscoveryDiagnostic["source"],
): RefMethodReadResult {
  return { operations: [], diagnostics: [{ code, source }] };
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

function readOwnDataProperty(value: object, key: PropertyKey): PropertyDescriptor | undefined {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor !== undefined && "value" in descriptor ? descriptor : undefined;
  } catch {
    return undefined;
  }
}
