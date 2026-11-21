import type { SerializedValue } from "@dancingai/inspection-contracts/values";
import type { ReactFiberHandle } from "../component/ReactComponentIndexer.js";
import {
  executeReactDriver,
  type ReactCapabilitySupport,
  type ReactInspectionResult,
  unsupportedReactCapability,
} from "../contracts.js";

const HOOK_RUNTIME_READING_CAPABILITY = "hook-runtime-reading" as const;

export type RuntimeHookKind = "useState" | "useReducer" | "useMemo" | "useRef" | "unknown";

export interface RuntimeHookValue {
  index: number;
  preview: SerializedValue;
  kind?: RuntimeHookKind;
}

export interface HookRuntimeDriver {
  readonly capability: ReactCapabilitySupport;

  readHookValues(componentId: string): ReactInspectionResult<readonly RuntimeHookValue[]>;

  readHookValuesFromFiber(
    fiber: ReactFiberHandle,
  ): ReactInspectionResult<readonly RuntimeHookValue[]>;
}

function capabilityFor(driver: HookRuntimeDriver | undefined): ReactCapabilitySupport {
  if (!driver) {
    return unsupportedReactCapability(HOOK_RUNTIME_READING_CAPABILITY, "driver-not-configured");
  }
  if (driver.capability.capability !== HOOK_RUNTIME_READING_CAPABILITY) {
    return unsupportedReactCapability(
      HOOK_RUNTIME_READING_CAPABILITY,
      "capability-disabled",
      "The Hook runtime driver declared a different capability.",
    );
  }
  return driver.capability;
}

/** Lazy Hook-value reader backed only by an explicitly supported React driver. */
export class HookRuntimeReader {
  readonly #driver: HookRuntimeDriver | undefined;

  constructor(driver?: HookRuntimeDriver) {
    this.#driver = driver;
  }

  get capability(): ReactCapabilitySupport {
    return capabilityFor(this.#driver);
  }

  readHookValues(componentId: string): ReactInspectionResult<readonly RuntimeHookValue[]> {
    return this.#execute((driver) => driver.readHookValues(componentId));
  }

  readHookValuesFromFiber(
    fiber: ReactFiberHandle,
  ): ReactInspectionResult<readonly RuntimeHookValue[]> {
    return this.#execute((driver) => driver.readHookValuesFromFiber(fiber));
  }

  #execute<T>(
    operation: (driver: HookRuntimeDriver) => ReactInspectionResult<T>,
  ): ReactInspectionResult<T> {
    const capability = this.capability;
    const driver = this.#driver;
    return executeReactDriver(capability, () =>
      driver
        ? operation(driver)
        : unsupportedReactCapability(HOOK_RUNTIME_READING_CAPABILITY, "driver-not-configured"),
    );
  }
}
