import {resolveClassHandle, resolveObjectRefHandle} from "./PublicObjectHandle.js";
/** @aiPurpose Invoke only freshly proven public operations under the shared method protocols. */
import {
  type ComponentIndexRecord,
  type ComponentOperation,
  type SerializedValue,
  safeSerialize,
} from "@dancingai/inspection-contracts/values";
import type { ReactCommitBridge } from "../compatibility/react-19-1-1/bridge.js";
import {
  type FiberLike,
  type FiberRootLike,
  findHostRoot,
  isFiberLike,
  isObjectLike,
  resolveCurrentFiberForRoot,
} from "../compatibility/react-19-1-1/FiberLayout.js";
import type { ReactFiberHandle } from "../component/ReactComponentIndexer.js";
import { analyzePublicUiOperationEvidence } from "./PublicUiOperationAnalyzer.js";
import { defaultRefMethodProtocols } from "./RefMethodReader.js";
import {
  COMPONENT_OPERATION_PROVIDER_CAPABILITY,
  type ReactComponentPublicApi,
  type ReactOperationCapabilityResolution,
  type ReactOperationExecutionBlock,
  type ReactOperationExecutionOutcome,
  type ReactOperationFailureOutcome,
  type ReactPublicApiResolution,
} from "./ReactOperationProviderPort.js";

const MAX_CLASS_PROTOTYPE_DEPTH = 8;
const MAX_METHOD_PROTOTYPE_DEPTH = 16;
const ALLOWLISTED_METHODS = new Set(defaultRefMethodProtocols.map((protocol) => protocol.name));
const OFFICIAL_PROTOCOL = "incident-actions/v1";
const ACTION_COMPLETIONS = new Set([
  "incident-detail-terminal",
  "incident-acknowledgement-terminal",
  "incident-filters-settled",
  "incident-console-reset",
]);
const OFFICIAL_ACTIONS: ReadonlyMap<
  string,
  { readonly safety: string; readonly completion: string; readonly owner: string }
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

export interface React19OperationInvocationDriverOptions {
  readonly bridge: Pick<ReactCommitBridge, "hasSupportedRenderer">;
  readonly resolveFiber: (componentId: string) => ReactFiberHandle | undefined;
  readonly componentIdForFiber: (fiber: ReactFiberHandle) => string | undefined;
  readonly isDisposed?: () => boolean;
}

interface CurrentComponentFiber {
  readonly status: "resolved";
  readonly fiber: FiberLike;
  readonly root: FiberRootLike;
  readonly rootCurrent: FiberLike;
}

interface InvocationTarget {
  readonly callable: (...args: readonly unknown[]) => unknown;
  readonly receiver: unknown;
  readonly args: readonly SerializedValue[];
}

/** Executes only a freshly re-proven public capability on a supported renderer. */
export class React19OperationInvocationDriver {
  readonly #bridge: Pick<ReactCommitBridge, "hasSupportedRenderer">;
  readonly #resolveFiber: (componentId: string) => ReactFiberHandle | undefined;
  readonly #componentIdForFiber: (fiber: ReactFiberHandle) => string | undefined;
  readonly #isDisposed: () => boolean;
  readonly #identityTokens = new WeakMap<object, number>();
  #nextIdentityToken = 0;

  constructor(options: React19OperationInvocationDriverOptions) {
    this.#bridge = options.bridge;
    this.#resolveFiber = options.resolveFiber;
    this.#componentIdForFiber = options.componentIdForFiber;
    this.#isDisposed = options.isDisposed ?? (() => false);
  }

  async execute(input: {
    readonly component: ComponentIndexRecord;
    readonly operation: ComponentOperation;
    readonly args: readonly SerializedValue[];
    readonly expectedCapabilityToken: string;
    readonly signal: AbortSignal;
    readonly authorize: () => ReactOperationExecutionBlock | undefined;
  }): Promise<ReactOperationExecutionOutcome> {
    const current = this.#resolveCurrent(input.component);
    if (current.status !== "resolved") return current;

    const target = this.#resolveTarget(input.component, current.fiber, input.operation, input.args);
    if ("status" in target) return target;
    if (this.#targetToken(target) !== input.expectedCapabilityToken) {
      return stale("mounted-revision-changed");
    }

    const blocked = input.authorize();
    if (blocked !== undefined) return blocked;
    if (input.signal.aborted) return aborted();
    if (
      current.root.current !== current.rootCurrent ||
      this.#componentIdForFiber(current.fiber) !== input.component.id
    ) {
      return stale("producer-invalidated");
    }

    let result: unknown;
    try {
      result = Reflect.apply(target.callable, target.receiver, [...target.args]);
    } catch {
      return executionError();
    }
    try {
      return { status: "succeeded", value: safeSerialize(await result) };
    } catch {
      return executionError();
    }
  }

