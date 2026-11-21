import type { ComponentIndexRecord, ComponentOperation, OperationSource } from "@dancingai/inspection-contracts/values";
import type { ReactFiberHandle } from "../component/ReactComponentIndexer.js";
import {
  executeReactDriver,
  type ReactCapabilitySupport,
  type ReactInspectionResult,
  unsupportedReactCapability,
} from "../contracts.js";

const OPERATION_DISCOVERY_CAPABILITY = "operation-discovery" as const;

export type ReactOperationDiagnosticSource =
  | Extract<OperationSource, "ref" | "class-instance" | "controlled-props" | "ui">
  | "operation-discovery";

export type ReactOperationDiscoveryDiagnosticCode =
  | "ref-callback-unobservable"
  | "ref-object-unreadable"
  | "ref-current-unavailable"
  | "ref-handle-private"
  | "ref-handle-unreadable"
  | "ref-method-limit-exceeded"
  | "ref-method-not-allowlisted"
  | "ref-method-parameters-unsupported"
  | "class-instance-unavailable"
  | "class-method-limit-exceeded"
  | "class-method-not-allowlisted"
  | "class-method-parameters-unsupported"
  | "operation-limit-exceeded"
  | "ui-fiber-layout-unsupported"
  | "ui-traversal-limit-exceeded"
  | "ui-target-ambiguous";

export interface ReactOperationDiscoveryDiagnostic {
  readonly code: ReactOperationDiscoveryDiagnosticCode;
  readonly source: ReactOperationDiagnosticSource;
}

export interface ReactOperationDiscoverySnapshot {
  readonly operations: readonly ComponentOperation[];
  readonly diagnostics: readonly ReactOperationDiscoveryDiagnostic[];
}

export interface ReactOperationDiscoveryDriver {
  readonly capability: ReactCapabilitySupport;

  discoverOperations(
    component: ComponentIndexRecord,
  ): ReactInspectionResult<ReactOperationDiscoverySnapshot>;

  discoverOperationsFromFiber(
    component: ComponentIndexRecord,
    fiber: ReactFiberHandle,
  ): ReactInspectionResult<ReactOperationDiscoverySnapshot>;
}

function capabilityFor(driver: ReactOperationDiscoveryDriver | undefined): ReactCapabilitySupport {
  if (!driver) {
    return unsupportedReactCapability(OPERATION_DISCOVERY_CAPABILITY, "driver-not-configured");
  }
  if (driver.capability.capability !== OPERATION_DISCOVERY_CAPABILITY) {
    return unsupportedReactCapability(
      OPERATION_DISCOVERY_CAPABILITY,
      "capability-disabled",
      "The operation discovery driver declared a different capability.",
    );
  }
  return driver.capability;
}

/** Lazy public-operation discovery backed by an explicitly supported React driver. */
export class ReactOperationDiscovery {
  readonly #driver: ReactOperationDiscoveryDriver | undefined;

  constructor(driver?: ReactOperationDiscoveryDriver) {
    this.#driver = driver;
  }

  get capability(): ReactCapabilitySupport {
    return capabilityFor(this.#driver);
  }

  discoverOperations(
    component: ComponentIndexRecord,
  ): ReactInspectionResult<ReactOperationDiscoverySnapshot> {
    return this.#execute((driver) => driver.discoverOperations(component));
  }

  discoverOperationsFromFiber(
    component: ComponentIndexRecord,
    fiber: ReactFiberHandle,
  ): ReactInspectionResult<ReactOperationDiscoverySnapshot> {
    return this.#execute((driver) => driver.discoverOperationsFromFiber(component, fiber));
  }

  #execute(
    operation: (
      driver: ReactOperationDiscoveryDriver,
    ) => ReactInspectionResult<ReactOperationDiscoverySnapshot>,
  ): ReactInspectionResult<ReactOperationDiscoverySnapshot> {
    const capability = this.capability;
    const driver = this.#driver;
    return executeReactDriver(capability, () =>
      driver
        ? operation(driver)
        : unsupportedReactCapability(OPERATION_DISCOVERY_CAPABILITY, "driver-not-configured"),
    );
  }
}
