import {
  type ComponentVisualProviderValue,
  type ComponentVisualValueValidationContext,
  cloneAndValidateComponentVisualProviderValue,
} from "./component-visual-value.js";
import type {
  ComponentVisualFailure,
  ComponentVisualProviderContext,
  ComponentVisualProviderRequest,
  ComponentVisualProviderResult,
} from "./visual-contracts.js";
import { MAX_ERROR_MESSAGE_LENGTH } from "./visual-contracts.js";
import type { NormalizedVisualRequest } from "./visual-request.js";

export interface VisualProviderCollectionPort {
  readonly collect: (
    request: ComponentVisualProviderRequest,
    context: ComponentVisualProviderContext,
  ) => unknown | PromiseLike<unknown>;
}

export type VisualProviderCollectionOutcome =
  | { readonly status: "found"; readonly value: ComponentVisualProviderValue }
  | Extract<ComponentVisualProviderResult, { readonly status: "unavailable" }>
  | { readonly status: "error"; readonly error: ComponentVisualFailure };

export async function collectVisualProvider(
  request: NormalizedVisualRequest,
  provider: VisualProviderCollectionPort,
  context: ComponentVisualProviderContext,
): Promise<VisualProviderCollectionOutcome> {
  let raw: unknown;
  try {
    raw = await Promise.resolve().then(() => provider.collect(cloneRequest(request), context));
  } catch (error) {
    return failure("provider-failed", messageFor(error));
  }

  let result: ComponentVisualProviderResult;
  try {
    result = readProviderResult(raw);
  } catch (error) {
    return failure("invalid-result", messageFor(error));
  }
  if (result.status === "unavailable") return result;

  try {
    return {
      status: "found",
      value: cloneAndValidateComponentVisualProviderValue(result.value, validationContext(request)),
    };
  } catch (error) {
    return failure("invalid-result", messageFor(error));
  }
}

function validationContext(
  request: NormalizedVisualRequest,
): ComponentVisualValueValidationContext {
  if (request.kind === "box") return { componentId: request.componentId, kind: request.kind };
  return { componentId: request.componentId, kind: request.kind, ...request.options };
}

function readProviderResult(value: unknown): ComponentVisualProviderResult {
  if (!isPlainDataRecord(value)) throw new Error("Provider result must be a plain data object");
  const keys = Object.keys(value);
  const status = readOwnDataValue(value, "status");
  if (status === "found") {
    if (keys.length !== 2 || !keys.includes("value")) {
      throw new Error("Invalid provider found result");
    }
    return { status, value: readOwnDataValue(value, "value") as ComponentVisualProviderValue };
  }
  if (status === "unavailable") {
    if (keys.length !== 2 || !keys.includes("reason")) {
      throw new Error("Invalid provider unavailable result");
    }
    const reason = readOwnDataValue(value, "reason");
    if (reason !== "environment-unavailable" && reason !== "target-unavailable") {
      throw new Error("Invalid provider unavailable reason");
    }
    return { status, reason };
  }
  throw new Error("Invalid provider result status");
}

function cloneRequest(request: NormalizedVisualRequest): ComponentVisualProviderRequest {
  if (request.kind === "box") return { ...request };
  if (request.kind === "context") return { ...request, options: { ...request.options } };
  return {
    ...request,
    options: {
      ...request.options,
      ...(request.options.properties === undefined
        ? {}
        : { properties: [...request.options.properties] }),
    },
  } as ComponentVisualProviderRequest;
}

function readOwnDataValue(value: Record<string, unknown>, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (descriptor === undefined || !("value" in descriptor)) {
    throw new Error(`Provider result field is not a data property: ${key}`);
  }
  return descriptor.value;
}

function isPlainDataRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return false;
    return Reflect.ownKeys(value).every((key) => {
      if (typeof key !== "string") return false;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor?.enumerable === true && "value" in descriptor;
    });
  } catch {
    return false;
  }
}

function failure(
  code: ComponentVisualFailure["code"],
  message: string,
): VisualProviderCollectionOutcome {
  return { status: "error", error: { code, message: message.slice(0, MAX_ERROR_MESSAGE_LENGTH) } };
}

function messageFor(error: unknown): string {
  return (error instanceof Error ? error.message || error.name : "Visual collection failed").slice(
    0,
    MAX_ERROR_MESSAGE_LENGTH,
  );
}