  resolveOperationCapabilities(
    component: ComponentIndexRecord,
    operations: readonly ComponentOperation[],
  ): ReactOperationCapabilityResolution {
    const current = this.#resolveCurrent(component);
    if (current.status !== "resolved") return current;
    const tokens: Array<{ readonly operationId: string; readonly token: string }> = [];
    for (const operation of operations) {
      const args = Array.from(
        { length: operation.parameters?.length ?? 0 },
        () => null as SerializedValue,
      );
      const target = this.#resolveTarget(component, current.fiber, operation, args);
      if ("status" in target) return target;
      tokens.push({ operationId: operation.id, token: this.#targetToken(target) });
    }
    return { status: "found", tokens };
  }

  #resolveTarget(
    component: ComponentIndexRecord,
    fiber: FiberLike,
    operation: ComponentOperation,
    args: readonly SerializedValue[],
  ): InvocationTarget | ReactOperationFailureOutcome {
    switch (operation.source) {
      case "controlled-props":
        return resolveControlledTarget(fiber, operation, args);
      case "ref":
        return resolveRefTarget(fiber, operation, args);
      case "class-instance":
        return resolveClassTarget(fiber, operation, args);
      case "ui":
        return this.#resolveUiTarget(component, fiber, operation);
      case "adapter":
        return unsupported("operation-source-unsupported");
    }
  }

  resolvePublicApis(component: ComponentIndexRecord): ReactPublicApiResolution {
    const current = this.#resolveCurrent(component);
    if (current.status !== "resolved") return current;
    const tag = readDataProperty(current.fiber, "tag");
    if (tag.kind !== "value" || typeof tag.value !== "number") {
      return unsupported("unsupported-fiber-layout");
    }

    const resolved =
      tag.value === 1 || tag.value === 2
        ? resolveClassHandle(current.fiber)
        : resolveObjectRefHandle(current.fiber);
    if (resolved.status === "missing" || resolved.status === "private") {
      return { status: "found", publicApis: [], identityToken: "none" };
    }
    if (resolved.status === "unsupported") return unsupported("public-api-unavailable");
    const publicApi: ReactComponentPublicApi = {
      id: `${component.id}:${resolved.kind}`,
      kind: resolved.kind,
      handle: resolved.handle,
      label: component.displayName,
    };
    return {
      status: "found",
      publicApis: [publicApi],
      identityToken: String(this.#identityToken(resolved.handle)),
    };
  }

  #resolveCurrent(
    component: ComponentIndexRecord,
  ): CurrentComponentFiber | ReactOperationFailureOutcome {
    if (this.#isDisposed()) return disposed();
    if (!this.#bridge.hasSupportedRenderer) return unsupported("unsupported-react-version");
    const held = this.#resolveFiber(component.id);
    if (!isFiberLike(held)) return notFound("fiber-not-found");
    const hostRoot = findHostRoot(held);
    const root = hostRoot?.stateNode;
    if (!isObjectLike(root)) return unmounted();
    const current = resolveCurrentFiberForRoot(held, root as FiberRootLike);
    if (current.status === "unmounted") return unmounted();
    if (current.status === "invalid") {
      return unsupported("unsupported-fiber-layout", current.detail);
    }
    if (this.#componentIdForFiber(current.fiber) !== component.id) {
      return stale("operation-changed");
    }
    const rootCurrent = readDataProperty(root, "current");
    if (rootCurrent.kind !== "value" || !isFiberLike(rootCurrent.value)) {
      return unsupported("unsupported-fiber-layout");
    }
    return {
      status: "resolved",
      fiber: current.fiber,
      root: root as FiberRootLike,
      rootCurrent: rootCurrent.value,
    };
  }

  #resolveUiTarget(
    component: ComponentIndexRecord,
    fiber: FiberLike,
    operation: ComponentOperation,
  ): InvocationTarget | ReactOperationFailureOutcome {
    if (operation.name !== "submit" && operation.name !== "reset") {
      return unsupported("operation-source-unsupported");
    }
    const evidence = analyzePublicUiOperationEvidence(component, fiber, this.#componentIdForFiber);
    const targetFiber = evidence.targets[operation.name];
    if (targetFiber === undefined) return unsupported("native-ui-execution-unavailable");
    const stateNode = readDataProperty(targetFiber, "stateNode");
    if (stateNode.kind !== "value" || !isObjectLike(stateNode.value)) {
      return unsupported("native-ui-execution-unavailable");
    }
    const click = readMethod(stateNode.value, "click", MAX_METHOD_PROTOTYPE_DEPTH);
    if (click === undefined || readFunctionArity(click) !== 0) {
      return unsupported("native-ui-execution-unavailable");
    }
    return { callable: click, receiver: stateNode.value, args: [] };
  }

  #targetToken(target: InvocationTarget): string {
    const callable = this.#identityToken(target.callable);
    const receiver =
      isObjectLike(target.receiver) || typeof target.receiver === "function"
        ? this.#identityToken(target.receiver)
        : 0;
    return `${receiver}:${callable}`;
  }

  #identityToken(value: object): number {
    const known = this.#identityTokens.get(value);
    if (known !== undefined) return known;
    this.#nextIdentityToken =
      this.#nextIdentityToken >= Number.MAX_SAFE_INTEGER
        ? Number.MAX_SAFE_INTEGER
        : this.#nextIdentityToken + 1;
    this.#identityTokens.set(value, this.#nextIdentityToken);
    return this.#nextIdentityToken;
  }
}

function resolveControlledTarget(
  fiber: FiberLike,
  operation: ComponentOperation,
  args: readonly SerializedValue[],
): InvocationTarget | ReactOperationFailureOutcome {
  const protocol = controlledProtocol(operation.name, args);
  if (protocol === undefined) return unsupported("operation-source-unsupported");
  const props = readDataProperty(fiber, "memoizedProps");
  if (props.kind !== "value" || !isObjectLike(props.value)) {
    return unsupported("unsupported-fiber-layout");
  }
  const value = readDataProperty(props.value, protocol.valueProp);
  const change = readDataProperty(props.value, protocol.changeProp);
  if (
    value.kind !== "value" ||
    change.kind !== "value" ||
    typeof change.value !== "function" ||
    (protocol.valueType === "boolean" && typeof value.value !== "boolean")
  ) {
    return stale("operation-changed");
  }
  return {
    callable: change.value as (...values: readonly unknown[]) => unknown,
    receiver: undefined,
    args: protocol.args,
  };
}

function controlledProtocol(
  name: string,
  args: readonly SerializedValue[],
):
  | {
      readonly valueProp: string;
      readonly changeProp: string;
      readonly valueType: "any" | "boolean";
      readonly args: readonly SerializedValue[];
    }
  | undefined {
  switch (name) {
    case "open":
      return { valueProp: "open", changeProp: "onOpenChange", valueType: "boolean", args: [true] };
    case "close":
      return { valueProp: "open", changeProp: "onOpenChange", valueType: "boolean", args: [false] };
    case "check":
      return {
        valueProp: "checked",
        changeProp: "onCheckedChange",
        valueType: "boolean",
        args: [true],
      };
    case "uncheck":
      return {
        valueProp: "checked",
        changeProp: "onCheckedChange",
        valueType: "boolean",
        args: [false],
      };
    case "setValue":
      return args.length === 1
        ? { valueProp: "value", changeProp: "onChange", valueType: "any", args }
        : undefined;
    default:
      return undefined;
  }
}

function resolveRefTarget(
  fiber: FiberLike,
  operation: ComponentOperation,
  args: readonly SerializedValue[],
): InvocationTarget | ReactOperationFailureOutcome {
  const official = resolveObjectRefHandle(fiber);
  if (official.status === "resolved") {
    const target = resolveOfficialTarget(official.handle, operation, args);
    if (target !== undefined) return target;
  }
  if (!ALLOWLISTED_METHODS.has(operation.name)) {
    return unsupported("operation-source-unsupported");
  }
  const resolved = resolveObjectRefHandle(fiber);
  if (resolved.status !== "resolved") {
    return resolved.status === "unsupported"
      ? unsupported("public-api-unavailable")
      : stale("operation-changed");
  }
  const descriptor = readOwnDataProperty(resolved.handle, operation.name);
  if (
    descriptor === undefined ||
    descriptor.enumerable !== true ||
    typeof descriptor.value !== "function" ||
    readFunctionArity(descriptor.value) !== (operation.parameters?.length ?? 0)
  ) {
    return stale("operation-changed");
  }
  return { callable: descriptor.value, receiver: resolved.handle, args };
}

function resolveOfficialTarget(
  handle: object,
  operation: ComponentOperation,
  args: readonly SerializedValue[],
): InvocationTarget | ReactOperationFailureOutcome | undefined {
  const protocol = readDataProperty(handle, "protocol");
  if (protocol.kind !== "value" || protocol.value !== OFFICIAL_PROTOCOL) return undefined;
  const operations = readDataProperty(handle, "operations");
  if (operations.kind !== "value" || !Array.isArray(operations.value)) {
    return stale("operation-changed");
  }
  const descriptor = operations.value.find(
    (candidate) =>
      typeof candidate === "object" &&
      candidate !== null &&
      (candidate as Record<string, unknown>).name === operation.name,
  ) as Record<string, unknown> | undefined;
  const availability =
    descriptor?.availability && typeof descriptor.availability === "object"
      ? (descriptor.availability as Record<string, unknown>)
      : undefined;
  if (
    descriptor === undefined ||
    !isOfficialDescriptor(descriptor) ||
    availability?.enabled !== true ||
    args.length !== 0
  ) {
    return stale("operation-changed");
  }
  const method = readOwnDataProperty(handle, operation.name);
  if (
    method === undefined ||
    method.enumerable !== true ||
    typeof method.value !== "function" ||
    readFunctionArity(method.value) !== 0
  ) {
    return stale("operation-changed");
  }
  return {
    callable: method.value as (...values: readonly unknown[]) => unknown,
    receiver: handle,
    args,
  };
}

function isOfficialDescriptor(value: Record<string, unknown>): boolean {
  const availability = value.availability;
  const expected = typeof value.name === "string" ? OFFICIAL_ACTIONS.get(value.name) : undefined;
  return (
    expected !== undefined &&
    typeof value.name === "string" &&
    typeof value.safety === "string" &&
    value.safety !== "dangerous" &&
    value.safety === expected.safety &&
    typeof value.completion === "string" &&
    ACTION_COMPLETIONS.has(value.completion) &&
    value.completion === expected.completion &&
    value.owner === expected.owner &&
    Array.isArray(value.parameters) &&
    value.parameters.length === 0 &&
    typeof availability === "object" &&
    availability !== null &&
    typeof (availability as Record<string, unknown>).enabled === "boolean"
  );
}

function resolveClassTarget(
  fiber: FiberLike,
  operation: ComponentOperation,
  args: readonly SerializedValue[],
): InvocationTarget | ReactOperationFailureOutcome {
  if (!ALLOWLISTED_METHODS.has(operation.name)) {
    return unsupported("operation-source-unsupported");
  }
  const resolved = resolveClassHandle(fiber);
  if (resolved.status !== "resolved") {
    return resolved.status === "unsupported"
      ? unsupported("public-api-unavailable")
      : stale("operation-changed");
  }
  const method = readMethod(resolved.handle, operation.name, MAX_CLASS_PROTOTYPE_DEPTH, true);
  if (method === undefined || readFunctionArity(method) !== (operation.parameters?.length ?? 0)) {
    return stale("operation-changed");
  }
  return { callable: method, receiver: resolved.handle, args };
}

function readMethod(
  value: object,
  name: string,
  maxDepth: number,
  skipOwn = false,
): ((...args: readonly unknown[]) => unknown) | undefined {
  const visited = new Set<object>();
  let current: object | null = value;
  for (let depth = 0; current !== null && depth < maxDepth; depth += 1) {
    if (visited.has(current)) return undefined;
    visited.add(current);
    if (!(skipOwn && depth === 0)) {
      const descriptor = readOwnDataProperty(current, name);
      if (descriptor !== undefined) {
        return typeof descriptor.value === "function" ? descriptor.value : undefined;
      }
      let raw: PropertyDescriptor | undefined;
      try {
        raw = Object.getOwnPropertyDescriptor(current, name);
      } catch {
        return undefined;
      }
      if (raw !== undefined && !("value" in raw)) return undefined;
    }
    try {
      current = Object.getPrototypeOf(current) as object | null;
    } catch {
      return undefined;
    }
  }
  return undefined;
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

function notFound(reason: "component-not-found" | "fiber-not-found"): ReactOperationFailureOutcome {
  return { capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY, status: "not-found", reason };
}

function unmounted(): ReactOperationFailureOutcome {
  return {
    capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY,
    status: "unmounted",
    reason: "component-unmounted",
  };
}

function unsupported(
  reason:
    | "unsupported-react-version"
    | "unsupported-fiber-layout"
    | "capability-disabled"
    | "operation-source-unsupported"
    | "public-api-unavailable"
    | "native-ui-execution-unavailable",
  detail?: string,
): ReactOperationFailureOutcome {
  return {
    capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY,
    status: "unsupported",
    reason,
    ...(detail === undefined ? {} : { detail }),
  };
}

function stale(
  reason:
    | "producer-invalidated"
    | "mounted-revision-changed"
    | "core-context-stale"
    | "discovery-revision-stale"
    | "operation-changed",
): ReactOperationFailureOutcome & ReactOperationExecutionBlock {
  return { capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY, status: "stale", reason };
}

function aborted(): ReactOperationFailureOutcome & ReactOperationExecutionBlock {
  return {
    capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY,
    status: "aborted",
    reason: "request-aborted",
  };
}

function disposed(): ReactOperationFailureOutcome & ReactOperationExecutionBlock {
  return {
    capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY,
    status: "disposed",
    reason: "producer-disposed",
  };
}

function executionError(): ReactOperationFailureOutcome {
  return {
    capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY,
    status: "error",
    reason: "execution-failed",
  };
}
